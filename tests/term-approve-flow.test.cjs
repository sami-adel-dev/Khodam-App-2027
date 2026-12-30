/* مسار «اعتماد الترم» كاملًا على الخدمة الحقيقية: كتابة المسودة ثم اعتمادها،
   والترم اللي ملوش أي إصدار والترم اللي عليه مسودة قديمة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot({ withOldDraft = false } = {}) {
  const stored = new Map();
  const requests = [];
  const term = { id: 'T2', termLabel: 'الترم الثاني', studyBook: 'الكتاب الأول', academicYear: '2026/2027', startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت' };
  const oldDraft = {
    termId: 'T2', version: 1, status: 'draft', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني',
    startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', attendancePercent: 60,
    absencePercent: 40, spiritualPercent: 70, examEntryPercent: 65, yearWorksPercent: 55,
    lessonsToPrepare: 20, confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5
  };
  const sandbox = {
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, Promise, Error, parseFloat, isNaN,
    AppData: {
      settings: { termCatalog: [term], activeTermId: '', settingsVersion: '1.0', termSnapshots: {} },
      termSettings: withOldDraft ? [oldDraft] : [],
      students: [], servants: [], approvals: []
    },
    Helpers: { isFatherPriest: data => String(data?.role || '') === 'priest', isServiceManager: () => false },
    COLLECTIONS: { TERM_SETTINGS: 'termSettings' },
    db: {},
    doc: (database, collection, id) => ({ collection, id }),
    setDoc: (ref, data) => { stored.set(ref.id, JSON.parse(JSON.stringify(data))); return Promise.resolve(); },
    DB: { setSettingsConfirmed: next => Promise.resolve(next) },
    ApprovalCenter: { submitRequest: (actor, input) => { requests.push(input); return { id: 'req1' }; } }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.__TS = TermSettings;`, sandbox);
  return { TS: sandbox.__TS, stored, requests, AppData: sandbox.AppData };
}

const priest = { type: 'admin', data: { uid: 'p1', name: 'القس', role: 'priest' } };
const values = {
  startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', studyBook: 'الكتاب الأول',
  termLabel: 'الترم الثاني', academicYear: '2026/2027',
  attendancePercent: 65, absencePercent: 35, spiritualPercent: 70, examEntryPercent: 65,
  yearWorksPercent: 55, lessonsToPrepare: 25, confessionTermMin: 4, communionTermMin: 12,
  nonSubmissionMonths: 3, noteDeadlineDay: 5
};

test('ترم جديد بلا أي إصدار: الكتابة ثم الاعتماد تنجح من غير طلب اعتماد على النفس', async () => {
  const { TS, stored, requests } = boot();
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true });
  await saved.write;
  assert.ok(TS.draftVersion('T2'), 'المسودة ظهرت في الذاكرة قبل الاعتماد');
  const result = TS.approve('T2', priest, {});
  await result.write;
  const record = [...stored.values()].find(item => item.status === 'approved');
  assert.ok(record, 'الإصدار اعتُمد وحُفظ');
  assert.equal(record.approvedByUid, 'p1');
  assert.equal(requests.length, 0, 'مافيش طلب اعتماد للأب على نفسه');
});

test('ترم عليه مسودة قديمة: الاعتماد يحدّث نفس الإصدار ولا يفتح نسخة تانية', async () => {
  const { TS, stored } = boot({ withOldDraft: true });
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true });
  await saved.write;
  const result = TS.approve('T2', priest, {});
  await result.write;
  const versions = [...stored.keys()];
  assert.equal(versions.length, 1, 'إصدار واحد فقط');
  assert.equal([...stored.values()][0].status, 'approved');
});

test('الاعتماد بلا كتابة يفشل برسالة واضحة — ولذلك المعالج بيكتب أولًا', async () => {
  const { TS } = boot();
  assert.throws(() => TS.approve('T2', priest, {}), /لا توجد مسودة لهذا الترم/);
});
