/* ترحيل الكتاب الحالي: الكتاب محسوب من دورة الدارس وموضعه (لا من كتاب الترم)،
   وسجل كل ترم يحفظ كتابه ونتيجته، والمعيد وصاحب الكتاب المثبّت يُعرضان ولا يُمسّان،
   ومن لا تُحسب له دورة يُترك ويُسمّى بسببه، والترم الذي لم يُشغَّل يُعلَّم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

/* الدورة والكتاب المحسوب من Helpers الحقيقية: الترحيل يقرأ منهما لا من الترم */
function loadService() {
  const context = vm.createContext({ console, Date, Math, JSON, Array, Object, String, Number, Set, Map, Promise });
  context.window = context;
  vm.runInContext('globalThis.AppData = { settings: { activeTermId: "", termCatalog: [], subjects: [] }, students: [], subjects: [] };', context);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js',
    'public/js/services/student-book-migration.service.js']
    .forEach(file => vm.runInContext(read(file), context, { filename: file }));
  vm.runInContext('globalThis.__M = StudentBookMigration;', context);
  return context.__M;
}

const catalog = () => [
  { id: 't0', studyBook: 'الكتاب الأول', termLabel: 'الترم التمهيدي', startDate: '2026-01-10', endDate: '2026-06-27' },
  { id: 't1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: '2026-07-04', endDate: '2026-12-26' },
  { id: 't2', studyBook: 'الكتاب الثاني', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26' }
];

const versionFor = () => ({ version: '1.0', docId: 'v-1.0' });
/* ما يعود من السياق المعزول مصفوفات من عالم آخر، فيُقارن بشكل صريح */
const plain = value => JSON.parse(JSON.stringify(value));
/* ترم معتمد ناجح كما يكتبه محرك النتيجة: حالات المواد هي الحكم */
const approvedTerm = (termId, book) => ({
  termId, studyBook: book, resultStatus: 'approved',
  sections: { exams: { subjects: [{ name: 'النحو', status: 'passed' }] } }
});

test('الكتاب الحالي محسوب من دورة الدارس وموضعه، وسجل كل ترم يبقى بكتابه ونتيجته', () => {
  const M = loadService();
  const student = {
    id: 's1', name: 'مينا رفعت', studyBook: 'الكتاب الأول', entryBook: 'الكتاب الأول',
    academicTerms: [{ ...approvedTerm('t1', 'الكتاب الأول'), termLabel: 'الترم الأول', registrationStatus: 'دارس' }]
  };
  const plan = M.buildPlan({
    students: [student], catalog: catalog(), activeTermId: 't2',
    records: { attendance: [{ termId: 't1' }] }, versionFor, migrationId: 'm1'
  });
  const item = plan.items[0];
  assert.equal(item.action, 'set', 'الكتاب المحسوب من دورته وموضعه');
  assert.equal(item.targetBook, 'الكتاب الثاني');
  const t1 = item.terms.find(term => term.termId === 't1');
  assert.equal(t1.relation, 'studied', 'ترم له سجلات يبقى كما هو');
  assert.equal(t1.keepsOwnBook, true, 'كتاب الترم القديم محفوظ في سجله');
  assert.equal(t1.add, false);
  const t2 = item.terms.find(term => term.termId === 't2');
  assert.equal(t2.relation, 'current');
  assert.equal(t2.add, true, 'الترم النشط يُضاف لسجل من لم يكن له فيه سجل');
  assert.equal(t2.registrationStatus, 'دارس', 'القيد في الترم النشط دارس لا «لم يُشغَّل»');
  assert.equal(plan.summary.changing, 1);
  assert.equal(plan.summary.termBook, 'الكتاب الثاني');
});

test('ترم لم يُشغَّل فيه الدارس يُعلَّم ولا يُطبع كترم فارغ', () => {
  const M = loadService();
  const student = {
    id: 's1', name: 'مينا', studyBook: 'الكتاب الثاني', entryBook: 'الكتاب الأول',
    academicTerms: [
      { termId: 't0', studyBook: 'الكتاب الأول', registrationStatus: 'دارس' },
      { ...approvedTerm('t1', 'الكتاب الأول'), registrationStatus: 'دارس' }
    ]
  };
  const plan = M.buildPlan({ students: [student], catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm2' });
  const item = plan.items[0];
  assert.equal(item.action, 'ok', 'كتابه هو الكتاب المحسوب');
  assert.deepEqual(plain(item.markedTerms), ['t0'], 'الترم بلا سجلات ولا نتيجة يُعلَّم');
  assert.equal(item.terms.find(term => term.termId === 't0').markBefore, 'دارس', 'الحالة قبل الترحيل محفوظة للرجوع');
  assert.equal(item.terms.find(term => term.termId === 't1').mark, false, 'ترم له نتيجة معتمدة لا يُمسّ');
  const next = M.nextAcademicTerms(student, item, catalog(), versionFor, 'm2');
  assert.equal(next.find(term => term.termId === 't0').registrationStatus, M.NOT_RUN);
  assert.equal(next.find(term => term.termId === 't1').resultStatus, 'approved', 'النتيجة لا تُمسّ');
  assert.equal(next.find(term => term.termId === 't2').registrationStatus, 'دارس');
});

test('المعيد وصاحب الكتاب المثبّت يُعرضان في المعاينة ولا يُمسّان', () => {
  const M = loadService();
  const students = [
    { id: 's1', name: 'معيد', status: 'معيد', studyBook: 'الكتاب الأول', academicTerms: [] },
    { id: 's2', name: 'مثبّت', bookPinned: true, studyBook: 'الكتاب الأول', academicTerms: [] },
    { id: 's3', name: 'عادي', status: 'دارس', studyBook: 'الكتاب الأول', entryBook: 'الكتاب الأول', academicTerms: [approvedTerm('t1', 'الكتاب الأول')] }
  ];
  const plan = M.buildPlan({ students, catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm3' });
  const byId = id => plan.items.find(item => item.studentId === id);
  assert.equal(byId('s1').action, 'keep');
  assert.match(byId('s1').reason, /معيد/);
  assert.equal(byId('s2').action, 'keep');
  assert.equal(byId('s2').changes, false, 'لا كتابة على المستثنى');
  assert.deepEqual(plain(byId('s2').addedTerms), [], 'ولا ترمات تُضاف له');
  assert.equal(byId('s3').action, 'set');
  assert.equal(plan.summary.exceptions, 2);
  assert.equal(plan.summary.changing, 1);
});

test('الخريج لا يدخل الترحيل، وسجل الترمات يُرتَّب بترتيب التقويم', () => {
  const M = loadService();
  const student = { id: 's9', name: 'خريج', status: 'خريج', studyBook: 'الكتاب الأول' };
  const plan = M.buildPlan({ students: [student], catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm4' });
  assert.equal(plan.items.length, 0, 'الخريج خارج الترحيل');

  const live = { id: 's1', name: 'مينا', studyBook: 'الكتاب الأول', entryBook: 'الكتاب الأول', academicTerms: [{ termId: 't2', studyBook: 'الكتاب الثاني', registrationStatus: 'دارس' }] };
  const item = M.buildPlan({ students: [live], catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm5' }).items[0];
  const next = M.nextAcademicTerms(live, item, catalog(), versionFor, 'm5');
  assert.deepEqual(plain(next.map(term => term.termId)), ['t0', 't1', 't2'], 'السجل بترتيب التقويم');
  assert.equal(next.find(term => term.termId === 't0').migrationId, 'm5', 'الترم المضاف يحمل رقم الترحيل ليمكن رفعه');
});

test('مستند الرجوع يحمل ما يكفي: الكتاب قبل، والترمات المضافة والمعلَّمة', () => {
  const M = loadService();
  const student = {
    id: 's1', name: 'مينا', studyBook: 'الكتاب الأول', entryPosition: 2,
    academicTerms: [{ termId: 't0', studyBook: 'الكتاب الأول', registrationStatus: 'دارس' }]
  };
  const plan = M.buildPlan({ students: [student], catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm6' });
  const entries = M.undoEntries(plan);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].beforeBook, 'الكتاب الأول');
  assert.equal(entries[0].afterBook, 'الكتاب الثاني');
  assert.deepEqual(plain(entries[0].markedTerms), [{ termId: 't0', before: 'دارس' }]);
  assert.deepEqual(plain(entries[0].addedTerms.map(term => term.termId)).sort(), ['t1', 't2']);
});

test('الواجهة تتحقق أولًا، ثم تحفظ التدقيق، ثم تكتب، ولا تعمل إلا للأب الكاهن', () => {
  const source = read('public/js/modules/student-book-migration.js');
  assert.ok(source.includes('isFatherPriest'), 'البطاقة للأب الكاهن وحده');
  const guardAt = source.indexOf('changedSincePreview(plan.items');
  const auditAt = source.indexOf('mig_${auditId}');
  const writeAt = source.indexOf('await DB.updateStudent');
  assert.ok(guardAt > -1 && auditAt > -1 && writeAt > -1, 'الحارس والتدقيق والكتابة موجودون');
  assert.ok(guardAt < auditAt, 'الحارس يسبق التدقيق فلا يُسجَّل ترحيل لم يقع');
  assert.ok(auditAt < writeAt, 'التدقيق يُحفظ قبل الكتابة');
  assert.ok(source.includes('SENSITIVE_AUDIT_LOGS'), 'التدقيق في سجل التدقيق لا في مجموعة جديدة');
  const loader = read('public/js/loader.js');
  assert.ok(loader.includes('./services/student-book-migration.service.js'));
  assert.ok(loader.includes('./modules/student-book-migration.js'));
});

test('الترحيل يرفض أن يكتب فوق تغيير وقع بعد المعاينة، ويسمّي من تغيّر', () => {
  const M = loadService();
  const student = { id: 's1', name: 'مينا', studyBook: 'الكتاب الأول', entryPosition: 2, academicTerms: [] };
  const plan = M.buildPlan({ students: [student], catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm7' });
  const item = plan.items[0];
  assert.equal(item.changes, true);
  assert.ok(item.revision, 'المعاينة تحمل بصمة ما رآه الأب الكاهن');

  const same = JSON.parse(JSON.stringify(student));
  assert.deepEqual(plain(M.changedSincePreview(plan.items, new Map([['s1', same]]))), [], 'ما لم يتغيّر لا يوقف شيئًا');

  const edited = { ...same, academicTerms: [{ termId: 't1', studyBook: 'الكتاب الأول', resultStatus: 'approved' }] };
  const changed = plain(M.changedSincePreview(plan.items, new Map([['s1', edited]])));
  assert.equal(changed.length, 1, 'نتيجة اعتُمدت بعد المعاينة توقف الترحيل');
  assert.equal(changed[0].studentId, 's1');
  assert.match(changed[0].reason, /تغيّر/);

  const gone = plain(M.changedSincePreview(plan.items, new Map([['s1', null]])));
  assert.match(gone[0].reason, /لم يبق/);
  const unread = plain(M.changedSincePreview(plan.items, new Map()));
  assert.match(unread[0].reason, /تعذّرت/);
});

test('الرجوع يعيد ما لم يتغيّر بعد الترحيل، ويترك ما تغيّر ويقول لماذا', () => {
  const M = loadService();
  const after = { id: 's1', studyBook: 'الكتاب الثاني', academicTerms: [{ termId: 't2', studyBook: 'الكتاب الثاني', registrationStatus: 'دارس', migrationId: 'm8' }] };
  const entries = [
    { studentId: 's1', name: 'مينا', beforeBook: 'الكتاب الأول', afterBook: 'الكتاب الثاني', addedTerms: [{ termId: 't2', registrationStatus: 'دارس' }], markedTerms: [] },
    { studentId: 's2', name: 'كيرلس', beforeBook: 'الكتاب الأول', afterBook: 'الكتاب الثاني', addedTerms: [], markedTerms: [] }
  ];
  const afterSignatures = {
    s1: M.signature(after),
    s2: M.signature({ id: 's2', studyBook: 'الكتاب الثاني', academicTerms: [] })
  };
  const live = new Map([
    ['s1', JSON.parse(JSON.stringify(after))],
    ['s2', { id: 's2', studyBook: 'الكتاب الثاني', academicTerms: [{ termId: 't2', resultStatus: 'approved' }] }]
  ]);
  const decisions = plain(M.undoDecisions(entries, live, afterSignatures));
  assert.equal(decisions[0].restorable, true, 'ما زال كما كتبه الترحيل يُعاد');
  assert.equal(decisions[1].restorable, false, 'ما تغيّر بعده لا يُمسّ');
  assert.match(decisions[1].reason, /تغيّر بعد الترحيل/);

  const noSignature = plain(M.undoDecisions(entries, live, {}));
  assert.equal(noSignature[0].restorable, false, 'بلا بصمة لا يُكتب فوق شيء');
  assert.match(noSignature[0].reason, /لا بصمة/);

  const moved = new Map([['s1', { ...JSON.parse(JSON.stringify(after)), studyBook: 'الكتاب الثالث' }]]);
  const movedDecision = plain(M.undoDecisions([entries[0]], moved, afterSignatures));
  assert.equal(movedDecision[0].restorable, false);
});

test('البصمة تتغيّر بتغيّر السجل ولا تتغيّر بالطوابع الزمنية وحدها', () => {
  const M = loadService();
  const base = { id: 's1', studyBook: 'الكتاب الأول', academicTerms: [{ termId: 't1', studyBook: 'الكتاب الأول', registrationStatus: 'دارس', createdAt: '2026-07-04T00:00:00.000Z' }] };
  const stamped = { ...base, academicTerms: [{ ...base.academicTerms[0], createdAt: '2026-12-21T09:00:00.000Z' }] };
  assert.equal(M.signature(base), M.signature(stamped), 'الطابع الزمني وحده ليس تعديلًا');
  const approved = { ...base, academicTerms: [{ ...base.academicTerms[0], resultStatus: 'approved' }] };
  assert.notEqual(M.signature(base), M.signature(approved), 'النتيجة تعديل');
  const otherBook = { ...base, studyBook: 'الكتاب الثاني' };
  assert.notEqual(M.signature(base), M.signature(otherBook), 'الكتاب تعديل');
});

test('من لا تُحسب له دورة يُترك ولا يُكتب عليه، ويُسمّى بسببه في التقرير', () => {
  const M = loadService();
  const students = [
    { id: 's1', name: 'بلا بداية', studyBook: 'الكتاب الأول', academicTerms: [] },
    { id: 's2', name: 'له بداية', studyBook: 'الكتاب الأول', entryBook: 'الكتاب الأول', academicTerms: [approvedTerm('t1', 'الكتاب الأول')] }
  ];
  const plan = M.buildPlan({ students, catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm9' });
  const byId = id => plan.items.find(item => item.studentId === id);
  assert.equal(byId('s1').action, 'skip');
  assert.equal(byId('s1').changes, false, 'لا كتابة على من تُخطّي');
  assert.deepEqual(plain(byId('s1').addedTerms), [], 'ولا ترمات تُضاف له');
  assert.match(byId('s1').reason, /غير مسجَّل/);
  assert.equal(byId('s2').action, 'set', 'من تُحسب له دورة يتبع المحسوب');
  assert.equal(plan.summary.skipped, 1);
  assert.equal(plan.summary.skippedItems[0].name, 'بلا بداية');
  assert.equal(plan.summary.changing, 1);
});

test('كتاب الترم النشط ليس مرجع الكتاب الحالي', () => {
  const M = loadService();
  /* كتاب الترم النشط الثاني، والدارس في موضعه الأول: يبقى على كتابه */
  const student = { id: 's1', name: 'مينا', studyBook: 'الكتاب الثالث', entryBook: 'الكتاب الثالث', academicTerms: [] };
  const item = M.buildPlan({ students: [student], catalog: catalog(), activeTermId: 't2', records: {}, versionFor, migrationId: 'm10' }).items[0];
  assert.equal(item.targetBook, 'الكتاب الثالث', 'الموضع هو الحكم لا الترم');
  assert.equal(item.action, 'ok');
});
