/* تصور V5.0 (٢٧ ديسمبر ٢٠٢٦): مركز الإعدادات كروت أقسام بحالتها وآخر تعديل،
   والإدارة الأكاديمية بطاقتا ترمين جنب بعض، ولوحة الأب تبدأ بالقرارات.
   الحراسة هنا على المصدر: كل رقم له مصدر، ولا تاريخ مكتوب بيد. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

test('كل كرت قسم يحمل حالته وحقائقه وآخر تعديل عليه، والحالة من البيانات لا نص ثابت', () => {
  const centre = read('public/js/ui/settings-centre.js');
  const units = centre.slice(centre.indexOf('const UNITS = ['), centre.indexOf('/* الوحدة التقنية'));
  const states = [...units.matchAll(/state\(\)\s*\{([\s\S]*?)\n      \}/g)].map(match => match[1]);
  assert.equal(states.length, 6, 'ست وحدات لكل واحدة حالتها');
  states.forEach((body, index) => {
    assert.ok(body.includes('statusKind'), `الوحدة ${index + 1}: نوع الحالة للحبّة`);
    assert.ok(body.includes('facts:'), `الوحدة ${index + 1}: حقائق القسم`);
    assert.ok(body.includes('lastModifiedAt: unitLastChange('), `الوحدة ${index + 1}: آخر تعديل من سجل العمليات`);
  });
  assert.ok(centre.includes('function unitLastChange('), 'مصدر واحد لآخر تعديل');
  assert.ok(centre.includes('لا تغيير مسجَّل'), 'وما لا سجل له يُقال عنه ذلك، لا تاريخ يُخترع');
});

test('شريط التنبيه يعرض أهم ما يمنع التشغيل ومعه باب استكماله', () => {
  const centre = read('public/js/ui/settings-centre.js');
  const band = centre.slice(centre.indexOf('function alertBand()'), centre.indexOf('function changesCard()'));
  assert.ok(band.includes('notices()'), 'التنبيهات من نفس مصدرها');
  assert.ok(band.includes('SettingsCentre.openUnit('), 'ولها باب يفتح القسم');
});

test('الإدارة الأكاديمية: بطاقتا ترمين في شبكة واحدة، والأرقام محسوبة', () => {
  const unit = read('public/js/ui/settings-academic-unit.js');
  const pair = unit.slice(unit.indexOf('function termPanel('), unit.indexOf('function render()'));
  assert.ok(pair.includes('class="card term-panel'), 'بطاقة لكل ترم');
  assert.ok(unit.includes('<div class="term-pair">'), 'البطاقتان جنب بعض');
  assert.ok(pair.includes('weeksOf(term)'), 'الأسابيع من التواريخ');
  assert.ok(pair.includes('TermSettings.curriculumOf(term.id)'), 'منهج الترم من إعداداته');
  assert.ok(pair.includes('reviewChecks(term)'), 'وما ينقص قبل الاعتماد من نفس قائمة الشروط');
  /* لا تاريخ مكتوب بيد داخل البطاقة */
  assert.ok(!/20\d\d-\d\d-\d\d/.test(pair), 'لا تاريخ ثابت في الشاشة');
});

test('لوحة الأب تبدأ بالقرارات: البطاقة أولًا ثم الأرقام', () => {
  const priest = read('public/js/ui/priest-dashboard.js');
  const home = priest.slice(priest.indexOf('function renderPriestHome('), priest.indexOf('function renderPriestDashboard()'));
  assert.ok(home.includes('priestDecisionCard'), 'بطاقة قرار لكل ما ينتظر');
  assert.ok(home.indexOf('v5-split') < home.indexOf('UI.stats('), 'القرارات قبل شريط الأرقام');
  assert.ok(home.includes('priestTermPair()'), 'الترم القادم من تقويم الترمات');
  assert.ok(!/Date\.now\(\) - \d/.test(home), 'لا زمن مكتوب بيد');
});

test('بطاقة القرار لا تعتمد بنقرة: بابها يفتح الشاشة التي تعتمد', () => {
  const priest = read('public/js/ui/priest-dashboard.js');
  const card = priest.slice(priest.indexOf('function priestDecisionCard('), priest.indexOf('function renderPriestHome('));
  assert.ok(!card.includes('ApprovalCenter.reviewRequest'), 'لا اعتماد مباشر من اللوحة');
  assert.ok(!card.includes('SettingsDraft.approve'), 'ولا اعتماد إعدادات من اللوحة');
  assert.ok(card.includes('item.actions'), 'الباب مفتوح للشاشة صاحبة القرار');
});
