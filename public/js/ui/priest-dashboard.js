/* ============================================================
   FATHER PRIEST DASHBOARD (لوحة الأب الكاهن - المرحلة 3)
   ============================================================ */
const PRIEST_NAV = [
  { key: 'priest_home', label: 'القرارات المطلوبة', icon: '⚖️' },
  { key: 'priest_overview', label: 'نظرة عامة', icon: '📊' },
  {
    key: 'students_group', label: 'الدارسون', icon: '👨‍🎓',
    tabs: [
      {
        key: 'active_students', label: 'الدارسون الحاليون', icon: '👥',
        subTabs: [
          { key: 'students_data', label: 'بيانات الدارسين', icon: '📇' },
          { key: 'attendance', label: 'الحضور', icon: '📋' },
          { key: 'coursework', label: 'أعمال السنة', icon: '⚡' },
          { key: 'spiritual', label: 'النوتة الروحية', icon: '📔' },
          { key: 'exams', label: 'الامتحانات', icon: '🎓' },
          { key: 'term_standing', label: 'أداء الترم', icon: '📈' },
          { key: 'term_performance', label: 'قياس الأداء العام', icon: '📊' }
        ]
      },
      { key: 'performance_oversight', label: 'الأداء الأكاديمي والروحي', icon: '📈' },
      { key: 'exceptions', label: 'النتائج والحالات الاستثنائية', icon: '⚠️' }
    ]
  },
  {
    key: 'servants_group', label: 'الخدام', icon: '👨‍🏫',
    tabs: [
      { key: 'directory', label: 'بيانات الخدام', icon: '📇' },
      { key: 'roles', label: 'توزيع أدوار الخدمة', icon: '🧭' }
    ]
  },
  {
    key: 'approvals_tasks', label: 'الاعتمادات والمهام', icon: '✅',
    tabs: [
      { key: 'approvals', label: 'مركز الاعتمادات الموحد', icon: '✅' },
      { key: 'important_dates', label: 'مواعيد هامة', icon: '📅' },
      { key: 'communications', label: 'الإعلانات والمهام', icon: '📢' }
    ]
  },
  {
    key: 'reports', label: 'مركز التقارير', icon: '🖨️',
    tabs: [
      { key: 'reports_center', label: 'التقارير', icon: '🖨️' },
      { key: 'decisions_log', label: 'سجل القرارات', icon: '📜' },
      { key: 'change_log', label: 'سجل التغيير', icon: '📝' }
    ]
  },
  { key: 'system', label: 'إعدادات النظام', icon: '⚙️' },
  { key: 'account', label: 'الحساب والإعدادات', icon: '🔑' },
  { key: 'help', label: 'مركز المساعدة', icon: '❓' }
];

/* الهيدر يعكس الشاشة المفتوحة، لا دور صاحبه: عنوانها وحده، وبلا اسم حساب تجريبي */
function priestHeader(groupDef, pendingCount, displayName, screen = null, tabDef = null, subDef = null) {
  /* الشاشة التي أُعيد بناؤها تُعلن رأسها بنفسها (نفس المكوّنات المشتركة في كل الأدوار). */
  if (screen) return screen;
  const titles = {
    priest_home: { title: '⚖️ القرارات المطلوبة', subtitle: 'ما يحتاج قرارك اليوم في شاشة واحدة.' },
    priest_overview: { title: '📊 نظرة عامة', subtitle: 'أرقام الخدمة وتوزيعاتها.' },
    students_group: { title: '👨‍🎓 الدارسون', subtitle: 'بياناتهم وأداؤهم وحالاتهم.' },
    servants_group: { title: '👨‍🏫 الخدام', subtitle: 'بياناتهم وأدوارهم.' },
    approvals_tasks: { title: '✅ الاعتمادات والمهام', subtitle: 'مركز الاعتمادات والمواعيد والإعلانات.' },
    reports: { title: '🖨️ مركز التقارير', subtitle: 'التقارير وسجل القرارات.' },
    system: { title: '⚙️ إعدادات الخدمة', subtitle: 'الترم والسياسات والمواد والقوائم.' },
    account: { title: '🔑 الحساب والإعدادات', subtitle: 'بياناتك وكلمة المرور.' },
    help: { title: '❓ مركز المساعدة', subtitle: 'شرح النظام في مكان واحد.' }
  };
  /* اسم الشاشة المفتوحة هو عنوانها: البند الفرعي، ثم التبويب، ثم اسم المجموعة.
     بلا ذلك كانت شاشة فرعية تُعلن عنوان أول تبويب في المجموعة. */
  const openLabel = subDef?.label || tabDef?.label;
  const picked = openLabel
    ? { title: openLabel, subtitle: titles[groupDef?.key]?.subtitle || '' }
    : (titles[groupDef?.key] || { title: `☩ ${displayName}`, subtitle: '' });
  return {
    title: picked.title,
    subtitle: picked.subtitle,
    badgeHtml: groupDef?.key === 'priest_home' || groupDef?.key === 'approvals_tasks'
      ? (pendingCount > 0
        ? `<span class="badge badge-danger">${ArCount.count(pendingCount, 'request', 'pending')}</span>`
        : '<span class="badge badge-success">لا توجد اعتمادات معلقة</span>')
      : ''
  };
}

/* ============================================================
   لوحة الأب الكاهن (V5.0) — القرارات أولًا.
   كل قرار بطاقة واحدة: سببه، ومن يتأثر به، ومنذ متى هو معلّق، وإلى أين
   يُراجَع ويُعتمد. الأرقام العامة في عمود جانبي وشريط أسفل الصفحة، فلا
   تُزاحم القرارات في أول ما يُقرأ. ولا رقم هنا يُخترع: ما لا نعرفه يُقال
   عنه «—» أو لا يُعرض.
   ============================================================ */

/* أيقونة محروسة: الشاشة تعمل في أي حاوية، والقائمة هي مصدر الرسم */
const priestIcon = icon => (typeof navIconHtml === 'function' ? navIconHtml(icon) : `<span aria-hidden="true">${icon}</span>`);

/* عدّ عربي محروس: الشاشة تعمل في أي حاوية، ولو لم يكن العدّاد محمّلًا يُكتب الرقم */
const priestNumber = value => (typeof ArCount !== 'undefined' ? ArCount.number(value) : String(value));
const priestCount = (value, noun) => (typeof ArCount !== 'undefined' ? ArCount.label(value, noun) : String(value));
const priestRatio = (value, total, noun) => (typeof ArCount !== 'undefined' ? ArCount.ratio(value, total, noun) : `${value} / ${total}`);

