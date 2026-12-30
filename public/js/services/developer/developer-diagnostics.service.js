/* ============================================================
   خدمة التشخيص الذكي وجرد قاعدة البيانات — DeveloperDiagnosticsService
   تعمل بوضع القراءة فقط: لا تعدّل ولا تحذف ولا تدمج أي مستند تلقائياً.
   ============================================================ */

const DeveloperDiagnosticsService = {
  _inferFieldTypes(docs, limit = 25) {
    const typeMap = {};
    const sample = (Array.isArray(docs) ? docs : []).slice(0, limit);
    for (const doc of sample) {
      if (!doc || typeof doc !== 'object') continue;
      for (const [k, v] of Object.entries(doc)) {
        const t = Array.isArray(v) ? 'array' : (v === null ? 'null' : typeof v);
        if (!typeMap[k]) typeMap[k] = new Set();
        typeMap[k].add(t);
      }
    }
    return Object.entries(typeMap).map(([field, types]) => ({
      field,
      types: [...types]
    }));
  },

  buildCollectionInventory({ dataSource = {}, backupCollections = null } = {}) {
    const knownFromConstants = (typeof COLLECTIONS !== 'undefined' && COLLECTIONS)
      ? Object.values(COLLECTIONS)
      : [];
    const backupList = Array.isArray(backupCollections)
      ? backupCollections
      : (typeof BACKUP_COLLECTIONS !== 'undefined' ? BACKUP_COLLECTIONS : []);
    const backupSet = new Set(backupList);

    const datasetMap = {
      students: dataSource.students,
      graduates: dataSource.graduates,
      servants: dataSource.servants,
      priest: dataSource.priests,
      admins: dataSource.admins,
      users: dataSource.users,
      attendance: dataSource.attendance,
      servants_attendance: dataSource.servantsAttendance,
      evaluations: dataSource.evaluations,
      exams: dataSource.exams,
      visitation_notes: dataSource.visitationNotes,
      settings: dataSource.settings ? (Array.isArray(dataSource.settings) ? dataSource.settings : [dataSource.settings]) : [],
      logs: dataSource.logs,
      auditLogs: dataSource.auditLogs,
      sensitiveAuditLogs: dataSource.sensitiveAuditLogs,
      authorizations: dataSource.authorizations,
      authorizationAssignments: dataSource.authorizationAssignments,
      authorizationRequests: dataSource.authorizationRequests,
      finalApprovalDelegations: dataSource.finalApprovalDelegations,
      backupDelegations: dataSource.backupDelegations,
      spiritualDailyRecords: dataSource.spiritualDailyRecords,
      spiritualMonthlyNotes: dataSource.spiritualMonthlyNotes,
      books: dataSource.books,
      subjects: dataSource.subjects,
      academicYears: dataSource.academicYears,
      batches: dataSource.batches,
      terms: dataSource.terms,
      lectures: dataSource.lectures,
      weeks: dataSource.weeks,
      activeSessions: dataSource.activeSessions,
      preparations: dataSource.preparations,
      coursework: dataSource.coursework,
      competitions: dataSource.competitions
    };

    const allNames = [...new Set([...knownFromConstants, ...backupList, ...Object.keys(datasetMap)])].sort();
    const checkedAt = new Date().toISOString();

    const collections = allNames.map(name => {
      const rows = Array.isArray(datasetMap[name]) ? datasetMap[name] : null;
      const count = rows ? rows.length : null;
      const archivedCount = rows ? rows.filter(r => r && (r.archived === true || r.accountStatus === 'archived')).length : 0;
      const fields = rows ? this._inferFieldTypes(rows) : [];
      return {
        name,
        loadedInSession: rows !== null,
        count,
        archivedCount,
        fieldCount: fields.length,
        fields: fields.slice(0, 12),
        coveredInBackup: backupSet.has(name),
        checkedAt
      };
    });

    return {
      checkedAt,
      totalCollections: collections.length,
      uncoveredInBackup: collections.filter(c => !c.coveredInBackup).map(c => c.name),
      collections
    };
  },

  runDiagnosticsScan({ dataSource = {}, settings = {}, backupCollections = null, now = Date.now() } = {}) {
    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const startedAt = new Date(now).toISOString();
    const findings = [];
    let seq = 1;
    const addFinding = (item) => findings.push({
      id: `F-${String(seq++).padStart(3, '0')}`,
      approvalStatus: 'pending',
      ...item
    });

    const students = Array.isArray(dataSource.students) ? dataSource.students : [];
    const graduates = Array.isArray(dataSource.graduates) ? dataSource.graduates : [];
    const servants = Array.isArray(dataSource.servants) ? dataSource.servants : [];
    const priests = Array.isArray(dataSource.priests) ? dataSource.priests : [];
    const admins = Array.isArray(dataSource.admins) ? dataSource.admins : [];
    const allLearnerIds = new Set([...students, ...graduates].map(s => String(s?.id || s?.studentId || '')).filter(Boolean));

    // 1. Duplicate student codes & emails
    const codeCounts = new Map();
    const stuEmailCounts = new Map();
    const missingStudentFields = [];
    for (const s of students) {
      if (!s) continue;
      const code = String(s.code || '').trim();
      const email = String(s.email || '').trim().toLowerCase();
      if (code) codeCounts.set(code, [...(codeCounts.get(code) || []), s.id || code]);
      if (email) stuEmailCounts.set(email, [...(stuEmailCounts.get(email) || []), s.id || email]);
      if (!s.name || !code) {
        missingStudentFields.push({ id: s.id || '—', missing: [!s.name ? 'name' : null, !code ? 'code' : null].filter(Boolean) });
      }
    }
    const dupCodes = [...codeCounts.entries()].filter(([, ids]) => ids.length > 1);
    if (dupCodes.length) {
      addFinding({
        code: 'DUPLICATE_STUDENT_CODE',
        severity: 'high',
        collection: 'students',
        affectedCount: dupCodes.reduce((acc, [, ids]) => acc + ids.length, 0),
        sampleIds: dupCodes.slice(0, 5).map(([code, ids]) => `${code} (${ids.join(', ')})`),
        description: `تم رصد ${dupCodes.length} كود دارس مكرر في مجموعة students.`,
        probableCause: 'استيراد سابق أو إدخال يدوي قبل تفعيل فحص الكود الفريد.',
        impact: 'قد تختلط سجلات الحضور أو التقارير بين أكثر من دارس.',
        suggestedRepair: 'مراجعة السجلات المكررة يدوياً وتخصيص كود فريد لكل دارس (ممنوع الدمج التلقائي).',
        reversible: true,
        requiresBackup: true,
        beforeSample: { duplicateCode: dupCodes[0][0], ids: dupCodes[0][1] },
        afterSample: { note: 'يتطلب قراراً يدوياً باعتماد الكود الأصلي وتوليد كود جديد للسجل الثاني' }
      });
    }
    const dupStuEmails = [...stuEmailCounts.entries()].filter(([, ids]) => ids.length > 1);
    if (dupStuEmails.length) {
      addFinding({
        code: 'DUPLICATE_STUDENT_EMAIL',
        severity: 'medium',
        collection: 'students',
        affectedCount: dupStuEmails.reduce((acc, [, ids]) => acc + ids.length, 0),
        sampleIds: dupStuEmails.slice(0, 5).map(([em]) => em),
        description: `تم رصد ${dupStuEmails.length} بريد إلكتروني مكرر بين الدارسين.`,
        probableCause: 'تحديث بيانات أو استيراد متكرر لنفس البريد.',
        impact: 'تعارض محتمل عند تسجيل الدخول أو ربط حساب Firebase Auth.',
        suggestedRepair: 'مراجعة البريد المكرر وتحديث السجل المخالف بعد التأكد من الدارس.',
        reversible: true,
        requiresBackup: true,
        beforeSample: { email: dupStuEmails[0][0], count: dupStuEmails[0][1].length },
        afterSample: { note: 'تخصيص بريد مستقل لكل حساب دارس' }
      });
    }
    if (missingStudentFields.length) {
      addFinding({
        code: 'MISSING_STUDENT_REQUIRED_FIELDS',
        severity: 'medium',
        collection: 'students',
        affectedCount: missingStudentFields.length,
        sampleIds: missingStudentFields.slice(0, 5).map(x => `${x.id}: [${x.missing.join(',')}]`),
        description: `يوجد ${missingStudentFields.length} دارس تنقصهم حقول أساسية (الاسم أو الكود).`,
        probableCause: 'سجلات تاريخية قديمة أو استكمال غير مكتمل.',
        impact: 'نقص في تقارير الدارسين أو تعذر البحث بالكود.',
        suggestedRepair: 'استكمال البيانات الناقصة عبر قالب Excel (17 عموداً) أو التحرير اليدوي.',
        reversible: true,
        requiresBackup: false,
        beforeSample: missingStudentFields[0],
        afterSample: { id: missingStudentFields[0].id, status: 'completed_fields' }
      });
    }

    // 2. Orphan academic records (attendance / evaluations / exams / visitation_notes / spiritual)
    const checkOrphanStudentRefs = (colName, rows, severity) => {
      if (!Array.isArray(rows) || !rows.length || !allLearnerIds.size) return;
      const orphans = rows.filter(r => r && r.studentId && !allLearnerIds.has(String(r.studentId)));
      if (orphans.length) {
        addFinding({
          code: `ORPHAN_${colName.toUpperCase()}_RECORDS`,
          severity,
          collection: colName,
          affectedCount: orphans.length,
          sampleIds: orphans.slice(0, 5).map(o => `${o.id || '—'} -> ${o.studentId}`),
          description: `يوجد ${orphans.length} سجل في (${colName}) يشير إلى studentId غير موجود في الدارسين أو الخريجين.`,
          probableCause: 'أرشفة أو نقل دارس دون تحديث المعرف، أو سجل اختبار قديم.',
          impact: 'سجلات لا تظهر في ملف أي دارس وتُشوّه الإحصاءات الإجمالية.',
          suggestedRepair: 'مراجعة المعرفات اليتيمة وربطها بالسجل الصحيح أو أرشفتها (ممنوع الحذف التلقائي).',
          reversible: true,
          requiresBackup: true,
          beforeSample: { recordId: orphans[0].id || '—', studentId: orphans[0].studentId },
          afterSample: { recordId: orphans[0].id || '—', archived: true, note: 'أو إعادة ربط بالدارس الصحيح' }
        });
      }
    };
    checkOrphanStudentRefs('attendance', dataSource.attendance, 'high');
    checkOrphanStudentRefs('evaluations', dataSource.evaluations, 'high');
    checkOrphanStudentRefs('exams', dataSource.exams, 'high');
    checkOrphanStudentRefs('visitation_notes', dataSource.visitationNotes, 'low');

    // 3. Servants / Priests missing UID or archived/active conflict
    const unlinkedServants = servants.filter(s => s && !s.uid);
    if (unlinkedServants.length) {
      addFinding({
        code: 'SERVANTS_MISSING_UID',
        severity: 'high',
        collection: 'servants',
        affectedCount: unlinkedServants.length,
        sampleIds: unlinkedServants.slice(0, 5).map(s => s.id || s.name || '—'),
        description: `يوجد ${unlinkedServants.length} خادم إعداد خدام بدون حقل uid مرتبط بحساب المصادقة.`,
        probableCause: 'ملف خادم إعداد خدام أُنشئ قبل ربطه بـ Firebase Auth.',
        impact: 'يتعذر على خادم إعداد خدام الدخول أو تفعيل صلاحياته في Firestore Rules.',
        suggestedRepair: 'تشغيل أداة ربط UIDs المحلية (repair-servant-uids.mjs) بعد المعاينة.',
        reversible: true,
        requiresBackup: true,
        beforeSample: { servantId: unlinkedServants[0].id || '—', uid: null },
        afterSample: { servantId: unlinkedServants[0].id || '—', uid: '<MATCHED_AUTH_UID>' }
      });
    }

    const conflictedProfiles = [...servants, ...priests, ...admins].filter(
      p => p && (p.archived === true || p.accountStatus === 'archived') && p.active === true
    );
    if (conflictedProfiles.length) {
      addFinding({
        code: 'ARCHIVED_PROFILE_STILL_ACTIVE',
        severity: 'medium',
        collection: 'servants/priest/admins',
        affectedCount: conflictedProfiles.length,
        sampleIds: conflictedProfiles.slice(0, 5).map(p => p.uid || p.id || '—'),
        description: `يوجد ${conflictedProfiles.length} ملف دور بحالة archived وفي نفس الوقت active=true.`,
        probableCause: 'تعديل جزئي لحالة الأرشفة في إصدار أقدم.',
        impact: 'تضارب في عرض الحسابات النشطة في لوحة الإدارة.',
        suggestedRepair: 'توحيد active=false للسجلات المؤرشفة بعد موافقة المطور.',
        reversible: true,
        requiresBackup: true,
        beforeSample: { id: conflictedProfiles[0].id || conflictedProfiles[0].uid, archived: true, active: true },
        afterSample: { id: conflictedProfiles[0].id || conflictedProfiles[0].uid, archived: true, active: false }
      });
    }

    // 4. Settings range checks
    const sp = settings.successPolicy || {};
    const dp = settings.delayPolicy || {};
    const outOfRange = [];
    if (sp.minExamEntryPercent !== undefined && (Number(sp.minExamEntryPercent) < 0 || Number(sp.minExamEntryPercent) > 100)) outOfRange.push('successPolicy.minExamEntryPercent');
    if (dp.delaysPerAbsence !== undefined && Number(dp.delaysPerAbsence) <= 0) outOfRange.push('delayPolicy.delaysPerAbsence');
    if (outOfRange.length) {
      addFinding({
        code: 'SETTINGS_OUT_OF_RANGE',
        severity: 'high',
        collection: 'settings',
        affectedCount: outOfRange.length,
        sampleIds: outOfRange,
        description: `قيم إعدادات خارج النطاق المنطقي: ${outOfRange.join('، ')}.`,
        probableCause: 'إدخال رقمي غير صالح في الإعدادات.',
        impact: 'قد يؤدي إلى حسابات خاطئة في النجاح أو التأخيرات.',
        suggestedRepair: 'تصحيح القيم من تبويب الإعدادات المركزية إلى النطاق السليم (0-100 / >0).',
        reversible: true,
        requiresBackup: true,
        beforeSample: { fields: outOfRange },
        afterSample: { note: 'استعادة القيم ضمن النطاق المعتمد في SystemConfig' }
      });
    }

    // 5. Collections uncovered in Backup
    const inventory = this.buildCollectionInventory({ dataSource, backupCollections });
    if (inventory.uncoveredInBackup.length) {
      addFinding({
        code: 'BACKUP_COLLECTION_COVERAGE_GAP',
        severity: 'medium',
        collection: 'backup-restore.js',
        affectedCount: inventory.uncoveredInBackup.length,
        sampleIds: inventory.uncoveredInBackup,
        description: `توجد ${inventory.uncoveredInBackup.length} مجموعات معرّفة في COLLECTIONS غير مدرجة في BACKUP_COLLECTIONS.`,
        probableCause: 'إضافة مجموعات جديدة دون تحديث مصفوفة النسخ الاحتياطي.',
        impact: 'لن تُصدّر هذه المجموعات تلقائياً عند إنشاء نسخة احتياطية كاملة.',
        suggestedRepair: 'مراجعة المجموعات غير المدرجة وإضافة المجموعات التشغيلية اللازمة إلى BACKUP_COLLECTIONS.',
        reversible: true,
        requiresBackup: false,
        beforeSample: { uncovered: inventory.uncoveredInBackup },
        afterSample: { note: 'تغطية جميع المجموعات المعتمدة في BACKUP_COLLECTIONS' }
      });
    }

    // 6. Expired active delegations
    const assignments = Array.isArray(dataSource.authorizationAssignments) ? dataSource.authorizationAssignments : [];
    const expiredAssignments = assignments.filter(a => {
      if (!a || a.status !== 'active' || a.active === false) return false;
      const endMs = typeof AuthorizationEngine !== 'undefined' ? AuthorizationEngine.toMillis(a.endDateTs ?? a.validUntil) : null;
      return endMs !== null && now > endMs;
    });
    if (expiredAssignments.length) {
      addFinding({
        code: 'EXPIRED_ACTIVE_ASSIGNMENTS',
        severity: 'low',
        collection: 'authorizationAssignments',
        affectedCount: expiredAssignments.length,
        sampleIds: expiredAssignments.slice(0, 5).map(a => a.id || a.uid || '—'),
        description: `يوجد ${expiredAssignments.length} تكليف منتهي المدة ما زال يحمل status='active'.`,
        probableCause: 'انتهاء النافذة الزمنية للتكليف دون تحديث الحالة النصية.',
        impact: 'قواعد Firestore تحجب التكليف المنتهي تلقائياً، لكن تحديث الحالة ينظف القوائم.',
        suggestedRepair: 'تحديث status إلى expired للتكليفات المنتهية فقط.',
        reversible: true,
        requiresBackup: false,
        beforeSample: { id: expiredAssignments[0].id || '—', status: 'active' },
        afterSample: { id: expiredAssignments[0].id || '—', status: 'expired' }
      });
    }

    const severitySummary = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const f of findings) {
      severitySummary[f.severity] = (severitySummary[f.severity] || 0) + 1;
    }

    return {
      scanId,
      projectId: (typeof Helpers !== 'undefined' && typeof Helpers.firebaseProjectId === 'function') ? Helpers.firebaseProjectId() : '',
      startedAt,
      completedAt: new Date().toISOString(),
      readOnly: true,
      findingsCount: findings.length,
      severitySummary,
      inventory,
      findings
    };
  },

  buildRepairPlan(scanReport, selectedFindingIds = [], actorUid = '') {
    const selectedSet = new Set(Array.isArray(selectedFindingIds) ? selectedFindingIds : []);
    const allFindings = Array.isArray(scanReport?.findings) ? scanReport.findings : [];
    const targeted = allFindings.filter(f => selectedSet.has(f.id));
    const requiresBackup = targeted.some(f => f.requiresBackup);
    return {
      planId: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      scanId: scanReport?.scanId || '',
      createdAt: new Date().toISOString(),
      createdBy: actorUid,
      approvalStatus: 'awaiting_explicit_approval',
      dryRunOnly: true,
      requiresBackup,
      findingIds: targeted.map(f => f.id),
      totalAffectedRecords: targeted.reduce((sum, f) => sum + (Number(f.affectedCount) || 0), 0),
      steps: targeted.map(f => ({
        findingId: f.id,
        code: f.code,
        collection: f.collection,
        affectedCount: f.affectedCount,
        action: f.suggestedRepair,
        beforeSample: f.beforeSample,
        afterSample: f.afterSample,
        reversible: f.reversible
      })),
      cliCommand: targeted.length
        ? `FIREBASE_PROJECT_CONFIRM=${(typeof Helpers !== 'undefined' && Helpers.firebaseProjectId) ? Helpers.firebaseProjectId() : ''} node scripts/developer/execute-repair.mjs --plan-codes "${targeted.map(f => f.code).join(',')}" --dry-run`
        : ''
    };
  }
};
