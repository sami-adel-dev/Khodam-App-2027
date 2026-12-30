/* تغيير مشروع Firebase يُسجَّل في التدقيق: القاعدة القديمة تبقى مقروءة لمن
   يراجع، ويُقال للمطور على أي مشروع هو شغال. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/modules/developer-panel.js'), 'utf8');

function makeContext({ stored = null } = {}) {
  const store = new Map();
  if (stored) store.set('khodam.firebaseProject.last', stored);
  const logs = [];
  const toasts = [];
  const sandbox = {
    console, setTimeout, clearTimeout, Date,
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: key => { store.delete(key); }
    },
    firebaseConfig: { projectId: 'khodam-new-123', authDomain: 'khodam-new-123.firebaseapp.com' },
    APP_VERSION: '4.0.1',
    State: { currentUser: { type: 'admin', data: { role: 'dev' } }, getDashTab: () => 'configuration', activeTab: {} },
    Helpers: { isDeveloper: () => true, escapeHtml: v => String(v ?? ''), safeErrorMessage: e => String(e) },
    AppData: { students: [], servants: [], priests: [], admins: [], backupDelegations: [], activeSessions: [] },
    DB: { addLog: entry => { logs.push(entry); return Promise.resolve(); } },
    showToast: (message, kind) => { toasts.push({ message, kind }); },
    renderNestedTabs: () => '',
    SystemConfig: { service: () => ({}), runtimeControls: () => ({ featureFlags: {} }), inspectSettingEntries: () => [] },
    ConnectionState: { isOnline: true },
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${source}\nglobalThis.__DP = DeveloperPanel;`, sandbox, { filename: 'developer-panel.js' });
  return { panel: sandbox.__DP, logs, toasts, store };
}

test('a different project id produces one audit entry, the same id produces none', () => {
  const ctx = makeContext();
  assert.equal(ctx.panel.projectChangeEntry('khodam-app-39d79', 'khodam-new-123', '4.0.1').auditType, 'firebase_project_change');
  assert.equal(ctx.panel.projectChangeEntry('khodam-app-39d79', 'khodam-app-39d79', '4.0.1'), null);
  assert.equal(ctx.panel.projectChangeEntry('', 'khodam-new-123', '4.0.1'), null, 'أول تشغيل على جهاز لا يُعد تغييرًا');
});

test('the change is written to the audit log once and remembered on the device', async () => {
  const ctx = makeContext({ stored: 'khodam-app-39d79' });
  const entry = await ctx.panel.noteProjectChange();
  assert.ok(entry, 'التغيير يجب أن يُسجَّل');
  assert.equal(ctx.logs.length, 1);
  assert.equal(ctx.logs[0].target, 'khodam-new-123');
  assert.ok(ctx.logs[0].details.includes('khodam-app-39d79'), 'السجل يقول من أين إلى أين');
  assert.equal(ctx.store.get('khodam.firebaseProject.last'), 'khodam-new-123');
  assert.equal(ctx.toasts.length, 1, 'المطور يُنبَّه على أي مشروع هو شغال');

  /* الثانية على نفس المشروع: لا سجل جديد ولا تنبيه متكرر */
  await ctx.panel.noteProjectChange();
  assert.equal(ctx.logs.length, 1);
  assert.equal(ctx.toasts.length, 1);
});

test('the technical settings tab shows the connected project', () => {
  const ctx = makeContext({ stored: 'khodam-new-123' });
  const html = ctx.panel._renderConfiguration();
  assert.ok(html.includes('مشروع Firebase المتصل'));
  assert.ok(html.includes('khodam-new-123'));
  assert.ok(html.includes('khodam-new-123.firebaseapp.com'));
});
