const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');
const engineSource = read('public/js/engines/authorization.engine.js');

function loadEngine() {
  const context = vm.createContext({});
  vm.runInContext(`${engineSource}\nglobalThis.AuthorizationEngine = AuthorizationEngine;`, context);
  return context.AuthorizationEngine;
}

const DAY = 86400000;
const NOW = 1_700_000_000_000; // لحظة مرجعية ثابتة للاختبار

function makeAssignment(overrides = {}) {
  return {
    assignmentId: 'a1',
    uid: 'u1',
    category: 'specialized',
    dutyKey: 'subject_teacher',
    grants: { grades: { view: true, edit: true } },
    scope: { subjects: ['math'], classGroups: [] },
    startDateTs: NOW - 10 * DAY,
    endDateTs: NOW + 10 * DAY,
    status: 'active',
    active: true,
    ...overrides
  };
}

/* ─── التحقق الزمني (E5 / E6 / E7) ─── */
test('E5: تكليف ساري داخل النافذة يُمنح الصلاحية', () => {
  const E = loadEngine();
  const a = makeAssignment();
  assert.equal(E.isAssignmentActive(a, NOW), true);
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'math' }, NOW), true);
});

test('E6: انتهاء التكليف يسقط الصلاحية تلقائياً دون أي مهمة مجدولة', () => {
  const E = loadEngine();
  const a = makeAssignment();
  const after = NOW + 11 * DAY;
  assert.equal(E.computedStatus(a, after), 'expired');
  assert.equal(E.isAssignmentActive(a, after), false);
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'math' }, after), false);
});

test('E7: تكليف مستقبلي (scheduled) لا يمنح صلاحية الآن', () => {
  const E = loadEngine();
  const a = makeAssignment({ startDateTs: NOW + 3 * DAY });
  assert.equal(E.computedStatus(a, NOW), 'scheduled');
  assert.equal(E.isAssignmentActive(a, NOW), false);
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'math' }, NOW), false);
});

/* ─── الإلغاء الفوري (E11) ─── */
test('E11: إلغاء التكليف يسحب الصلاحية فوراً', () => {
  const E = loadEngine();
  const a = makeAssignment({ status: 'revoked', active: false });
  assert.equal(E.computedStatus(a, NOW), 'revoked');
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'math' }, NOW), false);
});

/* ─── النطاق (E2 / E3 / E4) ─── */
test('E2: مسؤول المادة لا يعدّل مادة أخرى', () => {
  const E = loadEngine();
  const a = makeAssignment(); // مادته: math
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'science' }, NOW), false);
});

test('E3: مسؤول المادة يعدّل مادته ضمن النطاق', () => {
  const E = loadEngine();
  const a = makeAssignment();
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'math' }, NOW), true);
});

test('E4: مسجل الغياب لا يحصل إلا على attendance.edit', () => {
  const E = loadEngine();
  const a = makeAssignment({
    dutyKey: 'attendance_recorder',
    grants: { attendance: { view: true, edit: true } },
    scope: { subjects: [], classGroups: ['السنة الأولى'] }
  });
  assert.equal(E.can([a], 'attendance', 'edit', { classGroup: 'السنة الأولى' }, NOW), true);
  assert.equal(E.can([a], 'attendance', 'edit', { classGroup: 'السنة الثانية' }, NOW), false);
  assert.equal(E.can([a], 'grades', 'edit', { subjectId: 'math' }, NOW), false);
});

/* ─── الاعتماد النهائي كمُفوَّضية مستقلة (E14 / E15) ─── */
test('E14: الاعتماد النهائي ممنوع دون تفويض ساري', () => {
  const E = loadEngine();
  assert.equal(E.hasFinalApproval([], {}, NOW), false);
  const expired = [{ active: true, startDateTs: NOW - 20 * DAY, endDateTs: NOW - 1 * DAY, scope: {} }];
  assert.equal(E.hasFinalApproval(expired, {}, NOW), false);
});

