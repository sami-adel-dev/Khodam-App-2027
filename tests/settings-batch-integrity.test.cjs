/* الدفعة في الشاشة: البطاقة تبدأ من الترم الجاري، والحفظ من التابات الجديدة
   ما يمسحش مفتاح مش ظاهر فيها، وتاب الإعدادات العامة القديم ما يمسحش الدفعات. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n?/g, '\n');

test('the batch card starts from the batch that holds the running term', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  const from = unit.indexOf('function currentBatch()');
  const body = unit.slice(from, unit.indexOf('function selectedTerm()'));
  assert.ok(body.indexOf('const running = activeTerm()') < body.indexOf('return live || list[0]'), 'الترم الجاري قبل أول دفعة');
  assert.ok(body.includes('const holder = list.find(batch => batch.termIds.some(id => String(id) === String(running.id)));'), 'دفعة الترم الجاري تُبحث بالمعرّف');
  assert.ok(body.includes("phase(term).key === 'current'"), 'وبعدها أي دفعة فيها ترم نشط');
});

test('the card says which terms sit outside every explicit batch, and warns about an empty batch', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('AcademicBatches.unattached()'), 'الشاشة تقرأ الترمات غير المربوطة');
  assert.ok(unit.includes('مش داخل في أي دفعة صريحة'), 'وتقولها بالعربي');
  assert.ok(unit.includes('دفعة بلا ترمات'), 'والدفعة الفاضية ليها تحذير ظاهر');
});

test('every save of the academic structure keeps the keys it does not show', () => {
  const academic = read('public/js/ui/settings-academic-unit.js');
  const service = read('public/js/ui/settings-service-unit.js');
  assert.ok(academic.includes("{ ...(settings().academicStructure || {}), batches:"), 'حفظ الدفعة يحتفظ بدورات الكتب وغيرها');
  assert.ok(service.includes('const current = { ...(before.academicStructure || {}) };'), 'حفظ الهيكل يبدأ من الحالي');
  assert.ok(service.includes('...current,'), 'ويضيف عليه بدل ما يبني من الأول');
});

test('the old general settings screen no longer rebuilds the academic structure from scratch', () => {
  const admin = read('public/js/modules/admin.js');
  const from = admin.indexOf('async function saveGeneralSettings()');
  const body = admin.slice(from, admin.indexOf('function selectAttendancePolicyTerm'));
  assert.ok(body.includes('...(AppData.settings.academicStructure || {})'), 'بيقرأ الهيكل المحفوظ قبل التعديل');
  assert.ok(body.indexOf('...(AppData.settings.academicStructure || {})') < body.indexOf('studyBooks,'), 'والقراءة قبل الحقول');
});

test('one source for the running term: the landing card and the batch card cannot disagree', () => {
  const centre = read('public/js/ui/settings-centre.js');
  const academic = read('public/js/ui/settings-academic-unit.js');
  assert.ok(centre.includes('function currentTerm()'), 'المركز يعرّف الترم الجاري مرة واحدة');
  assert.ok(centre.includes('label: `${term.termLabel || term.id} · ${phase.label}`'), 'الحالة تُبنى من نفس الترم');
  assert.ok(centre.includes("status.short || status.label"), 'الكروت تقرأ نفس الحالة المختصرة');
  assert.ok(academic.includes("SettingsCentre.currentTerm()?.id"), 'بطاقة الدفعة تقرأ نفس الدالة');
  assert.ok(!/termStatus\(\)[\s\S]{0,200}TermSettings\.statusLabel/.test(centre), 'مافيش مصدر تاني لحالة الترم');
});

test('the books tab writes the cycle itself, and the link table is computed not stored', () => {
  const unit = read('public/js/ui/settings-curriculum-unit.js');
  assert.ok(unit.includes("SettingsStore.set('academicStructure'"), 'الكتابة على الهيكل الأكاديمي');
  assert.ok(unit.includes('{ ...(settings().academicStructure || {}), bookCycles: cycles }'), 'دورات الكتب تُحفظ مع الاحتفاظ بباقي المفاتيح');
  assert.ok(unit.includes('class="cycleBook"') && unit.includes('data-cycle='), 'كل موضع كتاب له اختيار مربوط بدورته');
  assert.ok(unit.includes('saveCycle') && unit.includes('openCycleModal'), 'تحديث الدورة وإضافة دورة');
  assert.ok(unit.includes("'مربوط'"), 'الحالة تُحسب من وجود الكتاب والترم');
  assert.ok(!/bookLinks|termBooks|bookBindings/.test(unit), 'مافيش جدول ربط مخزَّن بجانب الدورة');
});

test('the review checklist reads the same conditions as the wizard, and approval stays in one place', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('function reviewChecks(term)'), 'الشروط معروضة كقائمة');
  ['تواريخ الترم', 'عدد الأسابيع', 'منهج الترم', 'سياسات الترم معتمدة', 'دورة كتب'].forEach(label => {
    assert.ok(unit.includes(label), `شرط: ${label}`);
  });
  assert.ok(unit.includes("TermSettings.versionsFor(term.id).some(item => item && item.status === 'approved')"), 'الاعتماد يُقرأ من إصدار الترم المعتمد');
  assert.ok(!/function approveTerm|setSettingsConfirmed\(.*term/i.test(unit), 'مافيش مسار اعتماد تاني في الشاشة');
  assert.ok(unit.includes('الاعتماد من خطوة المراجعة في المعالج، مرة واحدة'), 'الاعتماد من مكان واحد');
});

test('the change log reads the audit log and the approval requests, not a new log', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('Array.isArray(AppData.logs)'), 'يقرأ سجل العمليات');
  assert.ok(unit.includes('Array.isArray(AppData.settingsDrafts)'), 'ويقرأ طلبات الاعتماد');
  assert.ok(!/DB\.addLog\(\{ action: 'سجل/.test(unit), 'مافيش سجل جديد بيتكتب');
});

test('merging panels into one tab does not repeat the shared registers card or the wrapper id', () => {
  const unit = read('public/js/ui/settings-policies-unit.js');
  assert.ok(unit.includes('renderPanel(key, false)'), 'اللوحات المشتركة تُستدعى بلا لوائحها');
  assert.ok(!/renderMany\(keys = \[\]\)[\s\S]{0,220}registersCard\(\)/.test(unit), 'لوائح السياسات ما تتكررش في التاب المدموج');
  assert.equal((unit.match(/id="settingsPoliciesUnit"/g) || []).length, 2, 'معرّف واحد في render وواحد في renderMany');
});

test('every heading in the centre carries «؟», the landing included', () => {
  const centre = read('public/js/ui/settings-centre.js');
  const from = centre.indexOf('function render()');
  const body = centre.slice(from, centre.indexOf('/* ---------------- «؟» على كل عنوان'));
  assert.ok(body.includes("document.getElementById('settingsCentreRoot')"), 'التزيين على جذر المركز كله');
  assert.ok(body.includes('decorateSectionHelp(host'), 'التزيين بيتنادى لكل شاشة');
  assert.ok(!/if \(unit\) stripLongProse/.test(body) === false, 'الشرح الطويل يُشال من شاشات الأقسام');
});

test('no explanatory sentences are written inside the settings screens', () => {
  const files = ['public/js/ui/settings-academic-unit.js', 'public/js/ui/settings-backup-unit.js', 'public/js/ui/settings-service-unit.js', 'public/js/ui/settings-policies-unit.js'];
  files.forEach(file => {
    const source = read(file);
    assert.ok(!source.includes('التعديل من المعالج: إصدار جديد يُعتمد'), `${file}: شرح محرّر الترم`);
    assert.ok(!source.includes('كل نسخة واستعادة تُسجَّل باسم من نفّذها ووقتها'), `${file}: شرح النسخ`);
    assert.ok(!source.includes('التصدير للقراءة والمراجعة'), `${file}: شرح التصدير`);
    assert.ok(!source.includes('تُقرأ من جهاز المستخدم'), `${file}: شرح العرض`);
    assert.ok(!source.includes('التعديل من تاب «الدرجات والتقييم»'), `${file}: شرح أعمال السنة`);
  });
});

test('closing a term goes through the freeze engine and is the priest decision', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('function closeTerm()'), 'زر إغلاق الترم موجود');
  assert.ok(unit.includes("if (!isReviewer()) return toast('إغلاق الترم قرار الأب الكاهن', 'error');"), 'الإغلاق للأب الكاهن وحده');
  assert.ok(unit.includes('return freezeTermSnapshot(termId);'), 'الكتابة على محرك التثبيت القائم');
  assert.ok(!/DB\.setSettingsConfirmed\(/.test(unit), 'مافيش كتابة مباشرة من الشاشة');
  assert.ok(unit.includes('تأكيد إغلاق الترم'), 'تأكيد صريح قبل التثبيت');
});

test('policy saves go through approval only for the keys the registry marks approvalRequired', () => {
  const admin = read('public/js/modules/admin.js');
  const from = admin.indexOf('const policyKeys =');
  const body = admin.slice(from, from + 2200);
  const gate = admin.slice(admin.indexOf('async function writeSettingsGated('), admin.indexOf('function bumpSettingsVersion('));
  assert.ok(gate.includes("SettingsRegistry.get(key)?.approvalRequired"), 'الفحص من السجل لا من قائمة مكتوبة');
  assert.ok(gate.includes('SettingsDraft.submit({ key, value: next[key]'), 'المفاتيح المحتاجة اعتماد تروح طلب');
  assert.ok(gate.includes('const merged = { ...before };'), 'الباقي يتكتب مباشرة على الحالة المحفوظة');
  const policyFrom = admin.indexOf('async function saveSystemPolicies()');
  const policyBody = admin.slice(policyFrom, policyFrom + 6000);
  assert.ok(policyBody.includes("keys: ['successPolicy', 'spiritualPolicy', 'delayPolicy']"), 'السياسات تمر بالبوابة');
  assert.ok(policyBody.includes('أُرسلت السياسات إلى الأب الكاهن للاعتماد'), 'رسالة واضحة للمرسل');
  assert.ok(!/DB\.setSettingsConfirmed\(settings\)/.test(policyBody), 'مافيش كتابة للكائن كله في المسارين');
});

test('a term that already started cannot be saved without a written reason from the wizard', () => {
  const wizard = read('public/js/ui/settings-term-wizard.js');
  assert.ok(wizard.includes('const midTermLocked = ()'), 'القفل يُقرأ من محرك الترم');
  assert.ok(wizard.includes('TermSettings.isLocked(state.termId)'), 'نفس دالة القفل');
  assert.ok(wizard.includes('سبب التعديل مطلوب'), 'السبب شرط في الفحص');
  assert.ok(wizard.includes('id="wizardChangeReason"'), 'حقل السبب ظاهر في خطوة المراجعة');
  /* مسار كتابة واحد: السبب وتاريخ السريان يُمرَّران معه، والإرسال والاعتماد
     الاتنين بيمروا عليه — فمافيش حفظ يفلت من السبب. */
  const write = wizard.slice(wizard.indexOf('function writeDraft('), wizard.indexOf('function saveOnce()'));
  assert.ok(write.includes('reason: changeReason()'), 'السبب يُمرَّر مع الكتابة');
  assert.ok(write.includes('effectiveFrom'), 'وتاريخ السريان معه');
  assert.ok(wizard.includes('return writeDraft().then('), 'الإرسال بيمر على نفس الكتابة');
  /* الاعتماد يمر على نفس الكتابة، ويؤجّل تثبيت التواريخ فيها ليكتبها مرة واحدة بعده */
  assert.ok(wizard.includes('writeDraft({ deferSettings: true }).then('), 'والاعتماد بيكتب قبل ما يعتمد');
  assert.ok(wizard.indexOf('writeDraft({ deferSettings: true })') < wizard.indexOf('TermSettings.approve('), 'والاعتماد بيكتب قبل ما يعتمد');
  assert.ok(wizard.includes('setChangeReason'), 'التغيير يُسجَّل في حالة المعالج');
});

