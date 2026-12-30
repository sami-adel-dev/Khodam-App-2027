/* تبويبا «أداء الترم» و«قياس الأداء العام»: جدولان يقرآن من محرك النتيجة نفسه،
   والمعتمد يُعرض من لقطة اعتماده لا من إعادة حساب. كل السجلات هنا تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, showToast() {}, showLoading() {}, hideLoading() {} };
  sandbox.window = sandbox;
  sandbox.document = {
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ style: {}, dataset: {}, appendChild() {}, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {} } }),
    body: { appendChild() {}, classList: { add() {}, remove() {} } }, addEventListener() {}
  };
  vm.createContext(sandbox);
  [
    'public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/arabic-count.js',
    'public/js/utils/helpers.js', 'public/js/ui/components.js',
    'public/js/engines/attendance.engine.js', 'public/js/engines/coursework.engine.js',
    'public/js/engines/ranking.engine.js', 'public/js/engines/grading.engine.js',
    'public/js/engines/result.engine.js', 'public/js/modules/term-performance.js',
    'public/js/content/help-content.js', 'public/js/ui/help-center.js'
  ].forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    showToast = function(){}; showLoading = function(){}; hideLoading = function(){};
    setTableSearch = function(){}; openStudentFile = function(){}; renderApp = function(){};
    AppShell = { renderEmptyState: function (options) { return '<div class="empty-state">' + ((options && options.title) || '') + '</div>'; } };
  `, sandbox);
  vm.runInContext(`
    const TERM = 'term-1';
    const months = ['2026-01','2026-02','2026-03','2026-04','2026-05','2026-06'];
    const visitationNotes = [];
    const attendance = [];
    const evaluations = [];
    const exams = [];
    const mark = (studentId, month) => visitationNotes.push({ id: 'mark-' + studentId + month, studentId, type: 'spiritualMonthMark', termId: TERM, month, status: 'submitted' });
    const spiritual = (studentId, withMonths = months) => withMonths.forEach(month => {
      mark(studentId, month);
      for (let day = 1; day <= 20; day++) {
        visitationNotes.push({ id: 'n' + studentId + month + day, studentId, type: 'spiritualDaily', termId: TERM, noteDate: month + '-' + String(day).padStart(2, '0'), items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true } });
      }
      [1, 8, 15, 22].forEach((day, i) => {
        visitationNotes.push({ id: 'c' + studentId + month + i, studentId, type: 'spiritualDaily', termId: TERM, noteDate: month + '-' + String(day).padStart(2, '0'), items: { confession: true } });
        visitationNotes.push({ id: 'm' + studentId + month + i, studentId, type: 'spiritualDaily', termId: TERM, noteDate: month + '-' + String(day).padStart(2, '0'), items: { communion: true } });
      });
    });
    const body = (studentId, absentWeeks = []) => {
      for (let week = 1; week <= 20; week++) [1, 2].forEach(lecture => {
        if (absentWeeks.includes(week)) return;
        attendance.push({ id: 'a' + studentId + week + lecture, studentId, week, lecture, type: 'attendance', status: 'present', questionsScore: 25, termId: TERM });
      });
      [1, 2, 3].forEach(lesson => evaluations.push({ studentId, courseworkType: 'servicePreparation', lesson, score: 9, maxScore: 10, termId: TERM }));
      evaluations.push({ studentId, courseworkType: 'bibleCompetition', score: 16, maxScore: 20, termId: TERM });
      exams.push({ id: 'e' + studentId, studentId, subject: 'subject1', score: 85, maxScore: 100, termId: TERM, examType: 'final' });
    };

    const students = [
      { id: 'S1', name: 'مينا جرجس', batchYear: '2030', studyBook: 'الكتاب الأول', status: 'نشط' },
      { id: 'S2', name: 'بيتر سمير', batchYear: '2030', studyBook: 'الكتاب الأول', status: 'نشط',
        /* ترم معتمد: الأرقام المحفوظة هي المعروضة، لا إعادة الحساب الحية */
        academicTerms: [{
          termId: TERM, resultStatus: 'approved', verdictLabel: 'مستوفٍ لشروط الامتحان والخدمة', reasons: [],
          sections: { attendance: { percent: 91, actualPercent: 88 }, spiritual: { overall: 95 }, yearWork: { percent: 88 } },
          gates: { examEntry: true, service: true }
        }] }
    ];
    spiritual('S1'); body('S1');
    spiritual('S2'); body('S2', [3, 4, 5, 6, 7, 8, 9, 10, 11]);

    globalThis.AppData = {
      students,
      subjects: [{ value: 'subject1', label: 'عقيدة', icon: '✝️', books: ['الكتاب الأول'] }],
      exams, attendance, evaluations, visitationNotes,
      settings: {
        activeTermId: TERM, totalWeeks: 26, totalEvaluations: 10,
        termCatalog: [{ id: TERM, studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', academicYear: '2025 / 2026', startDate: '2026-01-05', endDate: '2026-06-30' }],
        successPolicy: {}, spiritualPolicy: {}, delayPolicy: {}, subjects: [],
        courseworkLessonPolicy: { 'term-1': { occurrences: 4, lessonMax: 10 } }
      }
    };
    globalThis.State = { currentUser: { type: 'admin', role: 'priest', data: { uid: 'u-p', name: 'الأب الكاهن', role: 'priest' } }, activeTab: {} };
    globalThis.DB = { getOwnPublishedRank: async () => null };
  `, sandbox);
  return sandbox;
}

const standing = ctx => vm.runInContext('renderTermStandingTable(AppData.students, AppData.students)', ctx);
const overview = ctx => vm.runInContext('renderTermPerformanceOverview(AppData.students, AppData.students)', ctx);

test('both performance tables label the attendance column نسبة نقاط الحضور', () => {
  const ctx = createContext();
  assert.match(standing(ctx), /<th>نسبة نقاط الحضور<\/th>/);
  assert.match(overview(ctx), /<th>نسبة نقاط الحضور<\/th>/);
  assert.doesNotMatch(overview(ctx), /<th>نقاط الحضور<\/th>/, 'العمود لا يُسمى «نقاط الحضور» بل «نسبة نقاط الحضور»');
});

test('the term table answers the term question: verdict, its reason, final status and a provisional rank', () => {
  const html = standing(createContext());
  /* الأعمدة الأحد عشر التي طلبها الخطة، بترتيبها */
  const headers = [...html.matchAll(/<th>([^<]*)<\/th>/g)].map(match => match[1]);
  assert.deepEqual(headers, [
    'الدارس', 'الدفعة', 'نسبة نقاط الحضور', 'أعمال السنة', 'النوتة الروحية',
    'دخول الامتحان', 'أهلية الخدمة', 'الموقف العام', 'سبب الموقف', 'الموقف النهائي', 'الترتيب', 'إجراءات'
  ]);
  /* الدارس غير المؤهل: السبب مذكور برقمه، والموقف العام من المحرك */
  assert.match(html, /غير مؤهل لدخول الامتحان/);
  /* السبب يذكر البند المانع ورقمه من المحرك نفسه */
  assert.match(html, /أقل من شرط (دخول الامتحان|أهلية الخدمة)/);
  /* الترتيب مبدئي قبل الاعتماد، لا مركز رسمي */
  assert.match(html, /مبدئي قبل الاعتماد/);
  assert.match(html, /مستوفٍ للشروط — لا مانع/);
});

test('an approved term is shown from its own snapshot, not from a fresh calculation', () => {
  const html = standing(createContext());
  const rows = html.split('<tr>').filter(row => row.includes('بيتر سمير'));
  assert.equal(rows.length, 1);
  /* الأرقام المحفوظة وقت الاعتماد */
  assert.match(rows[0], /91%/);
  assert.match(rows[0], /88%/);
  assert.match(rows[0], /95%/);
  /* ولم تُعرض نسبة الحضور الحية 42.3% للدارس المعتمد */
  assert.doesNotMatch(rows[0], /42\.3%/);
  assert.match(rows[0], /مستوفٍ لشروط الامتحان والخدمة/);
  assert.doesNotMatch(rows[0], /حالي/, 'المعتمد لا يُوسم «حالي»');
});

test('the general-measurement table keeps its detail columns and adds the verdict and its reason', () => {
  const html = overview(createContext());
  for (const header of ['الحضور الفعلي', 'نسبة نقاط الحضور', 'تأخير', 'النوتة الروحية', 'أعمال السنة', 'متوسط الامتحانات', 'دخول الامتحان / الخدمة', 'الموقف العام', 'سبب الموقف', 'الموقف النهائي']) {
    assert.ok(html.includes(`<th>${header}</th>`), `عمود مفقود: ${header}`);
  }
  assert.match(html, /قياس الأداء العام/);
  /* الحكم يصل بلونه: لا خلفية undefined في الشارة */
  assert.doesNotMatch(html, /undefined/);
});

test('both tabs are reachable in every admin dashboard', () => {
  const dashboards = ['admin-dashboard', 'servant-dashboard', 'service-manager-dashboard', 'priest-dashboard'];
  dashboards.forEach(name => {
    const source = read(`public/js/ui/${name}.js`);
    assert.ok(source.includes("key: 'term_standing'"), `${name}: تبويب أداء الترم مفقود`);
    assert.ok(source.includes("label: 'أداء الترم'"), `${name}: اسم تبويب أداء الترم مفقود`);
    assert.ok(source.includes("label: 'قياس الأداء العام'"), `${name}: اسم تبويب قياس الأداء العام مفقود`);
  });
  /* التوجيه: أداء الترم يذهب إلى الجدول الجديد، وقياس الأداء العام إلى الشاشة الموجودة */
  assert.match(read('public/js/ui/admin-dashboard.js'), /case 'term_standing': return renderTermStandingTable\(/);
  assert.match(read('public/js/ui/servant-dashboard.js'), /case 'term_standing': return renderTermStandingTable\(/);
  assert.match(read('public/js/ui/priest-dashboard.js'), /case 'students_group': return typeof renderAdminGroupBody === 'function'/);
  /* الشاشتان تعرضان لكل دارس زر فتح ملفه */
  assert.match(standing(createContext()), /openStudentFile\('S1','performance'\)/);
});

test('the father priest reaches both tabs from the students tab he actually lands on, and the coursework tab has one name everywhere', () => {
  const priest = read('public/js/ui/priest-dashboard.js');
  /* التبويبان داخل تبويبات «الدارسون الحاليون» نفسها، لا في تبويب رقابة منفصل */
  const studentsTab = priest.slice(priest.indexOf("key: 'active_students'"), priest.indexOf("key: 'performance_oversight'"));
  assert.ok(studentsTab.includes("key: 'term_standing'"), 'أداء الترم داخل تبويبات الدارسين الحاليين للأب الكاهن');
  assert.ok(studentsTab.includes("key: 'term_performance'"), 'قياس الأداء العام داخل تبويبات الدارسين الحاليين للأب الكاهن');
  assert.ok(studentsTab.indexOf("key: 'exams'") < studentsTab.indexOf("key: 'term_standing'"), 'الترتيب: بعد الامتحانات');
  /* اسم واحد لتبويب أعمال السنة في كل اللوحات */
  ['admin-dashboard', 'servant-dashboard', 'service-manager-dashboard', 'priest-dashboard', 'navigation'].forEach(name => {
    const source = read(`public/js/ui/${name}.js`);
    assert.ok(!source.includes('متابعة التقييمات'), `${name}: ما زال فيه «متابعة التقييمات»`);
    assert.ok(source.includes("label: 'أعمال السنة'"), `${name}: اسم التبويب «أعمال السنة» مفقود`);
  });
});
