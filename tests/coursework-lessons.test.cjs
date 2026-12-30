/* عدد دروس التحضير إعداد لكل ترم، ووزن البند ثابت 20%، والدرس الإضافي يُحفظ ولا يُحتسب.
   كل السجلات هنا تركيبية للاختبار فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext(settings = {}) {
  const sandbox = { console, setTimeout, clearTimeout, showToast() {}, showLoading() {}, hideLoading() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/engines/coursework.engine.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`globalThis.AppData = {
    settings: {
      activeTermId: 'term-1', totalWeeks: 26,
      termCatalog: [
        { id: 'term-1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: '2026-01-05', endDate: '2026-06-30' },
        { id: 'term-2', studyBook: 'الكتاب الثاني', termLabel: 'الترم الثاني', startDate: '2026-07-05', endDate: '2026-12-30' }
      ],
      successPolicy: {}, spiritualPolicy: {}, delayPolicy: {}, ...${JSON.stringify(settings)}
    },
    evaluations: [], students: [], subjects: []
  };`, sandbox);
  return sandbox;
}

const lesson = (n, score, termId = 'term-1', extra = {}) => ({
  studentId: 'S1', courseworkType: 'servicePreparation', lesson: n, score, maxScore: 10, termId, ...extra
});
const item = ctx => vm.runInContext(`CourseworkEngine.types().find(entry => entry.key === 'servicePreparation')`, ctx);
/* البند كما يقرأه الترم: SystemConfig.termPolicies يطبّق عدد دروس الترم على البند. */
const termItem = (ctx, termId = 'term-1') => vm.runInContext(`SystemConfig.termPolicies('${termId}').courseworkTypes.find(entry => entry.key === 'servicePreparation')`, ctx);
const score = (ctx, records, termId = 'term-1') => {
  ctx.__records = records;
  ctx.__item = termItem(ctx, termId);
  return vm.runInContext(`CourseworkEngine.scoreItem(__records, 'S1', __item, false)`, ctx);
};

test('the item keeps its 20% and the per-lesson weight follows the configured count', () => {
  const ctx = createContext();
  const five = item(ctx);
  assert.equal(five.max, 20);
  assert.equal(vm.runInContext(`CourseworkEngine.lessonWeight(CourseworkEngine.types().find(e => e.key === 'servicePreparation'))`, ctx), 4);
  const ctx4 = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 } } });
  assert.equal(vm.runInContext(`CourseworkEngine.lessonWeight(SystemConfig.termPolicies('term-1').courseworkTypes.find(e => e.key === 'servicePreparation'))`, ctx4), 5);
});

test('his example: five lessons at 10, 9, 8, 10, 10 earn 18.8 of the item\'s 20', () => {
  const ctx = createContext();
  const result = score(ctx, [lesson(1, 10), lesson(2, 9), lesson(3, 8), lesson(4, 10), lesson(5, 10)]);
  assert.equal(result.raw, 47);
  assert.equal(result.rawMax, 50);
  assert.equal(result.percent, 94);
  assert.equal(result.score, 18.8);
  assert.deepEqual(Array.from(result.missingLessons), []);
});

test('a term configured for four lessons divides the same 20% by four', () => {
  const ctx = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 } } });
  const result = score(ctx, [lesson(1, 10), lesson(2, 10), lesson(3, 10), lesson(4, 10)]);
  assert.equal(result.occurrences, 4);
  assert.equal(result.rawMax, 40);
  assert.equal(result.score, 20);
  assert.equal(result.lessonWeight, 5);
  assert.deepEqual(Array.from(result.missingLessons), []);
});

test('a lesson beyond the configured count is stored but never summed', () => {
  const ctx = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 } } });
  const result = score(ctx, [lesson(1, 5), lesson(2, 5), lesson(3, 5), lesson(4, 5), lesson(5, 10)]);
  assert.equal(result.raw, 20, 'the fifth lesson must not enter the sum');
  assert.equal(result.percent, 50);
  assert.equal(result.score, 10);
  assert.deepEqual(Array.from(result.extraLessons), [5]);
  assert.equal(result.lessons.find(row => row.lesson === 5).counted, false);
});

