/* معالج الترم: أربع خطوات، يبدأ من الترم المعتمد السابق، ولا يُعتمد ترم ناقص أو متعارض.
   الاختبار يشغّل الوحدة في سياق معزول، فلا يحتاج متصفحًا ولا شبكة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public/js/ui/settings-term-wizard.js'), 'utf8');

function harness(options = {}) {
  const toasts = [];
  const calls = { saveDraft: 0, approve: 0, savedValues: null };
  const previous = {
    termId: 't-prev', version: 1, status: 'approved',
    startDate: '2026-07-04', endDate: '2026-12-26', serviceDay: 'السبت',
    attendancePercent: 65, absencePercent: 35, spiritualPercent: 70, examEntryPercent: 65,
    yearWorksPercent: 55, lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12,
    nonSubmissionMonths: 3, noteDeadlineDay: 5
  };
  const terms = [
    { id: 't-prev', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: '2026-07-04', endDate: '2026-12-26', serviceDay: 'السبت', academicYear: '2026/2027' },
    { id: 't-new', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', startDate: '', endDate: '', serviceDay: 'السبت', academicYear: '2026/2027' }
  ];
  const TermSettings = {
    SERVICE_DAYS: ['الجمعة', 'السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
    catalog: () => terms,
    currentVersion: id => (String(id) === 't-prev' ? previous : null),
    draftVersion: () => null,
    statusOf: id => (String(id) === 't-prev' ? 'approved' : 'missing'),
    isLocked: () => Boolean(options.locked),
    midTermBlocked: () => false,
    canEdit: () => options.canEdit !== false,
    canApprove: () => options.canApprove !== false,
    valuesForEditor: (id, term) => ({ ...term, termId: id }),
    weeksBetween: (start, end) => (start && end && end > start ? 26 : 0),
    lecturesFor: weeks => Number(weeks) * 2,
    saveDraft: (termId, values, actor, opts) => { calls.saveDraft += 1; calls.savedValues = values; calls.saveDraftOptions = opts || null; return { record: { version: 1 }, write: Promise.resolve() }; },
    approve: (termId, actor, opts) => { calls.approve += 1; calls.approveOptions = opts || null; return { write: Promise.resolve() }; }
  };
  const context = vm.createContext({
    console, Number, String, Math, JSON, Promise, Array, Object, Date, RegExp,
    AppData: { subjects: [{ label: 'المزامير', value: 'psalms', books: ['الكتاب الأول'], examQuestions: 30, countInTotal: true, retired: false }] },
    Helpers: { escapeHtml: value => String(value ?? '') },
    ArCount: { label: (n, key) => `${n} ${key}` },
    TermSettings,
    State: { currentUser: { type: 'admin', data: { role: 'father_priest' } } },
    showToast: (message, type) => toasts.push({ message, type }),
    renderApp: () => {},
    ...(options.stash ? { window: { localStorage: {
      getItem: () => JSON.stringify(options.stash),
      setItem: () => {},
      removeItem: () => {}
    } } } : {})
  });
  vm.runInContext(`${source}\n;globalThis.__W = TermWizard;`, context);
  return { W: context.__W, calls, toasts };
}

test('term wizard: the new term starts from the previous approved term, not from invented numbers', () => {
  const { W } = harness();
  W.start('t-new');
  const values = W.state().values;
  assert.equal(values.startDate, '', 'تاريخ الترم الجديد يبقى ناقصًا حتى يكتبه الأمين');
  assert.equal(values.spiritualPercent, 70, 'القيمة المناظرة تُقرأ من الترم المعتمد السابق');
  assert.equal(values.lessonsToPrepare, 5);
  assert.equal(values.studyBook, 'الكتاب الأول');
});

test('term wizard: a missing value blocks approval instead of being filled with a substitute', () => {
  const { W, calls, toasts } = harness();
  W.start('t-new');
  const before = W.checks();
  assert.ok(before.missing.includes('بداية الترم'));
  assert.ok(before.missing.includes('نهاية الترم'));
  W.approve();
  assert.equal(calls.approve, 0, 'لا اعتماد وترم ناقص');
  assert.ok(toasts.some(item => item.type === 'error'));
});

test('term wizard: a contradiction between the two dates blocks approval', () => {
  const { W, calls } = harness();
  W.start('t-new');
  W.setField('startDate', '2027-01-05');
  W.setField('endDate', '2026-12-20');
  const { conflicts } = W.checks();
  assert.ok(conflicts.some(text => text.includes('نهاية الترم قبل بدايته')));
  W.approve();
  assert.equal(calls.approve, 0);
});

test('term wizard: attendance and absence stay two faces of one number', () => {
  const { W } = harness();
  W.start('t-new');
  W.setField('attendancePercent', 70);
  assert.equal(W.state().values.absencePercent, 30);
  W.setField('absencePercent', 25);
  assert.equal(W.state().values.attendancePercent, 75);
});

test('term wizard: nothing is written before the review step, and the review writes one draft', async () => {
  const { W, calls } = harness();
  W.start('t-new');
  W.setField('startDate', '2027-01-01');
  W.setField('endDate', '2027-06-30');
  await W.next();
  assert.equal(calls.saveDraft, 0, 'الخطوة الأولى لا تكتب شيئًا على قاعدة البيانات');
  assert.equal(W.state().step, 2);
  await W.next();
  await W.next();
  assert.equal(W.state().step, 4);
  assert.equal(calls.saveDraft, 0, 'لا كتابة قبل المراجعة');
  await W.saveOnce();
  assert.equal(calls.saveDraft, 1, 'مسودة واحدة عند المراجعة');
});

test('term wizard: without the priest permission there is no approve path, only a saved draft', async () => {
  const { W, calls } = harness({ canApprove: false });
  W.start('t-new');
  W.setField('startDate', '2027-01-01');
  W.setField('endDate', '2027-06-30');
  W.approve();
  assert.equal(calls.approve, 0, 'غير الأب الكاهن لا يعتمد');
  await W.next(); await W.next(); await W.next();
  assert.equal(W.state().step, 4);
  const html = W.render();
  assert.ok(!html.includes('TermWizard.approve()'), 'لا زر اعتماد لمن لا يملكه');
  assert.ok(html.includes('حفظ مسودة واحدة وإرسالها للاعتماد'));
});

/* تعبئة كل حقول الترم: الأرقام والتواريخ والكتاب */
function fillTerm(W) {
  const values = {
    startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت',
    studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني',
    attendancePercent: 65, absencePercent: 35, spiritualPercent: 70, examEntryPercent: 65,
    yearWorksPercent: 55, lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12,
    nonSubmissionMonths: 3, noteDeadlineDay: 5
  };
  Object.entries(values).forEach(([key, value]) => W.setField(key, value));
}