test('E15: الاعتماد النهائي يعمل مع تفويض ساري', () => {
  const E = loadEngine();
  const delegations = [{ active: true, startDateTs: NOW - DAY, endDateTs: NOW + DAY, scope: {} }];
  assert.equal(E.hasFinalApproval(delegations, {}, NOW), true);
});

/* ─── التجديد (E8) ─── */
test('E8: تجديد التكليف يُنشئ سجلاً جديداً مرتبطاً بالسابق', () => {
  const E = loadEngine();
  const previous = makeAssignment({ assignmentId: 'a1' });
  const result = E.buildRenewal(previous, { startDateTs: NOW, endDateTs: NOW + 30 * DAY });
  assert.equal(result.ok, true);
  assert.equal(result.assignment.renewedFrom, 'a1');
  assert.equal(result.assignment.assignmentId, undefined);
  assert.equal(result.assignment.status, 'active');
});

/* ─── التداخل المتعارض (E17) ─── */
test('E17: يمنع التداخل المتعارض لنفس المسؤولية والنطاق', () => {
  const E = loadEngine();
  const existing = [makeAssignment({ assignmentId: 'a1' })];
  const conflict = E.findConflictingAssignment(existing, { dutyKey: 'subject_teacher', scope: { subjects: ['math'] } }, NOW);
  assert.ok(conflict);
  const noConflict = E.findConflictingAssignment(existing, { dutyKey: 'subject_teacher', scope: { subjects: ['science'] } }, NOW);
  assert.equal(noConflict, null);
});

test('E17b: buildAssignment يرفض التداخل المتعارض', () => {
  const E = loadEngine();
  const existing = [makeAssignment({ assignmentId: 'a1' })];
  const candidate = makeAssignment({ assignmentId: undefined, dutyKey: 'subject_teacher', scope: { subjects: ['math'] } });
  const result = E.buildAssignment(candidate, existing, NOW);
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes('conflicting_assignment'));
});

/* ─── منع التصعيد الذاتي (E9 / E10) ─── */
test('E9: الأمين لا يمنح الصفة العليا ولا يمنح نفسه تكليفاً', () => {
  const E = loadEngine();
  assert.equal(E.canIssueAssignment(['service_manager'], 'priest', 'u9', 'u2'), false);
  assert.equal(E.canIssueAssignment(['service_manager'], 'assistant_service_manager', 'u9', 'u9'), false);
});

test('E9b: إسناد صفة إدارية أساسية يتطلب الأب الكاهن', () => {
  const E = loadEngine();
  assert.equal(E.canIssueAssignment(['service_manager'], 'service_manager', 'u9', 'u2'), false);
  assert.equal(E.canIssueAssignment(['priest'], 'service_manager', 'u1', 'u2'), true);
});

test('E9c: إسناد مسؤولية تخصصية متاح لسلطة الإسناد', () => {
  const E = loadEngine();
  assert.equal(E.canIssueAssignment(['service_manager'], 'subject_teacher', 'u9', 'u2'), true);
  assert.equal(E.canIssueAssignment(['monitor'], 'subject_teacher', 'u9', 'u2'), false);
});

/* ─── منع الاعتماد الذاتي للطلبات (E10) ─── */
test('E10: لا يعتمد مقدّم الطلب طلبه بنفسه', () => {
  const E = loadEngine();
  const request = { status: 'pending', category: 'administrative', requestedByUid: 'u9' };
  assert.equal(E.canApproveRequest(request, { uid: 'u9', isFatherPriest: true }), false);
  assert.equal(E.canApproveRequest(request, { uid: 'u1', isFatherPriest: true }), true);
  assert.equal(E.canApproveRequest(request, { uid: 'u2', duties: ['service_manager'] }), false);
});

