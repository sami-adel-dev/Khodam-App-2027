/* مجموعة لم تُنشر قواعدها بعد (permission-denied) ليست فشل قراءة:
   لا ترفع شريط «تعذر تحميل البيانات»، ولا تُعلن انقطاعًا. أي خطأ آخر يبقى فشلًا. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function boot({ error }) {
  const marked = [];
  const sandbox = {
    console,
    AppData: {},
    State: { currentUser: { type: 'admin', data: { uid: 'u1' } } },
    AuthManager: { currentUid: 'u1' },
    COLLECTIONS: { GRADUATION_REQUESTS: 'graduationRequests' },
    KEYS: {},
    ConnectionState: { markReadFailure: () => {} },
    getDocs: async () => { throw error; },
    collection: () => ({}),
    db: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    JSON, Promise, Date, Math, Object, Array, String, Number, console
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/database.service.js')}\nglobalThis.DB = DB;`, sandbox);
  sandbox.DB._markReadFailure = name => marked.push(name);
  return { DB: sandbox.DB, marked };
}

const denied = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
const offline = Object.assign(new Error('network down'), { code: 'unavailable' });

test('a collection whose rules are not deployed yet reads empty without raising a load failure', async () => {
  const box = boot({ error: denied });
  assert.deepEqual(await box.DB.getSettingsDrafts(), []);
  assert.deepEqual(await box.DB.getGraduationRequests(), []);
  assert.deepEqual(box.marked, [], 'لا فشل معلن: الشريط لا يظهر');
});

test('a real read failure still raises the banner', async () => {
  const box = boot({ error: offline });
  await box.DB.getSettingsDrafts();
  assert.deepEqual(box.marked, ['settingsDrafts'], 'الانقطاع يبقى فشلًا');
  box.marked.length = 0;
  await box.DB.getGraduationRequests();
  assert.equal(box.marked.length, 1, 'والقراءة الأخرى كذلك');
});
