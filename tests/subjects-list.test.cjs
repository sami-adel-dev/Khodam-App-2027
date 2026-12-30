/* المواد: مصدر واحد لكل مكان يختار مادة، والاسم يُعدَّل بلا تغيير القيمة،
   والسحب يُخرج المادة من الاختيار ويُبقي السجلات القديمة مقروءة باسمها. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function bootHelpers({ subjects = [], exams = [], evaluations = [], examSchedules = [], studyBook = 'all' } = {}) {
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData: { subjects, exams, evaluations, examSchedules, settings: {} },
    State: { studyBookFilter: studyBook },
    SystemConfig: { trainingYears: () => [], classLetters: () => [], books: () => ['الكتاب الأول', 'الكتاب الثاني'] }
  });
  const source = read('public/js/utils/helpers.js');
  const start = source.indexOf('const Helpers = {');
  const end = source.indexOf('getClassGroups()');
  // نحمّل الكائن كاملاً في السياق لقراءة دوال المواد كما هي
  vm.runInContext(`${source}\n;globalThis.__helpers = Helpers;`, context);
  return { Helpers: context.__helpers };
}

const subject = (overrides = {}) => ({ id: 'bible', value: 'bible', label: 'الكتاب المقدس', icon: '📖', books: ['الكتاب الأول'], countInTotal: true, competition: true, ...overrides });

test('the pickers read one list, and a retired subject leaves the pickers only', () => {
  const { Helpers } = bootHelpers({ subjects: [subject(), subject({ id: 'coptic', value: 'coptic', label: 'القبطية', retired: true })] });
  assert.deepEqual(Helpers.getSubjects().map(s => s.value), ['bible'], 'المسحوبة لا تُعرض للاختيار');
  assert.equal(Helpers.getSubjectsAll().length, 2, 'لكنها تبقى في القائمة');
  assert.ok(Helpers.getSubjectLabel('coptic').includes('القبطية'), 'الاسم يظهر ولو كانت مسحوبة');
});

test('an old record keeps its stored label when the subject is gone from the list entirely', () => {
  const { Helpers } = bootHelpers({ subjects: [subject()] });
  assert.equal(Helpers.getSubjectLabel('removed-subject', 'مادة قديمة'), 'مادة قديمة', 'الاسم المحفوظ على السجل هو المرجع');
  assert.equal(Helpers.getSubjectLabel('removed-subject'), 'removed-subject', 'وبلا اسم محفوظ لا يظهر شرطة');
});

test('usage is detected across exams, evaluations and published schedules', () => {
  const { Helpers } = bootHelpers({
    subjects: [subject()],
    exams: [{ id: 'e1', subject: 'bible' }],
    examSchedules: [{ id: 's1', rows: [{ subject: 'coptic' }], resits: [] }]
  });
  assert.equal(Helpers.subjectInUse('bible'), true, 'درجة امتحان تستخدمها');
  assert.equal(Helpers.subjectInUse('coptic'), true, 'جدول امتحانات يستخدمها');
  assert.equal(Helpers.subjectInUse('ritual-theology'), false);
});

test('the exam schedule builder picks from the list, never free text', () => {
  const ui = read('public/js/modules/exam-schedule.js');
  assert.ok(ui.includes('subjectOptions('), 'قائمة مواد للاختيار');
  assert.ok(ui.includes('Helpers.getSubjectsAll'), 'من نفس مصدر المواد');
  assert.ok(!/id="\$\{prefix\}Subject\$\{index\}" value=/.test(ui), 'لم يعد حقل نص حر');
  assert.ok(ui.includes('subjectLabel'), 'الاسم يُحفظ مع الصف');
});

test('the subjects list lives in the dropdown-lists screen and writes the same array the grades read', () => {
  const admin = read('public/js/modules/admin.js');
  assert.ok(admin.includes('subjectListCard()'), 'بطاقة المواد في شاشة القوائم المنسدلة');
  assert.ok(admin.includes('AppData.subjects'), 'تقرأ نفس القائمة التي تقرأها درجات الامتحانات');
  assert.ok(admin.includes('function deleteSubject('), 'الحذف من البطاقة حذف فعلي');
  assert.ok(admin.includes('list.filter(item => String(item.value) !== String(value))'), 'تُزال المادة من القائمة');
  const grades = read('public/js/ui/admin-dashboard.js');
  assert.ok(grades.includes('Helpers.getSubjects()'), 'درجات الامتحانات تقرأ نفس المصدر');
  assert.ok(grades.includes('data-value='), 'المحرر يحفظ القيمة الثابتة للمادة');
  assert.ok(!grades.includes('addCurriculumSubject'), 'المنهج لم يعد يضيف مواد');
  assert.ok(grades.includes('العضوية تُدار من القوائم المنسدلة'), 'المنهج يقول أين تُدار العضوية');
  const adminModule = read('public/js/modules/admin.js');
  assert.ok(adminModule.includes('const byValue = new Map(patches'), 'حفظ المنهج يدمج ولا يستبدل القائمة');
});

test('renaming keeps the stored value so old records still resolve', () => {
  const admin = read('public/js/modules/admin.js');
  assert.ok(admin.includes('const value = existingValue ||'), 'القيمة الثابتة تُحفظ كما هي');
  assert.ok(admin.includes('row.label = label'), 'التعديل يمس الاسم وحده');
});

test('a failed write is reported as a failure, and the local view is not updated', async () => {
  const source = read('public/js/services/database.service.js');
  assert.ok(source.includes('async setSettingsConfirmed('), 'حفظ الإعدادات له مسار بتأكيد من الخادم');
  assert.ok(source.includes('waitForPendingWrites'), 'ينتظر إقرار الخادم لا إقرار الذاكرة المحلية');
  assert.ok(source.includes('getDocFromServer'), 'ويقرأ المستند من الخادم بعد الحفظ');
  assert.ok(source.includes('لم يتأكد وصول الحفظ'), 'ورسالة الفشل صريحة');
  assert.ok(source.includes('settingsUpdatedAt'), 'بصمة حفظ تُقارن مع الخادم');
  assert.ok(source.includes('بصمة الحفظ لا تطابق'), 'والحفظ الذي لم يصل يُكشف ولو بدا ناجحاً محلياً');
  const admin = read('public/js/modules/admin.js');
  const settingsSaves = admin.match(/DB\.setSettings\(/g) || [];
  assert.equal(settingsSaves.length, 0, 'لا حفظ إعدادات بلا تأكيد في شاشات الإعدادات');
  assert.ok(admin.includes("showToast(e.message || '❌ فشل"), 'الفشل يظهر برسالته لا برسالة نجاح');
  /* الحفظ يسبق تحديث الحالة المحلية: لو فشل لا يُحدَّث AppData */
  /* الحفظ يمر ببوابة واحدة: هي التي تكتب بعد تأكيد الخادم وتحدّث الحالة المحلية بعده */
  const block = admin.slice(admin.indexOf('async function saveSubjectList'), admin.indexOf('async function saveSubjectList') + 1200);
  assert.ok(block.includes('writeSettingsGated'), 'الحفظ يمر بالبوابة');
  const gate = admin.slice(admin.indexOf('async function writeSettingsGated('), admin.indexOf('function bumpSettingsVersion('));
  assert.ok(gate.indexOf('await DB.setSettingsConfirmed(stamped)') < gate.indexOf('AppData.settings = stamped'), 'التحديث المحلي بعد التأكيد فقط');
});

