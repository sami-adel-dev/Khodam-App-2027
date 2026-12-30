/* استعلامات الكتاب: النطاق يُختار من كتب الترم الحالي، ويُثبت بشرط على حقل السجل. */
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

const windowsFor = (ScopeQuery, resource, extra) => ScopeQuery.windows(
  { permissions: { [resource]: { windows: [{ ...valid, actions: { view: true }, subjects: [], classGroups: [], ...extra }] } } },
  resource, 'view', now
);

const plain = value => JSON.parse(JSON.stringify(value));

test('كتاب واحد: شرط على حقل book في السجل', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'attendance', { books: ['الكتاب الرابع'] });
  assert.equal(windows.length, 1);
  assert.deepEqual(plain(ScopeQuery.plans('attendance', windows)), [
    [{ field: 'book', values: ['الكتاب الرابع'] }]
  ]);
});

test('كتابان في الترم: النطاق يشمل الكتابين', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'attendance', { books: ['الكتاب الأول', 'الكتاب الثالث'] });
  assert.deepEqual(plain(ScopeQuery.plans('attendance', windows)), [
    [{ field: 'book', values: ['الكتاب الأول', 'الكتاب الثالث'] }]
  ]);
});

test('بلا تحديد كتاب: المجموعة كما هي', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'attendance', {});
  assert.deepEqual(plain(ScopeQuery.plans('attendance', windows)), [[]]);
});

test('كتاب + دفعة: النطاق يبقى الكتاب وحده', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'attendance', { classGroups: ['دفعة أ'], books: ['الكتاب الرابع'] });
  assert.deepEqual(plain(ScopeQuery.plans('attendance', windows)), [
    [{ field: 'book', values: ['الكتاب الرابع'] }]
  ]);
});

test('التقييمات: مادة + كتاب', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'grades', { subjects: ['اللغة القبطية'], books: ['الكتاب الثاني'] });
  assert.deepEqual(plain(ScopeQuery.plans('evaluations', windows)), [
    [{ field: 'subject', values: ['اللغة القبطية'] }, { field: 'book', values: ['الكتاب الثاني'] }]
  ]);
});

test('ملف الدارس يُقيَّد بحقل الكتاب (studyBook) لا بسنة الدفعة', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'students', { books: ['الكتاب الرابع'] });
  assert.deepEqual(plain(ScopeQuery.plans('students', windows)), [
    [{ field: 'currentBook', values: ['الكتاب الرابع'] }]
  ]);
});

test('الدفعة لا تدخل في نطاق القراءة: النطاق كتاب', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'students', { classGroups: ['السنة الثانية'], books: ['الكتاب الثاني'] });
  const constraints = plain(ScopeQuery.plans('students', windows))[0];
  assert.deepEqual(constraints, [{ field: 'currentBook', values: ['الكتاب الثاني'] }]);
});

test('الخريجون بلا كتاب: النطاق فصل وحده', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'students', { classGroups: ['السنة الأولى'] });
  assert.deepEqual(plain(ScopeQuery.plans('graduates', windows)), [
    [{ field: 'classGroup', values: ['السنة الأولى'] }]
  ]);
});

test('الخريجون: فصل + كتاب يُثبتان معًا', () => {
  const ScopeQuery = load();
  const windows = windowsFor(ScopeQuery, 'students', { classGroups: ['السنة الأولى'], books: ['الكتاب الرابع'] });
  assert.deepEqual(plain(ScopeQuery.plans('graduates', windows)), [
    [{ field: 'currentBook', values: ['الكتاب الرابع'] }, { field: 'classGroup', values: ['السنة الأولى'] }]
  ]);
});
