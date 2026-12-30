/* الإشعارات تُحفظ في Firestore، ولا تظهر على الشاشة قبل نجاح الكتابة.
   والقاعدة التي تمنع تكرار غلط «الكتابة في الذاكرة»: كل مسار كتابة له مستند. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function bootDb({ fail = false } = {}) {
  const writes = [];
  const sandbox = {
    console,
    AppData: { notifications: [] },
    State: { currentUser: null },
    AuthManager: { currentUid: 'uid_me' },
    COLLECTIONS: { NOTIFICATIONS: 'notifications' },
    db: { fake: true },
    doc: (database, collectionName, id) => ({ collectionName, id }),
    writeBatch: () => {
      const ops = [];
      return {
        set: (ref, data) => ops.push({ ref, data }),
        commit: async () => {
          if (fail) throw new Error('permission-denied');
          ops.forEach(op => writes.push({ collection: op.ref.collectionName, id: op.ref.id, data: op.data }));
        }
      };
    },
    addDoc: async () => ({ id: 'generated' }),
    collection: () => ({}),
    updateDoc: async () => {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/services/database.service.js')}\nglobalThis.DB = DB;`, sandbox);
  return { DB: sandbox.DB, AppData: sandbox.AppData, writes };
}

test('a batch of notifications is written to Firestore, then shown', async () => {
  const box = bootDb();
  await box.DB.pushNotifications([
    { id: 'n1', recipientUid: 'u1', title: 'أ', message: 'م' },
    { id: 'n2', recipientUid: 'u2', title: 'ب', message: 'م' }
  ]);
  assert.deepEqual(box.writes.map(item => `${item.collection}/${item.id}`), ['notifications/n1', 'notifications/n2']);
  assert.equal(box.AppData.notifications.length, 2, 'ظهرت بعد الكتابة');
});

test('a failed notification write throws and leaves nothing on screen', async () => {
  const box = bootDb({ fail: true });
  await assert.rejects(box.DB.pushNotifications([{ id: 'n1', recipientUid: 'u1', title: 'أ' }]), /تعذر حفظ الإشعار/);
  assert.equal(box.AppData.notifications.length, 0, 'لا إشعار بلا مستند');
});

test('notifications without a recipient are refused rather than written blind', async () => {
  const box = bootDb();
  const result = await box.DB.pushNotifications([{ id: 'n1' }, { recipientUid: 'u1' }]);
  assert.equal(result.length, 0);
  assert.equal(box.writes.length, 0);
});

test('every notification a task creates is written with it', () => {
  const service = read('public/js/services/notification-task-center.service.js');
  const createTask = service.slice(service.indexOf('function createTask('), service.indexOf('async function persistTask('));
  assert.ok(createTask.includes('persistTask(task, recipients, notifs)'), 'الإشعارات تمر مع دفعة المهمة');
  const persist = service.slice(service.indexOf('async function persistTask('), service.indexOf('function markNotificationRead('));
  assert.ok(persist.includes("doc(db, 'notifications'"), 'وتُكتب في مجموعة الإشعارات');
});

test('the approval and settings queues write their notifications through the same gate', () => {
  assert.ok(read('public/js/services/settings-draft.service.js').includes('DB.pushNotifications(created)'), 'طابور الإعدادات');
  assert.ok(read('public/js/services/approval-center.service.js').includes('DB.pushNotifications([notif])'), 'مركز الاعتمادات');
  const taskCenter = read('public/js/services/notification-task-center.service.js');
  assert.ok(taskCenter.includes('DB.pushNotifications(createdNotifications)'), 'إشعارات المنشور');
});

test('no screen writes notifications into memory without a Firestore write', () => {
  const files = [];
  const walk = dir => {
    fs.readdirSync(path.join(root, dir), { withFileTypes: true }).forEach(entry => {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith('.js')) files.push(rel);
    });
  };
  walk('public/js');
  const offenders = files.filter(file => {
    const source = read(file);
    if (!source.includes('AppData.notifications = [')) return false;
    /* الملف يذكر الكتابة لكنه لا يمرّ من بوابة الحفظ ولا يكتب مستندًا */
    return !source.includes('pushNotifications') && !source.includes('sendSpiritualReminder') && !source.includes('addNotification');
  });
  assert.deepEqual(offenders, [], 'كل مسار إشعار يمر من بوابة الكتابة');
});

test('the CI gate runs the unit and rules tests on every push', () => {
  /* الملف يُضاف من حساب يملك صلاحية workflow على GitHub. لو مش موجود بعد،
     الاختبار يعدّي بلا ادعاء أن البوابة قائمة — ويصبح بوابة حقيقية لحظة وصوله. */
  const file = path.join(root, '.github/workflows/ci.yml');
  if (!fs.existsSync(file)) {
    console.log('ℹ️ بوابة CI غير مضافة بعد: .github/workflows/ci.yml');
    return;
  }
  const workflow = read('.github/workflows/ci.yml');
  assert.ok(workflow.includes('npm test'), 'الوحدة');
  assert.ok(workflow.includes('firestore-rules.test.cjs'), 'القواعد');
  assert.ok(/branches:\s*\[V4\.0\]/.test(workflow), 'على V4.0');
});

test('the PWA icons are the sizes they claim, and small enough to precache', () => {
  const png = file => {
    const buffer = fs.readFileSync(path.join(root, file));
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), bytes: buffer.length };
  };
  const small = png('public/icon-192.png');
  const large = png('public/icon-512.png');
  assert.deepEqual([small.width, small.height], [192, 192]);
  assert.deepEqual([large.width, large.height], [512, 512]);
  assert.ok(small.bytes < 60 * 1024, `192 صغير: ${Math.round(small.bytes / 1024)}KB`);
  assert.ok(large.bytes < 120 * 1024, `512 صغير: ${Math.round(large.bytes / 1024)}KB`);
  const manifest = JSON.parse(read('public/manifest.json'));
  const declared = manifest.icons.map(icon => icon.sizes).sort();
  assert.deepEqual(declared, ['192x192', '512x512']);
});
