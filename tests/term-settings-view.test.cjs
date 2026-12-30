/* عرض الإصدار قبل اعتماده: لا اعتماد أعمى.
   الشاشة تعرض كل الحقول مقروءة، وتُظهر الفرق لكل حقل عن آخر إصدار معتمد (قديم ← جديد)،
   وتقول «أول إصدار» حين لا يوجد سابق. وتحتها: اعتماد، وتعديل للمسودة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const base = (overrides = {}) => ({
  studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني',
  startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', weeks: 25, lectures: 50,
  attendancePercent: 65, absencePercent: 35, spiritualPercent: 65, examEntryPercent: 65,
  yearWorksPercent: 55, lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12,
  nonSubmissionMonths: 3, noteDeadlineDay: 5,
  termStartTs: '2027-01-09T00:00:00.000Z', effectiveFrom: '2027-01-09T00:00:00.000Z',
  submittedByName: 'أمين خدمة إعداد خدام',
  ...overrides
});

function boot({ records, user }) {
  let modal = '';
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData: {
      settings: { termCatalog: [{ id: 'T1', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26' }], termSettingsMidTermBlocked: {} },
      termSettings: records, students: [], servants: [], approvalRequests: []
    },
    State: { currentUser: user },
    Helpers: {
      escapeHtml: v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
      isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest',
      isServiceManager: s => String(s?.role || '').toLowerCase() === 'service_manager'
    },
    document: { getElementById: () => null },
    showToast: () => {},
    showModal: html => { modal = html; },
    closeModal: () => {},
    renderApp: () => {},
    prompt: () => '',
    SystemConfig: {
      successPolicy: () => ({ minExamEntryPercent: 65, spiritualRequired: 65, courseworkRequired: 55 }),
      spiritualPolicy: () => ({ confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5 })
    }
  });
  vm.runInContext(read('public/js/services/term-settings.service.js') + '\n;globalThis.TermSettings = TermSettings;', context);
  vm.runInContext(read('public/js/modules/term-settings.js') + '\n;globalThis.TermSettingsUI = TermSettingsUI;', context);
  return { ctx: context, modal: () => modal };
}

const priest = { type: 'priest', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest' } };

test('the priest can read every field of a draft before approving it', () => {
  const env = boot({
    user: priest,
    records: [base({ id: 'T1_v2', termId: 'T1', version: 2, status: 'draft', attendancePercent: 75, absencePercent: 25, lessonsToPrepare: 6 })]
  });
  env.ctx.TermSettingsUI.openView('T1', 2);
  const html = env.modal();
  for (const label of ['نسبة الحضور', 'نسبة الغياب', 'نسبة النوتة الروحية', 'نسبة دخول الامتحان', 'نسبة أعمال السنة', 'دروس التحضير في الترم', 'عدد الأسابيع', 'عدد المحاضرات', 'يوم الخدمة']) {
    assert.ok(html.includes(label), `الحقل ${label} معروض`);
  }
  assert.ok(html.includes('اعتماد'), 'زر الاعتماد تحت العرض');
  assert.ok(html.includes('تعديل'), 'زر التعديل للمسودة');
  assert.ok(!html.includes('onchange="TermSettingsUI.syncComputed()"'), 'العرض للقراءة فقط، بلا حقول تحرير');
});

test('the change is shown field by field against the last approved version', () => {
  const env = boot({
    user: priest,
    records: [
      base({ id: 'T1_v1', termId: 'T1', version: 1, status: 'approved', attendancePercent: 65, absencePercent: 35, approvedByName: 'الأب الكاهن', approvedAt: '2026-12-01' }),
      base({ id: 'T1_v2', termId: 'T1', version: 2, status: 'draft', attendancePercent: 75, absencePercent: 25 })
    ]
  });
  env.ctx.TermSettingsUI.openView('T1', 2);
  const html = env.modal();
  assert.ok(html.includes('مقارنة بالإصدار 1'), 'العرض يقول بأي إصدار يقارن');
  assert.ok(/65<\/span> ← <strong>75/.test(html), 'الحضور: 65 ← 75');
  assert.ok(/35<\/span> ← <strong>25/.test(html), 'الغياب: 35 ← 25');
  assert.ok(!/65<\/span> ← <strong>65/.test(html), 'الحقل الذي لم يتغير لا يُعرض كفرق');
});

test('a first version says it is the first, with nothing to compare against', () => {
  const env = boot({ user: priest, records: [base({ id: 'T1_v1', termId: 'T1', version: 1, status: 'draft' })] });
  env.ctx.TermSettingsUI.openView('T1', 1);
  const html = env.modal();
  assert.ok(html.includes('أول إصدار'), 'يقول إنه أول إصدار');
  assert.ok(!html.includes('←'), 'لا فروق بلا سابق');
  assert.ok(html.includes('اعتماد'), 'ويُعرض للاعتماد');
});

test('the approval queue offers the same view for a settings request', () => {
  const service = read('public/js/services/approval-center.service.js');
  assert.ok(service.includes("r.targetRef?.collection === 'termSettings'"), 'الطابور يعرف طلبات إعدادات الترم');
  assert.ok(service.includes("TermSettingsUI.openView("), 'وفيه زر عرض يفتح نفس الشاشة');
  const ui = read('public/js/modules/term-settings.js');
  assert.ok(ui.includes('openView'), 'الشاشة معرّفة وموجودة في الواجهة');
  assert.ok(ui.includes('renderPendingCard') && ui.includes('openView('), 'بطاقة الكاهن تعرض الإصدار قبل الاعتماد');
});
