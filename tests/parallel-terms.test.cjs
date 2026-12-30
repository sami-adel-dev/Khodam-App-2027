/* الترم من كتاب الدارس: ترمات متوازية بنفس التواريخ وكتابين مختلفين (يناير 2027).
   سجل صاحب الكتاب الرابع لا يُوقَّع بترم الكتاب الثاني، وبترم واحد لا يتغير شيء. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

const bookTwo = 'الكتاب الثاني';
const bookFour = 'الكتاب الرابع';

function createContext({ catalog = [], students = [], activeTermId = '', records = {} } = {}) {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Uint8Array, Error, decodeURIComponent, encodeURIComponent };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/engines/attendance.engine.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.AppData = {
    settings: { activeTermId, termCatalog: catalog, subjects: [] },
    students,
    attendance: records.attendance || [], exams: records.exams || [],
    evaluations: records.evaluations || [], visitationNotes: records.visitationNotes || []
  };
  sandbox.TermSettings = { statusOf: () => 'approved' };
  return sandbox;
}

const run = (ctx, code) => vm.runInContext(code, ctx);

const term = (id, book, start = '2027-01-09', end = '2027-06-26') => ({
  id, studyBook: book, termLabel: 'الترم الثاني', academicYear: '2026/2027', startDate: start, endDate: end
});

const parallelCatalog = [term('T2', bookTwo), term('T4', bookFour)];

test('a fourth-book student is stamped with the fourth-book term, a second-book student with his', () => {
  const ctx = createContext({
    catalog: parallelCatalog,
    activeTermId: 'T2',
    students: [
      { id: 'S1', name: 'دارس الثاني', studyBook: bookTwo, class: bookTwo },
      { id: 'S2', name: 'دارس الرابع', studyBook: bookFour, class: bookFour }
    ]
  });
  const out = run(ctx, `(() => ({
    two: AttendanceEngine.termFieldsFor('S1'),
    four: AttendanceEngine.termFieldsFor('S2'),
    fourKey: AttendanceEngine.termKeyForStudent('S2')
  }))()`);
  assert.equal(out.two.termId, 'T2');
  assert.equal(out.two.studyBook, bookTwo);
  assert.equal(out.four.termId, 'T4', 'دارس الكتاب الرابع يُوقَّع بترمه هو');
  assert.equal(out.four.studyBook, bookFour);
  assert.equal(out.fourKey, 'T4');
});

test('with one term nothing changes: every student keeps the active term', () => {
  const ctx = createContext({
    catalog: [term('T2', bookTwo)],
    activeTermId: 'T2',
    students: [{ id: 'S3', name: 'دارس بكتاب تاني', studyBook: bookFour, class: bookFour }]
  });
  const out = run(ctx, `(() => ({
    fields: AttendanceEngine.termFieldsFor('S3'),
    screen: AttendanceEngine.screenTermKey('${bookFour}'),
    parallel: AttendanceEngine.parallelTerms().length
  }))()`);
  assert.equal(out.fields.termId, 'T2', 'ترم واحد: لا يوجد ترم آخر يُوقَّع به');
  assert.equal(out.screen, 'T2', 'وشاشة الترم الواحد لا تتغير');
  assert.equal(out.parallel, 0);
});

test('parallel terms are the ones whose dates overlap and whose books differ', () => {
  const ctx = createContext({
    catalog: [
      term('T2', bookTwo),
      term('T4', bookFour),
      term('T1', bookTwo, '2026-07-04', '2026-12-19')
    ],
    activeTermId: 'T2'
  });
  const ids = run(ctx, `AttendanceEngine.parallelTerms().map(term => term.id)`);
  assert.deepEqual(Array.from(ids), ['T2', 'T4'], 'الترم السابق لا يتقاطع، فلا يدخل');
  const sameBook = createContext({ catalog: [term('A', bookTwo), term('B', bookTwo)], activeTermId: 'A' });
  assert.equal(run(sameBook, `AttendanceEngine.parallelTerms().length`), 0, 'نفس الكتاب ليس توازيًا');
});

test('a book with no term of its own falls back to the active term', () => {
  const ctx = createContext({
    catalog: [term('T2', bookTwo)],
    activeTermId: 'T2',
    students: [{ id: 'S9', name: 'بلا كتاب', studyBook: 'الكتاب الأول', class: 'الكتاب الأول' }]
  });
  assert.equal(run(ctx, `AttendanceEngine.termKeyForStudent('S9')`), 'T2');
});

test('every write path stamps the student\'s own term, not the screen term', () => {
  const workflows = read('public/js/services/workflows.js');
  assert.ok(workflows.includes('const termFields = AttendanceEngine.termFieldsFor(studentId)'), 'الحضور: ترم كل دارس');
  assert.ok(workflows.includes('records.push({ studentId: input.dataset.student, subject, week, score, ...AttendanceEngine.termFieldsFor(input.dataset.student) })'), 'التقييمات السريعة');
  assert.ok(workflows.includes('...AttendanceEngine.termFieldsFor(studentId),\n      updatedAt: stamp'), 'أعمال السنة بالجملة');
  assert.ok(workflows.includes('...AttendanceEngine.termFieldsFor(studentId),\n    updatedAt: new Date().toISOString()'), 'أعمال السنة لدارس واحد');
  assert.ok(workflows.includes('...AttendanceEngine.termFieldsFor(studentId) };'), 'رصد امتحان لدارس');
  assert.ok(workflows.includes('...AttendanceEngine.termFieldsFor(input.dataset.student) });'), 'رصد امتحانات بالجملة');
  assert.ok(!/records\.push\(\{[^\n]*AttendanceEngine\.termFields\(\)/.test(workflows), 'مافيش كتابة بترم الشاشة');
  const note = read('public/js/engines/spiritual-note.engine.js');
  assert.ok(note.includes('termFields(student)') && note.includes('AttendanceEngine.termKeyForStudent(student)'), 'النوتة تُوقَّع بترم كتاب الدارس');
  const admin = read('public/js/ui/admin-dashboard.js');
  assert.ok(admin.includes('...AttendanceEngine.termFieldsFor(studentId)'), 'شاشات الرصد السريع');
  assert.ok(admin.includes('...SpiritualNoteEngine.termFields(studentId)'), 'نوتة الرصد المباشر');
});

test('the screen says which term it writes into, and approval no longer switches silently', () => {
  const dashboard = read('public/js/ui/servant-dashboard.js');
  assert.equal((dashboard.match(/termChipsHtml\(\)/g) || []).length >= 4, true, 'شريحة الترم على الشاشات الأربع');
  assert.ok(dashboard.includes('AttendanceEngine.screenTermKey(book)'), 'عدّادات كل كتاب من ترمه');
  const wizard = read('public/js/ui/settings-term-wizard.js');
  assert.ok(wizard.includes('approveAnyway'), 'الاعتماد ينقل النشاط بضغطة صريحة ثانية');
  assert.ok(wizard.includes('otherActiveTerm'), 'ويعرف الترم النشط القديم');
  const centre = read('public/js/ui/settings-centre.js');
  assert.ok(centre.includes('ترمات متوازية'), 'بطاقة الإدارة الأكاديمية تعرض الترمين');
});

/* ---------- ترمات الدارس وحده: قائمة الترم في ملفه لا تعرض كتاب غيره ---------- */
const entryStudent = (id, book, extra = {}) => ({
  id, name: id, entryBook: book, bookCycle: 'A', studyBook: book, class: book,
  enrolmentBatch: '2026', originalBatchYear: '2026', entryTerm: 2, enrolmentSeason: 'second',
  ...extra
});

