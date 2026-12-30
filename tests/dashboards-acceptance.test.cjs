const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function createHarness() {
  const context = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Error,
    localStorage: (() => {
      const store = new Map();
      return {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: k => store.delete(k)
      };
    })(),
    AppData: {
      students: [
        { id: 'S1', uid: 'uid_s1', name: 'مارك جرجس', batchYear: '2026', classGroup: '2026', studyBook: 'الكتاب الأول', archived: false },
        { id: 'S2', uid: 'uid_s2', name: 'مينا سمير', batchYear: '2025', classGroup: '2025', studyBook: 'الكتاب الثاني', archived: false }
      ],
      servants: [
        { id: 'V1', uid: 'uid_v1', name: 'أ/ بطرس', classGroups: ['2026'], role: 'servant', archived: false }
      ],
      priests: [{ id: 'P1', uid: 'uid_p1', name: 'أبونا يوحنا', role: 'priest', archived: false }],
      admins: [{ id: 'M1', uid: 'uid_m1', name: 'أ/ بولس', role: 'service_manager', archived: false }],
      exams: [
        { id: 'E1', studentId: 'S1', studyBook: 'الكتاب الأول', score: 92, maxScore: 100, resultStatus: 'approved', status: 'معتمدة' },
        { id: 'E2', studentId: 'S1', studyBook: 'الكتاب الثاني', score: 80, maxScore: 100, resultStatus: 'pending_approval', status: 'تحت الاعتماد' },
        { id: 'E3', studentId: 'S2', studyBook: 'الكتاب الثاني', score: 75, maxScore: 100, resultStatus: 'approved', status: 'معتمدة' }
      ],
      evaluations: [],
      attendance: [],
      visitationNotes: [],
      subjects: [{ value: 'dogma', label: 'عقيدة', name: 'عقيدة', studyBook: 'الكتاب الأول' }],
      settings: { currentTerm: 'الترم الأول', totalWeeks: 15, examSchedule: [] },
      backupDelegations: [],
      authorizationRequests: [],
      sensitiveAuditLogs: [],
      announcements: [],
      notifications: [],
      tasks: [],
      taskRecipients: [],
      approvalRequests: [],
      approvalHistory: [],
      getStaffDirectory() {
        return [...this.servants, ...this.admins, ...this.priests];
      }
    },
    Helpers: {
      escapeHtml: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
      /* نفس عقد Helpers.fraction في التطبيق: كسر «س / ص» كوحدة واحدة لا تُكسر */
      fraction: (value, total, options = {}) => {
        const one = v => (v === null || v === undefined || Number.isNaN(Number(v))) ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 });
        const head = options.strong ? `<strong>${one(value)}</strong>` : one(value);
        return `<span class="fraction" dir="ltr" style="white-space:nowrap;unicode-bidi:isolate;display:inline-block">${head} / ${one(total)}</span>`;
      },
      formatDate: d => String(d || '—'),
      formatDateTime: d => String(d || '—'),
      getSubjectLabel: s => String(s || ''),
      getSubjects: () => [{ value: 'dogma', label: 'عقيدة', icon: '✝️' }],
      getWeekWithDate: w => ({ week: w, date: '—', dateShort: '—' }),
      /* نفس عقد التطبيق: دفعتان لكل دارس — القيد ثابت والدراسة من يدرس معه الآن */
      studyBatch: s => String(s?.studyBatchYear || s?.batchYear || s?.classGroup || ''),
      enrolmentBatch: s => String(s?.originalBatchYear || s?.batchYear || s?.classGroup || ''),
      studentStatusBadge: s => String(s || ''),
      getServantClassGroups: d => Array.isArray(d?.classGroups) ? d.classGroups : [],
      isDeveloper: u => u?.role === 'developer' || u?.role === 'dev',
      isFatherPriest: d => d?.role === 'priest',
      isServiceManager: d => d?.role === 'service_manager',
      canManageSystem: d => ['priest', 'service_manager'].includes(d?.role),
      canPrintReports: () => true,
      canManageServants: d => ['priest', 'service_manager'].includes(d?.role),
      canManageRoleAssignments: d => ['priest', 'service_manager'].includes(d?.role),
      canRecordServantAttendance: d => ['priest', 'service_manager'].includes(d?.role),
      hasMatrixPermission: () => false
    },
    AttendanceEngine: {
      currentTermKey: () => 'term1',
      policy: () => ({ eligibilityPercent: 75 }),
      record: () => null,
      lectureScore: () => ({ delayMinutes: 0, attendanceScore: 0, attendanceMax: 15, questionsScore: 0, questionsMax: 35, lectureTotal: 0 }),
      statusLabel: () => 'حاضر',
      calculate: () => ({ held: 10, present: 9, absent: 1, late: 0, partial: 0, excused: 0, interruptedAbsences: 1, consecutive: 0, remainingInterrupted: 3, percentage: 90, eligible: 'مؤهل', warning: '' })
    },
    GRADING_SYSTEM: {
      calculateSubjectGrade: () => ({ total: 85, attendanceScore: 18, evalScore: 25, examScore: 42, weights: { attendance: 20, evaluations: 30, exam: 50 } }),
      getGradeLetter: () => ({ label: 'جيد جداً', color: '#2e7d32' })
    },
    CourseworkEngine: {
      total: () => ({ core: 80, bonus: 10, deductions: 0, total: 90 }),
      types: () => [],
      bonusItems: () => []
    },
    AuthorizationEngine: {
      hasFinalApproval: () => false,
      isDelegationActive: () => false
    },
    State: {
      currentPage: 'dashboard',
      currentUser: null,
      activeTab: {},
      getTab() { return this.activeTab[this.currentPage] || null; },
      setTab(t) { this.activeTab[this.currentPage] = t; },
      getDashTab(k, f) { return this.activeTab[`${this.currentPage}__${k}`] ?? f; },
      setDashTab(k, v) { this.activeTab[`${this.currentPage}__${k}`] = v; }
    },
    filterStudentsByServantClasses: (students, servant) => {
      const classes = Array.isArray(servant?.classGroups) ? servant.classGroups : [];
      return students.filter(s => classes.includes(s.classGroup));
    },
    /* نفس عقد مؤشرات الرئيسية في public/js/utils/helpers.js */
    indicatorCard: (item = {}) => {
      const cls = item.onClick ? 'stat-card clickable-stat' : 'stat-card';
      const onClick = item.onClick ? ` onclick="${item.onClick}"` : '';
      return `<div class="${cls}"${onClick}>${item.icon ? `<div class="icon">${item.icon}</div>` : ''}<div class="num">${item.num}</div><div class="lbl">${item.lbl}</div></div>`;
    },
    indicatorActionsCard: (title, actions = []) => `<div class="stat-card"><div class="lbl">${title}</div><div class="table-actions">${actions.map(action => `<button class="btn btn-sm">${action.label}</button>`).join('')}</div></div>`,
    moreIndicators: (cards = []) => {
      const list = (cards || []).filter(Boolean);
      return list.length ? `<div class="section-header">مؤشرات أخرى</div><div class="stats-grid">${list.join('')}</div>` : '';
    },
    renderNestedTabs: (tabs, activeKey) => `<div class="tabs">${tabs.map(t => `<button class="${t.key === activeKey ? 'active' : ''}">${t.label}</button>`).join('')}</div>`,
    renderAdminGroupBody: () => '<div class="admin-group-body"></div>',
    renderTermPerformanceOverview: () => '<div class="term-perf"></div>',
    renderReportsCenter: () => '<div class="reports-center"></div>',
    renderStudentTermPerformance: () => '<div class="student-term-perf"></div>',
    RESULT_STATUSES: { approved: 'معتمدة', pending_approval: 'تحت الاعتماد', under_review: 'تحت المراجعة' }
  });

  /* نفس ترتيب التحميل في التطبيق (public/js/loader.js): المحرّكات قبل لوحات التحكم.
     studentExamRow يقرأ RankingEngine.gradeLabel، فبدون هذا الملف يفشل الرندر هنا
     بينما التطبيق نفسه يحمّله قبل اللوحات. */
  const files = [
    'public/js/engines/ranking.engine.js',
    'public/js/ui/app-shell.js',
    'public/js/ui/components.js',
    'public/js/services/notification-task-center.service.js',
    'public/js/services/approval-center.service.js',
    'public/js/ui/student-dashboard.js',
    'public/js/ui/priest-dashboard.js',
    'public/js/ui/service-manager-dashboard.js'
  ];
  for (const f of files) {
    vm.runInContext(read(f), context);
  }
  vm.runInContext(`
    globalThis.AppShell = AppShell;
    globalThis.NotificationTaskCenter = NotificationTaskCenter;
    globalThis.ApprovalCenter = ApprovalCenter;
    globalThis.renderStudentDashboard = renderStudentDashboard;
    globalThis.renderStudentGradesFull = renderStudentGradesFull;
    globalThis.renderStudentExams = renderStudentExams;
    globalThis.renderPriestDashboard = renderPriestDashboard;
    globalThis.renderServiceManagerDashboard = renderServiceManagerDashboard;
    globalThis.assignCaseTaskForStudent = assignCaseTaskForStudent;
    globalThis.escalateCaseToPriest = escalateCaseToPriest;
  `, context);
  return context;
}

