/* أمر الإصدار: الخطوة التي تُنسى صارت أمرًا. رقم واحد في ثلاثة ملفات، والرفض
   قبل التعديل لا بعده. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const workspace = path.resolve(__dirname, '..');
const scriptUrl = pathToFileURL(path.join(workspace, 'scripts/release-version.mjs')).href;

async function loadScript() {
  return import(`${scriptUrl}?t=${Date.now()}${Math.random()}`);
}

function tempProject(version = '4.1.0') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'khodam-release-'));
  fs.mkdirSync(path.join(dir, 'public/js/core'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), `{\n  "name": "x",\n  "version": "${version}"\n}\n`);
  fs.writeFileSync(path.join(dir, 'public/js/core/constants.js'), `const APP_VERSION = '${version}';\n`);
  fs.writeFileSync(path.join(dir, 'public/sw.js'), `const SW_VERSION = 'v${version}';\n`);
  return dir;
}

test('version numbers are validated and compared numerically', async () => {
  const mod = await loadScript();
  assert.equal(mod.normalizeVersion('4.2.0'), '4.2.0');
  assert.equal(mod.normalizeVersion('v4.2.0'), '4.2.0');
  assert.equal(mod.normalizeVersion('4.2'), null, 'الرقم الناقص مرفوض');
  assert.equal(mod.normalizeVersion('4.2.0-beta'), null);
  assert.equal(mod.isHigherVersion('4.2.0', '4.1.0'), true);
  assert.equal(mod.isHigherVersion('4.10.0', '4.9.0'), true, 'مقارنة رقمية لا نصية');
  assert.equal(mod.isHigherVersion('4.1.0', '4.1.0'), false);
  assert.equal(mod.isHigherVersion('4.0.9', '4.1.0'), false);
});

test('the bump writes the same number into the three files', async () => {
  const mod = await loadScript();
  const dir = tempProject('4.1.0');
  const changed = mod.bumpFiles({ root: dir, version: '4.2.0' });
  assert.deepEqual(changed.sort(), ['package.json', 'public/js/core/constants.js', 'public/sw.js'].sort());
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version, '4.2.0');
  assert.match(fs.readFileSync(path.join(dir, 'public/js/core/constants.js'), 'utf8'), /APP_VERSION = '4\.2\.0'/);
  assert.match(fs.readFileSync(path.join(dir, 'public/sw.js'), 'utf8'), /SW_VERSION = 'v4\.2\.0'/);
  assert.equal(mod.currentVersion(dir), '4.2.0');
});

test('the bump refuses an invalid version before touching any file', async () => {
  const mod = await loadScript();
  const dir = tempProject('4.1.0');
  assert.throws(() => mod.bumpFiles({ root: dir, version: '4.2' }), /غير صالح/);
  assert.equal(mod.currentVersion(dir), '4.1.0', 'الملفات لم تُمسّ');
});

test('the command refuses the current version and anything lower', () => {
  const { execFileSync } = require('node:child_process');
  const run = args => {
    try {
      execFileSync(process.execPath, [path.join(workspace, 'scripts/release-version.mjs'), ...args], { cwd: workspace, stdio: 'pipe' });
      return { code: 0 };
    } catch (error) {
      return { code: error.status, output: String(error.stderr || '') };
    }
  };
  const current = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')).version;
  const same = run([current]);
  assert.notEqual(same.code, 0);
  assert.match(same.output, /لا شيء يتغيّر/);
  const lower = run(['0.9.9']);
  assert.notEqual(lower.code, 0);
  assert.match(lower.output, /لا ينزل/);
  const bad = run(['4.2']);
  assert.notEqual(bad.code, 0);
  assert.match(bad.output, /غير صالح/);
});
