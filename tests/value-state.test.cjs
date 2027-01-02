/* نموذج قيمة الإعدادات (التحسين 03): محوران مستقلان — مصدر القيمة وحالة اعتمادها —
   والحالة تُقرأ من بيانات النظام الفعلية لا تُخترع، والنموذج قراءة فقط.
   الوحدة تعمل في سياق معزول: السجل الحقيقي + خدمة ترم وهمية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const registrySrc = read('public/js/core/settings-registry.js');
const valueSrc = read('public/js/core/value-state.js');

function boot({ termStatus = 'approved', versions = [] } = {}) {
  const sandbox = {
    console, JSON, Object, Array, String, Number, Boolean, Date, Math, Set, Map, Promise
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(registrySrc, sandbox);
  vm.runInContext('globalThis.__Registry = SettingsRegistry;', sandbox);
  sandbox.TermSettings = {
    statusOf: () => termStatus,
    versionsFor: () => versions,
    currentVersion: () => versions.filter(item => item.status === 'approved')[0] || null,
    FIELD_LABELS: { weeks: 'عدد الأسابيع', lectures: 'عدد المحاضرات', attendancePercent: 'نسبة الحضور' },
    canEdit: () => false
  };
  vm.runInContext(valueSrc, sandbox);
  vm.runInContext('globalThis.__VS = ValueState;', sandbox);
  return { vs: sandbox.__VS, registry: sandbox.__Registry, sandbox };
}

const PAST = new Date(Date.now() - 3 * 86400000).toISOString();
const FUTURE = new Date(Date.now() + 3 * 86400000).toISOString();

test('كل مفتاح في السجل له مصدر واحد، والمحسوبة والموروثة ليستا يدوية', () => {
  const { vs, registry } = boot();
  const keys = registry.keys();
  assert.ok(keys.length >= 30, 'السجل كما نعرفه: عشرات المفاتيح');
  keys.forEach(key => {
    const src = vs.sourceOf(key);
    assert.ok(['computed', 'manual', 'legacy'].includes(src.code), `${key}: مصدر معروف لا ${src.code}`);
    const kind = registry.get(key).kind;
    if (kind === 'computed' || kind === 'legacy') assert.notEqual(src.code, 'manual', `${key}: قديم أو محسوب لا يدوي`);
    if (['policy', 'config', 'structure'].includes(kind)) assert.equal(src.code, 'manual', `${key}: يدوي`);
  });
  assert.equal(vs.sourceOf('settingsVersion').code, 'computed');
  assert.equal(vs.sourceOf('academicYear').code, 'legacy');
  assert.equal(vs.sourceOf('totalWeeks').code, 'manual');
});

test('مفتاح غير معرّف يخرج «غير مصنفة» لا تخمينًا، ولا يُعرض قابلًا للتحرير', () => {
  const { vs } = boot();
  assert.equal(vs.sourceOf('__مفتاح_غير_موجود__').code, 'unclassified');
  const described = vs.describe({ key: '__مفتاح_غير_موجود__' });
  assert.equal(described.readOnly, true);
  assert.equal(described.editable, false);
});

test('مصادر حقول إصدار الترم: الأسابيع والمحاضرات محسوبة، والباقي يدوي، والغريب غير مصنف', () => {
  const { vs } = boot();
  assert.equal(vs.termFieldSource('weeks').code, 'computed');
  assert.equal(vs.termFieldSource('lectures').code, 'computed');
  assert.equal(vs.termFieldSource('attendancePercent').code, 'manual');
  assert.equal(vs.termFieldSource('absencePercent').code, 'manual');
  assert.equal(vs.termFieldSource('حقل_غريب').code, 'unclassified');
});

test('حالة الإصدار من تاريخ سريانه: سارٍ، أو يبدأ لاحقًا، أو مسودة — لا شيء ثالثًا', () => {
  const { vs } = boot();
  assert.equal(vs.stateOfVersion({ status: 'approved', effectiveFrom: PAST }).code, 'approved');
  assert.equal(vs.stateOfVersion({ status: 'approved', effectiveFrom: FUTURE }).code, 'scheduled');
  assert.equal(vs.stateOfVersion({ status: 'approved' }).code, 'scheduled', 'معتمد بلا تاريخ سريان لم يبدأ أثره بعد');
  assert.equal(vs.stateOfVersion({ status: 'draft' }).code, 'draft');
  assert.equal(vs.stateOfVersion({ status: 'rejected' }), null);
  assert.equal(vs.stateOfVersion(null), null);
});

test('حالة الترم من statusOf: الحالات الست كما هي في النظام، وكل واحدة بنصها في النموذج', () => {
  [['missing', 'missing'], ['draft', 'draft'], ['change_pending', 'change_pending'],
    ['approved', 'approved'], ['scheduled', 'scheduled'], ['locked', 'locked']].forEach(([raw, code]) => {
    const { vs } = boot({ termStatus: raw });
    const state = vs.stateOfTerm('T1');
    assert.equal(state.rawStatus, raw, `الخام كما هو: ${raw}`);
    assert.equal(state.code, code, `العرض من الخام: ${raw}`);
    assert.equal(state.label, vs.STATES[code].label, `النص من ثابت النموذج لا نسخة مكتبة: ${raw}`);
    assert.ok(state.label.length > 0 && state.icon && state.tone, `الحالة كاملة العرض: ${raw}`);
  });
});

test('حالات الطلبات ومسودات الاقتراح تُترجم كما هي، والغريب يعود فارغًا لا تخمينًا', () => {
  const { vs } = boot();
  assert.equal(vs.stateOfRequest('draft').code, 'draft');
  assert.equal(vs.stateOfRequest('submitted').code, 'pending');
  assert.equal(vs.stateOfRequest('returned').code, 'returned');
  assert.equal(vs.stateOfRequest('approved').code, 'approved');
  assert.equal(vs.stateOfRequest('rejected').code, 'rejected');
  assert.equal(vs.stateOfRequest('cancelled').code, 'cancelled');
  assert.equal(vs.stateOfRequest('حالة_غريبة'), null);
  assert.equal(vs.stateOfSettingsDraft('pending_manager').code, 'pending_manager');
  assert.equal(vs.stateOfSettingsDraft('pending_priest').code, 'pending_priest');
  assert.equal(vs.stateOfSettingsDraft('approved').code, 'approved');
  assert.equal(vs.stateOfSettingsDraft('rejected').code, 'rejected');
  assert.equal(vs.stateOfSettingsDraft('حالة_غريبة'), null);
});

test('حالة مفتاح السجل: بلا سياق تُقال خضوعه للاعتماد، وبسياق الترم تُقال حالته', () => {
  const { vs } = boot();
  assert.equal(vs.stateOfKey('totalWeeks').code, 'subject');
  assert.equal(vs.stateOfKey('totalWeeks', { termApproved: true }).code, 'approved');
  assert.equal(vs.stateOfKey('totalWeeks', { termApproved: false }).code, 'pending');
  assert.equal(vs.stateOfKey('centerName').code, 'no_approval');
  assert.equal(vs.stateOfKey('settingsVersion').code, 'approved', 'مفاتيح النظام بيد النظام');
  assert.equal(vs.stateOfKey('مفتاح_غريب'), null);
});

test('القيمة المقترحة لا تُخترع: بلا مسودة مفتوحة لا اقتراح، وبمسودة تُقرأ حالتها وقيمتها', () => {
  const { vs, sandbox } = boot();
  assert.equal(vs.proposalOf('lookups', { role: 'priest' }), null, 'لا SettingsDraft فلا اقتراح');
  sandbox.SettingsDraft = { pendingFor: () => [{ key: 'lookups', status: 'pending_priest', value: { a: 1 } }] };
  const proposal = vs.proposalOf('lookups', { role: 'priest' });
  assert.equal(proposal.state.code, 'pending_priest');
  assert.deepEqual(proposal.proposedValue, { a: 1 });
  assert.equal(vs.proposalOf('مفتاح_آخر', { role: 'priest' }), null);
});

test('describe يحمل المصدر والحالة والقيم وموضعها وإمكانية التحرير في كائن واحد', () => {
  const { vs } = boot({
    versions: [{ id: 'T1_v1', termId: 'T1', version: 1, status: 'approved', effectiveFrom: PAST, weeks: 25, lectures: 50, attendancePercent: 65 }]
  });
  const weeks = vs.describe({ field: 'weeks', termId: 'T1', version: 1 });
  assert.equal(weeks.source.code, 'computed');
  assert.equal(weeks.state.code, 'approved', 'محسوبة ومعتمدة معًا: المحوران مستقلان');
  assert.equal(weeks.effectiveValue, 25);
  assert.equal(weeks.readOnly, true);
  assert.equal(weeks.label, 'عدد الأسابيع');
  const manual = vs.describe({ key: 'totalWeeks' });
  assert.equal(manual.source.code, 'manual');
  assert.equal(manual.state.code, 'subject');
  assert.equal(manual.editable, true);
  const legacy = vs.describe({ key: 'academicYear' });
  assert.equal(legacy.readOnly, true);
  assert.equal(legacy.editable, false, 'الموروثة لا تُحرَّر من شاشات الإعدادات');
});

test('حالة الاقتراح تغلب حالة المفتاح: مقترحة لا معتمدة، والقيمة المعمول باسمها', () => {
  const { vs } = boot();
  const described = vs.describe({ key: 'lookups', proposal: { status: 'pending_priest', value: { a: 1 } } });
  assert.equal(described.state.code, 'pending_priest');
  assert.deepEqual(described.proposedValue, { a: 1 });
  const approved = vs.describe({ key: 'totalWeeks', termApproved: true });
  assert.equal(approved.state.code, 'approved');
  assert.equal(approved.effectiveState.code, 'approved');
});

test('حالات العرض كلها في القاموس، ولا حالتين بنص واحد', () => {
  const { vs } = boot();
  ['draft', 'pending', 'approved', 'returned', 'rejected', 'cancelled', 'inactive'].forEach(code => {
    assert.ok(vs.STATES[code], `حالة الوثيقة: ${code}`);
  });
  ['scheduled', 'change_pending', 'pending_manager', 'pending_priest', 'missing', 'locked', 'subject', 'no_approval'].forEach(code => {
    assert.ok(vs.STATES[code], `حالة النظام: ${code}`);
  });
  const labels = Object.values(vs.STATES).map(state => state.label);
  assert.equal(new Set(labels).size, labels.length, 'نص لكل حالة، ولا نص لحالتين');
  assert.equal(labels.length, 15);
});

test('النموذج قراءة فقط: لا تخزين ولا كتابة ولا شبكة في الملف', () => {
  assert.ok(!/localStorage|indexedDB|setDoc|updateDoc|addDoc|deleteDoc|runTransaction|DB\.|fetch\(/.test(valueSrc), 'لا أثر كتابي في النموذج');
});
