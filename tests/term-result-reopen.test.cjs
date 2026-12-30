/* النتيجة المعتمدة لا تبقى فوق رقم تحرّك: تصحيح سجل محسوب يرجّعها للمراجعة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/engines/result.engine.js'), 'utf8');

function boot({ approved = true } = {}) {
  const writes = [];
  const records = [];
  const student = {
    id: 's1', name: 'مينا',
    academicTerms: approved
      ? [{ termId: 'T1', resultStatus: 'approved', verdictKey: 'passed', verdictLabel: 'ناجح', approvedAt: '2026-12-01', approvedBy: 'القس', subjects: [{ subject: 'ar', status: 'passed', grade: 70 }] }]
      : [{ termId: 'T1', resultStatus: 'under_review', subjects: [] }]
  };
  const AppData = { students: [student] };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Map, Set, Promise,
    AppData,
    State: { currentUser: { data: { uid: 'priest', name: 'القس برثولماوس', role: 'priest' } } },
    TermPerformance: { resultEntry: (s, termId) => (Array.isArray(s.academicTerms) ? s.academicTerms : []).find(item => item.termId === termId) || {} },
    DB: { updateStudent: () => Promise.resolve(), addLog: () => Promise.resolve() },
    COLLECTIONS: { STUDENTS: 'students' },
    RESULT_STATUSES: { not_created: 'لم تُنشأ النتيجة', under_review: 'تحت المراجعة', pending_approval: 'تحت الاعتماد', approved: 'معتمدة', correction_requested: 'بها طلب تصحيح' },
    db: {},
    doc: (_db, collection, id) => ({ path: `${collection}/${id}` }),
    writeBatch: () => ({
      update(ref, data) { writes.push({ op: 'update', path: ref.path, data }); },
      set(ref, data) { writes.push({ op: 'set', path: ref.path, data }); },
      commit: () => Promise.resolve()
    }),
    serverTimestamp: () => ({ serverTimestamp: true }),
    ChangeRecord: {
      appendTo: (batch, payload, actor) => { records.push({ payload, actor }); return { id: 'chg_x' }; },
      write: (payload, actor) => { records.push({ payload, actor }); return Promise.resolve({ id: 'chg_x' }); }
    }
  });
  vm.runInContext(`${source}\nglobalThis.__RE = ResultEngine;`, context);
  return { engine: context.__RE, student, writes, records };
}

test('correcting a record under an approved result returns the term to under review', async () => {
  const { engine, student, writes, records } = boot();
  const record = await engine.reopenAfterCorrection(student, 'T1', { uid: 'priest', name: 'القس برثولماوس', role: 'priest' }, {
    reason: 'تصحيح درجة ar', steps: [{ field: 'score', before: 70, after: 65 }]
  });
  assert.ok(record, 'النتيجة رجعت');
  assert.equal(record.resultStatus, 'under_review');
  assert.equal(record.reopenedBy, 'القس برثولماوس');
  assert.equal(record.previousApproval.approvedAt, '2026-12-01', 'الاعتماد السابق محفوظ لا ممسوح');

  const update = writes.find(w => w.path === 'students/s1');
  assert.ok(update, 'ملف الدارس يُحدَّث');
  const entry = update.data.academicTerms.find(item => item.termId === 'T1');
  assert.equal(entry.resultStatus, 'under_review');

  const mirror = writes.find(w => w.path === 'termResultStatus/s1__T1');
  assert.ok(mirror, 'مرآة الحالة تُفتح في الدفعة نفسها');
  assert.equal(mirror.data.status, 'under_review');

  const change = records[0];
  assert.ok(change, 'سجل التغيير يُكتب في الدفعة نفسها');
  assert.equal(change.payload.area, 'term_result');
  assert.equal(change.payload.steps[0].before, 'approved');
  assert.equal(change.payload.steps[0].after, 'under_review');
  assert.ok(change.payload.steps.some(step => step.field === 'score'), 'خطوة المصدر تُذكر معها');
  assert.equal(student.academicTerms.find(item => item.termId === 'T1').resultStatus, 'under_review', 'الذاكرة تُحدَّث مع الكتابة');
});

test('a result that is not approved is left alone', async () => {
  const { engine, student, writes, records } = boot({ approved: false });
  const record = await engine.reopenAfterCorrection(student, 'T1', { uid: 'priest' }, { reason: 'تصحيح' });
  assert.equal(record, null);
  assert.equal(writes.length, 0);
  assert.equal(records.length, 0);
});

test('the grade and note corrections call it only after the record actually moved', () => {
  const workflows = fs.readFileSync(path.join(workspace, 'public/js/services/workflows.js'), 'utf8');
  const ui = fs.readFileSync(path.join(workspace, 'public/js/ui/admin-dashboard.js'), 'utf8');
  const grade = workflows.slice(workflows.indexOf('async function saveExamForStudent'), workflows.indexOf('function showGradeCorrectionReceipt'));
  assert.ok(grade.includes('ResultEngine.reopenAfterCorrection'), 'تصحيح الدرجة يرجّع النتيجة');
  assert.ok(grade.includes('termResultApproved'), 'فقط إذا كانت النتيجة معتمدة');
  assert.ok(grade.includes('under review') || grade.includes('تحت المراجعة'), 'القصة تُقال لصاحبها');
  const note = ui.slice(ui.indexOf('async function correctApprovedSpiritualNote'), ui.indexOf('function showNoteCorrectionReceipt'));
  assert.ok(note.includes('ResultEngine.reopenAfterCorrection'), 'تصحيح النوتة يرجّع النتيجة');
  assert.ok(note.includes('existing.termId'), 'على ترم النوتة نفسه');
});

test('the priest reopens before writing, and only the priest reopens at all', () => {
  const workflows = fs.readFileSync(path.join(workspace, 'public/js/services/workflows.js'), 'utf8');

  const grade = workflows.slice(workflows.indexOf('async function saveExamForStudent'), workflows.indexOf('async function saveExamsBulk'));
  assert.ok(grade.indexOf('reopenAfterCorrection') < grade.indexOf('DB.saveExamsBulk'),
    'الفتح قبل كتابة الدرجة، وإلا رفضته القواعد');
  assert.ok(grade.includes('Helpers.isFatherPriest'), 'وفقط للأب الكاهن');

  const attendance = workflows.slice(workflows.indexOf('async function persistAttendanceRecords'), workflows.indexOf('/* الحفظ الجماعي'));
  assert.ok(attendance.indexOf('reopenTermsForCorrections') < attendance.indexOf('DB.saveAttendanceBulk'),
    'الفتح قبل كتابة الحضور');
  const helper = workflows.slice(workflows.indexOf('async function reopenTermsForCorrections'), workflows.indexOf('/* الحضور المصحّح'));
  assert.ok(helper.includes('Helpers.isFatherPriest'), 'ولا يفتح غيره');
  assert.ok(helper.includes('return []'), 'غير الكاهن يرجع بلا فتح');
});
