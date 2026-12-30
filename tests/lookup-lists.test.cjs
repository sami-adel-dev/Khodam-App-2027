/* القوائم المنسدلة: مصدر واحد في الإعدادات، والفورمات تقرأ منه، والحذف سحب لا إزالة.
   بيانات اختبار فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext(settings = {}) {
  const sandbox = { console, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.__settings = settings;
  vm.runInContext(`
    globalThis.AppData = { settings: __settings, students: [], graduates: [], subjects: [] };
    globalThis.State = { currentUser: null, activeTab: {} };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

test('every list-driven field has one registered list with a label and a place', () => {
  const ctx = createContext();
  const lists = run(ctx, `LOOKUP_LISTS.map(list => ({ key: list.key, label: list.label, where: list.where, defaults: Array.from(list.defaults) }))`);
  const keys = Array.from(lists).map(list => list.key);
  ['schoolYears', 'batchYears', 'trainingYears', 'books', 'genders', 'deaconRanks', 'deaconLadder',
    'statuses', 'statusReasons', 'graduationNames', 'graduationStatuses', 'registrationSystems', 'retryTerms']
    .forEach(key => assert.ok(keys.includes(key), `القائمة ${key} مسجلة`));
  lists.forEach(list => {
    assert.ok(list.label, `للقائمة ${list.key} اسم`);
    assert.ok(list.where, `وللقائمة ${list.key} موضع استخدام`);
  });
});

test('with no settings saved, the lists fall back to today\'s options so nothing changes', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => ({
    statuses: Array.from(SystemConfig.statuses()),
    books: Array.from(SystemConfig.books()),
    years: Array.from(SystemConfig.trainingYears()),
    school: Array.from(SystemConfig.schoolYears()),
    deacon: Array.from(Helpers.getDeaconRanks('')),
    genders: Array.from(Helpers.getGenders()),
    graduation: Array.from(Helpers.getGraduationStatuses())
  }))()`);
  assert.ok(Array.from(out.statuses).includes('نشط'));
  assert.deepEqual(Array.from(out.books), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
  assert.deepEqual(Array.from(out.years), ['السنة الأولى', 'السنة الثانية']);
  assert.ok(Array.from(out.school).includes('الصف الأول الثانوي'));
  assert.ok(Array.from(out.deacon).includes('أبصالطس'));
  assert.deepEqual(Array.from(out.genders), ['ذكر', 'أنثى']);
  assert.deepEqual(Array.from(out.graduation), ['مؤكد', 'قيد المراجعة']);
});

test('a saved list replaces the built-in options everywhere, in the saved order', () => {
  const ctx = createContext({
    lookups: {
      statuses: { active: ['نشط', 'متوقف مؤقتًا', 'خريج'], retired: [] },
      graduationStatuses: { active: ['معتمد من الأب الكاهن', 'قيد المراجعة'], retired: [] },
      genders: { active: ['ذكر', 'أنثى'], retired: [] }
    }
  });
  const out = run(ctx, `(() => ({
    statuses: Array.from(SystemConfig.statuses()),
    graduation: Array.from(Helpers.getGraduationStatuses()),
    helper: Array.from(Helpers.getStudentStatuses())
  }))()`);
  assert.deepEqual(Array.from(out.statuses), ['نشط', 'متوقف مؤقتًا', 'خريج'], 'الترتيب المحفوظ هو الترتيب المعروض');
  assert.deepEqual(Array.from(out.graduation), ['معتمد من الأب الكاهن', 'قيد المراجعة']);
  assert.deepEqual(Array.from(out.helper), ['نشط', 'متوقف مؤقتًا', 'خريج']);
});

test('a deleted option is retired: out of new entry, still shown on the record that uses it', () => {
  const ctx = createContext({
    lookups: { statuses: { active: ['نشط', 'خريج'], retired: ['منقطع', 'مؤجل'] } }
  });
  const out = run(ctx, `(() => ({
    active: Array.from(SystemConfig.lookupActive('statuses')),
    forNewStudent: Array.from(Helpers.lookupValues('statuses', '')),
    forOldRecord: Array.from(Helpers.lookupValues('statuses', 'منقطع')),
    unrelatedRecord: Array.from(Helpers.lookupValues('statuses', 'نشط'))
  }))()`);
  assert.deepEqual(Array.from(out.active), ['نشط', 'خريج']);
  assert.deepEqual(Array.from(out.forNewStudent), ['نشط', 'خريج'], 'المسحوب لا يظهر في الإدخال الجديد');
  assert.ok(Array.from(out.forOldRecord).includes('منقطع'), 'ويبقى ظاهرًا لمن سجله منقطع');
  assert.equal(Array.from(out.forOldRecord).filter(value => value === 'منقطع').length, 1, 'مرة واحدة فقط');
  assert.deepEqual(Array.from(out.unrelatedRecord), ['نشط', 'خريج']);
});

test('the forms read the lists instead of hard-coded arrays', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(!students.includes("'أبصالطس'"), 'رتبة الشماسية لم تعد مكتوبة في الفورم');
  assert.ok(!students.includes('<option value="ذكر">'), 'النوع لم يعد مكتوبًا في الفورم');
  assert.ok(!students.includes('<option value="جديد">نظام جديد</option>'), 'نظام التسجيل من القائمة');
  assert.ok(!students.includes('placeholder="خريج نيروز - 2024"'), 'أصناف التخرج من القائمة');
  assert.ok(students.includes("Helpers.getDeaconRanks('')"), 'الرتب تُقرأ من القائمة');
  assert.ok(students.includes('Helpers.getStatusReasons('), 'أسباب الانتقال من القائمة');
  assert.ok(students.includes('Helpers.getGraduationNames('), 'أصناف التخرج من القائمة');
  const graduates = read('public/js/modules/graduates.js');
  assert.ok(!graduates.includes("const GRADUATION_STATUSES = ["), 'حالة التخرج ليست مصفوفة ثابتة');
  assert.ok(graduates.includes('Helpers.getGraduationStatuses('), 'وتُقرأ من القائمة');
});

test('the settings screen offers add, rename, reorder, retire and restore for every list', () => {
  const admin = read('public/js/modules/admin.js');
  ['addLookupOption', 'moveLookupOption', 'retireLookupOption', 'restoreLookupOption', 'saveLookup', 'renderLookupSettingsCard']
    .forEach(name => assert.ok(admin.includes(`function ${name}`), `${name} موجودة`));
  assert.ok(admin.includes("lookups: { ...(before.lookups || {}), [key]: { active, retired } }"), 'الحفظ لكل قائمة على حدة');
  const dashboard = read('public/js/ui/admin-dashboard.js');
  assert.ok(dashboard.includes("key: 'lookups'"), 'تبويب القوائم المنسدلة موجود');
  assert.ok(dashboard.includes('renderLookupSettingsCard()'), 'ويُعرض الكارت');
});
