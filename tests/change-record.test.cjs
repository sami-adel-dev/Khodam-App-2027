const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/services/change-record.service.js'), 'utf8');

function makeContext() {
  const context = vm.createContext({
    console, Date, Math, JSON, String, Array, Object,
    COLLECTIONS: { VISITATION_NOTES: 'visitation_notes' },
    db: { name: 'db' },
    doc: (_db, collectionName, id) => ({ path: `${collectionName}/${id}` }),
    serverTimestamp: () => ({ serverTimestamp: true })
  });
  vm.runInContext(`${source}\nglobalThis.__CR = ChangeRecord;`, context);
  return context;
}

function fakeBatch(writes) {
  return {
    set(ref, data) { writes.push({ op: 'set', path: ref.path, data }); },
    update(ref, data) { writes.push({ op: 'update', path: ref.path, data }); }
  };
}

test('a step is written only for a field that actually moved, with its before and after', () => {
  const ctx = makeContext();
  const steps = ctx.__CR.buildSteps([
    { field: 'successPolicy.attendanceRequired', before: 65, after: 70 },
    { field: 'totalWeeks', before: 15, after: 15 },
    { field: 'lateGraceMinutes', before: null, after: 30 },
    { field: '' }
  ]);
  assert.deepEqual(steps.map(s => s.field), ['successPolicy.attendanceRequired', 'lateGraceMinutes']);
  assert.equal(steps[0].before, 65);
  assert.equal(steps[0].after, 70);
  assert.equal(steps[1].before, null);
  assert.equal(steps[1].after, 30);
});

test('steps beyond the cap are summarised in one final entry with the count', () => {
  const ctx = makeContext();
  const many = Array.from({ length: 57 }, (_, i) => ({ field: `row${i}.date`, before: '2027-01-01', after: '2027-01-02' }));
  const steps = ctx.__CR.buildSteps(many);
  assert.equal(steps.length, ctx.__CR.MAX_STEPS + 1);
  const last = steps[steps.length - 1];
  assert.equal(last.field, '—');
  assert.equal(last.notItemised, 57 - ctx.__CR.MAX_STEPS);
});

test('a record names the actor, the area and the target it changed', () => {
  const ctx = makeContext();
  const record = ctx.__CR.build({
    area: 'term_settings',
    target: { collection: 'termSettings', docId: 'T1__v2', label: 'الكتاب الأول — ترم يناير' },
    path: 'approved',
    approvalPath: 'two_stage',
    requestId: 'apr_1',
    reason: 'تعديل نسبة الحضور',
    steps: [{ field: 'successPolicy.attendanceRequired', before: 65, after: 70 }]
  }, { data: { uid: 'priest', name: 'القس برثولماوس', role: 'priest' } });
  assert.equal(record.actorUid, 'priest');
  assert.equal(record.actorName, 'القس برثولماوس');
  assert.equal(record.actorRole, 'priest');
  assert.equal(record.path, 'approved');
  assert.equal(record.requestId, 'apr_1');
  assert.equal(record.target.docId, 'T1__v2');
  assert.equal(record.steps.length, 1);
});

test('a record with no step is refused, not written empty', () => {
  const ctx = makeContext();
  assert.throws(() => ctx.__CR.build({ area: 'term_settings', steps: [] }, { data: { uid: 'priest' } }));
  assert.throws(() => ctx.__CR.build({ steps: [{ field: 'x', before: 1, after: 2 }] }, { data: { uid: 'priest' } }));
});