test('Acceptance: Student dashboard renders 6 core views and hides unapproved exam results', () => {
  const ctx = createHarness();
  const studentUser = { type: 'student', role: 'student', data: ctx.AppData.students[0] };
  ctx.State.currentUser = studentUser;
  const overviewHtml = ctx.renderStudentDashboard();
  assert.match(overviewHtml, /الرئيسية/);
  /* الرئيسية تعرض المؤشرات الستة التي يطلبها صاحب الخدمة، والباقي في صف ثانٍ */
  assert.match(overviewHtml, /نسبة الحضور/);
  assert.match(overviewHtml, /أعمال السنة/);
  assert.match(overviewHtml, /النوتة الروحية هذا الشهر/);
  assert.match(overviewHtml, /الأهلية للامتحان/);
  assert.match(overviewHtml, /مهام مطلوبة منك/);
  assert.match(overviewHtml, /جدول الامتحانات/);
  assert.match(overviewHtml, /مؤشرات أخرى/);
  assert.match(overviewHtml, /نتائج امتحانات معتمدة/);
  assert.match(overviewHtml, /تقرير أدائي/);

  const examsHtml = ctx.renderStudentExams(studentUser.data);
  assert.match(examsHtml, /الكتاب الأول/);
  assert.doesNotMatch(examsHtml, /تحت الاعتماد/);
});

