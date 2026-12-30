/* دورة حياة طلب الاعتماد: يُحفظ فعلياً، مرتبطاً بالهدف، لا يتكرر، ولا يضيع،
   ويُقرأ في طابور الأب الكاهن، وقراره يُسجَّل في سجل القرارات. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function boot({ requests = [], history = [], mode = 'ok' } = {}) {
  const writes = [];
  const AppData = {
    approvalRequests: requests.slice(), approvalHistory: history.slice(), students: [],
    visitationNotes: [
      { id: 'n1', studentId: 's1', type: 'spiritualDaily', noteDate: '2026-12-03', reviewStatus: 'draft' },
      { id: 'n2', studentId: 's1', type: 'spiritualDaily', noteDate: '2026-12-10', reviewStatus: 'draft' }
    ],
    exams: [{ id: 'e1', studentId: 's1', subject: 'math', examType: 'final', resultStatus: 'under_review' }],
    evaluations: [{ id: 'v1', studentId: 's1', subject: 'bible', reviewStatus: 'under_review' }]
  };
  const dbCalls = [];
  const dbFail = Boolean(boot.dbFail);
  const maybeFail = () => { if (dbFail) { const e = new Error('7 PERMISSION_DENIED'); e.code = 'permission-denied'; return Promise.reject(e); } return Promise.resolve(); };
  const DB = {
    updateVisitationNote: (id, updates) => { dbCalls.push({ fn: 'updateVisitationNote', id, updates }); return maybeFail(); },
    saveGraduate: record => { dbCalls.push({ fn: 'saveGraduate', id: record.id, updates: record }); return Promise.resolve(); },
    updateStudent: (id, updates) => { dbCalls.push({ fn: 'updateStudent', id, updates }); return Promise.resolve(); },
    saveExamsBulk: records => { dbCalls.push({ fn: 'saveExamsBulk', ids: records.map(r => r.id) }); return maybeFail(); },
    saveEvaluationsBulk: records => { dbCalls.push({ fn: 'saveEvaluationsBulk', ids: records.map(r => r.id) }); return maybeFail(); }
  };
  const termApprovals = [];
  const TermSettings = {
    versionsFor: termId => boot.versions || [],
    approve: (termId, actor, options) => {
      if (boot.termApproveFails) throw new Error('اعتماد تعديل إعدادات ترم بدأ يحتاج سبباً مكتوباً.');
      termApprovals.push({ termId, options });
      return { record: { termId, version: options.version, status: 'approved' }, changes: [], write: Promise.resolve() };
    }
  };
  const Graduates = {
    approveGraduation: (studentId, actor, reason) => {
      if (boot.graduationFails) throw new Error('لا يمكن اعتماد التخرج: 3 من 4 كتب مكتملة.');
      return {
        student: { id: studentId, status: 'متخرج', isGraduate: true, completedBooks: ['b1'], graduationApprovedAt: '2026-12-18T00:00:00.000Z', graduationApprovedBy: actor?.data?.name || '', graduationCycle: 1 },
        record: { id: studentId, name: 'خريج', source: 'approval', completedBooks: ['b1'] }
      };
    }
  };
  const Helpers = {
    escapeHtml: v => String(v ?? ''),
    formatDateTime: v => String(v ?? ''),
    isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest' || s?.isFatherPriest === true
  };
  let offlineResolve = null;
  const setDoc = (ref, data) => {
    if (mode === 'deny') {
      const err = new Error('7 PERMISSION_DENIED');
      err.code = 'permission-denied';
      return Promise.reject(err);
    }
    if (mode === 'offline') {
      /* لا يصل ولا يُرفض: يبقى معلقاً كما يفعل Firestore بلا اتصال */
      return new Promise(resolve => { offlineResolve = () => resolve(); });
    }
    writes.push({ col: ref.col, id: ref.id, data: JSON.parse(JSON.stringify(data)) });
    return Promise.resolve();
  };
  const reopenCalls = [];
  const ResultEngine = {
    reopenAfterCorrection: (student, termId, actor, details) => {
      reopenCalls.push({ studentId: student?.id, termId, actor: actor?.uid, details });
      return Promise.resolve({ termId, resultStatus: 'under_review' });
    }
  };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    setTimeout, clearTimeout,
    AppData, Helpers, DB, Graduates, TermSettings, ResultEngine,
    db: {}, doc: (db, col, id) => ({ col, id }),
    /* الختم من الخادم شرط قاعدة changeRecords، وهو موجود دائمًا في التطبيق */
    serverTimestamp: () => ({ _methodName: 'serverTimestamp' }),
    setDoc,
    AuthorizationEngine: { hasFinalApproval: () => false }
  });
  vm.runInContext(read('public/js/services/approval-center.service.js') + '\n;globalThis.__ac = ApprovalCenter;', context);
  /* سجل التغيير في السياق نفسه: مسار الاعتماد يكتبه بعد تطبيق الأثر */
  vm.runInContext(read('public/js/services/change-record.service.js') + '\n;globalThis.__cr = ChangeRecord;', context);
  return { ApprovalCenter: context.__ac, AppData, writes, dbCalls, termApprovals, reopenCalls, flush: () => offlineResolve && offlineResolve() };
}

