/* اعتماد النتيجة مرحلتان: الأمين يعتمد مبدئيًا فتنتظر النتيجة الأب، والأب
   يعتمد نهائيًا. سجلان، ومن ومتى في كل مرحلة، ولا اعتماد ثالث. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/engines/result.engine.js'), 'utf8');

function boot({ resultStatus = 'under_review' } = {}) {
  const student = {
    id: 's1', name: 'مينا', carriedSubjects: [],
    academicTerms: [{
      termId: 'T1', term: 'الترم الأول', resultStatus, verdictKey: 'passed', verdictLabel: 'ناجح',
      attendancePercent: 80, spiritualCommitment: 80, courseworkPercent: 80,
      computedAt: '2026-12-20T10:00:00.000Z', computedBy: 'أمين الخدمة',
      subjects: [{ subject: 'ar', label: 'العربية', status: 'passed', grade: 70 }],
      sections: { exams: { subjects: [{ subject: 'ar', label: 'العربية', status: 'passed', grade: 70 }] } }
    }]
  };
  const AppData = { students: [student] };
  const studentWrites = [];
  const mirrorWrites = [];
  const changeRecords = [];
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Map, Set, Promise,
    AppData,
    State: { currentUser: { data: {} } },
    Helpers: { isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest' },
    RESULT_STATUSES: { not_created: 'لم تُنشأ النتيجة', under_review: 'تحت المراجعة', pending_approval: 'تحت الاعتماد', approved: 'معتمدة', correction_requested: 'بها طلب تصحيح' },
    COLLECTIONS: { STUDENTS: 'students' },
    db: {},
    doc: (_db, col, id) => ({ path: `${col}/${id}` }),
    writeBatch: () => ({
      update(ref, data) { studentWrites.push({ path: ref.path, data }); },
      set(ref, data) { mirrorWrites.push({ path: ref.path, data }); },
      commit: () => Promise.resolve()
    }),
    serverTimestamp: () => ({ serverTimestamp: true }),
    TermPerformance: { resultEntry: (s, termId) => (Array.isArray(s.academicTerms) ? s.academicTerms : []).find(item => item.termId === termId) || {} },
    DB: {
      updateStudent: (id, updates) => { studentWrites.push({ path: `students/${id}`, data: updates }); return Promise.resolve(); },
      setTermResultStatus: (studentId, termId, status) => { mirrorWrites.push({ path: `termResultStatus/${studentId}__${termId}`, data: { status } }); return Promise.resolve(); },
      addLog: () => Promise.resolve()
    },
    ChangeRecord: {
      write: (payload, actor) => { changeRecords.push({ payload, actor }); return Promise.resolve({ id: 'chg' }); }
    }
  });
  vm.runInContext(`${source}\nglobalThis.__RE = ResultEngine;`, context);
  return { engine: context.__RE, student, studentWrites, mirrorWrites, changeRecords };
}

const amin = { uid: 'amin-1', name: 'أمين الخدمة', role: 'service_manager', roleLabel: 'أمين الخدمة' };
const priest = { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest', roleLabel: 'الأب الكاهن' };

test('the amin approves preliminarily: the result waits for the priest, and the stage is recorded', async () => {
  const { engine, student, changeRecords, mirrorWrites } = boot();
  const record = await engine.markApproved(student, 'T1', amin, {});
  assert.equal(record.resultStatus, 'pending_approval', 'لا تصير معتمدة نهائيًا باعتماد الأمين');
  assert.equal(record.awaitingFinalApproval, true);
  assert.equal(record.preliminaryApprovedBy, 'أمين الخدمة');
  assert.ok(record.preliminaryApprovedAt);
  assert.ok(!record.approvedAt, 'لا ختم اعتماد نهائي في المرحلة الأولى');
  assert.equal(mirrorWrites.at(-1).data.status, 'pending_approval', 'المرآة تحمل الحالة فيُقفل السجل');
  assert.equal(changeRecords.length, 1, 'سجل تغيير للمرحلة الأولى');
  assert.ok(String(changeRecords[0].payload.reason).includes('مبدئي'));
  assert.equal(changeRecords[0].payload.steps[0].before, 'under_review');
  assert.equal(changeRecords[0].payload.steps[0].after, 'pending_approval');
});

test('the priest finalises the same result: one more step, the preliminary stamps stay', async () => {
  const { engine, student, changeRecords, mirrorWrites } = boot();
  await engine.markApproved(student, 'T1', amin, {});
  const record = await engine.markApproved(student, 'T1', priest, {});
  assert.equal(record.resultStatus, 'approved');
  assert.equal(record.approvedBy, 'الأب الكاهن');
  assert.ok(record.approvedAt);
  assert.equal(record.preliminaryApprovedBy, 'أمين الخدمة', 'المرحلة الأولى لا تُمحى');
  assert.equal(record.finalizedBy, 'الأب الكاهن');
  assert.equal(mirrorWrites.at(-1).data.status, 'approved');
  assert.equal(changeRecords.length, 2, 'سجلان: مرحلة أولى ومرحلة نهائية');
  assert.ok(String(changeRecords[1].payload.reason).includes('النهائي'));
  assert.equal(changeRecords[1].payload.steps[0].before, 'pending_approval');
  assert.equal(changeRecords[1].payload.steps[0].after, 'approved');
});

test('the amin cannot approve again, and nothing can be approved twice', async () => {
  const { engine, student } = boot();
  await engine.markApproved(student, 'T1', amin, {});
  await assert.rejects(() => engine.markApproved(student, 'T1', amin, {}), /مبدئيًا|الأب الكاهن/);
  await engine.markApproved(student, 'T1', priest, {});
  await assert.rejects(() => engine.markApproved(student, 'T1', priest, {}), /معتمدة بالفعل/);
});

test('the priest may not finalise an unreviewed result directly; review then finalisation is required', async () => {
  const { engine, student, changeRecords, mirrorWrites } = boot();
  await assert.rejects(
    () => engine.markApproved(student, 'T1', priest, {}),
    error => error.code === 'NOT_REVIEWED' && /NOT_REVIEWED/.test(error.message)
  );
  assert.equal(student.academicTerms[0].resultStatus, 'under_review', 'النتيجة لم تتغير بعد الرفض');
  assert.equal(mirrorWrites.length, 0, 'لا كتابة على المرآة عند الرفض');

  const reviewed = await engine.markReviewed(student, 'T1', priest, { reason: 'رُوجعت السجلات' });
  assert.equal(reviewed.resultStatus, 'pending_approval');
  assert.equal(reviewed.resultState, 'PENDING_APPROVAL');
  assert.equal(reviewed.awaitingFinalApproval, true);
  assert.ok(!reviewed.approvedAt, 'المراجعة ليست اعتمادًا نهائيًا');

  const record = await engine.markApproved(student, 'T1', priest, {});
  assert.equal(record.resultStatus, 'approved');
  assert.equal(record.resultState, 'APPROVED');
  assert.equal(record.approvedBy, 'الأب الكاهن');
  assert.equal(changeRecords.length, 2, 'سجل مراجعة ثم سجل اعتماد نهائي');
  assert.ok(String(changeRecords[1].payload.reason).includes('النهائي'));
});

/* إعادة احتساب على نتيجة معتمدة مبدئيًا: لا تسقط من طابور الأب بصمت. */
test('recomputing a preliminarily approved result keeps it in the priest queue when nothing moved', async () => {
  const { engine, student, mirrorWrites, changeRecords } = boot();
  await engine.markApproved(student, 'T1', amin, {});
  const before = mirrorWrites.length;
  engine.evaluate = () => ({ verdict: { key: 'passed', label: 'ناجح' }, attendancePercent: 80, spiritualCommitment: 80, courseworkPercent: 80, policyUsed: {} });
  engine.examsChanged = () => false;
  engine.policyChanged = () => false;
  engine.buildRecord = (evaluation, status) => ({ termId: 'T1', termLabel: 'الترم الأول', resultStatus: status, verdictKey: evaluation.verdict.key, verdictLabel: evaluation.verdict.label, subjects: [] });
  const record = await engine.apply(student, 'T1', { status: 'under_review', actor: amin });
  assert.equal(record.resultStatus, 'pending_approval', 'تبقى في طابور الأب');
  assert.equal(record.preliminaryApprovedBy, 'أمين الخدمة', 'وختم الاعتماد المبدئي باقٍ');
  assert.ok(record.recomputedAt, 'وتُسجَّل إعادة الاحتساب');
  assert.equal(mirrorWrites.length > before, true, 'المرآة تُحدَّث');
  assert.equal(changeRecords.length, 1, 'لا سجل سحب بلا تغيّر أرقام');
});

