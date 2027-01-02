/* المرحلة الثانية — محرك واحد:
   1) حساب ترم كامل بالورق لعينة 10 دارسين يطابق المحرك رقمًا برقم.
   2) تعديل نسبة في السياسة لا يغيّر أي نتيجة معتمدة، ويُثبت ببصمة إصدار السياسة.
   3) الشاشة والتقرير والطباعة تُخرج نفس الأرقام لنفس الدارس (مقارنة آلية).
   4) حذف «فرع حساب» من الواجهة لا يُغيّر أي رقم: الحساب يعمل بلا واجهة،
      وكل الملفات التي تعرض نتيجة تقرأ من ResultEngine.resultView.
   كل السجلات هنا تركيبية للاختبار فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');
const normalize = value => JSON.parse(JSON.stringify(value));

const TERM = 't-stage2';
const BOOK = 'الكتاب الأول';
const MONTHS = ['2020-01', '2020-02'];

const SUBJECTS = [
  { id: 'ar', value: 'ar', label: 'اللغة العربية', icon: '📖', books: [BOOK], countInTotal: true, active: true, retired: false },
  { id: 'hymns', value: 'hymns', label: 'التسابيح', icon: '🎵', books: [BOOK], countInTotal: true, active: true, retired: false }
];

/* عشرة دارسين: الحضور (عدد المحاضرات الحاضرة ودرجة الأسئلة)، أعمال السنة،
   النوتة (أيام البنود اليومية في الشهر، الاعتراف، التناول)، والامتحانان. */
const PROFILES = {
  1: { present: 20, q: 25, cw: [20, 30], dailyDays: 28, conf: [3, 3], comm: [12, 12], exams: [90, 80] },
  2: { present: 20, q: 15, cw: [15, 20], dailyDays: 19, conf: [3, 3], comm: [12, 12], exams: [75, null] },
  3: { present: 14, q: 25, cw: [10, 15], dailyDays: 21, conf: [2, 1], comm: [6, 6], exams: [60, 45] },
  4: { present: 12, q: 25, cw: [8, 10], dailyDays: 28, conf: [3, 3], comm: [12, 12], exams: [55, 55] },
  5: { present: 16, q: 10, cw: [20, 30], dailyDays: 19, conf: [3, 3], comm: [12, 12], exams: [null, null] },
  6: { present: 18, q: 20, cw: [12, 20], dailyDays: 14, conf: [3, 3], comm: [12, 12], exams: [80, 70] },
  7: { present: 15, q: 25, cw: [5, 10], dailyDays: 5, conf: [1, 1], comm: [4, 4], exams: [49.9, 100] },
  8: { present: 19, q: 15, cw: [18, 27], dailyDays: 21, conf: [2, 1], comm: [6, 6], exams: [85, 70] },
  9: { present: 10, q: 25, cw: [10, 8], dailyDays: 5, conf: [1, 1], comm: [4, 4], exams: [50, 49] },
  10: { present: 20, q: 5, cw: [20, 30], dailyDays: 19, conf: [3, 3], comm: [12, 12], exams: [100, 90] }
};

const ITEMS = ['100', '100', '100', '100', '100', '100'];
const ITEMS_B = ['67.9', '67.9', '67.9', '67.9', '100', '100'];
const ITEMS_C = ['50', '50', '50', '50', '100', '100'];
const ITEMS_D = ['75', '75', '75', '75', '65', '65'];
const ITEMS_E = ['17.9', '17.9', '17.9', '17.9', '43.3', '43.3'];
const Q = 'مستوفٍ لشروط الامتحان والخدمة';
const E = 'مؤهل للامتحان — غير مؤهل للخدمة';
const D = 'غير مؤهل لدخول الامتحان';

/* الحساب اليدوي بالورق: 20 محاضرة × 50 نقطة = 1000؛ أعمال السنة من 50؛
   الحد الأدنى اليومي 19 يومًا × شهرين = 38؛ الاعتراف 3/6 والتناول 12/24. */
