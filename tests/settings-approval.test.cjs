/* الحفظ الموحّد للإعدادات: الأب الكاهن يكتب ويعتمد مباشرة، وأمين الخدمة يرسل
   مسودة تصل إلى الأب الكاهن. القرار (سامي، ٢٥ ديسمبر): بيانات الخدمة والقوائم
   والبيانات تبقى مسودة → اعتماد، لا كتابة نافذة من غير اعتماد. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function boot({ role, uid = 'u1' }) {
  const writes = [];   /* ما كُتب على الإعدادات */
  const docs = [];     /* ما كُتب على طابور المسودات */
  const sandbox = {
    console, JSON, Object, Array, String, Number, Date, Math, Promise, Set, Map, Boolean,
    AppData: { settingsDrafts: [], priests: [], admins: [], servants: [], students: [], settings: {} },
    State: { currentUser: { role, uid, data: { name: `مستخدم ${role}`, role, uid } } },
    SettingsRegistry: {
      get: key => ({ key, label: key, scope: 'global', type: 'object' }),
      validate: () => ({ ok: true }),
      affectsOf: () => [],
      studentSignalFor: () => false
    },
    db: {},
    doc: (database, collection, id) => ({ collection, id }),
    setDoc: async (ref, data) => { docs.push({ ref, data }); return data; },
    DB: {
      setSettingsConfirmed: async patch => { writes.push(patch); return patch; },
      pushNotifications: async () => [],
      addLog: async () => {}
    },
    auth: { currentUser: { uid } }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/settings-draft.service.js')}\nglobalThis.SettingsDraft = SettingsDraft;`, sandbox);
  return { SettingsDraft: sandbox.SettingsDraft, writes, docs };
}

test('the priest writes and approves in one step: no queue, no second approval', async () => {
  const box = boot({ role: 'priest' });
  const result = await box.SettingsDraft.submit({ key: 'serviceInfo', value: { serviceName: 'خدمة' } });
  assert.equal(result.mode, 'direct');
  assert.equal(box.writes.length, 1, 'كُتبت القيمة مرة واحدة');
  assert.equal(box.writes[0].serviceInfo.serviceName, 'خدمة');
  assert.equal(box.docs.length, 0, 'ولا مسودة في الطابور');
});

test('the service manager sends a draft instead of writing: nothing changes until approval', async () => {
  const box = boot({ role: 'service_manager' });
  const result = await box.SettingsDraft.submit({ key: 'serviceInfo', value: { serviceName: 'خدمة' }, reason: 'تعديل الاسم' });
  assert.equal(result.mode, 'draft');
  assert.equal(box.writes.length, 0, 'لا كتابة على الإعدادات');
  assert.equal(box.docs.length, 1, 'مسودة واحدة في الطابور');
  assert.equal(box.docs[0].data.status, 'pending_priest', 'أمين الخدمة يذهب طلبه للأب الكاهن مباشرة');
  assert.equal(box.docs[0].data.key, 'serviceInfo');
  assert.equal(box.docs[0].data.value.serviceName, 'خدمة');
});

test('the lookups list follows the same path: draft for the manager, direct for the priest', async () => {
  const manager = boot({ role: 'service_manager' });
  const draft = await manager.SettingsDraft.submit({ key: 'lookups', value: { statuses: { active: ['نشط'] } } });
  assert.equal(draft.mode, 'draft');
  assert.equal(manager.writes.length, 0);
  assert.equal(manager.docs[0].data.key, 'lookups');

  const priest = boot({ role: 'priest' });
  const direct = await priest.SettingsDraft.submit({ key: 'lookups', value: { statuses: { active: ['نشط'] } } });
  assert.equal(direct.mode, 'direct');
  assert.equal(priest.writes[0].lookups.statuses.active[0], 'نشط');
});

test('a role that may neither edit nor propose is refused, and nothing is written', async () => {
  const box = boot({ role: 'servant' });
  await assert.rejects(() => box.SettingsDraft.submit({ key: 'serviceInfo', value: {} }), /صلاحية/);
  assert.equal(box.writes.length, 0);
  assert.equal(box.docs.length, 0);
});

test('the assistant manager proposes, and the request waits for the service manager first', async () => {
  const box = boot({ role: 'assistant_service_manager' });
  const result = await box.SettingsDraft.submit({ key: 'lookups', value: {} });
  assert.equal(result.mode, 'draft');
  assert.equal(box.docs[0].data.status, 'pending_manager', 'المساعد يحتاج تحويل أمين الخدمة أولًا');
});
