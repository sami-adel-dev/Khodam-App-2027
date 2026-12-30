/* جدول الامتحانات: نسخة لكل ترم وكتاب، اعتماد من الأب الكاهن، تغيير معتمد بنسخة جديدة،
   الامتحانات الإضافية قسم مستقل، والدارس يرى المعتمد لترمه وكتابه فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot({ records = [], students = [], servants = [] } = {}) {
  const writes = [];
  const notifications = [];
  const requestCalls = [];
  const AppData = {
    examSchedules: records.slice(),
    students, servants,
    settings: { termCatalog: [{ id: 'T1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول' }] }
  };
  const Helpers = {
    escapeHtml: v => String(v ?? ''),
    isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest',
    isServiceManager: s => String(s?.role || '').toLowerCase() === 'service_manager'
  };
  const DB = { addNotification: n => { notifications.push(n); return Promise.resolve({ id: `n${notifications.length}` }); } };
  const ApprovalCenter = { submitRequest: (actor, input) => { requestCalls.push(input); return { id: `apr-${requestCalls.length}` }; } };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData, Helpers, DB, ApprovalCenter,
    COLLECTIONS: { EXAM_SCHEDULES: 'examSchedules' },
    db: {}, doc: (db, col, id) => ({ col, id }),
    setDoc: (ref, data) => { writes.push({ col: ref.col, id: ref.id, data: JSON.parse(JSON.stringify(data)) }); return Promise.resolve(); }
  });
  vm.runInContext(read('public/js/services/exam-schedule.service.js') + '\n;globalThis.__es = ExamSchedule;', context);
  return { ExamSchedule: context.__es, AppData, writes, notifications, requestCalls };
}

const amin = { type: 'servant', data: { uid: 'amin-1', name: 'أمين الخدمة', role: 'service_manager' } };
const priest = { type: 'priest', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest' } };

const rows = [
  { subject: 'bible', date: '2027-01-16', time: '09:00', note: 'قاعة الكنيسة' },
  { subject: 'curriculum', date: '2027-01-16', time: '11:00', note: '' },
  { subject: 'coptic', date: '2027-01-20', time: '09:00', note: '' }
];
const resits = [{ subject: 'bible', date: '2027-02-10', time: '09:00', note: 'إضافي' }];

test('a draft is built for one term and one book, and publishes to nobody', async () => {
  const { ExamSchedule, writes } = boot();
  const saved = ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows, resits }, amin);
  await saved.write;
  const stored = writes.find(w => w.col === 'examSchedules').data;
  assert.equal(stored.termId, 'T1');
  assert.equal(stored.bookId, 'الكتاب الأول');
  assert.equal(stored.status, 'draft');
  assert.equal(stored.version, 1);
  assert.equal(ExamSchedule.approvedFor('T1', 'الكتاب الأول'), null, 'المسودة لا تُنشر');
});

test('only the priest approves, and the approved version cannot be edited', async () => {
  const { ExamSchedule } = boot();
  await ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows }, amin).write;
  assert.throws(() => ExamSchedule.approve('T1', 'الكتاب الأول', amin, {}), /الكاهن/);
  const approved = ExamSchedule.approve('T1', 'الكتاب الأول', priest, {});
  await approved.write;
  assert.equal(approved.record.status, 'approved');
  assert.throws(() => ExamSchedule.approve('T1', 'الكتاب الأول', priest, { version: 1 }), /معتمد بالفعل/);
});

test('an edit after approval is a new version that needs a reason and the priest', async () => {
  const { ExamSchedule, requestCalls } = boot({
    records: [{
      id: 'T1__الكتاب الأول_v1', termId: 'T1', bookId: 'الكتاب الأول', version: 1, status: 'approved',
      studyBook: 'الكتاب الأول', rows, resits: [], approvedByName: 'الأب الكاهن', approvedAt: '2027-01-01'
    }]
  });
  assert.throws(() => ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows }, amin), /سبب/);
  const next = ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows, resits }, amin, { reason: 'تعديل موعد مادة' });
  await next.write;
  assert.equal(next.record.version, 2);
  assert.equal(next.record.midTermChange, true);
  assert.equal(next.record.supersedesVersion, 1);
  assert.ok(requestCalls.some(r => r.operationType === 'exam_schedule'), 'الطلب يصل إلى طابور الأب الكاهن');
  assert.equal(ExamSchedule.approvedFor('T1', 'الكتاب الأول').version, 1, 'المعتمد السابق يبقى منشوراً حتى الاعتماد');
  const approved = ExamSchedule.approve('T1', 'الكتاب الأول', priest, { version: 2, reason: 'موافق' });
  await approved.write;
  assert.equal(ExamSchedule.approvedFor('T1', 'الكتاب الأول').version, 2);
  assert.ok(Array.isArray(approved.record.changeLog) && approved.record.changeLog.length, 'سجل التغيير محفوظ');
});

test('the display groups rows by day and keeps resits in their own section', () => {
  const { ExamSchedule } = boot();
  const version = { rows: ExamSchedule.normalizeRows(rows), resits: ExamSchedule.normalizeRows(resits) };
  const days = ExamSchedule.groupedByDay(version);
  assert.equal(days.length, 2, 'يومان');
  assert.equal(days[0].date, '2027-01-16');
  assert.equal((days[0].sittings || days[0].rows).length, 2, 'مادتان في اليوم الأول');
  assert.equal(ExamSchedule.resitRows(version).length, 1, 'الإضافي منفصل');
  assert.ok(!ExamSchedule.normalizeRows(version.rows).some(r => r.date === '2027-02-10'), 'الإضافي لا يدخل جدول المواد');
});

test('a student sees only the approved version of his own term and book', () => {
  const { ExamSchedule } = boot({
    records: [
      { id: 'T1__الكتاب الأول_v1', termId: 'T1', bookId: 'الكتاب الأول', version: 1, status: 'approved', rows, resits: [], studyBook: 'الكتاب الأول' },
      { id: 'T1__الكتاب الأول_v2', termId: 'T1', bookId: 'الكتاب الأول', version: 2, status: 'draft', rows: [], resits: [], studyBook: 'الكتاب الأول' },
      { id: 'T1__الكتاب الثاني_v1', termId: 'T1', bookId: 'الكتاب الثاني', version: 1, status: 'approved', rows, resits: [], studyBook: 'الكتاب الثاني' }
    ]
  });
  const mine = ExamSchedule.forStudent({ id: 'S1', studyBook: 'الكتاب الأول' }, 'T1');
  assert.equal(mine.version, 1, 'النسخة المعتمدة لا المسودة');
  assert.equal(mine.bookId, 'الكتاب الأول', 'كتابه فقط');
  assert.equal(ExamSchedule.forStudent({ id: 'S2', studyBook: 'الكتاب الثالث' }, 'T1'), null, 'بلا جدول: لا شيء');
});

test('publishing notifies the book students and the servants', async () => {
  const { ExamSchedule, notifications } = boot({
    students: [
      { id: 'S1', uid: 'u-s1', studyBook: 'الكتاب الأول', status: 'دارس حالي' },
      { id: 'S2', uid: 'u-s2', studyBook: 'الكتاب الثاني', status: 'دارس حالي' }
    ],
    servants: [{ id: 'SRV1', uid: 'u-srv1' }]
  });
  await ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows, resits }, amin).write;
  const approved = ExamSchedule.approve('T1', 'الكتاب الأول', priest, {});
  await approved.write;
  assert.deepEqual(notifications.map(n => n.recipientUid).sort(), ['u-s1', 'u-srv1']);
  assert.ok(notifications[0].message.includes('3'), 'الرسالة تذكر عدد المواد');
});

test('the student screen reads the approved version instead of the flat settings array', () => {
  const dashboard = read('public/js/ui/student-dashboard.js');
  assert.ok(dashboard.includes('ExamScheduleUI.renderForStudent'), 'الشاشة تقرأ النسخة المعتمدة');
  assert.ok(!dashboard.includes('settings?.examSchedule'), 'لم تعد تقرأ القائمة العامة');
  const ui = read('public/js/modules/exam-schedule.js');
  assert.ok(ui.includes('لم يُنشر جدول امتحانات بعد'), 'حالة فراغ صادقة');
  assert.ok(ui.includes('الامتحانات الإضافية (قسم مستقل)'), 'الإضافي قسم مستقل');
  assert.ok(read('public/js/services/approval-center.service.js').includes("request.operationType === 'exam_schedule'"), 'قرار الطابور يطبّق الجدول');
});

test('the rules keep the schedule versioned and priest-approved', () => {
  const rules = read('firebase/firestore.rules');
  const block = rules.slice(rules.indexOf('match /examSchedules/'), rules.indexOf('// ─── default: رفض أي مجموعة غير معرّفة'));
  assert.ok(block.includes("request.resource.data.status == 'draft'"), 'الإنشاء مسودة');
  assert.ok(block.includes("resource.data.status == 'draft'") && block.includes("request.resource.data.status == 'approved'"), 'التعديل الوحيد: الاعتماد');
  assert.ok(block.includes('isFatherPriestV2()'), 'الأب الكاهن وحده يعتمد');
  assert.ok(block.includes('request.resource.data.rows == resource.data.rows'), 'لا تعديل للمواد عند الاعتماد');
  assert.ok(block.includes("midTermChange', false) == false"), 'التغيير بعد الاعتماد يحتاج سبباً');
});

test('a day carries several subjects, and an old one-subject row still reads', () => {
  const { ExamSchedule } = boot();
  const legacy = { rows: ExamSchedule.normalizeRows(rows), resits: [] };
  const legacyDays = ExamSchedule.daysOf(legacy);
  assert.equal(legacyDays.length, 2, 'الشكل القديم يُجمَّع بالتاريخ');
  assert.equal((legacyDays[0].sittings || legacyDays[0].rows).length, 2, 'ومادتاه في اليوم الأول');

  const days = ExamSchedule.normalizeDays([
    { date: '2027-02-12', sittings: [
      { subject: 'bible', subjectLabel: 'الكتاب المقدس', time: '09:00' },
      { subject: 'coptic', subjectLabel: 'القبطية', time: '11:00' },
      { subject: 'church-history', subjectLabel: 'تاريخ الكنيسة', time: '13:00' },
      { subject: 'psychology', subjectLabel: 'علم النفس', time: '15:00' }
    ] },
    { date: '2027-02-13', sittings: [
      { subject: 'ritual-theology', subjectLabel: 'الطقس', time: '09:00' }
    ] }
  ]);
  assert.equal(days.length, 2, 'يومان');
  assert.equal(days[0].sittings.length, 4, 'أربع مواد في اليوم الأول');
  assert.equal(days[0].sittings[0].time, '09:00', 'ولكل مادة وقتها');
  assert.equal(days[0].sittings[3].time, '15:00');

  /* الصفوف المسطّحة تبقى متاحة لأي قارئ قديم */
  const flat = ExamSchedule.flattenDays(days);
  assert.equal(flat.length, 5, 'خمس مواد في المجموع');
  assert.equal(flat.filter(r => r.date === '2027-02-12').length, 4);
  /* وترتيبها بالتاريخ ثم الوقت */
  assert.equal(flat.map(r => r.time).slice(0, 4).join(','), '09:00,11:00,13:00,15:00');
});

