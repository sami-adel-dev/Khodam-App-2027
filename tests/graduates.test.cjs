/* الخريجون القدامى: فورم مستقل، فصل دفعة الالتحاق عن دفعة التخرج، سجل تاريخي بلا حساب دخول،
   واستيراد Excel بقالب مستقل ومعاينة وفحص تكرار قبل أي كتابة. كل السجلات هنا تركيبية. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, showToast() {}, showLoading() {}, hideLoading() {} };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js', 'public/js/modules/graduates.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = { students: [], graduates: [], sensitiveAuditLogs: [], settings: { activeTermId: 'term-1', termCatalog: [] } };
    globalThis.State = { currentUser: { type: 'admin', role: 'service_manager', data: { uid: 'uid_m1', name: 'أ/ بولس', role: 'service_manager' } }, activeTab: {} };
  `, sandbox);
  return sandbox;
}

const run = (ctx, code) => vm.runInContext(code, ctx);

test('the record keeps the enrollment batch and the graduation batch apart, with no login account', () => {
  const ctx = createContext();
  const record = run(ctx, `Graduates.buildRecord({
    name: 'مينا جرجس', gender: 'ذكر', birthdate: '1998-05-14',
    originalBatchYear: '2016', graduationBatch: '2020', graduationDate: '2020-06-30',
    graduationName: 'خريج دفعة 2020', completedBooks: ['الكتاب الأول', 'الكتاب الثاني']
  }, State.currentUser)`);
  assert.equal(record.originalBatchYear, '2016');
  assert.equal(record.batchYear, '2016', 'دفعة الدارس تبقى دفعة الالتحاق');
  assert.equal(record.classGroup, '2016');
  assert.equal(record.graduationBatch, '2020');
  assert.equal(record.graduationYear, '2020');
  assert.equal(record.graduationDate, '2020-06-30');
  assert.equal(record.status, 'متخرج');
  assert.equal(record.historicalRecord, true);
  assert.equal(record.accountCreated, false);
  assert.equal(record.uid, undefined, 'لا يُنشأ حساب دخول');
  /* الكتاب المكتمل يُسجَّل كسجل تاريخي لا كدرجة */
  assert.equal(record.completedBooks.length, 4);
  assert.equal(record.completedBooks[0].state, 'complete');
  assert.equal(record.completedBooks[0].label, 'مكتمل تاريخيًا — دون تفاصيل درجات');
  assert.equal(record.completedBooks[2].state, 'not_recorded');
  assert.deepEqual(Array.from(record.completedBookNames), ['الكتاب الأول', 'الكتاب الثاني']);
  /* لا درجات ولا نسب مخترعة في السجل */
  assert.equal(record.grades, undefined);
  assert.equal(record.total, undefined);
});

test('validation blocks a missing name, a future graduation date and a graduation before birth', () => {
  const ctx = createContext();
  const outcome = run(ctx, `(() => {
    const bad = Graduates.buildRecord({ name: '', originalBatchYear: '2016', graduationBatch: '2020' });
    const future = Graduates.buildRecord({ name: 'اسم', originalBatchYear: '2016', graduationBatch: '2099', graduationDate: '2099-06-30' });
    const before = Graduates.buildRecord({ name: 'اسم', birthdate: '1998-05-14', originalBatchYear: '2016', graduationBatch: '2020', graduationDate: '1990-06-30' });
    const ok = Graduates.buildRecord({ name: 'اسم', originalBatchYear: '2016', graduationBatch: '2020', graduationDate: '2020-06-30', completedBooks: ['الكتاب الأول'] });
    return {
      bad: Graduates.validateRecord(bad).errors,
      future: Graduates.validateRecord(future).errors,
      before: Graduates.validateRecord(before).errors,
      ok: Graduates.validateRecord(ok).errors
    };
  })()`);
  assert.ok(outcome.bad.some(text => text.includes('الاسم مطلوب')));
  assert.ok(outcome.future.some(text => text.includes('في المستقبل')));
  assert.ok(outcome.before.some(text => text.includes('قبل تاريخ الميلاد')));
  assert.equal(outcome.ok.length, 0);
});

