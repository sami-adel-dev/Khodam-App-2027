/* ملف الطالب: اختيار الترم يغيّر البطاقة كلها، والتاريخ يفرّق بين ترمين بنفس الاسم،
   ومدى مقلوب لا يُعرض كأنه مدى. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

function loadPerformance() {
  const context = vm.createContext({ console, Object, Array, Number, String, Math, Date, JSON, Set, Map, Promise });
  vm.runInContext(`${read('public/js/modules/term-performance.js')}\n;globalThis.__TP = TermPerformance;`, context);
  return context.__TP;
}

test('a term whose end is before its start is not a term with dates', () => {
  const TP = loadPerformance();
  const state = TP.termState({ startDate: '2027-01-09', endDate: '2026-06-27' });
  assert.equal(state.key, 'undated', 'المدى المقلوب لا يُحسب ترمًا');
  assert.equal(state.label, 'التواريخ غير مرتبة');
  assert.equal(TP.termState({ startDate: '2027-01-09', endDate: '2027-06-26' }).key, 'upcoming');
});

test('the term picker carries the dates, so two terms with one name are told apart', () => {
  const source = read('public/js/modules/term-performance.js');
  const picker = source.slice(source.indexOf('function termPerformancePicker'), source.indexOf('function termStatusBadge'));
  assert.ok(picker.includes('period.startDate'), 'التاريخ في اسم الخيار');
  assert.ok(picker.includes('Helpers.formatDate(period.startDate)'), 'والتاريخ مقروء لا خام');
});

test('choosing a term inside the student file redraws the file, not the page behind it', () => {
  const source = read('public/js/modules/term-performance.js');
  const handler = source.slice(source.indexOf('function setTermPerformanceFilter'), source.indexOf('function termPerformancePicker'));
  assert.ok(handler.includes("getElementById('modalOverlay')"), 'يتحقق أن النافذة مفتوحة');
  assert.ok(handler.includes('openStudentFile(fileId'), 'ويعيد رسم النافذة نفسها');
  assert.ok(handler.indexOf('openStudentFile(fileId') < handler.indexOf('renderApp()'), 'قبل إعادة رسم الصفحة');
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('State.activeTab.studentFileId = id'), 'الملف المفتوح محفوظ باسمه');
});

test('the range line inside the student file is written the same way as the picker', () => {
  const source = read('public/js/modules/term-performance.js');
  const line = source.slice(source.indexOf('function renderStudentTermPerformance'), source.indexOf('function renderStudentTermPerformance') + 3000);
  assert.ok(line.includes('Helpers.formatDate(period.startDate)'), 'بداية الترم مقروءة لا خام');
  assert.ok(line.includes('Helpers.formatDate(period.endDate)'), 'ونهايته كذلك');
  assert.ok(line.includes("key === 'undated' ? '' :"), 'والمدى المقلوب لا يُعرض كمدى');
  assert.ok(!/undated' \? 'التواريخ/.test(line), 'ولا تتكرر عبارة الحالة مرتين في السطر');
});

test('the service refuses to save a term whose end precedes its start', async () => {
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData: { termSettings: [], students: [], servants: [], settings: { settingsVersion: '1.0', termCatalog: [{ id: 'T1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: '2027-01-09', endDate: '2027-06-26' }] } },
    Helpers: { isFatherPriest: s => String(s?.role || '') === 'priest', isServiceManager: () => false },
    DB: { addNotification: () => Promise.resolve(), setSettings: () => Promise.resolve() },
    COLLECTIONS: { TERM_SETTINGS: 'termSettings' }, db: {}, doc: () => ({}), setDoc: () => Promise.resolve(),
    ApprovalCenter: { submitRequest: () => ({ id: 'a1' }) },
    SystemConfig: { successPolicy: () => ({}), spiritualPolicy: () => ({}) }
  });
  vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.__ts = TermSettings;`, context);
  const TS = context.__ts;
  const priest = { type: 'priest', data: { uid: 'p1', name: 'الأب', role: 'priest' } };
  assert.throws(() => TS.saveDraft('T1', { startDate: '2027-01-09', endDate: '2026-06-27' }, priest, {}), /نهاية الترم قبل بدايته/);
});
