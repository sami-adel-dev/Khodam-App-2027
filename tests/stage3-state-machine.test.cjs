/* اختبارات قبول المرحلة 3: آلة حالات النتيجة، حماية الاعتماد من طبقة الخدمة،
   إغلاق الترم، وإصدارات التصحيح بعد الاعتماد. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const engineSource = fs.readFileSync(path.join(workspace, 'public/js/engines/result.engine.js'), 'utf8');
const adminSource = fs.readFileSync(path.join(workspace, 'public/js/modules/admin.js'), 'utf8');
const academicUiSource = fs.readFileSync(path.join(workspace, 'public/js/ui/settings-academic-unit.js'), 'utf8');
const configSource = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const rulesSource = fs.readFileSync(path.join(workspace, 'firebase/firestore.rules'), 'utf8');

const clone = value => JSON.parse(JSON.stringify(value));

function makeRecord(overrides = {}) {
  return {
    termId: 'T1',
    term: 'الترم الأول',
    studyBook: 'الكتاب الأول',
    resultStatus: 'under_review',
    resultState: 'NOT_REVIEWED',
    resultVersion: 1,
    resultVersions: [],
    verdictKey: 'passed',
    verdictLabel: 'ناجح',
    attendancePercent: 80,
    spiritualCommitment: 80,
    courseworkPercent: 80,
    subjects: [{ subject: 'ar', label: 'العربية', status: 'passed', grade: 70 }],
    sections: {
      spiritual: { pendingMonths: [] },
      exams: { subjects: [{ subject: 'ar', label: 'العربية', status: 'passed', grade: 70 }] }
    },
    computedAt: '2026-12-20T10:00:00.000Z',
    computedBy: 'أمين الخدمة',
    computedById: 'amin-1',
    ...overrides
  };
}

function makeStudent(record, termId = 'T1', extra = {}) {
  return {
    id: 's1',
    name: 'مينا',
    code: 'ST-001',
    carriedSubjects: [],
    academicTerms: record ? [{ ...record, termId }] : [],
    ...extra
  };
}

function boot({ record = makeRecord(), students = null, currentUser = null } = {}) {
  const student = students ? null : makeStudent(record);
  const AppData = { students: students || [student] };
  const studentWrites = [];
  const mirrorWrites = [];
  const changeRecords = [];
  const audits = [];
  const logs = [];
  const evaluateCalls = [];

  const State = {
    currentUser: currentUser || { type: 'admin', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest', roleLabel: 'الأب الكاهن' } }
  };

  const Helpers = {
    isFatherPriest: actor => String(actor?.role || '').toLowerCase() === 'priest',
    hasMatrixPermission: (actor, area, permission) => Boolean(actor?.matrix?.[area]?.[permission])
  };

  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Map, Set, Promise, Error,
    AppData,
    State,
    Helpers,
    RESULT_STATUSES: {
      not_created: 'لم تُنشأ النتيجة',
      under_review: 'تحت المراجعة',
      pending_approval: 'تحت الاعتماد',
      approved: 'معتمدة',
      correction_requested: 'بها طلب تصحيح',
      rejected: 'مرفوضة'
    },
    COLLECTIONS: { STUDENTS: 'students' },
    serverTimestamp: () => ({ serverTimestamp: true }),
    TermPerformance: {
      resultEntry: (target, termId) => (Array.isArray(target?.academicTerms) ? target.academicTerms : [])
        .find(item => item && String(item.termId) === String(termId)) || {}
    },
    SystemConfig: {
      actorStamp: actor => {
        const data = (actor && actor.data) || actor || {};
        return {
          uid: String(data.uid || ''),
          name: String(data.name || data.email || ''),
          role: String(data.role || ''),
          roleLabel: String(data.roleLabel || data.role || ''),
          at: new Date().toISOString()
        };
      }
    },
    AuditEntry: {
      build: payload => payload,
      append: (payload, scope) => { audits.push({ payload, scope }); return Promise.resolve({ id: `audit-${audits.length}` }); }
    },
    DB: {
      updateStudent: (id, updates) => { studentWrites.push({ id, updates }); return Promise.resolve(); },
      setTermResultStatus: (studentId, termId, status, state) => {
        mirrorWrites.push({ path: `termResultStatus/${studentId}__${termId}`, data: { status, state } });
        return Promise.resolve();
      },
      addLog: entry => { logs.push(entry); return Promise.resolve(); }
    },
    ChangeRecord: {
      write: (payload, actor) => { changeRecords.push({ payload, actor }); return Promise.resolve({ id: `chg-${changeRecords.length}` }); }
    }
  });

  vm.runInContext(`${engineSource}\nglobalThis.__RE = ResultEngine;`, context);
  const engine = context.__RE;
  const originalEvaluate = engine.evaluate;
  engine.evaluate = input => {
    evaluateCalls.push(input);
    if (typeof engine.__stubEvaluate === 'function') return engine.__stubEvaluate(input);
    return originalEvaluate.call(engine, input);
  };
  return { engine, student, AppData, studentWrites, mirrorWrites, changeRecords, audits, logs, evaluateCalls, State };
}

const amin = { uid: 'amin-1', name: 'أمين الخدمة', role: 'service_manager', roleLabel: 'أمين الخدمة' };
const priest = { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest', roleLabel: 'الأب الكاهن' };
const technicalRoles = ['dev', 'developer', 'admin', 'platform_admin'];
const technicalActor = role => ({ uid: `${role}-1`, name: 'فريق التشغيل', role, roleLabel: 'التقنية' });

function auditCodes(engine, cases) {
  cases.forEach(([from, to, expected]) => assert.equal(engine.canTransition(from, to), expected, `${from} -> ${to}`));
}

test('canonical result states map to and from legacy statuses, and transitions follow the state machine', () => {
  const { engine } = boot();
  const expected = {
    not_created: 'NOT_REVIEWED',
    under_review: 'NOT_REVIEWED',
    pending_approval: 'PENDING_APPROVAL',
    approved: 'APPROVED',
    correction_requested: 'RETURNED',
    returned: 'RETURNED',
    rejected: 'REJECTED'
  };
  Object.entries(expected).forEach(([status, state]) => {
    assert.equal(engine.resultStateOf(status), state);
    assert.equal(engine.resultStateOf({ resultStatus: status }), state);
  });
  assert.equal(engine.resultStateOf({ resultState: 'APPROVED' }), 'APPROVED');
  assert.equal(engine.resultStateOf({}), 'NOT_REVIEWED');

  auditCodes(engine, [
    ['NOT_REVIEWED', 'PENDING_APPROVAL', true],
    ['NOT_REVIEWED', 'RETURNED', true],
    ['NOT_REVIEWED', 'REJECTED', true],
    ['NOT_REVIEWED', 'APPROVED', false],
    ['PENDING_APPROVAL', 'APPROVED', true],
    ['PENDING_APPROVAL', 'RETURNED', true],
    ['PENDING_APPROVAL', 'REJECTED', true],
    ['PENDING_APPROVAL', 'NOT_REVIEWED', true],
    ['APPROVED', 'NOT_REVIEWED', true],
    ['APPROVED', 'PENDING_APPROVAL', false],
    ['APPROVED', 'RETURNED', false],
    ['APPROVED', 'REJECTED', false],
    ['RETURNED', 'NOT_REVIEWED', true],
    ['RETURNED', 'PENDING_APPROVAL', false],
    ['RETURNED', 'APPROVED', false],
    ['REJECTED', 'NOT_REVIEWED', true],
    ['REJECTED', 'APPROVED', false],
    ['REJECTED', 'PENDING_APPROVAL', false]
  ]);

  const error = engine.resultError('NOT_REVIEWED', 'نتيجة غير مراجعة', { termId: 'T1' });
  assert.equal(error.code, 'NOT_REVIEWED');
  assert.match(error.message, /^NOT_REVIEWED: /);
  assert.equal(error.termId, 'T1');
});

test('approval protection lives in the service layer: R-TEC is blocked on every path, and the amin cannot finalise', async () => {
  for (const role of technicalRoles) {
    const { engine, student, evaluateCalls } = boot();
    const actor = technicalActor(role);
    assert.equal(engine.canCompute(actor), false, `${role} cannot compute`);
    assert.equal(engine.canApprove(actor), false, `${role} cannot approve`);
    assert.equal(engine.isFinalApprover(actor), false, `${role} is never final approver`);
    await assert.rejects(() => engine.apply(student, 'T1', { actor, status: 'under_review' }), error => error.code === 'FORBIDDEN_COMPUTE');
    await assert.rejects(() => engine.markReviewed(student, 'T1', actor, {}), error => error.code === 'FORBIDDEN_APPROVAL');
    await assert.rejects(() => engine.markApproved(student, 'T1', actor, {}), error => error.code === 'FORBIDDEN_APPROVAL');
    await assert.rejects(() => engine.markReturned(student, 'T1', actor, { reason: 'x' }), error => error.code === 'FORBIDDEN_APPROVAL');
    await assert.rejects(() => engine.markRejected(student, 'T1', actor, { reason: 'x' }), error => error.code === 'FORBIDDEN_APPROVAL');
    assert.equal(evaluateCalls.length, 0, 'الرفض يسبق أي احتساب');
    assert.equal(student.academicTerms[0].resultStatus, 'under_review');
  }

  const { engine, student, mirrorWrites } = boot();
  await assert.rejects(() => engine.markApproved(student, 'T1', { role: 'student', type: 'student' }, {}), error => error.code === 'FORBIDDEN_APPROVAL');
  await assert.rejects(() => engine.markApproved(student, 'T1', priest, {}), error => error.code === 'NOT_REVIEWED', 'لا اعتماد نهائي لنتيجة غير مراجعة');
  assert.equal(student.academicTerms[0].resultStatus, 'under_review');
  assert.equal(mirrorWrites.length, 0, 'لا كتابة عند رفض الاعتماد');

  const preliminary = await engine.markApproved(student, 'T1', amin, {});
  assert.equal(preliminary.resultStatus, 'pending_approval');
  assert.equal(preliminary.resultState, 'PENDING_APPROVAL');
  await assert.rejects(() => engine.markApproved(student, 'T1', amin, {}), error => error.code === 'INVALID_STATE');
  await assert.rejects(() => engine.markRejected(student, 'T1', amin, { reason: 'x' }), error => error.code === 'FORBIDDEN_APPROVAL', 'الرفض للأب الكاهن');
  const finalised = await engine.markApproved(student, 'T1', priest, {});
  assert.equal(finalised.resultStatus, 'approved');
  assert.equal(finalised.resultState, 'APPROVED');
  await assert.rejects(() => engine.markApproved(student, 'T1', priest, {}), error => error.code === 'ALREADY_APPROVED');
});

test('state transitions return and reject records with reason, actor, audit and change log; invalid transitions are refused', async () => {
  const { engine, student, audits, changeRecords, mirrorWrites } = boot();
  const returned = await engine.markReturned(student, 'T1', amin, { reason: 'مراجعة الدرجات' });
  assert.equal(returned.resultStatus, 'correction_requested');
  assert.equal(returned.resultState, 'RETURNED');
  assert.equal(returned.returnedBy, 'أمين الخدمة');
  assert.equal(returned.returnReason, 'مراجعة الدرجات');
  assert.ok(returned.returnedAt);
  assert.equal(mirrorWrites.at(-1).data.status, 'correction_requested');
  assert.equal(mirrorWrites.at(-1).data.state, 'RETURNED');
  assert.equal(audits.at(-1).payload.action, 'result.return');
  assert.equal(changeRecords.at(-1).payload.steps[1].after, 'RETURNED');
  await assert.rejects(() => engine.markApproved(student, 'T1', amin, {}), error => error.code === 'INVALID_STATE');
  await assert.rejects(() => engine.markApproved(student, 'T1', priest, {}), error => error.code === 'INVALID_STATE');

  const boot2 = boot();
  const rejected = await boot2.engine.markRejected(boot2.student, 'T1', priest, { reason: 'بيانات غير مكتملة' });
  assert.equal(rejected.resultStatus, 'rejected');
  assert.equal(rejected.resultState, 'REJECTED');
  assert.equal(rejected.rejectedBy, 'الأب الكاهن');
  assert.equal(rejected.rejectReason, 'بيانات غير مكتملة');
  assert.equal(boot2.audits.at(-1).payload.action, 'result.reject');
  await assert.rejects(() => boot2.engine.markRejected(boot2.student, 'T1', amin, { reason: 'x' }), error => error.code === 'FORBIDDEN_APPROVAL');
  await assert.rejects(() => boot2.engine.markApproved(boot2.student, 'T1', priest, {}), error => error.code === 'INVALID_STATE');

  const boot3 = boot({ record: makeRecord({ resultStatus: 'pending_approval', resultState: 'PENDING_APPROVAL' }) });
  await boot3.engine.markApproved(boot3.student, 'T1', priest, {});
  await assert.rejects(() => boot3.engine.markReturned(boot3.student, 'T1', priest, { reason: 'x' }), error => error.code === 'INVALID_STATE');
  await assert.rejects(() => boot3.engine.markRejected(boot3.student, 'T1', priest, { reason: 'x' }), error => error.code === 'INVALID_STATE');
});

test('a reviewed record moves NOT_REVIEWED -> PENDING_APPROVAL by the amin or priest, then only the priest finalises', async () => {
  const first = boot();
  const reviewed = await first.engine.markReviewed(first.student, 'T1', amin, { reason: 'رُوجعت' });
  assert.equal(reviewed.resultStatus, 'pending_approval');
  assert.equal(reviewed.resultState, 'PENDING_APPROVAL');
  assert.equal(reviewed.awaitingFinalApproval, true);
  await assert.rejects(() => first.engine.markReviewed(first.student, 'T1', priest, {}), error => error.code === 'INVALID_STATE');
  const finalised = await first.engine.markApproved(first.student, 'T1', priest, {});
  assert.equal(finalised.resultStatus, 'approved');

  const second = boot();
  const reviewedByPriest = await second.engine.markReviewed(second.student, 'T1', priest, {});
  assert.equal(reviewedByPriest.resultStatus, 'pending_approval');
  assert.equal(reviewedByPriest.awaitingFinalApproval, true);
  const final2 = await second.engine.markApproved(second.student, 'T1', priest, {});
  assert.equal(final2.resultStatus, 'approved');
});

test('recomputing cannot silently replace an approved result or set a non-review state', async () => {
  const approved = makeRecord({
    resultStatus: 'approved', resultState: 'APPROVED',
    approvedBy: 'الأب الكاهن', approvedById: 'priest-1', approvedAt: '2026-12-21T10:00:00.000Z'
  });
  const { engine, student, evaluateCalls, mirrorWrites } = boot({ record: approved });
  await assert.rejects(() => engine.apply(student, 'T1', { actor: amin, status: 'under_review' }), error => error.code === 'ALREADY_APPROVED');
  assert.equal(evaluateCalls.length, 0);
  assert.equal(student.academicTerms[0].resultStatus, 'approved');
  assert.equal(mirrorWrites.length, 0);

  const second = boot();
  await assert.rejects(() => second.engine.apply(second.student, 'T1', { actor: amin, status: 'approved' }), error => error.code === 'INVALID_STATE');
  assert.equal(second.evaluateCalls.length, 0);

  const third = boot();
  await third.engine.markApproved(third.student, 'T1', amin, {});
  third.engine.__stubEvaluate = () => ({ verdict: { key: 'passed', label: 'ناجح' }, attendancePercent: 80, spiritualCommitment: 80, courseworkPercent: 80, policyUsed: {} });
  third.engine.examsChanged = () => false;
  third.engine.policyChanged = () => false;
  third.engine.buildRecord = (evaluation, status) => ({ termId: 'T1', termLabel: 'الترم الأول', resultStatus: status, verdictKey: evaluation.verdict.key, verdictLabel: evaluation.verdict.label, subjects: [] });
  const record = await third.engine.apply(third.student, 'T1', { actor: amin, status: 'under_review' });
  assert.equal(record.resultStatus, 'pending_approval');
  assert.equal(record.resultState, 'PENDING_APPROVAL');
  assert.equal(third.changeRecords.length, 1, 'لا سحب صامت بلا تغيّر أرقام');
});

test('term close gate blocks while any member lacks an approved result, lists them, and opens once all are approved', async () => {
  const students = [
    makeStudent(makeRecord({ resultStatus: 'approved', resultState: 'APPROVED' }), 'T1', { id: 'A', name: 'أنطون', code: 'C1' }),
    makeStudent(makeRecord({ resultStatus: 'pending_approval', resultState: 'PENDING_APPROVAL' }), 'T1', { id: 'B', name: 'بطرس', code: 'C2' }),
    makeStudent(makeRecord({ resultStatus: 'correction_requested', resultState: 'RETURNED' }), 'T1', { id: 'D', name: 'دانيال', code: 'C4' }),
    makeStudent(makeRecord({ resultStatus: 'rejected', resultState: 'REJECTED' }), 'T1', { id: 'E', name: 'إسحق', code: 'C5' }),
    { id: 'F', name: 'فادي', code: 'C6', enrollments: [{ termId: 'T1' }] },
    makeStudent(makeRecord({ resultStatus: 'approved', resultState: 'APPROVED' }), 'T2', { id: 'G', name: 'جرجس', code: 'C7' })
  ];
  const { engine } = boot({ students, record: null });

  const gate = engine.termCloseGate('T1');
  assert.equal(gate.ok, false);
  assert.equal(gate.code, 'TERM_HAS_UNAPPROVED_RESULTS');
  assert.equal(gate.total, 5);
  assert.equal(gate.approvedCount, 1);
  assert.equal(gate.count, 4);
  const byId = Object.fromEntries(gate.unapproved.map(item => [item.studentId, item]));
  assert.equal(byId.B.resultState, 'PENDING_APPROVAL');
  assert.equal(byId.D.resultState, 'RETURNED');
  assert.equal(byId.E.resultState, 'REJECTED');
  assert.equal(byId.F.resultState, 'NOT_REVIEWED');
  assert.equal(byId.F.reason, 'NO_RESULT');
  assert.ok(!byId.G && !byId.A, 'المعتمد والمستبعد من الترم لا يظهران');

  assert.throws(() => engine.assertTermCanClose('T1'), error => {
    assert.equal(error.code, 'TERM_HAS_UNAPPROVED_RESULTS');
    assert.equal(error.count, 4);
    assert.equal(error.unapproved.length, 4);
    assert.equal(error.unapproved.map(item => item.studentId).sort().join(','), 'B,D,E,F');
    return true;
  });

  const allApproved = [
    makeStudent(makeRecord({ resultStatus: 'approved', resultState: 'APPROVED' }), 'T1', { id: 'A', name: 'أنطون' }),
    makeStudent(makeRecord({ resultStatus: 'approved', resultState: 'APPROVED' }), 'T1', { id: 'B', name: 'بطرس' }),
    makeStudent(makeRecord({ resultStatus: 'approved', resultState: 'APPROVED' }), 'T2', { id: 'G', name: 'جرجس' })
  ];
  const okCtx = boot({ students: allApproved, record: null });
  const okGate = okCtx.engine.termCloseGate('T1');
  assert.equal(okGate.ok, true);
  assert.equal(okGate.code, null);
  assert.equal(okGate.total, 2);
  assert.equal(okGate.approvedCount, 2);
  assert.equal(okGate.count, 0);
  assert.equal(JSON.stringify(okCtx.engine.assertTermCanClose('T1')), JSON.stringify(okGate));
});

test('term closing UI and freeze engine enforce the gate and the priest-only closure with persisted audit records', () => {
  const freezeStart = adminSource.indexOf('async function freezeTermSnapshot');
  const freezeEnd = adminSource.indexOf('async function removeTermSnapshot', freezeStart);
  const freezeBody = adminSource.slice(freezeStart, freezeEnd);
  assert.ok(freezeBody.includes('ResultEngine.isFinalApprover(actor)'), 'إغلاق الترم لا يمر إلا من الأب الكاهن');
  assert.ok(freezeBody.includes('ResultEngine.termCloseGate(termId)'), 'الإغلاق يمر على بوابة النتائج');
  assert.ok(freezeBody.includes('TERM_HAS_UNAPPROVED_RESULTS'), 'رمز المنع ظاهر في الرسالة');
  assert.ok(freezeBody.includes('closeGate.unapproved.map'), 'قائمة من لم تُعتمد نتائجهم تُعرض');
  assert.ok(freezeBody.includes('termClosures'), 'سجل الإغلاق يُحفظ في الإعدادات');
  assert.ok(freezeBody.includes("action: 'term.close'"), 'قيد التدقيق يُكتب');

  assert.match(configSource, /termClosures\(\)/);
  assert.match(configSource, /termClosed\(termId\)/);
  assert.match(rulesSource, /resultTransitionAllowedV2/);

  const closeStart = academicUiSource.indexOf('function closeTerm()');
  const confirmStart = academicUiSource.indexOf('function confirmCloseTerm');
  const closeBody = academicUiSource.slice(closeStart, confirmStart);
  const confirmBody = academicUiSource.slice(confirmStart, academicUiSource.indexOf('\nfunction ', confirmStart + 10));
  assert.ok(closeBody.includes('ResultEngine.termCloseGate(term.id)'), 'زر الإغلاق يفحص البوابة قبل التأكيد');
  assert.ok(confirmBody.includes('ResultEngine.termCloseGate(termId)'), 'التأكيد يعيد الفحص من الخدمة');
  assert.ok(confirmBody.includes('return freezeTermSnapshot(termId);'), 'الإغلاق يمر عبر محرك التثبيت');
});

test('post-approval correction creates a new version, preserves the approved version untouched, and records reason/actor/audit', async () => {
  const approvedV1 = makeRecord({
    resultStatus: 'approved', resultState: 'APPROVED', resultVersion: 1, resultVersions: [],
    approvedBy: 'الأب الكاهن', approvedById: 'priest-1', approvedByRole: 'priest', approvedByRoleLabel: 'الأب الكاهن',
    approvedAt: '2026-12-21T10:00:00.000Z', finalizedBy: 'الأب الكاهن', finalizedById: 'priest-1', finalizedAt: '2026-12-21T10:00:00.000Z'
  });
  const untouched = clone(approvedV1);

  for (const actor of [amin, technicalActor('dev'), technicalActor('developer'), { role: 'student', type: 'student' }]) {
    const blocked = boot({ record: approvedV1 });
    await assert.rejects(
      () => blocked.engine.reopenAfterCorrection(blocked.student, 'T1', actor, { reason: 'تصحيح' }),
      error => error.code === 'FORBIDDEN_APPROVAL'
    );
    assert.equal(blocked.student.academicTerms[0].resultVersion, 1, 'لا إصدار جديد بلا صلاحية');
    assert.equal(blocked.changeRecords.length, 0);
  }

  const { engine, student, audits, logs, changeRecords } = boot({ record: approvedV1 });
  const reopened = await engine.reopenAfterCorrection(student, 'T1', priest, {
    reason: 'تصحيح درجة العربية',
    steps: [{ field: 'subjects.ar.grade', before: 70, after: 75 }]
  });
  assert.equal(reopened.resultVersion, 2);
  assert.equal(reopened.resultStatus, 'under_review');
  assert.equal(reopened.resultState, 'NOT_REVIEWED');
  assert.equal(reopened.approvedAt, '');
  assert.equal(reopened.approvedBy, '');
  assert.equal(reopened.finalizedBy, '');
  assert.equal(reopened.reopenReason, 'تصحيح درجة العربية');
  assert.equal(reopened.reopenedBy, 'الأب الكاهن');
  assert.equal(reopened.reopenedById, 'priest-1');
  assert.equal(reopened.reopenedByRole, 'priest');
  assert.ok(reopened.reopenedAt, 'وقت التصحيح مسجّل');
  assert.equal(reopened.previousApproval.resultVersion, 1);
  assert.equal(reopened.previousApproval.approvedAt, untouched.approvedAt);
  assert.equal(reopened.previousApproval.approvedBy, 'الأب الكاهن');

  assert.equal(reopened.resultVersions.length, 1, 'الإصدار السابق محفوظ');
  const archived = reopened.resultVersions[0];
  assert.equal(archived.resultVersion, 1);
  assert.equal(archived.resultStatus, 'approved');
  assert.equal(archived.resultState, 'APPROVED');
  assert.equal(archived.approvedBy, untouched.approvedBy);
  assert.equal(archived.approvedAt, untouched.approvedAt);
  assert.equal(archived.verdictKey, untouched.verdictKey);
  assert.equal(archived.resultVersions, undefined, 'لا تكرار متداخل للإصدارات داخل النسخة المحفوظة');
  assert.equal(JSON.stringify(archived.subjects), JSON.stringify(untouched.subjects));
  assert.notEqual(archived, reopened, 'النسخة المحفوظة مستقلة عن السجل الحالي');

  const change = changeRecords.at(-1).payload;
  assert.equal(change.reason, 'تصحيح درجة العربية');
  assert.equal(change.steps[0].before, 'approved');
  assert.equal(change.steps[0].after, 'under_review');
  assert.equal(change.steps[1].field, 'academicTerms.T1.resultVersion');
  assert.equal(change.steps[1].before, 1);
  assert.equal(change.steps[1].after, 2);
  assert.equal(change.steps[2].field, 'subjects.ar.grade');
  assert.equal(changeRecords.at(-1).actor.name, 'الأب الكاهن');

  const audit = audits.at(-1).payload;
  assert.equal(audit.action, 'result.reopen');
  assert.equal(audit.before.resultStatus, 'approved');
  assert.equal(audit.before.resultVersion, 1);
  assert.equal(audit.after.resultStatus, 'under_review');
  assert.equal(audit.after.resultVersion, 2);
  assert.equal(audit.after.reason, 'تصحيح درجة العربية');
  assert.equal(audit.actor.uid, 'priest-1');
  assert.equal(audit.actor.role, 'priest');
  assert.equal(audit.reason, 'تصحيح درجة العربية');
  assert.equal(audit.result.previousVersion, 1);
  assert.equal(audit.result.newVersion, 2);
  assert.equal(logs.at(-1).action, 'إرجاع نتيجة معتمدة للمراجعة بعد تصحيح');
  assert.match(logs.at(-1).details, /إصدار 2/);
});

test('the reopened version keeps history through recompute and re-approval, and a second correction archives v2 beside untouched v1', async () => {
  const approvedV1 = makeRecord({
    resultStatus: 'approved', resultState: 'APPROVED', resultVersion: 1, resultVersions: [],
    approvedBy: 'الأب الكاهن', approvedAt: '2026-12-21T10:00:00.000Z'
  });
  const { engine, student, audits } = boot({ record: approvedV1 });
  await engine.reopenAfterCorrection(student, 'T1', priest, { reason: 'تصحيح أول' });
  const v1Archive = clone(student.academicTerms[0].resultVersions[0]);

  engine.__stubEvaluate = () => ({ verdict: { key: 'passed', label: 'ناجح' }, attendancePercent: 85, spiritualCommitment: 80, courseworkPercent: 80, policyUsed: {} });
  engine.examsChanged = () => false;
  engine.policyChanged = () => false;
  engine.buildRecord = (evaluation, status) => ({
    termId: 'T1', termLabel: 'الترم الأول', resultStatus: status, verdictKey: evaluation.verdict.key,
    verdictLabel: evaluation.verdict.label, attendancePercent: evaluation.attendancePercent, subjects: []
  });
  const recomputed = await engine.apply(student, 'T1', { actor: amin, status: 'under_review' });
  assert.equal(recomputed.resultVersion, 2, 'إعادة الاحتساب لا تنشئ إصدارًا جديدًا');
  assert.equal(recomputed.resultVersions.length, 1);
  assert.equal(recomputed.reopenReason, 'تصحيح أول');
  assert.equal(recomputed.reopenedBy, 'الأب الكاهن');
  assert.equal(JSON.stringify(recomputed.resultVersions[0]), JSON.stringify(v1Archive), 'الإصدار القديم لا يتغير بإعادة الاحتساب');

  const approvedV2 = await (async () => {
    await engine.markReviewed(student, 'T1', amin, { reason: 'مراجعة الإصدار 2' });
    return engine.markApproved(student, 'T1', priest, {});
  })();
  assert.equal(approvedV2.resultStatus, 'approved');
  assert.equal(approvedV2.resultVersion, 2);
  assert.equal(approvedV2.resultVersions.length, 1);
  assert.equal(JSON.stringify(approvedV2.resultVersions[0]), JSON.stringify(v1Archive));

  const beforeSecond = clone(approvedV2);
  const reopenedAgain = await engine.reopenAfterCorrection(student, 'T1', priest, { reason: 'تصحيح ثانٍ' });
  assert.equal(reopenedAgain.resultVersion, 3);
  assert.equal(reopenedAgain.resultVersions.length, 2);
  assert.equal(JSON.stringify(reopenedAgain.resultVersions[0]), JSON.stringify(v1Archive), 'v1 يبقى سليمًا بعد التصحيح الثاني');
  assert.equal(reopenedAgain.resultVersions[1].resultVersion, 2);
  assert.equal(reopenedAgain.resultVersions[1].resultStatus, 'approved');
  assert.equal(reopenedAgain.resultVersions[1].approvedBy, beforeSecond.approvedBy);
  assert.equal(reopenedAgain.resultVersions[1].approvedAt, beforeSecond.approvedAt);
  assert.equal(audits.at(-1).payload.result.previousVersion, 2);
  assert.equal(audits.at(-1).payload.result.newVersion, 3);
});

test('Stage 1 and Stage 2 flow stays intact: compute -> amin preliminary -> priest final with audit and snapshot writes', async () => {
  const { engine, student, audits, logs, mirrorWrites } = boot({ record: null });
  engine.evaluate = input => {
    engine.__lastInput = input;
    return {
      termId: 'T1', period: { termLabel: 'الترم الأول', studyBook: 'الكتاب الأول' },
      verdict: { key: 'passed', label: 'ناجح' },
      gates: { examEntry: true, service: true },
      sections: { attendance: {}, spiritual: { overall: 80, pendingMonths: [] }, yearWork: {}, exams: { subjects: [{ subject: 'ar', status: 'passed', grade: 70 }] } },
      subjectGradeBasis: 'exam', graduation: null,
      attendancePercent: 80, attendanceActualPercent: 80, courseworkPercent: 80, spiritualCommitment: 80,
      examEntry: true, serviceQualified: true, limits: {},
      policySnapshot: {}, policyUsed: { successPolicy: {} }, reasons: [],
      rows: [{ subject: 'ar', label: 'العربية', examPercent: 70, grade: 70, gradeLabel: 'جيد', gradeBasis: 'exam', status: 'passed', max: 100 }]
    };
  };
  const computed = await engine.apply(student, 'T1', { actor: amin, status: 'under_review' });
  assert.equal(computed.resultStatus, 'under_review');
  assert.equal(computed.resultState, 'NOT_REVIEWED');
  assert.equal(computed.resultVersion, 1);
  assert.equal(audits.at(-1).payload.action, 'result.compute');

  const preliminary = await engine.markApproved(student, 'T1', amin, {});
  assert.equal(preliminary.resultStatus, 'pending_approval');
  assert.equal(preliminary.resultState, 'PENDING_APPROVAL');
  assert.equal(audits.at(-1).payload.action, 'result.approve_preliminary');
  const finalised = await engine.markApproved(student, 'T1', priest, {});
  assert.equal(finalised.resultStatus, 'approved');
  assert.equal(finalised.resultState, 'APPROVED');
  assert.equal(finalised.awaitingFinalApproval, false);
  assert.equal(audits.at(-1).payload.action, 'result.approve_final');
  assert.equal(mirrorWrites.at(-1).data.status, 'approved');
  assert.equal(mirrorWrites.at(-1).data.state, 'APPROVED');
  assert.ok(logs.some(entry => entry.action === 'اعتماد نتيجة ترم'));
  assert.equal(engine.termCloseGate('T1').ok, true);
});