const EXPECTED = [
  { id: 'S1', att: 100, actual: 100, points: 1000, cw: 100, cwTotal: 50, spi: 100, gates: [true, true], verdict: 'qualified', verdictLabel: Q, subjects: [['ar', 'passed', 90], ['hymns', 'passed', 80]], items: ITEMS },
  { id: 'S2', att: 80, actual: 100, points: 800, cw: 70, cwTotal: 35, spi: 78.6, gates: [true, true], verdict: 'qualified', verdictLabel: Q, subjects: [['ar', 'passed', 75], ['hymns', 'missing', null]], items: ITEMS_B },
  { id: 'S3', att: 70, actual: 70, points: 700, cw: 50, cwTotal: 25, spi: 71.7, gates: [true, false], verdict: 'exam_only', verdictLabel: E, subjects: [['ar', 'passed', 60], ['hymns', 'failed', 45]], items: ITEMS_D },
  { id: 'S4', att: 60, actual: 60, points: 600, cw: 36, cwTotal: 18, spi: 100, gates: [false, false], verdict: 'denied', verdictLabel: D, subjects: [['ar', 'passed', 55], ['hymns', 'passed', 55]], items: ITEMS },
  { id: 'S5', att: 56, actual: 80, points: 560, cw: 100, cwTotal: 50, spi: 78.6, gates: [false, false], verdict: 'denied', verdictLabel: D, subjects: [['ar', 'missing', null], ['hymns', 'missing', null]], items: ITEMS_B },
  { id: 'S6', att: 81, actual: 90, points: 810, cw: 64, cwTotal: 32, spi: 66.7, gates: [false, false], verdict: 'denied', verdictLabel: D, subjects: [['ar', 'passed', 80], ['hymns', 'passed', 70]], items: ITEMS_C },
  { id: 'S7', att: 75, actual: 75, points: 750, cw: 30, cwTotal: 15, spi: 26.4, gates: [false, false], verdict: 'denied', verdictLabel: D, subjects: [['ar', 'failed', 49.9], ['hymns', 'passed', 100]], items: ITEMS_E },
  { id: 'S8', att: 76, actual: 95, points: 760, cw: 90, cwTotal: 45, spi: 71.7, gates: [true, true], verdict: 'qualified', verdictLabel: Q, subjects: [['ar', 'passed', 85], ['hymns', 'passed', 70]], items: ITEMS_D },
  { id: 'S9', att: 50, actual: 50, points: 500, cw: 36, cwTotal: 18, spi: 26.4, gates: [false, false], verdict: 'denied', verdictLabel: D, subjects: [['ar', 'passed', 50], ['hymns', 'failed', 49]], items: ITEMS_E },
  { id: 'S10', att: 60, actual: 100, points: 600, cw: 100, cwTotal: 50, spi: 78.6, gates: [false, false], verdict: 'denied', verdictLabel: D, subjects: [['ar', 'passed', 100], ['hymns', 'passed', 90]], items: ITEMS_B }
];

const PRIEST = { uid: 'u-priest', name: 'الأب الكاهن', role: 'priest', roleLabel: 'الأب الكاهن' };
const SERVICE_MANAGER = { uid: 'u-manager', name: 'أمين الخدمة', role: 'service_manager', roleLabel: 'أمين الخدمة' };

function buildSettings() {
  return {
    centerName: 'مركز اختبار المرحلة الثانية',
    activeTermId: TERM,
    settingsVersion: '2.0',
    totalWeeks: 10,
    totalLectures: 20,
    termCatalog: [{
      id: TERM, studyBook: BOOK, termLabel: 'الترم الأول', academicYear: '2026 / 2027',
      startDate: '2020-01-01', endDate: '2020-02-28'
    }],
    successPolicy: {
      minExamEntryPercent: 65, spiritualRequired: 65, minSubjectPass: 50,
      courseworkRequired: 55, subjectGradeBasis: 'exam'
    },
    spiritualPolicy: {
      dailyFullDays: 28, dailyMinDaysOverride: 19, fulfillmentPercent: 65,
      confessionPerMonth: 1, communionPerMonth: 2,
      confessionTermMin: 3, confessionTermFull: 6,
      communionTermMin: 12, communionTermFull: 24,
      nonSubmissionMonths: 3, noteDeadlineDay: 5
    },
    courseworkTypes: [
      { key: 't1', label: 'تقييم ١', icon: '📝', max: 20, active: true },
      { key: 't2', label: 'تقييم ٢', icon: '📝', max: 30, active: true }
    ],
    courseworkBonus: [{ key: 'bonusOff', label: 'بونص', max: 0, active: false }],
    courseworkPsalmsSchedule: [],
    courseworkPsalmsStartTermMonth: 1
  };
}

