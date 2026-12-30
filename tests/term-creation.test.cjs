/* إنشاء أول ترم من مركز الإعدادات: بلا هذا المحرّر ماكانش ممكن يبدأ ترم
   على قاعدة فاضية. الفحص هنا على منطق الصف وحده، والشاشة تُفحص من المصدر. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js',
    'public/js/ui/settings-academic-unit.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`globalThis.AppData = { settings: { activeTermId: '', termCatalog: [], subjects: [], serviceInfo: {} }, students: [], subjects: [] };`, sandbox);
  return sandbox;
}
const run = (ctx, code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));

const valid = {
  studyBook: 'الكتاب الأول', academicYear: '2026/2027', termLabel: 'الترم الأول',
  startDate: '2027-07-03', endDate: '2027-12-18', serviceDay: 'السبت'
};

test('a complete term row is accepted, with a stable id', () => {
  const ctx = createContext();
  const out = run(ctx, `SettingsAcademic.termCandidate(${JSON.stringify(valid)}, [])`);
  assert.equal(out.ok, true);
  assert.equal(out.row.studyBook, 'الكتاب الأول');
  assert.equal(out.row.termLabel, 'الترم الأول');
  assert.equal(out.row.startDate, '2027-07-03');
  assert.equal(out.id, encodeURIComponent('2026/2027::الكتاب الأول::الترم الأول'));
  assert.equal(run(ctx, `SettingsAcademic.termRowId(${JSON.stringify(valid)})`).length > 0, true);
});

test('each missing field is named, so the priest knows what to fill', () => {
  const ctx = createContext();
  const out = run(ctx, `SettingsAcademic.termCandidate({}, [])`);
  assert.equal(out.ok, false);
  assert.ok(out.errors.some(text => text.includes('كتاب الترم')));
  assert.ok(out.errors.some(text => text.includes('العام الدراسي')));
  assert.ok(out.errors.some(text => text.includes('اسم الترم')));
  assert.ok(out.errors.some(text => text.includes('البداية والنهاية')));
  assert.ok(out.errors.some(text => text.includes('يوم الخدمة')));
});

test('a reversed range and a book the term does not teach are both refused', () => {
  const ctx = createContext();
  const reversed = run(ctx, `SettingsAcademic.termCandidate({ ...${JSON.stringify(valid)}, startDate: '2027-12-18', endDate: '2027-07-03' }, [])`);
  assert.equal(reversed.ok, false);
  assert.ok(reversed.errors[0].includes('البداية يجب أن يسبق'));

  const wrongBook = run(ctx, `SettingsAcademic.termCandidate({ ...${JSON.stringify(valid)}, studyBook: 'الكتاب الثاني' }, [])`);
  assert.equal(wrongBook.ok, false, 'الترم الأول لا يقبل الكتاب الثاني');
  assert.ok(wrongBook.errors[0].includes('لا يقبل'));

  const thirdBook = run(ctx, `SettingsAcademic.termCandidate({ ...${JSON.stringify(valid)}, studyBook: 'الكتاب الثالث' }, [])`);
  assert.equal(thirdBook.ok, true, 'الكتاب الثالث يُدرَّس في ترم يوليو');

  const january = run(ctx, `SettingsAcademic.termCandidate({ ...${JSON.stringify(valid)}, termLabel: 'الترم الثاني', startDate: '2028-01-08', endDate: '2028-06-24', studyBook: 'الكتاب الرابع' }, [])`);
  assert.equal(january.ok, true, 'الرابع يُدرَّس في ترم يناير');
});

test('the same book and term cannot be registered twice, and editing itself is allowed', () => {
  const ctx = createContext();
  const first = run(ctx, `SettingsAcademic.termCandidate(${JSON.stringify(valid)}, [])`);
  const existing = [{ id: first.id, ...valid }];
  const duplicate = run(ctx, `SettingsAcademic.termCandidate(${JSON.stringify(valid)}, ${JSON.stringify(existing)})`);
  assert.equal(duplicate.ok, false);
  assert.ok(duplicate.errors[0].includes('مسجّلان بالفعل'));

  const edit = run(ctx, `SettingsAcademic.termCandidate({ ...${JSON.stringify(valid)}, id: ${JSON.stringify(first.id)}, endDate: '2027-12-25' }, ${JSON.stringify(existing)})`);
  assert.equal(edit.ok, true, 'تعديل الترم نفسه لا يصطدم بنفسه');
  assert.equal(edit.row.endDate, '2027-12-25');
});

test('editing a term keeps its id, and the new computed id stays resolvable', async () => {
  const ctx = createContext();
  const created = run(ctx, `SettingsAcademic.termCandidate(${JSON.stringify(valid)}, [])`);
  vm.runInContext(`AppData.settings.termCatalog = [${JSON.stringify(created.row)}];`, ctx);

  const fields = {
    termBook: valid.studyBook, termYear: '2027 / 2028', termName: valid.termLabel,
    termDay: valid.serviceDay, termStart: valid.startDate, termEnd: valid.endDate
  };
  vm.runInContext(`globalThis.__fields = ${JSON.stringify(fields)};
    globalThis.document = {
      getElementById: id => ({ value: __fields[id] }),
      createElement: () => { const node = { innerHTML: '' }; Object.defineProperty(node, 'textContent', { set(v) { node.innerHTML = String(v); } }); return node; }
    };
    globalThis.__saved = null;
    globalThis.showToast = () => {};
    globalThis.canEditSystemSettings = () => true;
    globalThis.SettingsDraft = { submit: async payload => { __saved = payload; AppData.settings.termCatalog = payload.value; return { mode: 'direct' }; } };`, ctx);

  await vm.runInContext(`SettingsAcademic.saveTerm(${JSON.stringify(created.id)})`, ctx);
  const saved = JSON.parse(vm.runInContext('JSON.stringify(__saved)', ctx));

  assert.equal(saved.key, 'termCatalog');
  assert.equal(saved.value.length, 1);
  assert.equal(saved.value[0].id, created.id, 'المعرّف مايتغيّرش بالتعديل');
  assert.equal(saved.value[0].academicYear, '2027 / 2028', 'والتعديل بيتحفظ');
  const newComputed = encodeURIComponent('2027 / 2028::الكتاب الأول::الترم الأول');
  assert.ok(saved.value[0].aliases.includes(newComputed), 'المعرّف المحسوب بيتسجل بديلًا');
  assert.equal(run(ctx, `SettingsAcademic.termById(${JSON.stringify(newComputed)})`).id, created.id, 'والمرجع القديم بيفتح الترم');
  assert.equal(run(ctx, `SettingsAcademic.termById(${JSON.stringify(created.id)})`).academicYear, '2027 / 2028');
});

test('a rename cannot create a second term with the same year, book and name', () => {
  const ctx = createContext();
  const first = run(ctx, `SettingsAcademic.termCandidate(${JSON.stringify(valid)}, [])`);
  const existing = [{ ...first.row, id: 'TERM-LEGACY-1' }];
  const clash = run(ctx, `SettingsAcademic.termCandidate(${JSON.stringify({ ...valid, studyBook: 'الكتاب الأول' })}, ${JSON.stringify(existing)})`);
  assert.equal(clash.ok, false, 'نفس الحقول بمعرّف مختلف تبقى تكرارًا');
  const edit = run(ctx, `SettingsAcademic.termCandidate({ ...${JSON.stringify(valid)}, id: 'TERM-LEGACY-1' }, ${JSON.stringify(existing)})`);
  assert.equal(edit.ok, true, 'وتعديل الترم نفسه مسموح');
});

test('the year field suggests academic years, not school grades', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  const modal = unit.slice(unit.indexOf('function openTermModal'), unit.indexOf('async function saveTerm'));
  assert.ok(!modal.includes('getSchoolYears'), 'قوائم السنة الدراسية (الصفوف) مش مكانها هنا');
  assert.ok(modal.includes('/ ${thisYearNumber}') || modal.includes('thisYearNumber + 1'), 'الاقتراحات بصيغة العام الدراسي');
  assert.ok(modal.includes('placeholder="2026 / 2027"'), 'ونفس صيغة الخدمة بمسافات حول الشرطة');
});

test('the academic screen offers the term editor, and the save writes the term calendar', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  assert.ok(unit.includes('＋ إضافة ترم'), 'زر الإضافة ظاهر');
  assert.ok(unit.includes('SettingsAcademic.openTermModal'), 'ويفتح نموذج الترم');
  assert.ok(unit.includes("persist('termCatalog'"), 'والحفظ يكتب تقويم الترمات');
  assert.ok(unit.includes('termToolbar()'), 'الشريط مركّب في الشاشة');
  assert.ok(unit.includes('لا ترمات بعد'), 'وقاعدة فاضية تُقال صراحةً');
  const admin = read('public/js/ui/admin-dashboard.js');
  assert.ok(admin.includes('renderSystemTermTab'), 'المحرّر القديم باقٍ كمرجع');
});
