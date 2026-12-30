/* حمولة الاعتماد: قاعدة termSettings تشترط سببًا مكتوبًا للنسخة المعتمدة،
   وحفظ الإعدادات لا يكتب أوضاع التشغيل (ممنوعة على غير المطوّر). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

test('the wizard sends an approval reason, so the create branch of the rule accepts it', () => {
  const wizard = read('public/js/ui/settings-term-wizard.js');
  const approve = wizard.slice(wizard.indexOf('function approve()'), wizard.indexOf('function approve()') + 2200);
  assert.ok(approve.includes("directReason: 'اعتماد الأب الكاهن لإعداد الترم'"), 'سبب الاعتماد مكتوب دائمًا');
  assert.ok(approve.includes('midTermLocked()'), 'ومسار التعديل أثناء الترم كما هو');
});

test('the settings write never carries runtime controls', () => {
  const service = read('public/js/services/term-settings.service.js');
  assert.ok(service.includes('delete nextSettings.runtimeControls;'), 'أوضاع التشغيل تُستبعد من الحمولة');
  const rules = read('firebase/firestore.rules');
  const settingsRule = rules.slice(rules.indexOf('match /settings/{docId}'), rules.indexOf('match /logs/{logId}'));
  assert.ok(settingsRule.includes("!request.resource.data.keys().hasAny(['runtimeControls'])"), 'قاعدة الإنشاء تمنعها');
  assert.ok(settingsRule.includes("affectedKeys().hasAny(['settingsVersion'])"), 'والتعديل يشترط إصدارًا جديدًا');
});
