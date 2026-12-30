#!/usr/bin/env node
/* أمر واحد يشغّل كل الاختبارات: الوحدات أولًا، ثم اختبارات المحاكي إن كان متاحًا.
   المحاكي غائب؟ يُطبع سطر تخطٍّ صريح في نفس مخرجات TAP، ويبقى الخروج بصفر،
   فلا يظن أحد أن القواعد اختُبرت وهي لم تُختبر. في CI يُمرَّر --require-emulator
   فيصير الغياب فشلًا. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* المسار من fileURLToPath لا من URL.pathname: على ويندوز pathname بيرجّع
   /C:/Users/... بشرطة زيادة قبل القرص، فيطلع مسار مش موجود و ENOENT على tests. */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TESTS = path.join(ROOT, 'tests');

/* ملفات تحتاج محاكي Firestore: لكل ملف مشروعه، ولكل مشروع محاكيه (المحاكي
   الواحد لا يخدم مشروعين: يبدأ يرفض كل شيء برسالة «maximum of 1000 expressions»). */
const EMULATOR_TESTS = [
  { file: 'tests/firestore-rules.test.cjs', label: 'قواعد Firestore' },
  { file: 'tests/firestore-rules-adversarial.test.cjs', label: 'قواعد Firestore — محاولات تجاوز' },
  { file: 'tests/change-records-emulator.test.cjs', label: 'سجل التغيير على المحاكي' }
];

const requireEmulator = process.argv.includes('--require-emulator');
const onlyEmulator = process.argv.includes('--emulator-only');
const onlyUnits = process.argv.includes('--units-only');

function unitFiles() {
  const files = fs.readdirSync(TESTS)
    .filter(name => name.endsWith('.test.cjs'))
    .map(name => path.join('tests', name));
  const devDir = path.join(TESTS, 'developer');
  if (fs.existsSync(devDir)) {
    for (const name of fs.readdirSync(devDir)) {
      if (name.endsWith('.test.cjs')) files.push(path.join('tests', 'developer', name));
    }
  }
  const emulatorSet = new Set(EMULATOR_TESTS.map(item => item.file));
  return files.filter(file => !emulatorSet.has(file)).sort();
}

/* ترتيب البحث عن محاكي Firestore: متغير بيئة، ثم مخزن firebase CLI، ثم أي نسخة
   على الجهاز. لا نُثبّت شيئًا ولا نُنزّل شيئًا من الشبكة. */
function findEmulatorJar() {
  const fromEnv = process.env.FIRESTORE_EMULATOR_JAR;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const cacheDir = path.join(os.homedir(), '.cache', 'firebase', 'emulators');
  if (fs.existsSync(cacheDir)) {
    const jar = fs.readdirSync(cacheDir).find(name => /cloud-firestore-emulator.*\.jar$/i.test(name));
    if (jar) return path.join(cacheDir, jar);
  }
  return null;
}

function freePort() {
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

async function waitForPort(port, timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const open = await new Promise(resolve => {
      const socket = net.connect({ host: '127.0.0.1', port }, () => { socket.destroy(); resolve(true); });
      socket.on('error', () => resolve(false));
      socket.setTimeout(500, () => { socket.destroy(); resolve(false); });
    });
    if (open) return true;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return false;
}

/* المنفذ مفتوح لا يعني أن المحاكي يعمل: أي خدمة أخرى على نفس المنفذ تفتحه.
   المحاكي نفسه بيرد على GET / بـ200 و«Ok»، فنسأله قبل أن نشغّل أي اختبار. */
/* نفس التشغيل لكن بمخرجات محتجزة: نعدّ منها عدد المتخطّى بدقة */
async function runFileCounted(file) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['--test', file], { cwd: ROOT, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { out += chunk; });
    child.on('exit', code => {
      const skipped = [...out.matchAll(/^# skipped (\d+)$/gm)].reduce((sum, match) => sum + Number(match[1]), 0);
      const failed = [...out.matchAll(/^# fail (\d+)$/gm)].reduce((sum, match) => sum + Number(match[1]), 0);
      resolve({ ok: code === 0 && failed === 0, skipped, failed });
    });
  });
}

async function emulatorResponds(port, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const ok = await new Promise(resolve => {
      const request = http.get({ host: '127.0.0.1', port, path: '/', timeout: 1500 }, response => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', chunk => { if (body.length < 300) body += chunk; });
        response.on('end', () => resolve(response.statusCode === 200));
      });
      request.on('error', () => resolve(false));
      request.on('timeout', () => { request.destroy(); resolve(false); });
    });
    if (ok) return true;
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  return false;
}

async function runFile(files, extraEnv = {}) {
  const list = Array.isArray(files) ? files : [files];
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['--test', ...list], {
      cwd: ROOT,
      env: { ...process.env, ...extraEnv },
      stdio: 'inherit'
    });
    child.on('exit', code => resolve(code === 0));
  });
}

