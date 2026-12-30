/* السياسة المحلولة تصل إلى محرك النوتة من كل مُنادٍ.
   الحارس في TermPerformance يرفض القراءة العامة، فالواجب أن يمرّر كل منادٍ السياسة.
   فشل هذا الاختبار يعني تابًا ميتًا في وجه من يستخدم النظام، لا خطأً داخليًا صامتًا. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');

function loadPerformance() {
  const context = vm.createContext({ console, Object, Array, Number, String, Math, Date, JSON, Set, Map });
  vm.runInContext(`${read('public/js/modules/term-performance.js')}\n;globalThis.__TP = TermPerformance;`, context);
  return context.__TP;
}

test('the note engine refuses to invent a policy, and works when one is passed', () => {
  const TP = loadPerformance();
  assert.throws(() => TP.spiritualItems(), /سياسة النوتة مطلوبة/, 'لا قراءة عامة ولا ترم افتراضي داخل المحرك');
  const items = TP.spiritualItems({ confessionPerMonth: 1, communionPerMonth: 2 });
  assert.equal(items.length, 6, 'ستة بنود: أربعة يومية واعتراف وتناول');
  assert.equal(items.map(item => item.key).join(','), 'gospel,morningPrayer,eveningPrayer,nightPrayer,confession,communion');
});

test('monthlyNoteRanks passes the resolved policy and never calls the engine empty-handed', () => {
  const engine = read('public/js/engines/ranking.engine.js');
  const body = engine.slice(engine.indexOf('monthlyNoteRanks('), engine.indexOf('canPublish('));
  assert.ok(!/spiritualItems\(\s*\)/.test(body), 'النداء بلا وسيط هو ما أسقط تاب النوتة');
  assert.ok(body.includes('spiritualItems(policy)'), 'المحرك يأخذ السياسة المحلولة');
  assert.ok(body.includes('spiritualPolicy'), 'والسياسة تأتي من المنادي أولاً');
});

test('the three callers of monthlyNoteRanks hand it a policy', () => {
  const callers = [
    ['public/js/ui/admin-dashboard.js', 'RankingEngine.monthlyNoteRanks(AppData.students, month, RankingEngine.currentScope(), spiritualPolicy)'],
    ['public/js/ui/reports-center.js', 'RankingEngine.monthlyNoteRanks(AppData.students, ctx.month, RankingEngine.currentScope(), spiritualPolicy)'],
    ['public/js/utils/print.js', 'RankingEngine.monthlyNoteRanks(AppData.students, month, RankingEngine.currentScope(), spiritualPolicy)']
  ];
  callers.forEach(([file, expected]) => {
    assert.ok(read(file).includes(expected), `${file}: النداء بلا سياسة`);
  });
});

test('no guarded engine method is called without its policy anywhere in the app', () => {
  const guarded = ['spiritualItems', 'dailyScale', 'spiritualBreakdown', 'monthlyItemStats'];
  const files = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(full);
  });
  walk(path.join(root, 'public/js'));
  files.filter(file => !file.endsWith('term-performance.js')).forEach(file => {
    const text = fs.readFileSync(file, 'utf8');
    guarded.forEach(name => {
      const empty = new RegExp(`TermPerformance\\.${name}\\(\\s*\\)`);
      assert.ok(!empty.test(text), `${path.relative(root, file)}: ${name}() بلا سياسة`);
    });
  });
});

test('the error box says a sentence to people and keeps the technical text for the developer', () => {
  const shell = read('public/js/ui/app-shell.js');
  assert.ok(shell.includes('detail = '), 'التفاصيل تُمرَّر منفصلة عن الجملة');
  assert.ok(/console\.error\(`\$\{title\}: \$\{detail\}`\)/.test(shell), 'التفاصيل تذهب إلى الـconsole');
  assert.ok(shell.includes('Helpers.isDeveloper(State.currentUser)'), 'ولا تظهر إلا للمطوّر');
  ['public/js/ui/navigation.js', 'public/js/ui/priest-dashboard.js', 'public/js/ui/service-manager-dashboard.js'].forEach(file => {
    const text = read(file);
    assert.ok(!/message:\s*(err|renderErr)\?\.message/.test(text), `${file}: رسالة الخطأ الخام تصل إلى الشاشة`);
    assert.ok(text.includes('detail: err?.message') || text.includes('detail: renderErr?.message'), `${file}: التفاصيل لم تُمرَّر منفصلة`);
  });
});
