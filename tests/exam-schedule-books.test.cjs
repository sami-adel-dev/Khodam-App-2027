/* شاشة جدول الامتحانات: قائمة الكتب لازم تشمل كتابي فصل الترم.
   الترم الواحد بيضم دارسين على كتابين (٢ و٤ في ترم يناير)، ولكل كتاب جدوله. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext(options = {}) {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/modules/exam-schedule.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  const terms = JSON.stringify(options.terms || []);
  vm.runInContext(`globalThis.AppData = { settings: { termCatalog: ${terms}, activeTermId: '' }, students: [], exams: [] };`, sandbox);
  if (options.slotBook) {
    vm.runInContext(`globalThis.AcademicBatches = {
      list: () => [{ id: 'B1', name: 'دفعة 2024', termIds: ['T2'] }],
      termsOf: () => ${terms},
      bookForSlot: () => ${JSON.stringify(options.slotBook)},
      ofTerm: () => null
    };`, sandbox);
  }
  return sandbox;
}
const run = (ctx, code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));

const january = { id: 'T2', termLabel: 'الترم الثاني', academicYear: '2026/2027', startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', studyBook: 'الكتاب الثاني' };
const july = { id: 'T1', termLabel: 'الترم الأول', academicYear: '2026/2027', startDate: '2026-07-04', endDate: '2026-12-26', serviceDay: 'السبت', studyBook: 'الكتاب الأول' };

test('a January term offers both of its books, not only the term book', () => {
  const ctx = createContext({ terms: [january] });
  const list = run(ctx, `ExamScheduleUI.booksOf(${JSON.stringify(january)}, null)`);
  assert.deepEqual(list, ['الكتاب الثاني', 'الكتاب الرابع'], 'الترم الثاني يقبل ٢ و٤');
});

test('a July term offers books one and three', () => {
  const ctx = createContext({ terms: [july] });
  const list = run(ctx, `ExamScheduleUI.booksOf(${JSON.stringify(july)}, null)`);
  assert.deepEqual(list, ['الكتاب الأول', 'الكتاب الثالث']);
});

test('the batch slot book is kept and nothing repeats', () => {
  const ctx = createContext({ terms: [january], slotBook: 'الكتاب الرابع' });
  const list = run(ctx, `ExamScheduleUI.booksOf(${JSON.stringify(january)}, { id: 'B1', termIds: ['T2'] })`);
  assert.deepEqual(list, ['الكتاب الثاني', 'الكتاب الرابع']);
});

test('the term book stays first, so the screen still opens on it by default', () => {
  const ctx = createContext({ terms: [january] });
  const list = run(ctx, `ExamScheduleUI.booksOf(${JSON.stringify(january)}, null)`);
  assert.equal(list[0], january.studyBook);
  assert.equal(new Set(list).size, list.length, 'بلا تكرار');
});

test('the term form says what the book field does, and that it assigns no student', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('كتاب الترم (مرجع جدول الامتحانات والمنهج)'), 'التسمية الجديدة');
  assert.ok(unit.includes('مش بيسجّل كتاب لأي دارس'), 'والملاحظة');
});
