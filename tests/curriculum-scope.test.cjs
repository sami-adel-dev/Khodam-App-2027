/* منهج الترم يحكم مواده: مادة أُسقطت من منهج ترم لا تظهر في جدول امتحاناته
   ولا في إدخال درجاته ولا في نتيجته ولا في الأهلية والتقارير. وترم بلا منهج
   مسجَّل يبقى على السلوك القديم (كل المواد النشطة). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const library = [
  { id: 'bible', value: 'bible', label: 'الكتاب المقدس', books: ['الكتاب الثاني'] },
  { id: 'psychology', value: 'psychology', label: 'علم النفس', books: ['الكتاب الثاني'] },
  { id: 'coptic-language', value: 'coptic-language', label: 'اللغة القبطية', books: ['الكتاب الثاني'] }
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
    globalThis.TermSettings = { curriculumSelection: ${options.selection === null ? '() => null' : `() => ${JSON.stringify(options.selection || [])}`} };
  `, sandbox);
  if (options.snapshotCurriculum) {
    vm.runInContext(`AppData.settings.termSnapshots = { T2: { termId: 'T2', label: 'الترم الثاني', curriculum: ${JSON.stringify(options.snapshotCurriculum)}, subjects: ${JSON.stringify(library)} } };`, sandbox);
  }
  return sandbox;
}
const run = (ctx, code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));

test('the default catalogue now seeds all nine subjects, Coptic included', () => {
  const ctx = boot();
  const labels = run(ctx, 'CURRICULUM_SUBJECTS_DEFAULT.map(s => s.label)');
  assert.equal(labels.length, 9);
  assert.ok(labels.includes('اللغة القبطية'));
});

test('a term curriculum keeps only its subjects in the resolved settings', () => {
  const ctx = boot({ selection: ['bible', 'coptic-language'] });
  const values = run(ctx, "SystemConfig.settingsFor('T2').subjects.map(s => s.value)");
  assert.deepEqual(values, ['bible', 'coptic-language']);
});

test('a term with no curriculum keeps every active subject', () => {
  const ctx = boot({ selection: null });
  const values = run(ctx, "SystemConfig.settingsFor('T2').subjects.map(s => s.value)");
  assert.deepEqual(values, ['bible', 'psychology', 'coptic-language']);
});

test('the snapshot freezes the curriculum, so a later catalogue edit cannot change an approved term', () => {
  const ctx = boot({ selection: ['bible', 'psychology', 'coptic-language'], snapshotCurriculum: ['bible'] });
  const values = run(ctx, "SystemConfig.settingsFor('T2').subjects.map(s => s.value)");
  assert.deepEqual(values, ['bible'], 'اللقطة تعلو الاختيار الحالي');
  assert.deepEqual(run(ctx, "SystemConfig.curriculumFor('T2')"), ['bible']);
});

test('term policies used by the result engine are filtered the same way', () => {
  const ctx = boot({ selection: ['psychology'] });
  const values = run(ctx, "SystemConfig.termPolicies('T2').subjects.map(s => s.value)");
  assert.deepEqual(values, ['psychology']);
});

test('the exam-schedule and grade-entry lists read the term curriculum', () => {
  const ctx = boot({ selection: ['bible'] });
  assert.deepEqual(run(ctx, "Helpers.getSubjectsForTerm('T2').map(s => s.value)"), ['bible']);
  const examSchedule = read('public/js/modules/exam-schedule.js');
  assert.ok(examSchedule.includes('Helpers.getSubjectsForTerm(term?.id, termBook)'), 'جدول الامتحانات');
  const workflows = read('public/js/services/workflows.js');
  assert.ok(workflows.includes('Helpers.getSubjectsForTerm(termId)'), 'إدخال الدرجات');
});

test('the wizard shows which subjects are in and which are out, and where to change them', () => {
  const wizard = read('public/js/ui/settings-term-wizard.js');
  assert.ok(wizard.includes('داخلة في الترم') && wizard.includes('مسقوطة من الترم'));
  assert.ok(wizard.includes('مناهج الترمات'), 'يشير لمكان التعديل');
  assert.ok(!wizard.includes('input(\'curriculum\''), 'ولا يحرّره من المعالج');
});

test('a subject can be added to the library from the screen', () => {
  const unit = read('public/js/ui/settings-curriculum-unit.js');
  assert.ok(unit.includes('＋ إضافة مادة'), 'زر الإضافة في تاب المواد الدراسية');
  assert.ok(unit.includes('function addSubject()'), 'ودالة الإضافة');
  assert.ok(unit.includes('addSubject,'), 'ومُصدَّرة للزر');
  assert.ok(unit.includes('إدخالها في منهج ترم قرار من «مناهج الترمات»'), 'ولا تُدخل تلقائيًا في منهج ترم');
});
