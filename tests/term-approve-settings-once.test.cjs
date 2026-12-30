/* اعتماد الترم يرفع نسخة الإعدادات مرة واحدة، وفشل رفعها لا يُعرض كأن الاعتماد فشل.
   الحالة التي دفعت هذا الاختبار (٢٧ ديسمبر): ضغطة اعتماد واحدة كانت تكتب settings/main
   مرتين — مرة مع حفظ المسودة ومرة مع الاعتماد — فالثانية تُبنى على إصدار قرأته الصفحة
   قبل الكتابة الأولى، فيُرفض الحفظ بـsettings-version-conflict بعد أن وقع الاعتماد. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const term = { id: 'T2', termLabel: 'الترم الثاني', studyBook: 'الكتاب الأول', academicYear: '2026/2027', startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت' };
const values = {
  startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', studyBook: 'الكتاب الأول',
  termLabel: 'الترم الثاني', academicYear: '2026/2027',
  attendancePercent: 65, absencePercent: 35, spiritualPercent: 70, examEntryPercent: 65,
  yearWorksPercent: 55, lessonsToPrepare: 25, confessionTermMin: 4, communionTermMin: 12,
  nonSubmissionMonths: 3, noteDeadlineDay: 5
};
const priest = { type: 'admin', data: { uid: 'p1', name: 'القس', role: 'priest' } };

function boot({ settingsFailure = null, failureCount = 1, serverSettings = null } = {}) {
  const stored = new Map();
  const settingsWrites = [];
  const state = { failuresLeft: settingsFailure ? failureCount : 0, failure: settingsFailure };
  const sandbox = {
    console, JSON, Array, Object, String, Number, Boolean, Set, Map, Date, Math, Promise, Error, parseFloat, isNaN,
    AppData: {
      settings: { termCatalog: [term], activeTermId: '', settingsVersion: '1.18', termSnapshots: {} },
      termSettings: [], students: [], servants: [], approvals: []
    },
    Helpers: { isFatherPriest: data => String(data?.role || '') === 'priest', isServiceManager: () => false },
    COLLECTIONS: { TERM_SETTINGS: 'termSettings' },
    db: {},
    doc: (database, collection, id) => ({ collection, id }),
    setDoc: (ref, data) => { stored.set(ref.id, JSON.parse(JSON.stringify(data))); return Promise.resolve(); },
    DB: {
      setSettingsConfirmed: next => {
        settingsWrites.push(next);
        if (state.failuresLeft > 0) {
          state.failuresLeft -= 1;
          const error = new Error('تغيّرت الإعدادات من شاشة أخرى.');
          error.code = state.failure;
          return Promise.reject(error);
        }
        return Promise.resolve({ ...next, settingsVersion: '1.19' });
      }
    },
    ApprovalCenter: { submitRequest: () => ({ id: 'req1' }) }
  };
  if (serverSettings) sandbox.DB.getSettingsFromServer = () => Promise.resolve(serverSettings);
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/term-settings.service.js')}\n;globalThis.__TS = TermSettings;`, sandbox);
  return { TS: sandbox.__TS, stored, settingsWrites, state, AppData: sandbox.AppData };
}

test('كتابة المسودة المؤجَّلة لا تلمس settings/main، والاعتماد يكتبها مرة واحدة', async () => {
  const { TS, settingsWrites } = boot();
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true, deferSettings: true });
  await saved.write;
  assert.equal(settingsWrites.length, 0, 'حفظ المسودة وحده لم يرفع نسخة الإعدادات');

  const result = TS.approve('T2', priest, { directReason: 'اعتماد الأب الكاهن' });
  await result.write;
  assert.equal(settingsWrites.length, 1, 'ضغطة الاعتماد كلها ترفع نسخة الإعدادات مرة واحدة');
  assert.equal(result.syncState.ok, true, 'التثبيت نجح');
});

test('المسار العادي (حفظ بلا اعتماد) ما زال يثبّت التواريخ بنفسه', async () => {
  const { TS, settingsWrites } = boot();
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true });
  await saved.write;
  assert.equal(settingsWrites.length, 1, 'حفظ المسودة وحده يكتب التواريخ في الإعدادات');
});

test('الاعتماد ينجح ويبقى معتمدًا ولو تعثّر رفع نسخة الإعدادات بعده', async () => {
  const { TS, stored, settingsWrites } = boot({ settingsFailure: 'permission-denied' });
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true, deferSettings: true });
  await saved.write;
  const result = TS.approve('T2', priest, { directReason: 'اعتماد الأب الكاهن' });
  await result.write; /* لا يرفض: الاعتماد وقع */

  const record = [...stored.values()].find(item => item.status === 'approved');
  assert.ok(record, 'الإصدار معتمد ومحفوظ');
  assert.equal(result.syncState.ok, false, 'وحالة تثبيت التواريخ معلومة ومنفصلة');
  assert.equal(result.syncState.code, 'permission-denied');
  assert.equal(settingsWrites.length, 1);
});

test('تعارض الإصدار في تثبيت التواريخ يُعاد مرة واحدة بعد قراءة الإعدادات من الخادم', async () => {
  const { TS, settingsWrites, AppData } = boot({
    settingsFailure: 'settings-version-conflict',
    serverSettings: { settingsVersion: '1.19', termCatalog: [term], activeTermId: '' }
  });
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true, deferSettings: true });
  await saved.write;
  const result = TS.approve('T2', priest, { directReason: 'اعتماد الأب الكاهن' });
  await result.write;
  assert.equal(settingsWrites.length, 2, 'محاولة ثم إعادة واحدة');
  assert.equal(result.syncState.ok, true, 'الإعادة على أساس الخادم نجحت');
  assert.equal(AppData.settings.settingsVersion, '1.19', 'الذاكرة تتبعت إصدار الخادم');
});

test('إعادة تثبيت التواريخ بعد الاعتماد لا تكتب نسخة ترم جديدة', async () => {
  const { TS, stored, settingsWrites } = boot({ settingsFailure: 'permission-denied', failureCount: 2 });
  const saved = TS.saveDraft('T2', values, priest, { noRequest: true, deferSettings: true });
  await saved.write;
  const result = TS.approve('T2', priest, { directReason: 'اعتماد الأب الكاهن' });
  await result.write;
  const before = [...stored.keys()].sort().join(',');

  await assert.rejects(() => TS.retrySync(result.record, { activate: result.activate }), /تغيّرت|صلاحية|permission/);
  assert.equal([...stored.keys()].sort().join(','), before, 'مافيش نسخة ترم جديدة من إعادة التثبيت');
  assert.equal(settingsWrites.length, 2, 'محاولة الاعتماد ثم محاولة الإعادة');
});
