/* الأب الكاهن لا يقف في طابور نفسه: لا شاشة تُنشئ له طلب اعتماد لا يستطيع اعتماده. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

test('the graduation screen offers the priest اعتماد التخرج, not a request he cannot decide', () => {
  const graduates = read('public/js/modules/graduates.js');
  const readyRow = graduates.slice(graduates.indexOf('const readyRows ='), graduates.indexOf('function raiseFromScreen'));
  assert.ok(readyRow.includes('isPriest'), 'الصف يعرف من يقرأه');
  assert.ok(readyRow.includes("label: 'اعتماد التخرج'"), 'وللأب زر الاعتماد');
  assert.ok(readyRow.includes("label: 'رفع طلب تخرج'"), 'ولغيره زر الرفع كما هو');
  assert.ok(graduates.includes('if (canApproveGraduation(actor)) {'), 'ورفع الطلب يرفض الأب صراحةً');
});

test('an exception case is never raised by the priest, and says why', () => {
  const screen = read('public/js/ui/service-manager-dashboard.js');
  const start = screen.indexOf('function escalateCaseToPriest(');
  const body = screen.slice(start, start + 900);
  assert.ok(body.includes('Helpers.isFatherPriest'), 'التصعيد يعرف الأب');
  assert.ok(body.includes('لا شيء يُرسل للاعتماد'), 'ويقول له لماذا لا شيء يُرسل');
});

test('the exam schedule screen tells the priest his save was an approval', () => {
  const ui = read('public/js/modules/exam-schedule.js');
  assert.ok(ui.includes('saved.selfApproved'), 'الرسالة تتبع المسار');
  assert.ok(ui.includes('اعتُمد ونُشر باسمك'), 'وتقول إنه اعتُمد باسمه');
});
