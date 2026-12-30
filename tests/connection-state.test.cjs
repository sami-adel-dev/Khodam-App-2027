/* قراءة فشلت ليست «لا بيانات»: حالة الاتصال تفصل الشبكة عن قاعدة البيانات،
   والشريط الذي يعلو الشاشة يُبنى من الحالة نفسها. كل السجلات هنا تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function sliceBlock(source, startMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `missing ${startMarker}`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') { depth--; if (depth === 0) return source.slice(start, i + 1); }
  }
  throw new Error('unbalanced block');
}

function connectionState() {
  const sandbox = { document: { getElementById: () => null }, navigator: { onLine: true } };
  vm.createContext(sandbox);
  vm.runInContext(`${sliceBlock(read('public/js/services/auth.service.js'), 'const ConnectionState = {')};`, sandbox);
  return vm.runInContext('ConnectionState', sandbox);
}

function banner(readFailed, isOnline = true) {
  const sandbox = { ConnectionState: { readFailed, isOnline } };
  vm.createContext(sandbox);
  vm.runInContext(`${sliceBlock(read('public/js/ui/navigation.js'), 'function dataLoadBannerHtml() {')}`, sandbox);
  return vm.runInContext('dataLoadBannerHtml()', sandbox);
}

test('a failed read is a state of its own, not a sign-out', () => {
  const state = connectionState();
  assert.equal(state.readFailed, false);
  state.markReadFailure();
  assert.equal(state.readFailed, true);
  assert.equal(state.isOnline, true, 'الشبكة سليمة والقراءة فاشلة: الحالتان لا تُدمجان');
  state.markReadSuccess();
  assert.equal(state.readFailed, false);
});

test('going offline clears the read failure instead of stacking two alarms', () => {
  const state = connectionState();
  state.markReadFailure();
  state.update(false);
  assert.equal(state.isOnline, false);
  assert.equal(state.readFailed, false);
});

test('the banner names the failure and offers a retry, and stays out of the way otherwise', () => {
  assert.equal(banner(false), '');
  /* رفض القراءة ليس دليل انقطاع: الشريط يظهر حتى لو ظنّ التطبيق أنه غير متصل،
     وإلا بقي الصفر بلا تفسير. */
  assert.match(banner(true, false), /تعذر تحميل البيانات من الخادم/);
  const html = banner(true);
  assert.match(html, /تعذر تحميل البيانات من الخادم/);
  assert.match(html, /لا أن البيانات غير موجودة/);
  assert.match(html, /إعادة المحاولة/);
});
