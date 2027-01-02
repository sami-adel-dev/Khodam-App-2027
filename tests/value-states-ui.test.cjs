/* طبقة العرض للنموذج الموحد (التحسين 03): الشارة نص وأيقونة وaria لا لونًا،
   والحقل المحسوب قراءة فقط، والمفتاح مطوي، والعرض لا يكتب شيئًا،
   والواجهات تقرأ النموذج ولا تحمل نصوصه القانونية.
   التشغيل في سياق معزول كالحقيقي: السجل ← النموذج ← المكوّنات ← خدمة الترم ← شاشات الترم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function boot({ withoutModel = false } = {}) {
  const past = new Date(Date.now() - 3 * 86400000).toISOString();
  const modal = { html: '' };
  const sandbox = {
    console, JSON, Object, Array, String, Number, Boolean, Date, Math, Set, Map, Promise,
    AppData: {
      settings: { termCatalog: [{ id: 'T1', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26' }] },
      termSettings: [
        { id: 'T1_v1', termId: 'T1', version: 1, status: 'approved', effectiveFrom: past, weeks: 25, lectures: 50,
          attendancePercent: 65, absencePercent: 35, startDate: '2027-01-09', endDate: '2027-06-26' }
      ]
    },
    State: { currentUser: { type: 'priest', data: { uid: 'p1', name: 'الأب الكاهن', role: 'priest' } } },
    Helpers: {
      escapeHtml: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
      isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest',
      isServiceManager: s => String(s?.role || '').toLowerCase() === 'service_manager'
    },
    document: { getElementById: () => null },
    showToast: () => {},
    showModal: html => { modal.html = html; },
    closeModal: () => {},
    renderApp: () => {},
    prompt: () => ''
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('public/js/core/settings-registry.js'), sandbox);
  if (!withoutModel) {
    vm.runInContext(read('public/js/core/value-state.js'), sandbox);
    vm.runInContext('globalThis.__VS = ValueState;', sandbox);
  }
  vm.runInContext(read('public/js/ui/components.js'), sandbox);
  vm.runInContext('globalThis.__UI = UI;', sandbox);
  vm.runInContext(read('public/js/services/term-settings.service.js'), sandbox);
  vm.runInContext(read('public/js/modules/term-settings.js'), sandbox);
  vm.runInContext('globalThis.__TSUI = TermSettingsUI;', sandbox);
  return { sandbox, modal, UI: sandbox.__UI, VS: sandbox.__VS, TSUI: sandbox.__TSUI };
}

test('لوحة إعدادات الترم تعرض الحالة بنص وأيقونة وaria من النموذج، لا لونًا فقط', () => {
  const { TSUI } = boot();
  const html = TSUI.renderPanel();
  assert.ok(html.includes('value-badge'), 'شارة الحالة من النموذج');
  assert.ok(html.includes('aria-label="الحالة:'), 'اسم الحالة كامل لقارئ الشاشة');
  assert.ok(html.includes('معتمد وساري'), 'النص القانوني من النموذج لا نص شاشة');
  assert.ok(html.includes('aria-hidden="true"'), 'الأيقونة والنص مزدوجان: رمز للعين واسم للقارئ');
});

test('نافذة عرض الإصدار تعلّم القيم المحسوبة أنها لا تُحرَّر، مع بقية المقارنة كما هي', () => {
  const { TSUI, modal } = boot();
  TSUI.openView('T1', 1);
  const html = modal.html;
  assert.ok(html.includes('عدد الأسابيع'), 'الحقل معروض');
  assert.ok(html.includes('المصدر: محسوبة'), 'مصدر الحقل المعلن لقارئ الشاشة');
  assert.ok(html.includes('محسوبة'), 'وشارة المصدر ظاهرة للعين');
  assert.ok(!html.includes('onchange="TermSettingsUI.syncComputed()"'), 'العرض للقراءة فقط');
  assert.ok(html.includes('إغلاق'), 'النافذة تنغلق كما كان؛ والاعتماد زر المسودات لا المعتمد');
});

test('فتح الشاشتين لا يكتب: لقطة البيانات قبل وبعد واحدة', () => {
  const { TSUI, sandbox } = boot();
  const before = JSON.stringify(sandbox.AppData);
  TSUI.renderPanel();
  TSUI.openView('T1', 1);
  assert.equal(JSON.stringify(sandbox.AppData), before, 'العرض قراءة فقط');
});

test('حقل القيمة المحسوبة قراءة فقط، ومفتاح الحالات مطوي بكل حالاته', () => {
  const { UI, VS } = boot();
  const field = UI.valueField({
    label: 'عدد الأسابيع', value: '25',
    source: VS.termFieldSource('weeks'), state: VS.stateOfTerm('T1'),
    reason: 'محسوبة من تاريخي الترم ويوم الخدمة'
  });
  assert.ok(field.includes('value-field'), 'بنية الحقل');
  assert.ok(!field.includes('<input'), 'لا حقل إدخال لقيمة محسوبة');
  assert.ok(field.includes('محسوبة'), 'مصدرها معلَن');
  assert.ok(field.includes('محسوبة من تاريخي الترم'), 'سبب الحساب معها');
  const legend = UI.valueLegend();
  assert.ok(legend.includes('<details'), 'المفتاح مطوي افتراضيًا حتى لا يزدحم الرأس');
  VS.LEGEND_STATES.forEach(code => assert.ok(legend.includes(VS.STATES[code].label), `حالة المفتاح: ${code}`));
  assert.ok(!legend.includes(VS.STATES.no_approval.label), 'مفتاح المركز لحالات الاعتماد لا لكل نص');
});

test('بلا نموذج تُرجع الشارة البديل القديم كما هو: لا مصدر ثانٍ ولا شارة ناقصة', () => {
  const { TSUI } = boot({ withoutModel: true });
  const html = TSUI.renderPanel();
  assert.ok(!html.includes('value-badge'), 'بلا نموذج لا شارة نموذج');
  assert.ok(!html.includes('معتمد وساري'), 'ولا نص النموذج');
  assert.ok(html.includes('badge-success'), 'البديل القديم ظاهر كما هو');
});

test('termStateBadge تفضّل النموذج، وتقول حالتها الصادقة لترم بلا إصدار لا أن تخفيها', () => {
  const { UI, VS } = boot();
  const badge = UI.termStateBadge('T1', '<span>بديل</span>');
  assert.ok(badge.includes('value-badge'), 'بالنموذج: شارة النموذج');
  assert.ok(!badge.includes('بديل'), 'والبديل يُهمل');
  const missing = UI.termStateBadge('لا_ترم', '<span>بديل</span>');
  assert.ok(missing.includes(VS.STATES.missing.label), 'وترم بلا إصدار يحمل حالته الصادقة');
  assert.ok(!missing.includes('بديل'), 'ولا يلجأ للبديل');
});

test('الواجهات الخمس تقرأ النموذج، ولا تحمل نصوصه القانونية مكررة', () => {
  const canonical = ['معتمد وساري', 'معتمد — وتعديل بانتظار الاعتماد', 'بانتظار تحويل الأمين',
    'بانتظار اعتماد الأب الكاهن', 'معاد للتصحيح', 'غير نشط أو مؤرشف', 'خاضع للاعتماد', 'قيمة مقترحة'];
  const files = ['public/js/ui/settings-centre.js', 'public/js/ui/settings-academic-unit.js',
    'public/js/ui/settings-term-wizard.js', 'public/js/ui/settings-policies-unit.js', 'public/js/modules/term-settings.js'];
  canonical.forEach(label => files.forEach(file => {
    assert.ok(!read(file).includes(label), `${file}: «${label}» من النموذج وحده`);
  }));
});

test('طور الترم وحالة اعتماده شيئان: المعتمد جاهز ولو معه تعديل ينتظر القرار', () => {
  const centre = read('public/js/ui/settings-centre.js');
  const policies = read('public/js/ui/settings-policies-unit.js');
  const wizard = read('public/js/ui/settings-term-wizard.js');
  const module = read('public/js/modules/term-settings.js');
  assert.ok(centre.includes("['approved', 'change_pending', 'scheduled'].includes(rawStatus)"), 'المركز: المعتمد بكل صوره جاهز');
  assert.ok(centre.includes('ValueState.stateOfTerm(term.id)'), 'ونص الحالة من النموذج');
  assert.equal((centre.match(/status\.approved === true/g) || []).length, 2, 'بطاقتا الأكاديمية والسياسات في المركز من حالة الاعتماد لا الطور');
  const strip = centre.slice(centre.indexOf('function statusStrip()'), centre.indexOf('function alertBand()'));
  assert.ok(strip.includes("status.approved ? 'ok' : 'gold'"), 'شريط الحالة من حالة الاعتماد');
  assert.ok(strip.includes('valueLegend()'), 'ومفتاح الحالات تحته');
  ['UI.termStateBadge(id, fallbackBadge)', 'UI.termStateBadge(term.id, fallbackBadge)', 'UI.termStateBadge(termId, fallbackBadge)'].forEach((call, index) => {
    const source = [wizard, read('public/js/ui/settings-academic-unit.js'), module][index];
    assert.ok(source.includes(call), `شارة الحالة عبر المكوّن الموحد (${index + 1} من 3)`);
  });
  assert.ok(policies.includes('ValueState.stateOfTerm(term.id)') && policies.includes('ValueState.stateOfKey(key'), 'حالة السياسات من النموذج');
});

test('النموذج مسجَّل في المحمّل بعد خدمة الترم وبعد السجل، وقبل المكوّنات والشاشات', () => {
  const loader = read('public/js/loader.js');
  assert.ok(loader.includes("'./core/value-state.js'"), 'مدخل النموذج في القائمة');
  const at = loader.indexOf("'./core/value-state.js'");
  assert.ok(at > loader.indexOf("'./core/settings-registry.js'"), 'بعد السجل');
  assert.ok(at > loader.indexOf("'./services/term-settings.service.js'"), 'وبعد خدمة الترم');
  assert.ok(at < loader.indexOf("'./ui/components.js'"), 'وقبل المكوّنات والشاشات');
});
