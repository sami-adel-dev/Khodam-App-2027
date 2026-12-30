/* هوية الورقة المطبوعة: اسم الخدمة والكنيسة من الإعدادات، واسم التقرير،
   والحساب الطابع بدوره، على كل صفحة وفي كل تصدير. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext({ serviceInfo = {}, centerName = '', user = null } = {}) {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Uint8Array, Error, RegExp };
  sandbox.window = { open: () => null, print: () => {} };
  sandbox.document = { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ click: () => {} }) };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/utils/print.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  sandbox.AppData = { settings: { serviceInfo, centerName, termCatalog: [], subjects: [] }, students: [], servants: [] };
  sandbox.State = { currentUser: user, activeTab: {} };
  sandbox.showToast = () => {};
  return sandbox;
}

const run = (ctx, code) => vm.runInContext(code, ctx);

test('the names come from settings, and the default is today\'s wording', () => {
  const fromSettings = createContext({
    serviceInfo: { serviceName: 'خدمة إعداد الخدام', churchName: 'كنيسة مار جرجس — شبرا' }
  });
  assert.deepEqual(
    JSON.parse(JSON.stringify(run(fromSettings, `printIdentityNames()`))),
    { serviceName: 'خدمة إعداد الخدام', churchName: 'كنيسة مار جرجس — شبرا' }
  );
  const defaults = createContext({ serviceInfo: {} });
  const out = JSON.parse(JSON.stringify(run(defaults, `printIdentityNames()`)));
  assert.equal(out.serviceName, 'نظام خدمة إعداد الخدام', 'النص الحالي كما هو');
  assert.equal(out.churchName, 'كنيسة السيدة العذراء ومار يوحنا الحبيب — فيصل');
  /* اسم المركز القديم يبقى سندًا لو الكنيسة غير مكتوبة */
  const legacy = createContext({ serviceInfo: {}, centerName: 'اسم المركز' });
  assert.equal(JSON.parse(JSON.stringify(run(legacy, `printIdentityNames()`))).churchName, 'اسم المركز');
});

test('the stamp names the account and its role, and the role is the service word', () => {
  const ctx = createContext({ user: { data: { name: 'سامي عادل', role: 'priest' } } });
  const stamp = JSON.parse(JSON.stringify(run(ctx, `printStampInfo()`)));
  assert.equal(stamp.name, 'سامي عادل');
  assert.equal(stamp.label, 'القس');
  assert.ok(stamp.when.length > 4, 'فيه تاريخ ووقت');
  const servant = createContext({ user: { data: { name: 'خادم', role: 'servant' } } });
  assert.equal(JSON.parse(JSON.stringify(run(servant, `printStampInfo()`))).label, 'خادم');
  const manager = createContext({ user: { data: { name: 'أمين', role: 'service_manager' } } });
  assert.equal(JSON.parse(JSON.stringify(run(manager, `printStampInfo()`))).label, 'أمين الخدمة');
});

test('the header carries the four lines in order: service, church, report, stamp', () => {
  const ctx = createContext({
    serviceInfo: { serviceName: 'الخدمة', churchName: 'الكنيسة' },
    user: { data: { name: 'أمين الخدمة', role: 'service_manager' } }
  });
  const html = run(ctx, `printHeaderHtml('تقرير الحضور')`);
  const order = ['pi-service', 'pi-church', 'pi-title', 'pi-stamp'].map(cls => html.indexOf(cls));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'الترتيب كما طُلب');
  assert.ok(html.includes('الخدمة') && html.includes('الكنيسة') && html.includes('تقرير الحضور'));
  assert.ok(html.includes('أمين الخدمة') && html.includes('طُبع:'));
  const paged = run(ctx, `printHeaderHtml('تقرير', { pageLabel: 'صفحة 2 من 3' })`);
  assert.ok(paged.includes('صفحة 2 من 3'), 'رقم الصفحة يُطبع عندما يعرفه المستدعي');
});

