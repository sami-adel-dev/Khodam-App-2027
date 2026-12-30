/* منتقي التاريخ المشترك: تقويم واحد لكل حقول التاريخ في النظام.
   هذه الاختبارات تحمي الحساب الخالص (شبكة الشهر، نطاق السنوات، الحدود، قراءة
   التاريخ المكتوب) لأن أي خطأ فيه يجعل اختيار التاريخ يعطي يومًا آخر. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workspace = path.join(__dirname, '..');

function load() {
  const context = vm.createContext({ console });
  vm.runInContext(
    `${fs.readFileSync(path.join(workspace, 'public/js/utils/date-format.js'), 'utf8')}
globalThis.DateFmt = DateFmt;
globalThis.DatePicker = DatePicker;`,
    context
  );
  return context;
}

test('the shared calendar builds a correct month grid, Sunday first in Arabic', () => {
  const { DatePicker, DateFmt } = load();
  assert.equal(DatePicker.daysInMonth(2027, 2), 28);
  assert.equal(DatePicker.daysInMonth(2028, 2), 29);
  assert.equal(DatePicker.daysInMonth(2026, 12), 31);

  // 1 يناير 2027 جمعة (5)، فيسبقها خمس خلايا فراغ
  assert.equal(DatePicker.firstWeekday(2027, 1), 5);
  const cells = DatePicker.monthCells(2027, 1);
  assert.equal(cells.length, 5 + 31);
  assert.equal(cells[0], '');
  assert.equal(cells[4], '');
  assert.equal(cells[5], '2027-01-01');
  assert.equal(cells[35], '2027-01-31');

  assert.equal(DatePicker.WEEKDAYS.length, 7);
  assert.equal(DatePicker.WEEKDAYS[0], 'أحد');
  assert.equal(DateFmt.AR_MONTHS.length, 12);
  assert.equal(DateFmt.AR_MONTHS[0], 'يناير');
});

test('the year list and the day bounds follow the field min/max', () => {
  const { DatePicker } = load();
  DatePicker.min = '';
  DatePicker.max = '2026-12-17';
  const range = DatePicker.yearRange();
  assert.ok(range.low <= 1988, 'a 1988 birth date must be reachable from the year list');
  assert.equal(range.high, 2026);
  assert.equal(DatePicker.allowed('1988-06-30'), true);
  assert.equal(DatePicker.allowed('2026-12-17'), true);
  assert.equal(DatePicker.allowed('2026-12-18'), false);

  DatePicker.min = '2026-12-16';
  assert.equal(DatePicker.allowed('2026-12-15'), false);
  assert.equal(DatePicker.allowed('2026-12-16'), true);
});

test('a month step rolls the year over in both directions', () => {
  const { DatePicker } = load();
  DatePicker.min = '';
  DatePicker.max = '';
  DatePicker.view = { year: 2026, month: 12 };
  DatePicker.paint = () => {};
  DatePicker.setView(2026, 13);
  assert.equal(DatePicker.view.year, 2027);
  assert.equal(DatePicker.view.month, 1);
  DatePicker.setView(2027, 0);
  assert.equal(DatePicker.view.year, 2026);
  assert.equal(DatePicker.view.month, 12);
});

test('typed dates keep the ISO stored format and impossible days are refused', () => {
  const { DateFmt } = load();
  assert.equal(DateFmt.parseDmy('30/06/1988'), '1988-06-30');
  assert.equal(DateFmt.parseDmy('1/5/2027'), '2027-05-01');
  assert.equal(DateFmt.parseDmy('29/02/2028'), '2028-02-29');
  assert.equal(DateFmt.parseDmy('29/02/2027'), '', '2027 is not a leap year');
  assert.equal(DateFmt.parseDmy('31/02/2027'), '', 'February has no 31st');
  assert.equal(DateFmt.parseDmy('31/04/2027'), '', 'April has no 31st');
  assert.equal(DateFmt.parseDmy('32/01/2027'), '');
  assert.equal(DateFmt.parseDmy('05/13/2027'), '');
  assert.equal(DateFmt.parseDmy('abc'), '');
  assert.equal(DateFmt.iso('1988-06-30'), '1988-06-30');
  assert.equal(DateFmt.dmy('1988-06-30'), '30/06/1988');
});
