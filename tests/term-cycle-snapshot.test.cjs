/* لكل ترم لقطته: تواريخه وشكل دوراته وهل كان جاريًا، والنتيجة تشير إلى اللقطة التي حُكمت بها.
   بيانات اختبار فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext(settings = {}) {
  const sandbox = { console, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.__settings = settings;
  vm.runInContext(`
    globalThis.AppData = { settings: __settings, students: [], graduates: [], subjects: [] };
    globalThis.State = { currentUser: null, activeTab: {} };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

const catalog = [
  { id: 't1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', academicYear: '2026 / 2027', startDate: '2026-07-05', endDate: '2026-12-30' },
  { id: 't2', studyBook: 'الكتاب الثاني', termLabel: 'الترم الثاني', academicYear: '2026 / 2027', startDate: '2027-01-10', endDate: '2027-06-30' }
];

test('the term snapshot carries the cycle definitions in force and whether the term was running', () => {
  const ctx = createContext({
    activeTermId: 't1', termCatalog: catalog, settingsVersion: '2.3',
    academicStructure: { bookCycles: [
      { id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] },
      { id: 'B', name: 'الدورة (ب)', books: ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني'] }
    ] }
  });
  const snapshot = run(ctx, `SystemConfig.buildTermSnapshot('t1', { source: 'settings-save', actor: { uid: 'u1', name: 'أبونا' } })`);
  assert.equal(snapshot.termId, 't1');
  assert.equal(snapshot.running, true);
  assert.equal(snapshot.termPeriod.startDate, '2026-07-05');
  assert.equal(snapshot.termPeriod.endDate, '2026-12-30');
  assert.deepEqual(Array.from(snapshot.bookCycles).map(cycle => cycle.id), ['A', 'B']);
  assert.deepEqual(Array.from(snapshot.bookCycles[1].books), ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني']);
  const second = run(ctx, `SystemConfig.buildTermSnapshot('t2', {})`);
  assert.equal(second.running, false, 'الترم غير الجاري يُسجَّل كذلك في لقطته');
});

test('every term gets its own snapshot, and a term with an approved result is never rewritten', () => {
  const oldCycles = [{ id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] }];
  const newCycles = [{ id: 'A', name: 'الدورة (أ)', books: ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني'] }];
  const ctx = createContext({
    activeTermId: 't2', termCatalog: catalog, settingsVersion: '1.0',
    academicStructure: { bookCycles: oldCycles },
    termSnapshots: { t1: { termId: 't1', capturedAt: '2026-12-31T10:00:00.000Z', settingsVersion: '1.0', running: false,
      termPeriod: catalog[0], bookCycles: oldCycles, successPolicy: {}, spiritualPolicy: {} } }
  });
  run(ctx, `AppData.students.push({ id: 'S1', academicTerms: [{ termId: 't1', resultStatus: 'approved' }] });`);
  const next = run(ctx, `SystemConfig.snapshotInto({
    ...AppData.settings,
    academicStructure: { bookCycles: ${JSON.stringify(newCycles)} }
  }, { uid: 'u1', name: 'أبونا' })`);
  assert.ok(next.termSnapshots.t2, 'الترم غير المعتمد يأخذ لقطته عند الحفظ');
  assert.equal(next.termSnapshots.t2.running, true);
  assert.deepEqual(Array.from(next.termSnapshots.t2.bookCycles[0].books), ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني'], 'ويأخذ الدورات المعدلة');
  assert.equal(next.termSnapshots.t1.capturedAt, '2026-12-31T10:00:00.000Z', 'لقطة الترم المعتمد لا تُعاد كتابتها');
  assert.deepEqual(Array.from(next.termSnapshots.t1.bookCycles[0].books), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], 'ودوراته تبقى كما كانت');
});

test('a past term reads its own cycles even after the live settings change', () => {
  const ctx = createContext({
    activeTermId: 't2', termCatalog: catalog, settingsVersion: '1.0',
    academicStructure: { bookCycles: [{ id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] }] },
    termSnapshots: {
      t1: {
        termId: 't1', capturedAt: '2026-07-01T10:00:00.000Z', settingsVersion: '1.0', running: true,
        termPeriod: catalog[0], bookCycles: [{ id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] }],
        successPolicy: { minExamEntryPercent: 65 }, spiritualPolicy: { spiritualRequired: 65 }
      }
    }
  });
  /* الإعدادات الحية تغيّرت بعد الترم الأول */
  run(ctx, `AppData.settings.academicStructure = { bookCycles: [{ id: 'A', name: 'الدورة (أ)', books: ['الكتاب الرابع', 'الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول'] }] };`);
  const out = run(ctx, `(() => {
    const past = SystemConfig.termPolicies('t1');
    const live = SystemConfig.termPolicies('t2');
    return {
      frozen: past.frozen,
      pastCycles: Array.from(past.bookCycles[0].books),
      pastRunning: past.running,
      pastStart: past.termPeriod.startDate,
      liveCycles: Array.from(live.bookCycles[0].books),
      stored: Array.from(SystemConfig.termSnapshot('t1').bookCycles[0].books)
    };
  })()`);
  assert.equal(out.frozen, true);
  assert.deepEqual(Array.from(out.pastCycles), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], 'الترم الماضي يقرأ دوراته كما كانت');
  assert.equal(out.pastRunning, true);
  assert.equal(out.pastStart, '2026-07-05');
  assert.deepEqual(Array.from(out.liveCycles), ['الكتاب الرابع', 'الكتاب الثالث', 'الكتاب الثاني', 'الكتاب الأول'], 'والترم الحالي يقرأ الإعدادات الحية');
  assert.deepEqual(Array.from(out.stored), ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], 'واللقطة محفوظة كما هي');
});