test('term wizard: a started term cannot be approved without a written reason and a future effective date', () => {
  const { W, calls, toasts } = harness({ locked: true });
  W.start('t-prev');
  W.next(); W.next(); W.next();
  assert.equal(W.state().step, 4);
  assert.equal(W.checks().conflicts.some(text => text.includes('سبب التعديل')), true, 'السبب شرط');
  assert.equal(W.checks().conflicts.some(text => text.includes('تاريخ السريان')), true, 'تاريخ السريان شرط');
  W.approve();
  assert.equal(calls.approve, 0, 'لا اعتماد بلا سبب وتاريخ سريان');
  assert.ok(toasts.some(item => item.type === 'error'));
});

test('term wizard: approval passes the reason and the effective date to the engine, not an empty object', async () => {
  const { W, calls } = harness({ locked: true });
  W.start('t-prev');
  W.next(); W.next(); W.next();
  /* القيم الرقمية تُستكمل هنا لأن الحاوية لا تحمل الإصدار المعتمد السابق */
  const numbers = { attendancePercent: 65, absencePercent: 35, spiritualPercent: 70, examEntryPercent: 65, yearWorksPercent: 55, lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5 };
  Object.entries(numbers).forEach(([key, value]) => W.setField(key, value));
  W.setChangeReason('تصحيح نسبة الحضور بعد مراجعة الكنترول');
  const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  W.setEffectiveFrom(future);
  assert.deepEqual(JSON.parse(JSON.stringify(W.checks().conflicts)), [], 'لا تعارض بعد استكمال السبب والتاريخ');
  W.approve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls.approve, 1);
  assert.equal(calls.approveOptions.reason, 'تصحيح نسبة الحضور بعد مراجعة الكنترول');
  assert.ok(String(calls.approveOptions.effectiveFrom).startsWith(future), 'تاريخ السريان يُمرَّر كما هو');
});

