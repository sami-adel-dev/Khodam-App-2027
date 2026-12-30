/* صيغ العدّ العربية: واحد، مثنى، جمع ٣–١٠، ومفرد منصوب ١١ فأكثر.
   الاختبار يثبّت الصيغ المكتوبة بقصد، فلا يعود عدّاد في الشاشة إلى «3 مادة». */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
function load() {
  const context = vm.createContext({ console, Number, String, Math, RegExp });
  vm.runInContext(`${fs.readFileSync(path.join(root, 'public/js/utils/arabic-count.js'), 'utf8')}\n;globalThis.__A = ArCount;`, context);
  return context.__A;
}

test('arabic count: zero, one, dual, plural and the eleven-plus singular', () => {
  const A = load();
  assert.equal(A.label(0, 'term'), 'لا يوجد ترم');
  assert.equal(A.label(1, 'term'), 'ترم واحد');
  assert.equal(A.label(2, 'term'), 'ترمان');
  assert.equal(A.label(3, 'term'), '3 ترام');
  assert.equal(A.label(10, 'term'), '10 ترام');
  assert.equal(A.label(11, 'term'), '11 ترم');
  assert.equal(A.label(3, 'subject'), '3 مواد');
  assert.equal(A.label(2, 'subject'), 'مادتان');
  assert.equal(A.label(0, 'subject'), 'لا توجد مادة');
  assert.equal(A.label(15, 'list'), '15 قائمة');
  assert.equal(A.label(66, 'option'), '66 خيار');
});

test('arabic count: a noun without its number, for a stat that prints the number itself', () => {
  const A = load();
  assert.equal(A.noun(6, 'unit'), 'وحدات');
  assert.equal(A.noun(3, 'option'), 'خيارات');
  assert.equal(A.noun(11, 'record'), 'سجل');
  assert.equal(A.noun(2, 'group'), 'مجموعتان');
});

test('arabic count: a ratio names the noun once, on the total side only', () => {
  const A = load();
  assert.equal(A.ratio(5, 6, 'policy'), '5 من 6 سياسات');
  assert.equal(A.ratio(3, 3, 'field'), '3 من 3 حقول');
  assert.equal(A.ratio(1, 1, 'term'), '1 من ترم واحد');
  assert.equal(A.ratio(0, 4, 'subject'), '0 من 4 مواد');
  /* الثابت الذي كُسر مرة: الاسم لا يتكرر في النسبة */
  ['policy', 'field', 'term', 'option', 'list', 'subject'].forEach(key => {
    const text = A.ratio(2, 5, key);
    const noun = A.noun(5, key).split(' ')[0];
    const occurrences = text.split(noun).length - 1;
    assert.equal(occurrences, 1, `الاسم تكرر في «${text}»`);
  });
});

test('arabic count: every noun the centre uses has all four forms, and the digits stay western', () => {
  const A = load();
  const required = ['term', 'subject', 'policy', 'option', 'list', 'group', 'tool', 'record', 'field', 'student', 'unit', 'stage', 'template', 'version', 'item', 'key', 'book', 'session', 'notice'];
  required.forEach(key => {
    const forms = A.NOUNS[key];
    assert.ok(forms, `الصيغ ناقصة: ${key}`);
    ['zero', 'one', 'two', 'few', 'many'].forEach(form => assert.ok(forms[form], `${key}.${form} ناقصة`));
  });
  assert.equal(A.number(66), '66', 'الأرقام غربية بلا فواصل');
  assert.ok(!/[٠-٩]/.test(A.label(3, 'subject')), 'لا أرقام هندية مختلطة');
});

test('arabic count: a counter never prints a digit beside a dual or a singular', () => {
  const A = load();
  const two = A.tile(2, 'stage');
  assert.equal(two.num, '', 'المثنى لا يُسبق برقم');
  assert.equal(two.text, 'مرحلتان');
  const one = A.tile(1, 'subject', 'active');
  assert.equal(one.num, '');
  assert.equal(one.text, 'مادة نشطة واحدة');
  const many = A.tile(5, 'book');
  assert.equal(many.num, '5');
  assert.equal(many.text, 'كتب دراسية');
  /* العدّاد كـ HTML: لا رقم فوق المثنى */
  assert.ok(!/>\s*2\s*</.test(A.stat(2, 'stage')), 'العدّاد طبع الرقم مع المثنى');
  assert.ok(A.stat(2, 'stage').includes('مرحلتان'));
});

test('arabic count: the adjective agrees with the counted noun in every form', () => {
  const A = load();
  assert.equal(A.count(0, 'option', 'retired'), '0 خيارات موقوفة');
  assert.equal(A.count(1, 'option', 'retired'), 'خيار واحد موقوف');
  assert.equal(A.count(2, 'option', 'retired'), 'خياران موقوفان');
  assert.equal(A.count(3, 'option', 'retired'), '3 خيارات موقوفة');
  assert.equal(A.count(20, 'option', 'retired'), '20 خيارًا موقوفًا');
  assert.equal(A.count(0, 'template', 'saved'), '0 قوالب محفوظة');
  assert.equal(A.count(1, 'template', 'saved'), 'قالب محفوظ واحد');
  assert.equal(A.count(0, 'subject', 'active'), '0 مواد نشطة');
  assert.equal(A.count(2, 'subject', 'active'), 'مادتان نشطتان');
  assert.equal(A.count(69, 'option', 'active'), '69 خيارًا نشطًا');
  /* تنبيه واحد يحتاج قرارًا، لا «1 تنبيهات تحتاج قرارًا» */
  assert.equal(A.count(1, 'notice'), 'تنبيه واحد');
  assert.equal(A.count(2, 'notice'), 'تنبيهان');
  assert.equal(A.count(4, 'notice'), '4 تنبيهات');
  assert.equal(A.count(15, 'notice'), '15 تنبيهًا');
});

test('arabic count: every counter the centre prints has a phrase in all five positions', () => {
  const A = load();
  const used = [['subject', 'active'], ['subject', 'retired'], ['book', null], ['stage', null], ['option', 'active'], ['option', 'retired'], ['group', null], ['unit', null], ['list', null], ['template', 'saved'], ['session', 'live'], ['notice', null]];
  used.forEach(([key, state]) => {
    const forms = state ? (A.PHRASES[key] || {})[state] : (A.PHRASES[key] || {}).plain;
    assert.ok(forms, `الصيغة ناقصة: ${key}${state ? '.' + state : ''}`);
    ['zero', 'one', 'two', 'few', 'many'].forEach(form => assert.ok(forms[form], `${key}.${state || 'plain'}.${form} ناقصة`));
    [0, 1, 2, 3, 11].forEach(n => assert.ok(A.phrase(n, key, state), `صيغة فاضية: ${key} عند ${n}`));
  });
  /* لا رقم هندي ولا فواصل في العدّاد */
  assert.ok(!/[٠-٩]/.test(A.count(1234, 'option', 'active')));
});
