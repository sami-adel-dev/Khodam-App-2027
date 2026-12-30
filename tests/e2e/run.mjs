/* مشغّل السيناريو الشامل: تطبيق حقيقي، محاكي حقيقي، متصفح حقيقي.
   الاستخدام: node tests/e2e/run.mjs [--smoke]
   --smoke يشغّل الصفحة ويتأكد أنها أقلعت ويصوّرها، بلا سيناريو. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from './server.mjs';
import { launchChrome, cdpSession, openPage } from './cdp.mjs';
import { runScenario } from './scenario.mjs';
import { FLOWS } from './flows.mjs';
import { runDatabaseSwitchJourney } from './switch-flow.mjs';
import { startAuthStub } from './auth-stub.mjs';
import { seed, ACCOUNTS, promotePriestToDeveloper } from './seed.mjs';
import { ensureFirestoreEmulator } from './emulator.mjs';
import { loginAs } from './journeys.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../public');
const smoke = process.argv.includes('--smoke');
const flowsMode = process.argv.includes('--flows');
const switchMode = process.argv.includes('--switch');
const scenarioMode = process.argv.includes('--scenario');
const firestorePort = Number(process.env.E2E_FS_PORT || 8089);
const authPort = Number(process.env.E2E_AUTH_PORT || 9099);

/* المحاكي: إن كان هناك محاكٍ جاهز على المنفذ يُستخدم، وإلا يُشغَّل واحد من الـjar.
   لا محاكي ولا jar؟ تخطٍّ صريح بصفر، لا فشل صامت ولا نجاح كاذب. */
const emulator = await ensureFirestoreEmulator(process.env.E2E_FS_PORT ? firestorePort : 0);
if (!emulator) {
  console.log('# SKIP e2e لم يعمل: محاكي Firestore غير موجود على هذا الجهاز');
  console.log('# SKIP نزّله بـ `npx firebase setup:emulators:firestore` أو اضبط FIRESTORE_EMULATOR_JAR بمسار jar');
  process.exit(0);
}
process.env.E2E_FS_PORT = String(emulator.port);
const fsPort = emulator.port;

/* البذرة أولًا: الحسابات الخمسة والترم والدفعات. بلا بذرة لا يوجد حساب
   يدخل به السيناريو، فيتوقف عند شاشة الدخول ويُعلن أن التطبيق لا يسمح بالدخول. */
await seed();
const { server, port } = await startStaticServer(root);
/* محاكي مصادقة محلي: التطبيق يوجّه المصادقة إلى 9099 عبر ?emu=1، وهذا يفي بالعقد
   نفسه بلا firebase-tools. إن وُجد محاكي حقيقي على المنفذ فهو الأولوية. */
let authStub = null;
try { authStub = await startAuthStub(authPort); } catch (_) { authStub = null; }
const chrome = await launchChrome({});
const cdp = cdpSession(chrome.ws);
const url = `http://127.0.0.1:${port}/index.html?emu=1&fs=${fsPort}`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const page = await openPage(cdp, url);

