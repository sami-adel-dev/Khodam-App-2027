/* مراجعة بيانات الالتحاق: الاستنتاج للدارسين القدامى، وحالة كل سطر،
   وبوابة التأكيد الجماعي، وما يُكتب فعلًا. كل البيانات تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

const catalog = [
  { id: 'T1', termLabel: 'الترم الأول', startDate: '2026-07-04', endDate: '2026-12-19', studyBook: 'الكتاب الأول' },
  { id: 'T2', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26', studyBook: 'الكتاب الثاني' }
];

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js',
    'public/js/services/enrolment-review.service.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`globalThis.AppData = { settings: { activeTermId: 'T2', termCatalog: ${JSON.stringify(catalog)}, subjects: [] }, students: [] };`, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

const passed = (termId, book) => ({
  termId, studyBook: book, resultStatus: 'approved',
  sections: { exams: { subjects: [{ name: 'النحو', status: 'passed' }] } }
});

test('the inference reproduces the stored book, so a consistent row needs no edit', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const plan = EnrolmentReview.buildPlan({
      students: [{
        id: 'S1', name: 'دارس', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثاني',
        originalBatchYear: '2025', enrolmentTermId: 'T1',
        academicTerms: [${JSON.stringify(passed('T1', 'الكتاب الأول'))}]
      }],
      catalog: ${JSON.stringify(catalog)},
      activeTermId: 'T2'
    });
    return plan.rows[0];
  })()`);
  assert.equal(out.entryBook, 'الكتاب الأول', 'كتاب البداية = المخزَّن رجوعًا بعدد النجاحات');
  assert.equal(out.entryBookSource, 'inferred');
  assert.equal(out.currentBook, 'الكتاب الثاني');
  assert.equal(out.bookChanges, false);
  assert.equal(out.state, 'consistent');
  assert.equal(out.enrolmentBatch, '2025');
  assert.equal(out.enrolmentBatchSource, 'derived');
  assert.equal(out.enrolmentSeason, 'first', 'فصل الالتحاق من ترم الالتحاق');
  assert.equal(out.passedTerms, 1);
});

test('a stored book the calendar contradicts, a book the term does not teach, and a student with no book all need review', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const plan = EnrolmentReview.buildPlan({
      students: [
        { id: 'S1', name: 'أ', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثالث', batchYear: '2026' },
        { id: 'S2', name: 'ب', status: 'نشط', bookCycle: 'A', batchYear: '2026', academicTerms: [] },
        { id: 'S3', name: 'ج', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الخامس', batchYear: '2026' },
        { id: 'S4', name: 'د', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثاني', batchYear: '2026' }
      ],
      catalog: ${JSON.stringify(catalog)},
      activeTermId: 'T2'
    });
    return { rows: plan.rows, summary: plan.summary };
  })()`);
  const byId = Object.fromEntries(out.rows.map(row => [row.studentId, row]));
  /* دخل 2026 ترم أول بكتاب ثالث: التقويم يقول في يناير كتاب رابع، فالمخزَّن يخالفه */
  assert.equal(byId.S1.state, 'needs_review');
  assert.ok(byId.S1.reasons.join(' ').includes('يخالف المخزَّن'));
  assert.equal(byId.S1.currentBook, 'الكتاب الرابع');
  assert.equal(byId.S2.state, 'needs_review');
  assert.ok(byId.S2.reasons.join(' ').includes('لا كتاب مخزَّن'));
  assert.equal(byId.S2.entryBook, 'الكتاب الثاني', 'المقترح أول كتاب يُدرَّس في ترمه');
  assert.equal(byId.S3.state, 'needs_review');
  assert.ok(byId.S3.reasons.join(' ').includes('ليس في دورة الدارس'));
  /* كتابه الثاني مخزَّنًا، والتقويم يقول ثالثًا — والثالث لا يُدرَّس في يناير */
  assert.equal(byId.S4.state, 'needs_review');
  assert.ok(byId.S4.reasons.join(' ').includes('لا يُدرَّس في الترم النشط'));
  assert.equal(out.summary.needsReview, 4);
  assert.equal(out.rows[0].state, 'needs_review', 'المحتاج مراجعة يُعرض أولًا');
});

