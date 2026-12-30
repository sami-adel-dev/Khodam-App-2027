/* اختبارات السجل والمخزن: كاتب واحد، تطبيع، انتشار التغيير، كاتب ميت، تغطية اللقطة، شكل القواعد.
   كل اختبار منها يفشل على الفرع قبل التغيير، ويعتمد على نص الكود لا على حالة وقت التشغيل. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
/* نص الملف كما هو في أي نظام: أسطر LF دائمًا، ومفاتيح الملفات بشرطة مائلة أمامية.
   الاختبار لا يجوز أن يعتمد على نظام تشغيل الكاتب: ويندوز يقرأ CRLF وباكسلاش. */
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');
const toKeyPath = relativePath => String(relativePath).split(/[\\/]+/).join('/');
/* مفتاح الكاتب: مسار الملف، والدالة الحاوية، والدالة المكتوبة — بمسافات موحّدة */
const normaliseKey = value => String(value)
  .replace(/\s+/g, ' ')
  .replace(/\s*::\s*/g, ' :: ')
  .trim();
const jsFiles = () => {
  const out = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) out.push(toKeyPath(path.relative(root, full)));
  });
  walk(path.join(root, 'public/js'));
  return out;
};

function loadRegistry() {
  const context = vm.createContext({ console, Object, Array, Number, String, JSON, Map, Set, Date, Math, Promise, structuredClone });
  vm.runInContext(`${read('public/js/core/settings-registry.js')}\n;globalThis.__R = SettingsRegistry;`, context);
  return context.__R;
}

test('single-writer: every settings write call site is named, and the set cannot grow quietly', () => {
  /* القائمة المتوقعة: ملف + الدالة التي تحوي الكتابة + اسم الدالة المكتوبة.
     لا تحمل أرقام سطور: تعديل سطر في مكان آخر من الملف ليس تغييراً في مجموعة الكتّاب،
     ولا يجوز أن يُفشل اختباراً يحمي كاتباً واحداً. تتغيّر هذه القائمة فقط حين يظهر
     كاتب جديد أو يختفي كاتب قديم، ويُحدَّث ذلك بقصد. */
  const EXPECTED = [
    "public/js/core/system-config.js :: saveTermSnapshot :: setSettingsConfirmed",
    "public/js/modules/admin.js :: saveBookCycles :: setSettingsConfirmed",
    "public/js/modules/admin.js :: writeSettingsGated :: setSettingsConfirmed",
    "public/js/modules/admin.js :: saveCourseworkLessonPolicy :: setSettingsConfirmed",
    "public/js/modules/admin.js :: saveGeneralSettings :: setSettingsConfirmed",
    "public/js/modules/admin.js :: freezeTermSnapshot :: setSettingsConfirmed",
    "public/js/modules/admin.js :: removeTermSnapshot :: setSettingsConfirmed",
    "public/js/modules/developer-panel.js :: saveRuntimeControls :: setSettingsConfirmed",
    /* تواريخ الترم تُنسخ من الإصدار إلى دليل الترمات بعد كل كتابة: كاتب واحد مقصود،
       ووظيفته إبقاء تاريخ واحد للترم في كل شاشة. */
    "public/js/services/term-settings.service.js :: syncSettingsOnce :: setSettingsConfirmed",
    "public/js/services/term-settings.service.js :: syncSettingsOnce :: setSettings",
    "public/js/ui/admin-dashboard.js :: saveReportAccess :: setSettingsConfirmed",
    /* الكتابة الوحيدة في طابور الاعتماد: عند اعتماد الأب الكاهن، باسمه لا باسم صاحب المسودة */
    "public/js/services/settings-draft.service.js :: approve :: setSettingsConfirmed",
    /* ومسار الحفظ الموحّد: الأب الكاهن يكتب ويعتمد في خطوة واحدة (بيانات الخدمة والقوائم)،
       وغيره يقترح مسودة تمر على approve. مساران لا ثالث. */
    "public/js/services/settings-draft.service.js :: submit :: setSettingsConfirmed"
  ];
  const EXPECTED_COUNTS = new Map([
    ["public/js/core/system-config.js", 1],
    ["public/js/modules/admin.js", 6],
    ["public/js/modules/developer-panel.js", 1],
    ["public/js/services/term-settings.service.js", 2],
    ["public/js/ui/admin-dashboard.js", 1],
    ["public/js/services/settings-draft.service.js", 2]
  ]);
  const actual = [];
  const actualCounts = new Map();
  jsFiles().forEach(file => {
    if (/services\/database\.service\.js$/.test(file)) return;
    const keys = writerKeys(read(file), file);
    keys.forEach(key => actual.push(key));
    if (keys.length) actualCounts.set(file, keys.length);
  });
  const expectedKeys = EXPECTED.map(normaliseKey);
  const added = actual.filter(item => !expectedKeys.includes(item));
  const removed = expectedKeys.filter(item => !actual.includes(item));
  assert.deepEqual(actual.slice().sort(), expectedKeys.slice().sort(),
    'مجموعة كتّاب الإعدادات تغيّرت: أضف التحويل إلى المخزن أو حدّث القائمة بقصد\n'
    + `  كتّاب جدد: ${added.join(' | ') || '—'}\n`
    + `  كتّاب اختفوا: ${removed.join(' | ') || '—'}`);
  const countMismatch = [...new Set([...EXPECTED_COUNTS.keys(), ...actualCounts.keys()])]
    .filter(file => (EXPECTED_COUNTS.get(file) || 0) !== (actualCounts.get(file) || 0));
  assert.deepEqual(countMismatch, [], `عدد الكتابات في ملف تغيّر: ${countMismatch.join(', ')}`);
  /* المساران اللذان كانا يتجاوزان الحراس صارا عبر المخزن بمفتاح واحد */
  const reports = read('public/js/ui/reports-center.js');
  assert.ok(reports.includes("SettingsStore.set('reportTemplates'"), 'قوالب التقارير تكتب مفتاحها وحده');
  assert.ok(!reports.includes('DB.setSettingsConfirmed('), 'ولا تمرّر مستنداً كاملاً');
  const workflows = read('public/js/services/workflows.js');
  assert.ok(workflows.includes("SettingsStore.set('currentWeek'"), 'الأسبوع يكتب مفتاحه وحده');
  registryKeysHaveOwners();
});

