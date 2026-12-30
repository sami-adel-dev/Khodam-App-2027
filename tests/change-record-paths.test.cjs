/* سجل التغيير على مسارات الاعتماد: الاعتماد وسجله يصلان معًا أو لا يصل شيء. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot({ withBatch = true } = {}) {
  const batches = [];
  const AppData = {
    examSchedules: [], students: [], servants: [],
    settings: { termCatalog: [{ id: 'T1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول' }] }
  };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData,
    Helpers: {
      escapeHtml: v => String(v ?? ''),
      isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest',
      isServiceManager: s => String(s?.role || '').toLowerCase() === 'service_manager'
    },
    DB: { addNotification: () => Promise.resolve({}) },
    ApprovalCenter: { submitRequest: () => ({ id: 'apr-1' }) },
    COLLECTIONS: { EXAM_SCHEDULES: 'examSchedules', VISITATION_NOTES: 'visitation_notes' },
    db: {},
    doc: (_db, col, id) => ({ col, id, path: `${col}/${id}` }),
    serverTimestamp: () => ({ serverTimestamp: true }),
    setDoc: () => Promise.resolve()
  });
  if (withBatch) {
    context.writeBatch = () => {
      const ops = [];
      const batch = {
        set: (ref, data) => ops.push({ op: 'set', path: ref.path, data }),
        update: (ref, data) => ops.push({ op: 'update', path: ref.path, data }),
        commit: () => { batches.push(ops); return Promise.resolve(); }
      };
      return batch;
    };
  }
  vm.runInContext(read('public/js/services/change-record.service.js') + '\n;globalThis.__CR = ChangeRecord;', context);
  vm.runInContext(read('public/js/services/exam-schedule.service.js') + '\n;globalThis.__es = ExamSchedule;', context);
  return { context, batches, AppData };
}

const priest = { type: 'priest', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest' } };
const amin = { type: 'servant', data: { uid: 'amin-1', name: 'أمين الخدمة', role: 'service_manager' } };
const rows = [{ subject: 'bible', date: '2027-01-16', time: '09:00', note: '' }];

test('the priest approving a schedule writes the version and its change record in one batch', async () => {
  const { context, batches } = boot();
  const saved = context.__es.saveDraft('T1', 'الكتاب الأول', { rows, resits: [] }, priest);
  await saved.write;
  assert.equal(batches.length >= 1, true, 'الاعتماد يمر بدفعة');
  const flat = batches.flat();
  const schedule = flat.find(op => op.path.startsWith('examSchedules/'));
  const record = flat.find(op => op.path.startsWith('changeRecords/'));
  assert.ok(schedule, 'النسخة المعتمدة في الدفعة');
  assert.equal(schedule.data.status, 'approved');
  assert.ok(record, 'وسجل التغيير في الدفعة نفسها');
  assert.equal(record.data.area, 'exam_schedule');
  assert.equal(record.data.actorUid, 'priest-1');
  assert.equal(record.data.actorName, 'الأب الكاهن');
  assert.ok(record.data.steps.some(s => s.field === 'status' && s.before === 'draft' && s.after === 'approved'), 'الخطوة تقول قبل وبعد');
});

test('an amin approval through the centre is recorded as an approved request, not a direct one', async () => {
  const { context, batches } = boot();
  /* المسودة تُبنى بواسطة الأمين، والاعتماد يمر من مسار الاعتماد (two_stage) */
  const saved = context.__es.saveDraft('T1', 'الكتاب الأول', { rows, resits: [] }, amin);
  await saved.write;
  const approved = context.__es.approve('T1', 'الكتاب الأول', priest, { reason: 'اعتماد الطلب', requestId: 'apr-1' });
  await approved.write;
  const record = batches.flat().filter(op => op.path.startsWith('changeRecords/')).pop();
  assert.ok(record, 'الاعتماد من طلب يكتب سجلًا أيضًا');
  assert.equal(record.data.path, 'approved', 'ومساره معتمد لا مباشر');
  assert.equal(record.data.requestId, 'apr-1', 'ومربوط بالطلب الذي قرره');
});

/* قاعدة changeRecords لا تقبل مسار «approved» إلا بمعرّف طلب مُبتّ فيه باسم
   هذا المستخدم. فالاعتماد المباشر — بلا طلب — يجب أن يُكتب «direct»، وإلا
   رُفضت الدفعة كلها (النسخة وسجلها) برسالة permission-denied. */
