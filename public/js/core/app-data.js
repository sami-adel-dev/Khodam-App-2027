/* تغيّر حالة القراءة وحده (readAt/status) لا يستدعي إعادة رسم: اللوحة المفتوحة كانت تُغلق
   لحظة تعليم الإشعار مقروءًا. أي تغيّر آخر — إشعار جديد أو محتوى جديد — يرسم كالمعتاد. */
function notificationsChangedOnlyByReadState(previous, next) {
  const before = Array.isArray(previous) ? previous : [];
  const after = Array.isArray(next) ? next : [];
  if (before.length !== after.length) return false;
  const byId = new Map(before.map(item => [String(item?.id || ''), item]));
  return after.every(item => {
    const old = byId.get(String(item?.id || ''));
    if (!old) return false;
    const keys = new Set([...Object.keys(old), ...Object.keys(item)]);
    for (const key of keys) {
      if (key === 'readAt' || key === 'status') continue;
      if (JSON.stringify(old[key] ?? null) !== JSON.stringify(item[key] ?? null)) return false;
    }
    return true;
  });
}

const AppData = {
  students: [], graduates: [], servants: [], priests: [], admins: [],
  authorizationRequests: [], backupDelegations: [], sensitiveAuditLogs: [], finalApprovalDelegation: null,
  announcements: [], notifications: [], tasks: [], taskRecipients: [],
  approvalRequests: [], approvalHistory: [], termSettings: [], examSchedules: [], settingsDrafts: [],
  attendance: [], servantsAttendance: [], evaluations: [], exams: [],
  visitationNotes: [], logs: [], activeSessions: [],
  subjects: CURRICULUM_SUBJECTS_DEFAULT.map(subject => ({ ...subject })),
  stages: [...STAGES_DEFAULT],
  /* لا إعدادات مثبتة قبل القراءة: الحقول الفارغة تقول «لم تُقرأ» بدل أن تدّعي
     ترمًا بعينه. settingsLoaded يعرف الفرق بين «فارغ» و«قُرئ». */
  settingsLoaded: false,
  settings: {
    centerName: 'نظام خدمة إعداد الخدام - كنيسة السيدة العذراء ومار يوحنا الحبيب - فيصل',
    termStart: '', termEnd: '', totalWeeks: 0, currentWeek: 1, totalEvaluations: 0,
    academicYear: '', currentTerm: ''
  },

  getStaffDirectory() {
    const byKey = new Map();
    const insert = (item, defaultCollection) => {
      if (!item || item.archived === true) return;
      const collectionName = item.collectionName || defaultCollection;
      const record = { ...item, collectionName };
      if (!record.name && typeof AuthManager !== 'undefined' && record.uid === AuthManager.currentUid && typeof State !== 'undefined') {
        record.name = State.currentUser?.data?.name || record.name;
        record.email = record.email || State.currentUser?.data?.email || '';
      }
      const key = record.uid || record.code || record.id;
      if (!key) return;
      if (byKey.has(key)) {
        const prev = byKey.get(key);
        // الأفضلية لسجل الأب الكاهن ثم الأدمن ثم خادم إعداد خدام
        const rank = c => c === COLLECTIONS.PRIESTS ? 3 : c === COLLECTIONS.ADMINS ? 2 : 1;
        if (rank(collectionName) >= rank(prev.collectionName)) {
          byKey.set(key, {
            ...prev,
            ...record,
            name: record.name || prev.name || '',
            email: record.email || prev.email || '',
            phone: record.phone || prev.phone || '',
            collectionName
          });
        }
      } else {
        byKey.set(key, record);
      }
    };
    (this.servants || []).forEach(s => insert(s, COLLECTIONS.SERVANTS));
    (this.admins || []).forEach(a => insert(a, COLLECTIONS.ADMINS));
    (this.priests || []).forEach(p => insert(p, COLLECTIONS.PRIESTS));
    return [...byKey.values()];
  },

  async loadAll() {
    showLoading('جارٍ تحميل البيانات...');
    /* كل تحميل يبدأ بسجل فارغ: بقايا التحميل السابق كانت تُظهر شريط فشل لا يخصّه. */
    if (typeof DB !== 'undefined' && Array.isArray(DB.readFailures)) DB.readFailures.length = 0;
    /* تصريح الصلاحيات يُقرأ من جديد كل تحميل: تغيّر النطاق لا يُنتظر له إعادة تشغيل */
    if (typeof DB !== 'undefined' && typeof DB.resetScopeCache === 'function') DB.resetScopeCache();
    try {
      const isStudent = State.currentUser?.type === 'student';
      /* لا نطلب من Firestore ما لا يسمح به الدور: تفويضات النسخ/الاعتماد النهائي
         وسجل العمليات الحساسة وطلبات الصلاحيات شاشات الأب الكاهن والمطور وأمين خدمة
         إعداد خدام. الدور المساعد والخدام لا يقرأونها في القواعد، فطلبها ينتج
         permission-denied وتوستاً مضللاً بلا فائدة. */
      const staffData = State.currentUser?.data || {};
      /* إن جاءت نسخة قديمة من helpers.js من كاش المتصفح فلا نغيّر السلوك القديم:
         نقرأ كما كان بدل أن نخفي بيانات عن الأب الكاهن. */
      const canRead = name => !isStudent && (typeof Helpers === 'undefined' || typeof Helpers[name] !== 'function'
        ? true
        : Helpers[name](staffData));
      /* مجموعات لا يقرأها كل دور في القواعد. طلبها كان يُرفض، والرفض يُبتلع ويعود
         صفرًا، فتظهر الشاشة كأنها قرأت ولا شيء. لا تُطلب إلا ممن يملكها فعلًا:
         الأب الكاهن والمطور وأمين الخدمة، أو منحة صريحة في مصفوفة الصلاحيات. */
      const isOperator = !isStudent && (() => {
        const role = String(staffData.role || '').toLowerCase();
        return ['priest', 'dev', 'developer', 'admin', 'service_manager'].includes(role)
          || (typeof Helpers !== 'undefined' && (Helpers.isFatherPriest(staffData) || Helpers.isServiceManager(staffData) || Helpers.isDeveloper(staffData)));
      })();
      const hasGrant = (resource, action) => !isStudent && typeof Helpers !== 'undefined'
        && typeof Helpers.hasMatrixPermission === 'function' && Helpers.hasMatrixPermission(staffData, resource, action);
      /* الأمين المساعد يقرأ الخدام وحضورهم: إسقاط دوره يحمل منحة servants view
         التي تشترطها القواعد. سجل العمليات لا يحملها إسقاطه، فلا يُطلب. */
      const isAssistantManager = !isStudent && String(staffData.role || '').toLowerCase() === 'assistant_service_manager';
      const canReadServantsList = isOperator || isAssistantManager || hasGrant('servants', 'view');
      const canReadLogs = isOperator || hasGrant('audit', 'viewAuditLog');
      const canReadServantsAttendance = isOperator || isAssistantManager || hasGrant('servants', 'view');
      const canReadBackupDelegations = canRead('canReadBackupDelegations');
      const canReadSensitiveAuditLogs = canRead('canReadSensitiveAuditLogs');
      const canReadAuthorizationRequests = canRead('canReadAuthorizationRequests');
      const canReadApprovalRequests = canRead('canReadApprovalRequests');
      const selfUid = State.currentUser?.data?.uid || State.currentUser?.uid || '';
      /* الدارسون أولًا: نطاقهم هو نطاق بقية السجلات، فتقرأ السجلات بدارسي النطاق
         لا بالمجموعة كاملة (القاعدة لا تُثبت استعلامًا بلا شرط فترفضه كله). */
      const students = await DB.getStudents();
      const [servants, attendance, servantsAttendance, notes, settings, evaluations, exams, logs, priests, admins, graduates, authorizationRequests, backupDelegations, sensitiveAuditLogs, finalApprovalDelegation, approvalRequests, approvalHistory, termSettings, examSchedules, graduationRequests, settingsDrafts] = await Promise.all([
        canReadServantsList ? DB.getServants() : Promise.resolve([]),
        DB.getAttendance(),
        canReadServantsAttendance ? DB.getServantsAttendance() : Promise.resolve([]),
        DB.getVisitationNotes(),
        DB.getSettings(),
        DB.getEvaluations(),
        DB.getExams(),
        canReadLogs ? DB.getLogs() : Promise.resolve([]),
        /* دليل القيادة: القواعد تسمح بقراءته للمشغّلين وأمين الخدمة ولسجل صاحبه.
           الخادم والأمين المساعد لا يقرآنه، فطلبه منهما رفضٌ يُبتلع. */
        (isStudent || !isOperator) ? Promise.resolve([]) : DB.getPriests(),
        (isStudent || !isOperator) ? Promise.resolve([]) : DB.getAdmins(),
        isStudent ? Promise.resolve([]) : DB.getGraduates(),
        canReadAuthorizationRequests ? DB.getAuthorizationRequests() : Promise.resolve([]),
        canReadBackupDelegations ? DB.getBackupDelegations({ notify: true }) : Promise.resolve([]),
        canReadSensitiveAuditLogs ? DB.getSensitiveAuditLogs() : Promise.resolve([]),
        /* تفويض الاعتماد النهائي (مستند بمفتاح uid): ما تقرأه قاعدة اعتماد النوتة */
        !isStudent && selfUid ? DB.getFinalApprovalDelegation(selfUid) : Promise.resolve(null),
        canReadApprovalRequests ? DB.getApprovalRequests() : Promise.resolve([]),
        canReadApprovalRequests ? DB.getApprovalHistory() : Promise.resolve([]),
        DB.getTermSettings(),
        DB.getExamSchedules(),
        isStudent ? Promise.resolve([]) : DB.getGraduationRequests(),
        /* طلبات تعديل الإعدادات: أدوارها وحدها (مساعد، أمين، أب كاهن، مطوّر) */
        (isStudent || !['assistant_service_manager', 'service_manager', 'priest', 'dev', 'developer', 'admin'].includes(State.currentUser?.role))
          ? Promise.resolve([]) : DB.getSettingsDrafts()
      ]);
      /* مشروع جديد بلا وثيقة إعدادات: الغياب ليس فشل قراءة. التطبيق يبدأ على
         الافتراضي المدمج حتى يحفظ الأب الكاهن أول إعداد، والفشل الحقيقي وحده يوقف. */
      const firstRun = !settings && typeof DB !== 'undefined' && DB.settingsMissing === true;
      if (!settings && !firstRun) {
        /* قراءة الإعدادات فشلت: لا يُبنى التطبيق على ترم مخمَّن. */
        throw new Error('تعذر قراءة إعدادات النظام من الخادم — لا يُعرض ترم مخمَّن.');
      }
      const settingsDoc = settings || {};
      const savedTypes = Array.isArray(settingsDoc.courseworkTypes) ? settingsDoc.courseworkTypes : [];
      const savedBonus = Array.isArray(settingsDoc.courseworkBonus) ? settingsDoc.courseworkBonus : [];
      const normalizedSettings = {
        ...settingsDoc,
        serviceInfo: { ...SYSTEM_CONFIG_DEFAULTS.serviceInfo, ...(settingsDoc.serviceInfo || {}) },
        academicStructure: { ...SYSTEM_CONFIG_DEFAULTS.academicStructure, ...(settingsDoc.academicStructure || {}) },
        studentStatuses: (Array.isArray(settingsDoc.studentStatuses) && settingsDoc.studentStatuses.length) ? settingsDoc.studentStatuses : [...STUDENT_STATUSES],
        successPolicy: { ...SYSTEM_CONFIG_DEFAULTS.successPolicy, ...(settingsDoc.successPolicy || {}) },
        spiritualPolicy: { ...SYSTEM_CONFIG_DEFAULTS.spiritualPolicy, ...(settingsDoc.spiritualPolicy || {}) },
        delayPolicy: { ...SYSTEM_CONFIG_DEFAULTS.delayPolicy, ...(settingsDoc.delayPolicy || {}) },
        courseworkTypes: COURSEWORK_TYPES_DEFAULT.map(defaultItem =>
          ({ ...defaultItem, ...(savedTypes.find(item => item.key === defaultItem.key) || {}) })),
        courseworkBonus: COURSEWORK_BONUS_DEFAULT.map(defaultItem =>
          ({ ...defaultItem, ...(savedBonus.find(item => item.key === defaultItem.key) || {}) }))
      };
      /* بيانات قديمة فيها ترم مكرر أو دفعة مشتقة محفوظة: تُنظَّف عند القراءة
         فلا تظهر في التقويم ولا تُقرأ كسجل (INV-07). التنظيف لا يكتب على الخادم. */
      const repaired = (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.sanitize === 'function')
        ? SettingsRegistry.sanitize(normalizedSettings)
        : { settings: normalizedSettings, removed: { terms: 0, batches: 0 } };
      if (repaired.removed && (repaired.removed.terms || repaired.removed.batches)) {
        console.warn('نُظِّفت بيانات الإعدادات عند القراءة:', repaired.removed);
      }
      const cleanSettings = repaired.settings;
      const uniqueServants = [...new Map(servants.map(servant => [servant.code || servant.id, servant])).values()];
      Object.assign(this, {
        students,
        graduates,
        servants: uniqueServants,
        priests,
        admins,
        authorizationRequests,
        backupDelegations,
        sensitiveAuditLogs,
        finalApprovalDelegation,
        approvalRequests,
        settingsDrafts,
        approvalHistory,
        termSettings,
        examSchedules,
        graduationRequests: Array.isArray(graduationRequests) ? graduationRequests : [],
        attendance,
        servantsAttendance,
        visitationNotes: notes,
        settings: cleanSettings,
        settingsLoaded: true,
        /* قاعدة فاضية: لا وثيقة إعدادات بعد. تُقرأ الشاشات هذه العلامة فتقول
           «لم يُضبط بعد» بدل أن تدّعي فشل تحميل. */
        firstRun,
        evaluations,
        exams,
        logs
      });
      this.subjects = Array.isArray(settingsDoc.subjects) && settingsDoc.subjects.length
        ? settingsDoc.subjects.map(normalizeSubject)
        : CURRICULUM_SUBJECTS_DEFAULT.map(subject => ({ ...subject }));
      this.startRealtimeListeners();
      /* الفشل المُبتلع يُعلَن: كل قراءة أعادت الكاش بعد رفض تُسجَّل باسم مجموعتها،
         فلا تنتهي القراءة بنجاح كاذب يمحو أثرها. الشاشة تعرض شريط «تعذر التحميل»
         بزر إعادة المحاولة، والكونسول يحمل المجموعة والسبب. */
      const swallowed = typeof DB !== 'undefined' && Array.isArray(DB.readFailures) ? DB.readFailures.slice() : [];
      this.loadFailed = swallowed.length > 0;
      /* أجزاء لم تُمنح لها نافذة في تصريح هذا الدور: تُعلَن كي لا يُقرأ الفارغ كصفر حقيقي */
      this.scopeLimited = typeof DB !== 'undefined' && Array.isArray(DB.outOfScope) ? DB.outOfScope.slice() : [];
      this.failedParts = typeof DB !== 'undefined' && typeof DB.readFailureLabels === 'function' ? DB.readFailureLabels() : [];
      this.limitedParts = typeof DB !== 'undefined' && typeof DB.outOfScopeLabels === 'function' ? DB.outOfScopeLabels() : [];
      if (swallowed.length) {
        console.error('تعذر تحميل مجموعات فعادت من الكاش:', swallowed);
        if (typeof ConnectionState !== 'undefined' && typeof ConnectionState.markReadFailure === 'function') ConnectionState.markReadFailure();
        /* اللوحة رُسمت قبل انتهاء التحميل، فالشريط لا يظهر بلا إعادة رسم بعد إعلان الفشل. */
        if (State.currentPage === 'dashboard') renderApp();
      } else if (typeof ConnectionState !== 'undefined' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        ConnectionState.markReadSuccess();
      }
    } catch (e) {
      console.error(e);
      /* الفشل يُعلَن ولا يُعرض صفرًا: الشاشات تقرأ هذه العلامة فتقول إن البيانات لم تُقرأ. */
      this.loadFailed = true;
      if (typeof ConnectionState !== 'undefined' && typeof ConnectionState.markReadFailure === 'function') ConnectionState.markReadFailure();
      showToast('⚠️ فشل تحميل البيانات من الخادم — ما يظهر الآن من آخر نسخة محفوظة', 'error');
      /* الفشل الكامل يُعلَن على الشاشة كذلك، لا في توست يختفي: اللوحة رُسمت قبل التحميل. */
      if (State.currentPage === 'dashboard') renderApp();
    }
    finally { hideLoading(); }
  },

  /* ── مقابض المستمعين ────────────────────────────────────────
     onSnapshot يرجّع دالة إغلاق. كانت تُرمى، فكل تحميل يفتح مستمعين جداد
     فوق القدام، وما بيتقفلوش عند الخروج. هنا تُحفظ كلها وتُغلق مع بعض. */
  _listenerUnsubs: [],
  _listenerUid: '',
  _listenersWrapped: false,
  _track(unsub) {
    if (typeof unsub === 'function') this._listenerUnsubs.push(unsub);
    return unsub;
  },
  /* تُلفّ دوال DB.listenTo* مرة واحدة، فما يُضاف منها لاحقًا يُحفظ تلقائيًا */
  _wrapDbListeners() {
    if (this._listenersWrapped || typeof DB === 'undefined') return;
    Object.keys(DB)
      .filter(key => /^listenTo/.test(key) && typeof DB[key] === 'function')
      .forEach(key => {
        const original = DB[key].bind(DB);
        DB[key] = (...args) => this._track(original(...args));
      });
    this._listenersWrapped = true;
  },
  stopRealtimeListeners() {
    const list = this._listenerUnsubs || [];
    this._listenerUnsubs = [];
    this._listenerUid = '';
    list.forEach(unsub => { try { unsub(); } catch (e) {} });
    return list.length;
  },

  startRealtimeListeners() {
    const user = State.currentUser;
    const uData = user?.data || {};
    const uid = String(uData.uid || user?.uid || '');
    /* نفس المستخدم: لا مستمعين جدد. مستخدم آخر: يُغلق القديم أولًا. */
    if (uid && this._listenerUid === uid && this._listenerUnsubs.length) return this._listenerUnsubs.length;
    this.stopRealtimeListeners();
    this._listenerUid = uid;
    this._wrapDbListeners();
    const isLeader = user?.type === 'admin' && (
      Helpers.isDeveloper(user) || Helpers.isFatherPriest(uData) || Helpers.isServiceManager(uData) || user?.role === 'admin'
    );
    DB.listenToStudents(d => { this.students = d; if (State.currentPage === 'dashboard') renderApp(); });
    if (user?.type === 'student') {
      DB.listenToAttendance(d => { this.attendance = d; if (State.currentPage === 'dashboard') renderApp(); });
      DB.listenToEvaluations(d => { this.evaluations = d; if (State.currentPage === 'dashboard') renderApp(); });
      DB.listenToExams(d => { this.exams = d; if (State.currentPage === 'dashboard') renderApp(); });
    }
    if (user?.type !== 'student') {
      /* قائمة الخدام لا يقرأها كل دور: طلبها من خادم أو أمين مساعد يُرفض في القواعد
         ويُبتلع صامتًا، فلا يُفتح لها مستمع أصلًا. */
      const mayReadServants = isLeader
        || (typeof Helpers !== 'undefined' && typeof Helpers.hasMatrixPermission === 'function'
          && Helpers.hasMatrixPermission(uData, 'servants', 'view'));
      if (mayReadServants) DB.listenToServants(d => { this.servants = [...new Map(d.map(servant => [servant.code || servant.id, servant])).values()]; if (State.currentPage === 'dashboard') renderApp(); });
      /* الأمين المساعد يقرأ users/admins/priests في القواعد، وبدونها لا يجد من يرسل
         له إشعار الطلب (أمين الخدمة والأب)، فيبقى الطلب بلا إشعار. */
      const mayReadLeadership = isLeader
        || user?.role === 'assistant_service_manager'
        || uData?.role === 'assistant_service_manager'
        || (typeof Helpers !== 'undefined' && typeof Helpers.isAssistantManager === 'function' && Helpers.isAssistantManager(uData));
      if (mayReadLeadership) {
        DB.listenToPriests(d => { this.priests = d; if (State.currentPage === 'dashboard') renderApp(); });
        DB.listenToAdmins(d => { this.admins = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
      if (isLeader) {
        DB.listenToAuthorizationRequests(d => { this.authorizationRequests = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
      if (isLeader || Helpers.canEditStudents(uData)) {
        DB.listenToGraduates(d => { this.graduates = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
      if (isLeader || Helpers.canRecordServantAttendance(uData)) {
        DB.listenToServantsAttendance(d => { this.servantsAttendance = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
      DB.listenToAttendance(d => { this.attendance = d; if (State.currentPage === 'dashboard') renderApp(); });
      DB.listenToEvaluations(d => { this.evaluations = d; if (State.currentPage === 'dashboard') renderApp(); });
      DB.listenToExams(d => { this.exams = d; if (State.currentPage === 'dashboard') renderApp(); });
    }
    DB.listenToVisitationNotes(d => { this.visitationNotes = d; if (State.currentPage === 'dashboard') renderApp(); });
    if (typeof DB.listenToAnnouncements === 'function') {
      DB.listenToAnnouncements(d => { this.announcements = d; if (State.currentPage === 'dashboard') renderApp(); });
    }
    if (typeof DB.listenToNotifications === 'function') {
      DB.listenToNotifications(d => {
        /* تغيّر حالة القراءة وحده لا يعيد رسم الصفحة: اللوحة المفتوحة كانت تُغلق لحظة تعليم الإشعار مقروءًا. */
        const readStateOnly = notificationsChangedOnlyByReadState(this.notifications, d);
        this.notifications = d;
        if (!readStateOnly && State.currentPage === 'dashboard') renderApp();
      });
    }
    if (typeof DB.listenToApprovalRequests === 'function' && Helpers.canReadApprovalRequests(user?.data || {})) {
      DB.listenToApprovalRequests(d => { this.approvalRequests = d; if (State.currentPage === 'dashboard') renderApp(); });
      if (typeof DB.listenToSettings === 'function') {
        DB.listenToSettings(data => {
          this.settings = { ...this.settings, ...data };
          if (Array.isArray(data.subjects) && data.subjects.length) {
            this.subjects = data.subjects.map(subject => ({ ...subject }));
          }
          /* لا إعادة بناء للوحة كلها: تُحدَّث البيانات، ويُعاد رسم شاشة الإعدادات وحدها إن كانت ظاهرة */
          if (typeof refreshSystemTabBody === 'function') refreshSystemTabBody();
        });
      }
      if (typeof DB.listenToExamSchedules === 'function') {
        DB.listenToExamSchedules(d => { this.examSchedules = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
      if (typeof DB.listenToTermSettings === 'function') {
        DB.listenToTermSettings(d => { this.termSettings = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
      if (typeof DB.listenToApprovalHistory === 'function') {
        DB.listenToApprovalHistory(d => { this.approvalHistory = d; if (State.currentPage === 'dashboard') renderApp(); });
      }
    }
    if (typeof DB.listenToTasks === 'function') {
      DB.listenToTasks(d => { this.tasks = d; if (State.currentPage === 'dashboard') renderApp(); });
    }
    /* سجلات المستلمين هي حالة كل دارس في المهمة: بدونها الشاشة تعرض «قيد التنفيذ» أبدًا */
    if (typeof DB.listenToTaskRecipients === 'function') {
      DB.listenToTaskRecipients(d => { this.taskRecipients = d; if (State.currentPage === 'dashboard') renderApp(); });
    }
  }
};
