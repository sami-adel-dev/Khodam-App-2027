/* زوج كتب الترم: فردي (١،٣) وزوجي (٢،٤). الرجوع إلى «كل الكتب» كان يفتح
   للمستخدم كتابًا لا يُدرَّس في ترمه، وهو ما ظهر في نطاق الخادم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function load() {
  const sandbox = {
    console,
    SystemConfig: { books: () => ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(root, 'public/js/utils/helpers.js'), 'utf8');
  vm.runInContext(`${source}\nglobalThis.Helpers = Helpers;`, sandbox);
  return sandbox.Helpers;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('بلا قائمة صريحة: الترم الفردي كتاب ١ أو ٣، والزوجي ٢ أو ٤', () => {
  const Helpers = load();
  assert.deepEqual(plain(Helpers.allowedBooksForTerm(1)), ['الكتاب الأول', 'الكتاب الثالث']);
  assert.deepEqual(plain(Helpers.allowedBooksForTerm(2)), ['الكتاب الثاني', 'الكتاب الرابع']);
  assert.deepEqual(plain(Helpers.allowedBooksForTerm(3)), ['الكتاب الأول', 'الكتاب الثالث']);
  assert.deepEqual(plain(Helpers.allowedBooksForTerm(4)), ['الكتاب الثاني', 'الكتاب الرابع']);
});

test('تاريخ ٢٤:٠٠ يُقرأ منتصف ليل اليوم التالي لا تاريخًا فاسدًا', () => {
  const Helpers = load();
  const fixed = Helpers.safeTermDate('2027-12-31T24:00:00Z');
  assert.equal(fixed.getFullYear(), 2028); assert.equal(fixed.getMonth(), 0); assert.equal(fixed.getDate(), 1);
  assert.equal(Helpers.safeTermDate(''), null);
  const plainDate = Helpers.safeTermDate('2026-07-01T00:00:00'); assert.equal(plainDate.getDate(), 1); assert.equal(plainDate.getMonth(), 6);
});

test('رقم الترم من اسمه: الثاني = ٢، والرابع = ٤', () => {
  const Helpers = load();
  assert.equal(Helpers.termNumber({ termLabel: 'الترم الثاني' }), 2);
  assert.equal(Helpers.termNumber({ termLabel: 'الترم الرابع' }), 4);
  assert.equal(Helpers.termNumber({ termLabel: 'الترم الأول' }), 1);
});