test('the writer keys do not depend on the host: CRLF and LF parse to the same set', () => {
  const source = [
    'async function saveThing() {',
    '  await DB.setSettingsConfirmed(settings);',
    '}',
    'const other = {',
    '  async saveOther() {',
    '    return DB.setSettingsConfirmed(next);',
    '  }',
    '};'
  ].join('\n');
  const lf = writerKeys(source, 'public/js/modules/example.js');
  const crlf = writerKeys(source.replace(/\n/g, '\r\n'), 'public/js/modules/example.js');
  assert.deepEqual(crlf, lf, 'نهايات الأسطر لا تغيّر مفاتيح الكتّاب');
  assert.equal(lf.length, 2);
  assert.ok(lf.every(key => !/  /.test(key)), 'لا مسافات مزدوجة في المفتاح');
  assert.ok(lf.every(key => key.includes(' :: ') && !key.includes('/\\')), 'الفاصل موحّد ومسار الملف بشرطة مائلة أمامية');
  /* مسار ويندوز يُطبَّع إلى شرطة مائلة أمامية قبل المقارنة */
  assert.equal(toKeyPath('public\\js\\modules\\admin.js'), 'public/js/modules/admin.js');
});

/* كتّاب الإعدادات في نص واحد: دالة نقية من النص، فتُختبر مرتين: LF وCRLF. */
function writerKeys(source, file) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const keys = [];
  lines.forEach((line, index) => {
    const match = /DB\.setSettings(Confirmed)?\(/.exec(line);
    if (!match) return;
    const method = match[1] ? 'setSettingsConfirmed' : 'setSettings';
    keys.push(normaliseKey(`${file} :: ${enclosingFunction(lines, index)} :: ${method}`));
  });
  return keys;
}

/* الدالة التي تحوي موضع الكتابة: أقرب تعريف دالة أو دالة كائنية فوقه، لا رقم سطر. */
function enclosingFunction(lines, index) {
  const keywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'else', 'do', 'try', 'with']);
  const patterns = [
    /^\s*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/,
    /^\s*([A-Za-z0-9_$]+)\s*[:=]\s*(?:async\s+)?function\b/,
    /^\s{2,}(?:async\s+)?([A-Za-z0-9_$]+)\s*\([^()]*\)\s*\{\s*$/
  ];
  for (let position = index; position >= 0; position -= 1) {
    for (const pattern of patterns) {
      const match = pattern.exec(lines[position]);
      if (match && !keywords.has(match[1])) return match[1];
    }
  }
  return '(top-level)';
}

function registryKeysHaveOwners() {
  const registry = loadRegistry();
  registry.entries().forEach(entry => assert.ok(entry.owner && entry.owner.length, `المفتاح ${entry.key} بلا كاتب معلن`));
}

test('normalisation: a save fills defaults from the registry and never drops a field', () => {
  const registry = loadRegistry();
  const normalized = registry.normalize({ centerName: 'كنيسة', totalWeeks: '18', unknownKey: 'محفوظ' });
  assert.equal(normalized.totalWeeks, 18, 'الرقم يُحوَّل');
  assert.equal(normalized.unknownKey, 'محفوظ', 'المفتاح غير المعرّف لا يُسقط');
  assert.equal(normalized.totalEvaluations, registry.get('totalEvaluations').default, 'الافتراضي من السجل');
  assert.ok(Array.isArray(normalized.subjects), 'القائمة تُطبَّع');
  const bad = registry.validate('totalWeeks', 999);
  assert.equal(bad.ok, false, 'الحد الأقصى يُفحص');
  assert.equal(registry.validate('unknownKey', 1).ok, false, 'المفتاح المجهول مرفوض');
});

