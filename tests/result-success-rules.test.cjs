/* نجاح المادة والترم على قواعد الخدمة وحدها:
   درجة المادة = درجة الامتحان من ١٠٠، ولا يوجد مجموع موزون للمادة
   (حضور ٢٠ / تقييمات ٣٠ / امتحان ٥٠) في الشاشة ولا في السجل المعتمد
   ولا في التقرير المطبوع، ولا حد «نجاح ترم» مستقل في الإعدادات.
   كل السجلات هنا تركيبية للاختبار فقط. */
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
  evaluations: [{ studentId: 'TEST-1', courseworkType: 'bibleCompetition', score: 10, maxScore: 20, termId: 'term-1' }],
  visitationNotes: [],
  settings: {
    centerName: 'بيانات اختبار فقط', activeTermId: 'term-1', totalWeeks: 26,
    termCatalog: [{ id: 'term-1', studyBook: 'الكتاب الأول', startDate: '2027-01-05', endDate: '2027-06-30' }],
    successPolicy: {}
  }
};
const State = { currentUser: { type: 'admin', role: 'service_manager' }, activeTab: {} };
`;

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, showToast() {}, showLoading() {}, hideLoading() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  [
    'public/js/core/constants.js',
    'public/js/core/system-config.js',
    'public/js/utils/helpers.js',
    'public/js/engines/attendance.engine.js',
    'public/js/engines/coursework.engine.js',
    'public/js/engines/ranking.engine.js',
    'public/js/engines/grading.engine.js',
    'public/js/engines/result.engine.js',
    'public/js/modules/term-performance.js'
  ].forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(fixture, sandbox);
  return sandbox;
}

test('the subject grade is the exam grade alone, with no weighted total on the row', () => {
  const ctx = createContext();
  const row = vm.runInContext(`ResultEngine.evaluate(students[0], 'term-1').rows[0]`, ctx);
  assert.equal(row.grade, 85);
  assert.equal(row.examPercent, 85);
  assert.equal(row.total, undefined, 'no weighted total on the subject row');
  assert.equal(row.weights, undefined, 'no 20/30/50 weights on the subject row');
  assert.equal(row.attendanceScore, undefined);
  assert.equal(row.evaluationScore, undefined);
  assert.equal(row.examScore, undefined);
});

test('the approved record keeps the exam grade and drops the weighted split', () => {
  const ctx = createContext();
  const record = vm.runInContext(`ResultEngine.buildRecord(ResultEngine.evaluate(students[0], 'term-1'), 'approved', { name: 'اختبار' })`, ctx);
  const saved = record.subjects[0];
  assert.equal(saved.examPercent, 85);
  assert.equal(saved.grade, 85);
  assert.equal(saved.total, undefined);
  assert.equal(saved.weights, undefined);
  assert.equal(saved.attendance, undefined);
  assert.equal(saved.evaluations, undefined);
  const examRow = record.sections.exams.subjects[0];
  assert.equal(examRow.examPercent, 85);
  assert.equal(examRow.attendanceScore, undefined);
  assert.equal(examRow.evaluationScore, undefined);
});

test('the pass line stays 50 of 100 on the exam grade, and below it the subject is carried', () => {
  const ctx = createContext();
  assert.equal(vm.runInContext(`ResultEngine.evaluate(students[0], 'term-1').rows[0].status`, ctx), 'passed');
  vm.runInContext(`AppData.exams[0].score = 50`, ctx);
  assert.equal(vm.runInContext(`ResultEngine.evaluate(students[0], 'term-1').rows[0].status`, ctx), 'passed');
  vm.runInContext(`AppData.exams[0].score = 49.9`, ctx);
  assert.equal(vm.runInContext(`ResultEngine.evaluate(students[0], 'term-1').rows[0].status`, ctx), 'failed');
});

test('the printed limits name the two gates and the subject pass line, and no term pass', () => {
  const ctx = createContext();
  const limits = vm.runInContext(`ResultEngine.limitsSummary({ limits: ResultEngine.limits('term-1') })`, ctx);
  assert.match(limits, /دخول الامتحان/);
  assert.match(limits, /أهلية الخدمة/);
  assert.match(limits, /نجاح المادة/);
  assert.doesNotMatch(limits, /نجاح الترم/);
  const summary = vm.runInContext(`ResultEngine.policySummary({ successPolicy: { minExamEntryPercent: 65, spiritualRequired: 65, courseworkRequired: 55, minSubjectPass: 50 }, spiritualPolicy: { recordDays: 19 } })`, ctx);
  assert.match(summary, /الحضور 65%/);
  assert.doesNotMatch(summary, /نجاح الترم/);
});

test('the settings carry no term pass percentage and the subject basis is the exam', () => {
  const ctx = createContext();
  assert.equal(vm.runInContext(`Object.prototype.hasOwnProperty.call(SYSTEM_CONFIG_DEFAULTS.successPolicy, 'minTermPass')`, ctx), false);
  assert.equal(vm.runInContext(`Object.prototype.hasOwnProperty.call(SystemConfig.successPolicy(), 'minTermPass')`, ctx), false);
  assert.equal(vm.runInContext(`SystemConfig.inspectSettingEntries().some(item => String(item.key).includes('minTermPass'))`, ctx), false);
  assert.equal(vm.runInContext(`SystemConfig.successPolicy().subjectGradeBasis`, ctx), 'exam');
});

test('a term pass value left in an old settings document does not make a saved result stale', () => {
  const ctx = createContext();
  const stale = vm.runInContext(`(() => {
    const record = ResultEngine.buildRecord(ResultEngine.evaluate(students[0], 'term-1'), 'under_review', { name: 'اختبار' });
    const probe = { ...students[0], academicTerms: [record] };
    record.policyUsed = { ...record.policyUsed, successPolicy: { ...record.policyUsed.successPolicy, minTermPass: 60 } };
    return ResultEngine.policyChanged(record, ResultEngine.evaluate(probe, 'term-1'));
  })()`, ctx);
  assert.equal(stale, false);
});

test('a score fraction stays one unit and never splits between its two numbers', () => {
  const ctx = createContext();
  const markup = vm.runInContext(`Helpers.fraction(17.5, 20, { strong: true })`, ctx);
  assert.match(markup, /white-space:nowrap/);
  assert.match(markup, /<strong>17.5<\/strong> \/ 20/);
  assert.match(vm.runInContext(`Helpers.fraction(null, 100)`, ctx), /— \/ 100/);

  /* بند الدرجة في جدول أعمال السنة داخل شاشة نتيجة الترم */
  vm.runInContext(`AppData.evaluations = [{ studentId: 'TEST-1', courseworkType: 'coptic', score: 17.5, maxScore: 20, termId: 'term-1' }];
    State.currentUser = { type: 'admin', role: 'service_manager', data: { name: 'اختبار' } };`, ctx);
  const card = vm.runInContext(`renderTermResultCard(AppData.students[0], 'term-1')`, ctx);
  assert.match(card, /<span class="fraction"[^>]*><strong>17.5<\/strong> \/ 20<\/span>/);
  const withoutFractions = card.replace(/<span class="fraction"[^>]*>[\s\S]*?<\/span>/g, '');
  assert.equal(withoutFractions.includes('17.5 / 20'), false, 'the fraction must not appear outside a no-break span');
});