function buildRecords() {
  const students = [];
  const attendance = [];
  const evaluations = [];
  const exams = [];
  const notes = [];
  for (let i = 1; i <= 10; i += 1) {
    const id = `S${i}`;
    const profile = PROFILES[i];
    students.push({
      id, name: `دارس ${i}`, status: 'نشط', studyBook: BOOK,
      batchYear: '2026', originalBatchYear: '2026', classGroup: '2026',
      academicTerms: [], carriedSubjects: []
    });
    for (let k = 0; k < 20; k += 1) {
      const present = k < profile.present;
      attendance.push({
        id: `att-${id}-${k}`, studentId: id, termId: TERM, type: 'lecture',
        week: Math.floor(k / 2) + 1, lecture: (k % 2) + 1,
        status: present ? 'present' : 'absent',
        questionsScore: present ? profile.q : 0
      });
    }
    evaluations.push(
      { id: `ev-${id}-1`, studentId: id, termId: TERM, courseworkType: 't1', score: profile.cw[0], maxScore: 20 },
      { id: `ev-${id}-2`, studentId: id, termId: TERM, courseworkType: 't2', score: profile.cw[1], maxScore: 30 }
    );
    ['ar', 'hymns'].forEach((subject, index) => {
      const score = profile.exams[index];
      if (score === null) return;
      exams.push({
        id: `ex-${id}-${subject}`, studentId: id, termId: TERM, subject,
        score, maxScore: 100, examType: 'final'
      });
    });
    MONTHS.forEach((month, monthIndex) => {
      for (let day = 1; day <= profile.dailyDays; day += 1) {
        const items = { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true };
        if (day <= profile.conf[monthIndex]) items.confession = true;
        if (day <= profile.comm[monthIndex]) items.communion = true;
        notes.push({
          id: `note-${id}-${month}-${day}`, type: 'spiritualDaily', studentId: id, termId: TERM,
          noteDate: `${month}-${String(day).padStart(2, '0')}`, items
        });
      }
    });
  }
  return { students, attendance, evaluations, exams, notes };
}

function memoryStorage() {
  const store = new Map();
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
}

function createDocumentStub() {
  return {
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, click() {}, remove() {} }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  };
}

function createHarness({ withUi = true } = {}) {
  const writes = { students: [], statuses: [], logs: [], audits: [], settings: [], changeRecords: [] };
  const records = buildRecords();
  const sandbox = {
    console, Date, Math, JSON, Array, Object, String, Number, Boolean, Set, Map, Error,
    encodeURIComponent, decodeURIComponent, setTimeout, clearTimeout,
    localStorage: memoryStorage(),
    AppData: {
      settings: buildSettings(),
      settingsLoaded: true,
      students: records.students,
      subjects: SUBJECTS.map(item => ({ ...item, books: item.books.slice() })),
      attendance: records.attendance,
      evaluations: records.evaluations,
      exams: records.exams,
      visitationNotes: records.notes
    },
    State: {
      currentUser: { type: 'admin', role: 'priest', data: { ...PRIEST } },
      activeTab: {}
    },
    DB: {
      updateStudent: async (id, updates) => { writes.students.push({ id, updates: normalize(updates) }); return { ok: true }; },
      setTermResultStatus: async (id, termId, status) => { writes.statuses.push({ id, termId, status }); return { ok: true }; },
      addLog: async payload => { writes.logs.push(normalize(payload)); return { ok: true, id: 'log' }; },
      addAuditEntry: async entry => {
        writes.audits.push(normalize(entry));
        return { ok: true, entryId: entry.entryId, id: entry.entryId };
      },
      setSettingsConfirmed: async next => { writes.settings.push(normalize(next)); return { ok: true }; },
      syncStudentCurrentBook: async () => ({ ok: true })
    },
    ChangeRecord: {
      write: async (payload, actor) => {
        writes.changeRecords.push(normalize({ payload, actor }));
        return { ok: true };
      }
    }
  };
  sandbox.window = sandbox;
  if (withUi) sandbox.document = createDocumentStub();
  vm.createContext(sandbox);
  [
    'public/js/core/constants.js',
    'public/js/core/policy-version.js',
    'public/js/core/audit-log.js',
    'public/js/core/system-config.js',
    'public/js/utils/helpers.js',
    'public/js/engines/attendance.engine.js',
    'public/js/engines/coursework.engine.js',
    'public/js/engines/ranking.engine.js',
    'public/js/engines/grading.engine.js',
    'public/js/engines/result.engine.js',
    'public/js/modules/term-performance.js'
  ].forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  if (withUi) {
    ['public/js/utils/print.js', 'public/js/ui/reports-center.js']
      .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  }
  vm.runInContext(`globalThis.__api = {
    ResultEngine, TermPerformance, SystemConfig, PolicyVersion, AuditEntry,
    RankingEngine, AttendanceEngine, CourseworkEngine, Helpers
  };`, sandbox);
  if (withUi) {
    vm.runInContext(`Object.assign(globalThis.__api, {
      buildTermResult, renderTermResultCard, buildResultStatementHtml
    });`, sandbox);
  }
  const api = sandbox.__api;
  const getStudent = id => sandbox.AppData.students.find(student => String(student.id) === String(id));
  return { context: sandbox, api, writes, getStudent };
}

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function numFromText(text) {
  return Number(String(text || '').replace(/[%٪\s,]/g, ''));
}

