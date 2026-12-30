/* المحاكي مش قايم: ملفات القواعد تتخطى نفسها، ما تفشلش — حتى لو الملف اتشغّل لوحده. */
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');
const EMULATOR_FILES = [
  'tests/firestore-rules.test.cjs',
  'tests/firestore-rules-adversarial.test.cjs',
  'tests/change-records-emulator.test.cjs'
];

function childEnv(extra = {}) {
  /* NODE_TEST_CONTEXT بتاعة الـrunner الأب ما تورّثش للابن، وإلا مخرجاته تتغيّر */
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function counts(output) {
  const read_ = pattern => Number((output.match(pattern) || [])[1] || 0);
  return { fail: read_(/^# fail (\d+)$/m), skipped: read_(/^# skipped (\d+)$/m) };
}

test('every emulator suite carries its own guard, independent of any runner', () => {
  for (const file of EMULATOR_FILES) {
    const source = read(file);
    assert.ok(source.includes('const emuTest = (name, fn) => test(name, async t => {'), `${file}: حارس التخطي`);
    assert.ok(source.includes('async function emulatorReachable('), `${file}: فحص المحاكي جوه الملف`);
    assert.ok(source.includes("require('node:http')"), `${file}: الفحص مش معتمد على الـrunner`);
    assert.ok(!/^test\('/m.test(source), `${file}: كل الاختبارات تمر من الحارس`);
  }
});

test('a rules suite run on its own with no emulator reports skips, not failures', () => {
  const run = spawnSync(process.execPath, ['--test', 'tests/firestore-rules.test.cjs'], {
    cwd: workspace,
    env: childEnv({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:59999' }),
    encoding: 'utf8'
  });
  const output = `${run.stdout || ''}${run.stderr || ''}`;
  assert.equal(run.status, 0, 'الملف بيخرج بنجاح');
  assert.deepEqual(counts(output), { fail: 0, skipped: 38 }, 'الـ38 اختبارًا اتخطّوا بلا فشل');
});

test('a change-records suite run on its own with no emulator skips too', () => {
  const run = spawnSync(process.execPath, ['--test', 'tests/change-records-emulator.test.cjs'], {
    cwd: workspace,
    env: childEnv({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:59999' }),
    encoding: 'utf8'
  });
  const output = `${run.stdout || ''}${run.stderr || ''}`;
  assert.equal(run.status, 0);
  assert.deepEqual(counts(output), { fail: 0, skipped: 3 });
});

test('another service answering 200 on the port is not mistaken for the emulator', async () => {
  /* أي خدمة على المنفذ بترد 200 HTML: مش محاكي، فالاختبارات تتخطى لا تفشل */
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end('<html>not firestore</html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const output = await new Promise(resolve => {
      const child = spawn(process.execPath, ['--test', 'tests/change-records-emulator.test.cjs'], {
        cwd: workspace,
        env: childEnv({ FIRESTORE_EMULATOR_HOST: `127.0.0.1:${port}` })
      });
      let text = '';
      child.stdout.on('data', chunk => { text += chunk; });
      child.stderr.on('data', chunk => { text += chunk; });
      child.on('exit', code => resolve({ code, text }));
    });
    assert.equal(output.code, 0, 'بيخرج بنجاح');
    assert.deepEqual(counts(output.text), { fail: 0, skipped: 3 }, 'واتخطّى بدل ما يفشل');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