test('the file is checked row by row, and an existing student or graduate is offered for update or ignore', () => {
  const ctx = createContext();
  const result = run(ctx, `(() => {
    AppData.students = [{ id: 'S1', name: 'مارك', email: 'mark@test.invalid', status: 'نشط', nationalId: '29901011234567' }];
    AppData.graduates = [{ id: 'GRD-OLD', code: 'GRD-OLD', name: 'قديم', email: 'old@test.invalid', status: 'متخرج' }];
    const rows = [
      Graduates.buildRecord({ name: 'جديد تمامًا', originalBatchYear: '2015', graduationBatch: '2019', completedBooks: ['الكتاب الأول'] }),
      Graduates.buildRecord({ name: 'مارك', email: 'mark@test.invalid', originalBatchYear: '2016', graduationBatch: '2020' }),
      Graduates.buildRecord({ name: 'قديم', code: 'GRD-OLD', originalBatchYear: '2014', graduationBatch: '2018' }),
      Graduates.buildRecord({ name: '', originalBatchYear: '2016', graduationBatch: '2020' }),
      Graduates.buildRecord({ name: 'مكرر', email: 'dup@test.invalid', originalBatchYear: '2016', graduationBatch: '2020' }),
      Graduates.buildRecord({ name: 'مكرر', email: 'dup@test.invalid', originalBatchYear: '2017', graduationBatch: '2021' })
    ];
    return Graduates.validateRows(rows, {});
  })()`);
  assert.equal(result.rows.length, 6);
  assert.equal(result.rows[0].action, 'create');
  assert.equal(result.rows[1].action, 'update', 'بريد دارس موجود ⇒ تحديث لا ملف ثانٍ');
  assert.ok(result.rows[1].warnings.some(text => text.includes('موجود بالفعل')));
  assert.equal(result.rows[2].action, 'update', 'كود خريج موجود ⇒ تحديث');
  assert.equal(result.rows[3].action, 'error');
  assert.ok(result.rows[5].errors.some(text => text.includes('مكرر داخل الملف')));
  assert.equal(result.errorCount, 2);
  assert.equal(result.canImport, false, 'لا استيراد مع وجود أخطاء');
});

test('nothing is written while the file has an error, and an import writes an audit entry', () => {
  const ctx = createContext();
  const outcome = run(ctx, `(() => {
    const rows = [
      { record: Graduates.buildRecord({ name: 'سليم', originalBatchYear: '2016', graduationBatch: '2020' }), errors: [], match: null, action: 'create' },
      { record: Graduates.buildRecord({ name: '', originalBatchYear: '2016', graduationBatch: '2020' }), errors: ['الاسم مطلوب.'], match: null, action: 'error' }
    ];
    let refused = '';
    try { Graduates.applyRows(rows, 'create_only', State.currentUser); } catch (err) { refused = err.message; }
    const afterRefusal = AppData.graduates.length;
    const clean = Graduates.validateRows([Graduates.buildRecord({ name: 'سليم', originalBatchYear: '2016', graduationBatch: '2020' })], {});
    const applied = Graduates.applyRows(clean.rows, 'create_only', State.currentUser);
    const log = AppData.sensitiveAuditLogs[0];
    return { refused, afterRefusal, applied, stored: AppData.graduates.length, logAction: log.action, logActor: log.actorName, logCreated: log.created };
  })()`);
  assert.match(outcome.refused, /لا يُكتب أي صف/);
  assert.equal(outcome.afterRefusal, 0, 'لا كتابة جزئية');
  assert.equal(outcome.applied.created, 1);
  assert.equal(outcome.stored, 1);
  assert.match(outcome.logAction, /خريجين/);
  assert.equal(outcome.logActor, 'أ/ بولس');
  assert.equal(outcome.logCreated, 1);
});

test('update and ignore modes behave as the administrator chose, without touching an approved record', () => {
  const ctx = createContext();
  const outcome = run(ctx, `(() => {
    AppData.graduates = [{ id: 'G1', code: 'G1', name: 'قديم', graduationBatch: '2018', status: 'متخرج', createdAt: '2020-01-01T00:00:00.000Z' }];
    const row = { record: Graduates.buildRecord({ name: 'قديم', code: 'G1', originalBatchYear: '2014', graduationBatch: '2019' }), errors: [], match: { id: 'G1', name: 'قديم' }, action: 'update' };
    const ignored = Graduates.applyRows([row], 'ignore_matches', State.currentUser);
    const batchAfterIgnore = AppData.graduates[0].graduationBatch;
    const updated = Graduates.applyRows([row], 'update_matches', State.currentUser);
    const saved = AppData.graduates[0];
    return { ignored, batchAfterIgnore, updated, batch: saved.graduationBatch, id: saved.id, createdAt: saved.createdAt, count: AppData.graduates.length };
  })()`);
  assert.equal(outcome.ignored.ignored, 1);
  assert.equal(outcome.batchAfterIgnore, '2018', 'التجاهل لا يغيّر شيئًا');
  assert.equal(outcome.updated.updated, 1);
  assert.equal(outcome.batch, '2019');
  assert.equal(outcome.id, 'G1', 'نفس السجل يُحدَّث ولا يُنشأ ملف ثانٍ');
  assert.equal(outcome.createdAt, '2020-01-01T00:00:00.000Z', 'تاريخ الإنشاء الأصلي محفوظ');
  assert.equal(outcome.count, 1);
});

