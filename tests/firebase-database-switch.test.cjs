/* الرجوع لازمة في مكانين: لوحة المطور وشاشة الدخول. لو الإعداد الجديد بيشاور
   على قاعدة بايظة، شاشة الدخول هي الطريق الوحيد للرجوع. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function makePanel({ stored = null } = {}) {
  const logs = [];
  const toasts = [];
  const sandbox = {
    console, setTimeout, clearTimeout, Date,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    firebaseConfig: { projectId: stored ? stored.config.projectId : 'khodam-app-39d79' },
    firebaseBundledConfig: { projectId: 'khodam-app-39d79' },
    FirebaseConfigStore: {
      read: () => stored,
      clear: () => { sandbox.__cleared = true; },
      restorePrevious: () => { sandbox.__restored = true; }
    },
    APP_VERSION: '4.0.1',
    State: { currentUser: { type: 'admin', data: { role: 'dev', name: 'مطور' } }, getDashTab: () => 'configuration', activeTab: {} },
    Helpers: { isDeveloper: () => true, escapeHtml: v => String(v ?? '') },
    AppData: { students: [], servants: [], priests: [], admins: [], backupDelegations: [], activeSessions: [] },
    DB: { addLog: entry => { logs.push(entry); return Promise.resolve(); } },
    showToast: (message, kind) => { toasts.push({ message, kind }); },
    renderNestedTabs: () => '',
    confirm: () => true,
    location: { reload: () => { sandbox.__reloaded = true; } },
    SystemConfig: { service: () => ({}), runtimeControls: () => ({ featureFlags: {} }), inspectSettingEntries: () => [] },
    ConnectionState: { isOnline: true },
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    showModal: html => { sandbox.__modal = html; },
    closeModal: () => { sandbox.__closed = true; },
    auth: { currentUser: { email: 'dev@e2e.test' } },
    EmailAuthProvider: { credential: (email, password) => ({ email, password }) },
    reauthenticateWithCredential: async (user, credential) => {
      if (credential.password !== 'right-password') throw Object.assign(new Error('wrong'), { code: 'auth/wrong-password' });
      sandbox.__reauthenticated = true;
      return true;
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/modules/developer-panel.js')}\nglobalThis.__DP = DeveloperPanel;`, sandbox, { filename: 'developer-panel.js' });
  return { panel: sandbox.__DP, sandbox, logs, toasts };
}

test('with no stored config the panel says so and offers no rollback button', () => {
  const { panel } = makePanel();
  const html = panel._renderDatabaseSwitchCard();
  assert.ok(html.includes('الإعداد المدمج'));
  assert.equal(html.includes('restorePreviousDatabase()'), false);
});

test('with a stored config the panel shows the current project and the way back', () => {
  const { panel } = makePanel({ stored: { config: { projectId: 'new-church-1' }, previous: { projectId: 'khodam-app-39d79' }, savedAt: '2026-12-26T19:00:00.000Z' } });
  const html = panel._renderDatabaseSwitchCard();
  assert.ok(html.includes('new-church-1'));
  assert.ok(html.includes('restorePreviousDatabase()'));
  assert.ok(html.includes('khodam-app-39d79'), 'يقول إلى أين يرجع');
});

test('clearing the device config logs the act and reloads', () => {
  const { panel, logs, sandbox } = makePanel({ stored: { config: { projectId: 'new-church-1' }, previous: null } });
  panel.clearStoredFirebaseProject();
  assert.equal(sandbox.__cleared, true);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].auditType, 'firebase_project_clear');
});

test('the login screen carries the same way back', () => {
  const home = read('public/js/ui/home.js');
  assert.match(home, /renderLoginDatabaseRecovery\(\)/, 'شاشة الدخول تعرض الرجوع');
  assert.match(home, /function restorePreviousDatabase\(\)/);
  assert.match(home, /FirebaseConfigStore\.restorePrevious\(\)/);
  const app = read('public/js/app.js');
  assert.match(app, /restorePreviousDatabase,/, 'الزر في HTML ينادي دالة معرّفة على window');
});

test('the recovery block only appears when the device is on a stored config', () => {
  const home = read('public/js/ui/home.js');
  const body = (home.match(/function renderLoginDatabaseRecovery\(\)[\s\S]*?\n\}/) || [])[0] || '';
  assert.ok(body.includes('if (!stored) return \'\';'), 'بلا إعداد محفوظ لا يظهر شيء');
  assert.ok(body.includes('stored.previous'), 'ويقول إلى أين يرجع');
});

test('the switch asks for the password before it does anything', () => {
  const { panel, sandbox } = makePanel();
  assert.match(read('public/js/modules/developer-panel.js'), /showModal\(/);
  panel._pendingSwitch = null;
  return panel.confirmSwitchWithPassword().then(() => {
    assert.equal(sandbox.__reauthenticated, undefined, 'بلا تبديل معلّق لا إعادة تحقق');
  });
});

test('a wrong password stops the switch, a right one lets it through', async () => {
  const { panel, sandbox, logs } = makePanel();
  const elements = { devSwitchPassword: { value: '' }, devSwitchPasswordError: { textContent: '', style: {} } };
  sandbox.document.getElementById = id => elements[id] || null;

  panel._pendingSwitch = { config: { projectId: 'new-church-1' }, readiness: { items: [] }, previous: 'khodam-app-39d79' };
  elements.devSwitchPassword.value = 'wrong-password';
  await panel.confirmSwitchWithPassword();
  assert.equal(elements.devSwitchPasswordError.textContent, 'كلمة المرور غير صحيحة');
  assert.equal(logs.length, 0, 'لا سجل ولا تبديل بكلمة مرور غلط');

  elements.devSwitchPassword.value = 'right-password';
  await panel.confirmSwitchWithPassword();
  assert.equal(sandbox.__reauthenticated, true);
  assert.equal(logs.length, 1, 'بعد التحقق يُكتب سجل التبديل');
  assert.equal(logs[0].auditType, 'firebase_project_switch');
});

test('the login-screen restore is written to the audit log on the next good session', () => {
  const home = read('public/js/ui/home.js');
  assert.match(home, /async function flushDatabaseAuditMarker\(\)/);
  assert.match(home, /auditType: 'firebase_project_restore'/);
  assert.match(home, /FirebaseConfigStore\.clearRestoreMarker\(\)/);
  const workflows = read('public/js/services/workflows.js');
  assert.match(workflows, /flushDatabaseAuditMarker\(\)/, 'يُفرَّغ بعد تحميل البيانات في أول جلسة ناجحة');
});
