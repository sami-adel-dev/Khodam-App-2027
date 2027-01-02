/* ============================================================
   إعدادات النظام المركزية — SystemConfig
   كل قيمة هنا تُقرأ من AppData.settings أولاً، وإن لم تُضبط
   تعود إلى القيمة الافتراضية المكتوبة أدناه (وليست مثبتة في المنطق).
   بهذا يمكن للمسؤول المفوض تعديل كل المتغيرات من شاشة إدارة النظام
   دون أي تغيير في الكود.
   ============================================================ */

const SYSTEM_CONFIG_DEFAULTS = {
  serviceInfo: {
    serviceName: 'خدمة إعداد الخدام',
    centerName: 'نظام خدمة إعداد الخدام - كنيسة السيدة العذراء ومار يوحنا الحبيب - فيصل',
    slogan: '',
    academicYear: '2025 / 2026',
    serviceDay: 'السبت'
  },
  academicStructure: {
    studyBooks: [...STUDY_BOOKS],
    trainingYears: [...TRAINING_YEARS_DEFAULT],
    trainingBooks: { ...TRAINING_BOOKS },
    bookCycles: BOOK_CYCLES_DEFAULT.map(cycle => ({ id: cycle.id, name: cycle.name, books: cycle.books.slice() })),
    stages: [...STAGES_DEFAULT],
    schoolYears: [...SCHOOL_YEARS],
    classLetters: [...CLASS_LETTERS],
    batchStartYear: 2017
  },
  studentStatuses: [...STUDENT_STATUSES],
  // سياسة النجاح والاستكمال والتخرج (مستقلة عن سياسة الحضور)
  successPolicy: {
    minExamEntryPercent: 65,
    spiritualRequired: 65,
    minSubjectPass: 50,
    courseworkRequired: 55,
    subjectGradeBasis: 'exam',
    gradeGood: 65,
    gradeVeryGood: 75,
    gradeExcellent: 85,
    allowResearchCompensation: false,
    allowSubjectRetake: true,
    graduationBooks: [...STUDY_BOOKS]
  },
  // سياسة النوتة الروحية
  spiritualPolicy: {
    /* حد البنود اليومية بالأيام: محسوب من أيام الشهر (٦٥٪ × ٢٨ = ١٩) ما لم يكتب
       الأب الكاهن رقمًا بنفسه، فيصير dailyMinDaysOverride هو الحد. */
    recordDays: 19,
    dailyMinDaysOverride: null,
    confessionPerMonth: 1,
    communionPerMonth: 2,
    /* مراسي النوتة الروحية: الحد الأدنى = ٦٥٪، والسقف = ١٠٠٪ (بعدد المرات في الترم).
       المطلوب الشهري ثابت ولا يُرحَّل نقصه؛ الحد التراكمي هنا هو وحده ما يحكم الأهلية،
       ويختاره الأب الكاهن من الإعدادات. */
    confessionTermMin: 3,
    confessionTermFull: 6,
    communionTermMin: 12,
    communionTermFull: 24,
    // عدد الشهور المتتالية بعدم التقديم المؤكد التي تحرم من الامتحان
    nonSubmissionMonths: 3,
    // الموعد النهائي لتسجيل نوتة الشهر: يوم في الشهر التالي، وبعده يُفتح «عدم التقديم»
    noteDeadlineDay: 5,
    /* مقام البنود اليومية: أيام الشهر كما يضبطها الأب الكاهن (٢٨ افتراضيًا، ويجوز ٢٥
       أو ٢٩ أو ٣٠). النسبة = المسجَّل ÷ هذا العدد، وحد ٦٥٪ يُشتق منه. */
    dailyFullDays: 28
  },
  /* عدد دروس التحضير لكل ترم: يُحفظ لكل ترم على حدة (termId ← العدد ودرجة الدرس)،
     ويُثبَّت داخل لقطة الترم عند أول احتساب، فلا يتحرك حساب ترم سابق بعد تغييره. */
  courseworkLessonPolicy: {},
  // أوزان المواد داخل مجموع المادة (قابلة للتعديل من شاشة السياسات)
  gradingWeights: {
    regular: { attendance: 20, evaluations: 30, exam: 50 },
    hymns: { attendance: 20, evaluations: 20, exam: 60 }
  },
  // تحويل التأخير التراكمي إلى غياب
  delayPolicy: {
    delaysPerAbsence: 4
  },
  // أوضاع التشغيل المركزية وأعلام المزايا (يديرها المطور فقط)
  runtimeControls: {
    maintenanceMode: {
      enabled: false,
      message: 'النظام في وضع الصيانة حالياً، يرجى المحاولة لاحقاً.',
      updatedAt: '',
      updatedBy: ''
    },
    readOnlyMode: {
      enabled: false,
      message: 'النظام في وضع القراءة فقط حالياً؛ لا يمكن حفظ تعديلات جديدة.',
      updatedAt: '',
      updatedBy: ''
    },
    featureFlags: {
      enableReportsExport: true,
      enableExcelImport: true,
      enableBackupDelegation: true,
      enableStudentSelfView: true
    }
  }
};