test('approving one student month writes the stamps and one change record in the same batch', () => {
  const ctx = makeContext();
  const writes = [];
  const records = [
    { id: 'n1', reviewStatus: 'draft' },
    { id: 'n2', reviewStatus: 'draft' },
    { id: 'n3' }
  ];
  const built = ctx.__CR.appendMonthApproval(fakeBatch(writes), {
    student: { id: 's1', name: 'أبانوب مسعود' },
    month: '2026-12',
    records,
    actor: { data: { uid: 'priest', name: 'القس برثولماوس', role: 'priest' } },
    reviewedBy: 'القس برثولماوس',
    reviewedAt: '2026-12-22T10:00:00.000Z'
  });

  const stamps = writes.filter(w => w.op === 'update');
  const recordsWritten = writes.filter(w => w.op === 'set');
  assert.equal(stamps.length, 3, 'ختم لكل سجل في الشهر');
  assert.equal(recordsWritten.length, 1, 'سجل تغيير واحد للشهر، لا واحد لكل سجل');
  assert.deepEqual(stamps.map(w => w.path), ['visitation_notes/n1', 'visitation_notes/n2', 'visitation_notes/n3']);
  assert.equal(stamps[0].data.reviewStatus, 'approved');

  const change = recordsWritten[0];
  assert.equal(change.path.startsWith('changeRecords/'), true);
  assert.equal(change.data.area, 'spiritual_note_monthly');
  assert.equal(change.data.actorUid, 'priest');
  assert.equal(change.data.actorName, 'القس برثولماوس');
  assert.equal(change.data.target.docId, 's1');
  assert.ok(change.data.target.label.includes('2026-12'));
  assert.equal(change.data.steps.length, 3, 'خطوة لكل سجل تحرّك');
  assert.deepEqual(change.data.steps.map(s => s.field), [
    'visitation_notes/n1.reviewStatus',
    'visitation_notes/n2.reviewStatus',
    'visitation_notes/n3.reviewStatus'
  ]);
  assert.equal(change.data.steps[0].before, 'draft');
  assert.equal(change.data.steps[0].after, 'approved');
  assert.equal(built.id, change.path.split('/')[1]);
});

test('an empty month writes nothing at all', () => {
  const ctx = makeContext();
  const writes = [];
  const built = ctx.__CR.appendMonthApproval(fakeBatch(writes), {
    student: { id: 's1' }, month: '2026-12', records: [], actor: { data: { uid: 'priest' } }
  });
  assert.equal(built, null);
  assert.equal(writes.length, 0);
});

/* ─── تصحيح نوتة معتمدة ─────────────────────────────────────────
   الكاهن يصلح خطأً في نوتة اعتمدها: النوتة تبقى معتمدة، والسجل يحمل
   القيمة المعتمدة قبل والجديدة بعد، ولا يُكتب سجل ثانٍ إن لم يتحرّك شيء. */
test('the priest correction keeps the note approved and records what moved, before beside after', () => {
  const ctx = makeContext();
  const writes = [];
  const note = {
    id: 'n1', studentId: 's1', studentName: 'مينا', noteDate: '2026-12-20',
    reviewStatus: 'approved',
    items: { gospel: true, morningPrayer: false, eveningPrayer: true, nightPrayer: false, communion: false, confession: false },
    text: 'أسبوع هادئ'
  };
  const next = {
    items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: false, communion: false, confession: false },
    text: 'أسبوع هادئ — حضر القداس'
  };
  const built = ctx.__CR.appendNoteCorrection(fakeBatch(writes), {
    note, next, actor: { data: { uid: 'priest', name: 'القس برثولماوس', role: 'priest' } }
  });
  assert.ok(built, 'التصحيح يُكتب');

  const update = writes.find(w => w.path === 'visitation_notes/n1');
  assert.ok(update, 'النوتة تُحدَّث');
  assert.equal(update.data.reviewStatus, 'approved', 'النوتة تبقى معتمدة بعد التصحيح');
  assert.equal(update.data.items.morningPrayer, true);
  assert.equal(update.data.text, 'أسبوع هادئ — حضر القداس');
  assert.equal(update.data.lastEditedByRole, 'staff');

  const record = writes.find(w => w.path.startsWith('changeRecords/'));
  assert.ok(record, 'سجل التغيير يُكتب في الدفعة نفسها');
  assert.equal(record.data.path, 'direct');
  assert.equal(record.data.area, 'spiritual_note');
  assert.equal(record.data.actorUid, 'priest');
  assert.equal(record.data.target.docId, 'n1');
  assert.equal(record.data.steps.length, 2, 'خطوتان فقط: بند تحرّك ونص تحرّك');
  assert.deepEqual(record.data.steps.map(s => s.field), ['items.morningPrayer', 'text']);
  assert.equal(record.data.steps[0].before, false, 'القيمة المعتمدة السابقة محفوظة');
  assert.equal(record.data.steps[0].after, true);
  assert.equal(record.data.steps[1].before, 'أسبوع هادئ');
  assert.equal(record.data.steps[1].after, 'أسبوع هادئ — حضر القداس');
  assert.equal(record.data.reason, null, 'لا مطالبة بسبب مكتوب للكاهن');
});

