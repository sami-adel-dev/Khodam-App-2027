/* مقام الحضور: إجمالي محاضرات الترم من تقويمه، لا المحاضرات التي صادف أنها سُجِّلت.
   العطل الذي دفعه: دارس عليه محاضرة واحدة مسجَّلة كان يُقرأ «الحضور الفعلي ١٠٠٪»
   في ترم كامل لم يبدأ، لأن المقام كان المحاضرات المسجَّلة وحدها.
   القاعدة من قواعد الخدمة: محاضرتان كل سبت، والترم من تاريخ بدايته إلى نهايته. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const TERM = { id: 'T2', termLabel: 'الترم الثاني', studyBook: 'الكتاب الثاني', academicYear: '2026/2027', startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت' };

function boot({ settings = {}, withTermSettings = true } = {}) {
  const context = vm.createContext({
    console, JSON, Object, Array, String, Number, Boolean, Date, Math, Promise, Set, Map, Error,
    parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    AppData: { settings: { termCatalog: [TERM], ...settings } }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/core/system-config.js'), context);
  if (withTermSettings) vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.TermSettings = TermSettings;`, context);
  vm.runInContext(`${read('public/js/engines/attendance.engine.js')}\n;globalThis.AttendanceEngine = AttendanceEngine;`, context);
  return context.AttendanceEngine;
}

const present = (studentId, week) => ({ studentId, week, lecture: 1, status: 'present', type: 'attendance', termId: 'T2' });

test('محاضرة واحدة مسجَّلة لا تعني ١٠٠٪: المقام إجمالي محاضرات الترم', () => {
  const engine = boot();
  const total = engine.configuredLectureCount('T2');
  assert.equal(total, 50, '٢٥ سبتًا × محاضرتين');
  const result = engine.calculate([present('s1', 1)], 's1', 'T2');
  assert.equal(result.held, 50, 'المحاضرات المحتسبة كل الترم');
  assert.equal(result.percentage, 2, 'حاضر واحد من ٥٠');
});

test('الأسابيع المستثناة تُخصم من إجمالي المحاضرات', () => {
  const engine = boot();
  const plain = engine.configuredLectureCount('T2');
  const context = vm.createContext({
    console, JSON, Object, Array, String, Number, Boolean, Date, Math, Promise, Set, Map, Error,
    parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    AppData: { settings: { termCatalog: [{ ...TERM, excludedWeeks: ['2027-01-16', '2027-02-13'] }] } }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/core/system-config.js'), context);
  vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.TermSettings = TermSettings;`, context);
  vm.runInContext(`${read('public/js/engines/attendance.engine.js')}\n;globalThis.AttendanceEngine = AttendanceEngine;`, context);
  const withExcluded = context.AttendanceEngine.configuredLectureCount('T2');
  assert.equal(withExcluded, plain - 4, 'أسبوعان مستثنيان = ٤ محاضرات أقل');
});

test('المحاضرات الملغاة تُخصم، والمحاضرة المسجَّلة تبقى محتسبة', () => {
  const engine = boot();
  const result = engine.calculate([
    present('s1', 1),
    { studentId: 's1', week: 2, lecture: 1, status: 'cancelled', type: 'attendance', termId: 'T2' }
  ], 's1', 'T2');
  assert.equal(result.held, 49, '٥٠ ناقص المحاضرة الملغاة');
});

test('بلا تقويم للترم يبقى السلوك القديم: المحاضرات المسجَّلة', () => {
  const engine = boot({ settings: { termCatalog: [] } });
  assert.equal(engine.configuredLectureCount('T2'), 0, 'لا تقويم ولا عدد محفوظ');
  const result = engine.calculate([present('s1', 1)], 's1', 'T2');
  assert.equal(result.percentage, 100, 'المسجَّل وحده هو المتاح');
});

test('بوابة الـ٦٥٪ تستخدم نفس المقام: النقاط تُقسم على محاضرات الترم', () => {
  const engine = boot();
  const records = [present('s1', 1)];
  const attendance = engine.calculate(records, 's1', 'T2');
  const points = engine.termPoints(records, 'T2', attendance.held);
  const oneLecture = engine.termPoints(records, 'T2', 1);
  assert.ok(points.max > oneLecture.max, 'مقام البوابة اتسع مع مقام الحضور');
  assert.ok(points.points === oneLecture.points, 'ونقاطه لم تتغيّر — المحاضرات غير المسجَّلة لا تُحسب حضورًا');
});

test('تاريخ نهاية قبل البداية لا يُخترع له عدد محاضرات', () => {
  const context = vm.createContext({
    console, JSON, Object, Array, String, Number, Boolean, Date, Math, Promise, Set, Map, Error,
    parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    AppData: { settings: { termCatalog: [{ ...TERM, endDate: '2026-06-27' }] } }
  });
  vm.runInContext(read('public/js/core/constants.js'), context);
  vm.runInContext(read('public/js/core/system-config.js'), context);
  vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.TermSettings = TermSettings;`, context);
  vm.runInContext(`${read('public/js/engines/attendance.engine.js')}\n;globalThis.AttendanceEngine = AttendanceEngine;`, context);
  assert.equal(context.AttendanceEngine.configuredLectureCount('T2'), 0, 'تواريخ مقلوبة = صفر، لا رقم مخترع');
});