test('one writer owns membership: only the subjects card adds or removes', () => {
  const admin = read('public/js/modules/admin.js');
  const dashboard = read('public/js/ui/admin-dashboard.js');
  assert.ok(admin.includes('function addSubjectToList(') && admin.includes('function deleteSubject('), 'الكاتب الوحيد');
  assert.ok(!dashboard.includes('addCurriculumSubject'), 'المنهج لا يضيف');
  assert.ok(!/class="curriculum-subject-row"[\s\S]{0,600}retireSubject\(/.test(dashboard), 'المنهج لا يسحب');
  /* ولا يستبدل القائمة بما في الشاشة */
  assert.ok(admin.includes('byValue.get(String(current.value))'), 'الحفظ يدمج بالقيمة');
  assert.ok(admin.includes("return patch ? normalizeSubject({ ...current, ...patch"), 'ويبقي كل مادة قائمة');
});

test('the confirmation reads the server, never the local cache', () => {
  const db = read('public/js/services/database.service.js');
  const block = db.slice(db.indexOf('async setSettingsConfirmed('), db.indexOf('async setSettings(data)'));
  assert.ok(block.includes('getDocFromServer(ref)'), 'القراءة من الخادم صراحةً');
  assert.ok(!/\bgetDoc\(ref\)/.test(block), 'ولا قراءة من الذاكرة المحلية في مسار التأكيد');
  assert.ok(block.includes('settingsUpdatedAt') && block.includes('بصمة الحفظ لا تطابق'), 'التأكيد مقارنة بصمة');
});

test('the subjects card writes settings/main through the confirmed path and nothing re-merges a stale list', () => {
  const admin = read('public/js/modules/admin.js');
  const card = admin.slice(admin.indexOf('async function saveSubjectList'), admin.indexOf('async function addSubjectToList'));
  assert.ok(card.includes('DB.setSettingsConfirmed(nextSettings)'), 'البطاقة تحفظ بالمسار المؤكد');
  assert.ok(card.includes("const settings = { ...before, subjects:"), 'وتكتب settings.subjects في settings/main');
  assert.ok(!card.includes('setDoc(') && !card.includes('addDoc('), 'ولا تكتب مستنداً آخر');
  assert.ok(admin.includes('DB.getSettingsFromServer()'), 'حفظ المنهج يدمج على نسخة الخادم لا على الذاكرة');
  const appData = read('public/js/core/app-data.js');
  assert.ok(appData.includes('DB.listenToSettings('), 'تغيير المواد يصل الجلسات الأخرى بلا إعادة تحميل');
});

test('a retired subject survives the save: the flag is not stripped on the way to settings', () => {
  const vm = require('node:vm');
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    STUDY_BOOKS: ['الكتاب الأول', 'الكتاب الثاني'],
    SystemConfig: { books: () => ['الكتاب الأول', 'الكتاب الثاني'] }
  });
  vm.runInContext(read('public/js/engines/attendance.engine.js') + '\n;globalThis.__normalizeSubject = normalizeSubject;', context);
  const normalizeSubject = context.__normalizeSubject;
  const retired = normalizeSubject({ id: 'x', value: 'x', label: 'مادة', retired: true });
  assert.equal(retired.retired, true, 'حفظ مادة مسحوبة يجب أن يبقي علامة السحب');
  const active = normalizeSubject({ id: 'y', value: 'y', label: 'مادة أخرى' });
  assert.equal(active.retired, false, 'والمادة النشطة تبقى نشطة صراحةً');
});