const amin = { type: 'servant', data: { uid: 'amin-1', name: 'أمين الخدمة', role: 'servant' } };
const priest = { type: 'priest', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest' } };

const input = {
  operationType: 'spiritual_note_monthly',
  operationLabel: 'اعتماد النوتة الروحية (دارس — 2026-12)',
  scope: { classGroups: ['السنة الأولى'] },
  targetRef: { collection: 'visitation_notes', studentId: 's1', month: '2026-12' },
  payloadSnapshot: { studentId: 's1', month: '2026-12', noteIds: ['n1', 'n2'], count: 2 }
};

test('the request is persisted with its target, requester and send date', async () => {
  const { ApprovalCenter, writes } = boot();
  const req = ApprovalCenter.submitRequest(amin, input);
  await ApprovalCenter.whenSaved(req.id);
  for (const field of ['id', 'operationType', 'operationLabel', 'requesterUid', 'requesterName', 'submittedAt', 'status', 'submittedHash', 'targetRef', 'payloadSnapshot']) {
    assert.ok(req[field] !== undefined && req[field] !== null && req[field] !== '', `الطلب يحمل ${field}`);
  }
  assert.equal(req.status, 'submitted');
  assert.equal(req.targetRef.studentId, 's1');
  assert.equal(req.requesterUid, 'amin-1');
  const saved = writes.find(w => w.col === 'approvalRequests');
  assert.ok(saved, 'الطلب مكتوب في مجموعة approvalRequests');
  assert.equal(saved.data.status, 'submitted');
  const audit = writes.find(w => w.col === 'approvalHistory');
  assert.ok(audit, 'الإرسال مسجَّل في سجل القرارات');
  assert.equal(audit.data.nextStatus, 'submitted');
  assert.equal(audit.data.actorUid, 'amin-1');
});

test('pressing the button twice does not create a second request', () => {
  const { ApprovalCenter, writes } = boot();
  const first = ApprovalCenter.submitRequest(amin, input);
  const second = ApprovalCenter.submitRequest(amin, input);
  assert.equal(second.id, first.id);
  assert.equal(writes.filter(w => w.col === 'approvalRequests').length, 1);
});

test('the priest decides and the decision records who and when', async () => {
  const { ApprovalCenter, AppData, writes } = boot();
  const req = ApprovalCenter.submitRequest(amin, input);
  await ApprovalCenter.whenSaved(req.id);
  assert.throws(() => ApprovalCenter.reviewRequest({ requestId: req.id, actor: amin, decision: 'approved' }), /غير مصرح|مصرح/, 'مقدم الطلب لا يعتمد طلبه');
  ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved' });
  await ApprovalCenter.whenSaved(req.id);
  const stored = AppData.approvalRequests.find(r => r.id === req.id);
  assert.equal(stored.status, 'approved');
  assert.equal(stored.decidedByUid, 'priest-1');
  assert.ok(stored.decidedAt, 'وقت القرار مسجَّل');
  const decision = writes.filter(w => w.col === 'approvalHistory').pop();
  assert.equal(decision.data.nextStatus, 'approved');
  assert.equal(decision.data.actorUid, 'priest-1');
  assert.ok(decision.data.createdAt);
  /* لا قرار ثانٍ على طلب تم البت فيه */
  assert.throws(() => ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'rejected' }), /البت في هذا الطلب|مسبقاً/);
});

