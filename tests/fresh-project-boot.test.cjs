/* مشروع جديد فاضي: غياب وثيقة الإعدادات ليس فشل قراءة.
   كان يُعلَّم فشلًا فيرفع شريط «تعذر تحميل البيانات» ويُسقط تحميل البيانات
   كله على قاعدة فاضية — وهي حالة أول تشغيل بالظبط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function boot({ settings = null, settingsMissing = false } = {}) {
  const readFailures = [];
  const calls = { marked: 0, rendered: 0 };
  const sandbox = {
    console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise
  };
  sandbox.window = sandbox;
  sandbox.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  sandbox.navigator = { onLine: true };
  sandbox.showToast = () => {};
  sandbox.showLoading = () => {};
  sandbox.hideLoading = () => {};
  sandbox.renderApp = () => { calls.rendered += 1; };
  sandbox.State = { currentUser: { type: 'admin', role: 'priest', data: { role: 'priest', uid: 'u1' } }, currentPage: 'dashboard', activeTab: {} };
  sandbox.AuthManager = { currentUid: 'u1' };
  /* مساعد عام: ما يطلبه التحميل من Helpers لا يخصّ ما نقيسه هنا */
  sandbox.Helpers = new Proxy({
    escapeHtml: v => String(v ?? ''),
    isDeveloper: () => false
  }, { get: (target, prop) => (prop in target ? target[prop] : () => []) });
  sandbox.SystemConfig = new Proxy({}, { get: () => () => ({}) });
  sandbox.ConnectionState = {
    markReadFailure: () => { calls.marked += 1; },
    markReadSuccess: () => {},
    setSyncing: () => {}
  };
  const list = async () => [];
  sandbox.DB = new Proxy({
    readFailures,
    settingsMissing,
    getSettings: async () => settings,
    KEYS: { STUDENTS: 'students' },
    setSession: () => {}
  }, {
    get: (target, prop) => {
      if (prop in target) return target[prop];
      if (typeof prop === 'string' && /^(get|listenTo)/.test(prop)) return list;
      return () => {};
    }
  });
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/core/app-data.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  return { sandbox, calls };
}

test('a virgin project boots on the built-in defaults instead of failing', async () => {
  const { sandbox, calls } = boot({ settings: null, settingsMissing: true });
  await vm.runInContext('AppData.loadAll()', sandbox);
  const out = vm.runInContext(`JSON.stringify({
    firstRun: AppData.firstRun,
    loadFailed: AppData.loadFailed,
    loaded: AppData.settingsLoaded,
    term: AppData.settings.academicYear,
    hasStructure: Boolean(AppData.settings.academicStructure && AppData.settings.academicStructure.bookCycles)
  })`, sandbox);
  const state = JSON.parse(out);
  assert.equal(state.firstRun, true, 'يُعلَن أنه أول تشغيل');
  assert.equal(state.loadFailed, false, 'ولا يُعلَن فشل تحميل');
  assert.equal(state.loaded, true, 'البيانات حُمّلت');
  assert.equal(state.hasStructure, true, 'والافتراضي فيه دورات الكتب');
  assert.equal(calls.marked, 0, 'ولا شريط «تعذر التحميل»');
  assert.equal(calls.rendered, 0, 'ولا إعادة رسم لشريط فشل');
});

test('a real settings read failure still stops the boot and says why', async () => {
  const { sandbox, calls } = boot({ settings: null, settingsMissing: false });
  await vm.runInContext('AppData.loadAll()', sandbox);
  const out = JSON.parse(vm.runInContext('JSON.stringify({ firstRun: AppData.firstRun, loadFailed: AppData.loadFailed, loaded: AppData.settingsLoaded })', sandbox));
  assert.notEqual(out.firstRun, true, 'ليس أول تشغيل');
  assert.equal(out.loadFailed, true, 'الفشل الحقيقي يُعلَن');
  assert.equal(out.loaded, false, 'ولا تُبنى إعدادات مخمَّنة');
  assert.ok(calls.marked >= 1, 'والشريط يظهر');
});

test('a missing settings document is not counted as a read failure', () => {
  const service = read('public/js/services/database.service.js');
  const body = service.slice(service.indexOf('async getSettings()'), service.indexOf('async getSettingsFromServer'));
  assert.ok(body.includes('this.settingsMissing = true'), 'الغياب يُعلَم');
  assert.ok(!body.includes('_markReadFailure(COLLECTIONS.SETTINGS);\n      return null;'), 'ولا يُعلَن فشل قراءة');
  const appData = read('public/js/core/app-data.js');
  assert.ok(appData.includes('DB.settingsMissing'), 'والتحميل يقرأ العلامة');
  assert.ok(appData.includes('firstRun'), 'ويُعلن أول تشغيل');
});
