const State = {
  currentPage: 'home', openNavGroup: '', currentUser: null, activeTab: {}, sidebarOpen: false, classFilter: 'all', studyBookFilter: 'all',
  /* الفلتر يبدأ على «الجميع»: سنة الجهاز كانت تصفّر كل قوائم الدارسين
     صامتة أول يوم من كل سنة، لأن الدفعة المسجَّلة ليست سنة التقويم. */
  batchFilter: 'all', graduateBatchFilter: 'all',
  setPage(page) { this.currentPage = page; renderApp(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  setUser(user) { this.currentUser = user; DB.setSession(user); renderApp(); },
  async logout() {
    /* المستمعين يُغلقون قبل الخروج: بدونه بقوا معلّقين على الحساب السابق */
    try { if (typeof AppData !== 'undefined' && typeof AppData.stopRealtimeListeners === 'function') AppData.stopRealtimeListeners(); } catch (e) {}
    try { await SessionTracker.endSession(); } catch (e) {}
    try { if (typeof signOut === 'function' && typeof auth !== 'undefined') await signOut(auth); } catch (e) {}
    this.currentUser = null;
    this.activeTab = {};
    DB.clearSession();
    DB.clearCache();
    this.currentPage = 'home';
    renderApp();
    showToast('👋 تم تسجيل الخروج');
  },
  setTab(tab) {
    /* الانتقال إلى شاشة أخرى (مجموعة أخرى) يعيد رسم الشاشة كلها: العنوان والأزرار
       والأرقام والجسم. رسم الجسم وحده كان يترك عنوان وجدول الشاشة السابقة فوق
       بيانات الشاشة الجديدة. */
    const previous = this.activeTab[this.currentPage];
    this.activeTab[this.currentPage] = tab;
    if (typeof AppShell !== 'undefined' && this.currentUser) {
      AppShell.saveTabPreference(this.currentUser, this.currentPage, tab);
    }
    /* اسم الشاشة في الشريط العلوي يتبع التبويب: اللوحة قد ترسم جسمها وحده،
       فيتغيّر المحتوى ويبقى الاسم القديم في الشريط بلا هذه السطور. */
    const refreshGreeting = () => {
      if (typeof AppShell !== 'undefined' && typeof AppShell.renderHeaderGreeting === 'function') {
        AppShell.renderHeaderGreeting(this.currentUser);
      }
    };
    /* نفس الشاشة: يكفي جسمها (حفظ أو تبديل داخلي). شاشة أخرى: رسم كامل. */
    const sweep = () => {
      if (typeof sweepEmojiIcons === 'function') sweepEmojiIcons(document.getElementById('appContainer') || document.body);
    };
    if (previous === tab && typeof refreshPriestTabBody === 'function' && refreshPriestTabBody()) { refreshGreeting(); sweep(); return; }
    renderApp();
    refreshGreeting();
    sweep();
  },
  getTab() {
    const current = this.activeTab[this.currentPage];
    if (current) return current;
    if (typeof AppShell !== 'undefined' && this.currentUser) {
      const saved = AppShell.loadTabPreference(this.currentUser, this.currentPage);
      if (saved && AppShell.canAccessTab(this.currentUser, saved)) {
        this.activeTab[this.currentPage] = saved;
        return saved;
      }
    }
    return null;
  },
  setDashTab(key, value) {
    this.activeTab[`${this.currentPage}__${key}`] = value;
    /* تبويب داخل اللوحة: جسم التبويب وحده إن أمكن */
    if (typeof refreshPriestTabBody === 'function' && refreshPriestTabBody()) return;
    renderApp();
  },
  getDashTab(key, fallback = null) { const v = this.activeTab[`${this.currentPage}__${key}`]; return v === undefined || v === null || v === '' ? fallback : v; },
  setClassFilter(cls) { this.classFilter = cls; requestAnimationFrame(() => renderApp()); },
  setStudentFilter(key, value) { this[key] = value; requestAnimationFrame(() => renderApp()); }
};

