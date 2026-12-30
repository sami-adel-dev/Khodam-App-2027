/* تصنيف أخطاء الكتابة: الطلب الذي لم يصل إلى الخادم ليس رفض صلاحية.
   وإعادة المحاولة على العابر فقط. كل الحالات تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/utils/helpers.js'].forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  return sandbox;
}

const describe = (ctx, error, context = {}) => {
  ctx.__error = error;
  ctx.__context = context;
  return vm.runInContext('Helpers.firestoreWriteError(__error, __context)', ctx);
};

test('a blocked or offline request says it never reached the server, and does not blame the role', () => {
  const ctx = createContext();
  const blocked = describe(ctx, Object.assign(new Error('net::ERR_BLOCKED_BY_CLIENT'), { code: 'unavailable' }), { collection: 'students', role: 'priest' });
  assert.match(blocked, /لم يصل الطلب إلى الخادم/);
  assert.match(blocked, /students/);
  assert.match(blocked, /مانع إعلانات/);
  assert.doesNotMatch(blocked, /الصلاحيات/, 'لا يُقال إن الصلاحية رفضت');
  assert.doesNotMatch(blocked, /priest/, 'ولا يُذكر الدور كسبب');

  const offline = describe(ctx, Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' }), { collection: 'graduates' });
  assert.match(offline, /لم يصل الطلب إلى الخادم/);

  const fetchFail = describe(ctx, new TypeError('Failed to fetch'), {});
  assert.match(fetchFail, /لم يصل الطلب إلى الخادم/);
});

test('only a real permission-denied names the collection and the role', () => {
  const ctx = createContext();
  const denied = describe(ctx, Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }), { collection: 'students', role: 'servant' });
  assert.match(denied, /رفضت قواعد الصلاحيات/);
  assert.match(denied, /students/);
  assert.match(denied, /servant/);
  assert.doesNotMatch(denied, /لم يصل الطلب/);
});

test('an exhausted quota is reported as a quota, not as a permission or a network problem', () => {
  const ctx = createContext();
  const quota = describe(ctx, Object.assign(new Error('Quota exceeded.'), { code: 'resource-exhausted' }), { collection: 'students' });
  assert.match(quota, /حصة قاعدة البيانات/);
  assert.doesNotMatch(quota, /الصلاحيات/);
  assert.doesNotMatch(quota, /لم يصل الطلب/);
});

test('the student and graduate write paths use the classifier, not a bare permission message', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes("Helpers.firestoreWriteError(e, { collection: 'students'"), 'مسار الدارس');
  assert.ok(!/رفض من قواعد الصلاحيات/.test(students), 'لم تبقَ رسالة الرفض العامة');
  const graduates = read('public/js/modules/graduates.js');
  assert.ok(graduates.includes("Helpers.firestoreWriteError(err, {\n          collection: 'graduates'") || graduates.includes("collection: 'graduates'"), 'مسار الخريج');
  const servants = read('public/js/modules/servants.js');
  assert.ok(servants.includes('Helpers.firestoreWriteError('), 'مسار حفظ الخدام');
  const developer = read('public/js/modules/developer-panel.js');
  assert.ok(developer.includes('Helpers.firestoreWriteError('), 'مسار حسابات المطوّر');
});

test('a transient failure is retried with backoff, and a permission denial is not retried', async () => {
  const sandbox = { console, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  /* نأخذ الدالتين من الخدمة دون تحميل Firebase: نستخرج الكائن كما هو */
  const source = read('public/js/services/database.service.js');
  const start = source.indexOf('  _isTransient(error) {');
  const end = source.indexOf('  /* سجل الخريج التاريخي');
  const block = source.slice(start, end);
  vm.runInContext(`globalThis.__db = { ${block} };`, sandbox);
  const db = vm.runInContext('__db', sandbox);

  let attempts = 0;
  const result = await db.withRetry(async () => {
    attempts += 1;
    if (attempts < 3) {
      const error = new Error('net::ERR_BLOCKED_BY_CLIENT');
      error.code = 'unavailable';
      throw error;
    }
    return 'saved';
  }, 3, [1, 1]);
  assert.equal(result, 'saved');
  assert.equal(attempts, 3, 'نجحت في المحاولة الثالثة');

  let deniedAttempts = 0;
  await assert.rejects(async () => db.withRetry(async () => {
    deniedAttempts += 1;
    const error = new Error('Missing or insufficient permissions.');
    error.code = 'permission-denied';
    throw error;
  }, 3, [1, 1]), /permissions/);
  assert.equal(deniedAttempts, 1, 'رفض الصلاحية لا يُعاد');
});
