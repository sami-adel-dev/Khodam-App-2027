/* ============ Admin Dashboard ============ */
/* الهيكل الملاحي: مجموعات رئيسية ← تبويبات متداخلة ← تبويبات فرعية (Lazy) */
const ADMIN_NAV = [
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
  { key: 'reports', label: 'مركز التقارير', icon: '🖨️' },
  { key: 'system', label: 'إعدادات النظام', icon: '⚙️' },
  { key: 'help', label: 'مركز المساعدة', icon: '❓' },
  { key: 'developer_panel', label: 'لوحة المطور', icon: '🛠️' }
];

const ADMIN_LEGACY_TABS = {
  students: ['students_group', 'active_students', 'students_data'],
  graduates: ['students_group', 'active_students', 'students_data'],
  attendance: ['students_group', 'active_students', 'attendance'],
  evaluation: ['students_group', 'active_students', 'coursework'],
  notes: ['students_group', 'active_students', 'spiritual'],
  exams: ['students_group', 'active_students', 'exams'],
  term_performance: ['students_group', 'active_students', 'term_performance'],
  academic_record: ['students_group', 'active_students', 'term_performance'],
  servants: ['servants_group', 'directory', null],
  sessions: ['sessions', null, null],
  reports: ['reports', null, null],
  system: ['system', null, null]
};

function resolveAdminGroup() {
  const stored = State.getTab();
  if (stored && ADMIN_NAV.some(g => g.key === stored)) return stored;
  if (stored && ADMIN_LEGACY_TABS[stored]) {
    const [group, tab, sub] = ADMIN_LEGACY_TABS[stored];
    if (stored === 'graduates') State.studentsStatusFilter = 'graduates';
    State.activeTab[`${State.currentPage}__${group}_tab`] = tab;
    if (sub) State.activeTab[`${State.currentPage}__${group}_${tab}_sub`] = sub;
    State.activeTab[State.currentPage] = group;
    return group;
  }
  /* اسم تبويب من الشريط القديم (approvals، exceptions، evaluation) يُترجم إلى موضعه */
  const target = typeof resolveNavTarget === 'function' ? resolveNavTarget(ADMIN_NAV, stored) : null;
  if (target) { applyNavTarget(target); return target.group; }
  return ADMIN_NAV[0].key;
}

function renderNestedTabs(tabs, activeKey, onClickExpr, extraClass = '') {
  /* شريط التبويبات في الشاشات المرسومة حاوية واحدة دائرية والخيار النشط حبّة بيضاء بداخلها،
     لا حبّات متناثرة على خلفية الشاشة. */
  if (typeof UI !== 'undefined' && typeof UI.segmented === 'function') {
    return UI.segmented({
      items: tabs.map(tab => ({ key: tab.key, label: tab.label, icon: tab.icon })),
      active: activeKey,
      onSelect: key => onClickExpr(key),
      size: extraClass.includes('sub-tabs') ? 'sm' : 'md',
      className: extraClass
    });
  }
  return `<div class="tabs nested-tabs ${extraClass}">
    ${tabs.map(t => `<button class="${activeKey === t.key ? 'active' : ''}" onclick="${onClickExpr(t.key)}">${t.icon ? t.icon + ' ' : ''}${t.label}</button>`).join('')}
  </div>`;
}

