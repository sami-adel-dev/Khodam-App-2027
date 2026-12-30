/* «الحضور» بند ظاهر في قائمة الخادم وحده (قرار سامي، ٢٧ ديسمبر ٢٠٢٦).
   الحارس: البند بابٌ مختصر لشاشة الحضور داخل «الدارسين» — يقود إلى موضع موجود
   فعلًا، ولا يظهر لدور آخر، ولا يفتح بندًا بلا شاشة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot(servantData) {
  const context = vm.createContext({
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, RegExp, Error, Promise,
    document: { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener: () => {}, createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }) },
    window: {},
    State: { currentUser: { type: 'servant', role: 'servant', data: servantData }, activeTab: {}, currentPage: 'dashboard', getTab: () => '', getDashTab: () => '' },
    AppData: { students: [], servants: [], admins: [], priests: [] }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  vm.runInContext(read('public/js/ui/servant-dashboard.js'), context);
  return context;
}

const withAttendance = { uid: 'u1', name: 'خادم', role: 'servant', active: true, permissions: { attendance: { view: true, edit: true } } };
const withoutAttendance = { uid: 'u2', name: 'خادم', role: 'servant', active: true, permissions: {} };

test('الخادم الذي يسجّل الحضور يرى «الحضور» بندًا ظاهرًا، وبابُه يشير إلى شاشة الحضور نفسها', () => {
  const context = boot(withAttendance);
  const nav = vm.runInContext('buildServantNav(State.currentUser.data)', context);
  const item = nav.find(entry => entry.key === 'attendance');
  assert.ok(item, 'البند موجود في قائمة الخادم');
  assert.equal(item.label, 'الحضور');
  assert.deepEqual(
    JSON.parse(JSON.stringify(item.alias)),
    { group: 'students_group', tab: 'active_students', sub: 'attendance' },
    'الباب يقود إلى شاشة الحضور داخل «الدارسين»، لا إلى نسخة ثانية'
  );
  const target = nav.find(entry => entry.key === item.alias.group);
  assert.ok(target, 'المجموعة التي يقود إليها البند موجودة في نفس القائمة');
  const sub = (target.tabs || []).find(tab => tab.key === item.alias.tab)?.subTabs?.some(inner => inner.key === item.alias.sub);
  assert.equal(sub, true, 'التبويب الفرعي المقصود موجود، فلا يفتح البند شاشة فارغة');
});

test('الخادم الذي لا يملك الحضور لا يرى البند', () => {
  const context = boot(withoutAttendance);
  const nav = vm.runInContext('buildServantNav(State.currentUser.data)', context);
  assert.equal(nav.some(entry => entry.key === 'attendance'), false, 'لا بند بلا صلاحية');
});

test('باقي الأدوار: الحضور يبقى داخل «الدارسين»، ولا بند مستقل باسمه', () => {
  const context = boot(withAttendance);
  vm.runInContext(read('public/js/ui/admin-dashboard.js'), context);
  vm.runInContext(read('public/js/ui/priest-dashboard.js'), context);
  vm.runInContext(read('public/js/ui/service-manager-dashboard.js'), context);
  const priestNav = vm.runInContext('PRIEST_NAV.map(item => item.key)', context);
  const managerNav = vm.runInContext('SERVICE_MANAGER_NAV.map(item => item.key)', context);
  assert.equal(Array.from(priestNav).includes('attendance'), false, 'قائمة الأب: الحضور داخل الدارسين');
  assert.equal(Array.from(managerNav).includes('attendance'), false, 'قائمة أمين الخدمة: الحضور داخل الدارسين');
  /* القائمة الرئيسية تعرف ترتيب البند الجديد بعد «الدارسين» مباشرة */
  const navigation = read('public/js/ui/navigation.js');
  const order = navigation.slice(navigation.indexOf('const SIDEBAR_MAIN_ORDER'), navigation.indexOf('const SIDEBAR_LABELS'));
  assert.ok(order.indexOf("'students_group'") < order.indexOf("'attendance'"), 'الحضور بعد الدارسين');
  assert.ok(order.indexOf("'attendance'") < order.indexOf("'servants_group'"), 'وقبل الخدام');
});
