/* حفظ settings/main: رفع الإصدار يحدث مرة واحدة للعملية، ولا يحدث لحفظ لا يغيّر
   شيئًا، والتعارض يُحمل معه أرقامه (أي إصدار في الصفحة وأي إصدار على الخادم). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot(serverDoc) {
  const writes = [];
  const cache = new Map();
  const doc0 = { ...serverDoc };
  const sandbox = {
    console, JSON, Object, Array, String, Number, Boolean, Set, Map, Date, Math, Promise, Error, parseFloat, isNaN,
    db: {},
    COLLECTIONS: { SETTINGS: 'settings' },
    doc: (database, collection, id) => ({ collection, id }),
    getDocFromServer: () => Promise.resolve({ exists: () => true, data: () => ({ ...doc0 }) }),
    setDoc: (ref, patch) => { writes.push(JSON.parse(JSON.stringify(patch))); Object.assign(doc0, JSON.parse(JSON.stringify(patch))); return Promise.resolve(); },
    waitForPendingWrites: () => Promise.resolve(),
    localStorage: {
      getItem: key => (cache.has(key) ? cache.get(key) : null),
      setItem: (key, value) => cache.set(key, String(value)),
      removeItem: key => cache.delete(key)
    },
    SettingsGuard: { assert: () => ({ ok: true, errors: [], unknown: [] }) },
    SettingsStore: {
      bumpVersion: version => {
        const [major, minor] = String(version || '0').split('.');
        return `${Number(major) || 1}.${(Number(minor) || 0) + 1}`;
      }
    },
    SystemConfig: { logSettingChanges: () => Promise.resolve({ count: 0 }) },
    AppData: { settings: {} },
    State: { currentUser: null }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/database.service.js')}\n;globalThis.__DB = DB;`, sandbox);
  return { DB: sandbox.__DB, writes, doc0 };
}

test('حفظ لا يغيّر شيئًا لا يكتب ولا يرفع الإصدار', async () => {
  const { DB, writes } = boot({ settingsVersion: '1.19', termCatalog: [{ id: 'T2' }] });
  const result = await DB.setSettingsConfirmed({ settingsVersion: '1.19', termCatalog: [{ id: 'T2' }] });
  assert.equal(writes.length, 0, 'مافيش كتابة');
  assert.equal(result.settingsVersion, '1.19', 'والإصدار كما هو');
});

test('حفظ فيه تغيير حقيقي يرفع الإصدار خطوة واحدة', async () => {
  const { DB, writes } = boot({ settingsVersion: '1.19', termCatalog: [{ id: 'T2' }] });
  const result = await DB.setSettingsConfirmed({ termCatalog: [{ id: 'T2', startDate: '2027-01-09' }] });
  assert.equal(writes.length, 1, 'كتابة واحدة');
  assert.equal(writes[0].settingsVersion, '1.20', 'خطوة واحدة لا قفزة');
  assert.equal(result.settingsVersion, '1.20');
});

test('إصدار قادم من الصفحة أقدم من الخادم يُرفض، والخطأ يحمل الرقمين', async () => {
  const { DB, writes } = boot({ settingsVersion: '1.19' });
  await assert.rejects(
    () => DB.setSettingsConfirmed({ settingsVersion: '1.18', termCatalog: [] }),
    error => {
      assert.equal(error.code, 'settings-version-conflict');
      assert.equal(error.details.reason, 'stale-incoming');
      assert.equal(error.details.incoming, '1.18');
      assert.equal(error.details.serverVersion, '1.19');
      return true;
    }
  );
  assert.equal(writes.length, 0, 'ولا كتابة بعد الرفض');
});