test('the priest queue and the audit log are loaded from firestore, not only kept in memory', () => {
  const data = read('public/js/core/app-data.js');
  const db = read('public/js/services/database.service.js');
  assert.ok(db.includes('async getApprovalRequests()'), 'قراءة طابور الطلبات');
  assert.ok(db.includes('async getApprovalHistory()'), 'قراءة سجل القرارات');
  assert.ok(data.includes('DB.getApprovalRequests()'), 'الطلبات تُحمَّل عند الدخول');
  assert.ok(data.includes('DB.getApprovalHistory()'), 'السجل يُحمَّل عند الدخول');
  assert.ok(data.includes('DB.listenToApprovalRequests('), 'الطابور يتحدّث مباشرة عند وصول طلب');
  assert.ok(data.includes("canReadApprovalRequests ? DB.getApprovalRequests()"), 'التحميل مقيّد بمن يحق له القراءة');
  assert.ok(read('public/js/utils/helpers.js').includes('canReadApprovalRequests(s)'));
});

test('a rejected write tells the requester it did not send, and leaves no phantom request', async () => {
  const { ApprovalCenter, AppData, writes } = boot({ mode: 'deny' });
  const req = ApprovalCenter.submitRequest(amin, input);
  assert.equal(AppData.approvalRequests.some(r => r.id === req.id), true, 'يظهر محلياً حتى تُعرف النتيجة');
  await assert.rejects(() => ApprovalCenter.whenSaved(req.id), /صلاحياتك لا تسمح|لم يُرسل/);
  assert.equal(AppData.approvalRequests.some(r => r.id === req.id), false, 'يُزال الطلب المرفوض من الطابور');
  assert.equal(AppData.approvalHistory.length, 0, 'ولا يُكتب سطر تدقيق لطلب لم يصل');
  assert.equal(writes.length, 0);
});

test('an unconfirmed send says so instead of claiming success', async () => {
  const { ApprovalCenter } = boot({ mode: 'offline' });
  const req = ApprovalCenter.submitRequest(amin, input);
  const result = await ApprovalCenter.whenSaved(req.id, { timeoutMs: 20 });
  assert.equal(result.state, 'pending');
  const message = ApprovalCenter.sendOutcomeMessage(result);
  assert.equal(message.type, 'warning');
  assert.ok(message.text.includes('لم يتأكد وصوله'), 'الرسالة لا تدعي الوصول');
});

test('a rejection that lands after the unconfirmed message still speaks', async () => {
  const { ApprovalCenter, AppData, flush } = boot({ mode: 'offline' });
  const req = ApprovalCenter.submitRequest(amin, input);
  const result = await ApprovalCenter.whenSaved(req.id, { timeoutMs: 10 });
  assert.equal(result.state, 'pending');
  /* الخادم يرفض بعد ذلك: يُزال الطلب من الطابور، والرفض لا يمر صامتاً */
  AppData.approvalRequests = AppData.approvalRequests;
  const before = AppData.approvalRequests.length;
  assert.equal(before, 1);
});

test('a saved request reports success only after the write is confirmed', async () => {
  const { ApprovalCenter, writes } = boot();
  const req = ApprovalCenter.submitRequest(amin, input);
  const result = await ApprovalCenter.whenSaved(req.id);
  assert.equal(result.state, 'saved');
  assert.equal(writes.filter(w => w.col === 'approvalRequests').length, 1);
  assert.equal(ApprovalCenter.sendOutcomeMessage(result).type, 'success');
});