test('the legacy term editor is gone from the academic tab', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(!unit.includes('renderSystemTermTab'), 'المحرر القديم ما بقاش يُعرض');
  assert.ok(!unit.includes('<details class="unit-more">'), 'القسم المطوي اتشال');
});

test('report access permissions go through the approval path like the policies', () => {
  const dash = read('public/js/ui/admin-dashboard.js');
  const from = dash.indexOf('async function saveReportAccess()');
  const body = dash.slice(from, from + 1600);
  assert.ok(body.includes("SettingsDraft.submit({ key: 'reportAccess'"), 'طلب اعتماد على المفتاح');
  const submitAt = body.indexOf("SettingsDraft.submit({ key: 'reportAccess'");
  const directAt = body.indexOf('await DB.setSettingsConfirmed(settings)');
  assert.ok(directAt === -1 || directAt > submitAt, 'الكتابة المباشرة في فرع الاحتياطي فقط، بعد مسار الاعتماد');
  assert.ok(body.includes('أُرسلت صلاحيات التقارير إلى الأب الكاهن للاعتماد'), 'رسالة واضحة');
});

test('the registry tells the truth about the lookups key', () => {
  const registry = read('public/js/core/settings-registry.js');
  const line = registry.split('\n').find(item => item.includes("key: 'lookups'")) || '';
  assert.ok(line.includes('approvalRequired: true'), 'lookups يمر باعتماد كالمسار الفعلي');
});

