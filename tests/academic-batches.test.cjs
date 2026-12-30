/* الدفعة الأكاديمية والترمات الأربعة والكتب المرتبطة بها:
   الكيان الذي كان غائبًا — الترمات كانت مسطحة في settings.termCatalog بلا دفعة.
   التوافق الخلفي شرط: الترمات الموجودة تُقرأ كدفعة مشتقة بلا ترحيل ولا كتابة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function boot({ terms = [], structure = {}, cycles = null } = {}) {
  const sandbox = {
    console,
    AppData: { settings: { termCatalog: terms, academicStructure: structure } },
    SystemConfig: {
      bookCycles: () => (cycles !== null ? cycles : [
        { id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] }
      ])
    },
    TERM_ALLOWED_BOOKS: {
      1: ['الكتاب الأول', 'الكتاب الثالث'],
      2: ['الكتاب الثاني', 'الكتاب الرابع'],
      3: ['الكتاب الأول', 'الكتاب الثالث'],
      4: ['الكتاب الثاني', 'الكتاب الرابع']
    },
    JSON, Object, Array, String, Number, Math, Date, Set, Map, Boolean
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/core/academic-batches.js')}\nglobalThis.AcademicBatches = AcademicBatches;`, sandbox);
  return sandbox.AcademicBatches;
}

const TERMS_2026 = [
  { id: 'T1', academicYear: '2026 / 2027', termLabel: 'الترم الأول', studyBook: 'الكتاب الأول', startDate: '2026-07-04', endDate: '2026-12-26' },
  { id: 'T2', academicYear: '2026 / 2027', termLabel: 'الترم الثاني', studyBook: 'الكتاب الثاني', startDate: '2027-01-09', endDate: '2027-06-26' },
  { id: 'T0', academicYear: '2025 / 2026', termLabel: 'الترم الثاني', studyBook: 'الكتاب الثاني', startDate: '2026-01-10', endDate: '2026-06-27' }
];

test('existing flat terms read as one derived batch per academic year, with no writes', () => {
  const batches = boot({ terms: TERMS_2026 });
  const list = batches.list();
  assert.equal(list.length, 2, 'عامان دراسيان = دفعتان مشتقتان');
  assert.ok(list.every(batch => batch.derived), 'مشتقة لا صريحة');
  const current = list.find(batch => batch.academicYear === '2026 / 2027');
  assert.equal([...current.termIds].join(','), 'T1,T2', 'مرتّبة بتاريخ البداية لا بترتيب الإدخال');
  assert.equal(batches.termPosition('T2'), 2, 'الموضع من ترتيب الدفعة');
  assert.equal(batches.ofTerm('T0').academicYear, '2025 / 2026');
});

test('a real batch carries four terms and the books of its cycle', () => {
  const batches = boot({
    terms: TERMS_2026,
    structure: { batches: [{ id: 'B2627', name: 'دفعة 2026 / 2027', academicYear: '2026 / 2027', cycleId: 'A', termIds: ['T1', 'T2'] }] }
  });
  const list = batches.list();
  assert.equal(list.length, 2, 'الصريحة أولًا، ثم مشتقة للعام اللي لسه مش مغطّى (T0 في 2025 / 2026)');
  assert.equal(list[0].derived, false, 'الصريحة تيجي الأول');
  assert.equal(list[1].derived, true, 'العام غير المغطّى يظهر بدفعته المشتقة');
  assert.equal([...list[1].termIds].join(','), 'T0');
  assert.equal([...batches.termsOf('B2627').map(term => term.id)].join(','), 'T1,T2');
  assert.equal(batches.cycleOf('B2627').name, 'الدورة (أ)');
  assert.equal([...batches.booksOf('B2627')].join(','), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'].join(','));
  assert.equal(batches.bookForSlot('B2627', 2), 'الكتاب الثاني');
  /* بلا دورة: الكتب المسموحة للموضع */
  const loose = boot({ terms: TERMS_2026, structure: { batches: [{ id: 'BX', name: 'دفعة بلا دورة', termIds: ['T1'] }] } });
  assert.equal([...loose.booksOf('BX')].join(','), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الأول', 'الكتاب الثاني'].join(','));
});

test('a batch is refused when a term sits in two batches, repeats, or its dates overlap', () => {
  const batches = boot({
    terms: [
      ...TERMS_2026,
      { id: 'T3', academicYear: '2026 / 2027', termLabel: 'الترم الثالث', startDate: '2026-12-01', endDate: '2027-03-01' }
    ],
    structure: { batches: [{ id: 'B1', name: 'دفعة أولى', termIds: ['T1'] }] }
  });
  assert.equal(batches.validate({ id: 'B2', name: 'دفعة ثانية', termIds: ['T1'] }).ok, false, 'ترم في دفعتين');
  assert.match(batches.validate({ id: 'B2', name: 'دفعة ثانية', termIds: ['T2', 'T2'] }).errors.join(' '), /مكرر/);
  const overlap = batches.validate({ id: 'B3', name: 'دفعة ثالثة', termIds: ['T1', 'T3'] });
  assert.equal(overlap.ok, false, 'نهاية الأول ٢٦ ديسمبر وبداية الثالث ١ ديسمبر');
  assert.match(overlap.errors.join(' '), /متعارضة/);
  assert.equal(batches.validate({ id: 'B4', name: 'دفعة رابعة', termIds: ['T2'] }).ok, true);
});

