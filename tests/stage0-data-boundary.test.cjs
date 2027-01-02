/* المرحلة 0 (وقف النزيف): حدود البيانات لـ INV-07
   - الترم المكرر في التقويم مرفوض عند الكتابة ويُنظَّف عند القراءة.
   - الصف المشتق (الدفعة المشتقة من التقويم) لا يُحفظ كسجل، ولو حاول مسار مباشر.
   الاختبار يعمل على السجل والبوابة كما تعملان في الصفحة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

function loadBoundary() {
  const sandbox = {
    console,
    Helpers: {
      isDeveloper: user => user?.role === 'dev',
      isFatherPriest: data => data?.role === 'priest',
      isServiceManager: data => data?.role === 'service_manager'
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${read('public/js/core/settings-registry.js')}\n${read('public/js/core/settings-guard.js')}\n`
    + 'globalThis.SettingsRegistry = SettingsRegistry; globalThis.SettingsGuard = SettingsGuard;',
    sandbox
  );
  return sandbox;
}

const priest = { role: 'priest', data: { role: 'priest' } };
const term = (id, book, label = 'الترم الثاني', year = '2026 / 2027') => ({
  id, academicYear: year, termLabel: label, studyBook: book,
  startDate: '2027-01-09', endDate: '2027-06-26'
});

test('duplicate term identity is refused at the settings write boundary', () => {
  const box = loadBoundary();
  const duplicate = box.SettingsGuard.check({
    termCatalog: [
      term('T2', 'الكتاب الثاني'),
      { ...term('T2-dup', 'الكتاب الثاني') }
    ]
  }, priest);
  assert.equal(duplicate.ok, false, 'نفس الكتاب ونفس الترم لا يدخلان التقويم مرتين');
  assert.equal(duplicate.errors[0].code, 'settings-invalid-value');
  assert.match(duplicate.errors[0].message, /مسجّلان بالفعل/);
});

test('duplicate term id is refused even with different fields', () => {
  const box = loadBoundary();
  const duplicate = box.SettingsGuard.check({
    termCatalog: [
      term('T2', 'الكتاب الثاني', 'الترم الثاني'),
      term('T2', 'الكتاب الرابع', 'الترم الرابع')
    ]
  }, priest);
  assert.equal(duplicate.ok, false, 'المعرّف الواحد لا يتكرر');
  assert.equal(duplicate.errors[0].code, 'settings-invalid-value');
  assert.match(duplicate.errors[0].message, /مكرر/);
});

test('parallel terms of the same year with different books are still allowed', () => {
  const box = loadBoundary();
  const result = box.SettingsGuard.check({
    termCatalog: [
      term('T2', 'الكتاب الثاني', 'الترم الثاني'),
      term('T4', 'الكتاب الرابع', 'الترم الثاني')
    ]
  }, priest);
  assert.equal(result.ok, true, 'ترمان متوازيان لكتابين مختلفين ليسا تكرارًا');
});

test('a derived batch cannot be saved as a record through the write model', () => {
  const box = loadBoundary();
  const derived = box.SettingsGuard.check({
    academicStructure: { batches: [{ id: 'legacy:2026 / 2027', name: '2026 / 2027', termIds: ['T1', 'T2'], derived: true }] }
  }, priest);
  assert.equal(derived.ok, false, 'الصف المشتق مرفوض (INV-07)');
  assert.equal(derived.errors[0].code, 'settings-invalid-value');
  assert.match(derived.errors[0].message, /INV-07/);

  const explicit = box.SettingsGuard.check({
    academicStructure: { batches: [{ id: 'B2627', name: 'دفعة 2026 / 2027', academicYear: '2026 / 2027', termIds: ['T1', 'T2'], derived: false }] }
  }, priest);
  assert.equal(explicit.ok, true, 'الدفعة الصريحة تُحفظ كسجل');
});

test('the batch write helper never produces a derived row the boundary refuses', () => {
  const sandbox = {
    console,
    AppData: { settings: { termCatalog: [term('T1', 'الكتاب الأول'), term('T2', 'الكتاب الثاني')], academicStructure: {} } },
    SystemConfig: { bookCycles: () => [] },
    TERM_ALLOWED_BOOKS: { 1: [], 2: [], 3: [], 4: [] },
    JSON, Object, Array, String, Number, Math, Date, Set, Map, Boolean
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${read('public/js/core/settings-registry.js')}\n${read('public/js/core/academic-batches.js')}\n`
    + 'globalThis.SettingsRegistry = SettingsRegistry; globalThis.AcademicBatches = AcademicBatches;',
    sandbox
  );
  const stored = vm.runInContext(
    `AcademicBatches.withBatch(AcademicBatches.list(), { id: 'B1', name: 'دفعة', academicYear: '2026 / 2027', termIds: ['T1'] })`,
    sandbox
  );
  const rows = JSON.parse(JSON.stringify(stored));
  assert.ok(rows.length === 1 && rows[0].derived === false, 'ما يُكتب من الشاشة صف صريح بلا اشتقاق');
  const verdict = boxValidation(rows);
  assert.equal(verdict.ok, true, 'ويمر من بوابة الكتابة');

  function boxValidation(batches) {
    const box = loadBoundary();
    return box.SettingsRegistry.validate('academicStructure', { batches });
  }
});

test('legacy duplicate terms and stored derived batches are removed when loading settings', () => {
  const box = loadBoundary();
  const out = box.SettingsRegistry.sanitize({
    termCatalog: [
      { ...term('T2', 'الكتاب الثاني'), startDate: '2027-01-16' },
      term('T2', 'الكتاب الثاني'),
      { ...term('T2-copy', 'الكتاب الثاني') },
      term('T4', 'الكتاب الرابع', 'الترم الثاني')
    ],
    academicStructure: {
      batches: [
        { id: 'legacy:2026 / 2027', termIds: ['T2'], derived: true },
        { id: 'B2627', name: 'دفعة', termIds: ['T2'], derived: false }
      ]
    }
  });
  assert.deepEqual(Array.from(out.settings.termCatalog, row => row.id), ['T2', 'T4'], 'يبقى سطر واحد من المكرر');
  assert.equal(out.settings.termCatalog[0].startDate, '2027-01-09', 'والمرجع تاريخ البداية الأسبق (D-17)');
  assert.equal(out.removed.terms, 2, 'سطران مكرران أُزيلا');
  assert.deepEqual(Array.from(out.settings.academicStructure.batches, batch => batch.id), ['B2627'], 'المشتقة أُزيلت والصريحة بقيت');
  assert.equal(out.removed.batches, 1);
  assert.equal(box.SettingsRegistry.validate('termCatalog', out.settings.termCatalog).ok, true);
  assert.equal(box.SettingsRegistry.validate('academicStructure', out.settings.academicStructure).ok, true);
});

test('the load path runs the sanitizer and the write path runs the registry validators', () => {
  const appData = read('public/js/core/app-data.js');
  const load = appData.slice(appData.indexOf('async loadAll()'), appData.indexOf('this.subjects ='));
  assert.ok(load.includes('SettingsRegistry.sanitize(normalizedSettings)'), 'التنظيف عند القراءة');
  assert.ok(load.includes('settings: cleanSettings'), 'الإعدادات المقروءة هي المنظَّفة');
  const registry = read('public/js/core/settings-registry.js');
  assert.ok(registry.includes('validation: validateTermCatalog'), 'التحقق مربوط بمفتاح دليل الترمات');
  assert.ok(registry.includes('validation: validateAcademicStructure'), 'والتحقق مربوط بالهيكل الأكاديمي');
  assert.ok(registry.includes('if (batch.derived === true)'), 'الصف المشتق مرفوض في نموذج الكتابة');
  const store = read('public/js/services/settings-store.service.js');
  assert.ok(store.includes('SettingsRegistry.validate(key, value)'), 'المخزن يمر على التحقق');
  const guard = read('public/js/core/settings-guard.js');
  assert.ok(guard.includes('registry.validate(key, data[key])'), 'والبوابة كذلك');
});