test('bulk confirm is refused while a row that needs review has not been looked at', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const plan = EnrolmentReview.buildPlan({
      students: [
        { id: 'S1', name: 'أ', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثالث', batchYear: '2026' },
        { id: 'S2', name: 'ب', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثاني', batchYear: '2026' }
      ],
      catalog: ${JSON.stringify(catalog)},
      activeTermId: 'T2'
    });
    const before = EnrolmentReview.bulkReady(plan.rows, new Set());
    const partial = EnrolmentReview.bulkReady(plan.rows, new Set(['S1']));
    const after = EnrolmentReview.bulkReady(plan.rows, new Set(['S1', 'S2']));
    return {
      before,
      partial: { ok: partial.ok, count: partial.count },
      after: { ok: after.ok, count: after.count }
    };
  })()`);
  /* الصفّان يخالف كتابهما ما يقوله التقويم، فلا بد من مراجعة كل واحد */
  assert.equal(out.before.ok, false);
  assert.equal(out.before.count, 2);
  assert.equal(out.before.pending[0].studentId, 'S1');
  assert.equal(out.partial.ok, false, 'مراجعة واحد لا تفتح الباقي');
  assert.equal(out.partial.count, 1);
  assert.equal(out.after.ok, true);
  assert.equal(out.after.count, 0);
});

test('saving writes the five fields, and the current book only when it really changes', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const consistent = EnrolmentReview.rowFor({
      id: 'S1', name: 'أ', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثاني',
      academicTerms: [${JSON.stringify(passed('T1', 'الكتاب الأول'))}]
    }, { catalog: ${JSON.stringify(catalog)}, activeTerm: ${JSON.stringify(catalog[1])} });
    const changing = EnrolmentReview.rowFor({
      id: 'S2', name: 'ب', status: 'نشط', bookCycle: 'A', studyBook: 'الكتاب الثالث',
      entryBook: 'الكتاب الأول', entryBookConfirmedAt: '2026-11-01T00:00:00.000Z', academicTerms: []
    }, { catalog: ${JSON.stringify(catalog)}, activeTerm: ${JSON.stringify(catalog[1])} });
    return {
      consistent: EnrolmentReview.patchFor(consistent, { name: 'الأب الكاهن' }, '2026-12-27T10:00:00.000Z'),
      changing: EnrolmentReview.patchFor(changing, { name: 'الأب الكاهن' }, '2026-12-27T10:00:00.000Z')
    };
  })()`);
  assert.equal(out.consistent.enrolmentBatch, '');
  assert.equal(out.consistent.entryBook, 'الكتاب الأول');
  assert.equal(out.consistent.entryPosition, 1);
  assert.equal(out.consistent.entryBookSource, 'review');
  assert.equal(out.consistent.entryBookConfirmedBy, 'الأب الكاهن');
  assert.equal(out.consistent.entryBookConfirmedAt, '2026-12-27T10:00:00.000Z');
  assert.equal(out.consistent.studyBook, undefined, 'لا يُكتب الكتاب الحالي وهو كما هو');
  assert.equal(out.changing.studyBook, 'الكتاب الأول', 'المحسوب يخالف المخزَّن فيُصحَّح بعد التأكيد');
  assert.equal(out.changing.class, 'الكتاب الأول');
});

test('a record changed after the review is caught before writing', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const before = { id: 'S1', studyBook: 'الكتاب الأول', academicTerms: [] };
    const after = { id: 'S1', studyBook: 'الكتاب الأول', academicTerms: [${JSON.stringify(passed('T1', 'الكتاب الأول'))}] };
    const other = { id: 'S1', studyBook: 'الكتاب الأول', academicTerms: [] };
    return {
      same: EnrolmentReview.revisionOf(before) === EnrolmentReview.revisionOf(other),
      moved: EnrolmentReview.revisionOf(before) === EnrolmentReview.revisionOf(after)
    };
  })()`);
  assert.equal(out.same, true);
  assert.equal(out.moved, false, 'سجل تغيّر بعد المراجعة لا يُكتب فوقه');
});

test('the review screen sits inside the academic unit and does not add a sidebar item', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('EnrolmentReviewUI.isOpen()'), 'الشاشة تُرسم من الإدارة الأكاديمية');
  assert.ok(unit.includes('EnrolmentReviewUI.open()'), 'ولها مدخل منها');
  const nav = read('public/js/ui/navigation.js');
  assert.ok(!nav.includes('التحاق'), 'لا بند جديد في القائمة الجانبية');
  const ui = read('public/js/ui/enrolment-review.js');
  assert.ok(ui.includes('bulkReady'), 'الحفظ الجماعي يمرّ ببوابة المراجعة');
  assert.ok(ui.includes('revisionOf'), 'ويوقف نفسه لو تغيّر السجل');
});
