/* الموضع المتوقع من ثلاثية الدخول: سنة الدخول، ترم الدخول، كتاب البداية.
   قبل أن يُعتمد للدارس أي ترم، يُحسب موضعه من عدد الترمات التي مرّت منذ دخوله؛
   وأول ما يُعتمد له ترم — ناجحًا أو راسبًا — يصير السجل هو الحكم.
   وبلوغ آخر كتب الدورة يعني «أكمل الكتب»، لا رجوعًا إلى أولها. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object, RegExp };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { settings: { activeTermId: 'T1', termCatalog: [], subjects: [] }, students: [], subjects: [] };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

/* ترمات سنتين متتاليتين: الأول يوليو، والثاني يناير */
const T = {
  t1_2024: { id: 'T1a', termLabel: 'الترم الأول', academicYear: '2024/2025', startDate: '2024-07-06', endDate: '2024-12-21' },
  t2_2024: { id: 'T1b', termLabel: 'الترم الثاني', academicYear: '2024/2025', startDate: '2025-01-11', endDate: '2025-06-28' },
  t1_2025: { id: 'T2a', termLabel: 'الترم الأول', academicYear: '2025/2026', startDate: '2025-07-05', endDate: '2025-12-20' },
  t2_2025: { id: 'T2b', termLabel: 'الترم الثاني', academicYear: '2025/2026', startDate: '2026-01-10', endDate: '2026-06-27' },
  t1_2026: { id: 'T3a', termLabel: 'الترم الأول', academicYear: '2026/2027', startDate: '2026-07-04', endDate: '2026-12-19' }
};

const approved = (termId, book, { failed = false } = {}) => ({
  termId, studyBook: book, resultStatus: 'approved',
  sections: { exams: { subjects: [{ name: 'النحو', status: failed ? 'failed' : 'passed' }] } }
});

test('the worked example: entry term one, book one, one book per term', () => {
  const ctx = createContext();
  const student = { bookCycle: 'A', entryBook: 'الكتاب الأول', originalBatchYear: '2024', entryTerm: 1, academicTerms: [] };
  const out = run(ctx, `(() => {
    const s = ${JSON.stringify(student)};
    return {
      first: Helpers.currentBookFor(s, ${JSON.stringify(T.t1_2024)}),
      second: Helpers.currentBookFor(s, ${JSON.stringify(T.t2_2024)}),
      third: Helpers.currentBookFor(s, ${JSON.stringify(T.t1_2025)}),
      fourth: Helpers.currentBookFor(s, ${JSON.stringify(T.t2_2025)}),
      after: Helpers.currentBookState(s, ${JSON.stringify(T.t1_2026)})
    };
  })()`);
  assert.equal(out.first, 'الكتاب الأول');
  assert.equal(out.second, 'الكتاب الثاني');
  assert.equal(out.third, 'الكتاب الثالث');
  assert.equal(out.fourth, 'الكتاب الرابع');
  assert.equal(out.after.completed, true, 'بعد أربعة ترمات أكمل الكتب');
  assert.equal(out.after.label, 'أكمل الكتب');
  assert.equal(out.after.book, '', 'ولا يرجع إلى أول الدورة');
});

test('entering in the second term shifts the whole walk by one term', () => {
  const ctx = createContext();
  const student = { bookCycle: 'A', entryBook: 'الكتاب الأول', originalBatchYear: '2024', entryTerm: 2, academicTerms: [] };
  const out = run(ctx, `(() => {
    const s = ${JSON.stringify(student)};
    return {
      entry: Helpers.currentBookFor(s, ${JSON.stringify(T.t2_2024)}),
      next: Helpers.currentBookFor(s, ${JSON.stringify(T.t1_2025)})
    };
  })()`);
  assert.equal(out.entry, 'الكتاب الأول');
  assert.equal(out.next, 'الكتاب الثاني');
});

test('an entry book other than the first starts the walk where it is', () => {
  const ctx = createContext();
  const student = { bookCycle: 'A', entryBook: 'الكتاب الثالث', originalBatchYear: '2025', entryTerm: 1, academicTerms: [] };
  const out = run(ctx, `(() => {
    const s = ${JSON.stringify(student)};
    return {
      entry: Helpers.currentBookFor(s, ${JSON.stringify(T.t1_2025)}),
      next: Helpers.currentBookFor(s, ${JSON.stringify(T.t2_2025)})
    };
  })()`);
  assert.equal(out.entry, 'الكتاب الثالث');
  assert.equal(out.next, 'الكتاب الرابع');
});