/* ─── التحقق من صحة التكليف ─── */
test('validateAssignment: المدة إلزامية وترتيب التواريخ صحيح', () => {
  const E = loadEngine();
  assert.equal(E.validateAssignment({ uid: 'u1', dutyKey: 'assistant', endDateTs: NOW + DAY }).valid, true);
  assert.ok(E.validateAssignment({ uid: 'u1', dutyKey: 'assistant' }).errors.includes('missing_end_date'));
  assert.ok(E.validateAssignment({ uid: 'u1', dutyKey: 'assistant', startDateTs: NOW + 5 * DAY, endDateTs: NOW }).errors.includes('end_before_start'));
});

/* ─── دمج الصلاحيات الفعلية ─── */
test('effectivePermissions: تجمع الصلاحيات السارية وتتجاهل المنتهية', () => {
  const E = loadEngine();
  const assignments = [
    makeAssignment({ assignmentId: 'a1', grants: { grades: { view: true, edit: true } } }),
    makeAssignment({ assignmentId: 'a2', dutyKey: 'attendance_recorder', grants: { attendance: { view: true, edit: true } } }),
    makeAssignment({ assignmentId: 'a3', endDateTs: NOW - DAY, grants: { spiritualNotes: { view: true } } })
  ];
  const perms = E.effectivePermissions(assignments, NOW);
  assert.equal(perms.grades.edit, true);
  assert.equal(perms.attendance.edit, true);
  assert.equal(perms.spiritualNotes, undefined);
});

test('rulesProjection emits only granted actions and enforces the rules assignment limit', () => {
  const E = loadEngine();
  const source = makeAssignment({
    grants: { grades: { view: true, edit: false } },
    scope: { subjects: [], classGroups: [] }
  });
  const projection = E.rulesProjection([source], NOW);
  assert.equal(projection.ok, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(projection.permissions.grades.windows[0].actions)),
    { view: true }
  );

  const scoped = E.rulesProjection([
    makeAssignment({ scope: { subjects: ['math'], classGroups: ['year-1'] } })
  ], NOW);
  assert.deepEqual(
    JSON.parse(JSON.stringify(scoped.permissions.grades.windows[0].actions)),
    { view: true, edit: true }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(scoped.permissions.grades.windows[0].subjects)),
    ['math']
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(scoped.permissions.grades.windows[0].classGroups)),
    ['year-1']
  );

  const merged = E.rulesProjection([
    makeAssignment({ grants: { grades: { view: true } } }),
    makeAssignment({ assignmentId: 'a2', grants: { grades: { edit: true } } })
  ], NOW);
  assert.equal(merged.ok, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(merged.permissions.grades.windows[0].actions)),
    { view: true, edit: true }
  );

  const conflictingWindows = E.rulesProjection([
    makeAssignment({ grants: { grades: { view: true } } }),
    makeAssignment({
      assignmentId: 'a2',
      grants: { grades: { edit: true } },
      scope: { subjects: ['science'], classGroups: [] }
    })
  ], NOW);
  assert.equal(conflictingWindows.ok, false);
  assert.ok(conflictingWindows.errors.includes('too_many_resource_windows'));

  const tooMany = E.rulesProjection(
    Array.from({ length: E.MAX_RULE_ASSIGNMENTS + 1 }, (_, index) =>
      makeAssignment({ assignmentId: `a${index}` })
    ),
    NOW
  );
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.errors.includes('too_many_active_assignments'));
});

/* ─── محوّل الزمن يقبل كل التمثيلات ─── */
test('toMillis: يقبل number/ISO/Firestore Timestamp', () => {
  const E = loadEngine();
  assert.equal(E.toMillis(1234), 1234);
  assert.equal(E.toMillis('1970-01-01T00:00:01.000Z'), 1000);
  assert.equal(E.toMillis({ seconds: 5, nanoseconds: 500000000 }), 5500);
  assert.equal(E.toMillis(null), null);
});

