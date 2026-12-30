/* دورات الكتب بيانات في الإعدادات: إضافة وتسمية وترتيب، وفحص قبل الحفظ،
   ولا يُحرَّك دارس له نتيجة بصمت. كل البيانات تركيبية — بيانات اختبار فقط. */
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
  sandbox.showToast = () => {};
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/modules/graduates.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.__settings = settings;
  vm.runInContext(`
    globalThis.AppData = { settings: __settings, students: [], graduates: [], subjects: [], graduationRequests: [] };
    globalThis.State = { currentUser: null, activeTab: {} };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

test('the two cycles that exist today are the seed, so no current student changes', () => {
  const ctx = createContext();
  const cycles = run(ctx, `Helpers.bookCycles().map(cycle => ({ id: cycle.id, name: cycle.name, books: Array.from(cycle.books) }))`);
  assert.deepEqual(Array.from(cycles).map(c => c.id), ['A', 'B']);
  assert.deepEqual(Array.from(cycles[0].books), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
  assert.deepEqual(Array.from(cycles[1].books), ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني']);
  assert.deepEqual(
    Array.from(run(ctx, `[1, 2, 3, 4].map(term => Helpers.expectedBook('A', term))`)),
    ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'],
    'الدورة (أ) كما هي اليوم'
  );
});

test('a cycle added in settings is read from settings, not from the code', () => {
  const ctx = createContext({
    academicStructure: { bookCycles: [
      { id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] },
      { id: 'C', name: 'دورة الداخل في الترم الثاني', books: ['الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع'] }
    ] }
  });
  const out = run(ctx, `(() => ({
    ids: Helpers.bookCycles().map(cycle => cycle.id),
    name: Helpers.cycleName('C'),
    order: Array.from(Helpers.cycleOrder('C')),
    expected: [1, 2, 3, 4].map(term => Helpers.expectedBook('C', term)),
    student: Helpers.expectedBookForStudent({ id: 'S1', bookCycle: 'C' }, 2),
    legacyStudent: Helpers.expectedBookForStudent({ id: 'S2', bookCycle: 'A' }, 2)
  }))()`);
  assert.deepEqual(Array.from(out.ids), ['A', 'C']);
  assert.equal(out.name, 'دورة الداخل في الترم الثاني');
  assert.deepEqual(Array.from(out.order), ['الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع']);
  assert.deepEqual(Array.from(out.expected), ['الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع']);
  assert.equal(out.student, 'الكتاب الثاني', 'الدارس على الدورة الجديدة يقرأ كتابه من ترتيبها');
  assert.equal(out.legacyStudent, 'الكتاب الثاني', 'ودارس الدورة (أ) لم يتغير');
});

test('a book cannot repeat inside a cycle, and the refusal names the position', () => {
  const ctx = createContext();
  const result = run(ctx, `(() => {
    const bad = Helpers.validateCycleBooks(['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع']);
    const good = Helpers.validateCycleBooks(['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
    return { bad: { ok: bad.ok, errors: bad.errors.map(e => e.reason) }, good: good.ok };
  })()`);
  assert.equal(result.bad.ok, false);
  assert.equal(result.good, true);
  assert.match(result.bad.errors.join(' | '), /الموضع 3: الكتاب الأول مكرر داخل الدورة/);
});

test('a position refuses a book that does not belong to its term, with the reason', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const wrongSecond = Helpers.validateCycleBooks(['الكتاب الأول', 'الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الرابع']);
    const wrongFirst = Helpers.validateCycleBooks(['الكتاب الثاني', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
    return { second: wrongSecond.errors.map(e => e.reason), first: wrongFirst.errors.map(e => e.reason) };
  })()`);
  assert.ok(out.second.some(reason => /الموضع 2 \(يناير ← يونيو\): الكتاب الثالث غير مسموح — المسموح الكتاب الثاني أو الكتاب الرابع/.test(reason)), out.second.join(' | '));
  assert.ok(out.first.some(reason => /الموضع 1 \(يوليو ← ديسمبر\): الكتاب الثاني غير مسموح/.test(reason)), out.first.join(' | '));
});