function parseCard(html) {
  const stats = {};
  const pattern = /<div class="num"[^>]*>([\s\S]*?)<\/div><div class="lbl">([^<]*)<\/div>/g;
  let match;
  while ((match = pattern.exec(html))) stats[stripTags(match[2])] = stripTags(match[1]);
  const badge = html.match(/<span class="badge" style="[^"]*font-weight:700">([^<]*)<\/span>/);
  return {
    stats,
    attendance: numFromText(stats['نسبة الحضور المعتمدة']),
    actual: numFromText(stats['الحضور الفعلي']),
    spiritual: numFromText(stats['متوسط البنود الستة']),
    coursework: numFromText(stats['النسبة المعروضة (بسقف ١٠٠)']),
    verdict: badge ? stripTags(badge[1]) : ''
  };
}

function parsePrint(html) {
  const pick = pattern => {
    const match = html.match(pattern);
    return match ? stripTags(match[1]) : null;
  };
  const pct = pattern => {
    const raw = pick(pattern);
    return raw === null ? null : numFromText(raw);
  };
  const examEntry = pick(/مؤهل لدخول الامتحان:<\/strong> (نعم|لا)/);
  const service = pick(/مؤهل للخدمة:<\/strong> (نعم|لا)/);
  return {
    attendance: pct(/نسبة الحضور المعتمدة: <strong>([^<]+)<\/strong>/),
    actual: pct(/الحضور الفعلي: ([^<]+)<\/span>/),
    spiritual: pct(/الإجمالي: <strong>([^<]+)<\/strong>/),
    coursework: pct(/النسبة المعروضة: <strong>([^<]+)<\/strong>/),
    examEntry: examEntry === 'نعم',
    service: service === 'نعم',
    verdict: pick(/موقف الدارس: ([^<]+)<\/strong>/)
  };
}

function reportRow(harness, id) {
  const report = harness.api.buildTermResult({ termId: TERM, book: BOOK, batch: 'all' });
  const row = report.rows.find(item => String(item.id) === String(id));
  assert.ok(row, `التقرير يحتوي الدارس ${id}`);
  return {
    attendance: numFromText(row.attendance),
    coursework: numFromText(row.coursework),
    spiritual: numFromText(row.spiritual),
    examEntry: row.examEntry === 'مؤهل',
    service: row.service === 'مؤهل',
    verdict: row.verdict
  };
}

function cardFor(harness, id) {
  return parseCard(harness.api.renderTermResultCard(harness.getStudent(id), TERM));
}

function printFor(harness, id) {
  return parsePrint(harness.api.buildResultStatementHtml(harness.getStudent(id), TERM, 1, 1));
}

function canonicalFor(harness, id) {
  const numbers = normalize(harness.api.ResultEngine.resultNumbers(harness.getStudent(id), TERM));
  return {
    attendance: numbers.attendancePercent,
    actual: numbers.attendanceActualPercent,
    coursework: numbers.courseworkPercent,
    spiritual: numbers.spiritualCommitment,
    examEntry: numbers.examEntry,
    service: numbers.service,
    verdict: numbers.verdictLabel
  };
}

