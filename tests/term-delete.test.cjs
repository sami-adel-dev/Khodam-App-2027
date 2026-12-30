/* حذف ترم: للترم اللي أُضيف بالغلط فقط. الحمايات تُختبر قبل أي كتابة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot(data = {}) {
  const sandbox = {
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, Promise, Error,
    AppData: {
      students: data.students || [], exams: data.exams || [], evaluations: [], attendance: data.attendance || [],
      examSchedules: [], servants: [], settings: { termCatalog: data.catalog || [], activeTermId: 'T1', academicStructure: { batches: [] } }
    },
    Helpers: { escapeHtml: value => String(value ?? '') },
    ArCount: { number: n => String(n), label: (n, key) => `${n} ${key}`, ratio: (n, t, k) => `${n} من ${t} ${k}` },
    State: { currentUser: { type: 'admin', data: { role: 'service_manager' } }, currentPage: 'dashboard', activeTab: {}, getDashTab: () => '', setDashTab: () => {} },
    TermSettings: {
      catalog: () => sandbox.AppData.settings.termCatalog,
      versionsFor: id => (String(id) === 'T1' ? [{ status: 'approved' }] : (String(id) === 'T2' ? [{ status: 'draft' }] : [])),
      statusOf: () => 'draft', draftVersion: () => null, currentVersion: () => null
    },
    AttendanceEngine: { currentTermKey: () => 'T1' },
    SettingsCentre: { currentTerm: () => ({ id: 'T1' }) },
    showToast: () => {},
    showModal: () => {},
    closeModal: () => {},
    document: { getElementById: () => null }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/ui/settings-academic-unit.js')}\n;globalThis.__A = SettingsAcademic;`, sandbox);
  return sandbox.__A;
}

const catalog = [
  { id: 'T1', termLabel: 'الترم الأول', startDate: '2026-07-04', endDate: '2026-12-26' },
  { id: 'T2', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26' },
  { id: 'T3', termLabel: 'ترم بالغلط', startDate: '2027-07-03', endDate: '2027-12-25' }
];

test('الترم الجاري مايتحذفش', () => {
  const unit = boot({ catalog });
  assert.ok(unit.deleteBlockers(catalog[0]).some(text => text.includes('الجاري')));
});

test('الترم المعتمد مايتحذفش، حتى لو مفيش بيانات', () => {
  const unit = boot({ catalog });
  assert.ok(unit.deleteBlockers(catalog[0]).some(text => text.includes('معتمد')));
});

test('ترم عليه دارسون أو نتائج أو حضور مايتحذفش', () => {
  const unit = boot({
    catalog,
    students: [{ id: 'S1', academicTerms: [{ termId: 'T3', resultStatus: 'approved' }] }],
    exams: [{ id: 'E1', termId: 'T3' }],
    attendance: [{ id: 'A1', termId: 'T3' }]
  });
  const blockers = unit.deleteBlockers(catalog[2]);
  assert.ok(blockers.some(text => text.includes('1 student')), 'الدارسون يمنعون الحذف');
  assert.ok(blockers.some(text => text.includes('امتحان')), 'الامتحانات تمنع');
  assert.ok(blockers.some(text => text.includes('حضور')), 'الحضور يمنع');
});

test('الترم الفاضي (مسودة بلا بيانات) يُسمح بحذفه', () => {
  const unit = boot({ catalog });
  assert.deepEqual(JSON.parse(JSON.stringify(unit.deleteBlockers(catalog[2]))), [], 'مفيش مانع');
});

test('الحذف بيتطلب كتابة اسم الترم، ومايتمش بلا تأكيد مطابق', async () => {
  const source = read('public/js/ui/settings-academic-unit.js');
  const body = source.slice(source.indexOf('async function confirmDeleteTerm('), source.indexOf('async function confirmDeleteTerm(') + 1400);
  assert.ok(body.includes('deleteTermConfirm'), 'حقل التأكيد');
  assert.ok(body.includes('التأكيد لازم يطابق اسم الترم بالحرف'), 'الرفض عند عدم التطابق');
  assert.ok(body.indexOf('deleteBlockers(term)') < body.indexOf("persist('termCatalog'"), 'الحمايات تُفحص قبل الكتابة');
  assert.ok(body.includes("persist('termCatalog'"), 'الحذف من دليل الترمات');
  assert.ok(body.includes("persist('academicStructure'"), 'وفكّ ارتباطها بالدفعات');
  assert.ok(source.includes('class="btn btn-ghost btn-sm term-delete"'), 'زر الحذف في بطاقة الترم');
});