test('change-propagation: settingsFor resolves snapshot then overlay then global, frozen', () => {
  const config = read('public/js/core/system-config.js');
  assert.ok(config.includes('settingsFor(termId)'), 'دالة الحل موجودة');
  const block = config.slice(config.indexOf('settingsFor(termId) {'), config.indexOf('termPolicies(termId) {'));
  assert.ok(block.includes('this.termSnapshot(termId)'), 'اللقطة أولاً');
  assert.ok(block.includes('this.termSettingsOverlay(termId)'), 'والتجاوز المعتمد للترم نفسه');
  assert.ok(block.indexOf('applyOverlay(overlay)') < block.indexOf('if (snap)'), 'التجاوز يُطبَّق قبل اللقطة');
  assert.ok(block.includes('deepFreeze(resolved)'), 'الكائن مجمّد فلا يُعدَّل في محرك');
  /* termPolicies يطبّق تجاوز الترم المطلوب لا الترم الجاري */
  const policies = config.slice(config.indexOf('termPolicies(termId) {'), config.indexOf('termPolicies(termId) {') + 1400);
  assert.ok(policies.includes('this.termSettingsOverlay(termId)'), 'التجاوز يُنادى بمعرّف الترم');
});

test('dead-writer: no reader depends on a list that has no writer', () => {
  const registry = loadRegistry();
  const systemConfig = read('public/js/core/system-config.js');
  /* الكاتب الميت: books() تُقرأ من القائمة المنسدلة التي ترجع افتراضياتها دائماً */
  assert.ok(systemConfig.includes('lookupActive('), 'القائمة المنسدلة تُقرأ');
  const lookup = systemConfig.slice(systemConfig.indexOf('lookup(key)'), systemConfig.indexOf('lookup(key)') + 500);
  assert.ok(lookup.includes('defaults'), 'وترجع افتراضياً بلا كاتب');
  /* فحص السجل: كل مفتاح kind=policy له كاتب في الكود */
  registry.entries().filter(entry => entry.kind === 'policy').forEach(entry => {
    const [file, fn] = String(entry.owner).split(':');
    const source = read(`public/js/${file.includes('/') ? file : `modules/${file}`}`);
    assert.ok(source.includes(`${fn}(`), `المفتاح ${entry.key} كاتبه ${entry.owner} غير موجود`);
  });
});

test('snapshot-coverage: every term-scoped setting is in the term snapshot', () => {
  const registry = loadRegistry();
  const config = read('public/js/core/system-config.js');
  const snapshot = config.slice(config.indexOf('buildTermSnapshot(termId'), config.indexOf('snapshotInto(settings, actor)'));
  const missing = registry.termScopedKeys().filter(key => !snapshot.includes(`${key}:`));
  assert.equal(missing.length, 0, `مفاتيح ترم بلا لقطة: ${missing.join(', ')}`);
  /* العيب الذي وُجد: totalEvaluations غير مدرجة */
  assert.ok(snapshot.includes('totalEvaluations'), 'totalEvaluations في اللقطة');
});