test('١) حساب ترم كامل بالورق لعينة 10 دارسين يطابق المحرك رقمًا برقم', () => {
  const harness = createHarness({ withUi: false });
  const { api, getStudent } = harness;
  EXPECTED.forEach(expected => {
    const student = getStudent(expected.id);
    const ev = normalize(api.ResultEngine.evaluate(student, TERM));
    const numbers = normalize(api.ResultEngine.resultNumbers(student, TERM));
    const at = `الدارس ${expected.id}: `;
    assert.equal(ev.attendancePercent, expected.att, `${at}نسبة نقاط الحضور`);
    assert.equal(ev.attendanceActualPercent, expected.actual, `${at}الحضور الفعلي`);
    assert.equal(ev.attendancePoints, expected.points, `${at}نقاط الحضور بالورق`);
    assert.equal(ev.attendanceMax, 1000, `${at}مقام الحضور 20×50`);
    assert.equal(ev.sections.yearWork.total, expected.cwTotal, `${at}مجموع أعمال السنة الخام`);
    assert.equal(ev.sections.yearWork.max, 50, `${at}سقف أعمال السنة`);
    assert.equal(ev.courseworkPercent, expected.cw, `${at}نسبة أعمال السنة`);
    assert.equal(ev.spiritualCommitment, expected.spi, `${at}متوسط البنود الستة`);
    assert.equal(ev.gates.examEntry, expected.gates[0], `${at}بوابة دخول الامتحان`);
    assert.equal(ev.gates.service, expected.gates[1], `${at}بوابة أهلية الخدمة`);
    assert.equal(ev.verdict.key, expected.verdict, `${at}مفتاح الموقف`);
    assert.equal(ev.verdict.label, expected.verdictLabel, `${at}نص الموقف`);
    const items = ['gospel', 'morningPrayer', 'eveningPrayer', 'nightPrayer', 'confession', 'communion']
      .map(key => ev.sections.spiritual.items.find(item => item.key === key));
    assert.deepEqual(items.map(item => item.percent), expected.items.map(Number), `${at}نسب البنود الستة`);
    const subjectRows = numbers.subjects.map(row => [row.subject, row.status, row.grade]);
    assert.deepEqual(subjectRows, expected.subjects, `${at}صفوف المواد: الناجح والراسب والناقص ليسوا صفرًا`);
  });
  /* الناقص ليس صفرًا: دارس بلا امتحان لا تُكتب درجته صفرًا ولا يُعدّ راسبًا */
  const missing = normalize(api.ResultEngine.resultNumbers(getStudent('S5'), TERM));
  assert.equal(missing.subjects.every(row => row.grade === null && row.status === 'missing'), true);
  /* لا تُحفظ نتيجة بلا إصدار سياسة (INV-01) */
  assert.throws(() => api.PolicyVersion.assertResultLink({}), /policyVersionId/);
});