async function runEmulatorSuite(jar) {
  const results = [];
  for (const item of EMULATOR_TESTS) {
    const port = await freePort();
    console.log(`# محاكي Firestore على المنفذ ${port}: ${item.label}`);
    let spawnFailed = null;
    const emulator = spawn('java', ['-jar', jar, '--host=127.0.0.1', `--port=${port}`], { cwd: ROOT, stdio: 'ignore' });
    emulator.on('error', error => { spawnFailed = error; });
    try {
      /* java غائب أو المحاكي لم يستجب: تخطٍّ بسطر واضح، مش فشل 38 اختبارًا */
      const up = !spawnFailed && await waitForPort(port) && await emulatorResponds(port);
      if (!up) {
        const why = spawnFailed
          ? `تعذر تشغيل المحاكي (${spawnFailed.code || spawnFailed.message})`
          : `المحاكي لم يستجب على المنفذ ${port}`;
        console.log(`# SKIP ${item.file} — ${why}؛ شغّله بـ npm run test:rules`);
        results.push({ ...item, skipped: true, why });
        continue;
      }
      const ok = await runFile(item.file, { FIRESTORE_EMULATOR_HOST: `127.0.0.1:${port}` });
      results.push({ ...item, ok });
      console.log(ok ? `# ok ${item.file}` : `# not ok ${item.file}`);
    } finally {
      try { emulator.kill('SIGKILL'); } catch (_) { /* العملية ماتت أصلًا */ }
    }
  }
  return results;
}

const units = unitFiles();
let unitsOk = true;
if (!onlyEmulator) {
  console.log(`# اختبارات الوحدات: ${units.length} ملفًا`);
  unitsOk = await runFile(units);
}

if (onlyUnits) process.exit(unitsOk ? 0 : 1);

const jar = findEmulatorJar();
if (!jar) {
  const why = 'محاكي Firestore غير موجود على هذا الجهاز — نزّله بـ `npx firebase setup:emulators:firestore` أو اضبط FIRESTORE_EMULATOR_JAR بمسار jar، أو شغّل npm run test:rules';
  console.log(`# SKIP ${why}`);
  /* الملفات نفسها تفحص المحاكي وتتخطى: نشغّلها فنعرف عدد الاختبارات المتخطّاة بالظبط،
     ولو فيها فشل حقيقي (حارس مكسور مثلًا) يظهر بدل ما يختفي تحت التخطي. */
  const skippedRuns = [];
  let skippedTests = 0;
  for (const item of EMULATOR_TESTS) {
    const run = await runFileCounted(item.file);
    skippedRuns.push({ ...item, ...run });
    skippedTests += run.skipped;
  }
  const broken = skippedRuns.filter(item => !item.ok);
  console.log(`# SKIP تخطّى ${skippedTests} اختبارًا من ${EMULATOR_TESTS.length} ملفات قواعد Firestore — ${broken.length ? `${broken.length} ملفًا فشل بدل ما يتخطى` : 'كلها تخطّت نفسها لغياب المحاكي'}`);
  if (requireEmulator) {
    console.error('not ok - --require-emulator: المحاكي مطلوب ولم يُوجد');
    process.exit(1);
  }
  process.exit(unitsOk && !broken.length ? 0 : 1);
}

const results = await runEmulatorSuite(jar);
const failed = results.filter(item => !item.ok && !item.skipped);
const skipped = results.filter(item => item.skipped);
console.log(`# المحاكي: ${results.length - failed.length - skipped.length} نجح، ${skipped.length} تخطّى، ${failed.length} فشل`);
skipped.forEach(item => console.log(`# SKIP ${item.file} — ${item.why}`));
if (requireEmulator && skipped.length) {
  console.error('not ok - --require-emulator: المحاكي مطلوب ولم يستجب');
  process.exit(1);
}
process.exit(unitsOk && !failed.length ? 0 : 1);
