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
const diagnosticsSource = fs.readFileSync(path.join(workspace, 'public/js/services/developer/developer-diagnostics.service.js'), 'utf8');
const migrationsSource = fs.readFileSync(path.join(workspace, 'public/js/services/developer/developer-migrations.service.js'), 'utf8');
const devPanelSource = fs.readFileSync(path.join(workspace, 'public/js/modules/developer-panel.js'), 'utf8');

function createPhase3Context(overrides = {}) {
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
    BACKUP_COLLECTIONS: [
      'students', 'graduates', 'servants', 'priest', 'admins', 'users',
      'attendance', 'servants_attendance', 'evaluations', 'exams', 'visitation_notes',
      'settings', 'logs', 'auditLogs',
      'authorizations', 'authorizationAssignments', 'authorizationRequests', 'finalApprovalDelegations',
      'backupDelegations', 'sensitiveAuditLogs',
      'spiritualDailyRecords', 'spiritualMonthlyNotes',
      'books', 'subjects', 'academicYears', 'batches', 'terms', 'lectures', 'weeks',
      'activeSessions', 'systemMeta'
    ],
    AppData: {
      settings: overrides.settings || {},
      students: overrides.students || [],
      graduates: overrides.graduates || [],
      servants: overrides.servants || [],
      priests: overrides.priests || [],
      admins: overrides.admins || [],
      users: overrides.users || [],
      attendance: overrides.attendance || [],
      evaluations: overrides.evaluations || [],
      exams: overrides.exams || [],
      visitationNotes: overrides.visitationNotes || [],
      authorizationAssignments: overrides.assignments || [],
      backupDelegations: [],
      sensitiveAuditLogs: [],
      logs: [],
      activeSessions: []
    },
    State: {
      currentUser: {
        type: 'admin',
        role: 'developer',
        data: { uid: 'DAmrJtgAWnfFhDTMjonkm939Z0S2', name: 'Smart-DEV', email: 'dev@khodam.test', role: 'developer' }
      },
      lastBackupMeta: null,
      lastDiagnosticsScan: overrides.lastDiagnosticsScan || null,
      lastMigrationPreview: overrides.lastMigrationPreview || null,
      lastRepairPlan: null,
      getDashTab: (_k, d) => overrides.activeTab || d
    },
    Helpers: {
      escapeHtml: (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      formatDateTime: (d) => d.toISOString(),
      isDeveloper: (u) => ['dev', 'developer'].includes(String(u?.role || u?.data?.role || '').toLowerCase())
    },
    BackupRestore: { hasRecentCompleteBackup: () => false },
    renderNestedTabs: (sections, active) => sections.map(s => `[${s.key}${s.key === active ? '*' : ''}]`).join(' '),
    showToast: () => {},
    document: { getElementById: () => null }
  });

  vm.runInContext(constantsSource, context);
  vm.runInContext(authEngineSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(diagnosticsSource, context);
  vm.runInContext(migrationsSource, context);
  vm.runInContext(devPanelSource, context);
  return context;
}