/* أيام بصيغة عربية سليمة. الأرقام غربية كبقية الشاشات. */
function priestDaysLabel(count) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  if (n === 0) return 'اليوم';
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومان';
  if (n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

/* صيغة عربية سليمة للمدة: «منذ ساعتين» لا «منذ 2 ساعة». */
function priestAgoLabel(count, one, two, few, many) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  if (n === 1) return one;
  if (n === 2) return two;
  if (n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

/* «منذ 3 ساعات» من وقت رفع حقيقي: لا زمن يُكتب بلا مصدر. */
function priestSince(value) {
  const at = Date.parse(String(value || ''));
  if (!Number.isFinite(at)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (minutes < 2) return 'الآن';
  if (minutes < 60) return `منذ ${priestAgoLabel(minutes, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `منذ ${priestAgoLabel(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
  return `منذ ${priestDaysLabel(Math.round(hours / 24))}`;
}

/* صيغة الحقول الناقصة: «حقل واحد ناقص» لا «حقل واحد ناقصة» */
function priestMissingLabel(count) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  if (n === 1) return 'حقل واحد ناقص';
  if (n === 2) return 'حقلان ناقصان';
  if (n <= 10) return `${n} حقول ناقصة`;
  return `${n} حقلًا ناقصًا`;
}

/* عدد القرارات: الصيغة تتبع العدد */
function priestDecisionCountLabel(count) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  if (!n) return 'لا قرارات معلّقة';
  if (n === 1) return 'قرار واحد معلّق';
  if (n === 2) return 'قراران معلّقان';
  if (n <= 10) return `${n} قرارات معلّقة`;
  return `${n} قرارًا معلّقًا`;
}

/* الترم الجاري والقادم من تقويم الترمات: بطاقة العمود الجانبي تقرأ منهما. */
function priestTermPair() {
  const list = (typeof TermSettings !== 'undefined' && typeof TermSettings.catalog === 'function')
    ? TermSettings.catalog().filter(term => term && term.id) : [];
  const startOf = term => {
    const at = Date.parse(`${String(term?.startDate || '').slice(0, 10)}T00:00:00`);
    return Number.isFinite(at) ? at : null;
  };
  const endOf = term => {
    const at = Date.parse(`${String(term?.endDate || '').slice(0, 10)}T23:59:59`);
    return Number.isFinite(at) ? at : null;
  };
  const now = Date.now();
  const running = list.find(term => { const start = startOf(term); const end = endOf(term); return start && end && now >= start && now <= end; }) || null;
  const next = list
    .filter(term => { const start = startOf(term); return start && start > now; })
    .sort((a, b) => startOf(a) - startOf(b))[0] || null;
  return { running, next };
}

/* عمود جانبي: سطر لكل رقم، بلا شرح. */
function priestSideCard({ title, badge = '', rows = [], meter = null, note = '', action = null }) {
  const lines = (rows || []).filter(Boolean)
    .map(row => `<div class="line"><span class="sub-note">${Helpers.escapeHtml(row.label)}</span><b>${row.html || Helpers.escapeHtml(row.value)}</b></div>`)
    .join('');
  const meterHtml = meter
    ? `<div class="term-meter"><span style="width:${Math.max(0, Math.min(100, meter.percent))}%"></span></div>
       <div class="footnote">${Helpers.escapeHtml(meter.label)}</div>`
    : '';
  const actionHtml = action
    ? `<div class="mt-2">${UI.button({ label: action.label, icon: action.icon || '', variant: action.variant || 'primary', onClick: action.onClick, size: 'sm' })}</div>`
    : '';
  return `<div class="card side-card">
    ${UI.cardHead({ title, actions: badge })}
    <div class="gold-line"></div>
    <div class="lines">${lines}</div>
    ${meterHtml}
    ${note ? `<div class="footnote mt-2">${Helpers.escapeHtml(note)}</div>` : ''}
    ${actionHtml}
  </div>`;
}

/* بطاقة قرار: سبب، أثر، حالة، وإلى أين يُراجَع. لا قرار يُعتمد من هنا بنقرة
   واحدة: الاعتماد يقع في شاشته بعد عرض التفاصيل، والزر هنا يفتحها. */
/* بطاقة واحدة تُفتح من الطابور: نفس البطاقة التي كانت تُعرض، لكن عند الطلب */
function priestOpenDecisionCard(index) {
  const store = (typeof window !== 'undefined') ? window : globalThis;
  const items = Array.isArray(store.__priestDecisions) ? store.__priestDecisions : [];
  if (typeof DecisionQueue === 'undefined') return;
  DecisionQueue.open(items, index);
}

function priestDecisionCard(item) {
  const actions = (item.actions || []).filter(Boolean).map(action =>
    UI.button({
      label: action.label,
      icon: action.icon || '',
      variant: action.variant || 'ghost',
      onClick: action.onClick,
      size: 'sm'
    })).join(' ');
  return `<div class="card decision-card">
    ${UI.cardHead({
      title: `${priestIcon(item.icon || '⚖️')} ${Helpers.escapeHtml(item.title)}`,
      note: item.why || '',
      actions: UI.chip({ label: item.badge || 'مطلوب', tone: item.tone || 'gold' })
    })}
    <div class="gold-line"></div>
    ${item.impact ? `<div class="decision-impact">${item.impact}</div>` : ''}
    <div class="decision-foot">
      <span class="footnote">${Helpers.escapeHtml(item.state || '')}</span>
      <div class="acts">${actions}</div>
    </div>
  </div>`;
}

function renderPriestHome(students, servants, u, pendingApprovalsCount) {
  const active = (students || []).filter(s => s && s.archived !== true);
  const attList = active.map(s => AttendanceEngine.calculate(AppData.attendance || [], s.id));
  const atRisk = attList.filter(a => a.held > 0 && a.eligible !== 'مؤهل').length;
  const resultsAwaiting = active.reduce((sum, student) => sum + (Array.isArray(student.academicTerms)
    ? student.academicTerms.filter(term => ['under_review', 'pending_approval', 'correction_requested'].includes(term.resultStatus)).length
    : 0), 0);
  const pendingExams = (AppData.exams || []).filter(e => ['under_review', 'pending_approval', 'correction_requested'].includes(e.resultStatus)).length;
  const termsWithChanges = (typeof TermSettings !== 'undefined' && typeof TermSettings.catalog === 'function')
    ? TermSettings.catalog().filter(term => Boolean(TermSettings.draftVersion(term.id))).length : 0;
  const approvedResults = active.reduce((sum, student) => sum + (Array.isArray(student.academicTerms)
    ? student.academicTerms.filter(term => term.resultStatus === 'approved').length
    : 0), 0);
  const pendingRequests = (typeof ApprovalCenter !== 'undefined' && typeof ApprovalCenter.getPendingRequests === 'function')
    ? ApprovalCenter.getPendingRequests()
    : (AppData.approvalRequests || []).filter(r => r.status === 'submitted');

  const ctx = typeof UI.termContext === 'function' ? UI.termContext() : { week: 0, totalWeeks: 0, termLabel: '' };
  const todayLabel = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const weekText = ctx.week
    ? `الأسبوع ${ctx.week}${ctx.totalWeeks ? ` من ${ctx.totalWeeks}` : ''}`
    : (ctx.notStarted ? 'الترم لم يبدأ بعد' : '');

  const toStudents = sub => `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','${sub}');State.setTab('students_group')`;
  /* الانتقال لإعدادات النظام لازم يغيّر الشاشة نفسها قبل القسم:
     تغيير التبويب الداخلي وحده كان يترك الأب الكاهن على لوحته والزرار يبان ميتًا. */
  const toSettings = unitId => `State.setTab('system');SettingsCentre.openUnit('${unitId}')`;

  /* القرارات: كل ما ينتظر توقيعه، كل واحد بسببه وأثره. */
  const decisions = [];
  pendingRequests.slice(0, 3).forEach(request => {
    const scope = request.scope || {};
    const affected = Number(scope.students || scope.affected || 0);
    decisions.push({
      icon: '✅',
      title: request.operationLabel || 'طلب اعتماد',
      why: `${request.requesterName || 'أمين الخدمة'} — ${priestSince(request.submittedAt) || 'مرفوع'}`,
      impact: affected
        ? `<b>يؤثر على:</b> ${priestCount(affected, 'student')} وسجلاتهم في الترم.`
        : `<b>يؤثر على:</b> ${Helpers.escapeHtml(String(scope.summary || 'سجلات الترم والاعتماد النهائي'))}.`,
      state: request.senderUnit ? `مرفوع من ${request.senderUnit}` : '',
      tone: 'gold',
      actions: [
        { label: 'راجع واعتمد', icon: '✔️', variant: 'primary', onClick: `State.setDashTab('approvals_tasks_tab','approvals');State.setTab('approvals_tasks')` },
        { label: 'سجل القرارات', onClick: `State.setDashTab('reports_tab','decisions_log');State.setTab('reports')` }
      ]
    });
  });
  const requestCovers = word => pendingRequests.some(request => String(request.operationLabel || '').includes(word));
  if ((resultsAwaiting > 0 || pendingExams > 0) && !requestCovers('نتائج')) {
    const total = resultsAwaiting + pendingExams;
    decisions.push({
      icon: '📝',
      title: 'اعتماد نتائج الترم',
      why: `${priestCount(total, 'record')} نتيجة محفوظة تنتظر توقيعك قبل أن تدخل حساب الترم.`,
      impact: `<b>يؤثر على:</b> شهادات ${priestCount(active.length, 'student')} وترقية الكتاب للدفعة.`,
      state: pendingExams ? `${pendingExams} درجة امتحان تحت المراجعة` : 'كل النتائج محفوظة وتنتظر الاعتماد',
      tone: 'gold',
      actions: [
        { label: 'راجع النتائج', icon: '📄', variant: 'primary', onClick: toStudents('exams') },
        { label: 'التفاصيل', onClick: toStudents('term_standing') }
      ]
    });
  }
  if (termsWithChanges > 0 && !requestCovers('سياسات')) {
    const draftTerm = TermSettings.catalog().find(term => Boolean(TermSettings.draftVersion(term.id)));
    decisions.push({
      icon: '⚙️',
      title: `اعتماد سياسات ${draftTerm?.termLabel || 'الترم'}`,
      why: 'نسخة معدّلة من سياسات الترم محفوظة كمسودة ولم تُعتمد.',
      impact: '<b>يؤثر على:</b> حساب النتائج والغياب وشرط دخول الامتحان من أول يوم في الترم.',
      state: `مسودة — ${priestSince(TermSettings.draftVersion(draftTerm?.id)?.savedAt || TermSettings.draftVersion(draftTerm?.id)?.createdAt) || 'لم تُعتمد'}`,
      tone: 'gold',
      actions: [
        /* «قارن» كان بلا شاشة مقارنة: زرار يودّي على الفاضي يُشال، والمسودة تبان في شاشة السياسات */
        { label: 'راجع السياسات', icon: '📜', variant: 'primary', onClick: toSettings('policies') }
      ]
    });
  }
  const pair = priestTermPair();
  const upcoming = pair.next || pair.running;
  if (upcoming && typeof SettingsAcademic !== 'undefined' && typeof SettingsAcademic.reviewChecks === 'function') {
    const checks = SettingsAcademic.reviewChecks(upcoming) || [];
    const missing = checks.filter(item => !item.ok);
    if (missing.length) {
      decisions.push({
        icon: '📚',
        title: `استكمال إعداد ${upcoming.termLabel || 'الترم القادم'}`,
        why: missing.map(item => item.label).slice(0, 2).join(' · '),
        impact: `<b>يؤثر على:</b> بدء التشغيل على الترم — ${priestMissingLabel(missing.length)}.`,
        state: `${priestRatio(checks.length - missing.length, checks.length, 'field')} مكتملة`,
        tone: 'gold',
        actions: [
          { label: 'استكمل الإعداد', icon: '📅', variant: 'primary', onClick: toSettings('academic') },
          { label: 'المراجعة الشاملة', onClick: `State.setDashTab('system_tab','term');State.setTab('system')` }
        ]
      });
    }
  }
  if (atRisk > 0) {
    decisions.push({
      icon: '⚠️',
      title: 'حالات تحتاج نظرك',
      why: 'دارسون خارج شرط الحضور المقرر في سياسة الترم.',
      impact: `<b>يؤثر على:</b> ${priestCount(atRisk, 'student')} — أهلية دخول الامتحان.`,
      state: 'محسوبة من سجل الحضور',
      tone: 'warn',
      actions: [
        { label: 'افتح الحالات', icon: '⚠️', variant: 'primary', onClick: `State.setTab('exceptions')` },
        { label: 'التفاصيل', onClick: toStudents('attendance') }
      ]
    });
  }

  /* رقم واحد لِما ينتظر قراره: عدد البطاقات المعروضة، لا مجموع سجلات خلفها */
  const pendingDecisions = decisions.length;

  /* حالة الخدمة: أرقام من السجلات كما هي، وما لا نعرفه يُقال عنه «—». */
  const heldSum = attList.reduce((sum, a) => sum + (a.held || 0), 0);
  const presentSum = attList.reduce((sum, a) => sum + (a.present || 0), 0);
  const avgAttendance = heldSum ? Math.round((presentSum / heldSum) * 100) : null;
  const monthKey = new Date().toISOString().slice(0, 7);
  const notesThisMonth = (AppData.visitationNotes || []).filter(note => note && note.type === 'spiritualDaily'
    && String(note.noteDate || '').startsWith(monthKey)).length;
  const monthLabel = (typeof DateFmt !== 'undefined' && typeof DateFmt.monthLabel === 'function')
    ? DateFmt.monthLabel(monthKey) : monthKey;

  const serviceRows = [
    { label: 'الدارسون', value: String(active.length) },
    { label: 'الخدام', value: String((servants || []).length) },
    { label: 'حضور الترم', value: avgAttendance === null ? '—' : `${avgAttendance}%` },
    { label: 'نتائج معتمدة', value: approvedResults ? String(approvedResults) : '—' },
    { label: `نوتة ${monthLabel}`, value: notesThisMonth ? `${notesThisMonth} من ${active.length}` : '—' }
  ];

  /* الترم القادم: ما يمنع بدء التشغيل على وجهه. */
  let termSide = '';
  if (upcoming) {
    const checks = (typeof SettingsAcademic !== 'undefined' && typeof SettingsAcademic.reviewChecks === 'function')
      ? (SettingsAcademic.reviewChecks(upcoming) || []) : [];
    const done = checks.filter(item => item.ok).length;
    const startAt = Date.parse(`${String(upcoming.startDate || '').slice(0, 10)}T00:00:00`);
    const daysLeft = Number.isFinite(startAt) ? Math.ceil((startAt - Date.now()) / 86400000) : null;
    const subjectCount = (typeof TermSettings !== 'undefined' && typeof TermSettings.curriculumOf === 'function')
      ? (TermSettings.curriculumOf(upcoming.id) || []).length : 0;
    const status = (typeof TermSettings !== 'undefined' && typeof TermSettings.statusOf === 'function')
      ? TermSettings.statusOf(upcoming.id) : '';
    const statusText = status === 'approved' ? 'معتمد' : (status === 'change_pending' ? 'معتمد وفيه تعديل' : 'مسودة');
    termSide = priestSideCard({
      title: upcoming.termLabel || 'الترم القادم',
      badge: UI.chip({ label: daysLeft !== null && daysLeft > 0 ? `باقي ${priestDaysLabel(daysLeft)}` : 'جارٍ', tone: 'navy' }),
      rows: [
        { label: 'يبدأ', value: (typeof DateFmt !== 'undefined' ? DateFmt.arabic(upcoming.startDate) : upcoming.startDate) || '—' },
        { label: 'ينتهي', value: (typeof DateFmt !== 'undefined' ? DateFmt.arabic(upcoming.endDate) : upcoming.endDate) || '—' },
        { label: 'المواد', value: subjectCount ? String(subjectCount) : '—' },
        { label: 'الحالة', html: `<span class="chip ${status === 'approved' ? 'ok' : 'warn'}">${Helpers.escapeHtml(statusText)}</span>` }
      ],
      meter: checks.length
        ? { percent: Math.round((done / checks.length) * 100), label: `${priestRatio(done, checks.length, 'field')} مكتملة` }
        : null,
      action: {
        label: 'استكمل إعداد الترم',
        icon: '📅',
        onClick: `State.setTab('system');SettingsCentre.openUnit('academic')`
      }
    });
  }

  const statsItems = [
    { value: pendingDecisions, label: 'قرارات تنتظرك' },
    { value: approvedResults || '—', label: 'نتيجة معتمدة' },
    { value: active.length, label: 'دارسًا' },
    { value: (servants || []).length, label: 'خادمًا' }
  ];

  /* قائمة مرتبة أولًا: كل قرار بسببه وأولويته، والضغط يفتح بطاقته وحدها.
     البطاقات كلها معروضة معًا كانت تدفن القرار العاجل بين صفوف متساوية. */
  /* المخزن بلا افتراض وجود window: الشاشة تُرسم في اختبارات بلا متصفح */
  const priestDecisionStore = (typeof window !== 'undefined') ? window : globalThis;
  priestDecisionStore.__priestDecisions = decisions;
  const decisionsHtml = decisions.length
    ? (typeof DecisionQueue !== 'undefined'
      ? `<div class="card decision-card">
          ${UI.cardHead({ title: `${priestIcon('☩')} قرارات تنتظرك (${decisions.length})`, note: 'مرتبة بالأولوية، وكل صف يفتح بطاقته وأرقامه.' })}
          <div class="gold-line"></div>
          ${DecisionQueue.renderList(decisions, { openCard: 'priestOpenDecisionCard' })}
        </div>`
      : decisions.map(priestDecisionCard).join(''))
    : `<div class="card decision-card">
        ${UI.cardHead({ title: `${priestIcon('☩')} لا شيء ينتظر قرارك`, note: 'كل ما وصل إليك اعتُمد أو أُعيد لصاحبه.' })}
        <div class="gold-line"></div>
        <div class="decision-foot">
          <span class="footnote">صفر معلّق</span>
          <div class="acts">${UI.button({ label: 'نظرة عامة', onClick: `State.setTab('priest_overview')`, size: 'sm' })}</div>
        </div>
      </div>`;

  return `<div class="page-head">
      <div>
        <h1>لوحة الأب الكاهن</h1>
        <div class="sub">قرارات الخدمة والاعتماد النهائي</div>
      </div>
      <div class="acts">
        ${UI.chip({ label: priestDecisionCountLabel(pendingDecisions), tone: pendingDecisions ? 'gold' : 'ok' })}
        ${UI.chip({ label: todayLabel, tone: 'navy' })}
      </div>
    </div>
    <div class="v5-split">
      <div class="v5-main">
        <div class="card-head-v5"><div class="card-title">ما ينتظر قرارك</div>
          <span class="footnote">${weekText ? Helpers.escapeHtml(weekText) : ''}</span></div>
        ${decisionsHtml}
      </div>
      <div class="v5-side">
        ${priestSideCard({ title: 'حالة الخدمة', badge: UI.chip({ label: ctx.termLabel || 'الترم الجاري', tone: 'navy' }), rows: serviceRows })}
        ${termSide}
      </div>
    </div>
    ${UI.stats(statsItems)}`;
}

function renderPriestDashboard() {
  const u = State.currentUser;
  if (!u || u.type !== 'admin' || !Helpers.isFatherPriest(u.data)) return '';
  const roleDisplay = (typeof Helpers !== 'undefined' && typeof Helpers.getRoleDisplay === 'function'
    ? Helpers.getRoleDisplay(u.data) : null) || { label: 'الأب الكاهن', icon: '⛪' };
  const displayName = Helpers.escapeHtml(String(u.data?.name || roleDisplay.label));
  const students = AppData.students || [];
  const servants = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : (AppData.servants || []);
  const stored = State.getTab();
  /* اسم تبويب قديم يُترجم إلى موضعه في الشريط الجديد قبل أن يُقرأ */
  const navTarget = typeof resolveNavTarget === 'function' ? resolveNavTarget(PRIEST_NAV, stored) : null;
  if (navTarget && typeof applyNavTarget === 'function') applyNavTarget(navTarget);
  const activeGroup = navTarget ? navTarget.group : (PRIEST_NAV.some(g => g.key === stored) ? stored : 'priest_home');
  const groupDef = PRIEST_NAV.find(g => g.key === activeGroup) || PRIEST_NAV[0];
  const tabs = groupDef.tabs || [];
  const activeTabKey = tabs.length ? State.getDashTab(`${groupDef.key}_tab`, tabs[0].key) : null;
  const activeTabDef = tabs.find(t => t.key === activeTabKey);
  const subTabs = activeTabDef?.subTabs || [];
  const activeSubKey = subTabs.length ? State.getDashTab(`${groupDef.key}_${activeTabKey}_sub`, subTabs[0].key) : null;

  const pendingApprovalsCount = typeof ApprovalCenter !== 'undefined'
    ? ApprovalCenter.getPendingRequests().length
    : (AppData.authorizationRequests || []).filter(r => ['pending', 'submitted', 'under_review'].includes(r.status)).length;

  const isHome = activeGroup === 'priest_home';
  const homeHtml = isHome && typeof UI !== 'undefined' && typeof UI.homeScreen === 'function'
    ? renderPriestHome(students, servants, u, pendingApprovalsCount)
    : '';

  return `
    ${homeHtml}
    ${homeHtml ? '' : (typeof AppShell !== 'undefined' ? AppShell.renderPageHeader(priestHeader(groupDef, pendingApprovalsCount, displayName,
      (typeof UI !== 'undefined' && typeof UI.screenHead === 'function')
        ? UI.screenHead({ group: groupDef.key, tab: activeTabKey, sub: activeSubKey, students, user: u })
        : null,
      activeTabDef || null,
      (subTabs.find(item => item.key === activeSubKey) || null))) : '')}
    <div class="tab-content" id="dashTabBody">
      ${'' /* الشرايط أُزيلت: التنقل من القائمة الشجرية */}
      ${isHome ? '' : renderPriestGroupBody(groupDef.key, activeTabKey, activeSubKey, students, servants)}
    </div>
  `;
}

/* تبديل تبويب داخل اللوحة يعيد رسم جسم التبويب وحده: إعادة بناء اللوحة كلها
   تُقيّم نتيجة كل دارس وتكلّف ثوانٍ، وهي تكلفة لا علاقة لها بالتبويب المطلوب. */
function refreshPriestTabBody() {
  const host = document.getElementById('dashTabBody');
  const u = State.currentUser;
  if (!host || !u || u.type !== 'admin' || !Helpers.isFatherPriest(u.data)) return false;
  const students = AppData.students || [];
  const servants = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : (AppData.servants || []);
  const stored = State.getTab();
  /* اسم لا موضع له في الشريط: تُبنى اللوحة كلها بدل جسم لا يتغيّر */
  const navTarget = typeof resolveNavTarget === 'function' ? resolveNavTarget(PRIEST_NAV, stored) : null;
  if (!navTarget) return false;
  /* الرئيسية تُرسم خارج جسم التبويب، فجسم فارغ معناه أن الشاشة الظاهرة ليست هنا:
     تبديل الجسم وحده كان يترك الرئيسية مكانها فيبدو الزر ميتًا. */
  if (!host.innerHTML.trim()) return false;
  applyNavTarget(navTarget);
  const activeGroup = navTarget.group;
  const groupDef = PRIEST_NAV.find(g => g.key === activeGroup) || PRIEST_NAV[0];
  const tabs = groupDef.tabs || [];
  const activeTabKey = tabs.length ? State.getDashTab(`${groupDef.key}_tab`, tabs[0].key) : null;
  const activeTabDef = tabs.find(t => t.key === activeTabKey);
  const subTabs = activeTabDef?.subTabs || [];
  const activeSubKey = subTabs.length ? State.getDashTab(`${groupDef.key}_${activeTabKey}_sub`, subTabs[0].key) : null;
  host.innerHTML = `${'' /* الشرايط أُزيلت: التنقل من القائمة الشجرية */}
    ${renderPriestGroupBody(groupDef.key, activeTabKey, activeSubKey, students, servants)}`;
  /* إعادة رسم جسم التبويب وحدها لا تمر على renderApp، فتُعاد تسمية الجداول هنا */
  if (typeof labelTablesForPhone === 'function') labelTablesForPhone();
  return true;
}

function renderPriestGroupBody(group, tabKey, subKey, students, servants) {
  try {
    /* «الحالات الاستثنائية» تبويب داخل الدارسين عند الأب، وله شاشته: لا يُسلَّم لقائمة الدارسين */
    if (group === 'students_group' && (tabKey === 'exceptions' || subKey === 'exceptions')) return renderPriestExceptions(students);
    switch (group) {
      case 'priest_home': return (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.renderPriestSurface === 'function')
        ? SettingsCentre.renderPriestSurface() : '';
      case 'priest_overview': return renderPriestOverview(students, servants);
      case 'account': return renderAccountPage();
      case 'approvals': return typeof ApprovalCenter !== 'undefined' ? ApprovalCenter.renderCenter(State.currentUser) : renderPriestLegacyApprovals();
      case 'important_dates': return typeof ImportantDates !== 'undefined' ? ImportantDates.render() : '<div class="empty-state">المواعيد غير متاحة</div>';
      case 'exceptions': return renderPriestExceptions(students);
      case 'performance_oversight': return renderPriestPerformanceOversight(students);
      case 'students_group': return typeof renderAdminGroupBody === 'function' ? renderAdminGroupBody(group, tabKey, subKey, students, servants) : '';
      case 'system': return (typeof SettingsCentre !== 'undefined' ? SettingsCentre.render() : (typeof renderSystemManagement === 'function' ? renderSystemManagement() : ''));
      case 'delegations': return renderPriestDelegations();
      case 'decisions_log': return renderPriestDecisionsAndReports();
      case 'approvals_tasks': return renderApprovalsTasksBody(tabKey, students);
      case 'reports':
        if (tabKey === 'change_log') return typeof ChangeLog !== 'undefined' ? ChangeLog.render() : '';
        return tabKey === 'decisions_log'
          ? renderPriestDecisionsAndReports()
          : (typeof renderReportsCenter === 'function' ? renderReportsCenter() : '');
      case 'communications': return typeof NotificationTaskCenter !== 'undefined'
        ? NotificationTaskCenter.renderManagementView(State.currentUser)
        : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({ icon: '📢', title: 'محرك الإعلانات والمهام', message: 'سيتم تفعيل لوحة الإعلانات والمهام في المرحلة التالية.' }) : '');
      default:
        return typeof renderAdminGroupBody === 'function'
          ? renderAdminGroupBody(group, tabKey, subKey, students, servants)
          : '';
    }
  } catch (err) {
    console.error('renderPriestGroupBody error:', err);
    return typeof AppShell !== 'undefined'
      ? AppShell.renderErrorState({ title: 'تعذّر عرض هذا القسم', message: 'تعذّر عرض هذا القسم الآن. أعد المحاولة، وإن تكرر الأمر أبلغ مسؤول النظام.', detail: err?.message || String(err) })
      : `<div class="warn-msg">${Helpers.escapeHtml(err?.message || 'حدث خطأ')}</div>`;
  }
}

function renderPriestOverview(students, servants) {
  const activeStudents = students.filter(s => s.archived !== true);
  const archivedStudents = students.filter(s => s.archived === true);
  const graduatesList = Array.isArray(AppData.graduates) ? AppData.graduates : [];
  const graduatesCount = graduatesList.length || students.filter(s => ['متخرج', 'خريج'].includes(s.status)).length;
  const activeSessions = (AppData.activeSessions || []).filter(s => typeof SessionTracker !== 'undefined' && SessionTracker.isSessionActive(s)).length;
  const idleSessions = (AppData.activeSessions || []).filter(s => typeof SessionTracker !== 'undefined' && SessionTracker.isSessionIdle(s)).length;

  const attList = activeStudents.map(s => AttendanceEngine.calculate(AppData.attendance || [], s.id));
  const attWithHeld = attList.filter(a => a.held > 0);
  const avgAttendancePct = attWithHeld.length
    ? Math.round((attWithHeld.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / attWithHeld.length) * 10) / 10
    : 0;
  const atRiskStudents = activeStudents.filter((s, idx) => attList[idx].held > 0 && (attList[idx].eligible !== 'مؤهل' || attList[idx].consecutive >= 2));

  const allExams = Array.isArray(AppData.exams) ? AppData.exams : [];
  const pendingExams = allExams.filter(e => ['under_review', 'pending_approval', 'correction_requested'].includes(e.resultStatus));
  const allEvals = Array.isArray(AppData.evaluations) ? AppData.evaluations : [];

  const allSpiritualNotes = (AppData.visitationNotes || []).filter(n => n.type === 'spiritualDaily');
  const approvedSpiritualNotes = allSpiritualNotes.filter(n => n.reviewStatus === 'approved');

  const pendingApprovals = typeof ApprovalCenter !== 'undefined'
    ? ApprovalCenter.getPendingRequests()
    : (AppData.authorizationRequests || []).filter(r => ['pending', 'submitted', 'under_review'].includes(r.status));

  const isDelActive = d => (typeof AuthorizationEngine?.isDelegationActive === 'function'
    ? AuthorizationEngine.isDelegationActive(d)
    : Boolean(d && d.active === true && d.status !== 'revoked'));
  const activeDelegations = (AppData.backupDelegations || []).filter(isDelActive);

  /* ما ينتظر قراره: نتائج تحت الاعتماد، وترمات فيها تغيير على الإعدادات */
  const resultsAwaiting = activeStudents.reduce((sum, student) => sum + (Array.isArray(student.academicTerms)
    ? student.academicTerms.filter(term => ['under_review', 'pending_approval', 'correction_requested'].includes(term.resultStatus)).length
    : 0), 0);
  const termsWithChanges = (typeof TermSettings !== 'undefined' && typeof TermSettings.catalog === 'function')
    ? TermSettings.catalog().filter(term => Boolean(TermSettings.draftVersion(term.id))).length : 0;

  // توزيع الدارسين حسب الكتاب الدراسي والدفعة
  const byBook = {};
  const byBatch = {};
  activeStudents.forEach(s => {
    const book = s.studyBook || s.class || 'غير محدد';
    const batch = Helpers.studyBatch(s) || 'غير محدد';
    byBook[book] = (byBook[book] || 0) + 1;
    byBatch[batch] = (byBatch[batch] || 0) + 1;
  });

  const quickActions = typeof AppShell !== 'undefined' ? AppShell.renderQuickActions([
    { label: `مركز الاعتمادات (${pendingApprovals.length})`, icon: '✅', variant: 'btn-primary', onClick: `State.setTab('approvals')` },
    { label: `الحالات الاستثنائية (${atRiskStudents.length})`, icon: '⚠️', variant: 'btn-gold', onClick: `State.setTab('exceptions')` },
    { label: 'إدارة الدارسين', icon: '👨‍🎓', onClick: `State.setTab('students_group')` },
    { label: 'إدارة الخدام', icon: '👨‍🏫', onClick: `State.setTab('servants_group')` },
    { label: 'التقارير وسجل القرارات', icon: '📜', onClick: `State.setTab('decisions_log')` }
  ]) : '';

  const renderBarRows = (entries, emptyText) => {
    const sorted = Object.entries(entries).sort((a, b) => b[1] - a[1]);
    if (!sorted.length) return `<div class="text-muted">${emptyText}</div>`;
    const total = activeStudents.length || 1;
    return sorted.map(([label, count]) => {
      const pct = Math.round((count / total) * 100);
      return `
        <div class="dist-row" onclick="State.setTab('students_group')">
          <div class="dist-row-head"><span>${Helpers.escapeHtml(label)}</span><strong>${count} (${pct}%)</strong></div>
          <div class="dist-bar-track"><div class="dist-bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join('');
  };

  const termSettingsPanel = (typeof TermSettingsUI !== 'undefined' && typeof TermSettingsUI.renderPendingCard === 'function')
    ? TermSettingsUI.renderPendingCard()
    : '';

  /* أرقام الخدمة وتوزيعاتها: أول ما يقرأه الأب الكاهن، ثم بقية المؤشرات تحته.
     كل رقم هنا مقروء من السجلات كما هي؛ ولا رقم يُحسب هنا ليقترب من الشاشة المرسومة. */
  const listeners = activeStudents.filter(s => s.status === 'مستمع').length;
  const bookEntries = Object.entries(byBook).sort((a, b) => b[1] - a[1]);
  const batchEntries = Object.entries(byBatch).sort((a, b) => b[1] - a[1]);
  const sumLine = entries => entries.map(([, count]) => count).join('+');
  const notesApprovalPct = allSpiritualNotes.length
    ? Math.round((approvedSpiritualNotes.length / allSpiritualNotes.length) * 100)
    : 0;
  const distributionCard = (title, entries, emptyText) => UI.linesCard({
    title,
    rows: entries.map(([label, count]) => ({ label, value: priestCount(count, 'student') })),
    footnote: entries.length ? `${sumLine(entries)} = ${activeStudents.length}` : emptyText
  });
  const otherIndicators = [
    { label: `الدارسون النشطون${archivedStudents.length ? ` (+${archivedStudents.length} مؤرشف)` : ''}`, value: activeStudents.length, onClick: `State.setDashTab('students_group_tab','active_students');State.setTab('students_group')` },
    { label: 'خريجو إعداد خدام', value: graduatesCount, onClick: `State.setDashTab('students_group_tab','graduates');State.setTab('students_group')` },
    { label: 'الخدام والمسؤولون', value: servants.length, onClick: `State.setTab('servants_group')` },
    { label: `متصل الآن (${idleSessions} خامل)`, value: activeSessions },
    { label: 'نتائج تنتظر الاعتماد', value: resultsAwaiting, onClick: `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','exams');State.setTab('students_group')` },
    { label: 'أعمال السنة / الامتحانات', value: `${allEvals.length} / ${allExams.length}`, onClick: `State.setDashTab('students_group_tab','active_students');State.setDashTab('students_group_active_students_sub','exams');State.setTab('students_group')` },
    { label: `النوتة الروحية (${approvedSpiritualNotes.length} معتمدة)`, value: allSpiritualNotes.length, onClick: `State.setTab('performance_oversight')` },
    { label: 'تغييرات على إعدادات الترم', value: termsWithChanges, onClick: `State.setTab('system')` }
  ];
  const overviewTop = typeof UI !== 'undefined' ? `
    ${UI.stats([
      { value: activeStudents.length, label: 'دارسًا حاليًا' },
      { value: servants.length, label: 'خادمًا' },
      { value: listeners, label: 'مستمعون' },
      /* الشاشة المرسومة تضع هنا «نتيجة ترم سابق»، ولا رقم لها في السجلات؛
         يُحتفظ بمؤشر الشاشة نفسه في مكانه بدل رقم لا يُحسب. */
      { value: pendingApprovals.length, label: 'طلب اعتماد منتظر' }
    ], 'style="align-items:stretch"')}
    <div class="grid-2">
      ${distributionCard('التوزيع حسب الكتاب', bookEntries, 'لا توجد بيانات كتب حالياً')}
      ${distributionCard('التوزيع حسب الدفعة', batchEntries, 'لا توجد بيانات دفعات حالياً')}
    </div>
    <div class="card">
      ${UI.cardHead({ title: 'أرقام الترم', note: 'كل رقم محسوب مرة واحدة من السجلات نفسها، ويُقرأ في التقارير كما هو.' })}
      <div class="gold-line"></div>
      <div class="grid3">
        <div><div class="sub-note">متوسط الحضور</div><div class="big">${avgAttendancePct}%</div></div>
        <div><div class="sub-note">نوتة معتمدة</div><div class="big">${notesApprovalPct}%</div></div>
        <div><div class="sub-note">دارسون تحت حد الحضور</div><div class="big">${atRiskStudents.length}</div></div>
      </div>
    </div>
    <div class="card">
      ${UI.cardHead({ title: 'مؤشرات أخرى', note: 'كل سطر يفتح شاشته.' })}
      <div class="gold-line"></div>
      <div class="lines lines-2">${otherIndicators.map(row => `<div class="line clickable-line" onclick="${row.onClick}"><span>${Helpers.escapeHtml(row.label)}</span><b>${Helpers.escapeHtml(String(row.value))}</b></div>`).join('')}</div>
    </div>` : '';

  return `
    ${quickActions}
    ${termSettingsPanel}
    ${overviewTop}
    <div class="grid-2">
      <div class="card">
        ${typeof UI !== 'undefined' ? UI.cardHead({ title: 'أحدث طلبات الاعتماد', actions: UI.button({ label: 'عرض الكل', onClick: `State.setTab('approvals')` }) }) : '<div class="card-title">⏳ أحدث طلبات الاعتماد</div>'}
        <div class="gold-line"></div>
        ${pendingApprovals.length ? pendingApprovals.slice(0, 5).map(req => `
          <div class="notif-item unread">
            <div class="notif-item-title">${Helpers.escapeHtml(req.operationLabel || req.operationType || req.type || 'طلب اعتماد')}</div>
            <div class="notif-item-msg">مقدم الطلب: ${Helpers.escapeHtml(req.requestedByName || req.requesterName || '—')}</div>
          </div>
        `).join('') : AppShell.renderEmptyState({ icon: '✅', title: 'لا توجد طلبات منتظرة', message: 'جميع طلبات الاعتماد تمت مراجعتها.' })}
      </div>
      <div class="card">
        ${typeof UI !== 'undefined' ? UI.cardHead({ title: 'التفويضات النشطة', note: 'تفويضات النسخ الاحتياطي المسجَّلة' }) : '<div class="card-title">🛡️ التفويضات النشطة</div>'}
        <div class="gold-line"></div>
        ${activeDelegations.length ? activeDelegations.slice(0, 5).map(d => `
          <div class="notif-item">
            <div class="notif-item-title">${Helpers.escapeHtml(d.delegateName || d.servantName || d.delegateUid || 'مفوض')}</div>
            <div class="notif-item-msg">ينتهي في: ${Helpers.escapeHtml(Helpers.formatDate(d.validUntil || d.endDateTs))}</div>
          </div>
        `).join('') : AppShell.renderEmptyState({ icon: '🛡️', title: 'لا توجد تفويضات نشطة', message: 'لم يتم تفعيل تفويضات استثنائية حالياً.' })}
      </div>
    </div>
  `;
}

function renderPriestLegacyApprovals() {
  const pending = (AppData.authorizationRequests || []).filter(r => ['pending', 'submitted', 'under_review'].includes(r.status));
  return `<div class="card">
    <div class="card-title">✅ طلبات الاعتماد المنتظرة</div><div class="gold-line"></div>
    ${pending.length ? `<div class="table-wrap"><table class="table-responsive-cards"><thead><tr><th>المعرف</th><th>النوع</th><th>المقدم</th><th>الحالة</th></tr></thead><tbody>
      ${pending.map(r => `<tr><td data-label="المعرف"><code>${Helpers.escapeHtml(r.id)}</code></td><td data-label="النوع">${Helpers.escapeHtml(r.type || 'طلب صلاحية')}</td><td data-label="المقدم">${Helpers.escapeHtml(r.requesterName || r.requestedBy || '—')}</td><td data-label="الحالة"><span class="badge badge-warning">${Helpers.escapeHtml(r.status)}</span></td></tr>`).join('')}
    </tbody></table></div>` : AppShell.renderEmptyState({ icon: '✅', title: 'لا توجد طلبات معلقة', message: 'كل الطلبات تمت مراجعتها.' })}
  </div>`;
}

function renderPriestExceptions(students) {
  const atRisk = students.filter(s => s.archived !== true).map(s => ({
    student: s,
    att: AttendanceEngine.calculate(AppData.attendance, s.id)
  })).filter(item => item.att.held > 0 && (item.att.eligible !== 'مؤهل' || item.att.consecutive >= 2));
  const pendingExams = (AppData.exams || []).filter(e => ['under_review', 'pending_approval', 'correction_requested'].includes(e.resultStatus));
  const corrections = pendingExams.filter(e => e.resultStatus === 'correction_requested');
  /* السبب أرقام السجل نفسها، والحالة تحمل اسم السجل نفسه («مؤهل» / «غير مؤهل»)
     كما في نصف النتائج: لا اسم ثانٍ لحالة واحدة. */
  const reasonOf = att => [
    `${att.percentage}% حضور`,
    att.consecutive >= 2 ? `${att.consecutive} غياب متتالٍ` : ''
  ].filter(Boolean).join(' · ');
  const studentNameOf = e => {
    if (e.studentName) return e.studentName;
    const student = (AppData.students || []).find(s => String(s.id) === String(e.studentId));
    return student?.name || e.studentId || '—';
  };
  const studentRow = (name, id) => `<div class="nm">${Helpers.escapeHtml(name)}</div><div class="sm"><code>${Helpers.escapeHtml(id || '')}</code></div>`;

  /* حالات الحضور والنتائج في جدول واحد: كل صف سببه في وسطه، والقرار في مركز الاعتمادات. */
  const caseRows = [
    ...atRisk.map(({ student, att }) => ({
      cells: [
        studentRow(student.name, student.id),
        Helpers.escapeHtml(reasonOf(att)),
        typeof UI !== 'undefined'
          ? UI.chip({ label: att.eligible, tone: att.eligible !== 'مؤهل' ? 'bad' : 'warn' })
          : Helpers.escapeHtml(att.eligible)
      ]
    })),
    ...pendingExams.map(e => {
      const subject = Helpers.getSubjectLabel(e.subject, e.subjectLabel);
      const score = (e.score === undefined || e.score === null || e.score === '') ? '' : String(e.score);
      /* اسم الحالة واحد في الشاشة كلها: نص السجل نفسه، لا كلمة ثانية بجانبه. */
      const statusLabel = RESULT_STATUSES[e.resultStatus] || e.resultStatus;
      const reason = subject === '—'
        ? `نتيجة بلا مادة مسجَّلة${score ? `: ${score}` : ''} · ${statusLabel}`
        : (score ? `نتيجة ${subject}: ${score} · ${statusLabel}` : `بلا درجة في مادة ${subject} · ${statusLabel}`);
      return {
        cells: [
          studentRow(studentNameOf(e), e.studentId),
          Helpers.escapeHtml(reason),
          typeof UI !== 'undefined'
            ? UI.chip({ label: RESULT_STATUSES[e.resultStatus] || e.resultStatus, tone: e.resultStatus === 'correction_requested' ? 'bad' : 'warn' })
            : Helpers.escapeHtml(RESULT_STATUSES[e.resultStatus] || e.resultStatus)
        ]
      };
    })
  ];

  /* البطاقة تسمّي الحالة بما يسمّيه السجل: اسم واحد للحالة الواحدة في الشاشة. */
  const pendingStatuses = [...new Set(pendingExams.map(e => e.resultStatus))];
  const pendingCardLabel = pendingStatuses.length === 1
    ? `نتائج ${RESULT_STATUSES[pendingStatuses[0]] || pendingStatuses[0]}`
    : 'نتائج تنتظر قرارًا';

  if (typeof UI === 'undefined') return '';

  return `
    ${UI.stats([
      { value: atRisk.length, label: 'حالات تحتاج قرارًا في الحضور' },
      { value: pendingExams.length, label: pendingCardLabel },
      { value: corrections.length, label: 'طلبات تصحيح مفتوحة' }
    ], 'style="grid-template-columns:repeat(3,1fr);align-items:stretch"')}
    <div class="card">
      ${UI.cardHead({
        title: 'الحالات الاستثنائية',
        note: 'كل حالة سببها مكتوب بجانبها، والقرار فيها يُسجَّل من مركز الاعتمادات باسم من اتخذه وتاريخه.'
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({
        columns: [
          { label: 'الدارس', width: 'auto' },
          { label: 'السبب', width: '380px' },
          { label: 'الحالة', width: '170px' }
        ],
        rows: caseRows,
        empty: AppShell.renderEmptyState({ icon: '🎉', title: 'لا توجد حالات استثنائية', message: 'جميع الدارسين والنتائج ضمن الحدود المقررة.' })
      })}
    </div>
  `;
}



function renderPriestPerformanceOversight(students) {
  const active = students.filter(s => s.archived !== true);
  const notesCount = (AppData.visitationNotes || []).filter(n => n.type === 'spiritualDaily').length;
  const approvedNotesCount = (AppData.visitationNotes || []).filter(n => n.type === 'spiritualDaily' && n.reviewStatus === 'approved').length;
  return `
    <div class="stats-grid">
      <div class="stat-card"><div class="icon">📔</div><div class="num">${notesCount}</div><div class="lbl">إجمالي النوتة المسجلة</div></div>
      <div class="stat-card"><div class="icon">✅</div><div class="num">${approvedNotesCount}</div><div class="lbl">نوتة معتمدة</div></div>
    </div>
    ${typeof renderTermPerformanceOverview === 'function' ? renderTermPerformanceOverview(active) : ''}
  `;
}

function renderPriestDelegations() {
  const delegations = AppData.backupDelegations || [];
  return `<div class="card">
    <div class="flex-between"><div class="card-title">🛡️ إدارة التفويضات</div><button class="btn btn-sm btn-outline" onclick="State.setTab('servants_group');State.setDashTab('servants_group_tab','roles')">🧭 توزيع أدوار الخدمة</button></div>
    <div class="gold-line"></div>
    ${delegations.length ? `<div class="table-wrap"><table class="table-responsive-cards">
      <thead><tr><th>المفوض</th><th>النطاق</th><th>من</th><th>إلى</th><th>الحالة</th></tr></thead>
      <tbody>${delegations.map(d => {
        const active = typeof AuthorizationEngine?.isDelegationActive === 'function'
          ? AuthorizationEngine.isDelegationActive(d)
          : Boolean(d && d.active === true && d.status !== 'revoked');
        return `<tr>
          <td data-label="المفوض">${Helpers.escapeHtml(d.delegateName || d.delegateUid || 'مفوَّض غير مسجَّل')}${!d.delegateName && !d.delegateUid ? '<div><small class="text-muted">صف تاريخي بلا هوية محفوظة</small></div>' : ''}</td>
          <td data-label="النطاق">${Helpers.escapeHtml((d.scope?.classGroups || []).join('، ') || 'عام')}</td>
          <td data-label="من">${Helpers.escapeHtml(Helpers.formatDate(d.validFrom || d.startDateTs))}</td>
          <td data-label="إلى">${Helpers.escapeHtml(Helpers.formatDate(d.validUntil || d.endDateTs))}</td>
          <td data-label="الحالة"><span class="badge ${active ? 'badge-success' : 'badge-warning'}">${active ? 'ساري' : 'منتهي / معطل'}</span></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>` : AppShell.renderEmptyState({ icon: '🛡️', title: 'لا توجد تفويضات مسجلة', message: 'يمكنك إنشاء تفويضات من شاشة توزيع أدوار الخدمة.' })}
  </div>`;
}

function renderPriestDecisionsAndReports() {
  const history = Array.isArray(AppData.approvalHistory) ? AppData.approvalHistory : [];
  const audit = Array.isArray(AppData.sensitiveAuditLogs) ? AppData.sensitiveAuditLogs : [];
  return `
    <div class="card">
      <div class="card-title">📜 سجل القرارات والاعتمادات</div><div class="gold-line"></div>
      ${history.length ? `<div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr><th>الطلب</th><th>القرار</th><th>بواسطة</th><th>السبب / الملاحظات</th><th>التوقيت</th></tr></thead>
        <tbody>${history.slice(0, 20).map(h => `<tr>
          <td data-label="الطلب"><code>${Helpers.escapeHtml(h.requestId || '—')}</code></td>
          <td data-label="القرار"><span class="badge badge-info">${Helpers.escapeHtml(h.action || h.decision || '—')}</span></td>
          <td data-label="بواسطة">${Helpers.escapeHtml(h.actorName || h.actorUid || '—')}</td>
          <td data-label="السبب">${Helpers.escapeHtml(h.reason || h.notes || '—')}</td>
          <td data-label="التوقيت">${Helpers.escapeHtml(Helpers.formatDateTime(h.createdAt))}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : AppShell.renderEmptyState({ icon: '📜', title: 'سجل القرارات فارغ', message: 'ستظهر هنا قرارات الاعتماد والرفض وإعادة المراجعة فور تسجيلها.' })}
    </div>
    ${audit.length ? `<div class="card"><div class="card-title">🔐 سجل العمليات الحساسة (${audit.length})</div><div class="gold-line"></div><div class="info-msg">آخر عملية: ${Helpers.escapeHtml(audit[0]?.action || '—')} (${Helpers.escapeHtml(Helpers.formatDateTime(audit[0]?.createdAt))})</div></div>` : ''}
    ${typeof renderReportsCenter === 'function' ? renderReportsCenter() : ''}
  `;
}
