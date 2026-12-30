/* ============================================================
   SERVICE MANAGER DASHBOARD (لوحة أمين خدمة إعداد خدام - المرحلة 3)
   ============================================================ */
const SERVICE_MANAGER_NAV = [
  { key: 'manager_overview', label: 'الرئيسية', icon: '🏠' },
  {
    key: 'students_group', label: 'الدارسون', icon: '👨‍🎓',
    tabs: [
      {
        key: 'active_students', label: 'الدارسون الحاليون', icon: '👥',
        subTabs: [
          { key: 'students_data', label: 'بيانات الدارسين', icon: '📇' },
          { key: 'attendance', label: 'المحاضرات والحضور', icon: '📋' },
          { key: 'coursework', label: 'أعمال السنة', icon: '⚡' },
          { key: 'spiritual', label: 'مراجعة النوتة الروحية', icon: '📔' },
          { key: 'exams', label: 'الامتحانات', icon: '🎓' },
          { key: 'term_standing', label: 'أداء الترم', icon: '📈' },
          { key: 'term_performance', label: 'قياس الأداء العام', icon: '📊' }
        ]
      },
      { key: 're_enrollment', label: 'إعادة الدارسين', icon: '🔄' }
    ]
  },
  {
    key: 'servants_group', label: 'الخدام', icon: '👨‍🏫',
    tabs: [
      { key: 'directory', label: 'بيانات الخدام', icon: '📇' },
      { key: 'attendance', label: 'حضور الخدام', icon: '📋' },
      { key: 'roles', label: 'توزيع أدوار الخدمة', icon: '🧭' }
    ]
  },
  {
    key: 'approvals_tasks', label: 'الاعتمادات والمهام', icon: '✅',
    tabs: [
      { key: 'approvals', label: 'طلبات الاعتماد', icon: '✅' },
      { key: 'important_dates', label: 'مواعيد هامة', icon: '📅' },
      { key: 'cases_tasks', label: 'الحالات والمهام', icon: '📌' },
      { key: 'communications', label: 'الإعلانات والمهام', icon: '📢' }
    ]
  },
  { key: 'reports', label: 'مركز التقارير', icon: '🖨️' },
  { key: 'system', label: 'إعدادات النظام', icon: '⚙️' },
  { key: 'account', label: 'الحساب والإعدادات', icon: '🔑' },
  { key: 'help', label: 'مركز المساعدة', icon: '❓' }
];

/* القائمة التي يراها أمين الخدمة أو الأمين المساعد: مصدر واحد للسايدبار وللوحة.
   كانت اللوحة تفلتر بالصلاحيات والسايدبار لا يفلتر، فيرى الأمين المساعد بنودًا
   لا تفتح شيئًا. من هنا يأخذ الاثنان. */
function serviceManagerVisibleNav(uData = {}) {
  return SERVICE_MANAGER_NAV.filter(g => {
    if (Helpers.isServiceManager(uData)) return true;
    if (g.key === 'system') return Helpers.canManageSystem(uData);
    if (g.key === 'reports') return Helpers.canPrintReports(uData);
    if (g.key === 'servants_group') return Helpers.canManageServants(uData) || Helpers.canManageRoleAssignments(uData) || Helpers.canRecordServantAttendance(uData);
    if (g.key === 'sessions') return Helpers.hasMatrixPermission(uData, 'system', 'viewAuditLog') || Helpers.hasMatrixPermission(uData, 'audit', 'viewAuditLog');
    return true;
  });
}