test('a direct approval without a request is recorded as direct, so the batch is not denied', async () => {
  const { context, batches } = boot();
  /* المسودة يكتبها الأمين، والأب الكاهن يعتمدها بلا معرّف طلب (مسار مباشر) */
  const saved = context.__es.saveDraft('T1', 'الكتاب الأول', { rows, resits: [] }, amin);
  await saved.write;
  const approved = context.__es.approve('T1', 'الكتاب الأول', priest, { reason: 'اعتماد مباشر' });
  await approved.write;
  const record = batches.flat().filter(op => op.path.startsWith('changeRecords/')).pop();
  assert.ok(record, 'الاعتماد المباشر يكتب سجلًا');
  assert.equal(record.data.path, 'direct', 'مسار مباشر بلا طلب');
  assert.equal(record.data.requestId, null, 'وبلا معرّف طلب');
});

test('the term settings approval follows the same rule: the record path follows the request', () => {
  const termSettings = read('public/js/services/term-settings.service.js');
  assert.ok(termSettings.includes("path: requestId ? 'approved' : 'direct'"), 'المسار يتبع وجود الطلب');
  assert.ok(termSettings.includes("const requestId = String(options.requestId || '') || null;"), 'الطلب يُمرَّر إلى السجل');
  const centre = read('public/js/services/approval-center.service.js');
  assert.ok(centre.includes('TermSettings.approve(termId, actor, { version, reason, requestId: request.id })'), 'المركز يمرّر الطلب');
  assert.ok(centre.includes('ExamSchedule.approve(termId, bookId, actor, { version, reason, requestId: request.id })'), 'المركز يمرّر الطلب للجدول');
  const rules = read('firebase/firestore.rules');
  const block = rules.slice(rules.indexOf('match /changeRecords/'), rules.indexOf('match /changeRecords/') + 1200);
  assert.ok(block.includes("request.resource.data.path != 'approved'"), 'القاعدة تشترط طلبًا لمسار الاعتماد');
});

/* ─── تصحيح درجة امتحان معتمدة من الشاشة ─────────────────────── */
test('a corrected exam grade writes its before and after in the same batch as the grade', () => {
  const workflows = read('public/js/services/workflows.js');
  const db = read('public/js/services/database.service.js');

  const start = workflows.indexOf('async function saveExamForStudent');
  const body = workflows.slice(start, workflows.indexOf('function showGradeCorrectionReceipt', start));
  assert.ok(body.includes("area: 'exam_grade'"), 'السجل يعلن مجاله');
  assert.ok(body.includes("field: 'score'"), 'الخطوة على حقل الدرجة');
  assert.ok(body.includes('before: RankingEngine.examPercent(existing)'), 'القيمة قبل التصحيح من السجل المحفوظ');
  assert.ok(body.includes('after: score'), 'القيمة بعد التصحيح');
  assert.ok(body.includes('DB.saveExamsBulk([record], existing?.id || null, changePayload, user)'),
    'السجل يذهب مع الدرجة في النداء نفسه');

  const save = db.slice(db.indexOf('async saveExamsBulk'), db.indexOf('async saveNewExamsIndividually'));
  assert.ok(save.includes('changeRecord.appendTo') || save.includes('ChangeRecord.appendTo(batch, changeRecord'),
    'السجل يُضاف إلى دفعة الدرجة');
  assert.ok(save.indexOf('ChangeRecord.appendTo') < save.indexOf('await batch.commit()'),
    'السجل قبل الالتزام: يصل الاثنان أو لا يصل شيء');
});

test('the approved-result grade lock opens for the priest alone and stays closed for everyone else', () => {
  const workflows = read('public/js/services/workflows.js');
  const start = workflows.indexOf('function blockGradeEditAfterApproval');
  const body = workflows.slice(start, workflows.indexOf('function currentTermExam', start));
  assert.ok(body.includes('Helpers.isFatherPriest(State.currentUser?.data)'), 'الكاهن يمر');
  assert.ok(body.includes('return true'), 'غيره يُمنع');
  assert.ok(body.includes('طلب تصحيح'), 'الرسالة ترشد غيره إلى طلب التصحيح');
});

test('the corrected grade keeps the previous value visible after saving', () => {
  const workflows = read('public/js/services/workflows.js');
  const app = read('public/js/app.js');
  const start = workflows.indexOf('function showGradeCorrectionReceipt');
  assert.ok(start > 0, 'نافذة الإيصال موجودة');
  const body = workflows.slice(start, workflows.indexOf('async function saveExamsBulk', start));
  assert.ok(body.includes('قبل التصحيح'), 'العمود السابق ظاهر');
  assert.ok(body.includes('بعد التصحيح'), 'العمود الجديد ظاهر');
  assert.ok(app.includes('showGradeCorrectionReceipt'), 'الإيصال متاح من الشاشة');
});
