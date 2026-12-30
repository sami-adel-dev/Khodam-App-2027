/* الرئيسية لكل دور: أربعة مؤشرات (أو ما يعادلها) أولًا، والباقي صف ثانٍ لا يُحذف. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

function stripOf(file, startMarker, endMarker) {
  const source = read(file);
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start > -1 && end > start, `${file}: لم يُعثر على المؤشرات`);
  return source.slice(start, end);
}

test('أمين الخدمة: عدد الدارسين والخدام، والطلبات المنتظرة، والمهام العاجلة، والاختصارات', () => {
  const source = read('public/js/ui/service-manager-dashboard.js');
  assert.ok(source.includes("lbl: 'دارس وخادم'"), 'الدارسون والخدام في مؤشر واحد');
  assert.ok(source.includes('طلبات تنتظر الإرسال أو المتابعة'));
  assert.ok(source.includes("lbl: 'مهام عاجلة'"));
  assert.ok(source.includes("indicatorActionsCard('اختصارات سريعة'"));
  assert.ok(source.includes("label: 'إضافة دارس'") && source.includes("label: 'تسجيل الحضور'"), 'اختصاران لا أكثر');
  assert.ok(source.includes("['draft', 'returned'].includes(r.status)"), 'المنتظر إرساله أو متابعته من حالات الطلب');
  assert.ok(source.includes("t.priority === 'urgent'"), 'العاجل من أولوية المهمة');
  assert.ok(source.includes('<div class="section-header">مؤشرات أخرى</div>'), 'والباقي صف ثانٍ');
});

test('الخادم: نطاقه، وما ينتظر عمله هذا الأسبوع، وطلباته التي تحتاج استكمالًا', () => {
  const source = read('public/js/ui/servant-dashboard.js');
  ['دارس في نطاقك', 'حضور لم يُسجَّل هذا الأسبوع', 'نوتة تنتظر المراجعة', 'تقييمات هذا الترم', 'طلبات تنتظر استكمالًا']
    .forEach(label => assert.ok(source.includes(label), `مؤشر مفقود: ${label}`));
  assert.ok(source.includes("request.status === 'returned'"), 'الطلب المستكمل يعود لصاحبه');
  assert.ok(source.includes('moreIndicators(['), 'والباقي صف ثانٍ');
});

test('الدارس: الحضور والنوتة والأعمال والأهلية والمهام وجدول الامتحانات', () => {
  const source = read('public/js/ui/student-dashboard.js');
  ['نسبة الحضور', 'النوتة الروحية هذا الشهر', 'أعمال السنة', 'الأهلية للامتحان', 'مهام مطلوبة منك', 'جدول الامتحانات']
    .forEach(label => assert.ok(source.includes(label), `مؤشر مفقود: ${label}`));
  assert.ok(source.includes('ExamSchedule.forStudent'), 'الجدول من جدول الامتحانات المنشور لا من العدد');
  assert.ok(source.includes('nextExam'), 'وأقرب موعد يُذكر');
});

test('الأب الكاهن: ما ينتظر اعتماده وقراره، وتغييرات الإعدادات، وملخص الخدمة', () => {
  const source = read('public/js/ui/priest-dashboard.js');
  ['طلب اعتماد منتظر', 'حالات تحتاج قرارًا', 'نتائج تنتظر الاعتماد', 'تغييرات على إعدادات الترم']
    .forEach(label => assert.ok(source.includes(label), `مؤشر مفقود: ${label}`));
  assert.ok(source.includes('resultsAwaiting'), 'النتائج تحت الاعتماد من سجلات الدارسين');
  assert.ok(source.includes('TermSettings.draftVersion'), 'التغيير المعلّق من مسودة الترم');
  assert.ok(source.includes('متوسط الحضور'), 'وملخص حالة الخدمة');
  assert.ok(source.includes("UI.cardHead({ title: 'مؤشرات أخرى'") && source.includes('clickable-line'), 'والباقي صف ثانٍ، كل سطر يفتح شاشته');
});

test('بطاقة المؤشر: النص يُهرَّب، والفعل لا يُركَّب إن لم يكن هناك انتقال', () => {
  const context = vm.createContext({ console, String, Object, Array });
  vm.runInContext(read('public/js/utils/helpers.js'), context);
  const plain = vm.runInContext(`indicatorCard({ num: 3, lbl: '<b>نص</b>' })`, context);
  assert.ok(plain.includes('&lt;b&gt;نص&lt;/b&gt;'), 'النص يُهرَّب');
  assert.ok(!plain.includes('onclick='), 'بلا فعل حين لا انتقال');
  const clickable = vm.runInContext(`indicatorCard({ num: 1, lbl: 'دارس', onClick: "State.setTab('x')" })`, context);
  assert.ok(clickable.includes('clickable-stat') && clickable.includes("onclick=\"State.setTab('x')\""));
});