test('rules-shape: the rules accept exactly what the store writes', () => {
  const rules = read('firebase/firestore.rules');
  const block = rules.slice(rules.indexOf('match /settings/'), rules.indexOf('match /logs/'));
  assert.ok(block.includes('allow create') && block.includes('allow update'), 'settings/main لها كاتب');
  assert.ok(block.includes('runtimeControls'), 'وحقل التشغيل محكوم');
  const store = read('public/js/services/settings-store.service.js');
  assert.ok(store.includes('transaction.set(ref, patch, { merge: true })'), 'المخزن يكتب مسار الحقل بدمج');
  assert.ok(store.includes('settings-version-conflict'), 'ويرفض إن تحرّك الإصدار');
  assert.ok(!/setDoc\(ref, \{ \.\.\.settings/.test(store), 'ولا يكتب المستند كله');
});

test('the shared settings write sends only the keys that changed, and refuses a stale base', () => {
  const db = read('public/js/services/database.service.js');
  const block = db.slice(db.indexOf('async setSettingsConfirmed('), db.indexOf('async setSettings(data)'));
  assert.ok(block.includes('JSON.stringify(data[key]) !== JSON.stringify(server[key])'), 'الفرق يُحسب مقابل الخادم');
  assert.ok(block.includes('setDoc(ref, patch, { merge: true })'), 'ويُكتب الفرق وحده');
  assert.ok(!block.includes('const payload = { ...data, settingsUpdatedAt: stamp }'), 'لا تُكتب نسخة كاملة من الذاكرة');
  assert.ok(block.includes('settings-version-conflict'), 'ويرفض الحفظ على أساس قديم');
  assert.ok(block.includes('getDocFromServer(ref)'), 'ويقرأ من الخادم لا من الذاكرة');
});

test('no engine reads a policy from the live global any more', () => {
  const engineFiles = ['public/js/engines/attendance.engine.js', 'public/js/engines/coursework.engine.js',
    'public/js/engines/grading.engine.js', 'public/js/engines/result.engine.js', 'public/js/modules/term-performance.js'];
  const forbidden = [/SystemConfig\.successPolicy\(\)/, /SystemConfig\.spiritualPolicy\(\)/, /SystemConfig\.delayPolicy\(\)/, /SystemConfig\.gradingWeights\(\)/];
  const offenders = [];
  engineFiles.forEach(file => {
    const source = read(file);
    forbidden.forEach(pattern => { if (pattern.test(source)) offenders.push(`${file}: ${pattern}`); });
  });
  assert.deepEqual(offenders, [], `قراءات عامة في المحركات: ${offenders.join(', ')}`);
  /* والترم مطلوب في محرك الدرجات */
  const grading = read('public/js/engines/grading.engine.js');
  assert.ok(grading.includes('if (!termId) throw new Error('), 'محرك الأوزان يرفض بلا ترم');
  /* وسياسة النوتة مطلوبة في محرك النوتة */
  const performance = read('public/js/modules/term-performance.js');
  assert.ok(performance.includes('requireSpiritualPolicy'), 'سياسة النوتة مطلوبة لا مقروءة عاماً');
});

test('the shared writer sends only keys that changed, so a listed call site cannot overwrite a key it did not touch', () => {
  const db = read('public/js/services/database.service.js');
  const block = db.slice(db.indexOf('async setSettingsConfirmed('), db.indexOf('async setSettings(data)'));
  assert.ok(block.includes('if (JSON.stringify(data[key]) !== JSON.stringify(server[key])) patch[key] = data[key];'), 'الفرق مقابل الخادم هو ما يُكتب');
  assert.ok(!/patch\s*=\s*\{\s*\.\.\.data/.test(block), 'ولا يُبنى الفرق من الكائن كله');
});

test('registry governance: every entry declares editableBy, impact, and previewImpact summarizes affected areas', () => {
  const registry = loadRegistry();
  registry.entries().forEach(entry => {
    assert.ok(Array.isArray(entry.editableBy) && entry.editableBy.length > 0, `${entry.key} يجب أن يحدد editableBy`);
    assert.ok(Array.isArray(entry.impact) && entry.impact.length > 0, `${entry.key} يجب أن يحدد impact`);
  });
  assert.equal(registry.canEdit('settingsVersion', { role: 'priest' }), false, 'الحقل المحسوب لا يُعدل يدوياً');
  assert.equal(registry.canEdit('successPolicy', { role: 'priest' }), true, 'الأب الكاهن يملك تعديل السياسات');
  assert.equal(registry.canEdit('successPolicy', { role: 'service_manager' }), false, 'أمين الخدمة لا يملك تعديل سياسة النجاح مباشرة');
  const preview = registry.previewImpact({ successPolicy: { minSubjectPass: 60 } }, { successPolicy: { minSubjectPass: 50 } });
  assert.equal(preview.changes.length, 1);
  assert.equal(preview.requiresApproval, true);
  assert.ok(preview.affectedAreas.includes('النتيجة النهائية'));
});

test('every key names who it reaches, and only known parties', () => {
  const registry = loadRegistry();
  const allowed = ['students', 'servants'];
  const keys = registry.keys();
  assert.ok(keys.length >= 30, 'السجل مقروء');
  keys.forEach(key => {
    const affects = Array.from(registry.affectsOf(key));
    assert.ok(Array.isArray(affects), `${key}: خانة affects موجودة`);
    affects.forEach(party => assert.ok(allowed.includes(party), `${key}: طرف معروف — ${party}`));
  });
  assert.equal(registry.get('termSettingsMidTermBlocked'), null, 'مفتاح المنع المطلق أُزيل من السجل');
  assert.deepEqual(Array.from(registry.affectsOf('reportAccess')), ['servants'], 'صلاحيات التقارير تخص الخدام');
  assert.deepEqual(Array.from(registry.affectsOf('totalWeeks')), ['students', 'servants'], 'الأسابيع تخص الطرفين');
  assert.equal(registry.studentSignalFor('totalWeeks'), true, 'الأسابيع تغيّر حضورًا ونتيجة');
  assert.equal(registry.studentSignalFor('academicStructure'), false, 'الهيكل مش تغيير نتيجة');
});
