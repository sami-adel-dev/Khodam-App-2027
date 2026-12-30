/* كل زرار في بطاقة قرار له شاشة تفتح فعلًا: لا مسار لمجموعة غير موجودة،
   ولا انتقال لقسم إعدادات قبل الانتقال لشاشة الإعدادات نفسها. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const priestSource = read('public/js/ui/priest-dashboard.js');

/* مفاتيح PRIEST_NAV: المجموعات وتبويباتها وتبويباتها الفرعية */
function priestNavKeys() {
  const start = priestSource.indexOf('const PRIEST_NAV = [');
  const end = priestSource.indexOf('\n];', start);
  const block = priestSource.slice(start, end);
  return new Set(Array.from(block.matchAll(/key: '([^']+)'/g)).map(match => match[1]));
}

test('كل State.setTab في لوحة الأب الكاهن يودّي على شاشة موجودة في PRIEST_NAV', () => {
  const keys = priestNavKeys();
  assert.equal(keys.size > 5, true);
  const calls = Array.from(priestSource.matchAll(/State\.setTab\('([^']+)'\)/g)).map(match => match[1]);
  assert.equal(calls.length > 0, true);
  const unknown = [...new Set(calls)].filter(key => !keys.has(key));
  assert.deepEqual(unknown, []);
});

test('قسم إعدادات يُفتح من اللوحة ينتقل لشاشة الإعدادات أولًا', () => {
  const calls = Array.from(priestSource.matchAll(/onClick: `([^`]*SettingsCentre\.openUnit[^`]*)`/g)).map(match => match[1]);
  assert.equal(calls.length > 0, true);
  calls.forEach(action => {
    assert.match(action, /^State\.setTab\('system'\);SettingsCentre\.openUnit\('([a-z]+)'\)$/);
  });
});

test('لا زرار «قارن» بلا شاشة مقارنة', () => {
  assert.equal(priestSource.includes("label: 'قارن'"), false);
});

test('بطاقة القرار لا ترسم زرارًا بلا مسار', () => {
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const modals = [];
  sandbox.showModal = html => modals.push(html);
  vm.runInContext(`${read('public/js/ui/decision-queue.js')}
    globalThis.DecisionQueue = DecisionQueue;`, sandbox);
  sandbox.DecisionQueue.open([
    { title: 'اعتماد سياسات الترم', actions: [
      { label: 'راجع السياسات', onClick: `State.setTab('system');SettingsCentre.openUnit('policies')` },
      { label: 'بلا مسار' }
    ] }
  ], 0);
  assert.equal(modals.length, 1);
  assert.match(modals[0], /راجع السياسات/);
  assert.equal(modals[0].includes('بلا مسار'), false);
  assert.match(modals[0], /onclick="State\.setTab\('system'\);SettingsCentre\.openUnit\('policies'\)"/);
});