test('DeveloperDiagnosticsService builds collection inventory, infers field types, and detects uncovered backup collections', () => {
  const ctx = createPhase3Context();
  const inv = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperDiagnosticsService.buildCollectionInventory({
    dataSource: {
      students: [
        { id: 's1', code: 'KH-2017-01', name: 'دارسة قديمة', archived: false },
        { id: 's2', code: 'KH-2018-02', name: 'دارس مؤرشف', archived: true }
      ]
    }
  }))`, ctx));

  assert.ok(inv.totalCollections >= 30);
  const stuCol = inv.collections.find(c => c.name === 'students');
  assert.equal(stuCol.count, 2);
  assert.equal(stuCol.archivedCount, 1);
  assert.ok(stuCol.fields.some(f => f.field === 'code' && f.types.includes('string')));
  assert.ok(inv.uncoveredInBackup.includes('preparations'));
});

test('DeveloperDiagnosticsService runs read-only scan with before/after previews and builds approval-gated repair plan', () => {
  const now = Date.UTC(2026, 11, 8, 12, 0, 0);
  const ctx = createPhase3Context();
  const scan = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperDiagnosticsService.runDiagnosticsScan({
    now: ${now},
    settings: { successPolicy: { minExamEntryPercent: 120 }, delayPolicy: { delaysPerAbsence: 0 } },
    dataSource: {
      students: [
        { id: 's1', code: 'DUP-1', name: 'دارس 1', email: 'same@khodam.test' },
        { id: 's2', code: 'DUP-1', name: '', email: 'same@khodam.test' }
      ],
      servants: [
        { id: 'sv1', name: 'خادم بلا uid' },
        { id: 'sv2', uid: 'u2', archived: true, active: true }
      ],
      attendance: [{ id: 'att1', studentId: 'missing-stu' }],
      authorizationAssignments: [{ id: 'a1', uid: 'u2', status: 'active', active: true, endDateTs: ${now - 5000} }]
    }
  }))`, ctx));

  assert.equal(scan.readOnly, true);
  const codes = scan.findings.map(f => f.code);
  assert.ok(codes.includes('DUPLICATE_STUDENT_CODE'));
  assert.ok(codes.includes('DUPLICATE_STUDENT_EMAIL'));
  assert.ok(codes.includes('MISSING_STUDENT_REQUIRED_FIELDS'));
  assert.ok(codes.includes('ORPHAN_ATTENDANCE_RECORDS'));
  assert.ok(codes.includes('SERVANTS_MISSING_UID'));
  assert.ok(codes.includes('ARCHIVED_PROFILE_STILL_ACTIVE'));
  assert.ok(codes.includes('SETTINGS_OUT_OF_RANGE'));
  assert.ok(codes.includes('EXPIRED_ACTIVE_ASSIGNMENTS'));
  assert.ok(scan.findings.every(f => f.beforeSample && f.afterSample));

  const targetIds = scan.findings.slice(0, 2).map(f => f.id);
  const plan = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperDiagnosticsService.buildRepairPlan(${JSON.stringify(scan)}, ${JSON.stringify(targetIds)}, 'DAmrJtgAWnfFhDTMjonkm939Z0S2'))`, ctx));
  assert.equal(plan.dryRunOnly, true);
  assert.equal(plan.approvalStatus, 'awaiting_explicit_approval');
  assert.equal(plan.findingIds.length, 2);
});

/* السكربتات التي تُختبر هنا تستورد firebase-admin. على جهاز بلا `npm install`
   تفشل بالاستيراد لا بالكود، فيُعلَن السبب بدل أن يبدو انحدارًا. */
const firebaseAdminMissing = (() => {
  try { require.resolve('firebase-admin'); return false; } catch (_) { return true; }
})();
const needsAdmin = firebaseAdminMissing ? 'يتطلب firebase-admin — شغّل npm install' : false;

test('DeveloperMigrationsService and run-migration.mjs support dry-run preview, batching, checkpoints, and rollback plan', { skip: needsAdmin }, async () => {
  const ctx = createPhase3Context();
  const preview = JSON.parse(vm.runInContext(`JSON.stringify(DeveloperMigrationsService.previewMigrationDryRun('MIG-2026-001', {
    students: [{ id: 's1', name: 'دارس 2017' }, { id: 's2', archived: false, schemaVersion: '2.0.0' }],
    servants: [{ id: 'sv1', accountStatus: 'archived' }]
  }))`, ctx));

  assert.equal(preview.ok, true);
  assert.equal(preview.dryRun, true);
  assert.equal(preview.totalAffected, 2);
  assert.ok(preview.rollbackPlan);

  const migMod = await import(pathToFileURL(path.join(workspace, 'scripts/developer/run-migration.mjs')).href);
  const plan = migMod.planMigrationBatches({
    migrationId: 'MIG-2026-001',
    batchSize: 1,
    docsByCollection: {
      students: [{ id: 's1', data: {} }, { id: 's2', data: {} }],
      servants: [{ id: 'sv1', data: { accountStatus: 'archived' } }]
    }
  });
  assert.equal(plan.totalOperations, 3);
  assert.equal(plan.totalBatches, 3);

  const resumed = migMod.planMigrationBatches({
    migrationId: 'MIG-2026-001',
    batchSize: 10,
    startAfterId: 'students/s1',
    docsByCollection: {
      students: [{ id: 's1', data: {} }, { id: 's2', data: {} }],
      servants: []
    }
  });
  assert.equal(resumed.totalOperations, 1);
  assert.equal(resumed.batches[0][0].id, 's2');
});

test('execute-repair.mjs generates non-destructive repair patches only for approved codes', { skip: needsAdmin }, async () => {
  const repairMod = await import(pathToFileURL(path.join(workspace, 'scripts/developer/execute-repair.mjs')).href);
  const ops = repairMod.buildRepairOperations({
    now: 2000,
    planCodes: ['ARCHIVED_PROFILE_STILL_ACTIVE', 'EXPIRED_ACTIVE_ASSIGNMENTS'],
    docsByCollection: {
      servants: [{ id: 'sv2', data: { archived: true, active: true } }],
      priest: [],
      admins: [],
      authorizationAssignments: [{ id: 'a1', data: { status: 'active', active: true, endDateTs: 1000 } }]
    }
  });
  assert.equal(ops.length, 2);
  assert.deepEqual(ops[0].patch, { active: false });
  assert.deepEqual(ops[1].patch, { status: 'expired' });
});

test('DeveloperPanel renders database inventory/migrations and maintenance diagnostics tabs cleanly', () => {
  const dbCtx = createPhase3Context({ activeTab: 'database', students: [{ id: 's1', code: 'C1' }] });
  const dbHtml = vm.runInContext('DeveloperPanel.render()', dbCtx);
  assert.match(dbHtml, /جرد مجموعات Firestore/);
  assert.match(dbHtml, /Migration Manager/);

  const maintCtx = createPhase3Context({ activeTab: 'maintenance' });
  const maintHtml = vm.runInContext('DeveloperPanel.render()', maintCtx);
  assert.match(maintHtml, /Diagnostic & Repair Advisor/);
  assert.match(maintHtml, /تشغيل فحص السلامة الآن/);
});