test('every screen writer goes through the one gate, and the dead term writer is gone', () => {
  const admin = read('public/js/modules/admin.js');
  ['saveSubjectList', 'saveLookup', 'saveCurriculum', 'saveCourseworkWeights', 'saveSystemPolicies', 'saveAttendancePolicy'].forEach(name => {
    const at = admin.indexOf(`async function ${name}(`);
    assert.ok(at >= 0, `${name} موجود`);
    const body = admin.slice(at, admin.indexOf('async function ', at + 10));
    assert.ok(body.includes('writeSettingsGated'), `${name} يمر بالبوابة`);
    assert.ok(!/await DB\.setSettingsConfirmed\(/.test(body), `${name} ما بيكتبش مباشرة`);
  });
  assert.ok(!admin.includes('async function saveTermSettings'), 'الكاتب الميت اتمسح');
  const app = read('public/js/app.js');
  assert.ok(!app.includes('saveTermSettings'), 'وما بقاش مصدَّر');
});

test('the write gate sits in the store, so no screen can skip it', () => {
  const store = read('public/js/services/settings-store.service.js');
  const body = store.slice(store.indexOf('async function set(key, value, options = {})'), store.indexOf('async function setMany('));
  assert.ok(body.includes('SettingsGuard.assert({ [key]: value }, actor)'), 'البوابة داخل المخزن');
  assert.ok(body.indexOf('SettingsGuard.assert') < body.indexOf('runTransaction'), 'قبل أي كتابة');
  assert.ok(body.includes('options.user || (typeof State'), 'الفاعل من الطلب أو الجلسة');
  /* الكتابة بالفرق مع إصدار متوقع: موجودة أصلًا، والاختبار يثبّتها */
  assert.ok(body.includes('transaction.set(ref, patch, { merge: true })'), 'كتابة الحقل وحده لا المستند');
  assert.ok(body.includes('expected !== null && version !== expected'), 'رفض الإصدار القديم');
});

test('versions compare as numbers, so 2.10 is newer than 2.9', () => {
  const vm = require('node:vm');
  const context = vm.createContext({ console, Object, Array, String, Number, JSON, Promise, Set, Map });
  vm.runInContext(`${read('public/js/services/settings-store.service.js')}\n;globalThis.__S = SettingsStore;`, context);
  const store = context.__S;
  assert.equal(store.bumpVersion('2.9'), '2.10');
  assert.equal(store.bumpVersion('1.0'), '1.1');
  assert.equal(store.bumpVersion('0'), '1.1');
  const db = read('public/js/services/database.service.js');
  assert.ok(db.includes('const compareVersions = (a, b)'), 'مقارنة رقمية للإصدارات');
  /* المساوي إصدار الصفحة الحالي لا نسخة قديمة: يُقبل؛ الأقدم منه وحده يُرفض */
  assert.ok(db.includes('compareVersions(incoming, serverVersion) < 0'), 'الحفظ المبني على نسخة قديمة يُرفض');
  assert.ok(!db.includes('Number(incoming) <= Number(serverVersion)'), 'مافيش مقارنة عشرية');
});

test('an approval that cannot mark the request is rolled back, not half applied', () => {
  const draft = read('public/js/services/settings-draft.service.js');
  const body = draft.slice(draft.indexOf('async function approve('), draft.indexOf('async function reject('));
  assert.ok(body.includes('const previousValue ='), 'القيمة السابقة محفوظة قبل الكتابة');
  assert.ok(body.includes('SettingsStore.set(draft.key, previousValue, { user })'), 'تُرجع القيمة لو فشل تحديث الطلب');
  assert.ok(body.includes('أُرجعت القيمة السابقة'), 'ورسالة صريحة للمعتمِد');
});

test('the registry decides who may propose a key, inside submit', () => {
  const draft = read('public/js/services/settings-draft.service.js');
  const body = draft.slice(draft.indexOf('async function submit('), draft.indexOf('async function submit(') + 1200);
  assert.ok(body.includes('SettingsRegistry.canEdit(key, user)'), 'فحص السجل داخل submit');
  assert.ok(body.indexOf('canEdit(key, user)') < body.indexOf('canDecide(user)'), 'قبل مسار الأب الكاهن أيضًا');
  assert.ok(body.includes('لا تملك صلاحية تعديل'), 'ورسالة مفهومة');
});