/* ─── حالة الحساب مستقلة عن حالة التكليف (E16 — على مستوى المحرك) ─── */
test('E16: انتهاء التكليف لا يعني انتهاء الحساب (الصلاحيات فقط تسقط)', () => {
  const E = loadEngine();
  const a = makeAssignment();
  const after = NOW + 11 * DAY;
  // التكليف منتهٍ، لكن الكائن (الحساب) لا يتغيّر — لا حذف ولا فقدان بيانات
  assert.equal(E.isAssignmentActive(a, after), false);
  assert.equal(a.status, 'active'); // الحالة المخزّنة تُدار خادمياً، لا تُحذف هنا
  assert.equal(a.uid, 'u1');
});

/* ─── إسقاط مصفوفة الصلاحيات المباشرة والأدوار القياسية ─── */
test('buildProjectionFromMatrix: يُسقط مصفوفة الصلاحيات مع تاريخ نهاية اختياري', () => {
  const E = loadEngine();
  const matrix = {
    students: { view: true, create: true, archive: false },
    attendance: { view: true, edit: false }
  };
  const proj = E.buildProjectionFromMatrix(matrix, { classGroups: ['السنة الأولى'], subjects: [] }, '2026-01-01', '');
  assert.equal(proj.permissions.students.windows.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(proj.permissions.students.windows[0].actions)), { view: true, create: true });
  assert.deepEqual(JSON.parse(JSON.stringify(proj.permissions.students.windows[0].classGroups)), ['السنة الأولى']);
  assert.equal(proj.permissions.students.windows[0].validUntil.getUTCFullYear(), 9999);
  assert.deepEqual(JSON.parse(JSON.stringify(proj.permissions.attendance.windows[0].actions)), { view: true });

  const bounded = E.buildProjectionFromMatrix({ grades: { edit: true } }, { subjects: ['اللاهوت الطقسي'] }, '2026-03-01', '2026-06-30');
  assert.equal(bounded.permissions.grades.windows[0].validUntil.toISOString().slice(0, 10), '2026-06-30');
});

test('grantsForRole: افتراضي الخادم عرض فقط ومنسق الكنترول الإداري يضيف دارسين', () => {
  const E = loadEngine();
  const servantGrants = E.grantsForRole('servant');
  assert.deepEqual(JSON.parse(JSON.stringify(servantGrants.students)), { view: true });
  assert.equal(servantGrants.students.edit, undefined);

  const adminControlGrants = E.grantsForRole('admin_control');
  assert.equal(adminControlGrants.students.create, true);
  assert.equal(adminControlGrants.students.view, true);
});

test('a projection keeps one dated window per assignment, each with its own dates', () => {
  const engine = loadEngine();
  const first = makeAssignment({ assignmentId: 'a-note', dutyKey: 'spiritual_note', grants: { spiritualNotes: { view: true, create: true } }, startDateTs: NOW - 30 * DAY, endDateTs: NOW + 5 * DAY, scope: { subjects: [], classGroups: ['A'] } });
  const second = makeAssignment({ assignmentId: 'a-att', dutyKey: 'attendance_visitation', grants: { attendance: { view: true, edit: true } }, startDateTs: NOW + 20 * DAY, endDateTs: NOW + 60 * DAY, scope: { subjects: [], classGroups: [] } });
  const proj = engine.projectForRules([first, second], { now: NOW });
  assert.equal(proj.ok, true);
  const noteWindow = proj.permissions.spiritualNotes.windows[0];
  assert.equal(noteWindow.validFrom.getTime(), NOW - 30 * DAY);
  assert.equal(noteWindow.validUntil.getTime(), NOW + 5 * DAY);
  assert.deepEqual([...noteWindow.assignmentIds], ['a-note']);
  assert.deepEqual([...noteWindow.classGroups], ['A']);
  const attWindow = proj.permissions.attendance.windows[0];
  assert.equal(attWindow.validFrom.getTime(), NOW + 20 * DAY);
  assert.equal(attWindow.validUntil.getTime(), NOW + 60 * DAY);
  assert.deepEqual([...attWindow.assignmentIds], ['a-att']);
});

