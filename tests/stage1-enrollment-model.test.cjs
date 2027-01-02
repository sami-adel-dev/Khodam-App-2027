/* المرحلة 1 (تثبيت النموذج): معايير القبول الأربعة من وثيقة التصميم.
   1) تسجيل الدارس نفسه في الترم نفسه مرتين يُرفض برمز ENROLLMENT_EXISTS من النموذج وحد البيانات.
   2) تغيير دفعة زميل لا يغيّر كتاب الدارس: الكتاب يُقرأ من تسجيله.
   3) إعادة الكتاب تنشئ محاولة جديدة وتبقي القديمة «راسب» كاملة.
   4) استعلام «دارس بلا كتاب» يعيد صفرًا بعد الترحيل. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');
const plain = value => JSON.parse(JSON.stringify(value));

function loadModel() {
  const sandbox = { console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Boolean, Error };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/core/enrollment-model.js')}\nglobalThis.EnrollmentModel = EnrollmentModel;`, sandbox);
  return sandbox.EnrollmentModel;
}

function loadBookStack() {
  const sandbox = { console, setTimeout, clearTimeout, Date, Math, JSON, Set, Map, Number, String, Array, Object };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/core/enrollment-model.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { settings: { activeTermId: 'T2', termCatalog: [], subjects: [] }, students: [], subjects: [] };
  `, sandbox);
  return sandbox;
}
const run = (ctx, code) => vm.runInContext(code, ctx);

function bootDb(initialStudent) {
  const state = { student: initialStudent ? JSON.parse(JSON.stringify(initialStudent)) : null };
  const writes = [];
  const memory = {};
  const applyUpdate = (ref, data) => {
    writes.push({ id: ref.id, collection: ref.collectionName, data: JSON.parse(JSON.stringify(data)) });
    state.student = { ...(state.student || {}), ...data };
  };
  const sandbox = {
    console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Boolean, Error, Promise, setTimeout, clearTimeout,
    State: { currentUser: null },
    AppData: { settings: { activeTermId: 'T2' }, students: [] },
    AuthManager: { currentUid: 'uid_1' },
    COLLECTIONS: { STUDENTS: 'students', GRADUATES: 'graduates' },
    CodeGenerator: { isValidStudentCode: code => Boolean(code) },
    db: {},
    doc: (database, collectionName, id) => ({ collectionName, id }),
    serverTimestamp: () => '__TS__',
    runTransaction: async (database, fn) => fn({
      get: async () => ({ exists: () => Boolean(state.student), data: () => state.student }),
      update: (ref, data) => applyUpdate(ref, data),
      set: (ref, data) => applyUpdate(ref, data)
    }),
    getDoc: async () => ({ exists: () => Boolean(state.student), data: () => state.student }),
    updateDoc: async (ref, data) => applyUpdate(ref, data),
    setDoc: async (ref, data) => applyUpdate(ref, data),
    localStorage: {
      getItem: key => (key in memory ? memory[key] : null),
      setItem: (key, value) => { memory[key] = String(value); },
      removeItem: key => { delete memory[key]; }
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${read('public/js/core/enrollment-model.js')}\n${read('public/js/services/database.service.js')}\nglobalThis.DB = DB;`,
    sandbox
  );
  return { DB: sandbox.DB, state, writes };
}

/* ─── معيار القبول 1: رفض التسجيل المكرر برمز ENROLLMENT_EXISTS ─── */
test('duplicate enrollment of the same student in the same term is refused with ENROLLMENT_EXISTS', () => {
  const E = loadModel();
  const student = {
    id: 'S1', studyBook: 'الكتاب الأول',
    academicTerms: [{ termId: 'T1', studyBook: 'الكتاب الأول' }]
  };
  const created = E.addEnrollment(student, { id: 'T1', studyBook: 'الكتاب الأول' });
  assert.equal(created.ok, false, 'نفس (الدارس، الترم) لا يتسجل مرتين');
  assert.equal(created.code, 'ENROLLMENT_EXISTS');
  assert.equal(created.termId, 'T1');

  const duplicateRows = { id: 'S2', academicTerms: [{ termId: 'T1', studyBook: 'الكتاب الأول' }, { termId: 'T1', studyBook: 'الكتاب الأول' }] };
  const verdict = E.checkStudent({}, duplicateRows);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'ENROLLMENT_EXISTS');
  assert.throws(
    () => E.assertStudent({}, duplicateRows),
    error => error.code === 'ENROLLMENT_EXISTS' && error.termId === 'T1'
  );
  assert.throws(
    () => E.assertStudent({}, { enrollments: [{ termId: 'T1', bookCode: 'أ' }, { termId: 'T1', bookCode: 'أ' }] }),
    error => error.code === 'ENROLLMENT_EXISTS'
  );
  /* تسجيل ترم آخر مسموح، ومفتاح التسجيل واحد لكل (دارس، ترم) */
  const nextTerm = E.addEnrollment(student, { id: 'T2', studyBook: 'الكتاب الثاني' });
  assert.equal(nextTerm.ok, true);
  assert.equal(nextTerm.enrollment.id, 'S1__T2');
  assert.equal(E.enrollmentKey('S1', 'T2'), 'S1|T2');
});

