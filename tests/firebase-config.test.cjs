/* إعداد Firebase: المحفوظ على الجهاز يحكم، وإلا المدمج. إعداد ناقص أو محفوظ
   تالف لا يُستخدم أبدًا، لأن التهيئة بإعداد ناقص تعطي شاشة بيضاء بلا رسالة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const workspace = path.resolve(__dirname, '..');
const configUrl = pathToFileURL(path.join(workspace, 'public/js/core/config.js')).href;

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    _map: map
  };
}

async function loadConfig() {
  return import(`${configUrl}?t=${Date.now()}${Math.random()}`);
}

const OTHER = {
  apiKey: 'AIza-other', authDomain: 'other-church.firebaseapp.com',
  projectId: 'other-church-123', appId: '1:1:web:abc',
  storageBucket: 'other-church-123.firebasestorage.app'
};

test('without a stored config the bundled one is used', async () => {
  globalThis.localStorage = makeStorage();
  const cfg = await loadConfig();
  assert.equal(cfg.resolveFirebaseConfig().projectId, cfg.BUNDLED_FIREBASE_CONFIG.projectId);
  assert.equal(cfg.firebaseConfigSourceLabel(), 'مدمج مع الإصدار');
});

test('a saved config wins, and the previous one is kept for going back', async () => {
  globalThis.localStorage = makeStorage();
  const cfg = await loadConfig();
  const first = cfg.saveStoredFirebaseConfig(OTHER, { savedBy: 'الأب أنطونيوس' });
  assert.equal(first.config.projectId, 'other-church-123');
  assert.equal(first.previous.projectId, cfg.BUNDLED_FIREBASE_CONFIG.projectId, 'المدمج محفوظ كسابق');
  assert.equal(cfg.resolveFirebaseConfig().projectId, 'other-church-123');
  assert.equal(cfg.firebaseConfigSourceLabel(), 'محفوظ على هذا الجهاز');

  /* الرجوع: الإعداد السابق يُستعاد ويصبح هو الحالي */
  cfg.restorePreviousFirebaseConfig();
  assert.equal(cfg.resolveFirebaseConfig().projectId, cfg.BUNDLED_FIREBASE_CONFIG.projectId);
});

test('clearing the stored config returns to the bundled project', async () => {
  globalThis.localStorage = makeStorage();
  const cfg = await loadConfig();
  cfg.saveStoredFirebaseConfig(OTHER);
  cfg.clearStoredFirebaseConfig();
  assert.equal(cfg.resolveFirebaseConfig().projectId, cfg.BUNDLED_FIREBASE_CONFIG.projectId);
});

test('a broken or incomplete stored config never replaces the bundled one', async () => {
  const cfg = await loadConfig();

  globalThis.localStorage = makeStorage({ 'khodam.firebaseConfig.v1': '{not json' });
  assert.equal(cfg.readStoredFirebaseConfig(), null);
  assert.equal(cfg.resolveFirebaseConfig().projectId, cfg.BUNDLED_FIREBASE_CONFIG.projectId);

  globalThis.localStorage = makeStorage({
    'khodam.firebaseConfig.v1': JSON.stringify({ config: { apiKey: 'x', projectId: 'only-two' } })
  });
  assert.equal(cfg.resolveFirebaseConfig().projectId, cfg.BUNDLED_FIREBASE_CONFIG.projectId, 'الحقول الناقصة لا تُستخدم');

  globalThis.localStorage = makeStorage({
    'khodam.firebaseConfig.v1': JSON.stringify({ config: { ...OTHER, projectId: 'AB' } })
  });
  assert.equal(cfg.isValidFirebaseConfig({ ...OTHER, projectId: 'AB' }), false, 'معرّف مشروع غير صالح يُرفض');
});

test('saving refuses an incomplete project config', async () => {
  globalThis.localStorage = makeStorage();
  const cfg = await loadConfig();
  assert.throws(() => cfg.saveStoredFirebaseConfig({ projectId: 'only-this' }), /غير مكتمل/);
});

test('going back leaves a marker on the device, so the restore is not lost', async () => {
  globalThis.localStorage = makeStorage();
  const cfg = await loadConfig();
  cfg.saveStoredFirebaseConfig(OTHER);
  assert.equal(cfg.readRestoreMarker(), null);
  cfg.restorePreviousFirebaseConfig();
  const marker = cfg.readRestoreMarker();
  assert.ok(marker, 'الرجوع يكتب علامة على الجهاز');
  assert.equal(marker.from, 'other-church-123');
  assert.equal(marker.to, cfg.BUNDLED_FIREBASE_CONFIG.projectId);
  cfg.clearRestoreMarker();
  assert.equal(cfg.readRestoreMarker(), null);
});

test('the exported file carries the web config only, and imports back the same project', async () => {
  globalThis.localStorage = makeStorage();
  const cfg = await loadConfig();
  cfg.saveStoredFirebaseConfig(OTHER, { savedBy: 'مطور' });
  const payload = cfg.exportFirebaseConfigPayload({ exportedBy: 'الأب أنطونيوس' });
  const parsedFile = JSON.parse(payload);
  assert.equal(parsedFile.type, 'khodam-firebase-config');
  assert.equal(parsedFile.version, 1);
  assert.equal(parsedFile.projectId, 'other-church-123');
  assert.deepEqual(Object.keys(parsedFile.config).sort(), Object.keys(OTHER).sort(), 'لا حقول زيادة في الملف');

  const imported = cfg.parseImportedFirebaseConfig(payload);
  assert.equal(imported.ok, true);
  assert.equal(imported.config.projectId, 'other-church-123');
  assert.equal(imported.meta.exportedBy, 'الأب أنطونيوس');
});

test('importing refuses a foreign file, a broken file, or an incomplete config', async () => {
  const cfg = await loadConfig();
  assert.match(cfg.parseImportedFirebaseConfig('{oops').error, /JSON/);
  assert.match(cfg.parseImportedFirebaseConfig(JSON.stringify({ type: 'backup', config: OTHER })).error, /ليس ملف إعداد/);
  const incomplete = JSON.stringify({ type: 'khodam-firebase-config', config: { projectId: 'only-this' } });
  assert.match(cfg.parseImportedFirebaseConfig(incomplete).error, /ناقص/);
});

test('the running config is exposed to the screens instead of a hardcoded id', () => {
  const firebaseSource = fs.readFileSync(path.join(workspace, 'public/js/core/firebase.js'), 'utf8');
  assert.match(firebaseSource, /window\.firebaseConfig = firebaseConfig/);
  assert.match(firebaseSource, /window\.firebaseConfigSource = firebaseConfigSourceLabel\(\)/);
});
