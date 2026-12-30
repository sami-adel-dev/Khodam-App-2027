/* اسم الدور في الشاشات يُقرأ من سجل الحساب نفسه (role + assignmentType + adminRole)،
   لا من اسم الشاشة. الحالة التي دفعت هذا الاختبار: أمين مساعد ظهر عنوان لوحته وشارة
   الهيدر «أمين خدمة إعداد خدام» لأن العنوان كان مكتوباً نصاً ثابتاً. */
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
    document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { onLine: true },
    State: { currentUser: null },
    showToast() {}
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  vm.runInContext(read('public/js/ui/app-shell.js'), context);
  return context;
}

const RECORDS = {
  assistant: {
    id: 'A1',
    name: 'جوسيانا روماني',
    role: 'assistant_service_manager',
    assignmentType: 'assistant_secretary',
    adminRole: ['service_supervisor', 'spiritual_supervisor', 'admin_control', 'assistant_service_manager']
  },
  manager: {
    id: 'M1',
    name: 'هاني أمين',
    role: 'service_manager',
    assignmentType: 'service_secretary',
    adminRole: ['service_manager']
  },
  /* سجل متناقض: الدور في users يقول أمين خدمة والتكليف المسجَّل أمين مساعد.
     التكليف هو المرجع، وهو ما يعرضه جدول الأدوار. */
  mismatched: {
    id: 'A2',
    name: 'سجل متناقض',
    role: 'service_manager',
    assignmentType: 'assistant_secretary',
    adminRole: ['assistant_service_manager']
  },
  priest: { id: 'P1', name: 'أبونا', role: 'priest', adminRole: ['priest'] },
  developer: { id: 'D1', name: 'مطور', role: 'dev', adminRole: ['dev'] },
  servant: { id: 'S1', name: 'خادم', role: 'servant' }
};

test('getRoleDisplay يسمّي الدور من سجل الحساب لا من اسم الشاشة', () => {
  const context = createContext();
  const helpers = vm.runInContext('Helpers', context);
  assert.equal(helpers.getRoleDisplay(RECORDS.assistant).label, 'أمين مساعد خدمة إعداد خدام');
  assert.equal(helpers.getRoleDisplay(RECORDS.manager).label, 'أمين خدمة إعداد خدام');
  assert.equal(helpers.getRoleDisplay(RECORDS.priest).label, 'الأب الكاهن');
  assert.equal(helpers.getRoleDisplay(RECORDS.developer).label, 'مطور النظام');
  assert.equal(helpers.getRoleDisplay(RECORDS.mismatched).label, 'أمين مساعد خدمة إعداد خدام');
  assert.equal(helpers.getRoleDisplay(RECORDS.servant), null);
});

test('شارة الهيدر تتبع الدور الفعلي للأمين المساعد', () => {
  const context = createContext();
  const shell = vm.runInContext('AppShell', context);
  const assistantMeta = shell.getRoleMeta({ type: 'admin', role: 'assistant_service_manager', data: RECORDS.assistant });
  assert.equal(assistantMeta.key, 'assistant_service_manager');
  assert.equal(assistantMeta.label, 'أمين مساعد خدمة إعداد خدام');
  const managerMeta = shell.getRoleMeta({ type: 'admin', role: 'service_manager', data: RECORDS.manager });
  assert.equal(managerMeta.key, 'service_manager');
  assert.equal(managerMeta.label, 'أمين خدمة إعداد خدام');
  const priestMeta = shell.getRoleMeta({ type: 'admin', role: 'priest', data: RECORDS.priest });
  assert.equal(priestMeta.key, 'priest');
});

test('أنواع الحساب في جدول الأدوار وصفحة بياناتي تتبع نفس القاعدة', () => {
  const context = createContext();
  const helpers = vm.runInContext('Helpers', context);
  assert.equal(helpers.getStaffAccountType(RECORDS.assistant), 'assistant_service_manager');
  assert.equal(helpers.getStaffAccountType(RECORDS.manager), 'service_manager');
  assert.equal(helpers.getStaffAccountType(RECORDS.mismatched), 'assistant_service_manager');
  assert.equal(helpers.getStaffAccountType(RECORDS.servant), 'servant');
});

test('عنوان لوحة أمين الخدمة لا يكتب اسم الدور نصاً ثابتاً', () => {
  const dashboard = read('public/js/ui/service-manager-dashboard.js');
  assert.match(dashboard, /لوحة \$\{roleDisplay\.label\}/, 'the dashboard title must come from the role record');
  assert.doesNotMatch(dashboard, /title: `[^`]*لوحة أمين خدمة إعداد خدام/, 'no hardcoded role name in the dashboard title');
});

test('هيدر لوحة الأب الكاهن يعكس الشاشة المفتوحة بلا اسم حساب', () => {
  const dashboard = read('public/js/ui/priest-dashboard.js');
  /* القرار المتّخذ في V4: الهيدر عنوان الشاشة، لا دور صاحبها ولا اسم الحساب */
  assert.match(dashboard, /function priestHeader/);
  assert.match(dashboard, /priest_home: \{ title: '⚖️ القرارات المطلوبة'/);
  assert.doesNotMatch(dashboard, /title: `\$\{roleDisplay\.icon\} لوحة/);
});