test('re-saving an approved note unchanged writes nothing: no second record', () => {
  const ctx = makeContext();
  const writes = [];
  const note = {
    id: 'n1', studentId: 's1', reviewStatus: 'approved',
    items: { gospel: true, morningPrayer: true, eveningPrayer: false, nightPrayer: false, communion: false, confession: false },
    text: 'كما هو'
  };
  const built = ctx.__CR.appendNoteCorrection(fakeBatch(writes), {
    note,
    next: { items: { ...note.items }, text: 'كما هو' },
    actor: { data: { uid: 'priest' } }
  });
  assert.equal(built, null, 'لا تغيير فعلي فلا سجل');
  assert.equal(writes.length, 0);
});

test('the correction screen is priest-only and shows the approved value beside the new one', () => {
  const ui = fs.readFileSync(path.join(__dirname, '../public/js/ui/admin-dashboard.js'), 'utf8');
  const start = ui.indexOf('async function correctApprovedSpiritualNote');
  assert.ok(start > 0, 'دالة التصحيح موجودة');
  const body = ui.slice(start, ui.indexOf('function reloadSpiritualNote', start));
  assert.ok(body.includes('Helpers.isFatherPriest'), 'الحارس: الكاهن وحده');
  assert.ok(body.includes("existing.reviewStatus !== 'approved'"), 'لا تصحيح إلا لنوتة معتمدة');
  assert.ok(body.includes('appendNoteCorrection'), 'التصحيح يُكتب مع سجله');
  assert.ok(body.includes('showNoteCorrectionReceipt'), 'المعتمد السابق يُعرض بعد الحفظ');
  const modal = ui.slice(ui.indexOf('function openSpiritualNoteModal'), ui.indexOf('async function correctApprovedSpiritualNote'));
  assert.ok(modal.includes('canCorrect'), 'النافذة تعرف متى تُظهر التصحيح');
  assert.ok(modal.includes('المعتمد:'), 'القيمة المعتمدة تظهر بجانب كل بند');
  assert.ok(modal.includes('النص المعتمد الآن'), 'النص المعتمد يظهر بجانب النص الجديد');
});

/* ─── تصحيح حضور محفوظ ──────────────────────────────────────── */
test('an attendance correction lists only the fields that moved, before and after', () => {
  const ctx = makeContext();
  const previous = { status: 'غائب', actualArrivalTime: '', questionsScore: 0, lectureTotalScore: 0 };
  const record = { week: 7, lecture: 1, status: 'حاضر', actualArrivalTime: '18:05', questionsScore: 2, lectureTotalScore: 10 };
  const steps = ctx.__CR.attendanceCorrectionSteps(previous, record);
  assert.deepEqual(Array.from(steps, s => s.field), [
    'W7.L1.status', 'W7.L1.arrival', 'W7.L1.questionsScore', 'W7.L1.lectureTotal'
  ]);
  assert.equal(steps[0].before, 'غائب');
  assert.equal(steps[0].after, 'حاضر');
  assert.equal(steps[1].before, '');
  assert.equal(steps[1].after, '18:05');
  assert.equal(steps[3].before, 0);
  assert.equal(steps[3].after, 10);
});

