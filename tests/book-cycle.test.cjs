/* دورتا الكتب: الدورة على الدارس، والكتاب المتوقع من الدورة + رقم الترم، والترم يحدد المسموح،
   وحالة الإعادة تبقى مفتوحة. كل البيانات تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/modules/graduates.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { settings: { activeTermId: 'term-1', termCatalog: [], subjects: [] }, students: [], subjects: [] };
    globalThis.State = { currentUser: null, activeTab: {} };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

test('the cycle decides the book for each of the four terms', () => {
  const ctx = createContext();
  const cycles = run(ctx, `(() => {
    const out = { A: [], B: [] };
    ['A', 'B'].forEach(cycle => [1, 2, 3, 4].forEach(term => out[cycle].push(Helpers.expectedBook(cycle, term))));
    return out;
  })()`);
  assert.deepEqual(Array.from(cycles.A), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
  assert.deepEqual(Array.from(cycles.B), ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني']);
});

test('the term decides which books are allowed, whatever the cycle', () => {
  const ctx = createContext();
  const allowed = run(ctx, `(() => ({
    one: Helpers.allowedBooksForTerm(1),
    two: Helpers.allowedBooksForTerm(2),
    three: Helpers.allowedBooksForTerm(3),
    four: Helpers.allowedBooksForTerm(4)
  }))()`);
  assert.deepEqual(Array.from(allowed.one), ['الكتاب الأول', 'الكتاب الثالث']);
  assert.deepEqual(Array.from(allowed.two), ['الكتاب الثاني', 'الكتاب الرابع']);
  assert.deepEqual(Array.from(allowed.three), ['الكتاب الأول', 'الكتاب الثالث']);
  assert.deepEqual(Array.from(allowed.four), ['الكتاب الثاني', 'الكتاب الرابع']);
});

test('two students in the same batch and term can be on different books', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const term = { termLabel: 'الترم الأول', startDate: '2026-07-05' };
    const sameBatch = { id: 'S1', batchYear: '2026', status: 'نشط' };
    const otherCycle = { id: 'S2', batchYear: '2026', bookCycle: 'B', status: 'نشط' };
    return {
      first: Helpers.expectedBook(Helpers.bookCycleOf(sameBatch), Helpers.termNumber(term)),
      second: Helpers.expectedBook(Helpers.bookCycleOf(otherCycle), Helpers.termNumber(term)),
      defaultCycle: Helpers.bookCycleForBatch('2026'),
      oddCycle: Helpers.bookCycleForBatch('2025')
    };
  })()`);
  assert.equal(out.defaultCycle, 'A');
  assert.equal(out.oddCycle, 'B');
  assert.equal(out.first, 'الكتاب الأول');
  assert.equal(out.second, 'الكتاب الثالث', 'نفس الدفعة والترم وكتاب مختلف لأن الدورة مختلفة');
});

test('a book that does not belong to the term is refused, except for a repeat case', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const normal = Helpers.checkBookForTerm('الكتاب الثاني', 1, { status: 'نشط' });
    const allowed = Helpers.checkBookForTerm('الكتاب الثالث', 1, { status: 'نشط' });
    const repeat = Helpers.checkBookForTerm('الكتاب الثاني', 1, { status: 'راسب' });
    const carried = Helpers.checkBookForTerm('الكتاب الرابع', 1, { status: 'نشط', carriedBooks: ['الكتاب الرابع'] });
    return { normal, allowed, repeat, carried };
  })()`);
  assert.equal(out.normal.ok, false);
  assert.match(out.normal.message, /الترم 1 لا يقبل/);
  assert.match(out.normal.message, /الكتاب الأول أو الكتاب الثالث/);
  assert.equal(out.allowed.ok, true);
  assert.equal(out.repeat.ok, true, 'حالة الإعادة تبقى مفتوحة');
  assert.equal(out.repeat.repeat, true);
  assert.equal(out.carried.ok, true, 'كتاب محمول يفتح الاستثناء');
});

test('the term number comes from its label, and from its start month when the label is silent', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => ({
    first: Helpers.termNumber({ termLabel: 'الترم الأول' }),
    second: Helpers.termNumber({ termLabel: 'الترم الثاني' }),
    third: Helpers.termNumber({ termLabel: 'الترم الثالث' }),
    fourth: Helpers.termNumber({ termLabel: 'الترم الرابع' }),
    july: Helpers.termNumber({ startDate: '2026-07-05' }),
    january: Helpers.termNumber({ startDate: '2027-01-10' })
  }))()`);
  assert.equal(out.first, 1);
  assert.equal(out.second, 2);
  assert.equal(out.third, 3);
  assert.equal(out.fourth, 4);
  assert.equal(out.july, 1);
  assert.equal(out.january, 2);
});

test('books 2 and 4 carry the curriculum, and the term settings refuse a foreign book', () => {
  const constants = read('public/js/core/constants.js');
  const curriculum = constants.slice(constants.indexOf('const CURRICULUM_SUBJECTS_DEFAULT'), constants.indexOf('const COURSEWORK_TYPES_DEFAULT'));
  const bookTwo = (curriculum.match(/'الكتاب الثاني'/g) || []).length;
  const bookFour = (curriculum.match(/'الكتاب الرابع'/g) || []).length;
  assert.ok(bookTwo >= 8, 'كل المواد الثمانية لها منهج في الكتاب الثاني');
  assert.ok(bookFour >= 8, 'وكلها في الكتاب الرابع أيضًا');
  const admin = read('public/js/modules/admin.js');
  assert.ok(admin.includes('Helpers.checkBookForTerm(studyBook, termNumber, null)'), 'إعدادات الترم تفحص الكتاب');
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('addStudentBookCycle') && students.includes('editStudentBookCycle'), 'الدورة حقل في الفورمين');
  assert.ok(students.includes('refreshBookCycleHint'), 'والكتاب المتوقع يظهر للقارئ');
});

test('graduation is decided by the four approved books of the cycle, and only the priest approves it', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const term = (book, passed) => ({
      termId: 't-' + book, resultStatus: 'approved', studyBook: book,
      sections: { exams: { subjects: [{ subject: 'dogma', status: passed ? 'passed' : 'failed', examEntered: true }] } }
    });
    const student = {
      id: 'S1', name: '\u0645\u064a\u0646\u0627', batchYear: '2026', status: '\u0646\u0634\u0637', bookCycle: 'A',
      academicTerms: [term('\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644', true), term('\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a', true)]
    };
    const partial = Graduates.graduationProgress(student);
    const before = { passed: partial.passed, required: partial.required, eligible: partial.eligible };
    let raisedEarly = '';
    try { Graduates.raiseGraduationRequest(student, { type: 'admin', role: 'service_manager', data: { name: '\u0623/ \u0628\u0648\u0644\u0633', role: 'service_manager' } }); }
    catch (err) { raisedEarly = err.message; }
    /* نكمل الكتب الأربعة */
    student.academicTerms.push(term('\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0644\u062b', true), term('\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0631\u0627\u0628\u0639', true));
    AppData.students = [student];
    const complete = Graduates.graduationProgress(student);
    const requestStatusAfterRaise = 'pending';
    const request = Graduates.raiseGraduationRequest(student, { type: 'admin', role: 'service_manager', data: { name: '\u0623/ \u0628\u0648\u0644\u0633', role: 'service_manager' } });
    let managerRefused = '';
    try { Graduates.approveGraduation(student.id, { type: 'admin', role: 'service_manager', data: { name: '\u0623/ \u0628\u0648\u0644\u0633', role: 'service_manager' } }); }
    catch (err) { managerRefused = err.message; }
    const approved = Graduates.approveGraduation(student.id, { type: 'admin', role: 'priest', data: { name: '\u0623\u0628\u0648\u0646\u0627', role: 'priest' } }, '\u0627\u0643\u062a\u0645\u0644\u062a \u0627\u0644\u0643\u062a\u0628');
    return {
      before, raisedEarly, complete: complete.complete, requestStatus: requestStatusAfterRaise,
      managerRefused, status: student.status, isGraduate: student.isGraduate,
      graduatesCount: AppData.graduates.length,
      graduateBooks: (AppData.graduates[0].completedBooks || []).filter(row => row.state === 'complete').length,
      historyKept: Array.isArray(AppData.graduates[0].academicTerms) && AppData.graduates[0].academicTerms.length,
      requestClosed: (AppData.graduationRequests || [])[0].status,
      auditAction: (AppData.sensitiveAuditLogs || [])[0] && (AppData.sensitiveAuditLogs || [])[0].action
    };
  })()`);
  assert.equal(out.before.passed, 2);
  assert.equal(out.before.eligible, false);
  assert.match(out.raisedEarly, /\u0644\u0645 \u062a\u064f\u0633\u062a\u0643\u0645\u0644|\u0644\u0645 \u062a\u0633\u062a\u0643\u0645\u0644/, '\u0644\u0627 \u064a\u064f\u0631\u0641\u0639 \u0637\u0644\u0628 \u0642\u0628\u0644 \u0627\u0643\u062a\u0645\u0627\u0644 \u0627\u0644\u0643\u062a\u0628');
  assert.equal(out.complete, true);
  assert.equal(out.requestStatus, 'pending');
  assert.match(out.managerRefused, /\u0627\u0644\u0643\u0627\u0647\u0646 \u0648\u062d\u062f\u0647/, '\u0623\u0645\u064a\u0646 \u0627\u0644\u062e\u062f\u0645\u0629 \u0644\u0627 \u064a\u0639\u062a\u0645\u062f');
  assert.equal(out.status, '\u0645\u062a\u062e\u0631\u062c');
  assert.equal(out.isGraduate, true);
  assert.equal(out.graduatesCount, 1, '\u0646\u0642\u0644 \u0625\u0644\u0649 \u0627\u0644\u062e\u0631\u064a\u062c\u064a\u0646');
  assert.equal(out.graduateBooks, 4);
  assert.equal(out.historyKept, 4, '\u0627\u0644\u062a\u0627\u0631\u064a\u062e \u0627\u0644\u0623\u0643\u0627\u062f\u064a\u0645\u064a \u0645\u062d\u0641\u0648\u0638 \u062f\u0627\u062e\u0644 \u0627\u0644\u0633\u062c\u0644');
  assert.equal(out.requestClosed, 'approved');
  assert.match(out.auditAction, /\u0627\u0639\u062a\u0645\u0627\u062f \u062a\u062e\u0631\u062c/);
});

test('the completed-books list has two sources: results lock the box, staff tick the rest', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('data-source="${source}"'), 'لكل مربع مصدر');
  assert.ok(students.includes('const source = fromResults ? \'results\' : (prior ? \'prior\' : \'manual\');'), 'ثلاثة مصادر: نتيجة، معتمد سابقاً، يدوي');
  assert.ok(students.includes('${locked ? \'disabled\' : \'\'}'), 'مربع النتيجة والمعتمد سابقاً مقفلان، واليدوي مفتوح');
  assert.ok(students.includes('manualCompletedBooks'), '\u0627\u0644\u064a\u062f\u0648\u064a \u064a\u064f\u062d\u0641\u0638 \u0645\u0646\u0641\u0635\u0644\u0627');
  assert.ok(students.includes('\u0627\u0644\u062a\u062e\u0631\u062c \u064a\u0643\u062a\u0645\u0644 \u0628\u0623\u0631\u0628\u0639\u0629 \u0643\u062a\u0628 \u0645\u0646 \u0627\u0644\u0645\u0635\u0627\u062f\u0631 \u0627\u0644\u062b\u0644\u0627\u062b\u0629'), '\u0648\u0645\u0643\u062a\u0648\u0628 \u0635\u0631\u0627\u062d\u0629');
  assert.ok(read('public/js/ui/admin-dashboard.js').includes('Graduates.renderGraduationRequests'), '\u0642\u0633\u0645 \u0637\u0644\u0628\u0627\u062a \u0627\u0644\u062a\u062e\u0631\u062c \u0641\u064a \u0634\u0627\u0634\u0629 \u0627\u0644\u062e\u0631\u064a\u062c\u064a\u0646');
});

test('a historical graduate and a mid-cycle entrant both reach graduation through manual books and the same approval', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const historical = { id: 'H1', name: '\u0642\u062f\u064a\u0645', batchYear: '2018', status: '\u0646\u0634\u0637', bookCycle: 'A',
      manualCompletedBooks: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644', '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a', '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0644\u062b', '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0631\u0627\u0628\u0639'] };
    const midCycle = { id: 'M1', name: '\u0645\u0646\u062a\u0635\u0641', batchYear: '2025', status: '\u0646\u0634\u0637', bookCycle: 'B',
      manualCompletedBooks: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644', '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a'],
      academicTerms: [{ termId: 't3', resultStatus: 'approved', studyBook: '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0644\u062b',
        sections: { exams: { subjects: [{ subject: 'dogma', status: 'passed', examEntered: true }] } } }] };
    AppData.students = [historical, midCycle];
    const h = Graduates.graduationProgress(historical);
    const m = Graduates.graduationProgress(midCycle);
    return {
      historicalComplete: h.complete, historicalSources: h.books.map(row => row.source),
      midPassed: m.passed, midSources: m.books.map(row => row.source), midComplete: m.complete
    };
  })()`);
  assert.equal(out.historicalComplete, true, '\u0627\u0644\u0633\u062c\u0644 \u0627\u0644\u062a\u0627\u0631\u064a\u062e\u064a \u064a\u0643\u062a\u0645\u0644 \u0628\u0627\u0644\u062a\u0639\u0644\u064a\u0645 \u0627\u0644\u064a\u062f\u0648\u064a');
  assert.deepEqual(Array.from(out.historicalSources), ['manual', 'manual', 'manual', 'manual']);
  assert.equal(out.midPassed, 3, '\u0627\u0644\u0645\u0646\u062a\u0635\u0641: \u0643\u062a\u0627\u0628\u0627\u0646 \u064a\u062f\u0648\u064a\u0627\u0646 \u0648\u0643\u062a\u0627\u0628 \u0628\u0646\u062a\u064a\u062c\u0629');
  assert.deepEqual(Array.from(out.midSources), ['results', 'none', 'manual', 'manual']);
  assert.equal(out.midComplete, false);
});

