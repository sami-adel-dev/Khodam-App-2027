/* ============================================================
   خدمة تدقيق الأمان والصلاحيات والجلسات — DeveloperSecurityService
   تعمل بوضع القراءة فقط: محاكاة الصلاحيات (للشرح والمراجعة فقط)،
   فحص مصفوفة الأدوار، تدقيق الجلسات والتفويضات، ورصد المحاولات المرفوضة.
   ============================================================ */

const DeveloperSecurityService = {
  DISCLAIMER: 'محاكي الصلاحيات أداة اختبار وشرح ومراجعة فقط، ولا يُعد بديلاً عن قواعد Firestore Security Rules.',

  _toMs(value) {
    if (typeof AuthorizationEngine !== 'undefined' && typeof AuthorizationEngine.toMillis === 'function') {
      return AuthorizationEngine.toMillis(value);
    }
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  },

  simulatePermission({
    role = 'servant',
    uid = '',
    resource = 'students',
    action = 'view',
    scope = {},
    assignments = [],
    finalApprovalDelegations = [],
    backupDelegations = [],
    now = Date.now()
  } = {}) {
    const normalizedRole = String(role || 'servant').toLowerCase();
    const res = String(resource || 'students');
    const act = String(action || 'view');
    const out = (allowed, matchedBy, reason) => ({
      allowed: Boolean(allowed),
      decision: allowed ? 'ALLOW' : 'DENY',
      role: normalizedRole,
      resource: res,
      action: act,
      matchedBy,
      reason,
      disclaimer: this.DISCLAIMER
    });

    // 1. Developer role boundary: full technical control, NO academic/church approval
    if (['dev', 'developer'].includes(normalizedRole)) {
      if ((res === 'grades' || res === 'results') && act === 'approve') {
        return out(false, 'developer_policy_boundary', 'لا يملك مطور النظام صلاحية اعتماد نتائج الدارسين أو القرارات الكنسية.');
      }
      return out(true, 'developer_technical_role', 'مسموح لمطور النظام (إدارة تقنية وتشغيلية وفق قواعد Firestore).');
    }

    // 2. Backup resource: gated by active backupDelegations
    if (res === 'backup') {
      if (!['priest', 'service_manager', 'assistant_service_manager'].includes(normalizedRole)) {
        return out(false, 'backup_role_gate', 'تفويضات النسخ الاحتياطي والاستعادة متاحة فقط للأب الكاهن أو أمين خدمة إعداد خدام أو أمين مساعد خدمة إعداد خدام.');
      }
      const list = Array.isArray(backupDelegations) ? backupDelegations : [];
      const activeDel = list.find(d => d && (uid ? d.uid === uid : true) && d.status === 'active');
      if (!activeDel) {
        return out(false, 'backup_delegation_missing', 'لا يوجد تفويض نسخ احتياطي فعّال لهذا الحساب.');
      }
      const startMs = this._toMs(activeDel.startDate);
      const endMs = this._toMs(activeDel.endDate);
      if ((startMs !== null && now < startMs) || (endMs !== null && now > endMs)) {
        return out(false, 'backup_delegation_expired', 'تفويض النسخ الاحتياطي خارج المدة الزمنية المحددة.');
      }
      const flagMap = {
        view: 'canCreatePartial',
        export: 'canCreateFull',
        create: 'canCreateFull',
        edit: 'canRestore',
        approve: 'canRestore'
      };
      const requiredFlag = flagMap[act] || 'canCreatePartial';
      if (activeDel[requiredFlag] === true || (act === 'view' && activeDel.canCreateFull === true)) {
        return out(true, 'backup_delegation_active', `مسموح عبر تفويض النسخ الاحتياطي الساري (${requiredFlag}).`);
      }
      return out(false, 'backup_delegation_scope', `التفويض الحالي لا يمنح صلاحية (${requiredFlag}).`);
    }

    // 3. Student self-access boundary
    if (['student', 'graduate'].includes(normalizedRole)) {
      if (act === 'view' && ['students', 'attendance', 'grades', 'spiritualNotes'].includes(res)) {
        if (!scope.targetStudentUid || !uid || scope.targetStudentUid === uid) {
          return out(true, 'student_self_scope', 'مسموح للدارس بعرض سجله الشخصي فقط.');
        }
        return out(false, 'student_cross_access_denied', 'ممنوع للدارس عرض بيانات دارس آخر.');
      }
      return out(false, 'student_readonly_role', 'حساب الدارس للعرض الشخصي فقط ولا يملك صلاحيات تعديل أو إدارة.');
    }

    // 4. Father Priest & Service Manager leadership presets
    if (normalizedRole === 'priest') {
      return out(true, 'priest_leadership', 'مسموح للأب الكاهن (رعاية كاملة واعتماد نهائي).');
    }

    const presets = (typeof ROLE_PRESETS !== 'undefined' && ROLE_PRESETS[normalizedRole]) ? ROLE_PRESETS[normalizedRole] : [];
    if (normalizedRole === 'service_manager' && presets.includes(act)) {
      return out(true, 'service_manager_preset', `مسموح لأمين خدمة إعداد خدام وفق الصلاحيات الأساسية للدور (${act}).`);
    }

    // 5. Final approval delegation check
    if (act === 'approve' && ['grades', 'spiritualNotes'].includes(res)) {
      if (typeof AuthorizationEngine !== 'undefined' && typeof AuthorizationEngine.hasFinalApproval === 'function') {
        const hasFA = AuthorizationEngine.hasFinalApproval(
          { isFatherPriest: false, isGlobalOperator: false, finalApprovalDelegations },
          { classGroup: scope.classGroup, subject: scope.subject },
          now
        );
        if (hasFA) {
          return out(true, 'final_approval_delegation', 'مسموح عبر تفويض اعتماد نهائي ساري ضمن النطاق.');
        }
      }
    }

    // 6. Time-bounded AuthorizationAssignments check via AuthorizationEngine
    const userAssignments = (Array.isArray(assignments) ? assignments : []).filter(a => !uid || a.uid === uid);
    if (typeof AuthorizationEngine !== 'undefined' && typeof AuthorizationEngine.can === 'function' && userAssignments.length) {
      const granted = AuthorizationEngine.can(userAssignments, res, act, {
        classGroup: scope.classGroup,
        subject: scope.subject
      }, now);
      if (granted) {
        return out(true, 'active_assignment_scope', `مسموح عبر تكليف زمني ساري على المورد (${res}) ضمن النطاق المحدد.`);
      }
      return out(false, 'assignment_scope_mismatch_or_expired', `التكليفات المسجلة لا تغطي الإجراء (${act}) على (${res}) في هذا النطاق أو انتهت صلاحيتها.`);
    }

    // 7. Fallback role preset check (for roles without scoped assignments)
    if (presets.includes(act)) {
      return out(true, 'role_preset_fallback', `مسموح مبدئياً حسب الدور (${normalizedRole}) ما لم يقيّده نطاق الدفعة/المادة.`);
    }
    return out(false, 'role_preset_denied', `الدور (${normalizedRole}) لا يملك صلاحية (${act}) على (${res}).`);
  },

  getRoleMatrixRows() {
    const presets = typeof ROLE_PRESETS !== 'undefined' ? ROLE_PRESETS : {};
    return Object.entries(presets).map(([role, actions]) => ({
      role,
      actions: Array.isArray(actions) ? actions : [],
      count: Array.isArray(actions) ? actions.length : 0
    }));
  },

  auditSessionsAndAuthorizations({
    activeSessions = [],
    assignments = [],
    backupDelegations = [],
    sensitiveAuditLogs = [],
    logs = [],
    now = Date.now(),
    staleThresholdMs = 24 * 60 * 60 * 1000
  } = {}) {
    const staleSessions = [];
    const activeByUid = new Map();
    for (const s of (Array.isArray(activeSessions) ? activeSessions : [])) {
      if (!s || s.isActive === false) continue;
      const uid = s.uid || '';
      if (uid) activeByUid.set(uid, (activeByUid.get(uid) || 0) + 1);
      const lastMs = this._toMs(s.lastSeen || s.loginAt);
      if (!uid || !s.userRole || (lastMs !== null && (now - lastMs) > staleThresholdMs)) {
        staleSessions.push({
          sessionId: s.sessionId || s.id || '',
          uid,
          userName: s.userName || '—',
          lastSeen: s.lastSeen || s.loginAt || '—',
          reason: !uid || !s.userRole ? 'بيانات جلسة ناقصة' : 'جلسة قديمة تجاوزت 24 ساعة دون تحديث'
        });
      }
    }
    const duplicateSessionUids = [...activeByUid.entries()]
      .filter(([, count]) => count > 1)
      .map(([uid, count]) => ({ uid, count }));

    const expiredActiveAssignments = [];
    let activeAssignmentCount = 0;
    for (const a of (Array.isArray(assignments) ? assignments : [])) {
      if (!a) continue;
      const endMs = this._toMs(a.endDateTs ?? a.validUntil);
      const isMarkedActive = a.status === 'active' && a.active !== false;
      if (isMarkedActive && endMs !== null && now > endMs) {
        expiredActiveAssignments.push({
          id: a.id || '',
          uid: a.uid || '',
          dutyKey: a.dutyKey || a.role || '',
          endDate: new Date(endMs).toISOString()
        });
      } else if (isMarkedActive) {
        activeAssignmentCount++;
      }
    }

    const expiredActiveBackupDelegations = [];
    let activeBackupDelegationCount = 0;
    for (const d of (Array.isArray(backupDelegations) ? backupDelegations : [])) {
      if (!d) continue;
      const endMs = this._toMs(d.endDate);
      if (d.status === 'active' && endMs !== null && now > endMs) {
        expiredActiveBackupDelegations.push({
          id: d.id || d.uid || '',
          uid: d.uid || '',
          endDate: d.endDate || ''
        });
      } else if (d.status === 'active') {
        activeBackupDelegationCount++;
      }
    }

    const securityIncidents = [];
    for (const l of (Array.isArray(sensitiveAuditLogs) ? sensitiveAuditLogs : [])) {
      if (!l) continue;
      const txt = `${l.result || ''} ${l.operationType || ''} ${l.error || ''}`;
      if (/denied|failed|unauthorized|error|blocked/i.test(txt)) {
        securityIncidents.push({
          source: 'sensitiveAuditLogs',
          operation: l.operationType || '—',
          actor: l.actorName || l.actorUid || '—',
          result: l.result || l.error || 'failed'
        });
      }
    }
    for (const l of (Array.isArray(logs) ? logs : [])) {
      if (!l) continue;
      const txt = `${l.action || ''} ${l.details || ''}`;
      if (/denied|unauthorized|مرفوض|غير مصرح|فشل/i.test(txt)) {
        securityIncidents.push({
          source: 'logs',
          operation: l.action || '—',
          actor: l.user || '—',
          result: l.details || '—'
        });
      }
    }

    const proposedFixes = [];
    if (staleSessions.length) {
      proposedFixes.push({
        id: 'fix_stale_sessions',
        issue: `وجود ${staleSessions.length} جلسة قديمة أو ناقصة في activeSessions`,
        impact: 'قد يظهر مستخدمون غير متصلين كمتصلين في شاشة المراقبة.',
        dryRun: `تحديث isActive=false للجلسات الأقدم من 24 ساعة (${staleSessions.length} سجل) دون المساس بالحسابات.`
      });
    }
    if (expiredActiveAssignments.length || expiredActiveBackupDelegations.length) {
      proposedFixes.push({
        id: 'fix_expired_delegations',
        issue: `وجود ${expiredActiveAssignments.length} تكليف و${expiredActiveBackupDelegations.length} تفويض نسخ منتهي الصلاحية ما زال بحالة active`,
        impact: 'قواعد السيرفر تحجب المنتهي زمنياً، لكن تحديث الحالة يمنع التباس التقارير الإدارية.',
        dryRun: 'تحويل status إلى expired للسجلات المنتهية فقط (تعديل حالة بدون حذف).'
      });
    }

    return {
      summary: {
        totalSessions: Array.isArray(activeSessions) ? activeSessions.length : 0,
        staleSessionsCount: staleSessions.length,
        duplicateSessionUidsCount: duplicateSessionUids.length,
        activeAssignmentCount,
        expiredActiveAssignmentsCount: expiredActiveAssignments.length,
        activeBackupDelegationCount,
        expiredActiveBackupDelegationsCount: expiredActiveBackupDelegations.length,
        securityIncidentsCount: securityIncidents.length
      },
      staleSessions,
      duplicateSessionUids,
      expiredActiveAssignments,
      expiredActiveBackupDelegations,
      securityIncidents,
      proposedFixes
    };
  },

  auditLoadedProfiles() {
    const priests = (typeof AppData !== 'undefined' && Array.isArray(AppData.priests)) ? AppData.priests : [];
    const admins = (typeof AppData !== 'undefined' && Array.isArray(AppData.admins)) ? AppData.admins : [];
    const servants = (typeof AppData !== 'undefined' && Array.isArray(AppData.servants)) ? AppData.servants : [];
    const students = (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [];
    const issues = [];

    const checkList = (arr, label) => {
      for (const item of arr) {
        if (!item) continue;
        if (!item.uid) {
          issues.push({
            severity: 'high',
            collection: label,
            id: item.id || item.name || '—',
            message: `ملف في (${label}) بدون uid مرتبط بحساب مصادقة.`
          });
        }
        if ((item.archived === true || item.accountStatus === 'archived') && item.active === true) {
          issues.push({
            severity: 'medium',
            collection: label,
            id: item.id || item.uid || '—',
            message: `تعارض حالة في (${label}): الحساب مؤرشف وفي نفس الوقت active=true.`
          });
        }
      }
    };

    checkList(priests, 'priest');
    checkList(admins, 'admins');
    checkList(servants, 'servants');
    checkList(students, 'students');
    return {
      counts: { priests: priests.length, admins: admins.length, servants: servants.length, students: students.length },
      issues
    };
  }
};
