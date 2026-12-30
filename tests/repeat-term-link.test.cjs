/* الترم المُعاد: الربط بين ترم يعيده الدارس والترم الذي رسب فيه.
   الرابط يُقال فقط من سجل معتمد برسوب، لا من ترم لم تُعتمد نتيجته. كل البيانات تركيبية. */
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

/* صف كما يعيده studiedTermsOf: ترم، كتابه، حالته، وسطره في السجل */
const row = (termId, termLabel, book, status, passed) => ({
  termId, termLabel, book,
  resultStatus: status,
  entry: status === 'approved'
    ? { termId, studyBook: book, sections: { exams: { subjects: [{ name: 'النحو', status: passed ? 'passed' : 'failed' }] } } }
    : null
});

const linksOf = (ctx, rows) => {
  ctx.__rows = rows;
  const pairs = run(ctx, `[...Helpers.repeatTermLinks(__rows)].map(([id, prior]) => [id, prior.termId])`);
  return Object.fromEntries(Array.from(pairs));
};

test('a failed term followed by the same book next year is a repeat of that term', () => {
  const ctx = createContext();
  const links = linksOf(ctx, [
    row('T1', 'الترم الأول 2026/2027', 'الكتاب الثاني', 'approved', false),
    row('T2', 'الترم الأول 2027/2028', 'الكتاب الثاني', '', null)
  ]);
  assert.deepEqual(links, { T2: 'T1' });
});

test('a passed term is not a repeat, and neither is a term still pending approval', () => {
  const ctx = createContext();
  const passed = linksOf(ctx, [
    row('T1', 'الترم الأول', 'الكتاب الثاني', 'approved', true),
    row('T2', 'الترم الأول', 'الكتاب الثاني', '', null)
  ]);
  assert.deepEqual(passed, {}, 'النجاح يقدّم الدارس، فلا إعادة');
  const pending = linksOf(ctx, [
    row('T1', 'الترم الأول', 'الكتاب الثاني', 'pending_approval', null),
    row('T2', 'الترم الأول', 'الكتاب الثاني', '', null)
  ]);
  assert.deepEqual(pending, {}, 'ترم لم تُعتمد نتيجته لا يُدَّعى أنه رسب فيه');
});

test('a third attempt points at the attempt it repeats, not at the first one', () => {
  const ctx = createContext();
  const links = linksOf(ctx, [
    row('T1', 'الترم الأول 2025/2026', 'الكتاب الثاني', 'approved', false),
    row('T2', 'الترم الأول 2026/2027', 'الكتاب الثاني', 'approved', false),
    row('T3', 'الترم الأول 2027/2028', 'الكتاب الثاني', '', null)
  ]);
  assert.deepEqual(links, { T2: 'T1', T3: 'T2' });
});

test('different books and rows without a book carry no repeat link', () => {
  const ctx = createContext();
  const links = linksOf(ctx, [
    row('T1', 'الترم الأول', 'الكتاب الأول', 'approved', false),
    row('T2', 'الترم الثاني', 'الكتاب الثاني', '', null),
    row('T3', 'الترم الثالث', '', 'approved', false),
    row('T4', 'الترم الرابع', '', '', null)
  ]);
  assert.deepEqual(links, {});
});

test('the student file shows the link, and the add form says the book is the starting book', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('Helpers.repeatTermLinks(studied)'), 'ملف الدارس يقرأ رابط الإعادة');
  assert.ok(students.includes('إعادة للترم'), 'والملف يكتبه بجملته');
  assert.ok(students.includes('كتاب البداية هو الكتاب اللي الدارس يبدأ منه دورته'), 'تنبيه نموذج الإضافة: الكتاب كتاب بداية لا كتاب الترم');
  const print = read('public/js/utils/print.js');
  assert.ok(print.includes('Helpers.repeatTermLinks'), 'السجل المطبوع يقول الإعادة أيضًا');
  assert.ok(print.includes('إعادة للترم'), 'وبجملتها في الطبع');
});