test('the Excel sheet maps to records with its own template columns', () => {
  const ctx = createContext();
  const mapped = run(ctx, `(() => {
    const header = Graduates.TEMPLATE_COLUMNS;
    const row = ['مينا جرجس', 'ذكر', '1998-05-14', 'mina@test.invalid', '01000000000', '', '29901011234567', 'القاهرة', 'طالب', 'أبونا', 'أغنسطس', '2016', '2016-09-01', '2020', '2020-06-30', 'خريج دفعة 2020', 'مؤكد', 'نعم', 'نعم', 'لا', 'لا', 'ملاحظة'];
    const rows = Graduates.mapSheetRows([header, row]);
    return { count: rows.length, first: rows[0], columns: header.length };
  })()`);
  assert.equal(mapped.count, 1);
  assert.equal(mapped.first.originalBatchYear, '2016');
  assert.equal(mapped.first.graduationBatch, '2020');
  assert.deepEqual(Array.from(mapped.first.completedBooks), ['الكتاب الأول', 'الكتاب الثاني']);
  assert.ok(mapped.columns > 20, 'القالب يحمل أعمدة الدارس الشخصية وأعمدة التخرج والكتب');
  assert.ok(mapped.columns >= 21);
  assert.equal(mapped.first.enrollmentDate, '2016-09-01');
});

test('the graduates screen carries the two independent actions', () => {
  const source = read('public/js/ui/admin-dashboard.js');
  assert.ok(source.includes('Graduates.openForm()'), 'زر إضافة خريج تاريخي');
  assert.ok(source.includes('Graduates.openImportDialog()'), 'زر استيراد الخريجين');
  assert.ok(source.includes('دفعة الالتحاق') && source.includes('دفعة التخرج'), 'عمودان منفصلان للدفعتين');
  const loader = read('public/js/loader.js');
  assert.ok(loader.includes('./modules/graduates.js'), 'الوحدة محمّلة في التطبيق');
});

test('the father priest, the service manager, the assistant secretary and the developer can save a graduate, and a servant cannot', () => {
  const ctx = createContext();
  const matrix = run(ctx, `(() => {
    const people = {
      priest: { type: 'admin', role: 'priest', data: { uid: 'p', name: '\u0623\u0628\u0648\u0646\u0627', role: 'priest' } },
      priestNoRole: { type: 'admin', role: 'priest', data: { uid: 'p2', name: '\u0623\u0628\u0648\u0646\u0627' } },
      manager: { type: 'admin', role: 'service_manager', data: { uid: 'm', name: '\u0623/ \u0628\u0648\u0644\u0633', role: 'service_manager' } },
      assistant: { type: 'admin', role: 'assistant_service_manager', data: { uid: 'a', name: '\u0623/ \u0645\u0627\u062c\u062f', role: 'assistant_service_manager' } },
      developer: { type: 'admin', role: 'developer', data: { uid: 'd', name: '\u0627\u0644\u0645\u0637\u0648\u0631', role: 'developer' } },
      servant: { type: 'servant', role: 'servant', data: { uid: 'v', name: '\u0627\u0644\u062e\u0627\u062f\u0645', classGroups: ['2016'] } },
      student: { type: 'student', role: 'student', data: { uid: 's', name: '\u062f\u0627\u0631\u0633' } }
    };
    const out = {};
    Object.keys(people).forEach(key => { out[key] = Graduates.canManageGraduates(people[key]); });
    return out;
  })()`);
  assert.equal(matrix.priest, true);
  assert.equal(matrix.priestNoRole, true, '\u0627\u0644\u0643\u0627\u0647\u0646 \u0628\u0644\u0627 data.role \u064a\u0628\u0642\u0649 \u0645\u062e\u0648\u0644\u0627');
  assert.equal(matrix.manager, true);
  assert.equal(matrix.assistant, true, '\u0627\u0644\u0623\u0645\u064a\u0646 \u0627\u0644\u0645\u0633\u0627\u0639\u062f \u0645\u062e\u0648\u0644');
  assert.equal(matrix.developer, true);
  assert.equal(matrix.servant, false);
  assert.equal(matrix.student, false);
});

