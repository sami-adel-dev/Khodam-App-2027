/* سياسة النوتة للترم: لقطة ترم قديمة قد تحمل كائنًا فارغًا، والمحرك يرفضه.
   الشاشة يجب أن تنزل إلى الافتراضي بدل أن تسقط كلها. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public/js/ui/admin-dashboard.js'), 'utf8')
  .replace(/\r\n?/g, '\n');

function extractPolicyFunctions() {
  const start = source.indexOf('function isUsableSpiritualPolicy');
  const end = source.indexOf('function renderAdminNotes');
  assert.ok(start > -1 && end > start, 'لم تُعثر دوال سياسة النوتة');
  return source.slice(start, end);
}

const DEFAULTS = { noteDeadlineDay: 5, fulfillmentPercent: 65, dailyFullDays: 28, confessionPerMonth: 1, communionPerMonth: 2 };

function runWith(systemConfig) {
  const context = vm.createContext({
    console, Object, Array, String, Number, Boolean,
    SYSTEM_CONFIG_DEFAULTS: { spiritualPolicy: { ...DEFAULTS } },
    AttendanceEngine: { currentTermKey: () => 'term1' },
    SystemConfig: systemConfig
  });
  vm.runInContext(extractPolicyFunctions(), context);
  return vm.runInContext(`termSpiritualPolicy('term1')`, context);
}

test('لقطة ترم بكائن فارغ لا تُمرَّر إلى محرك النوتة', () => {
  const policy = runWith({
    settingsFor: () => ({ spiritualPolicy: {} }),
    termPolicies: () => ({ spiritualPolicy: {} }),
    spiritualPolicy: () => ({ ...DEFAULTS })
  });
  assert.ok(policy && Object.keys(policy).length > 0, 'السياسة الفارغة تُستبدل بالمحلولة');
});

test('لا سياسة في أي مكان: الافتراضي المعرَّف في النظام', () => {
  const policy = runWith({
    settingsFor: () => null,
    termPolicies: () => null,
    spiritualPolicy: () => ({})
  });
  assert.equal(policy.fulfillmentPercent, DEFAULTS.fulfillmentPercent, 'الرجوع إلى افتراضي النظام');
});

test('اللقطة الصالحة تبقى كما هي ولا تُستبدل', () => {
  const snapshot = { ...DEFAULTS, noteDeadlineDay: 9 };
  const policy = runWith({
    settingsFor: () => ({ spiritualPolicy: snapshot }),
    termPolicies: () => ({ spiritualPolicy: { noteDeadlineDay: 2 } }),
    spiritualPolicy: () => ({ ...DEFAULTS })
  });
  assert.equal(policy.noteDeadlineDay, 9, 'لقطة الترم أولى');
});