test('add then retire removes the subject from the card and the exam dropdown, and old records still resolve', async () => {
  /* السلسلة كاملة على الكائنات: إضافة، ثم سحب، ثم ما تقرأه القوائم والسجلات */
  const { Helpers } = bootHelpers({ subjects: [] });
  const vm = require('node:vm');
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData: { subjects: [] },
    STUDY_BOOKS: ['الكتاب الأول'],
    SystemConfig: { books: () => ['الكتاب الأول'] }
  });
  vm.runInContext(read('public/js/engines/attendance.engine.js') + '\n;globalThis.__normalizeSubject = normalizeSubject;', context);
  const normalizeSubject = context.__normalizeSubject;

  const added = normalizeSubject({ id: 'new-subject', value: 'new-subject', label: 'مادة جديدة' });
  context.AppData.subjects = [added];
  const pickersAfterAdd = vm.runInContext('globalThis.H = null;', context);
  /* القائمة بعد الإضافة */
  assert.equal(context.AppData.subjects.filter(s => s.retired !== true).length, 1, 'المادة الجديدة ظاهرة');

  const retired = normalizeSubject({ ...added, retired: true });
  context.AppData.subjects = [retired];
  assert.equal(context.AppData.subjects.filter(s => s.retired !== true).length, 0, 'بعد السحب لا تظهر في الاختيار');
  assert.equal(context.AppData.subjects.length, 1, 'لكنها باقية في القائمة للسجلات');

  /* السجل القديم يقرأ اسمها */
  const helpersContext = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData: { subjects: [retired], exams: [{ id: 'e1', subject: 'new-subject' }], evaluations: [], examSchedules: [] },
    State: { studyBookFilter: 'all' },
    SystemConfig: { trainingYears: () => [], classLetters: () => [], books: () => ['الكتاب الأول'] }
  });
  vm.runInContext(`${read('public/js/utils/helpers.js')}\n;globalThis.__h = Helpers;`, helpersContext);
  const H = helpersContext.__h;
  assert.equal(H.getSubjects().length, 0, 'لا تظهر في قائمة اختيار المادة');
  assert.ok(H.getSubjectLabel('new-subject').includes('مادة جديدة'), 'والسجل القديم يقرأ اسمها');
  assert.equal(H.subjectInUse('new-subject'), true, 'وتُعد مستخدمة فلا تُحذف');
});

