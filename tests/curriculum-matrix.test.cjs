/* مصفوفة المادة × الكتاب: لكل ترم ولكل مادة حالة لكل كتاب من الأربعة.
   الغائب = مفعّلة كما هي اليوم، و«موقوفة لكتاب» تعني ألّا تُقاس على دارسي
   ذلك الكتاب وحده. اللقطة تعلو الإعداد الحالي، وترم بلا مصفوفة كما كان. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const BOOKS = ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'];
const library = [
  { id: 'bible', value: 'bible', label: 'الكتاب المقدس', books: [...BOOKS] },
  { id: 'psychology', value: 'psychology', label: 'علم النفس', books: [...BOOKS] },
  { id: 'coptic-language', value: 'coptic-language', label: 'اللغة القبطية', books: [...BOOKS] }
];

function boot(options = {}) {
  const sandbox = {
    console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise, RegExp, isNaN, parseFloat, parseInt
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { settings: ${JSON.stringify({
      subjects: library, termCatalog: [{ id: 'T2', termLabel: 'الترم الثاني' }], termSnapshots: {}
    })}, students: [], subjects: ${JSON.stringify(library)} };
    globalThis.State = { studyBookFilter: 'all', data: {} };
    globalThis.TermSettings = {
      curriculumSelection: ${options.selection === null ? '() => null' : `() => ${JSON.stringify(options.selection || [])}`},
      curriculumMatrixOf: () => (${JSON.stringify(options.matrix || {})})
    };
  `, sandbox);
  if (options.snapshot) {
    vm.runInContext(`AppData.settings.termSnapshots = { T2: ${JSON.stringify({ termId: 'T2', ...options.snapshot })} };`, sandbox);
  }
  return sandbox;
}
const run = (ctx, code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));

test('a term with no matrix keeps every subject active for every book', () => {
  const ctx = boot({ selection: ['bible', 'psychology', 'coptic-language'] });
  BOOKS.forEach(book => {
    assert.deepEqual(
      run(ctx, `Helpers.getSubjectsForTerm('T2', ${JSON.stringify(book)}).map(s => s.value)`),
      ['bible', 'psychology', 'coptic-language'],
      book
    );
  });
});

test('a subject switched off for one book is excluded for that book only', () => {
  const ctx = boot({
    selection: ['bible', 'psychology', 'coptic-language'],
    matrix: { bible: { [BOOKS[1]]: false } }
  });
  assert.deepEqual(run(ctx, `Helpers.getSubjectsForTerm('T2', ${JSON.stringify(BOOKS[1])}).map(s => s.value)`), ['psychology', 'coptic-language']);
  assert.deepEqual(run(ctx, `Helpers.getSubjectsForTerm('T2', ${JSON.stringify(BOOKS[0])}).map(s => s.value)`), ['bible', 'psychology', 'coptic-language']);
});

test('the resolved curriculum is filtered per book as well', () => {
  const ctx = boot({
    selection: ['bible', 'psychology'],
    matrix: { psychology: { [BOOKS[2]]: false } }
  });
  assert.deepEqual(run(ctx, `SystemConfig.curriculumFor('T2', ${JSON.stringify(BOOKS[2])})`), ['bible']);
  assert.deepEqual(run(ctx, `SystemConfig.curriculumFor('T2', ${JSON.stringify(BOOKS[0])})`), ['bible', 'psychology']);
});

test('applying the curriculum without a book keeps a subject active in at least one book', () => {
  const ctx = boot({
    selection: ['bible', 'psychology'],
    matrix: { bible: { [BOOKS[0]]: false, [BOOKS[1]]: false, [BOOKS[2]]: false, [BOOKS[3]]: false } }
  });
  const all = '[{value:"bible"},{value:"psychology"}]';
  assert.deepEqual(run(ctx, `SystemConfig.applyCurriculum(${all}, 'T2').map(s => s.value)`), ['psychology'], 'مادة موقوفة في كل الكتب تخرج');
  assert.deepEqual(run(ctx, `SystemConfig.applyCurriculum(${all}, 'T2', ${JSON.stringify(BOOKS[3])}).map(s => s.value)`), ['psychology']);
});

test('the approved snapshot matrix wins over the current setting', () => {
  const ctx = boot({
    selection: ['bible', 'psychology'],
    matrix: { bible: { [BOOKS[0]]: false } },
    snapshot: { curriculum: ['bible', 'psychology'], curriculumMatrix: { psychology: { [BOOKS[0]]: false } } }
  });
  assert.deepEqual(run(ctx, `SystemConfig.curriculumFor('T2', ${JSON.stringify(BOOKS[0])})`), ['bible'], 'اللقطة تعلو الإعداد الحالي');
  assert.deepEqual(run(ctx, `SystemConfig.curriculumFor('T2', ${JSON.stringify(BOOKS[1])})`), ['bible', 'psychology']);
});

test('a term with no curriculum at all stays exactly as today', () => {
  const ctx = boot({ selection: null, matrix: {} });
  assert.equal(run(ctx, "SystemConfig.curriculumFor('T2')"), null);
  assert.deepEqual(run(ctx, `Helpers.getSubjectsForTerm('T2', ${JSON.stringify(BOOKS[1])}).map(s => s.value)`), ['bible', 'psychology', 'coptic-language']);
});

test('the matrix is stored with boolean cells only and frozen into the snapshot', () => {
  const service = read('public/js/services/term-settings.service.js');
  assert.ok(service.includes("typeof value === 'boolean'"), 'الخلايا المنطقية وحدها');
  assert.ok(service.includes('curriculumMatrixOf'), 'قارئ المصفوفة المعتمدة');
  const config = read('public/js/core/system-config.js');
  assert.ok(config.includes('curriculumMatrix: JSON.parse(JSON.stringify('), 'اللقطة تجمّد المصفوفة');
  assert.ok(config.includes('curriculumMatrix: JSON.parse(JSON.stringify(') && config.includes('curriculumRule('), 'قاعدة واحدة للمنهج والمصفوفة');
});

test('the engines and the editor read the matrix per book', () => {
  const engine = read('public/js/engines/result.engine.js');
  assert.ok(engine.includes('SystemConfig.applyCurriculum(subjects, term, book)'), 'النتيجة تُصفّى بكتاب الدارس');
  const workflows = read('public/js/services/workflows.js');
  assert.ok(workflows.includes('SystemConfig.curriculumRule(termId)'), 'إدخال الدرجات');
  const unit = read('public/js/ui/settings-curriculum-unit.js');
  assert.ok(unit.includes('curriculumMatrix: matrix'), 'الواجهة ترسل المصفوفة');
  assert.ok(unit.includes('toggleCell'), 'خلية مادة × كتاب قابلة للتعديل');
});
