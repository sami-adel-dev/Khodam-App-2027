const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const workspace = path.resolve(__dirname, '..', '..');
const constantsSource = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const authEngineSource = fs.readFileSync(path.join(workspace, 'public/js/engines/authorization.engine.js'), 'utf8');
const systemConfigSource = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const securityServiceSource = fs.readFileSync(path.join(workspace, 'public/js/services/developer/developer-security.service.js'), 'utf8');
const devPanelSource = fs.readFileSync(path.join(workspace, 'public/js/modules/developer-panel.js'), 'utf8');

function createSecurityContext(overrides = {}) {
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
    firebaseConfig: { projectId: 'khodam-app-39d79' },
    ConnectionState: { isOnline: true },
    AuthManager: { currentUid: 'DAmrJtgAWnfFhDTMjonkm939Z0S2' },
    AppData: {
      settings: {},
      students: overrides.students || [{ id: 's1', uid: 'u-stu1', name: 'طالب 1' }],
      graduates: [],
      servants: overrides.servants || [{ id: 'sv1', uid: 'u-srv1', name: 'خادم 1' }],
      priests: overrides.priests || [{ uid: 'u-priest', name: 'أبونا مرقس', active: true, accountStatus: 'active' }],
      admins: overrides.admins || [],
      activeSessions: overrides.activeSessions || [],
      authorizationAssignments: overrides.assignments || [],
      finalApprovalDelegations: overrides.finalApprovalDelegations || [],
      backupDelegations: overrides.backupDelegations || [],
      sensitiveAuditLogs: overrides.sensitiveAuditLogs || [],
      logs: overrides.logs || []
    },
    State: {
      currentUser: {
        type: 'admin',
        role: 'developer',
        data: { uid: 'DAmrJtgAWnfFhDTMjonkm939Z0S2', name: 'Smart-DEV', email: 'dev@khodam.test', role: 'developer' }
      },
      lastBackupMeta: null,
      lastAuthAuditReport: null,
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
    BackupRestore: { hasRecentCompleteBackup: () => false },
    renderNestedTabs: (sections, active) => sections.map(s => `[${s.key}${s.key === active ? '*' : ''}]`).join(' '),
    showToast: () => {},
    document: { getElementById: () => null }
  });

  vm.runInContext(constantsSource, context);
  vm.runInContext(authEngineSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(securityServiceSource, context);
  vm.runInContext(devPanelSource, context);
  return context;
}

/* السكربتات التي تُختبر هنا تستورد firebase-admin. على جهاز بلا `npm install`
   تفشل بالاستيراد لا بالكود، فيُعلَن السبب بدل أن يبدو انحدارًا. */
const firebaseAdminMissing = (() => {
  try { require.resolve('firebase-admin'); return false; } catch (_) { return true; }
})();
const needsAdmin = firebaseAdminMissing ? 'يتطلب firebase-admin — شغّل npm install' : false;

test('reconcileAuthAndFirestore detects bidirectional orphans, disabled mismatches, profile UID mismatches, and verifies primary developer', { skip: needsAdmin }, async () => {
  const mod = await import(pathToFileURL(path.join(workspace, 'scripts/developer/audit-auth-firestore.mjs')).href);
  const report = mod.reconcileAuthAndFirestore({
    authUsers: [
      { uid: mod.PRIMARY_DEV_UID, email: 'dev@khodam.test', disabled: false },
      { uid: 'u-priest', email: 'priest@khodam.test', disabled: false },
      { uid: 'u-auth-only', email: 'orphan-auth@khodam.test', disabled: false },
      { uid: 'u-disabled', email: 'disabled@khodam.test', disabled: true }
    ],
    usersDocs: [
      { id: mod.PRIMARY_DEV_UID, data: { uid: mod.PRIMARY_DEV_UID, email: 'dev@khodam.test', role: 'developer', active: true, accountStatus: 'active' } },
      { id: 'u-priest', data: { uid: 'u-priest', email: 'priest@khodam.test', role: 'priest', profileId: 'u-priest', active: true, accountStatus: 'active' } },
      { id: 'u-disabled', data: { uid: 'u-disabled', email: 'disabled@khodam.test', role: 'servant', profileId: 'sv-disabled', active: true, accountStatus: 'active' } },
      { id: 'u-fs-only', data: { uid: 'u-fs-only', email: 'orphan-fs@khodam.test', role: 'student', profileId: 's-missing', active: true, accountStatus: 'active' } }
    ],
    roleCollections: {
      dev: [{ id: mod.PRIMARY_DEV_UID, data: { uid: mod.PRIMARY_DEV_UID, role: 'developer' } }],
      priest: [{ id: 'u-priest', data: { uid: 'u-priest', role: 'priest' } }],
      servants: [{ id: 'sv-disabled', data: { id: 'sv-disabled', uid: 'wrong-uid' } }],
      students: []
    }
  });

  assert.equal(report.readOnly, true);
  assert.equal(report.primaryDeveloperProtected, true);
  assert.equal(report.totals.healthyAccounts, 2);
  const codes = report.findings.map(f => f.code);
  assert.ok(codes.includes('AUTH_WITHOUT_USER_DOC'));
  assert.ok(codes.includes('USER_DOC_WITHOUT_AUTH'));
  assert.ok(codes.includes('AUTH_DISABLED_FIRESTORE_ACTIVE'));
  assert.ok(codes.includes('ROLE_PROFILE_UID_MISMATCH'));
});

