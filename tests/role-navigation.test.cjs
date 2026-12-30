/* السايدبار: كل بند ظاهر يجب أن يفتح شاشة. الحالة التي دفعت هذا الاختبار: الأمين
   المساعد كان يرى «الحساب والإعدادات» و«إعدادات النظام» و«مركز التقارير» من قائمة
   أمين الخدمة، و`canAccessTab` تحذف التبويب فور اختياره، فيبقى على لوحته ويظن
   النظام معطلًا. الاختبار يقفل الباب: بند بلا مقصد يُفشل الاختبار. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function context({ role, adminRole = [], permissions = {} }) {
  const userData = { uid: 'u1', name: 'مستخدم', role, adminRole, permissions, active: true, accountStatus: 'active' };
  const ctx = vm.createContext({
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, RegExp, Error, Promise,
    document: { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener: () => {}, removeEventListener: () => {}, createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {} }), body: { appendChild() {}, classList: { add() {}, remove() {} } }, head: { appendChild() {} } },
    window: {},
    State: { currentUser: { type: role === 'student' ? 'student' : (role === 'servant' ? 'servant' : 'admin'), role, data: userData }, activeTab: {} },
    AppData: { students: [], servants: [], admins: [], priests: [] },
    AuthManager: { currentUid: 'u1' },
    UI: { iconAction: () => '', button: () => '' }
  });
  vm.runInContext(read('public/js/core/constants.js'), ctx);
  vm.runInContext(read('public/js/utils/helpers.js'), ctx);
  vm.runInContext(read('public/js/ui/admin-dashboard.js'), ctx);
  vm.runInContext(read('public/js/ui/priest-dashboard.js'), ctx);
  vm.runInContext(read('public/js/ui/service-manager-dashboard.js'), ctx);
  vm.runInContext(read('public/js/ui/servant-dashboard.js'), ctx);
  vm.runInContext(read('public/js/ui/app-shell.js'), ctx);
  ctx.__user = { type: State_type(role), role, data: userData };
  return ctx;
}
function State_type(role) {
  if (role === 'student') return 'student';
  if (role === 'servant') return 'servant';
  return 'admin';
}

const ROLES = {
  priest: { role: 'priest', adminRole: ['priest'] },
  amin: { role: 'service_manager', adminRole: ['service_manager'] },
  asst: { role: 'assistant_service_manager', adminRole: ['assistant_service_manager'] },
  servant: { role: 'servant' },
  student: { role: 'student' }
};

/* القائمة كما يراها الدور: نفس مصدر buildSidebar بلا DOM */
function navFor(ctx, key) {
  const { role } = ROLES[key];
  if (role === 'student') {
    return ['overview', 'academicFile', 'attendance', 'spiritualNote', 'coursework', 'exams', 'performance', 'account', 'help'].map(k => ({ key: k }));
  }
  if (role === 'servant') return vm.runInContext('buildServantNav(__user.data)', ctx);
  if (role === 'priest') return vm.runInContext('PRIEST_NAV', ctx);
  if (role === 'assistant_service_manager') return vm.runInContext('serviceManagerVisibleNav(__user.data)', ctx);
  return vm.runInContext('SERVICE_MANAGER_NAV', ctx);
}

for (const key of Object.keys(ROLES)) {
  test(`كل بند في سايدبار «${key}» يفتح شاشة: مقبول في canAccessTab وله مقصد`, () => {
    const ctx = context(ROLES[key]);
    const nav = navFor(ctx, key);
    assert.ok(nav.length > 0, 'القائمة ليست فارغة');
    const seen = new Set();
    for (const item of nav) {
      assert.ok(!seen.has(item.key), `بند مكرر: ${item.key}`);
      seen.add(item.key);
      const allowed = vm.runInContext('AppShell.canAccessTab(__user, __key)', Object.assign(ctx, { __key: item.key }));
      assert.equal(allowed, true, `«${item.label || item.key}» يظهر في السايدبار لكن canAccessTab ترفضه — سيبدو الزر ميتًا`);
    }
  });
}

test('بند بلا مقصد يُرفض: مفتاح مخترع لا يفتح شيئًا ولا يُقبل', () => {
  const ctx = context(ROLES.asst);
  const allowed = vm.runInContext('AppShell.canAccessTab(__user, "mystery_group")', Object.assign(ctx, { __key: 'mystery_group' }));
  assert.equal(allowed, false, 'مفتاح لا يقابله مقصد يجب أن يُرفض، وإلا مرّ بند ميت من الاختبار');
});

test('الأمين المساعد لا يرى ما لا يملكه: لا إعدادات نظام ولا تقارير ولا خدام بلا صلاحية', () => {
  const ctx = context(ROLES.asst);
  const keys = navFor(ctx, 'asst').map(g => g.key);
  assert.equal(keys.includes('system'), false);
  assert.equal(keys.includes('reports'), false);
  assert.equal(keys.includes('servants_group'), false);
  assert.equal(keys.includes('account'), true, 'صفحة الحساب تبقى: بها تغيير كلمة المرور');
});

test('أمين الخدمة يرى القائمة كاملة، والخادم لا يرى بنود الإدارة', () => {
  const managerKeys = navFor(context(ROLES.amin), 'amin').map(g => g.key);
  for (const k of ['students_group', 'servants_group', 'approvals_tasks', 'reports', 'system', 'account', 'help']) {
    assert.ok(managerKeys.includes(k), `أمين الخدمة يجب أن يرى ${k}`);
  }
  const servantKeys = navFor(context(ROLES.servant), 'servant').map(g => g.key);
  for (const k of ['system', 'reports', 'servants_group']) {
    assert.equal(servantKeys.includes(k), false, `الخادم لا يجب أن يرى ${k}`);
  }
});
