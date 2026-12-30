/* ترمات الدارس: ما حضره فعلًا، مرتّبة بالتاريخ، ولكل سطر الكتاب الذي درسه.
   لا تُعرض ترمات كتابه كلها في التقويم، ولا يُنسب إليه ترم لم يدخله. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`globalThis.AppData = { settings: { termCatalog: [], subjects: [] }, students: [] };`, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

const catalog = [
  { id: 'T1', termLabel: 'الترم الأول', startDate: '2026-07-04', endDate: '2026-12-19', studyBook: 'الكتاب الأول' },
  { id: 'T2', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26', studyBook: 'الكتاب الثاني' },
  { id: 'T5', termLabel: 'الترم الأول', startDate: '2027-07-03', endDate: '2027-12-18', studyBook: 'الكتاب الثالث' }
];

test('the terms shown are the ones he attended, in date order, with the book he studied', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const student = {
      id: 'S1', studyBook: 'الكتاب الثاني',
      academicTerms: [
        { termId: 'T2', termLabel: 'الترم الثاني', studyBook: 'الكتاب الثاني', registrationStatus: 'دارس' },
        { termId: 'T1', termLabel: 'الترم الأول', studyBook: 'الكتاب الأول', resultStatus: 'approved' },
        { termId: 'T9', termLabel: 'ترم قديم', studyBook: 'الكتاب الأول' }
      ]
    };
    const rows = Helpers.studiedTermsOf(student, {
      catalog: ${JSON.stringify(catalog)},
      records: { attendance: [{ termId: 'T2' }, { termId: 'T2' }, { termId: 'T5' }], exams: [] }
    });
    return JSON.stringify(rows.map(row => ({ termId: row.termId, book: row.book, source: row.bookSource, records: row.records, label: row.termLabel })));
  })()`);
  const rows = JSON.parse(out);
  assert.deepEqual(rows.map(row => row.termId), ['T1', 'T2', 'T5', 'T9'], 'بالتاريخ، وما لا ترم له في الآخرة');
  assert.equal(rows[0].book, 'الكتاب الأول', 'كتاب سجل الترم لا المحسوب اليوم');
  assert.equal(rows[2].book, 'الكتاب الثالث', 'ترم فيه سجل بلا سطر: كتاب الترم نفسه');
  assert.equal(rows[2].source, 'term');
  assert.equal(rows[2].records, 1);
  assert.equal(rows[1].records, 2);
  assert.equal(rows[3].book, 'الكتاب الأول', 'ترم غير موجود في التقويم يبقى بسطره');
});

test('a term with nothing in it is not a term he attended', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const rows = Helpers.studiedTermsOf({ id: 'S1', academicTerms: [] }, {
      catalog: ${JSON.stringify(catalog)},
      records: { attendance: [{ termId: 'T1' }] }
    });
    return JSON.stringify(rows.map(row => row.termId));
  })()`);
  assert.deepEqual(JSON.parse(out), ['T1'], 'ترمات التقويم التي لا سجل فيها ولا سطر لا تُعرض');
});

test('the student file lists his terms and the computed current book', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('Helpers.studiedTermsOf(student'), 'الملف يبني ترماته من سجله');
  assert.ok(students.includes('<h4>ترماته</h4>'), 'قسم ظاهر في الملف');
  assert.ok(students.includes('الكتاب الذي درسه'), 'العمود يسمّي الكتاب الذي درسه');
  assert.ok(students.includes('Helpers.currentBookState(student, period)'), 'وسطر الكتاب الحالي محسوب');
});

test('enrolment records the enrolment term only, not every term of his book', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('{ onlyTermId:'), 'الالتحاق يمرّر ترم الالتحاق');
  const service = read('public/js/services/term-settings.service.js');
  assert.ok(service.includes('options.onlyTermId'), 'وخدمة الترم تحترمه');
});
