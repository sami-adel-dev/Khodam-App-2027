/* الكتاب يحدده الترم ودورة الدارس، لا السنة الدراسية، والفحص عند الحفظ، والسجل القديم لا يتغير بصمت.
   بيانات اختبار فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext(settings = {}) {
  const sandbox = { console, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.__settings = settings;
  vm.runInContext(`
    globalThis.AppData = { settings: __settings, students: [], graduates: [], subjects: [] };
    globalThis.State = { currentUser: null, activeTab: {} };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

const january = { id: 't2', termLabel: 'الترم الثاني', startDate: '2027-01-10', endDate: '2027-06-30', studyBook: 'الكتاب الثاني' };
const july = { id: 't1', termLabel: 'الترم الأول', startDate: '2026-07-05', endDate: '2026-12-30', studyBook: 'الكتاب الأول' };

test('the batch cycle comes from the saved batch record, not from its year', () => {
  const ctx = createContext({
    academicStructure: {
      batches: [{ id: 'b2026', name: 'دفعة ٢٠٢٦', academicYear: '2026 / 2027', cycleId: 'B', termIds: [] }]
    }
  });
  const out = run(ctx, `(() => ({
    stored: Helpers.bookCycleForBatch('2026 / 2027'),
    byName: Helpers.bookCycleForBatch('دفعة ٢٠٢٦'),
    unknown: Helpers.bookCycleForBatch('2019 / 2020'),
    record: Helpers.batchRecordFor('دفعة ٢٠٢٦')?.id || null
  }))()`);
  assert.equal(out.stored, 'B', 'دورة الدفعة من سجلها المحفوظ، وهي التي تبدأ بالكتاب الثالث');
  assert.equal(out.byName, 'B');
  assert.equal(out.record, 'b2026');
  assert.equal(out.unknown, 'A', 'دفعة بلا سجل تبقى على الحساب القديم من السنة');
});

test('a book that differs from the batch cycle needs an explicit cycle choice', () => {
  const ctx = createContext({
    academicStructure: {
      batches: [{ id: 'b2026', name: 'دفعة ٢٠٢٦', academicYear: '2026 / 2027', cycleId: 'B', termIds: [] }]
    }
  });
  const out = run(ctx, `(() => ({
    match: Helpers.cycleBookMismatch({ book: 'الكتاب الثالث', batchYear: 'دفعة ٢٠٢٦', cycleChoice: '', termNumber: 1 }),
    mismatch: Helpers.cycleBookMismatch({ book: 'الكتاب الأول', batchYear: 'دفعة ٢٠٢٦', cycleChoice: '', termNumber: 1 }),
    manual: Helpers.cycleBookMismatch({ book: 'الكتاب الأول', batchYear: 'دفعة ٢٠٢٦', cycleChoice: 'A', termNumber: 1 })
  }))()`);
  assert.equal(out.match.ok, true, 'الكتاب المتوقع لدورة الدفعة يمر بلا سؤال');
  assert.equal(out.match.expected, 'الكتاب الثالث');
  assert.equal(out.mismatch.ok, false, 'كتاب مختلف مع دورة مُستنتجة يُرفض');
  assert.equal(out.mismatch.chosen, 'الكتاب الأول');
  assert.equal(out.manual.ok, true, 'ومع اختيار الدورة صريحًا يمر، والقرار مسجَّل كيدوي');
  assert.equal(out.manual.manual, true);
});

test('in the January term a year-one student can be put on book 2, whatever his study year says', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const student = { id: 'S1', trainingYear: 'السنة الأولى', studyBook: 'الكتاب الثاني', bookCycle: 'A' };
    const form = Helpers.booksForStudentForm(student, ${JSON.stringify(january)});
    return { allowed: Array.from(form.allowed), options: Array.from(form.options), kept: form.kept, term: form.termNumber };
  })()`);
  assert.equal(out.term, 2);
  assert.deepEqual(Array.from(out.allowed), ['الكتاب الثاني', 'الكتاب الرابع'], 'كتب الترم الثاني هي المسموح');
  assert.deepEqual(Array.from(out.options), ['الكتاب الثاني', 'الكتاب الرابع'], 'والقائمة المعروضة هي نفسها');
  assert.ok(Array.from(out.options).includes('الكتاب الثاني'), 'الكتاب الثاني قابل للاختيار');
  assert.equal(out.kept, '', 'كتابه الحالي داخل كتب الترم، فلا حاجة لاستثناء');
});

test('a stored book outside the term still shows as the current value and is never silently replaced', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const outside = { id: 'S2', trainingYear: 'السنة الأولى', studyBook: 'الكتاب الأول', bookCycle: 'A' };
    const inside = { id: 'S3', trainingYear: 'السنة الثانية', studyBook: 'الكتاب الرابع', bookCycle: 'A' };
    const a = Helpers.booksForStudentForm(outside, ${JSON.stringify(january)});
    const b = Helpers.booksForStudentForm(inside, ${JSON.stringify(january)});
    return { outsideOptions: Array.from(a.options), outsideKept: a.kept, insideOptions: Array.from(b.options), insideKept: b.kept };
  })()`);
  assert.equal(out.outsideKept, 'الكتاب الأول', 'الكتاب المخزَّن خارج كتب الترم يبقى ظاهرًا');
  assert.deepEqual(Array.from(out.outsideOptions), ['الكتاب الثاني', 'الكتاب الرابع', 'الكتاب الأول'], 'ويُضاف آخر القائمة ليظهر مختارًا');
  assert.equal(out.insideKept, '');
  assert.deepEqual(Array.from(out.insideOptions), ['الكتاب الثاني', 'الكتاب الرابع']);
});

test('the refusal names the term and the allowed books', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const student = { id: 'S4', trainingYear: 'السنة الأولى', studyBook: 'الكتاب الأول', status: 'نشط' };
    return {
      wrong: Helpers.checkBookForTerm('الكتاب الأول', 2, student, ${JSON.stringify(january)}),
      right: Helpers.checkBookForTerm('الكتاب الثاني', 2, student, ${JSON.stringify(january)}),
      repeat: Helpers.checkBookForTerm('الكتاب الأول', 2, { status: 'راسب' }, ${JSON.stringify(january)})
    };
  })()`);
  assert.equal(out.wrong.ok, false);
  assert.match(out.wrong.message, /الترم 2 \(الترم الثاني\)/);
  assert.match(out.wrong.message, /المسموح الكتاب الثاني أو الكتاب الرابع/);
  assert.equal(out.right.ok, true);
  assert.equal(out.repeat.ok, true, 'حالة الإعادة تبقى مسموحة');
});

test('both save paths validate the book, and the edit save only validates a deliberate change', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(!students.includes('getBooksForTrainingYear'), 'السنة الدراسية لم تعد تحدد الكتاب في أي مكان بالفورم');
  assert.ok(students.includes('const addBookCheck = Helpers.checkBookForTerm('), 'الإضافة تفحص الكتاب');
  assert.ok(students.includes('const previousBook = existingStudent.studyBook || existingStudent.class'), 'التعديل يعرف الكتاب السابق');
  assert.ok(students.includes("if (selectedBook && selectedBook !== previousBook) {"), 'ولا يفحص إلا التغيير المقصود');
  assert.ok(students.includes('Helpers.checkBookForTerm(selectedBook'), 'والفحص ضد الترم النشط');
  assert.ok(students.includes('studyBook: selectedBook || previousBook'), 'والمخزَّن يبقى كما هو عند عدم التغيير');
  assert.ok(students.includes("bookForm.kept ? ' — الكتاب الحالي (خارج كتب الترم)'"), 'والفورم يعلّم الكتاب الحالي خارج كتب الترم');
});
