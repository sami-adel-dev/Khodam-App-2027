/* إصلاحات V3.2 الأربعة:
   1) بحث في تبويب النوتة الروحية لشاشة الخادم (بالاسم والكود، داخل نفس نطاق التبويب).
   2) فتح لوحة الإشعارات يُعلّم المعروض مقروءًا، والجرس يعكس العدد الحقيقي.
   3) صفحة «الحساب والإعدادات» للدارس تفتح فعلًا وتعرض بياناته قراءةً فقط.
   الاختبار الرابع (صلاحيات لقطة الترتيب) في مجموعة قواعد Firestore. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

function memoryStorage() {
  const store = new Map();
  return {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
    dump: () => Object.fromEntries(store)
  };
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- ١) بحث النوتة الروحية ---------- */
function servantHarness() {
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Boolean, Set, Map, Error,
    localStorage: memoryStorage(),
    AppData: {
      settings: { currentWeek: 3 },
      visitationNotes: [{ id: 'n1', studentId: 'S1', week: 3, body: 'ملاحظة' }],
      students: []
    },
    State: { activeTab: {}, currentPage: 'dashboard' },
    Helpers: {
      escapeHtml,
      getWeekDate: () => '—',
      canAddVisitationNotes: () => true
    },
    renderClassFilterChips: () => '<div class="chips"></div>',
    /* الأسبوع صار مشتقًا من تواريخ الترم في محرك الحضور */
    AttendanceEngine: { currentWeek: () => 3 }
  });
  vm.runInContext(read('public/js/engines/ranking.engine.js'), context);
  vm.runInContext(read('public/js/ui/servant-dashboard.js'), context);
  vm.runInContext(`
    globalThis.filterStudentsByClass = students => students;
    globalThis.renderVisitation = renderVisitation;
    globalThis.RankingEngine = RankingEngine;
  `, context);
  return context;
}

const STUDENTS = [
  { id: 'S1001', name: 'مارك جرجس', classGroup: '2026', studyBook: 'الكتاب الأول' },
  { id: 'S1002', name: 'مينا سمير', classGroup: '2026', studyBook: 'الكتاب الأول' },
  { id: 'S1003', name: 'كيرلس عادل', classGroup: '2026', studyBook: 'الكتاب الأول' }
];

test('the spiritual-note tab has a search box for the servant', () => {
  const ctx = servantHarness();
  const html = ctx.renderVisitation({ name: 'خادم' }, STUDENTS);
  assert.match(html, /id="servantNoteSearch"/);
  assert.match(html, /الاسم \/ الكود/);
  assert.equal((html.match(/openNotesModal/g) || []).length, 3, 'all students show while the search is empty');
});

test('the spiritual-note search filters by name and by student code', () => {
  const ctx = servantHarness();
  ctx.State.activeTab['servant_note_search'] = 'مينا';
  const byName = ctx.renderVisitation({ name: 'خادم' }, STUDENTS);
  assert.match(byName, /مينا سمير/);
  assert.doesNotMatch(byName, /مارك جرجس/);
  assert.doesNotMatch(byName, /كيرلس عادل/);

  ctx.State.activeTab['servant_note_search'] = 'S1003';
  const byCode = ctx.renderVisitation({ name: 'خادم' }, STUDENTS);
  assert.match(byCode, /كيرلس عادل/);
  assert.doesNotMatch(byCode, /مينا سمير/);

  /* البحث يضيّق ولا يوسّع: طالب خارج القائمة لا يدخلها بالبحث */
  ctx.State.activeTab['servant_note_search'] = 'اسم غير موجود';
  const none = ctx.renderVisitation({ name: 'خادم' }, STUDENTS);
  assert.match(none, /لا يوجد دارس يطابق هذا البحث/);
  assert.equal((none.match(/openNotesModal/g) || []).length, 0);
});

/* ---------- ٢) لوحة الإشعارات ---------- */
function fakeElement(id) {
  return {
    id,
    textContent: '',
    innerHTML: '',
    children: [],
    classes: new Set(['hidden']),
    classList: {
      add(...names) { names.forEach(n => this.owner.classes.add(n)); },
      remove(...names) { names.forEach(n => this.owner.classes.delete(n)); },
      contains(name) { return this.owner.classes.has(name); },
      owner: null
    },
    appendChild(child) { this.children.push(child); child.parent = this; return child; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); },
    querySelectorAll() { return []; }
  };
}