test('direct data-boundary enrollment rejects duplicates and writes nothing on refusal', async () => {
  const box = bootDb({ id: 'S1', academicTerms: [] });
  const first = await box.DB.enrollStudent('S1', { termId: 'T2', book: 'الكتاب الثاني' });
  assert.equal(first.ok, true);
  assert.equal(first.enrollment.id, 'S1__T2');
  assert.equal(box.writes.length, 1, 'التسجيل الأول كُتب');
  assert.equal(box.writes[0].data.academicTerms.length, 1);
  assert.equal(box.writes[0].data.enrollments.length, 1);

  await assert.rejects(
    () => box.DB.enrollStudent('S1', { termId: 'T2', book: 'الكتاب الثاني' }),
    error => {
      assert.equal(error.code, 'ENROLLMENT_EXISTS');
      assert.equal(error.termId, 'T2');
      assert.match(error.message, /مسجّل بالفعل/);
      return true;
    }
  );
  assert.equal(box.writes.length, 1, 'الرفض لم يكتب شيئًا');

  await assert.rejects(
    () => box.DB.updateStudent('S1', {
      academicTerms: [
        { termId: 'T1', studyBook: 'الكتاب الأول' },
        { termId: 'T1', studyBook: 'الكتاب الأول' }
      ]
    }),
    error => error.code === 'ENROLLMENT_EXISTS'
  );
  assert.equal(box.writes.length, 1, 'الصف المكرر في سجل الترمات مرفوض عند حد البيانات');

  box.DB.getAllCodes = async () => new Set();
  await assert.rejects(
    () => box.DB.addStudent({
      id: 'S9',
      academicTerms: [{ termId: 'T1', studyBook: 'الكتاب الأول' }, { termId: 'T1', studyBook: 'الكتاب الأول' }]
    }),
    error => error.code === 'ENROLLMENT_EXISTS'
  );
  assert.equal(box.writes.length, 1, 'إضافة دارس بسجل ترمات مكرر لا تكتب');
});

test('the student UI checks the enrollment key before creating the account', () => {
  const source = read('public/js/modules/students.js');
  const save = source.slice(source.indexOf('async function saveNewStudent()'), source.indexOf('function findStudentOrGraduate'));
  const bootstrapAt = save.indexOf('EnrollmentModel.bootstrapStudent');
  const assertAt = save.indexOf('EnrollmentModel.assertStudent');
  const accountAt = save.indexOf('AccountProvisioning.createAccount');
  assert.ok(bootstrapAt > -1 && assertAt > -1, 'مسار إضافة الدارس يبني التسجيل ويفحصه');
  assert.ok(assertAt < accountAt, 'فحص المفتاح الفريد يسبق إنشاء الحساب');
  assert.ok(read('public/js/loader.js').includes('./core/enrollment-model.js'), 'النموذج محمّل قبل الخدمات');
});