test('delete asks only when records use the subject, and says how many', () => {
  const { Helpers } = bootHelpers({
    subjects: [subject({ id: 'used', value: 'used', label: 'مستخدمة' }), subject({ id: 'free', value: 'free', label: 'حرة' })],
    exams: [{ id: 'e1', subject: 'used' }, { id: 'e2', subject: 'used' }],
    examSchedules: [{ id: 's1', rows: [{ subject: 'used' }], resits: [{ subject: 'used' }] }]
  });
  assert.equal(Helpers.subjectUsageCount('used'), 4, 'درجتان + صفان في جدول = ٤ سجلات');
  assert.equal(Helpers.subjectUsageCount('free'), 0, 'مادة لا سجلات لها');
  const admin = read('public/js/modules/admin.js');
  assert.ok(admin.includes('المادة مستخدمة في ${count} سجلاً'), 'التأكيد يذكر العدد');
  assert.ok(admin.includes('if (count > 0)'), 'التأكيد يُطلب عند الاستخدام فقط');
  assert.ok(admin.includes("list.filter(item => String(item.value) !== String(value))"), 'وإلا فحذف مباشر');
  assert.ok(!admin.includes('restoreSubject') && !admin.includes('مسحوبة وتبقى'), 'لا أرشيف مواد ولا إرجاع');
});

test('every record that stores a subject also stores its label', () => {
  const db = read('public/js/services/database.service.js');
  const block = db.slice(db.indexOf('async saveExamsBulk('), db.indexOf('async saveExamsBulk(') + 900);
  assert.ok(block.includes('subjectLabel'), 'سجل الامتحان يحمل اسم المادة عند الكتابة');
  const workflows = read('public/js/services/workflows.js');
  assert.ok(workflows.includes('subjectLabel'), 'والمسار المباشر لحفظ الدرجة يحمله أيضاً');
  const schedule = read('public/js/services/exam-schedule.service.js');
  assert.ok(schedule.includes('subjectLabel'), 'وجدول الامتحانات يحمله');
  const print = read('public/js/utils/print.js');
  assert.ok(print.includes('getSubjectLabel(row.subject, row.subjectLabel'), 'والطباعة تقرأ الاسم المحفوظ');
});

