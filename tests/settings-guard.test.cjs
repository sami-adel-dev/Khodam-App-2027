/* بوابة الكتابة على الإعدادات: كل مفتاح يُفحص تعريفه ونوعه وصلاحية من يكتبه،
   والرفض خطأ واضح لا كتابة صامتة. الاختبار يحمّل الملف كما يُحمّل في المتصفح. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

function loadGuard() {
  const registrySrc = read('public/js/core/settings-registry.js');
  const guardSrc = read('public/js/core/settings-guard.js');
  const sandbox = {
    console,
    Helpers: {
      isDeveloper: user => user?.role === 'dev',
      isFatherPriest: data => data?.role === 'priest',
      isServiceManager: data => data?.role === 'service_manager'
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  /* الملفان يعيشان في نطاق واحد كما في الصفحة، ثم يُصدَّران للاختبار */
  vm.runInContext(`${registrySrc}\n${guardSrc}\nglobalThis.SettingsRegistry = SettingsRegistry; globalThis.SettingsGuard = SettingsGuard;`, sandbox);
  return sandbox;
}

const user = (role, data = {}) => ({ role, data: { role, ...data } });

test('the gate refuses a key the registry does not know, and names it', () => {
  const box = loadGuard();
  const result = box.SettingsGuard.check({ notASetting: 1 }, user('priest'));
  assert.equal(result.ok, true, 'المفتاح المجهول يُسجَّل ولا يكسر شاشة قائمة');
  assert.deepEqual([...result.unknown], ['notASetting']);
  const strict = box.SettingsGuard.check({ notASetting: 1 }, user('priest'), { strictUnknown: true });
  assert.equal(strict.ok, false);
  assert.equal(strict.errors[0].code, 'settings-unknown-key');
  assert.ok(strict.errors[0].message.includes('notASetting'));
});

test('a role the registry does not allow cannot write the key, and the error names the key', () => {
  const box = loadGuard();
  /* successPolicy: editableBy = priest وحده */
  const denied = box.SettingsGuard.check({ successPolicy: {} }, user('service_manager'));
  assert.equal(denied.ok, false);
  assert.equal(denied.errors[0].code, 'settings-not-allowed');
  assert.ok(denied.errors[0].message.includes('سياسة'), denied.errors[0].message);
  const allowed = box.SettingsGuard.check({ successPolicy: {} }, user('priest'));
  assert.equal(allowed.ok, true);
});

test('a servant cannot write any settings key, and the developer can write what the registry allows', () => {
  const box = loadGuard();
  const servant = box.SettingsGuard.check({ totalWeeks: 15 }, user('servant'));
  assert.equal(servant.ok, false);
  assert.equal(servant.errors[0].code, 'settings-not-allowed');
  const dev = box.SettingsGuard.check({ totalWeeks: 15 }, user('dev'));
  assert.equal(dev.ok, true, 'المطوّر يعدّل ما يسمح به السجل');
});

test('a value outside the registry limits is refused with the registry message', () => {
  const box = loadGuard();
  /* totalWeeks: min 1, max 60 */
  const bad = box.SettingsGuard.check({ totalWeeks: 999 }, user('priest'));
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].code, 'settings-invalid-value');
});

test('system keys written by the store itself are not blocked', () => {
  const box = loadGuard();
  const result = box.SettingsGuard.check({ settingsVersion: '1.1', settingsUpdatedAt: 'x', termSnapshots: {} }, user('service_manager'));
  assert.equal(result.ok, true);
});

test('every write path in the database service passes through the gate', () => {
  const db = read('public/js/services/database.service.js');
  const setConfirmed = db.slice(db.indexOf('async setSettingsConfirmed('), db.indexOf('async setSettings('));
  const plainSet = db.slice(db.indexOf('async setSettings('), db.indexOf('getSession()'));
  assert.ok(setConfirmed.includes('this._guardSettingsWrite(patch)'), 'setSettingsConfirmed يفحص قبل الكتابة');
  assert.ok(plainSet.includes('this._guardSettingsWrite(data)'), 'setSettings يفحص قبل الكتابة');
  assert.ok(setConfirmed.indexOf('_guardSettingsWrite') < setConfirmed.indexOf('setDoc(ref, patch'), 'الفحص قبل الكتابة لا بعدها');
});

test('the change log is written from one place, with actor and term', () => {
  const db = read('public/js/services/database.service.js');
  assert.ok(db.includes('async _logSettingsChange('), 'دالة سجل واحدة');
  assert.equal((db.match(/_logSettingsChange\(/g) || []).length, 3, 'تعريف + نداءان (المسارَان)');
  const config = read('public/js/core/system-config.js');
  const log = config.slice(config.indexOf('async logSettingChanges('), config.indexOf('async logSettingChanges(') + 1200);
  assert.ok(log.includes('actorName') && log.includes('actorUid') && log.includes('termId'), 'السجل يحمل من غيّر والترم');
});
