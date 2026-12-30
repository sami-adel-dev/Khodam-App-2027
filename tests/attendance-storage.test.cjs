const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const databaseSource = fs.readFileSync(path.join(__dirname, '..', 'public/js/services/database.service.js'), 'utf8');

function createAttendanceDatabase() {
  const writes = [];
  const context = vm.createContext({
    localStorage: { getItem: () => null, setItem: () => {} },
    ConnectionState: { setSyncing: () => {}, update: () => {} },
    State: { currentUser: null },
    AuthManager: { currentUid: 'servant-1' },
    COLLECTIONS: { ATTENDANCE: 'attendance' },
    db: {},
    doc: (_db, collectionName, id) => ({ collectionName, id }),
    serverTimestamp: () => 'server-time',
    writeBatch: () => ({ set: (reference, data, options) => writes.push({ reference, data, options }), commit: async () => {} })
  });
  vm.runInContext(`${databaseSource}\nglobalThis.DB = DB;`, context);
  return { DB: context.DB, writes };
}

test('attendance storage keeps both lectures and equal weeks from different terms distinct', async () => {
  const { DB, writes } = createAttendanceDatabase();
  await DB.saveAttendanceBulk([
    { studentId: 'S1', week: 3, lecture: 1, type: 'attendance', termId: '2025::T1', questionsScore: 20 },
    { studentId: 'S1', week: 3, lecture: 2, type: 'attendance', termId: '2025::T1', questionsScore: 23 },
    { studentId: 'S1', week: 3, lecture: 1, type: 'attendance', termId: '2025::T2', questionsScore: 25 }
  ]);

  assert.equal(writes.length, 3);
  assert.equal(new Set(writes.map(write => write.reference.id)).size, 3);
  assert.equal(writes[0].data.questionsScore, 20);
  assert.equal(writes[1].data.questionsScore, 23);
  assert.equal(writes[2].data.recordedBy, 'servant-1');
});

test('a student account queries only its own attendance records', async () => {
  const context = vm.createContext({
    localStorage: { getItem: () => null, setItem: () => {} },
    ConnectionState: { setSyncing: () => {}, update: () => {} },
    State: { currentUser: { type: 'student', data: { id: 'S1' } } },
    AuthManager: { currentUid: 'student-uid' },
    COLLECTIONS: { ATTENDANCE: 'attendance' },
    db: {},
    collection: (_db, name) => ({ name }),
    where: (...args) => args,
    query: (reference, filter) => ({ reference, filter }),
    getDocs: async source => ({ docs: [{ id: 'record-1', data: () => ({ studentId: source.filter[2], lecture: 1, week: 1 }) }] })
  });
  vm.runInContext(`${databaseSource}\nglobalThis.DB = DB;`, context);
  const records = await context.DB.getAttendance();

  assert.deepEqual(JSON.parse(JSON.stringify(records)), [{ id: 'record-1', studentId: 'S1', lecture: 1, week: 1 }]);
});