test('the student file lists only the term of his own book', () => {
  const ctx = createContext({
    catalog: parallelCatalog,
    activeTermId: 'T2',
    students: [entryStudent('S1', bookTwo), entryStudent('S2', bookFour)]
  });
  const out = run(ctx, `(() => ({
    two: Helpers.termsForStudent(AppData.students[0], AppData.settings.termCatalog).map(term => term.id),
    four: Helpers.termsForStudent(AppData.students[1], AppData.settings.termCatalog).map(term => term.id)
  }))()`);
  assert.deepEqual(Array.from(out.two), ['T2'], 'دارس الكتاب الثاني لا يرى ترم الكتاب الرابع');
  assert.deepEqual(Array.from(out.four), ['T4'], 'ودارس الكتاب الرابع لا يرى ترم الكتاب الثاني');
});

test('a term the student already has records on stays listed, whatever his book', () => {
  const ctx = createContext({
    catalog: parallelCatalog,
    activeTermId: 'T2',
    students: [entryStudent('S3', bookTwo)],
    records: { attendance: [{ studentId: 'S3', termId: 'T4', week: 2, lecture: 1 }] }
  });
  const ids = run(ctx, `Helpers.termsForStudent(AppData.students[0], AppData.settings.termCatalog).map(term => term.id)`);
  assert.deepEqual(Array.from(ids), ['T4', 'T2'], 'تاريخه على الكتاب الرابع يفضل متاح، وسطر السجل يتقدّم');
});