test('saving a day-based draft keeps days and the flat rows in step', async () => {
  const { ExamSchedule, store, writes } = boot();
  const saved = ExamSchedule.saveDraft('T1', 'الكتاب الأول', {
    days: [{ date: '2027-02-12', sittings: [
      { subject: 'bible', subjectLabel: 'الكتاب المقدس', time: '09:00' },
      { subject: 'coptic', subjectLabel: 'القبطية', time: '11:00' }
    ] }],
    resits: [{ subject: 'bible', subjectLabel: 'الكتاب المقدس', date: '2027-02-20', time: '10:00' }]
  }, { uid: 'u1', name: 'أمين', role: 'service_manager' }, {});
  await saved.write;
  const record = saved.record;
  assert.equal(record.days.length, 1, 'اليوم محفوظ كوحدة');
  assert.equal(record.days[0].sittings.length, 2);
  assert.equal(record.rows.length, 2, 'والصفوف المسطّحة معه للقارئ القديم');
  assert.equal(record.resits.length, 1, 'الإضافي قسم مستقل كما كان');
  assert.equal(record.rows.filter(r => r.date === '2027-02-20').length, 0, 'ولا يختلط الإضافي بالمواد');
});

test('the priest saving a schedule approves it in place and raises no request', async () => {
  const { ExamSchedule, writes, requestCalls } = boot();
  const saved = ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows, resits }, priest);
  await saved.write;
  assert.equal(saved.selfApproved, true, 'حفظ الأب اعتماد مباشر');
  assert.equal(requestCalls.length, 0, 'ولا طلب في المركز للأب الكاهن');
  const stored = writes.filter(w => w.col === 'examSchedules').pop().data;
  assert.equal(stored.status, 'approved', 'النسخة معتمدة لا مسودة');
  assert.equal(stored.approvedByUid, 'priest-1');
  assert.equal(stored.approvedByName, 'الأب الكاهن');
});

