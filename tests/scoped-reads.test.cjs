/* قراءات الخادم: أي استعلام يُبنى فعلًا لكل دور، وماذا يحدث حين تُرفض القراءة.
   Firestore مستبدل هنا كاملًا: الاختبار يفحص الشرط الذي يصل إليه، لا الشبكة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const DAY = 24 * 60 * 60 * 1000;

function snapshot(rows) {
  return { docs: rows.map(row => ({ id: row.id, data: () => row.data })) };
}

function load({ authDoc = {}, rows = {}, deny = [] } = {}) {
  const calls = { collections: [], queries: [], reads: [], denied: [] };
  const collection = (db, name) => ({ kind: 'collection', name });
  const where = (field, op, values) => ({ field, op, values });
  const query = (ref, ...constraints) => ({ kind: 'query', ref, constraints });
  const doc = (db, name, id) => ({ kind: 'doc', name, id });
  const getDocs = async source => {
    const name = source.kind === 'query' ? source.ref.name : source.name;
    calls.reads.push(source.kind === 'query' ? { name, constraints: source.constraints } : { name, constraints: [] });
    if (deny.includes(name)) {
      const error = new Error('Missing or insufficient permissions.');
      error.code = 'permission-denied';
      throw error;
    }
    const list = Array.isArray(rows[name]) ? rows[name] : [];
    if (source.kind !== 'query') return snapshot(list);
    const constraints = source.constraints || [];
    const filtered = list.filter(row => constraints.every(c => {
      const value = row.data[c.field];
      return value === undefined ? false : c.values.map(String).includes(String(value));
    }));
    return snapshot(filtered);
  };
  const getDoc = async ref => {
    if (ref.name === 'authorizations') {
      return { exists: () => Object.keys(authDoc).length > 0, data: () => authDoc, id: ref.id };
    }
    return { exists: () => false, data: () => ({}) };
  };
  const storage = new Map();
  const sandbox = {
    console,
    db: {},
    COLLECTIONS: {
      STUDENTS: 'students', GRADUATES: 'graduates', GRADUATION_REQUESTS: 'graduationRequests',
      ATTENDANCE: 'attendance', EVALUATIONS: 'evaluations', EXAMS: 'exams',
      VISITATION_NOTES: 'visitation_notes', AUTHORIZATIONS: 'authorizations', SETTINGS: 'settings',
      SERVANTS: 'servants', SERVANTS_ATTENDANCE: 'servants_attendance', LOGS: 'logs',
      PRIESTS: 'priest', ADMINS: 'admins', USERS: 'users'
    },
    collection, where, query, doc, getDocs, getDoc,
    onSnapshot: () => () => {},
    serverTimestamp: () => ({}),
    writeBatch: () => ({ set() {}, update() {}, commit: async () => {} }),
    addDoc: async () => ({ id: 'x' }),
    updateDoc: async () => {},
    setDoc: async () => {},
    getDocsFromServer: getDocs,
    getDocFromServer: getDoc,
    runTransaction: async () => {},
    waitForPendingWrites: async () => {},
    orderBy: () => ({}), limit: () => ({}),
    AuthManager: { currentUid: 'uid-servant', currentUser: null },
    State: { currentUser: { type: 'servant', data: { uid: 'uid-servant', role: 'servant', id: 'srv1' } } },
    ConnectionState: { setSyncing() {}, update() {}, markReadFailure() {} },
    Helpers: { filterStudentsByScope: (actor, list) => list },
    localStorage: {
      getItem: key => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'public/js/services/scope-query.service.js'), 'utf8'), sandbox);
  vm.runInContext(`${fs.readFileSync(path.join(root, 'public/js/services/database.service.js'), 'utf8')}\nglobalThis.DB = DB;`, sandbox);
  return { DB: sandbox.DB, sandbox, calls, storage };
}

const windowFor = (resource, extra = {}) => ({
  permissions: {
    [resource]: {
      windows: [{
        validFrom: new Date(Date.now() - 10 * DAY),
        validUntil: new Date(Date.now() + 10 * DAY),
        actions: { view: true },
        subjects: [],
        classGroups: [],
        ...extra
      }]
    }
  }
});

test('الخادم يقرأ الدارسين بشرط الكتاب لا بالمجموعة كاملة', async () => {
  const box = load({
    authDoc: windowFor('students', { books: ['الكتاب الرابع'] }),
    rows: {
      students: [
        { id: 'S1', data: { currentBook: 'الكتاب الرابع', name: 'أ' } },
        { id: 'S2', data: { currentBook: 'الكتاب الرابع', name: 'ب' } },
        { id: 'S3', data: { currentBook: 'الكتاب الثاني', name: 'ج' } }
      ]
    }
  });
  const students = await box.DB.getStudents();
  assert.deepEqual(JSON.parse(JSON.stringify(students.map(s => s.id))).sort(), ['S1', 'S2']);
  assert.equal(box.calls.reads.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(box.calls.reads[0].constraints)), [
    { field: 'currentBook', op: 'in', values: ['الكتاب الرابع'] }
  ]);
  assert.equal(box.DB.readFailures.length, 0);
  assert.equal(box.DB.outOfScope.length, 0);
});

test('حضور الخادم يُطلب بكتاب نطاقه لا بالمجموعة كاملة', async () => {
  const box = load({
    authDoc: {
      permissions: {
        attendance: { windows: [{ validFrom: new Date(Date.now() - 10 * DAY), validUntil: new Date(Date.now() + 10 * DAY), actions: { view: true }, subjects: [], classGroups: [], books: ['الكتاب الرابع'] }] }
      }
    },
    rows: {
      attendance: [
        { id: 'a1', data: { studentId: 'S1', week: 1, book: 'الكتاب الرابع' } },
        { id: 'a2', data: { studentId: 'S2', week: 1, book: 'الكتاب الرابع' } },
        { id: 'a3', data: { studentId: 'S9', week: 1, book: 'الكتاب الثاني' } }
      ]
    }
  });
  const attendance = await box.DB.getAttendance();
  assert.deepEqual(JSON.parse(JSON.stringify(attendance.map(row => row.id))).sort(), ['a1', 'a2']);
  const last = box.calls.reads[box.calls.reads.length - 1];
  assert.equal(last.constraints[0].field, 'book');
  assert.deepEqual(JSON.parse(JSON.stringify(last.constraints[0].values)), ['الكتاب الرابع']);
});

test('أمين الخدمة والأب الكاهن: قراءة واحدة بلا شرط كما كانت', async () => {
  const box = load({ rows: { students: [{ id: 'S1', data: { classGroup: 'أ' } }] } });
  box.sandbox.State.currentUser = { type: 'admin', data: { uid: 'uid-priest', role: 'priest' } };
  box.sandbox.AuthManager.currentUid = 'uid-priest';
  const students = await box.DB.getStudents();
  assert.equal(students.length, 1);
  assert.equal(box.calls.reads.length, 1);
  assert.equal(box.calls.reads[0].constraints.length, 0, 'بلا أي شرط');
});

test('دور بلا نافذة: لا طلب يُرفض، ويُعلَن أنه خارج النطاق', async () => {
  const box = load({ authDoc: {}, rows: { students: [{ id: 'S1', data: {} }] } });
  const students = await box.DB.getStudents();
  assert.deepEqual(JSON.parse(JSON.stringify(students)), []);
  assert.equal(box.calls.reads.length, 0, 'لا قراءة أصلًا');
  assert.deepEqual(JSON.parse(JSON.stringify(box.DB.outOfScopeLabels())), ['ملفات الدارسين']);
  assert.equal(box.DB.readFailures.length, 0, 'ليس فشل قراءة');
});

test('قراءة مرفوضة: تُسجَّل باسمها العربي وتعود من الكاش', async () => {
  const box = load({
    authDoc: windowFor('attendance'),
    rows: { attendance: [{ id: 'a1', data: { studentId: 'S1' } }] },
    deny: ['attendance']
  });
  const attendance = await box.DB.getAttendance();
  assert.deepEqual(JSON.parse(JSON.stringify(attendance)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(box.DB.readFailures)), ['habib_attendance']);
  assert.deepEqual(JSON.parse(JSON.stringify(box.DB.readFailureLabels())), ['الحضور']);
});

test('رفض تصريح الصلاحيات نفسه: يُعلَن فشلًا لا صفرًا صامتًا', async () => {
  const box = load({ authDoc: windowFor('students'), rows: { students: [] } });
  box.sandbox.getDoc = async () => { const error = new Error('denied'); error.code = 'permission-denied'; throw error; };
  vm.runInContext('getDoc = globalThis.getDoc;', box.sandbox);
  const students = await box.DB.getStudents();
  assert.deepEqual(JSON.parse(JSON.stringify(students)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(box.DB.readFailures)), ['habib_students']);
});
