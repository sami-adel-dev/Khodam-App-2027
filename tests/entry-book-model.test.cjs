/* كتاب الدارس من دورته الشخصية (نموذج V5.0):
   كتاب البداية يحدد الدورة، والموضع يتقدم بعدد الترمات الناجحة،
   فمن رسب يعيد كتابه والبقية تتقدم. كل البيانات تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { settings: { activeTermId: 'T1', termCatalog: [], subjects: [] }, students: [], subjects: [] };
  `, sandbox);
  return sandbox;
}

const run = (ctx, code) => vm.runInContext(code, ctx);

const termFirst = { id: 'T1', termLabel: 'الترم الأول', startDate: '2026-07-04', endDate: '2026-12-19', studyBook: 'الكتاب الأول' };
const termSecond = { id: 'T2', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26', studyBook: 'الكتاب الثاني' };

const approved = (termId, book, { failed = false } = {}) => ({
  termId, studyBook: book, resultStatus: 'approved',
  sections: { exams: { subjects: [{ name: 'النحو', status: failed ? 'failed' : 'passed' }] } }
});

test('the cycle starts from the entry book: entering on book two walks 2, 3, 4, 1', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => ({
    fromOne: Helpers.cycleFromEntry({ bookCycle: 'A', entryBook: 'الكتاب الأول' }),
    fromTwo: Helpers.cycleFromEntry({ bookCycle: 'A', entryBook: 'الكتاب الثاني' }),
    fromThree: Helpers.cycleFromEntry({ bookCycle: 'A', entryBook: 'الكتاب الثالث' }),
    positionTwo: Helpers.entryPositionOf({ bookCycle: 'A', entryBook: 'الكتاب الثاني' }),
    noEntry: Helpers.cycleFromEntry({ bookCycle: 'A' })
  }))()`);
  assert.deepEqual([...out.fromOne], ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
  assert.deepEqual([...out.fromTwo], ['الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول']);
  assert.deepEqual([...out.fromThree], ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني']);
  assert.equal(out.positionTwo, 2);
  assert.deepEqual([...out.noEntry], ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
});

test('the position advances with passed terms only, so a failed term repeats its book', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const base = { bookCycle: 'A', entryBook: 'الكتاب الأول' };
    return {
      fresh: Helpers.currentBookFor({ ...base, academicTerms: [] }, ${JSON.stringify(termFirst)}),
      onePassed: Helpers.currentBookFor({ ...base, academicTerms: [${JSON.stringify(approved('T1', 'الكتاب الأول'))}] }, ${JSON.stringify(termSecond)}),
      failedTerm: Helpers.currentBookFor({ ...base, academicTerms: [${JSON.stringify(approved('T1', 'الكتاب الأول', { failed: true }))}] }, ${JSON.stringify(termSecond)}),
      failedThenNext: Helpers.currentBookFor({ ...base, academicTerms: [${JSON.stringify(approved('T1', 'الكتاب الأول', { failed: true }))}] }, ${JSON.stringify(termFirst)}),
      onePassedOneFailed: Helpers.currentBookFor({ ...base, academicTerms: [${JSON.stringify(approved('T1', 'الكتاب الأول'))}, ${JSON.stringify(approved('T2', 'الكتاب الثاني', { failed: true }))}] }, ${JSON.stringify(termSecond)}),
      passedCount: Helpers.passedTermCount({ ...base, academicTerms: [${JSON.stringify(approved('T1', 'الكتاب الأول'))}, ${JSON.stringify(approved('T2', 'الكتاب الثاني', { failed: true }))}] })
    };
  })()`);
  assert.equal(out.fresh, 'الكتاب الأول');
  assert.equal(out.onePassed, 'الكتاب الثاني');
  assert.equal(out.failedTerm, 'الكتاب الأول', 'الراسب في ترمه يعيد كتابه نفسه');
  assert.equal(out.failedThenNext, 'الكتاب الأول');
  assert.equal(out.onePassedOneFailed, 'الكتاب الثاني', 'من نجح في الأول ورسب في الثاني يعيد الثاني');
  assert.equal(out.passedCount, 1);
});

test('an unapproved or duplicated term row does not move the position', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const base = { bookCycle: 'A', entryBook: 'الكتاب الأول' };
    const draft = { termId: 'T1', studyBook: 'الكتاب الأول', resultStatus: 'under_review', sections: { exams: { subjects: [{ status: 'passed' }] } } };
    const passed = ${JSON.stringify(approved('T1', 'الكتاب الأول'))};
    return {
      draft: Helpers.passedTermCount({ ...base, academicTerms: [draft] }),
      duplicate: Helpers.passedTermCount({ ...base, academicTerms: [passed, { ...passed, computedAt: '2027-01-01' }] }),
      noResultStatus: Helpers.passedTermCount({ ...base, academicTerms: [{ termId: 'T1', studyBook: 'الكتاب الأول' }] })
    };
  })()`);
  assert.equal(out.draft, 0);
  assert.equal(out.duplicate, 1, 'الترم الواحد يُحسب مرة واحدة');
  assert.equal(out.noResultStatus, 0, 'سطر بلا نتيجة لا يُحسب نجاحًا');
});

test('a pinned book wins, and the state reports a book the term does not teach', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => ({
    pinned: Helpers.currentBookFor({ bookCycle: 'A', entryBook: 'الكتاب الأول', pinnedBook: 'الكتاب الرابع', academicTerms: [] }, ${JSON.stringify(termFirst)}),
    state: Helpers.currentBookState({ bookCycle: 'A', entryBook: 'الكتاب الثالث', academicTerms: [] }, ${JSON.stringify(termFirst)}),
    secondTerm: Helpers.currentBookState({ bookCycle: 'A', entryBook: 'الكتاب الثالث', academicTerms: [] }, ${JSON.stringify(termSecond)})
  }))()`);
  assert.equal(out.pinned, 'الكتاب الرابع');
  assert.equal(out.state.book, 'الكتاب الثالث');
  assert.equal(out.state.allowedHere, true, 'الكتاب الثالث يُدرَّس في ترم يوليو');
  assert.equal(out.secondTerm.allowedHere, false, 'الكتاب الثالث لا يُدرَّس في ترم يناير');
});

test('a student whose entry book is not recorded yet keeps the book he already has', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const legacy = { bookCycle: 'A', studyBook: 'الكتاب الثالث', academicTerms: [] };
    const reviewed = { bookCycle: 'A', studyBook: 'الكتاب الثالث', entryBook: 'الكتاب الثالث', academicTerms: [] };
    return {
      legacy: Helpers.currentBookFor(legacy, ${JSON.stringify(termFirst)}),
      reviewed: Helpers.currentBookFor(reviewed, ${JSON.stringify(termFirst)}),
      noBook: Helpers.currentBookFor({ bookCycle: 'A', academicTerms: [] }, ${JSON.stringify(termFirst)})
    };
  })()`);
  assert.equal(out.legacy, 'الكتاب الثالث', 'لا يُحسب كتاب من دورة لم تُثبَّت');
  assert.equal(out.reviewed, 'الكتاب الثالث');
  assert.equal(out.noBook, 'الكتاب الأول', 'بلا كتاب مخزَّن ولا بداية: كتاب الترم');
});

test('the current book in the student file and the enrolment form come from the one function', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('Helpers.currentBookState('), 'الملف يقرأ الحالة المحسوبة');
  assert.ok(!students.includes('Helpers.expectedBookForStudent(s, Helpers.termNumber'), 'لم يبقَ الكتاب المتوقع القديم في النموذج');
  const helpers = read('public/js/utils/helpers.js');
  assert.ok(helpers.includes('currentBookFor(student, term)'), 'دالة واحدة للكتاب الحالي');
  assert.ok(helpers.includes('cycleFromEntry(student)'));
});