test('a refused server write names the role and does not pretend the save succeeded', async () => {
  const ctx = createContext();
  ctx.DB = {
    saveGraduate: async () => { const err = new Error('Missing or insufficient permissions.'); err.code = 'permission-denied'; throw err; }
  };
  vm.runInContext("AppData.graduates = [Graduates.buildRecord({ name: 'مينا', originalBatchYear: '2016', graduationBatch: '2020' })]", ctx);
  let message = '';
  try {
    await vm.runInContext('Graduates.persist(State.currentUser)', ctx);
  } catch (err) {
    message = err.message;
  }
  assert.match(message, /graduates/);
  assert.match(message, /service_manager/, '\u0627\u0644\u0631\u0633\u0627\u0644\u0629 \u062a\u0630\u0643\u0631 \u062f\u0648\u0631 \u0627\u0644\u062d\u0633\u0627\u0628');
  assert.match(message, /\u0644\u0627 \u064a\u0645\u0644\u0643 \u0635\u0644\u0627\u062d\u064a\u0629 \u0627\u0644\u0643\u062a\u0627\u0628\u0629/);
});

test('the assistant secretary writes graduates only through a scoped projection window', () => {
  const rules = read('firebase/firestore.rules');
  const start = rules.indexOf('match /graduates/{graduateId}');
  const block = rules.slice(start, rules.indexOf('match /servants/{servantId}'));
  assert.ok(!block.includes('isAssistantManagerV2()'), 'الأمين المساعد لا يكتب الخريجين بدوره المجرد بلا فحص نطاق');
  assert.equal((block.match(/hasProjectionGrantAnyV2\('students', \['edit'\]/g) || []).length, 3, 'الإنشاء والتحديث يمران بنافذة students.edit المقيّدة بالفصل');
  const service = read('public/js/services/database.service.js');
  assert.ok(service.includes('async saveGraduate('), 'خدمة حفظ الخريج');
});

test('the father priest can update a student record by his priest record, not only by the users flags', () => {
  const rules = read('firebase/firestore.rules');
  const start = rules.indexOf('match /students/{studentId}');
  const block = rules.slice(start, rules.indexOf('match /graduates/{graduateId}'));
  assert.ok(block.includes('isActivePriestWriterV2()'), '\u0642\u0627\u0639\u062f\u0629 students \u062a\u0639\u062a\u0631\u0641 \u0628\u0633\u062c\u0644 \u0627\u0644\u0643\u0627\u0647\u0646 \u0627\u0644\u0641\u0639\u0651\u0627\u0644');
  assert.ok(block.includes('isActivePriestWriterV2() || isOperatorOrManagerV2()'), '\u0627\u0644\u062a\u062d\u062f\u064a\u062b \u0645\u0641\u062a\u0648\u062d \u0644\u0644\u0623\u0628 \u0627\u0644\u0643\u0627\u0647\u0646 \u0627\u0644\u0641\u0639\u0651\u0627\u0644');
  assert.ok(!block.includes('isFatherPriestAdminV2()'), '\u0644\u0627 \u064a\u064f\u0633\u062a\u062e\u062f\u0645 \u0634\u0631\u0637 \u0627\u0644\u0643\u0627\u0647\u0646 \u0628\u0644\u0627 \u0641\u062d\u0635 \u0627\u0644\u0625\u064a\u0642\u0627\u0641');
  const studentSource = read('public/js/modules/students.js');
  assert.match(studentSource, /<input type="date" id="editStudentJoinDate"/, '\u062a\u0627\u0631\u064a\u062e \u0627\u0644\u0627\u0644\u062a\u062d\u0627\u0642 \u062d\u0642\u0644 \u062a\u0642\u0648\u064a\u0645 \u0641\u064a \u0641\u0648\u0631\u0645 \u062a\u0639\u062f\u064a\u0644 \u0627\u0644\u062f\u0627\u0631\u0633');
  assert.ok(studentSource.includes("joinDate: document.getElementById('editStudentJoinDate')"), '\u0627\u0644\u0642\u064a\u0645\u0629 \u062a\u064f\u062d\u0641\u0637');
  assert.ok(studentSource.includes("Helpers.firestoreWriteError(e, { collection: 'students'"), '\u0631\u0633\u0627\u0644\u0629 \u0627\u0644\u0631\u0641\u0636 \u062a\u0633\u0645\u0651\u064a \u0627\u0644\u0645\u062c\u0645\u0648\u0639\u0629 \u0648\u0627\u0644\u062f\u0648\u0631');
});

test('the graduate form carries an editable enrollment date picker beside the graduation date', () => {
  const grad = read('public/js/modules/graduates.js');
  assert.match(grad, /id="grdEnrollmentDate" type="date"/);
  assert.match(grad, /id="grdGraduationDate" type="date"/);
  assert.match(grad, /id="grdBirth" type="date"/);
  assert.ok(grad.includes("'\u062a\u0627\u0631\u064a\u062e \u0627\u0644\u0627\u0644\u062a\u062d\u0627\u0642'"), '\u0627\u0644\u0642\u0627\u0644\u0628 \u064a\u062d\u0645\u0644 \u0639\u0645\u0648\u062f \u062a\u0627\u0631\u064a\u062e \u0627\u0644\u0627\u0644\u062a\u062d\u0627\u0642');
});

test('a suspended priest cannot write: the rule checks the suspension flags on both records', () => {
  const rules = read('firebase/firestore.rules');
  /* الفحص صار في دالة مساعدة (قواعد Firestore لا تعرف الدوال السهمية)، فنقرأ الاثنتين */
  const start = rules.indexOf('function recordNotSuspendedV2(');
  assert.ok(start > 0, '\u0627\u0644\u062f\u0627\u0644\u0629 \u0645\u0648\u062c\u0648\u062f\u0629');
  const body = rules.slice(start, rules.indexOf('function hasOperatorRoleV2'));
  assert.ok(body.includes("get('archived', false) != true"), '\u063a\u064a\u0631 \u0645\u0624\u0631\u0634\u0641');
  assert.ok(body.includes("get('active', true) != false"), '\u063a\u064a\u0631 \u0645\u0648\u0642\u0648\u0641 \u0628\u0639\u0644\u0645 \u0627\u0644\u062a\u0641\u0639\u064a\u0644');
  assert.ok(body.includes("'suspended', 'disabled', 'inactive'"), '\u062d\u0627\u0644\u0627\u062a \u0627\u0644\u0625\u064a\u0642\u0627\u0641');
  assert.ok(body.includes('usersPath'), '\u064a\u064f\u0641\u062d\u0635 \u0633\u062c\u0644 users \u0623\u064a\u0636\u064b\u0627');
  /* المسار الذي يوقف الكاهن فعلًا: شاشة الخدام تكتب الإيقاف على السجل بلا أرشفة */
  const servants = read('public/js/modules/servants.js');
  assert.ok(servants.includes("active: accountStatus === 'active'"), '\u0627\u0644\u0625\u064a\u0642\u0627\u0641 \u064a\u0643\u062a\u0628 active=false');
  assert.ok(servants.includes('<option value="suspended"'), '\u062e\u064a\u0627\u0631 \u0645\u0648\u0642\u0648\u0641 \u0645\u062a\u0627\u062d \u0641\u064a \u0627\u0644\u0634\u0627\u0634\u0629');
  /* والطبقة العميلة ترفض الحساب الموقوف */
  const ctx = createContext();
  const matrix = run(ctx, `(() => ({
    activePriest: Graduates.canManageGraduates({ type: 'admin', role: 'priest', data: { uid: 'p', name: '\u0623\u0628\u0648\u0646\u0627', role: 'priest' } }),
    suspendedByFlag: Graduates.canManageGraduates({ type: 'admin', role: 'priest', data: { uid: 'p', name: '\u0623\u0628\u0648\u0646\u0627', role: 'priest', active: false } }),
    suspendedByStatus: Graduates.canManageGraduates({ type: 'admin', role: 'priest', data: { uid: 'p', name: '\u0623\u0628\u0648\u0646\u0627', role: 'priest', accountStatus: 'suspended' } }),
    suspendedManager: Graduates.canManageGraduates({ type: 'admin', role: 'service_manager', data: { uid: 'm', name: '\u0623/ \u0628\u0648\u0644\u0633', role: 'service_manager', accountStatus: 'suspended' } })
  }))()`);
  assert.equal(matrix.activePriest, true);
  assert.equal(matrix.suspendedByFlag, false, '\u0627\u0644\u0643\u0627\u0647\u0646 \u0627\u0644\u0645\u0648\u0642\u0648\u0641 \u0644\u0627 \u064a\u0633\u062c\u0651\u0644');
  assert.equal(matrix.suspendedByStatus, false);
  assert.equal(matrix.suspendedManager, false);
});

test('a graduate is recognised by the historical flag, by status, or by the graduate mark, and a student is not', () => {
  const ctx = createContext();
  const matrix = run(ctx, `(() => ({
    historical: Graduates.isGraduate({ id: 'G1', historicalRecord: true, status: '\u0645\u062a\u062e\u0631\u062c' }),
    statusOnly: Graduates.isGraduate({ id: 'S1', status: '\u062e\u0631\u064a\u062c' }),
    marked: Graduates.isGraduate({ id: 'S2', isGraduate: true }),
    student: Graduates.isGraduate({ id: 'S3', status: '\u0646\u0634\u0637' }),
    empty: Graduates.isGraduate(null)
  }))()`);
  assert.equal(matrix.historical, true);
  assert.equal(matrix.statusOnly, true);
  assert.equal(matrix.marked, true);
  assert.equal(matrix.student, false);
  assert.equal(matrix.empty, false);
});

test('the graduate profile shows graduate data, not the student academic file', () => {
  const ctx = createContext();
  const html = run(ctx, `(() => {
    AppData.graduates = [Graduates.buildRecord({
      code: 'GRD-1', name: '\u0645\u064a\u0646\u0627 \u062c\u0631\u062c\u0633', gender: '\u0630\u0643\u0631', birthdate: '1998-05-14',
      originalBatchYear: '2016', enrollmentDate: '2016-09-01', graduationBatch: '2020', graduationDate: '2020-06-30',
      graduationName: '\u062e\u0631\u064a\u062c \u062f\u0641\u0639\u0629 2020', graduationStatus: '\u0645\u0624\u0643\u062f',
      completedBooks: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644', '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a'], confessionFather: '\u0623\u0628\u0648\u0646\u0627 \u064a\u0648\u062d\u0646\u0627'
    })];
    return Graduates.renderProfile('GRD-1');
  })()`);
  assert.match(html, /\u0645\u0644\u0641 \u0627\u0644\u062e\u0631\u064a\u062c/);
  assert.match(html, /\u062f\u0641\u0639\u0629 \u0627\u0644\u0627\u0644\u062a\u062d\u0627\u0642 \u0627\u0644\u0623\u0635\u0644\u064a\u0629/);
  assert.match(html, /\u062f\u0641\u0639\u0629 \u0627\u0644\u062a\u062e\u0631\u062c/);
  assert.match(html, /2020-06-30/);
  assert.match(html, /\u0645\u0643\u062a\u0645\u0644 \u062a\u0627\u0631\u064a\u062e\u064a\u064b\u0627/);
  assert.match(html, /\u063a\u064a\u0631 \u0645\u0633\u062c\u0644 \u0641\u064a \u0627\u0644\u0633\u062c\u0644 \u0627\u0644\u062a\u0627\u0631\u064a\u062e\u064a/, '\u0627\u0644\u0643\u062a\u0627\u0628 \u063a\u064a\u0631 \u0627\u0644\u0645\u0643\u062a\u0645\u0644 \u064a\u0638\u0647\u0631 \u063a\u064a\u0631 \u0645\u0633\u062c\u0644');
  assert.match(html, /Graduates.openEditForm/, '\u0645\u0646 \u0627\u0644\u0645\u0644\u0641 \u0625\u0644\u0649 \u0641\u0648\u0631\u0645 \u0627\u0644\u062e\u0631\u064a\u062c');
  assert.match(html, /Graduates.printFile/, '\u0648\u0645\u0646\u0647 \u0625\u0644\u0649 \u0637\u0628\u0627\u0639\u062a\u0647');
  /* لا شيء من سجل الدارس الأكاديمي */
  assert.doesNotMatch(html, /\u0627\u0644\u0645\u0648\u0642\u0641 \u0627\u0644\u0646\u0647\u0627\u0626\u064a/);
  assert.doesNotMatch(html, /\u0623\u0639\u0645\u0627\u0644 \u0627\u0644\u0633\u0646\u0629/);
});

test('the graduate print is a graduation statement with the graduate data', () => {
  const ctx = createContext();
  const html = run(ctx, `(() => {
    const record = Graduates.buildRecord({
      code: 'GRD-2', name: '\u0628\u064a\u062a\u0631 \u0633\u0645\u064a\u0631',
      originalBatchYear: '2016', enrollmentDate: '2016-09-01', graduationBatch: '2020', graduationDate: '2020-06-30',
      graduationName: '\u062e\u0631\u064a\u062c \u062f\u0641\u0639\u0629 2020', completedBooks: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644']
    });
    return Graduates.buildPrintHtml(record);
  })()`);
  assert.match(html, /\u0628\u064a\u0627\u0646 \u062a\u062e\u0631\u062c/);
  assert.match(html, /\u062f\u0641\u0639\u0629 \u0627\u0644\u062a\u062e\u0631\u062c/);
  assert.match(html, /2020-06-30/);
  assert.match(html, /\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644/);
  assert.match(html, /\u0633\u062c\u0644 \u062a\u0627\u0631\u064a\u062e\u064a/);
  assert.doesNotMatch(html, /\u0627\u0644\u0645\u0648\u0642\u0641 \u0627\u0644\u0646\u0647\u0627\u0626\u064a/);
});

test('viewing, editing and printing route a graduate to the graduate screens', () => {
  const students = read('public/js/modules/students.js');
  assert.ok(students.includes('Graduates.isGraduate(student) && Graduates.openProfile(student.id)'), '\u0645\u0644\u0641 \u0627\u0644\u062e\u0631\u064a\u062c');
  assert.ok(students.includes('Graduates.isGraduate(s)) { Graduates.openEditForm(s.id); return; }'), '\u0641\u0648\u0631\u0645 \u062a\u0639\u062f\u064a\u0644 \u0627\u0644\u062e\u0631\u064a\u062c');
  const print = read('public/js/utils/print.js');
  assert.ok(print.includes('Graduates.isGraduate(s)) { Graduates.printFile(s.id); return; }'), '\u0637\u0628\u0627\u0639\u0629 \u0627\u0644\u0643\u0627\u0631\u062a');
  assert.ok(print.includes('Graduates.isGraduate(student)) { Graduates.printFile(student.id); return; }'), '\u0637\u0628\u0627\u0639\u0629 \u0627\u0644\u0633\u062c\u0644');
});

test('book subject grades: prefilled from the curriculum, totalled automatically, and optional', () => {
  const ctx = createContext();
  /* منهج النظام يحمل كتب كل مادة: تُقرأ الأسماء منه لا من كتابة المستخدم */
  vm.runInContext("AppData.subjects = [{ value: 'dogma', label: '\u0639\u0642\u064a\u062f\u0629', books: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644'] }, { value: 'coptic', label: '\u0642\u0628\u0637\u064a\u0629', books: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644', '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a'] }, { value: 'music', label: '\u0623\u0644\u062d\u0627\u0646', books: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a'] }]", ctx);
  const out = run(ctx, `(() => ({
    first: Graduates.subjectNamesForBook('\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644'),
    second: Graduates.subjectNamesForBook('\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a'),
    totals: Graduates.bookTotals([{ grade: 88 }, { grade: 92 }, { grade: 75 }]),
    cleaned: Graduates.normalizeBookGrades({ '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644': [{ subject: '\u0639\u0642\u064a\u062f\u0629', grade: 88 }, { subject: '', grade: '' }], '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a': [] })
  }))()`);
  assert.deepEqual(Array.from(out.first), ['عقيدة', 'قبطية']);
  assert.deepEqual(Array.from(out.second), ['قبطية', 'ألحان']);
  assert.equal(out.totals.count, 3);
  assert.equal(out.totals.total, 255);
  assert.equal(out.totals.max, 300);
  assert.equal(out.totals.percent, 85);
  assert.equal(Object.keys(out.cleaned).length, 1, 'الكتاب بلا مواد لا يُحفظ');
  assert.equal(out.cleaned['الكتاب الأول'].length, 1);
});

test('a book with no subjects keeps its state line, and a book with subjects shows the table', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const withGrades = Graduates.buildRecord({
      code: 'GRD-9', name: '\u0645\u064a\u0646\u0627', originalBatchYear: '2016', graduationBatch: '2020',
      completedBooks: ['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644'],
      bookGrades: { '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644': [{ subject: '\u0639\u0642\u064a\u062f\u0629', grade: 88 }, { subject: '\u0642\u0628\u0637\u064a\u0629', grade: 92 }] }
    });
    AppData.graduates = [withGrades];
    return {
      profile: Graduates.renderProfile('GRD-9'),
      print: Graduates.buildPrintHtml(withGrades),
      savedGrades: withGrades.bookGrades['\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644'].length,
      otherBookState: withGrades.completedBooks.find(row => row.book === '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u062b\u0627\u0646\u064a').state
    };
  })()`);
  /* الكتاب الذي فيه مواد: جدول ومجموع */
  assert.match(out.profile, /\u0639\u0642\u064a\u062f\u0629/);
  assert.match(out.profile, /180 \/ 200/);
  assert.match(out.profile, /90%/);
  assert.match(out.print, /180 \/ 200/);
  /* الكتاب بلا مواد: سطر الحالة كما هو */
  assert.match(out.profile, /\u063a\u064a\u0631 \u0645\u0633\u062c\u0644 \u0641\u064a \u0627\u0644\u0633\u062c\u0644 \u0627\u0644\u062a\u0627\u0631\u064a\u062e\u064a/);
  assert.equal(out.savedGrades, 2);
  assert.equal(out.otherBookState, 'not_recorded');
});

test('the form keeps the subject editor collapsed, and a grade outside 0..100 is refused', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const editor = Graduates.bookGradeEditor(null, 0, '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644');
    const bad = Graduates.buildRecord({ name: '\u0627\u0633\u0645', originalBatchYear: '2016', graduationBatch: '2020', bookGrades: { '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644': [{ subject: '\u0639\u0642\u064a\u062f\u0629', grade: 140 }] } });
    const dup = Graduates.buildRecord({ name: '\u0627\u0633\u0645', originalBatchYear: '2016', graduationBatch: '2020', bookGrades: { '\u0627\u0644\u0643\u062a\u0627\u0628 \u0627\u0644\u0623\u0648\u0644': [{ subject: '\u0639\u0642\u064a\u062f\u0629', grade: 80 }, { subject: '\u0639\u0642\u064a\u062f\u0629', grade: 90 }] } });
    return {
      collapsed: !/<details[^>]*open/.test(editor),
      editorRows: (editor.match(/grdSubjectGrade/g) || []).length,
      badErrors: Graduates.validateRecord(bad).errors,
      dupErrors: Graduates.validateRecord(dup).errors
    };
  })()`);
  assert.equal(out.collapsed, true, '\u0627\u0644\u0645\u062d\u0631\u0631 \u0645\u0637\u0648\u064a \u062d\u062a\u0649 \u0644\u0627 \u064a\u0637\u0648\u0644 \u0627\u0644\u0641\u0648\u0631\u0645');
  assert.ok(out.editorRows >= 0);
  assert.ok(out.badErrors.some(text => text.includes('0') && text.includes('100')), '\u0627\u0644\u062f\u0631\u062c\u0629 \u062e\u0627\u0631\u062c \u0627\u0644\u0645\u062f\u0649 \u0645\u0631\u0641\u0648\u0636\u0629');
  assert.ok(out.dupErrors.some(text => text.includes('\u0645\u0643\u0631\u0631')), '\u0627\u0633\u0645 \u0627\u0644\u0645\u0627\u062f\u0629 \u0627\u0644\u0645\u0643\u0631\u0631 \u0645\u0631\u0641\u0648\u0636');
});