function renderServiceManagerDashboard() {
  const u = State.currentUser;
  if (!u || u.type !== 'admin') return '';
  const uData = u.data || {};
  const roleDisplay = (typeof Helpers !== 'undefined' && typeof Helpers.getRoleDisplay === 'function'
    ? Helpers.getRoleDisplay(uData) : null) || { label: 'أمين خدمة إعداد خدام', icon: '👨‍💼' };
  const displayName = Helpers.escapeHtml(String(uData.name || roleDisplay.label));
  const students = AppData.students || [];
  const servants = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : (AppData.servants || []);

  const visibleNav = serviceManagerVisibleNav(uData);

  const stored = State.getTab();
  /* اسم تبويب قديم (approvals، cases_tasks) يُترجم إلى موضعه في الشريط الجديد */
  const navTarget = typeof resolveNavTarget === 'function' ? resolveNavTarget(visibleNav, stored) : null;
  if (navTarget && typeof applyNavTarget === 'function') applyNavTarget(navTarget);
  const group = navTarget ? navTarget.group : (visibleNav.some(g => g.key === stored) ? stored : visibleNav[0]?.key);
  const groupDef = visibleNav.find(g => g.key === group) || visibleNav[0];
  const tabs = groupDef?.tabs || [];
  const activeTabKey = tabs.length ? State.getDashTab(`${groupDef.key}_tab`, tabs[0].key) : null;
  const activeTabDef = tabs.find(t => t.key === activeTabKey);
  const subTabs = activeTabDef?.subTabs || [];
  const activeSubKey = subTabs.length ? State.getDashTab(`${groupDef.key}_${activeTabKey}_sub`, subTabs[0].key) : null;

  /* الرئيسية صارت «اللي عليك النهاردة»: رأسها ومهامها وأرقامها في مكوّن واحد. */
  const isHome = groupDef?.key === 'manager_overview';
  /* شاشات الحضور تحمل رأسها بنفسها، فلا يُكرَّر فوقها رأس اللوحة ولا اختصاراتها. */
  const ownHead = (groupDef?.key === 'students_group' && activeSubKey === 'attendance')
    || (groupDef?.key === 'servants_group' && activeTabKey === 'attendance');
  const homeHtml = isHome && typeof UI !== 'undefined' && typeof UI.homeScreen === 'function'
    ? renderServiceManagerHome(students, servants, u)
    : '';
  /* الشاشة التي أُعيد بناؤها تُعلن رأسها من المكوّنات المشتركة، وغيرها يبقى على رأس اللوحة. */
  const screenHead = (typeof UI !== 'undefined' && typeof UI.screenHead === 'function')
    ? UI.screenHead({ group: groupDef?.key, tab: activeTabKey, sub: activeSubKey, students, user: u })
    : null;

  return `
    ${homeHtml}
    ${homeHtml || ownHead ? '' : (typeof AppShell !== 'undefined' ? AppShell.renderPageHeader(screenHead || {
      title: `${roleDisplay.icon} لوحة ${roleDisplay.label} — ${displayName}`,
      subtitle: 'إدارة الدارسين والخدام، المحاضرات والحضور، التقييمات والنوتة، التقارير والتفويضات',
      badgeHtml: `<span class="badge badge-gold">${students.filter(s => s.archived !== true).length} دارس نشط</span> <span class="badge badge-info">${servants.length} خادم إعداد خدام</span>`
    }) : '')}
    ${homeHtml || ownHead || groupDef.key === 'students_group' || groupDef.key === 'system' ? '' : (typeof AppShell !== 'undefined' ? AppShell.renderQuickActions([
      { label: 'تسجيل الحضور', icon: '📋', variant: 'btn-primary', onClick: `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','attendance');State.setTab('students_group')` },
      { label: 'أعمال السنة', icon: '⚡', onClick: `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','coursework');State.setTab('students_group')` },
      { label: 'مركز الحالات والمهام', icon: '📌', variant: 'btn-gold', onClick: `State.setTab('cases_tasks')` },
      { label: 'التقارير والتصدير', icon: '🖨️', onClick: `State.setTab('reports')` }
    ]) : '')}
    <div class="tab-content">
      ${(typeof renderAttendanceOwnHead === 'function') ? renderAttendanceOwnHead(groupDef.key, activeTabKey, activeSubKey, students) : ''}
      ${renderManagerScreenTabs(groupDef, tabs, activeTabKey, subTabs, activeSubKey)}
      ${isHome ? '' : renderServiceManagerBody(groupDef.key, activeTabKey, activeSubKey, students, servants)}
    </div>
  `;
}

/* الاعتمادات والمهام: ثلاثة تبويبات كانت ثلاثة عناصر في القائمة. */
function renderApprovalsTasksBody(tabKey, students) {
  if (tabKey === 'important_dates') {
    const dates = typeof ImportantDates !== 'undefined' ? ImportantDates.render() : '<div class="empty-state">المواعيد غير متاحة</div>';
    return `${dates}${typeof renderDatesAnnouncementsCard === 'function' ? renderDatesAnnouncementsCard() : ''}`;
  }
  if (tabKey === 'cases_tasks') return renderServiceManagerCasesAndTasks(students);
  if (tabKey === 'communications') {
    return typeof NotificationTaskCenter !== 'undefined'
      ? NotificationTaskCenter.renderManagementView(State.currentUser)
      : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({ icon: '📢', title: 'محرك الإعلانات والمهام', message: 'سيتم تفعيل لوحة الإعلانات والمهام في المرحلة التالية.' }) : '');
  }
  return typeof ApprovalCenter !== 'undefined' ? ApprovalCenter.renderCenter(State.currentUser) : renderPriestLegacyApprovals();
}

function renderServiceManagerBody(group, tabKey, subKey, students, servants) {
  try {
    switch (group) {
      case 'manager_overview': return renderServiceManagerOverview(students, servants);
      case 'account': return renderAccountPage();
      case 're_enrollment': return renderServiceManagerReEnrollment(students);
      case 'approvals_tasks': return renderApprovalsTasksBody(tabKey, students);
      case 'cases_tasks': return renderServiceManagerCasesAndTasks(students);
      case 'communications': return typeof NotificationTaskCenter !== 'undefined'
        ? NotificationTaskCenter.renderManagementView(State.currentUser)
        : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({ icon: '📢', title: 'محرك الإعلانات والمهام', message: 'سيتم تفعيل لوحة الإعلانات والمهام في المرحلة التالية.' }) : '');
      case 'approvals': return typeof ApprovalCenter !== 'undefined'
        ? ApprovalCenter.renderCenter(State.currentUser)
        : renderPriestLegacyApprovals();
      case 'delegations_audit': return renderServiceManagerDelegationsAndAudit();
      case 'system': return (typeof SettingsCentre !== 'undefined' ? SettingsCentre.render() : (typeof renderSystemManagement === 'function' ? renderSystemManagement() : ''));
      default:
        if (group === 'students_group' && tabKey === 're_enrollment') return renderServiceManagerReEnrollment(students);
        return typeof renderAdminGroupBody === 'function'
          ? renderAdminGroupBody(group, tabKey, subKey, students, servants)
          : '';
    }
  } catch (err) {
    console.error('renderServiceManagerBody error:', err);
    return typeof AppShell !== 'undefined'
      ? AppShell.renderErrorState({ title: 'تعذّر عرض القسم', message: 'تعذّر عرض هذا القسم الآن. أعد المحاولة، وإن تكرر الأمر أبلغ مسؤول النظام.', detail: err?.message || String(err) })
      : `<div class="warn-msg">${Helpers.escapeHtml(err?.message || 'حدث خطأ')}</div>`;
  }
}

const RE_ENROLLMENT_STATUSES = ['عائد للدراسة', 'عائد', 'معيد', 'مؤجل', 'منقطع', 'مستمع', 'متقدم', 'في انتظار المقابلة', 'منسحب', 'غير نشط'];

/* ============================================================
   الشاشة الرئيسية لأمين الخدمة: «اللي عليك النهاردة»
   مهمة اليوم أولًا ثم الأرقام، وكل سطر ينتهي بإجراء واحد.
   ============================================================ */
function renderServiceManagerHome(students, servants, u) {
  const roleDisplay = (typeof Helpers.getRoleDisplay === 'function' ? Helpers.getRoleDisplay(u.data) : null)
    || { label: 'أمين خدمة إعداد خدام' };
  const active = students.filter(s => s.archived !== true);
  const attList = active.map(s => AttendanceEngine.calculate(AppData.attendance || [], s.id));
  const atRisk = attList.filter(a => a.held > 0 && a.eligible !== 'مؤهل').length;
  const requests = Array.isArray(AppData.approvalRequests) ? AppData.approvalRequests : [];
  const awaitingAction = requests.filter(r => r && ['draft', 'returned'].includes(r.status)).length;
  const today = new Date().toISOString().slice(0, 10);
  const urgentTasks = (Array.isArray(AppData.tasks) ? AppData.tasks : []).filter(t => t
    && !['completed', 'cancelled', 'archived', 'ended', 'paused'].includes(t.status)
    && (t.priority === 'urgent' || t.priority === 'important'
      || (t.dueDate && String(t.dueDate).slice(0, 10) <= today))).length;
  const pendingApprovals = typeof ApprovalCenter !== 'undefined'
    ? ApprovalCenter.getPendingRequests().length
    : (AppData.authorizationRequests || []).filter(r => ['pending', 'submitted', 'under_review'].includes(r.status)).length;
  const reEnroll = active.filter(s => RE_ENROLLMENT_STATUSES.includes(s.status)).length;
  const resultsAwaiting = active.reduce((sum, student) => sum + (Array.isArray(student.academicTerms)
    ? student.academicTerms.filter(term => ['under_review', 'pending_approval', 'correction_requested'].includes(term.resultStatus)).length
    : 0), 0);

  const ctx = typeof UI.termContext === 'function' ? UI.termContext() : { week: 0, totalWeeks: 0, termLabel: '' };
  const todayLabel = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const weekText = ctx.week
    ? `الأسبوع ${ctx.week}${ctx.totalWeeks ? ` من ${ctx.totalWeeks}` : ''}`
    : (ctx.notStarted ? 'الترم لم يبدأ بعد' : '');
  const meta = [todayLabel, weekText, ctx.termLabel, `${u.data?.name || roleDisplay.label} — لوحة ${roleDisplay.label}`]
    .filter(Boolean).join(' · ');

  const toStudents = sub => `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','${sub}');State.setTab('students_group')`;
  const tasks = [];
  if (pendingApprovals > 0) tasks.push({
    icon: '✅',
    title: pendingApprovals === 1 ? 'طلب اعتماد واحد ينتظر' : `${pendingApprovals} طلبات اعتماد تنتظر`,
    detail: 'الطلبات المعلقة لا تُعتمد من نفسها: افتح المركز وقرّر في كل واحدة.',
    chip: { label: `${pendingApprovals}`, tone: 'gold' },
    action: { label: 'افتح الاعتمادات', variant: 'primary', onClick: `State.setTab('approvals')` }
  });
  if (resultsAwaiting > 0) tasks.push({
    icon: '📝',
    title: 'نتائج تنتظر الاعتماد',
    detail: 'نتائج محفوظة تحتاج مراجعة قبل أن يعتمدها الأب الكاهن.',
    chip: { label: `${resultsAwaiting}`, tone: 'navy' },
    action: { label: 'راجع النتائج', onClick: toStudents('exams') }
  });
  if (urgentTasks > 0) tasks.push({
    icon: '📌',
    title: 'مهام عاجلة أو مستحقة اليوم',
    detail: 'مهام مفتوحة بموعد اليوم أو بأولوية عالية.',
    chip: { label: `${urgentTasks}`, tone: 'bad' },
    action: { label: 'افتح المهام', onClick: `State.setTab('cases_tasks')` }
  });
  if (awaitingAction > 0) tasks.push({
    icon: '📨',
    title: 'طلبات تنتظر إرسالك أو متابعتك',
    detail: 'مسودات لم تُرسل، وطلبات أُعيدت إليك للتعديل.',
    chip: { label: `${awaitingAction}`, tone: 'warn' },
    action: { label: 'راجع الطلبات', onClick: `State.setTab('cases_tasks')` }
  });
  if (reEnroll > 0) tasks.push({
    icon: '🔄',
    title: 'إعادة قيد الدارسين',
    detail: 'دارسون عائدون أو معيدون أو مؤجلون يحتاجون تأكيد الكتاب والدفعة.',
    chip: { label: `${reEnroll}`, tone: 'navy' },
    action: { label: 'راجع القائمة', onClick: `State.setTab('re_enrollment')` }
  });
  if (atRisk > 0) tasks.push({
    icon: '⚠️',
    title: 'دارسون تحت حد الحضور',
    detail: 'نسبة حضورهم أقل من الحد المقرر في سياسة الترم.',
    chip: { label: `${atRisk}`, tone: 'warn' },
    action: { label: 'افتح الحالات', onClick: toStudents('attendance') }
  });

  /* الأمين المساعد له رأس مختلف: مراجعة أولًا، لا تسجيل حضور. */
  const isAssistant = roleDisplay && roleDisplay.key === 'assistant_service_manager';
  const pendingNotes = (AppData.visitationNotes || []).filter(note => note
    && ['submitted', 'pending_approval', 'under_review'].includes(note.reviewStatus)).length;
  const assignedTasks = (AppData.tasks || []).filter(task => task
    && !['completed', 'cancelled', 'archived', 'ended', 'paused'].includes(task.status)
    && (String(task.assigneeUid || '') === String(u.uid || '')
      || (Array.isArray(task.targetUids) && task.targetUids.includes(u.uid)))).length;

  const actions = isAssistant ? [
    UI.button({ label: 'ابدأ المراجعة', icon: '📔', variant: 'primary', size: 'lg', onClick: toStudents('spiritual') }),
    UI.button({ label: 'مركز الاعتمادات', icon: '✅', onClick: `State.setTab('approvals')` })
  ] : [
    UI.button({ label: 'تسجيل الحضور', icon: '📋', variant: 'primary', size: 'lg', onClick: toStudents('attendance') }),
    UI.button({ label: 'إضافة دارس', icon: '＋', onClick: 'openAddStudentModal()' })
  ];

  /* حالة الترم في سطر: ما هو مُعدّ، وما ينتظر قرارًا، وآخر نسخة احتياطية. */
  const termReady = Boolean(AppData.settings && AppData.settings.currentTerm);
  const policyDraft = (typeof TermSettings !== 'undefined' && typeof TermSettings.catalog === 'function')
    ? TermSettings.catalog().some(term => Boolean(TermSettings.draftVersion(term.id)))
    : false;
  const lastBackupAt = AppData.settings && (AppData.settings.lastBackupAt || AppData.settings.lastBackup);
  const termStatusCard = (typeof UI !== 'undefined' && typeof UI.noteGridCard === 'function') ? UI.noteGridCard({
    title: 'حالة الترم في سطر',
    items: [
      { chip: termReady ? 'الترم مُعدّ' : 'الترم يحتاج إعدادًا', tone: termReady ? 'ok' : 'warn', note: ctx.termLabel || 'لا ترم حالي محدَّد' },
      { chip: policyDraft ? 'سياسة النوتة تحتاج قرار' : 'سياسة النوتة مثبّتة', tone: policyDraft ? 'warn' : 'ok', note: policyDraft ? 'مسودة لم تُثبَّت لهذا الترم' : 'مثبّتة على الترم الحالي' },
      { chip: 'آخر نسخة احتياطية', tone: 'navy', note: lastBackupAt ? Helpers.formatDate(lastBackupAt) : 'لا نسخة مسجّلة بعد' }
    ]
  }) : '';

  return UI.homeScreen({
    title: 'اللي عليك النهاردة',
    meta,
    actions,
    tasksTitle: 'مهامك',
    tasksNote: tasks.length
      ? `${tasks.length === 1 ? 'مهمة واحدة' : `${tasks.length} مهام`}. كل سطر ينتهي بإجراء واحد، والأول هو الأهم اليوم.`
      : 'لا شيء ينتظرك اليوم.',
    tasks: tasks.length ? tasks : [{
      icon: '☩',
      title: 'لا شيء ينتظرك اليوم',
      detail: 'الاعتمادات والنتائج والمهام كلها منتهية. تابع الأرقام تحت.',
      chip: { label: 'صفر معلّق', tone: 'ok' },
      action: { label: 'الدارسون', onClick: `State.setTab('students_group')` }
    }],
    statsItems: isAssistant ? [
      { value: active.length, label: 'دارس في نطاقك' },
      { value: pendingNotes, label: 'نوتة جاهزة للمراجعة' },
      { value: atRisk, label: 'تحت حد الحضور' },
      { value: assignedTasks, label: 'مهام أُسندت إليك' }
    ] : [
      { value: active.length, label: 'دارسًا حاليًا' },
      { value: servants.length, label: 'خادم إعداد خدام' },
      { value: pendingApprovals, label: 'اعتماد معلّق' },
      { value: atRisk, label: 'حالة تحتاج متابعة' }
    ],
    extras: `${termStatusCard}${typeof indicatorActionsCard === 'function' ? indicatorActionsCard('اختصارات سريعة', [
      { label: 'أعمال السنة', icon: '⚡', onClick: toStudents('coursework') },
      { label: 'مركز الحالات والمهام', icon: '📌', onClick: `State.setTab('cases_tasks')` },
      { label: 'التقارير والتصدير', icon: '🖨️', onClick: `State.setTab('reports')` }
    ]) : ''}${renderServiceManagerOtherIndicators(students, servants)}`
  });
}

