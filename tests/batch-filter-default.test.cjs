/* فلتر الدفعة يبدأ على «الجميع»، لا على سنة جهاز القارئ.
   السنة كانت تصفّر كل قوائم الدارسين في صمت أول يوم من كل سنة،
   لأن الدفعة المسجَّلة ليست سنة التقويم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

test('the batch filter does not start from the device clock', () => {
  const state = read('public/js/core/state.js');
  assert.ok(!/batchFilter:\s*String\(new Date\(\)/.test(state), 'الفلتر ما زال يتبع سنة الجهاز');
  assert.ok(!/graduateBatchFilter:\s*String\(new Date\(\)/.test(state), 'فلتر التخرج ما زال يتبع سنة الجهاز');
  assert.ok(/batchFilter:\s*'all'/.test(state), 'الفلتر يبدأ على «الجميع»');
});

test('«الجميع» is a real choice in the filter itself, not an invented value', () => {
  const helpers = read('public/js/utils/helpers.js');
  assert.ok(helpers.includes('<option value="all">جميع الدفعات</option>'), 'خيار «جميع الدفعات» موجود في القائمة');
  assert.ok(helpers.includes("State.batchFilter === 'all' || batch === State.batchFilter"), 'المقارنة تعرف «الجميع»');
});
