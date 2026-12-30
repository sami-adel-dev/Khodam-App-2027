/* ============ Servant Dashboard ============ */
/* الهيكل الملاحي لخادم إعداد خدام: مجموعات رئيسية ← تبويبات متداخلة ← تبويبات فرعية (Lazy) */

const SERVANT_LEGACY_TABS = {
  manage_students: ['students_group', 'active_students', 'students_data'],
  students: ['students_group', 'active_students', 'students_data'],
  attendance: ['students_group', 'active_students', 'attendance'],
  quick_eval: ['students_group', 'active_students', 'coursework'],
  exams: ['students_group', 'active_students', 'exams'],
  grades_overview: ['students_group', 'active_students', 'term_performance'],
  term_performance: ['students_group', 'active_students', 'term_performance'],
  academic_record: ['students_group', 'active_students', 'term_performance'],
  visitation: ['students_group', 'active_students', 'spiritual'],
  graduates: ['students_group', 'active_students', 'students_data'],
  reports: ['reports', null, null],
  account: ['account', null, null]
};

function buildServantNav(s) {
  const canGrades = Helpers.canViewAllGrades(s) || Helpers.isSubjectTeacher(s);
  const canAttendance = Helpers.canEditAttendance(s) || Helpers.hasMatrixPermission(s, 'attendance', 'view');
  const canSpiritual = Helpers.canAddVisitationNotes(s) || Helpers.hasMatrixPermission(s, 'spiritualNotes', 'view');

  const studentSubTabs = [{ key: 'students_data', label: 'بيانات الدارسين', icon: '📇' }];
  if (canAttendance) studentSubTabs.push({ key: 'attendance', label: 'الحضور', icon: '📋' });
  if (canGrades) studentSubTabs.push({ key: 'coursework', label: 'أعمال السنة', icon: '⚡' });
  if (canSpiritual) studentSubTabs.push({ key: 'spiritual', label: 'النوتة الروحية', icon: '📔' });
  if (canGrades) studentSubTabs.push({ key: 'exams', label: 'الامتحانات', icon: '🎓' });
  if (canGrades || canAttendance) studentSubTabs.push({ key: 'term_standing', label: 'أداء الترم', icon: '📈' });
  if (canGrades || canAttendance) studentSubTabs.push({ key: 'term_performance', label: 'قياس الأداء العام', icon: '📊' });

  const studentTabs = [{ key: 'active_students', label: 'الدارسون الحاليون', icon: '👥', subTabs: studentSubTabs }];

  const groups = [
    { key: 'home', label: 'الرئيسية', icon: '🏠' },
    { key: 'students_group', label: 'الدارسون', icon: '👨‍🎓', tabs: studentTabs }
  ];

  /* «الحضور» بند ظاهر في قائمة الخادم وحده (قرار سامي، ٢٧ ديسمبر ٢٠٢٦).
     البند بابٌ مختصر لنفس شاشة الحضور داخل «الدارسين»: موضع واحد للبيانات،
     ولا نسخة ثانية من الشاشة. لباقي الأدوار الحضور يبقى داخل «الدارسين». */
  if (canAttendance) {
    groups.push({
      key: 'attendance', label: 'الحضور', icon: '📋',
      alias: { group: 'students_group', tab: 'active_students', sub: 'attendance' }
    });
  }

  const servantTabs = [];
  if (Helpers.canManageServants(s)) servantTabs.push({ key: 'directory', label: 'بيانات الخدام', icon: '📇' });
  if (Helpers.canRecordServantAttendance(s)) servantTabs.push({ key: 'attendance', label: 'حضور الخدام', icon: '📋' });
  if (Helpers.canManageRoleAssignments(s)) servantTabs.push({ key: 'roles', label: 'توزيع أدوار الخدمة', icon: '🧭' });
  if (servantTabs.length) groups.push({ key: 'servants_group', label: 'الخدام', icon: '👨‍🏫', tabs: servantTabs });

  if (Helpers.canPrintReports(s)) groups.push({ key: 'reports', label: 'مركز التقارير', icon: '🖨️' });
  groups.push({ key: 'account', label: 'حسابي', icon: '🔑' });
  groups.push({ key: 'help', label: 'مركز المساعدة', icon: '❓' });
  return groups;
}

function resolveServantGroup(s, nav) {
  const stored = State.getTab();
  if (stored && nav.some(g => g.key === stored)) return stored;
  /* اسم تبويب قديم يُترجم إلى موضعه في شريط الخادم */
  const target = typeof resolveNavTarget === 'function' ? resolveNavTarget(nav, stored) : null;
  if (target) { applyNavTarget(target); return target.group; }
  if (stored && SERVANT_LEGACY_TABS[stored]) {
    const [group, tab, sub] = SERVANT_LEGACY_TABS[stored];
    if (stored === 'graduates') State.studentsStatusFilter = 'graduates';
    if (nav.some(g => g.key === group)) {
      State.activeTab[`${State.currentPage}__${group}_tab`] = tab;
      if (sub) State.activeTab[`${State.currentPage}__${group}_${tab}_sub`] = sub;
      State.activeTab[State.currentPage] = group;
      return group;
    }
  }
  return nav[0]?.key;
}

function renderServantDashboard() {
  const u = State.currentUser;
  if (!u || u.type !== 'servant') return '';
  const s = u.data;
  const displayName = Helpers.escapeHtml(String(s.name || 'خادم إعداد خدام'));
  const subjects = Helpers.getServantSubjects(s);
  const roles = Helpers.getServantAdminRoles(s);
  const classes = Helpers.getServantClassGroups(s);
  const students = AppData.students;

  /* مؤشرات الخادم: نطاقه من الدارسين، وما ينتظر عمله هذا الأسبوع */
  const currentWeek = AttendanceEngine.currentWeek();
  const currentTerm = AttendanceEngine.currentTermKey();
  const scope = students.filter(student => student && student.status !== 'خريج'
    && (!classes.length || classes.includes(String(student.studyBook || student.class || ''))));
  const attendanceRecords = AppData.attendance || [];
  const attendancePending = scope.filter(student => !attendanceRecords.some(record =>
    String(record.studentId) === String(student.id)
    && Number(record.week) === currentWeek
    && (!record.termId || String(record.termId) === String(currentTerm)))).length;
  const dailyNotes = (AppData.visitationNotes || []).filter(note => note.type === 'spiritualDaily');
  const notesPending = scope.filter(student => !dailyNotes.some(note =>
    String(note.studentId) === String(student.id)
    && Number(note.week) === currentWeek
    && (note.reviewStatus === 'approved' || note.approvalStatus === 'معتمد' || note.approved === true))).length;
  const evaluationsCount = (AppData.evaluations || []).filter(record =>
    (!record.termId || String(record.termId) === String(currentTerm))).length;
  const returnedRequests = (AppData.approvalRequests || []).filter(request => request
    && request.status === 'returned'
    && String(request.requesterUid || '') === String(s.uid || '')).length;

  const nav = buildServantNav(s);
  const group = resolveServantGroup(s, nav);
  const groupDef = nav.find(g => g.key === group) || nav[0];
  /* بند مختصر: يُثبِّت موضعه في الشاشة صاحبة البيانات، ثم تُرسم هي نفسها */
  if (groupDef?.alias) {
    State.activeTab[`${State.currentPage}__${groupDef.alias.group}_tab`] = groupDef.alias.tab;
    if (groupDef.alias.sub) {
      State.activeTab[`${State.currentPage}__${groupDef.alias.group}_${groupDef.alias.tab}_sub`] = groupDef.alias.sub;
    }
  }
  const screenDef = groupDef?.alias ? (nav.find(g => g.key === groupDef.alias.group) || groupDef) : groupDef;
  const tabs = screenDef?.tabs || [];
  const activeTabKey = tabs.length ? State.getDashTab(`${screenDef.key}_tab`, tabs[0].key) : null;
  const activeTabDef = tabs.find(t => t.key === activeTabKey);
  const subTabs = activeTabDef?.subTabs || [];
  const activeSubKey = subTabs.length ? State.getDashTab(`${screenDef.key}_${activeTabKey}_sub`, subTabs[0].key) : null;

  /* الرئيسية الجديدة: «اللي عليك النهاردة» برأسها ومؤشراتها، فلا يتكرر الرأس القديم فوقها. */
  const isHome = screenDef?.key === 'home';
  const homeHtml = (isHome && typeof UI !== 'undefined' && typeof UI.homeScreen === 'function')
    ? renderServantHomeScreen(s, students, { scope, attendancePending, notesPending, evaluationsCount, returnedRequests, week: currentWeek })
    : '';
  /* الشاشة التي أُعيد بناؤها تحمل رأسها ومؤشراتها، فلا يُكرَّر رأس اللوحة فوقها. */
  const ownHead = isHome ? '' : renderServantOwnHead(screenDef.key, activeTabKey, activeSubKey, students);
  const legacyHead = Boolean(ownHead);

  return `
    ${homeHtml}
    ${isHome || legacyHead ? '' : `<div class="dashboard-header">
      <div class="info">
        <span>🏫 ${Helpers.escapeHtml(classes.join(' • '))}</span>
        <span>👥 ${students.length} دارس</span>
        ${subjects.length > 0 ? `<span>📚 ${typeof ArCount !== 'undefined' ? ArCount.label(subjects.length, 'subject') : `${subjects.length} مادة`}</span>` : ''}
      </div>
    </div>`}
    ${isHome || legacyHead ? '' : (roles.length > 0 ? `
      <div class="info-msg" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <strong>🎯 أدوارك:</strong>
        ${roles.map(r => {
          const role = Helpers.getServantAdminRolesList().find(x => x.value === r);
          return role ? `<span class="badge" style="background:${role.color};color:white;">${role.label}</span>` : '';
        }).join('')}
      </div>` : '')}
    ${isHome || legacyHead ? '' : `<div class="stats-grid">
      ${indicatorCard({ icon: '👥', num: scope.length, lbl: 'دارس في نطاقك' })}
      ${indicatorCard({ icon: '📋', num: attendancePending, lbl: 'حضور لم يُسجَّل هذا الأسبوع' })}
      ${indicatorCard({ icon: '📔', num: notesPending, lbl: 'نوتة تنتظر المراجعة' })}
      ${indicatorCard({ icon: '📝', num: evaluationsCount, lbl: 'تقييمات هذا الترم' })}
      ${indicatorCard({ icon: '✉️', num: returnedRequests, lbl: 'طلبات تنتظر استكمالًا' })}
    </div>`}
    ${isHome || legacyHead ? '' : moreIndicators([
      indicatorCard({ icon: '📅', num: `${currentWeek}/${AppData.settings.totalWeeks || 15}`, lbl: 'الأسبوع' }),
      indicatorCard({ icon: '🎓', num: (AppData.exams || []).length, lbl: 'امتحانات مسجَّلة' })
    ])}
    ${isHome ? (servantApprovalOutcomes(s && s.uid ? s.uid : (State.currentUser && State.currentUser.data ? State.currentUser.data.uid : '')).length ? renderServantApprovalCard(s) : '') : `<div class="tab-content">
      ${ownHead}
      ${renderServantScreenTabs(screenDef, tabs, activeTabKey, subTabs, activeSubKey)}
      ${renderServantGroupBody(screenDef.key, activeTabKey, activeSubKey, s, students)}
    </div>`}
  `;
}