test('ending one duty drops only its window and leaves the other duty dated as before', () => {
  const engine = loadEngine();
  const keep = makeAssignment({ assignmentId: 'a-keep', dutyKey: 'class_supervisor', grants: { attendance: { view: true, edit: true } }, startDateTs: NOW - 10 * DAY, endDateTs: NOW + 40 * DAY });
  const gone = makeAssignment({ assignmentId: 'a-gone', dutyKey: 'spiritual_note', grants: { spiritualNotes: { view: true, create: true } }, startDateTs: NOW - 10 * DAY, endDateTs: NOW + 10 * DAY });
  const before = engine.projectForRules([keep, gone], { now: NOW });
  assert.ok(before.permissions.spiritualNotes, 'the duty is granted while it is active');
  const after = engine.projectForRules([{ ...gone, active: false, status: 'revoked' }, keep], { now: NOW });
  assert.equal(after.permissions.spiritualNotes, undefined, 'the ended duty grants nothing');
  assert.equal(after.permissions.attendance.windows[0].validUntil.getTime(), NOW + 40 * DAY, 'the other duty keeps its own dates');
});

test('an expired assignment grants nothing and does not widen the span', () => {
  const engine = loadEngine();
  const expired = makeAssignment({ assignmentId: 'a-old', grants: { spiritualNotes: { view: true } }, startDateTs: NOW - 60 * DAY, endDateTs: NOW - 5 * DAY });
  const proj = engine.projectForRules([expired], { now: NOW });
  assert.equal(proj.baseline, true, 'with no active duty the account falls back to its base role');
  const baselineWindow = proj.permissions.spiritualNotes.windows[0];
  assert.equal(baselineWindow.baseline, true);
  assert.equal(baselineWindow.actions.view, true, 'a servant keeps the standing view of his base role');
  assert.equal(baselineWindow.actions.create, undefined, 'the expired duty grants nothing beyond it');
  assert.equal(engine.can([expired], 'spiritualNotes', 'view', {}, NOW), false);
  assert.equal(engine.assignmentSpan([expired], NOW), null);

  const scheduled = makeAssignment({ assignmentId: 'a-next', grants: { spiritualNotes: { view: true } }, startDateTs: NOW + 3 * DAY, endDateTs: NOW + 30 * DAY });
  const span = engine.assignmentSpan([scheduled], NOW);
  assert.equal(span.validFrom.getTime(), NOW + 3 * DAY);
  assert.equal(span.validUntil.getTime(), NOW + 30 * DAY);
});

test('more than four active assignments are refused, never silently dropped', () => {
  const engine = loadEngine();
  const rows = [1, 2, 3, 4, 5].map(index => makeAssignment({ assignmentId: `a${index}`, grants: { grades: { view: true } } }));
  const proj = engine.projectForRules(rows, { now: NOW });
  assert.equal(proj.ok, false);
  assert.deepEqual([...proj.errors], ['too_many_active_assignments']);
  assert.equal(proj.activeCount, 5);
  assert.equal(proj.maxAssignments, 4);
});

test('two duties on the same permission keep both windows, the one in force first', () => {
  const engine = loadEngine();
  const active = makeAssignment({ assignmentId: 'a-now', grants: { attendance: { view: true, edit: true } }, startDateTs: NOW - 5 * DAY, endDateTs: NOW + 5 * DAY });
  const next = makeAssignment({ assignmentId: 'a-next', grants: { attendance: { view: true, export: true } }, startDateTs: NOW + 20 * DAY, endDateTs: NOW + 50 * DAY });
  const proj = engine.projectForRules([next, active], { now: NOW });
  const windows = proj.permissions.attendance.windows;
  assert.equal(windows.length, 2);
  assert.deepEqual([...windows[0].assignmentIds], ['a-now']);
  assert.equal(proj.sharedResources.length, 1);
  assert.equal(proj.sharedResources[0].resource, 'attendance');
  assert.equal(proj.sharedResources[0].windows, 2);
});
