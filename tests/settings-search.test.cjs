/* البحث السريع في مركز الإعدادات: بنيته من الوحدات نفسها، لا قائمة ثانية تُكتب بيدها
   وتشيخ حين تُضاف وحدة أو تبويب. الاختبار يقرأ النص كما يُقرأ على أي نظام (LF دائمًا). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');
const centre = read('public/js/ui/settings-centre.js');

const unitTabKeys = () => {
  const from = centre.indexOf('const UNITS = [');
  const to = centre.indexOf('/* الوحدة التقنية');
  const block = centre.slice(from, to);
  return [...block.matchAll(/tabs:\s*\[([\s\S]*?)\]/g)]
    .flatMap(match => [...match[1].matchAll(/key:\s*'([^']+)'/g)].map(key => key[1]));
};

test('every tab of the units is searchable, and the backup screen is reachable from the settings centre', () => {
  const keys = unitTabKeys();
  /* سبعة عشر تبويبًا في ست وحدات: الأكاديمية اثنان (إعدادات الترم/جداول الامتحانات)،
     والمناهج ثلاثة (كتب/مواد/مناهج الترمات)، والسياسات أربعة (حضور/درجات/أعمال سنة/
     نوتة، والأهلية وقواعد الحساب جوه الدرجات)، والقوائم واحد، وبيانات الخدمة ستة،
     والوحدة السادسة تاب واحد «النسخ الاحتياطي والاستعادة». */
  assert.equal(keys.length, 17, `تبويبات الوحدات: ${keys.length}`);
  const words = centre.slice(centre.indexOf('const SEARCH_WORDS = {'), centre.indexOf('function searchIndex()'));
  keys.forEach(key => assert.ok(words.includes(`${key}: {`), `التبويب ${key} له وصف وكلمات بحث`));
  const at = centre.indexOf("id: 'maintenance'");
  const maintenance = centre.slice(at, at + 1400);
  assert.ok(maintenance.includes("key: 'backup'"), 'تبويب النسخ الاحتياطي موجود في الوحدة السادسة');
  assert.ok(maintenance.includes("State.setTab('developer_panel')"), 'بابها للمطوّر يفتح لوحة المطور');
  /* الباب يظهر للمطوّر وحده: زر لا يعمل لغيره أسوأ من غيابه */
  assert.ok(!/technical:\s*true/.test(maintenance), 'الوحدة السادسة ليست تقنية: الأب الكاهن يراها');
  assert.ok(centre.includes('Helpers.isDeveloper(State.currentUser)'), 'الباب للمطوّر أو من فُوّض صراحةً');
  assert.ok(/unit\.door && typeof isDeveloper === 'function' && isDeveloper\(\)/.test(centre), 'زر الباب لا يُعرض لغير المطوّر');
});

test('the search results are the units themselves, not a second hand-kept list', () => {
  assert.ok(!centre.includes('const SEARCH_INDEX = ['), 'لا قائمة بحث مكتوبة بيدها بجانب UNITS');
  assert.ok(/function searchIndex\(\)[\s\S]{0,400}visibleUnits\(\)/.test(centre), 'البنية تُبنى من الوحدات الظاهرة');
  assert.ok(centre.includes("SettingsCentre.openUnitAt('${item.unit}','${item.tab}')"), 'النتيجة تفتح التبويب داخل وحدته');
});

test('a technical unit stays out of the search for whoever cannot open it', () => {
  const body = centre.slice(centre.indexOf('function searchIndex()'), centre.indexOf('let _dirty = false;'));
  assert.ok(body.includes('visibleUnits()'), 'البحث يمر على نفس بوابة الظهور');
  assert.ok(!body.includes('UNITS.flatMap'), 'البحث لا يتجاوز البوابة إلى الوحدات كلها');
});

test('opening a search result lands on a tab that exists in that unit', () => {
  const open = centre.slice(centre.indexOf('function openUnitAt('), centre.indexOf('function openTab('));
  assert.ok(open.includes('unit.tabs.some(tab => tab.key === tabKey)'), 'التبويب يُتحقق منه قبل الفتح');
  assert.ok(open.includes('confirmLeaveIfDirty()'), 'التعديلات غير المحفوظة تُسأل قبل الانتقال');
});

test('the academic tab is the batch screen, and the curriculum unit carries its three tabs', () => {
  const centre = read('public/js/ui/settings-centre.js');
  const academic = read('public/js/ui/settings-academic-unit.js');
  const curriculum = read('public/js/ui/settings-curriculum-unit.js');
  /* تاب الترم يعرض شاشة الدفعة، لا نموذج الترمات القديم فوقها */
  assert.ok(/if \(key === 'term'\)[\s\S]{0,400}SettingsAcademic\.render\(\)/.test(centre), 'تاب الترم يفتح شاشة الدفعة');
  assert.ok(academic.includes('AcademicBatches.list()'), 'الشاشة تقرأ الدفعات من النموذج');
  assert.ok(academic.includes('AcademicBatches.bookForSlot('), 'بطاقات الكتب من دورة الدفعة');
  assert.ok(academic.includes('TermSettings.weekStateFor('), 'الأسبوع الحالي محسوب لا مكتوب');
  /* الوحدة ٢: ثلاثة تابات، وكل تاب له شاشته */
  assert.ok(/key: 'books'/.test(centre) && /key: 'curricula'/.test(centre), 'تابا الكتب ومناهج الترمات');
  assert.ok(/SettingsCurriculum\.render\(key\)/.test(centre), 'التاب يُمرَّر إلى شاشة المناهج');
  assert.ok(curriculum.includes("if (tabKey === 'books') return renderBooks();"), 'تاب الكتب له شاشة');
  assert.ok(curriculum.includes("if (tabKey === 'curricula') return renderCurricula();"), 'تاب مناهج الترمات له شاشة');
  /* الاستبعاد من ترم لا يحذف من المكتبة: الحفظ في إعدادات الترم لا في المواد */
  const save = curriculum.slice(curriculum.indexOf('async function saveCurriculum()'), curriculum.indexOf('async function saveCurriculum()') + 1600);
  assert.ok(save.includes('TermSettings.saveDraft(termId, { curriculum: keys, curriculumMatrix: matrix }'), 'المنهج ومصفوفة الكتب يُحفظان في إعدادات الترم');
  assert.ok(!save.includes("SettingsStore.set('subjects'"), 'المكتبة لا تُمسّ عند استبعاد مادة من ترم');
});