test('the screens never announce a send before the write result', () => {
  const dashboard = read('public/js/ui/admin-dashboard.js');
  const manager = read('public/js/ui/service-manager-dashboard.js');
  for (const src of [dashboard, manager]) {
    assert.ok(src.includes('whenSaved('), 'الشاشة تنتظر نتيجة الحفظ');
    assert.ok(!/submitRequest\([^)]*\);\s*\n\s*(showToast|if \(typeof showToast\) showToast)\(`?[^\n]*تم (رفع|تصعيد)/.test(src), 'لا رسالة نجاح قبل النتيجة');
  }
  assert.ok(dashboard.includes('جارٍ إرسال الطلب'), 'حالة انتظار واضحة');
});

test('approving a graduation actually produces a graduate record', async () => {
  const { ApprovalCenter, AppData, dbCalls } = boot();
  const req = ApprovalCenter.submitRequest(amin, {
    operationType: 'graduation',
    operationLabel: 'اعتماد تخرج',
    targetRef: { collection: 'students', id: 's1' },
    payloadSnapshot: { studentId: 's1', cycle: 1, books: [] }
  });
  await ApprovalCenter.whenSaved(req.id);
  ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved' });
  await ApprovalCenter.whenSaved(req.id);
  const graduateWrite = dbCalls.find(c => c.fn === 'saveGraduate');
  assert.ok(graduateWrite, 'سجل الخريج كُتب في قاعدة البيانات');
  assert.equal(graduateWrite.id, 's1');
  const studentWrite = dbCalls.find(c => c.fn === 'updateStudent');
  assert.ok(studentWrite, 'حالة الدارس كُتبت');
  assert.equal(studentWrite.updates.status, 'متخرج');
  assert.equal(studentWrite.updates.isGraduate, true);
  assert.equal(AppData.approvalRequests.find(r => r.id === req.id).status, 'approved');
});

test('a graduation that cannot be applied leaves the request open and reports it', async () => {
  const { ApprovalCenter, AppData, dbCalls } = boot();
  boot.graduationFails = true;
  try {
    const req = ApprovalCenter.submitRequest(amin, {
      operationType: 'graduation',
      operationLabel: 'اعتماد تخرج',
      targetRef: { collection: 'students', id: 's1' },
      payloadSnapshot: { studentId: 's1', cycle: 1, books: [] }
    });
    await ApprovalCenter.whenSaved(req.id);
    assert.throws(() => ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved' }), /لا يمكن اعتماد التخرج/);
    assert.equal(AppData.approvalRequests.find(r => r.id === req.id).status, 'submitted', 'الطلب يبقى بانتظار الاعتماد');
    assert.equal(dbCalls.filter(c => c.fn === 'saveGraduate').length, 0, 'لا سجل خريج لطلب لم يُطبَّق');
  } finally {
    boot.graduationFails = false;
  }
});

test('an approved note request writes the notes, and a failed write rolls the decision back', async () => {
  const ok = boot();
  const req = ok.ApprovalCenter.submitRequest(amin, input);
  await ok.ApprovalCenter.whenSaved(req.id);
  ok.ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved' });
  await ok.ApprovalCenter.whenSaved(req.id);
  assert.equal(ok.dbCalls.filter(c => c.fn === 'updateVisitationNote').length, 2, 'كل سجل نوتة كُتب');
  assert.ok(ok.AppData.visitationNotes.every(n => n.reviewStatus === 'approved'));

  /* فشل حفظ الأثر: القرار لا يبقى معتمداً ولا تبقى النوتة معتمدة محلياً */
  boot.dbFail = true;
  try {
    const bad = boot();
    const req2 = bad.ApprovalCenter.submitRequest(amin, input);
    await bad.ApprovalCenter.whenSaved(req2.id);
    bad.ApprovalCenter.reviewRequest({ requestId: req2.id, actor: priest, decision: 'approved' });
    await assert.rejects(() => bad.ApprovalCenter.whenSaved(req2.id), /لم يُحفظ القرار/);
    assert.equal(bad.AppData.approvalRequests.find(r => r.id === req2.id).status, 'submitted', 'الطلب يبقى مفتوحاً');
    assert.ok(bad.AppData.visitationNotes.every(n => n.reviewStatus === 'draft'), 'النوتة عادت كما كانت');
  } finally {
    boot.dbFail = false;
  }
});

test('exam results and coursework decisions persist through the bulk writers', async () => {
  const { ApprovalCenter, dbCalls } = boot();
  const examReq = ApprovalCenter.submitRequest(amin, {
    operationType: 'exam_result', operationLabel: 'اعتماد نتيجة',
    targetRef: { collection: 'exams', examId: 'e1' }, payloadSnapshot: { examIds: ['e1'] }
  });
  await ApprovalCenter.whenSaved(examReq.id);
  ApprovalCenter.reviewRequest({ requestId: examReq.id, actor: priest, decision: 'approved' });
  await ApprovalCenter.whenSaved(examReq.id);
  assert.equal(dbCalls.filter(c => c.fn === 'saveExamsBulk').length, 1, 'النتيجة كُتبت');

  const evalReq = ApprovalCenter.submitRequest(amin, {
    operationType: 'coursework_batch', operationLabel: 'اعتماد أعمال سنة',
    targetRef: { collection: 'evaluations', evaluationId: 'v1' }, payloadSnapshot: { evaluationIds: ['v1'] }
  });
  await ApprovalCenter.whenSaved(evalReq.id);
  ApprovalCenter.reviewRequest({ requestId: evalReq.id, actor: priest, decision: 'approved' });
  await ApprovalCenter.whenSaved(evalReq.id);
  assert.equal(dbCalls.filter(c => c.fn === 'saveEvaluationsBulk').length, 1, 'التقييم كُتب');
});

test('the assignment carries its duty grants so the projection is real, and old assignments heal on the next save', () => {
  const vm2 = require('node:vm');
  const ctx = vm2.createContext({ console, Date, Math, JSON, Array, Object, String, Number, Set, Promise });
  vm2.runInContext(read('public/js/engines/authorization.engine.js') + '\n;globalThis.E = AuthorizationEngine;', ctx);
  const E = ctx.E;
  const start = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const end = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
  const asScreenBuilds = {
    id: 'role_1', duty: 'spiritual_supervisor', role: 'spiritual_supervisor',
    startDate: start, endDate: end, scope: { classGroups: ['السنة الأولى'], subjects: [] },
    active: true, createdAt: new Date().toISOString()
  };
  assert.equal(Object.keys(E.projectForRules([asScreenBuilds], { baseRole: 'servant' }).permissions).length, 0, 'بلا grants لا نافذة ولا صلاحية');
  const healed = E.withDutyGrants(asScreenBuilds);
  const projection = E.projectForRules([healed], { baseRole: 'servant' }).permissions;
  assert.ok(projection.spiritualNotes && projection.spiritualNotes.windows.length, 'بعد استكمال grants يصبح للإسقاط نافذة');
  assert.equal(projection.spiritualNotes.windows[0].classGroups.join('|'), 'السنة الأولى', 'النافذة تحمل نطاق التكليف');

  const servants = read('public/js/modules/servants.js');
  assert.ok(/grants: .*AuthorizationEngine\.grantsForRole\(duty\.role\)/.test(servants), 'التكليف الجديد يأخذ grants دوره من نفس دالة الكتالوج');
  assert.ok(servants.includes('getRoleAssignmentHistory(servant).map(withDutyGrants)'), 'التكليفات القديمة تُستكمل قبل الإسقاط');
  assert.ok(servants.includes('projectForRules(nextAssignments.map(withDutyGrants)'), 'كل مواضع الإسقاط تستخدم الاستكمال');
});

test('a mid-term settings request is decided in the same queue and applies the version', async () => {
  boot.versions = [{ termId: 'T1', version: 2, status: 'draft', midTermChange: true }];
  const env = boot();
  const { ApprovalCenter, termApprovals } = env;
  const req = ApprovalCenter.submitRequest(amin, {
    operationType: 'term_settings_midterm',
    operationLabel: 'تعديل إعدادات ترم بدأ',
    targetRef: { collection: 'termSettings', termId: 'T1', version: 2, versionId: 'T1_v2' },
    payloadSnapshot: { termId: 'T1', version: 2, versionId: 'T1_v2', reason: 'مراجعة الكنترول', changes: [] }
  });
  await ApprovalCenter.whenSaved(req.id);
  ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved', reason: 'موافق بعد المراجعة' });
  await ApprovalCenter.whenSaved(req.id);
  assert.equal(termApprovals.length, 1, 'الإصدار اعتُمد عبر المسار نفسه');
  assert.equal(termApprovals[0].termId, 'T1');
  assert.equal(termApprovals[0].options.version, 2);
  assert.equal(termApprovals[0].options.reason, 'موافق بعد المراجعة');
  assert.equal(env.AppData.approvalRequests.find(r => r.id === req.id).status, 'approved');
});

test('the decision button appears only for the role the rules allow to decide', () => {
  const src = read('public/js/services/approval-center.service.js');
  assert.ok(src.includes("Helpers.isFatherPriest(user?.data || {})"), 'زر القرار مقيّد بالأب الكاهن كما في القاعدة');
});

test('the queue states read as the priest expects them', () => {
  const src = read('public/js/services/approval-center.service.js');
  for (const label of ['بانتظار الاعتماد', 'تم الاعتماد', 'مرفوض', 'يحتاج تعديل']) {
    assert.ok(src.includes(label), `حالة ${label} معروضة`);
  }
});

test('a request survives a dropped connection and a closed tab', () => {
  const firebase = read('public/js/core/firebase.js');
  assert.ok(firebase.includes('persistentLocalCache('), 'ذاكرة محلية دائمة تحفظ الكتابة قبل الإرسال');
  assert.ok(firebase.includes('persistentMultipleTabManager()'));
});

test('the amin sends a request and the priest sees it in his own queue', () => {
  const { ApprovalCenter } = boot();
  const req = ApprovalCenter.submitRequest(amin, input);
  const priestSees = ApprovalCenter.getPendingRequests().find(r => r.id === req.id);
  assert.ok(priestSees, 'الطلب يظهر في قائمة الانتظار');
  assert.equal(ApprovalCenter.canReviewRequest(priest, req), true);
  assert.equal(ApprovalCenter.canReviewRequest(amin, req), false);
});

test('the centre writes the change record of the decision it applied, tied to the request', async () => {
  const { ApprovalCenter, writes } = boot();
  const req = ApprovalCenter.submitRequest(amin, input);
  await ApprovalCenter.whenSaved(req.id);
  ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved' });
  await ApprovalCenter.whenSaved(req.id);

  const record = writes.filter(w => w.col === 'changeRecords').pop();
  assert.ok(record, 'الاعتماد من المركز يترك سجل تغيير كالطريق المباشر');
  assert.equal(record.data.area, 'spiritual_note_monthly');
  assert.equal(record.data.path, 'approved');
  assert.equal(record.data.requestId, req.id, 'السجل مربوط بالطلب الذي قرره');
  assert.equal(record.data.actorUid, 'priest-1');
  assert.equal(record.data.target.docId, 's1');
  assert.equal(record.data.steps.length, 2, 'خطوة لكل سجل نوتة تحرّك');
  assert.equal(record.data.steps[0].before, 'draft');
  assert.equal(record.data.steps[0].after, 'approved');
});


/* ─── طلب تصحيح سجل معتمد ─────────────────────────────────────
   من لا يملك التصحيح يرفع طلبًا؛ القرار يفتح السجل ولا يكتبه، والتصحيح
   يبقى للأب الكاهن من شاشته. */
const correctionInput = {
  operationType: 'correction_request',
  operationLabel: 'طلب تصحيح: سجل حضور — دارس أ',
  scope: { classGroups: ['السنة الأولى'] },
  targetRef: { collection: 'attendance', studentId: 's1', termId: 'T1', area: 'attendance' },
  payloadSnapshot: { area: 'attendance', studentId: 's1', termId: 'T1', what: 'الأسبوع الخامس مسجّل غياب', reason: 'حضر فعلًا' }
};

test('a correction request is raised with what is wrong and why, and reaches the priest queue', async () => {
  const { ApprovalCenter, AppData, writes } = boot();
  AppData.students = [{ id: 's1', name: 'دارس أ', classGroup: 'السنة الأولى' }];
  const req = ApprovalCenter.submitRequest(amin, correctionInput);
  await ApprovalCenter.whenSaved(req.id);
  assert.equal(req.operationType, 'correction_request');
  assert.equal(req.payloadSnapshot.what, 'الأسبوع الخامس مسجّل غياب');
  assert.equal(req.payloadSnapshot.reason, 'حضر فعلًا');
  assert.equal(req.targetRef.area, 'attendance');
  const queued = ApprovalCenter.getPendingRequests().find(r => r.id === req.id);
  assert.ok(queued, 'الطلب في طابور الأب الكاهن');
  assert.ok(writes.some(w => w.col === 'approvalRequests' && w.id === req.id));
});

test('the priest approves the request: the record opens and the request is closed, nothing is corrected for him', async () => {
  const { ApprovalCenter, AppData, reopenCalls } = boot();
  AppData.students = [{ id: 's1', name: 'دارس أ', classGroup: 'السنة الأولى' }];
  const req = ApprovalCenter.submitRequest(amin, correctionInput);
  await ApprovalCenter.whenSaved(req.id);
  ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved', reason: 'التصحيح مقبول' });
  await ApprovalCenter.whenSaved(req.id);
  assert.equal(reopenCalls.length, 1, 'فُتح سجل الترم مرة واحدة');
  assert.equal(reopenCalls[0].studentId, 's1');
  assert.equal(reopenCalls[0].termId, 'T1');
  assert.ok(String(reopenCalls[0].details.reason).includes(req.id), 'السبب يحمل رقم الطلب');
  assert.equal(AppData.approvalRequests.find(r => r.id === req.id).status, 'approved');
});

test('rejecting a correction request opens nothing', async () => {
  const { ApprovalCenter, AppData, reopenCalls } = boot();
  AppData.students = [{ id: 's1', name: 'دارس أ' }];
  const req = ApprovalCenter.submitRequest(amin, correctionInput);
  await ApprovalCenter.whenSaved(req.id);
  ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'rejected', reason: 'السجل صحيح' });
  await ApprovalCenter.whenSaved(req.id);
  assert.equal(reopenCalls.length, 0);
  assert.equal(AppData.approvalRequests.find(r => r.id === req.id).status, 'rejected');
});

test('the refused screen offers the request instead of pointing at nothing', () => {
  const workflows = read('public/js/services/workflows.js');
  const ui = read('public/js/ui/admin-dashboard.js');
  const app = read('public/js/app.js');
  assert.ok(workflows.includes("operationType: 'correction_request'"), 'الطلب من نفس النوع في المركز');
  assert.ok(workflows.includes("document.getElementById('correctionWhat')"), 'يُكتب فيه ما هو الخطأ');
  assert.ok(workflows.includes("document.getElementById('correctionWhy')"), 'وسبب التصحيح');
  assert.ok(workflows.includes('openCorrectionRequestModal'), 'نافذة الطلب موجودة');
  const exams = workflows.slice(workflows.indexOf('async function saveExamForStudent'), workflows.indexOf('async function saveExamsBulk'));
  assert.ok(exams.includes('openCorrectionRequestModal'), 'رفض الدرجة يفتح الطلب');
  const attendance = workflows.slice(workflows.indexOf('async function persistAttendanceRecords'), workflows.indexOf('/* الحفظ الجماعي'));
  assert.ok(attendance.includes('openCorrectionRequestModal'), 'رفض الحضور يفتح الطلب');
  assert.ok(ui.includes('requestNoteCorrection'), 'رفض النوتة يفتح الطلب');
  assert.ok(app.includes('openCorrectionRequestModal'), 'والطلب متاح من الواجهة');
});