test('the subject list belongs to the term: editing today leaves a past term and its grades untouched', () => {
  const config = read('public/js/core/system-config.js');
  assert.ok(config.includes('subjectsForTerm(termId)'), 'مواد الترم تُقرأ من لقطته');
  assert.ok(config.includes('if (this.termEnded(termId)) return;'), 'ترم انتهى لا تُمس لقطته');
  assert.ok(config.includes('termHasApprovedResults(termId)'), 'وترم اعتمدت نتيجته لا تُمس لقطته أيضاً');

  const { Helpers } = bootHelpers({
    subjects: [subject({ id: 'bible', value: 'bible', label: 'الكتاب المقدس' })],
    exams: [
      { id: 'past-exam', subject: 'old-subject', subjectLabel: 'مادة قديمة', termId: 'T-PAST' },
      { id: 'now-exam', subject: 'bible', termId: 'T-NOW' }
    ],
    examSchedules: [{ id: 'past-schedule', termId: 'T-PAST', rows: [{ subject: 'old-subject' }], resits: [] }]
  });
  /* الحذف اليوم يعدّ الترم الجاري فقط: سجلات الترم الماضي لا تمنعه */
  assert.equal(Helpers.subjectUsageCount('old-subject', 'T-NOW'), 0, 'لا سجلات لها في الترم الحالي');
  assert.equal(Helpers.subjectUsageCount('old-subject', 'T-PAST'), 2, 'وفي الترم الماضي سجلان');
  assert.equal(Helpers.subjectUsageCount('bible', 'T-NOW'), 1, 'عدّ الترم الحالي صحيح');

  /* سجل الترم الماضي يحمل اسمه المحفوظ فيظل مقروءاً بعد حذف المادة اليوم */
  assert.equal(Helpers.getSubjectLabel('old-subject', 'مادة قديمة'), 'مادة قديمة');
  const admin = read('public/js/modules/admin.js');
  assert.ok(admin.includes('Helpers.subjectUsageCount(value, currentTermId)'), 'التأكيد يعدّ الترم الحالي وحده');
  assert.ok(admin.includes('الترمات السابقة لا تتأثر'), 'والرسالة تقول ذلك');
});

test('a term with no list yet falls back to the current list', () => {
  const config = read('public/js/core/system-config.js');
  const block = config.slice(config.indexOf('subjectsForTerm(termId) {'), config.indexOf('subjectsForTerm(termId) {') + 500);
  assert.ok(block.includes('termSnapshot(termId)'), 'يقرأ لقطة الترم');
  assert.ok(block.includes('AppData.subjects'), 'وبلا لقطة يأخذ القائمة الحالية');
});

test('a settings save redraws the settings body, not the whole dashboard', () => {
  const admin = read('public/js/modules/admin.js');
  const WRITERS = ['saveSubjectList', 'saveLookup', 'saveCurriculum', 'saveCourseworkWeights', 'saveSystemPolicies', 'saveGeneralSettings', 'saveAttendancePolicy', 'saveBookCycles', 'saveCourseworkLessonPolicy'];
  const blocks = WRITERS
    .map(name => ({ name, at: admin.indexOf(`async function ${name}(`) }))
    .filter(item => item.at >= 0)
    .map(item => ({ name: item.name, body: admin.slice(item.at, admin.indexOf('async function ', item.at + 10)) }));
  assert.ok(blocks.length >= 4, 'شاشات إعدادات متعددة');
  blocks.forEach(({ name, body }) => {
    if (!body.includes('renderApp()')) return;
    assert.ok(body.includes('refreshSystemTabBody'), `${name}: الحفظ يعيد رسم شاشة الإعدادات وحدها`);
  });
  const dashboard = read('public/js/ui/admin-dashboard.js');
  assert.ok(dashboard.includes('id="systemTabBody"'), 'حاوية لشاشة الإعدادات');
  assert.ok(dashboard.includes('function refreshSystemTabBody()'), 'ودالة إعادة رسم موضعية');
  const appData = read('public/js/core/app-data.js');
  const fromListener = appData.indexOf('DB.listenToSettings');
  const listener = appData.slice(fromListener, appData.indexOf('if (typeof DB.listenTo', fromListener + 10));
  assert.ok(!listener.includes('renderApp()'), 'مستمع الإعدادات لا يعيد بناء اللوحة كلها');
  assert.ok(listener.includes('refreshSystemTabBody'), 'ويحدّث شاشة الإعدادات فقط');
});

