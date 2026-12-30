/* ============================================================
   مدير ترحيل قاعدة البيانات — DeveloperMigrationsService
   يوفر سجل الترحيلات الموثقة، معاينة dry-run، نقاط استكمال، وخطة Rollback.
   ============================================================ */

const DEVELOPER_MIGRATION_CATALOG = [
  {
    migrationId: 'MIG-2026-001',
    title: 'توحيد حقل الأرشفة وإصدار المخطط الاختياري (2.0.0)',
    description: 'إضافة archived: false وschemaVersion: "2.0.0" اختيارياً للمستندات القديمة دون تغيير أي حقول تاريخية أو درجات منذ 2017.',
    fromVersion: '1.4.x / legacy',
    toVersion: '2.0.0',
    affectedCollections: ['students', 'servants'],
    reason: 'تسريع الاستعلامات وتوحيد تمييز السجلات المؤرشفة عن النشطة.',
    preconditions: ['إنشاء نسخة احتياطية كاملة صالحة (SHA-256)', 'تشغيل dry-run ومراجعة العينة'],
    batchSize: 200,
    rollbackPlan: 'إزالة الحقلين المضافين (schemaVersion وarchived المضاف حديثاً) أو استعادة النسخة الاحتياطية المأخوذة قبل الترحيل.',
    evaluateDoc(doc) {
      if (!doc || typeof doc !== 'object') return null;
      const patch = {};
      if (doc.archived === undefined) patch.archived = doc.accountStatus === 'archived';
      if (!doc.schemaVersion) patch.schemaVersion = '2.0.0';
      if (!Object.keys(patch).length) return null;
      return {
        id: doc.id || doc.uid || '—',
        before: { archived: doc.archived ?? '(غير موجود)', schemaVersion: doc.schemaVersion ?? '(غير موجود)' },
        after: patch
      };
    }
  },
  {
    migrationId: 'MIG-2026-002',
    title: 'تهيئة أوضاع التشغيل المركزية في settings/main',
    description: 'إضافة حقل runtimeControls الافتراضي إلى settings/main دون المساس بالسياسات الأكاديمية أو لقطات الترم التاريخية (termSnapshots).',
    fromVersion: '1.4.x / 1.5.2',
    toVersion: '2.0.0',
    affectedCollections: ['settings'],
    reason: 'تفعيل Maintenance Mode وRead-only Mode وFeature Flags في المصدر المركزي المعتمد SystemConfig.',
    preconditions: ['التحقق من وجود settings/main', 'عدم تعديل termSnapshots'],
    batchSize: 10,
    rollbackPlan: 'إرجاع runtimeControls إلى القيم المعطلة (enabled: false) أو استعادة وثيقة settings/main السابقة.',
    evaluateDoc(doc) {
      if (!doc || typeof doc !== 'object') return null;
      if (doc.runtimeControls && doc.runtimeControls.maintenanceMode && doc.runtimeControls.readOnlyMode) return null;
      return {
        id: doc.id || 'main',
        before: { runtimeControls: doc.runtimeControls || '(غير موجود)' },
        after: {
          runtimeControls: {
            maintenanceMode: { enabled: false },
            readOnlyMode: { enabled: false },
            featureFlags: { enableReportsExport: true, enableExcelImport: true, enableBackupDelegation: true, enableStudentSelfView: true }
          }
        }
      };
    }
  }
];

const DeveloperMigrationsService = {
  listMigrations() {
    return DEVELOPER_MIGRATION_CATALOG.map(m => ({
      migrationId: m.migrationId,
      title: m.title,
      description: m.description,
      fromVersion: m.fromVersion,
      toVersion: m.toVersion,
      affectedCollections: [...m.affectedCollections],
      reason: m.reason,
      preconditions: [...m.preconditions],
      batchSize: m.batchSize,
      rollbackPlan: m.rollbackPlan
    }));
  },

  previewMigrationDryRun(migrationId, dataSource = {}) {
    const migration = DEVELOPER_MIGRATION_CATALOG.find(m => m.migrationId === migrationId);
    if (!migration) {
      return { ok: false, error: `ترحيل غير معروف: ${migrationId}` };
    }
    const collectionMap = {
      students: Array.isArray(dataSource.students) ? dataSource.students : [],
      servants: Array.isArray(dataSource.servants) ? dataSource.servants : [],
      settings: dataSource.settings
        ? (Array.isArray(dataSource.settings) ? dataSource.settings : [{ id: 'main', ...dataSource.settings }])
        : []
    };

    const changes = [];
    const countsByCollection = {};
    for (const col of migration.affectedCollections) {
      const docs = collectionMap[col] || [];
      let colCount = 0;
      for (const doc of docs) {
        const diff = migration.evaluateDoc(doc);
        if (diff) {
          colCount++;
          if (changes.length < 10) {
            changes.push({ collection: col, ...diff });
          }
        }
      }
      countsByCollection[col] = colCount;
    }

    const totalAffected = Object.values(countsByCollection).reduce((a, b) => a + b, 0);
    const totalBatches = totalAffected ? Math.ceil(totalAffected / migration.batchSize) : 0;

    return {
      ok: true,
      dryRun: true,
      migrationId: migration.migrationId,
      title: migration.title,
      fromVersion: migration.fromVersion,
      toVersion: migration.toVersion,
      affectedCollections: migration.affectedCollections,
      countsByCollection,
      totalAffected,
      batchSize: migration.batchSize,
      totalBatches,
      sampleChanges: changes,
      rollbackPlan: migration.rollbackPlan,
      cliCommand: `FIREBASE_PROJECT_CONFIRM=${(typeof Helpers !== 'undefined' && Helpers.firebaseProjectId) ? Helpers.firebaseProjectId() : ''} node scripts/developer/run-migration.mjs --migration ${migration.migrationId} --dry-run`
    };
  }
};