test('the moment a term is approved, the record decides and the calendar stops', () => {
  const ctx = createContext();
  /* دخل 2024 ترم أول بكتاب أول ورسب في ترمه: التوقع كان سيقول كتاب ثالث */
  const student = {
    bookCycle: 'A', entryBook: 'الكتاب الأول', originalBatchYear: '2024', entryTerm: 1,
    academicTerms: [approved('T1a', 'الكتاب الأول', { failed: true })]
  };
  const out = run(ctx, `(() => {
    const s = ${JSON.stringify(student)};
    return {
      book: Helpers.currentBookFor(s, ${JSON.stringify(T.t1_2025)}),
      state: Helpers.currentBookState(s, ${JSON.stringify(T.t1_2025)}),
      expected: Helpers.expectedBookFromEntry(s, ${JSON.stringify(T.t1_2025)})
    };
  })()`);
  assert.equal(out.book, 'الكتاب الأول', 'الراسب يعيد كتابه لا ما يقوله التقويم');
  assert.equal(out.state.source, 'record');
  assert.equal(out.state.completed, false);
  assert.equal(out.expected.book, 'الكتاب الثالث', 'التوقع نفسه كان سيقول غيره');
});

test('a student with no entry year falls back to the stored book, never to a guess', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const s = { bookCycle: 'A', entryBook: 'الكتاب الثاني', academicTerms: [] };
    return {
      book: Helpers.currentBookFor(s, ${JSON.stringify(T.t1_2026)}),
      state: Helpers.currentBookState(s, ${JSON.stringify(T.t1_2026)})
    };
  })()`);
  assert.equal(out.book, 'الكتاب الثاني');
  assert.equal(out.state.source, 'stored');
});

test('the term ordinal counts across years, and the label alone cannot', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => ({
    a: Helpers.termOrdinal(${JSON.stringify(T.t1_2024)}),
    b: Helpers.termOrdinal(${JSON.stringify(T.t2_2024)}),
    c: Helpers.termOrdinal(${JSON.stringify(T.t1_2025)}),
    d: Helpers.termOrdinal(${JSON.stringify(T.t1_2026)})
  }))()`);
  assert.equal(out.b - out.a, 1);
  assert.equal(out.c - out.b, 1);
  assert.equal(out.d - out.c, 2);
});

test('the import writes the entry term, and only re-anchors a student with no approved record', () => {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, RegExp };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`
    globalThis.AppData = { settings: { termCatalog: [], subjects: [] }, students: [], subjects: [] };
    globalThis.State = { studyBookFilter: 'all', data: {} };
  `, sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(read('public/js/modules/backup-restore.js') + '\n;globalThis.__BR = BackupRestore; globalThis.__PARSE = parseEntryTerm; globalThis.__COLS = STUDENT_EXCEL_COLUMNS;', sandbox);
  const out = JSON.parse(vm.runInContext(`JSON.stringify((() => {
    const sheetRow = { book: 'الكتاب الرابع', batchYear: '2024', entryTerm: 2 };
    const fresh = __BR._buildAllowedStudentUpdates(sheetRow, { entryBook: 'الكتاب الأول', originalBatchYear: '2026', enrolmentBatch: '2026', enrolmentSeason: 'first' });
    const graded = __BR._buildAllowedStudentUpdates(sheetRow, {
      entryBook: 'الكتاب الأول', originalBatchYear: '2026', enrolmentBatch: '2026', enrolmentSeason: 'first',
      academicTerms: [{ termId: 'T1', resultStatus: 'approved' }]
    });
    return {
      fresh, graded,
      parse: [__PARSE(''), __PARSE('2'), __PARSE('الترم الثاني'), __PARSE('أول'), __PARSE('خربان')],
      optional: __COLS.filter(column => column.optional === true).map(column => column.label),
      required: __COLS.filter(column => column.optional !== true).length
    };
  })())`, sandbox));
  assert.equal(out.fresh.entryBook, 'الكتاب الرابع', 'دارس بلا سجل: الملف يصحّح المرساة');
  assert.equal(out.fresh.originalBatchYear, '2024');
  assert.equal(out.fresh.enrolmentBatch, '2024');
  assert.equal(out.fresh.entryTerm, 2);
  assert.equal(out.fresh.enrolmentSeason, 'second');
  assert.equal(out.graded.entryBook, undefined, 'دارس له سجل: لا تُمسّ مرساته');
  assert.equal(out.graded.enrolmentBatch, undefined);
  assert.equal(out.graded.studyBook, 'الكتاب الرابع', 'لكن الكتاب المعروض والدفعة يتحدثان');
  assert.equal(out.graded.batchYear, '2024');
  assert.deepEqual(out.parse, [1, 2, 2, 1, null]);
  assert.deepEqual(out.optional, ['ترم الدخول', 'الكتب المجتازة']);
  assert.equal(out.required, 17, 'العمودان الجديدان وحدهما اختياريان');
});

