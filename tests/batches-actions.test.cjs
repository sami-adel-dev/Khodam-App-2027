/* إجراءات صف الدفعة: اختيار وتعديل وحذف. الدفعة تجميع لا وعاء بيانات، فالحذف
   مايمسّش ترماتها ولا سجلّ أي دارس — لكنه بيفكّك سنة عليها دارسون، وده اللي
   الحماية بتمنعه. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot({ batches = [], terms = [] } = {}) {
  const sandbox = {
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, Promise, Error,
    AppData: { settings: { termCatalog: terms, academicStructure: { batches } } }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/core/academic-batches.js')}\n;globalThis.__B = AcademicBatches;`, sandbox);
  return sandbox.__B;
}

const term = (id, year) => ({ id, termLabel: id, studyBook: 'الكتاب الأول', academicYear: year, startDate: '2027-01-09', endDate: '2027-06-26' });
const explicit = (id, year, termIds) => ({ id, name: year, academicYear: year, termIds, status: 'active' });
const yearOf = student => String(student?.enrolmentBatch || '');

test('حذف دفعة يشيلها من القائمة المحفوظة وحدها، ويرجّع الباقي كما هو', () => {
  const B = boot();
  const batches = [explicit('b1', '2026/2027', ['T1']), explicit('b2', '2027/2028', ['T2'])];
  const next = B.withoutBatch(batches, 'b1');
  assert.equal(next.length, 1);
  assert.equal(next[0].id, 'b2');
});

test('الدفعة المشتقة مايتحذفهاش: مفيش وثيقة تتحذف، والسبب مكتوب', () => {
  const B = boot({ terms: [term('T1', '2026/2027')] });
  const derived = B.list().find(batch => batch.derived);
  assert.ok(derived, 'الترمات المسطحة تُقرأ دفعة مشتقة');
  const reasons = B.removalBlockers(derived.id, {});
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /مشتقة/);
});

test('دفعة عليها دارسون ومفيش دفعة تانية بنفس السنة: مايتحذفهاش', () => {
  const B = boot({ batches: [explicit('b1', '2026/2027', ['T1'])], terms: [term('T1', '2026/2027')] });
  const reasons = B.removalBlockers('b1', {
    students: [{ enrolmentBatch: '2026/2027' }, { enrolmentBatch: '2026/2027' }],
    studentYear: yearOf
  });
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /\(2\)/);
});

test('نفس الحالة مع دفعة تانية بنفس السنة: الحذف مسموح، والدارسون بيفضلوا على التانية', () => {
  const B = boot({
    batches: [explicit('b1', '2026/2027', ['T1']), explicit('b2', '2026/2027', ['T2'])],
    terms: [term('T1', '2026/2027'), term('T2', '2026/2027')]
  });
  const reasons = B.removalBlockers('b1', { students: [{ enrolmentBatch: '2026/2027' }], studentYear: yearOf });
  assert.equal(reasons.length, 0);
});

test('دفعة بلا دارسين وبلا الترم الجاري تتحذف بلا حماية', () => {
  const B = boot({ batches: [explicit('b1', '2030/2031', ['T1'])], terms: [term('T1', '2030/2031')] });
  assert.equal(B.removalBlockers('b1', { students: [], studentYear: yearOf }).length, 0);
});

test('دفعة فيها الترم الجاري ومفيش بديل بنفس السنة: مايتحذفهاش', () => {
  const B = boot({ batches: [explicit('b1', '2026/2027', ['T1'])], terms: [term('T1', '2026/2027')] });
  const reasons = B.removalBlockers('b1', { students: [], studentYear: yearOf, runningTermId: 'T1' });
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /الترم الجاري/);
});

test('صف الدفعة فيه الإجراءات الثلاثة، والحذف مش معروض على المشتقة', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  const row = unit.slice(unit.indexOf('function batchRow('), unit.indexOf('function batchTable('));
  assert.ok(row.includes('SettingsAcademic.selectBatch('), 'اختيار');
  assert.ok(row.includes('SettingsAcademic.openBatchModal('), 'تعديل');
  assert.ok(row.includes('SettingsAcademic.deleteBatch('), 'حذف');
  assert.ok(row.includes('batch.derived ? \'\' :'), 'زر الحذف للصريحة وحدها');
  assert.ok(row.includes('studentsOnYear(batch.academicYear)'), 'عمود الدارسين');
});

test('الحذف يطلب كتابة اسم الدفعة، ويعيد فحص الحماية لحظة التأكيد', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  const confirm = unit.slice(unit.indexOf('async function confirmDeleteBatch('), unit.indexOf('function selectTerm('));
  assert.ok(confirm.includes('deleteBatchConfirm'), 'حقل التأكيد');
  assert.ok(confirm.includes('batchBlockers(batch)'), 'الحماية تُعاد قبل الحذف');
  assert.ok(confirm.includes('AcademicBatches.withoutBatch(current, batch.id)'), 'الحذف من القائمة المحفوظة وحدها');
  assert.ok(confirm.includes("persist('academicStructure'"), 'والكتابة على الإعدادات');
});

test('تعديل الدفعة المشتقة يحوّلها صريحة: نفس المعرّف يُكتب، والمشتقة تختفي', () => {
  const B = boot({ terms: [term('T1', '2026/2027')] });
  const derived = B.list().find(batch => batch.derived);
  const stored = B.withBatch([], { id: derived.id, name: derived.name, academicYear: derived.academicYear, termIds: derived.termIds });
  assert.equal(stored.length, 1);
  assert.equal(stored[0].derived, false);
  assert.equal(stored[0].id, derived.id, 'نفس المعرّف');
  const sandbox = boot({ batches: stored, terms: [term('T1', '2026/2027')] });
  assert.equal(sandbox.list().filter(batch => batch.derived).length, 0, 'المشتقة اختفت بعد الحفظ');
});
