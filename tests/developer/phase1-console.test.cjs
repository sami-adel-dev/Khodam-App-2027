const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..', '..');
const pkg = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8'));
const constantsSource = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const swSource = fs.readFileSync(path.join(workspace, 'public/sw.js'), 'utf8');
const systemConfigSource = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const healthServiceSource = fs.readFileSync(path.join(workspace, 'public/js/services/developer/developer-health.service.js'), 'utf8');
const devPanelSource = fs.readFileSync(path.join(workspace, 'public/js/modules/developer-panel.js'), 'utf8');

function createConsoleContext(overrides = {}) {
  const toasts = [];
  const context = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Promise,
    setTimeout: () => 0,
    navigator: {},
    location: { protocol: 'https:', host: 'khodam-app-39d79.web.app' },
    firebaseConfig: { projectId: 'khodam-app-39d79' },
    ConnectionState: { isOnline: true },
    AuthManager: { currentUid: 'DAmrJtgAWnfFhDTMjonkm939Z0S2' },
    AppData: {
      settings: overrides.settings || {},
      students: [{ id: 's1' }],
      graduates: [],
      servants: [{ id: 'sv1' }],
      priests: [{ uid: 'p1', name: 'أبونا يوحنا' }],
      admins: [],
      activeSessions: [{ id: 'sess1', status: 'online' }],
      backupDelegations: [{ id: 'd1', status: 'active' }],
      sensitiveAuditLogs: [],
      logs: []
    },
    State: {
      currentUser: overrides.currentUser || {
        type: 'admin',
        role: 'developer',
        data: { uid: 'DAmrJtgAWnfFhDTMjonkm939Z0S2', name: 'Smart-DEV', email: 'dev@khodam.test', role: 'developer' }
      },
      lastBackupMeta: overrides.lastBackupMeta || null,
      getDashTab: (_k, d) => overrides.activeTab || d
    },
    Helpers: {
      escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      formatDateTime: (d) => d.toISOString(),
      isDeveloper: (u) => ['dev', 'developer'].includes(String(u?.role || u?.data?.role || '').toLowerCase()),
      /* الأوامر المعروضة على المطور تُبنى من المشروع الفعّال، والمشروع في هذا
         السياق هو المدمج */
      firebaseProjectId: () => 'khodam-app-39d79'
    },
    BackupRestore: {
      hasRecentCompleteBackup: () => false
    },
    renderNestedTabs: (sections, active) => sections.map(s => `[${s.key}${s.key === active ? '*' : ''}]`).join(' '),
    showToast: (msg, type) => toasts.push({ msg, type }),
    document: { getElementById: () => null }
  });

  vm.runInContext(constantsSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(healthServiceSource, context);
  vm.runInContext(devPanelSource, context);
  return { context, toasts };
}

test('one app version across package.json, constants.js and the service worker cache', () => {
  /* الرقم يُقرأ من مصدره، فلا يعود الاختبار يثبّت نسخة قديمة في الكود */
  const version = pkg.version;
  const escaped = version.replace(/\./g, '\\.');
  const { context } = createConsoleContext();
  assert.equal(vm.runInContext('APP_VERSION', context), version);
  /* اسم الكاش صار مشتقًا من SW_VERSION لا مكتوبًا مرتين: الرقم في مكان واحد،
     والاختبار يتأكد أن الاسمين يتبعانه */
  assert.match(swSource, new RegExp(`const SW_VERSION = 'v${escaped}'`));
  assert.match(swSource, /const CACHE_NAME = `khodam-servants-\$\{SW_VERSION\}`/);
  assert.match(swSource, /const DYNAMIC_CACHE = `khodam-servants-static-\$\{SW_VERSION\}`/);
});

test('SystemConfig provides runtimeControls defaults, overrides, and setting inspection entries', () => {
  const { context } = createConsoleContext({
    settings: {
      currentTerm: 'الترم الثاني',
      runtimeControls: {
        maintenanceMode: { enabled: true, message: 'صيانة مجدولة' },
        readOnlyMode: { enabled: false },
        featureFlags: { enableExcelImport: false }
      }
    }
  });
  assert.equal(vm.runInContext('SystemConfig.isMaintenanceMode()', context), true);
  assert.equal(vm.runInContext('SystemConfig.isReadOnlyMode()', context), false);
  assert.equal(vm.runInContext('SystemConfig.featureFlag("enableExcelImport")', context), false);
  assert.equal(vm.runInContext('SystemConfig.featureFlag("enableReportsExport")', context), true);

  const entries = JSON.parse(vm.runInContext('JSON.stringify(SystemConfig.inspectSettingEntries())', context));
  const termEntry = entries.find(e => e.key === 'currentTerm');
  assert.equal(termEntry.currentValue, 'الترم الثاني');
  assert.equal(termEntry.source, 'Firestore (settings/main)');
});

test('DeveloperHealthService builds per-service status and open alerts without fake healthy claims', async () => {
  const { context } = createConsoleContext({
    settings: { runtimeControls: { readOnlyMode: { enabled: true, message: 'مغلق للمراجعة' } } }
  });
  const snapshot = await vm.runInContext('DeveloperHealthService.collectOverviewSnapshot()', context);
  assert.equal(snapshot.projectId, 'khodam-app-39d79');
  assert.equal(snapshot.version, pkg.version);
  assert.equal(snapshot.services.auth.status, 'active');
  assert.equal(snapshot.services.firestore.status, 'reachable');
  assert.ok(snapshot.checkedAt);
  assert.ok(snapshot.alerts.some(a => a.title.includes('القراءة فقط')));
  assert.ok(snapshot.alerts.some(a => a.title.includes('نسخة احتياطية')));
});

test('DeveloperPanel exposes 12 sections, normalizes legacy tabs, and restricts access to developers', () => {
  const { context } = createConsoleContext({ activeTab: 'configuration' });
  const sectionCount = vm.runInContext('DEVELOPER_SECTIONS.length', context);
  assert.equal(sectionCount, 12);
  assert.equal(vm.runInContext('DeveloperPanel._normalizeTab("summary")', context), 'overview');
  assert.equal(vm.runInContext('DeveloperPanel._normalizeTab("reset_system")', context), 'destructive');

  const configHtml = vm.runInContext('DeveloperPanel.render()', context);
  assert.match(configHtml, new RegExp(`v${pkg.version.replace(/\./g, '\\.')}`));
  assert.match(configHtml, /Feature Flags/);
  assert.match(configHtml, /SystemConfig/);

  const nonDev = createConsoleContext({
    currentUser: { type: 'admin', role: 'priest', data: { uid: 'p1', role: 'priest' } }
  });
  const deniedHtml = vm.runInContext('DeveloperPanel.render()', nonDev.context);
  assert.match(deniedHtml, /غير مصرح/);
});