test('re-saving the same attendance writes no step at all', () => {
  const ctx = makeContext();
  const previous = { status: 'حاضر', actualArrivalTime: '18:00', questionsScore: 2, lectureTotalScore: 10 };
  const steps = ctx.__CR.attendanceCorrectionSteps(previous, { week: 7, lecture: 1, ...previous });
  assert.equal(steps.length, 0);
});

test('attendance is saved with its correction records in one batch, and an approved term goes back to review', () => {
  const workflows = fs.readFileSync(path.join(__dirname, '../public/js/services/workflows.js'), 'utf8');
  const db = fs.readFileSync(path.join(__dirname, '../public/js/services/database.service.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8');
  const persist = workflows.slice(workflows.indexOf('async function persistAttendanceRecords'), workflows.indexOf('/* الحفظ الجماعي'));
  assert.ok(persist.includes('attendanceCorrectionRecords(records)'), 'التصحيح يُجمع قبل الكتابة');
  assert.ok(persist.includes('DB.saveAttendanceBulk(records, corrections, State.currentUser)'), 'يذهب مع الحفظ');
  assert.ok(persist.includes('reopenTermsForCorrections'), 'النتيجة المعتمدة ترجع للمراجعة');
  assert.ok(persist.includes('showAttendanceCorrectionReceipt'), 'قبل/بعد يظهران بعد الحفظ');

  const save = db.slice(db.indexOf('async saveAttendanceBulk'), db.indexOf('async getServantsAttendance'));
  assert.ok(save.includes('changeRecords = []'), 'يقبل سجلات التصحيح');
  assert.ok(save.indexOf('ChangeRecord.appendTo') < save.indexOf('await batch.commit()'), 'السجل قبل الالتزام');

  const collect = workflows.slice(workflows.indexOf('function attendanceCorrectionRecords'), workflows.indexOf('async function reopenTermsForCorrections'));
  assert.ok(collect.includes('if (!previous) return;'), 'السجل الجديد ليس تصحيحًا');
  assert.ok(collect.includes('attendanceCorrectionSteps'), 'الخطوات من الخدمة لا من الشاشة');
  assert.ok(app.includes('showAttendanceCorrectionReceipt'), 'الإيصال متاح');
});

test('servants attendance is recorded the same way, and a first entry is not a correction', () => {
  const workflows = fs.readFileSync(path.join(__dirname, '../public/js/services/workflows.js'), 'utf8');
  const db = fs.readFileSync(path.join(__dirname, '../public/js/services/database.service.js'), 'utf8');
  const save = workflows.slice(workflows.indexOf('async function saveServantsAttendanceBulk'), workflows.indexOf('async function saveQuickEvaluations'));
  assert.ok(save.includes('servantAttendanceCorrectionRecords(records)'), 'التصحيح يُجمع');
  assert.ok(save.includes('DB.saveServantsAttendanceBulk(records, corrections, State.currentUser)'), 'ويذهب مع الحفظ');
  assert.ok(save.includes('showAttendanceCorrectionReceipt'), 'وقبل/بعد يظهران');

  const collect = workflows.slice(workflows.indexOf('function servantAttendanceCorrectionRecords'), workflows.indexOf('async function reopenTermsForCorrections'));
  assert.ok(collect.includes('if (!previous) return;'), 'أول تسجيل ليس تصحيحًا');
  assert.ok(collect.includes("area: 'servant_attendance'"), 'مجاله في السجل');
  assert.ok(collect.includes('attendanceCorrectionSteps'), 'الخطوات من الخدمة');

  const bulk = db.slice(db.indexOf('async saveServantsAttendanceBulk'), db.indexOf('async getVisitationNotes'));
  assert.ok(bulk.includes('changeRecords = []'), 'يقبل سجلات التصحيح');
  assert.ok(bulk.indexOf('ChangeRecord.appendTo') < bulk.indexOf('await batch.commit()'), 'قبل الالتزام');
  assert.ok(fs.readFileSync(path.join(__dirname, '../public/js/modules/change-log.js'), 'utf8').includes('servant_attendance:'),
    'والشاشة تعرف اسم المجال');
});