test('Acceptance: Scoped quick search isolates student and servant data', () => {
  const ctx = createHarness();
  const studentUser = { type: 'student', role: 'student', data: ctx.AppData.students[0] };
  const studentResults = ctx.AppShell.buildScopedSearchResults(studentUser, 'مينا');
  assert.equal(studentResults.length, 0, 'Student must not see other students in search');

  const servantUser = { type: 'servant', role: 'servant', data: ctx.AppData.servants[0] };
  const inScope = ctx.AppShell.buildScopedSearchResults(servantUser, 'مارك');
  const outScope = ctx.AppShell.buildScopedSearchResults(servantUser, 'مينا');
  assert.equal(inScope.length, 1);
  assert.equal(outScope.length, 0, 'Servant must not see students outside assigned classGroups');
});

test('Acceptance: Tab restoration validates permissions before restoring', () => {
  const ctx = createHarness();
  const studentUser = { type: 'student', role: 'student', data: ctx.AppData.students[0] };
  assert.equal(ctx.AppShell.canAccessTab(studentUser, 'developer_panel'), false);
  assert.equal(ctx.AppShell.canAccessTab(studentUser, 'approvals'), false);
  assert.equal(ctx.AppShell.canAccessTab(studentUser, 'attendance'), true);

  const priestUser = { type: 'admin', role: 'priest', data: ctx.AppData.priests[0] };
  assert.equal(ctx.AppShell.canAccessTab(priestUser, 'approvals'), true);
  assert.equal(ctx.AppShell.canAccessTab(priestUser, 'developer_panel'), false);
});