test('a student with no entry dates falls back to the active term, never to an empty list', () => {
  const ctx = createContext({
    catalog: parallelCatalog,
    activeTermId: 'T2',
    students: [{ id: 'S4', name: 'بلا دخول', studyBook: bookFour, class: bookFour }]
  });
  const ids = run(ctx, `Helpers.termsForStudent(AppData.students[0], AppData.settings.termCatalog).map(term => term.id)`);
  assert.equal(ids.length >= 1, true, 'القائمة ما تفضلش فاضية');
});

test('the per-student picker is fed by his own terms, and group screens keep every term', () => {
  const source = fs.readFileSync(path.join(workspace, 'public/js/modules/term-performance.js'), 'utf8');
  assert.ok(source.includes('function termPerformancePicker(selectedId, student)'), 'القائمة تقبل الدارس');
  assert.ok(source.includes('Helpers.termsForStudent(student, all)'), 'وتُبنى من ترماته');
  assert.ok(source.includes('${termPerformancePicker(selected, student)}'), 'ملف الدارس يمرّر الدارس');
  assert.equal((source.match(/termPerformancePicker\(selected\)/g) || []).length, 2, 'شاشات الدفعة والاعتماد بلا دارس، فتبقى كل الترمات');
});

test('a term that is both his record and his expected book appears once', () => {
  /* حالتها: الدارسة عندها سطر على ترم الكتاب الرابع، وكتابها المتوقع هو نفسه —
     المصدران يشاوروا على نفس الترم، والقائمة لازم تفضل اختيارًا واحدًا. */
  const ctx = createContext({
    catalog: parallelCatalog,
    activeTermId: 'T4',
    students: [entryStudent('SY', bookFour, {
      academicTerms: [{ termId: 'T4', resultStatus: 'pending_approval', studyBook: bookFour }]
    })]
  });
  const ids = run(ctx, `Helpers.termsForStudent(AppData.students[0], AppData.settings.termCatalog).map(term => term.id)`);
  assert.deepEqual(Array.from(ids), ['T4'], 'اختيار واحد بالمعرّف، لا سطرين بنفس النص');
});

test('a duplicated term row in the catalogue still yields one option', () => {
  const ctx = createContext({
    catalog: [...parallelCatalog, term('T4', bookFour)],
    activeTermId: 'T4',
    students: [entryStudent('SY2', bookFour, { academicTerms: [{ termId: 'T4', resultStatus: 'pending_approval' }] })]
  });
  const ids = run(ctx, `Helpers.termsForStudent(AppData.students[0], AppData.settings.termCatalog).map(term => term.id)`);
  assert.deepEqual(Array.from(ids), ['T4']);
});

test('the picker dedupes and matches the selection by id, not by position', () => {
  const source = fs.readFileSync(path.join(workspace, 'public/js/modules/term-performance.js'), 'utf8');
  assert.ok(source.includes('const seen = new Set();'), 'قائمة الاختيار تُشال منها التكرارات');
  assert.ok(source.includes('const ownSeen = new Set();'), 'وقائمة ترمات الدارس كذلك');
  assert.ok(source.includes('list.some(period => String(period.id) === String(selectedId))'), 'الاختيار يُطابَق بالمعرّف');
});
