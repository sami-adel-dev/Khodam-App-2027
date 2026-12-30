/* مستمعو Firestore: كل مستمع يُغلق عند الخروج، والبدء لنفس المستخدم لا يكرّره.
   قبل كده كانت دوال الإغلاق تُرمى، فتتراكم المستمعات مع كل تحميل وتبقى بعد الخروج. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function load() {
  const opened = [];
  const closed = [];
  const DB = {};
  [
    'listenToStudents', 'listenToServants', 'listenToPriests', 'listenToAdmins',
    'listenToAuthorizationRequests', 'listenToGraduates', 'listenToServantsAttendance',
    'listenToAttendance', 'listenToEvaluations', 'listenToExams', 'listenToVisitationNotes',
    'listenToAnnouncements', 'listenToNotifications', 'listenToApprovalRequests',
    'listenToSettings', 'listenToExamSchedules', 'listenToTermSettings',
    'listenToApprovalHistory', 'listenToTasks'
  ].forEach(name => {
    DB[name] = () => {
      const id = opened.length + 1;
      opened.push({ name, id });
      return () => closed.push(id);
    };
  });
  const sandbox = {
    console,
    CURRICULUM_SUBJECTS_DEFAULT: [],
    STAGES_DEFAULT: [],
    State: { currentUser: null, currentPage: 'home' },
    Helpers: {
      isDeveloper: () => false,
      isFatherPriest: () => false,
      isServiceManager: () => false,
      hasMatrixPermission: () => true,
      canEditStudents: () => false,
      canRecordServantAttendance: () => false,
      canReadApprovalRequests: () => true
    },
    renderApp: () => {},
    DB
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${fs.readFileSync(path.join(root, 'public/js/core/app-data.js'), 'utf8')}\nglobalThis.AppData = AppData;`, sandbox);
  return { AppData: sandbox.AppData, DB, opened, closed, sandbox };
}

test('starting twice for the same user opens no second set of listeners', () => {
  const box = load();
  box.sandbox.State.currentUser = { type: 'admin', data: { uid: 'u1', role: 'service_manager' } };
  box.AppData.startRealtimeListeners();
  const first = box.opened.length;
  assert.ok(first > 0, 'المستمعون فُتحوا');
  box.AppData.startRealtimeListeners();
  assert.equal(box.opened.length, first, 'لا تكرار لنفس المستخدم');
  /* مستخدم آخر: تُغلق القديمة وتُفتح جديدة */
  box.sandbox.State.currentUser = { type: 'admin', data: { uid: 'u2', role: 'service_manager' } };
  box.AppData.startRealtimeListeners();
  assert.equal(box.closed.length, first, 'مستمعات المستخدم الأول أُغلقت');
  assert.ok(box.opened.length > first, 'ومستمعات جديدة فُتحت');
});

test('every listener is closed on stop, and a new user gets a fresh set', () => {
  const box = load();
  const app = box.AppData;
  app.startRealtimeListeners();
  const openedFirst = box.opened.length;
  const closedNow = app.stopRealtimeListeners();
  assert.equal(closedNow, openedFirst, 'كل مقبض إغلاق نُفّذ');
  assert.equal(box.closed.length, openedFirst);
  /* بعد الإغلاق، بدء جديد يفتح مجموعة جديدة */
  app.startRealtimeListeners();
  assert.equal(box.opened.length, openedFirst * 2);
});

test('the AppData object keeps the unsubscribe handles it is given', () => {
  const box = load();
  const app = box.AppData;
  let closed = 0;
  app._track(() => { closed += 1; });
  assert.equal(app._listenerUnsubs.length, 1, 'المقبض محفوظ');
  app.stopRealtimeListeners();
  assert.equal(closed, 1, 'ويُغلق عند الإيقاف');
  assert.equal(app._listenerUnsubs.length, 0, 'والقائمة تُفرَّغ');
});

test('logging out closes the listeners before signing out', () => {
  const state = fs.readFileSync(path.join(root, 'public/js/core/state.js'), 'utf8');
  const logout = state.slice(state.indexOf('async logout()'), state.indexOf('setTab(tab)'));
  assert.ok(logout.includes('stopRealtimeListeners'), 'الخروج يغلق المستمعين');
  assert.ok(logout.indexOf('stopRealtimeListeners') < logout.indexOf('signOut'), 'قبل تسجيل الخروج');
});