test('Permission Simulator evaluates developer boundary, backup delegations, scoped assignments, and student isolation', () => {
  const now = Date.UTC(2026, 11, 8, 12, 0, 0);
  const ctx = createSecurityContext();

  const devGradeApprove = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({ role: 'developer', resource: 'grades', action: 'approve' }))`, ctx));
  assert.equal(devGradeApprove.allowed, false);
  assert.equal(devGradeApprove.matchedBy, 'developer_policy_boundary');

  const devSettings = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({ role: 'developer', resource: 'system', action: 'manageSettings' }))`, ctx));
  assert.equal(devSettings.allowed, true);

  const priestBackupDenied = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({ role: 'priest', uid: 'p1', resource: 'backup', action: 'create', backupDelegations: [] }))`, ctx));
  assert.equal(priestBackupDenied.allowed, false);

  const priestBackupAllowed = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({
    role: 'priest',
    uid: 'p1',
    resource: 'backup',
    action: 'create',
    now: ${now},
    backupDelegations: [{ uid: 'p1', status: 'active', canCreateFull: true, startDate: '2026-12-01', endDate: '2026-12-31' }]
  }))`, ctx));
  assert.equal(priestBackupAllowed.allowed, true);

  const scopedAllow = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({
    role: 'attendance_supervisor',
    uid: 'sv1',
    resource: 'attendance',
    action: 'edit',
    scope: { classGroup: 'السنة الأولى - A' },
    now: ${now},
    assignments: [{
      uid: 'sv1',
      status: 'active',
      active: true,
      startDateTs: ${now - 10000},
      endDateTs: ${now + 10000},
      scope: { classGroups: ['السنة الأولى - A'], subjects: [] },
      grants: { attendance: { edit: true } }
    }]
  }))`, ctx));
  assert.equal(scopedAllow.allowed, true);

  const scopedDeny = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({
    role: 'attendance_supervisor',
    uid: 'sv1',
    resource: 'attendance',
    action: 'edit',
    scope: { classGroup: 'السنة الثانية - B' },
    now: ${now},
    assignments: [{
      uid: 'sv1',
      status: 'active',
      active: true,
      startDateTs: ${now - 10000},
      endDateTs: ${now + 10000},
      scope: { classGroups: ['السنة الأولى - A'], subjects: [] },
      grants: { attendance: { edit: true } }
    }]
  }))`, ctx));
  assert.equal(scopedDeny.allowed, false);

  const studentOther = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.simulatePermission({
    role: 'student',
    uid: 'stu1',
    resource: 'students',
    action: 'view',
    scope: { targetStudentUid: 'stu2' }
  }))`, ctx));
  assert.equal(studentOther.allowed, false);
});

test('Session and delegation audit detects stale sessions, duplicate UIDs, expired active delegations, and denied attempts without mutating data', () => {
  const now = Date.UTC(2026, 11, 8, 12, 0, 0);
  const ctx = createSecurityContext();
  const audit = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperSecurityService.auditSessionsAndAuthorizations({
    now: ${now},
    activeSessions: [
      { sessionId: 's1', uid: 'u1', userRole: 'admin', lastSeen: '2026-12-06T00:00:00Z', isActive: true },
      { sessionId: 's2', uid: 'u1', userRole: 'admin', lastSeen: '2026-12-08T11:55:00Z', isActive: true }
    ],
    assignments: [
      { id: 'a1', uid: 'sv1', dutyKey: 'attendance_visitation', status: 'active', active: true, endDateTs: ${now - 60000} }
    ],
    backupDelegations: [
      { id: 'b1', uid: 'p1', status: 'active', endDate: '2026-12-01' }
    ],
    sensitiveAuditLogs: [
      { operationType: 'full_restore', actorName: 'priest', result: 'denied' }
    ],
    logs: [
      { action: 'دخول مرفوض', user: 'unknown', details: 'محاولة غير مصرح بها' }
    ]
  }))`, ctx));

  assert.equal(audit.summary.staleSessionsCount, 1);
  assert.equal(audit.summary.duplicateSessionUidsCount, 1);
  assert.equal(audit.summary.expiredActiveAssignmentsCount, 1);
  assert.equal(audit.summary.expiredActiveBackupDelegationsCount, 1);
  assert.equal(audit.summary.securityIncidentsCount, 2);
  assert.equal(audit.proposedFixes.length, 2);
});

test('DeveloperPanel renders Phase 2 accounts audit and security simulator tabs cleanly', () => {
  const accountsCtx = createSecurityContext({ activeTab: 'accounts' });
  const accountsHtml = vm.runInContext('DeveloperPanel.render()', accountsCtx);
  assert.match(accountsHtml, /Auth ↔ Firestore/);
  assert.match(accountsHtml, /dev:audit-auth/);

  const securityCtx = createSecurityContext({ activeTab: 'security' });
  const securityHtml = vm.runInContext('DeveloperPanel.render()', securityCtx);
  assert.match(securityHtml, /Permission Simulator/);
  assert.match(securityHtml, /تدقيق الجلسات/);
});
