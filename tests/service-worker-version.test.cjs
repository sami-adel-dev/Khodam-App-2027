/* نسخة الكاش في sw.js تساوي نسخة الإصدار المنشور. نسيان رفعها يعني ملفات
   قديمة تبقى في كاش المتصفح بعد إصدار جديد، وده مش عيب في المتصفح: عيب في
   الإصدار. الاختبار يفشل ويقول الأرقام الثلاثة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));

test('the service worker cache version matches the released version', () => {
  const sw = read('public/sw.js');
  const swVersion = (sw.match(/const SW_VERSION = '([^']+)'/) || [])[1];
  assert.ok(swVersion, 'sw.js يجب أن يعلن SW_VERSION');
  const constants = read('public/js/core/constants.js');
  const appVersion = (constants.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  assert.equal(swVersion.replace(/^v/, ''), pkg.version, `SW_VERSION (${swVersion}) لا يساوي نسخة package.json (${pkg.version})`);
  assert.equal(appVersion, pkg.version, `APP_VERSION (${appVersion}) لا يساوي نسخة package.json (${pkg.version})`);
});

test('the cache names carry the version and activation deletes older caches', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /const CACHE_NAME = `khodam-servants-\$\{SW_VERSION\}`/);
  assert.match(sw, /const DYNAMIC_CACHE = `khodam-servants-static-\$\{SW_VERSION\}`/);
  const activate = (sw.match(/self\.addEventListener\('activate'[\s\S]*?\n\}\);/) || [])[0] || '';
  assert.ok(activate.includes('caches.delete(key)'), 'التنشيط يجب أن يمسح كل كاش لا يخص النسخة الحالية');
  assert.ok(activate.includes('key !== CACHE_NAME && key !== DYNAMIC_CACHE'), 'المسح يقتصر على الكاشات القديمة');
});
