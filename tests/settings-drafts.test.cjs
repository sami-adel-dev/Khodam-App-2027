/* طابور اعتماد تغييرات الإعدادات: المسار (مساعد → أمين → أب كاهن)، ومن يحق له
   الاقتراح والتحويل والقرار، والكتابة لا تحدث إلا عند الاعتماد. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');
const src = read('public/js/services/settings-draft.service.js');

function load() {
  const sandbox = {
    console,
    Helpers: { escapeHtml: v => String(v ?? '') },
    AppData: { settingsDrafts: [] },
    State: { currentUser: null },
    SettingsRegistry: { get: () => ({ label: 'x', type: 'number', scope: 'global' }), validate: () => ({ ok: true }), keys: () => ['totalWeeks'] },
    db: {}, doc: () => ({}), setDoc: async () => {},
    DB: { setSettingsConfirmed: async () => {}, addLog: async () => {} }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${src}\nglobalThis.SettingsDraft = SettingsDraft;`, sandbox);
  return sandbox;
}

test('the route depends on who proposed: assistant needs the manager, manager goes to the priest', () => {
  const box = load();
  assert.equal(box.SettingsDraft.route('assistant_service_manager'), 'pending_manager');
  assert.equal(box.SettingsDraft.route('service_manager'), 'pending_priest');
  assert.equal(box.SettingsDraft.route('priest'), 'pending_priest');
});

test('only the assistant, the manager, the priest and the developer may propose', () => {
  const box = load();
  const allowed = ['assistant_service_manager', 'service_manager', 'priest', 'dev'].map(role => box.SettingsDraft.canPropose({ role }));
  const denied = ['servant', 'student', 'admin'].map(role => box.SettingsDraft.canPropose({ role }));
  assert.deepEqual(allowed, [true, true, true, true]);
  assert.deepEqual(denied, [false, false, false]);
});

test('forwarding is the manager (or the priest); the decision is the priest alone', () => {
  const box = load();
  assert.equal(box.SettingsDraft.canForward({ role: 'service_manager' }), true);
  assert.equal(box.SettingsDraft.canForward({ role: 'assistant_service_manager' }), false);
  assert.equal(box.SettingsDraft.canDecide({ role: 'service_manager' }), false);
  assert.equal(box.SettingsDraft.canDecide({ role: 'assistant_service_manager' }), false);
  assert.equal(box.SettingsDraft.canDecide({ role: 'priest' }), true);
});

test('approving writes the value once, through the settings gate, and names both people', () => {
  const body = src.slice(src.indexOf('async function approve('), src.indexOf('async function reject('));
  assert.ok(body.includes('DB.setSettingsConfirmed(patch)'), 'الكتابة عند الاعتماد فقط');
  assert.ok(body.indexOf('canDecide(user)') < body.indexOf('setSettingsConfirmed'), 'الصلاحية تُفحص قبل الكتابة');
  assert.ok(body.includes('اقترحه'), 'السجل يذكر من اقترح ومن اعتمد');
  const proposeBody = src.slice(src.indexOf('async function propose('), src.indexOf('async function forward('));
  assert.ok(!proposeBody.includes('setSettingsConfirmed'), 'الاقتراح لا يكتب القيمة');
});

test('the draft screen is reachable from the approval centre', () => {
  const centre = read('public/js/services/approval-center.service.js');
  assert.ok(centre.includes('SettingsDraft.renderPanel(user)'), 'لوحة الطلبات داخل مركز الاعتمادات');
  assert.ok(centre.indexOf('SettingsDraft.renderPanel(user)') < centre.lastIndexOf('`;'), 'تُعرض مع المركز لا في شاشة منفصلة');
});

test('the collection has rules for create, forward and decision, and nobody else reads it', () => {
  const rules = read('firebase/firestore.rules');
  const at = rules.indexOf('match /settingsDrafts/');
  assert.ok(at > 0, 'المجموعة لها قاعدة');
  const block = rules.slice(at, at + 2200);
  assert.ok(block.includes('allow read: if activeUserV2()'), 'القراءة لأدوارها');
  /* المنشئ يُقرأ من users/{uid}.role لا من admins/{uid}: المساعد لا يملك سجل إدارة */
  assert.ok(block.includes('isAssistantV2() || isServiceManagerV2() || isPriestV2() || isDeveloperV2()'), 'من ينشئ');
  assert.ok(block.includes('request.resource.data.proposedById == request.auth.uid'), 'المنشئ يوقّع باسمه');
  assert.ok(block.includes("request.resource.data.status in ['approved', 'rejected']"), 'القرار بقيمتين');
  assert.ok(block.includes('isPriestV2()'), 'القرار للأب الكاهن');
  assert.ok(block.includes('allow delete: if false'), 'لا حذف');
});