/* ─── معيار القبول 2: الكتاب من التسجيل لا من الدفعة ─── */
test("changing a colleague's batch does not change the student's book", () => {
  const ctx = loadBookStack();
  const result = run(ctx, `(() => {
    const term = { id: 'T2', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26', studyBook: 'الكتاب الثاني' };
    const student = {
      id: 'S1', name: 'دارس', status: 'نشط', batchYear: '2025', classGroup: '2025',
      bookCycle: 'A', entryBook: 'الكتاب الثاني', studyBook: 'الكتاب الثاني',
      enrollments: [{ id: 'S1__T2', type: 'enrollment', studentId: 'S1', termId: 'T2', bookCode: 'الكتاب الثالث', attemptNo: 1, status: 'نشط' }]
    };
    const colleague = {
      id: 'S2', name: 'زميل', status: 'نشط', batchYear: '2025', classGroup: '2025',
      bookCycle: 'A', entryBook: 'الكتاب الأول', studyBook: 'الكتاب الأول',
      enrollments: [{ id: 'S2__T2', type: 'enrollment', studentId: 'S2', termId: 'T2', bookCode: 'الكتاب الثاني', attemptNo: 1, status: 'نشط' }]
    };
    const before = { helpers: Helpers.currentBookFor(student, term), enrollment: EnrollmentModel.bookFor(student, 'T2') };
    /* تغيير دفعة الزميل ودورته لا يمسّ تسجيل الدارس */
    colleague.batchYear = '2026';
    colleague.classGroup = '2026';
    colleague.bookCycle = 'B';
    const after = { helpers: Helpers.currentBookFor(student, term), enrollment: EnrollmentModel.bookFor(student, 'T2') };
    /* وحتى تغيير دفعة الدارس نفسه لا يغيّر كتابه المسجَّل */
    const ownBatchChanged = { ...student, batchYear: '2026', classGroup: '2026', bookCycle: 'B' };
    const own = { helpers: Helpers.currentBookFor(ownBatchChanged, term), enrollment: EnrollmentModel.bookFor(ownBatchChanged, 'T2') };
    return { before, after, own, colleagueBook: Helpers.currentBookFor(colleague, term) };
  })()`);
  assert.equal(result.before.helpers, 'الكتاب الثالث');
  assert.equal(result.before.enrollment, 'الكتاب الثالث');
  assert.equal(result.after.helpers, 'الكتاب الثالث', 'دفعة الزميل لا تغيّر كتاب الدارس');
  assert.equal(result.after.enrollment, 'الكتاب الثالث');
  assert.equal(result.own.helpers, 'الكتاب الثالث', 'الكتاب يُقرأ من التسجيل لا من الدفعة');
  assert.equal(result.own.enrollment, 'الكتاب الثالث');
  assert.equal(result.colleagueBook, 'الكتاب الثاني', 'ودفعة كل دارس لا تمسّ كتاب غيره');
});

/* ─── معيار القبول 3: إعادة الكتاب وإنشاء محاولة جديدة مع بقاء القديمة ─── */
test('repeating a book opens a new attempt and keeps the old one complete as failed', () => {
  const E = loadModel();
  const original = {
    id: 'S1', studyBook: 'الكتاب الثاني', trainingYear: '2026 / 2027',
    enrollments: [{ id: 'S1__T2', type: 'enrollment', studentId: 'S1', termId: 'T2', bookCode: 'الكتاب الثاني', attemptNo: 1, status: 'نشط' }],
    bookAttempts: [{
      id: 'a1', type: 'book-attempt', studentId: 'S1', termId: 'T2',
      trainingYear: '2026 / 2027', studyBook: 'الكتاب الثاني', attemptNumber: 1,
      status: 'جارية', version: 1, createdAt: '2026-09-01T00:00:00.000Z'
    }]
  };
  const snapshot = plain(original);
  const result = E.repeatBook(original, {
    termId: 'T2', book: 'الكتاب الثاني', reason: 'إعادة الكتاب',
    decidedBy: 'الأب الكاهن', at: '2027-01-10T08:00:00.000Z'
  });
  assert.equal(result.ok, true);
  assert.deepEqual(plain(original), snapshot, 'النموذج نقي: المدخل لا يُمسّ');
  const attempts = plain(result.attempts);
  assert.equal(attempts.length, 2, 'محاولة جديدة أُضيفت');
  const old = attempts[0];
  assert.equal(old.id, 'a1', 'المحاولة القديمة هي نفسها');
  assert.equal(old.attemptNumber, 1);
  assert.equal(old.studyBook, 'الكتاب الثاني');
  assert.equal(old.trainingYear, '2026 / 2027');
  assert.equal(old.createdAt, '2026-09-01T00:00:00.000Z');
  assert.equal(old.version, 2, 'إصدار المحاولة المغلق تقدم');
  assert.equal(old.previousStatus, 'جارية');
  assert.equal(old.status, 'راسب', 'القديمة بقيت «راسب»');
  assert.equal(old.outcome, 'failed');
  assert.equal(old.resultStatus, 'failed');
  assert.equal(old.reason, 'إعادة الكتاب');
  assert.equal(old.decidedBy, 'الأب الكاهن');
  assert.equal(old.decidedAt, '2027-01-10T08:00:00.000Z');
  assert.ok(Array.isArray(old.versionHistory) && old.versionHistory.length === 1);

  const opened = attempts[1];
  assert.equal(opened.attemptNumber, 2);
  assert.equal(opened.status, 'جارية');
  assert.equal(opened.version, 1);
  assert.equal(opened.previousAttemptId, 'a1');
  assert.equal(opened.enrollmentId, 'S1__T2');
  assert.equal(opened.studyBook, 'الكتاب الثاني');
  assert.equal(plain(result.enrollments)[0].attemptNo, 2, 'التسجيل نفسه لم يتكرر وتقدم رقم محاولته');
});

