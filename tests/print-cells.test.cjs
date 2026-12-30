/* إصلاحان في الطباعة:
   ١) عمود معلَّم html:true قيمته HTML جاهز (زر «فتح» أو كسر «س / ص») كان يُهرَّب
      فيظهر الوسم نصًا على الورق. الآن يُطبع كما هو، وغيره يُهرَّب كالمعتاد.
   ٢) كارت الخادم كان يطبع معرّف المستند (uid) مكان الكود لما الخادم بلا كود. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function reportsContext() {
  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Promise, Set, Map, Boolean, Intl,
    AppData: { settings: { centerName: 'مركز' }, students: [], subjects: [], servants: [], attendance: [], evaluations: [], exams: [], visitationNotes: [], logs: [], servantsAttendance: [] },
    State: { currentUser: { type: 'admin', data: {} } },
    Helpers: {
      escapeHtml: value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      formatDateTime: () => '', getSubjectLabel: v => v, getServantSubjects: () => [], getServantClassGroups: () => [],
      getServantAdminRoles: () => [], getServantAdminRoleLabel: v => v, isTrainingGraduate: () => false,
      getStudyBooks: () => [], getBatchYears: () => [], getSchoolYears: () => [], getTrainingYear: () => ''
    },
    RankingEngine: { reportScope: () => '', text: () => '', searchText: () => '', matches: () => true },
    ArCount: { label: (n, k) => `${n} ${k}`, count: (n, k) => `${n} ${k}`, ratio: () => '' },
    UI: { button: () => '', iconAction: () => '', statusChip: () => '' },
    showToast: () => {}, openStudentFile: () => {}, renderApp: () => {},
    SettingsRegistry: { affectsOf: () => [] },
    setTimeout, encodeURIComponent, decodeURIComponent
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/ui/reports-center.js')}\nglobalThis.printCellText = printCellText;`, sandbox);
  return sandbox;
}

function printContext() {
  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Promise, Set, Map, Boolean, Intl,
    AppData: { settings: {}, students: [], servants: [], attendance: [], evaluations: [], exams: [], visitationNotes: [], logs: [] },
    State: { currentUser: { data: {} } },
    Helpers: { escapeHtml: v => String(v ?? '') },
    document: { querySelectorAll: () => [], getElementById: () => null },
    window: { open: () => null },
    showToast: () => {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/utils/print.js')}\nglobalThis.servantCardCode = servantCardCode;`, sandbox);
  return sandbox;
}

test('an html column prints its content, not its markup', () => {
  const { printCellText } = reportsContext();
  const fraction = '<span class="fraction" dir="ltr">3 / 8</span>';
  assert.equal(printCellText({ key: 'subjects', html: true }, fraction), fraction, 'الكسر يُطبع كما هو');
  const button = '<button class="btn" onclick="openStudentFile(\'S1\')">ملف الدارس</button>';
  assert.equal(printCellText({ key: 'open', html: true }, button), button, 'الزر يُطبع كما هو');
});

test('a plain column is still escaped: a value cannot inject markup into the sheet', () => {
  const { printCellText } = reportsContext();
  assert.equal(printCellText({ key: 'name' }, '<b>اسم</b>'), '&lt;b&gt;اسم&lt;/b&gt;');
  assert.equal(printCellText({ key: 'name' }, 'محمد'), 'محمد');
  assert.equal(printCellText({ key: 'name' }, null), '—', 'الفراغ شرطة لا فراغًا');
});

test('the servant card prints the code, and says so plainly when there is none', () => {
  const { servantCardCode } = printContext();
  assert.equal(servantCardCode({ code: 'SRV-001', id: 'uid_long_document_id' }), 'SRV-001');
  assert.equal(servantCardCode({ id: 'uid_long_document_id' }), 'لم يُسجَّل', 'معرّف المستند ليس كودًا');
  assert.equal(servantCardCode({ code: '   ' }), 'لم يُسجَّل');
  assert.equal(servantCardCode(null), 'لم يُسجَّل');
});