/* ─── الكتب المجتازة: شهادة الدارس تسبق التقويم ─── */
test('the passed-books list is parsed from numbers, Arabic ordinals or book names', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => ({
    numbers: Helpers.parsePassedBooksList('1,2'),
    arabic: Helpers.parsePassedBooksList('الأول، الثاني'),
    names: Helpers.parsePassedBooksList('الكتاب الثالث'),
    arabicDigits: Helpers.parsePassedBooksList('٢'),
    outOfRange: Helpers.parsePassedBooksList('5'),
    duplicate: Helpers.parsePassedBooksList('1,1'),
    empty: Helpers.parsePassedBooksList('')
  }))()`);
  /* المصفوفات تعبر سياق vm، فتُقارن بقيمها */
  const numbers = value => JSON.stringify(value);
  assert.equal(numbers(out.numbers.numbers), '[1,2]');
  assert.equal(numbers(out.arabic.numbers), '[1,2]');
  assert.equal(numbers(out.names.numbers), '[3]');
  assert.equal(numbers(out.arabicDigits.numbers), '[2]');
  assert.ok(out.outOfRange.error, 'خارج ١-٤ خطأ');
  assert.ok(out.duplicate.error, 'التكرار خطأ');
  assert.equal(numbers(out.empty.numbers), '[]', 'الفارغ يعني دارسًا جديدًا');
});

test('the passed-books list beats the calendar, and the record still beats both', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const base = { bookCycle: 'A', entryBook: 'الكتاب الأول', originalBatchYear: '2024', entryTerm: 1 };
    const prior = (numbers) => numbers.map(n => ({ book: Helpers.bookByOrdinal(n), state: 'معتمدة سابقاً', source: 'import' }));
    return {
      twoPassed: Helpers.currentBookFor({ ...base, academicTerms: [], priorApprovedBooks: prior([1, 2]) }, ${JSON.stringify(T.t1_2026)}),
      twoPassedState: Helpers.currentBookState({ ...base, academicTerms: [], priorApprovedBooks: prior([1, 2]) }, ${JSON.stringify(T.t1_2026)}),
      allPassed: Helpers.currentBookState({ ...base, academicTerms: [], priorApprovedBooks: prior([1, 2, 3, 4]) }, ${JSON.stringify(T.t1_2026)}),
      recordWins: Helpers.currentBookFor({
        ...base, priorApprovedBooks: prior([1, 2]),
        academicTerms: [${JSON.stringify(approved('T1a', 'الكتاب الأول'))}]
      }, ${JSON.stringify(T.t1_2026)}),
      calendarOnly: Helpers.currentBookState({ ...base, academicTerms: [] }, ${JSON.stringify(T.t1_2026)})
    };
  })()`);
  assert.equal(out.twoPassed, 'الكتاب الثالث', 'اجتاز الأول والثاني فعلًا: الثالث الآن');
  assert.equal(out.twoPassedState.source, 'prior');
  assert.equal(out.twoPassedState.position, 3);
  assert.equal(out.calendarOnly.completed, true, 'التقويم وحده كان سيقول إنه أكمل');
  assert.equal(out.calendarOnly.source, 'expected');
  assert.equal(out.allPassed.completed, true, 'اجتاز الأربعة: أكمل الكتب');
  assert.equal(out.allPassed.label, 'أكمل الكتب');
  assert.equal(out.recordWins, 'الكتاب الثاني', 'السجل المعتمد يعلو القائمة');
});

test('the import writes the passed books into priorApprovedBooks in its own shape', () => {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, RegExp };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`
    globalThis.AppData = { settings: { termCatalog: [], subjects: [] }, students: [], subjects: [] };
    globalThis.State = { studyBookFilter: 'all', data: {}, currentUser: { data: { name: 'أمين' } } };
  `, sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(read('public/js/modules/backup-restore.js') + '\n;globalThis.__BR = BackupRestore; globalThis.__COLS = STUDENT_EXCEL_COLUMNS;', sandbox);
  const out = JSON.parse(vm.runInContext(`JSON.stringify((() => {
    const row = { book: 'الكتاب الأول', batchYear: '2023', entryTerm: 1, passedBooks: ['الكتاب الأول', 'الكتاب الثاني'] };
    return {
      fresh: __BR._buildAllowedStudentUpdates(row, {}),
      graded: __BR._buildAllowedStudentUpdates(row, { priorApprovedBooks: [{ book: 'الكتاب الثالث' }], academicTerms: [{ termId: 'T1', resultStatus: 'approved' }] }),
      labels: __COLS.filter(column => column.optional === true).map(column => column.label)
    };
  })())`, sandbox));
  assert.equal(out.fresh.priorApprovedBooks.length, 2);
  assert.equal(out.fresh.priorApprovedBooks[0].book, 'الكتاب الأول');
  assert.equal(out.fresh.priorApprovedBooks[0].state, 'معتمدة سابقاً');
  assert.equal(out.fresh.priorApprovedBooks[0].source, 'import');
  assert.equal(out.graded.priorApprovedBooks, undefined, 'دارس له سجل: لا تُكتب فوق قائمته');
  assert.deepEqual(out.labels, ['ترم الدخول', 'الكتب المجتازة']);
});
