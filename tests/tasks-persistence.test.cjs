/* المهام والإعلانات تُكتب في Firestore، والشاشة لا تقول «تم» قبل تأكيد الخادم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function boot({ failCommit = false } = {}) {
  const committed = [];
  const sets = [];
  const sandbox = { console, setTimeout, clearTimeout, showToast() {}, showLoading() {}, hideLoading() {} };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  sandbox.db = { fake: true };
  sandbox.doc = (database, collectionName, id) => ({ collectionName, id });
  sandbox.writeBatch = () => {
    const ops = [];
    return {
      set: (ref, data) => { ops.push({ ref, data }); sets.push({ collection: ref.collectionName, id: ref.id, data }); },
      commit: async () => {
        if (failCommit) throw new Error('permission-denied');
        committed.push(ops.map(op => `${op.ref.collectionName}/${op.ref.id}`));
        return true;
      }
    };
  };
  sandbox.setDoc = async (ref, data) => {
    if (failCommit) throw new Error('permission-denied');
    committed.push([`${ref.collectionName}/${ref.id}`]);
    return true;
  };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/utils/helpers.js', 'public/js/services/notification-task-center.service.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = {
      students: [{ id: 'S1', uid: 'uid_s1', name: 'مارك', batchYear: '2026', classGroup: '2026', studyBook: 'الكتاب الأول' }],
      servants: [], admins: [{ id: 'M1', uid: 'uid_m1', name: 'أ/ بولس', role: 'service_manager' }],
      priests: [], announcements: [], notifications: [], tasks: [], taskRecipients: [], sensitiveAuditLogs: [],
      getStaffDirectory() { return []; }
    };
    globalThis.State = { currentUser: null, activeTab: {} };
    Helpers.isDeveloper = u => u?.role === 'developer' || u?.role === 'dev';
    Helpers.isFatherPriest = d => d?.role === 'priest';
    Helpers.isServiceManager = d => d?.role === 'service_manager';
    Helpers.getServantClassGroups = d => Array.isArray(d?.classGroups) ? d.classGroups : [];
    globalThis.manager = { type: 'admin', role: 'service_manager', data: AppData.admins[0] };
    globalThis.NotificationTaskCenter = NotificationTaskCenter;
  `, sandbox);
  return { sandbox, committed, sets, NTC: sandbox.NotificationTaskCenter, AppData: sandbox.AppData };
}

test('creating a task writes the task and every recipient record to Firestore', async () => {
  const box = boot();
  const { task, recipients, write } = box.NTC.createTask(box.sandbox.manager, {
    title: 'متابعة الحضور',
    description: 'راجع غياب الدارس',
    requiredActionType: 'attendance_review',
    targetUids: ['uid_s1'],
    publishNow: true
  });
  assert.equal(recipients.length, 1, 'سجل مستلم واحد');
  await write;
  const written = box.committed.flat();
  assert.ok(written.includes(`tasks/${task.id}`), 'المهمة كُتبت');
  assert.ok(written.includes(`taskRecipients/${recipients[0].id}`), 'سجل المستلم كُتب');
});

test('a failed write rejects, and the task does not stay on screen', async () => {
  const box = boot({ failCommit: true });
  const created = box.NTC.createTask(box.sandbox.manager, {
    title: 'مهمة ستفشل', targetUids: ['uid_s1'], publishNow: true
  });
  assert.equal(box.AppData.tasks.length, 1, 'ظهرت للعرض فورًا');
  await assert.rejects(created.write, /تعذر حفظ المهمة/);
  assert.equal(box.AppData.tasks.length, 0, 'وتراجعت عن العرض بعد الفشل');
  assert.equal(box.AppData.taskRecipients.length, 0);
});

test('completing a task writes the recipient row, and reverts the status if the write fails', async () => {
  const ok = boot();
  const created = ok.NTC.createTask(ok.sandbox.manager, { title: 'مهمة', targetUids: ['uid_s1'], publishNow: true });
  await created.write;
  const done = ok.NTC.completeTaskByAction(created.task.id, 'uid_s1', { actionType: 'acknowledgement', refId: created.task.id });
  await done.write;
  assert.ok(ok.committed.flat().includes(`taskRecipients/${created.recipients[0].id}`), 'سجل الإكمال كُتب');

  const bad = boot({ failCommit: true });
  const task = bad.NTC.createTask(bad.sandbox.manager, { title: 'مهمة', targetUids: ['uid_s1'], publishNow: true });
  /* ننجح الإنشاء محليًا ثم نفشل الإكمال: نعيد ضبط العداد */
  bad.sandbox.AppData.tasks.push(task.task);
  bad.sandbox.AppData.taskRecipients.push(task.recipients[0]);
  const attempt = bad.NTC.completeTaskByAction(task.task.id, 'uid_s1', { actionType: 'acknowledgement', refId: task.task.id });
  await assert.rejects(attempt.write, /تعذر تسجيل إكمال المهمة/);
  assert.notEqual(task.recipients[0].status, 'completed', 'لا يبقى «تم» بلا سجل');
});

test('the student screen lists only their own tasks and waits for the server before saying done', () => {
  const dash = read('public/js/ui/student-dashboard.js');
  assert.ok(dash.includes("case 'tasks': return renderStudentTasks(s)"), 'تبويب المهام موجود');
  assert.ok(dash.includes('AppData.taskRecipients'), 'الحالة تُقرأ من سجل المستلم');
  assert.ok(dash.includes('targetUids.map(String).includes'), 'المهام تُفلتر على صاحبها');
  assert.ok(dash.includes('await result.write'), 'الإكمال ينتظر تأكيد الكتابة');
  const nav = read('public/js/ui/navigation.js');
  assert.ok(nav.includes("{ key: 'tasks', label: 'المهام'"), 'المهام في قائمة الدارس');
  const db = read('public/js/services/database.service.js');
  assert.ok(db.includes('listenToTaskRecipients'), 'استعلام سجلات المستلمين موجود');
  assert.ok(db.includes("where('recipientUid', '==', uid)"), 'الدارس يقرأ سجله وحده');
  const appData = read('public/js/core/app-data.js');
  assert.ok(appData.includes('DB.listenToTaskRecipients'), 'AppData تتعبأ من السجلات');
});

test('announcements are filtered by scope, not by «published» alone', () => {
  const dash = read('public/js/ui/student-dashboard.js');
  assert.ok(dash.includes('isAnnouncementVisibleToUser'), 'النطاق يُفحص قبل العرض');
});

test('the audit log shows the Arabic setting name, not the technical path', () => {
  const sandbox = {
    console,
    SettingsRegistry: { get: key => (key === 'settingsUpdatedAt' ? { label: 'تاريخ آخر تحديث' } : (key === 'totalWeeks' ? { label: 'عدد أسابيع الترم' } : null)) }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('public/js/core/constants.js'), sandbox, { filename: 'constants.js' });
  vm.runInContext(`${read('public/js/core/system-config.js')}\nglobalThis.SystemConfig = SystemConfig;`, sandbox);
  assert.equal(sandbox.SystemConfig._settingLabel('settingsUpdatedAt'), 'تاريخ آخر تحديث');
  assert.equal(sandbox.SystemConfig._settingLabel('totalWeeks'), 'عدد أسابيع الترم');
  assert.equal(sandbox.SystemConfig._settingLabel('unknownKey'), 'unknownKey', 'والمجهول يبقى كما هو');
});
