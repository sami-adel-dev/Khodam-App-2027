/* قراءات محصورة بالأدوار: التطبيق لا يطلب من Firestore مجموعة لا تسمح بها قواعد
   الدور، ولا يُظهر تنبيه فشل قراءة لمن لا يملك الشاشة أصلاً.
   الحالة التي دفعت هذا الاختبار: تسجيل دخول «أمين مساعد» كان يقرأ backupDelegations
   على كل تحميل فيُرفض بـ permission-denied ويظهر توست «تعذر قراءة تفويضات النسخ الاحتياطي». */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const LOAD_CALLS = [
  'getStudents', 'getServants', 'getAttendance', 'getServantsAttendance', 'getVisitationNotes',
  'getSettings', 'getEvaluations', 'getExams', 'getLogs', 'getPriests', 'getAdmins', 'getGraduates',
  'getAuthorizationRequests', 'getBackupDelegations', 'getSensitiveAuditLogs'
];
const LISTENERS = [
  'listenToStudents', 'listenToServants', 'listenToAttendance', 'listenToServantsAttendance',
  'listenToEvaluations', 'listenToExams', 'listenToVisitationNotes', 'listenToPriests', 'listenToAdmins',
  'listenToAuthorizationRequests', 'listenToGraduates', 'listenToAnnouncements', 'listenToNotifications',
  'listenToTasks'
];

function memoryStorage() {
  const store = new Map();
  return {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
}

/* عنصر DOM وهمي: بعض دوال helpers.js (showLoading/showToast) تلمس document مباشرة. */
function fakeElement(id, toasts) {
  return {
    id,
    style: {},
    className: '',
    textContent: '',
    innerHTML: '',
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild: el => { if (id === 'toastContainer') toasts.push({ message: el.textContent, type: el.className }); },
    remove() {},
    setAttribute() {},
    addEventListener() {}
  };
}

function fakeDocument(toasts) {
  return {
    getElementById: id => fakeElement(id, toasts),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => fakeElement('created', toasts),
    body: { appendChild() {} }
  };
}

function createLoadContext(user) {
  const calls = [];
  const toasts = [];
  const DB = {};
  LOAD_CALLS.forEach(name => {
    DB[name] = async (...args) => { calls.push({ name, args }); return []; };
  });
  LISTENERS.forEach(name => { DB[name] = () => () => {}; });

  const context = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Error,
    Promise,
    navigator: { onLine: true },
    localStorage: memoryStorage(),
    setTimeout: () => 0,
    document: fakeDocument(toasts),
    renderApp() {},
    normalizeSubject: subject => subject,
    State: { currentUser: user, currentPage: 'dashboard' },
    ConnectionState: { update() {}, setSyncing() {} },
    AuthManager: { currentUid: user?.data?.uid || 'uid_test' },
    DB
  });

  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  vm.runInContext(read('public/js/core/app-data.js'), context);

  return { context, calls, toasts, AppData: vm.runInContext('AppData', context) };
}

const USERS = {
  assistant: {
    type: 'admin',
    role: 'assistant_service_manager',
    data: { uid: 'uid_assistant', name: 'أمين مساعد', role: 'assistant_service_manager', adminRole: ['assistant_service_manager'], assignmentType: 'assistant_secretary' }
  },
  manager: {
    type: 'admin',
    role: 'service_manager',
    data: { uid: 'uid_manager', name: 'أمين خدمة', role: 'service_manager', adminRole: ['service_manager'], assignmentType: 'service_secretary' }
  },
  priest: {
    type: 'admin',
    role: 'priest',
    data: { uid: 'uid_priest', name: 'أبونا', role: 'priest', adminRole: ['priest'] }
  },
  developer: {
    type: 'admin',
    role: 'dev',
    data: { uid: 'uid_dev', name: 'مطور', role: 'dev', adminRole: ['dev'] }
  },
  student: {
    type: 'student',
    role: 'student',
    data: { uid: 'uid_student', name: 'دارس', role: 'student', id: 'S1' }
  }
};

const calledNames = calls => calls.map(call => call.name);

test('الأمين المساعد لا يطلب تفويضات النسخ ولا سجل العمليات الحساسة ولا طلبات الصلاحيات', async () => {
  const { AppData, calls } = createLoadContext(USERS.assistant);
  await AppData.loadAll();
  const names = calledNames(calls);
  assert.equal(names.includes('getBackupDelegations'), false, 'backupDelegations must not be read for the assistant role');
  assert.equal(names.includes('getSensitiveAuditLogs'), false, 'sensitiveAuditLogs must not be read for the assistant role');
  assert.equal(names.includes('getAuthorizationRequests'), false, 'authorizationRequests must not be read for the assistant role');
  /* بقية بيانات لوحة التحكم تُقرأ كما هي: التضييق على الثلاثة فقط. */
  assert.equal(names.includes('getStudents'), true);
  assert.equal(names.includes('getServants'), true);
  assert.equal(names.includes('getAttendance'), true);
});

test('أمين خدمة إعداد خدام يقرأ سجل العمليات وطلبات الصلاحيات، ولا يطلب تفويضات النسخ', async () => {
  const { AppData, calls } = createLoadContext(USERS.manager);
  await AppData.loadAll();
  const names = calledNames(calls);
  assert.equal(names.includes('getSensitiveAuditLogs'), true);
  assert.equal(names.includes('getAuthorizationRequests'), true);
  assert.equal(names.includes('getBackupDelegations'), false, 'no manager screen renders backup delegations, so the read is not needed');
});