test('opening the reports centre does not build a report before the shell is painted', () => {
  const reports = read('public/js/ui/reports-center.js');
  assert.ok(reports.includes('options.defer'), 'بناء التقرير يمكن تأجيله');
  assert.ok(reports.includes('reportsBuildPending()'), 'ويُبنى بعد الرسم');
  assert.ok(reports.includes('جارٍ تجهيز التقرير'), 'هيكل فوري بحالة انتظار');
  assert.ok(reports.includes("renderReportWorkbench(def, { defer: true })"), 'الواجهة تؤجل البناء');
  assert.ok(reports.includes('id="reportsCenterBody"'), 'حاوية لمركز التقارير');
  /* تفاعلات المركز تعيد رسمه وحده لا اللوحة كلها */
  for (const fn of ['reportsSetSection', 'reportsSetReport', 'reportsSetSort', 'reportsToggleSortDir', 'reportsSetSearch']) {
    const start = reports.indexOf(`function ${fn}(`);
    const block = reports.slice(start, start + 500);
    assert.ok(block.includes('refreshReportsCenter()'), `${fn} يعيد رسم المركز وحده`);
    assert.ok(!block.includes('renderApp();'), `${fn} لا يعيد بناء اللوحة`);
  }
});

test('an amin draft reaches the approvals centre as اعتماد جدول الامتحانات, and the student sees it only after approval', async () => {
  const service = read('public/js/services/exam-schedule.service.js');
  assert.ok(service.includes("operationType: 'exam_schedule'"), 'نفس مسار الاعتمادات القائم');
  assert.ok(service.includes("'اعتماد جدول الامتحانات'"), 'بعنوان اعتماد لا تعديل عند أول مسودة');
  assert.ok(service.includes('raiseRequest(next, actor, changeReason, Boolean(previous))'), 'كل مسودة تُرفع، والتعديل يُسمّى تعديلاً');
  assert.ok(service.includes('termLabel'), 'ويحمل اسم الترم في عنوان الطلب');
  /* الدارس: نسخة معتمدة لترمه وكتابه، والكتاب يُطابق بالمعرّف أو بالاسم */
  const fn = service.slice(service.indexOf('function forStudent('), service.indexOf('function forStudent(') + 1200);
  assert.ok(fn.includes("v.status === 'approved'"), 'لا مسودة للدارس');
  assert.ok(fn.includes('bookId'), 'مطابقة الكتاب بالمعرّف');
  assert.ok(fn.includes('studyBook'), 'أو بالاسم');
  const ui = read('public/js/modules/exam-schedule.js');
  assert.ok(ui.includes('renderForStudent'), 'ودالة عرض الدارس موجودة');
});

test('the approvals centre searches by type and by what the request names', () => {
  const service = read('public/js/services/approval-center.service.js');
  assert.ok(service.includes('function searchRequests('), 'بحث في المركز');
  assert.ok(service.includes('ref.studentId') && service.includes('ref.termId') && service.includes('ref.bookId'), 'يبحث بما يسمّيه الطلب');
  assert.ok(service.includes('r.operationLabel') && service.includes('r.operationType'), 'وبالنوع');
  assert.ok(service.includes('id="approvalSearch"'), 'وحقل بحث في الشاشة');
  assert.ok(service.includes('id="approvalCenterBody"'), 'وحاوية تُحدَّث وحدها');
  assert.ok(service.includes('function setSearch('), 'البحث لا يعيد بناء اللوحة');
});