test('data-boundary repeatBook persists the new attempt beside the failed old one', async () => {
  const box = bootDb({
    id: 'S1', studyBook: 'الكتاب الثاني',
    enrollments: [{ id: 'S1__T2', type: 'enrollment', studentId: 'S1', termId: 'T2', bookCode: 'الكتاب الثاني', attemptNo: 1, status: 'نشط' }],
    bookAttempts: [{
      id: 'a1', type: 'book-attempt', studentId: 'S1', termId: 'T2',
      trainingYear: '2026 / 2027', studyBook: 'الكتاب الثاني', attemptNumber: 1,
      status: 'جارية', version: 1, createdAt: '2026-09-01T00:00:00.000Z'
    }]
  });
  const result = await box.DB.repeatBook('S1', {
    termId: 'T2', book: 'الكتاب الثاني', reason: 'إعادة الكتاب',
    decidedBy: 'الأب الكاهن', at: '2027-01-10T08:00:00.000Z'
  });
  assert.equal(result.ok, true);
  assert.equal(box.writes.length, 1, 'كتابة واحدة للتسجيل والمحاولة معًا');
  const saved = plain(box.state.student);
  assert.equal(saved.bookAttempts.length, 2);
  assert.equal(saved.bookAttempts[0].id, 'a1');
  assert.equal(saved.bookAttempts[0].status, 'راسب');
  assert.equal(saved.bookAttempts[0].version, 2);
  assert.equal(saved.bookAttempts[1].attemptNumber, 2);
  assert.equal(saved.bookAttempts[1].status, 'جارية');
  assert.equal(saved.enrollments[0].attemptNo, 2);
  assert.equal(saved.enrollments.length, 1, 'الإعادة محاولة جديدة لا تسجيل جديد');
});

/* ─── معيار القبول 4: صفر دارس بلا كتاب بعد الترحيل ─── */
test('students without a book query returns zero after enrollment migration', () => {
  const E = loadModel();
  const catalog = [
    { id: 'T1', termLabel: 'الترم الأول', studyBook: 'الكتاب الأول', startDate: '2026-07-04' },
    { id: 'T2', termLabel: 'الترم الثاني', studyBook: 'الكتاب الثاني', startDate: '2027-01-09' }
  ];
  const students = [
    { id: 'S1', status: 'نشط', studyBook: 'الكتاب الأول', academicTerms: [{ termId: 'T1', studyBook: 'الكتاب الأول' }] },
    { id: 'S2', status: 'نشط', academicTerms: [{ termId: 'T2', studyBook: 'الكتاب الثاني' }] },
    { id: 'S3', status: 'نشط' },
    {
      id: 'S4', status: 'نشط', studyBook: 'الكتاب الأول',
      academicTerms: [
        { termId: 'T1', studyBook: 'الكتاب الأول' },
        { termId: 'T1', studyBook: 'الكتاب الأول' }
      ]
    }
  ];
  const before = plain(E.migrateStudents(students, { catalog, activeTermId: 'T2' }).report);
  const result = E.migrateStudents(students, { catalog, activeTermId: 'T2' });
  const migrated = plain(result.students);
  assert.equal(result.report.termsDeduped, 1, 'سطر الترم المكرر نُظّف');
  assert.equal(result.report.withoutBook, 0);
  const remaining = E.studentsWithoutBook(result.students, { activeTermId: 'T2' });
  assert.equal(remaining.length, 0, 'لا دارس بلا كتاب بعد الترحيل');
  assert.equal(before.withoutBook, 0, 'التقرير نفسه يعلن الصفر');

  const byId = Object.fromEntries(migrated.map(student => [student.id, student]));
  assert.deepEqual(Array.from(byId.S1.enrollments, row => row.termId), ['T1', 'T2']);
  assert.equal(byId.S1.enrollments.find(row => row.termId === 'T2').bookCode, 'الكتاب الثاني');
  assert.equal(byId.S2.enrollments.find(row => row.termId === 'T2').bookCode, 'الكتاب الثاني');
  assert.equal(byId.S3.enrollments.length, 1, 'دارس بلا سجل ولا كتاب يُسجَّل بكتاب ترمه النشط');
  assert.equal(byId.S3.enrollments[0].bookCode, 'الكتاب الثاني');
  assert.equal(byId.S3.studyBook, 'الكتاب الثاني');
  assert.equal(byId.S4.academicTerms.length, 1, 'لا تكرار في سجل الترمات بعد الترحيل');
  assert.equal(byId.S4.enrollments.filter(row => row.termId === 'T1').length, 1);
  migrated.forEach(student => {
    assert.ok(student.enrollments.every(row => row.bookCode), `${student.id}: كل تسجيل بكتاب`);
  });

  /* الخريج المؤرشف لا يدخل في استعلام «بلا كتاب» */
  assert.equal(E.studentsWithoutBook([{ id: 'G1', status: 'خريج' }, { id: 'A1', status: 'نشط', archived: true }], { activeTermId: 'T2' }).length, 0);
});