function renderServiceManagerOverview(students, servants) {
  const active = students.filter(s => s.archived !== true);
  /* طلبات تنتظر الإرسال (مسودة) أو المتابعة (أُعيدت للتعديل)، والمهام العاجلة */
  const requests = Array.isArray(AppData.approvalRequests) ? AppData.approvalRequests : [];
  const awaitingAction = requests.filter(r => r && ['draft', 'returned'].includes(r.status)).length;
  const today = new Date().toISOString().slice(0, 10);
  const urgentTasks = (Array.isArray(AppData.tasks) ? AppData.tasks : []).filter(t => t
    && !['completed', 'cancelled', 'archived', 'ended', 'paused'].includes(t.status)
    && (t.priority === 'urgent' || t.priority === 'important'
      || (t.dueDate && String(t.dueDate).slice(0, 10) <= today))).length;

  return `
    <div class="stats-grid">
      ${indicatorCard({ icon: '👥', num: `${active.length} / ${servants.length}`, lbl: 'دارس وخادم', onClick: `State.setTab('students_group')`, title: 'الدارسون النشطون والخدام' })}
      ${indicatorCard({ icon: '📨', num: awaitingAction, lbl: 'طلبات تنتظر الإرسال أو المتابعة', onClick: `State.setTab('cases_tasks')` })}
      ${indicatorCard({ icon: '📌', num: urgentTasks, lbl: 'مهام عاجلة', onClick: `State.setTab('cases_tasks')` })}
      ${indicatorActionsCard('اختصارات سريعة', [
        { label: 'إضافة دارس', icon: '➕', variant: 'btn-gold', onClick: 'openAddStudentModal()' },
        { label: 'تسجيل الحضور', icon: '📋', onClick: `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','attendance');State.setTab('students_group')` }
      ])}
    </div>
    ${renderServiceManagerOtherIndicators(students, servants)}
  `;
}

/* مؤشرات ثانوية: نفس البطاقات القابلة للنقر، مفصولة لتستعملها الشاشة الرئيسية
   بلا تكرار الأرقام نفسها مرتين في شاشة واحدة. */
function renderServiceManagerOtherIndicators(students, servants) {
  const active = students.filter(s => s.archived !== true);
  const reEnrollList = active.filter(s => RE_ENROLLMENT_STATUSES.includes(s.status));
  const graduatesCount = (AppData.graduates || []).length || students.filter(s => ['متخرج', 'خريج'].includes(s.status)).length;
  const attList = active.map(s => AttendanceEngine.calculate(AppData.attendance || [], s.id));
  const attHeld = attList.filter(a => a.held > 0);
  const avgAtt = attHeld.length ? Math.round((attHeld.reduce((s, a) => s + Number(a.percentage || 0), 0) / attHeld.length) * 10) / 10 : 0;
  const atRisk = attList.filter(a => a.held > 0 && a.eligible !== 'مؤهل').length;
  const evalsCount = (AppData.evaluations || []).length;
  const examsCount = (AppData.exams || []).length;
  const notesCount = (AppData.visitationNotes || []).filter(n => n.type === 'spiritualDaily').length;
  const openTasks = (Array.isArray(AppData.tasks) ? AppData.tasks : []).filter(t => !['completed', 'cancelled', 'archived'].includes(t.status)).length;
  return `
    <div class="section-header">مؤشرات أخرى</div>
    <div class="stats-grid">
      <div class="stat-card clickable-stat" onclick="State.setTab('re_enrollment')">
        <div class="icon">🔄</div><div class="num">${reEnrollList.length}</div><div class="lbl">إعادة الدارسين والعائدون</div>
      </div>
      <div class="stat-card clickable-stat" onclick="State.setDashTab('students_group_tab','graduates');State.setTab('students_group')">
        <div class="icon">🎓</div><div class="num">${graduatesCount}</div><div class="lbl">خريجو إعداد خدام</div>
      </div>
      <div class="stat-card clickable-stat" onclick="State.setTab('cases_tasks')">
        <div class="icon">📋</div><div class="num">${avgAtt}%</div><div class="lbl">متوسط الحضور (${atRisk} حالة متابعة)</div>
      </div>
      <div class="stat-card clickable-stat" onclick="State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','coursework');State.setTab('students_group')">
        <div class="icon">📝</div><div class="num">${evalsCount} / ${examsCount}</div><div class="lbl">أعمال السنة / الامتحانات</div>
      </div>
      <div class="stat-card clickable-stat" onclick="State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','spiritual');State.setTab('students_group')">
        <div class="icon">📔</div><div class="num">${notesCount}</div><div class="lbl">النوتة الروحية</div>
      </div>
      <div class="stat-card clickable-stat" onclick="State.setTab('system')">
        <div class="icon">⚙️</div><div class="num">${Helpers.escapeHtml(AppData.settings?.currentTerm || 'الترم الأول')}</div><div class="lbl">${Helpers.escapeHtml(AppData.settings?.academicYear || '—')} • إدارة النظام (${openTasks} مهام)</div>
      </div>
    </div>
  `;
}

/* أيقونات خطية للصفوف: من عائلة واحدة، لا إيموجي ملوّن وسط جدول. */
const V4_ROW_ICONS = {
  task: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M9 12h6M9 16h4"/></svg>',
  announce: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>'
};

/* ملخص إعادة الدارسين: الشاشة ورأسها يقرآن القائمة نفسها، فلا يختلف الرقم بينهما. */
function reEnrollmentSummary(students) {
  const active = (students || []).filter(s => s && s.archived !== true);
  const list = active.filter(s => RE_ENROLLMENT_STATUSES.includes(s.status));
  return {
    list,
    returning: list.filter(s => ['عائد للدراسة', 'عائد'].includes(s.status)),
    repeating: list.filter(s => s.status === 'معيد'),
    deferred: list.filter(s => ['مؤجل', 'منقطع', 'مستمع'].includes(s.status)),
    applicants: list.filter(s => ['متقدم', 'في انتظار المقابلة'].includes(s.status))
  };
}

/* لون الحالة: العائد والمعيد قرار اتُّخذ، والمنتظر قرار لم يُتخذ بعد. */
const RE_ENROLLMENT_TONES = {
  'عائد للدراسة': 'navy', 'عائد': 'navy', 'معيد': 'navy',
  'مؤجل': 'warn', 'مستمع': 'warn', 'متقدم': 'warn', 'في انتظار المقابلة': 'warn',
  'منقطع': '', 'منسحب': '', 'غير نشط': ''
};

/* الترم السابق للترم الجاري من تقويم الترمات نفسه: الذي قبله في الترتيب الزمني،
   أو آخر ترم انتهى تاريخه إن كان الجاري غير مُدرج. لا يُخترع ترم. */
function previousTermFor(termKey) {
  const rows = (typeof TermSettings !== 'undefined' && typeof TermSettings.catalogWithDates === 'function')
    ? TermSettings.catalogWithDates().filter(row => row && row.id)
    : (((typeof AppData !== 'undefined' && AppData.settings && AppData.settings.termCatalog) || []).filter(row => row && row.id));
  if (!rows.length) return null;
  const sorted = rows.slice().sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')));
  const currentKey = termKey || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
  const index = sorted.findIndex(row => String(row.id) === String(currentKey));
  if (index > 0) return sorted[index - 1];
  const today = new Date().toISOString().slice(0, 10);
  const ended = sorted.filter(row => row.endDate && String(row.endDate) < today && String(row.id) !== String(currentKey));
  return ended.length ? ended[ended.length - 1] : null;
}

/* زر «بيانات الترم السابق»: نتيجة الترم السابق كما يحسبها محرك النتيجة نفسه،
   فلا يوجد حساب ثانٍ للشاشة، والقرار يبقى في ملف الدارس. */
function openPreviousTermData(studentId) {
  const student = [...(typeof AppData !== 'undefined' ? (AppData.students || []) : []), ...(typeof AppData !== 'undefined' ? (AppData.graduates || []) : [])]
    .find(item => item && String(item.id) === String(studentId));
  if (!student || typeof showModal !== 'function') return;
  const term = previousTermFor(typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
  const label = term ? [term.termLabel || term.term, term.academicYear].filter(Boolean).join(' — ') : '';
  const termCard = term && typeof renderTermResultCard === 'function' ? renderTermResultCard(student, term.id) : '';
  /* ترم بلا أي سجل لهذا الدارس لا يُعرض بحكم: الغياب ليس حكمًا، وغياب السجل ليس رسوبًا. */
  const inTerm = list => (Array.isArray(list) ? list : []).some(row => row
    && String(row.studentId) === String(studentId)
    && String(row.termId || row.term || '') === String(term && term.id));
  const hasRecords = term ? (inTerm(AppData.attendance) || inTerm(AppData.exams) || inTerm(AppData.visitationNotes)) : false;
  const body = !term
    ? '<div class="info-msg">لا ترم سابق مسجَّل في تقويم الترمات، فلا بيانات تُعرض.</div>'
    : (!hasRecords
      ? '<div class="info-msg">لا سجلات محفوظة لهذا الدارس في هذا الترم، فلا حكم ولا نسبة تُعرض.</div>'
      : (termCard || '<div class="info-msg">لم تُحسب نتيجة هذا الترم بعد، فلا بيانات تُعرض.</div>'));
  showModal(`<h3 class="modal-title">بيانات الترم السابق${label ? ` — ${Helpers.escapeHtml(label)}` : ''}</h3>
    <div class="card-note" style="margin-bottom:10px">بيانات ${Helpers.escapeHtml(student.name || '')} في الترم السابق كما سُجّلت. القرار يُكتب من ملف الدارس بعد قراءتها.</div>
    ${body}
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`);
}

function renderServiceManagerReEnrollment(students) {
  const summary = reEnrollmentSummary(students);
  const rows = summary.list.map(s => ({
    cells: [
      `<div class="nm">${Helpers.escapeHtml(s.name || '—')}</div><div class="sm"><code>${Helpers.escapeHtml(s.id || '')}</code></div>`,
      `<div>${Helpers.escapeHtml(s.studyBook || s.class || '—')}</div>${(s.trainingYear || s.academicYear) ? `<div class="sm">${Helpers.escapeHtml(s.trainingYear || s.academicYear)}</div>` : ''}`,
      `دفعة ${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}`,
      UI.chip({ label: s.status || '—', tone: RE_ENROLLMENT_TONES[s.status] ?? '' }),
      `<div class="table-actions">
        ${UI.button({ label: 'بيانات الترم السابق', variant: 'ghost', onClick: `openPreviousTermData('${Helpers.escapeHtml(s.id)}')`, title: 'نتيجة الترم السابق وحضوره قبل قرار الاستمرار' })}
        ${typeof openEditStudentModal === 'function'
          ? UI.button({ label: 'تحديث الحالة', onClick: `openEditStudentModal('${Helpers.escapeHtml(s.id)}')` })
          : UI.button({ label: 'عرض', onClick: `State.setTab('students_group')` })}
      </div>`
    ]
  }));

  return `
    ${UI.stats([
      { value: summary.returning.length, label: 'عائدون للدراسة' },
      { value: summary.repeating.length, label: 'معيدون' },
      { value: summary.deferred.length, label: 'مؤجلون / منقطعون / مستمعون' },
      { value: summary.applicants.length, label: 'متقدمون / انتظار مقابلة' }
    ], 'style="align-items:stretch"')}
    <div class="card">
      ${UI.cardHead({
        title: 'من يستمر إلى الترم القادم',
        note: 'القرار لا يُكتب من هنا: كل صف يفتح ملف الدارس، وحالته تُحدَّث من ملفه بسجلها وتاريخها.',
        actions: UI.button({ label: 'فتح سجل الدارسين الكامل', onClick: `State.setTab('students_group')` })
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({
        columns: [
          { label: 'الدارس', width: 'auto' },
          { label: 'الكتاب والسنة', width: '190px' },
          { label: 'الدفعة', width: '130px' },
          { label: 'الحالة', width: '140px' },
          { label: '', width: '280px' }
        ],
        rows,
        empty: (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
          icon: '🔄',
          title: 'لا توجد حالات إعادة قيد أو تأجيل حالياً',
          message: 'يظهر هنا الدارسون بحالات (عائد للدراسة، معيد، مؤجل، منقطع، مستمع، متقدم).'
        }) : '')
      })}
    </div>
  `;
}

/* ملخص الحالات والمهام: حالات الحضور دون الأهلية، والنوتة المنتظرة، والمهام المفتوحة. */
function casesTasksSummary(students) {
  const active = (students || []).filter(s => s && s.archived !== true);
  const delayed = active.filter(s => {
    const att = AttendanceEngine.calculate(AppData.attendance, s.id);
    return att.held > 0 && att.eligible !== 'مؤهل';
  });
  const pendingNotes = (AppData.visitationNotes || []).filter(n => n.type === 'spiritualDaily' && n.reviewStatus !== 'approved');
  const openTasks = (Array.isArray(AppData.tasks) ? AppData.tasks : []).filter(t => !['completed', 'cancelled', 'archived'].includes(t.status));
  /* المتأخرة: ما انقضى موعده أو وُسم متأخرًا، من الحقول المحفوظة نفسها. */
  const today = new Date().toISOString().slice(0, 10);
  const overdue = openTasks.filter(task => task.status === 'overdue'
    || (task.dueDate && String(task.dueDate).slice(0, 10) < today));
  return { delayed, pendingNotes, openTasks, overdue };
}

/* حبّة حالة المهمة: منشورة أو جارية أو متأخرة، من نفس مفردات مركز الإعلانات والمهام. */
const CASE_TASK_TONES = { draft: 'warn', published: 'navy', in_progress: 'navy', paused: 'warn', overdue: 'bad', completed: 'ok', ended: '', cancelled: '', archived: '' };

function renderServiceManagerCasesAndTasks(students) {
  const summary = casesTasksSummary(students);
  const { delayed, openTasks } = summary;
  const taskLabels = (typeof NotificationTaskCenter !== 'undefined' && NotificationTaskCenter.TASK_STATUS_LABELS) || {};
  const dateLabel = value => (value && typeof DateFmt !== 'undefined' ? DateFmt.arabic(value) : '');
  const goCommunications = `State.setDashTab('approvals_tasks_tab','communications');State.setTab('approvals_tasks')`;

  const taskRows = openTasks.slice(0, 8).map(task => {
    const actions = (typeof NotificationTaskCenter !== 'undefined' && typeof NotificationTaskCenter.renderTaskActions === 'function')
      ? NotificationTaskCenter.renderTaskActions(task, State.currentUser) : '';
    const hasActions = actions && actions !== '<small>—</small>';
    const detail = [
      task.createdByName ? `أنشأها ${task.createdByName}` : 'بلا مسؤول',
      task.dueDate ? `تستحق ${dateLabel(task.dueDate)}` : 'بلا موعد'
    ].join(' · ');
    return `<div class="row">
      <div class="dot">${V4_ROW_ICONS.task}</div>
      <div><div class="t">${Helpers.escapeHtml(task.title || '—')}</div><div class="d">${Helpers.escapeHtml(detail)}</div></div>
      <div class="a">${UI.chip({ label: taskLabels[task.status] || task.status || '—', tone: CASE_TASK_TONES[task.status] ?? '' })}${hasActions ? `<details class="row-more"><summary aria-label="إجراءات المهمة">⋯</summary><div class="row-more-body">${actions}</div></details>` : ''}</div>
    </div>`;
  }).join('');

  const caseRows = delayed.slice(0, 20).map(s => {
    const att = AttendanceEngine.calculate(AppData.attendance, s.id);
    return {
      cells: [
        `<div class="nm">${Helpers.escapeHtml(s.name)}</div><div class="sm"><code>${Helpers.escapeHtml(s.id)}</code></div>`,
        Helpers.escapeHtml(s.studyBook || '—'),
        `${att.percentage}%`,
        UI.chip({ label: att.eligible || '—', tone: 'bad' }),
        `<div class="table-actions">
          ${UI.iconAction({ name: 'add', label: 'إسناد مهمة', onClick: `assignCaseTaskForStudent('${Helpers.escapeHtml(s.id)}')` })}
          ${UI.iconAction({ name: 'up', label: 'تصعيد للأب الكاهن', onClick: `escalateCaseToPriest('${Helpers.escapeHtml(s.id)}')` })}
        </div>`
      ]
    };
  });

  return `
    ${UI.stats([
      { value: openTasks.length, label: 'مهام مفتوحة' },
      { value: summary.overdue.length, label: 'مهام متأخرة' },
      { value: delayed.length, label: 'حالات حضور دون الأهلية' }
    ], 'style="align-items:stretch"')}
    <div class="card">
      ${UI.cardHead({
        title: 'المهام',
        note: 'كل مهمة لها مسؤول وموعد. الإجراء على المهمة يُسجَّل باسم من فعله وسببه.',
        actions: UI.button({ label: 'إدارة الإعلانات والمهام', onClick: goCommunications })
      })}
      <div class="gold-line"></div>
      ${openTasks.length ? `<div class="rows">${taskRows}</div>` : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
        icon: '📌',
        title: 'لا مهام مفتوحة',
        message: 'كل المهام مكتملة أو ملغاة. إنشاء المهام من تبويب الإعلانات والمهام.'
      }) : '')}
    </div>
    <div class="card">
      ${UI.cardHead({
        title: 'الحالات الاستثنائية والمتأخرة',
        note: 'حالات انعقدت لها محاضرات ولم تبلغ نسبة الأهلية: مهمة متابعة، أو تصعيد إلى الأب الكاهن.'
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({
        columns: [
          { label: 'الدارس', width: 'auto' },
          { label: 'الكتاب', width: '140px' },
          { label: 'نسبة الحضور', width: '120px' },
          { label: 'الحالة', width: '130px' },
          { label: 'الإجراءات', width: '300px' }
        ],
        rows: caseRows,
        empty: (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({ icon: '✅', title: 'لا توجد حالات متأخرة', message: 'كل الدارسين ضمن نسبة الأهلية المطلوبة.' }) : '')
      })}
    </div>
  `;
}

/* الإعلانات والمهام كما تُرى من شاشة المواعيد: أحدث ما نُشر وأُسند، وإدارتها في تبويبها. */
function renderDatesAnnouncementsCard() {
  const announcements = Array.isArray(AppData.announcements) ? AppData.announcements : [];
  const tasks = Array.isArray(AppData.tasks) ? AppData.tasks : [];
  const annLabels = (typeof NotificationTaskCenter !== 'undefined' && NotificationTaskCenter.ANNOUNCEMENT_STATUS_LABELS) || {};
  const taskLabels = (typeof NotificationTaskCenter !== 'undefined' && NotificationTaskCenter.TASK_STATUS_LABELS) || {};
  const dateLabel = value => (value && typeof DateFmt !== 'undefined' ? DateFmt.arabic(value) : '');
  const goCommunications = `State.setDashTab('approvals_tasks_tab','communications');State.setTab('approvals_tasks')`;
  const ANN_TONES = { draft: 'warn', published: 'ok', paused: 'warn', ended: '', archived: '' };

  const rows = [
    ...announcements.slice(0, 3).map(ann => ({
      icon: '📢',
      title: ann.title || '—',
      detail: [
        ann.createdByName ? `أنشأه ${ann.createdByName}` : '',
        ann.publishedAt ? `نُشر ${dateLabel(ann.publishedAt)}` : 'لم يُنشر بعد'
      ].filter(Boolean).join(' · '),
      chip: { label: annLabels[ann.status] || ann.status || '—', tone: ANN_TONES[ann.status] ?? '' }
    })),
    ...tasks.filter(t => t.status !== 'archived').slice(0, 3).map(task => ({
      icon: '📌',
      title: task.title || '—',
      detail: [
        task.createdByName ? `أنشأها ${task.createdByName}` : 'بلا مسؤول',
        task.dueDate ? `تستحق ${dateLabel(task.dueDate)}` : 'بلا موعد'
      ].join(' · '),
      chip: { label: taskLabels[task.status] || task.status || '—', tone: CASE_TASK_TONES[task.status] ?? '' }
    }))
  ];

  if (!rows.length) return '';

  return `<div class="card">
    ${UI.cardHead({
      title: 'الإعلانات والمهام',
      note: 'أحدث ما نُشر وأُسند. الإنشاء والتعديل والإيقاف في تبويب الإعلانات والمهام.',
      actions: UI.button({ label: 'إدارة الإعلانات والمهام', onClick: goCommunications })
    })}
    <div class="gold-line"></div>
    <div class="rows">${rows.map(row => `<div class="row">
      <div class="dot">${row.icon === '📌' ? V4_ROW_ICONS.task : V4_ROW_ICONS.announce}</div>
      <div><div class="t">${Helpers.escapeHtml(row.title)}</div><div class="d">${Helpers.escapeHtml(row.detail)}</div></div>
      <div class="a">${UI.chip(row.chip)}${UI.button({ label: 'إدارة', onClick: goCommunications })}</div>
    </div>`).join('')}</div>
  </div>`;
}

function assignCaseTaskForStudent(studentId) {
  const student = (AppData.students || []).find(s => String(s.id) === String(studentId));
  if (!student || typeof NotificationTaskCenter === 'undefined') return;
  try {
    const created = NotificationTaskCenter.createTask(State.currentUser, {
      title: `متابعة حضور الدارس: ${student.name || student.id}`,
      description: `يرجى متابعة حالة الغياب/الأهلية للدارس (${student.studyBook || '—'} - دفعة ${Helpers.studyBatch(student) || '—'}).`,
      requiredActionType: 'attendance_review',
      targetUids: [student.uid || student.id].filter(Boolean),
      sourceRef: { collection: 'students', docId: student.id },
      publishNow: true
    });
    /* «تم» بعد تأكيد الخادم فقط: المهمة التي تُعرض ثم تختفي أسوأ من رسالة خطأ */
    Promise.resolve(created && created.write).then(() => {
      if (typeof showToast === 'function') showToast(`📌 تم إنشاء مهمة متابعة للدارس ${student.name}`);
      if (typeof renderApp === 'function') renderApp();
    }).catch(error => {
      if (typeof showToast === 'function') showToast(error?.message || 'تعذر إسناد المهمة', 'error');
      if (typeof renderApp === 'function') renderApp();
    });
  } catch (e) {
    if (typeof showToast === 'function') showToast(e.message || 'تعذر إسناد المهمة', 'error');
  }
}

function escalateCaseToPriest(studentId) {
  /* القرار نفسه هو الأثر في هذا النوع، فلا شيء يُرسل للاعتماد. الأب الكاهن يقرر
     هنا مباشرة؛ لو رفع طلبًا لما وجد من يعتمده. */
  if (typeof Helpers !== 'undefined' && Helpers.isFatherPriest(State.currentUser?.data || {})) {
    return showToast('لا شيء يُرسل للاعتماد في هذه الحالة: قرارك هو السجل. سجّل القرار من شاشة الحالة.', 'warning');
  }
  const student = (AppData.students || []).find(s => String(s.id) === String(studentId));
  if (!student || typeof ApprovalCenter === 'undefined') return;
  const att = AttendanceEngine.calculate(AppData.attendance || [], student.id);
  let request;
  try {
    request = ApprovalCenter.submitRequest(State.currentUser, {
      operationType: 'exception_case',
      operationLabel: `تصعيد حالة حضور استثنائية: ${student.name || student.id}`,
      senderUnit: 'مركز الحالات والمهام',
      scope: { classGroups: [Helpers.studyBatch(student)].filter(Boolean) },
      targetRef: { collection: 'students', studentId: student.id },
      payloadSnapshot: { studentId: student.id, name: student.name, attendancePercent: att.percentage, eligible: att.eligible, consecutive: att.consecutive }
    });
  } catch (e) {
    if (typeof showToast === 'function') showToast(e.message || 'تعذر تصعيد الحالة', 'error');
    return;
  }
  if (typeof ApprovalCenter.whenSaved !== 'function') {
    if (typeof showToast === 'function') showToast(`⛪ تم تصعيد حالة ${student.name} إلى مركز اعتمادات الأب الكاهن`);
    return;
  }
  if (typeof showToast === 'function') showToast('⏳ جارٍ تصعيد الحالة...', 'info');
  ApprovalCenter.whenSaved(request.id).then(result => {
    if (typeof showToast !== 'function') return;
    showToast(result.state === 'saved'
      ? `⛪ تم تصعيد حالة ${student.name} إلى مركز اعتمادات الأب الكاهن`
      : ApprovalCenter.sendOutcomeMessage(result).text,
      result.state === 'saved' ? 'success' : 'warning');
    if (typeof renderApp === 'function') renderApp();
  }).catch(e => {
    if (typeof showToast === 'function') showToast(e.message || 'تعذر تصعيد الحالة', 'error');
    if (typeof renderApp === 'function') renderApp();
  });
}

function renderServiceManagerDelegationsAndAudit() {
  const uData = State.currentUser?.data || {};
  const mayReadRequests = typeof Helpers !== 'undefined' && Helpers.canReadAuthorizationRequests(uData);
  const mayReadAudit = typeof Helpers !== 'undefined' && Helpers.canReadSensitiveAuditLogs(uData);
  const requests = mayReadRequests ? (AppData.authorizationRequests || []) : [];
  const auditLogs = mayReadAudit ? (AppData.sensitiveAuditLogs || []) : [];
  const notForRole = (icon, title) => (typeof AppShell !== 'undefined'
    ? AppShell.renderEmptyState({ icon, title, message: 'هذا القسم غير متاح لدورك الحالي. يظهر لأمين خدمة إعداد خدام والأب الكاهن.' })
    : `<div class="warn-msg">${Helpers.escapeHtml(title)}: غير متاح لدورك الحالي.</div>`);
  return `
    <div class="card">
      <div class="flex-between"><div class="card-title">🛡️ التفويضات وطلبات الصلاحيات</div><button class="btn btn-sm btn-outline" onclick="State.setTab('servants_group');State.setDashTab('servants_group_tab','roles')">إدارة التكليفات</button></div>
      <div class="gold-line"></div>
      ${!mayReadRequests ? notForRole('🛡️', 'طلبات التفويض') : requests.length ? `<div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr><th>الطلب</th><th>المقدم</th><th>الحالة</th><th>التاريخ</th></tr></thead>
        <tbody>${requests.slice(0, 15).map(r => `<tr>
          <td data-label="الطلب">${Helpers.escapeHtml(r.type || r.dutyKey || 'طلب تفويض')}</td>
          <td data-label="المقدم">${Helpers.escapeHtml(r.requesterName || r.requestedBy || '—')}</td>
          <td data-label="الحالة"><span class="badge badge-info">${Helpers.escapeHtml(r.status || '—')}</span></td>
          <td data-label="التاريخ">${Helpers.escapeHtml(Helpers.formatDateTime(r.createdAt))}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : AppShell.renderEmptyState({ icon: '🛡️', title: 'لا توجد طلبات تفويض', message: 'ستظهر طلبات التفويض هنا عند إنشائها.' })}
    </div>
    <div class="card">
      <div class="card-title">📜 سجل العمليات الحساسة</div><div class="gold-line"></div>
      ${!mayReadAudit ? notForRole('📜', 'سجل العمليات الحساسة') : auditLogs.length ? `<div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr><th>العملية</th><th>المستخدم</th><th>التوقيت</th></tr></thead>
        <tbody>${auditLogs.slice(0, 15).map(l => `<tr>
          <td data-label="العملية">${Helpers.escapeHtml(l.action || '—')}</td>
          <td data-label="المستخدم">${Helpers.escapeHtml(l.actorName || l.actorUid || '—')}</td>
          <td data-label="التوقيت">${Helpers.escapeHtml(Helpers.formatDateTime(l.createdAt))}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : AppShell.renderEmptyState({ icon: '📜', title: 'لا توجد عمليات مسجلة', message: 'سجل العمليات الحساسة فارغ حالياً.' })}
    </div>
  `;
}

/* صف تبويبات واحد: التبويبات والتبويبات الفرعية في شريط واحد منظّم. */
function renderManagerScreenTabs(groupDef, tabs, activeTabKey, subTabs, activeSubKey) {
  return ''; /* التنقل من القائمة الشجرية وحدها؛ المحتوى يتبع نفس المفاتيح */
}

function renderManagerScreenTabsLegacy(groupDef, tabs, activeTabKey, subTabs, activeSubKey) {
  if (typeof UI !== 'undefined' && typeof UI.segmented === 'function') {
    const subItems = subTabs.map(t => ({ key: t.key, label: UI.shortTabLabel ? UI.shortTabLabel(t) : t.label }));
    if (subItems.length && tabs.length > 1) {
      return UI.segmented({
        items: [...tabs.map(t => ({ key: t.key, label: UI.shortTabLabel ? UI.shortTabLabel(t) : t.label })), ...subItems],
        size: 'sm',
        className: 'compact',
        active: subItems.some(t => t.key === activeSubKey) ? activeSubKey : activeTabKey,
        onSelect: key => (subItems.some(t => t.key === key)
          ? `State.setDashTab('${groupDef.key}_${activeTabKey}_sub','${key}')`
          : `State.setDashTab('${groupDef.key}_tab','${key}')`)
      });
    }
    if (subItems.length) {
      return UI.segmented({ items: subItems, active: activeSubKey, onSelect: key => `State.setDashTab('${groupDef.key}_${activeTabKey}_sub','${key}')`, size: 'sm', className: 'compact' });
    }
  }
  return tabs.length > 1 ? renderNestedTabs(tabs, activeTabKey, key => `State.setDashTab('${groupDef.key}_tab','${key}')`) : '';
}