test('مواعيد هامة reads the approved schedule, not a copy of the dates', () => {
  const dates = read('public/js/modules/important-dates.js');
  assert.ok(dates.includes("version.status === 'approved'"), 'المواعيد من الجدول المعتمد');
  assert.ok(dates.includes('ExamSchedule.daysOf(version)'), 'ومن نفس أيام الجدول');
  assert.ok(dates.includes('termCatalog()'), 'وتواريخ الترم من تقويم الترمات');
  assert.ok(!dates.includes('localStorage'), 'ولا نسخة محفوظة');
  const priest = read('public/js/ui/priest-dashboard.js');
  assert.ok(priest.includes("key: 'important_dates'"), 'تبويب في لوحة الأب الكاهن');
  assert.ok(priest.includes("case 'important_dates'"), 'ومسار عرضه');
  const loader = read('public/js/loader.js');
  assert.ok(loader.includes('modules/important-dates.js'), 'محمّل مع بقية الوحدات');
});

test('a dashboard tab switch redraws the tab body, not the whole dashboard', () => {
  const state = read('public/js/core/state.js');
  assert.ok(state.includes('refreshPriestTabBody'), 'التبديل يجرب جسم التبويب أولاً');
  const priest = read('public/js/ui/priest-dashboard.js');
  assert.ok(priest.includes('id="dashTabBody"'), 'حاوية جسم التبويب');
  assert.ok(priest.includes('function refreshPriestTabBody()'), 'ودالة إعادة رسمه');
});

test('a graduation request is persisted, not just kept in memory', () => {
  const graduates = read('public/js/modules/graduates.js');
  assert.ok(graduates.includes('DB.saveGraduationRequest(request)'), 'الطلب يُكتب في القاعدة');
  assert.ok(graduates.includes("AppData.graduationRequests = (AppData.graduationRequests || []).filter(row => String(row.id) !== String(request.id))"), 'ويُسحب من الشاشة لو فشل الحفظ');
  const db = read('public/js/services/database.service.js');
  const constants = read('public/js/core/constants.js');
  assert.ok(constants.includes("GRADUATION_REQUESTS: 'graduationRequests'"), 'مجموعة الطلبات');
  assert.ok(db.includes('async saveGraduationRequest(') && db.includes('async getGraduationRequests('), 'كتابة وقراءة');
  const appData = read('public/js/core/app-data.js');
  assert.ok(appData.includes('DB.getGraduationRequests()'), 'تُقرأ مع بقية البيانات');
  const rules = read('firebase/firestore.rules');
  const start = rules.indexOf('match /graduationRequests/');
  const block = rules.slice(start, rules.indexOf('match /announcements/', start));
  assert.ok(block.includes("request.resource.data.status == 'pending'"), 'الرفع بحالة انتظار');
  assert.ok(block.includes('isFatherPriestV2()'), 'والقرار للأب الكاهن');
  assert.ok(block.includes('allow delete: if false'), 'ولا حذف');
});

test('grades cannot be edited after the term result is approved', () => {
  const workflows = read('public/js/services/workflows.js');
  assert.ok(workflows.includes('function termResultApproved('), 'فحص اعتماد نتيجة الترم');
  assert.ok(workflows.includes('SystemConfig.termHasApprovedResults'), 'من نفس مصدر الاعتماد');
  assert.ok(workflows.includes('function blockGradeEditAfterApproval('), 'منع واحد يخدم المسارين');
  assert.ok(workflows.includes('if (existing && blockGradeEditAfterApproval(AttendanceEngine.currentTermKey())) return;'), 'درجة الامتحان');
  const evals = workflows.slice(workflows.indexOf('async function saveCourseworkEvaluationForStudent'), workflows.indexOf('async function saveCourseworkEvaluationForStudent') + 900);
  assert.ok(evals.includes('blockGradeEditAfterApproval('), 'ودرجة أعمال السنة');
  assert.ok(workflows.includes('لا تُعدَّل الدرجات بعده'), 'والرسالة تقول السبب');
});
