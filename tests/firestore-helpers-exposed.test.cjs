/* كل دالة Firestore يستدعيها التطبيق يجب أن تكون مصدَّرة في firebase.js.
   سبب الاختبار: `orderBy` استُدعيت في سجل التغيير ولم تكن مصدَّرة، فسقطت
   الشاشة بـReferenceError قبل أن يُرسل أي طلب — ولم يكشفها أي اختبار. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const firebaseSource = fs.readFileSync(path.join(workspace, 'public/js/core/firebase.js'), 'utf8');

const HELPERS = [
  'collection', 'doc', 'query', 'where', 'orderBy', 'limit', 'getDocs', 'getDocsFromServer',
  'getDoc', 'getDocFromServer', 'setDoc', 'addDoc', 'updateDoc', 'onSnapshot', 'serverTimestamp',
  'Timestamp', 'writeBatch', 'runTransaction', 'waitForPendingWrites'
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full, out); continue; }
    if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('every firestore helper a module calls is imported and exposed in firebase.js', () => {
  const files = walk(path.join(workspace, 'public/js'));
  const missing = new Map();
  files.forEach(file => {
    if (file.endsWith(path.join('core', 'firebase.js'))) return;
    const source = fs.readFileSync(file, 'utf8');
    HELPERS.forEach(helper => {
      const called = new RegExp(`(^|[^.\\w])${helper}\\(`).test(source);
      if (!called) return;
      const exposed = new RegExp(`\\b${helper}\\b`).test(firebaseSource);
      if (!exposed) {
        const rel = path.relative(workspace, file);
        if (!missing.has(helper)) missing.set(helper, []);
        missing.get(helper).push(rel);
      }
    });
  });
  const report = [...missing.entries()].map(([helper, list]) => `${helper} ← ${list.join(', ')}`);
  assert.deepEqual(report, [], `دوال مستخدمة وغير مصدَّرة:\n${report.join('\n')}`);
});

test('the change log query uses orderBy and limit, and both are exposed', () => {
  const changeLog = fs.readFileSync(path.join(workspace, 'public/js/modules/change-log.js'), 'utf8');
  assert.ok(changeLog.includes("orderBy('at', 'desc')"), 'الترتيب بالأحدث');
  assert.ok(changeLog.includes('limit(cap)'), 'بسقف');
  const assignBlock = firebaseSource.slice(firebaseSource.indexOf('Object.assign(globalThis'));
  assert.ok(assignBlock.includes('orderBy'), 'orderBy مصدَّرة');
  assert.ok(assignBlock.includes('limit'), 'limit مصدَّرة');
});