/* مين بيوصله إشعار الاعتماد: صاحب الطلب دايمًا، ثم من يمسّه الإعداد */
function loadWith({ affects = [], signal = false, termRunning = false, students = [], servants = [] } = {}) {
  const sandbox = {
    console,
    Helpers: { escapeHtml: v => String(v ?? '') },
    AppData: { settingsDrafts: [], settings: { activeTermId: 'T1' }, students, servants },
    State: { currentUser: null },
    SettingsRegistry: {
      get: () => ({ label: 'x', type: 'number', scope: 'global' }),
      validate: () => ({ ok: true }),
      keys: () => ['totalWeeks'],
      affectsOf: () => affects,
      studentSignalFor: () => signal
    },
    TermSettings: {
      isLocked: () => termRunning,
      catalog: () => [{ id: 'T1' }],
      termStarted: () => termRunning
    },
    db: {}, doc: () => ({}), setDoc: async () => {},
    DB: { setSettingsConfirmed: async () => {}, addLog: async () => {} }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${src}\nglobalThis.SettingsDraft = SettingsDraft;`, sandbox);
  return sandbox;
}

test('the proposer always hears the decision; servants and students only when the key reaches them', () => {
  const draft = { key: 'totalWeeks', proposedById: 'uid-asst', scope: '' };
  const both = loadWith({ affects: ['students', 'servants'], signal: true, termRunning: true, students: [{ uid: 'u-s1', status: 'دارس حالي' }], servants: [{ uid: 'u-srv1' }] });
  assert.deepEqual(Array.from(both.SettingsDraft.approvalRecipients(draft)), ['uid-asst', 'u-srv1', 'u-s1']);

  const servantsOnly = loadWith({ affects: ['servants'], signal: false, termRunning: true, students: [{ uid: 'u-s1' }], servants: [{ uid: 'u-srv1' }] });
  assert.deepEqual(Array.from(servantsOnly.SettingsDraft.approvalRecipients(draft)), ['uid-asst', 'u-srv1']);

  const nobody = loadWith({ affects: [], signal: false, termRunning: true, students: [{ uid: 'u-s1' }], servants: [{ uid: 'u-srv1' }] });
  assert.deepEqual(Array.from(nobody.SettingsDraft.approvalRecipients(draft)), ['uid-asst'], 'إعداد شكلي: صاحب الطلب وحده');
});

test('students are not notified before the term starts, nor for a key that changes no result', () => {
  const draft = { key: 'totalWeeks', proposedById: 'uid-asst' };
  const beforeStart = loadWith({ affects: ['students', 'servants'], signal: true, termRunning: false, students: [{ uid: 'u-s1' }], servants: [] });
  assert.deepEqual(Array.from(beforeStart.SettingsDraft.approvalRecipients(draft)), ['uid-asst'], 'قبل بداية الترم مفيش إشعار للدارسين');

  const noSignal = loadWith({ affects: ['students', 'servants'], signal: false, termRunning: true, students: [{ uid: 'u-s1' }], servants: [] });
  assert.deepEqual(Array.from(noSignal.SettingsDraft.approvalRecipients(draft)), ['uid-asst'], 'إعداد مش بيغيّر نتيجة ولا حضور: مفيش إشعار للدارسين');
});

test('a book-scoped request reaches the students of that book only, and dropped students are left out', () => {
  const box = loadWith({
    affects: ['students'], signal: true, termRunning: true,
    students: [
      { uid: 'u-s1', studyBook: 'الكتاب الأول', status: 'دارس حالي' },
      { uid: 'u-s2', studyBook: 'الكتاب الثاني', status: 'دارس حالي' },
      { uid: 'u-s3', studyBook: 'الكتاب الأول', status: 'منسحب' }
    ]
  });
  assert.deepEqual(Array.from(box.SettingsDraft.studentsPool({ scope: 'الكتاب الأول' })), ['u-s1'], 'كتاب واحد: دارسوه فقط، والمستبعد لا يُشعر');
  assert.deepEqual(Array.from(box.SettingsDraft.studentsPool({ scope: '' })), ['u-s1', 'u-s2'], 'بلا تحديد كتاب: كل دارسي الترم النشط');
});

test('the queue shows the Arabic name only: the technical key stays in the record', () => {
  const panel = src.slice(src.indexOf('function renderPanel('), src.indexOf('function openProposeModal('));
  assert.ok(!panel.includes('<th>المفتاح</th>'), 'عمود المفتاح مش في الجدول');
  assert.ok(!panel.includes('<code>'), 'ولا يُعرض المفتاح بين علامات كود');
  assert.ok(panel.includes('item.label || item.key'), 'الاسم العربي هو المعروض');
  const propose = src.slice(src.indexOf('async function propose('), src.indexOf('async function forward('));
  assert.ok(propose.includes('id, key,'), 'المفتاح لسه بيتسجل في الطلب نفسه');
  assert.ok(panel.includes('roleLabel(item.proposedByRole)'), 'الدور يظهر بالعربية مش بكوده');
});