test('term wizard: the effective date is refused if it is not in the future', () => {
  const { W } = harness({ locked: true });
  W.start('t-prev');
  W.next(); W.next(); W.next();
  W.setChangeReason('سبب مكتوب');
  W.setEffectiveFrom('2020-01-01');
  assert.equal(W.checks().conflicts.some(text => text.includes('المستقبل')), true);
});

test('term wizard: the wizard is rendered inside the academic term tab when it is open', () => {
  const unit = fs.readFileSync(path.join(root, 'public/js/ui/settings-academic-unit.js'), 'utf8');
  const render = unit.slice(unit.indexOf('function render()'), unit.indexOf('function openBatchModal('));
  assert.ok(render.includes('TermWizard.isOpen()'), 'الفتح يُقرأ من المعالج');
  assert.ok(render.includes('TermWizard.render()'), 'وشاشته تُرسم هنا');
  assert.ok(render.indexOf('TermWizard.render()') < render.indexOf('batchTable()'), 'المعالج فوق شاشة الدفعة');
});

test('term wizard: one clear path per role — the priest approves, the manager sends a draft', () => {
  const footer = source.slice(source.indexOf("state.step === 4 && mayApprove()") - 200, source.indexOf("state.step === 4 && mayApprove()") + 700);
  assert.ok(footer.includes("mayApprove() ? `<button") && footer.includes('>اعتماد الترم</button>'), 'زر الاعتماد للأب');
  assert.ok(!/mayEdit\(\) && mayApprove\(\)/.test(footer), 'الأب مايشوفش زرّين');
  assert.ok(footer.includes("mayEdit() && !mayApprove()"), 'الأمين يشوف زر المسودة وحده');
  assert.ok(!/>حفظ مسودة</.test(footer), 'مافيش زر مسودة ثانٍ جانب الاعتماد');
});

test('الاعتماد يكتب المسودة ثم يعتمدها: مفيش اعتماد بلا مسودة', async () => {
  const { W, calls } = harness({ locked: false });
  W.start('t-new');
  W.next(); W.next(); W.next();
  fillTerm(W);
  assert.equal(W.checks().missing.length, 0, 'القيم مكتملة');
  W.approve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls.saveDraft, 1, 'المسودة اتكتبت');
  assert.equal(calls.approve, 1, 'وبعدها الاعتماد');
});

test('الأب الكاهن لا يرفع طلب اعتماد على نفسه', () => {
  const { W, calls } = harness({ locked: true });
  W.start('t-prev');
  W.next(); W.next(); W.next();
  const numbers = { attendancePercent: 65, absencePercent: 35, spiritualPercent: 70, examEntryPercent: 65, yearWorksPercent: 55, lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5 };
  Object.entries(numbers).forEach(([key, value]) => W.setField(key, value));
  W.setChangeReason('سبب مكتوب');
  W.setEffectiveFrom(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  W.approve();
  return new Promise(resolve => setTimeout(resolve, 0)).then(() => {
    assert.equal(calls.saveDraftOptions.noRequest, true, 'الكتابة بلا طلب اعتماد وسيط');
    assert.ok(String(calls.saveDraftOptions.effectiveFrom).includes('T00:00:00'), 'تاريخ السريان يروح للمسودة كمان');
  });
});

test('الأمين يرسل مسودة واحدة فعليًا', () => {
  const { W, calls } = harness({ canApprove: false, locked: false });
  W.start('t-new');
  W.next(); W.next(); W.next();
  fillTerm(W);
  W.saveOnce();
  return new Promise(resolve => setTimeout(resolve, 0)).then(() => {
    assert.equal(calls.saveDraft, 1, 'مسودة واحدة اتكتبت');
    assert.equal(calls.approve, 0, 'ومايعتمدش بنفسه');
    assert.notEqual(calls.saveDraftOptions && calls.saveDraftOptions.noRequest, true, 'طلبه يروح للأب الكاهن');
  });
});

test('term wizard: a stale empty stash does not wipe the academic year of the term', () => {
  const { W } = harness({ stash: { values: { academicYear: '' }, step: 2 } });
  W.start('t-new');
  assert.equal(W.state().values.academicYear, '2026/2027', 'العام يُقرأ من الترم لا من فراغ محفوظ');
});

test('term wizard: a filled saved value still wins over the term', () => {
  const { W } = harness({ stash: { values: { academicYear: '2027 / 2028' }, step: 2 } });
  W.start('t-new');
  assert.equal(W.state().values.academicYear, '2027 / 2028', 'المكتوب على الجهاز يُحترم');
});
