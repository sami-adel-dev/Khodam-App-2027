const AuthorizationEngine = (() => {
  const MAX_RULE_ASSIGNMENTS = 4;
  const FAR_FUTURE = Date.UTC(9999, 11, 31, 23, 59, 59, 999);
  const ADMINISTRATIVE_DUTIES = new Set(['priest', 'service_manager', 'assistant_service_manager']);

  function toMillis(value) {
    if (value == null) return null;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    if (typeof value.toMillis === 'function') {
      const parsed = value.toMillis();
      return Number.isFinite(parsed) ? parsed : null;
    }
    if (typeof value.seconds === 'number') {
      return (value.seconds * 1000) + Math.floor((Number(value.nanoseconds) || 0) / 1e6);
    }
    return null;
  }

  function computedStatus(assignment, now = Date.now()) {
    if (!assignment) return 'invalid';
    if (assignment.status === 'revoked') return 'revoked';
    if (assignment.status === 'suspended') return 'suspended';
    if (assignment.active === false) return assignment.status || 'inactive';

    const start = toMillis(assignment.startDateTs ?? assignment.validFrom);
    const end = toMillis(assignment.endDateTs ?? assignment.validUntil);
    if (end !== null && now > end) return 'expired';
    if (start !== null && now < start) return 'scheduled';
    return assignment.status === 'expired' ? 'expired' : 'active';
  }

  function isAssignmentActive(assignment, now = Date.now()) {
    if (!assignment || assignment.active === false || ['revoked', 'expired', 'suspended'].includes(assignment.status)) return false;
    const start = toMillis(assignment.startDateTs ?? assignment.validFrom);
    const end = toMillis(assignment.endDateTs ?? assignment.validUntil);
    return (start === null || now >= start) && (end === null || now <= end);
  }

  function scopeMatches(assignment, context = {}) {
    const scope = assignment?.scope || {};
    const subjects = Array.isArray(scope.subjects) ? scope.subjects.map(String) : [];
    const classGroups = Array.isArray(scope.classGroups) ? scope.classGroups.map(String) : [];
    /* الكتاب الدراسي جزء من النطاق: يُختار من كتب الترم الحالي، ويُترك فاضيًا
       ليشمل كل الكتب. سياق بلا كتاب لا يُقيَّد به (الشاشات التي لا تعرف الكتاب). */
    const books = Array.isArray(scope.books) ? scope.books.map(String) : [];
    if (books.length && context.book != null && context.book !== '' && !books.includes(String(context.book))) return false;

    if (assignment?.dutyKey === 'subject_teacher' && subjects.length === 0) return false;
    if (assignment?.dutyKey === 'attendance_recorder' && classGroups.length === 0) return false;
    if (subjects.length && context.subjectId != null && !subjects.includes(String(context.subjectId))) return false;
    if (subjects.length && assignment?.dutyKey === 'subject_teacher'
      && !subjects.includes(String(context.subjectId ?? context.subject ?? ''))) return false;
    if (classGroups.length) {
      const classGroup = context.classGroup ?? context.batchYear;
      if (classGroup != null && !classGroups.includes(String(classGroup))) return false;
      if (classGroup == null && assignment?.dutyKey === 'attendance_recorder') return false;
    }
    return true;
  }

  function can(assignments, resource, action, context = {}, now = Date.now()) {
    return (Array.isArray(assignments) ? assignments : []).some(assignment =>
      isAssignmentActive(assignment, now)
      && assignment.grants?.[resource]?.[action] === true
      && scopeMatches(assignment, context));
  }

  function isDelegationActive(delegation, now = Date.now()) {
    if (!delegation || delegation.active !== true || delegation.status === 'revoked') return false;
    const start = toMillis(delegation.startDateTs ?? delegation.validFrom);
    const end = toMillis(delegation.endDateTs ?? delegation.validUntil);
    return start !== null && end !== null && now >= start && now <= end;
  }

  function hasFinalApproval(delegations, context = {}, now = Date.now()) {
    return (Array.isArray(delegations) ? delegations : []).some(delegation =>
      isDelegationActive(delegation, now) && scopeMatches(delegation, context));
  }

  function scopeValues(scope, key) {
    const values = scope?.[key];
    return Array.isArray(values) ? values.map(String) : [];
  }

  function scopesOverlap(left = {}, right = {}) {
    return ['subjects', 'classGroups'].every(key => {
      const a = scopeValues(left, key);
      const b = scopeValues(right, key);
      return !a.length || !b.length || a.some(value => b.includes(value));
    });
  }

  function windowsOverlap(left, right) {
    const leftStart = toMillis(left?.startDateTs) ?? Number.NEGATIVE_INFINITY;
    const rightStart = toMillis(right?.startDateTs) ?? Number.NEGATIVE_INFINITY;
    const leftEnd = toMillis(left?.endDateTs) ?? Number.POSITIVE_INFINITY;
    const rightEnd = toMillis(right?.endDateTs) ?? Number.POSITIVE_INFINITY;
    return leftStart <= rightEnd && rightStart <= leftEnd;
  }

  function findConflictingAssignment(existing, candidate, now = Date.now()) {
    const rows = Array.isArray(existing) ? existing : [];
    return rows.find(assignment =>
      assignment
      && (!candidate?.uid || assignment.uid === candidate.uid)
      && assignment.dutyKey === candidate?.dutyKey
      && !['revoked', 'expired'].includes(computedStatus(assignment, now))
      && scopesOverlap(assignment.scope, candidate?.scope)
      && windowsOverlap(assignment, candidate)) || null;
  }

  function validateAssignment(assignment = {}) {
    const errors = [];
    if (!assignment.uid) errors.push('missing_uid');
    if (!assignment.dutyKey) errors.push('missing_duty_key');

    const start = toMillis(assignment.startDateTs);
    const end = toMillis(assignment.endDateTs);
    const permanentFatherPriest = assignment.dutyKey === 'priest';
    if (!permanentFatherPriest && end === null) errors.push('missing_end_date');
    if (assignment.startDateTs != null && start === null) errors.push('invalid_start_date');
    if (assignment.endDateTs != null && end === null) errors.push('invalid_end_date');
    if (start !== null && end !== null && end < start) errors.push('end_before_start');
    if (assignment.dutyKey === 'subject_teacher' && !scopeValues(assignment.scope, 'subjects').length) {
      errors.push('missing_subject_scope');
    }
    if (assignment.dutyKey === 'attendance_recorder' && !scopeValues(assignment.scope, 'classGroups').length) {
      errors.push('missing_class_scope');
    }
    return { valid: errors.length === 0, errors };
  }

  function buildAssignment(candidate = {}, existing = [], now = Date.now()) {
    const validation = validateAssignment(candidate);
    const conflict = findConflictingAssignment(existing, candidate, now);
    const errors = [...validation.errors];
    if (conflict) errors.push('conflicting_assignment');
    if (errors.length) return { ok: false, errors, conflict: conflict || null };

    const start = toMillis(candidate.startDateTs);
    return {
      ok: true,
      errors: [],
      assignment: {
        ...candidate,
        status: start !== null && start > now ? 'scheduled' : 'active',
        active: true
      }
    };
  }

  function buildRenewal(previous, changes = {}, now = Date.now()) {
    const assignment = {
      ...previous,
      ...changes,
      assignmentId: undefined,
      renewedFrom: previous?.assignmentId || null,
      status: 'active',
      active: true
    };
    const validation = validateAssignment(assignment);
    if (!previous || !validation.valid) return { ok: false, errors: validation.errors.length ? validation.errors : ['missing_previous_assignment'] };
    const start = toMillis(assignment.startDateTs);
    assignment.status = start !== null && start > now ? 'scheduled' : 'active';
    return { ok: true, errors: [], assignment };
  }

  function canIssueAssignment(actorDuties, targetDuty, actorUid, targetUid) {
    const duties = Array.isArray(actorDuties) ? actorDuties : [actorDuties];
    if (!duties.length || duties.includes('monitor') || actorUid === targetUid) return false;
    if (targetDuty === 'priest') return false;
    if (ADMINISTRATIVE_DUTIES.has(targetDuty)) return duties.includes('priest');
    return duties.includes('priest') || duties.includes('service_manager');
  }

  function canApproveRequest(request, actor = {}) {
    if (!request || request.status !== 'pending' || !actor.uid || request.requestedByUid === actor.uid) return false;
    const duties = Array.isArray(actor.duties) ? actor.duties : [];
    if (request.category === 'administrative') return actor.isFatherPriest === true || duties.includes('priest');
    return actor.isFatherPriest === true || duties.includes('priest') || duties.includes('service_manager');
  }

  function effectivePermissions(assignments, now = Date.now()) {
    const permissions = {};
    (Array.isArray(assignments) ? assignments : []).forEach(assignment => {
      if (!isAssignmentActive(assignment, now)) return;
      Object.entries(assignment.grants || {}).forEach(([resource, actions]) => {
        if (!permissions[resource]) permissions[resource] = {};
        Object.entries(actions || {}).forEach(([action, allowed]) => {
          if (allowed === true) permissions[resource][action] = true;
        });
      });
    });
    return permissions;
  }

  function rulesProjection(assignments, now = Date.now()) {
    const rows = (Array.isArray(assignments) ? assignments : [])
      .filter(assignment => assignment?.active !== false && ['active', 'scheduled'].includes(computedStatus(assignment, now)))
      .map(assignment => ({
        assignment,
        validFrom: new Date(toMillis(assignment.startDateTs) ?? 0),
        validUntil: new Date(toMillis(assignment.endDateTs) ?? FAR_FUTURE)
      }));
    if (rows.length > MAX_RULE_ASSIGNMENTS) {
      return { ok: false, errors: ['too_many_active_assignments'], maxAssignments: MAX_RULE_ASSIGNMENTS };
    }

    const permissions = {};
    let conflictingResource = null;
    const windowKey = window => JSON.stringify([
      window.validFrom.getTime(),
      window.validUntil.getTime(),
      [...window.subjects].sort(),
      [...window.classGroups].sort()
    ]);
    const addWindow = (resource, row) => {
      permissions[resource] ||= {};
      permissions[resource].windows ||= [];
      const windows = permissions[resource].windows;
      if (windows.length === 0) {
        windows.push(row);
      } else if (windowKey(windows[0]) === windowKey(row)) {
        windows[0].actions = { ...windows[0].actions, ...row.actions };
      } else {
        conflictingResource = resource;
      }
    };

    rows.forEach(({ assignment, validFrom, validUntil }) => {
      const subjects = Array.isArray(assignment.scope?.subjects) ? assignment.scope.subjects : [];
      const classGroups = Array.isArray(assignment.scope?.classGroups) ? assignment.scope.classGroups : [];
      const grants = assignment.grants || {};
      Object.entries(grants).forEach(([resource, actions]) => {
        const allowedActions = Object.fromEntries(
          Object.entries(actions || {}).filter(([, allowed]) => allowed === true)
        );
        if (Object.keys(allowedActions).length === 0) return;

        addWindow(resource, {
          validFrom,
          validUntil,
          actions: allowedActions,
          subjects: subjects.map(String),
          classGroups: classGroups.map(String)
        });
      });
    });

    if (conflictingResource) {
      return {
        ok: false,
        errors: ['too_many_resource_windows'],
        resource: conflictingResource,
        maxWindowsPerResource: 1
      };
    }

    return { ok: true, permissions, computedAt: new Date(now), version: 1 };
  }

  function grantsForRole(roleKey) {
    const map = {
      priest: {
        students: { view: true, create: true, edit: true, archive: true, approve: true, export: true },
        servants: { view: true, create: true, edit: true, archive: true, manageUsers: true, managePermissions: true },
        attendance: { view: true, create: true, edit: true, export: true },
        grades: { view: true, create: true, edit: true, approve: true, export: true },
        spiritualNotes: { view: true, create: true, edit: true, approve: true },
        curriculum: { view: true, create: true, edit: true },
        reports: { view: true, export: true },
        system: { view: true, manageSettings: true, viewAuditLog: true },
        audit: { view: true, viewAuditLog: true }
      },
      service_manager: {
        students: { view: true, create: true, edit: true, approve: true, export: true },
        servants: { view: true, create: true, edit: true, manageUsers: true, managePermissions: true },
        attendance: { view: true, create: true, edit: true, export: true },
        grades: { view: true, create: true, edit: true, approve: true, export: true },
        spiritualNotes: { view: true, create: true, edit: true, approve: true },
        curriculum: { view: true, create: true, edit: true },
        reports: { view: true, export: true },
        system: { view: true, manageSettings: true, viewAuditLog: true },
        audit: { view: true, viewAuditLog: true }
      },
      assistant_service_manager: {
        students: { view: true, create: true, edit: true, export: true },
        servants: { view: true, create: true, edit: true },
        attendance: { view: true, create: true, edit: true, export: true },
        grades: { view: true, create: true, edit: true, export: true },
        spiritualNotes: { view: true, create: true, edit: true },
        curriculum: { view: true, create: true, edit: true },
        reports: { view: true, export: true },
        system: { view: true, manageSettings: true }
      },
      service_supervisor: {
        students: { view: true, create: true, edit: true, export: true },
        servants: { view: true },
        attendance: { view: true, create: true, edit: true },
        grades: { view: true, approve: true, export: true },
        spiritualNotes: { view: true, approve: true },
        reports: { view: true, export: true }
      },
      class_supervisor: {
        students: { view: true },
        attendance: { view: true, create: true, edit: true },
        grades: { view: true },
        spiritualNotes: { view: true, create: true, edit: true },
        reports: { view: true }
      },
      attendance_supervisor: {
        students: { view: true },
        attendance: { view: true, create: true, edit: true, export: true },
        spiritualNotes: { view: true }
      },
      spiritual_supervisor: {
        students: { view: true },
        spiritualNotes: { view: true, create: true, edit: true, approve: true }
      },
      curriculum_supervisor: {
        students: { view: true },
        grades: { view: true, create: true, edit: true, export: true },
        curriculum: { view: true, edit: true },
        reports: { view: true, export: true }
      },
      main_control: {
        students: { view: true, create: true, edit: true },
        attendance: { view: true, create: true, edit: true },
        grades: { view: true, create: true, edit: true, approve: true, export: true },
        spiritualNotes: { view: true, approve: true },
        reports: { view: true, export: true }
      },
      subject_teacher: {
        students: { view: true },
        grades: { view: true, create: true, edit: true }
      },
      admin_control: {
        students: { view: true, create: true, edit: true },
        attendance: { view: true, create: true, edit: true },
        grades: { view: true, create: true, edit: true },
        spiritualNotes: { view: true, create: true, edit: true, approve: true },
        reports: { view: true, export: true }
      },
      monitor: {
        students: { view: true },
        attendance: { view: true },
        grades: { view: true },
        spiritualNotes: { view: true },
        reports: { view: true }
      }
    };
    return map[roleKey] || {
      students: { view: true },
      attendance: { view: true },
      grades: { view: true },
      spiritualNotes: { view: true },
      reports: { view: true }
    };
  }

  /* تكليف قديم حُفظ قبل إصلاح الإسقاط قد لا يحمل grants. نستكملها من دور التكليف
     نفسه (نفس دالة grantsForRole التي تُكتب بها grants في مستند التكليف)، فيُصلَح
     الإسقاط عند أول حفظ تالٍ بدل أن يبقى فارغاً للأبد. */
  function withDutyGrants(assignment) {
    if (!assignment || typeof assignment !== 'object') return assignment;
    if (assignment.grants && Object.keys(assignment.grants).length) return assignment;
    const roleKey = assignment.role || assignment.dutyKey || assignment.duty;
    if (!roleKey) return assignment;
    return { ...assignment, grants: grantsForRole(roleKey) };
  }

  function onlyTrue(actions) {
    return Object.fromEntries(Object.entries(actions || {}).filter(([, allowed]) => allowed === true));
  }

  /* نافذة التكليف: بدايتها ونهايتها من التكليف نفسه، لا من وقت الحفظ */
  function assignmentBounds(assignment) {
    const start = toMillis(assignment?.startDateTs ?? assignment?.startDate ?? assignment?.validFrom) ?? 0;
    const end = toMillis(assignment?.endDateTs ?? assignment?.endDate ?? assignment?.validUntil);
    return { start, end: end == null ? FAR_FUTURE : end };
  }

  /* المدى الذي تغطيه تكليفات الحساب النشطة أو القادمة — يُستخدم لتحجيم تعديل المصفوفة */
  function assignmentSpan(assignments, now = Date.now()) {
    const rows = (Array.isArray(assignments) ? assignments : [])
      .filter(assignment => assignment && assignment.active !== false
        && ['active', 'scheduled'].includes(computedStatus(assignment, now)));
    if (!rows.length) return null;
    const bounds = rows.map(assignmentBounds);
    return {
      validFrom: new Date(Math.min(...bounds.map(b => b.start))),
      validUntil: new Date(Math.max(...bounds.map(b => b.end))),
      assignments: rows.length
    };
  }

  /* إسقاط يقرأه Firestore: نافذة لكل تكليف ولكل مورد، ونافذة أساس الدور عندما لا يوجد تكليف.
     windows[0] هي النافذة السارية الآن (أو القادمة، أو آخر واحدة انتهت) لأن قواعد Firestore
     تقرأ النافذة الأولى فقط اليوم. */
  function projectForRules(assignments, options = {}) {
    const now = options.now ?? Date.now();
    const baseRole = options.baseRole || 'servant';
    const rows = (Array.isArray(assignments) ? assignments : [])
      .filter(assignment => assignment && assignment.active !== false
        && ['active', 'scheduled'].includes(computedStatus(assignment, now)));

    if (rows.length > MAX_RULE_ASSIGNMENTS) {
      return {
        ok: false,
        errors: ['too_many_active_assignments'],
        activeCount: rows.length,
        maxAssignments: MAX_RULE_ASSIGNMENTS
      };
    }

    const permissions = {};
    const pushWindow = (resource, window) => {
      const bucket = permissions[resource] ||= { windows: [] };
      const twin = bucket.windows.find(existing =>
        existing.validFrom.getTime() === window.validFrom.getTime()
        && existing.validUntil.getTime() === window.validUntil.getTime()
        && JSON.stringify([...existing.subjects].sort()) === JSON.stringify([...window.subjects].sort())
        && JSON.stringify([...existing.classGroups].sort()) === JSON.stringify([...window.classGroups].sort())
        && JSON.stringify([...(existing.books || [])].sort()) === JSON.stringify([...(window.books || [])].sort()));
      if (twin) {
        twin.actions = { ...twin.actions, ...window.actions };
        twin.assignmentIds = [...new Set([...twin.assignmentIds, ...window.assignmentIds])];
        return;
      }
      bucket.windows.push(window);
    };

    if (!rows.length) {
      /* لا تكليف: يبقى أساس الدور وحده (خادم يرى ولا يكتب)، وهو حق دائم لا تكليف مؤقت */
      Object.entries(grantsForRole(baseRole)).forEach(([resource, actions]) => {
        const allowed = onlyTrue(actions);
        if (!Object.keys(allowed).length) return;
        pushWindow(resource, {
          validFrom: new Date(0), validUntil: new Date(FAR_FUTURE),
          actions: allowed, subjects: [], classGroups: [], books: [], baseline: true, assignmentIds: []
        });
      });
      return { ok: true, permissions, baseline: true, activeAssignments: 0, sharedResources: [], computedAt: new Date(now), version: 3 };
    }

    rows.forEach(assignment => {
      const bounds = assignmentBounds(assignment);
      const subjects = Array.isArray(assignment.scope?.subjects) ? assignment.scope.subjects.map(String) : [];
      const classGroups = Array.isArray(assignment.scope?.classGroups) ? assignment.scope.classGroups.map(String) : [];
      const books = Array.isArray(assignment.scope?.books) ? assignment.scope.books.map(String) : [];
      const assignmentId = assignment.assignmentId || assignment.id || '';
      Object.entries(assignment.grants || {}).forEach(([resource, actions]) => {
        const allowed = onlyTrue(actions);
        if (!Object.keys(allowed).length) return;
        pushWindow(resource, {
          validFrom: new Date(bounds.start), validUntil: new Date(bounds.end),
          actions: allowed, subjects, classGroups, books, assignmentIds: assignmentId ? [assignmentId] : []
        });
      });
    });

    /* ترتيب النوافذ: السارية الآن، ثم القادمة، ثم المنتهية (الأحدث أولًا) */
    const rank = window => {
      const start = window.validFrom.getTime();
      const end = window.validUntil.getTime();
      if (start <= now && now <= end) return 0;
      if (start > now) return 1;
      return 2;
    };
    Object.values(permissions).forEach(bucket => {
      bucket.windows.sort((left, right) => {
        const byRank = rank(left) - rank(right);
        if (byRank !== 0) return byRank;
        if (rank(left) === 2) return right.validUntil - left.validUntil;
        return left.validFrom - right.validFrom;
      });
    });

    const sharedResources = Object.entries(permissions)
      .filter(([, bucket]) => bucket.windows.length > 1)
      .map(([resource, bucket]) => ({ resource, windows: bucket.windows.length }));

    return {
      ok: true,
      permissions,
      baseline: false,
      activeAssignments: rows.length,
      sharedResources,
      computedAt: new Date(now),
      version: 3
    };
  }

  function buildProjectionFromMatrix(permissions = {}, scope = {}, validFrom = new Date(), validUntil = null) {
    const fromDate = validFrom instanceof Date ? validFrom : new Date(toMillis(validFrom) ?? Date.now());
    const untilDate = validUntil ? (validUntil instanceof Date ? validUntil : new Date(toMillis(validUntil))) : new Date(FAR_FUTURE);
    const subjects = Array.isArray(scope?.subjects) ? scope.subjects.map(String) : [];
    const classGroups = Array.isArray(scope?.classGroups) ? scope.classGroups.map(String) : [];
    const books = Array.isArray(scope?.books) ? scope.books.map(String) : [];
    const projected = {};
    Object.entries(permissions || {}).forEach(([resource, actions]) => {
      const allowedActions = Object.fromEntries(
        Object.entries(actions || {}).filter(([, allowed]) => allowed === true)
      );
      if (Object.keys(allowedActions).length === 0) return;
      projected[resource] = {
        windows: [{
          validFrom: fromDate,
          validUntil: untilDate,
          actions: allowedActions,
          subjects,
          classGroups,
          books
        }]
      };
    });
    return { permissions: projected, computedAt: new Date(), version: 2 };
  }

  return {
    MAX_RULE_ASSIGNMENTS,
    toMillis,
    computedStatus,
    isAssignmentActive,
    scopeMatches,
    can,
    isDelegationActive,
    hasFinalApproval,
    findConflictingAssignment,
    validateAssignment,
    buildAssignment,
    buildRenewal,
    canIssueAssignment,
    canApproveRequest,
    effectivePermissions,
    rulesProjection,
    grantsForRole,
    projectForRules,
    withDutyGrants,
    assignmentSpan,
    buildProjectionFromMatrix
  };
})();