test('a missing lesson counts as zero against the configured count', () => {
  const ctx = createContext();
  const result = score(ctx, [lesson(1, 10), lesson(2, 10), lesson(3, 10)]);
  assert.equal(result.raw, 30);
  assert.equal(result.rawMax, 50);
  assert.equal(result.score, 12);
  assert.deepEqual(Array.from(result.missingLessons), [4, 5]);
});

test('each term reads its own count and a frozen snapshot keeps the count it was approved with', () => {
  const ctx = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 }, 'term-2': { occurrences: 6, lessonMax: 10 } } });
  const countOf = termId => vm.runInContext(`SystemConfig.termPolicies('${termId}').courseworkTypes.find(e => e.key === 'servicePreparation').occurrences`, ctx);
  assert.equal(countOf('term-1'), 4);
  assert.equal(countOf('term-2'), 6);
  /* لقطة الترم الأول محفوظة بعددها، فتغيير الترم الثاني لا يمسها */
  vm.runInContext(`AppData.settings.termSnapshots = { 'term-1': { termId: 'term-1', courseworkTypes: [{ key: 'servicePreparation', label: 'تحضير دروس الخدمة', max: 20, occurrences: 4, lessonMax: 10, active: true }], courseworkBonus: [], successPolicy: {}, spiritualPolicy: {}, delayPolicy: {}, subjects: [], psalmsSchedule: [] } };`, ctx);
  assert.equal(countOf('term-1'), 4);
  assert.equal(vm.runInContext(`SystemConfig.termPolicies('term-1').frozen`, ctx), true);
});

test('recorded lessons are counted per term, which is what tells the reader what a count change will do', () => {
  const ctx = createContext();
  ctx.__records = [lesson(1, 8, 'term-1'), lesson(2, 9, 'term-1'), lesson(1, 7, 'term-2')];
  assert.equal(vm.runInContext(`CourseworkEngine.recordedLessons(__records, 'term-1', 'servicePreparation').length`, ctx), 2);
  assert.equal(vm.runInContext(`CourseworkEngine.recordedLessons(__records, 'term-2', 'servicePreparation').length`, ctx), 1);
  assert.equal(vm.runInContext(`CourseworkEngine.recordedLessons(__records, 'term-3', 'servicePreparation').length`, ctx), 0);
});

test('the count can change after lessons are recorded, and no recorded grade moves', () => {
  const ctx = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 } } });
  const records = [lesson(1, 9), lesson(2, 10), lesson(3, 8)];
  const before = score(ctx, records);
  /* تُغيَّر السياسة إلى خمسة دروس كما يفعل إعداد الترم بعد سبب مكتوب */
  const ctx5 = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 5, lessonMax: 10 } } });
  const after = score(ctx5, records);
  /* نفس الدرجات المسجلة: 27 من 40 = 67.5% من البند، ثم 27 من 50 = 54% */
  assert.equal(before.raw, 27);
  assert.equal(before.rawMax, 40);
  assert.equal(after.raw, 27);
  assert.equal(after.rawMax, 50);
  assert.equal(after.score, 10.8, '27 من 50 على بند 20% = 10.8');
  assert.equal(before.score, 13.5);
  /* الدرس الرابع لم يُسجَّل بعد فيظهر ناقصًا لا صفرًا مزيّفًا في السجل */
  assert.deepEqual(Array.from(after.missingLessons), [4, 5]);
});

test('a lesson beyond the configured count stays in the record and never enters the sum', () => {
  const ctx = createContext({ courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 } } });
  const result = score(ctx, [lesson(1, 10), lesson(2, 10), lesson(3, 10), lesson(4, 10), lesson(5, 10)]);
  assert.equal(result.raw, 40, 'أربعة دروس فقط تدخل المجموع');
  assert.equal(result.rawMax, 40);
  assert.equal(result.score, 20);
  const extra = Array.from(result.lessons || []).filter(row => row.counted === false);
  assert.equal(extra.length, 1, 'الدرس الخامس يبقى في السجل');
  assert.equal(Number(extra[0].lesson), 5);
  assert.equal(result.extraLessons.length >= 1 || extra.length === 1, true);
});