const SystemConfig = {
  _settings() { return (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {}; },
  _merge(defaults, saved) {
    const output = { ...defaults };
    if (!saved || typeof saved !== 'object') return output;
    Object.keys(saved).forEach(key => {
      const value = saved[key];
      if (value === undefined || value === null) return;
      output[key] = (value && typeof value === 'object' && !Array.isArray(value) && defaults[key] && typeof defaults[key] === 'object' && !Array.isArray(defaults[key]))
        ? { ...defaults[key], ...value }
        : value;
    });
    return output;
  },
  service() {
    const s = this._settings();
    const info = s.serviceInfo || {};
    return this._merge(SYSTEM_CONFIG_DEFAULTS.serviceInfo, {
      serviceName: info.serviceName ?? s.serviceName,
      centerName: info.centerName ?? s.centerName,
      slogan: info.slogan ?? s.slogan,
      academicYear: info.academicYear ?? s.academicYear,
      serviceDay: info.serviceDay ?? s.serviceDay
    });
  },
  structure() {
    const s = this._settings();
    const saved = { ...(s.academicStructure || {}) };
    // توافق خلفي: مفاتيح قديمة مسطّحة
    if (!saved.studyBooks && Array.isArray(s.studyBooks) && s.studyBooks.length) saved.studyBooks = s.studyBooks;
    if (!saved.trainingBooks && s.trainingBooks) saved.trainingBooks = s.trainingBooks;
    return this._merge(SYSTEM_CONFIG_DEFAULTS.academicStructure, saved);
  },
  /* ============================================================
     القوائم المنسدلة: مصدر واحد لكل خيار في النماذج.
     ============================================================ */
  lookups() {
    const s = this._settings();
    return (s.lookups && typeof s.lookups === 'object') ? s.lookups : {};
  },
  lookupDefinition(key) {
    return (typeof LOOKUP_LISTS !== 'undefined' ? LOOKUP_LISTS : []).find(list => list.key === key) || null;
  },
  /* القائمة الحية: الخيارات الظاهرة، والمسحوبة التي تبقى على السجلات القديمة */
  lookup(key) {
    const definition = this.lookupDefinition(key);
    const saved = this.lookups()[key] || {};
    const active = Array.isArray(saved.active) ? saved.active.map(String).filter(Boolean)
      : (definition ? definition.defaults.map(String) : []);
    const retired = Array.isArray(saved.retired) ? saved.retired.map(String).filter(Boolean) : [];
    return { key, label: definition?.label || key, where: definition?.where || '', active, retired };
  },
  lookupActive(key) { return this.lookup(key).active; },
  books() {
    const fromLookup = this.lookupActive('books');
    if (fromLookup.length) return fromLookup;
    return this.structure().studyBooks?.length ? this.structure().studyBooks : [...STUDY_BOOKS];
  },
  trainingYears() {
    const fromLookup = this.lookupActive('trainingYears');
    if (fromLookup.length) return fromLookup;
    return this.structure().trainingYears?.length ? this.structure().trainingYears : [...TRAINING_YEARS_DEFAULT];
  },
  trainingBooks() { return this.structure().trainingBooks || { ...TRAINING_BOOKS }; },
  /* دورات الكتب من الإعدادات؛ وإن لم تُضبط بعد تعود إلى البذرة الأولى */
  bookCycles() { return this.cyclesFrom(this._settings()); },
  /* الدورات كما كانت في إعدادات بعينها (لقطة ترم، أو الإعدادات الحالية) */
  cyclesFrom(settings) {
    const structure = (settings && settings.academicStructure) || {};
    const list = structure.bookCycles !== undefined ? structure.bookCycles : (settings ? undefined : this.structure().bookCycles);
    const clean = (Array.isArray(list) ? list : []).filter(cycle => cycle && cycle.id && Array.isArray(cycle.books) && cycle.books.length);
    return clean.length ? clean.map(cycle => ({ id: String(cycle.id), name: String(cycle.name || cycle.id), books: cycle.books.slice() }))
      : BOOK_CYCLES_DEFAULT.map(cycle => ({ id: cycle.id, name: cycle.name, books: cycle.books.slice() }));
  },
  stages() { return this.structure().stages?.length ? this.structure().stages : [...STAGES_DEFAULT]; },
  schoolYears() {
    const fromLookup = this.lookupActive('schoolYears');
    if (fromLookup.length) return fromLookup;
    return this.structure().schoolYears?.length ? this.structure().schoolYears : [...SCHOOL_YEARS];
  },
  classLetters() {
    const fromLookup = this.lookupActive('classLetters');
    if (fromLookup.length) return fromLookup;
    return this.structure().classLetters?.length ? this.structure().classLetters : [...CLASS_LETTERS];
  },
  statuses() {
    const fromLookup = this.lookupActive('statuses');
    if (fromLookup.length) return fromLookup;
    const s = this._settings();
    return (Array.isArray(s.studentStatuses) && s.studentStatuses.length) ? s.studentStatuses : [...STUDENT_STATUSES];
  },
  /* مفتاح واحد لكل بوابة: نقاط الحضور = minExamEntryPercent، النوتة = spiritualRequired.
     المفتاحان القديمان (attendanceRequired و fulfillmentPercent) يبقيان مشتقّين للقراءة
     فقط حتى لا ينكسر كود قديم، ولا يمكن ضبطهما بقيمة تخالف المصدر. */
  _deriveGateAliases(successPolicy, spiritualPolicy) {
    const success = { ...(successPolicy || {}) };
    const spiritual = { ...(spiritualPolicy || {}) };
    const examGate = Number(success.minExamEntryPercent);
    if (Number.isFinite(examGate)) success.attendanceRequired = examGate;
    const noteGate = Number(success.spiritualRequired);
    if (Number.isFinite(noteGate)) spiritual.fulfillmentPercent = noteGate;
    /* البنود اليومية بمقام واحد: أيام الشهر التي يضبطها الأب الكاهن (٢٨ افتراضيًا،
       ويجوز ٢٥ أو ٢٩ أو ٣٠). وخط الحد الأدنى (٦٥٪) يُشتق من العدد نفسه ولا يُخزَّن
       رقمًا ثانيًا، فلو صار الشهر ٢٥ يومًا صار الخط ١٧ يومًا تلقائيًا.
       نفس الاشتقاق يجري على السياسة الحية وعلى سياسة الترم المجمّدة. */
    const gate = Math.max(0, Math.min(100, Number(spiritual.fulfillmentPercent) || 65));
    const fullDays = Math.max(1, Math.min(31, Number(spiritual.dailyFullDays) || 28));
    spiritual.dailyFullDays = fullDays;
    spiritual.fulfillmentPercent = gate;
    /* الحد المحسوب من أيام الشهر، وتجاوزه اليدوي إن وُجد. المتغيّر المخزَّن هو التجاوز
       وحده؛ فإن لم يوجد فالحد محسوب ويتبع أيام الشهر، وإن كُتب رقم صار هو الحد وثبت. */
    const derivedMinDays = Math.max(1, Math.ceil(gate / 100 * fullDays));
    const typed = Number(spiritual.dailyMinDaysOverride);
    const hasOverride = Number.isFinite(typed) && typed >= 1;
    spiritual.dailyMinDaysDerived = derivedMinDays;
    spiritual.dailyMinDaysOverride = hasOverride ? Math.max(1, Math.min(31, Math.round(typed))) : null;
    spiritual.recordDays = hasOverride ? spiritual.dailyMinDaysOverride : derivedMinDays;
    return { successPolicy: success, spiritualPolicy: spiritual };
  },
  /* إعدادات الترم المعتمدة: إن وُجدت لهذا الترم وثيقة معتمدة فهي النافذة،
     وإلا بقيت إعدادات النظام العامة. لا تُقرأ المسودة أبداً. */
  termSettingsRecord(termId, pinnedVersionId) {
    if (typeof TermSettings === 'undefined') return null;
    const id = termId || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
    if (!id) return null;
    if (typeof TermSettings.versionFor === 'function') return TermSettings.versionFor(id, pinnedVersionId);
    return null;
  },
  termSettingsOverlay(termId, pinnedVersionId) {
    const record = this.termSettingsRecord(termId, pinnedVersionId);
    if (!record || record.status !== 'approved') return null;
    const overlay = {};
    const put = (key, value) => { if (Number.isFinite(Number(value))) overlay[key] = Number(value); };
    put('minExamEntryPercent', record.examEntryPercent);
    put('spiritualRequired', record.spiritualPercent);
    put('courseworkRequired', record.yearWorksPercent);
    const sp = {};
    if (Number.isFinite(Number(record.confessionTermMin))) sp.confessionTermMin = Number(record.confessionTermMin);
    if (Number.isFinite(Number(record.communionTermMin))) sp.communionTermMin = Number(record.communionTermMin);
    if (Number.isFinite(Number(record.nonSubmissionMonths))) sp.nonSubmissionMonths = Number(record.nonSubmissionMonths);
    if (Number.isFinite(Number(record.noteDeadlineDay))) sp.noteDeadlineDay = Number(record.noteDeadlineDay);
    return {
      successPolicy: overlay,
      spiritualPolicy: sp,
      lessonsToPrepare: Number(record.lessonsToPrepare) || null,
      versionId: record.id || (typeof TermSettings.versionDocId === 'function' ? TermSettings.versionDocId(record.termId, record.version) : ''),
      version: record.version
    };
  },
  successPolicy() {
    const overlay = this.termSettingsOverlay() || {};
    const merged = this._merge(SYSTEM_CONFIG_DEFAULTS.successPolicy, { ...(this._settings().successPolicy || {}), ...(overlay.successPolicy || {}) });
    return this._deriveGateAliases(merged, {}).successPolicy;
  },
  // أوزان المادة: تُقرأ من الإعدادات، وترجع للافتراضي إن لم تُضبط. المجموع يُحسب دائمًا من الثلاثة.
  gradingWeights() {
    const saved = this._settings().gradingWeights || {};
    const def = SYSTEM_CONFIG_DEFAULTS.gradingWeights;
    const pick = (kind) => {
      const merged = { ...def[kind], ...(saved[kind] || {}) };
      const num = (value, fallback) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
      };
      const attendance = num(merged.attendance, def[kind].attendance);
      const evaluations = num(merged.evaluations, def[kind].evaluations);
      const exam = num(merged.exam, def[kind].exam);
      return { attendance, evaluations, exam, total: attendance + evaluations + exam };
    };
    return { regular: pick('regular'), hymns: pick('hymns') };
  },
  /* سياسة دروس التحضير لترم واحد كما حُفظت له. بلا مدخل = البند على عدده الافتراضي. */
  courseworkLessonPolicy(termId) {
    const key = String(termId || '');
    if (!key) return null;
    const map = this._settings().courseworkLessonPolicy || {};
    const entry = map[key];
    if (!entry || typeof entry !== 'object') {
      /* لا سياسة محفوظة لهذا الترم: عدد الدروس من إعدادات الترم المعتمدة إن وُجدت */
      const overlay = this.termSettingsOverlay(key);
      if (overlay && overlay.lessonsToPrepare) {
        return { occurrences: overlay.lessonsToPrepare, lessonMax: 10, updatedAt: '', updatedBy: '', updatedByName: '' };
      }
      return null;
    }
    const count = Number(entry.occurrences);
    const lessonMax = Number(entry.lessonMax);
    return {
      occurrences: Number.isFinite(count) && count >= 1 ? Math.round(count) : null,
      lessonMax: Number.isFinite(lessonMax) && lessonMax > 0 ? lessonMax : 10,
      updatedAt: entry.updatedAt || '',
      updatedBy: entry.updatedBy || '',
      updatedByName: entry.updatedByName || ''
    };
  },
  /* يطبّق سياسة دروس الترم على بنود أعمال السنة: العدد ودرجة الدرس فقط،
     ووزن البند نفسه (20%) لا يتغير. */
  withLessonPolicy(types, termId) {
    const list = Array.isArray(types) ? types : [];
    const policy = this.courseworkLessonPolicy(termId);
    if (!policy || !policy.occurrences) return list.map(item => ({ ...item }));
    return list.map(item => {
      const isLesson = (typeof CourseworkEngine !== 'undefined' && typeof CourseworkEngine.isLessonType === 'function')
        ? CourseworkEngine.isLessonType(item)
        : Number(item?.occurrences) > 1;
      return isLesson ? { ...item, occurrences: policy.occurrences, lessonMax: policy.lessonMax } : { ...item };
    });
  },
  spiritualPolicy() {
    const overlay = this.termSettingsOverlay() || {};
    const merged = this._merge(SYSTEM_CONFIG_DEFAULTS.spiritualPolicy, { ...(this._settings().spiritualPolicy || {}), ...(overlay.spiritualPolicy || {}) });
    return this._deriveGateAliases(this.successPolicy(), merged).spiritualPolicy;
  },
  delayPolicy() { return this._merge(SYSTEM_CONFIG_DEFAULTS.delayPolicy, this._settings().delayPolicy); },
  /* جدول بونص تسميع مسابقة المزامير: شرائح بشهور التسميع، تُحسب آليًا من تاريخ التسميع. */
  psalmsSchedule() {
    const saved = this._settings().courseworkPsalmsSchedule;
    const list = (Array.isArray(saved) && saved.length)
      ? saved
      : (typeof PSALMS_BONUS_SCHEDULE_DEFAULT !== 'undefined' ? PSALMS_BONUS_SCHEDULE_DEFAULT : []);
    return list
      .map(item => ({ throughRecitationMonth: Number(item?.throughRecitationMonth) || 0, percent: Number(item?.percent) || 0, label: String(item?.label || '') }))
      .filter(item => item.throughRecitationMonth >= 1 && item.throughRecitationMonth <= 24)
      .sort((a, b) => a.throughRecitationMonth - b.throughRecitationMonth);
  },

  /* شهر بداية التسميع داخل الترم: الثاني افتراضيًا (أغسطس أو فبراير)، وقابل للتغيير من الإعدادات. */
  psalmsStartTermMonth() {
    const value = Number(this._settings().courseworkPsalmsStartTermMonth);
    if (value >= 1 && value <= 12) return value;
    return typeof PSALMS_BONUS_START_TERM_MONTH !== 'undefined' ? PSALMS_BONUS_START_TERM_MONTH : 2;
  },
  runtimeControls() {
    const saved = this._settings().runtimeControls || {};
    const def = SYSTEM_CONFIG_DEFAULTS.runtimeControls;
    return {
      maintenanceMode: { ...def.maintenanceMode, ...(saved.maintenanceMode || {}) },
      readOnlyMode: { ...def.readOnlyMode, ...(saved.readOnlyMode || {}) },
      featureFlags: { ...def.featureFlags, ...(saved.featureFlags || {}) }
    };
  },
  isMaintenanceMode() { return this.runtimeControls().maintenanceMode?.enabled === true; },
  isReadOnlyMode() { return this.runtimeControls().readOnlyMode?.enabled === true; },
  featureFlag(key, fallback = true) {
    const flags = this.runtimeControls().featureFlags || {};
    return Object.prototype.hasOwnProperty.call(flags, key) ? Boolean(flags[key]) : Boolean(fallback);
  },
  inspectSettingEntries() {
    const s = this._settings();
    const svc = this.service();
    const rc = this.runtimeControls();
    const def = SYSTEM_CONFIG_DEFAULTS;
    const src = (hasSaved) => hasSaved ? 'Firestore (settings/main)' : 'القيمة الافتراضية (SystemConfig)';
    return [
      { key: 'serviceInfo.centerName', label: 'اسم النظام والكنيسة', currentValue: svc.centerName, defaultValue: def.serviceInfo.centerName, source: src(Boolean(s.serviceInfo?.centerName || s.centerName)) },
      { key: 'serviceInfo.academicYear', label: 'السنة الدراسية', currentValue: svc.academicYear, defaultValue: def.serviceInfo.academicYear, source: src(Boolean(s.serviceInfo?.academicYear || s.academicYear)) },
      { key: 'currentTerm', label: 'الترم الحالي', currentValue: s.currentTerm || 'الترم الأول', defaultValue: 'الترم الأول', source: src(Boolean(s.currentTerm)) },
      { key: 'successPolicy.minExamEntryPercent', label: 'الحد الأدنى لدخول الامتحان (%)', currentValue: this.successPolicy().minExamEntryPercent, defaultValue: def.successPolicy.minExamEntryPercent, source: src(s.successPolicy?.minExamEntryPercent !== undefined) },
      { key: 'successPolicy.spiritualRequired', label: 'الحد الأدنى للنوتة الروحية لدخول الامتحان (%)', currentValue: this.successPolicy().spiritualRequired, defaultValue: def.successPolicy.spiritualRequired, source: src(s.successPolicy?.spiritualRequired !== undefined) },
      { key: 'successPolicy.subjectGradeBasis', label: 'أساس درجة المادة', currentValue: this.successPolicy().subjectGradeBasis, defaultValue: def.successPolicy.subjectGradeBasis, source: src(s.successPolicy?.subjectGradeBasis !== undefined) },
      { key: 'successPolicy.minSubjectPass', label: 'الحد الأدنى للنجاح في المادة (%)', currentValue: this.successPolicy().minSubjectPass, defaultValue: def.successPolicy.minSubjectPass, source: src(s.successPolicy?.minSubjectPass !== undefined) },
      { key: 'delayPolicy.delaysPerAbsence', label: 'عدد التأخيرات لكل غياب', currentValue: this.delayPolicy().delaysPerAbsence, defaultValue: def.delayPolicy.delaysPerAbsence, source: src(s.delayPolicy?.delaysPerAbsence !== undefined) },
      { key: 'runtimeControls.maintenanceMode.enabled', label: 'وضع الصيانة', currentValue: rc.maintenanceMode.enabled, defaultValue: def.runtimeControls.maintenanceMode.enabled, source: src(s.runtimeControls?.maintenanceMode?.enabled !== undefined) },
      { key: 'runtimeControls.readOnlyMode.enabled', label: 'وضع القراءة فقط', currentValue: rc.readOnlyMode.enabled, defaultValue: def.runtimeControls.readOnlyMode.enabled, source: src(s.runtimeControls?.readOnlyMode?.enabled !== undefined) }
    ];
  },

  // ============================================================
  // هوية من نفّذ: الاسم والدور والحساب تُحفظ لحظة الفعل، لا تُقرأ بعدها.
  // ============================================================
  /* كل اعتماد وكل تغيير في قيمة يُسجَّل بصاحبه كما كان اسمه ودوره في تلك اللحظة،
     لا كما يُقرأ من ملف المستخدم بعد سنين: الناس يغادرون والأسماء تتغير،
     والسجل المطبوع بعد سنتين يجب أن يقول من كان. الحساب (uid) يُحفظ مع الاسم للتحقق. */
  roleLabel(role) {
    const value = String(role || '').trim();
    if (!value) return '';
    if (typeof Helpers !== 'undefined' && typeof Helpers.getServantAdminRoleLabel === 'function') {
      const label = Helpers.getServantAdminRoleLabel(value);
      if (label && label !== '—') {
        const cleaned = String(label).replace(/^[^\u0621-\u064A]+/u, '').trim();
        return cleaned || value;
      }
    }
    return value;
  },
  actorStamp(actor) {
    const user = (typeof State !== 'undefined' && State.currentUser) ? State.currentUser : {};
    const data = (actor && typeof actor === 'object') ? actor : (user.data || {});
    const uid = String(data.uid || (typeof AuthManager !== 'undefined' ? (AuthManager.currentUid || '') : '') || user.uid || data.id || '');
    const name = String(data.name || data.fullName || data.displayName || data.email || '');
    const role = String(data.role || user.role || '');
    return { uid, name, role, roleLabel: this.roleLabel(role), at: new Date().toISOString() };
  },
  /* بصمة آخر من عدّل الإعدادات، تُحفظ مع الإعدادات نفسها. */
  stampSettings(settings, actor) {
    const a = this.actorStamp(actor);
    const base = settings || {};
    return {
      ...base,
      settingsMeta: {
        ...(base.settingsMeta || {}),
        updatedBy: a.name, updatedById: a.uid, updatedByRole: a.role, updatedByRoleLabel: a.roleLabel, updatedAt: a.at
      }
    };
  },
  // ============================================================
  // لقطات الإعدادات لكل ترم: تحمي نتائج الترمات السابقة من إعادة
  // الحساب عند تعديل المناهج أو الأوزان أو السياسات لاحقًا.
  // ============================================================
  termSnapshots() {
    const s = this._settings();
    return (s.termSnapshots && typeof s.termSnapshots === 'object') ? s.termSnapshots : {};
  },
  termSnapshot(termId) { return this.termSnapshots()[String(termId)] || null; },
  /* سجل إغلاق الترم: يُكتب مع لقطة الإغلاق في settings/main، ويُقرأ منه
     هل أُغلق الترم فعلًا ومن أغلقه ومتى وبأي إصدار سياسة. */
  termClosures() {
    const s = this._settings();
    return (s.termClosures && typeof s.termClosures === 'object') ? s.termClosures : {};
  },
  termClosure(termId) { return this.termClosures()[String(termId)] || null; },
  termClosed(termId) {
    const closure = this.termClosure(termId);
    return Boolean(closure && closure.closedAt);
  },
  /* هل يوجد في هذا الترم نتيجة معتمدة؟ بعد الاعتماد لا تُمس لقطة الترم:
     أي تعديل على النسب يسري على الترم الجاري أو القادم، لا على المنشور. */
  termHasApprovedResults(termId) {
    const list = (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [];
    return list.some(student => (Array.isArray(student.academicTerms) ? student.academicTerms : [])
      .some(record => record && String(record.termId) === String(termId) && String(record.resultStatus) === 'approved'));
  },
  /* هل انتهى الترم؟ عليه يقوم تجميد لقطته فلا تتأثر بقائمة مواد اليوم */
  termEnded(termId) {
    const s = this._settings();
    const catalog = Array.isArray(s.termCatalog) ? s.termCatalog : [];
    const period = catalog.find(item => item && String(item.id) === String(termId));
    if (!period || !period.endDate) return false;
    const end = Date.parse(`${String(period.endDate).slice(0, 10)}T23:59:59`);
    return Number.isFinite(end) ? Date.now() > end : false;
  },
  /* مواد الترم: قائمة الترم نفسه إن كانت لقطته موجودة، وإلا القائمة الحالية.
     ترم بلا قائمة بعد (لم تبدأ لقطته) يأخذ القائمة الحالية كما هي. */
  subjectsForTerm(termId) {
    const snapshot = termId ? this.termSnapshot(termId) : null;
    const list = snapshot && Array.isArray(snapshot.subjects) ? snapshot.subjects : null;
    if (list && list.length) return list.map(item => ({ ...item }));
    return (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects)) ? AppData.subjects.map(item => ({ ...item })) : [];
  },
  /* إصدار السياسة لهذا الترم: إصدار محفوظ في اللقطة، أو مشتق من إعدادات
     الترم المعتمدة، أو من الإعدادات الحية. نواة نقية: لا تلمس بيانات هنا. */
  policyVersionFor(termId, source = null, meta = {}) {
    if (typeof PolicyVersion === 'undefined') return null;
    const src = source || {};
    if (src.policyVersion && src.policyVersion.policyVersionId) return src.policyVersion;
    const snap = termId ? this.termSnapshot(termId) : null;
    if (snap && snap.policyVersion && snap.policyVersion.policyVersionId && meta.preferSnapshot !== false && !src.policyVersionId) {
      return snap.policyVersion;
    }
    const record = meta.record !== undefined ? meta.record : (termId ? this.termSettingsRecord(termId) : null);
    const info = { ...meta };
    if (record) info.record = record;
    if (info.frozen === undefined) info.frozen = Boolean(src.frozen || meta.frozen);
    return PolicyVersion.fromPolicy(termId, src, info);
  },
  _withPolicyVersion(result, pv) {
    if (!pv) return result;
    result.policyVersionId = pv.policyVersionId;
    result.policyFingerprint = pv.fingerprint;
    result.policyVersion = pv;
    return result;
  },
  /* بناء لقطة سياسة ترم: إما من الإعدادات الحالية (وقت الحفظ)
     أو من القيم التي حُكم بها فعلًا (`policyUsed` في سجل الاحتساب) وقت الاعتماد. */
  buildTermSnapshot(termId, options = {}) {
    const s = options.settings || this._settings();
    const used = options.policyUsed || null;
    const catalog = Array.isArray(s.termCatalog) ? s.termCatalog : [];
    const period = catalog.find(item => item && String(item.id) === String(termId)) || (used && used.termPeriod) || null;
    const gates = this._deriveGateAliases(
      this._merge(SYSTEM_CONFIG_DEFAULTS.successPolicy, s.successPolicy),
      this._merge(SYSTEM_CONFIG_DEFAULTS.spiritualPolicy, s.spiritualPolicy)
    );
    const successPolicy = used ? { ...(used.successPolicy || {}) } : gates.successPolicy;
    const spiritualPolicy = used ? { ...(used.spiritualPolicy || {}) } : gates.spiritualPolicy;
    const delayPolicy = used ? { ...(used.delayPolicy || {}) } : this._merge(SYSTEM_CONFIG_DEFAULTS.delayPolicy, s.delayPolicy);
    const psalmsSchedule = used ? (used.psalmsSchedule || [])
      : ((Array.isArray(s.courseworkPsalmsSchedule) && s.courseworkPsalmsSchedule.length) ? s.courseworkPsalmsSchedule : this.psalmsSchedule());
    const gradingWeights = used ? { ...(used.gradingWeights || {}) } : ((s.gradingWeights && s.gradingWeights.regular) ? s.gradingWeights : this.gradingWeights());
    const courseworkTypes = used ? (used.courseworkTypes || [])
      : this.withLessonPolicy((Array.isArray(s.courseworkTypes) && s.courseworkTypes.length) ? s.courseworkTypes : (typeof CourseworkEngine !== 'undefined' ? CourseworkEngine.types() : []), termId);
    const courseworkBonus = used ? (used.courseworkBonus || [])
      : ((Array.isArray(s.courseworkBonus) && s.courseworkBonus.length) ? s.courseworkBonus : (typeof CourseworkEngine !== 'undefined' ? CourseworkEngine.bonusItems() : []));
    const label = [period?.studyBook, period?.termLabel, period?.academicYear].filter(Boolean).join(' — ') || String(termId);
    const actor = this.actorStamp(options.actor);
    const snapshot = {
      termId: String(termId),
      capturedAt: actor.at,
      capturedBy: actor.name,
      capturedById: actor.uid,
      capturedByRole: actor.role,
      capturedByRoleLabel: actor.roleLabel,
      settingsVersion: s.settingsVersion || '1.0',
      source: options.source || 'manual',
      label,
      totalWeeks: Number(used ? used.totalWeeks : s.totalWeeks) || 0,
      totalLectures: Number(used ? used.totalLectures : s.totalLectures) || 0,
      /* محاضرات الأسبوع إعداد لكل ترم (افتراضيه درسان)، والأسابيع المستثناة
         تواريخ أيام خدمة لا تُحتسب. كلاهما يُجمَّد في اللقطة فلا يتحرك به ترم مضى. */
      lecturesPerWeek: Number(used ? used.lecturesPerWeek : (period?.lecturesPerWeek ?? 2)) || 2,
      excludedWeeks: [...((used ? used.excludedWeeks : period?.excludedWeeks) || [])],
      /* منهج الترم كما اعتُمد: إضافة مادة للمكتبة لاحقًا لا تُدخلها في ترم مضى */
      curriculum: [...((used ? used.curriculum : period?.curriculum) || [])],
      /* مصفوفة المادة × الكتاب كما اعتُمدت: تعديلها لاحقًا لا يغيّر ترمًا مضى */
      curriculumMatrix: JSON.parse(JSON.stringify((used ? used.curriculumMatrix : period?.curriculumMatrix) || {})),
      totalEvaluations: Number(used ? used.totalEvaluations : s.totalEvaluations) || 0,
      attendancePoliciesByTerm: { ...((used ? used.attendancePoliciesByTerm : s.attendancePoliciesByTerm) || {}) },
      termPeriod: period ? {
        id: period.id, studyBook: period.studyBook || '', academicYear: period.academicYear || '',
        termLabel: period.termLabel || '', startDate: period.startDate || '', endDate: period.endDate || ''
      } : null,
      /* هل كان هذا الترم هو الجاري وقت اللقطة */
      running: Boolean(period && String(period.id) === String(s.activeTermId || '')),
      /* شكل دورات الكتب وقت اللقطة: تعديل الدورة لاحقًا لا يغيّر ترمًا مضى */
      bookCycles: this.cyclesFrom(s).map(cycle => ({ id: cycle.id, name: cycle.name, books: cycle.books.slice() })),
      subjects: (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects)) ? AppData.subjects : [],
      courseworkTypes: courseworkTypes.map(item => ({ ...item })),
      courseworkBonus: courseworkBonus.map(item => ({ ...item })),
      successPolicy: { ...successPolicy },
      spiritualPolicy: { ...spiritualPolicy },
      delayPolicy: { ...delayPolicy },
      psalmsSchedule: psalmsSchedule.map(item => ({ ...item })),
      courseworkPsalmsSchedule: psalmsSchedule.map(item => ({ ...item })),

      courseworkPsalmsStartTermMonth: (this._settings().courseworkPsalmsStartTermMonth ?? 1),
      gradingWeights: { ...gradingWeights }
    };
    if (typeof PolicyVersion !== 'undefined') {
      let version = null;
      if (used && used.policyVersion && used.policyVersion.policyVersionId) {
        version = used.policyVersion;
      } else if (used && used.policyVersionId && used.policyFingerprint) {
        version = PolicyVersion.fromPolicy(termId, {
          ...used,
          policyVersion: undefined,
          policyVersionId: used.policyVersionId,
          policyFingerprint: used.policyFingerprint
        }, { frozen: true });
        if (!version.policyVersionId) version = { ...version, policyVersionId: used.policyVersionId, fingerprint: used.policyFingerprint, payloadFingerprint: used.policyFingerprint };
      } else {
        const record = this.termSettingsRecord(termId);
        version = PolicyVersion.fromPolicy(termId, snapshot, {
          frozen: true,
          record,
          source: options.source || 'manual'
        });
      }
      if (version) {
        snapshot.policyVersionId = version.policyVersionId;
        snapshot.policyFingerprint = version.fingerprint;
        snapshot.policyVersion = version;
      }
    }
    return snapshot;
  },
  /* تُدمج لقطة سياسة الترم في كائن الإعدادات قبل حفظه: اللقطة تُحفظ مع الإعدادات نفسها.
     قبل اعتماد أي نتيجة في الترم تُحدَّث اللقطة (تسري على الترم الجاري)،
     وبعد الاعتماد لا تُمس (منع الأثر الرجعي). */
  snapshotInto(settings, actor) {
    const next = this.stampSettings(settings, actor);
    /* لكل ترم لقطته: تواريخه وشكل دوراته وهل كان جاريًا.
       الترم الذي اعتمد نتيجة لا تُمس لقطته أبدًا؛ والترم القادم يُحدَّث بتعديلات اليوم. */
    const catalog = Array.isArray(next.termCatalog) ? next.termCatalog : [];
    const termIds = catalog.map(item => item && item.id).filter(Boolean);
    const activeTermId = next.activeTermId || this._settings().activeTermId || (typeof TermPerformance !== 'undefined' ? TermPerformance.currentTermId() : '');
    if (activeTermId && !termIds.includes(activeTermId)) termIds.push(activeTermId);
    if (!termIds.length) return next;
    const snapshots = { ...(next.termSnapshots || this._settings().termSnapshots || {}) };
    const history = { ...(next.termSnapshotHistory || this._settings().termSnapshotHistory || {}) };
    termIds.forEach(termId => {
      if (this.termHasApprovedResults(termId)) return;
      /* ترم انتهى لا تُمس لقطته: قائمة مواده تبقى كما كانت، فلا يغيّرها تعديل اليوم */
      if (this.termEnded(termId)) return;
      const snapshot = this.buildTermSnapshot(termId, { source: 'settings-save', settings: next, actor });
      if (snapshots[termId]) history[termId] = [...(history[termId] || []), { ...snapshots[termId], archivedAt: new Date().toISOString() }];
      snapshots[termId] = snapshot;
    });
    return { ...next, termSnapshots: snapshots, termSnapshotHistory: history };
  },
  async saveTermSnapshot(snapshot, actor = {}) {
    if (!snapshot || !snapshot.termId) return { captured: false, reason: 'invalid' };
    const a = this.actorStamp(actor);
    snapshot = {
      ...snapshot,
      capturedBy: snapshot.capturedBy || a.name,
      capturedById: snapshot.capturedById || a.uid,
      capturedByRole: snapshot.capturedByRole || a.role,
      capturedByRoleLabel: snapshot.capturedByRoleLabel || a.roleLabel
    };
    const current = this._settings();
    const snapshots = { ...(current.termSnapshots || {}) };
    const history = { ...(current.termSnapshotHistory || {}) };
    if (snapshots[snapshot.termId]) {
      history[snapshot.termId] = [...(history[snapshot.termId] || []), { ...snapshots[snapshot.termId], archivedAt: new Date().toISOString() }];
    }
    snapshots[snapshot.termId] = snapshot;
    const next = { ...current, termSnapshots: snapshots, termSnapshotHistory: history };
    await DB.setSettingsConfirmed(next);
    if (typeof AppData !== 'undefined') AppData.settings = next;
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      await DB.addLog({
        action: 'تثبيت نسخة إعدادات ترم',
        details: `${snapshot.label} — ${snapshot.source === 'approval' ? 'لحظة الاعتماد' : 'مع حفظ الإعدادات'} • إصدار ${snapshot.settingsVersion}${snapshot.policyVersionId ? ` • سياسة ${snapshot.policyVersionId} (${snapshot.policyFingerprint})` : ''}${snapshot.capturedBy ? ` • ${snapshot.capturedBy}` : ''}`,
        snapshotTerm: snapshot.termId,
        policyVersionId: snapshot.policyVersionId || '',
        policyFingerprint: snapshot.policyFingerprint || '',
        actorName: snapshot.capturedBy || a.name,
        actorUid: snapshot.capturedById || a.uid,
        actorRole: snapshot.capturedByRole || a.role,
        actorRoleLabel: snapshot.capturedByRoleLabel || a.roleLabel
      });
    }
    if (typeof AuditEntry !== 'undefined' && typeof AuditEntry.append === 'function') {
      try {
        await AuditEntry.append(AuditEntry.build({
          actor: {
            uid: snapshot.capturedById || a.uid,
            name: snapshot.capturedBy || a.name,
            role: snapshot.capturedByRole || a.role,
            roleLabel: snapshot.capturedByRoleLabel || a.roleLabel
          },
          action: 'policy.snapshot',
          targetType: 'PolicyVersion',
          targetId: snapshot.policyVersionId || snapshot.termId,
          before: null,
          after: {
            termId: snapshot.termId,
            policyVersionId: snapshot.policyVersionId || '',
            fingerprint: snapshot.policyFingerprint || '',
            settingsVersion: snapshot.settingsVersion || '',
            source: snapshot.source || ''
          },
          reason: snapshot.source === 'approval' ? 'تثبيت إصدار السياسة لحظة الاعتماد' : 'تثبيت إصدار السياسة مع حفظ الإعدادات',
          at: snapshot.capturedAt || new Date().toISOString(),
          result: { captured: true }
        }));
      } catch (error) { console.error('تعذر كتابة قيد تدقيق السياسة', error); }
    }
    return { captured: true, snapshot };
  },
  /* تُستدعى لحظة الاعتماد: إن لم تكن للترم لقطة، تُثبَّت من القيم التي حُكم بها. */
  async ensureTermSnapshot(termId, policyUsed, actor = {}) {
    if (!termId) return { captured: false, reason: 'no-term' };
    if (this.termSnapshot(termId)) return { captured: false, reason: 'exists' };
    return this.saveTermSnapshot(this.buildTermSnapshot(termId, { source: 'approval', policyUsed }), actor);
  },
  // تُرجع سياسات وأوزان الترم: من اللقطة إن وُجدت، وإلا من الإعدادات الحالية
  /* إعدادات الترم المحلولة: لقطة ← تجاوز معتمد ← عام. كائن مجمّد يُسلَّم للمحركات،
     فلا يقرأ محرك إعداداً عاماً بينما يحكم على ترم سابق. */
  /* قاعدة منهج الترم: قائمة مسطحة (اختيارية) ومصفوفة مادة × كتاب (اختيارية).
     المصدر اللقطة إن كانت مجمّدة، وإلا اختيار الترم المسجَّل. الاثنان غائبان
     يعني «بلا منهج مسجَّل» — وكل المواد النشطة كما هي اليوم. */
  curriculumRule(termId) {
    const snap = termId ? this.termSnapshot(termId) : null;
    const snapFlat = (snap && Array.isArray(snap.curriculum) && snap.curriculum.length) ? snap.curriculum.map(String) : null;
    const snapMatrix = (snap && snap.curriculumMatrix && typeof snap.curriculumMatrix === 'object' && Object.keys(snap.curriculumMatrix).length)
      ? snap.curriculumMatrix : null;
    if (snapFlat || snapMatrix) return { flat: snapFlat, matrix: snapMatrix };
    if (!termId || typeof TermSettings === 'undefined') return null;
    let chosen = null;
    let matrix = null;
    try {
      if (typeof TermSettings.curriculumSelection === 'function') chosen = TermSettings.curriculumSelection(termId);
      if (typeof TermSettings.curriculumMatrixOf === 'function') matrix = TermSettings.curriculumMatrixOf(termId);
    } catch (_) { chosen = null; matrix = null; }
    const flat = (Array.isArray(chosen) && chosen.length) ? chosen.map(String) : null;
    const hasMatrix = Boolean(matrix && typeof matrix === 'object' && Object.keys(matrix).length);
    if (!flat && !hasMatrix) return null;
    return { flat, matrix: hasMatrix ? matrix : null };
  },
  /* منهج الترم كما يُقرأ في واجهة واحدة: مفاتيح المواد المسموحة لكتاب، أو null بلا منهج */
  curriculumFor(termId, book) {
    const rule = this.curriculumRule(termId);
    if (!rule) return null;
    if (!rule.matrix) return rule.flat ? rule.flat.slice() : null;
    if (!rule.flat) return null;
    return rule.flat.filter(key => !book || rule.matrix[key]?.[book] !== false);
  },
  liveSubjects() {
    const list = (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects)) ? AppData.subjects : [];
    return list.filter(subject => subject && subject.retired !== true);
  },
  /* تطبيق المنهج على قائمة مواد: مادة خارج منهج الترم — أو موقوفة لكتاب بعينه —
     لا تُقرأ. وبلا كتاب تُقبل المادة لو كانت نشطة في كتاب واحد على الأقل. */
  applyCurriculum(subjects, termId, book) {
    const rule = this.curriculumRule(termId);
    if (!rule || !Array.isArray(subjects) || !subjects.length) return subjects;
    const keyOf = item => String(item?.value || item?.id || item?.label || '');
    const allowed = item => {
      const key = keyOf(item);
      if (rule.flat && !rule.flat.includes(key)) return false;
      const row = rule.matrix ? rule.matrix[key] : null;
      if (!row) return true;
      if (book) return row[book] !== false;
      return Object.values(row).some(value => value !== false);
    };
    const kept = subjects.filter(allowed);
    /* لا نُفرغ القائمة: لو المفاتيح مختلفة كليًا نُبقي السلوك القديم بدل شاشة بلا مواد */
    return kept.length ? kept : subjects;
  },
  settingsFor(termId) {
    const base = (typeof SettingsRegistry !== 'undefined') ? SettingsRegistry.normalize(this._settings()) : { ...this._settings() };
    const snap = termId ? this.termSnapshot(termId) : null;
    const overlay = termId ? this.termSettingsOverlay(termId) : null;
    const resolved = { ...base };
    /* كائن محلول بالكامل: الافتراضي أولاً، فلا يصل إلى محرك كائن ناقص */
    resolved.successPolicy = this._merge(SYSTEM_CONFIG_DEFAULTS.successPolicy, resolved.successPolicy || {});
    resolved.spiritualPolicy = this._merge(SYSTEM_CONFIG_DEFAULTS.spiritualPolicy, resolved.spiritualPolicy || {});
    resolved.delayPolicy = this._merge(SYSTEM_CONFIG_DEFAULTS.delayPolicy, resolved.delayPolicy || {});
    resolved.gradingWeights = (resolved.gradingWeights && resolved.gradingWeights.regular) ? resolved.gradingWeights : this.gradingWeights();
    const applyOverlay = (source) => {
      if (!source) return;
      resolved.successPolicy = { ...(resolved.successPolicy || {}), ...(source.successPolicy || {}) };
      resolved.spiritualPolicy = { ...(resolved.spiritualPolicy || {}), ...(source.spiritualPolicy || {}) };
      if (source.lessonsToPrepare !== undefined && source.lessonsToPrepare !== null) resolved.lessonsToPrepare = source.lessonsToPrepare;
    };
    applyOverlay(overlay);
    if (snap) {
      /* اللقطة تعلو التجاوز: هي ما حُكم به فعلاً */
      if (snap.successPolicy) resolved.successPolicy = { ...(resolved.successPolicy || {}), ...snap.successPolicy };
      if (snap.spiritualPolicy) resolved.spiritualPolicy = { ...(resolved.spiritualPolicy || {}), ...snap.spiritualPolicy };
      if (snap.delayPolicy) resolved.delayPolicy = { ...(resolved.delayPolicy || {}), ...snap.delayPolicy };
      if (snap.gradingWeights) resolved.gradingWeights = { ...(resolved.gradingWeights || {}), ...snap.gradingWeights };
      if (Array.isArray(snap.courseworkTypes) && snap.courseworkTypes.length) resolved.courseworkTypes = snap.courseworkTypes.map(item => ({ ...item }));
      if (Array.isArray(snap.courseworkBonus) && snap.courseworkBonus.length) resolved.courseworkBonus = snap.courseworkBonus.map(item => ({ ...item }));
      if (Array.isArray(snap.psalmsSchedule) && snap.psalmsSchedule.length) resolved.courseworkPsalmsSchedule = snap.psalmsSchedule.map(item => ({ ...item }));
      if (Array.isArray(snap.subjects) && snap.subjects.length) resolved.subjects = snap.subjects.map(item => ({ ...item }));
      if (snap.totalWeeks !== undefined) resolved.totalWeeks = Number(snap.totalWeeks) || 0;
      if (snap.totalLectures !== undefined) resolved.totalLectures = Number(snap.totalLectures) || 0;
    }
    resolved.subjects = this.applyCurriculum(resolved.subjects, termId);
    resolved.termId = termId ? String(termId) : '';
    resolved.frozen = Boolean(snap);
    resolved.source = snap ? 'snapshot' : (overlay ? 'overlay' : 'global');
    const deepFreeze = value => {
      if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
      Object.values(value).forEach(deepFreeze);
      return Object.freeze(value);
    };
    return deepFreeze(resolved);
  },
  termPolicies(termId) {
    const currentTypes = () => (typeof CourseworkEngine !== 'undefined' ? CourseworkEngine.types() : []);
    const currentBonus = () => (typeof CourseworkEngine !== 'undefined' ? CourseworkEngine.bonusItems() : []);
    const s = this._settings();
    const catalogPeriod = Array.isArray(s.termCatalog) ? s.termCatalog.find(item => item && item.id === termId) : null;
    const snap = this.termSnapshot(termId);
    /* نفس المصدر الواحد داخل الترم: الحكم يُبنى على مفاتيح البوابة المشتقة
       من سياسة الترم نفسها (حية أو مجمّدة)، لا من الإعدادات الحية وقت العرض. */
    /* التجاوز المعتمد للترم يُطبَّق على المفتاح المطلوب نفسه، لا على الترم الجاري وحده */
    const overlay = this.termSettingsOverlay(termId);
    const liveSuccess = overlay ? { ...this.successPolicy(), ...(overlay.successPolicy || {}) } : this.successPolicy();
    const liveSpiritual = overlay ? { ...this.spiritualPolicy(), ...(overlay.spiritualPolicy || {}) } : this.spiritualPolicy();
    const gates = snap
      ? this._deriveGateAliases(this._merge(SYSTEM_CONFIG_DEFAULTS.successPolicy, snap.successPolicy), this._merge(SYSTEM_CONFIG_DEFAULTS.spiritualPolicy, snap.spiritualPolicy))
      : this._deriveGateAliases(this._merge(SYSTEM_CONFIG_DEFAULTS.successPolicy, liveSuccess), this._merge(SYSTEM_CONFIG_DEFAULTS.spiritualPolicy, liveSpiritual));
    if (!snap) {
      const live = {
        frozen: false,
        totalWeeks: Number(s.totalWeeks) || 0,
        totalLectures: Number(s.totalLectures) || 0,
        termPeriod: catalogPeriod || (s.termStart || s.termEnd ? { id: termId, startDate: s.termStart || '', endDate: s.termEnd || '' } : null),
        running: String(termId) === String(s.activeTermId || ''),
        bookCycles: this.cyclesFrom(s).map(cycle => ({ id: cycle.id, name: cycle.name, books: cycle.books.slice() })),
        successPolicy: gates.successPolicy,
        spiritualPolicy: gates.spiritualPolicy,
        delayPolicy: this.delayPolicy(),
        psalmsSchedule: this.psalmsSchedule(),
        gradingWeights: this.gradingWeights(),
        courseworkTypes: this.withLessonPolicy(currentTypes(), termId),
        courseworkBonus: currentBonus(),
        capturedBy: (s.settingsMeta || {}).updatedBy || '',
        capturedById: (s.settingsMeta || {}).updatedById || '',
        capturedByRole: (s.settingsMeta || {}).updatedByRole || '',
        capturedByRoleLabel: (s.settingsMeta || {}).updatedByRoleLabel || '',
        capturedAt: (s.settingsMeta || {}).updatedAt || '',
        /* ترم بلا لقطة: مكتبة المواد الحية بعد تطبيق منهجه */
        subjects: this.applyCurriculum(this.liveSubjects(), termId)
      };
      if (typeof PolicyVersion !== 'undefined') {
        this._withPolicyVersion(live, this.policyVersionFor(termId, live, { frozen: false }));
      }
      return live;
    }
    const frozen = {
      frozen: true,
      capturedAt: snap.capturedAt || '',
      capturedBy: snap.capturedBy || '',
      capturedById: snap.capturedById || '',
      capturedByRole: snap.capturedByRole || '',
      capturedByRoleLabel: snap.capturedByRoleLabel || '',
      settingsVersion: snap.settingsVersion || '',
      label: snap.label || '',
      totalWeeks: snap.totalWeeks !== undefined ? Number(snap.totalWeeks) : (Number(s.totalWeeks) || 0),
      totalLectures: snap.totalLectures !== undefined ? Number(snap.totalLectures) : (Number(s.totalLectures) || 0),
      termPeriod: snap.termPeriod || catalogPeriod || null,
      running: snap.running !== undefined ? Boolean(snap.running) : String(termId) === String(s.activeTermId || ''),
      bookCycles: (Array.isArray(snap.bookCycles) && snap.bookCycles.length ? snap.bookCycles : this.cyclesFrom(s))
        .map(cycle => ({ id: cycle.id, name: cycle.name, books: (cycle.books || []).slice() })),
      successPolicy: gates.successPolicy,
      spiritualPolicy: gates.spiritualPolicy,
      delayPolicy: this._merge(SYSTEM_CONFIG_DEFAULTS.delayPolicy, snap.delayPolicy),
      psalmsSchedule: (Array.isArray(snap.psalmsSchedule) && snap.psalmsSchedule.length) ? snap.psalmsSchedule : this.psalmsSchedule(),
      gradingWeights: (snap.gradingWeights && snap.gradingWeights.regular) ? snap.gradingWeights : this.gradingWeights(),
      courseworkTypes: (Array.isArray(snap.courseworkTypes) && snap.courseworkTypes.length) ? snap.courseworkTypes : currentTypes(),
      courseworkBonus: (Array.isArray(snap.courseworkBonus) && snap.courseworkBonus.length) ? snap.courseworkBonus : currentBonus(),
      /* بلا لقطة: مكتبة المواد الحية (بعد المنهج)، لا قائمة فارغة يملؤها المحرك
         من المكتبة كاملة فيتجاوز منهج الترم. */
      subjects: this.applyCurriculum(
        (Array.isArray(snap.subjects) && snap.subjects.length) ? snap.subjects : this.liveSubjects(),
        termId
      )
    };
    if (typeof PolicyVersion !== 'undefined') {
      let pv = (snap.policyVersion && snap.policyVersion.policyVersionId) ? snap.policyVersion : null;
      if (!pv && snap.policyVersionId && snap.policyFingerprint) {
        pv = {
          policyVersionId: snap.policyVersionId,
          termRef: String(termId),
          version: Number(snap.policyVersion && snap.policyVersion.version) || 1,
          effectiveFrom: snap.capturedAt || '',
          payload: PolicyVersion.normalizePolicy(frozen),
          fingerprint: snap.policyFingerprint,
          payloadFingerprint: snap.policyFingerprint,
          frozen: true,
          source: 'frozen'
        };
      }
      if (!pv) {
        /* لقطة قديمة بلا إصدار محفوظ: بصمة ثابتة من محتوى اللقطة وحده */
        pv = PolicyVersion.fromPolicy(termId, { ...frozen, frozen: true }, { frozen: true, version: 1, record: null });
      }
      this._withPolicyVersion(frozen, pv);
    }
    return frozen;
  },

  // ============================================================
  // سجل تغييرات القيم: أي قيمة تتغير تُكتب بقيمتها قبل وبعد وبصاحب التغيير.
  // ============================================================
  /* فرق القيم بين ما كان محفوظًا وما سيُحفظ: مسار كل قيمة وقيمتها قبل وبعد. */
  settingsDiff(before, after) {
    const out = [];
    const skip = new Set(['settingsMeta', 'termSnapshots', 'termSnapshotHistory', 'termClosures', 'settingsVersion', 'updatedAt', 'createdAt']);
    const norm = value => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'object') return JSON.stringify(value);
      return String(value);
    };
    const walk = (a, b, path) => {
      const aIsObj = Boolean(a) && typeof a === 'object';
      const bIsObj = Boolean(b) && typeof b === 'object';
      if (!aIsObj && !bIsObj) {
        if (norm(a) !== norm(b)) out.push({ path, from: a === undefined ? '' : a, to: b === undefined ? '' : b });
        return;
      }
      const keys = new Set([...(aIsObj ? Object.keys(a) : []), ...(bIsObj ? Object.keys(b) : [])]);
      keys.forEach(key => {
        if (skip.has(key)) return;
        walk(aIsObj ? a[key] : undefined, bIsObj ? b[key] : undefined, path ? `${path}.${key}` : key);
      });
    };
    walk(before || {}, after || {}, '');
    return out;
  },
  _settingLabel(path) {
    const key = String(path || '');
    const known = {
      termStart: 'بداية الترم', termEnd: 'نهاية الترم', totalWeeks: 'عدد أسابيع الترم',
      totalLectures: 'عدد المحاضرات', currentWeek: 'الأسبوع الحالي', totalEvaluations: 'عدد تقييمات أعمال السنة',
      activeTermId: 'الترم النشط', currentTerm: 'اسم الترم الحالي',
      'serviceInfo.serviceDay': 'يوم الخدمة', 'serviceInfo.centerName': 'اسم النظام والكنيسة',
      'serviceInfo.academicYear': 'السنة الدراسية',
      'successPolicy.minExamEntryPercent': 'حد الحضور لدخول الامتحان (%)',
      'successPolicy.spiritualRequired': 'حد النوتة الروحية لدخول الامتحان (%)',
      'successPolicy.courseworkRequired': 'حد أعمال السنة (%)',
      'successPolicy.minSubjectPass': 'حد النجاح في المادة (%)',
      'successPolicy.subjectGradeBasis': 'أساس درجة المادة',
      'successPolicy.gradeGood': 'حد جيد (%)', 'successPolicy.gradeVeryGood': 'حد جيد جدًا (%)',
      'successPolicy.gradeExcellent': 'حد امتياز (%)',
      'successPolicy.allowResearchCompensation': 'السماح بالتعويض بالبحث',
      'successPolicy.allowSubjectRetake': 'السماح بإعادة المادة',
      'spiritualPolicy.dailyFullDays': 'عدد أيام الشهر (١٠٠٪) — عليه تُقسم البنود اليومية',
      'spiritualPolicy.recordDays': 'حد البنود اليومية بالأيام',
      'spiritualPolicy.dailyMinDaysOverride': 'تجاوز يدوي لحد البنود اليومية (بالأيام)',
      'spiritualPolicy.confessionTermMin': 'الحد التراكمي للاعتراف في الترم (٦٥٪)',
      'spiritualPolicy.confessionTermFull': 'الاعتراف الكامل في الترم',
      'spiritualPolicy.nonSubmissionMonths': 'شهور عدم التقديم المتتالية للحرمان',
      'spiritualPolicy.noteDeadlineDay': 'الموعد النهائي لتسجيل نوتة الشهر (يوم من الشهر التالي)',
      'spiritualPolicy.confessionPerMonth': 'الاعتراف الشهري (هدف متابعة)',
      'spiritualPolicy.communionTermMin': 'حد التناول في الترم',
      'spiritualPolicy.communionTermFull': 'التناول الكامل في الترم',
      'spiritualPolicy.communionPerMonth': 'التناول الشهري',
      'delayPolicy.delaysPerAbsence': 'التأخيرات المسموحة لكل غياب',
      'gradingWeights.regular.attendance': 'وزن الحضور — مادة عادية',
      'gradingWeights.regular.evaluations': 'وزن أعمال السنة — مادة عادية',
      'gradingWeights.regular.exam': 'وزن الامتحان — مادة عادية',
      'gradingWeights.hymns.attendance': 'وزن الحضور — ألحان',
      'gradingWeights.hymns.evaluations': 'وزن أعمال السنة — ألحان',
      'gradingWeights.hymns.exam': 'وزن الامتحان — ألحان'
    };
    if (known[key]) return known[key];
    const item = /^(subjects|courseworkTypes|courseworkBonus|termCatalog)\.(\d+)\.(.+)$/.exec(key);
    if (item) {
      const section = { subjects: 'المادة', courseworkTypes: 'بند أعمال السنة', courseworkBonus: 'بند البونص', termCatalog: 'الترم' }[item[1]];
      const field = { label: 'الاسم', name: 'الاسم', max: 'الحد الأقصى', maxScore: 'الحد الأقصى', active: 'مفعّل', startDate: 'البداية', endDate: 'النهاية', termLabel: 'اسم الترم', studyBook: 'الكتاب', weight: 'الوزن', key: 'المفتاح' }[item[3]] || item[3];
      return `${section} #${Number(item[2]) + 1}: ${field}`;
    }
    /* الاسم العربي من سجل الإعدادات قبل الرجوع إلى المسار التقني */
    if (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.get === 'function') {
      const entry = SettingsRegistry.get(key.split('.')[0]);
      if (entry && entry.label) return entry.label;
    }
    return key;
  },
  /* تُستدعى بعد كل حفظ: سطر تدقيق واحد يحمل كل قيمة تغيّرت، قبلها وبعدها، وصاحبها.
     من هنا يُطبع «مين غيّر القيمة» بعد سنين، لا من ملف المستخدم الحالي. */
  async logSettingChanges(before, after, scope, actor) {
    const changes = this.settingsDiff(before, after);
    if (!changes.length) return { count: 0, entries: [] };
    const a = this.actorStamp(actor);
    const termId = String((after && after.activeTermId) || (before && before.activeTermId) || '');
    const entries = changes.slice(0, 80).map(item => ({
      path: item.path,
      label: this._settingLabel(item.path),
      from: (item.from && typeof item.from === 'object') ? JSON.stringify(item.from) : String(item.from === undefined ? '' : item.from),
      to: (item.to && typeof item.to === 'object') ? JSON.stringify(item.to) : String(item.to === undefined ? '' : item.to)
    }));
    const summary = entries.slice(0, 3).map(item => `${item.label}: ${item.from} ← ${item.to}`).join(' • ');
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      await DB.addLog({
        action: `تغيير قيم — ${scope}`,
        auditType: 'policy_change',
        scope, termId,
        changes: entries,
        changesCount: changes.length,
        actorName: a.name, actorUid: a.uid, actorRole: a.role, actorRoleLabel: a.roleLabel,
        at: a.at,
        details: `${changes.length} قيمة${summary ? ` — ${summary}` : ''}${changes.length > 3 ? ` — و${changes.length - 3} أخرى` : ''}`
      });
    }
    return { count: changes.length, entries };
  }
};