test('Acceptance: Priest and Service Manager dashboards render distinct role-specific views', () => {
  const ctx = createHarness();
  ctx.AppData.graduates = [{ id: 'G1', name: 'خريج 1' }];
  ctx.AppData.activeSessions = [];
  ctx.State.currentUser = { type: 'admin', role: 'priest', data: ctx.AppData.priests[0] };
  const priestHtml = ctx.renderPriestDashboard();
  /* V5.0: الصفحة الرئيسية للأب لوحة قرارات، عنوانها «لوحة الأب الكاهن» كما في
     التصور المعتمد (٢٧ ديسمبر ٢٠٢٦)، والقرارات تُقرأ قبل شريط الأرقام. */
  assert.match(priestHtml, /لوحة الأب الكاهن/);
  assert.match(priestHtml, /ما ينتظر قرارك/);
  assert.ok(priestHtml.indexOf('ما ينتظر قرارك') < priestHtml.indexOf('class="stats"'), 'القرارات قبل الأرقام');

  ctx.State.currentUser = { type: 'admin', role: 'service_manager', data: ctx.AppData.admins[0] };
  const mgrHtml = ctx.renderServiceManagerDashboard();
  assert.match(mgrHtml, /لوحة أمين خدمة إعداد خدام/);
  assert.match(mgrHtml, /مركز الحالات والمهام/);
});

test('Acceptance: Notification & Task Center isolates announcements and prevents task completion on read', () => {
  const ctx = createHarness();
  const student = { type: 'student', role: 'student', data: ctx.AppData.students[0] };
  const servant = { type: 'servant', role: 'servant', data: ctx.AppData.servants[0] };
  const manager = { type: 'admin', role: 'service_manager', data: ctx.AppData.admins[0] };

  assert.throws(() => ctx.NotificationTaskCenter.createAnnouncementDraft(student, { title: 'x', body: 'y' }));
  assert.equal(ctx.NotificationTaskCenter.canCreateMessage(servant, { classGroups: ['2025'] }), false);
  assert.equal(ctx.NotificationTaskCenter.canCreateMessage(servant, { classGroups: ['2026'] }), true);

  const preview = ctx.NotificationTaskCenter.previewAudience({ audienceType: 'batch', batchYears: ['2026'] });
  assert.equal(preview.count, 1);
  assert.deepEqual(Array.from(preview.uids), ['uid_s1']);

  const draft = ctx.NotificationTaskCenter.createAnnouncementDraft(manager, {
    title: 'تنبيه دفعة 2026',
    body: 'موعد المحاضرة',
    audienceType: 'batch',
    audienceScope: { audienceType: 'batch', batchYears: ['2026'] }
  });
  ctx.NotificationTaskCenter.publishAnnouncement(manager, draft.id);
  assert.equal(ctx.NotificationTaskCenter.isAnnouncementVisibleToUser(draft, student), true);
  assert.equal(ctx.NotificationTaskCenter.isAnnouncementVisibleToUser(draft, { type: 'student', role: 'student', data: ctx.AppData.students[1] }), false);

  const { task, recipients } = ctx.NotificationTaskCenter.createTask(manager, {
    title: 'تسليم النوتة',
    requiredActionType: 'spiritual_note',
    targetUids: ['uid_s1'],
    publishNow: true
  });
  const notif = ctx.AppData.notifications.find(n => n.sourceId === task.id);
  ctx.NotificationTaskCenter.markNotificationRead(notif.id, 'uid_s1');
  assert.equal(recipients[0].status, 'in_progress', 'Reading notification must NOT complete the task');

  assert.throws(() => ctx.NotificationTaskCenter.completeTaskByAction(task.id, 'uid_s1', null));
  ctx.NotificationTaskCenter.completeTaskByAction(task.id, 'uid_s1', { actionType: 'spiritual_note', refId: 'note_1' });
  assert.equal(recipients[0].status, 'completed');
  assert.equal(task.status, 'completed');
});