test('٢) تعديل نسبة في السياسة لا يغيّر النتيجة المعتمدة، وتُثبت البصمة قبل التعديل وبعده', async () => {
  const harness = createHarness({ withUi: false });
  const { api, getStudent, writes } = harness;
  const beforeLive = normalize(api.SystemConfig.termPolicies(TERM));
  assert.equal(beforeLive.frozen, false, 'سياسة الترم قبل الاعتماد حية');
  assert.match(beforeLive.policyVersionId, /^pol_t-stage2_live_/);
  assert.match(beforeLive.policyFingerprint, /^[0-9a-f]{16}$/);

  const student = getStudent('S1');
  await api.ResultEngine.apply(student, TERM, { status: 'under_review', actor: SERVICE_MANAGER });
  await api.ResultEngine.markApproved(getStudent('S1'), TERM, SERVICE_MANAGER);
  assert.equal(getStudent('S1').academicTerms.find(term => term.termId === TERM).resultStatus, 'pending_approval');
  const approved = await api.ResultEngine.markApproved(getStudent('S1'), TERM, PRIEST);
  assert.equal(approved.resultStatus, 'approved');
  assert.ok(approved.policyVersionId, 'السجل المعتمد يحمل إصدار سياسته');
  assert.match(approved.policyFingerprint, /^[0-9a-f]{16}$/);
  const canonicalBefore = normalize(api.ResultEngine.resultNumbers(getStudent('S1'), TERM));

  const frozenBefore = normalize(api.SystemConfig.termPolicies(TERM));
  const snapshotBefore = normalize(api.SystemConfig.termSnapshot(TERM));
  assert.equal(frozenBefore.frozen, true, 'الترم المعتمد مجمّد');
  assert.equal(frozenBefore.policyFingerprint, approved.policyFingerprint);
  assert.equal(snapshotBefore.policyFingerprint, frozenBefore.policyFingerprint);
  assert.equal(snapshotBefore.successPolicy.minExamEntryPercent, 65);
  assert.equal(api.ResultEngine.evaluate(getStudent('S1'), TERM).frozen, true);

  /* تعديل نسبتيه في الإعدادات الحية بعد الاعتماد */
  harness.context.AppData.settings.successPolicy.minExamEntryPercent = 90;
  harness.context.AppData.settings.successPolicy.courseworkRequired = 95;
  const editedPolicies = normalize(api.SystemConfig.termPolicies(TERM));
  assert.equal(editedPolicies.frozen, true, 'السياسة المجمّدة لا تتغير بتعديل الإعدادات');
  assert.equal(editedPolicies.successPolicy.minExamEntryPercent, 65);
  assert.equal(editedPolicies.successPolicy.courseworkRequired, 55);
  assert.equal(editedPolicies.policyFingerprint, frozenBefore.policyFingerprint);
  assert.equal(editedPolicies.policyVersionId, frozenBefore.policyVersionId);

  /* الإصدار الجديد من الإعدادات المعدّلة يحمل بصمة مختلفة: التعديل لم يمسّ الإصدار المرتبط بالنتيجة */
  const editedPayload = normalize(beforeLive.policyVersion.payload);
  editedPayload.successPolicy = { ...editedPayload.successPolicy, minExamEntryPercent: 90, courseworkRequired: 95 };
  const newVersion = normalize(api.PolicyVersion.fromPolicy(TERM, editedPayload, { frozen: false }));
  assert.notEqual(newVersion.fingerprint, beforeLive.policyFingerprint, 'تعديل النسبة ينتج بصمة جديدة');
  assert.notEqual(newVersion.policyVersionId, beforeLive.policyVersionId);
  assert.ok(normalize(api.PolicyVersion.changedKeys(beforeLive, newVersion)).includes('successPolicy'));
  assert.equal(api.PolicyVersion.fingerprint(editedPayload), newVersion.fingerprint);

  /* لا أثر رجعي: الأرقام المعتمدة والحية تحت السياسة المجمّدة كما هي */
  const canonicalAfter = normalize(api.ResultEngine.resultNumbers(getStudent('S1'), TERM));
  const evaluatedAfter = normalize(api.ResultEngine.evaluate(getStudent('S1'), TERM));
  assert.deepEqual(canonicalAfter, canonicalBefore, 'أرقام النتيجة المعتمدة لم تتحرك');
  assert.equal(evaluatedAfter.verdict.key, 'qualified');
  assert.equal(evaluatedAfter.policyVersionId, frozenBefore.policyVersionId);
  assert.equal(evaluatedAfter.policyFingerprint, frozenBefore.policyFingerprint);
  const view = normalize(api.ResultEngine.resultView(getStudent('S1'), TERM, { withLive: true }));
  assert.equal(view.useSaved, true);
  assert.equal(view.policyFingerprint, frozenBefore.policyFingerprint);

  /* حفظ إعدادات جديدة لا يستبدل لقطة ترم اعتمدت نتيجته */
  const editedSettings = normalize(harness.context.AppData.settings);
  const nextSettings = normalize(api.SystemConfig.snapshotInto(editedSettings, PRIEST));
  assert.equal(nextSettings.termSnapshots[TERM].policyFingerprint, snapshotBefore.policyFingerprint);
  assert.equal(nextSettings.termSnapshots[TERM].successPolicy.minExamEntryPercent, 65);

  /* التدقيق ملحق: احتساب، اعتماد مبدئي، اعتماد نهائي، تثبيت إصدار السياسة */
  const actions = writes.audits.map(entry => entry.action);
  ['result.compute', 'result.approve_preliminary', 'result.approve_final', 'policy.snapshot']
    .forEach(action => assert.ok(actions.includes(action), `قيد التدقيق ${action} موجود`));
  writes.audits.forEach(entry => {
    assert.ok(entry.entryId, 'قيد التدقيق له معرّف');
    assert.ok(entry.actorRef && entry.actorRef.name, 'قيد التدقيق يحمل من نفّذ الفعل');
    assert.ok(entry.action && entry.targetType && entry.targetId, 'الإجراء والهدف');
    assert.ok(entry.at, 'وقت القيد');
    assert.ok(Object.prototype.hasOwnProperty.call(entry, 'before'));
    assert.ok(Object.prototype.hasOwnProperty.call(entry, 'after'));
    assert.ok(Object.prototype.hasOwnProperty.call(entry, 'reason'));
    assert.ok(Object.prototype.hasOwnProperty.call(entry, 'result'));
  });
  const preliminary = writes.audits.find(entry => entry.action === 'result.approve_preliminary');
  assert.equal(preliminary.before.resultStatus, 'under_review');
  assert.equal(preliminary.after.resultStatus, 'pending_approval');
  const finalEntry = writes.audits.find(entry => entry.action === 'result.approve_final');
  assert.equal(finalEntry.before.resultStatus, 'pending_approval');
  assert.equal(finalEntry.after.resultStatus, 'approved');
  assert.equal(finalEntry.targetType, 'Result');
  assert.equal(finalEntry.targetId, `S1:${TERM}`);
  assert.equal(finalEntry.result.verdictKey, 'qualified');
  assert.equal(finalEntry.result.policyVersionId, approved.policyVersionId);
  assert.equal(finalEntry.result.attendancePercent, 100);
  const snapshotAudit = writes.audits.find(entry => entry.action === 'policy.snapshot');
  assert.equal(snapshotAudit.targetType, 'PolicyVersion');
  assert.equal(snapshotAudit.after.policyVersionId, snapshotBefore.policyVersionId);
  assert.equal(snapshotAudit.after.fingerprint, snapshotBefore.policyFingerprint);
});

