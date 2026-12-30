/* الجلسات: جهاز واحد = جلسة واحدة. كان كل دخول أو تحديث صفحة يفتح وثيقة
   جديدة في activeSessions (المعرّف كان عشوائيًا)، والعداد يزيد بلا سبب. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot() {
  const store = new Map();
  const calls = { create: 0, update: 0 };
  const local = new Map();
  const sandbox = {
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, Promise, Error,
    window: { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120', language: 'ar-EG', hardwareConcurrency: 8, platform: 'Win32' }, screen: { colorDepth: 24, width: 1920, height: 1080 } },
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' },
    localStorage: {
      getItem: key => (local.has(key) ? local.get(key) : null),
      setItem: (key, value) => local.set(key, String(value)),
      removeItem: key => local.delete(key)
    },
    auth: { currentUser: { uid: 'uid_p1' } },
    AuthManager: {},
    Helpers: { getServantAdminRoles: () => ['priest'], getServantClassGroups: () => [] },
    COLLECTIONS: { ACTIVE_SESSIONS: 'activeSessions' },
    db: {},
    doc: (database, collection, id) => ({ collection, id }),
    collection: (database, name) => ({ name }),
    setDoc: (ref, data) => { calls.create += 1; store.set(ref.id, { ...data }); return Promise.resolve(); },
    updateDoc: (ref, data) => { calls.update += 1; store.set(ref.id, { ...(store.get(ref.id) || {}), ...data }); return Promise.resolve(); },
    getDoc: ref => Promise.resolve({ exists: () => store.has(ref.id), data: () => store.get(ref.id) }),
    getDocs: () => Promise.resolve({ docs: [...store.entries()].map(([id, data]) => ({ id, ref: { id }, data: () => data })) }),
    writeBatch: () => ({ update: () => {}, commit: () => Promise.resolve() }),
    onSnapshot: () => () => {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/session.service.js')}\n;globalThis.__T = SessionTracker;`, sandbox);
  return { T: sandbox.__T, store, calls, local };
}

const user = { type: 'admin', data: { id: 'P1', uid: 'uid_p1', name: 'القس' } };

test('نفس الجهاز يدخل مرتين: وثيقة واحدة، والتانية تحديث', async () => {
  const { T, store, calls } = boot();
  await T.startSession(user);
  await T.startSession(user);
  assert.equal(store.size, 1, 'جهاز واحد = وثيقة واحدة');
  assert.equal(calls.create, 1, 'إنشاء واحد');
  assert.equal(calls.update, 1, 'والدخول التاني تحديث');
});

test('مغادرة الصفحة لا تمسح معرّف الجلسة، والخروج يمسحه', async () => {
  const { T, local } = boot();
  await T.startSession(user);
  const id = local.get('habib_session_id');
  assert.ok(id, 'المعرّف محفوظ بعد الدخول');
  T.pauseSession();
  assert.equal(local.get('habib_session_id'), id, 'تحديث الصفحة لا يفتح جلسة جديدة');
  await T.endSession();
  assert.equal(local.get('habib_session_id'), undefined, 'الخروج الحقيقي ينهي الجلسة');
});

test('جهاز تاني = صف تاني، والبصمة هي المفتاح', async () => {
  const first = boot();
  await first.T.startSession(user);
  const second = boot();
  second.local.set('habib_device_fp', 'dev_other');
  await second.T.startSession(user);
  assert.notEqual([...first.store.keys()][0], [...second.store.keys()][0], 'بصمتان مختلفتان = جلستان');
  assert.match([...first.store.keys()][0], /^sess_uid_p1_dev_/, 'المعرّف مبني على المستخدم والبصمة');
});

test('الجلسة الباهتة لا تُحسب نشطة، والحيّة تُحسب', () => {
  const { T } = boot();
  const now = Date.now();
  assert.equal(T.isSessionActive({ isActive: true, lastSeen: new Date(now - 10000).toISOString() }), true);
  assert.equal(T.isSessionActive({ isActive: true, lastSeen: new Date(now - 600000).toISOString() }), false);
  assert.equal(T.isSessionActive({ isActive: false, lastSeen: new Date(now).toISOString() }), false);
});

test('شاشة «أجهزتي وجلساتي» تعرض الحيّة فقط، وسطرًا واحدًا لكل جهاز', () => {
  const page = read('public/js/ui/account-page.js');
  const fn = page.slice(page.indexOf('function getMyActiveSessions('), page.indexOf('async function endMyOtherSession('));
  assert.ok(fn.includes('SessionTracker.isSessionActive'), 'الحيّة فقط تُحسب');
  assert.ok(fn.includes('deviceFingerprint'), 'وسطر واحد لكل بصمة جهاز');
  const app = read('public/js/app.js');
  assert.ok(app.includes('SessionTracker.pauseSession()'), 'مغادرة الصفحة توقف مؤقتًا ولا تنهي');
  assert.ok(!app.includes('beforeunload\', () => { SessionTracker.endSession()'), 'مافيش إنهاء جلسة عند كل تحديث صفحة');
});
