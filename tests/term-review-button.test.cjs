/* زر «مراجعة» المستقل للأب الكاهن: يرفع النتيجة من NOT_REVIEWED إلى
   PENDING_APPROVAL، وزر الاعتماد النهائي لا يظهر قبل إتمام المراجعة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

const fixture = `
const students = [{ id: 'TEST-1', name: 'دارس تجريبي', batchYear: '2030', studyBook: 'الكتاب الأول', status: 'نشط' }];
const AppData = {
  students,
  subjects: [{ value: 'subject1', label: 'المادة التجريبية', icon: '📚', books: ['الكتاب الأول'] }],
  exams: [{ id: 'e1', studentId: 'TEST-1', subject: 'subject1', score: 85, termId: 'term-1', maxScore: 100, examType: 'final' }],
  attendance: [{ studentId: 'TEST-1', week: 1, lecture: 1, status: 'present', questionsScore: 25, termId: 'term-1', type: 'attendance' }],
  evaluations: [],
  visitationNotes: [],
  settings: {
    centerName: 'بيانات اختبار فقط', activeTermId: 'term-1', totalWeeks: 26,
    termCatalog: [{ id: 'term-1', studyBook: 'الكتاب الأول', startDate: '2027-01-05', endDate: '2027-06-30' }],
    successPolicy: {}
  }
};
const State = {
  currentUser: { type: 'admin', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest', roleLabel: 'الأب الكاهن' } },
  activeTab: {}
};
`;

function createContext() {
  const modals = [];
  const toasts = [];
  const mirrorWrites = [];
  const sandbox = {
    console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise, RegExp, isNaN, parseFloat, parseInt,
    document: {
      getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
      body: { appendChild() {}, classList: { add() {}, remove() {} } },
      createElement: () => ({ style: {}, dataset: {}, appendChild() {}, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {} } }),
      addEventListener() {}
    },
    showToast(message, type) { toasts.push({ message, type }); },
    showLoading() {},
    hideLoading() {},
    renderApp() {},
    showModal(html) { modals.push(html); },
    closeModal() {},
    helpLink() { return ''; },
    DB: {
      updateStudent: () => Promise.resolve(),
      setTermResultStatus: (studentId, termId, status, state) => {
        mirrorWrites.push({ studentId, termId, status, state });
        return Promise.resolve();
      },
      addLog: () => Promise.resolve()
    },
    ChangeRecord: { write: () => Promise.resolve({ id: 'chg' }) },
    AuditEntry: { build: payload => payload, append: () => Promise.resolve({ id: 'audit' }) }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  [
    'public/js/core/constants.js',
    'public/js/core/system-config.js',
    'public/js/utils/arabic-count.js',
    'public/js/utils/helpers.js',
    'public/js/ui/components.js',
    'public/js/engines/attendance.engine.js',
    'public/js/engines/coursework.engine.js',
    'public/js/engines/ranking.engine.js',
    'public/js/engines/grading.engine.js',
    'public/js/engines/result.engine.js',
    'public/js/modules/term-performance.js',
    'public/js/content/help-content.js',
    'public/js/ui/help-center.js'
  ].forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.showModal = html => modals.push(html);
  sandbox.closeModal = () => {};
  sandbox.showToast = (message, type) => toasts.push({ message, type });
  sandbox.showLoading = () => {};
  sandbox.hideLoading = () => {};
  sandbox.renderApp = () => {};
  sandbox.helpLink = () => '';
  sandbox.setTableSearch = () => {};
  sandbox.openStudentFile = () => {};
  sandbox.AppShell = {
    renderEmptyState: options => `<div class="empty-state">${(options && options.title) || ''}</div>`
  };
  vm.runInContext(`${fixture}
    SystemConfig.ensureTermSnapshot = () => Promise.resolve({ captured: false });
    const record = ResultEngine.buildRecord(
      ResultEngine.evaluate(students[0], 'term-1'),
      'under_review',
      { uid: 'amin-1', name: 'أمين الخدمة', role: 'service_manager', roleLabel: 'أمين الخدمة' }
    );
    students[0].academicTerms = [record];
  `, sandbox);
  return { sandbox, modals, toasts, mirrorWrites };
}

test('before review the priest sees only the standalone «مراجعة» button, never final approval', () => {
  const { sandbox } = createContext();
  const card = vm.runInContext(`renderTermResultCard(AppData.students[0], 'term-1')`, sandbox);
  assert.match(card, /onclick="reviewStudentTermResult\('TEST-1',[^)]*term-1[^)]*\)"/, 'زر المراجعة المستقل ظاهر للأب الكاهن');
  assert.match(card, /🔎 مراجعة/);
  assert.doesNotMatch(card, /approveStudentTermResult\(/, 'زر الاعتماد لا يظهر قبل المراجعة');
  assert.doesNotMatch(card, /✅ الاعتماد النهائي/, 'نص الاعتماد النهائي لا يظهر قبل المراجعة');
});

test('reviewing moves NOT_REVIEWED to PENDING_APPROVAL, then the final approval button appears', async () => {
  const { sandbox, modals, mirrorWrites } = createContext();

  vm.runInContext(`reviewStudentTermResult('TEST-1', 'term-1')`, sandbox);
  assert.equal(modals.length, 1, 'نافذة تأكيد المراجعة ظهرت');
  assert.match(modals[0], /PENDING_APPROVAL/);
  assert.match(modals[0], /confirmReviewStudentTermResult\(\)/);
  const beforeConfirm = vm.runInContext(`AppData.students[0].academicTerms[0]`, sandbox);
  assert.equal(beforeConfirm.resultStatus, 'under_review', 'المراجعة لا تُنفَّذ قبل التأكيد');
  assert.equal(beforeConfirm.resultState, 'NOT_REVIEWED');

  await vm.runInContext(`confirmReviewStudentTermResult()`, sandbox);
  const reviewed = vm.runInContext(`AppData.students[0].academicTerms[0]`, sandbox);
  assert.equal(reviewed.resultStatus, 'pending_approval');
  assert.equal(reviewed.resultState, 'PENDING_APPROVAL');
  assert.equal(reviewed.awaitingFinalApproval, true);
  assert.ok(!reviewed.approvedAt, 'المراجعة وحدها لا تعتمد النتيجة نهائيًا');
  assert.equal(mirrorWrites.at(-1).status, 'pending_approval');
  assert.equal(mirrorWrites.at(-1).state, 'PENDING_APPROVAL');

  const after = vm.runInContext(`renderTermResultCard(AppData.students[0], 'term-1')`, sandbox);
  assert.doesNotMatch(after, /reviewStudentTermResult\(/, 'لا تعود المراجعة مطلوبة بعد رفع النتيجة');
  assert.match(after, /approveStudentTermResult\(/, 'زر الاعتماد النهائي يظهر بعد المراجعة فقط');
  assert.match(after, /✅ الاعتماد النهائي/);
});

test('only the father priest sees the review action, and the roster row offers «مراجعة» without «اعتماد» before review', () => {
  const { sandbox } = createContext();
  const source = read('public/js/modules/term-performance.js');
  assert.ok(source.includes("rowCanReview ? UI.iconAction({ name: 'review', label: 'مراجعة'"), 'زر مراجعة في صف الدفعة');
  assert.ok(source.includes("rowsAreFinal && rowSaved.resultStatus && rowSaved.resultStatus !== 'not_created' && rowSaved.resultStatus !== 'approved' && rowState === 'NOT_REVIEWED'"), 'المراجعة للأب الكاهن وعلى NOT_REVIEWED فقط');

  const cardFor = role => {
    const ctx = createContext();
    vm.runInContext(`State.currentUser = { type: 'admin', data: { uid: 'x', name: 'مستخدم', role: ${JSON.stringify(role)}, roleLabel: ${JSON.stringify(role)} } };`, ctx.sandbox);
    return vm.runInContext(`renderTermResultCard(AppData.students[0], 'term-1')`, ctx.sandbox);
  };
  const priest = cardFor('priest');
  const amin = cardFor('service_manager');
  assert.match(priest, /reviewStudentTermResult\(/);
  assert.doesNotMatch(priest, /approveStudentTermResult\(/, 'المراجعة بديل لا يُعرض معها الاعتماد قبل المراجعة');
  assert.doesNotMatch(amin, /reviewStudentTermResult\(/, 'المراجعة ليست للأمين');
  assert.match(amin, /✅ اعتماد مبدئي \(يُرفع للأب\)/);
  assert.doesNotMatch(amin, /✅ الاعتماد النهائي/);
});

function rowOf(html, studentId) {
  const rows = html.match(/<tr><td><strong>[\s\S]*?<\/tr>/g) || [];
  return rows.find(row => row.includes(studentId)) || '';
}

test('the rendered roster row shows «مراجعة» and hides «اعتماد» for the priest before review, then swaps after it', async () => {
  const { sandbox } = createContext();
  const render = () => vm.runInContext(`renderTermPerformanceOverview(AppData.students, AppData.students)`, sandbox);

  const beforeRow = rowOf(render(), 'TEST-1');
  assert.ok(beforeRow.includes('TEST-1'), 'صف الدارس مرسوم فعليًا في جدول الدفعة');
  assert.match(beforeRow, /onclick="reviewStudentTermResult\('TEST-1'/, 'زر «مراجعة» الفعلي في الصف');
  assert.match(beforeRow, /title="مراجعة"/, 'عنوان الزر «مراجعة»');
  assert.doesNotMatch(beforeRow, /approveStudentTermResult\('TEST-1'/, 'لا زر اعتماد فعلي في الصف قبل المراجعة');
  assert.doesNotMatch(beforeRow, /title="اعتماد نتيجة الدارس"/, 'لا عنوان اعتماد في الصف قبل المراجعة');

  vm.runInContext(`reviewStudentTermResult('TEST-1', 'term-1')`, sandbox);
  await vm.runInContext(`confirmReviewStudentTermResult()`, sandbox);

  const afterRow = rowOf(render(), 'TEST-1');
  assert.match(afterRow, /onclick="approveStudentTermResult\('TEST-1'/, 'زر الاعتماد الفعلي ظهر بعد المراجعة');
  assert.match(afterRow, /title="اعتماد نتيجة الدارس"/);
  assert.doesNotMatch(afterRow, /reviewStudentTermResult\('TEST-1'/, 'زر المراجعة اختفى بعد رفع النتيجة');
});

test('the priest cannot bypass review by calling the approval handlers directly on NOT_REVIEWED', async () => {
  const { sandbox, modals, toasts } = createContext();
  vm.runInContext(`
    globalThis.__markApprovedCalls = 0;
    ResultEngine.markApproved = function () { globalThis.__markApprovedCalls += 1; return Promise.resolve({}); };
  `, sandbox);

  vm.runInContext(`approveStudentTermResult('TEST-1', 'term-1')`, sandbox);
  assert.equal(modals.length, 0, 'الدالة المباشرة لا تفتح نافذة اعتماد على NOT_REVIEWED');
  assert.equal(vm.runInContext('__markApprovedCalls', sandbox), 0, 'لا تصل إلى محرك الاعتماد');
  assert.match(toasts.at(-1).message, /مراجعة/, 'الرسالة تطلب المراجعة أولًا');
  assert.equal(vm.runInContext(`AppData.students[0].academicTerms[0].resultStatus`, sandbox), 'under_review');

  vm.runInContext(`State.approvalDraft = { studentId: 'TEST-1', termId: 'term-1', carried: [] };`, sandbox);
  await vm.runInContext(`confirmApproveTermResult()`, sandbox);
  assert.equal(modals.length, 0, 'تأكيد الاعتماد المباشر محجوب كذلك');
  assert.equal(vm.runInContext('__markApprovedCalls', sandbox), 0, 'لا اعتماد نهائي عبر مسودة ملفقة');
  assert.match(toasts.at(-1).message, /مراجعة|غير مراجعة/);
  assert.equal(vm.runInContext(`AppData.students[0].academicTerms[0].resultStatus`, sandbox), 'under_review');
  assert.ok(!vm.runInContext(`AppData.students[0].academicTerms[0].approvedAt`, sandbox), 'لا ختم اعتماد');
});

test('returned and rejected results offer no review or approval branch until recompute', () => {
  const cases = [
    { status: 'correction_requested', state: 'RETURNED', card: /بها طلب تصحيح/, overview: /بها طلب تصحيح/ },
    { status: 'rejected', state: 'REJECTED', card: /مرفوضة/, overview: /❌ مرفوضة/ }
  ];
  cases.forEach(({ status, state, card: cardLabel, overview: overviewLabel }) => {
    const { sandbox, modals, toasts } = createContext();
    vm.runInContext(`
      globalThis.__rec = AppData.students[0].academicTerms[0];
      __rec.resultStatus = ${JSON.stringify(status)};
      __rec.resultState = ${JSON.stringify(state)};
      globalThis.__markApprovedCalls = 0;
      ResultEngine.markApproved = function () { globalThis.__markApprovedCalls += 1; return Promise.resolve({}); };
    `, sandbox);
    const card = vm.runInContext(`renderTermResultCard(AppData.students[0], 'term-1')`, sandbox);
    assert.doesNotMatch(card, /reviewStudentTermResult\(/, `${state}: لا زر مراجعة`);
    assert.doesNotMatch(card, /approveStudentTermResult\(/, `${state}: لا زر اعتماد`);
    assert.match(card, /computeStudentTermResult\(/, `${state}: يبقى مسار إعادة الاحتساب`);
    assert.match(card, cardLabel, `${state}: الشارة تعرض الحالة الصحيحة`);

    const overview = vm.runInContext(`renderTermPerformanceOverview(AppData.students, AppData.students)`, sandbox);
    const row = rowOf(overview, 'TEST-1');
    assert.doesNotMatch(row, /reviewStudentTermResult\(/, `${state}: صف الدفعة بلا مراجعة`);
    assert.doesNotMatch(row, /approveStudentTermResult\(/, `${state}: صف الدفعة بلا اعتماد`);
    assert.match(overview, overviewLabel, `${state}: الموقف النهائي في الدفعة يطابق الحالة`);

    vm.runInContext(`approveStudentTermResult('TEST-1', 'term-1')`, sandbox);
    assert.equal(modals.length, 0, `${state}: لا تُفتح نافذة اعتماد`);
    assert.equal(vm.runInContext('__markApprovedCalls', sandbox), 0, `${state}: لا يُستدعى الاعتماد`);
    assert.match(toasts.at(-1).message, /أعد احتسابها قبل الاعتماد/);
  });
});