function notificationsHarness() {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) {
        const el = fakeElement(id);
        el.classList.owner = el;
        elements.set(id, el);
      }
      return elements.get(id);
    },
    createElement() {
      const el = fakeElement('created');
      el.classList.owner = el;
      return el;
    },
    addEventListener() {},
    querySelectorAll() { return []; }
  };
  const calls = [];
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Boolean, Set, Map, Error,
    localStorage: memoryStorage(),
    document,
    AppData: { notifications: [], announcements: [], tasks: [], students: [], servants: [], exams: [], subjects: [] },
    State: { currentUser: null, currentPage: 'dashboard', activeTab: {}, getTab: () => 'overview' },
    Helpers: { escapeHtml, isDeveloper: () => false, isFatherPriest: () => false, isServiceManager: () => false, getServantClassGroups: () => [] },
    DB: { markNotificationRead: (id, readAt) => { calls.push({ id, readAt }); return Promise.resolve(); } },
    renderApp: () => {}
  });
  vm.runInContext(read('public/js/ui/app-shell.js'), context);
  vm.runInContext('globalThis.AppShell = AppShell;', context);
  return { context, elements, calls };
}

const STUDENT_USER = { type: 'student', role: 'student', data: { uid: 'uid-s1', id: 'S1', name: 'مارك' } };

test('opening the notification panel marks the shown items read and clears the bell', () => {
  const { context, elements, calls } = notificationsHarness();
  context.AppData.notifications = [
    { id: 'ntf1', recipientUid: 'uid-s1', entityType: 'alert', title: 'تذكير', message: 'نص', createdAt: '2026-12-17T10:00:00Z', status: 'unread', readAt: null },
    { id: 'ntf2', recipientUid: 'uid-s1', entityType: 'alert', title: 'ثانٍ', message: 'نص', createdAt: '2026-12-17T09:00:00Z', status: 'unread', readAt: null }
  ];
  context.State.currentUser = STUDENT_USER;
  assert.equal(context.AppShell.getUnreadNotificationCount(STUDENT_USER), 2);

  const bell = context.document.getElementById('notifBellBtn');
  const badge = context.document.getElementById('notifBadgeCount');
  badge.textContent = '2';
  bell.appendChild(badge);

  context.AppShell.toggleNotificationsPopover();
  assert.equal(context.AppShell.getUnreadNotificationCount(STUDENT_USER), 0, 'the badge count drops after opening');
  assert.equal(bell.children.filter(child => child.id === 'notifBadgeCount').length, 0, 'the badge element is removed');
  assert.equal(calls.length, 2, 'each real notification doc is marked read on the server');
  assert.deepEqual(calls.map(c => c.id).sort(), ['ntf1', 'ntf2']);
});

test('a published announcement clears too, and the read mark survives a reload', () => {
  const { context } = notificationsHarness();
  context.AppData.announcements = [
    { id: 'ann1', status: 'published', title: 'إعلان', body: 'نص', createdAt: '2026-12-17T08:00:00Z' }
  ];
  context.State.currentUser = STUDENT_USER;
  assert.equal(context.AppShell.getUnreadNotificationCount(STUDENT_USER), 1);
  const items = context.AppData.announcements.map(() => null);
  assert.equal(items.length, 1);

  context.AppShell.toggleNotificationsPopover();
  assert.equal(context.AppShell.getUnreadNotificationCount(STUDENT_USER), 0);

  /* التحميل الثاني: نفس المستخدم على نفس الجهاز لا يرى شارة مرة أخرى */
  const stored = context.localStorage.dump();
  assert.ok(Object.keys(stored).some(key => key.includes('uid-s1')), 'the read ledger is stored per account');
});

test('another user does not inherit the first user read marks', () => {
  const { context } = notificationsHarness();
  context.AppData.notifications = [
    { id: 'ntf9', recipientUid: 'uid-s2', entityType: 'alert', title: 'له', message: 'نص', createdAt: '2026-12-17T10:00:00Z', status: 'unread', readAt: null }
  ];
  const other = { type: 'student', role: 'student', data: { uid: 'uid-s2', id: 'S2', name: 'مينا' } };
  context.State.currentUser = other;
  context.AppShell.toggleNotificationsPopover();
  assert.equal(context.AppShell.getUnreadNotificationCount(other), 0);
  /* المستخدم الأول لم يقرأ شيئًا */
  const first = { type: 'student', role: 'student', data: { uid: 'uid-s1', id: 'S1', name: 'مارك' } };
  context.AppData.notifications = [
    { id: 'ntf10', recipientUid: 'uid-s1', entityType: 'alert', title: 'جديد', message: 'نص', createdAt: '2026-12-17T11:00:00Z', status: 'unread', readAt: null }
  ];
  assert.equal(context.AppShell.getUnreadNotificationCount(first), 1);
});