/* رأس الشاشة الذي ترسمه الشاشة نفسها: كل شاشة أُعيد بناؤها تعلن رأسها هنا. */
function renderServantOwnHead(group, tabKey, subKey, students) {
  /* شاشات الخدام: الرأس نفسه الذي ترسمه لوحة الإدارة، فتصل أزرارها للخادم المخوّل أيضًا. */
  if (group === 'servants_group') {
    const head = (typeof UI !== 'undefined' && typeof UI.screenHead === 'function')
      ? UI.screenHead({ group, tab: tabKey, user: State.currentUser })
      : null;
    return head && typeof AppShell !== 'undefined' ? AppShell.renderPageHeader(head) : '';
  }
  if (group !== 'students_group') return '';
  if (subKey === 'spiritual') return renderServantNotesHead(students);
  if (subKey === 'exams') return renderExamsHead(students);
  if (subKey === 'coursework') return renderCourseworkHead(students);
  if (subKey === 'term_standing') return renderTermStandingV4Head(filterStudentsByClass(filterStudentsByServantClasses(students, State.currentUser && State.currentUser.data)), filterStudentsByServantClasses(students, State.currentUser && State.currentUser.data));
  return '';
}

/* ---------- نتيجة اعتماد طلبات الخادم: بطاقة على الرئيسية بدل تبويب ---------- */
function servantApprovalOutcomes(uid) {
  return (AppData.approvalRequests || [])
    .filter(r => r && String(r.requesterUid || '') === String(uid || '')
      && ['approved', 'rejected', 'returned'].includes(r.status))
    .sort((a, b) => String(b.decidedAt || b.submittedAt || '').localeCompare(String(a.decidedAt || a.submittedAt || '')));
}

function servantApprovalSeenKey(uid) { return 'habib_approval_seen_' + String(uid || ''); }

function servantApprovalSeenAt(uid) {
  try { return localStorage.getItem(servantApprovalSeenKey(uid)) || ''; } catch { return ''; }
}

function markServantApprovalsSeen(uid) {
  try { localStorage.setItem(servantApprovalSeenKey(uid), new Date().toISOString()); } catch {}
  if (typeof renderApp === 'function') renderApp();
}

