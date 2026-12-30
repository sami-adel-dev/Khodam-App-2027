/* تصنيف نتيجة اختبار الاتصال: أربع حالات مختلفة، لأن «فشل» وحدها لا تقول
   للمطور يعمل إيه. الدالة نقية، فتُختبر بلا شبكة ولا Firebase. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/services/firebase-probe.service.js'), 'utf8');

function makeProbe() {
  const sandbox = { console, setTimeout, clearTimeout, Promise, Date };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${source}\nglobalThis.__PROBE = FirebaseProbe;`, sandbox, { filename: 'firebase-probe.service.js' });
  return sandbox.__PROBE;
}

test('a project that answers with settings/main is ready', () => {
  const probe = makeProbe();
  const result = probe.classify({ docExists: true });
  assert.equal(result.level, 'ready');
  assert.equal(result.ok, true);
});

test('a project that answers but has no settings/main is empty, not broken', () => {
  const probe = makeProbe();
  const result = probe.classify({ docExists: false });
  assert.equal(result.level, 'empty');
  assert.equal(result.ok, true, 'القاعدة الفاضية ليست فشل اتصال');
  assert.ok(result.message.includes('settings/main'));
});

test('permission-denied means the project is reachable but rules are not deployed', () => {
  const probe = makeProbe();
  const result = probe.classify({ error: Object.assign(new Error('denied'), { code: 'permission-denied' }) });
  assert.equal(result.level, 'blocked');
  assert.equal(result.ok, false);
  assert.ok(result.message.includes('القواعد'));
});

test('network and wrong-project errors are unreachable, with different words', () => {
  const probe = makeProbe();
  const offline = probe.classify({ error: Object.assign(new Error('offline'), { code: 'unavailable' }) });
  const wrong = probe.classify({ error: Object.assign(new Error('bad key'), { code: 'auth/api-key-not-valid' }) });
  assert.equal(offline.level, 'unreachable');
  assert.equal(wrong.level, 'unreachable');
  assert.notEqual(offline.message, wrong.message, 'السببان مختلفان، فالرسالتان مختلفتان');
});

test('the probe never reuses the running app instance', () => {
  assert.match(source, /initializeApp\(config, `probe-\$\{Date\.now\(\)\}`\)/);
  assert.match(source, /deleteApp\(app\)/);
  assert.match(source, /PROBE_TIMEOUT_MS/);
});
