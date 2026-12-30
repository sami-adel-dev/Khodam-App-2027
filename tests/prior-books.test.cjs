/* السنة الأولى المعتمدة سابقاً: حالة لا سجل فارغ، بمصدرها ومن سجّلها وتاريخه،
   والتفاصيل التي تصل لاحقاً تُضاف لنفس السجل دون تغيير الحالة ولا إنشاء ترمات.
   كل البيانات تركيبية — بيانات اختبار فقط. */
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
  sandbox.showToast = () => {};
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/modules/graduates.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { settings: { activeTermId: 'term-1', termCatalog: [], subjects: [] }, students: [], graduates: [], subjects: [], graduationRequests: [] };
    globalThis.State = { currentUser: null, activeTab: {} };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

const approvedTerm = book => `({
  id: 'rec_${book}', studyBook: '${book}', resultStatus: 'approved', termLabel: 'الترم',
  sections: { exams: { subjects: [{ name: 'النحو', status: 'passed' }, { name: 'التفسير', status: 'passed' }] } }
})`;

test('a year-two entrant carries year one as «معتمدة سابقاً» with its source, recorder and date', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const now = '2026-12-17T10:00:00.000Z';
    const books = Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'A', batchYear: '2025' }, { data: { name: 'الخادم ماجد' } }, now);
    const firstYear = Helpers.priorBooksForEntry({ entryYear: 'السنة الأولى', bookCycle: 'A' }, { data: { name: 'الخادم ماجد' } }, now);
    const cycleB = Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'B' }, { data: { name: 'الخادم ماجد' } }, now);
    return { books, firstYear, cycleB, state: PRIOR_APPROVAL.state, source: PRIOR_APPROVAL.source };
  })()`);
  assert.deepEqual(Array.from(out.books).map(row => row.book), ['الكتاب الأول', 'الكتاب الثاني']);
  assert.deepEqual(Array.from(out.cycleB).map(row => row.book), ['الكتاب الثالث', 'الكتاب الرابع']);
  assert.equal(out.firstYear.length, 0, 'دارس السنة الأولى لا كتب سابقة له');
  out.books.forEach(row => {
    assert.equal(row.state, 'معتمدة سابقاً');
    assert.equal(row.source, out.source);
    assert.equal(row.recordedBy, 'الخادم ماجد');
    assert.equal(row.recordedAt, '2026-12-17T10:00:00.000Z');
    assert.equal(row.details, null);
  });
});

test('the prior books create no term records and no invented numbers', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const student = { id: 'S9', name: 'مينا', bookCycle: 'A', entryYear: 'السنة الثانية', status: 'نشط',
      priorApprovedBooks: Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'A' }, { data: { name: 'الخادم ماجد' } }, '2026-12-17T10:00:00.000Z') };
    const progress = Graduates.graduationProgress(student);
    return {
      terms: student.academicTerms === undefined ? 'absent' : student.academicTerms,
      sources: progress.books.map(row => row.source),
      passed: progress.passed,
      complete: progress.complete,
      states: progress.books.map(row => row.state)
    };
  })()`);
  assert.equal(out.terms, 'absent', 'لا يُنشأ سجل ترمات للسنة السابقة');
  assert.deepEqual(Array.from(out.sources), ['prior', 'prior', 'none', 'none']);
  assert.deepEqual(Array.from(out.states), ['prior', 'prior', 'no_result', 'no_result']);
  assert.equal(out.passed, 2);
  assert.equal(out.complete, false);
});

