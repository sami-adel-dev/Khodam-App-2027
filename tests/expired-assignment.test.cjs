/* التكليف يحكم نفسه بتواريخه: بعد تاريخ النهاية، أو بعد الإنهاء اليدوي، أو بعد تقديم تاريخ
   النهاية، يعود صاحب التكليف إلى دوره الأصلي في الشاشات والقرارات، ولو بقيت حقول الدور
   مكتوبة في السجل للتاريخ. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function createContext() {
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
    State: { currentUser: null }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  return context;
}

const day = offsetDays => {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return date.toISOString().slice(0, 10);
};

const ADMIN_BASE = {
  name: 'خادم مُكلَّف',
  role: 'service_manager',
  adminRole: ['service_manager'],
  assignmentType: 'service_secretary',
  collectionName: 'admins'
};

const withAssignment = assignment => ({ ...ADMIN_BASE, roleAssignments: [assignment] });

const CASES = {
  'انتهى تاريخه ولم يمسّه أحد': withAssignment({ id: 'a1', role: 'service_manager', startDate: day(-60), endDate: day(-1), active: true, status: 'active' }),
  'أُنهي يدوياً': withAssignment({ id: 'a1', role: 'service_manager', startDate: day(-60), endDate: day(-10), active: false, status: 'revoked' }),
  'قُدّم تاريخ نهايته': withAssignment({ id: 'a1', role: 'service_manager', startDate: day(-60), endDate: day(-1), active: true, status: 'active' }),
  'ما زال سارياً': withAssignment({ id: 'a1', role: 'service_manager', startDate: day(-10), endDate: day(30), active: true, status: 'active' }),
  'بلا نهاية (مستمر)': withAssignment({ id: 'a1', role: 'service_manager', startDate: day(-10), endDate: '', active: true, status: 'active' }),
  'لم يبدأ بعد': withAssignment({ id: 'a1', role: 'service_manager', startDate: day(5), endDate: day(40), active: true, status: 'active' })
};

test('التكليف المنتهي لا يمنح الدور ولا الصلاحيات ولا الاسم القيادي', () => {
  const helpers = vm.runInContext('Helpers', createContext());
  for (const label of ['انتهى تاريخه ولم يمسّه أحد', 'أُنهي يدوياً', 'قُدّم تاريخ نهايته', 'لم يبدأ بعد']) {
    const record = CASES[label];
    assert.equal(helpers.isRoleAssignmentLive(record.roleAssignments[0]), false, label);
    assert.equal(helpers.getServantAdminRoles(record).length, 0, label);
    assert.equal(helpers.isServiceManager(record), false, `${label}: isServiceManager`);
    assert.equal(helpers.canManageRoleAssignments(record), false, `${label}: canManageRoleAssignments`);
    assert.equal(helpers.getRoleDisplay(record).key, 'servant', `${label}: label`);
    assert.equal(helpers.getStaffAccountType(record), 'servant', `${label}: account type`);
    assert.equal(helpers.getEffectiveStaffType({ type: 'admin', role: 'service_manager', data: record }), 'servant', `${label}: effective type`);
  }
});

test('التكليف الساري وحده يمنح الدور', () => {
  const helpers = vm.runInContext('Helpers', createContext());
  for (const label of ['ما زال سارياً', 'بلا نهاية (مستمر)']) {
    const record = CASES[label];
    assert.equal(helpers.isRoleAssignmentLive(record.roleAssignments[0]), true, label);
    assert.equal(helpers.getServantAdminRoles(record).join(','), 'service_manager', label);
    assert.equal(helpers.isServiceManager(record), true, label);
    assert.equal(helpers.getRoleDisplay(record).key, 'service_manager', label);
    assert.equal(helpers.getEffectiveStaffType({ type: 'admin', role: 'service_manager', data: record }), 'admin', label);
  }
});

test('سجل قديم بلا تكليفات يحتفظ بدوره، وسجل الخادم يظهر خادماً لا «إدارة نظام»', () => {
  const helpers = vm.runInContext('Helpers', createContext());
  const legacy = { name: 'أمين قديم', role: 'service_manager', adminRole: ['service_manager'], assignmentType: 'service_secretary' };
  assert.equal(helpers.isServiceManager(legacy), true);
  assert.equal(helpers.getRoleDisplay(legacy).key, 'service_manager');
  const servantWithDuty = { name: 'خادم', role: 'servant', adminRole: ['attendance_supervisor'], roleAssignments: [{ id: 'x', role: 'attendance_supervisor', startDate: day(-30), endDate: null, active: true }] };
  assert.equal(helpers.getRoleDisplay(servantWithDuty).key, 'servant');
  assert.equal(helpers.getEffectiveStaffType({ type: 'servant', role: 'servant', data: servantWithDuty }), 'servant');
});

test('الأمين المساعد ينتهي دوره بالتاريخ مثل الأمين', () => {
  const helpers = vm.runInContext('Helpers', createContext());
  const record = {
    name: 'أمين مساعد سابق',
    role: 'assistant_service_manager',
    adminRole: ['assistant_service_manager'],
    assignmentType: 'assistant_secretary',
    roleAssignments: [{ id: 'a1', role: 'assistant_service_manager', startDate: day(-40), endDate: day(-3), active: true }]
  };
  assert.equal(helpers.isAssistant(record), false);
  assert.equal(helpers.getRoleDisplay(record).key, 'servant');
});

test('إنهاء التكليف يكتب الإسقاط كاملاً بلا merge ويُعيد الحساب إلى خادم', () => {
  const source = read('public/js/modules/servants.js');
  const endBlock = source.slice(source.indexOf('async function endServantRoleAssignment'), source.indexOf('async function approveAssistantProposal'));
  assert.match(endBlock, /Helpers\.isRoleAssignmentLive\(a\)/, 'الإنهاء يحسب التكليفات الحيّة بتاريخها');
  assert.match(endBlock, /profileUpdate\.role = 'servant'/, 'إنهاء آخر تكليف قيادي يُعيد الحساب إلى خادم');
  assert.match(endBlock, /profileCollection = COLLECTIONS\.SERVANTS/);
  assert.match(endBlock, /endDate: originalEnd && originalEnd < today \? originalEnd : today/, 'الإنهاء اليدوي يسري فوراً');
  assert.doesNotMatch(endBlock, /AUTHORIZATIONS, targetUid\), \{[\s\S]*?\}, \{ merge: true \}/, 'كتابة الإسقاط لا تستخدم merge فتُبقي نوافذ قديمة');
});