test('approving a graduation records what changed, with the state before it', async () => {
  const ctx = createContext();
  run(ctx, `
    globalThis.__records = [];
    globalThis.ChangeRecord = { write: (payload, actor) => { __records.push({ payload, actor }); return Promise.resolve({ id: 'chg' }); } };
    globalThis.DB = { updateStudent: () => Promise.resolve() };
    AppData.students = [{
      id: 's1', name: 'مينا جرجس', status: 'نشط', isGraduate: false,
      manualCompletedBooks: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']
    }];
    Graduates.approveGraduation('s1', { type: 'priest', data: { uid: 'p1', name: 'الأب الكاهن', role: 'priest' } }, '');
  `);
  await new Promise(resolve => setTimeout(resolve, 0));
  const records = run(ctx, '__records');
  assert.equal(records.length, 1, 'اعتماد التخرج يكتب سجل تغيير واحدًا');
  const { payload, actor } = records[0];
  assert.equal(payload.area, 'graduation');
  assert.equal(payload.path, 'direct');
  assert.equal(payload.target.docId, 's1');
  assert.equal(actor.data.uid, 'p1');
  const status = payload.steps.find(step => step.field === 'status');
  assert.equal(status.before, 'نشط', 'الحالة قبل الاعتماد محفوظة');
  assert.equal(status.after, 'متخرج');
  assert.equal(payload.steps.find(step => step.field === 'isGraduate').before, false);
});