test('two prior books plus two approved results complete the cycle, and only the priest approves', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const student = { id: 'S7', name: 'كيرلس', bookCycle: 'A', entryYear: 'السنة الثانية', status: 'نشط',
      originalBatchYear: '2025', batchYear: '2025',
      priorApprovedBooks: Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'A' }, { data: { name: 'الخادم ماجد' } }, '2026-12-17T10:00:00.000Z'),
      academicTerms: [${approvedTerm('الكتاب الثالث')}, ${approvedTerm('الكتاب الرابع')}] };
    AppData.students.push(student);
    const servant = { type: 'admin', role: 'service_manager', data: { uid: 'u2', name: 'الخادم ماجد', role: 'service_manager' } };
    const priest = { type: 'admin', role: 'priest', data: { uid: 'u1', name: 'أبونا ميخائيل', role: 'priest' } };
    const before = Graduates.graduationProgress(student);
    let servantError = '';
    try { Graduates.approveGraduation('S7', servant); } catch (err) { servantError = err.message; }
    const request = Graduates.raiseGraduationRequest(student, servant);
    const requestStatus = request.status;
    const result = Graduates.approveGraduation('S7', priest);
    return {
      complete: before.complete, passed: before.passed,
      sources: before.books.map(row => row.source),
      servantError,
      requestStatus,
      status: student.status,
      graduateBooks: Array.from(result.record.completedBooks).map(row => row.book),
      keptPrior: Array.from(result.record.priorApprovedBooks).map(row => row.book),
      entryYear: result.record.entryYear,
      requestClosed: AppData.graduationRequests[0].status
    };
  })()`);
  assert.equal(out.complete, true);
  assert.equal(out.passed, 4);
  assert.deepEqual(Array.from(out.sources), ['prior', 'prior', 'results', 'results']);
  assert.match(out.servantError, /الكاهن وحده/);
  assert.equal(out.requestStatus, 'pending');
  assert.equal(out.status, 'متخرج');
  assert.equal(out.graduateBooks.length, 4);
  assert.deepEqual(Array.from(out.keptPrior), ['الكتاب الأول', 'الكتاب الثاني']);
  assert.equal(out.entryYear, 'السنة الثانية');
  assert.equal(out.requestClosed, 'approved');
});

test('the academic file prints the prior books as one line without details', () => {
  const ctx = createContext();
  const line = run(ctx, `(() => Helpers.priorBooksLine({
    priorApprovedBooks: Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'A' }, { data: { name: 'الخادم ماجد' } }, '2026-12-17T10:00:00.000Z')
  }))()`);
  assert.equal(line, 'الكتاب الأول والثاني — معتمد سابقاً، دون تفاصيل');
  const cycleB = run(ctx, `(() => Helpers.priorBooksLine({
    priorApprovedBooks: Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'B' }, { data: { name: 'الخادم ماجد' } }, '2026-12-17T10:00:00.000Z')
  }))()`);
  assert.equal(cycleB, 'الكتاب الثالث والرابع — معتمد سابقاً، دون تفاصيل');
});

test('details that arrive later join the same record without changing its state', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const student = { id: 'S5', name: 'مينا', bookCycle: 'A', entryYear: 'السنة الثانية', status: 'نشط',
      priorApprovedBooks: Helpers.priorBooksForEntry({ entryYear: 'السنة الثانية', bookCycle: 'A' }, { data: { name: 'الخادم ماجد' } }, '2026-12-17T10:00:00.000Z') };
    AppData.students.push(student);
    const priest = { type: 'admin', role: 'priest', data: { uid: 'u1', name: 'أبونا ميخائيل', role: 'priest' } };
    const row = Graduates.attachPriorDetails('S5', 'الكتاب الأول', { subjects: [{ name: 'النحو', grade: 70 }] }, priest);
    const result = Graduates.bookResult(student, 'الكتاب الأول');
    return {
      state: row.state,
      source: result.source,
      passed: result.passed,
      details: row.details.subjects.length,
      terms: Array.isArray(student.academicTerms) ? student.academicTerms.length : 0,
      line: Helpers.priorBooksLine(student)
    };
  })()`);
  assert.equal(out.state, 'معتمدة سابقاً');
  assert.equal(out.source, 'prior');
  assert.equal(out.passed, true);
  assert.equal(out.details, 1);
  assert.equal(out.terms, 0, 'التفاصيل لا تُنشئ سجل ترم');
  assert.equal(out.line, 'الكتاب الثاني — معتمد سابقاً، دون تفاصيل', 'الكتاب الذي وصلت تفاصيله يخرج من سطر «دون تفاصيل»');
});
