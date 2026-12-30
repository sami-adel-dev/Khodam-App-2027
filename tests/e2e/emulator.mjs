/* محاكي Firestore لاختبارات e2e: يُشغَّل تلقائيًا إن لم يكن هناك محاكٍ جاهز.
   ترتيب البحث عن الـjar: FIRESTORE_EMULATOR_JAR ثم مخزن firebase CLI.
   لا تنزيل ولا تثبيت من الشبكة. غيابه يعني تخطيًا صريحًا لا فشلًا صامتًا. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export function findEmulatorJar() {
  const fromEnv = process.env.FIRESTORE_EMULATOR_JAR;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const cacheDir = path.join(os.homedir(), '.cache', 'firebase', 'emulators');
  if (fs.existsSync(cacheDir)) {
    const jar = fs.readdirSync(cacheDir).find(name => /cloud-firestore-emulator.*\.jar$/i.test(name));
    if (jar) return path.join(cacheDir, jar);
  }
  return null;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function portOpen(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const socket = net.connect({ host, port }, () => { socket.destroy(); resolve(true); });
    socket.on('error', () => resolve(false));
    socket.setTimeout(500, () => { socket.destroy(); resolve(false); });
  });
}

async function waitForPort(port, timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await portOpen(port)) return true;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return false;
}

/* يرجّع { port, stop, started } أو null إن لم يوجد محاكٍ. */
export async function ensureFirestoreEmulator(preferredPort) {
  if (preferredPort && await portOpen(preferredPort)) {
    return { port: preferredPort, started: false, stop: () => {} };
  }
  const jar = findEmulatorJar();
  if (!jar) return null;
  const port = preferredPort || await freePort();
  const child = spawn('java', ['-jar', jar, '--host=127.0.0.1', `--port=${port}`], { stdio: 'ignore' });
  const ready = await waitForPort(port);
  if (!ready) {
    try { child.kill('SIGKILL'); } catch (_) {}
    return null;
  }
  return {
    port,
    started: true,
    stop: () => { try { child.kill('SIGKILL'); } catch (_) {} }
  };
}