test('recomputing a preliminarily approved result whose numbers moved withdraws it, in writing', async () => {
  const { engine, student, changeRecords } = boot();
  await engine.markApproved(student, 'T1', amin, {});
  engine.evaluate = () => ({ verdict: { key: 'failed', label: 'محمول' }, attendancePercent: 40, spiritualCommitment: 40, courseworkPercent: 40, policyUsed: {} });
  engine.buildRecord = (evaluation, status) => ({ termId: 'T1', termLabel: 'الترم الأول', resultStatus: status, verdictKey: evaluation.verdict.key, verdictLabel: evaluation.verdict.label, subjects: [] });
  const record = await engine.apply(student, 'T1', { status: 'under_review', actor: amin });
  assert.equal(record.resultStatus, 'under_review', 'لا تبقى معتمدة مبدئيًا بأرقام أخرى');
  const withdrawal = changeRecords.at(-1);
  assert.ok(String(withdrawal.payload.reason).includes('سحب الاعتماد المبدئي'), 'السحب مكتوب لا صامت');
  assert.equal(withdrawal.payload.steps[0].before, 'pending_approval');
  assert.equal(withdrawal.payload.steps[0].after, 'under_review');
});

test('the single-student recompute refuses an approved result instead of silently reopening it', () => {
  const ui = fs.readFileSync(path.join(workspace, 'public/js/modules/term-performance.js'), 'utf8');
  const start = ui.indexOf('async function computeStudentTermResult');
  const body = ui.slice(start, ui.indexOf('async function approveStudentTermResult', start));
  assert.ok(body.includes("=== 'approved'"), 'يرفض المعتمدة');
  assert.ok(body.includes('إرجاع للمراجعة'), 'ويرشد إلى مسار التصحيح');
});