test('the amin still raises exactly one request and the schedule stays a draft', async () => {
  const { ExamSchedule, writes, requestCalls } = boot();
  const saved = ExamSchedule.saveDraft('T1', 'الكتاب الأول', { rows, resits }, amin);
  await saved.write;
  assert.equal(saved.selfApproved, false);
  assert.equal(requestCalls.length, 1, 'طلب واحد كما اليوم');
  assert.equal(requestCalls[0].operationType, 'exam_schedule');
  const stored = writes.filter(w => w.col === 'examSchedules').pop().data;
  assert.equal(stored.status, 'draft', 'لا يُنشر قبل اعتماد الأب');
});

test('the duration travels with the sitting and survives the round trip', () => {
  const { ExamSchedule } = boot();
  const rows = ExamSchedule.normalizeRows([
    { subject: 's1', subjectLabel: 'اللاهوت الطقسي', date: '2027-01-16', time: '09:00', duration: '90', note: '' }
  ]);
  assert.equal(rows[0].duration, '90', 'المدة تُحفظ مع المادة');
  /* جدول قديم بلا مدة يُقرأ ولا ينكسر */
  const legacy = ExamSchedule.normalizeRows([{ subject: 's1', subjectLabel: 'الطقسي', date: '2027-01-16' }]);
  assert.equal(legacy[0].duration, '');
  /* المدة لا تدخل في ترتيب الأيام: الترتيب بالتاريخ ثم الوقت */
  const days = ExamSchedule.groupedByDay({ rows: [
    { subject: 's1', subjectLabel: 'الطقسي', date: '2027-01-16', time: '11:00', duration: '60' },
    { subject: 's2', subjectLabel: 'العقيدي', date: '2027-01-16', time: '09:00', duration: '90' }
  ] });
  assert.equal(days[0].sittings[0].time, '09:00');
  assert.equal(days[0].sittings[0].duration, '90');
});
