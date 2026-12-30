/* أمر حذف بيشاور على المشروع الغلط أخطر من أي خطأ ظاهر: اللي بينسخه مش هيشك
   فيه. أوامر السكربتات التي تُعرض على المطور تُبنى من المشروع الفعّال، والرقم
   الثابت ممنوع في أي مكان غير الإعداد المدمج. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');
/* الرقم المدمج يُقرأ من الإعداد نفسه: تغيير المشروع لا يفشل الاختبار،
   والقاعدة التي يحرسها تبقى: الرقم لا يتكرر خارج core/config.js */
const BUNDLED_ID = read('public/js/core/config.js').match(/projectId:\s*"([^"]+)"/)?.[1];
const LIVE_ID = 'another-church-42';

function jsFiles(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) jsFiles(full, found);
    else if (entry.name.endsWith('.js')) found.push(full);
  }
  return found;
}

test('the bundled project id lives in the config file only', () => {
  const offenders = jsFiles(path.join(workspace, 'public/js'))
    .filter(file => !file.endsWith(path.join('core', 'config.js')))
    .filter(file => fs.readFileSync(file, 'utf8').includes(BUNDLED_ID))
    .map(file => path.relative(workspace, file));
  assert.deepEqual(offenders, [], `الرقم الثابت رجع في: ${offenders.join('، ')}`);
});

test('Helpers.firebaseProjectId reads the live config, not a constant', () => {
  const sandbox = { console, setTimeout, clearTimeout, Date };
  sandbox.window = sandbox;
  sandbox.firebaseConfig = { projectId: LIVE_ID };
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/utils/helpers.js')}\nglobalThis.__H = Helpers;`, sandbox, { filename: 'helpers.js' });
  assert.equal(sandbox.__H.firebaseProjectId(), LIVE_ID);
  sandbox.firebaseConfig = {};
  assert.equal(sandbox.__H.firebaseProjectId(), '');
});

test('the destructive command shown to the developer names the live project', () => {
  const logs = [];
  const sandbox = {
    console, setTimeout, clearTimeout, Date,
    firebaseConfig: { projectId: LIVE_ID },
    firebaseBundledConfig: { projectId: BUNDLED_ID },
    FirebaseConfigStore: { read: () => null },
    APP_VERSION: '4.0.1',
    State: { currentUser: { type: 'admin', data: { role: 'dev', uid: 'uid_dev', name: 'مطور' } }, getDashTab: () => 'destructive', activeTab: {} },
    Helpers: new Proxy({
      isDeveloper: () => true, escapeHtml: v => String(v ?? ''),
      firebaseProjectId: () => String(sandbox.firebaseConfig?.projectId || '')
    }, {
      /* أي مساعد آخر تحتاجه الشاشة: قيمة فارغة، فلا يُسقط الاختبار نفسه
         بسبب تفاصيل عرض لا علاقة لها بالأمر الذي نقيسه */
      get: (target, prop) => (prop in target ? target[prop] : () => [])
    }),
    AppData: { students: [], servants: [], priests: [], admins: [], backupDelegations: [], activeSessions: [] },
    DB: { addLog: entry => { logs.push(entry); return Promise.resolve(); } },
    showToast: () => {},
    renderNestedTabs: () => '',
    BackupRestore: { hasRecentCompleteBackup: () => true },
    SystemConfig: { service: () => ({}), runtimeControls: () => ({ featureFlags: {} }), inspectSettingEntries: () => [] },
    ConnectionState: { isOnline: true },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/modules/developer-panel.js')}\nglobalThis.__DP = DeveloperPanel;`, sandbox, { filename: 'developer-panel.js' });
  const panel = sandbox.__DP;

  const deleteStudents = panel._renderDeleteStudents();
  assert.ok(deleteStudents.includes(`FIREBASE_PROJECT_CONFIRM=${LIVE_ID}`), 'أمر حذف الدارسين يقول المشروع الفعّال');
  assert.equal(deleteStudents.includes(`FIREBASE_PROJECT_CONFIRM=${BUNDLED_ID}`), false);

  const reset = panel._renderResetSystem();
  assert.ok(reset.includes(`RESET_CONFIRM=RESET-${LIVE_ID}`), 'أمر إعادة الضبط يقول المشروع الفعّال مرتين');

  const servants = panel._renderDeleteServants();
  assert.ok(servants.includes(`FIREBASE_PROJECT_CONFIRM=${LIVE_ID}`));
});

test('management scripts take the project from the environment, never from a literal', () => {
  const dir = path.join(workspace, 'scripts');
  const files = [];
  const walk = current => fs.readdirSync(current, { withFileTypes: true }).forEach(entry => {
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.mjs')) files.push(full);
  });
  walk(dir);
  const source = file => fs.readFileSync(file, 'utf8');
  const offenders = files
    .filter(file => !file.endsWith(path.join('scripts', 'project-id.mjs')))
    .filter(file => source(file).includes(BUNDLED_ID))
    .map(file => path.relative(workspace, file));
  assert.deepEqual(offenders, [], `رقم المشروع رجع مثبّتًا في: ${offenders.join('، ')}`);

  const shared = source(path.join(dir, 'project-id.mjs'));
  assert.ok(shared.includes('process.env.FIREBASE_PROJECT_ID'), 'الرقم من البيئة');
  /* الرجوع بقى على نفس المشروع المدمج: القديم أرشيف معزول، وماينفعش يكون
     افتراضيًا لسكربت بيكتب — وإلا أمر إدارة بلا متغيّر بيئة يكتب في الأرشيف */
  assert.ok(shared.includes(`DEFAULT_PROJECT_ID = '${BUNDLED_ID}'`), 'الرجوع على المشروع المدمج نفسه');
  assert.ok(!shared.includes("DEFAULT_PROJECT_ID = 'khodam-app-39d79'"), 'والقديم مبقاش افتراضيًا');
  const legacyDefaults = files
    .filter(file => /DEFAULT_PROJECT_ID\s*=\s*['"]khodam-app-39d79['"]/.test(source(file)))
    .map(file => path.relative(workspace, file));
  assert.deepEqual(legacyDefaults, [], `الرقم القديم لسه افتراضيًا في: ${legacyDefaults.join('، ')}`);
  const readers = files.filter(file => source(file).includes("from './project-id.mjs'") || source(file).includes("from '../project-id.mjs'"));
  assert.ok(readers.length >= 10, `السكربتات تقرأ من المصدر الواحد (${readers.length})`);
});

test('the new project alias exists, and the CSP names no single project', () => {
  const firebaserc = JSON.parse(read('.firebaserc'));
  assert.ok(Object.prototype.hasOwnProperty.call(firebaserc.projects, 'v5'), 'alias v5 محجوز للمشروع الجديد');
  const hosting = read('firebase.json');
  assert.ok(!hosting.includes('khodam-app-39d79'), 'لا نطاق مشروع مثبّت في رؤوس الـhosting');
  assert.ok(hosting.includes("frame-src 'self' https://*.firebaseapp.com"), 'النطاق يقرأ من الإعداد');
});
