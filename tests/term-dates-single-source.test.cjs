/* للترم تاريخ واحد: الإصدار هو المرجع، ودليل الترمات ينسخ منه بعد كل كتابة.
   قبل ذلك كان للترم تاريخان (يوليو في الدليل، ويناير في الإصدار)، وكانت شاشة
   تعرض هذا وشاشة تعرض ذاك، والأسابيع تُحسب من التاريخ الخطأ. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8').replace(/\r\n?/g, '\n');
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

function boot({ records = [], catalog = [] } = {}) {
  const settingsWrites = [];
  const AppData = {
    termSettings: records.slice(),
    students: [], servants: [],
    settings: {
      settingsVersion: '3.1',
      activeTermId: 'T1',
      termCatalog: catalog.slice()
    }
  };
  const Helpers = {
    isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest',
    isServiceManager: s => String(s?.role || '').toLowerCase() === 'service_manager'
  };
  const DB = {
    addNotification: () => Promise.resolve({ id: 'n1' }),
    setSettingsConfirmed: data => {
      settingsWrites.push(JSON.parse(JSON.stringify(data)));
      return Promise.resolve(JSON.parse(JSON.stringify(data)));
    }
  };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    AppData, Helpers, DB,
    COLLECTIONS: { TERM_SETTINGS: 'termSettings' },
    db: {}, doc: (db, col, id) => ({ col, id }),
    setDoc: () => Promise.resolve(),
    ApprovalCenter: { submitRequest: (actor, input) => ({ id: 'apr-1', ...input }) },
    SystemConfig: {
      successPolicy: () => ({ minExamEntryPercent: 65, spiritualRequired: 65, courseworkRequired: 55 }),
      spiritualPolicy: () => ({ confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5 })
    }
  });
  vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.__ts = TermSettings;`, context);
  return { TermSettings: context.__ts, AppData, settingsWrites };
}

const priest = { type: 'priest', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest' } };

const catalogRow = (id, over = {}) => ({
  id, studyBook: 'الكتاب الثاني', academicYear: '2026/2027', termLabel: 'الترم الثاني',
  startDate: '2026-07-04', endDate: '2026-12-26', serviceDay: 'السبت', ...over
});

const approvedRunning = {
  id: 'T1_v1', termId: 'T1', version: 1, status: 'approved',
  studyBook: 'الكتاب الأول', termLabel: 'الترم الأول',
  startDate: day(-30), endDate: day(30),
  termStartTs: new Date(Date.now() - 30 * 86400000).toISOString(),
  effectiveFrom: new Date(Date.now() - 30 * 86400000).toISOString(),
  attendancePercent: 65, absencePercent: 35, spiritualPercent: 65, examEntryPercent: 65, yearWorksPercent: 55,
  lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5
};

const futureDraft = {
  id: 'T2_v1', termId: 'T2', version: 1, status: 'draft',
  studyBook: 'الكتاب الثاني', termLabel: 'الترم الثاني',
  startDate: '2027-01-09', endDate: '2027-06-26',
  termStartTs: new Date('2027-01-09T00:00:00').toISOString(),
  effectiveFrom: new Date('2027-01-09T00:00:00').toISOString(),
  attendancePercent: 65, absencePercent: 35, spiritualPercent: 65, examEntryPercent: 65, yearWorksPercent: 55,
  lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5
};

test('saving a draft copies its dates into the catalog row, so both screens read one date', async () => {
  const env = boot({ catalog: [catalogRow('T2')] });
  const saved = env.TermSettings.saveDraft('T2', {
    studyBook: 'الكتاب الثاني', termLabel: 'الترم الثاني', academicYear: '2026/2027',
    startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت'
  }, priest, {});
  await saved.write;
  const row = env.AppData.settings.termCatalog.find(item => item.id === 'T2');
  assert.equal(row.startDate, '2027-01-09', 'تاريخ البداية في الدليل يطابق الإصدار');
  assert.equal(row.endDate, '2027-06-26', 'تاريخ النهاية في الدليل يطابق الإصدار');
  assert.ok(env.settingsWrites.length >= 1, 'الدليل كُتب فعلاً، لا في الذاكرة وحدها');
  assert.ok(env.settingsWrites[0].termCatalog.some(item => item.id === 'T2' && item.startDate === '2027-01-09'));
});

test('approval moves the pointer to the approved term and pins its dates in the catalog', async () => {
  const env = boot({
    records: [approvedRunning, futureDraft],
    catalog: [catalogRow('T1', { studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: day(-30), endDate: day(30) }), catalogRow('T2')]
  });
  const approved = env.TermSettings.approve('T2', priest, {});
  await approved.write;
  assert.equal(env.AppData.settings.activeTermId, 'T2', 'المعتمد هو الترم النشط');
  const row = env.AppData.settings.termCatalog.find(item => item.id === 'T2');
  assert.equal(row.startDate, '2027-01-09', 'وتواريخ المعتمد مثبتة في الدليل');
});

test('a term whose end has passed never becomes the active term', async () => {
  const ended = { ...futureDraft, id: 'T3_v1', termId: 'T3', startDate: day(-200), endDate: day(-120), termStartTs: new Date(Date.now() - 200 * 86400000).toISOString(), effectiveFrom: new Date(Date.now() - 200 * 86400000).toISOString() };
  const env = boot({ records: [ended], catalog: [catalogRow('T3', { startDate: day(-200), endDate: day(-120) })] });
  env.AppData.settings.activeTermId = 'T1';
  const approved = env.TermSettings.approve('T3', priest, {});
  await approved.write;
  assert.equal(env.AppData.settings.activeTermId, 'T1', 'ترم انتهى لا يُنشَّط');
});

test('approval moves the pointer when no term is running', async () => {
  const env = boot({ records: [futureDraft], catalog: [catalogRow('T2')] });
  env.AppData.settings.activeTermId = '';
  const approved = env.TermSettings.approve('T2', priest, {});
  await approved.write;
  assert.equal(env.AppData.settings.activeTermId, 'T2', 'لا ترم جارٍ: المعتمد هو النشط');
});

test('the legacy term editor is gone: term dates have one writer, the wizard', () => {
  const admin = read('public/js/modules/admin.js');
  assert.ok(!admin.includes('async function saveTermSettings'), 'محرر الترم القديم اتمسح من الكود');
  assert.ok(!/active \? \{ \.\.\.term, startDate, endDate, serviceDay \}/.test(admin), 'الصف النشط ما بيتكتبش من الحقلين القديمين');
  const wizard = read('public/js/ui/settings-term-wizard.js');
  assert.ok(wizard.includes('TermSettings.saveDraft'), 'المعالج هو كاتب إعدادات الترم');
});