test('Acceptance: Approval Center enforces authority, reason on reject/return, no double approval, and tamper detection', () => {
  const ctx = createHarness();
  const manager = { type: 'admin', role: 'service_manager', data: ctx.AppData.admins[0] };
  const priest = { type: 'admin', role: 'priest', data: ctx.AppData.priests[0] };

  const payload = { examId: 'E2', score: 80 };
  const req = ctx.ApprovalCenter.submitRequest(manager, {
    operationType: 'exam_result',
    operationLabel: 'اعتماد نتيجة الكتاب الثاني',
    payloadSnapshot: payload
  });

  // مقدم الطلب لا يعتمد طلبه، ولا يعتمد أمين الخدمة بدون تفويض
  assert.throws(() => ctx.ApprovalCenter.reviewRequest({ requestId: req.id, actor: manager, decision: 'approved' }));
  // الرفض بدون سبب مرفوض
  assert.throws(() => ctx.ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'rejected', reason: '' }));
  // تغيير البيانات بعد الإرسال يمنع الاعتماد المباشر
  assert.throws(() => ctx.ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved', currentDataSnapshot: { examId: 'E2', score: 99 } }));

  // الاعتماد السليم مع تطابق البيانات
  const res = ctx.ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved', currentDataSnapshot: payload });
  assert.equal(res.request.status, 'approved');
  // منع الاعتماد المكرر
  assert.throws(() => ctx.ApprovalCenter.reviewRequest({ requestId: req.id, actor: priest, decision: 'approved' }));
});

test('Acceptance: RTL and responsive card rules are present in index.html and style.css', () => {
  const html = read('public/index.html');
  const css = read('public/style.css');
  assert.match(html, /<html[^>]+lang="ar"[^>]+dir="rtl"/);
  assert.match(css, /\.table-responsive-cards/);
  assert.match(css, /@media \(max-width: 768px\)/);
});

test('Acceptance: No duplicate level-1 navigation bars in role dashboards and all 24 functional routes are reachable', () => {
  const ctx = createHarness();

  // Student dashboard has no duplicate #studentTabs bar, and all 6+2 tabs render cleanly
  const student = { type: 'student', role: 'student', data: ctx.AppData.students[0] };
  ctx.State.currentUser = student;
  const studentTabs = ['overview', 'attendance', 'coursework', 'spiritualNote', 'exams', 'performance', 'profile', 'academicRecord'];
  for (const tab of studentTabs) {
    ctx.State.setTab(tab);
    const html = ctx.renderStudentDashboard();
    assert.doesNotMatch(html, /id="studentTabs"/, 'Duplicate #studentTabs must be removed');
    assert.ok(html.length > 50, `Student tab ${tab} must render content`);
  }

  // Priest dashboard has no duplicate main-groups bar, and all executive routes render
  const priest = { type: 'admin', role: 'priest', data: ctx.AppData.priests[0] };
  ctx.State.currentUser = priest;
  for (const tab of ['priest_overview', 'approvals', 'exceptions', 'performance_oversight', 'delegations', 'decisions_log', 'communications']) {
    ctx.State.setTab(tab);
    const html = ctx.renderPriestDashboard();
    assert.doesNotMatch(html, /main-groups/, 'Duplicate main-groups bar must be removed from Priest dashboard');
    assert.ok(html.length > 50, `Priest tab ${tab} must render content`);
  }

  // Service Manager dashboard has no duplicate main-groups bar, and all operational routes render
  const manager = { type: 'admin', role: 'service_manager', data: ctx.AppData.admins[0] };
  ctx.State.currentUser = manager;
  for (const tab of ['manager_overview', 're_enrollment', 'cases_tasks', 'communications', 'approvals', 'delegations_audit']) {
    ctx.State.setTab(tab);
    const html = ctx.renderServiceManagerDashboard();
    assert.doesNotMatch(html, /main-groups/, 'Duplicate main-groups bar must be removed from Service Manager dashboard');
    assert.ok(html.length > 50, `Manager tab ${tab} must render content`);
  }
});

test('Acceptance: Saved tab restores per UID after reload, rejects expired/unauthorized tabs, and isolates users on same device', () => {
  const ctx = createHarness();
  const priest = { type: 'admin', role: 'priest', data: { uid: 'uid_p1', id: 'P1', role: 'priest' } };
  const student = { type: 'student', role: 'student', data: { uid: 'uid_s1', id: 'S1', role: 'student' } };

  // Save valid tab for priest and student separately
  ctx.AppShell.saveTabPreference(priest, 'dashboard', 'approvals');
  ctx.AppShell.saveTabPreference(student, 'dashboard', 'attendance');

  assert.equal(ctx.AppShell.loadTabPreference(priest, 'dashboard'), 'approvals');
  assert.equal(ctx.AppShell.loadTabPreference(student, 'dashboard'), 'attendance');
  assert.equal(ctx.AppShell.canAccessTab(priest, 'approvals'), true);
  assert.equal(ctx.AppShell.canAccessTab(student, 'approvals'), false, 'Student must never restore priest tab');

  // Simulate permission change / revocation: priest role downgraded to student
  const downgradedUser = { type: 'student', role: 'student', data: { uid: 'uid_p1', id: 'P1', role: 'student' } };
  const restored = ctx.AppShell.loadTabPreference(downgradedUser, 'dashboard');
  assert.equal(ctx.AppShell.canAccessTab(downgradedUser, restored), false, 'Downgraded user must be blocked from restoring previous privileged tab');
});

