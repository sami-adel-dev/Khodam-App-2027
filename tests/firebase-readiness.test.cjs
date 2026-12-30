/* فحص الجهوزية قبل التبديل: يقول الناقص بالاسم، ويفرّق بين «مش عارف» و«تمام»،
   ولا يسمح بالحفظ على فحص فاشل أو بلا تأكيد مكتوب. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/services/firebase-readiness.service.js'), 'utf8');

function makeReadiness() {
  const sandbox = { console, setTimeout, clearTimeout, Promise, Date };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${source}\nglobalThis.__READY = FirebaseReadiness;`, sandbox, { filename: 'firebase-readiness.service.js' });
  return sandbox.__READY;
}

test('an unreachable project blocks the save', () => {
  const readiness = makeReadiness();
  const result = readiness.build({ level: 'unreachable', message: 'لم نصل' });
  assert.equal(result.ok, false);
  assert.equal(result.blocking.length, 1);
  assert.equal(result.blocking[0].key, 'connection');
});

test('a new empty database is allowed with warnings, not blocked', () => {
  const readiness = makeReadiness();
  const result = readiness.build({ level: 'empty' });
  assert.equal(result.ok, true, 'قاعدة جديدة ليست فشلًا');
  const settings = result.items.find(item => item.key === 'settings');
  assert.equal(settings.status, 'warn');
  assert.ok(settings.detail.includes('قاعدة جديدة'));
});

test('deployed rules that refuse anonymous reads are reported as ok, settings as unknown', () => {
  const readiness = makeReadiness();
  const result = readiness.build({ level: 'blocked' });
  assert.equal(result.items.find(item => item.key === 'rules').status, 'ok');
  assert.equal(result.items.find(item => item.key === 'settings').status, 'unknown', 'لا ندعي معرفة ما لم نقرأه');
  assert.equal(result.items.find(item => item.key === 'developer_account').status, 'unknown');
});

test('the developer account is always reported as unknown before signing in', () => {
  const readiness = makeReadiness();
  ['ready', 'empty', 'blocked'].forEach(level => {
    const result = readiness.build({ level });
    const item = result.items.find(entry => entry.key === 'developer_account');
    assert.equal(item.status, 'unknown', `${level}: لا يمكن التأكد من حساب المطور قبل الدخول`);
  });
});

test('the save gate refuses without a readiness check, a failed one, or a typed confirmation', () => {
  const readiness = makeReadiness();
  const passed = readiness.build({ level: 'empty' });
  const failed = readiness.build({ level: 'unreachable', message: 'x' });

  assert.equal(readiness.saveGate({ readiness: null, projectId: 'new-app-1', confirm1: 'new-app-1', confirm2: 'new-app-1' }).ok, false);
  assert.equal(readiness.saveGate({ readiness: failed, projectId: 'new-app-1', confirm1: 'new-app-1', confirm2: 'new-app-1' }).ok, false);
  assert.equal(readiness.saveGate({ readiness: passed, projectId: 'new-app-1', confirm1: 'new-app-1', confirm2: '' }).ok, false);
  assert.equal(readiness.saveGate({ readiness: passed, projectId: 'new-app-1', confirm1: 'new-app-1', confirm2: 'new-app-2' }).ok, false);
  assert.equal(readiness.saveGate({ readiness: passed, projectId: 'new-app-1', confirm1: 'new-app-1', confirm2: 'new-app-1' }).ok, true);
});