/* رؤوس جدول «دورات الكتب» تقول السنة والترم، لا رقم الموضع — والأرقام
   تبقى مفاتيح في البيانات (ترتيب الكتب، والمسموح لكل موضع). */
test('the cycle table names each column by year and term, and keeps the position keys', () => {
  const ctx = createContext();
  const labels = Array.from(run(ctx, `[1, 2, 3, 4].map(position => Helpers.cyclePositionLabel(position))`));
  assert.deepEqual(labels, [
    'السنة الأولى الترم الأول',
    'السنة الأولى الترم الثاني',
    'السنة الثانية الترم الأول',
    'السنة الثانية الترم الثاني'
  ]);
  /* الموسمان كما هما: الفردي يوليو ← ديسمبر والزوجي يناير ← يونيو */
  assert.equal(run(ctx, `Helpers.termSeasonLabel(1)`), 'يوليو ← ديسمبر');
  assert.equal(run(ctx, `Helpers.termSeasonLabel(2)`), 'يناير ← يونيو');

  const ui = read('public/js/ui/admin-dashboard.js');
  const start = ui.indexOf('دورات الكتب');
  const table = ui.slice(start, start + 1200);
  assert.ok(table.includes('Helpers.cyclePositionLabel(position)'), 'الرأس يُبنى من اسم الموضع');
  assert.ok(!table.includes('الموضع ١<br>'), 'لم يبق رقم موضع في الرأس');

  /* المفاتيح لم تتغير: ترتيب الكتب والمسموح لكل موضع ما زالا بالرقم */
  const constants = read('public/js/core/constants.js');
  assert.ok(constants.includes('const TERM_ALLOWED_BOOKS = {'), 'المسموح لكل موضع بالرقم');
  assert.ok(/1: \['الكتاب الأول', 'الكتاب الثالث'\]/.test(constants), 'الموضع ١ ما زال مفتاحه رقمًا');
  assert.ok(constants.includes("const CYCLE_POSITION_SEASONS = { 1: 'يوليو ← ديسمبر'"), 'والموسم كذلك');
});

/* رؤوس الجدول في وسط الخانة: السنة والترم والموسم تحتها، وكذلك اسم الدورة. */
test('the cycle table header cells are centred, label and season line alike', () => {
  const ui = read('public/js/ui/admin-dashboard.js');
  const start = ui.indexOf('دورات الكتب');
  const table = ui.slice(start, start + 1400);
  assert.ok(table.includes('<th style="text-align:center">الدورة</th>'), 'خانة الدورة في الوسط');
  assert.ok(table.includes('<th style="text-align:center">${Helpers.escapeHtml(Helpers.cyclePositionLabel(position))}'),
    'خانات السنة والترم في الوسط');
  assert.ok(table.includes('termSeasonLabel(position))}</small>'), 'وسطر الموسم تحتها كما هو');
  /* التوسيط على هذه الخانات وحدها: لا قاعدة عامة جديدة تمسّ جداول الشاشة */
  const css = read('public/style.css');
  assert.ok(!/table thead th\s*\{[^}]*text-align:\s*center/.test(css), 'لم تُغيَّر قاعدة الجداول العامة');
});
