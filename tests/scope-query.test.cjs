/* باني استعلامات النطاق: القاعدة تفحص حقول المستند، فالاستعلام يجب أن يثبتها.
   النطاق كتاب دراسي يُختار من كتب الترم الحالي، والاختبار يثبت لكل حالة أي شرط يُبنى. */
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
    `${fs.readFileSync(path.join(root, 'public/js/services/scope-query.service.js'), 'utf8')}\nglobalThis.ScopeQuery = ScopeQuery;`,
    sandbox
  );
  return sandbox.ScopeQuery;
}

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 29, 12, 0, 0);
const valid = { validFrom: new Date(now - 10 * DAY), validUntil: new Date(now + 10 * DAY) };
const plain = value => JSON.parse(JSON.stringify(value));

function authDoc(resource, windows) {
  return { permissions: { [resource]: { windows } } };
}

const open = (resource, extra = {}) => authDoc(resource, [{ ...valid, actions: { view: true }, subjects: [], classGroups: [], ...extra }]);

test('المشغّل يقرأ المجموعة كما هي: دوره في القاعدة يفتحها', () => {
  const ScopeQuery = load();
  assert.equal(ScopeQuery.isOperator({ role: 'priest' }), true);
  assert.equal(ScopeQuery.isOperator({ role: 'service_manager' }), true);
  assert.equal(ScopeQuery.isOperator({ role: 'developer' }), true);
  assert.equal(ScopeQuery.isOperator({ role: 'servant' }), false);
  assert.equal(ScopeQuery.isOperator({ role: 'priest', active: false }), false);
  assert.equal(ScopeQuery.isOperator({ role: 'priest', accountStatus: 'archived' }), false);
  assert.equal(ScopeQuery.isOperator(null), false);
});

test('بلا تحديد كتاب: المجموعة كاملة، والقاعدة لا تفحص المستند حينها', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(open('attendance'), 'attendance', 'view', now);
  assert.equal(windows.length, 1);
  assert.deepEqual(plain(ScopeQuery.plans('attendance', windows)), [[]]);
});

test('كتاب واحد على السجل: شرط book', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(open('attendance', { books: ['الكتاب الرابع'] }), 'attendance', 'view', now);
  assert.deepEqual(plain(ScopeQuery.plans('attendance', windows)), [
    [{ field: 'book', values: ['الكتاب الرابع'] }]
  ]);
});

test('ملف الدارس يُقيَّد بحقل الكتاب لا بسنة الدفعة', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(open('students', { books: ['الكتاب الثاني'] }), 'students', 'view', now);
  assert.deepEqual(plain(ScopeQuery.plans('students', windows)), [
    [{ field: 'currentBook', values: ['الكتاب الثاني'] }]
  ]);
  /* سنة الدفعة ليست مصدر النطاق: لا شرط على classGroup ولا batchYear */
  const fields = plain(ScopeQuery.plans('students', windows))[0].map(c => c.field);
  assert.equal(fields.includes('classGroup'), false);
  assert.equal(fields.includes('batchYear'), false);
});

test('مادة + كتاب في التقييمات: شرطان في استعلام واحد', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(
    open('grades', { subjects: ['اللغة القبطية'], books: ['الكتاب الثاني'] }),
    'grades', 'view', now
  );
  assert.deepEqual(plain(ScopeQuery.plans('evaluations', windows)), [
    [{ field: 'subject', values: ['اللغة القبطية'] }, { field: 'book', values: ['الكتاب الثاني'] }]
  ]);
});

test('نافذة مادة على مورد بلا حقل مادة: لا قراءة', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(open('attendance', { subjects: ['اللغة القبطية'] }), 'attendance', 'view', now);
  assert.equal(ScopeQuery.plans('attendance', windows).length, 0);
});

test('النافذة المنتهية أو بلا validUntil لا تفتح شيئًا', () => {
  const ScopeQuery = load();
  const expired = { validFrom: new Date(now - 20 * DAY), validUntil: new Date(now - DAY), actions: { view: true }, subjects: [], classGroups: [] };
  const noUntil = { validFrom: new Date(now - DAY), actions: { view: true }, subjects: [], classGroups: [] };
  assert.equal(ScopeQuery.windows(authDoc('students', [expired]), 'students', 'view', now).length, 0);
  assert.equal(ScopeQuery.windows(authDoc('students', [noUntil]), 'students', 'view', now).length, 0);
});

test('نافذة بإجراء غير المطلوب لا تُقرأ', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(
    authDoc('students', [{ ...valid, actions: { edit: true }, subjects: [], classGroups: [] }]),
    'students', 'view', now
  );
  assert.equal(windows.length, 0);
});

test('نوافذ مكرّرة لا تُنتج استعلامات مكرّرة', () => {
  const ScopeQuery = load();
  const window = { ...valid, actions: { view: true }, subjects: [], classGroups: [], books: ['الكتاب الرابع'] };
  const windows = ScopeQuery.windows(authDoc('students', [window, { ...window }]), 'students', 'view', now);
  assert.equal(ScopeQuery.plans('students', windows).length, 1);
});

test('نافذتان مختلفتان بكتابين: استعلامان', () => {
  const ScopeQuery = load();
  const windows = ScopeQuery.windows(authDoc('attendance', [
    { ...valid, actions: { view: true }, subjects: [], classGroups: [], books: ['الكتاب الأول'] },
    { ...valid, actions: { view: true }, subjects: [], classGroups: [], books: ['الكتاب الثالث'] }
  ]), 'attendance', 'view', now);
  assert.equal(windows.length, 2);
  assert.equal(ScopeQuery.plans('attendance', windows).length, 2);
});

test('مستند تصريح غائب أو بلا نافذة: لا قراءة', () => {
  const ScopeQuery = load();
  assert.equal(ScopeQuery.windows(null, 'students', 'view', now).length, 0);
  assert.equal(ScopeQuery.windows({}, 'students', 'view', now).length, 0);
  assert.equal(ScopeQuery.windows(authDoc('attendance', []), 'students', 'view', now).length, 0);
});

test('الطوابع الزمنية تُقرأ بأشكالها: Date وTimestamp وJSON ورقم', () => {
  const ScopeQuery = load();
  const iso = new Date(now).toISOString();
  assert.equal(ScopeQuery.toMillis(new Date(now)), now);
  assert.equal(ScopeQuery.toMillis({ seconds: Math.floor(now / 1000), nanoseconds: 0 }), Math.floor(now / 1000) * 1000);
  assert.equal(ScopeQuery.toMillis({ _seconds: Math.floor(now / 1000), _nanoseconds: 0 }), Math.floor(now / 1000) * 1000);
  assert.equal(ScopeQuery.toMillis(iso), now);
  assert.equal(ScopeQuery.toMillis(now), now);
  assert.equal(ScopeQuery.toMillis(null), null);
  assert.equal(ScopeQuery.toMillis('غير تاريخ'), null);
});
