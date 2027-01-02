/* ============================================================
   APP SHELL & SHARED UI COMPONENTS (Phase 1)
   ============================================================ */
const AppShell = (() => {
  const TAB_STORAGE_PREFIX = 'khodam_last_tab_v2_';

  /* أيقونات الشِل العلوي: خطوط واحدة، نفس رسم الشاشات المرسومة لـ V4.0. */
  const SHELL_ICONS = {
    search: '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    bell: '<svg class="ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2H4.5z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>'
  };

  function getRoleMeta(user) {
    if (!user) return { key: 'guest', label: 'زائر', icon: '👤', badgeClass: 'badge-info' };
    if (user.type === 'student') {
      return { key: 'student', label: 'دارس', icon: '👨‍🎓', badgeClass: 'badge-info' };
    }
    if (user.type === 'servant') {
      return { key: 'servant', label: 'خادم إعداد خدام', icon: '👨‍🏫', badgeClass: 'badge-success' };
    }
    const data = user.data || {};
    if (typeof Helpers !== 'undefined') {
      /* الدور يُقرأ من سجل الحساب نفسه: الأمين المساعد لا يُسمّى أمين خدمة
         ولو كان اسم الشاشة واحداً. */
      if (typeof Helpers.getRoleDisplay === 'function') {
        const display = Helpers.getRoleDisplay(data);
        if (display) return { key: display.key, label: display.label, icon: display.icon, badgeClass: display.key === 'service_manager' ? 'badge-gold' : display.key === 'priest' ? 'badge-wine' : display.key === 'developer' ? 'badge-warning' : 'badge-info' };
      }
      if (Helpers.isDeveloper(user)) return { key: 'developer', label: 'مطور النظام', icon: '🛠️', badgeClass: 'badge-warning' };
      if (Helpers.isFatherPriest(data)) return { key: 'priest', label: 'الأب الكاهن', icon: '⛪', badgeClass: 'badge-wine' };
      if (Helpers.isServiceManager(data)) return { key: 'service_manager', label: 'أمين خدمة إعداد خدام', icon: '👨‍💼', badgeClass: 'badge-gold' };
      if (user.role === 'assistant_service_manager' || data.role === 'assistant_service_manager') {
        return { key: 'assistant_service_manager', label: 'أمين مساعد خدمة إعداد خدام', icon: '🤝', badgeClass: 'badge-info' };
      }
    }
    return { key: user.role || 'admin', label: 'إدارة النظام', icon: '⚙️', badgeClass: 'badge-info' };
  }

  function getUserUid(user) {
    return user?.data?.uid || user?.uid || user?.data?.id || '';
  }

  function saveTabPreference(user, page, tabKey) {
    try {
      const uid = getUserUid(user);
      if (!uid || !page || !tabKey || typeof localStorage === 'undefined') return;
      localStorage.setItem(`${TAB_STORAGE_PREFIX}${uid}_${page}`, String(tabKey));
    } catch (_) {}
  }

  function loadTabPreference(user, page) {
    try {
      const uid = getUserUid(user);
      if (!uid || !page || typeof localStorage === 'undefined') return null;
      return localStorage.getItem(`${TAB_STORAGE_PREFIX}${uid}_${page}`) || null;
    } catch (_) {
      return null;
    }
  }

  function canAccessTab(user, tabKey) {
    if (!user || !tabKey) return false;
    if (user.type === 'student') {
      /* «account» صفحة «الحساب والإعدادات» الموحدة، ولها شاشتها في لوحة الدارس.
         بدونها كان التبويب يُحذف فور اختياره فيرجع الدارس إلى الرئيسية بلا شيء. */
      /* «tasks» لها شاشتها في لوحة الدارس: بدونها كان الزر «افتح المهام» يُحذف فورًا */
      return ['home', 'overview', 'profile', 'academicFile', 'attendance', 'coursework', 'grades', 'spiritualNote', 'exams', 'performance', 'academicRecord', 'tasks', 'account', 'help'].includes(tabKey);
    }
    if (user.type === 'servant') {
      if (typeof buildServantNav === 'function') {
        const nav = buildServantNav(user.data);
        if (nav.some(g => g.key === tabKey)) return true;
        if (typeof SERVANT_LEGACY_TABS !== 'undefined' && SERVANT_LEGACY_TABS[tabKey]) {
          const [group] = SERVANT_LEGACY_TABS[tabKey];
          return nav.some(g => g.key === group);
        }
      }
      return false;
    }
    if (user.type === 'admin') {
      const uData = user.data || {};
      const isDev = typeof Helpers !== 'undefined' && Helpers.isDeveloper(user);
      if (tabKey === 'developer_panel') return isDev;
      if (typeof Helpers !== 'undefined' && (Helpers.isFatherPriest(uData) || Helpers.isServiceManager(uData) || ['dev', 'developer', 'admin'].includes(user.role))) {
        return true;
      }
      /* القائمة هي المرجع: أي بند يظهر في السايدبار يجب أن يكون مقبولًا هنا، وإلا
         حُذف التبويب فور اختياره فبدا الزر ميتًا (كان يحدث لصفحة الحساب عند
         الأمين المساعد). القائمة تُبنى من الصلاحيات، فمن يقبلها يقبل ما فيها. */
      const roleNav = (typeof Helpers !== 'undefined' && Helpers.isFatherPriest(uData) && typeof PRIEST_NAV !== 'undefined')
        ? PRIEST_NAV
        : (typeof serviceManagerVisibleNav === 'function' && (user.role === 'assistant_service_manager' || uData?.role === 'assistant_service_manager'))
          ? serviceManagerVisibleNav(uData)
          : null;
      if (roleNav && roleNav.some(g => g.key === tabKey)) return true;
      if (tabKey === 'system') return Helpers.canManageSystem(uData);
      if (tabKey === 'reports') return Helpers.canPrintReports(uData);
      if (tabKey === 'servants_group') return Helpers.canManageServants(uData) || Helpers.canManageRoleAssignments(uData) || Helpers.canRecordServantAttendance(uData);
      if (tabKey === 'sessions') return Helpers.hasMatrixPermission(uData, 'system', 'viewAuditLog') || Helpers.hasMatrixPermission(uData, 'audit', 'viewAuditLog');
      return ['students_group', 'approvals', 'approvals_tasks', 'announcements', 'tasks', 'cases', 'delegations', 'overview', 'priest_overview', 'manager_overview', 're_enrollment', 'cases_tasks', 'communications', 'delegations_audit', 'exceptions', 'performance_oversight', 'decisions_log', 'help'].includes(tabKey);
    }
    return false;
  }

  function renderPageHeader({ title, subtitle = '', badgeHtml = '', actionsHtml = '' }) {
    const crumbs = typeof navBreadcrumbHtml === 'function' ? navBreadcrumbHtml() : '';
    return `
      <section class="page-header">
        ${crumbs}
        <div class="page-header-main">
          <div class="page-header-title-row">
            <h2>${title}</h2>
            ${badgeHtml ? `<div class="page-header-badges">${badgeHtml}</div>` : ''}
          </div>
          ${subtitle ? `<p class="page-header-subtitle">${Helpers.escapeHtml(subtitle)}</p>` : ''}
        </div>
        ${actionsHtml ? `<div class="page-header-actions">${actionsHtml}</div>` : ''}
      </section>
    `;
  }

  function renderQuickActions(actions = []) {
    const visible = (Array.isArray(actions) ? actions : []).filter(a => a && !a.hidden);
    if (!visible.length) return '';
    return `
      <div class="quick-actions-bar" role="region" aria-label="إجراءات سريعة">
        <span class="quick-actions-label">⚡ إجراءات سريعة:</span>
        <div class="quick-actions-list">
          ${visible.map(a => `
            <button type="button" class="btn btn-sm ${a.variant || 'btn-outline'}" onclick="${a.onClick}">
              ${a.icon ? `<span>${a.icon}</span>` : ''}
              <span>${Helpers.escapeHtml(a.label)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderEmptyState({ icon = '📭', title = 'لا توجد بيانات', message = 'لم يتم العثور على سجلات مطابقة حالياً.', actionHtml = '' }) {
    return `
      <div class="empty-state-box">
        <div class="state-box-icon">${icon}</div>
        <h4>${Helpers.escapeHtml(title)}</h4>
        <p>${Helpers.escapeHtml(message)}</p>
        ${actionHtml ? `<div class="state-box-actions">${actionHtml}</div>` : ''}
      </div>
    `;
  }

  function renderLoadingState(message = 'جارٍ تحميل البيانات...') {
    return `
      <div class="loading-state-box" role="status" aria-live="polite">
        <div class="spinner"></div>
        <p>${Helpers.escapeHtml(message)}</p>
      </div>
    `;
  }

  /* صندوق الخطأ يواجه إنسانًا: جملة عربية يفهمها، والنص التقني للـconsole
     ولا يظهر على الشاشة إلا لمن يصلحه. لا يُطبع اسم دالة ولا تعبير برمجي هنا. */
  function renderErrorState({ title = 'تعذّر تحميل البيانات', message = 'حدث خطأ غير متوقع أثناء جلب البيانات.', retryExpr = 'renderApp()', detail = '' }) {
    if (detail) console.error(`${title}: ${detail}`);
    let showDetail = false;
    if (detail) {
      try {
        showDetail = typeof Helpers !== 'undefined' && typeof Helpers.isDeveloper === 'function'
          && typeof State !== 'undefined' && Helpers.isDeveloper(State.currentUser);
      } catch (_) { showDetail = false; }
    }
    return `
      <div class="error-state-box" role="alert">
        <div class="state-box-icon">⚠️</div>
        <h4>${Helpers.escapeHtml(title)}</h4>
        <p>${Helpers.escapeHtml(message)}</p>
        ${showDetail ? `<pre class="error-state-detail">${Helpers.escapeHtml(detail)}</pre>` : ''}
        ${retryExpr ? `<button type="button" class="btn btn-primary btn-sm" onclick="${retryExpr}">🔄 إعادة المحاولة</button>` : ''}
      </div>
    `;
  }

  function getVisibleNotificationsAndAlerts(user) {
    if (!user || typeof AppData === 'undefined') return [];
    const uid = getUserUid(user);
    const items = [];
    const seenSources = new Set();
    /* منشور أُوقف أو انتهى لا يظهر للمستهدفين، حتى لو كان إشعاره قد وصل قبل ذلك:
       الإشعار يبقى سجلًا، لكن العرض يتوقف مع حالة المنشور. */
    const announcementStatus = new Map((Array.isArray(AppData.announcements) ? AppData.announcements : [])
      .map(ann => [String(ann.id), String(ann.status || '')]));

    (Array.isArray(AppData.notifications) ? AppData.notifications : []).forEach(n => {
      if (n && n.entityType === 'announcement' && n.sourceId && announcementStatus.has(String(n.sourceId))
        && announcementStatus.get(String(n.sourceId)) !== 'published') return;
      if (n && n.recipientUid === uid && n.status !== 'archived') {
        items.push(n);
        if (n.sourceId) seenSources.add(String(n.sourceId));
      }
    });

    (Array.isArray(AppData.announcements) ? AppData.announcements : []).forEach(ann => {
      if (!ann || seenSources.has(String(ann.id))) return;
      const visible = typeof NotificationTaskCenter !== 'undefined'
        ? NotificationTaskCenter.isAnnouncementVisibleToUser(ann, user)
        : ann.status === 'published';
      if (visible) {
        items.push({
          id: `ann_${ann.id}`,
          sourceId: ann.id,
          entityType: 'announcement',
          title: ann.title || 'إعلان',
          message: ann.body || ann.content || '',
          createdAt: ann.publishedAt || ann.createdAt || '',
          readAt: null,
          status: 'unread'
        });
      }
    });

    (Array.isArray(AppData.tasks) ? AppData.tasks : []).forEach(t => {
      if (!t || seenSources.has(String(t.id))) return;
      if (t.status === 'published' && (!Array.isArray(t.targetUids) || !t.targetUids.length || t.targetUids.includes(uid))) {
        items.push({
          id: `task_${t.id}`,
          sourceId: t.id,
          entityType: 'task',
          title: `مهمة: ${t.title || 'مهمة جديدة'}`,
          message: t.description || t.instructions || '',
          createdAt: t.createdAt || '',
          readAt: null,
          status: 'unread'
        });
      }
    });

    /* ملخص الأسبوع: يُبنى عند القراءة من نفس رقمي بطاقة الدارس (الحضور والنوتة)،
       بلا مهمة مجدولة وبلا حساب جديد — يقرأ ما يقرأه المحرك في الشاشة نفسها. */
    const studentRecord = (user && user.type === 'student') ? user.data : null;
    if (studentRecord && typeof ResultEngine !== 'undefined' && typeof ResultEngine.resultView === 'function' && typeof AppData !== 'undefined') {
      try {
        const termId = TermPerformance.currentTermId();
        const resolved = ResultEngine.resultView(studentRecord, termId, { withLive: true });
        const perf = resolved.live;
        const view = resolved.view;
        const recordedAttendance = (perf.attendanceRecords || []).length > 0;
        const recordedNote = (perf.notes || []).length > 0;
        if (recordedAttendance || recordedNote) {
          const now = new Date();
          const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
          const weekKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
          const attendanceText = recordedAttendance ? `الحضور ${view.sections?.attendance?.actualPercent}%` : 'الحضور لم يُسجَّل بعد';
          const noteText = recordedNote ? `النوتة ${view.sections?.spiritual?.overall}%` : 'النوتة لم تُسجَّل بعد';
          items.push({
            id: `digest_${termId}_${weekKey}`,
            sourceId: `digest_${termId}_${weekKey}`,
            entityType: 'digest',
            title: 'ملخص الأسبوع',
            message: `${attendanceText} · ${noteText} — الحد ${view.limits?.minExamEntryPercent}% لكل منهما.`,
            createdAt: monday.toISOString(),
            readAt: null,
            status: 'unread'
          });
        }
      } catch (_) {}
    }

    return items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  /* ---------- حالة «مقروء» ----------
     الإشعار الحقيقي له مستند في notifications وللمستلم حق تعديل readAt/status فيه، فيُعلَّم مقروءًا هناك.
     أما الإعلان أو المهمة المنشورة فتُعرض كإشعار محسوب بلا مستند لكل مستلم، فلا يُنشأ له مستند نيابةً عنه:
     تُحفظ مقروئيّته في سجل محلي باسم صاحب الحساب، فيبقى الجرس مطابقًا لما رآه هو على جهازه. */
  function notificationReadKey(item) {
    if (!item) return '';
    if (item.sourceId) return `${item.entityType || 'item'}:${item.sourceId}`;
    return String(item.id || '');
  }

  function notificationLedger(user) {
    try {
      const raw = localStorage.getItem('habib_notif_read_' + getUserUid(user));
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) { return {}; }
  }

  function saveNotificationLedger(user, ledger) {
    try { localStorage.setItem('habib_notif_read_' + getUserUid(user), JSON.stringify(ledger)); } catch (_) {}
  }

  function isNotificationRead(item, user, ledger) {
    if (!item) return true;
    if (item.readAt || item.status === 'read') return true;
    const key = notificationReadKey(item);
    return Boolean(key && (ledger || notificationLedger(user))[key]);
  }

  function getUnreadNotificationCount(user) {
    const ledger = notificationLedger(user);
    return getVisibleNotificationsAndAlerts(user).filter(item => !isNotificationRead(item, user, ledger)).length;
  }

  /* فتح اللوحة يُعلّم المعروض فيها مقروءًا لصاحب الجلسة وحده. */
  function markNotificationsRead(user, items) {
    if (!user || !Array.isArray(items) || !items.length) return 0;
    const uid = getUserUid(user);
    const ledger = notificationLedger(user);
    const readAt = new Date().toISOString();
    let changed = 0;
    items.forEach(item => {
      const key = notificationReadKey(item);
      if (!key) return;
      if (!ledger[key]) { ledger[key] = readAt; changed += 1; }
      const own = item.recipientUid && String(item.recipientUid) === String(uid);
      if (own && item.id && !item.readAt && item.status !== 'read') {
        item.readAt = readAt;
        item.status = 'read';
        try {
          if (typeof DB !== 'undefined' && typeof DB.markNotificationRead === 'function') {
            Promise.resolve(DB.markNotificationRead(item.id, readAt)).catch(() => {});
          }
        } catch (_) {}
      }
    });
    if (changed) saveNotificationLedger(user, ledger);
    return changed;
  }

  /* شارة الجرس تُحدَّث في مكانها بلا إعادة رسم الهيدر، فلا تُغلق اللوحة المفتوحة. */
  function refreshNotificationBadge(user) {
    const button = document.getElementById('notifBellBtn');
    if (!button) return;
    const unread = getUnreadNotificationCount(user);
    let badge = document.getElementById('notifBadgeCount');
    if (unread <= 0) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'notifBadgeCount';
      badge.className = 'notif-badge';
      button.appendChild(badge);
    }
    badge.textContent = unread > 99 ? '99+' : String(unread);
  }

  /* اليوم والتاريخ في سطر، والساعة تحته في سطر أصغر: الشريط الكحلي واحد،
     والساعة داخله لا في شريط ثانٍ تحته. */
  function headerClockLabels() {
    const now = new Date();
    return {
      todayLabel: now.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      timeLabel: now.toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })
    };
  }

  let _clockTimer = null;
  function startHeaderClock() {
    if (_clockTimer) return;
    _clockTimer = setInterval(() => {
      const dateEl = document.getElementById('headerClockDate');
      const timeEl = document.getElementById('headerClockTime');
      if (!dateEl && !timeEl) return;
      const { todayLabel, timeLabel } = headerClockLabels();
      if (dateEl) dateEl.textContent = todayLabel;
      if (timeEl) timeEl.textContent = timeLabel;
    }, 20000);
  }

  function renderHeaderUserTools(user) {
    const container = document.getElementById('headerUserTools');
    if (!container) return;
    if (!user) {
      container.classList.add('hidden');
      container.innerHTML = '';
      /* الشريط الثاني يُخفى هنا أيضًا: الخروج كان يخفي الأدوات ويترك الترحيب
         باسم الحساب القديم فوق صفحة الدخول. */
      renderHeaderGreeting(null);
      return;
    }
    const roleMeta = getRoleMeta(user);
    const displayName = Helpers.escapeHtml(String(user.data?.name || roleMeta.label));
    const roleLetter = Helpers.escapeHtml(String(roleMeta.label || '؟').trim().charAt(0));
    const unread = getUnreadNotificationCount(user);
    container.classList.remove('hidden');
    /* ترتيب الهيدر من اليمين لليسار: البحث السريع، الأكونت واسمه، جرس الإشعارات،
       ثم زر خروج منفصل في آخر الهيدر. اللوحة تُفتح من السايدبار وحده. */
    /* التاريخ والوقت الحاليان في الشريط العلوي، في كل الشاشات: مرجع واحد للزمن
       الذي يكتب به الخادم حضوره ونوتته. */
    container.innerHTML = `
      <div class="quick-search-wrap" id="quickSearchWrap">
        <span class="quick-search-ico" aria-hidden="true">${SHELL_ICONS.search}</span>
        <button type="button" class="quick-search-toggle" id="quickSearchToggle" onclick="AppShell.toggleQuickSearch()" title="بحث سريع" aria-label="بحث سريع">${SHELL_ICONS.search}</button>
        <input type="search" id="globalScopedSearchInput" class="quick-search-input"
          placeholder="ابحث بالاسم أو الكود أو التليفون" aria-label="بحث سريع حسب الصلاحيات"
          oninput="AppShell.handleSearchInput(this.value)"
          onfocus="AppShell.handleSearchInput(this.value)">
        <div id="globalSearchResults" class="search-results-popover hidden"></div>
      </div>
      <div class="notif-bell-wrap">
        <button type="button" id="notifBellBtn" class="notif-bell-btn" onclick="AppShell.toggleNotificationsPopover()" title="مركز الإشعارات" aria-label="مركز الإشعارات">
          ${SHELL_ICONS.bell}
          ${unread > 0 ? `<span id="notifBadgeCount" class="notif-badge">${unread > 99 ? '99+' : unread}</span>` : ''}
        </button>
        <div id="notifDropdown" class="notif-dropdown hidden"></div>
      </div>
      <button type="button" id="accountMenuBtn" class="user-role-pill" onclick="AppShell.openMyAccount()" title="${displayName} (${Helpers.escapeHtml(roleMeta.label)})">
        <span class="user-role-avatar" aria-hidden="true">${roleLetter}</span>
        <span class="user-role-text">
          <strong>${displayName}</strong>
          <small>${Helpers.escapeHtml(roleMeta.label)}</small>
        </span>
      </button>
    `;
    renderHeaderGreeting(user);
    startHeaderClock();
  }

  /* الشريط الكحلي الواحد: ترحيب باسم الحساب واسم الشاشة، والتاريخ في سطر،
     والساعة تحته في سطر أصغر. يُرسم من هنا لكل الشاشات وكل الحسابات. */
  /* كارت الترحيب: كحلي بحواف مدورة داخل الصفحة (لا شريط ملزوق بعرض الشاشة)،
     الترحيب على اليمين والأرقام على الشمال، وهو أول عنصر في محتوى كل شاشة بعد الدخول. */
  function renderWelcomeCard(user) {
    if (!user) return '';
    return `<section class="welcome-card" id="welcomeCard" aria-label="شريط الترحيب">
      <div class="welcome-greeting" id="headerGreeting"></div>
      <div class="welcome-stats" id="headerStats"></div>
    </section>`;
  }

  /* تحديث محتوى الكارت (أو مسحه) بعد كل تبديل شاشة أو خروج. */
  function renderHeaderGreeting(user) {
    const host = document.getElementById('headerGreeting');
    const statsHost = document.getElementById('headerStats');
    if (!host) return;
    if (!user) {
      const card = document.getElementById('welcomeCard');
      if (card) card.remove();
      host.innerHTML = '';
      if (statsHost) statsHost.innerHTML = '';
      return;
    }
    const name = Helpers.escapeHtml(String(user.data?.name || getRoleMeta(user).label || ''));
    const screenLabel = Helpers.escapeHtml(currentScreenLabel(user));
    const { todayLabel, timeLabel } = headerClockLabels();
    host.innerHTML = `
      <h2 class="welcome-line">مرحبًا بك، <strong>${name}</strong>${screenLabel ? ` — ${screenLabel}` : ''}</h2>
      <span class="welcome-date" id="headerClockDate" title="اليوم والتاريخ">${Helpers.escapeHtml(todayLabel)}</span>
      <span class="welcome-time" id="headerClockTime" title="الساعة الآن">${Helpers.escapeHtml(timeLabel)}</span>`;
    if (statsHost) statsHost.innerHTML = showHeaderStats(user) ? renderHeaderStats() : '';
  }

  /* اسم الشاشة الحالية من نفس تعريفات التنقل، فلا اسم ثانٍ يخالف السايدبار. */
  function currentScreenLabel(user) {
    if (typeof State === 'undefined') return '';
    const page = State.currentPage;
    if (page !== 'dashboard') return page === 'home' ? 'الرئيسية' : (page === 'login' ? 'تسجيل الدخول' : '');
    let nav = [];
    try {
      if (user.type === 'student') nav = typeof STUDENT_NAV !== 'undefined' ? STUDENT_NAV : [];
      else if (user.type === 'servant') nav = typeof buildServantNav === 'function' ? buildServantNav(user.data) : [];
      else {
        const isDev = Helpers.isDeveloper(user);
        if (!isDev && Helpers.isFatherPriest(user.data)) nav = typeof PRIEST_NAV !== 'undefined' ? PRIEST_NAV : [];
        else if (!isDev && (Helpers.isServiceManager(user.data) || user.role === 'assistant_service_manager' || user.data?.role === 'assistant_service_manager')) {
          nav = typeof serviceManagerVisibleNav === 'function' ? serviceManagerVisibleNav(user.data) : (typeof SERVICE_MANAGER_NAV !== 'undefined' ? SERVICE_MANAGER_NAV : []);
        } else nav = typeof ADMIN_NAV !== 'undefined' ? ADMIN_NAV : [];
      }
    } catch (_) { nav = []; }
    const key = State.getTab();
    const group = nav.find(item => item.key === key) || nav[0];
    if (!group) return '';
    const tabs = Array.isArray(group.tabs) ? group.tabs : [];
    const tabKey = tabs.length ? State.getDashTab(`${group.key}_tab`, tabs[0].key) : null;
    const tab = tabs.find(t => t.key === tabKey) || tabs[0];
    const subs = Array.isArray(tab?.subTabs) ? tab.subTabs : [];
    const subKey = subs.length ? State.getDashTab(`${group.key}_${tabKey}_sub`, subs[0].key) : null;
    const sub = subs.find(s => s.key === subKey);
    return (sub && sub.label) || (tab && tab.label) || group.label || '';
  }

  /* أرقام الرأس (الدارسون · الخدام · متصل الآن · أعمال السنة) لثلاثة أدوار وحدها:
     الأب الكاهن وأمين الخدمة والأمين المساعد. القاعدة هنا مرة واحدة. */
  function showHeaderStats(user) {
    if (!user || user.type !== 'admin' || typeof Helpers === 'undefined') return false;
    try {
      if (Helpers.isDeveloper(user)) return false;
      if (Helpers.isFatherPriest(user.data)) return true;
      if (Helpers.isServiceManager(user.data)) return true;
      return user.role === 'assistant_service_manager' || user.data?.role === 'assistant_service_manager';
    } catch (_) { return false; }
  }

  function renderHeaderStats() {
    const students = (AppData.students || []).filter(s => s && s.archived !== true);
    const staff = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : (AppData.servants || []);
    let online = 0;
    try { online = (AppData.activeSessions || []).filter(s => SessionTracker.isSessionActive(s)).length; } catch (_) { online = 0; }
    const evaluations = (AppData.evaluations || []).length;
    const icon = name => (typeof navIconSvg === 'function' ? navIconSvg(name) : '');
    /* أرقام في سطر واحد كما في المرجع: أيقونة صغيرة + رقم + ليبل، بينها فواصل رأسية. */
    const item = (ico, value, label) => `<span class="hs-item"><span class="hs-ico">${icon(ico)}</span><b class="hs-num">${value}</b> <span class="hs-lbl">${label}</span></span>`;
    return `<div class="header-stats">
      ${item('👥', students.length, 'دارس')}
      <span class="hs-sep" aria-hidden="true"></span>
      ${item('👨‍🏫', staff.length, 'خدام')}
      <span class="hs-sep" aria-hidden="true"></span>
      ${item('✅', online, 'متصل الآن')}
      <span class="hs-sep" aria-hidden="true"></span>
      ${item('📊', evaluations, 'أعمال السنة')}
    </div>`;
  }

  /* الضغط على الأكونت يفتح الصفحة الشخصية للخادم: بياناته المسجلة وكلمة المرور،
     والسايدبار يفضل ظاهرًا فيتنقل منه إلى لوحة التحكم وباقي القوائم.
     الأدوار التي ليس لها صفحة شخصية بعد تذهب إلى لوحة التحكم. */
  function openMyAccount() {
    const user = State.currentUser;
    if (!user) return;
    State.setPage('dashboard');
    /* كل الأدوار الخمسة لها صفحة «الحساب والإعدادات»؛ غيرهم (المالك والمطور) يذهب إلى لوحته. */
    if (Helpers.hasAccountPage(user)) State.setTab('account');
  }

  /* على الشاشة الضيقة يصبح البحث أيقونة تفتح الخانة */
  function toggleQuickSearch() {
    const tools = document.getElementById('headerUserTools');
    const input = document.getElementById('globalScopedSearchInput');
    if (!tools || !input) return;
    const willOpen = !tools.classList.contains('search-open');
    tools.classList.toggle('search-open', willOpen);
    if (willOpen) {
      input.focus();
      handleSearchInput(input.value);
    }
  }

  /* إغلاق خانة البحث المفتوحة عند النقر خارجها أو بمفتاح Escape (يُرتبط مرة واحدة). */
  if (typeof document !== 'undefined' && !document.__khodamHeaderMenusBound) {
    document.__khodamHeaderMenusBound = true;
    document.addEventListener('click', event => {
      const tools = document.getElementById('headerUserTools');
      if (tools && tools.classList.contains('search-open') && !event.target?.closest?.('.quick-search-wrap')) tools.classList.remove('search-open');
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      document.getElementById('headerUserTools')?.classList.remove('search-open');
    });
  }

  function buildScopedSearchResults(user, rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!user || q.length < 2) return [];
    const results = [];
    const pushItem = (category, title, subtitle, actionExpr) => {
      if (results.length >= 12) return;
      results.push({ category, title, subtitle, actionExpr });
    };

    if (user.type === 'student') {
      const s = user.data || {};
      const ownExams = (AppData.exams || []).filter(e => String(e.studentId) === String(s.id));
      ownExams.forEach(e => {
        const label = e.studyBook || e.book || Helpers.getSubjectLabel(e.subject) || 'امتحان';
        if (String(label).toLowerCase().includes(q)) {
          pushItem('الامتحانات', label, `الدرجة: ${e.score ?? '—'}`, `State.setPage('dashboard');State.setTab('exams')`);
        }
      });
      const ownSubjects = Array.isArray(AppData.subjects) ? AppData.subjects : [];
      ownSubjects.forEach(sub => {
        const name = sub.name || sub.label || '';
        if (String(name).toLowerCase().includes(q)) {
          pushItem('المواد', name, sub.studyBook || 'منهج الدارس', `State.setPage('dashboard');State.setTab('coursework')`);
        }
      });
      return results;
    }

    if (user.type === 'servant') {
      const scopedStudents = typeof filterStudentsByServantClasses === 'function'
        ? filterStudentsByServantClasses(AppData.students || [], user.data)
        : [];
      scopedStudents.forEach(st => {
        const hay = `${st.name || ''} ${st.id || ''} ${st.code || ''} ${st.studyBook || ''}`.toLowerCase();
        if (hay.includes(q)) {
          pushItem('الدارسين', st.name || st.id, `${st.studyBook || '—'} • ${Helpers.studyBatch(st) || '—'}`, `State.setPage('dashboard');State.setTab('students_group')`);
        }
      });
      return results;
    }

    if (user.type === 'admin') {
      (AppData.students || []).forEach(st => {
        const hay = `${st.name || ''} ${st.id || ''} ${st.code || ''} ${st.studyBook || ''}`.toLowerCase();
        if (hay.includes(q)) {
          pushItem('الدارسين', st.name || st.id, `${st.studyBook || '—'} • ${Helpers.studyBatch(st) || '—'}`, `State.setPage('dashboard');State.setTab('students_group')`);
        }
      });
      const canSeeStaff = Helpers.isFatherPriest(user.data) || Helpers.isServiceManager(user.data) || Helpers.canManageServants(user.data);
      if (canSeeStaff && typeof AppData.getStaffDirectory === 'function') {
        AppData.getStaffDirectory().forEach(staff => {
          const hay = `${staff.name || ''} ${staff.code || ''} ${staff.email || ''}`.toLowerCase();
          if (hay.includes(q)) {
            pushItem('الخدام', staff.name || staff.code || 'خادم إعداد خدام', staff.role || 'خادم إعداد خدام', `State.setPage('dashboard');State.setTab('servants_group')`);
          }
        });
      }
    }
    return results;
  }

  function handleSearchInput(value) {
    const box = document.getElementById('globalSearchResults');
    if (!box) return;
    const user = typeof State !== 'undefined' ? State.currentUser : null;
    const q = String(value || '').trim();
    if (q.length < 2) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    const items = buildScopedSearchResults(user, q);
    box.classList.remove('hidden');
    if (!items.length) {
      box.innerHTML = `<div class="search-empty">لا توجد نتائج مطابقة ضمن صلاحياتك</div>`;
      return;
    }
    box.innerHTML = items.map(item => `
      <button type="button" class="search-result-item" onclick="${item.actionExpr};AppShell.closePopovers()">
        <span class="search-result-cat">${Helpers.escapeHtml(item.category)}</span>
        <strong>${Helpers.escapeHtml(item.title)}</strong>
        <small>${Helpers.escapeHtml(item.subtitle)}</small>
      </button>
    `).join('');
  }

  function toggleNotificationsPopover() {
    const dd = document.getElementById('notifDropdown');
    if (!dd) return;
    const wasHidden = dd.classList.contains('hidden');
    closePopovers();
    if (!wasHidden) return;
    const user = typeof State !== 'undefined' ? State.currentUser : null;
    const items = getVisibleNotificationsAndAlerts(user).slice(0, 8);
    const ledger = notificationLedger(user);
    dd.innerHTML = `
      <div class="notif-dropdown-header">
        <strong>🔔 الإشعارات والتنبيهات</strong>
        <button type="button" class="btn btn-sm btn-outline" onclick="AppShell.closePopovers()">إغلاق</button>
      </div>
      <div class="notif-dropdown-body">
        ${items.length ? items.map(n => `
          <div class="notif-item ${isNotificationRead(n, user, ledger) ? 'read' : 'unread'}">
            <div class="notif-item-title">${Helpers.escapeHtml(n.title || 'إشعار')}</div>
            <div class="notif-item-msg">${Helpers.escapeHtml(n.message || '')}</div>
          </div>
        `).join('') : `<div class="search-empty">لا توجد إشعارات جديدة حالياً</div>`}
      </div>
    `;
    dd.classList.remove('hidden');
    /* ما ظهر في اللوحة صار مقروءًا: يُعلَّم فورًا، والشارة تنزل معه. */
    if (items.length) {
      markNotificationsRead(user, items);
      dd.querySelectorAll('.notif-item').forEach(el => { el.classList.remove('unread'); el.classList.add('read'); });
      refreshNotificationBadge(user);
    }
  }

  function closePopovers() {
    document.getElementById('globalSearchResults')?.classList.add('hidden');
    document.getElementById('notifDropdown')?.classList.add('hidden');
  }

  return {
    getRoleMeta,
    saveTabPreference,
    loadTabPreference,
    canAccessTab,
    renderPageHeader,
    renderQuickActions,
    renderEmptyState,
    renderLoadingState,
    renderErrorState,
    renderHeaderUserTools,
    renderHeaderGreeting,
    renderWelcomeCard,
    currentScreenLabel,
    showHeaderStats,
    renderHeaderStats,
    toggleQuickSearch,
    openMyAccount,
    buildScopedSearchResults,
    handleSearchInput,
    toggleNotificationsPopover,
    getUnreadNotificationCount,
    markNotificationsRead,
    refreshNotificationBadge,
    closePopovers
  };
})();