function renderServantApprovalCard(s) {
  const uid = s?.uid || State.currentUser?.data?.uid || '';
  const outcomes = servantApprovalOutcomes(uid);
  const seenAt = servantApprovalSeenAt(uid);
  const newCount = outcomes.filter(r => String(r.decidedAt || '') > seenAt).length;
  const labels = {
    approved: { text: 'معتمد', cls: 'badge-success' },
    rejected: { text: 'مرفوض', cls: 'badge-danger' },
    returned: { text: 'مُعاد للمراجعة', cls: 'badge-warning' }
  };
  const rows = outcomes.slice(0, 6).map(r => {
    const label = labels[r.status] || { text: r.status, cls: 'badge-info' };
    const isNew = String(r.decidedAt || '') > seenAt;
    return `<tr>
      <td>${Helpers.escapeHtml(r.operationLabel || 'طلب اعتماد')}${isNew ? ' <span class="badge badge-danger">جديد</span>' : ''}</td>
      <td><span class="badge ${label.cls}">${label.text}</span></td>
      <td>${Helpers.escapeHtml(r.decisionReason || '—')}</td>
      <td style="white-space:nowrap">${Helpers.escapeHtml(r.decidedAt ? Helpers.formatDateTime(r.decidedAt) : '—')}</td>
    </tr>`;
  }).join('');
  return `
    <div class="card mb-2">
      <div class="flex-between mb-2">
        <div class="card-title">✅ نتيجة اعتماد طلباتي ${newCount ? `<span class="badge badge-danger">${newCount} جديد</span>` : ''}</div>
        ${newCount ? `<button type="button" class="btn btn-outline btn-sm" onclick="markServantApprovalsSeen('${Helpers.escapeHtml(uid)}')">تم الاطلاع</button>` : ''}
      </div>
      <div class="gold-line"></div>
      ${outcomes.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>الطلب</th><th>القرار</th><th>ملاحظات القرار</th><th>التاريخ</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${outcomes.length > 6 ? `<div class="info-msg mt-1">تظهر أحدث ${6} طلبات من ${outcomes.length}. ${typeof helpLink === 'function' ? helpLink('staff-spiritual') : ''}</div>` : ''}
      ` : '<div class="empty-state"><span class="icon">📭</span><h4>لا توجد طلبات معتمدة أو مرفوضة بعد</h4><p>عندما يعتمد الأب الكاهن طلبًا لك ستظهر نتيجته هنا.</p></div>'}
    </div>`;
}

function renderServantHome(s, students) {
  const actions = [];
  if (Helpers.canEditAttendance(s) || Helpers.hasMatrixPermission(s, 'attendance', 'view')) {
    actions.push({ label: 'تسجيل الحضور', icon: '📋', variant: 'btn-gold', onClick: `State.setDashTab('students_group_active_students_sub','attendance');State.setTab('students_group')` });
  }
  if (Helpers.canAddVisitationNotes(s) || Helpers.hasMatrixPermission(s, 'spiritualNotes', 'view')) {
    actions.push({ label: 'النوتة الروحية', icon: '📔', onClick: `State.setDashTab('students_group_active_students_sub','spiritual');State.setTab('students_group')` });
  }
  if (Helpers.hasMatrixPermission(s, 'coursework', 'edit') || Helpers.hasMatrixPermission(s, 'coursework', 'view')) {
    actions.push({ label: 'أعمال السنة', icon: '⚡', onClick: `State.setDashTab('students_group_active_students_sub','coursework');State.setTab('students_group')` });
  }
  actions.push({ label: 'الدارسون في نطاقي', icon: '👥', onClick: `State.setDashTab('students_group_active_students_sub','students_data');State.setTab('students_group')` });
  if (Helpers.canPrintReports(s)) {
    actions.push({ label: 'التقارير', icon: '🖨️', onClick: `State.setTab('reports')` });
  }
  const quickActionsHtml = typeof AppShell !== 'undefined' ? AppShell.renderQuickActions(actions) : '';
  /* الإحصاءات العامة تُرسم فوق كل الأقسام في رأس اللوحة، فلا نكرّرها هنا. */
  return `
    ${quickActionsHtml}
    ${renderServantApprovalCard(s)}
  `;
}

function renderServantGroupBody(group, tabKey, subKey, s, students) {
  try { return renderServantGroupBodyInner(group, tabKey, subKey, s, students); }
  catch (err) {
    console.error(`renderServantGroupBody(${group}:${tabKey}:${subKey}) error:`, err);
    return typeof AppShell !== 'undefined' && typeof AppShell.renderErrorState === 'function'
      ? AppShell.renderErrorState({ title: 'تعذّر عرض هذا القسم', message: 'تعذّر عرض هذا القسم الآن. أعد المحاولة، وإن تكرر الأمر أبلغ مسؤول النظام.', detail: err?.message || String(err) })
      : `<div class="warn-msg">${Helpers.escapeHtml(err?.message || 'حدث خطأ')}</div>`;
  }
}

function renderServantGroupBodyInner(group, tabKey, subKey, s, students) {
  if (group === 'home') return renderServantHome(s, students);
  /* مركز المساعدة: كل شرح النظام في مكان واحد، مرشّح بنوع الحساب ودوره. */
  if (group === 'help') return typeof renderHelpCenter === 'function' ? renderHelpCenter() : '';
  if (group === 'students_group') {
    switch (subKey) {
      case 'attendance': return renderAttendanceTab(s, students);
      case 'coursework': return renderQuickEvalTab(s, students);
      case 'spiritual': return renderServantNotes(s, students);
      case 'exams': return renderExamsTab(s, students);
      case 'term_standing': return renderTermStandingTable(filterStudentsByClass(filterStudentsByServantClasses(students, s)), filterStudentsByServantClasses(students, s), { variant: 'v4' });
      case 'term_performance': return renderTermPerformanceOverview(filterStudentsByClass(filterStudentsByServantClasses(students, s)), filterStudentsByServantClasses(students, s));
      case 'students_data':
      default: return (Helpers.canCreateStudents(s) || Helpers.canEditStudents(s)) ? renderManageStudents(s, students) : renderStudentsList(s, students);
    }
  }
  if (group === 'servants_group') {
    switch (tabKey) {
      case 'attendance': return renderAdminServantsAttendance();
      case 'roles': return renderAdminServantsRoles();
      case 'directory':
      default: return renderAdminServants(AppData.servants);
    }
  }
  if (group === 'reports') return renderReportsCenter();
  if (group === 'account') return renderAccountPage();
  return '';
}

function renderManageStudents(servant, students) {
  if ((State.studentsStatusFilter || 'students') === 'graduates') return renderGraduates(students);
  const canCreate = Helpers.canCreateStudents(servant);
  const canEditRow = Helpers.isSuperAdmin(servant) || Helpers.isMainControl(servant) || Helpers.isAdminControl(servant) || Helpers.hasMatrixPermission(servant, 'students', 'edit');
  const canDel = Helpers.canArchiveOrRestore(servant);
  let filtered = filterStudentsByClass(students);
  const search = State.activeTab['servant_students_search'] || '';
  if (search) {
    filtered = filtered.filter(s => RankingEngine.matches(s, search));
  }
  return `
    ${renderClassFilterChips()}
    ${renderStudentsStatusFilter()}
    <div class="card">
      <div class="flex-between mb-2">
        <div class="card-title">👨‍🎓 إدارة الدارسين (${filtered.length})</div>
        <div class="flex gap-1">
          ${canCreate ? `<button class="btn btn-gold btn-sm" onclick="openAddStudentModal()">+ إضافة دارس</button>` : ''}
          ${canDel ? `<button class="btn btn-outline btn-sm" onclick="openArchivedStudentsModal()">🗂️ المؤرشفون</button>` : ''}
          <button class="btn btn-outline btn-sm" onclick="exportStudentsExcel()">📊 Excel</button>
          <button class="btn btn-outline btn-sm" onclick="printClassList()">🖨️ طباعة</button>
        </div>
      </div>
      <div class="gold-line"></div>
      <div class="filters-bar">
        <div class="search-box filter-item">
          <label>بحث</label>
          <input type="text" value="${Helpers.escapeHtml(search)}" placeholder="الاسم / الكود / الهاتف..." id="servantStudentsSearch" oninput="setTableSearch('servant_students_search', this.value, 'servantStudentsSearch')">
        </div>
        <button class="btn btn-outline btn-sm" onclick="State.activeTab['servant_students_search']='';renderApp()">✖ مسح</button>
      </div>
      ${filtered.length === 0 ? '<div class="empty-state">لا يوجد دارسين</div>' : `
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>الاسم</th><th>الكود</th><th>النوع</th><th>الكتاب</th><th>الدفعة</th><th>الحالة</th><th>الهاتف</th><th>أضيف بواسطة</th><th>إجراءات</th></tr></thead>
            <tbody>
              ${filtered.map((s, i) => `
                <tr>
                  <td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td>
                  <td><code class="code-badge">${Helpers.escapeHtml(s.id)}</code></td>
                  <td>${s.gender === 'ذكر' ? '👦' : '👧'}</td>
                  <td>${Helpers.escapeHtml(s.studyBook || s.class || '—')}</td><td>دفعة ${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}</td>
                  <td>${Helpers.studentStatusBadge(s.status)}</td>
                  <td>${Helpers.escapeHtml(s.phone1 || '—')}</td>
                  <td><span class="badge badge-adder">${Helpers.escapeHtml(Helpers.getStudentAdder(s))}</span></td>
                  <td>
                    <div class="table-actions">
                      ${UI.iconAction({ name: 'view', label: 'عرض ملف الطالب', onClick: `openStudentFile('${Helpers.escapeHtml(s.id)}')` })}
                      ${canEditRow ? UI.iconAction({ name: 'edit', label: 'تعديل', tone: 'gold', onClick: `openEditStudentModal('${Helpers.escapeHtml(s.id)}')` }) : ''}
                      ${UI.iconAction({ name: 'print', label: 'طباعة', onClick: `printStudentCard('${Helpers.escapeHtml(s.id)}')` })}
                      ${canDel ? UI.iconAction({ name: 'archive', label: 'أرشفة', tone: 'danger', onClick: `deleteStudentConfirm('${Helpers.escapeHtml(s.id)}')` }) : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderAttendanceTab(servant, students) {
  const cw = AttendanceEngine.currentWeek();
  const canEdit = Helpers.canEditAttendance(servant);
  const attSearch = String(State.activeTab['servant_att_search'] || '').trim().toLocaleLowerCase('ar');
  const byClass = filterStudentsByClass(filterStudentsByServantClasses(students, servant));
  /* أمان إضافي: بترمات متوازية لا يُعرض في القائمة إلا كتاب الترم المفتوح */
  const screenBook = String(State.activeTab['servant_att_class'] || State.activeTab['admin_class_filter'] || '');
  const inTerm = (typeof studentsForScreenTerm === 'function') ? studentsForScreenTerm(byClass, screenBook) : byClass;
  const filtered = attSearch
    ? inTerm.filter(s => RankingEngine.matches(s, attSearch))
    : inTerm;
  const ranks = RankingEngine.attendanceRanks(filterStudentsByServantClasses(students, servant), AttendanceEngine.currentTermKey(), RankingEngine.currentScope());
  return `
    ${renderClassFilterChips()}
    <div class="card">
      <div class="flex-between mb-2">
        <div class="card-title">📋 الحضور - الأسبوع ${cw} (${Helpers.getWeekDate(cw)}) ${typeof termChipsHtml === 'function' ? termChipsHtml() : ''}</div>
        ${canEdit ? `
          <div class="flex gap-1" style="flex-wrap:wrap;">
            <button class="btn btn-info btn-sm" onclick="markAllPresent()">✅ تحديد الكل حاضر</button>
            <button class="btn btn-outline btn-sm" onclick="markAllAbsent()">❌ تحديد الكل غائب</button>
            <button class="btn btn-success btn-sm" onclick="saveAttendanceBulk(${cw})">💾 حفظ الحضور</button>
          </div>
        ` : ''}
      </div>
      <div class="gold-line"></div>
      <div class="filters-bar">
        <div class="form-group" style="max-width:400px;">
          <label>الأسبوع</label>
          <select onchange="changeWeek(this.value)">
            ${Array.from({length: AppData.settings.totalWeeks || 15}, (_, i) => {
              const w = Helpers.getWeekWithDate(i + 1);
              return `<option value="${i + 1}" ${i + 1 === cw ? 'selected' : ''}>الأسبوع ${w.week} - ${w.date}</option>`;
            }).join('')}
          </select>
        </div>
        <div class="search-box filter-item">
          <label>بحث عن دارس</label>
          <input type="text" value="${Helpers.escapeHtml(attSearch)}" placeholder="الاسم أو الكود أو الهاتف" id="servantAttSearch" oninput="setTableSearch('servant_att_search', this.value, 'servantAttSearch')">
        </div>
        ${RankingEngine.scopeSwitcher()}
        <div class="info-msg" style="margin:0">معروض: <strong>${filtered.length}</strong> دارس</div>
      </div>
      ${filtered.length === 0 ? '<div class="empty-state">لا يوجد طلاب</div>' : `
        <div class="info-msg">💡 <strong>${filtered.length} طالب</strong> - اضغط "تحديد الكل حاضر" ثم أزل الغائبين فقط</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>الدارس</th><th>الدفعة</th><th>المحاضرة الأولى</th><th>المحاضرة الثانية</th><th>إجمالي اليوم</th><th>ترتيب نقاط الترم</th><th>سبب التغيير</th><th>حفظ فردي</th></tr></thead>
            <tbody>
              ${filtered.map((s, i) => {
                const r1 = AttendanceEngine.record(AppData.attendance, s.id, cw, 1);
                const r2 = AttendanceEngine.record(AppData.attendance, s.id, cw, 2);
                const daily = AttendanceEngine.recordedDayScore(r1, r2);
                return `<tr>
                  <td>${i + 1}</td>
                  <td><strong>${Helpers.escapeHtml(s.name)}</strong></td>
                  <td>${Helpers.escapeHtml(s.classGroup)}</td>
                  <td>${renderAttendanceLectureEditor(s, 1, r1, canEdit)}</td>
                  <td>${renderAttendanceLectureEditor(s, 2, r2, canEdit)}</td>
                  <td><strong style="white-space:nowrap;display:inline-block"><span id="att_${s.id}_day_total">${formatAttendanceScore(daily.total)}</span> / ${formatAttendanceScore(daily.max)}</strong></td>
                  <td>${RankingEngine.badge(ranks.attendance.get(String(s.id)))}</td>
                <td><input type="text" name="att_reason_${s.id}" placeholder="السبب" ${!canEdit ? 'disabled' : ''}></td>
                  <td>${canEdit ? `<button class="btn btn-success btn-sm" onclick="saveAttendanceForStudent('${s.id}', ${cw})" title="حفظ حضور هذا الدارس فقط">💾</button>` : '—'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

/* ---------- أعمال السنة: شاشة الدارس (البنود الستة) والجدول الأسبوعي للدفعة ----------
   الاختيار الأول «كل الفصل» يُبقي الخادم على جدول الأسبوع الذي اعتاد عليه،
   واختيار دارس يفتح بنوده الستة. الدرجة تُحفظ من نفس دالة الحفظ القائمة. */
function courseworkStudentModel(student) {
  const termId = examsTermId();
  const policy = (typeof SystemConfig !== 'undefined' && SystemConfig.termPolicies) ? SystemConfig.termPolicies(termId) : {};
  const records = (AppData.evaluations || []).filter(record => String(record.studentId) === String(student.id));
  const coreTypes = ((policy.courseworkTypes && policy.courseworkTypes.length) ? policy.courseworkTypes : CourseworkEngine.types()).filter(item => item.active !== false);
  const bonusTypes = ((policy.courseworkBonus && policy.courseworkBonus.length) ? policy.courseworkBonus : CourseworkEngine.bonusItems()).filter(item => item.active !== false);
  const core = coreTypes.map(source => ({ source, entry: CourseworkEngine.scoreItem(records, student.id, source, false) }));
  const bonus = bonusTypes.map(source => ({ source, entry: CourseworkEngine.scoreItem(records, student.id, source, true) }));
  const totals = CourseworkEngine.total(records, student.id, {
    types: coreTypes, bonusItems: bonusTypes, schedule: policy.psalmsSchedule,
    termStart: (policy.termPeriod && policy.termPeriod.startDate) || ''
  });
  const max = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.courseworkMax === 'function')
    ? TermPerformance.courseworkMax(coreTypes)
    : 100;
  return { core, bonus, totals, max };
}

function renderCourseworkHead(students) {
  const scoped = filterStudentsByClass(students || []);
  const pickedId = String(State.activeTab['quick_eval_student'] || '');
  const picked = pickedId ? scoped.find(student => String(student.id) === pickedId) : null;
  const policy = (typeof SystemConfig !== 'undefined' && SystemConfig.termPolicies) ? SystemConfig.termPolicies(examsTermId()) : {};
  const coreTypes = ((policy.courseworkTypes && policy.courseworkTypes.length) ? policy.courseworkTypes : CourseworkEngine.types()).filter(item => item.active !== false);
  const max = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.courseworkMax === 'function')
    ? TermPerformance.courseworkMax(coreTypes) : 100;
  if (picked) {
    const model = courseworkStudentModel(picked);
    const total = Math.max(0, Math.round(Number(model.totals.total) || 0));
    return `<div class="page-head">
      <div><h1>أعمال السنة — ${Helpers.escapeHtml(picked.name)}</h1>
        <div class="sub">${total} من ${model.max} · ${Helpers.escapeHtml(Helpers.studyBatch(picked))} · البنود الستة من محرّك أعمال السنة</div></div>
      <div class="acts">${typeof UI !== 'undefined' ? UI.button({ label: 'رجوع لكل الدفعات', icon: '↩', size: 'lg', onClick: "State.activeTab['quick_eval_student']='';renderApp()" }) : ''}</div>
    </div>`;
  }
  return `<div class="page-head">
      <div><h1>أعمال السنة — ${Helpers.escapeHtml(servantScreenClassLabel())}</h1>
        <div class="sub">${typeof ArCount !== 'undefined' ? ArCount.label(scoped.length, 'student') : `${scoped.length} دارسًا`} · الجدول الأسبوعي للدفعة، واختيار دارس يفتح بنوده</div></div>
    </div>`;
}

function renderCourseworkStudentCard(student, canEdit, week) {
  const model = courseworkStudentModel(student);
  const total = Math.max(0, Math.round(Number(model.totals.total) || 0));
  const pct = value => (value === null || value === undefined || Number.isNaN(Number(value))) ? '—' : `${Number(value)}%`;
  const bar = value => `<div class="bar ${Number(value) >= 65 ? 'ok' : 'bad'}"><i style="width:${Math.max(0, Math.min(100, Number(value) || 0))}%"></i></div>`;
  const entryCells = (entry, type, lessonMode, lessonCount) => {
    const score = Math.round(Number(entry.score) || 0);
    if (!canEdit) return ['—', '—'];
    const recorded = (entry.lessons || []).map(item => item.lesson);
    const nextLesson = Array.from({ length: lessonCount }, (_, i) => i + 1).find(n => !recorded.includes(n)) || 1;
    const lessonSelect = lessonMode
      ? `<select class="coursework-lesson-select" data-student="${Helpers.escapeHtml(student.id)}" aria-label="الدرس">${Array.from({ length: lessonCount }, (_, i) => i + 1).map(n => `<option value="${n}" ${n === nextLesson ? 'selected' : ''}>الدرس ${n}</option>`).join('')}</select>`
      : '';
    return [
      `من ${entry.max}`,
      `<div class="row-acts">${lessonSelect}
        <input type="number" min="0" max="${entry.max}" step="0.5" class="coursework-score-input" data-student="${Helpers.escapeHtml(student.id)}" placeholder="${score || ''}" aria-label="درجة البند">
        <button class="btn btn-sm" onclick="saveCourseworkEvaluationForStudent('${Helpers.escapeHtml(student.id)}','${Helpers.escapeHtml(type)}',${week},this.closest('td').querySelector('.coursework-lesson-select')?.value || 1)">رصد</button>
      </div>`
    ];
  };
  const rows = model.core.map(item => {
    const lessonMode = CourseworkEngine.isLessonType(item.source);
    const lessonCount = lessonMode ? CourseworkEngine.lessonCount(item.source) : 1;
    const cells = entryCells(item.entry, item.source.key, lessonMode, lessonCount);
    return {
      cells: [
        `<div class="nm">${Helpers.escapeHtml(item.source.label)}</div>${lessonMode ? `<div class="footnote">${(item.entry.lessons || []).length} من ${lessonCount} دروس مسجَّلة</div>` : ''}`,
        `${bar(item.entry.percent)}<div class="footnote">${pct(item.entry.percent)}</div>`,
        `<strong>${Math.round(Number(item.entry.score) || 0)}</strong> <span class="footnote">${cells[0]}</span>`,
        cells[1]
      ]
    };
  });
  const bonusTotal = model.bonus.reduce((sum, item) => sum + (Number(item.entry.score) || 0), 0);
  const bonusMax = model.bonus.reduce((sum, item) => sum + (Number(item.entry.max) || 0), 0);
  const bonusPercent = bonusMax ? Math.round(bonusTotal / bonusMax * 100) : 0;
  const bonusCells = entryCells({ max: bonusMax, score: bonusTotal, lessons: [] }, model.bonus[0] ? model.bonus[0].source.key : '', false, 1);
  rows.push({
    cells: [
      `<div class="nm">بونص (${model.bonus.length} بنود)</div><div class="footnote">التسميع والتسبيحة والخدمة وغيرها</div>`,
      `${bar(bonusPercent)}<div class="footnote">${bonusMax ? `${bonusPercent}%` : '—'}</div>`,
      `<strong>${Math.round(bonusTotal)}</strong> <span class="footnote">${bonusCells[0]}</span>`,
      bonusCells[1]
    ]
  });
  return `
    <div class="card">
      ${UI.cardHead({
        title: `أعمال السنة — ${Helpers.escapeHtml(student.name)}`,
        note: `${Math.round(model.totals.core || 0)} + ${Math.round(model.totals.bonus || 0)}${model.totals.schedule ? ` + ${Math.round(model.totals.schedule)}` : ''}${model.totals.deductions ? ` − ${Math.round(model.totals.deductions)}` : ''} = ${total} من ${model.max}. المجموع يُقصّ عند ${model.max}، والحد لأهلية الخدمة من سياسة الترم.`
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({
        columns: [
          { label: 'البند', width: '240px' },
          { label: 'النسبة', width: '120px' },
          { label: 'الدرجة', width: '110px' },
          { label: 'الرصد', width: '280px' }
        ],
        rows,
        emptyText: 'لا توجد بنود'
      })}
    </div>
    <div class="card plain">
      ${UI.cardHead({ title: 'لماذا هذا المجموع', note: `البنود الأساسية ${model.max} درجة، والبونص فوقها، والمجموع يُقصّ عند ${model.max}. بونص المزامير يتبع تاريخ التسميع لا تاريخ الترم.` })}
    </div>
  `;
}

function renderQuickEvalTab(servant, students) {
  const tw = AppData.settings.totalWeeks || 15;
  const cw = State.activeTab['quick_eval_week'] || AttendanceEngine.currentWeek();
  const sub = State.activeTab['quick_eval_subject'] || AppData.subjects[0]?.value || 'ritual-theology';
  const subject = Helpers.getSubjects().find(s => s.value === sub);
  const canEdit = Helpers.canEditGrades(servant, sub);
  const evalSearch = String(State.activeTab['quick_eval_search'] || '').trim().toLocaleLowerCase('ar');
  const byClass = filterStudentsByClass(students);
  const filtered = evalSearch
    ? byClass.filter(s => RankingEngine.matches(s, evalSearch))
    : byClass;
  const weekEvals = AppData.evaluations.filter(e => e.week === cw && e.subject === sub);
  /* اختيار الدارس: الأول «كل الفصل» فيبقى الجدول الأسبوعي هو ما يفتح عليه الخادم،
     واختيار دارس يفتح بنوده الستة في نفس الشاشة. */
  const pickedId = String(State.activeTab['quick_eval_student'] || '');
  const picked = pickedId ? byClass.find(s => String(s.id) === pickedId) : null;
  const studentPicker = `
    <div class="toolbar">
      <div class="lbl">الدارس</div>
      <select class="week-picker" aria-label="الدارس" onchange="State.activeTab['quick_eval_student']=this.value;renderApp()">
        <option value="" ${picked ? '' : 'selected'}>كل الدفعات (${byClass.length} دارسًا)</option>
        ${byClass.map(s => `<option value="${Helpers.escapeHtml(s.id)}" ${picked && String(picked.id) === String(s.id) ? 'selected' : ''}>${Helpers.escapeHtml(s.name)} — ${Helpers.escapeHtml(Helpers.studyBatch(s))}</option>`).join('')}
      </select>
      <div class="spacer"></div>
      ${UI.chip({ label: `${byClass.length} دارسًا`, tone: 'navy' })}
    </div>`;
  if (picked) {
    return `
      ${renderClassFilterChips()}
      ${studentPicker}
      ${renderCourseworkStudentCard(picked, canEdit, cw)}
    `;
  }
  return `
    ${renderClassFilterChips()}
    ${studentPicker}
    <div class="card">
      <div class="flex-between mb-2">
        <div class="card-title">⚡ أعمال السنة — ${subject?.label || ''}</div>
        ${canEdit ? `<button class="btn btn-success btn-sm" onclick="saveQuickEvaluations('${sub}', ${cw})">💾 حفظ</button>` : ''}
      </div>
      <div class="gold-line"></div>
      <div class="filters-bar">
        <div class="filter-item">
          <label>المادة</label>
          <select onchange="State.activeTab['quick_eval_subject']=this.value;renderApp()">
            ${Helpers.getSubjects().map(s => `<option value="${s.value}" ${s.value === sub ? 'selected' : ''}>${s.icon} ${s.label}</option>`).join('')}
          </select>
        </div>
        <div class="filter-item">
          <label>الأسبوع</label>
          <select onchange="State.activeTab['quick_eval_week']=parseInt(this.value);renderApp()">
            ${Array.from({length: tw}, (_, i) => {
              const w = Helpers.getWeekWithDate(i + 1);
              return `<option value="${i + 1}" ${i + 1 === cw ? 'selected' : ''}>الأسبوع ${w.week} - ${w.date}</option>`;
            }).join('')}
          </select>
        </div>
        <div class="search-box filter-item">
          <label>بحث عن دارس</label>
          <input type="text" value="${Helpers.escapeHtml(evalSearch)}" placeholder="الاسم أو الكود أو الهاتف" id="quickEvalSearch" oninput="setTableSearch('quick_eval_search', this.value, 'quickEvalSearch')">
        </div>
      </div>
      ${!canEdit ? '<div class="info-msg">👁️ عرض فقط</div>' : ''}
      ${filtered.length === 0 ? '<div class="empty-state">لا يوجد طلاب</div>' : `
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>الدارس</th><th>الدفعة</th><th>الدرجة (1-10)</th></tr></thead>
            <tbody>
              ${filtered.map((s, i) => {
                const e = weekEvals.find(x => x.studentId === s.id);
                const score = e ? e.score : '';
                return `<tr>
                  <td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td><td>${Helpers.escapeHtml(s.classGroup)}</td>
                  <td><input type="number" min="1" max="10" class="quick-eval-input ${score ? 'filled' : ''}" data-student="${Helpers.escapeHtml(s.id)}" value="${score}" ${!canEdit ? 'disabled' : ''} onchange="this.classList.toggle('filled', !!this.value)"></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

/* ---------- الامتحانات: الجدول هو الشاشة، والرصد خطوة واحدة تحته ----------
   الجدول يُقرأ من جدول الامتحانات المعتمد (أو المسودة) لنفس الترم والكتاب،
   وعدد الأسئلة من إعداد المادة نفسه. المادة بلا موعد تظهر «—» ولا تُخفى،
   لأن رصد درجاتها يجب أن يبقى متاحًا. */
function examsTermId() {
  if (typeof AttendanceEngine !== 'undefined') {
    if (typeof AttendanceEngine.termFields === 'function') {
      const fields = AttendanceEngine.termFields() || {};
      if (fields.termId) return String(fields.termId);
    }
    if (typeof AttendanceEngine.currentTermKey === 'function') {
      const key = AttendanceEngine.currentTermKey();
      if (key) return String(key);
    }
  }
  return String((AppData.settings && AppData.settings.activeTermId) || '');
}

function examScheduleBySubject() {
  const map = new Map();
  if (typeof ExamSchedule === 'undefined' || typeof Helpers === 'undefined') return map;
  const termId = examsTermId();
  const books = typeof Helpers.getStudyBooks === 'function' ? Helpers.getStudyBooks() : [];
  books.forEach(book => {
    const version = (ExamSchedule.approvedFor && ExamSchedule.approvedFor(termId, book))
      || (ExamSchedule.draftFor && ExamSchedule.draftFor(termId, book))
      || null;
    if (!version) return;
    const days = typeof ExamSchedule.daysOf === 'function' ? ExamSchedule.daysOf(version) : [];
    days.forEach(day => {
      (day.sittings || []).forEach(sitting => {
        const key = String(sitting.subject || '');
        if (!key || map.has(key)) return;
        map.set(key, { date: String(day.date || ''), time: String(sitting.time || ''), status: version.status || 'draft', version: Number(version.version) || 0, book });
      });
    });
  });
  return map;
}

function examsScreenContext(students) {
  const scoped = filterStudentsByClass(students || []);
  const subjects = Helpers.getSubjects();
  const schedule = examScheduleBySubject();
  const termId = examsTermId();
  const rows = subjects.map(subject => {
    const slot = schedule.get(String(subject.value)) || null;
    const records = (AppData.exams || []).filter(record => String(record.subject || '') === String(subject.value)
      && (!record.termId || String(record.termId) === String(termId)));
    const recorded = scoped.filter(student => records.some(record => String(record.studentId) === String(student.id))).length;
    return { subject, slot, recorded, total: scoped.length, questions: Number(subject.examQuestions) || 30 };
  });
  const scheduled = rows.filter(row => row.slot).length;
  const done = rows.filter(row => row.total > 0 && row.recorded >= row.total).length;
  const started = rows.filter(row => row.recorded > 0 && row.recorded < row.total).length;
  return { scoped, rows, scheduled, done, started, published: rows.some(row => row.slot && row.slot.status === 'approved') };
}

function renderExamsHead(students) {
  const ctx = examsScreenContext(students);
  const mode = State.activeTab['exams_view'] === 'entry' ? 'entry' : 'schedule';
  const sub = Helpers.getSubjects().find(item => item.value === State.activeTab.exams_subject) || null;
  if (mode === 'entry' && sub) {
    return `<div class="page-head">
      <div><h1>الامتحانات — ${Helpers.escapeHtml(sub.label)} ${typeof termChipsHtml === 'function' ? termChipsHtml() : ''}</h1>
        <div class="sub">${ctx.scoped.length} دارسًا · درجة المادة من ١٠٠ · الحفظ لكل دارس</div></div>
    </div>`;
  }
  return `<div class="page-head">
      <div><h1>الامتحانات — ${Helpers.escapeHtml(servantScreenClassLabel())} ${typeof termChipsHtml === 'function' ? termChipsHtml() : ''}</h1>
        <div class="sub">${typeof ArCount !== 'undefined' ? ArCount.label(ctx.rows.length, 'subject') : `${ctx.rows.length} مواد`} · ${ctx.scheduled} مجدولة · ${ctx.done} رُصدت</div></div>
    </div>`;
}

function renderExamsTab(servant, students) {
  const subjects = Helpers.getSubjects();
  const sub = subjects.find(item => item.value === State.activeTab.exams_subject)?.value || subjects[0]?.value || '';
  const mode = State.activeTab['exams_view'] === 'entry' ? 'entry' : 'schedule';
  if (mode === 'entry' && sub) {
    const canEdit = canEnterExamScores(State.currentUser, sub);
    const label = subjects.find(item => item.value === sub);
    return `
      ${renderClassFilterChips()}
      ${renderExamScoresCard({
        subject: sub, students: filterStudentsByClass(students), canEnter: canEdit,
        canCorrect: canCorrectExamScores(State.currentUser), subjectKey: 'exams_subject', population: students,
        title: `رصد الدرجات — ${label ? label.label : sub}`,
        back: { label: 'رجوع للجدول', onClick: "State.activeTab['exams_view']='schedule';renderApp()" }
      })}
    `;
  }
  if (!subjects.length) return `${renderClassFilterChips()}<div class="empty-state">لا توجد مواد للكتاب المحدد</div>`;
  const ctx = examsScreenContext(students);
  const statusCell = row => {
    if (!row.total) return UI.chip({ label: 'لا دارسين', tone: 'navy' });
    if (row.recorded >= row.total) return UI.chip({ label: 'رُصدت', tone: 'ok' });
    if (row.recorded > 0) return UI.chip({ label: `جزئي ${row.recorded} من ${row.total}`, tone: 'warn' });
    return UI.chip({ label: 'لم تُرصد', tone: 'navy' });
  };
  const columns = [
    { label: 'المادة', width: '210px' },
    { label: 'الموعد', width: '150px' },
    { label: 'الأسئلة', width: '96px' },
    { label: 'الحالة', width: '130px' },
    { label: 'إجراء', width: '140px' }
  ];
  const rows = ctx.rows.map(row => ({
    cells: [
      `<div class="nm">${Helpers.escapeHtml(row.subject.label)}</div><div class="footnote">${Helpers.escapeHtml(row.subject.books && row.subject.books.length ? row.subject.books.join('، ') : 'كل الكتب')}</div>`,
      row.slot && row.slot.date
        ? `<div>${Helpers.escapeHtml(Helpers.formatDate(row.slot.date))}</div><div class="footnote">${row.slot.status === 'approved' ? 'جدول معتمد' : 'مسودة لم تُعتمد'}${row.slot.time ? ` · ${Helpers.escapeHtml(row.slot.time)}` : ''}</div>`
        : '<div>—</div><div class="footnote">لم يُجدوَل بعد</div>',
      `${row.questions} سؤالًا`,
      statusCell(row),
      UI.button({ label: 'رصد الدرجات', onClick: `State.activeTab['exams_subject']='${Helpers.escapeHtml(row.subject.value)}';State.activeTab['exams_view']='entry';renderApp()` })
    ]
  }));
  return `
    ${renderClassFilterChips()}
    <div class="card">
      ${UI.cardHead({
        title: `جدول امتحانات ${Helpers.escapeHtml(AppData.settings.currentTerm || 'الترم')}`,
        note: `${typeof ArCount !== 'undefined' ? ArCount.label(ctx.rows.length, 'subject') : `${ctx.rows.length} مواد`} · ${ctx.scheduled} لها موعد · ${ctx.done} رُصدت · ${ctx.started} رصد جزئي. كل مادة تُرصد في يومها، وتُحفظ درجة كل مادة على حدة.`
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({ columns, rows, emptyText: 'لا توجد مواد لهذا الكتاب' })}
    </div>
    <div class="card plain">
      ${UI.cardHead({ title: 'قبل أن ترصد', note: 'الموعد وعدد الأسئلة من جدول الامتحانات وإعداد المادة، لا من هذه الشاشة. المادة التي لا موعد لها تظهر «—» ويمكن رصدها.' })}
    </div>
  `;
}

function renderStudentsList(servant, students) {
  if ((State.studentsStatusFilter || 'students') === 'graduates') return renderGraduates(students);
  const filtered = filterStudentsByClass(students);
  return `
    ${renderClassFilterChips()}
    ${renderStudentsStatusFilter()}
    <div class="card">
      <div class="flex-between mb-2">
        <div class="card-title">👥 الدارسين (<span id="activeStudentsCount">${filtered.length}</span>)</div>
        <span class="badge badge-info">👁️ عرض فقط</span>
      </div>
      <div class="gold-line"></div>
      ${filtered.length === 0 ? '<div class="empty-state">لا يوجد طلاب</div>' : `
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>الاسم</th><th>الكود</th><th>الكتاب</th><th>الدفعة</th><th>الحالة</th><th>الهاتف</th><th>عرض</th></tr></thead>
            <tbody>
              ${filtered.map((s, i) => `
                <tr><td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td><td><code class="code-badge">${Helpers.escapeHtml(s.id)}</code></td>
                <td>${Helpers.escapeHtml(s.studyBook || s.class || s.stage || '—')}</td><td>${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}</td><td>${Helpers.studentStatusBadge(s.status)}</td><td>${Helpers.escapeHtml(s.phone1 || '—')}</td>
                <td>${UI.iconAction({ name: 'view', label: 'عرض ملف الطالب', onClick: `openStudentFile('${Helpers.escapeHtml(s.id)}')` })}</td></tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderVisitation(servant, students) {
  const cw = AttendanceEngine.currentWeek();
  /* البحث يضيّق القائمة المعروضة ولا يوسّعها: نفس نطاق التبويب (الكتاب والدفعة) ثم ترشيح بالاسم أو الكود. */
  const scoped = filterStudentsByClass(students);
  const noteSearch = String(State.activeTab['servant_note_search'] || '').trim();
  const filtered = noteSearch ? scoped.filter(s => RankingEngine.matches(s, noteSearch)) : scoped;
  const canAdd = Helpers.canAddVisitationNotes(servant);
  const notes = AppData.visitationNotes.filter(n => n.week === cw);
  return `
    ${renderClassFilterChips()}
    <div class="card">
      <div class="card-title">🙏 النوتة الروحية - الأسبوع ${cw} (${Helpers.getWeekDate(cw)}) — ${filtered.length}${noteSearch ? ` من ${scoped.length}` : ''}</div>
      <div class="gold-line"></div>
      <div class="filters-bar">
        <div class="search-box filter-item">
          <label>بحث</label>
          <input type="text" value="${Helpers.escapeHtml(noteSearch)}" placeholder="الاسم / الكود..." id="servantNoteSearch" oninput="setTableSearch('servant_note_search', this.value, 'servantNoteSearch')">
        </div>
        <button class="btn btn-outline btn-sm" onclick="State.activeTab['servant_note_search']='';renderApp()">✖ مسح</button>
      </div>
      ${filtered.length === 0 ? `<div class="empty-state">${noteSearch ? 'لا يوجد دارس يطابق هذا البحث' : 'لا يوجد طلاب'}</div>` : `
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>الدارس</th><th>الدفعة</th><th>ملاحظات</th></tr></thead>
            <tbody>
              ${filtered.map((s, i) => {
                const studentNotes = notes.filter(n => n.studentId === s.id);
                const safeName = Helpers.escapeHtml(String(s.name || '').replace(/['"\\]/g, ''));
                return `<tr>
                  <td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td><td>${Helpers.escapeHtml(s.classGroup)}</td>
                  <td><button class="btn btn-sm ${studentNotes.length > 0 ? 'btn-info' : 'btn-outline'}"
                    onclick="openNotesModal('${Helpers.escapeHtml(s.id)}', '${safeName}', ${cw})">
                    📔 ${studentNotes.length > 0 ? `عرض (${studentNotes.length})` : (canAdd ? 'إضافة' : 'عرض')}
                  </button></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

/* ============================================================
   شاشتان أُعيد بناؤهما على V4.0: النوتة الشهرية وأداء الترم
   العرض فقط: كل رقم من محركه، ولا حساب جديد هنا.
   ============================================================ */
function servantScreenClassLabel() {
  const filter = State.activeTab['admin_class_filter'];
  if (filter && filter !== 'all') return filter;
  const classes = Helpers.getServantClassGroups((State.currentUser && State.currentUser.data) || {});
  return classes.length ? classes.join(' و') : 'كل الدفعات';
}

/* أشهر الترم نفسه: نفس مصدر شاشة الأداء، فلا يخترع هذا الشاشة تقويمًا آخر. */
function servantNoteMonths() {
  const months = (typeof TermPerformance !== 'undefined' && TermPerformance.spiritualMonths)
    ? TermPerformance.spiritualMonths(TermPerformance.period(TermPerformance.currentTermId()))
    : [];
  const today = new Date();
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  return months.length ? months : [current];
}

function servantNoteMonth() {
  const months = servantNoteMonths();
  const stored = State.activeTab['servant_notes_month'];
  if (stored && months.includes(stored)) return stored;
  const today = new Date();
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  return months.includes(current) ? current : months[months.length - 1];
}

function servantMonthLabel(month) {
  const [year, mon] = String(month || '').split('-').map(Number);
  if (!year || !mon) return String(month || '—');
  return new Date(year, mon - 1, 1).toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });
}

function servantNotePolicy() {
  if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.spiritualPolicy === 'function') return SystemConfig.spiritualPolicy();
  return {};
}

/* شهر واحد لدارس واحد: الأيام والبنود الستة والحكم، من محرك النوتة وحده. */
function servantNoteModel(student, month, policy, dailyNotes) {
  const monthNotes = dailyNotes.filter(note => String(note.studentId) === String(student.id)
    && String(note.noteDate || '').startsWith(month));
  const days = new Set(monthNotes.map(note => note.noteDate)).size;
  const stats = TermPerformance.monthlyItemStats(monthNotes, policy, month);
  const entry = key => stats.stats.find(item => item.key === key) || { key, done: 0, required: 0, percent: 0, passed: false, short: key };
  const confession = entry('confession');
  const communion = entry('communion');
  const dailyOk = stats.stats.filter(item => item.kind === 'daily').every(item => item.passed);
  const eligible = days > 0 && dailyOk
    && confession.done >= confession.required
    && communion.done >= communion.required;
  return { days, stats, eligible, missing: stats.stats.filter(item => !item.passed) };
}

function servantNotesContext(students) {
  const scoped = filterStudentsByClass(students || []);
  const month = servantNoteMonth();
  const policy = servantNotePolicy();
  const dailyNotes = (AppData.visitationNotes || []).filter(note => note && note.type === 'spiritualDaily' && !note.archived);
  const computed = scoped.map(student => ({ student, ...servantNoteModel(student, month, policy, dailyNotes) }));
  const eligibleCount = computed.filter(row => row.eligible).length;
  const monthOpen = TermPerformance.monthEntryOpen(month, { policy });
  let deadline = null;
  try { deadline = TermPerformance.noteDeadline(month, { policy }).deadline; } catch (_) { deadline = null; }
  return { scoped, month, months: servantNoteMonths(), computed, eligibleCount, monthOpen, deadline };
}

function renderServantNotesHead(students) {
  const ctx = servantNotesContext(students);
  const deadlineText = ctx.deadline ? Helpers.formatDate(ctx.deadline) : '—';
  return `<div class="page-head">
      <div><h1>النوتة الروحية — ${Helpers.escapeHtml(servantScreenClassLabel())} · ${Helpers.escapeHtml(servantMonthLabel(ctx.month))} ${typeof termChipsHtml === 'function' ? termChipsHtml() : ''}</h1>
        <div class="sub">${ctx.scoped.length} دارسًا في شاشة واحدة · 6 بنود لكل دارس · الشهر يُقفل ${Helpers.escapeHtml(deadlineText)}</div></div>
      <div class="acts">
        ${typeof UI !== 'undefined' ? UI.button({ label: 'طباعة الكشف', icon: '🖨️', size: 'lg', onClick: 'printMonthlySpiritualNoteReport()' }) : ''}
      </div>
    </div>`;
}

function renderServantNotes(s, students) {
  const ctx = servantNotesContext(students);
  const search = String(State.activeTab['servant_note_search'] || '').trim();
  const shown = search ? ctx.computed.filter(row => RankingEngine.matches(row.student, search)) : ctx.computed;
  const week = AttendanceEngine.currentWeek();
  const items = ['gospel', 'morningPrayer', 'eveningPrayer', 'nightPrayer', 'communion', 'confession'];
  const itemLabels = { gospel: 'الإنجيل', morningPrayer: 'باكر', eveningPrayer: 'الغروب', nightPrayer: 'النوم', communion: 'التناول', confession: 'الاعتراف' };
  const itemCell = (row, key) => {
    const entry = row.stats.stats.find(item => item.key === key) || { done: 0, required: 0, percent: 0, passed: false };
    const width = Math.max(0, Math.min(100, Number(entry.percent) || 0));
    return `<div class="bar ${entry.passed ? 'ok' : 'bad'}"><i style="width:${width}%"></i></div>
      <div class="footnote">${entry.done} من ${entry.required}</div>`;
  };
  const stateCell = row => (ctx.monthOpen
    ? UI.chip({ label: 'جارٍ', tone: 'navy', title: 'الشهر لم يُغلق بعد' })
    : (row.eligible ? UI.chip({ label: 'مؤهل', tone: 'ok' }) : UI.chip({ label: 'ناقص', tone: 'warn' })));
  const columns = [
    { label: 'الدارس', width: '150px' },
    ...items.map(key => ({ label: itemLabels[key], width: '86px' })),
    { label: 'حالة الشهر', width: '96px' },
    { label: 'ما ينقص', width: '116px' },
    { label: 'إجراء', width: '150px' }
  ];
  const rows = shown.map(row => {
    const student = row.student;
    const safeName = Helpers.escapeHtml(String(student.name || '').replace(/['"\\]/g, ''));
    return {
      cells: [
        `<div class="nm">${Helpers.escapeHtml(student.name)}</div><div class="footnote">${Helpers.escapeHtml(student.id)}</div>`,
        ...items.map(key => itemCell(row, key)),
        stateCell(row),
        row.missing.length ? Helpers.escapeHtml(row.missing.map(item => item.short).join('، ')) : '—',
        `<div class="row-acts">${UI.button({ label: 'تسجيل', onClick: `openSpiritualNoteModal('${student.id}')` })}
          ${UI.button({ label: 'ملاحظة', onClick: `openNotesModal('${student.id}', '${safeName}', ${week})` })}</div>`
      ]
    };
  });
  const missingCount = ctx.scoped.length - ctx.eligibleCount;
  return `
    <div class="toolbar">
      <div class="lbl">الشهر</div>
      <select class="week-picker" aria-label="الشهر" onchange="State.activeTab['servant_notes_month']=this.value;renderApp()">
        ${ctx.months.map(month => `<option value="${month}" ${month === ctx.month ? 'selected' : ''}>${Helpers.escapeHtml(servantMonthLabel(month))}</option>`).join('')}
      </select>
      <div class="spacer"></div>
      ${UI.searchField({ id: 'servantNoteSearch', value: search, oninput: "setTableSearch('servant_note_search', this.value, 'servantNoteSearch')" })}
      ${UI.chip({ label: `${ctx.scoped.length} دارسًا`, tone: 'navy' })}${UI.chip({ label: `${ctx.eligibleCount} مؤهل`, tone: 'ok' })}${UI.chip({ label: `${missingCount} ناقص`, tone: 'warn' })}
    </div>
    <div class="card">
      ${UI.cardHead({
        title: `${Helpers.escapeHtml(servantScreenClassLabel())} — ${ctx.scoped.length} دارسًا في نطاقك`,
        note: `البنود الستة تُقاس من سجلات الشهر نفسه، والحكم على الشهر من محرك النوتة. ${ctx.monthOpen ? 'الشهر ما زال مفتوحًا فلا حكم عليه بعد.' : 'الشهر أُغلق، والحكم نهائي من السجلات.'}`
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({ columns, rows, emptyText: search ? 'لا يوجد دارس يطابق هذا البحث' : 'لا يوجد دارسون في نطاقك' })}
      ${UI.pager({ total: shown.length, note: search ? `من ${ctx.scoped.length}` : '' })}
    </div>
    <div class="card plain">
      ${UI.cardHead({ title: 'قبل أن تُرسل الشهر', note: 'الإرسال للاعتماد يتم لكل دارس من سطره، بعد استكمال بنوده.' })}
      <div class="gold-line"></div>
      <div class="grid3">
        <div>${UI.chip({ label: `${ctx.eligibleCount} مؤهلون`, tone: 'ok' })}<div class="footnote">استكملوا بنود الشهر كلها.</div></div>
        <div>${UI.chip({ label: `${missingCount} ناقص`, tone: 'warn' })}<div class="footnote">${missingCount ? 'ناقص بند واحد على الأقل في الشهر.' : 'لا أحد ناقص هذا الشهر.'}</div></div>
        <div>${UI.chip({ label: ctx.deadline ? Helpers.formatDate(ctx.deadline) : '—', tone: 'navy' })}<div class="footnote">آخر يوم لتسجيل الشهر.</div></div>
      </div>
    </div>`;
}

/* صف تبويبات واحد للخادم: التبويبات والتبويبات الفرعية في شريط واحد منظّم. */
/* الشرايط أُزيلت من داخل الشاشة: التنقل من القائمة الشجرية وحدها، وكل مدخل فيها
   يفتح نفس المحتوى الذي كانت الشريطة تفتحه. تُبقى الدالة فارغة حتى لا يُكسر نداؤها. */
function renderServantScreenTabs(groupDef, tabs, activeTabKey, subTabs, activeSubKey) {
  return '';
}

function renderServantScreenTabsLegacy(groupDef, tabs, activeTabKey, subTabs, activeSubKey) {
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

/* الرئيسية الجديدة للخادم: «اللي عليك النهاردة» بنفس مكوّنات الشاشات. */
/* أيقونات الشاشة: SVG لا إيموجي. المربعات الفارغة على جهاز بلا خط إيموجي عيب ظاهر. */
function servantIcon(name) {
  const paths = {
    attendance: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="m9 15 2 2 4-4"/>',
    warning: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2V5Z"/><path d="M8 3v18"/>',
    review: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M17 11a3 3 0 1 0 0-6"/><path d="M21 20c0-2.6-1.6-4.8-4-5.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  const body = paths[name] || paths.book;
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* الشريط الكحلي العلوي: ترحيب باسم الخادم وكتابه وتاريخ اليوم وبداية الخدمة.
   يُرسم في كل شاشات الخادم، فاسمه وكتابه أمامه دائمًا. */
function servantHero(s) {
  const books = servantBooks(s);
  const bookTitle = books.length ? books.join(' و') : (Helpers.getServantClassGroups(s).join(' و') || 'دفعتك');
  /* اليوم والتاريخ انتقلا إلى الشريط الكحلي العلوي، فلا يتكرران هنا. */
  const startTime = (AppData.settings?.serviceInfo?.serviceTime || AppData.settings?.serviceTime || '18:00');
  return `<section class="servant-hero">
    <div class="servant-hero-main">
      <h1>كتابك: ${Helpers.escapeHtml(bookTitle)}</h1>
      <p>كل ما يخص كتابك في شاشة واحدة.</p>
    </div>
    <div class="servant-hero-pill"><span aria-hidden="true">${servantIcon('clock')}</span> بداية اليوم ${Helpers.escapeHtml(String(startTime))}</div>
  </section>`;
}

function renderServantHomeScreen(s, students, metrics) {
  /* الشاشة الرئيسية للخادم من الموك-أب المعتمد: كتاب أو كتابان، وعدّاد لكل كتاب.
     لا «فصول» هنا: النظام يعمل بدفعة وكتاب، والخادم مسؤول عن كتابه أو كتابيه. */
  const books = servantBooks(s);
  const scope = Array.isArray(metrics.scope) ? metrics.scope : [];
  const bookOf = student => String(student.studyBook || student.book || student.classGroup || '');
  const columns = books.length ? books : [''];
  const inColumn = book => (book ? scope.filter(student => bookOf(student) === book) : scope);
  const todayLabel = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const monthLabel = new Date().toLocaleDateString('ar-EG-u-nu-latn', { month: 'long' });
  const startTime = (AppData.settings?.serviceInfo?.serviceTime || AppData.settings?.serviceTime || '18:00');
  const bookTitle = books.length ? books.join(' و') : (Helpers.getServantClassGroups(s).join(' و') || 'دفعتك');

  const toStudents = sub => `State.setDashTab('students_group_active_students_sub','${sub}');State.setTab('students_group')`;
  const attendance = AppData.attendance || [];
  const dailyNotes = (AppData.visitationNotes || []).filter(note => note && note.type === 'spiritualDaily');
  const monthlyNotes = (AppData.visitationNotes || []).filter(note => note && note.type === 'spiritualMonthlyNotes');
  const currentTerm = typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '';
  /* ترم كل كتاب على حدة: مع ترمين متوازيين عدّادات الكتاب الرابع تُقرأ من ترمه هو */
  const termOf = book => (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.screenTermKey === 'function')
    ? AttendanceEngine.screenTermKey(book) : currentTerm;
  const week = Number(metrics.week) || 1;
  const maxAbsence = Number(AppData.settings?.successPolicy?.maxAbsencePercent) || 0;
  const monthKey = new Date().toISOString().slice(0, 7);

  const missingAttendance = book => inColumn(book).filter(student => !attendance.some(record =>
    String(record.studentId) === String(student.id) && Number(record.week) === week
    && (!record.termId || String(record.termId) === String(termOf(book))))).length;
  const overAbsence = book => inColumn(book).filter(student => {
    const rows = attendance.filter(record => String(record.studentId) === String(student.id)
      && (!record.termId || String(record.termId) === String(termOf(book))));
    const absent = rows.filter(record => ['absent', 'غياب', 'غائب'].includes(String(record.status || ''))).length;
    const held = rows.length;
    return absent >= 4 || (held > 0 && maxAbsence > 0 && (absent * 100 / held) > (100 - maxAbsence));
  }).length;
  const lateMonthly = book => inColumn(book).filter(student => !monthlyNotes.some(note =>
    String(note.studentId) === String(student.id)
    && (!note.termId || String(note.termId) === String(termOf(book)))
    && String(note.noteDate || note.month || '').startsWith(monthKey))).length;
  const notesToReview = book => inColumn(book).filter(student => dailyNotes.some(note =>
    String(note.studentId) === String(student.id)
    && (!note.termId || String(note.termId) === String(termOf(book)))
    && !['approved', 'معتمد'].includes(String(note.reviewStatus || '')))).length;
  const averageAttendance = book => {
    const list = inColumn(book);
    const percents = list.map(student => {
      const rows = attendance.filter(record => String(record.studentId) === String(student.id)
        && (!record.termId || String(record.termId) === String(termOf(book))));
      if (!rows.length) return null;
      const present = rows.filter(record => ['present', 'late', 'حاضر', 'متأخر'].includes(String(record.status || ''))).length;
      return present * 100 / rows.length;
    }).filter(value => value !== null);
    return percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : 0;
  };

  const totals = columns.map(book => ({
    book,
    attendance: missingAttendance(book),
    absence: overAbsence(book),
    monthly: lateMonthly(book),
    review: notesToReview(book),
    count: inColumn(book).length,
    average: averageAttendance(book)
  }));
  const sum = key => totals.reduce((total, item) => total + item[key], 0);

  const counter = (value, unit) => `<div class="servant-task-count"><strong>${value}</strong><span>${unit}</span></div>`;
  const countsFor = (key, unit) => (totals.length > 1
    ? `<div class="servant-task-cols">${totals.map(item => `<div class="servant-task-col"><span class="servant-task-col-label">${Helpers.escapeHtml(shortBook(item.book))}</span>${counter(item[key], unit)}</div>`).join('')}</div>`
    : counter(totals[0] ? totals[0][key] : 0, unit));
  const button = (label, onClick, primary = false) => `<button type="button" class="btn ${primary ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="${onClick}">${label} <span aria-hidden="true">‹</span></button>`;
  /* صف واحد مرتّب: الوصف على اليمين، والعدّاد جنبه، والزر في الطرف الآخر.
     كان الزر أولًا فيسبق الوصف ويبعثر الصف. */
  const row = (icon, title, detail, counts, action) => `
    <div class="servant-task-row">
      <div class="servant-task-text">
        <div class="servant-task-title"><span class="servant-task-ico">${icon}</span>${title}</div>
        <div class="servant-task-detail">${detail}</div>
      </div>
      <div class="servant-task-counts">${counts}</div>
      <div class="servant-task-action">${action}</div>
    </div>`;

  const tasks = [
    sum('attendance') > 0 && row(servantIcon('attendance'), 'تسجيل الحضور',
      `السبت اللي فات فاته ${sum('attendance')} من ${scope.length} دارس ما اتسجلوش.`,
      countsFor('attendance', 'من لم يسجل'), button('تسجيل الحضور', toStudents('attendance'), true)),
    sum('absence') > 0 && row(servantIcon('warning'), 'تعدّوا حد الغياب',
      `${sum('absence')} دارسين عدّوا الحد — ٤ غيابات متتالية أو أكثر.`,
      countsFor('absence', 'دارس'), button('راجع الحالات', toStudents('attendance'))),
    sum('monthly') > 0 && row(servantIcon('book'), `نوتة ${monthLabel}`,
      `${sum('monthly')} دارسين لسه ما سلّموش النوتة الشهرية.`,
      countsFor('monthly', 'متأخر'), button('تابع المتأخرين', toStudents('spiritual'))),
    sum('review') > 0 && row(servantIcon('review'), 'مراجعة النوتة',
      `${sum('review')} نوتات مستنية مراجعتك قبل الاعتماد.`,
      countsFor('review', 'نوتة'), button('ابدأ المراجعة', toStudents('spiritual'))),
    ...totals.map(item => row(servantIcon('people'), item.book || bookTitle,
      `متوسط الحضور ${item.average}٪`,
      counter(item.count, 'دارس'), button('اعرض الكتاب', toStudents('students_data'))))
  ].filter(Boolean);

  const emptyCard = `<div class="card servant-empty">
    <div class="servant-empty-check">✓</div>
    <h3>مفيش حاجة مستنيك النهاردة</h3>
    <p class="text-muted">تسجيل الحضور ونوتة ${monthLabel} ومراجعات النوتة كلها متسجلة.</p>
    <p class="text-muted">أول ما يظهر شغل جديد هتلاقيه هنا.</p>
    <div class="gold-line"></div>
    <p class="text-muted">${books.length ? `كتابك: ${Helpers.escapeHtml(bookTitle)} · ${scope.length} دارسًا · متوسط الحضور ${totals[0] ? totals[0].average : 0}٪` : `${scope.length} دارسًا`}</p>
  </div>`;

  /* الشريط الكحلي يُرسم في كل الشاشات، لا في الرئيسية وحدها. */

  return `<style>
    .servant-hero{background:var(--white);color:var(--navy);border-radius:16px;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:14px;border-right:4px solid var(--gold);box-shadow:var(--shadow)}
    .servant-hero h1{margin:0;font-size:1.05rem}
    .servant-hero p{margin:2px 0 0;color:#6b6b6b;font-size:.88rem}
    .servant-hero-pill{background:rgba(212,175,55,.12);border:1px solid rgba(212,175,55,.45);border-radius:999px;padding:7px 13px;font-size:.83rem;white-space:nowrap;color:var(--navy)}
    .servant-task-row{display:flex;align-items:center;gap:16px;padding:14px 4px;border-bottom:1px solid rgba(0,0,0,.06)}
    .servant-task-row:last-child{border-bottom:0}
    .servant-task-text{flex:0 1 auto;text-align:right;min-width:0}
    .servant-task-counts{flex:0 0 auto;min-width:72px;text-align:center;border-inline-start:1px solid rgba(0,0,0,.06);padding-inline-start:14px}
    .servant-task-action{flex:0 0 auto;margin-inline-start:auto}
    .servant-task-title{font-weight:700;font-size:1rem;display:flex;gap:8px;align-items:center}
    .servant-task-detail{color:#6b6b6b;font-size:.85rem;margin-top:3px}
    .servant-task-ico{width:34px;height:34px;border-radius:10px;background:rgba(212,175,55,.14);display:inline-flex;align-items:center;justify-content:center}
    .servant-task-count strong{display:block;font-size:1.15rem}
    .servant-task-count span{font-size:.72rem;color:#8a8a8a}
    .servant-task-cols{display:flex;gap:14px;justify-content:center}
    .servant-task-col-label{display:block;font-size:.7rem;color:#8a8a8a;margin-bottom:2px}
    .servant-empty{text-align:center;padding:34px 20px}
    .servant-empty-check{width:64px;height:64px;border-radius:50%;border:2px solid var(--gold);color:var(--gold);display:flex;align-items:center;justify-content:center;font-size:1.6rem;margin:0 auto 14px}
    .servant-empty h3{margin:0 0 8px}
    @media (max-width:720px){
      .servant-task-row{flex-wrap:wrap;gap:10px}
      .servant-task-counts{border-inline-start:0;padding-inline-start:0;text-align:right;min-width:0}
      .servant-task-action{margin-inline-start:0;width:100%}
      .servant-task-action .btn{width:100%}
    }
  </style>
  ${servantHero(s)}
  <div class="card">
    <div class="card-head"><div><h2 class="card-title">اللي مستنيك النهاردة</h2><p class="text-muted" style="margin:4px 0 0">${totals.length > 1 ? 'كل إجراء بضغطة واحدة · الكتابان معًا' : 'كل إجراء بضغطة واحدة'}</p></div></div>
    <div class="gold-line"></div>
    ${tasks.join('')}
  </div>
  ${tasks.length ? '' : emptyCard}`;
}

/* كتب الخادم: من نطاقه إن كانت الكتب، وإلا من سجله. كتاب واحد ⇒ عمود واحد، كتابان ⇒ عمودان. */
function servantBooks(s) {
  const known = typeof SystemConfig !== 'undefined' && typeof SystemConfig.books === 'function' ? SystemConfig.books() : [];
  const scope = Helpers.getServantClassGroups(s).map(String);
  const fromScope = scope.filter(value => known.includes(value));
  if (fromScope.length) return fromScope.slice(0, 2);
  const own = [s?.studyBook, s?.book, ...(Array.isArray(s?.books) ? s.books : [])].filter(Boolean).map(String);
  return [...new Set(own)].filter(value => !known.length || known.includes(value)).slice(0, 2);
}

function shortBook(book) {
  return String(book || '').replace(/^الكتاب\s+/, '').trim();
}