test('٣) الشاشة والتقرير والطباعة تُخرج نفس أرقام المحرك لنفس الدارس (قبل الاعتماد وبعده)', async () => {
  const harness = createHarness({ withUi: true });
  const { api, getStudent } = harness;

  const assertMatchesCanonical = (id, label) => {
    const canonical = canonicalFor(harness, id);
    const card = cardFor(harness, id);
    const report = reportRow(harness, id);
    const print = printFor(harness, id);
    assert.equal(card.attendance, canonical.attendance, `${label} ${id}: بطاقة/حضور`);
    assert.equal(card.actual, canonical.actual, `${label} ${id}: بطاقة/حضور فعلي`);
    assert.equal(card.coursework, canonical.coursework, `${label} ${id}: بطاقة/أعمال سنة`);
    assert.equal(card.spiritual, canonical.spiritual, `${label} ${id}: بطاقة/نوتة`);
    assert.equal(card.verdict, canonical.verdict, `${label} ${id}: بطاقة/موقف`);
    assert.equal(print.attendance, canonical.attendance, `${label} ${id}: طباعة/حضور`);
    assert.equal(print.actual, canonical.actual, `${label} ${id}: طباعة/حضور فعلي`);
    assert.equal(print.coursework, canonical.coursework, `${label} ${id}: طباعة/أعمال سنة`);
    assert.equal(print.spiritual, canonical.spiritual, `${label} ${id}: طباعة/نوتة`);
    assert.equal(print.examEntry, canonical.examEntry, `${label} ${id}: طباعة/دخول الامتحان`);
    assert.equal(print.service, canonical.service, `${label} ${id}: طباعة/أهلية الخدمة`);
    assert.equal(print.verdict, canonical.verdict, `${label} ${id}: طباعة/موقف`);
    assert.equal(report.attendance, canonical.attendance, `${label} ${id}: تقرير/حضور`);
    assert.equal(report.coursework, canonical.coursework, `${label} ${id}: تقرير/أعمال سنة`);
    assert.equal(report.spiritual, canonical.spiritual, `${label} ${id}: تقرير/نوتة`);
    assert.equal(report.examEntry, canonical.examEntry, `${label} ${id}: تقرير/دخول الامتحان`);
    assert.equal(report.service, canonical.service, `${label} ${id}: تقرير/أهلية الخدمة`);
    assert.equal(report.verdict, canonical.verdict, `${label} ${id}: تقرير/موقف`);
  };

  /* قبل الاعتماد: الثلاثة يقرأون الحساب الحي نفسه */
  EXPECTED.forEach(expected => assertMatchesCanonical(expected.id, 'حي'));

  /* بعد الاعتماد: الثلاثة يقرأون سجل الاعتماد المحفوظ، ولو تغيّرت السجلات الحية بعدها */
  const s3 = getStudent('S3');
  await api.ResultEngine.apply(s3, TERM, { status: 'under_review', actor: SERVICE_MANAGER });
  await api.ResultEngine.markApproved(getStudent('S3'), TERM, SERVICE_MANAGER);
  await api.ResultEngine.markApproved(getStudent('S3'), TERM, PRIEST);
  const approvedNumbers = canonicalFor(harness, 'S3');
  assert.deepEqual(approvedNumbers, { attendance: 70, actual: 70, coursework: 50, spiritual: 71.7, examEntry: true, service: false, verdict: E });

  /* تغيير السجلات الحية للدارس المعتمد: الشاشة والتقرير والطباعة لا تتحرك */
  harness.context.AppData.exams
    .filter(record => String(record.studentId) === 'S3')
    .forEach(record => { record.score = 5; });
  harness.context.AppData.attendance
    .filter(record => String(record.studentId) === 'S3')
    .forEach(record => { record.status = 'absent'; record.questionsScore = 0; });
  harness.context.AppData.evaluations
    .filter(record => String(record.studentId) === 'S3')
    .forEach(record => { record.score = 0; });
  assert.notEqual(normalize(api.ResultEngine.evaluate(getStudent('S3'), TERM)).attendancePercent, 70, 'السجلات الحية تغيّرت فعلًا');
  assert.deepEqual(canonicalFor(harness, 'S3'), approvedNumbers, 'المعتمد لم يتغير');
  assertMatchesCanonical('S3', 'معتمد بعد تغيير السجلات');
});

