/* اعتماد النوتة الروحية: العميل يجب أن يطابق القاعدة بالضبط.
   القاعدة (visitation_notes / spiritualMonthlyNotes) تعتمد على:
     مشغّل عام (كاهن أو مطور أو أدمن)  أو  تفويض اعتماد نهائي سارٍ يغطي نطاق السجل.
   صلاحية spiritualNotes.approve في المصفوفة وحدها لا تعتمد شيئاً، فلا يجوز أن تُظهر الزر. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const day = offset => new Date(Date.now() + offset * 86400000).toISOString();

function createContext(finalApprovalDelegation = null) {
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
    AppData: { finalApprovalDelegation },
    State: { currentUser: null }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/engines/authorization.engine.js'), context);
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  return context;
}

const helpersWith = delegation => vm.runInContext('Helpers', createContext(delegation));

const DELEGATION = uid => ({
  uid,
  active: true,
  status: 'active',
  startDateTs: day(-5),
  endDateTs: day(5),
  classGroups: [],
  subjects: []
});

test('الأب الكاهن وحده يعتمد بلا تفويض، والمطور والأدمن لا يعتمدان', () => {
  const helpers = helpersWith(null);
  assert.equal(helpers.canApproveSpiritualNotes({ role: 'priest', adminRole: ['priest'] }), true);
  assert.equal(helpers.canApproveSpiritualNotes({ role: 'dev' }), false, 'المطوّر ليس معتمِدًا');
  assert.equal(helpers.canApproveSpiritualNotes({ role: 'developer' }), false);
  assert.equal(helpers.canApproveSpiritualNotes({ role: 'admin' }), false, 'أدمن المنصة ليس معتمِدًا');
});

test('أمين الخدمة لا يعتمد بصلاحية المصفوفة وحدها، مطابقةً للقاعدة', () => {
  const helpers = helpersWith(null);
  const manager = {
    uid: 'M1', role: 'service_manager', adminRole: ['service_manager'],
    permissions: { spiritualNotes: { view: true, create: true, edit: true, approve: true } }
  };
  assert.equal(helpers.canApproveSpiritualNotes(manager), false);
  assert.equal(helpers.canApproveSpiritualNotes(manager, { classGroup: 'السنة الأولى' }), false);
});

test('خادم بصلاحية approve بلا تفويض لا يعتمد', () => {
  const helpers = helpersWith(null);
  const servant = { uid: 'S1', role: 'servant', adminRole: ['spiritual_supervisor'], permissions: { spiritualNotes: { approve: true } } };
  assert.equal(helpers.canApproveSpiritualNotes(servant), false);
});

test('تفويض اعتماد نهائي سارٍ يمنح الاعتماد داخل نطاقه فقط', () => {
  const helpers = helpersWith(DELEGATION('S1'));
  const servant = { uid: 'S1', role: 'servant', permissions: { spiritualNotes: { approve: true } } };
  assert.equal(helpers.canApproveSpiritualNotes(servant, { classGroup: 'السنة الأولى' }), true);
  const scoped = helpersWith({ ...DELEGATION('S1'), classGroups: ['السنة الأولى'] });
  assert.equal(scoped.canApproveSpiritualNotes(servant, { classGroup: 'السنة الثانية' }), false);
  assert.equal(scoped.canApproveSpiritualNotes(servant, { classGroup: 'السنة الأولى' }), true);
});

test('التفويض المنتهي أو الموقوف أو لصاحب آخر لا يعتمد', () => {
  const servant = { uid: 'S1', role: 'servant' };
  const expired = helpersWith({ ...DELEGATION('S1'), endDateTs: day(-1) });
  assert.equal(expired.canApproveSpiritualNotes(servant), false);
  const inactive = helpersWith({ ...DELEGATION('S1'), active: false });
  assert.equal(inactive.canApproveSpiritualNotes(servant), false);
  const otherUser = helpersWith(DELEGATION('S2'));
  assert.equal(otherUser.canApproveSpiritualNotes(servant), false);
});

test('شاشة النوتة تقرأ التفويض من مجموعته الصحيحة وتستعمل نفس الشرط', () => {
  const dashboard = read('public/js/ui/admin-dashboard.js');
  assert.match(dashboard, /Helpers\.canApproveSpiritualNotes\(user\.data \|\| \{\}, Helpers\.finalApprovalContext\(student\)\)/);
  assert.doesNotMatch(dashboard, /AppData\.backupDelegations \|\| \[\]\)\.filter\(d => String\(d\.uid/);
  const appData = read('public/js/core/app-data.js');
  assert.match(appData, /DB\.getFinalApprovalDelegation\(selfUid\)/);
  const db = read('public/js/services/database.service.js');
  assert.match(db, /COLLECTIONS\.FINAL_APPROVAL_DELEGATIONS/);
});

test('من لا يعتمد يرى إرسال للاعتماد لا زر اعتماد', () => {
  const helpers = helpersWith(null);
  const manager = {
    uid: 'M1', role: 'service_manager', adminRole: ['service_manager'],
    permissions: { spiritualNotes: { view: true, create: true, edit: true, approve: true } }
  };
  assert.equal(helpers.noteApprovalAction(manager, { classGroup: 'السنة الأولى' }), 'request');
  assert.equal(helpers.noteApprovalAction({ role: 'priest', adminRole: ['priest'] }), 'approve');
  assert.equal(helpers.noteApprovalAction({ role: 'servant', permissions: { spiritualNotes: { approve: true } } }), 'request');
  assert.equal(helpers.noteApprovalAction({ role: 'servant', permissions: { spiritualNotes: { create: true } } }), 'request');
  const delegate = helpersWith(DELEGATION('S1'));
  assert.equal(delegate.noteApprovalAction({ uid: 'S1', role: 'servant' }, { classGroup: 'السنة الأولى' }), 'approve');
  const scopedDelegate = helpersWith({ ...DELEGATION('S1'), classGroups: ['السنة الأولى'] });
  /* خارج نطاق تفويضه: لا اعتماد، لكنه يرفع طلباً */
  assert.equal(scopedDelegate.noteApprovalAction({ uid: 'S1', role: 'servant' }, { classGroup: 'السنة الثانية' }), 'request');
});

test('شاشة النوتة تعرض إجراءً واحداً من نفس الدالة', () => {
  const dashboard = read('public/js/ui/admin-dashboard.js');
  assert.match(dashboard, /function noteActionFor\(student\)[\s\S]{0,200}Helpers\.noteApprovalAction/);
  assert.match(dashboard, /noteActionFor\(s\) === 'approve'/);
  assert.match(dashboard, /noteActionFor\(s\) === 'request'/);
  assert.match(dashboard, /noteActionFor\(student\) === 'request'/, 'modal offers the request action');
  assert.doesNotMatch(dashboard, /canSubmitMonthlyNotesForApproval\(\) && pending/, 'no second, separate submit path in the table');
});