test('the four positions are the four terms: first through fourth', () => {
  const batches = boot({ terms: TERMS_2026, structure: { batches: [{ id: 'B', name: 'دفعة', termIds: ['T1', 'T2'] }] } });
  assert.equal(batches.POSITION_LABELS[1], 'الترم الأول');
  assert.equal(batches.POSITION_LABELS[4], 'الترم الرابع');
  assert.equal(batches.SLOTS, 4);
  const summary = batches.summary();
  assert.equal(summary.count, 2, 'دفعة صريحة + مشتقة للعام غير المغطّى');
  assert.equal(summary.terms, 3, 'T1 وT2 في الصريحة، وT0 في مشتقتها');
  assert.equal(summary.derived, false, 'فيه صريحة، فليست كلها مشتقة');
});

test('withBatch adds and replaces without touching the rest of the list', () => {
  const batches = boot({ terms: TERMS_2026, structure: { batches: [{ id: 'B1', name: 'دفعة أولى', termIds: ['T0'] }] } });
  const next = batches.withBatch(batches.list(), { id: 'B2', name: 'دفعة ثانية', termIds: ['T1', 'T2'] });
  assert.equal([...next.map(batch => batch.id)].join(','), 'B1,B2');
  const replaced = batches.withBatch(next, { id: 'B2', name: 'دفعة ثانية معدّلة', termIds: ['T1'] });
  assert.equal(replaced.length, 2);
  assert.equal(replaced.find(batch => batch.id === 'B2').name, 'دفعة ثانية معدّلة');
});


test('a saved batch with no terms does not hide the derived batch of the real terms', () => {
  const batches = boot({
    terms: TERMS_2026,
    structure: { batches: [{ id: 'BX', name: 'دفعة 2025/2026', academicYear: '', termIds: [] }] }
  });
  const list = batches.list();
  assert.equal(list[0].id, 'BX', 'الدفعة الصريحة تفضل معروضة');
  const derived = list.filter(batch => batch.derived);
  assert.ok(derived.length >= 1, 'المشتقة بتظهر جنب الصريحة الفاضية');
  const merged = derived.flatMap(batch => batch.termIds);
  assert.ok(merged.includes('T1') && merged.includes('T2'), 'ترمات التقويم ما اختفتش');
  assert.equal(batches.termPosition('T1') > 0, true, 'الترم ليه موضع في دفعته');
});

test('the derived batch carries only the terms no explicit batch took', () => {
  const batches = boot({
    terms: TERMS_2026,
    structure: { batches: [{ id: 'B1', name: 'دفعة أولى', termIds: ['T1'] }] }
  });
  const list = batches.list();
  const derived = list.filter(batch => batch.derived);
  const ids = derived.flatMap(batch => batch.termIds);
  assert.ok(!ids.includes('T1'), 'الترم المربوط بصريحة ما يتكررش في مشتقة');
  assert.ok(ids.includes('T2'), 'الترم الفاضل من نفس العام يظهر في مشتقته');
  assert.ok(ids.includes('T0'), 'عام تاني ليه مشتقته');
  assert.equal(batches.ofTerm('T1').id, 'B1', 'ofTerm يرجع الصريحة لترمها');
  assert.equal(batches.ofTerm('T2').derived, true, 'ofTerm يرجع المشتقة للترم الفاضل');
});

test('a batch with no terms is refused before it is saved', () => {
  const batches = boot({ terms: TERMS_2026 });
  const empty = batches.validate({ id: 'B9', name: 'دفعة فاضية', termIds: [] });
  assert.equal(empty.ok, false, 'دفعة بلا ترمات مرفوضة');
  assert.match(empty.errors.join(' '), /ترمًا واحدًا على الأقل/);
});

test('unattached names the terms that no explicit batch holds', () => {
  const batches = boot({
    terms: TERMS_2026,
    structure: { batches: [{ id: 'B1', name: 'دفعة أولى', termIds: ['T1'] }] }
  });
  assert.equal([...batches.unattached().map(term => term.id)].join(','), 'T2,T0');
  const none = boot({ terms: TERMS_2026 });
  assert.equal(none.unattached().length, 3, 'بلا دفعات صريحة: كل الترمات غير مربوطة');
});