test('الأب الكاهن والمطور يقرآن تفويضات النسخ مع تفعيل التنبيه', async () => {
  for (const key of ['priest', 'developer']) {
    const { AppData, calls } = createLoadContext(USERS[key]);
    await AppData.loadAll();
    const call = calls.find(item => item.name === 'getBackupDelegations');
    assert.ok(call, `${key} must read backupDelegations`);
    assert.equal(call.args[0]?.notify, true, `${key} owns the delegations screen, so the failure warning stays on`);
  }
});

test('الدارس لا يقرأ أي مجموعة من مجموعات الموظفين', async () => {
  const { AppData, calls } = createLoadContext(USERS.student);
  await AppData.loadAll();
  const names = calledNames(calls);
  ['getPriests', 'getAdmins', 'getGraduates', 'getAuthorizationRequests', 'getBackupDelegations', 'getSensitiveAuditLogs']
    .forEach(name => assert.equal(names.includes(name), false, `${name} must not run for a student`));
});

function createDelegationContext({ user, failure }) {
  const toasts = [];
  const connection = [];
  const context = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Error,
    Promise,
    localStorage: memoryStorage(),
    showToast: (message, type) => toasts.push({ message, type }),
    State: { currentUser: user },
    ConnectionState: { update: value => connection.push(value), markReadFailure: () => connection.push('read-failed'), setSyncing() {} },
    AuthManager: { currentUid: user?.data?.uid || 'uid_test' },
    db: {},
    collection: name => ({ name }),
    doc: () => ({}),
    getDocs: async () => { throw failure; }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/services/database.service.js'), context);
  return { context, toasts, connection, DB: vm.runInContext('DB', context) };
}

test('فشل قراءة تفويضات النسخ لا يُظهر تنبيهاً حين لا يطلبها صاحب الشاشة', async () => {
  const { DB, toasts, connection } = createDelegationContext({
    user: USERS.assistant,
    failure: { code: 'permission-denied' }
  });
  const result = await DB.getBackupDelegations();
  assert.deepEqual(result, []);
  assert.deepEqual(toasts, [], 'no toast for a role without the delegations screen');
  assert.deepEqual(connection, [], 'the connection indicator must not be flipped by an optional read');
});

test('فشل قراءة تفويضات النسخ يُعلن لصاحب الشاشة (الأب الكاهن)', async () => {
  const { DB, toasts, connection } = createDelegationContext({
    user: USERS.priest,
    failure: { code: 'permission-denied' }
  });
  await DB.getBackupDelegations({ notify: true });
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].message, /تعذر قراءة تفويضات النسخ الاحتياطي/);
  /* فشل قراءة يُعلَن كفشل قراءة، لا كانقطاع شبكة: الشريط يقول «تعذر التحميل»
     بدل أن يدّعي أن الجهاز غير متصل. */
  assert.deepEqual(connection, ['read-failed']);
});

function createWorkflowsContext({ user, setSettings }) {
  /* showToast الحقيقي في helpers.js يبني عنصراً داخل #toastContainer،
     فنلتقط الرسائل من هناك بدل استبدال الدالة. */
  const toasts = [];
  const container = {
    appendChild: el => { toasts.push({ message: el.textContent, type: el.className }); }
  };
  const context = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Error,
    Promise,
    RegExp,
    setTimeout: () => 0,
    localStorage: memoryStorage(),
    document: fakeDocument(toasts),
    State: { currentUser: user, currentPage: 'dashboard' },
    AppData: { settings: { currentWeek: 3 } },
    DB: { setSettings, setSettingsConfirmed: setSettings },
    /* المخزن هو كاتب الإعدادات الآن: يُحاكى بكتابة المفتاح وحده */
    SettingsStore: {
      currentVersion: settings => String((settings || {}).settingsVersion || '0'),
      set: async (key, value) => { await setSettings({ ...(vm.runInContext('AppData.settings', context) || {}), [key]: value }); vm.runInContext('AppData.settings', context)[key] = value; return { key, value }; }
    },
    RateLimiter: { getLoginLockRemainingMs: () => 0, checkAction: () => ({ allowed: true }), resetLoginAttempts() {}, recordLoginFailure() {} },
    AttendanceEngine: { policy: () => ({}) },
    renderApp() {}
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  vm.runInContext(read('public/js/services/workflows.js'), context);
  return { context, toasts, changeWeek: vm.runInContext('changeWeek', context), AppData: vm.runInContext('AppData', context) };
}

test('تعذر حفظ الأسبوع يُعالج برسالة ولا يترك رفضاً غير معالج ولا يغيّر الأسبوع في الذاكرة', async () => {
  const { toasts, changeWeek, AppData } = createWorkflowsContext({
    user: USERS.manager,
    setSettings: async () => { const error = new Error('Missing or insufficient permissions'); error.code = 'permission-denied'; throw error; }
  });
  await changeWeek(7);
  assert.equal(AppData.settings.currentWeek, 3, 'the in-memory week must roll back when the write is refused');
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].message, /تعذر حفظ الأسبوع الحالي/);
});

test('حفظ الأسبوع الناجح يمرّ كما كان', async () => {
  let saved = null;
  const { toasts, changeWeek, AppData } = createWorkflowsContext({
    user: USERS.manager,
    setSettings: async settings => { saved = settings.currentWeek; }
  });
  await changeWeek(9);
  assert.equal(saved, 9);
  assert.equal(AppData.settings.currentWeek, 9);
  assert.deepEqual(toasts, []);
});