test('editing a cycle never silently moves a student who already has a result', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const withResult = { id: 'S1', name: 'مينا', bookCycle: 'A', studyBook: 'الكتاب الثاني',
      academicTerms: [{ studyBook: 'الكتاب الثاني', resultStatus: 'approved', sections: { exams: { subjects: [{ name: 'النحو', status: 'passed' }] } } }] };
    const noResult = { id: 'S2', name: 'كيرلس', bookCycle: 'A', studyBook: 'الكتاب الثاني', academicTerms: [] };
    const otherCycle = { id: 'S3', name: 'سمير', bookCycle: 'B', academicTerms: [{ studyBook: 'الكتاب الثالث', resultStatus: 'approved' }] };
    const newBooks = ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني'];
    const impact = Helpers.cycleEditImpact('A', newBooks, [withResult, noResult, otherCycle]);
    return { count: impact.count, affected: impact.affected.map(row => ({ id: row.id, books: Array.from(row.books) })) };
  })()`);
  assert.equal(out.count, 1, 'الدارس الذي له نتيجة في كتاب تغيّر موضعه فقط');
  assert.equal(out.affected[0].id, 'S1');
  assert.deepEqual(Array.from(out.affected[0].books), ['الكتاب الثاني']);
});

test('a pinned student keeps the old order and the same expected book after the cycle is edited', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const before = Array.from(Helpers.cycleOrder('A'));
    const after = ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني'];
    const pinned = { id: 'S1', name: 'مينا', bookCycle: 'A', studyBook: 'الكتاب الثاني',
      pinnedCycleBooks: before, pinnedBook: 'الكتاب الثاني',
      academicTerms: [{ studyBook: 'الكتاب الثاني', resultStatus: 'approved', sections: { exams: { subjects: [{ name: 'النحو', status: 'passed' }] } } }] };
    const fresh = { id: 'S4', name: 'جديد', bookCycle: 'A' };
    /* الحفظ في الإعدادات: الدورة تُقرأ من هناك بعد التعديل */
    AppData.settings = { academicStructure: { bookCycles: [{ id: 'A', name: 'الدورة (أ)', books: after }] } };
    return {
      pinnedOrder: Array.from(Helpers.cycleBooksForStudent(pinned)),
      pinnedExpected: Helpers.expectedBookForStudent(pinned, 2),
      pinnedBooks: Graduates.cycleBooks(pinned),
      freshOrder: Array.from(Helpers.cycleBooksForStudent(fresh)),
      savedOrder: Array.from(Helpers.cycleOrder('A')),
      freshExpected: Helpers.expectedBookForStudent(fresh, 2),
      afterOrder: after
    };
  })()`);
  assert.deepEqual(Array.from(out.pinnedOrder), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], 'المثبّت يحتفظ بترتيب دورته القديمة');
  assert.equal(out.pinnedExpected, 'الكتاب الثاني', 'ولا يتحرك كتابه');
  assert.deepEqual(Array.from(out.pinnedBooks), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], 'وحساب التخرج عنده على ترتيبه المحفوظ');
  assert.deepEqual(Array.from(out.savedOrder), Array.from(out.afterOrder), 'الترتيب المعدّل هو المحفوظ في الإعدادات');
  assert.deepEqual(Array.from(out.freshOrder), Array.from(out.afterOrder), 'والدارس الجديد يقرأ الترتيب المعدّل');
  assert.deepEqual(Array.from(out.pinnedOrder), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], 'والمثبّت لم يتأثر بالحفظ');
});

test('the graduation cycle for a student is read from the cycle in settings', () => {
  const ctx = createContext({
    academicStructure: { bookCycles: [
      { id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] },
      { id: 'C', name: 'دورة الداخل في الترم الثاني', books: ['الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع'] }
    ] }
  });
  const out = run(ctx, `(() => {
    const student = { id: 'S8', name: 'مينا', bookCycle: 'C', manualCompletedBooks: ['الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع'] };
    const progress = Graduates.graduationProgress(student);
    return { books: Array.from(progress.books).map(row => row.book), complete: progress.complete, cycle: progress.cycle };
  })()`);
  assert.deepEqual(Array.from(out.books), ['الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الرابع']);
  assert.equal(out.complete, true);
  assert.equal(out.cycle, 'C');
});
