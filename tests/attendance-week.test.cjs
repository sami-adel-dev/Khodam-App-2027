/* الأسبوع في شاشات الحضور: يُحسب من تواريخ الترم لا من عدّاد عام مشترك.
   عدّاد خاطئ يعني حضورًا مسجّلًا على أسبوع غلط، وحكمًا غلط في النتيجة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function boot(settings = {}) {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise, RegExp, isNaN, parseFloat, parseInt };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js',
    'public/js/services/term-settings.service.js', 'public/js/engines/attendance.engine.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`globalThis.AppData = { settings: ${JSON.stringify({
    termCatalog: [], activeTermId: '', currentWeek: 1, ...settings
  })}, students: [], attendance: [] };`, sandbox);
  return sandbox;
}
const run = (ctx, code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));

const term = {
  id: 'T2', termLabel: 'الترم الثاني', academicYear: '2026 / 2027', studyBook: 'الكتاب الثاني',
  startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت'
};

test('the week comes from the term dates, not from the global counter', () => {
  const ctx = boot({ termCatalog: [term], activeTermId: 'T2', currentWeek: 15 });
  const at = Date.parse('2027-01-23T12:00:00'); // سبت ثالث
  assert.equal(run(ctx, `AttendanceEngine.currentWeek(${at})`), 3, '٩ و١٦ و٢٣ يناير = الأسبوع ٣');
});

test('a stale global counter cannot move the week', () => {
  const ctx = boot({ termCatalog: [term], activeTermId: 'T2', currentWeek: 40 });
  const at = Date.parse('2027-02-06T12:00:00');
  assert.equal(run(ctx, `AttendanceEngine.currentWeek(${at})`), 5);
});

test('a term without dates falls back to the stored counter', () => {
  const ctx = boot({ termCatalog: [{ ...term, startDate: '', endDate: '' }], activeTermId: 'T2', currentWeek: 7 });
  assert.equal(run(ctx, `AttendanceEngine.currentWeek(${Date.parse('2027-01-23T12:00:00')})`), 7);
});

test('before the term starts the key stays week one, not zero', () => {
  const ctx = boot({ termCatalog: [term], activeTermId: 'T2', currentWeek: 9 });
  assert.equal(run(ctx, `AttendanceEngine.currentWeek(${Date.parse('2027-01-01T12:00:00')})`), 1);
});

test('after the term ends the week stops at the last week', () => {
  const ctx = boot({ termCatalog: [term], activeTermId: 'T2', currentWeek: 9 });
  const week = run(ctx, `AttendanceEngine.currentWeek(${Date.parse('2027-09-01T12:00:00')})`);
  assert.ok(week > 0 && week <= 25, 'لا يتجاوز أسابيع الترم');
});

test('the attendance screens read the derived week, not settings.currentWeek', () => {
  ['public/js/ui/admin-dashboard.js', 'public/js/ui/servant-dashboard.js'].forEach(file => {
    const source = read(file);
    assert.ok(source.includes('AttendanceEngine.currentWeek()'), `${file}: يستخدم الأسبوع المشتق`);
    assert.ok(!/attendanceOpenWeek\([^)]*settings\.currentWeek/.test(source), `${file}: لا عدّاد عام في اختيار الأسبوع`);
  });
});