let exitCode = 0;
try {
  /* التطبيق يُحمَّل كوحدات: الصفحة العامة تظهر قبل أن تُعرَّف State. الانتظار على
     النص وحده كان يترك السيناريو يتكلم مع صفحة نصف محمّلة، فيقول «State غير معرّف». */
  await page.waitFor("document.body && document.body.innerText.includes('إعداد الخدام') && typeof State === 'object'", { timeout: 30000, label: 'the app shell and its modules' });
  const title = await page.evaluate('document.title');
  console.log(`app booted: ${title}`);
  if (smoke) {
    const file = await page.screenshot('/tmp/e2e-smoke.png');
    console.log(`smoke screenshot: ${file}`);
  } else if (switchMode) {
    /* رحلة تبديل القاعدة: تحتاج حساب مطور، فتُرقّى بعد البذرة */
    await promotePriestToDeveloper();
    const signed = await loginAs(page, ACCOUNTS.priest);
    if (signed.outcome !== true && signed.outcome !== 'in') throw new Error(`الدخول فشل: ${signed.outcome} — ${signed.body}`);
    const report = await runDatabaseSwitchJourney({ page, log: line => console.log(line) });
    console.log(JSON.stringify(report, null, 2));
  } else if (flowsMode) {
    /* رحلات قصيرة مستقلة: كل واحدة تُنفَّذ وتُقاس وحدها، وفشلها لا يخفي غيره */
    const signed = await loginAs(page, ACCOUNTS.priest);
    if (signed.outcome !== true && signed.outcome !== 'in') throw new Error(`الدخول فشل: ${signed.outcome} — ${signed.body}`);
    const results = [];
    for (const flow of FLOWS) {
      const started = Date.now();
      try {
        const detail = await flow.run(page, String(started));
        results.push({ flow: flow.label, ok: true, detail });
        console.log(`# ok ${flow.label}`);
      } catch (error) {
        results.push({ flow: flow.label, ok: false, error: error.message });
        console.log(`# not ok ${flow.label} — ${error.message}`);
        exitCode = 1;
      }
    }
    console.log(JSON.stringify(results, null, 2));
  } else if (scenarioMode) {
    const report = await runScenario({ page, url, firestorePort: fsPort, authPort });
    console.log(JSON.stringify(report, null, 2));
  } else {
    /* الافتراضي: الرحلات الخمسة، ثم رحلة تبديل القاعدة في صفحة جديدة.
       التبديل يحتاج دور مطور وينتهي على قاعدة أخرى، فيأتي أخيرًا. */
    const signed = await loginAs(page, ACCOUNTS.priest);
    if (signed.outcome !== true && signed.outcome !== 'in') throw new Error(`الدخول فشل: ${signed.outcome} — ${signed.body}`);
    const results = [];
    for (const flow of FLOWS) {
      const started = Date.now();
      try {
        const detail = await flow.run(page, String(started));
        results.push({ flow: flow.label, ok: true, detail });
        console.log(`# ok ${flow.label}`);
      } catch (error) {
        results.push({ flow: flow.label, ok: false, error: error.message });
        console.log(`# not ok ${flow.label} — ${error.message}`);
        exitCode = 1;
      }
    }
    try {
      await promotePriestToDeveloper();
      const switchPage = await openPage(cdp, url);
      await switchPage.waitFor("document.body && document.body.innerText.includes('إعداد الخدام') && typeof State === 'object'", { timeout: 30000, label: 'boot-switch' });
      await sleep(3000);
      const switchSignIn = await loginAs(switchPage, ACCOUNTS.priest);
      if (switchSignIn.outcome !== true && switchSignIn.outcome !== 'in') throw new Error(`الدخول فشل: ${switchSignIn.outcome}`);
      const report = await runDatabaseSwitchJourney({ page: switchPage, log: line => console.log(line) });
      results.push({ flow: '٦ · تبديل قاعدة Firebase والرجوع', ok: true, detail: report });
    } catch (error) {
      results.push({ flow: '٦ · تبديل قاعدة Firebase والرجوع', ok: false, error: error.message });
      console.log(`# not ok ٦ · تبديل قاعدة Firebase والرجوع — ${error.message}`);
      exitCode = 1;
    }
    console.log(JSON.stringify(results, null, 2));
  }
} catch (error) {
  exitCode = 1;
  console.error(`E2E failed: ${error.message}`);
  try { await page.screenshot('/tmp/e2e-failure.png'); console.error('screenshot: /tmp/e2e-failure.png'); } catch (_) {}
} finally {
  try { chrome.child.kill('SIGKILL'); } catch (_) {}
  try { authStub?.server.close(); } catch (_) {}
  server.close();
  if (emulator.started) emulator.stop();
}
process.exit(exitCode);