test('٤) حذف «فرع حساب» من الواجهة لا يُغيّر أي رقم — الحساب بلا واجهة والواجهة تقرأ من مصدر واحد', () => {
  const full = createHarness({ withUi: true });
  const engineOnly = createHarness({ withUi: false });
  assert.equal(typeof engineOnly.context.document, 'undefined', 'سياق المحرك بلا واجهة أصلًا');
  EXPECTED.forEach(expected => {
    const fromUi = normalize(full.api.ResultEngine.resultNumbers(full.getStudent(expected.id), TERM));
    const fromEngine = normalize(engineOnly.api.ResultEngine.resultNumbers(engineOnly.getStudent(expected.id), TERM));
    assert.deepEqual(fromEngine, fromUi, `الدارس ${expected.id}: نفس الأرقام بلا واجهة`);
    assert.equal(fromEngine.attendancePercent, expected.att);
    assert.equal(fromEngine.courseworkPercent, expected.cw);
    assert.equal(fromEngine.spiritualCommitment, expected.spi);
  });

  /* نواة إصدار السياسة نقية: لا بيانات ولا واجهة */
  const policySource = read('public/js/core/policy-version.js');
  ['document', 'window', 'AppData', 'DB.', 'innerHTML', 'querySelector', 'getElementById'].forEach(token => {
    assert.equal(policySource.includes(token), false, `PolicyVersion لا تلمس ${token}`);
  });
  const auditSource = read('public/js/core/audit-log.js');
  ['document', 'window', 'innerHTML', 'querySelector', 'getElementById'].forEach(token => {
    assert.equal(auditSource.includes(token), false, `AuditEntry لا تلمس ${token}`);
  });

  /* الواجهة لا تحسب: كل شاشة/تقرير/طباعة تنادي المصدر الموحد نفسه */
  const uiFiles = [
    'public/js/modules/term-performance.js',
    'public/js/utils/print.js',
    'public/js/ui/reports-center.js',
    'public/js/ui/account-page.js',
    'public/js/ui/app-shell.js',
    'public/js/ui/student-dashboard.js',
    'public/js/modules/students.js'
  ];
  uiFiles.forEach(file => {
    const source = read(file);
    assert.match(source, /ResultEngine\.resultView\s*\(/, `${file} يقرأ من resultView`);
    assert.doesNotMatch(source, /TermPerformance\.calculate\s*\(/, `${file} لا يحسب بنفسه`);
    assert.doesNotMatch(source, /ResultEngine\.evaluate\s*\(/, `${file} لا ينادي evaluate مباشرة`);
  });
});