function renderAdminDashboard() {
  const u = State.currentUser;
  if (!u || u.type !== 'admin') return '';
  const displayName = Helpers.escapeHtml(String(u.data?.name || 'المسؤول العام'));
  const students = AppData.students;
  const servants = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : AppData.servants;
  const activeSessions = AppData.activeSessions.filter(s => SessionTracker.isSessionActive(s)).length;
  const idleSessions = AppData.activeSessions.filter(s => SessionTracker.isSessionIdle(s)).length;

  const isDev = Helpers.isDeveloper(u);
  const isPriestOrMgr = Helpers.isFatherPriest(u.data) || Helpers.isServiceManager(u.data) || ['dev', 'developer', 'admin'].includes(u.role);
  const visibleNav = ADMIN_NAV.filter(g => {
    if (g.key === 'developer_panel') return isDev;
    if (isPriestOrMgr) return true;
    /* المطوّر يرى إعدادات النظام: الوحدة السادسة تعيش هناك، ولا معنى لبطاقة لا طريق إليها */
    if (g.key === 'system') return isDev || Helpers.canManageSystem(u.data);
    if (g.key === 'reports') return Helpers.canPrintReports(u.data);
    if (g.key === 'servants_group') return Helpers.canManageServants(u.data) || Helpers.canManageRoleAssignments(u.data) || Helpers.canRecordServantAttendance(u.data);
    if (g.key === 'sessions') return Helpers.hasMatrixPermission(u.data, 'system', 'viewAuditLog') || Helpers.hasMatrixPermission(u.data, 'audit', 'viewAuditLog');
    return true;
  });
  const orderedNav = typeof withControlWorkFirst === 'function' ? withControlWorkFirst(visibleNav, u) : visibleNav;

  const group = resolveAdminGroup();
  const groupDef = orderedNav.find(g => g.key === group) || orderedNav[0] || ADMIN_NAV[0];
  const tabs = groupDef.tabs || [];
  const activeTabKey = tabs.length ? State.getDashTab(`${group}_tab`, tabs[0].key) : null;
  const activeTabDef = tabs.find(t => t.key === activeTabKey);
  const subTabs = activeTabDef?.subTabs || [];
  const activeSubKey = subTabs.length ? State.getDashTab(`${group}_${activeTabKey}_sub`, subTabs[0].key) : null;

  const screenHead = (typeof UI !== 'undefined' && typeof UI.screenHead === 'function')
    ? UI.screenHead({ group: groupDef?.key, tab: activeTabKey, sub: activeSubKey, students, user: u })
    : null;
  const headHtml = screenHead && typeof AppShell !== 'undefined'
    ? AppShell.renderPageHeader(screenHead)
    : '';

  /* لا ترحيب ثانٍ هنا: الترحيب والأرقام في الشريط الكحلي الواحد أعلى الشاشة،
     والأرقام لأدوار المسؤولية وحدها. الشاشة تحمل رأسها من screenHead. */
  const legacyHead = '';

  /* صف تبويبات واحد: التبويبات والتبويبات الفرعية في شريط واحد منظّم. */
  /* الشرايط أُزيلت من داخل الشاشة: التنقل من القائمة الشجرية وحدها. */
  const renderScreenTabs = () => '';
  const renderScreenTabsLegacy = () => {
    const subItems = subTabs.map(t => ({ key: t.key, label: UI.shortTabLabel ? UI.shortTabLabel(t) : t.label }));
    if (typeof UI !== 'undefined' && typeof UI.segmented === 'function') {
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
  };

  return `
    ${headHtml}
    ${legacyHead}
    <div class="tab-content">
      ${(typeof renderAttendanceOwnHead === 'function') ? renderAttendanceOwnHead(groupDef.key, activeTabKey, activeSubKey, students) : ''}
      ${renderScreenTabs()}
      ${renderAdminGroupBody(groupDef.key, activeTabKey, activeSubKey, students, servants)}
    </div>
  `;
}

/* قسم يفشل لا يُسقط الشاشة: رسالة مكان القسم، وباقي اللوحة يبقى.
   إعداد ناقص لترم كان يُطفئ تبويبًا كاملًا بلا كلمة مفهومة. */
function safeGroupBody(label, render) {
  try { return render(); }
  catch (err) {
    console.error(`renderAdminGroupBody(${label}) error:`, err);
    return typeof AppShell !== 'undefined' && typeof AppShell.renderErrorState === 'function'
      ? AppShell.renderErrorState({ title: 'تعذّر عرض هذا القسم', message: 'تعذّر عرض هذا القسم الآن. أعد المحاولة، وإن تكرر الأمر أبلغ مسؤول النظام.', detail: err?.message || String(err) })
      : `<div class="warn-msg">${Helpers.escapeHtml(err?.message || 'حدث خطأ')}</div>`;
  }
}

function renderAdminGroupBody(group, tabKey, subKey, students, servants) {
  /* مركز المساعدة: كل شرح النظام في مكان واحد، مرشّح بنوع الحساب ودوره. */
  if (group === 'help') return typeof renderHelpCenter === 'function' ? renderHelpCenter() : '';
  if (group === 'students_group') {
    if (tabKey === 'graduates') return renderGraduates(students);
    return safeGroupBody(`students:${subKey}`, () => {
    switch (subKey) {
      case 'attendance': return renderAdminAttendance(students);
      case 'coursework': return renderAdminQuickEval(students);
      case 'spiritual': return renderAdminNotes();
      case 'exams': return renderAdminExams(students);
      case 'term_standing': return renderTermStandingTable(filterStudentsByClass(students), students);
      case 'term_performance': return renderTermPerformanceOverview(filterStudentsByClass(students), students);
      case 'students_data':
      default: return renderAdminStudents(students);
    }
    });
  }
  if (group === 'servants_group') {
    return safeGroupBody(`servants:${tabKey}`, () => {
      switch (tabKey) {
        case 'attendance': return renderAdminServantsAttendance();
        case 'roles': return renderAdminServantsRoles();
        case 'directory':
        default: return renderAdminServants(servants);
      }
    });
  }
  if (group === 'sessions') return renderActiveSessionsTab();
  if (group === 'reports') return safeGroupBody('reports', () => renderReportsCenter());
  if (group === 'system') return safeGroupBody('system', () => (typeof SettingsCentre !== 'undefined' ? SettingsCentre.render() : renderSystemManagement()));
  if (group === 'developer_panel') return typeof DeveloperPanel !== 'undefined' ? DeveloperPanel.render() : '';
  return '';
}

function renderActiveSessionsTab() {
  const allSessions = AppData.activeSessions;
  const activeSessions = allSessions.filter(s => SessionTracker.isSessionActive(s));
  const idleSessions = allSessions.filter(s => SessionTracker.isSessionIdle(s));
  const inactiveSessions = allSessions.filter(s => !s.isActive || (!SessionTracker.isSessionActive(s) && !SessionTracker.isSessionIdle(s)));
  
  const sortByLastSeen = (a, b) => new Date(b.lastSeen) - new Date(a.lastSeen);
  activeSessions.sort(sortByLastSeen);
  idleSessions.sort(sortByLastSeen);
  
  const renderSessionCard = (s, status) => {
    const statusLabel = status === 'active' ? '🟢 متصل الآن' : status === 'idle' ? '🟡 خامل' : '⚫ غير نشط';
    const statusClass = status === 'active' ? 'online-now' : status === 'idle' ? 'idle' : '';
    const userIcon = s.userType === 'servant' ? '👨‍🏫' : s.userType === 'admin' ? '👨‍💼' : '👨‍🎓';
    const typeLabel = s.userType === 'servant' ? 'خادم إعداد خدام' : s.userType === 'admin' ? 'مسؤول' : 'دارس';
    const isThisDevice = SessionTracker.isThisDevice(s);
    
    return `
      <div class="active-user-card ${statusClass} ${isThisDevice ? 'this-device' : ''}">
        <div class="user-header">
          <span class="user-name">${userIcon} ${Helpers.escapeHtml(s.userName)}${isThisDevice ? ' <span class="badge badge-me">📱 هذا جهازك</span>' : ''}</span>
          <span class="badge ${status === 'active' ? 'badge-success' : status === 'idle' ? 'badge-warning' : 'badge-info'}" style="${status === 'active' ? 'background:#2e7d32;color:white;' : ''}">
            ${status === 'active' ? '<span class="online-dot"></span>' : ''}${statusLabel}
          </span>
        </div>
        <div class="user-info">
          <strong>النوع:</strong> ${typeLabel} • 
          <strong>الكود:</strong> ${Helpers.escapeHtml(s.userCode || '—')}<br>
          <strong>الجهاز:</strong> ${Helpers.escapeHtml(s.deviceType || '—')}<br>
          <strong>تسجيل الدخول:</strong> ${Helpers.formatDateTime(s.loginAt)}<br>
          <strong>آخر نشاط:</strong> ${Helpers.formatTimeAgo(s.lastSeen)}
        </div>
        <div class="user-actions">
          ${status !== 'inactive' && s.isActive ? `
            ${isThisDevice ? `
              <button class="btn btn-sm btn-primary" onclick="State.logout()">🚪 خروج من هذا الجهاز</button>
            ` : `
              <button class="btn btn-sm btn-danger" onclick="forceLogoutUser('${Helpers.escapeHtml(s.id)}', '${Helpers.escapeHtml(String(s.userName || '').replace(/['"\\]/g, ''))}')">
                🚫 إخراج من النظام
              </button>
            `}
          ` : `<span class="badge badge-info">انتهت الجلسة</span>`}
        </div>
      </div>
    `;
  };
  
  return `
    <div class="active-users-section">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <h3 style="color:var(--navy);margin-bottom:6px;">👁️ مراقبة المستخدمين المتصلين</h3>
          <p class="text-muted">متابعة مباشرة لجميع المستخدمين داخل النظام</p>
        </div>
        <button class="btn btn-outline btn-sm" onclick="cleanupSessions()">🧹 تنظيف الجلسات القديمة</button>
      </div>
      
      <div class="stats-grid" style="margin-top:16px;">
        <div class="stat-card" style="border-top-color:var(--success);">
          <div class="icon">🟢</div>
          <div class="num" style="color:var(--success);">${activeSessions.length}</div>
          <div class="lbl">متصل الآن</div>
        </div>
        <div class="stat-card" style="border-top-color:var(--warning);">
          <div class="icon">🟡</div>
          <div class="num" style="color:var(--warning);">${idleSessions.length}</div>
          <div class="lbl">خامل</div>
        </div>
        <div class="stat-card" style="border-top-color:var(--info);">
          <div class="icon">📊</div>
          <div class="num" style="color:var(--info);">${allSessions.length}</div>
          <div class="lbl">إجمالي الجلسات</div>
        </div>
      </div>
    </div>
    
    ${activeSessions.length > 0 ? `
      <div class="card" style="border-right-color:var(--success);">
        <div class="card-title"><span class="online-dot"></span> المتصلون الآن (${activeSessions.length})</div>
        <div class="gold-line"></div>
        <div class="active-users-grid">
          ${activeSessions.map(s => renderSessionCard(s, 'active')).join('')}
        </div>
      </div>
    ` : ''}
    
    ${idleSessions.length > 0 ? `
      <div class="card" style="border-right-color:var(--warning);">
        <div class="card-title">🟡 الخاملون (${idleSessions.length})</div>
        <div class="gold-line"></div>
        <div class="active-users-grid">
          ${idleSessions.map(s => renderSessionCard(s, 'idle')).join('')}
        </div>
      </div>
    ` : ''}
    
    ${inactiveSessions.length > 0 ? `
      <div class="card">
        <div class="card-title">⚫ الجلسات المنتهية (${inactiveSessions.length})</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المستخدم</th><th>النوع</th><th>الكود</th><th>دخول</th><th>خروج</th><th>الحالة</th></tr></thead>
            <tbody>
              ${inactiveSessions.slice(0, 20).map(s => `
                <tr>
                  <td>${Helpers.escapeHtml(s.userName)}${SessionTracker.isThisDevice(s) ? ' <span class="badge badge-me">📱 جهازك</span>' : ''}</td>
                  <td>${s.userType === 'servant' ? '👨‍🏫 خادم إعداد خدام' : s.userType === 'admin' ? '👨‍💼 مسؤول' : '👨‍🎓 دارس'}</td>
                  <td><code class="code-badge">${Helpers.escapeHtml(s.userCode || '—')}</code></td>
                  <td>${Helpers.formatDateTime(s.loginAt)}</td>
                  <td>${s.logoutAt ? Helpers.formatDateTime(s.logoutAt) : '—'}</td>
                  <td>${s.forcedLogout ? '<span class="badge badge-danger">🚫 مُخرج</span>' : '<span class="badge badge-info">انتهت</span>'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : ''}
    
    ${allSessions.length === 0 ? `
      <div class="empty-state">
        <span class="icon">👁️</span>
        <h4>لا توجد جلسات نشطة</h4>
        <p>سيظهر هنا كل مستخدم يقوم بتسجيل الدخول</p>
      </div>
    ` : ''}
  `;
}

/* مرشّح حالة الدارس: القائمة الحالية أو الخريجون، في نفس الشاشة بدل تبويب منفصل. */
/* مرشّح حالة الدارس: القائمة الحالية أو الخريجون، في نفس الشاشة بدل تبويب منفصل. */
function renderStudentsStatusFilter() {
  const mode = State.studentsStatusFilter || 'students';
  if (typeof UI === 'undefined' || typeof UI.segmented !== 'function') return '';
  return UI.segmented({
    items: [
      { key: 'students', label: 'الدارسون', icon: '👥' },
      { key: 'graduates', label: 'الخريجون', icon: '🎓' }
    ],
    active: mode,
    onSelect: key => `State.setStudentFilter('studentsStatusFilter','${key}')`
  });
}

function renderAdminStudents(students) {
  if ((State.studentsStatusFilter || 'students') === 'graduates') return renderGraduates(students);
  const filtered = filterStudentsByClass(students);
  const search = State.activeTab['admin_students_search'] || '';
  const visible = filtered.filter(s => RankingEngine.matches(s, search));
  const actorData = State.currentUser?.data;
  const actorRole = State.currentUser?.role;
  const canCreate = Helpers.canCreateStudents(actorData) || ['dev', 'developer', 'priest', 'service_manager'].includes(actorRole);
  const canEdit = Helpers.canEditStudents(actorData) || ['dev', 'developer', 'admin', 'priest', 'service_manager'].includes(actorRole);
  const canArchive = Helpers.canArchiveOrRestore(actorData) || ['dev', 'developer'].includes(actorRole);

  const active = students.filter(s => s && s.archived !== true && s.status !== 'خريج');
  const classGroups = new Set(active.map(s => String(s.classGroup || s.batchYear || '')).filter(Boolean));
  const listeners = active.filter(s => s.status === 'مستمع').length;
  const deferred = active.filter(s => s.status === 'مؤجل').length;
  const bookFilter = State.studyBookFilter || 'all';

  /* الكتاب في قائمة واحدة: صف واحد للأدوات، والقائمة تحمل كل الكتب مهما زاد عددها */
  const bookChips = `<select class="filter-select" aria-label="الكتاب" onchange="State.setStudentFilter('studyBookFilter', this.value)">
    <option value="all"${bookFilter === 'all' ? ' selected' : ''}>كل الكتب</option>
    ${Helpers.getStudyBooks().map(book => `<option value="${Helpers.escapeHtml(book)}"${bookFilter === book ? ' selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('')}
  </select>`;

  const batchSelect = `<select class="filter-select" aria-label="الدفعة" onchange="State.setStudentFilter('batchFilter', this.value)">
    <option value="all">جميع الدفعات</option>
    ${Helpers.getBatchYears().map(year => `<option value="${year}" ${State.batchFilter === String(year) ? 'selected' : ''}>دفعة ${year}</option>`).join('')}
  </select>`;

  const rows = filtered.map((s, index) => {
    const code = String(s.id || '');
    const addedBy = Helpers.getStudentAdder(s);
    return {
      attrs: `data-search="${Helpers.escapeHtml(RankingEngine.searchText(s))}"${RankingEngine.matches(s, search) ? '' : ' hidden'}`,
      cells: [
        `<span class="sm">${index + 1}</span>`,
        `<div class="nm">${Helpers.escapeHtml(s.name)}</div><div class="sm"><code>${Helpers.escapeHtml(code)}</code>${addedBy ? ` · أضافه ${Helpers.escapeHtml(addedBy)}` : ''}</div>`,
        Helpers.escapeHtml(s.gender === 'أنثى' ? 'أنثى' : s.gender === 'ذكر' ? 'ذكر' : '—'),
        Helpers.escapeHtml(s.studyBook || s.class || '—'),
        `دفعة ${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}`,
        UI.statusChip(s.status),
        /* الإجراءات كما في التصميم القديم: ملف الدارس، تعديل، حذف — ثلاثة أزرار ظاهرة.
           زر الحذف يظهر لمن يملك الأرشفة وحدها، فمافيش زر بيفشل عند الضغط. */
        `<div class="table-actions">
          ${UI.iconAction({ name: 'open', label: 'ملف الدارس', onClick: `openStudentFile('${Helpers.escapeHtml(code)}')` })}
          ${canEdit ? UI.iconAction({ name: 'edit', label: 'تعديل البيانات', tone: 'gold', onClick: `openEditStudentModal('${Helpers.escapeHtml(code)}')` }) : ''}
          ${canArchive ? UI.iconAction({ name: 'delete', label: 'حذف الدارس (أرشفة)', tone: 'danger', onClick: `deleteStudentConfirm('${Helpers.escapeHtml(code)}')` }) : ''}
        </div>`
      ]
    };
  });

  const table = UI.dataTable({
    id: 'activeStudentsTable',
    columns: [
      { label: '#', width: '46px' },
      { label: 'الدارس', width: '230px' },
      { label: 'النوع', width: '90px' },
      { label: 'الكتاب', width: '150px' },
      { label: 'الدفعة', width: '120px' },
      { label: 'الحالة', width: '140px' },
      { label: 'إجراءات', width: '210px' }
    ],
    rows,
    emptyText: 'لا يوجد دارسون في هذا الكتاب. اختر كتابًا آخر أو أضف دارسًا جديدًا.'
  });

  const cardActions = [
    UI.button({ label: 'تصدير Excel', icon: '📊', onClick: 'exportStudentsExcel()' }),
    canArchive ? UI.button({ label: `المؤرشفون (${students.filter(s => s.archived === true).length})`, icon: '🗂️', onClick: 'openArchivedStudentsModal()' }) : ''
  ].filter(Boolean).join(' ');

  return `
    ${UI.stats([
      { value: active.length, label: 'دارسًا حاليًا' },
      { value: classGroups.size, label: 'دفعات' },
      { value: listeners, label: 'مستمعون' },
      { value: deferred, label: 'مؤجلون' }
    ])}
    ${UI.toolbar({
      search: UI.searchField({
        id: 'activeStudentsSearch',
        value: search,
        placeholder: 'الاسم أو الكود أو التليفون أو البريد',
        oninput: `filterStudentsTable(this.value, 'activeStudentsTable', 'activeStudentsCount')`
      }),
      filters: `${renderStudentsStatusFilter()}${bookChips}${batchSelect}`
    })}
    <div class="card">
      ${UI.cardHead({
        title: 'الدارسون الحاليون',
        note: 'البحث هو التنقل: تكتب اسمًا أو كودًا أو تليفونًا وتوصل، بدل ما تدور في القوائم.',
        actions: cardActions
      })}
      <div class="gold-line"></div>
      ${table}
      ${UI.pager({
        html: `عرض 1–<span id="activeStudentsCount">${visible.length}</span> من ${filtered.length}`
      })}
    </div>
  `;
}

/* ---------- الخريجون: مصدر واحد للأرقام، يقرأه الرأس وبطاقات المؤشرات والجدول ---------- */
function graduatesSummary(students) {
  const isGraduated = s => Helpers.isTrainingGraduate(s) || s.isGraduate === true || String(s.graduationName || '').includes('خريج');
  const mergedMap = new Map();
  (AppData.graduates || []).forEach(g => { if (g && g.archived !== true) mergedMap.set(g.id, g); });
  (students || []).filter(isGraduated).forEach(s => { if (s && s.archived !== true) mergedMap.set(s.id, { ...(mergedMap.get(s.id) || {}), ...s }); });
  const all = [...mergedMap.values()];
  const batchOf = s => String(s.graduationBatch || s.graduationYear || '');
  const batches = [...new Set(all.map(batchOf).filter(Boolean))];
  const pending = (AppData.graduationRequests || []).filter(row => row && row.status === 'pending');
  const currentYear = String(new Date().getFullYear());
  const thisYear = all.filter(s => batchOf(s) === currentYear).length;
  return { all, batches, pending, thisYear, currentYear };
}

/* شاشة الخريجين على تصميم 37: رأس وعدّادات وجدول واحد.
   كل عمود كان في الجدول القديم ما زال هنا: الكود ودفعة الالتحاق مع الاسم،
   وتاريخ التخرج مع الدفعة، والكتب المكتملة وبيان التخرج معًا، والحالة، والإجراءات الأربعة. */
function renderGraduates(students) {
  const summary = graduatesSummary(students);
  const batchFilter = State.graduateBatchFilter || 'all';
  const graduates = summary.all.filter(s =>
    batchFilter === 'all' ||
    String(s.graduationYear || s.graduationBatch || s.batchYear || s.classGroup || '') === batchFilter
  );
  const actorData = State.currentUser?.data;
  const actorRole = State.currentUser?.role;
  const canEdit = Helpers.canEditStudents(actorData) || ['dev', 'developer', 'admin', 'priest', 'service_manager'].includes(actorRole);
  const canRegister = canEdit && actorRole !== 'admin';
  const canArchive = Helpers.canArchiveOrRestore(actorData) || ['dev', 'developer'].includes(actorRole);
  const countOf = (value, key, state) => (typeof ArCount !== 'undefined' ? ArCount.count(value, key, state) : String(value));

  /* بطاقة رقم: الواحد والمثنى لا يُكتب معهما رقم، فتأتي الصيغة وحدها مكان الرقم */
  const stat = (value, nounKey, state) => {
    if (typeof ArCount === 'undefined') return `<div class="stat"><div class="n">${value}</div></div>`;
    const tile = ArCount.tile(value, nounKey, state);
    return tile.num
      ? `<div class="stat"><div class="n">${tile.num}</div><div class="l">${tile.text}</div></div>`
      : `<div class="stat"><div class="n phrase">${tile.text}</div></div>`;
  };
  const graduationChip = s => {
    const status = String(s.graduationStatus || '').trim();
    if (!status) return '<span class="chip">—</span>';
    const tone = status === 'مؤكد' ? 'ok' : (status === 'قيد المراجعة' ? 'warn' : '');
    return `<span class="chip ${tone}">${Helpers.escapeHtml(status)}</span>`;
  };
  const booksOf = s => (Array.isArray(s.completedBooks) ? s.completedBooks.filter(b => b && b.state === 'complete').map(b => b.book) : []);
  /* الدفعتان تُقرآن كزوج: دفعة الالتحاق مع الاسم، ودفعة التخرج في عمودها */
  const batchLabel = value => (value ? `دفعة التخرج ${Helpers.escapeHtml(value)}` : '—');

  const cardActions = [
    canRegister ? UI.button({ label: 'إضافة خريج تاريخي', icon: '🎓', onClick: 'Graduates.openForm()', title: 'سجل تاريخي لخريج أنهى الدراسة قبل النظام — بلا حساب دخول' }) : '',
    canRegister ? UI.button({ label: 'استيراد من Excel', icon: '📥', variant: 'ghost', onClick: 'Graduates.openImportDialog()', title: 'قالب مستقل للخريجين مع معاينة وفحص تكرار قبل الكتابة' }) : ''
  ].filter(Boolean).join(' ');

  const batchSelect = `<select class="filter-select" aria-label="دفعة الخريجين" onchange="State.setStudentFilter('graduateBatchFilter', this.value)">
    <option value="all"${batchFilter === 'all' ? ' selected' : ''}>جميع الدفعات</option>
    ${Helpers.getBatchYears().map(year => `<option value="${year}"${batchFilter === String(year) ? ' selected' : ''}>دفعة ${year}</option>`).join('')}
  </select>`;

  const rows = graduates.map(s => {
    const books = booksOf(s);
    const enrolment = s.originalBatchYear || s.batchYear || s.classGroup;
    return {
      attrs: `data-search="${Helpers.escapeHtml(`${s.name || ''} ${s.id || ''} ${s.email || ''}`.toLowerCase())}"`,
      cells: [
        `<div class="nm">${Helpers.escapeHtml(s.name || '—')}</div>
         <div class="sm"><code>${Helpers.escapeHtml(s.id || '—')}</code>${enrolment ? ` · دفعة الالتحاق ${Helpers.escapeHtml(enrolment)}` : ''}</div>`,
        `${batchLabel(s.graduationBatch || s.graduationYear)}${s.graduationDate ? `<div class="sm">تخرّج ${Helpers.escapeHtml(s.graduationDate)}</div>` : ''}`,
        `${Helpers.escapeHtml(s.graduationName || (s.graduationYear ? `خريج دفعة ${s.graduationYear}` : '—'))}${books.length ? `<div class="sm">${Helpers.escapeHtml(books.join(' • '))}</div>` : ''}`,
        graduationChip(s),
        `<div class="table-actions">
          <button class="btn btn-ghost btn-sm" onclick="openStudentFile('${Helpers.escapeHtml(s.id)}')" title="ملف الخريج">الملف</button>
          ${canEdit ? UI.iconAction({ name: 'edit', label: 'تعديل', tone: 'gold', onClick: `openEditStudentModal('${Helpers.escapeHtml(s.id)}')` }) : ''}
          ${UI.iconAction({ name: 'print', label: 'طباعة', onClick: `printStudentCard('${Helpers.escapeHtml(s.id)}')` })}
          ${canArchive ? UI.iconAction({ name: 'archive', label: 'أرشفة', tone: 'danger', onClick: `deleteStudentConfirm('${Helpers.escapeHtml(s.id)}')` }) : ''}
        </div>`
      ]
    };
  });

  const table = UI.dataTable({
    id: 'graduatesTable',
    columns: [
      { label: 'الخريج' },
      { label: 'الدفعة', width: '140px' },
      { label: 'الصنف', width: '175px' },
      { label: 'الحالة', width: '120px' },
      { label: 'إجراءات', width: '185px' }
    ],
    rows,
    emptyText: 'لا يوجد خريجون مطابقة للدفعة المختارة'
  });

  return `
    ${renderStudentsStatusFilter()}
    <div class="stats">
      ${stat(summary.all.length, 'graduate')}
      ${stat(summary.batches.length, 'batch')}
      ${stat(summary.pending.length, 'request', 'graduation')}
      <div class="stat"><div class="n">${typeof ArCount !== 'undefined' ? ArCount.number(summary.thisYear) : summary.thisYear}</div><div class="l">خريجو ${summary.currentYear}</div></div>
    </div>
    ${UI.toolbar({
      search: UI.searchField({
        id: 'graduatesSearch',
        placeholder: 'الاسم أو الكود',
        label: 'بحث باسم الخريج أو الكود',
        oninput: `filterStudentsTable(this.value, 'graduatesTable', 'graduatesCount')`
      }),
      filters: batchSelect
    })}
    <div class="card">
      ${UI.cardHead({
        title: 'الخريجون',
        note: 'الخريج يُفتح بملفه الخاص لا بملف الدارس، وسجله الأكاديمي يبقى كاملًا بكل ترماته.',
        actions: cardActions
      })}
      <div class="gold-line"></div>
      ${table}
      ${UI.pager({ html: `عرض 1–<span id="graduatesCount">${graduates.length}</span> من ${countOf(summary.all.length, 'graduate')}` })}
    </div>
    ${typeof Graduates !== 'undefined' && typeof Graduates.renderGraduationRequests === 'function' ? Graduates.renderGraduationRequests(State.currentUser) : ''}`;
}

/* ---------- مرشّح الخدام المشترك: بحث بالاسم/الكود/الهاتف + نوع الحساب ---------- */
const STAFF_FILTER_PLACEHOLDER = 'الاسم / الكود / الهاتف / الأدوار / الدفعات';

function getStaffAccountStatusKey(staff) {
  if (staff?.accountStatus === 'suspended' || (staff?.active === false && staff?.accountStatus !== 'pending')) return 'suspended';
  if (staff?.accountStatus === 'pending') return 'pending';
  return 'active';
}

function staffMatchesFilters(staff, haystack, search, type, status = 'all') {
  const typeOk = !type || type === 'all' || Helpers.getStaffAccountType(staff) === type;
  const statusOk = !status || status === 'all' || getStaffAccountStatusKey(staff) === status;
  return typeOk && statusOk && RankingEngine.matchesText(haystack, search);
}

/* شريط البحث والفلترة نفسه في بيانات الخدام وحضور الخدام وتوزيع الأدوار. */
function renderStaffFilters({ searchId, typeId, statusId = '', countId, tableId, searchKey, typeKey, statusKey = '', search, type, status = 'all', visible, total, placeholder }) {
  const call = `filterStaffTable('${tableId}','${searchKey}','${typeKey}','${statusKey}')`;
  return `
      <div class="filters-bar">
        <div class="search-box filter-item">
          <label>بحث</label>
          <input id="${searchId}" type="search" value="${Helpers.escapeHtml(search)}" placeholder="${placeholder || STAFF_FILTER_PLACEHOLDER}" oninput="${call}">
        </div>
        <div class="form-group filter-item" style="max-width:240px;">
          <label>نوع الحساب</label>
          <select id="${typeId}" onchange="${call}">
            <option value="all">الكل</option>
            ${Helpers.getStaffAccountTypeOptions().map(option => `<option value="${option.value}" ${type === option.value ? 'selected' : ''}>${option.label}</option>`).join('')}
          </select>
        </div>
        ${statusId ? `
        <div class="form-group filter-item" style="max-width:200px;">
          <label>حالة الحساب</label>
          <select id="${statusId}" onchange="${call}">
            <option value="all" ${status === 'all' ? 'selected' : ''}>الكل</option>
            <option value="active" ${status === 'active' ? 'selected' : ''}>نشط</option>
            <option value="pending" ${status === 'pending' ? 'selected' : ''}>بانتظار التفعيل</option>
            <option value="suspended" ${status === 'suspended' ? 'selected' : ''}>موقوف</option>
          </select>
        </div>` : ''}
        <div class="info-msg" style="margin:0">عرض <strong id="${countId}">${visible}</strong> من <strong>${total}</strong></div>
      </div>`;
}

/* البحث والفلترة الحيّان: يخفيان الصفوف ويحدّثان العدّاد بلا إعادة رسم اللوحة. */
function filterStaffTable(tableId, searchKey, typeKey, statusKey = '') {
  const table = document.getElementById(tableId);
  if (!table) return;
  const searchEl = document.getElementById(table.dataset.searchInput || '');
  const typeEl = document.getElementById(table.dataset.typeInput || '');
  const statusEl = table.dataset.statusInput ? document.getElementById(table.dataset.statusInput) : null;
  const search = searchEl ? searchEl.value : '';
  const type = typeEl ? typeEl.value : 'all';
  const status = statusEl ? statusEl.value : 'all';
  if (searchKey) State.activeTab[searchKey] = search;
  if (typeKey) State.activeTab[typeKey] = type;
  if (statusKey) State.activeTab[statusKey] = status;
  let visible = 0;
  table.querySelectorAll('tbody tr[data-search]').forEach(row => {
    const typeOk = !type || type === 'all' || row.dataset.accountType === type;
    const statusOk = !status || status === 'all' || row.dataset.accountStatus === status;
    row.hidden = !(typeOk && statusOk && RankingEngine.matchesText(row.dataset.search, search));
    if (!row.hidden) visible++;
  });
  const counter = document.getElementById(table.dataset.countId || '');
  if (counter) counter.textContent = String(visible);
}

function filterStudentsTable(query, tableId, countId) {
  const table = document.getElementById(tableId);
  if (!table) return;
  if (tableId === 'activeStudentsTable') State.activeTab.admin_students_search = query;
  const tokens = RankingEngine.normalize(query).split(' ').filter(Boolean);
  let visible = 0;
  table.querySelectorAll('tbody tr[data-search]').forEach(row => {
    const text = RankingEngine.normalize(row.dataset.search);
    row.hidden = !tokens.every(token => text.includes(token));
    const matches = !row.hidden;
    if (matches) visible++;
  });
  const count = document.getElementById(countId);
  if (count) count.textContent = String(visible);
}

/* عدّاد بطاقة رقم: الرقم والصيغة الصحيحة للاسم معه.
   الواحد والمثنى لا يُكتب معهما رقم، فتأتي الصيغة وحدها مكان الرقم. */
function statNoun(value, nounKey, adjective = '') {
  const n = Math.max(0, Math.trunc(Number(value) || 0));
  const phrase = typeof ArCount !== 'undefined' ? ArCount.label(n, nounKey) : String(n);
  if (n < 3) return { value: '', label: adjective ? `${phrase} ${adjective}` : phrase };
  const noun = phrase.replace(/^\d+\s+/, '');
  return { value: typeof ArCount !== 'undefined' ? ArCount.number(n) : String(n), label: adjective ? `${noun} ${adjective}` : noun };
}

function renderAdminServants(servants) {
  servants = typeof AppData.getStaffDirectory === 'function'
    ? AppData.getStaffDirectory()
    : [...new Map(servants.map(servant => [servant.code || servant.id, servant])).values()];
  const actorData = State.currentUser?.data;
  const actorRole = State.currentUser?.role;
  const search = State.activeTab['admin_servants_search'] || '';
  const typeFilter = State.activeTab['admin_servants_type'] || 'all';
  const statusFilter = State.activeTab['admin_servants_status'] || 'all';
  const haystacks = new Map(servants.map(servant => [servant, RankingEngine.staffSearchText(servant)]));
  const visibleCount = servants.filter(servant => staffMatchesFilters(servant, haystacks.get(servant), search, typeFilter, statusFilter)).length;
  const isPriestActor = Helpers.isFatherPriest(actorData) || ['dev', 'developer', 'priest'].includes(actorRole);
  /* إنشاء حساب خادم ليس من صلاحيات أدمن المنصة (قرار P1)؛ الإدارة والقراءة التشغيلية تبقى لديه. */
  const canCreate = Helpers.canManageServants(actorData) || ['dev', 'developer', 'priest', 'service_manager'].includes(actorRole);

  /* أرقام الشاشة من السجلات نفسها: عدد الخدام، والتكليفات الحيّة، ومن بلا دور.
     «بلا دخول 30 يومًا» من سجلات الجلسات وحدها: بلا أي سجل دخول لا يُكتب صفر، بل «—». */
  const activeAssignments = servants.reduce((sum, servant) => sum + Helpers.getActiveRoleAssignments(servant).length, 0);
  const withoutRole = servants.filter(servant => !Helpers.getServantAdminRoles(servant).length && !Helpers.getActiveRoleAssignments(servant).length).length;
  const lastSeenAt = new Map();
  (AppData.activeSessions || []).forEach(session => {
    const ts = new Date(session.lastSeen || session.loginAt || 0).getTime();
    if (!Number.isFinite(ts) || !ts) return;
    [session.userCode, session.userName].filter(Boolean).forEach(key => {
      if (!lastSeenAt.has(key) || lastSeenAt.get(key) < ts) lastSeenAt.set(key, ts);
    });
  });
  const seenAt = servant => lastSeenAt.get(servant.code) || lastSeenAt.get(servant.name) || lastSeenAt.get(servant.uid) || 0;
  const hasLoginRecords = servants.some(servant => seenAt(servant) > 0);
  const idleMonth = servants.filter(servant => seenAt(servant) > 0 && Date.now() - seenAt(servant) > 30 * 86400000).length;

  const rows = servants.map(s => {
    const roles = Helpers.getServantAdminRoles(s);
    const active = Helpers.getActiveRoleAssignments(s);
    /* الدور والتكليف قد يقولا الشيء نفسه (مسؤول أسرة/فصل): يُعرض مرة واحدة */
    const roleLabels = [...new Set([...roles.map(r => Helpers.getServantAdminRoleLabel(r)),
      ...active.map(a => Helpers.getServiceDuty(a.duty)?.label || a.duty)].filter(Boolean))];
    const classes = Helpers.getServantClassGroups(s).filter(Boolean);
    const isProtectedLeader = Helpers.isFatherPriest(s) || s.collectionName === COLLECTIONS.PRIESTS || s.collectionName === COLLECTIONS.ADMINS;
    const canEditRow = !isProtectedLeader || isPriestActor;
    const isSelf = s.uid && s.uid === AuthManager.currentUid;
    const displayName = s.name || s.email || s.code || s.id || '—';
    const statusKey = getStaffAccountStatusKey(s);
    const suspended = s.accountStatus === 'suspended' || (s.active === false && s.accountStatus !== 'pending');
    const pending = s.accountStatus === 'pending';
    const subline = [s.code || s.id, s.phone, classes.join(' · ')].filter(Boolean).join(' · ');
    return `<tr data-search="${Helpers.escapeHtml(haystacks.get(s) || '')}" data-account-type="${Helpers.escapeHtml(Helpers.getStaffAccountType(s))}" data-account-status="${statusKey}" ${staffMatchesFilters(s, haystacks.get(s), search, typeFilter, statusFilter) ? '' : 'hidden'}>
      <td><div class="staff-name">${Helpers.escapeHtml(displayName)}</div><div class="staff-sub">${Helpers.escapeHtml(subline || '—')}</div></td>
      <td>${roleLabels.join(' · ') || '<span class="text-muted">بلا دور</span>'}</td>
      <td>${UI.chip({ label: suspended ? 'معلق' : pending ? 'بانتظار التفعيل' : 'نشط', tone: suspended ? 'bad' : pending ? 'warn' : 'ok' })}</td>
      <td>
        <div class="table-actions">
          ${UI.iconAction({ name: 'open', label: 'ملف الخادم', onClick: `openServantFile('${Helpers.escapeHtml(s.id)}')` })}
          ${canEditRow ? UI.iconAction({ name: 'edit', label: 'تعديل', tone: 'gold', onClick: `openEditServantModal('${Helpers.escapeHtml(s.id)}')` }) : '<span class="badge badge-info">محمي</span>'}
          ${UI.iconAction({ name: 'print', label: 'طباعة', onClick: `printServantCard('${Helpers.escapeHtml(s.id)}')` })}
          ${isPriestActor && !isSelf ? UI.iconAction({ name: 'archive', label: 'أرشفة', tone: 'danger', onClick: `deleteServantConfirm('${Helpers.escapeHtml(s.id)}')` }) : ''}
        </div>
      </td>
    </tr>`;
  }).join('');

  return `
    ${UI.stats([
      statNoun(servants.length, 'servant'),
      statNoun(activeAssignments, 'duty', 'موزَّعة'),
      { value: hasLoginRecords ? String(idleMonth) : '—', label: 'بلا دخول 30 يومًا' },
      { value: String(withoutRole), label: 'بلا دور' }
    ])}
    ${renderStaffFilters({
      searchId: 'servantsDirectorySearch', typeId: 'servantsDirectoryType', statusId: 'servantsDirectoryStatus', countId: 'servantsDirectoryCount',
      tableId: 'servantsDirectoryTable', searchKey: 'admin_servants_search', typeKey: 'admin_servants_type', statusKey: 'admin_servants_status',
      search, type: typeFilter, status: statusFilter, visible: visibleCount, total: servants.length
    })}
    <div class="card">
      ${UI.cardHead({
        title: 'الخدام',
        note: 'الدور هنا للعرض فقط: يُحرَّر في «توزيع أدوار الخدمة»، لا في هذا الجدول.',
        actions: UI.button({ label: 'تصدير Excel', icon: '📊', onClick: 'exportServantsExcel()' })
      })}
      <div class="gold-line"></div>
      ${servants.length === 0 ? '<div class="empty">لا يوجد خدام</div>' : `
      <div class="table-wrap">
        <table id="servantsDirectoryTable" data-search-input="servantsDirectorySearch" data-type-input="servantsDirectoryType" data-status-input="servantsDirectoryStatus" data-count-id="servantsDirectoryCount">
          <thead><tr><th>الخادم</th><th style="width:210px;">دوره</th><th style="width:150px;">الحالة</th><th style="width:200px;"></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`}
    </div>
  `;
}

/* اختيار الأسبوع: قائمة بكل أسابيع الترم وتاريخ كل أسبوع ظاهر في الحالة المغلقة،
   فيرى الخادم أي سبت يسجّل قبل أن يفتح القائمة، ويقفز لأي أسبوع مباشرة. */
function renderWeekPicker(totalWeeks, currentWeek) {
  /* نفس سلوك V3: القائمة تُفتح على الأحدث أولًا، والمختار ظاهر مغلقًا بتاريخه. */
  const weeks = Array.from({ length: Math.max(1, Number(totalWeeks) || 1) }, (_, i) => i + 1).reverse();
  const options = weeks.map(week => {
    const info = Helpers.getWeekWithDate(week);
    return `<option value="${week}" ${week === Number(currentWeek) ? 'selected' : ''}>الأسبوع ${Helpers.escapeHtml(String(info.week))} — ${Helpers.escapeHtml(info.date)}</option>`;
  }).join('');
  return `<select class="week-picker" onchange="changeWeek(Number(this.value))" aria-label="الأسبوع">${options}</select>`;
}

/* عدد أسابيع الترم من تواريخه الحقيقية إن كانت مضبوطة، وإلا من إعداد عدد الأسابيع. */
function termWeekCount() {
  const settings = AppData.settings || {};
  const configured = Number(settings.totalWeeks) || 15;
  if (settings.termStart && settings.termEnd) {
    const start = new Date(settings.termStart);
    const end = new Date(settings.termEnd);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end >= start) {
      const weeks = Math.floor((end.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1;
      if (weeks > 0) return weeks;
    }
  }
  return configured;
}

/* الأسبوع الذي يُفتح عليه السجل: أول أسبوع لم يكتمل تسجيله من الأسبوع الحالي فما بعده،
   وإلا يبقى على الحالي. لا يفتح على أسبوع انتهى تسجيله كله. */
function attendanceOpenWeek(totalWeeks, currentWeek, isWeekRecorded) {
  const last = Math.max(1, Number(totalWeeks) || 1);
  const from = Math.min(Math.max(1, Number(currentWeek) || 1), last);
  for (let week = from; week <= last; week += 1) {
    if (!isWeekRecorded(week)) return week;
  }
  return from;
}

function renderAdminServantsAttendance() {
  const totalWeeks = termWeekCount();
  const servants = [...new Map(AppData.servants.map(s => [s.code || s.id, s])).values()]
    .filter(s => s.accountStatus !== 'suspended' && s.active !== false);
  const cw = attendanceOpenWeek(totalWeeks, AttendanceEngine.currentWeek(), week => servants.length > 0
    && servants.every(servant => servantAttendanceRecord(servant.id, week, 1) || servantAttendanceRecord(servant.id, week, 2)));
  const search = State.activeTab['admin_servants_att_search'] || '';
  const typeFilter = State.activeTab['admin_servants_att_type'] || 'all';
  const haystacks = new Map(servants.map(servant => [servant, RankingEngine.staffSearchText(servant)]));
  const visibleCount = servants.filter(servant => staffMatchesFilters(servant, haystacks.get(servant), search, typeFilter)).length;

  const statuses = servants.map(servant => {
    const r1 = servantAttendanceRecord(servant.id, cw, 1);
    const r2 = servantAttendanceRecord(servant.id, cw, 2);
    return [r1, r2].filter(Boolean).map(r => r.status);
  });
  const counts = statuses.reduce((acc, list) => {
    if (!list.length) { acc.unrecorded += 1; return acc; }
    if (list.includes('absent')) acc.absent += 1;
    else if (list.includes('late')) acc.late += 1;
    else acc.present += 1;
    return acc;
  }, { present: 0, late: 0, absent: 0, unrecorded: 0 });
  const recorded = servants.length - counts.unrecorded;
  const weekPicker = renderWeekPicker(totalWeeks, cw);

  return `
    <div class="toolbar">
      <div class="lbl">الأسبوع</div>
      ${weekPicker}
      <div class="spacer"></div>
      <div class="lbl">${servants.length} خادمًا · سُجّل ${recorded}</div>
      ${typeof UI !== 'undefined' ? `${UI.chip({ label: `حاضر ${counts.present}`, tone: 'ok' })}${UI.chip({ label: `متأخر ${counts.late}`, tone: 'warn' })}${UI.chip({ label: `غائب ${counts.absent}`, tone: 'bad' })}` : ''}
    </div>
    <div class="card">
      ${typeof UI !== 'undefined' ? UI.cardHead({
        title: `حضور الخدام — الأسبوع ${cw}`,
        note: `${counts.unrecorded ? `${counts.unrecorded} خدام لم يُسجَّلوا بعد. ` : ''}الاجتماع الأسبوعي للخدام يُسجَّل مرة واحدة، ولكل خادم سجل مستقل عن حضور الدارسين.`,
        actions: `${UI.button({ label: 'الكل حاضر', onClick: 'markAllServantsPresent()' })} ${UI.button({ label: 'الكل غائب', onClick: 'markAllServantsAbsent()' })}`
      }) : ''}
      <div class="gold-line"></div>
      ${renderStaffFilters({
        searchId: 'servantsAttendanceSearch', typeId: 'servantsAttendanceType', countId: 'servantsAttendanceCount',
        tableId: 'servantsAttendanceTable', searchKey: 'admin_servants_att_search', typeKey: 'admin_servants_att_type',
        search, type: typeFilter, visible: visibleCount, total: servants.length, placeholder: 'الاسم أو الكود أو الهاتف'
      })}
      ${servants.length === 0 ? '<div class="empty">لا يوجد خدام</div>' : `
        <div class="table-wrap">
          <table id="servantsAttendanceTable" data-search-input="servantsAttendanceSearch" data-type-input="servantsAttendanceType" data-count-id="servantsAttendanceCount">
            <thead><tr><th>#</th><th>خادم إعداد خدام</th><th>الأدوار</th><th>المحاضرة الأولى</th><th>المحاضرة الثانية</th><th>إجمالي اليوم</th><th>سبب التغيير</th></tr></thead>
            <tbody>
              ${servants.map((s, i) => {
                const r1 = servantAttendanceRecord(s.id, cw, 1);
                const r2 = servantAttendanceRecord(s.id, cw, 2);
                const first = AttendanceEngine.lectureScore({ ...(r1 || {}), lecture: 1, questionsScore: 0, policySnapshot: servantAttendancePolicy() });
                const second = AttendanceEngine.lectureScore({ ...(r2 || {}), lecture: 2, questionsScore: 0, policySnapshot: servantAttendancePolicy() });
                const roles = Helpers.getServantAdminRoles(s);
                return `<tr data-search="${Helpers.escapeHtml(haystacks.get(s) || '')}" data-account-type="${Helpers.escapeHtml(Helpers.getStaffAccountType(s))}" ${staffMatchesFilters(s, haystacks.get(s), search, typeFilter) ? '' : 'hidden'}>
                  <td class="sm">${i + 1}</td>
                  <td><div class="nm">${Helpers.escapeHtml(s.name)}</div></td>
                  <td class="sm">${roles.map(r => Helpers.getServantAdminRoleLabel(r)).join(' • ') || '—'}</td>
                  <td>${renderServantAttendanceEditor(s, 1, r1)}</td>
                  <td>${renderServantAttendanceEditor(s, 2, r2)}</td>
                  <td><b><span id="satt_${s.id}_day_total">${formatAttendanceScore(first.lectureTotal + second.lectureTotal)}</span> / ${formatAttendanceScore(first.attendanceMax + second.attendanceMax)}</b></td>
                  <td><input type="text" name="satt_reason_${s.id}" placeholder="السبب"></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderAdminServantsRoles() {
  const servants = typeof AppData.getStaffDirectory === 'function'
    ? AppData.getStaffDirectory()
    : [...new Map(AppData.servants.map(s => [s.code || s.id, s])).values()];
  const duties = Helpers.getServiceDuties();
  const search = State.activeTab['admin_servants_roles_search'] || '';
  const typeFilter = State.activeTab['admin_servants_roles_type'] || 'all';
  const haystacks = new Map(servants.map(servant => [servant, RankingEngine.staffSearchText(servant)]));
  const visibleCount = servants.filter(servant => staffMatchesFilters(servant, haystacks.get(servant), search, typeFilter)).length;
  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(State.currentUser?.role);
  const isFatherPriestActor = Helpers.isFatherPriest(State.currentUser?.data);
  const canManage = isPriestActor || Helpers.canManageRoleAssignments(State.currentUser?.data);
  const pendingProposals = (AppData.authorizationRequests || []).filter(r => r.status === 'pending');
  const activeAssignments = servants.flatMap(s => Helpers.getActiveRoleAssignments(s).map(a => ({ servant: s, assignment: a })));

  /* المسؤول عن المهمة: من التكليف النشط أولًا، ثم من يحمل الدور المرتبط بها.
     المهمة التي لا مسؤول لها تبقى فارغة وتُعرض أولًا، ولا تُملأ باسم قريب. */
  const holdersFor = duty => {
    const byId = new Map();
    activeAssignments.filter(x => x.assignment.duty === duty.value).forEach(x => byId.set(x.servant.id, x.servant));
    servants.filter(s => Helpers.getServantAdminRoles(s).includes(duty.role)).forEach(s => byId.set(s.id, s));
    return [...byId.values()];
  };
  const dutyRows = duties.map(duty => ({ duty, holders: holdersFor(duty) }));
  const unassigned = dutyRows.filter(row => !row.holders.length);
  const ordered = [...unassigned, ...dutyRows.filter(row => row.holders.length)];
  const groupShort = { leadership: 'قيادة', operational: 'تشغيل', support: 'دعم' };
  const groupTone = { leadership: 'navy', operational: '', support: '' };
  const assignButton = (duty, hasHolder) => (canManage
    ? `<button class="btn btn-ghost btn-sm" onclick="openDutyAssigneePicker('${Helpers.escapeHtml(duty.value)}')">${hasHolder ? 'تغيير المسؤول' : 'عيّن'}</button>`
    : '<span class="text-muted">لا تملك صلاحية التوزيع</span>');

  const dutyTable = `
    <div class="card">
      ${UI.cardHead({
        title: 'المهام ومن يقوم بها',
        note: `${ArCount.count(duties.length, 'duty')} · ${ArCount.count(dutyRows.length - unassigned.length, 'duty', 'assigned')}${unassigned.length ? ` · ${ArCount.count(unassigned.length, 'duty', 'unassigned')}` : ''}. المهمة الفارغة تظهر أولًا.`
      })}
      <div class="gold-line"></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>المهمة</th><th style="width:220px;">المسؤول</th><th style="width:130px;">المجموعة</th><th style="width:170px;"></th></tr></thead>
          <tbody>
            ${ordered.map(({ duty, holders }) => `<tr>
              <td><div class="staff-name">${Helpers.escapeHtml(duty.label)}</div></td>
              <td>${holders.length ? holders.map(h => Helpers.escapeHtml(h.name || h.code || '—')).join(' · ') : '<span class="text-muted">بلا مسؤول</span>'}</td>
              <td>${UI.chip({ label: groupShort[duty.group] || duty.group, tone: groupTone[duty.group] || '' })}</td>
              <td><div class="table-actions">${assignButton(duty, holders.length > 0)}</div></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  const unassignedCard = unassigned.length ? `
    <div class="card">
      ${UI.cardHead({ title: ArCount.count(unassigned.length, 'duty', 'unassigned') })}
      <div class="gold-line"></div>
      <div class="rows">
        ${unassigned.map(({ duty }) => `<div class="row">
          <div class="dot">👤</div>
          <div><div class="t">${Helpers.escapeHtml(duty.label)}</div><div class="d">الدور المرتبط: ${Helpers.escapeHtml(Helpers.getServantAdminRoleLabel(duty.role))}</div></div>
          <div class="a">${UI.chip({ label: 'بلا مسؤول', tone: 'warn' })}${assignButton(duty, false)}</div>
        </div>`).join('')}
      </div>
    </div>` : '';

  return `
    ${pendingProposals.length ? `
      <div class="card mb-2" style="border-right:4px solid var(--gold);">
        <div class="card-title">📨 اقتراحات اعتماد أمين مساعد خدمة إعداد خدام (${pendingProposals.length})</div>
        <div class="gold-line"></div>
        <div class="table-wrap"><table>
          <thead><tr><th>المرشح</th><th>مقدم الاقتراح</th><th>بداية التكليف</th><th>النهاية</th><th>الحالة / الإجراء</th></tr></thead>
          <tbody>
            ${pendingProposals.map(req => `
              <tr>
                <td><strong>${Helpers.escapeHtml(req.targetName || '—')}</strong><br><small>${Helpers.escapeHtml(req.targetEmail || '')}</small></td>
                <td>${Helpers.escapeHtml(req.requestedByName || 'أمين خدمة إعداد خدام')}</td>
                <td>${Helpers.escapeHtml(req.startDate || 'فوري')}</td>
                <td>${Helpers.escapeHtml(req.endDate || 'مستمر')}</td>
                <td>
                  ${isFatherPriestActor
                    ? `<div class="table-actions">
                        ${UI.iconAction({ name: 'approve', label: 'اعتماد', tone: 'ok', onClick: `approveAssistantProposal('${req.id}')` })}
                        ${UI.iconAction({ name: 'reject', label: 'رفض', tone: 'danger', onClick: `rejectAssistantProposal('${req.id}')` })}
                      </div>`
                    : '<span class="badge badge-warning">بانتظار اعتماد الأب الكاهن</span>'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>
      </div>
    ` : ''}
    ${dutyTable}
    ${unassignedCard}
    <div class="card">
      ${UI.cardHead({ title: `تكليفات الخدام والقيادات (${servants.length})`, note: 'كل تكليف بسجله وتاريخه: من يحمله الآن، وسجله التاريخي من زر السجل.' })}
      <div class="gold-line"></div>
      ${renderStaffFilters({
        searchId: 'servantsRolesSearch', typeId: 'servantsRolesType', countId: 'servantsRolesCount',
        tableId: 'servantsRolesTable', searchKey: 'admin_servants_roles_search', typeKey: 'admin_servants_roles_type',
        search, type: typeFilter, visible: visibleCount, total: servants.length
      })}
      <div class="table-wrap"><table id="servantsRolesTable" data-search-input="servantsRolesSearch" data-type-input="servantsRolesType" data-count-id="servantsRolesCount">
        <thead><tr><th>خادم إعداد خدام</th><th>الأدوار المفعّلة</th><th>التكليفات النشطة</th><th style="width:150px;"></th></tr></thead>
        <tbody>
          ${servants.map(s => {
            const roles = Helpers.getServantAdminRoles(s);
            const active = Helpers.getActiveRoleAssignments(s);
            return `<tr data-search="${Helpers.escapeHtml(haystacks.get(s) || '')}" data-account-type="${Helpers.escapeHtml(Helpers.getStaffAccountType(s))}" ${staffMatchesFilters(s, haystacks.get(s), search, typeFilter) ? '' : 'hidden'}>
              <td><div class="staff-name">${Helpers.escapeHtml(s.name || s.email || s.code || s.id)}</div><div class="staff-sub">${Helpers.escapeHtml(s.code || s.id || '')}</div></td>
              <td>${roles.map(r => Helpers.getServantAdminRoleLabel(r)).join(' · ') || '<span class="text-muted">عرض فقط</span>'}</td>
              <td>${active.length
                ? active.map(a => `<span class="badge badge-info">${Helpers.escapeHtml(Helpers.getServiceDuty(a.duty)?.label || a.duty)}</span>`).join(' ')
                : '<span class="text-muted">بلا تكليف</span>'}</td>
              <td><div class="table-actions">
                ${canManage ? UI.iconAction({ name: 'add', label: 'تكليف جديد', tone: 'gold', onClick: `openAssignDutyModal('${s.id}')` }) : ''}
                ${UI.iconAction({ name: 'history', label: 'السجل التاريخي', onClick: `openServantRoleHistoryModal('${s.id}')` })}
              </div></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>
    </div>
  `;
}

/* رؤوس شاشات الحضور: تُرسم فوق شريط الأقسام، لا تحته. */
function renderAttendanceClassHead(students) {
  const filtered = filterStudentsByClass(students || []);
  /* نفس الأسبوع الذي تفتح عليه القائمة: عنوان الشاشة وزر الحفظ والقائمة يتكلمون عن أسبوع واحد. */
  const cw = attendanceOpenWeek(termWeekCount(), AttendanceEngine.currentWeek(), week => filtered.length > 0
    && filtered.every(student => AttendanceEngine.record(AppData.attendance, student.id, week, 1) || AttendanceEngine.record(AppData.attendance, student.id, week, 2)));
  const classLabel = (State.activeTab['admin_class_filter'] && State.activeTab['admin_class_filter'] !== 'all')
    ? State.activeTab['admin_class_filter']
    : 'كل الدفعات';
  return `<div class="page-head">
      <div><h1>الحضور — ${Helpers.escapeHtml(classLabel)} · الأسبوع ${cw}</h1>
        <div class="sub">${filtered.length} دارسًا · المحاضرتان في شاشة واحدة</div></div>
      <div class="acts">
        ${typeof UI !== 'undefined' ? UI.button({ label: 'الكل حاضر', icon: '✅', variant: 'outline', size: 'lg', onClick: 'markAllPresentAttendance()' }) : ''}
        ${typeof UI !== 'undefined' ? UI.button({ label: 'حفظ الحضور', icon: '💾', variant: 'primary', size: 'lg', onClick: `saveAttendanceBulk(${cw})` }) : ''}
      </div>
    </div>`;
}

function renderServantsAttendanceHead() {
  const servants = [...new Map(AppData.servants.map(s => [s.code || s.id, s])).values()]
    .filter(s => s.accountStatus !== 'suspended' && s.active !== false);
  const cw = attendanceOpenWeek(termWeekCount(), AttendanceEngine.currentWeek(), week => servants.length > 0
    && servants.every(servant => servantAttendanceRecord(servant.id, week, 1) || servantAttendanceRecord(servant.id, week, 2)));
  const recorded = servants.filter(servant => servantAttendanceRecord(servant.id, cw, 1) || servantAttendanceRecord(servant.id, cw, 2)).length;
  return `<div class="page-head">
      <div><h1>حضور الخدام</h1>
        <div class="sub">${servants.length} خادمًا · ${recorded} مسجَّلون · ${servants.length - recorded} ناقصون</div></div>
      <div class="acts">
        ${typeof UI !== 'undefined' ? UI.button({ label: 'حفظ الحضور', icon: '💾', variant: 'primary', size: 'lg', onClick: `saveServantsAttendanceBulk(${cw})` }) : ''}
      </div>
    </div>`;
}

function renderAttendanceOwnHead(groupKey, tabKey, subKey, students) {
  if (groupKey === 'students_group' && subKey === 'attendance') return renderAttendanceClassHead(students);
  if (groupKey === 'servants_group' && tabKey === 'attendance') return renderServantsAttendanceHead();
  return '';
}

function renderAdminAttendance(students) {
  const totalWeeks = termWeekCount();
  const cw = attendanceOpenWeek(totalWeeks, AttendanceEngine.currentWeek(), week => (students || []).length > 0
    && students.every(student => AttendanceEngine.record(AppData.attendance, student.id, week, 1) || AttendanceEngine.record(AppData.attendance, student.id, week, 2)));
  const attSearch = String(State.activeTab['admin_att_search'] || '').trim().toLocaleLowerCase('ar');
  const byClass = filterStudentsByClass(students);
  const filtered = attSearch
    ? byClass.filter(s => RankingEngine.matches(s, attSearch))
    : byClass;
  const ranks = RankingEngine.attendanceRanks(students, AttendanceEngine.currentTermKey(), RankingEngine.currentScope());

  /* أرقام الشريط: ما سُجّل اليوم وما تبقّى، من السجلات نفسها لا من عدّ ثانٍ. */
  const todayRecords = filtered.map(s => [AttendanceEngine.record(AppData.attendance, s.id, cw, 1), AttendanceEngine.record(AppData.attendance, s.id, cw, 2)]);
  const counts = todayRecords.reduce((acc, [r1, r2]) => {
    const statuses = [r1, r2].filter(Boolean).map(r => r.status);
    if (!statuses.length) { acc.unrecorded += 1; return acc; }
    if (statuses.includes('absent')) acc.absent += 1;
    else if (statuses.includes('late')) acc.late += 1;
    else acc.present += 1;
    return acc;
  }, { present: 0, late: 0, absent: 0, unrecorded: 0 });
  const recorded = filtered.length - counts.unrecorded;
  const classLabel = (State.activeTab['admin_class_filter'] && State.activeTab['admin_class_filter'] !== 'all')
    ? State.activeTab['admin_class_filter']
    : 'كل الدفعات';
  const weekPicker = renderWeekPicker(totalWeeks, cw);
  const statusOf = ([r1, r2]) => {
    const statuses = [r1, r2].filter(Boolean).map(r => r.status);
    if (!statuses.length) return { label: 'لم يُسجَّل', tone: 'warn' };
    if (statuses.includes('absent')) return { label: 'غائب', tone: 'bad' };
    if (statuses.includes('late')) return { label: 'متأخر', tone: 'warn' };
    return { label: 'سليم', tone: 'ok' };
  };

  return `
    <div class="toolbar">
      <div class="lbl">الأسبوع</div>
      ${weekPicker}
      <div class="spacer"></div>
      <div class="lbl">${filtered.length} دارسًا · سُجّل ${recorded}</div>
      ${typeof UI !== 'undefined' ? `${UI.chip({ label: `حاضر ${counts.present}`, tone: 'ok' })}${UI.chip({ label: `متأخر ${counts.late}`, tone: 'warn' })}${UI.chip({ label: `غائب ${counts.absent}`, tone: 'bad' })}` : ''}
    </div>
    <div class="card">
      ${typeof UI !== 'undefined' ? UI.cardHead({
        title: `${Helpers.escapeHtml(classLabel)} — المحاضرتان`,
        note: 'نقاط اليوم تُحسب من الإعدادات: حضور وأسئلة لكل محاضرة، والتأخير ربع محاضرة. لا أحد يكتب رقمًا بيده.',
        actions: `${UI.button({ label: 'الكل حاضر', onClick: 'markAllPresent()' })} ${UI.button({ label: 'الكل غائب', onClick: 'markAllAbsent()' })}`
      }) : ''}
      <div class="gold-line"></div>
      <div class="toolbar" style="box-shadow:none;border:none;padding:12px 0;margin:0">
        ${typeof UI !== 'undefined' ? UI.searchField({ id: 'adminAttSearch', value: attSearch, placeholder: 'الاسم أو الكود أو الهاتف', oninput: `setTableSearch('admin_att_search', this.value, 'adminAttSearch')` }) : ''}
        <div class="spacer"></div>
        ${renderClassFilterChips()}
        ${RankingEngine.scopeSwitcher()}
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>#</th><th>الدارس</th><th class="col-batch">الدفعة</th><th>المحاضرة الأولى</th><th>المحاضرة الثانية</th><th>إجمالي اليوم</th><th>الحالة</th><th>ملاحظة</th><th></th></tr></thead>
          <tbody>
            ${filtered.map((s, i) => {
              const r1 = AttendanceEngine.record(AppData.attendance, s.id, cw, 1);
              const r2 = AttendanceEngine.record(AppData.attendance, s.id, cw, 2);
              const daily = AttendanceEngine.recordedDayScore(r1, r2);
              const status = statusOf([r1, r2]);
              return `<tr>
                <td class="sm">${i + 1}</td>
                <td><div class="nm">${Helpers.escapeHtml(s.name)}</div><div class="sm">${Helpers.escapeHtml(s.code || s.id)}${ranks.attendance.get(String(s.id)) ? ` · ${RankingEngine.badge(ranks.attendance.get(String(s.id)))}` : ''}</div></td>
                <td class="col-batch">${Helpers.escapeHtml(s.classGroup || s.batchYear || '—')}</td>
                <td>${renderAttendanceLectureEditor(s, 1, r1)}</td>
                <td>${renderAttendanceLectureEditor(s, 2, r2)}</td>
                <td><b><span id="att_${s.id}_day_total">${formatAttendanceScore(daily.total)}</span> / ${formatAttendanceScore(daily.max)}</b></td>
                <td>${typeof UI !== 'undefined' ? UI.chip({ label: status.label, tone: status.tone }) : status.label}</td>
                <td><input type="text" name="att_reason_${s.id}" placeholder="السبب"></td>
                <td>${UI.iconAction({ name: 'approve', label: 'حفظ حضور هذا الدارس فقط', tone: 'ok', onClick: `saveAttendanceForStudent('${s.id}', ${cw})` })}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${typeof UI !== 'undefined' ? UI.pager({ html: `عرض 1–${filtered.length} من ${filtered.length}` }) : ''}
    </div>
  `;
}

function renderAdminQuickEval(students) {
  const tw = AppData.settings.totalWeeks || 15;
  const cw = State.activeTab['admin_eval_week'] || AttendanceEngine.currentWeek();
  const evalSearch = String(State.activeTab['admin_eval_search'] || '').trim().toLocaleLowerCase('ar');
  const selectedType = State.activeTab['admin_coursework_type'] || 'bibleCompetition';
  const coreTypes = CourseworkEngine.types().filter(item => item.active);
  const bonusTypes = CourseworkEngine.bonusItems().filter(item => item.active);
  const deductionMode = selectedType === '__deduction__';
  const selectedItem = deductionMode ? null : [...coreTypes, ...bonusTypes.map(item => ({ ...item, isBonus: true }))].find(item => item.key === selectedType);
  /* بند الدروس (تحضير دروس الخدمة): خمسة دروس في الترم، ودرجة الدرس من ١٠، تُدخل درسًا درسًا. */
  const lessonMode = !deductionMode && CourseworkEngine.isLessonType(selectedItem);
  const lessonCount = lessonMode ? CourseworkEngine.lessonCount(selectedItem) : 0;
  const lesson = Math.min(lessonCount || 1, Math.max(1, parseInt(State.activeTab['admin_coursework_lesson']) || 1));
  const maxScore = lessonMode ? CourseworkEngine.lessonMax(selectedItem) : (selectedItem?.max || 20);
  const termId = AttendanceEngine.currentTermKey();
  const ranks = RankingEngine.courseworkRanks(termId, RankingEngine.currentScope(), students);
  const policy = SystemConfig.termPolicies(termId);
  const termEvaluations = (AppData.evaluations || []).filter(e => !e.termId || e.termId === termId);
  const weekEvals = termEvaluations.filter(e => deductionMode
    ? (e.week === cw && e.isDeduction === true)
    : (e.week === cw && e.courseworkType === selectedType && !lessonMode));
  /* درس التحضير يُقرأ بعدد الدرس في الترم كله، لا بالأسبوع: الأسبوع تاريخ إدخال فقط. */
  const lessonRecordOf = studentId => (lessonMode
    ? termEvaluations.find(e => String(e.studentId) === String(studentId)
      && e.courseworkType === selectedType && Number(e.lesson || 1) === lesson && e.isDeduction !== true) || null
    : null);
  const byClass = filterStudentsByClass(students);
  const filtered = evalSearch
    ? byClass.filter(s => RankingEngine.matches(s, evalSearch))
    : byClass;
  return `
    ${renderClassFilterChips()}
    <div class="card">
      <div class="flex-between mb-2">
        <div class="card-title">⚡ التقييمات - أعمال السنة</div>
        <button class="btn btn-success btn-sm" onclick="saveCourseworkEvaluations('${selectedType}', ${cw}, ${lessonMode ? lesson : 0})">💾 حفظ الجميع</button>
      </div>
      <div class="filters-bar">
        <div class="search-box filter-item">
          <label>بحث عن دارس</label>
          <input type="text" value="${Helpers.escapeHtml(evalSearch)}" placeholder="الاسم أو الكود أو الهاتف" id="adminEvalSearch" oninput="setTableSearch('admin_eval_search', this.value, 'adminEvalSearch')">
        </div>
        ${RankingEngine.scopeSwitcher()}
        <div class="info-msg" style="margin:0">معروض: <strong>${filtered.length}</strong> دارس — الحفظ الجماعي يكتب الصفوف التي فيها درجة فقط.</div>
      </div>
      <div class="gold-line"></div>
      <div class="tabs" style="overflow-x:auto;display:flex;gap:8px;margin:12px 0">
        ${coreTypes.map(item => `<button class="btn ${selectedType === item.key ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="State.activeTab['admin_coursework_type']='${item.key}';renderApp()">${item.icon} ${Helpers.escapeHtml(item.label)}</button>`).join('')}
        <button class="btn ${selectedType === '__bonus__' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="State.activeTab['admin_coursework_type']='${bonusTypes[0]?.key || '__bonus__'}';renderApp()">➕ البونص</button>
        <button class="btn ${deductionMode ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="State.activeTab['admin_coursework_type']='__deduction__';renderApp()">➖ خصم أعمال السنة</button>
      </div>
      <div class="filters-bar">
        <div class="filter-item">
          <label>${deductionMode ? 'سبب الخصم' : 'نوع التقييم / بند البونص'}</label>
          <select onchange="State.activeTab['admin_coursework_type']=this.value;renderApp()">
            ${coreTypes.map(item => `<option value="${item.key}" ${selectedType === item.key ? 'selected' : ''}>${item.icon} ${Helpers.escapeHtml(item.label)} (${item.max}%)</option>`).join('')}
            ${bonusTypes.map(item => `<option value="${item.key}" ${selectedType === item.key ? 'selected' : ''}>➕ ${Helpers.escapeHtml(item.label)} (${item.max}%)</option>`).join('')}
            <option value="__deduction__" ${deductionMode ? 'selected' : ''}>➖ خصم من أعمال السنة</option>
          </select>
        </div>
        <div class="filter-item">
          <label>الأسبوع</label>
          <select onchange="State.activeTab['admin_eval_week']=parseInt(this.value);renderApp()">
            ${Array.from({length: tw}, (_, i) => {
              const w = Helpers.getWeekWithDate(i + 1);
              return `<option value="${i + 1}" ${i + 1 === cw ? 'selected' : ''}>الأسبوع ${w.week} - ${w.date}</option>`;
            }).join('')}
          </select>
        </div>
        ${lessonMode ? `<div class="filter-item">
          <label>الدرس (من ${lessonCount})</label>
          <select onchange="State.activeTab['admin_coursework_lesson']=parseInt(this.value);renderApp()">
            ${Array.from({ length: lessonCount }, (_, i) => `<option value="${i + 1}" ${i + 1 === lesson ? 'selected' : ''}>الدرس ${i + 1}</option>`).join('')}
          </select>
        </div>
        <div class="info-msg" style="margin:0">مطلوب ${lessonCount} دروس في الترم. درجة الدرس من ${maxScore}، ووزن كل درس ${CourseworkEngine.lessonWeight(selectedItem)}% من أعمال السنة (البند كله ${selectedItem?.max || 20}%). تاريخ التسليم يُسجَّل تلقائيًا وقت الحفظ.</div>` : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>#</th><th>الدارس</th><th>الدفعة</th><th>${deductionMode ? 'الخصم' : (lessonMode ? `درجة الدرس ${lesson} (من ${maxScore})` : `الدرجة (من ${maxScore})`)}</th><th>${deductionMode ? 'السبب' : 'الكتاب / ملاحظات'}</th><th>إجمالي أعمال السنة</th>${deductionMode ? '' : '<th>ترتيب البند في الترم</th>'}<th>ترتيب الإجمالي</th><th>حفظ فردي</th></tr></thead>
          <tbody>
            ${filtered.map((s, i) => {
              const lessonRecord = lessonRecordOf(s.id);
              const e = lessonMode ? lessonRecord : weekEvals.find(x => x.studentId === s.id);
              const score = e ? e.score : '';
              const courseworkTotal = CourseworkEngine.total(termEvaluations, s.id, { types: policy.courseworkTypes, bonusItems: policy.courseworkBonus, schedule: policy.psalmsSchedule, termStart: policy.termPeriod?.startDate || '' });
              const itemScore = lessonMode ? CourseworkEngine.scoreItem(termEvaluations, s.id, selectedItem, false) : null;
              return `<tr>
                <td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td><td>${Helpers.escapeHtml(s.classGroup)}</td>
                <td><input type="number" min="0" max="${deductionMode ? 20 : maxScore}" step="0.5" class="coursework-score-input ${score ? 'filled' : ''}" data-student="${Helpers.escapeHtml(s.id)}" value="${score}" onchange="this.classList.toggle('filled', this.value !== '')"></td>
                <td><input type="text" class="coursework-note-input" data-student="${s.id}" value="${Helpers.escapeHtml(e?.note || '')}" placeholder="${deductionMode ? 'سبب الخصم' : selectedItem?.books?.join(' / ') || ''}"></td>
                <td><strong>${courseworkTotal.total}%</strong><br><small>أساس ${courseworkTotal.core}% + بونص ${courseworkTotal.bonus}%${courseworkTotal.schedule ? ` (جدول التسميع ${courseworkTotal.schedule > 0 ? '+' : ''}${courseworkTotal.schedule}%)` : ''} - خصم ${courseworkTotal.deductions}%</small>
                  ${lessonMode ? `<br><small>الدروس المسجلة: ${itemScore.lessons.length} من ${lessonCount}${itemScore.missingLessons.length ? ` — ناقص: ${itemScore.missingLessons.join('، ')}` : ''}</small>` : ''}</td>
                ${deductionMode ? '' : `<td>${RankingEngine.badge(ranks.byType[selectedType]?.get(String(s.id)))}</td>`}
                <td>${RankingEngine.badge(ranks.total.get(String(s.id)))}</td>
                <td>${UI.iconAction({ name: 'approve', label: 'حفظ درجة هذا الدارس فقط', tone: 'ok', onClick: `saveCourseworkEvaluationForStudent('${s.id}','${selectedType}',${cw},${lessonMode ? lesson : 0})` })}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAdminExams(students) {
  const subjects = Helpers.getSubjects();
  const sub = subjects.find(item => item.value === State.activeTab.admin_exam_subject)?.value || subjects[0]?.value || '';
  if (!sub) return `${renderClassFilterChips()}<div class="empty-state">لا توجد مواد للكتاب المحدد</div>`;
  return `
    ${renderClassFilterChips()}
    ${renderExamScoresCard({ subject: sub, students: filterStudentsByClass(students), canEnter: canEnterExamScores(State.currentUser, sub), canCorrect: canCorrectExamScores(State.currentUser), subjectKey: 'admin_exam_subject', population: students })}
  `;
}

/* سياسة النوتة للترم المعروض: من الإعدادات المحلولة للترم، لا من الإعداد العام */
/* سياسة النوتة للترم: لقطة الترم قد تحمل كائنًا فارغًا (ترم قديم أُغلق قبل
   وجود البند)، والكائن الفارغ صادق في الشرط لكنه لا يصلح للحساب: محرك النوتة
   يرفض سياسة بلا مفاتيح. فالفارغ يُعامل كغير موجود ويُنزل إلى السياسة المحلولة،
   ثم إلى افتراضي النظام — لا يُمرَّر إلى المحرك كي لا تسقط الشاشة كلها. */
function isUsableSpiritualPolicy(policy) {
  return Boolean(policy) && typeof policy === 'object' && Object.keys(policy).length > 0;
}

function termSpiritualPolicy(termId) {
  const id = termId || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
  try {
    const resolved = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function')
      ? SystemConfig.settingsFor(id) : null;
    if (resolved && isUsableSpiritualPolicy(resolved.spiritualPolicy)) return resolved.spiritualPolicy;
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.termPolicies === 'function') {
      const policies = SystemConfig.termPolicies(id);
      if (policies && isUsableSpiritualPolicy(policies.spiritualPolicy)) return policies.spiritualPolicy;
    }
  } catch (_) {}
  const merged = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.spiritualPolicy === 'function')
    ? SystemConfig.spiritualPolicy() : null;
  if (isUsableSpiritualPolicy(merged)) return merged;
  return (typeof SYSTEM_CONFIG_DEFAULTS !== 'undefined' && SYSTEM_CONFIG_DEFAULTS.spiritualPolicy)
    ? { ...SYSTEM_CONFIG_DEFAULTS.spiritualPolicy } : {};
}

/* نطاق شاشة النوتة كما يراه الموظف الآن: نفس الفلاتر ونفس البحث.
   الاعتماد الجماعي يعمل على هذا النطاق وحده، فلا يعتمد من لا يراه. */
function notesStudentsInView() {
  const search = String(State.activeTab['notes_search'] || '').trim().toLocaleLowerCase('ar');
  /* سطر بلا دارس (عنصر مفقود في القائمة) لا يُسقط الشاشة: يُستبعد قبل أي قراءة. */
  let students = (AppData.students || []).filter(Boolean).filter(s => String(s.status || '') !== 'خريج');
  if (State.studyBookFilter !== 'all') students = students.filter(s => (s.studyBook || s.class) === State.studyBookFilter);
  if (State.batchFilter !== 'all') students = students.filter(s => String(Helpers.studyBatch(s)) === String(State.batchFilter));
  if (search) students = students.filter(s => RankingEngine.matches(s, search));
  return students;
}

function renderAdminNotes() {
  const view = State.activeTab['notes_view'] || 'daily';
  const month = State.activeTab['notes_month'] || new Date().toISOString().slice(0, 7);
  const search = String(State.activeTab['notes_search'] || '').trim().toLocaleLowerCase('ar');
  const students = notesStudentsInView();
  const itemLabels = { gospel: 'قراءة الإنجيل', morningPrayer: 'صلاة باكر', eveningPrayer: 'صلاة الغروب', nightPrayer: 'صلاة النوم', communion: 'التناول', confession: 'الاعتراف' };
  const spiritualPolicy = SystemConfig.spiritualPolicy();
  const spiritualFulfillment = Number(SystemConfig.successPolicy().spiritualRequired) || 65;
  const dailyNotes = AppData.visitationNotes.filter(n => n.type === 'spiritualDaily' && !n.archived);
  const ranks = RankingEngine.monthlyNoteRanks(AppData.students, month, RankingEngine.currentScope(), spiritualPolicy);
  const summarizeMonth = student => {
    const monthNotes = dailyNotes.filter(n => String(n.studentId) === String(student.id) && String(n.noteDate || '').startsWith(month));
    const uniqueDays = [...new Set(monthNotes.map(n => n.noteDate))];
    /* النسب من نفس محرك النوتة (المسجَّل ÷ أيام الشهر) لا من قسمة بسيطة، والمطلوب
       الشهري ثابت كما في بطاقة الترم: نقص الشهر السابق لا يرفع مطلوب هذا الشهر. */
    const stats = TermPerformance.monthlyItemStats(monthNotes, spiritualPolicy, month);
    const itemStats = stats.stats;
    const confession = itemStats.find(item => item.key === 'confession') || null;
    const communion = itemStats.find(item => item.key === 'communion') || null;
    const dailyOk = itemStats.filter(item => item.kind === 'daily')
      .every(item => (item.passed !== undefined ? item.passed : item.percent >= spiritualFulfillment));
    const eligible = uniqueDays.length > 0 && dailyOk
      && Boolean(confession) && confession.done >= confession.required
      && Boolean(communion) && communion.done >= communion.required;
    return { days: uniqueDays.length, itemStats, below: stats.below, eligible, confession, communion };
  };
  /* اعتماد الشهر: كل رقم هنا من نفس ملخص الشهر الذي يقرأه الجدول تحته،
     والحالة الواحدة تسمّى باسم واحد في البطاقة وفي صف الدفعة. */
  let monthApprovalTop = '';
  if (view === 'monthly' && typeof UI !== 'undefined') {
    const perStudent = students.map(s => {
      const summary = summarizeMonth(s);
      const records = dailyNotes.filter(n => String(n.studentId) === String(s.id) && String(n.noteDate || '').startsWith(month));
      return { student: s, classKey: Helpers.studyBatch(s) || 'غير محدد', summary, hasRecords: records.length > 0 };
    });
    const eligibleCount = perStudent.filter(x => x.hasRecords && x.summary.eligible).length;
    const shortCount = perStudent.filter(x => x.hasRecords && !x.summary.eligible).length;
    const noneCount = perStudent.filter(x => !x.hasRecords).length;
    const classKeys = [...new Set(perStudent.map(x => x.classKey))];
    const noneStudents = perStudent.filter(x => !x.hasRecords).map(x => x.student);
    const staffDays = dailyNotes.filter(n => String(n.noteDate || '').startsWith(month)
      && n.entrySource === 'staff'
      && students.some(st => String(st.id) === String(n.studentId))).length;
    const monthDeadline = TermPerformance.noteDeadline(month, { policy: termSpiritualPolicy(), reminders: AppData.visitationNotes });
    /* الدفعة هي التجميع، والكتاب يُعرض على السطر نفسه: ترم واحد يسير بكتابين معًا. */
    const booksOf = list => [...new Set(list.map(x => String(x.student?.studyBook || x.student?.class || ''))
      .filter(value => value && value !== 'غير محدد'))];
    const classRows = classKeys.map(key => {
      const list = perStudent.filter(x => x.classKey === key);
      const ok = list.filter(x => x.hasRecords && x.summary.eligible).length;
      const short = list.filter(x => x.hasRecords && !x.summary.eligible).length;
      const none = list.filter(x => !x.hasRecords).length;
      const tone = none ? 'bad' : (short ? 'warn' : 'ok');
      const label = none ? `${none} بلا تقديم` : (short ? `${short} ناقص` : 'جاهز');
      const books = booksOf(list);
      return {
        cells: [
          `<div class="nm">${Helpers.escapeHtml(key)}</div><div class="sm">${Helpers.escapeHtml(books.length ? books.join(' · ') : 'الكتاب غير محدد')}</div>`,
          Helpers.escapeHtml(String(list.length)),
          Helpers.escapeHtml(String(ok)),
          Helpers.escapeHtml(String(short)),
          Helpers.escapeHtml(String(none)),
          UI.chip({ label, tone }),
          UI.button({ label: 'راجع الدفعة', onClick: `State.setStudentFilter('batchFilter','${Helpers.escapeHtml(key)}')` })
        ]
      };
    });
    monthApprovalTop = `
      ${UI.stats([
        { value: students.length, label: 'دارسًا في الشهر' },
        { value: eligibleCount, label: 'مؤهل' },
        { value: shortCount, label: 'ناقص' },
        { value: noneCount, label: 'بلا تقديم' }
      ], 'style="align-items:stretch"')}
      <div class="card">
        ${UI.cardHead({
          title: 'الشهر حسب الدفعة',
          note: 'سطر واحد لكل دفعة مع كتابها هذا الترم، وكل رقم فيه مجموع العمود فوقه. «راجع الدفعة» يفتح الدفعة نفسها.',
          actions: UI.button({ label: 'تصدير كشف الشهر', onClick: 'printMonthlySpiritualNoteReport()' })
        })}
        <div class="gold-line"></div>
        ${UI.dataTable({
          columns: [
            { label: 'الدفعة', width: '300px' },
            { label: 'الدارسون', width: '110px' },
            { label: 'مؤهل', width: '100px' },
            { label: 'ناقص', width: '100px' },
            { label: 'بلا تقديم', width: '110px' },
            { label: 'الحالة', width: '150px' },
            { label: '', width: '130px' }
          ],
          rows: classRows,
          empty: AppShell.renderEmptyState({ icon: '📔', title: 'لا يوجد دارسون', message: 'لا يوجد دارسون في نطاقك لهذا الشهر.' })
        })}
        <div class="footnote">${Helpers.escapeHtml(`${eligibleCount} مؤهل + ${shortCount} ناقص + ${noneCount} بلا تقديم = ${students.length}`)} · الشهر يُقفل ${DateFmt.arabic(monthDeadline.deadline)}</div>
      </div>
      <div class="card">
        ${UI.cardHead({
          title: 'ما يحتاج قرارك قبل الإرسال',
          note: `${Helpers.caseCount(shortCount + noneCount)} تحتاج قرارك = ${shortCount} ناقص + ${noneCount} بلا تقديم. سطر الخادم للعلم فقط ولا يُحسب حالة.`
        })}
        <div class="gold-line"></div>
        <div class="lines">
          <div class="line"><div><span>دارسون بلا أي تسجيل في الشهر</span>${noneStudents.length ? `<div class="footnote">${Helpers.escapeHtml(noneStudents.slice(0, 6).map(x => x.name || x.id).join(' · '))}${noneStudents.length > 6 ? ' …' : ''} — المهلة تنتهي ${DateFmt.arabic(monthDeadline.deadline)}</div>` : ''}</div><b>${noneStudents.length}</b></div>
          <div class="line"><div><span>دارسون ناقصهم بند أو أكثر</span><div class="footnote">أيام ناقصة أو تناول مرة واحدة · يمكن تسجيلها الآن من الجدول، أو تذكير الدارس قبل الإغلاق</div></div><b>${shortCount}</b></div>
          <div class="line"><div><span>أيام مسجّلة بمعرفة الخادم</span><div class="footnote">تسجيلات أدخلها الخادم عن الدارس · تُعرض على الدارس كسجلات عادية — للعلم فقط</div></div><b>${staffDays}</b></div>
        </div>
      </div>`;
  }

  return `
    ${renderClassFilterChips()}
    <div class="filters-bar">
      <div class="search-box filter-item" style="min-width:260px"><label>بحث عن دارس</label><input type="text" value="${Helpers.escapeHtml(search)}" id="notesSearch" placeholder="الاسم أو الكود أو الهاتف" oninput="filterNotesStudents(this.value)"></div>
      <div class="form-group"><label>الشهر</label><input type="month" value="${month}" onchange="State.activeTab['notes_month']=this.value;renderApp()"></div>
      <div class="form-group"><label>العرض</label><select onchange="State.activeTab['notes_view']=this.value;renderApp()"><option value="daily" ${view === 'daily' ? 'selected' : ''}>التسجيل اليومي</option><option value="monthly" ${view === 'monthly' ? 'selected' : ''}>التقرير الشهري</option></select></div>
      ${RankingEngine.scopeSwitcher()}
      <button class="btn btn-outline btn-sm" onclick="openSpiritualNoteRules()">⚙️ شروط أهلية الامتحان</button>
      <button class="btn btn-outline btn-sm" onclick="printMonthlySpiritualNoteReport()">🖨️ طباعة الكشف الشهري</button>
      ${(() => {
        const bulk = monthApprovalCandidates(students, month);
        if (!bulk.pending.length) return '';
        /* العدد يعني ما تقوله كلماته: من لديه سجلات تنتظر الاعتماد، لا كل من على الشاشة.
           ومن كان شهره ناقصًا يُذكر عدده صراحةً، فالاعتماد لا يجعله مؤهلًا. */
        const incomplete = bulk.pending.filter(x => !summarizeMonth(x.student).eligible).length;
        const title = `${bulk.pending.length} دارسًا لديهم سجلات تنتظر الاعتماد${incomplete ? `، منهم ${incomplete} شهرهم ناقص` : ''} — الاعتماد لا يغيّر الأهلية، وزر الاعتماد الفردي في كل صف يبقى كما هو`;
        return `<button class="btn btn-gold btn-sm" onclick="approveAllMonthlySpiritualNotes(${incomplete})" title="${Helpers.escapeHtml(title)}">✅ اعتماد الشهر لكل من ينتظر (${bulk.pending.length})</button>`;
      })()}
    </div>
    ${monthApprovalTop}
    <div class="card">
      <div class="card-title">📔 النوتة الروحية (${students.length})</div>
      <div class="gold-line"></div>
      <div class="info-msg">${RankingEngine.reportScope()} ${helpLink('staff-spiritual')}${view === 'monthly' ? ' <span class="notes-pin-hint">الاسم وعمود الاعتماد ثابتان، وبينهما يُسحب الجدول أفقيًا.</span>' : ''}</div>
      ${students.length === 0 ? '<div class="empty-state">لا يوجد دارسون مطابقون للفلاتر</div>' : view === 'daily' ? `
        <div class="table-wrap"><table><thead><tr><th>#</th><th>الاسم</th><th>الكود</th><th>الدفعة</th><th>الكتاب</th><th>أيام الشهر المسجلة</th><th>ترتيب التسجيل</th><th>إجراء</th></tr></thead><tbody>
        ${students.map((s, i) => {
          const summary = summarizeMonth(s);
          const monthRecords = dailyNotes.filter(n => String(n.studentId) === String(s.id) && String(n.noteDate || '').startsWith(month));
          const pending = monthRecords.filter(n => n.reviewStatus !== 'approved').length;
          return `<tr><td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td><td><code>${Helpers.escapeHtml(s.id)}</code></td><td>دفعة ${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}</td><td>${Helpers.escapeHtml(s.studyBook || s.class || '—')}</td><td><span class="badge badge-info">${summary.days} يوم</span></td><td>${RankingEngine.badge(ranks.days.get(String(s.id)))}</td><td><div class="table-actions"><button class="btn btn-gold btn-sm" onclick="openSpiritualNoteModal('${s.id}')">📝 تسجيل</button>${pending && noteActionFor(s) === 'approve' ? `<button class="btn btn-outline btn-sm" onclick="approveMonthlySpiritualNotes('${s.id}')">✅ اعتماد (${pending})</button>` : (pending && noteActionFor(s) === 'request' ? `<button class="btn btn-outline btn-sm" onclick="submitMonthlyNotesForApproval('${s.id}')">📤 إرسال للاعتماد (${pending})</button>` : '')}</div></td></tr>`;
        }).join('')}
        </tbody></table></div>` : `
        <div class="table-wrap"><table class="notes-month-table"><thead><tr><th class="notes-name">الدارس</th><th class="notes-elig">الأهلية</th><th class="notes-days">الأيام</th>${(students.length ? summarizeMonth(students[0]).itemStats : []).map(item => `<th class="notes-item">${Helpers.escapeHtml(item.label)}</th>`).join('') || Object.values(itemLabels).map(label => `<th class="notes-item">${label}</th>`).join('')}<th class="notes-approve">اعتماد الشهر</th></tr></thead><tbody>
        ${students.map(s => {
          const summary = summarizeMonth(s);
          const confessionCount = summary.confession ? summary.confession.done : 0;
          const eligible = summary.eligible;
          const monthRecords = dailyNotes.filter(n => String(n.studentId) === String(s.id) && String(n.noteDate || '').startsWith(month));
          const approvedCount = monthRecords.filter(n => n.reviewStatus === 'approved').length;
          const monthMark = (AppData.visitationNotes || []).find(note => note && note.type === 'spiritualMonthMark'
            && String(note.studentId) === String(s.id) && String(note.month) === month && String(note.status) === 'not_submitted');
          /* الشهر ما دام داخل مهلة تسجيله فلا حكم عليه: «جارٍ» كما في بطاقة الترم.
             الحكم «غير مؤهل» لا يُصدر إلا بعد انقضاء الموعد ونقص السجل. */
          const monthOpen = typeof TermPerformance.monthEntryOpen === 'function'
            ? TermPerformance.monthEntryOpen(month, { policy: termSpiritualPolicy(), studentId: s.id, reminders: AppData.visitationNotes })
            : month >= String(new Date().toISOString().slice(0, 7));
          const monthDeadline = TermPerformance.noteDeadline(month, { policy: termSpiritualPolicy(), studentId: s.id, reminders: AppData.visitationNotes });
          const statusCell = monthOpen
            ? `<span class="badge badge-info" title="يُغلق في ${DateFmt.arabic(monthDeadline.deadline)}${monthDeadline.source === 'override' ? ' (موعد استثنائي)' : ''}">جارٍ</span>`
            : (summary.days
              ? `<span class="badge ${eligible ? 'badge-success' : 'badge-danger'}">${eligible ? 'مؤهل' : 'غير مؤهل'}</span>${confessionCount ? '' : '<div class="cell-sub">لا اعتراف مسجل</div>'}`
              : '<span class="badge badge-danger">غير مؤهل</span><div class="cell-sub">لا يوجد تسجيل</div>');
          /* الشهر حالة واحدة لا كسر: «معتمد» أو «غير معتمد» ومن اعتمده ومتى.
             عدد الأيام المعتمدة يبقى سطرًا صغيرًا تحت الحالة، لا في عنوانها. */
          const monthApproved = monthRecords.length > 0 && approvedCount === monthRecords.length;
          const approverRecord = monthRecords.find(record => record.reviewedBy || record.approvedBy);
          const approverName = approverRecord ? (approverRecord.reviewedBy || approverRecord.approvedBy) : '';
          const approvedAt = approverRecord ? (approverRecord.reviewedAt || approverRecord.approvedAt || '') : '';
          const monthChip = monthApproved
            ? `<span class="badge badge-success">معتمد</span>`
            : (monthRecords.length ? `<span class="badge badge-warning">غير معتمد</span>` : `<span class="badge badge-info">بلا تقديم</span>`);
          const monthSub = monthApproved
            ? (approverName || approvedAt ? `${Helpers.escapeHtml(approverName || '')}${approvedAt ? `${approverName ? ' · ' : ''}${DateFmt.arabic(approvedAt)}` : ''}` : '')
            : (monthRecords.length ? `${approvedCount} من ${monthRecords.length} يومًا معتمد` : '');
          const approveAction = monthApproved
            ? ''
            : (noteActionFor(s) === 'approve'
              ? `<button class="btn btn-primary btn-sm" onclick="approveMonthlySpiritualNotes('${s.id}')">اعتماد الشهر</button>`
              : (noteActionFor(s) === 'request'
                ? `<button class="btn btn-outline btn-sm" onclick="submitMonthlyNotesForApproval('${s.id}')">إرسال للاعتماد</button>`
                : ''));
          const monthRank = ranks.days.get(String(s.id));
          /* «عدم التقديم» بنص مختصر داخل الجدول: نصه الكامل يوسّع العمود ويقطع بقية الأعمدة */
          const nonSubGate = canConfirmMonthNonSubmission() ? nonSubmissionGate(s.id, month) : null;
          const nonSubTitle = monthMark
            ? 'إلغاء اعتماد عدم التقديم'
            : (nonSubGate && nonSubGate.open ? 'اعتماد عدم التقديم' : `عدم التقديم يُفتح في ${DateFmt.arabic(nonSubGate ? nonSubGate.deadline : '')}`);
          const nonSub = !nonSubGate ? ''
            : (monthMark || nonSubGate.open
              ? `<button class="btn btn-outline btn-sm" title="${Helpers.escapeHtml(nonSubTitle)}" onclick="toggleMonthNonSubmission('${s.id}','${month}')">${monthMark ? '↺' : '🚫'}</button>`
              : `<button class="btn btn-outline btn-sm" disabled title="${Helpers.escapeHtml(nonSubTitle)}">🚫</button>`);
          return `<tr>
            <td class="notes-name"><div class="staff-name">${Helpers.escapeHtml(s.name)}</div><div class="cell-sub">${Helpers.escapeHtml(s.id)}</div></td>
            <td class="notes-elig">${statusCell}</td>
            <td class="notes-days"><b>${summary.days}</b><div class="cell-sub">${monthRank ? `الترتيب ${RankingEngine.badge(monthRank)}` : '—'}</div></td>
            ${summary.itemStats.map(x => `<td class="notes-item"><b>${x.percent}%</b><div class="cell-sub notes-frac">${typeof Helpers.numPair === 'function' ? Helpers.numPair(x.done, x.required, Helpers.escapeHtml(x.unit || 'يوم')) : `${x.done}/${x.required}`}</div></td>`).join('')}
            <td class="notes-approve">
              <div class="approve-line">${monthChip}<div class="table-actions">${approveAction}<button class="btn btn-outline btn-sm" title="تذكير متابعة — يُغلق في ${DateFmt.arabic(monthDeadline.deadline)}" onclick="openSpiritualReminderModal('${s.id}','${month}')">🔔</button>${nonSub}</div></div>
              ${monthSub ? `<div class="cell-sub notes-month-sub">${monthSub}</div>` : ''}
              ${monthMark ? `<div class="cell-sub">عدم تقديم مؤكد${monthMark.approvedBy ? ` (${Helpers.escapeHtml(monthMark.approvedBy)})` : ''}</div>` : ''}
            </td>
          </tr>`;
        }).join('')}
        </tbody></table></div><div class="info-msg">الحالة أعلاه محسوبة من السجلات المدخلة فقط. المطلوب في كل شهر ثابت من الإعدادات، ونقص شهر لا يُضاف إلى الشهر التالي ولا يُعوَّض بمضاعفة شهر آخر؛ الحكم على الترم تراكمي من الحد الأدنى في الإعدادات. ${helpLink('staff-spiritual')}</div>`}
    </div>
  `;
}

/* تذكير يدوي اختياري بعد مراجعة الشهر — معاينة فقط في هذه النسخة.
   النص المخزَّن عام بلا بند وبلا رقم، وتفصيل البند يظهر للدارس وحده في صفحته. */
function openSpiritualReminderModal(studentId, month) {
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const policy = SystemConfig.spiritualPolicy();
  const notes = (AppData.visitationNotes || []).filter(note => String(note.studentId) === String(studentId));
  const stats = TermPerformance.monthlyItemStats(notes, policy, month);
  const gate = nonSubmissionGate(studentId, month);
  const rows = stats.stats.map(item => `<tr><td>${Helpers.escapeHtml(item.label)}</td><td>${typeof Helpers.numPair === 'function' ? Helpers.numPair(item.done, item.required, Helpers.escapeHtml(item.unit || 'يوم')) : `${item.done} / ${item.required}`}</td><td>${item.percent}%</td><td>${item.below ? '<span class="badge badge-warning">أقل من الهدف</span>' : '<span class="badge badge-success">مستوفٍ</span>'}</td><td><label><input type="radio" name="reminderItem" value="${item.key}"> ${Helpers.escapeHtml(item.label)}</label></td></tr>`).join('');
  const draft = TermPerformance.spiritualReminder(studentId, month, null, gate.deadline);
  showModal(`
    <h3 style="margin-top:0">🔔 تذكير متابعة — ${Helpers.escapeHtml(student.name || student.id)} • ${Helpers.escapeHtml(month)}</h3>
    <div class="gold-line"></div>
    <div class="info-msg">الإرسال يكتب إشعارًا للدارس داخل النظام يظهر في شريط إشعاراته بشارة غير مقروء. لا يُرسل بريد ولا رسالة خارج التطبيق. ${helpLink('staff-spiritual')}</div>
    <div class="table-wrap"><table><thead><tr><th>البند</th><th>المسجَّل / المطلوب</th><th>النسبة</th><th>الحالة</th><th>تحديد للتفصيل</th></tr></thead><tbody>${rows || '<tr><td colspan="5">لا توجد بنود</td></tr>'}</tbody></table></div>
    <div class="form-group"><label>الموعد النهائي لهذا الدارس في هذا الشهر</label><input type="date" id="reminderDeadline" value="${Helpers.escapeHtml(gate.deadline)}"><small>الافتراضي من الإعدادات: ${DateFmt.render(gate.defaultDeadline)}${gate.source === 'override' ? ' — وهذا موعد استثنائي محفوظ من تذكير سابق' : ''}</small></div>
    <div class="section-header">ما سيصل للدارس</div>
    <div class="info-msg"><strong>${Helpers.escapeHtml(draft.notification.title)}</strong><br>${Helpers.escapeHtml(draft.notification.body)}<br><small>المستلم: الدارس وحده — لا يُذكر أي بند ولا أي رقم في نص الإشعار.</small></div>
    <div class="info-msg">التفصيل الذي يراه الدارس في صفحته فقط: البند المحدد وشهره. لا يُرسل لأي خادم ولا يُكتب في إشعار يقرأه غيره.</div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button><button class="btn btn-gold" onclick="sendSpiritualReminder('${student.id}','${month}')">🔔 إرسال التذكير</button></div>
  `, 'modal-lg');
}

/* إرسال التذكير فعلًا: إشعار للدارس + حفظ الموعد النهائي الاستثنائي + سطر تدقيق. */
async function sendSpiritualReminder(studentId, month) {
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const recipientUid = String(student.uid || student.authUid || '');
  if (!recipientUid) return showToast('لا يوجد حساب دخول لهذا الدارس، فلا يمكن إيصال إشعار له', 'error');
  const deadline = String(document.getElementById('reminderDeadline')?.value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return showToast('حدد الموعد النهائي أولًا', 'error');
  const actor = SystemConfig.actorStamp();
  const nowIso = new Date().toISOString();
  const draft = TermPerformance.spiritualReminder(studentId, month, null, deadline);
  const notification = {
    id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    entityType: 'spiritual_followup',
    sourceId: `${studentId}::${month}`,
    recipientUid,
    title: draft.notification.title,
    message: draft.notification.body,
    priority: 'normal',
    createdAt: nowIso,
    readAt: null,
    status: 'unread',
    studentId, month, deadline
  };
  const record = {
    type: 'spiritualReminder', studentId, month, deadline,
    defaultDeadline: TermPerformance.noteDeadline(month, { policy: termSpiritualPolicy(), studentId, reminders: [] }).defaultDeadline,
    sentBy: actor.name, sentById: actor.uid, sentAt: nowIso,
    ...AttendanceEngine.termFieldsFor(studentId)
  };
  try {
    showLoading('جارٍ إرسال التذكير...');
    /* السجل والإشعار في دفعة واحدة: كتابة مرفوضة لا تترك إشعارًا، وإعادة المحاولة لا تكرر الإشعار */
    const saved = await DB.sendSpiritualReminder({ note: record, notification });
    AppData.visitationNotes.push({ ...record, ...saved.note });
    try {
      await DB.addLog({
        action: 'إرسال تذكير نوتة روحية', studentId,
        details: `${month}: موعد نهائي ${deadline} — أرسله ${actor.name}${actor.roleLabel ? ` (${actor.roleLabel})` : ''}`,
        actorName: actor.name, actorUid: actor.uid, actorRole: actor.role, actorRoleLabel: actor.roleLabel
      });
    } catch (logError) {
      console.error('تعذر تسجيل سطر التدقيق', logError);
    }
    hideLoading();
    closeModal();
    showToast('🔔 أُرسل التذكير إلى الدارس');
    renderApp();
  } catch (error) {
    hideLoading();
    console.error(error);
    showToast(error?.code === 'permission-denied' ? 'صلاحيتك لا تسمح بإرسال تذكير لهذا الدارس' : 'تعذر إرسال التذكير', 'error');
  }
}

function filterNotesStudents(value) {
  setTableSearch('notes_search', value, 'notesSearch');
}

/* الاعتماد النهائي للنوتة: نفس شرط قاعدة visitation_notes/spiritualMonthlyNotes —
   مشغّل عام (كاهن أو مطور أو أدمن) أو تفويض اعتماد نهائي سارٍ يغطي نطاق سجل الدارس.
   صلاحية spiritualNotes.approve وحدها لا تعتمد شيئاً في القاعدة، فلا تُظهر الزر. */
/* إجراء النوتة لسجل دارس: approve أو request أو none — من نفس الدالة التي تحكم القاعدة */
function noteActionFor(student) {
  return Helpers.noteApprovalAction(State.currentUser?.data || {}, Helpers.finalApprovalContext(student));
}

function canApproveMonthlyNotes(studentOrId) {
  const user = State.currentUser;
  if (!user || user.type === 'student') return false;
  const student = studentOrId && typeof studentOrId === 'object'
    ? studentOrId
    : (AppData.students || []).find(s => String(s.id) === String(studentOrId)) || null;
  return Helpers.canApproveSpiritualNotes(user.data || {}, Helpers.finalApprovalContext(student));
}

function canSubmitMonthlyNotesForApproval() {
  const user = State.currentUser;
  if (!user || user.type === 'student' || canApproveMonthlyNotes()) return false;
  /* رفع الطلب متاح لكل موظف غير معتمد: الطلب يذهب لطابور الأب الكاهن في approvalRequests */
  return true;
}

function submitMonthlyNotesForApproval(studentId) {
  if (!canSubmitMonthlyNotesForApproval()) return showToast('ليس لديك صلاحية رفع النوتة للاعتماد', 'error');
  const month = State.activeTab['notes_month'] || new Date().toISOString().slice(0, 7);
  const student = (AppData.students || []).find(s => String(s.id) === String(studentId));
  const records = AppData.visitationNotes.filter(n =>
    n.type === 'spiritualDaily' &&
    String(n.studentId) === String(studentId) &&
    String(n.noteDate || '').startsWith(month) &&
    n.reviewStatus !== 'approved'
  );
  if (!records.length) return showToast('لا توجد سجلات تنتظر الاعتماد لهذا الشهر', 'warning');
  if (typeof ApprovalCenter === 'undefined') return showToast('مركز الاعتمادات غير متاح حالياً', 'error');
  let request;
  try {
    request = ApprovalCenter.submitRequest(State.currentUser, {
      operationType: 'spiritual_note_monthly',
      operationLabel: `اعتماد النوتة الروحية (${student?.name || studentId} — ${month})`,
      senderUnit: 'متابعة النوتة الروحية',
      scope: { classGroups: [student?.classGroup || student?.batchYear].filter(Boolean) },
      targetRef: { collection: 'visitation_notes', studentId, month },
      payloadSnapshot: { studentId, month, count: records.length, noteIds: records.map(r => r.id) }
    });
  } catch (e) {
    return showToast(e.message || 'تعذّر رفع الطلب للاعتماد', 'error');
  }
  /* لا نعلن الإرسال قبل تأكيد الحفظ: مرفوض أو لم يصل ⇒ يقول ذلك صراحةً */
  showToast('⏳ جارٍ إرسال الطلب...', 'info');
  ApprovalCenter.whenSaved(request.id).then(result => {
    const outcome = ApprovalCenter.sendOutcomeMessage(result);
    showToast(result.state === 'saved' ? `📤 تم إرسال ${records.length} سجل إلى مركز الاعتمادات للأب الكاهن` : outcome.text, outcome.type);
    renderApp();
  }).catch(e => {
    showToast(e.message || 'تعذّر إرسال الطلب', 'error');
    renderApp();
  });
}

/* اعتماد «عدم تقديم النوتة» لشهر نقطة اعتماد لأمين خدمة إعداد خدام (أو الأب الكاهن)، لا لخادم إعداد خدام. */
function canConfirmMonthNonSubmission() {
  const user = State.currentUser;
  if (!user || user.type === 'student') return false;
  const data = user.data || {};
  /* العلامة تُكتب في visitation_notes وتحتاج spiritualNotes.create، لا صلاحية اعتماد فقط */
  const isGlobalOperator = Helpers.isFatherPriest(data) || Helpers.isDeveloper(user) || String(data.role || '').toLowerCase() === 'admin';
  return isGlobalOperator || Helpers.canAddVisitationNotes(data);
}

/* تأكيد «عدم تقديم مؤكد» لشهر — العلامة الوحيدة التي تُشغّل شرط الحرمان من الامتحان.
   تُكتب في visitation_notes بنوع spiritualMonthMark مع الشهر والدارس ومن اعتمدها،
   فيقرأها محرك النوتة من هناك. */
/* زر «عدم التقديم» لا يُفتح قبل انتهاء الموعد النهائي للشهر، ويقرأ الموعد الاستثنائي إن وُجد. */
function nonSubmissionGate(studentId, month) {
  /* الموعد يُقرأ من سياسة الترم المحلولة: ترم بلا إعداد محفوظ يأخذ الافتراضي، فلا يسقط القسم */
  return TermPerformance.nonSubmissionOpen(month, {
    policy: termSpiritualPolicy(), studentId, reminders: AppData.visitationNotes || [], today: new Date()
  });
}

function nonSubmissionAction(studentId, month, monthMark) {
  if (monthMark) {
    return `<button class="btn btn-warning btn-sm" onclick="toggleMonthNonSubmission('${studentId}','${month}')">↩️ إلغاء اعتماد عدم التقديم</button>`;
  }
  const gate = nonSubmissionGate(studentId, month);
  if (!gate.open) {
    return `<button class="btn btn-outline btn-sm" disabled title="يُفتح بعد الموعد النهائي">🚫 اعتماد عدم التقديم — يُفتح في ${DateFmt.render(gate.deadline)}</button><br><small>الموعد النهائي ${DateFmt.render(gate.deadline)}${gate.source === 'override' ? ' (استثنائي)' : ''}</small>`;
  }
  return `<button class="btn btn-outline btn-sm" onclick="toggleMonthNonSubmission('${studentId}','${month}')">🚫 اعتماد عدم التقديم</button><br><small>الموعد النهائي ${DateFmt.render(gate.deadline)} انتهى</small>`;
}

async function toggleMonthNonSubmission(studentId, month) {
  const user = State.currentUser;
  if (!canConfirmMonthNonSubmission()) {
    return showToast('⚠️ اعتماد عدم تقديم النوتة مقصور على أمين الخدمة أو الأب الكاهن', 'error');
  }
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const existing = (AppData.visitationNotes || []).find(note => note && note.type === 'spiritualMonthMark'
    && String(note.studentId) === String(studentId) && String(note.month) === String(month) && String(note.status) === 'not_submitted');
  const actor = SystemConfig.actorStamp();
  try {
    if (existing) {
      await DB.updateVisitationNote(existing.id, {
        status: 'submitted', approvedBy: actor.name, approvedById: actor.uid, approvedAt: new Date().toISOString()
      });
      existing.status = 'submitted';
      await DB.addLog({
        action: 'إلغاء اعتماد عدم تقديم النوتة', studentId,
        details: `${month}: أُلغي الاعتماد بواسطة ${actor.name}`,
        actorName: actor.name, actorUid: actor.uid, actorRole: actor.role, actorRoleLabel: actor.roleLabel
      });
      showToast('↩️ أُلغي اعتماد عدم التقديم لهذا الشهر');
    } else {
      const note = {
        type: 'spiritualMonthMark', studentId, month, status: 'not_submitted', reviewStatus: 'draft',
        note: 'اعتماد عدم تقديم النوتة لهذا الشهر',
        approvedBy: actor.name, approvedById: actor.uid, approvedAt: new Date().toISOString(),
        approvedRole: actor.role, approvedRoleLabel: actor.roleLabel,
        ...AttendanceEngine.termFieldsFor(studentId)
      };
      const saved = await DB.addVisitationNote(note);
      AppData.visitationNotes.push({ ...note, ...saved });
      await DB.addLog({
        action: 'اعتماد عدم تقديم النوتة', studentId,
        details: `${month}: اعتمد عدم التقديم ${actor.name}${actor.roleLabel ? ` (${actor.roleLabel})` : ''}`,
        actorName: actor.name, actorUid: actor.uid, actorRole: actor.role, actorRoleLabel: actor.roleLabel
      });
      showToast('🚫 تم اعتماد عدم التقديم لهذا الشهر');
    }
    renderApp();
  } catch (error) {
    console.error(error);
    showToast(error?.code === 'permission-denied' ? 'صلاحيتك لا تسمح بتأكيد عدم التقديم لهذا الدارس' : 'تعذر حفظ علامة الشهر', 'error');
  }
}

/* كتابة واحدة للاعتماد الشهري: الفردي والجماعي يمرّان من هنا، فالسجل لكل دارس
   واحد لا يختلف باختلاف الطريق — من اعتمد ومتى، ولا حقل إضافي يفرّق بينهما. */
/* اعتماد شهر دارس: ختم السجلات وسجل التغيير في دفعة واحدة.
   حتى اليوم كان الاعتماد يختم ولا يسجّل شيئًا: بعد سنة لا يُعرف أن الشهر اعتُمد
   كشهر، ولا من اعتمده، ولا حالة كل سجل قبله. سجل التغيير هو ما يجيب ذلك. */
async function approveMonthForStudent(studentId, month) {
  const records = (AppData.visitationNotes || []).filter(n =>
    n.type === 'spiritualDaily' &&
    String(n.studentId) === String(studentId) &&
    String(n.noteDate || '').startsWith(month) &&
    n.reviewStatus !== 'approved'
  );
  if (!records.length) return 0;
  const student = (AppData.students || []).find(s => String(s.id) === String(studentId))
    || { id: studentId, name: studentId };
  const reviewedBy = State.currentUser?.data?.name || State.currentUser?.email || 'مسؤول معتمد';
  const reviewedAt = new Date().toISOString();
  const canBatch = typeof ChangeRecord !== 'undefined' && typeof writeBatch === 'function' && typeof db !== 'undefined';
  if (canBatch) {
    const batch = writeBatch(db);
    ChangeRecord.appendMonthApproval(batch, { student, month, records, actor: State.currentUser, reviewedBy, reviewedAt });
    await batch.commit();
  } else {
    await Promise.all(records.map(async note => {
      await DB.updateVisitationNote(note.id, { reviewStatus: 'approved', reviewedBy, reviewedAt });
    }));
  }
  records.forEach(note => {
    note.reviewStatus = 'approved';
    note.reviewedBy = reviewedBy;
    note.reviewedAt = reviewedAt;
  });
  return records.length;
}

/* من ينتظر الاعتماد فعلًا في هذا الشهر، ومن يمنعه الطريق الفردي نفسه. */
function monthApprovalCandidates(students, month) {
  const pending = [];
  const skipped = [];
  (students || []).forEach(student => {
    const records = (AppData.visitationNotes || []).filter(n =>
      n.type === 'spiritualDaily' &&
      String(n.studentId) === String(student.id) &&
      String(n.noteDate || '').startsWith(month) &&
      n.reviewStatus !== 'approved'
    );
    if (!records.length) return;
    if (noteActionFor(student) !== 'approve') {
      skipped.push({ student, reason: 'لم يُرفع طلب اعتماده بعد', records });
      return;
    }
    if (!canApproveMonthlyNotes(student)) {
      skipped.push({ student, reason: 'الاعتماد النهائي ليس من صلاحيتك', records });
      return;
    }
    pending.push({ student, records });
  });
  return { pending, skipped };
}

async function approveMonthlySpiritualNotes(studentId) {
  if (!canApproveMonthlyNotes(studentId)) return showToast('الاعتماد النهائي للنوتة مقصور على الأب الكاهن أو من لديه تفويض اعتماد نهائي ساري', 'error');
  const month = State.activeTab['notes_month'] || new Date().toISOString().slice(0, 7);
  const pendingRecords = (AppData.visitationNotes || []).filter(n =>
    n.type === 'spiritualDaily' &&
    String(n.studentId) === String(studentId) &&
    String(n.noteDate || '').startsWith(month) &&
    n.reviewStatus !== 'approved'
  );
  if (!pendingRecords.length) return showToast('لا توجد سجلات تنتظر الاعتماد لهذا الشهر', 'warning');
  try {
    showLoading('جارٍ اعتماد النوتة الشهرية...');
    const approved = await approveMonthForStudent(studentId, month);
    showToast(`✅ تم اعتماد ${approved} سجل شهري`);
    closeModal();
    renderApp();
  } catch (error) {
    console.error(error);
    const msg = error?.code === 'permission-denied'
      ? 'الاعتماد النهائي للنوتة الروحية مقصور على الأب الكاهن أو من لديه تفويض اعتماد ساري'
      : 'تعذر اعتماد النوتة الشهرية';
    showToast(msg, 'error');
  } finally { hideLoading(); }
}

/* اعتماد الشهر لكل من ينتظر: اختصار للعدد الكبير، لا طريق وحيد.
   الزر الفردي في كل صف يبقى كما هو، ومن يمنعه الطريق الفردي يُسمّى هنا ولا يُعتمد. */
async function approveAllMonthlySpiritualNotes(incompleteCount = 0) {
  const month = State.activeTab['notes_month'] || new Date().toISOString().slice(0, 7);
  const inView = notesStudentsInView();
  const { pending, skipped } = monthApprovalCandidates(inView, month);
  if (!pending.length) {
    return showToast(skipped.length
      ? `لا أحد ينتظر اعتمادك في هذا الشهر — ${skipped.length} بحاجة إلى قرار: ${skipped.slice(0, 4).map(x => x.student.name || x.student.id).join('، ')}`
      : 'لا توجد سجلات تنتظر الاعتماد في هذا الشهر', 'warning');
  }
  const recordCount = pending.reduce((sum, x) => sum + x.records.length, 0);
  const skippedNames = skipped.slice(0, 6).map(x => `${x.student.name || x.student.id} (${x.reason})`).join('، ');
  const message = `اعتماد شهر ${month} لـ ${pending.length} دارسًا — ${recordCount} سجلًا؟\n`
    + `كل دارس يأخذ سجل الاعتماد نفسه: من اعتمد ومتى.`
    + `${incompleteCount ? `\nℹ️ ${incompleteCount} منهم شهره ناقص: يُعتمد ما سُجّل، ولا يصبح مؤهلًا بالاعتماد.` : ''}`
    + `${skipped.length ? `\n⚠️ ${skipped.length} لن يُعتمدوا: ${skippedNames}${skipped.length > 6 ? ' وآخرون' : ''}.` : ''}`;
  if (!confirm(message)) return;
  let studentsDone = 0;
  let recordsDone = 0;
  const failed = [];
  try {
    for (let i = 0; i < pending.length; i++) {
      const { student } = pending[i];
      showLoading(`جارٍ الاعتماد... ${i + 1} من ${pending.length}`);
      try {
        recordsDone += await approveMonthForStudent(student.id, month);
        studentsDone++;
      } catch (error) {
        console.error(error);
        failed.push(student.name || student.id);
      }
    }
    /* السجل الحسّاس يقول إنه اعتماد جماعي بعدد من اعتمد، لا سطورًا تشبه القرارات الفردية. */
    if (typeof DB.addSensitiveAuditLog === 'function' && studentsDone) {
      await DB.addSensitiveAuditLog({
        operationType: 'spiritual_note_month_bulk',
        scope: month,
        afterCount: recordsDone,
        studentsCount: studentsDone,
        skippedCount: skipped.length,
        result: failed.length ? 'partial' : 'success',
        errors: failed
      }).catch(() => {});
    }
    const skipNote = skipped.length ? ` • تُخطّي ${skipped.length} بحاجة إلى قرار` : '';
    const failNote = failed.length ? ` • فشل ${failed.length}: ${failed.slice(0, 4).join('، ')}` : '';
    showToast(
      `✅ اعتُمد شهر ${month} لـ ${studentsDone} دارسًا (${recordsDone} سجلًا)${skipNote}${failNote}`,
      (failed.length || skipped.length) ? 'warning' : 'success'
    );
    renderApp();
  } finally { hideLoading(); }
}

function openSpiritualNoteModal(studentId) {
  const student = AppData.students.find(s => String(s.id) === String(studentId));
  if (!student) return;
  const studentEntry = State.currentUser?.type === 'student';
  if (studentEntry && String(student.id) !== String(State.currentUser?.data?.id)) {
    return showToast('ليس من حقك فتح نوتة دارس آخر', 'error');
  }
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const isoLocal = date => {
    const offset = date.getTimezoneOffset();
    return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
  };
  const selectedDate = State.activeTab['spiritual_note_date'] || isoLocal(today);
  const existing = AppData.visitationNotes.find(n => n.type === 'spiritualDaily' && String(n.studentId) === String(studentId) && n.noteDate === selectedDate);
  const items = existing?.items || {};
  const isApproved = existing?.reviewStatus === 'approved';
  const isAdminApprovalContext = noteActionFor(student) === 'approve';
  /* التصحيح المباشر: الأب الكاهن وحده، وعلى نوتة معتمدة قائمة. */
  const canCorrect = isApproved && !!existing?.id && Helpers.isFatherPriest(State.currentUser?.data);
  const dateBounds = studentEntry ? `min="${isoLocal(yesterday)}" max="${isoLocal(today)}"` : '';
  const labels = {
    gospel: 'قراءة الإنجيل', morningPrayer: 'صلاة باكر', eveningPrayer: 'صلاة الغروب',
    nightPrayer: 'صلاة النوم', communion: 'التناول', confession: 'الاعتراف'
  };
  showModal(`
    <h3>📔 نوتة ${Helpers.escapeHtml(student.name)} الروحية</h3>
    <div class="form-grid">
      <div><strong>الكود:</strong> <code>${Helpers.escapeHtml(student.id)}</code></div>
      <div><strong>الدفعة:</strong> دفعة ${Helpers.escapeHtml(Helpers.studyBatch(student) || '—')}</div>
    </div>
    <div class="form-group" style="margin-top:12px"><label>التاريخ</label><input type="date" id="spiritualNoteDate" value="${selectedDate}" ${dateBounds} onchange="reloadSpiritualNote('${studentId}', this.value)"></div>
    ${!studentEntry && existing ? `<div class="info-msg">مصدر النوتة: <strong>${Helpers.escapeHtml(SpiritualNoteEngine.authorLabel(existing))}</strong>${existing.lastEditedBy ? ` • آخر تعديل: ${Helpers.escapeHtml(existing.lastEditedBy)}` : ''} — هذا البيان يظهر للخادم فقط.</div>` : ''}
    <div class="form-section">
      <div class="section-header">بنود اليوم</div>
      ${canCorrect ? `<div class="info-msg" style="margin-bottom:8px">هذه نوتة معتمدة. القيمة المعتمدة ظاهرة بجانب كل بند: عدّل ما يحتاج تصحيحًا ثم اضغط «حفظ التصحيح»، فيبقى المعتمد السابق في سجل التغيير.</div>` : ''}
      ${Object.entries(labels).map(([key, label]) => `<label style="display:flex;gap:10px;align-items:center;padding:8px;border-bottom:1px solid #eee"><input type="checkbox" id="spiritual_${key}" ${items[key] === true ? 'checked' : ''}><span style="flex:1">${label}</span>${canCorrect ? `<span style="font-size:12px;color:#6b7280">المعتمد: <strong>${items[key] === true ? '✓' : '✗'}</strong></span>` : ''}</label>`).join('')}
    </div>
    ${canCorrect ? `<div class="form-group"><label>النص المعتمد الآن</label><div class="info-msg" style="white-space:pre-wrap">${Helpers.escapeHtml(existing?.text || '—')}</div></div>` : ''}
    <div class="form-group"><label>${studentEntry ? 'ملاحظات الدارس' : 'ملاحظات الخادم'}${canCorrect ? ' (النص بعد التصحيح)' : ''}</label><textarea id="spiritualNoteText" rows="3">${Helpers.escapeHtml(existing?.text || '')}</textarea></div>
    ${studentEntry
      ? '<div class="info-msg">الدارس يسجّل نوتة اليوم أو أمس فقط، ويطّلع على نقطته الروحية الخاصة به.</div>'
      : `<div class="info-msg">الخادم أو أمين الخدمة يكتب أي تاريخ. ${helpLink('staff-spiritual')}</div>`}
    <div class="modal-actions">
      ${canCorrect
        ? `<button class="btn btn-gold" onclick="correctApprovedSpiritualNote('${existing.id}', '${studentId}')">🛠️ حفظ التصحيح</button>`
        : (isApproved
          ? `<div class="info-msg" style="margin:0">🔒 النوتة معتمدة ولا تُعدَّل. تصحيحها للأب الكاهن وحده. <button class="btn btn-outline btn-sm" onclick="requestNoteCorrection('${existing.id}', '${studentId}')">📝 اطلب تصحيحًا</button></div>`
          : `<button class="btn btn-gold" onclick="saveSpiritualNote('${studentId}')">💾 حفظ النوتة اليومية</button>`)}
      ${existing?.id && !isApproved && isAdminApprovalContext ? `<button class="btn btn-outline" onclick="approveSpiritualNote('${existing.id}', '${studentId}')">✅ اعتماد النوتة</button>` : (existing?.id && !isApproved && noteActionFor(student) === 'request' ? `<button class="btn btn-outline" onclick="submitMonthlyNotesForApproval('${studentId}')">📤 إرسال للاعتماد</button>` : '')}
      <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

function openStudentSpiritualNoteModal(studentId) {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  State.activeTab['spiritual_note_date'] = new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
  openSpiritualNoteModal(studentId);
}

async function approveSpiritualNote(noteId, studentId) {
  if (!canApproveMonthlyNotes(studentId)) return showToast('ليس لديك صلاحية اعتماد النوتة', 'error');
  try {
    await DB.updateVisitationNote(noteId, {
      reviewStatus: 'approved',
      reviewedBy: State.currentUser?.data?.name || State.currentUser?.email || 'مسؤول معتمد',
      reviewedAt: new Date().toISOString()
    });
    const note = AppData.visitationNotes.find(n => n.id === noteId);
    if (note) Object.assign(note, { reviewStatus: 'approved' });
    closeModal();
    showToast('✅ تم اعتماد النوتة الروحية');
    renderApp();
  } catch (error) {
    console.error(error);
    showToast('❌ تعذر اعتماد النوتة', 'error');
  }
}

/* تصحيح نوتة معتمدة: الأب الكاهن يصلح الخطأ من الشاشة نفسها بلا طلب ولا سبب مكتوب،
   والنوتة تبقى معتمدة، والمعتمد السابق يُعرض عليه بعد الحفظ ويُحفظ في سجل التغيير. */
async function correctApprovedSpiritualNote(noteId, studentId) {
  const user = State.currentUser;
  if (!Helpers.isFatherPriest(user?.data)) return showToast('تصحيح النوتة المعتمدة للأب الكاهن وحده', 'error');
  const existing = AppData.visitationNotes.find(n => n.id === noteId);
  if (!existing || existing.reviewStatus !== 'approved') return showToast('لا نوتة معتمدة للتصحيح', 'error');
  const keys = ['gospel', 'morningPrayer', 'eveningPrayer', 'nightPrayer', 'communion', 'confession'];
  const items = {};
  keys.forEach(key => { items[key] = document.getElementById(`spiritual_${key}`).checked; });
  const text = document.getElementById('spiritualNoteText').value.trim();
  const next = { items, text };
  const moved = ChangeRecord.movedSteps(ChangeRecord.noteCorrectionSteps(existing, next));
  if (!moved.length) return showToast('لا تغيير في النوتة — لم يُكتب سجل', 'info');
  try {
    showLoading('جارٍ حفظ التصحيح...');
    const batch = writeBatch(db);
    const written = ChangeRecord.appendNoteCorrection(batch, { note: existing, next, actor: user, reason: '' });
    await batch.commit();
    Object.assign(existing, { items, text, lastEditedBy: user?.data?.name || user?.email || '' });
    /* النوتة تُحسب في نتيجة الترم: تصحيحها بعد الاعتماد يرجّع النتيجة للمراجعة. */
    let reopened = null;
    const termId = existing.termId || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
    if (termId && typeof ResultEngine !== 'undefined' && typeof ResultEngine.reopenAfterCorrection === 'function') {
      const studentRecord = (AppData.students || []).find(item => String(item.id) === String(existing.studentId));
      if (studentRecord) {
        try {
          reopened = await ResultEngine.reopenAfterCorrection(studentRecord, termId, user?.data || user, {
            reason: `تصحيح نوتة ${existing.noteDate || ''}`.trim(),
            steps: moved
          });
        } catch (error) { console.error('تعذر إرجاع النتيجة للمراجعة', error); }
      }
    }
    closeModal();
    showToast(reopened
      ? '✅ تم حفظ التصحيح — ورجعت نتيجة الترم إلى «تحت المراجعة» لاعتماد جديد'
      : '✅ تم حفظ التصحيح — القيمة السابقة محفوظة في سجل التغيير');
    showNoteCorrectionReceipt(existing, moved, !!reopened);
    renderApp();
    return written;
  } catch (error) {
    console.error(error);
    const msg = error?.code === 'permission-denied'
      ? '❌ لا توجد صلاحية لتصحيح نوتة معتمدة'
      : '❌ تعذر حفظ التصحيح';
    showToast(msg, 'error');
  } finally { hideLoading(); }
}

/* من لا يملك تصحيح نوتة معتمدة يفتح طلبًا من الشاشة نفسها، لا رسالة تَعِد بشيء غير موجود. */
function requestNoteCorrection(noteId, studentId) {
  const note = (AppData.visitationNotes || []).find(item => String(item.id) === String(noteId));
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!note) return showToast('لم يتم العثور على النوتة', 'error');
  if (typeof openCorrectionRequestModal !== 'function') return showToast('طلب التصحيح غير متاح الآن', 'error');
  return openCorrectionRequestModal({
    area: 'spiritual_note',
    collection: 'visitation_notes',
    docId: noteId,
    studentId,
    termId: note.termId || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : ''),
    label: `${student?.name || studentId} — ${note.noteDate || ''}`
  });
}

/* المعتمد السابق يبقى ظاهرًا على الشاشة بعد التصحيح، لا في السجل وحده. */
function showNoteCorrectionReceipt(note, moved, reopened = false) {
  const label = key => ChangeRecord.NOTE_ITEM_LABELS[key.replace('items.', '')] || key;
  const show = value => value === true ? '✓' : (value === false ? '✗' : (value || '—'));
  showModal(`
    <h3>🛠️ تصحيح نوتة ${Helpers.escapeHtml(note.studentName || note.studentId || '')} — ${Helpers.escapeHtml(note.noteDate || '')}</h3>
    <div class="info-msg">${reopened ? 'النوتة ما زالت معتمدة، لكن نتيجة الترم رجعت إلى «تحت المراجعة» لأن نوتة داخلها تحرّكت: أعد احتسابها ثم اعتمدها من جديد.' : 'النوتة ما زالت معتمدة. هذا ما تحرّك، والمعتمد السابق بجانبه:'}</div>
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>البند</th><th>المعتمد السابق</th><th>بعد التصحيح</th></tr></thead>
      <tbody>${moved.map(step => `<tr><td>${Helpers.escapeHtml(label(step.field))}</td><td>${Helpers.escapeHtml(show(step.before))}</td><td>${Helpers.escapeHtml(show(step.after))}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
  `);
}

function reloadSpiritualNote(studentId, noteDate) {
  State.activeTab['spiritual_note_date'] = noteDate;
  openSpiritualNoteModal(studentId);
}

async function saveSpiritualNote(studentId) {
  const noteDate = document.getElementById('spiritualNoteDate').value;
  if (!noteDate) return showToast('اختر تاريخ النوتة', 'error');
  const user = State.currentUser;
  const studentEntry = user?.type === 'student';
  if (studentEntry && String(studentId) !== String(user?.data?.id)) {
    return showToast('لا يمكنك تسجيل نوتة دارس آخر', 'error');
  }
  if (!studentEntry && user?.type !== 'admin' && !Helpers.canAddVisitationNotes(user?.data)) {
    return showToast('⚠️ لا تملك صلاحية تسجيل النوتة الروحية', 'error');
  }
  // قاعدة النافذة: الدارس اليوم وأمس فقط، وخادم إعداد خدام يكتب أي تاريخ
  if (studentEntry && !SpiritualNoteEngine.inStudentWindow(noteDate)) {
    return showToast('يمكن للدارس تسجيل نوتة اليوم أو أمس فقط', 'error');
  }
  const student = AppData.students.find(s => String(s.id) === String(studentId));
  const keys = ['gospel', 'morningPrayer', 'eveningPrayer', 'nightPrayer', 'communion', 'confession'];
  const items = {};
  keys.forEach(key => { items[key] = document.getElementById(`spiritual_${key}`).checked; });
  const existing = AppData.visitationNotes.find(n => n.type === 'spiritualDaily' && String(n.studentId) === String(studentId) && n.noteDate === noteDate);
  if (Helpers.isSpiritualNoteLocked(existing)) {
    const msg = studentEntry
      ? '⚠️ النوتة المعتمدة تحتاج طلب تصحيح من المسؤول'
      : '⚠️ النوتة المعتمدة غير قابلة للتعديل — استخدم مسار طلب التصحيح الرسمي';
    showToast(msg, 'warning');
    return;
  }
  const isException = !studentEntry && !SpiritualNoteEngine.inStudentWindow(noteDate);
  const data = {
    studentId, studentName: student?.name || '', noteDate, type: 'spiritualDaily',
    noteDateTs: Timestamp.fromDate(new Date(`${noteDate}T00:00:00`)),
    category: 'spiritual', items, text: document.getElementById('spiritualNoteText').value.trim(),
    reviewStatus: existing?.reviewStatus || 'draft',
    classGroup: student?.batchYear || student?.classGroup || '',
    entrySource: existing?.entrySource || (studentEntry ? 'student' : 'staff'),
    exceptionAccepted: existing?.exceptionAccepted === true || isException,
    lastEditedByRole: studentEntry ? 'student' : 'staff',
    lastEditedBy: user?.data?.name || user?.email || '',
    ...SpiritualNoteEngine.termFields(studentId)
  };
  try {
    showLoading('جارٍ حفظ النوتة...');
    let saved;
    if (existing?.id) {
      await DB.updateVisitationNote(existing.id, data);
      Object.assign(existing, data);
    } else {
      saved = await DB.addVisitationNote(data);
      AppData.visitationNotes.push(saved);
    }
    closeModal();
    showToast('✅ تم حفظ النوتة اليومية');
    renderApp();
  } catch (e) {
    console.error(e);
    const msg = e?.code === 'permission-denied'
      ? '❌ لا توجد صلاحية لحفظ النوتة على السحابة (تحقق من قواعد Firestore أو تفعيل الحساب)'
      : '❌ فشل حفظ النوتة';
    showToast(msg, 'error');
  } finally { hideLoading(); }
}

function openSpiritualNoteRules() {
  /* القواعد في مكان واحد فقط (مركز المساعدة) حتى لا تختلف نسخة الشاشة عن نسخة الشرح. */
  if (typeof openHelpTopic === 'function') openHelpTopic('staff-spiritual');
}

function renderSystemManagement() {
  const tabs = [
    { key: 'term', label: 'الترم والجدول', icon: '📅' },
    { key: 'curriculum', label: 'المواد والمناهج', icon: '📚' },
    { key: 'coursework', label: 'أعمال السنة والبونص', icon: '⚡' },
    { key: 'policies', label: 'السياسات واللوائح', icon: '📜' },
    { key: 'general', label: 'الإعدادات العامة', icon: '⚙️' },
    { key: 'lookups', label: 'القوائم المنسدلة', icon: '🧾' },
    { key: 'report_access', label: 'صلاحيات التقارير', icon: '🔐' },
    { key: 'backup', label: 'النسخ الاحتياطي وقاعدة البيانات', icon: '💾' },
    { key: 'sessions', label: 'المتصلون', icon: '👁️' },
    { key: 'delegations_audit', label: 'التفويضات والعمليات', icon: '🛡️' },
    { key: 'change_log', label: 'سجل التغيير', icon: '📝' }
  ];
  const active = State.getDashTab('system_tab', 'term');
  const termId = AttendanceEngine.currentTermKey();
  const info = AttendanceEngine.termInfo(termId);
  const termLabel = [info.studyBook, info.academicYear].filter(Boolean).join(' – ') || '—';
  const version = AppData.settings.settingsVersion || '1.0';
  const approved = !!AppData.settings.activeTermId;
  return `
    <div class="card mb-2">
      <div class="card-title">⚙️ إدارة النظام</div>
      <div class="gold-line"></div>
      <div class="info-msg">كل تغيير هنا يُسجَّل باسم من غيّره ودوره. ${helpLink('staff-settings')}</div>
      <div class="stats-grid">
        <div class="stat-card"><div class="icon">📅</div><div class="num" style="font-size:15px">${Helpers.escapeHtml(termLabel)}</div><div class="lbl">الترم الجاري${info.term ? ` • ${Helpers.escapeHtml(info.term)}` : ''}</div></div>
        <div class="stat-card"><div class="icon">${approved ? '✅' : '📝'}</div><div class="num" style="font-size:16px">${approved ? 'معتمد' : 'مسودة'}</div><div class="lbl">حالة الإعدادات</div></div>
        <div class="stat-card"><div class="icon">🏷️</div><div class="num">${Helpers.escapeHtml(version)}</div><div class="lbl">آخر إصدار للإعدادات</div></div>
      </div>
    </div>
    ${renderNestedTabs(tabs, active, key => `State.setDashTab('system_tab','${key}')`)}
    <div class="tab-content" id="systemTabBody">${renderSystemTabBody(active)}</div>
  `;
}

/* إعادة رسم شاشة الإعدادات وحدها: الحفظ هنا لا يحتاج إعادة بناء اللوحة كلها،
   وهي التي تُقيّم نتيجة كل دارس فتكلّف ثوانٍ على الأعداد الكبيرة. */
function refreshSystemTabBody() {
  const host = document.getElementById('systemTabBody');
  if (!host) return false;
  const active = State.getDashTab('system_tab', 'term');
  if (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.clearDirty === 'function') {
    SettingsCentre.clearDirty();
  }
  host.innerHTML = (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.renderTabBody === 'function')
    ? SettingsCentre.renderTabBody(active)
    : renderSystemTabBody(active);
  return true;
}

/* التفويضات والعمليات: نسخة الأب الكاهن تختلف عن نسخة أمين الخدمة. */
function renderDelegationsAndAuditTab() {
  const isPriest = typeof Helpers !== 'undefined' && Helpers.isFatherPriest(State.currentUser?.data);
  if (isPriest && typeof renderPriestDelegations === 'function') return renderPriestDelegations();
  if (typeof renderServiceManagerDelegationsAndAudit === 'function') return renderServiceManagerDelegationsAndAudit();
  if (typeof renderPriestDelegations === 'function') return renderPriestDelegations();
  return '<div class="info-msg">قسم التفويضات غير متاح لهذا الحساب.</div>';
}

function renderSystemTabBody(key) {
  if (key === 'lookups') return (typeof SettingsLists !== 'undefined' ? SettingsLists.render() : renderLookupSettingsCard());
  switch (key) {
    case 'curriculum': return (typeof SettingsCurriculum !== 'undefined' ? SettingsCurriculum.render() : renderSystemCurriculumTab());
    case 'coursework': return renderSystemCourseworkTab();
    case 'policies': return (typeof SettingsPolicies !== 'undefined' ? SettingsPolicies.render() + renderSystemPoliciesTab() : renderSystemPoliciesTab());
    case 'general': return (typeof SettingsService !== 'undefined' ? SettingsService.render() : renderSystemGeneralTab());
    case 'report_access': return renderSystemReportAccessTab();
    case 'backup': return renderSystemBackupTab();
    case 'sessions': return renderActiveSessionsTab();
    case 'delegations_audit': return renderDelegationsAndAuditTab();
    case 'change_log': return typeof ChangeLog !== 'undefined' ? ChangeLog.render() : '';
    case 'term':
    default: return renderSystemTermTab();
  }
}

function renderSystemTermTab() {
  const settings = AppData.settings;
  /* مصدر واحد للتواريخ: تقويم الترمات. البطاقة والجدول والوحدة ٥ كلهم يقرأون منه */
  const catalogTerm = (Array.isArray(settings.termCatalog) ? settings.termCatalog : [])
    .find(term => term && String(term.id) === String(settings.activeTermId)) || null;
  const serviceDayValue = catalogTerm?.serviceDay || settings.serviceInfo?.serviceDay || 'السبت';
  const computedWeeks = (typeof TermSettings !== 'undefined' && catalogTerm)
    ? TermSettings.weeksBetween(catalogTerm.startDate, catalogTerm.endDate, serviceDayValue) : 0;
  const totalWeeks = computedWeeks || parseInt(settings.totalWeeks) || 15;
  /* الأسبوع الحالي محسوب من تاريخ البداية: الأسبوع ١ يبدأ يوم البداية */
  const weekState = (typeof TermSettings !== 'undefined' && typeof TermSettings.weekStateFor === 'function' && catalogTerm)
    ? TermSettings.weekStateFor(catalogTerm)
    : { week: 0, total: totalWeeks, label: '—' };
  const currentWeek = weekState.week;
  const totalLectures = totalWeeks * 2;
  const remaining = weekState.label === 'لم يبدأ' ? totalWeeks : Math.max(0, totalWeeks - currentWeek);
  const serviceDay = SystemConfig.service().serviceDay;
  const days = ['الجمعة', 'السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
  return `
    ${typeof TermSettingsUI !== 'undefined' ? TermSettingsUI.renderPanel() : ''}
    ${typeof ExamScheduleUI !== 'undefined' ? ExamScheduleUI.renderPanel() : ''}
    <div class="card mb-2">
      <div class="card-title">📅 عدادات الترم</div>
      <div class="gold-line"></div>
      <div class="stats-grid">
        <div class="stat-card"><div class="icon">🗓️</div><div class="num">${totalWeeks}</div><div class="lbl">إجمالي الأسابيع</div></div>
        <div class="stat-card"><div class="icon">🎓</div><div class="num">${totalLectures}</div><div class="lbl">إجمالي المحاضرات</div></div>
        <div class="stat-card"><div class="icon">📍</div><div class="num">${currentWeek || '—'}</div><div class="lbl">${Helpers.escapeHtml(weekState.label)}</div></div>
        <div class="stat-card"><div class="icon">⏳</div><div class="num">${remaining}</div><div class="lbl">المتبقي</div></div>
      </div>
    </div>
    <div class="card mb-2">
      <div class="card-title">📅 بيانات الترم والجدول</div>
      <div class="gold-line"></div>
      <div class="form-grid">
        <div class="form-group"><label>بداية الترم</label><input type="date" id="settingsStart" value="${Helpers.escapeHtml(catalogTerm?.startDate || settings.termStart || '')}" onchange="syncWeeksFromDates()"></div>
        <div class="form-group"><label>نهاية الترم</label><input type="date" id="settingsEnd" value="${Helpers.escapeHtml(catalogTerm?.endDate || settings.termEnd || '')}" onchange="syncWeeksFromDates()"></div>
        <div class="form-group"><label>عدد الأسابيع (محسوب من التواريخ ويوم الخدمة)</label><input type="text" value="${totalWeeks}" readonly></div>
        <div class="form-group"><label>إجمالي المحاضرات (درسان كل أسبوع)</label><input type="text" value="${totalLectures}" readonly></div>
        <div class="form-group"><label>الأسبوع الحالي (محسوب من تاريخ البداية)</label><input type="text" value="${Helpers.escapeHtml(weekState.label)}" readonly></div>
        <div class="form-group"><label>يوم الخدمة</label><select id="settingsServiceDay">${days.map(day => `<option ${day === serviceDay ? 'selected' : ''}>${day}</option>`).join('')}</select></div>
      </div>
      <div class="info-msg mt-2">تعديل هذا التقويم لا يُنشئ سجلات أو نتائج. ${helpLink('staff-terms')}</div>
      <div class="table-wrap"><table><thead><tr><th>الكتاب</th><th>العام الدراسي</th><th>اسم الترم</th><th>البداية</th><th>النهاية</th><th>الترم النشط</th></tr></thead><tbody id="termCatalogRows">${renderTermCatalogRows()}</tbody></table></div>
      <button class="btn btn-outline btn-sm mt-2" onclick="addTermCatalogRow()">＋ إضافة ترم</button>
      <div class="info-msg mt-2">إعدادات الترم تُكتب من معالج الترم في مركز الإعدادات: إصدار جديد يُعتمد.</div>
    </div>
    <div class="card mb-2">
      <div class="card-title">🔁 دورات الكتب</div>
      <div class="gold-line"></div>
      <div class="info-msg">رتّب كتب كل دورة: الموضع ١ و٣ (يوليو ← ديسمبر) يقبل الكتاب الأول أو الثالث، والموضع ٢ و٤ (يناير ← يونيو) يقبل الكتاب الثاني أو الرابع. لا يتكرر كتاب داخل الدورة.</div>
      <div class="table-wrap"><table><thead><tr><th style="text-align:center">الدورة</th>${[1, 2, 3, 4].map(position => `<th style="text-align:center">${Helpers.escapeHtml(Helpers.cyclePositionLabel(position))}<br><small>${Helpers.escapeHtml(Helpers.termSeasonLabel(position))}</small></th>`).join('')}<th></th></tr></thead><tbody id="bookCycleRows">${renderBookCycleRows()}</tbody></table></div>
      <label class="flex gap-1 mt-2" style="align-items:center"><input type="checkbox" id="cyclesKeepStudents"> <span>تعديل الدورة مع إبقاء الدارسين الذين لهم نتائج كما هم (يُثبَّتون على دورتهم وكتابهم الحالي)</span></label>
      <div class="mt-2"><button class="btn btn-outline btn-sm" onclick="addBookCycleRow()">＋ إضافة دورة</button>
      <button class="btn btn-primary" onclick="saveBookCycles()">💾 حفظ الدورات</button></div>
    </div>
    <div class="card mb-2">
      <div class="card-title">🔒 لقطات إعدادات الترم</div>
      <div class="gold-line"></div>
      <div class="info-msg">لكل ترم لقطته: تواريخه، ودورات الكتب كما كانت، وهل كان جاريًا. تعديل الدورات اليوم يسري على الترم القادم، ولا يغيّر ترمًا مضى ولا نتيجة حُكمت تحته.</div>
      <div class="table-wrap"><table><thead><tr><th>الترم</th><th>دورات الترم</th><th>حالة اللقطة</th><th>تاريخ التثبيت</th><th>إجراءات</th></tr></thead><tbody>${renderTermSnapshotRows()}</tbody></table></div>
    </div>
    ${renderRetagRecordsCard()}`;
}

function renderRetagRecordsCard() {
  const counts = typeof untaggedRecordCounts === 'function' ? untaggedRecordCounts() : { total: 0 };
  const terms = AttendanceEngine.termOptions();
  const selected = State.activeTab['retagTerm'] || AttendanceEngine.currentTermKey();
  const preview = State.activeTab['retagPreview'];
  const previewMatches = Boolean(preview && preview.termId === selected);
  const previewTotal = previewMatches ? preview.report.reduce((sum, row) => sum + row.wouldTag, 0) : 0;
  const termLabelOf = key => terms.find(term => term.key === key)?.label || key;
  const previewRows = previewMatches ? preview.report.map(row => `<tr>
      <td>${Helpers.escapeHtml(row.label)}</td>
      <td><strong>${row.wouldTag}</strong></td>
      <td>${row.skipped || 0}</td>
      <td>${Object.keys(row.byTerm || {}).length ? Object.entries(row.byTerm).map(([key, value]) => `${Helpers.escapeHtml(termLabelOf(key))} (${value})`).join(' • ') : '—'}</td>
      <td>${row.error ? `⚠️ ${Helpers.escapeHtml(row.error)}` : '✅'}</td>
    </tr>`).join('') : '';
  return `
    <div class="card mb-2">
      <div class="card-title">🏷️ وسم السجلات القديمة بالترم</div>
      <div class="gold-line"></div>
      <div class="info-msg" style="border-right-color:var(--danger)">
        ⚠️ هذه الأداة <strong>تعدّل سجلات موجودة في مكانها</strong> ولا تُنشئ نسخًا، فلا يمكن التراجع بعد التنفيذ. اعمل «معاينة بدون تعديل» أولًا.
      </div>
      <div class="info-msg">أي سجل بلا وسم ترم يُحسب في كل ترم، ولا توسم كل السجلات القديمة بالترم النشط. ${helpLink('staff-terms')}</div>
      <div class="form-group" style="max-width:420px;"><label>الترم</label><select id="retagTermSelect" onchange="State.activeTab['retagTerm']=this.value;delete State.activeTab['retagPreview'];renderApp()">${terms.map(term => `<option value="${Helpers.escapeHtml(term.key)}" ${term.key === selected ? 'selected' : ''}>${Helpers.escapeHtml(term.label)}</option>`).join('')}</select></div>
      <div class="info-msg">غير موسوم الآن (من البيانات المحمّلة): حضور ${counts.attendance || 0} • حضور خدام ${counts.servantsAttendance || 0} • تقييمات ${counts.evaluations || 0} • امتحانات ${counts.exams || 0} • نوتة روحية ${counts.spiritualNotes || 0}</div>
      <div class="flex-between mt-2" style="gap:8px;flex-wrap:wrap;">
        <button class="btn btn-outline" onclick="previewUntaggedRecords()">🔍 معاينة بدون تعديل</button>
        <button class="btn btn-primary" onclick="stampUntaggedRecords()" ${previewMatches && previewTotal ? '' : 'disabled title="اعمل معاينة أولًا"'}>🏷️ تنفيذ الوسم</button>
      </div>
      ${previewMatches ? `
        <div class="section-header mt-2">نتيجة المعاينة (${Helpers.escapeHtml(Helpers.formatDateTime(preview.at))}) — ${previewTotal} سجلًا سيُوسم، ولم يُعدَّل أي مستند</div>
        <div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>سيُوسم</th><th>يُترك (معتمد)</th><th>موزّع حاليًا على</th><th>القراءة</th></tr></thead><tbody>${previewRows}</tbody></table></div>
        <div class="info-msg">النوتة الروحية المعتمدة لا تقبل التعديل. ${helpLink('staff-spiritual')}</div>
      ` : '<div class="info-msg">لا توجد معاينة لهذا الترم بعد.</div>'}
    </div>`;
}

function renderTermSnapshotRows() {
  const periods = TermPerformance.catalog();
  if (!periods.length) return '<tr><td colspan="5">لا توجد ترمات في التقويم.</td></tr>';
  const canEdit = typeof canEditSystemSettings === 'function' ? canEditSystemSettings() : false;
  return periods.map(period => {
    const policies = SystemConfig.termPolicies(period.id);
    const frozen = !!policies.frozen;
    const label = [period.studyBook, period.termLabel, period.academicYear].filter(Boolean).join(' — ') || period.id;
    const captured = frozen ? Helpers.formatDateTime(policies.capturedAt) : '—';
    const status = frozen ? '<span class="badge badge-success">🔒 مثبّتة</span>' : '<span class="badge badge-warning">حالية</span>';
    const cycles = (policies.bookCycles || []).map(cycle => `${cycle.name || cycle.id}: ${(cycle.books || []).join(' ← ')}`).join('، ') || '—';
    let actions;
    if (frozen) {
      actions = `<button class="btn btn-outline btn-sm" onclick="viewTermSnapshot('${period.id}')">👁️ عرض</button>`;
      if (canEdit) actions += ` <button class="btn btn-outline btn-sm" onclick="removeTermSnapshot('${period.id}')">🗑️ إزالة</button>`;
    } else {
      actions = canEdit ? `<button class="btn btn-primary btn-sm" onclick="freezeTermSnapshot('${period.id}')">🔒 تثبيت النسخة</button>` : '—';
    }
    return `<tr><td>${Helpers.escapeHtml(label)}</td><td><small>${Helpers.escapeHtml(cycles)}</small></td><td>${status}</td><td>${Helpers.escapeHtml(captured)}</td><td>${actions}</td></tr>`;
  }).join('');
}

function renderSystemReportAccessTab() {
  const raw = AppData.settings?.reportAccess;
  const access = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const groups = (typeof REPORT_ACCESS_GROUPS !== 'undefined') ? REPORT_ACCESS_GROUPS : [];
  const sections = (typeof REPORTS_SECTIONS !== 'undefined') ? REPORTS_SECTIONS : [];
  const catalog = (typeof REPORTS_CATALOG !== 'undefined') ? REPORTS_CATALOG : {};
  const canEdit = typeof canEditSystemSettings === 'function' ? canEditSystemSettings() : false;
  if (!groups.length || !sections.length) return '<div class="empty-state">تعذر تحميل كتالوج التقارير.</div>';
  const rows = sections.map(sec => {
    const defs = catalog[sec.key] || [];
    if (!defs.length) return '';
    const header = `<tr><td colspan="${groups.length + 2}" style="background:var(--bg-secondary,#f5f5f5);font-weight:700">${sec.icon} ${Helpers.escapeHtml(sec.label)}</td></tr>`;
    const body = defs.map(def => {
      const allow = Array.isArray(access[def.key]) ? access[def.key] : null;
      const cells = groups.map(g => `<td data-label="${Helpers.escapeHtml(g.label)}" style="text-align:center"><label class="cb-cell"><input type="checkbox" class="report-access-cb" data-report="${def.key}" data-group="${g.key}" aria-label="${Helpers.escapeHtml(`${def.label} — ${g.label}`)}" title="${Helpers.escapeHtml(`${def.label} — ${g.label}`)}" ${allow && allow.includes(g.key) ? 'checked' : ''} ${canEdit ? '' : 'disabled'}><span class="cb-cell-label">${Helpers.escapeHtml(g.label)}</span></label></td>`).join('');
      const state = allow ? '<span class="badge badge-info">مخصّص</span>' : '<span class="badge badge-warning">افتراضي</span>';
      return `<tr><td>${def.icon || ''} ${Helpers.escapeHtml(def.label)}</td><td>${state}</td>${cells}</tr>`;
    }).join('');
    return header + body;
  }).join('');
  return `
    <div class="card mb-2">
      <div class="card-title">🔐 صلاحيات عرض التقارير</div>
      <div class="gold-line"></div>
      <div class="info-msg">تقرير بمجموعة محددة يُقرأ ويُصدَّر لها وحدها. تقرير بلا تحديد يتبع قسمه. ${helpLink('staff-permissions')}</div>
      <div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr><th>التقرير</th><th>الحالة</th>${groups.map(g => `<th style="text-align:center" title="${Helpers.escapeHtml(g.roles.map(role => Helpers.getServantAdminRoleLabel(role)).filter(label => label && label !== '—').join('، '))}">${Helpers.escapeHtml(g.label)}</th>`).join('')}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${groups.length + 2}">لا توجد تقارير.</td></tr>`}</tbody>
      </table></div>
      ${canEdit ? `<button class="btn btn-primary mt-2" onclick="saveReportAccess()">💾 حفظ صلاحيات التقارير</button>` : '<div class="info-msg mt-2">لا تملك صلاحية تعديل إعدادات النظام.</div>'}
    </div>`;
}

async function saveReportAccess() {
  if (typeof canEditSystemSettings === 'function' && !canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const map = {};
  document.querySelectorAll('.report-access-cb').forEach(cb => {
    if (!cb.checked) return;
    const r = cb.getAttribute('data-report');
    const g = cb.getAttribute('data-group');
    (map[r] = map[r] || []).push(g);
  });
  try {
    showLoading('جارٍ حفظ صلاحيات التقارير...');
    /* المفتاح عليه approvalRequired في السجل: مسار واحد كالسياسات */
    let mode = 'direct';
    if (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.submit === 'function') {
      const result = await SettingsDraft.submit({ key: 'reportAccess', value: map, reason: 'تعديل صلاحيات عرض التقارير وطبعها' });
      mode = result.mode;
    } else {
      const settings = { ...AppData.settings, reportAccess: map };
      settings.settingsVersion = bumpSettingsVersion(settings);
      await DB.setSettingsConfirmed(settings);
      AppData.settings = settings;
    }
    await DB.addLog({ action: 'تحديث صلاحيات التقارير', details: `عدد التقارير المخصّصة: ${Object.keys(map).length}` });
    showToast(mode === 'draft' ? '✅ أُرسلت صلاحيات التقارير إلى الأب الكاهن للاعتماد' : '✅ تم حفظ صلاحيات التقارير');
    renderApp();
  } catch (e) { console.error(e); showToast(e.message || '❌ فشل الحفظ', 'error'); }
  finally { hideLoading(); }
}

function renderSystemCurriculumTab() {
  const books = SystemConfig.books();
  return `
    <div class="card mb-2">
      <div class="card-title">📚 مواد كتاب المنهج</div>
      <div class="gold-line"></div>
      <div class="info-msg">كل امتحان افتراضيًا من 30 سؤالًا. ${helpLink('staff-exams')}</div>
      <div id="curriculumSubjectsEditor" style="display:grid;gap:10px;margin-top:14px">
        ${AppData.subjects.map((subject, index) => `
          <div class="curriculum-subject-row" data-value="${Helpers.escapeHtml(subject.value || '')}" data-retired="${subject.retired === true ? 'true' : 'false'}" data-icon="${Helpers.escapeHtml(subject.icon || '📚')}" style="display:grid;grid-template-columns:minmax(180px,1.5fr) minmax(220px,1fr) 90px repeat(2,auto) auto;gap:8px;align-items:center;padding:10px;border:1px solid var(--border-color);border-radius:10px${subject.retired === true ? ';opacity:.6' : ''}">
            <input type="text" class="subject-name" value="${Helpers.escapeHtml(subject.label || '')}" placeholder="اسم المادة" data-index="${index}">
            <select class="subject-books" multiple size="2" data-index="${index}" title="الكتب المرتبطة بالمادة">
              ${books.map(book => `<option value="${Helpers.escapeHtml(book)}" ${subject.books?.includes(book) ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('')}
            </select>
            <input type="number" class="subject-exam-questions" min="1" value="${parseInt(subject.examQuestions) || 30}" title="عدد أسئلة الامتحان">
            <label><input type="checkbox" class="subject-count-total" ${subject.countInTotal !== false ? 'checked' : ''}> تدخل في المجموع</label>
            <label><input type="checkbox" class="subject-competition" ${subject.competition !== false ? 'checked' : ''}> تدخل في المسابقة</label>
            <span class="text-muted" title="العضوية تُدار من القوائم المنسدلة">${subject.retired === true ? 'موقوفة' : ''}</span>
          </div>
        `).join('')}
      </div>
      <div class="info-msg mt-2">إضافة المواد وإيقافها من مكان واحد: نظام ← إعدادات النظام ← القوائم المنسدلة ← المواد الدراسية. هنا تُعدَّل إعدادات كل مادة فقط (الكتب، عدد الأسئلة، الأعلام)، ولا تُضاف مادة ولا تُحذف.</div>
      <button class="btn btn-primary mt-2" onclick="saveCurriculum()">💾 حفظ إعدادات المواد</button>
    </div>`;
}

function renderSystemCourseworkTab() {
  /* حد البونص المعمول به في التحقق عند الحفظ (admin.js) — يُعرض هنا صراحةً بدل رقمين متعارضين */
  const BONUS_CAP = 20;
  const types = CourseworkEngine.types();
  const bonus = CourseworkEngine.bonusItems();
  const coreTotal = types.reduce((sum, item) => sum + (item.active ? Number(item.max) || 0 : 0), 0);
  const bonusTotal = bonus.reduce((sum, item) => sum + (item.active ? Number(item.max) || 0 : 0), 0);
  return `
    <div class="card mb-2">
      <div class="card-title">⚡ إعداد درجات أعمال السنة والبونص</div>
      <div class="gold-line"></div>
      <div class="info-msg">المكونات الأساسية يجب أن يكون مجموعها 100%. سقف البونص 20% يُضاف على بنود أعمال السنة الخمسة، ومجموع أعمال السنة يتقفل على 100%، والحد الأدنى للنجاح فيها 55%.</div>
      <div class="form-grid">
        <div class="form-group"><label>عدد أعمال السنة بالترم</label><input type="number" id="settingsTotalEval" value="${AppData.settings.totalEvaluations || 10}" min="1" max="60"></div>
      </div>
      <div class="section-header mt-2">📌 المكونات الأساسية</div>
      <div class="form-grid">
        ${types.map(item => `<div class="form-group"><label>${Helpers.escapeHtml(item.label)}</label><input type="number" class="coursework-core-setting" data-key="${item.key}" min="0" max="100" value="${item.max}"></div>`).join('')}
      </div>
      <div class="section-header mt-2">➕ بنود البونص القابلة للضبط</div>
      <div class="form-grid">
        ${bonus.map(item => `<div class="form-group"><label>${Helpers.escapeHtml(item.label)}</label><input type="number" class="coursework-bonus-setting" data-key="${item.key}" min="0" max="20" value="${item.max}"></div>`).join('')}
      </div>
      <div class="info-msg">مجموع الأساسي: ${coreTotal}% • مجموع البونص: ${bonusTotal}%</div>
      ${bonusTotal > BONUS_CAP ? `<div class="notice-item notice-warn mt-2">
        <div class="notice-title">مجموع البونص أعلى من الحد المكتوب</div>
        <div class="notice-text">مجموع بنود البونص المُدخلة الآن ${bonusTotal}%، والحد المعمول به ${BONUS_CAP}%، فلا يُقبل الحفظ بهذا المجموع. أنقص البنود حتى يصير المجموع ${BONUS_CAP}% أو أقل.</div>
      </div>` : ''}
      <button class="btn btn-primary mt-2" onclick="saveCourseworkWeights()">💾 حفظ أوزان أعمال السنة</button>
    </div>${renderCourseworkLessonCard(types)}`;
}

/* عدد دروس التحضير ودرجة الدرس: إعداد يخص الترم الحالي، ووزن الدرس محسوب من وزن البند.
   العدد يُقفل بعد أول درس مسجَّل في الترم، فلا يتحرك حساب ترم سابق. */
function renderCourseworkLessonCard(types) {
  const list = Array.isArray(types) ? types : [];
  const item = list.find(entry => entry && typeof CourseworkEngine.isLessonType === 'function' && CourseworkEngine.isLessonType(entry))
    || list.find(entry => entry && entry.key === 'servicePreparation');
  if (!item) return '';
  const termId = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.currentTermId === 'function')
    ? TermPerformance.currentTermId()
    : (AppData.settings.activeTermId || '');
  const policy = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.courseworkLessonPolicy === 'function')
    ? SystemConfig.courseworkLessonPolicy(termId)
    : null;
  const count = (policy && policy.occurrences) || CourseworkEngine.lessonCount(item);
  const lessonMax = (policy && policy.lessonMax) || CourseworkEngine.lessonMax(item);
  const itemWeight = Number(item.max || 0);
  const weight = Math.round((itemWeight / Math.max(1, count)) * 100) / 100;
  const recorded = typeof CourseworkEngine.recordedLessons === 'function'
    ? CourseworkEngine.recordedLessons(AppData.evaluations, termId, item.key)
    : [];
  const locked = recorded.length > 0;
  /* الترم المعتمد يحتفظ بعدد الدروس الذي اعتُمد به: لقطة سياسته لا تُعاد كتابتها. */
  const approvedTerm = typeof SystemConfig !== 'undefined' && typeof SystemConfig.termHasApprovedResults === 'function'
    ? Boolean(SystemConfig.termHasApprovedResults(termId))
    : false;
  const period = typeof TermPerformance !== 'undefined' && typeof TermPerformance.period === 'function' ? TermPerformance.period(termId) : null;
  const termLabel = [period?.studyBook, period?.termLabel].filter(Boolean).join(' — ') || termId || 'الترم الحالي';
  return `<div class="card mb-2">
      <div class="card-title">🎓 ${Helpers.escapeHtml(item.label || 'تحضير دروس الخدمة')} — إعداد الترم</div>
      <div class="gold-line"></div>
      <div class="info-msg">هذا الإعداد يخص <strong>${Helpers.escapeHtml(termLabel)}</strong> وحده، ويُثبَّت داخل لقطة سياسة الترم عند أول احتساب، فلا يتحرك به حساب ترم سابق. ${helpLink('staff-coursework')}</div>
      <div class="form-grid">
        <div class="form-group"><label>وزن البند في أعمال السنة (%)</label><input type="text" value="${itemWeight}%" readonly></div>
        <div class="form-group"><label>عدد دروس التحضير المطلوبة في الترم</label><input type="number" id="lessonRequiredCount" min="1" max="20" value="${count}"></div>
        <div class="form-group"><label>درجة الدرس الخام</label><input type="number" id="lessonRawMax" min="1" max="100" value="${lessonMax}"></div>
        <div class="form-group"><label>وزن الدرس الواحد من أعمال السنة</label><input type="text" value="${weight}%" readonly></div>
      </div>
      <div class="info-msg">${locked
        ? `📌 سُجّل ${ArCount.label(recorded.length, 'lesson')} لهذا الترم. تغيير العدد مسموح في أي وقت بسبب مكتوب، والدرجات المسجّلة لا تتغير: أي درس بعد العدد الجديد يبقى في السجل ويظهر «لا تُحتسب» ولا يدخل في المجموع.${approvedTerm ? ' هذا الترم معتمد، فيبقى محسوبًا بالعدد الذي اعتُمد به.' : ''}`
        : 'العدد قابل للتعديل، وكل تغيير يُسجَّل باسم من عدّله ووقته وسببه في سجل التدقيق.'}</div>
      <div class="form-group mt-1"><label>سبب التغيير (مطلوب، يُحفظ في سجل التدقيق مع العدد القديم والجديد)</label><input id="lessonPolicyReason" type="text" placeholder="مثال: الخدمة زادت إلى خمسة دروس هذا الترم"></div>
      <button class="btn btn-primary mt-2" onclick="saveCourseworkLessonPolicy()">💾 حفظ إعداد دروس التحضير</button>
    </div>`;
}

function renderAttendancePolicyCard() {
  const currentTermKey = AttendanceEngine.currentTermKey();
  const selectedTermKey = State.activeTab.attendancePolicyTerm || currentTermKey;
  const policy = AttendanceEngine.policy(selectedTermKey);
  return `
    <div class="card mb-2">
      <div class="card-title">📋 سياسة الحضور والأهلية</div>
      <div class="gold-line"></div>
      <div class="info-msg">السياسة تُحفظ لكل ترم على حدة، وتغييرها لا يمس الترمات السابقة. ${helpLink('staff-terms')}</div>
      <div class="form-group" style="max-width:420px;"><label for="attendancePolicyTerm">الترم المراد ضبط سياسته</label><select id="attendancePolicyTerm" onchange="selectAttendancePolicyTerm(this.value)">${AttendanceEngine.termOptions().map(term => `<option value="${term.key}" ${term.key === selectedTermKey ? 'selected' : ''}>${Helpers.escapeHtml(term.label)}</option>`).join('')}</select></div>
      <div class="form-grid">
        <div class="form-group"><label>نسبة الأهلية الأعلى من</label><input type="number" id="attendanceEligibility" min="0" max="100" value="${policy.eligibilityPercent}">%</div>
        <div class="form-group"><label>الغياب المتقطع للتنبيه</label><input type="number" id="attendanceInterrupted" min="1" value="${policy.warningInterrupted}"></div>
        <div class="form-group"><label>الغياب المتتالي للتنبيه</label><input type="number" id="attendanceConsecutive" min="1" value="${policy.warningConsecutive}"></div>
        <div class="form-group"><label>لحظة ربع غياب - المحاضرة الأولى</label><input type="time" id="lecture1Quarter" value="${policy.lecture1.quarterAfter}"></div>
        <div class="form-group"><label>غياب المحاضرة الأولى</label><input type="time" id="lecture1Absent" value="${policy.lecture1.absenceAt}"></div>
        <div class="form-group"><label>لحظة ربع غياب - المحاضرة الثانية</label><input type="time" id="lecture2Quarter" value="${policy.lecture2.quarterAfter}"></div>
        <div class="form-group"><label>غياب المحاضرة الثانية</label><input type="time" id="lecture2Absent" value="${policy.lecture2.absenceAt}"></div>
        <div class="form-group"><label>وزن حضور المحاضرة الأولى</label><input type="number" id="lecture1AttendanceScore" min="0" max="100" value="${policy.lecture1.attendanceScore}"></div>
        <div class="form-group"><label>وزن أسئلة المحاضرة الأولى</label><input type="number" id="lecture1QuestionsScore" min="0" max="100" value="${policy.lecture1.questionsScore}"></div>
        <div class="form-group"><label>وزن حضور المحاضرة الثانية</label><input type="number" id="lecture2AttendanceScore" min="0" max="100" value="${policy.lecture2.attendanceScore}"></div>
        <div class="form-group"><label>وزن أسئلة المحاضرة الثانية</label><input type="number" id="lecture2QuestionsScore" min="0" max="100" value="${policy.lecture2.questionsScore}"></div>
        <div class="form-group"><label>طريقة اللحظة الفاصلة</label><select id="attendanceBoundary"><option value="after" ${policy.compareBoundary === 'after' ? 'selected' : ''}>تدخل في الفترة التالية (بعد الدقيقة المحددة)</option><option value="at" ${policy.compareBoundary === 'at' ? 'selected' : ''}>تدخل في الفترة عند الدقيقة المحددة</option></select></div>
        <div class="form-group"><label>احتساب الحضور في الغياب الجزئي</label><input type="number" id="partialAttendancePercent" min="0" max="100" value="${policy.partialAttendancePercent}">%</div>
        <div class="form-group"><label>خصم التأخير من رصيد حضور المحاضرة</label><input type="number" id="delayDeductionPercent" min="0" max="100" value="${policy.delayDeductionPercent}">% <small>ربع واحد ثابت داخل نافذة التأخير، أيًّا كانت الدقيقة</small></div>
        <div class="form-group"><label>إجمالي وزن اليوم المعتمد</label><input type="number" id="dailyTotalWeight" min="1" value="${policy.dailyTotalWeight}"></div>
        <div class="form-group"><label>وزن الحضور في اليوم</label><input type="number" id="attendanceWeight" min="0" max="100" value="${policy.attendanceWeight}">%</div>
        <div class="form-group"><label>وزن الأسئلة في اليوم</label><input type="number" id="questionsWeight" min="0" max="100" value="${policy.questionsWeight}">%</div>
      </div>
      <button class="btn btn-primary mt-2" onclick="saveAttendancePolicy()">💾 اعتماد نسخة السياسة</button>
      <button class="btn btn-outline mt-2" onclick="viewAttendancePolicyHistory()">📜 نسخ السياسات السابقة</button>
    </div>`;
}

/* أقسام السياسات مفصولة عن بعضها: الشاشة القديمة تجمعها، وشاشة التابات تعرض كل قسم
   في تابها. النموذج واحد ومعرّفات الحقول واحدة، فالكاتب واحد: saveSystemPolicies. */
function policiesSuccessCard() {
  const success = SystemConfig.successPolicy();
  return `    <div class="card mb-2">
      <div class="card-title">🎓 سياسة النجاح والاستكمال والتخرج</div>
      <div class="gold-line"></div>
      <div class="info-msg">هذه الحدود هي التي يُحكم بها فعلًا. ${helpLink('staff-results')}</div>
      <div class="form-grid">
        <div class="form-group"><label>نسبة الحضور المطلوبة لدخول الامتحان (%)</label><input type="number" id="successExamEntry" min="0" max="100" value="${success.minExamEntryPercent}"></div>
        <div class="form-group"><label>شرط النوتة الروحية لدخول الامتحان (%)</label><input type="number" id="successSpiritualRequired" min="0" max="100" value="${success.spiritualRequired ?? 65}"></div>
        <div class="form-group"><label>حد تقدير «جيد» (%)</label><input type="number" id="successGradeGood" min="0" max="100" value="${success.gradeGood ?? 65}"></div>
        <div class="form-group"><label>حد تقدير «جيد جدًا» (%)</label><input type="number" id="successGradeVeryGood" min="0" max="100" value="${success.gradeVeryGood ?? 75}"></div>
        <div class="form-group"><label>حد تقدير «ممتاز» (%)</label><input type="number" id="successGradeExcellent" min="0" max="100" value="${success.gradeExcellent ?? 85}"></div>
        <div class="form-group"><label>الحد الأدنى للنجاح في المادة (%)</label><input type="number" id="successSubjectPass" min="0" max="100" value="${success.minSubjectPass}"></div>
        <div class="form-group"><label>شرط أعمال السنة (%)</label><input type="number" id="successCoursework" min="0" max="100" value="${success.courseworkRequired}"></div>
        <div class="form-group"><label>التعويض بأبحاث/تكليفات</label><select id="successResearch"><option value="true" ${success.allowResearchCompensation ? 'selected' : ''}>مسموح</option><option value="false" ${!success.allowResearchCompensation ? 'selected' : ''}>غير مسموح</option></select></div>
        <div class="form-group"><label>إعادة امتحان مادة</label><select id="successRetake"><option value="true" ${success.allowSubjectRetake ? 'selected' : ''}>مسموح</option><option value="false" ${!success.allowSubjectRetake ? 'selected' : ''}>غير مسموح</option></select></div>
      </div>
    </div>
`;
}

function policiesSpiritualCard() {
  const spiritual = SystemConfig.spiritualPolicy();
  return `    <div class="card mb-2">
      <div class="card-title">📔 سياسة النوتة الروحية</div>
      <div class="gold-line"></div>
      <div class="section-header">المطلوب الشهري</div>
      <div class="form-grid">
        <div class="form-group"><label>عدد أيام الشهر (١٠٠٪)</label><input type="number" id="spiritualDailyFull" min="1" max="31" value="${spiritual.dailyFullDays ?? 28}" oninput="updateSpiritualMinDays()"><small>النسبة = المسجَّل ÷ هذا العدد × ١٠٠</small></div>
        <div class="form-group"><label>حد البنود اليومية بالأيام</label><input type="number" id="spiritualDailyMin" min="1" max="31" value="${spiritual.recordDays}" oninput="this.dataset.cleared='';updateSpiritualMinDays()"><small id="spiritualMinDaysHint" style="display:block;margin-top:4px">${spiritual.dailyMinDaysOverride ? `تجاوزك ${spiritual.recordDays} يومًا • المحسوب ${spiritual.dailyMinDaysDerived} من ${spiritual.dailyFullDays} يومًا` : `محسوب: ${spiritual.dailyMinDaysDerived} من ${spiritual.dailyFullDays} يومًا`}</small><div style="margin-top:6px"><button type="button" class="btn btn-outline btn-sm" onclick="clearSpiritualMinOverride()">↺ رجوع للمحسوب</button></div></div>
        <div class="form-group"><label>الاعتراف شهريًا</label><input type="number" id="spiritualConfession" min="0" value="${spiritual.confessionPerMonth}"></div>
        <div class="form-group"><label>التناول شهريًا</label><input type="number" id="spiritualCommunion" min="0" value="${spiritual.communionPerMonth}"></div>
      </div>
      <div class="section-header mt-2">الحد التراكمي في الترم</div>
      <div class="form-grid">
        <div class="form-group"><label>الحد الأدنى للاعتراف في الترم (٦٥٪)</label><input type="number" id="spiritualConfessionTerm" min="1" value="${spiritual.confessionTermMin ?? 3}"></div>
        <div class="form-group"><label>الاعتراف الكامل في الترم (١٠٠٪)</label><input type="number" id="spiritualConfessionFull" min="1" value="${spiritual.confessionTermFull ?? 6}"></div>
        <div class="form-group"><label>الحد الأدنى للتناول في الترم (٦٥٪)</label><input type="number" id="spiritualCommunionTerm" min="1" value="${spiritual.communionTermMin ?? 12}"></div>
        <div class="form-group"><label>التناول الكامل في الترم (١٠٠٪)</label><input type="number" id="spiritualCommunionFull" min="1" value="${spiritual.communionTermFull ?? 24}"></div>
      </div>
      <div class="info-msg">حد الأهلية محسوب من أيام الشهر، وتجاوزه يثبت حتى تعود للمحسوب. ${helpLink('staff-spiritual')}</div>
      <div class="section-header mt-2">مواعيد وحالات</div>
      <div class="form-grid">
        <div class="form-group"><label>شهور عدم التقديم المتتالية للحرمان من الامتحان</label><input type="number" id="spiritualNonSubmissionMonths" min="1" max="12" value="${spiritual.nonSubmissionMonths ?? 3}"></div>
        <div class="form-group"><label>الموعد النهائي لتسجيل نوتة الشهر (يوم من الشهر التالي)</label><input type="number" id="spiritualNoteDeadlineDay" min="1" max="28" value="${spiritual.noteDeadlineDay ?? 5}"> <small>بعد هذا اليوم يُفتح اعتماد «عدم التقديم» لأمين خدمة إعداد خدام</small></div>
      </div>
    </div>
`;
}

function policiesDelayCard() {
  const delay = SystemConfig.delayPolicy();
  return `    <div class="card mb-2">
      <div class="card-title">⏱️ تحويل التأخير التراكمي إلى غياب</div>
      <div class="gold-line"></div>
      <div class="form-grid">
        <div class="form-group"><label>عدد التأخيرات = غياب محاضرة واحدة</label><input type="number" id="delayPerAbsence" min="1" max="20" value="${delay.delaysPerAbsence}"></div>
      </div>
      <button class="btn btn-primary mt-2" onclick="saveSystemPolicies()">💾 حفظ السياسات واللوائح</button>
    </div>
`;
}

function renderSystemPoliciesTab() {
  return `
    ${renderAttendancePolicyCard()}
    ${policiesSuccessCard()}
    ${policiesSpiritualCard()}
    ${policiesDelayCard()}`;
}

function renderSystemGeneralTab() {
  const service = SystemConfig.service();
  const structure = SystemConfig.structure();
  const statuses = SystemConfig.statuses();
  return `
    <div class="card mb-2">
      <div class="card-title">🏛️ بيانات الخدمة العامة</div>
      <div class="gold-line"></div>
      <div class="form-grid">
        <div class="form-group"><label>اسم الخدمة</label><input type="text" id="setServiceName" value="${Helpers.escapeHtml(service.serviceName)}"></div>
        <div class="form-group"><label>اسم المركز</label><input type="text" id="setCenterName" value="${Helpers.escapeHtml(service.centerName)}"></div>
        <div class="form-group"><label>الشعار</label><input type="text" id="setSlogan" value="${Helpers.escapeHtml(service.slogan)}"></div>
        <div class="form-group"><label>السنة الدراسية الحالية</label><input type="text" id="setAcademicYear" value="${Helpers.escapeHtml(service.academicYear)}"></div>
      </div>
    </div>
    <div class="card mb-2">
      <div class="card-title">🎓 الهيكل الأكاديمي وحالات القيد</div>
      <div class="gold-line"></div>
      <div class="info-msg">اكتب كل عنصر في سطر منفصل.</div>
      <div class="form-grid">
        <div class="form-group"><label>الكتب الدراسية</label><textarea id="setStudyBooks" rows="4">${Helpers.escapeHtml(structure.studyBooks.join('\n'))}</textarea></div>
        <div class="form-group"><label>السنوات التدريبية</label><textarea id="setTrainingYears" rows="4">${Helpers.escapeHtml(structure.trainingYears.join('\n'))}</textarea></div>
        <div class="form-group"><label>المراحل</label><textarea id="setStages" rows="4">${Helpers.escapeHtml(structure.stages.join('\n'))}</textarea></div>
        <div class="form-group"><label>السنوات الدراسية</label><textarea id="setSchoolYears" rows="4">${Helpers.escapeHtml(structure.schoolYears.join('\n'))}</textarea></div>
        <div class="form-group"><label>حروف الفصول</label><textarea id="setClassLetters" rows="3">${Helpers.escapeHtml(structure.classLetters.join('\n'))}</textarea></div>
      </div>
      <div class="form-group" style="max-width:240px;"><label>سنة بداية الدفعات</label><input type="number" id="setBatchStartYear" value="${Number(structure.batchStartYear) || 2017}" min="2000" max="2100"></div>
      <div class="form-group"><label>حالات القيد الأكاديمي</label><textarea id="setStudentStatuses" rows="4">${Helpers.escapeHtml(statuses.join('\n'))}</textarea></div>
      <div class="section-header mt-2">📕 الكتاب الدراسي لكل سنة تدريبية</div>
      <div class="info-msg">حدّد الكتب المتاحة لكل سنة (اختيار متعدد). عند ترك سنة بلا كتاب سيُعرض كل الكتب الدراسية لها.</div>
      <div class="form-grid">
        ${structure.trainingYears.map(year => `<div class="form-group"><label>${Helpers.escapeHtml(year)}</label><select class="training-year-books" multiple size="2" data-year="${Helpers.escapeHtml(year)}">${structure.studyBooks.map(book => `<option value="${Helpers.escapeHtml(book)}" ${(structure.trainingBooks?.[year] || []).includes(book) ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('')}</select></div>`).join('')}
      </div>
      <button class="btn btn-primary mt-2" onclick="saveGeneralSettings()">💾 حفظ الإعدادات العامة</button>
    </div>`;
}

function renderSystemBackupTab() {
  const del = typeof BackupRestore !== 'undefined' ? BackupRestore.getEffectiveBackupDelegation() : null;
  const canFullBackup = typeof BackupRestore !== 'undefined' && BackupRestore.canBackup();
  const canPartialBackup = typeof BackupRestore !== 'undefined' && BackupRestore.canBackupPartial();
  const canRestore = typeof BackupRestore !== 'undefined' && BackupRestore.canRestoreMerge();
  const canExcel = typeof BackupRestore !== 'undefined' && BackupRestore.canImportStudentsExcel();
  const isPriestActor = typeof BackupRestore !== 'undefined'
    && typeof BackupRestore._isFatherPriestActor === 'function' && BackupRestore._isFatherPriestActor();
  const canExportByRole = isPriestActor || (typeof BackupRestore !== 'undefined'
    && typeof BackupRestore._isBackupExporter === 'function' && BackupRestore._isBackupExporter());
  /* كلمة المرور انتقلت إلى صفحة «الحساب والإعدادات» لكل من له هذه الصفحة.
     تبقى هنا فقط للأدوار التي لا صفحة حساب لها (المالك والمطور). */
  const showOwnPasswordCard = typeof Helpers !== 'undefined' && !Helpers.hasAccountPage(State.currentUser);
  return `
    ${showOwnPasswordCard ? `<div class="card mb-2">
      <div class="card-title">🔑 تغيير كلمة مرور المسؤول</div>
      <div class="gold-line"></div>
      <div class="form-group"><label>كلمة المرور الحالية *</label><input type="password" id="adminCurrentPassword"></div>
      <div class="form-grid">
        <div class="form-group"><label>كلمة المرور الجديدة *</label><input type="password" id="adminNewPassword" placeholder="6 أحرف على الأقل"></div>
        <div class="form-group"><label>تأكيد كلمة المرور *</label><input type="password" id="adminConfirmPassword"></div>
      </div>
      <button class="btn btn-primary" onclick="changeAdminPassword()">🔑 تغيير كلمة المرور</button>
    </div>` : ''}
    <div class="card mb-2">
      <div class="card-title">💾 النسخ الاحتياطي الكامل واستعادة البيانات (JSON)</div>
      <div class="gold-line"></div>
      <div class="info-msg">
        ${del
          ? (del.isDeveloper ? 'صلاحية مطور النظام الكاملة.' : `تفويض فعال (${Helpers.escapeHtml(del.scope || 'all')}) حتى ${Helpers.escapeHtml(del.validUntil || '—')}.`)
          : isPriestActor
            ? 'صلاحية الأب الكاهن: تصدير واستعادة (دمج أو استبدال) بلا تفويض.'
            : canExportByRole
              ? 'تصدير النسخة الكاملة متاح لأمين خدمة إعداد خدام والأمين المساعد. الاستعادة تبقى للأب الكاهن ومطور النظام.'
              : 'لا يوجد تفويض نسخ احتياطي/استعادة فعال حالياً — يُمنح التفويض من لوحة مطور النظام.'}
      </div>
      <div class="stats-grid">
        <div class="stat-card"><div class="icon">👥</div><div class="num">${AppData.students.length}</div><div class="lbl">دارس</div></div>
        <div class="stat-card"><div class="icon">👨‍🏫</div><div class="num">${AppData.servants.length}</div><div class="lbl">خادم إعداد خدام</div></div>
        <div class="stat-card"><div class="icon">📋</div><div class="num">${AppData.attendance.length}</div><div class="lbl">حضور</div></div>
        <div class="stat-card"><div class="icon">📊</div><div class="num">${AppData.evaluations.length}</div><div class="lbl">تقييم</div></div>
      </div>
      <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
        ${canFullBackup ? '<button class="btn btn-success" onclick="BackupRestore.exportFullBackup()">💾 إنشاء نسخة احتياطية كاملة</button>' : ''}
        ${canPartialBackup ? '<button class="btn btn-outline" onclick="BackupRestore.exportPartialBackup()">📦 نسخة احتياطية جزئية</button>' : ''}
        ${canRestore ? '<button class="btn btn-primary" onclick="BackupRestore.openRestoreBackupDialog()">📥 استعادة نسخة احتياطية من الجهاز</button>' : ''}
      </div>
    </div>
    ${canExcel ? `
    <div class="card mb-2">
      <div class="card-title">📑 استيراد واستعادة بيانات الدارسين من Excel</div>
      <div class="gold-line"></div>
      <div class="info-msg">مخصص لبيانات الدارسين فقط وفق النموذج الموحد المكوَّن من 17 عمودًا. لا يؤثر على الحضور أو الدرجات أو النوتة الروحية أو الصلاحيات.</div>
      <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
        <button class="btn btn-outline" onclick="BackupRestore.downloadStudentsTemplate(false)">📥 تنزيل نموذج بيانات الدارسين Excel</button>
        <button class="btn btn-gold" onclick="BackupRestore.downloadStudentsTemplate(true)">📊 تنزيل النموذج بالبيانات الحالية</button>
        <button class="btn btn-primary" onclick="BackupRestore.openImportStudentsExcelDialog()">📤 استيراد بيانات الدارسين من Excel</button>
      </div>
    </div>` : ''}
    <div class="card mb-2">
      <div class="card-title">📤 تصدير البيانات</div>
      <div class="gold-line"></div>
      <div class="flex gap-1" style="flex-wrap:wrap;">
        <button class="btn btn-gold" onclick="exportStudentsExcel()">📊 الدارسين</button>
        <button class="btn btn-gold" onclick="exportAllGradesExcel()">📊 الدرجات الكاملة</button>
        <button class="btn btn-gold" onclick="exportServantsExcel()">📊 الخدام</button>
        <button class="btn btn-gold" onclick="exportAttendanceExcel()">📊 الحضور</button>
        <button class="btn btn-gold" onclick="exportEvaluationsExcel()">📊 أعمال السنة</button>
        <button class="btn btn-gold" onclick="exportExamsExcel()">📊 الامتحانات</button>
        <button class="btn btn-print" onclick="exportPDF()">📄 PDF</button>
      </div>
    </div>
    <div class="danger-zone">
      <h3>🛡️ حماية السجلات</h3>
      <div class="info-msg">الحذف الجماعي وإعادة الضبط غير متاحين من المتصفح. استخدم أرشفة السجلات الفردية، واحتفظ بالنسخة الاحتياطية خارج النظام. ${helpLink('staff-settings')}</div>
    </div>`;
}

/* ============================================================
   EVENT HANDLERS
   ============================================================ */
