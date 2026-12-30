/* الانقطاع: فترة يتوقف فيها الحضور فلا تُحسب غيابًا، والعدّاد يكمل بعد الرجوع. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function load() {
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${fs.readFileSync(path.join(root, 'public/js/services/student-leave.service.js'), 'utf8')}\nglobalThis.StudentLeave = StudentLeave;`,
    sandbox
  );
  return sandbox.StudentLeave;
}

const student = leaves => ({ id: 'S1', name: 'دارس', leaves });

test('تسجيل انقطاع: تاريخ بداية وسبب، والرجوع المتوقع اختياري', () => {
  const Leave = load();
  const rows = Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: 'سفر', recordedBy: 'خادم' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].startDate, '2027-01-09');
  assert.equal(rows[0].endDate, '');
  assert.equal(rows[0].reason, 'سفر');
  assert.equal(rows[0].recordedBy, 'خادم');
});

test('بلا سبب أو بلا تاريخ لا يُسجَّل انقطاع', () => {
  const Leave = load();
  /* الخطأ يُرمى من سياق آخر: الفحص بالرسالة لا بـinstanceof */
  const says = pattern => error => pattern.test(String(error && error.message));
  assert.throws(() => Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: '  ' }), says(/سبب/));
  assert.throws(() => Leave.withNewPeriod(student([]), { reason: 'سفر' }), says(/بداية/));
  assert.throws(() => Leave.withNewPeriod(student([]), { startDate: '2027-01-09', returnExpected: '2027-01-01', reason: 'سفر' }), says(/الرجوع/));
});

test('انقطاع فوق انقطاع مفتوح مرفوض', () => {
  const Leave = load();
  const rows = Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: 'سفر' });
  assert.throws(() => Leave.withNewPeriod({ leaves: rows }, { startDate: '2027-01-20', reason: 'مرض' }),
    error => /منقطع بالفعل/.test(String(error && error.message)));
});

test('الرجوع يُغلق الفترة بتاريخه، والفترة المغلقة لا تمنع انقطاعًا جديدًا', () => {
  const Leave = load();
  const rows = Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: 'سفر' });
  const closed = Leave.withReturn({ leaves: rows }, '2027-02-06');
  assert.equal(closed[0].endDate, '2027-02-06');
  assert.equal(Leave.openPeriod({ leaves: closed }), null);
  const next = Leave.withNewPeriod({ leaves: closed }, { startDate: '2027-03-06', reason: 'مرض' });
  assert.equal(next.length, 2);
});

test('تاريخ رجوع يسبق البداية مرفوض', () => {
  const Leave = load();
  const rows = Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: 'سفر' });
  const says = pattern => error => pattern.test(String(error && error.message));
  assert.throws(() => Leave.withReturn({ leaves: rows }, '2027-01-01'), says(/يسبق/));
  assert.throws(() => Leave.withReturn({ leaves: [] }, '2027-01-01'), says(/لا يوجد انقطاع/));
});

test('أسابيع الترم الواقعة داخل الفترة هي وحدها المستبعدة', () => {
  const Leave = load();
  const rows = Leave.withReturn(
    { leaves: Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: 'سفر' }) },
    '2027-02-06'
  );
  /* أسبوع كل سبت من ٢ يناير */
  const weekDate = week => new Date(Date.UTC(2027, 0, 2) + (week - 1) * 7 * 86400000).toISOString().slice(0, 10);
  const weeks = Leave.weekNumbers({ leaves: rows }, 8, weekDate);
  assert.deepEqual(JSON.parse(JSON.stringify([...weeks])), [2, 3, 4, 5, 6]);
});

test('فترة مفتوحة تُستبعد حتى آخر الترم', () => {
  const Leave = load();
  const rows = Leave.withNewPeriod(student([]), { startDate: '2027-01-23', reason: 'مرض' });
  const weekDate = week => new Date(Date.UTC(2027, 0, 2) + (week - 1) * 7 * 86400000).toISOString().slice(0, 10);
  assert.deepEqual(JSON.parse(JSON.stringify([...Leave.weekNumbers({ leaves: rows }, 6, weekDate)])), [4, 5, 6]);
  assert.equal(Leave.isOnLeave({ leaves: rows }, '2027-05-01'), true);
  assert.equal(Leave.isOnLeave({ leaves: rows }, ''), true, 'بلا تاريخ: مفتوحة = منقطع');
});

test('فترة مغلقة لا تُعدّ انقطاعًا بعد تاريخ الرجوع', () => {
  const Leave = load();
  const rows = Leave.withReturn(
    { leaves: Leave.withNewPeriod(student([]), { startDate: '2027-01-09', reason: 'سفر' }) },
    '2027-02-06'
  );
  assert.equal(Leave.isOnLeave({ leaves: rows }, '2027-02-07'), false);
  assert.equal(Leave.coversDate({ leaves: rows }, '2027-02-06'), true, 'يوم الرجوع نفسه داخل الفترة');
  assert.equal(Leave.coversDate({ leaves: rows }, '2027-02-07'), false);
});

test('بلا فترات: لا استبعاد ولا استثناء', () => {
  const Leave = load();
  assert.deepEqual(JSON.parse(JSON.stringify([...Leave.weekNumbers(student([]), 8, () => '2027-01-09')])), []);
  assert.equal(Leave.isOnLeave(student([]), '2027-01-09'), false);
  assert.equal(Leave.periods({}).length, 0);
});

test('سطر الملف: من تاريخ إلى تاريخ والسبب، والمفتوحة تقول «حتى الآن»', () => {
  const Leave = load();
  assert.equal(Leave.describe({ startDate: '2027-01-09', endDate: '2027-02-06', reason: 'سفر' }), '2027-01-09 ← 2027-02-06 — سفر');
  assert.equal(Leave.describe({ startDate: '2027-01-09', reason: 'سفر' }), '2027-01-09 ← حتى الآن — سفر');
});