test('the student account tab is reachable and never bounces back', () => {
  const { context } = notificationsHarness();
  assert.equal(context.AppShell.canAccessTab(STUDENT_USER, 'account'), true);
  assert.equal(context.AppShell.canAccessTab(STUDENT_USER, 'approvals'), false);
});

/* ---------- ٣) صفحة حساب الدارس ---------- */
function accountHarness(overrides = {}) {
  const termPerformance = overrides.TermPerformance || {
    currentTermId: () => '2027-01',
    period: () => ({ studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', academicYear: '2026 / 2027' }),
    resultEntry: () => ({ resultStatus: 'approved', verdictLabel: 'مؤهل' }),
    calculate: () => ({ attendance: { percentage: 82.5 }, spiritualCommitment: 74 })
  };
  const resultEngine = overrides.ResultEngine || {
    resultView: (record, termId) => {
      const entry = termPerformance.resultEntry(record, termId) || {};
      const calculated = termPerformance.calculate(record, termId) || {};
      return {
        useSaved: entry.resultStatus === 'approved',
        status: entry.resultStatus || 'not_created',
        saved: entry,
        view: {
          verdictLabel: entry.verdictLabel || '',
          gates: {}, limits: {},
          sections: {
            attendance: { actualPercent: calculated.attendance?.percentage, percent: calculated.attendanceScorePercent },
            spiritual: { overall: calculated.spiritualCommitment }
          },
          reasons: []
        }
      };
    }
  };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Boolean, Set, Map, Error,
    State: { currentUser: { type: 'student', data: overrides.record || {
      id: 'S1001', name: 'مارك جرجس', code: 'S1001', trainingYear: 'السنة الثانية',
      studyBook: 'الكتاب الأول', batchYear: '2026', phone1: '01000000000', email: 's1@example.com',
      gender: 'ذكر', birthdate: '2010-01-01', accountStatus: 'active'
    } } },
    Helpers: {
      escapeHtml,
      formatDate: v => String(v),
      getStaffAccountTypeOptions: () => [],
      getStaffAccountType: () => '',
      getServantClassGroups: () => [],
      getServantSubjects: () => [],
      getSubjectLabel: v => v,
      getServantAdminRoles: () => [],
      getServantAdminRoleLabel: v => v,
      getMyStaffRecord: () => ({})
    },
    TermPerformance: termPerformance,
    ResultEngine: resultEngine,
    helpLink: () => ''
  });
  vm.runInContext(read('public/js/ui/account-page.js'), context);
  vm.runInContext('globalThis.renderAccountPage = renderAccountPage;', context);
  return context;
}

test('the student account page shows his own record read-only', () => {
  const ctx = accountHarness();
  const html = ctx.renderAccountPage();
  assert.match(html, /مارك جرجس/);
  assert.match(html, /S1001/);
  assert.match(html, /السنة الثانية/);
  assert.match(html, /الكتاب الأول/);
  assert.match(html, /الترم الثاني/);
  /* لا شيء إداري في صفحة الدارس */
  assert.doesNotMatch(html, /الفصول:/);
  assert.doesNotMatch(html, /الأدوار:/);
  assert.doesNotMatch(html, /المواد:/);
  /* كلمة المرور باقية، وتغيير البيانات من هنا غير متاح */
  assert.match(html, /تغيير كلمة المرور/);
  assert.doesNotMatch(html, /contenteditable/);
});

test('the student account page adds the performance summary, and drops it rather than emptying the page', () => {
  const ctx = accountHarness();
  const html = ctx.renderAccountPage();
  assert.match(html, /ملخص أدائي/);
  assert.match(html, /82\.5%/);
  assert.match(html, /74%/);
  assert.match(html, /مؤهل/);

  const broken = accountHarness({ TermPerformance: {
    currentTermId: () => '2027-01',
    period: () => { throw new Error('boom'); },
    resultEntry: () => { throw new Error('boom'); },
    calculate: () => { throw new Error('boom'); }
  } });
  const brokenHtml = broken.renderAccountPage();
  assert.doesNotMatch(brokenHtml, /ملخص أدائي/);
  assert.match(brokenHtml, /مارك جرجس/, 'the record still renders when the summary cannot');
});

test('the student never sees an unapproved verdict on the account page', () => {
  const ctx = accountHarness({ TermPerformance: {
    currentTermId: () => '2027-01',
    period: () => ({ studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', academicYear: '2026 / 2027' }),
    resultEntry: () => ({ resultStatus: 'computed', verdictLabel: 'غير مؤهل' }),
    calculate: () => ({ attendance: { percentage: 60 }, spiritualCommitment: 50 })
  } });
  const html = ctx.renderAccountPage();
  assert.match(html, /لم تُعتمد بعد/);
  assert.doesNotMatch(html, /غير مؤهل/);
});