test('Acceptance Phase 2: Spiritual note & exam approval syncs target records, records audit log, and isolates unapproved coursework', () => {
  const ctx = createHarness();
  const manager = { type: 'admin', role: 'service_manager', data: ctx.AppData.admins[0] };
  const priest = { type: 'admin', role: 'priest', data: ctx.AppData.priests[0] };
  const student = { type: 'student', role: 'student', data: ctx.AppData.students[0] };

  // 1. Spiritual note approval updates underlying visitationNotes and logs audit entry
  ctx.AppData.visitationNotes.push({ id: 'N1', studentId: 'S1', type: 'spiritualDaily', noteDate: '2026-12-09', reviewStatus: 'draft' });
  const noteSnap = { studentId: 'S1', month: '2026-12', count: 1, noteIds: ['N1'] };
  const noteReq = ctx.ApprovalCenter.submitRequest(manager, {
    operationType: 'spiritual_note_monthly',
    operationLabel: 'اعتماد النوتة الشهرية',
    targetRef: { collection: 'visitation_notes', studentId: 'S1', month: '2026-12' },
    payloadSnapshot: noteSnap
  });
  ctx.ApprovalCenter.reviewRequest({ requestId: noteReq.id, actor: priest, decision: 'approved', currentDataSnapshot: noteSnap });
  assert.equal(ctx.AppData.visitationNotes[0].reviewStatus, 'approved');
  assert.ok(ctx.AppData.sensitiveAuditLogs.some(l => l.requestId === noteReq.id && l.action === 'approval_approved'));

  // 2. Exam approval flips resultStatus to approved and reveals it to student
  const examSnap = { examId: 'E2', score: 80 };
  const examReq = ctx.ApprovalCenter.submitRequest(manager, {
    operationType: 'exam_result',
    operationLabel: 'اعتماد نتيجة الكتاب الثاني',
    targetRef: { collection: 'exams', examId: 'E2' },
    payloadSnapshot: examSnap
  });
  ctx.ApprovalCenter.reviewRequest({ requestId: examReq.id, actor: priest, decision: 'approved', currentDataSnapshot: examSnap });
  assert.equal(ctx.AppData.exams.find(e => e.id === 'E2').resultStatus, 'approved');
  const examsHtml = ctx.renderStudentExams(student.data);
  assert.match(examsHtml, /الكتاب الثاني/);

  // 3. Unapproved coursework is hidden from student grades view
  ctx.AppData.evaluations = [
    { id: 'EV1', studentId: 'S1', subject: 'coursework', componentLabel: 'تقييم معتمد', score: 18, maxScore: 20, reviewStatus: 'approved' },
    { id: 'EV2', studentId: 'S1', subject: 'coursework', componentLabel: 'تقييم مسودة', score: 10, maxScore: 20, reviewStatus: 'draft' }
  ];
  const gradesHtml = ctx.renderStudentGradesFull(student.data);
  assert.match(gradesHtml, /تقييم معتمد/);
  assert.doesNotMatch(gradesHtml, /تقييم مسودة/);

  // 4. Case task assignment and escalation to priest
  ctx.State.currentUser = manager;
  ctx.assignCaseTaskForStudent('S1');
  assert.ok(ctx.AppData.tasks.some(t => t.sourceRef?.docId === 'S1' && t.requiredActionType === 'attendance_review'));
  ctx.escalateCaseToPriest('S1');
  assert.ok(ctx.AppData.approvalRequests.some(r => r.operationType === 'exception_case' && r.targetRef?.studentId === 'S1'));
});
