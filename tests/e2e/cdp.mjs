/* عميل CDP صغير: يشغّل Chrome بلا واجهة ويتكلم معه عبر WebSocket المدمج في Node.
   لا Puppeteer ولا تبعيات: ما نحتاجه أربع عمليات — اذهب، قيّم، انتظر شرطًا، صوّر. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = process.env.CHROME_BIN || 'google-chrome';

export async function launchChrome({ userDataDir, headless = true } = {}) {
  const dir = userDataDir || fs.mkdtempSync('/tmp/e2e-chrome-');
  const args = [
    '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1280,900',
    ...(headless ? ['--headless=new'] : []), 'about:blank'
  ];
  const child = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not report a debugging port')), 20000);
    child.stderr.on('data', chunk => {
      buffer += String(chunk);
      const match = buffer.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) { clearTimeout(timer); resolve(Number(match[1])); }
    });
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`Chrome exited early (${code}): ${buffer.slice(-400)}`)); });
  });
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('CDP socket failed')); });
  return { child, port, ws, dir };
}

export function cdpSession(ws) {
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = event => {
    const message = JSON.parse(String(event.data));
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method) events.push(message);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const messageId = ++id;
    pending.set(messageId, { resolve, reject });
    ws.send(JSON.stringify({ id: messageId, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { send, events };
}

/* صفحة في سياق متصفح معزول: لا كوكيز ولا localStorage مشتركة. بدونه يرث الدور
   التالي جلسة الدور السابق فيدخل بحساب غيره، أو يفشل لسبب لا علاقة له بدوره. */
export async function openIsolatedPage(cdp, url) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext', {});
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  return attachPage(cdp, targetId, url);
}

export async function openPage(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  return attachPage(cdp, targetId, url);
}

async function attachPage(cdp, targetId, url) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.navigate', { url }, sessionId);
  const evaluate = async (expression, awaitPromise = true) => {
    const result = await cdp.send('Runtime.evaluate', {
      expression, awaitPromise, returnByValue: true, userGesture: true
    }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'evaluate failed');
    return result.result?.value;
  };
  const waitFor = async (expression, { timeout = 20000, label = expression } = {}) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const value = await evaluate(`(async () => { try { return Boolean(await (${expression})); } catch (e) { return false; } })()`);
      if (value) return true;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`Timed out waiting for: ${label}`);
  };
  const screenshot = async (file) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    return file;
  };
  const click = async (selector) => {
    const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
    if (!ok) throw new Error(`No element for ${selector}`);
    return ok;
  };
  const close = () => cdp.send('Target.closeTarget', { targetId });
  return { sessionId, evaluate, waitFor, screenshot, click, close, targetId };
}