/* اعتماد التخرج يُكتب في سجل الخريج نفسه: من اعتمد ومتى والكتب لحظة الاعتماد.
   الملف أول ما يُنكر، فمن اعتمد يجب أن يجده في الملف لا في السجل وحده. */
test('the graduate record keeps who approved the graduation and when, and the file shows it', () => {
  const source = read('public/js/modules/graduates.js');
  const start = source.indexOf('function approveGraduation');
  const body = source.slice(start, source.indexOf('function ', start + 20));
  assert.ok(body.includes('record.graduationApprovedBy'), 'الاسم يُحفظ في السجل');
  assert.ok(body.includes('record.graduationApprovedAt'), 'التاريخ يُحفظ');
  assert.ok(body.includes('record.graduationBooksAtApproval'), 'الكتب لحظة الاعتماد تُحفظ');
  const profile = source.slice(source.indexOf('function renderProfile'), source.indexOf('function openProfile'));
  assert.ok(profile.includes("row('اعتمد التخرج'"), 'الملف يعرض من اعتمد');
  assert.ok(profile.includes("row('تاريخ الاعتماد'"), 'ويعرض التاريخ');
  assert.ok(profile.includes("row('الكتب المكتملة عند الاعتماد'"), 'ويعرض الكتب');
  const occurrences = source.split("row('اعتمد التخرج'").length - 1;
  assert.equal(occurrences, 2, 'الملف على الشاشة وفي الطبع كلاهما يعرضها');
});