test('every print window gets the running header, and the old church line is not repeated', () => {
  const source = read('public/js/utils/print.js');
  assert.ok(source.includes('const runHead = `<div class="print-runhead">${printHeaderHtml(title, options)}</div>`'), 'الهوية تُحقن في كل نافذة طباعة');
  assert.ok(source.includes('<table class="print-shell"><thead><tr><td>${runHead}</td></tr></thead><tbody><tr><td>${bodyHtml}</td></tr></tbody></table>'), 'الرأس داخل رأس جدول غلاف');
  assert.ok(source.includes('.print-shell > thead { display: table-header-group !important; }'), 'فيتكرر أعلى كل صفحة');
  assert.ok(source.includes('<body>${shell}'), 'والمتن كله خلية واحدة تحته');
  assert.ok(!source.includes('position: fixed; top: 0; right: 0; left: 0; height: 30mm'), 'مافيش رأس ثابت يغطي أول صفوف الجدول');
  assert.ok(source.includes('margin: 12mm 10mm 12mm;'), 'والهامش العلوي رجع لطبيعته بعد ما الهوية دخلت المتن');
  assert.ok(source.includes('replace(/<h1>\\s*☩[^<]*☩\\s*<\\/h1>/g'), 'سطر الكنيسة القديم داخل المتن يتشال');
  const stripped = run(createContext(), `'<div class="print-header"><h1>☩ كنيسة ☩</h1><p>السجل الأكاديمي</p></div>'.replace(/<h1>\\s*☩[^<]*☩\\s*<\\/h1>/g, '')`);
  assert.ok(!stripped.includes('☩'), 'مافيش تكرار لاسم الكنيسة');
  assert.ok(stripped.includes('السجل الأكاديمي'), 'وعنوان التقرير يبقى');
});

test('an empty title box left by the removed church line is dropped, so no dash or band remains', () => {
  const ctx = createContext();
  /* كارت الخادم: سطر الكنيسة بيتشال، والشعار فاضي فيفضل «—» لوحده */
  const card = run(ctx, `cleanPrintBodyHtml('<div class="print-area"><div class="print-header"><h1>\u2629 كنيسة \u2629</h1><p>—</p></div><div class="card">الكارت</div></div>')`);
  assert.ok(!card.includes('print-header'), 'صندوق العنوان الفاضي اتشال بالكامل');
  assert.ok(!card.includes('—'), 'ومافيش شرطة فاضية مكانه');
  assert.ok(card.includes('الكارت'), 'والكارت نفسه كما هو');

  /* لو فيه عنوان حقيقي تحت سطر الكنيسة، الصندوق يبقى بشكله */
  const titled = run(ctx, `cleanPrintBodyHtml('<div class="print-area"><div class="print-header"><h1>\u2629 كنيسة \u2629</h1><p>السجل الأكاديمي الشامل</p></div><table></table></div>')`);
  assert.ok(titled.includes('print-header'), 'الصندوق باقي');
  assert.ok(!titled.includes('\u2629'), 'وسطر الكنيسة اتشال');
  assert.ok(titled.includes('السجل الأكاديمي الشامل'), 'وعنوان التقرير مكانه');

  /* تقرير عنوانه مش سطر كنيسة (زي كشف الدرجات) مايتغيرش */
  const own = run(ctx, `cleanPrintBodyHtml('<div class="print-header"><h1>كشف درجات الامتحانات</h1><p>كل الدفعات</p></div>')`);
  assert.ok(own.includes('كشف درجات الامتحانات'), 'العنوان الأصلي مايتشالش');
});

test('the Excel and CSV exports carry the same identity', () => {
  const reports = read('public/js/ui/reports-center.js');
  assert.ok(reports.includes('const identityRows = ['), 'Excel: صفوف الهوية فوق الجدول');
  assert.ok(reports.includes('const identity = ['), 'CSV: نفس السطور');
  assert.ok(reports.includes('printIdentityNames()') && reports.includes('printStampInfo()'), 'ومن نفس المصدر');
  const service = read('public/js/ui/settings-service-unit.js');
  assert.ok(service.includes('serviceInfo().churchName || serviceInfo().centerName'), 'شاشة الإعدادات تعرض نفس الاسم اللي بيطبع');
});
