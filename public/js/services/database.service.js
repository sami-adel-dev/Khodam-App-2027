const DB = {
  KEYS: { STUDENTS: 'habib_students', GRADUATES: 'habib_graduates', GRADUATION_REQUESTS: 'habib_graduation_requests', SERVANTS: 'habib_servants',
    PRIESTS: 'habib_priests', ADMINS: 'habib_admins', ATTENDANCE: 'habib_attendance',
    SERVANTS_ATTENDANCE: 'habib_servants_attendance',
    EVALUATIONS: 'habib_evaluations', EXAMS: 'habib_exams', NOTES: 'habib_notes',
    LOGS: 'habib_logs', SETTINGS: 'habib_settings', SESSION: 'habib_session',
    BACKUP_DELEGATIONS: 'habib_backup_delegations',
    FINAL_APPROVAL_DELEGATION: 'habib_final_approval_delegation',
    APPROVAL_REQUESTS: 'habib_approval_requests',
    APPROVAL_HISTORY: 'habib_approval_history',
    TERM_SETTINGS: 'habib_term_settings',
    EXAM_SCHEDULES: 'habib_exam_schedules' },

  /* ─── نطاق القراءة: من نوافذ التصريح إلى شرط في الاستعلام ───────────────
     القاعدة تفحص حقول المستند (classGroup / batchYear / subject / studentId)،
     واستعلام المجموعة كاملة لا يمكن إثباته لها فترفضه كله. فتُبنى الاستعلامات
     من مستند التصريح نفسه. المشغّل يقرأ كما كان، والخادم يقرأ ما فُتح له فقط. */
  _authDocCache: null,
  _scopeStudentIds: [],
  /* موارد لم تُمنح لها نافذة: ليست فشلًا، لكنها ليست «صفرًا» أيضًا — تُعلَن */
  outOfScope: [],

  /* أسماء عربية للأجزاء: الشريط يقول أي جزء فشل، لا «البيانات» جملة */
  READ_FAILURE_LABELS: {
    habib_students: 'ملفات الدارسين',
    habib_graduates: 'سجل الخريجين',
    habib_graduation_requests: 'طلبات التخرج',
    habib_attendance: 'الحضور',
    habib_servants_attendance: 'حضور الخدام',
    habib_evaluations: 'أعمال السنة',
    habib_exams: 'الامتحانات',
    habib_notes: 'النوتة الروحية',
    habib_servants: 'قائمة الخدام',
    habib_priests: 'دليل القيادة',
    habib_admins: 'دليل القيادة',
    habib_logs: 'سجل العمليات',
    habib_backup_delegations: 'تفويضات النسخ',
    settings: 'الإعدادات',
    settingsDrafts: 'مسودات الإعدادات',
    authorizationRequests: 'طلبات الصلاحيات',
    sensitiveAuditLogs: 'سجل التدقيق الحساس'
  },
  readFailureLabel(key) { return this.READ_FAILURE_LABELS[key] || String(key || ''); },
  /* أسماء الأجزاء بلا تكرار، بترتيب الفشل */
  readFailureLabels() {
    return [...new Set(this.readFailures.map(key => this.readFailureLabel(key)).filter(Boolean))];
  },
  outOfScopeLabels() {
    return [...new Set(this.outOfScope.map(key => this.readFailureLabel(key)).filter(Boolean))];
  },
  /* كل تحميل يبدأ من جديد: تصريح مقروء سابقًا قد يكون تغيّر */
  resetScopeCache() {
    this._authDocCache = null;
    this._scopeStudentIds = [];
    this.outOfScope.length = 0;
  },
  async _authorizationDoc() {
    const uid = AuthManager.currentUid || State.currentUser?.data?.uid || State.currentUser?.uid || '';
    if (!uid) return {};
    if (this._authDocCache && this._authDocCache.uid === uid) {
      if (this._authDocCache.failed) throw new Error('تعذر قراءة مستند التصريح');
      return this._authDocCache.data;
    }
    let data = {};
    let failed = false;
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.AUTHORIZATIONS, uid));
      data = snap && snap.exists() ? snap.data() : {};
    } catch (e) { failed = true; }
    this._authDocCache = { uid, data, failed };
    if (failed) throw new Error('تعذر قراءة مستند التصريح');
    return data;
  },
  /* إصلاح مرة واحدة عند التحميل: ملف قديم بلا currentBook لا يظهر لخادم
     مقيّد بكتاب، لأن استعلامه يسأل عن الحقل. من يملك الكتابة على ملفات
     الدارسين يثبّت المحسوب لها في دفعة واحدة، والكتابة لا تُنتظر التحميل. */
  _backfillCurrentBooks(students) {
    try {
      if (!Array.isArray(students) || !students.length) return;
      if (State.currentUser?.type === 'student') return;
      const canWrite = ScopeQuery.isOperator(State.currentUser?.data);
      if (!canWrite) return;
      const missing = students.filter(student => student && student.id && !student.currentBook);
      if (!missing.length) return;
      const batch = writeBatch(db);
      let pending = 0;
      missing.forEach(student => {
        const book = this.currentBookOf(student);
        if (!book) return;
        batch.set(doc(db, COLLECTIONS.STUDENTS, student.id), { currentBook: book, updatedAt: serverTimestamp() }, { merge: true });
        pending += 1;
      });
      if (!pending) return;
      batch.commit().catch(() => {});
    } catch (e) { /* الإصلاح ليس شرطًا للعرض */ }
  },

  /* مصادر القراءة لمجموعة: مصدر واحد للمشغّل، ولكل نافذة سارية مصدر مقيّد.
     قائمة فارغة = لا نافذة تفتح هذه المجموعة لهذا الدور. */
  async _scopedSources(collectionName, action = 'view') {
    const base = collection(db, collectionName);
    /* نسخة قديمة من loader.js على جهاز ما قد تحمّل هذا الملف بلا باني النطاق:
       ترجع القراءة لسلوكها السابق بدل أن يسقط التحميل كله. */
    if (typeof ScopeQuery === 'undefined' || !ScopeQuery || !ScopeQuery.SPECS) return [base];
    const spec = ScopeQuery.SPECS[collectionName];
    if (!spec) return [base];
    if (State.currentUser?.type === 'student') return [base];
    if (ScopeQuery.isOperator(State.currentUser?.data)) return [base];
    const authDoc = await this._authorizationDoc();
    const windows = ScopeQuery.windows(authDoc, spec.resource, action, Date.now());
    const plans = ScopeQuery.plans(collectionName, windows);
    return plans.map(constraints => constraints.length === 0
      ? base
      : query(base, ...constraints.map(constraint => where(constraint.field, 'in', constraint.values))));
  },
  _mergeSnapshots(snaps) {
    const byId = new Map();
    (snaps || []).forEach(snap => (snap && snap.docs ? snap.docs : []).forEach(entry => {
      byId.set(entry.id, { id: entry.id, ...entry.data() });
    }));
    return [...byId.values()];
  },
  /* دور بلا نافذة على هذا المورد: تُعلَن الحالة ولا يُطلب ما تُرفضه القاعدة */
  _outOfScope(key) {
    if (!this.outOfScope.includes(key)) this.outOfScope.push(key);
    return this._cacheGet(key);
  },

  /* الكتاب الحالي على ملف الدارس: القيمة المحسوبة من دورته وموضعه، لا حقل يدوي.
     الفلترة في القواعد على هذا الحقل، فبقاؤه قديمًا يعني نطاقًا غلطًا للخادم. */
  currentBookOf(student) {
    try {
      if (typeof Helpers === 'undefined' || typeof Helpers.currentBookState !== 'function') return '';
      const period = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.period === 'function')
        ? TermPerformance.period() : null;
      const state = Helpers.currentBookState(student || {}, period);
      return state && state.label ? String(state.label) : '';
    } catch (e) { return ''; }
  },
  /* تثبيت الكتاب المحسوب على ملف الدارس: يُستدعى بعد اعتماد الترم، ومن شاشة مراجعة الكتب */
  async syncStudentCurrentBook(studentId) {
    if (!studentId) return '';
    const snap = await getDoc(doc(db, COLLECTIONS.STUDENTS, studentId));
    if (!snap.exists()) return '';
    const data = snap.data() || {};
    const book = this.currentBookOf({ id: studentId, ...data });
    if (!book || book === String(data.currentBook || '')) return book;
    await updateDoc(doc(db, COLLECTIONS.STUDENTS, studentId), { currentBook: book, updatedAt: serverTimestamp() });
    return book;
  },

  _sanitizeCachePayload(key, data) {
    const sensitiveKeys = new Set([
      this.KEYS.STUDENTS, this.KEYS.GRADUATES, this.KEYS.SERVANTS,
      this.KEYS.PRIESTS, this.KEYS.ADMINS
    ]);
    if (!sensitiveKeys.has(key) || !Array.isArray(data)) return data;
    return data.map(item => {
      if (!item || typeof item !== 'object') return item;
      const { nationalId, password, initialPassword, mfaSecret, ...safeCopy } = item;
      return safeCopy;
    });
  },
  _cacheGet(key) { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return this._failed(); } },
  /* قراءة فشلت (شبكة، مانع، مهلة): تُعلَّم الحالة ويُعاد آخر ما حُفظ إن وُجد.
     لا تُعاد كـ«لا بيانات» ولا تُكتب صفرًا في شاشة. */
  /* سجل القراءات التي فشلت وعادت من الكاش: بدونه تُقرأ الشاشة صفرًا كأنه حقيقة. */
  readFailures: [],
  _markReadFailure(key) {
    const name = String(key || 'unknown');
    if (!this.readFailures.includes(name)) this.readFailures.push(name);
    if (typeof ConnectionState !== 'undefined' && typeof ConnectionState.markReadFailure === 'function') ConnectionState.markReadFailure();
  },
  _offline(key) { this._markReadFailure(key); return this._cacheGet(key); },
  _failed(key) { this._markReadFailure(key); return []; },
  _cacheSet(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(this._sanitizeCachePayload(key, data)));
    } catch (e) {}
  },

  async getStudents() {
    try {
      ConnectionState.setSyncing();
      const ref = collection(db, COLLECTIONS.STUDENTS);
      /* الدارس يقرأ مستنده وحده بشرط، وغيره يمر على نوافذ تصريحه */
      const sources = State.currentUser?.type === 'student'
        ? [query(ref, where('uid', '==', AuthManager.currentUid))]
        : await this._scopedSources(COLLECTIONS.STUDENTS);
      if (!sources.length) return this._outOfScope(this.KEYS.STUDENTS);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      const students = this._mergeSnapshots(snaps).filter(s => s.archived !== true);
      const scoped = typeof Helpers !== 'undefined' && Helpers.filterStudentsByScope
        ? Helpers.filterStudentsByScope(State.currentUser?.data, students)
        : students;
      this._backfillCurrentBooks(students);
      /* نطاق الدارسين هو مصدر نطاق السجلات: الحضور والتقييمات تُطلب بدارسي هذا النطاق */
      this._scopeStudentIds = students.map(student => student.id).filter(Boolean);
      this._cacheSet(this.KEYS.STUDENTS, scoped);
      ConnectionState.update(true);
      return scoped;
    } catch (e) { this._markReadFailure(this.KEYS.STUDENTS); return State.currentUser?.type === 'student' ? [] : this._cacheGet(this.KEYS.STUDENTS); }
  },
  async rankPopulationFromServer() {
    const snapshot = await getDocsFromServer(collection(db, COLLECTIONS.STUDENTS));
    return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
  },
  /* نشر لقطة ترتيب: نسخة خاصة داخل ملف كل دارس + مستند حالة للمشرفين يحتوي أعدادًا فقط.
     المستند المشترك لا يحمل اسمًا ولا درجة ولا مركزًا لأي دارس. */
  async storePublishedRanks(plan) {
    const publications = plan?.publications || [];
    if (!publications.length) throw new Error('لا توجد نتائج معتمدة للنشر');
    if (publications.length > 440) throw new Error('عدد الدارسين يتجاوز حد دفعة النشر الواحدة');
    const batch = writeBatch(db);
    const publishedAt = serverTimestamp();
    const approvedCount = plan.meta?.approved ?? publications.length;
    publications.forEach(item => {
      batch.set(doc(db, COLLECTIONS.STUDENTS, item.studentId, 'publishedRanks', encodeURIComponent(item.termId)), { ...item, approvedCount, publishedAt });
    });
    batch.set(doc(db, COLLECTIONS.RANK_PUBLICATIONS, encodeURIComponent(plan.meta.termId)), {
      ...plan.meta, approvedCount, publishedBy: State.currentUser?.data?.name || State.currentUser?.name || '—', publishedAt
    });
    await batch.commit();
    return { published: publications.length, meta: plan.meta };
  },
  async getOwnPublishedRank(studentId, termId) {
    const snap = await getDocFromServer(doc(db, COLLECTIONS.STUDENTS, studentId, 'publishedRanks', encodeURIComponent(termId)));
    return snap.exists() ? snap.data() : null;
  },
  async getRankPublication(termId) {
    const snap = await getDocFromServer(doc(db, COLLECTIONS.RANK_PUBLICATIONS, encodeURIComponent(termId)));
    return snap.exists() ? snap.data() : null;
  },
  _enrollmentGuard(student, patch) {
    if (typeof EnrollmentModel === 'undefined' || !EnrollmentModel) return;
    EnrollmentModel.assertStudent(student || {}, patch || {});
  },
  async addStudent(student) {
    if (!CodeGenerator.isValidStudentCode(student.id)) throw new Error('كود غير صالح');
    const allCodes = await this.getAllCodes();
    if (allCodes.has(student.id)) throw new Error('الكود مستخدم');
    this._enrollmentGuard({}, student);
    await setDoc(doc(db, COLLECTIONS.STUDENTS, student.id), { ...student, uid: student.uid || AuthManager.currentUid, createdAt: serverTimestamp() });
    const cache = this._cacheGet(this.KEYS.STUDENTS); cache.push(student);
    this._cacheSet(this.KEYS.STUDENTS, cache);
  },
  /* إعادة محاولة واحدة كافية غالبًا لانقطاع عابر؛ ولا تُعاد محاولة رفض الصلاحية. */
  _isTransient(error) {
    const code = String(error?.code || '');
    const message = String(error?.message || '');
    return ['unavailable', 'deadline-exceeded', 'cancelled', 'network-request-failed'].includes(code)
      || /ERR_BLOCKED_BY_CLIENT|Failed to fetch|NetworkError|Load failed/i.test(message);
  },
  async withRetry(run, attempts = 3, delays = [400, 1200]) {
    let lastError = null;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        lastError = error;
        if (!this._isTransient(error) || attempt === attempts - 1) break;
        const wait = delays[Math.min(attempt, delays.length - 1)];
        await new Promise(resolve => setTimeout(resolve, wait));
      }
    }
    throw lastError;
  },
  /* سجل الخريج التاريخي: كتابة في مجموعته بلا حساب دخول. */
  async saveGraduate(graduate) {
    if (!graduate || !graduate.id) throw new Error('سجل الخريج بلا كود.');
    const id = String(graduate.id);
    await this.withRetry(() => setDoc(doc(db, COLLECTIONS.GRADUATES, id), { ...graduate, updatedAt: serverTimestamp() }, { merge: true }));
    const cache = this._cacheGet(this.KEYS.GRADUATES);
    const index = cache.findIndex(item => String(item.id) === id);
    if (index >= 0) cache[index] = { ...cache[index], ...graduate };
    else cache.push(graduate);
    this._cacheSet(this.KEYS.GRADUATES, cache);
    return graduate;
  },
  async updateStudent(id, updates) {
    /* انقطاع عابر لا يعني فشل الحفظ: تُعاد المحاولة، ورفض الصلاحية لا يُعاد. */
    return this.withRetry(() => this._updateStudentOnce(id, updates));
  },
  async _updateStudentOnce(id, updates) {
    const historicalFields = ['academicRegistrations', 'bookAttempts', 'academicAttempts', 'academicRecords', 'transferHistory', 'academicDecisions'];
    const currentSnap = await getDoc(doc(db, COLLECTIONS.STUDENTS, id));
    const current = currentSnap.exists() ? currentSnap.data() : {};
    const safeUpdates = { ...updates };
    /* الكتاب المحسوب يُثبَّت مع كل حفظ لملف الدارس: الحفظ اليدوي والترقية
       يمرّان من هنا، فلا يبقى الحقل قديمًا بين اعتمادين. */
    const bookForSave = this.currentBookOf({ ...current, ...safeUpdates, id });
    if (bookForSave) safeUpdates.currentBook = bookForSave;
    historicalFields.forEach(field => {
      if (!Array.isArray(updates[field]) && !Array.isArray(current[field])) return;
      const merged = [...(Array.isArray(current[field]) ? current[field] : []), ...(Array.isArray(updates[field]) ? updates[field] : [])];
      safeUpdates[field] = [...new Map(merged.map((record, index) => [record.id || record.key || `${field}_${index}`, record])).values()];
    });
    if (typeof EnrollmentModel !== 'undefined' && EnrollmentModel) {
      if (updates.academicTerms !== undefined) EnrollmentModel.assertUniqueList(safeUpdates.academicTerms, 'academicTerms', id);
      if (updates.enrollments !== undefined) EnrollmentModel.assertUniqueList(safeUpdates.enrollments, 'enrollments', id);
    }
    await updateDoc(doc(db, COLLECTIONS.STUDENTS, id), { ...safeUpdates, updatedAt: serverTimestamp() });
    if (safeUpdates.status === 'خريج' || safeUpdates.isGraduate === true) {
      await setDoc(doc(db, COLLECTIONS.GRADUATES, id), {
        ...current, ...safeUpdates, id, isGraduate: true, archived: false, updatedAt: serverTimestamp()
      }, { merge: true });
    }
    const cache = this._cacheGet(this.KEYS.STUDENTS);
    const idx = cache.findIndex(s => s.id === id);
    if (idx !== -1) { cache[idx] = { ...cache[idx], ...safeUpdates }; this._cacheSet(this.KEYS.STUDENTS, cache); }
  },
  /* حد البيانات للتسجيل: مفتاح فريد (الدارس، الترم). أي استدعاء مباشر
     لتسجيل دارس في ترم له تسجيل قائم يُرفض برمز ENROLLMENT_EXISTS (INV-02). */
  async enrollStudent(studentId, enrollment = {}) {
    const ref = doc(db, COLLECTIONS.STUDENTS, studentId);
    return this.withRetry(() => runTransaction(db, async transaction => {
      const snap = await transaction.get(ref);
      if (!snap.exists()) {
        const error = new Error('الدارس غير موجود');
        error.code = 'not-found';
        throw error;
      }
      if (typeof EnrollmentModel === 'undefined' || !EnrollmentModel) throw new Error('نموذج التسجيل غير محمّل');
      const current = { ...(snap.data() || {}), id: studentId };
      const termId = enrollment.termId || (enrollment.term && enrollment.term.id) || '';
      const book = enrollment.book || enrollment.bookCode || (enrollment.term && enrollment.term.studyBook) || '';
      const result = EnrollmentModel.addEnrollment(current, enrollment.term || { id: termId, studyBook: book }, {
        ...enrollment,
        at: enrollment.at || new Date().toISOString()
      });
      if (!result.ok) {
        const error = new Error(result.message);
        error.code = result.code;
        error.termId = result.termId || '';
        throw error;
      }
      transaction.update(ref, {
        enrollments: result.student.enrollments,
        academicTerms: result.student.academicTerms,
        updatedAt: serverTimestamp()
      });
      return { ok: true, enrollment: result.enrollment, termRow: result.termRow };
    }));
  },
  /* إعادة كتاب عبر حد البيانات: القديم يُغلق «راسب» كاملًا والجديد محاولة جديدة */
  async repeatBook(studentId, options = {}) {
    const ref = doc(db, COLLECTIONS.STUDENTS, studentId);
    return this.withRetry(() => runTransaction(db, async transaction => {
      const snap = await transaction.get(ref);
      if (!snap.exists()) {
        const error = new Error('الدارس غير موجود');
        error.code = 'not-found';
        throw error;
      }
      if (typeof EnrollmentModel === 'undefined' || !EnrollmentModel) throw new Error('نموذج التسجيل غير محمّل');
      const current = { ...(snap.data() || {}), id: studentId };
      const result = EnrollmentModel.repeatBook(current, options);
      if (!result.ok) {
        const error = new Error(result.message);
        error.code = result.code || 'ENROLLMENT_BOOK_MISSING';
        throw error;
      }
      transaction.update(ref, {
        bookAttempts: result.attempts,
        enrollments: result.enrollments,
        updatedAt: serverTimestamp()
      });
      return result;
    }));
  },
  studentsWithoutBook(students = null, options = {}) {
    if (typeof EnrollmentModel === 'undefined' || !EnrollmentModel) return [];
    const list = Array.isArray(students) ? students
      : (typeof AppData !== 'undefined' && Array.isArray(AppData.students) ? AppData.students : []);
    const activeTermId = options.activeTermId
      || (typeof AppData !== 'undefined' && AppData.settings && AppData.settings.activeTermId) || '';
    return EnrollmentModel.studentsWithoutBook(list, { activeTermId });
  },
  async deleteStudent(id) {
    // أرشفة بدل الحذف النهائي: السجل يبقى للتاريخ ولا يُزال من قاعدة البيانات.
    // يتم تعطيل الحساب في users/{uid} أيضاً لمنع تسجيل الدخول (متوافق مع خطة Spark بدون Cloud Functions).
    await runTransaction(db, async (transaction) => {
      const studentRef = doc(db, COLLECTIONS.STUDENTS, id);
      const gradRef = doc(db, COLLECTIONS.GRADUATES, id);
      const studentSnap = await transaction.get(studentRef);
      const gradSnap = await transaction.get(gradRef);
      if (!studentSnap.exists() && !gradSnap.exists()) return;
      const student = studentSnap.exists() ? studentSnap.data() : gradSnap.data();
      const lifecycleActor = State.currentUser?.data || State.currentUser;
      if (typeof Helpers === 'undefined' || !Helpers.canArchiveOrRestore(lifecycleActor, student)) {
        const denied = new Error('غير مصرح بأرشفة هذا الحساب وفق قيود D2.');
        denied.code = 'permission-denied';
        throw denied;
      }
      let userSnap = null;
      const userRef = student?.uid ? doc(db, COLLECTIONS.USERS, student.uid) : null;
      if (userRef) userSnap = await transaction.get(userRef);
      if (studentSnap.exists()) {
        transaction.update(studentRef, {
          archived: true, archivedAt: serverTimestamp(),
          accountStatus: 'archived', active: false, updatedAt: serverTimestamp()
        });
      }
      if (gradSnap.exists()) {
        transaction.update(gradRef, {
          archived: true, archivedAt: serverTimestamp(),
          accountStatus: 'archived', active: false, updatedAt: serverTimestamp()
        });
      }
      if (userRef && userSnap?.exists()) {
        transaction.update(userRef, {
          active: false, accountStatus: 'archived', updatedAt: serverTimestamp()
        });
      }
    });
    this._cacheSet(this.KEYS.STUDENTS, this._cacheGet(this.KEYS.STUDENTS).filter(s => s.id !== id));
    this._cacheSet(this.KEYS.GRADUATES, this._cacheGet(this.KEYS.GRADUATES).filter(s => s.id !== id));
  },
  async restoreStudent(id) {
    // استرجاع الدارس من الأرشيف: إعادة تفعيل السجل والحساب في قاعدة البيانات فقط.
    await runTransaction(db, async (transaction) => {
      const studentRef = doc(db, COLLECTIONS.STUDENTS, id);
      const gradRef = doc(db, COLLECTIONS.GRADUATES, id);
      const studentSnap = await transaction.get(studentRef);
      const gradSnap = await transaction.get(gradRef);
      if (!studentSnap.exists() && !gradSnap.exists()) return;
      const student = studentSnap.exists() ? studentSnap.data() : gradSnap.data();
      const lifecycleActor = State.currentUser?.data || State.currentUser;
      if (typeof Helpers === 'undefined' || !Helpers.canArchiveOrRestore(lifecycleActor, student)) {
        const denied = new Error('غير مصرح باستعادة هذا الحساب وفق قيود D2.');
        denied.code = 'permission-denied';
        throw denied;
      }
      let userSnap = null;
      const userRef = student?.uid ? doc(db, COLLECTIONS.USERS, student.uid) : null;
      if (userRef) userSnap = await transaction.get(userRef);
      if (studentSnap.exists()) {
        transaction.update(studentRef, {
          archived: false, archivedAt: null,
          accountStatus: 'active', active: true, updatedAt: serverTimestamp()
        });
      }
      if (gradSnap.exists()) {
        transaction.update(gradRef, {
          archived: false, archivedAt: null,
          accountStatus: 'active', active: true, updatedAt: serverTimestamp()
        });
      }
      if (userRef && userSnap?.exists()) {
        transaction.update(userRef, {
          active: true, accountStatus: 'active', updatedAt: serverTimestamp()
        });
      }
    });
  },
  async getGraduates() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const sources = await this._scopedSources(COLLECTIONS.GRADUATES);
      if (!sources.length) return this._outOfScope(this.KEYS.GRADUATES);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      const data = this._mergeSnapshots(snaps).filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.GRADUATES, data);
      return data;
    } catch { return this._offline(this.KEYS.GRADUATES); }
  },
  listenToGraduates(cb) {
    return onSnapshot(collection(db, COLLECTIONS.GRADUATES), snap => {
      const d = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.GRADUATES, d);
      cb(d);
    }, () => {});
  },
  async generateStudentCode() { return CodeGenerator.generateUniqueCode('S', await this.getAllCodes()); },

  async getServants() {
    if (State.currentUser?.type === 'student') return [];
    try {
      ConnectionState.setSyncing();
      const snap = await getDocs(collection(db, COLLECTIONS.SERVANTS));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.SERVANTS, data);
      ConnectionState.update(true);
      return data;
    } catch (e) { this._markReadFailure(this.KEYS.SERVANTS); return this._cacheGet(this.KEYS.SERVANTS); }
  },
  async archiveManagedAccount({ collectionName = COLLECTIONS.SERVANTS, docId, uid = '' }) {
    await runTransaction(db, async (transaction) => {
      const profileRef = doc(db, collectionName, docId);
      const profileSnap = await transaction.get(profileRef);
      if (!profileSnap.exists()) return;
      const record = profileSnap.data();
      const lifecycleActor = State.currentUser?.data || State.currentUser;
      if (typeof Helpers === 'undefined' || !Helpers.canArchiveOrRestore(lifecycleActor, { ...record, role: record.role || '' })) {
        const denied = new Error('غير مصرح بأرشفة هذا الحساب وفق قيود D2.');
        denied.code = 'permission-denied';
        throw denied;
      }
      const targetUid = uid || record.uid || (collectionName !== COLLECTIONS.SERVANTS ? docId : '');
      const userRef = targetUid ? doc(db, COLLECTIONS.USERS, targetUid) : null;
      const authRef = targetUid ? doc(db, COLLECTIONS.AUTHORIZATIONS, targetUid) : null;
      const userSnap = userRef ? await transaction.get(userRef) : null;
      const authSnap = authRef ? await transaction.get(authRef) : null;

      transaction.update(profileRef, {
        archived: true, archivedAt: serverTimestamp(),
        accountStatus: 'archived', active: false, updatedAt: serverTimestamp()
      });
      if (userRef && userSnap?.exists()) {
        transaction.update(userRef, {
          active: false, accountStatus: 'archived', updatedAt: serverTimestamp()
        });
      }
      if (authRef && authSnap?.exists()) {
        transaction.set(authRef, {
          uid: targetUid, permissions: {}, version: 2, updatedAt: serverTimestamp()
        }, { merge: true });
      }
    });
  },
  async restoreManagedAccount({ collectionName = COLLECTIONS.SERVANTS, docId, uid = '' }) {
    await runTransaction(db, async (transaction) => {
      const profileRef = doc(db, collectionName, docId);
      const profileSnap = await transaction.get(profileRef);
      if (!profileSnap.exists()) return;
      const record = profileSnap.data();
      const lifecycleActor = State.currentUser?.data || State.currentUser;
      if (typeof Helpers === 'undefined' || !Helpers.canArchiveOrRestore(lifecycleActor, { ...record, role: record.role || '' })) {
        const denied = new Error('غير مصرح باستعادة هذا الحساب وفق قيود D2.');
        denied.code = 'permission-denied';
        throw denied;
      }
      const targetUid = uid || record.uid || (collectionName !== COLLECTIONS.SERVANTS ? docId : '');
      const userRef = targetUid ? doc(db, COLLECTIONS.USERS, targetUid) : null;
      const authRef = targetUid ? doc(db, COLLECTIONS.AUTHORIZATIONS, targetUid) : null;
      const userSnap = userRef ? await transaction.get(userRef) : null;
      const authSnap = authRef ? await transaction.get(authRef) : null;

      transaction.update(profileRef, {
        archived: false, archivedAt: null,
        accountStatus: 'active', active: true, updatedAt: serverTimestamp()
      });
      if (userRef && userSnap?.exists()) {
        transaction.update(userRef, {
          active: true, accountStatus: 'active', updatedAt: serverTimestamp()
        });
      }
      if (authRef && targetUid && typeof AuthorizationEngine !== 'undefined' && AuthorizationEngine.buildProjectionFromMatrix) {
        const proj = AuthorizationEngine.projectForRules(
          Array.isArray(record.roleAssignments) ? record.roleAssignments : [],
          { baseRole: record.role || 'servant' }
        );
        if (authSnap?.exists() || Object.keys(proj.permissions).length) {
          transaction.set(authRef, {
            uid: targetUid, permissions: proj.permissions, version: 2, computedAt: serverTimestamp(), updatedAt: serverTimestamp()
          }, { merge: true });
        }
      }
    });
  },
  async deleteServant(id) {
    // أرشفة بدل الحذف النهائي: يتم تعطيل الحساب وحفظ السجل تاريخياً.
    // يتم تحديث users/{uid} أيضاً لمنع تسجيل الدخول (متوافق مع خطة Spark).
    await runTransaction(db, async (transaction) => {
      const servantRef = doc(db, COLLECTIONS.SERVANTS, id);
      const servantSnap = await transaction.get(servantRef);
      if (!servantSnap.exists()) return;
      const servant = servantSnap.data();
      const lifecycleActor = State.currentUser?.data || State.currentUser;
      if (typeof Helpers === 'undefined' || !Helpers.canArchiveOrRestore(lifecycleActor, { ...servant, role: servant.role || 'servant' })) {
        const denied = new Error('غير مصرح بأرشفة هذا الحساب وفق قيود D2.');
        denied.code = 'permission-denied';
        throw denied;
      }
      const userRef = servant.uid ? doc(db, COLLECTIONS.USERS, servant.uid) : null;
      const authRef = servant.uid ? doc(db, COLLECTIONS.AUTHORIZATIONS, servant.uid) : null;
      const userSnap = userRef ? await transaction.get(userRef) : null;
      const authSnap = authRef ? await transaction.get(authRef) : null;
      transaction.update(servantRef, {
        archived: true, archivedAt: serverTimestamp(),
        accountStatus: 'archived', active: false, updatedAt: serverTimestamp()
      });
      if (userRef && userSnap?.exists()) {
        transaction.update(userRef, {
          active: false, accountStatus: 'archived', updatedAt: serverTimestamp()
        });
      }
      if (authRef && authSnap?.exists()) {
        transaction.set(authRef, {
          uid: servant.uid, permissions: {}, version: 2, updatedAt: serverTimestamp()
        }, { merge: true });
      }
    });
    this._cacheSet(this.KEYS.SERVANTS, this._cacheGet(this.KEYS.SERVANTS).filter(s => s.id !== id));
  },
  async restoreServant(id) {
    // استرجاع خادم إعداد خدام من الأرشيف: إعادة تفعيل السجل والحساب في قاعدة البيانات فقط.
    await this.restoreManagedAccount({ collectionName: COLLECTIONS.SERVANTS, docId: id });
  },
  async generateServantCode() { return CodeGenerator.generateUniqueCode('A', await this.getAllCodes()); },
  async getPriests() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.PRIESTS));
      const data = snap.docs.map(d => ({ id: d.id, uid: d.id, role: 'priest', collectionName: COLLECTIONS.PRIESTS, ...d.data() }))
        .filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.PRIESTS, data);
      return data;
    } catch { return this._offline(this.KEYS.PRIESTS); }
  },
  listenToPriests(cb) {
    return onSnapshot(collection(db, COLLECTIONS.PRIESTS), snap => {
      const d = snap.docs.map(x => ({ id: x.id, uid: x.id, role: 'priest', collectionName: COLLECTIONS.PRIESTS, ...x.data() }))
        .filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.PRIESTS, d);
      cb(d);
    }, () => {});
  },
  async updatePriest() {
    const denied = new Error('تعديل حساب الأب الكاهن غير متاح من التطبيق وفق D2.');
    denied.code = 'permission-denied';
    throw denied;
  },
  async getAdmins() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.ADMINS));
      const data = snap.docs.map(d => ({ id: d.id, uid: d.id, collectionName: COLLECTIONS.ADMINS, ...d.data() }))
        .filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.ADMINS, data);
      return data;
    } catch { return this._offline(this.KEYS.ADMINS); }
  },
  listenToAdmins(cb) {
    return onSnapshot(collection(db, COLLECTIONS.ADMINS), snap => {
      const d = snap.docs.map(x => ({ id: x.id, uid: x.id, collectionName: COLLECTIONS.ADMINS, ...x.data() }))
        .filter(s => s.archived !== true);
      this._cacheSet(this.KEYS.ADMINS, d);
      cb(d);
    }, () => {});
  },
  async updateAdmin(id, updates) {
    const actor = State.currentUser?.data || State.currentUser;
    if (typeof Helpers === 'undefined' || !Helpers.isFatherPriest(actor)) {
      const denied = new Error('تعديل حسابات القيادة مقصور على الأب الكاهن وفق D2.');
      denied.code = 'permission-denied';
      throw denied;
    }
    const safe = { ...updates };
    delete safe.role;
    delete safe.uid;
    await updateDoc(doc(db, COLLECTIONS.ADMINS, id), { ...safe, updatedAt: serverTimestamp() });
  },
  async getAuthorizationRequests() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.AUTHORIZATION_REQUESTS));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch { return this._failed(COLLECTIONS.AUTHORIZATION_REQUESTS); }
  },
  listenToAuthorizationRequests(cb) {
    return onSnapshot(collection(db, COLLECTIONS.AUTHORIZATION_REQUESTS), snap => {
      cb(snap.docs.map(x => ({ id: x.id, ...x.data() })));
    }, () => {});
  },
  async createAuthorizationRequest(payload) {
    const ref = doc(collection(db, COLLECTIONS.AUTHORIZATION_REQUESTS));
    await setDoc(ref, {
      ...payload,
      id: ref.id,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return ref.id;
  },
  async getAllCodes() {
    const codes = new Set();
    (await this.getStudents()).forEach(s => { codes.add(s.id); if (s.code) codes.add(s.code); });
    (await this.getGraduates()).forEach(s => { codes.add(s.id); if (s.code) codes.add(s.code); });
    (await this.getServants()).forEach(s => { if (s.code) codes.add(s.code); codes.add(s.id); });
    (await this.getAdmins()).forEach(s => { if (s.code) codes.add(s.code); });
    (await this.getPriests()).forEach(s => { if (s.code) codes.add(s.code); });
    return codes;
  },

  async getAttendance() {
    try {
      const ref = collection(db, COLLECTIONS.ATTENDANCE);
      const sources = State.currentUser?.type === 'student'
        ? [query(ref, where('studentId', '==', State.currentUser.data.id))]
        : await this._scopedSources(COLLECTIONS.ATTENDANCE);
      if (!sources.length) return this._outOfScope(this.KEYS.ATTENDANCE);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      const data = this._mergeSnapshots(snaps);
      this._cacheSet(this.KEYS.ATTENDANCE, data);
      return data;
    } catch { return State.currentUser?.type === 'student' ? this._failed(this.KEYS.ATTENDANCE) : this._offline(this.KEYS.ATTENDANCE); }
  },
  /* قواعد Firestore تسمح بعشر قراءات مستندات في الطلب الواحد، وحارس النتيجة
     المعتمدة يقرأ مستندًا لكل دارس في الكتابة. فتُقسَّم الكتابة الجماعية إلى
     دفعات لا تزيد على ثمانية دارسين، فيبقى حفظ الفصل كله عملية واحدة من الشاشة
     ودفعات صغيرة في الشبكة. */
  _chunkByStudents(records, size = 8) {
    const chunks = [];
    let current = [];
    let students = new Set();
    (Array.isArray(records) ? records : []).forEach(record => {
      const key = String(record.studentId || record.servantId || '');
      if (current.length && !students.has(key) && students.size >= size) {
        chunks.push(current);
        current = [];
        students = new Set();
      }
      current.push(record);
      students.add(key);
    });
    if (current.length) chunks.push(current);
    return chunks;
  },

  /* كتاب السجل من ترمه: دليل الترمات هو مصدره (settings.termCatalog)،
     فلا يُثبَّت رقم كتاب على سجل ولا على حساب. */
  bookForTerm(termId) {
    const id = String(termId || '');
    if (!id) return '';
    const catalog = (typeof AppData !== 'undefined' && AppData.settings && Array.isArray(AppData.settings.termCatalog))
      ? AppData.settings.termCatalog : [];
    const term = catalog.find(item => item && String(item.id) === id);
    return term && term.studyBook ? String(term.studyBook) : '';
  },
  /* حقل الكتاب يُضاف عند الكتابة فقط إذا عُرف، فلا يُمحى كتاب سجل قائم */
  _withBook(record) {
    const book = this.bookForTerm(record && record.termId);
    return book ? { ...record, book } : record;
  },

  async saveAttendanceBulk(records, changeRecords = [], actor = null) {
    const chunks = this._chunkByStudents(records);
    const corrections = Array.isArray(changeRecords) ? changeRecords : (changeRecords ? [changeRecords] : []);
    const who = actor || (typeof State !== 'undefined' ? State.currentUser : null);
    for (let index = 0; index < chunks.length; index += 1) {
      const batch = writeBatch(db);
      chunks[index].forEach(r => {
        const termSuffix = r.termId ? `_T${encodeURIComponent(r.termId)}` : '';
        const lectureSuffix = r.lecture ? `_L${r.lecture}` : '';
        const courseworkSuffix = r.courseworkType ? `_${r.courseworkType}` : '';
        const docId = `${r.studentId}${termSuffix}_W${r.week}_${r.type || 'attendance'}${lectureSuffix}${courseworkSuffix}`;
        batch.set(doc(db, COLLECTIONS.ATTENDANCE, docId), { ...this._withBook(r), recordedBy: AuthManager.currentUid, date: serverTimestamp() }, { merge: true });
      });
      /* سجلات التصحيح في الدفعة نفسها: حضور تغيّر بلا أثر لا يُقرأ بعد شهر */
      if (index === 0 && typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.appendTo === 'function') {
        corrections.forEach(payload => ChangeRecord.appendTo(batch, payload, who));
      }
      await batch.commit();
    }
  },

  /* مرآة حالة نتيجة الترم: تقرأها القواعد بدل قراءة ملف الدارس كله */
  async setTermResultStatus(studentId, termId, status, state, identity = {}) {
    if (!studentId || !termId) return;
    const payload = {
      studentId: String(studentId), termId: String(termId), status: String(status || 'not_created'), updatedAt: serverTimestamp()
    };
    if (state) payload.state = String(state);
    /* D2: هوية المحضّر/المراجع/المعتمِد تُكتب مع المرآة ليحرسها الخادم.
       الحقول الفارغة تمسح هوية الدورة السابقة بعد إعادة الاحتساب أو التصحيح. */
    const fields = ['preparedById', 'preparedBy', 'preparedByRole',
      'reviewedById', 'reviewedBy', 'reviewedByRole',
      'approvedById', 'approvedBy', 'approvedByRole',
      'preliminaryApprovedById', 'preliminaryApprovedBy'];
    fields.forEach(field => {
      if (identity && Object.prototype.hasOwnProperty.call(identity, field)) {
        payload[field] = String(identity[field] || '');
      }
    });
    await setDoc(doc(db, COLLECTIONS.TERM_RESULT_STATUS, `${studentId}__${termId}`), payload, { merge: true });
  },

  async getServantsAttendance() {
    if (State.currentUser?.type === 'student') return [];
    try {
      ConnectionState.setSyncing();
      const snap = await getDocs(collection(db, COLLECTIONS.SERVANTS_ATTENDANCE));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet(this.KEYS.SERVANTS_ATTENDANCE, data);
      ConnectionState.update(true);
      return data;
    } catch { return this._offline(this.KEYS.SERVANTS_ATTENDANCE); }
  },
  async saveServantsAttendanceBulk(records, changeRecords = [], actor = null) {
    const batch = writeBatch(db);
    records.forEach(r => {
      const termSuffix = r.termId ? `_T${encodeURIComponent(r.termId)}` : '';
      const lectureSuffix = r.lecture ? `_L${r.lecture}` : '';
      const docId = `${r.servantId}${termSuffix}_W${r.week}_servant_attendance${lectureSuffix}`;
      batch.set(doc(db, COLLECTIONS.SERVANTS_ATTENDANCE, docId), { ...r, recordedBy: AuthManager.currentUid, date: serverTimestamp() }, { merge: true });
    });
    /* حضور الخدام يُسجَّل بنفس شكل حضور الدارسين: التصحيح مع أثره في دفعة واحدة */
    const corrections = Array.isArray(changeRecords) ? changeRecords : (changeRecords ? [changeRecords] : []);
    if (typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.appendTo === 'function') {
      corrections.forEach(payload => ChangeRecord.appendTo(batch, payload, actor || (typeof State !== 'undefined' ? State.currentUser : null)));
    }
    await batch.commit();
  },

  async getVisitationNotes() {
    try {
      const ref = collection(db, COLLECTIONS.VISITATION_NOTES);
      const sources = State.currentUser?.type === 'student'
        ? [query(ref, where('studentId', '==', State.currentUser.data.id))]
        : await this._scopedSources(COLLECTIONS.VISITATION_NOTES);
      if (!sources.length) return this._outOfScope(this.KEYS.NOTES);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      const data = this._mergeSnapshots(snaps).filter(note => note.archived !== true);
      this._cacheSet(this.KEYS.NOTES, data);
      return data;
    } catch { return State.currentUser?.type === 'student' ? this._failed(this.KEYS.NOTES) : this._offline(this.KEYS.NOTES); }
  },
  /* إشعار داخل النظام: نفس شكل مجموعة notifications التي يقرأها شريط إشعارات الدارس. */
  async addNotification(notification) {
    /* قاعدة التنبيه: الدارس يُبلَّغ بما يقدر يفعله، والخادم بالمخالفة أو القرار.
       حكم على الدارس لا يُبلَّغ قبل اعتماد المسؤول — الحارس هنا لأن كل إشعار يمر منه. */
    if (notification && typeof NotificationRules !== 'undefined') {
      const recipient = notification.recipient === 'staff' || notification.toStaff === true ? 'staff' : 'student';
      const verdict = NotificationRules.allows(notification, recipient);
      if (!verdict.allowed) return null;
    }
    const ref = await addDoc(collection(db, COLLECTIONS.NOTIFICATIONS), { ...notification });
    const saved = { id: ref.id, ...notification };
    if (typeof AppData !== 'undefined') {
      AppData.notifications = [saved, ...(AppData.notifications || [])];
    }
    return saved;
  },
  /* دفعة إشعارات: تُكتب كلها في Firestore، ولا يُضاف منها شيء إلى الشاشة إلا بعد
     نجاح الكتابة. الإشعار الذي يظهر ثم يختفي بعد الريفريش أسوأ من عدم إشعار. */
  async pushNotifications(items) {
    const list = (Array.isArray(items) ? items : [items])
      .filter(item => item && item.id && item.recipientUid)
      .map(item => ({ ...item, id: String(item.id), recipientUid: String(item.recipientUid) }));
    if (!list.length) return [];
    if (typeof writeBatch !== 'function') throw new Error('لا يوجد اتصال بقاعدة البيانات: لم يُحفظ الإشعار.');
    try {
      for (let i = 0; i < list.length; i += 400) {
        const batch = writeBatch(db);
        list.slice(i, i + 400).forEach(item => batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, item.id), item, { merge: true }));
        await batch.commit();
      }
    } catch (error) {
      throw new Error(`تعذر حفظ الإشعار: ${error?.message || 'خطأ غير معروف'}`);
    }
    if (typeof AppData !== 'undefined') {
      AppData.notifications = [...list, ...(AppData.notifications || []).filter(existing => !list.some(item => item.id === existing.id))];
    }
    return list;
  },

  /* تعليم إشعار مقروءًا: القواعد تسمح للمستلم وحده بتعديل readAt وstatus في مستنده. */
  async markNotificationRead(id, readAt) {
    if (!id) return;
    await updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, String(id)), {
      readAt: readAt || new Date().toISOString(),
      status: 'read'
    });
  },
  async addVisitationNote(note) {
    const ref = await addDoc(collection(db, COLLECTIONS.VISITATION_NOTES), { ...this._withBook(note), servantUid: AuthManager.currentUid, createdAt: serverTimestamp() });
    const saved = { id: ref.id, ...note };
    const cache = this._cacheGet(this.KEYS.NOTES); cache.push(saved);
    this._cacheSet(this.KEYS.NOTES, cache);
    return saved;
  },

  /* تذكير النوتة الروحية: سجل التذكير والإشعار في دفعة واحدة (إما الاثنان أو لا شيء).
     كتابة مرفوضة لا تترك إشعارًا بلا سجل، وإعادة المحاولة بعد فشل لا تنتج إشعارًا ثانيًا. */
  async sendSpiritualReminder({ note, notification }) {
    const notificationId = notification.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const batch = writeBatch(db);
    const noteRef = doc(collection(db, COLLECTIONS.VISITATION_NOTES));
    batch.set(noteRef, { ...note, servantUid: AuthManager.currentUid, createdAt: serverTimestamp() });
    batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notificationId), { ...notification, id: notificationId });
    await batch.commit();
    const savedNote = { id: noteRef.id, ...note };
    const cache = this._cacheGet(this.KEYS.NOTES); cache.push(savedNote);
    this._cacheSet(this.KEYS.NOTES, cache);
    const savedNotification = { id: notificationId, ...notification };
    if (typeof AppData !== 'undefined') {
      AppData.notifications = [savedNotification, ...(AppData.notifications || []).filter(item => item.id !== notificationId)];
    }
    return { note: savedNote, notification: savedNotification };
  },
  async updateVisitationNote(id, updates) {
    await updateDoc(doc(db, COLLECTIONS.VISITATION_NOTES, id), { ...updates, updatedAt: serverTimestamp() });
    const cache = this._cacheGet(this.KEYS.NOTES).map(n => n.id === id ? { ...n, ...updates } : n);
    this._cacheSet(this.KEYS.NOTES, cache);
  },
  async archiveVisitationNote(id) {
    await updateDoc(doc(db, COLLECTIONS.VISITATION_NOTES, id), {
      archived: true, archivedAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    this._cacheSet(this.KEYS.NOTES, this._cacheGet(this.KEYS.NOTES).filter(n => n.id !== id));
  },
  async deleteVisitationNote(id) { return this.archiveVisitationNote(id); },

  async getEvaluations() {
    try {
      const ref = collection(db, COLLECTIONS.EVALUATIONS);
      const sources = State.currentUser?.type === 'student'
        ? [query(ref, where('studentId', '==', State.currentUser.data.id))]
        : await this._scopedSources(COLLECTIONS.EVALUATIONS);
      if (!sources.length) return this._outOfScope(this.KEYS.EVALUATIONS);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      return this._mergeSnapshots(snaps);
    } catch { return State.currentUser?.type === 'student' ? this._failed(this.KEYS.EVALUATIONS) : this._offline(this.KEYS.EVALUATIONS); }
  },
  async saveEvaluationsBulk(records) {
    const chunks = this._chunkByStudents(records);
    for (const chunk of chunks) await this._saveEvaluationsChunk(chunk);
  },

  async _saveEvaluationsChunk(records) {
    const batch = writeBatch(db);
    records.forEach(r => {
      const termSuffix = r.termId ? `_T${encodeURIComponent(r.termId)}` : '';
      const courseworkSuffix = r.courseworkType ? `_${r.courseworkType}` : '';
      const deductionSuffix = r.isDeduction ? '_deduction' : '';
      /* درس التحضير يُخزَّن بعدد الدرس لا برقم الأسبوع: الأسبوع تاريخ إدخال لا هوية للدرس،
         فإعادة حفظ الدرس نفسه في أسبوع آخر لا تُنشئ سجلًا ثانيًا. */
      const slot = Number(r.lesson) >= 1 ? `_L${r.lesson}` : `_W${r.week}`;
      const docId = `${r.studentId}${termSuffix}_${r.subject || r.courseworkType || 'coursework'}${courseworkSuffix}${slot}${deductionSuffix}`;
      batch.set(doc(db, COLLECTIONS.EVALUATIONS, docId), { ...this._withBook(r), recordedBy: AuthManager.currentUid, date: serverTimestamp() }, { merge: true });
    });
    await batch.commit();
  },

  async getExams() {
    try {
      const ref = collection(db, COLLECTIONS.EXAMS);
      const sources = State.currentUser?.type === 'student'
        ? [query(ref, where('studentId', '==', State.currentUser.data.id))]
        : await this._scopedSources(COLLECTIONS.EXAMS);
      if (!sources.length) return this._outOfScope(this.KEYS.EXAMS);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      return this._mergeSnapshots(snaps);
    } catch { return State.currentUser?.type === 'student' ? this._failed(this.KEYS.EXAMS) : this._offline(this.KEYS.EXAMS); }
  },
  examDocumentId(record) {
    const suffix = record.termId ? `_T${encodeURIComponent(record.termId)}` : '';
    return `${record.studentId}${suffix}_${record.subject}_${record.examType || 'final'}`;
  },
  async saveExamsBulk(records, correctionId = null, changeRecord = null, actor = null) {
    const batch = writeBatch(db);
    /* كل سجل امتحان يحمل اسم مادته وقت الكتابة: حذف المادة لاحقاً لا يُفقد السجل اسمه */
    records = (Array.isArray(records) ? records : []).map(record => {
      if (!record || record.subjectLabel) return record;
      const found = (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects))
        ? AppData.subjects.find(item => String(item.value) === String(record.subject)) : null;
      return found ? { ...record, subjectLabel: String(found.label || '') } : record;
    });
    records.forEach(record => {
      const ref = doc(db, COLLECTIONS.EXAMS, correctionId || this.examDocumentId(record));
      const data = { ...this._withBook(record), recordedBy: AuthManager.currentUid, date: serverTimestamp() };
      if (correctionId) batch.update(ref, { ...data, correctedAt: serverTimestamp(), correctedBy: AuthManager.currentUid });
      else batch.set(ref, data, { merge: true });
    });
    /* سجل التغيير في الدفعة نفسها: درجة تغيّرت بلا سجل لا تُقرأ بعد سنة */
    if (changeRecord && typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.appendTo === 'function') {
      ChangeRecord.appendTo(batch, changeRecord, actor || (typeof State !== 'undefined' ? State.currentUser : null));
    }
    await batch.commit();
  },

  async saveNewExamsIndividually(records) {
    const results = [];
    for (let index = 0; index < records.length; index += 8) {
      results.push(...await Promise.allSettled(records.slice(index, index + 8).map(record => this.saveExamsBulk([record]))));
    }
    return results;
  },

  // فحص/وسم السجلات التي لا تحمل termId.
  // dryRun: يقرأ ويعدّ فقط ولا يكتب شيئًا (الافتراضي في الواجهة).
  // الوسم يعدّل نفس المستندات عبر معرّف المستند الحقيقي، ولا ينشئ نسخًا.
  async inspectUntaggedRecords(termId, targets, options = {}) {
    const fields = AttendanceEngine.termFields(termId);
    const dryRun = options.dryRun !== false;
    const report = [];
    for (const target of (Array.isArray(targets) ? targets : [])) {
      const row = {
        label: target.label || target.collection,
        collection: target.collection,
        wouldTag: 0,
        skipped: 0,
        byTerm: {},
        error: ''
      };
      try {
        const snap = await getDocs(collection(db, target.collection));
        const docs = [];
        snap.docs.forEach(item => {
          const data = item.data() || {};
          if (typeof target.match === 'function' && !target.match(data)) return;
          if (data.termId) {
            row.byTerm[data.termId] = (row.byTerm[data.termId] || 0) + 1;
            return;
          }
          if (typeof target.skipWhen === 'function' && target.skipWhen(data)) {
            row.skipped += 1;
            return;
          }
          docs.push(item);
        });
        row.wouldTag = docs.length;
        if (!dryRun && docs.length) {
          for (let index = 0; index < docs.length; index += 400) {
            const batch = writeBatch(db);
            docs.slice(index, index + 400).forEach(item => batch.update(item.ref, {
              termId: fields.termId,
              academicYear: fields.academicYear,
              term: fields.term,
              studyBook: fields.studyBook,
              retaggedAt: serverTimestamp(),
              retaggedBy: AuthManager.currentUid
            }));
            await batch.commit();
          }
        }
      } catch (error) {
        row.error = error?.code || error?.message || 'read-failed';
      }
      report.push(row);
    }
    return { dryRun, termId, termFields: fields, report };
  },

  async getLogs() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.LOGS));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch { return this._offline(this.KEYS.LOGS); }
  },
  /* طلبات التخرج كانت في الذاكرة وحدها: تختفي بإعادة التحميل ولا يراها الأب الكاهن.
     الآن تُحفظ في مجموعتها، وتُقرأ مع بقية البيانات. */
  async getGraduationRequests() {
    try {
      const sources = await this._scopedSources(COLLECTIONS.GRADUATION_REQUESTS);
      if (!sources.length) return this._outOfScope(this.KEYS.GRADUATION_REQUESTS);
      const snaps = await Promise.all(sources.map(source => getDocs(source)));
      const data = this._mergeSnapshots(snaps);
      this._cacheSet(this.KEYS.GRADUATION_REQUESTS, data);
      return data;
    } catch (e) {
      /* نفس القاعدة: مجموعة لم تُنشر قواعدها بعد تُقرأ فاضية، لا فشلًا معلنًا */
      if (e && e.code === 'permission-denied') return this._cacheGet(this.KEYS.GRADUATION_REQUESTS) || [];
      return this._offline(this.KEYS.GRADUATION_REQUESTS) || [];
    }
  },
  async saveGraduationRequest(request) {
    if (!request || !request.id) throw new Error('طلب التخرج بلا معرّف.');
    await setDoc(doc(db, COLLECTIONS.GRADUATION_REQUESTS, String(request.id)), { ...request, updatedAt: serverTimestamp() }, { merge: true });
    const list = (this._cacheGet(this.KEYS.GRADUATION_REQUESTS) || []).filter(row => String(row.id) !== String(request.id));
    this._cacheSet(this.KEYS.GRADUATION_REQUESTS, [request, ...list]);
    return request;
  },
  async addLog(log) {
    try {
      await addDoc(collection(db, COLLECTIONS.LOGS), { ...log, user: State.currentUser?.data?.name || '', userId: AuthManager.currentUid, timestamp: serverTimestamp() });
    } catch (e) {}
  },
  /* قيد تدقيق ملحق فقط (INV-09): يُكتب في سجل ملحق لا يُعدَّل ولا يُحذف،
     بالشكل المطلوب في القسم 5 (فاعل، إجراء، هدف، قبل/بعد، سبب، وقت، نتيجة). */
  async addAuditEntry(entry) {
    try {
      const summary = (typeof AuditEntry !== 'undefined' && typeof AuditEntry.summary === 'function')
        ? AuditEntry.summary(entry)
        : `${entry?.actorRef?.name || ''}: ${entry?.action || ''}`;
      const after = entry?.after || {};
      const result = await addDoc(collection(db, COLLECTIONS.LOGS), {
        action: String(entry?.action || 'audit').slice(0, 200),
        details: String(summary || '').slice(0, 2000),
        studentId: String(entry?.studentId || ''),
        termId: String(entry?.termId || ''),
        targetType: String(entry?.targetType || ''),
        targetId: String(entry?.targetId || ''),
        policyVersionId: String(after.policyVersionId || ''),
        policyFingerprint: String(after.fingerprint || after.policyFingerprint || ''),
        auditEntry: entry || null,
        actorName: entry?.actorRef?.name || '',
        actorUid: entry?.actorRef?.uid || '',
        actorRole: entry?.actorRef?.role || '',
        actorRoleLabel: entry?.actorRef?.roleLabel || '',
        user: State.currentUser?.data?.name || '',
        userId: AuthManager.currentUid,
        timestamp: serverTimestamp()
      });
      return { ok: true, entryId: entry?.entryId || '', id: result?.id || '' };
    } catch (e) {
      console.error('addAuditEntry failed:', e?.message || e);
      return { ok: false, error: e?.message || '' };
    }
  },
  /* تفويضات النسخ الاحتياطي/الاعتماد النهائي: قراءة اختيارية.
     التنبيه المرئي لأصحاب الشاشة وحدهم (notify=true). الأدوار التي لا تملك الشاشة
     لا تُقلق بتوست ولا تُغيّر مؤشر الاتصال، لأن الشاشة أصلاً لا تعرض هذه القائمة. */
  async getBackupDelegations({ notify = false } = {}) {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.BACKUP_DELEGATIONS));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet(this.KEYS.BACKUP_DELEGATIONS, data);
      return data;
    } catch (e) {
      /* فشل القراءة ليس «لا يوجد تفويض»: نُعلن الفشل ونُبقي آخر قائمة معروفة. */
      if (notify) {
        this._markReadFailure(this.KEYS.BACKUP_DELEGATIONS || 'backupDelegations');
        console.error('backupDelegations read failed', e?.code || e?.message || '');
        showToast('⚠️ تعذر قراءة تفويضات النسخ الاحتياطي — قد تظهر الصلاحية غير مفعّلة', 'error');
      }
      return this._cacheGet(this.KEYS.BACKUP_DELEGATIONS);
    }
  },
  /* جداول الامتحانات: نسخة لكل ترم وكتاب */
  /* الدارس يقرأ المعتمد وحده من جدول الامتحانات وإعدادات الترم: الاستعلام نفسه
     مقيّد بالحالة، فالقاعدة تسمح له بالمعتمد فقط ولا تُرجع له مسودة. غيره يرى
     كل الإصدارات كما كان. */
  _publishedOnlySource(collectionName) {
    const ref = collection(db, collectionName);
    return State.currentUser?.type === 'student' ? query(ref, where('status', '==', 'approved')) : ref;
  },
  async getExamSchedules() {
    try {
      const snap = await getDocs(this._publishedOnlySource(COLLECTIONS.EXAM_SCHEDULES));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet(this.KEYS.EXAM_SCHEDULES, data);
      return data;
    } catch (e) {
      return this._cacheGet(this.KEYS.EXAM_SCHEDULES);
    }
  },
  listenToExamSchedules(cb) {
    return onSnapshot(this._publishedOnlySource(COLLECTIONS.EXAM_SCHEDULES),
      snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.EXAM_SCHEDULES, d); cb(d); },
      () => {});
  },
  /* إعدادات الترم: وثيقة لكل دفعة وكتاب، تُقرأ كما هي ويحكمها مسار الاعتماد */
  async getTermSettings() {
    try {
      const snap = await getDocs(this._publishedOnlySource(COLLECTIONS.TERM_SETTINGS));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet(this.KEYS.TERM_SETTINGS, data);
      return data;
    } catch (e) {
      return this._cacheGet(this.KEYS.TERM_SETTINGS);
    }
  },
  listenToTermSettings(cb) {
    return onSnapshot(this._publishedOnlySource(COLLECTIONS.TERM_SETTINGS),
      snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.TERM_SETTINGS, d); cb(d); },
      () => {});
  },
  /* طلبات الاعتماد: مصدرها الوحيد approvalRequests. بلا هذا القراءة يضيع الطلب
     الذي يرفعه أمين الخدمة أو الخادم قبل أن يصل إلى طابور الأب الكاهن. */
  /* طلبات تعديل الإعدادات: تُقرأ لأدوارها فقط، والفشل لا يُعلن كقائمة فارغة بلا سبب. */
  async getSettingsDrafts() {
    try {
      const snap = await getDocs(collection(db, 'settingsDrafts'));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet('settingsDrafts', data);
      return data;
    } catch (e) {
      /* مجموعة لم تُنشر قواعدها بعد ليست فشل قراءة: إعلانها فشلًا يرفع شريط
         «تعذر تحميل البيانات» على كل شاشة، ويوهم بأن الخادم سقط. أي خطأ آخر
         (انقطاع، مهلة) يبقى فشلًا حقيقيًا ويُعلَن. */
      if (e && e.code === 'permission-denied') return this._cacheGet('settingsDrafts') || [];
      this._markReadFailure('settingsDrafts');
      return this._cacheGet('settingsDrafts') || [];
    }
  },
  async getApprovalRequests() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.APPROVAL_REQUESTS));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet(this.KEYS.APPROVAL_REQUESTS, data);
      return data;
    } catch (e) {
      return this._cacheGet(this.KEYS.APPROVAL_REQUESTS);
    }
  },
  listenToApprovalRequests(cb) {
    return onSnapshot(collection(db, COLLECTIONS.APPROVAL_REQUESTS),
      snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.APPROVAL_REQUESTS, d); cb(d); },
      () => {});
  },
  async getApprovalHistory() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.APPROVAL_HISTORY));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      this._cacheSet(this.KEYS.APPROVAL_HISTORY, data);
      return data;
    } catch (e) {
      return this._cacheGet(this.KEYS.APPROVAL_HISTORY);
    }
  },
  listenToApprovalHistory(cb) {
    return onSnapshot(collection(db, COLLECTIONS.APPROVAL_HISTORY),
      snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.APPROVAL_HISTORY, d); cb(d); },
      () => {});
  },
  /* تفويض الاعتماد النهائي الخاص بالمستخدم الحالي: مستند واحد بمفتاح uid، وهو ما تقرأه قواعد
     spiritualMonthlyNotes/visitation_notes. غياب المستند يرفضه الشرط نفسه (resource.data.uid)
     فلا نعتبر الرفض خطأً — يعني «لا تفويض». */
  async getFinalApprovalDelegation(uid) {
    const target = uid || AuthManager.currentUid || State.currentUser?.data?.uid || '';
    if (!target) return null;
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.FINAL_APPROVAL_DELEGATIONS, target));
      const data = snap.exists() ? { id: snap.id, uid: target, ...snap.data() } : null;
      if (data) this._cacheSet(this.KEYS.FINAL_APPROVAL_DELEGATION, data);
      return data;
    } catch (e) {
      const cached = this._cacheGet(this.KEYS.FINAL_APPROVAL_DELEGATION);
      return cached && !Array.isArray(cached) ? cached : null;
    }
  },
  async saveBackupDelegation(delegation) {
    const id = delegation.id || `bdel_${delegation.uid}_${Date.now()}`;
    const ref = doc(db, COLLECTIONS.BACKUP_DELEGATIONS, id);
    await setDoc(ref, { ...delegation, id, updatedAt: serverTimestamp() }, { merge: true });
    return id;
  },
  async getSensitiveAuditLogs() {
    if (State.currentUser?.type === 'student') return [];
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch { return this._failed(COLLECTIONS.SENSITIVE_AUDIT_LOGS); }
  },
  async addSensitiveAuditLog(entry) {
    const operationId = entry.operationId || `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      await addDoc(collection(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS), {
        ...entry,
        operationId,
        actorUid: AuthManager.currentUid || '',
        actorName: State.currentUser?.data?.name || 'System',
        actorRole: State.currentUser?.role || '',
        timestamp: serverTimestamp()
      });
      return { ok: true, operationId };
    } catch (e) {
      const error = e?.message || 'تعذر تسجيل العملية في سجل التدقيق';
      console.error('addSensitiveAuditLog failed:', error);
      return { ok: false, operationId, error };
    }
  },
  isWriteBlockedByRuntimeMode() {
    if (typeof Helpers !== 'undefined' && typeof State !== 'undefined' && Helpers.isDeveloper(State.currentUser)) {
      return false;
    }
    if (typeof SystemConfig === 'undefined') return false;
    return SystemConfig.isMaintenanceMode() || SystemConfig.isReadOnlyMode();
  },

  /* إعدادات النظام لا تُخمَّن. الفشل يعيد null ويُعلَن، ولا يعيد ترمًا مثبتًا في
     الكود: كان الفشل يعيد 2025/2026 فيُحتسب على ترم لم يختره أحد ويُعرض بثقة. */
  async getSettings() {
    this.settingsMissing = false;
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.SETTINGS, 'main'));
      if (snap.exists()) { const d = snap.data(); this._cacheSet(this.KEYS.SETTINGS, d); return d; }
      /* مشروع جديد بلا وثيقة إعدادات: الغياب ليس فشل قراءة. كان يُعلَّم فشلًا
         فيرفع شريط «تعذر التحميل» ويمنع الدخول الأول على قاعدة فاضية. */
      this.settingsMissing = true;
      return null;
    } catch (e) {
      this._markReadFailure(COLLECTIONS.SETTINGS);
      const cached = this._cacheGet(this.KEYS.SETTINGS);
      return (cached && cached.termStart) ? cached : null;
    }
  },
  /* حفظ الإعدادات بتأكيد من الخادم: setDoc وحده يُقرّ محلياً مع الذاكرة الدائمة،
     فقد يبدو الحفظ ناجحاً والطلب محجوب. هنا ننتظر إقرار الخادم ثم نقرأ المستند منه. */
  /* قراءة الإعدادات من الخادم لا من الذاكرة المحلية: أساس الدمج عند الحفظ */
  async getSettingsFromServer({ timeoutMs = 12000 } = {}) {
    const ref = doc(db, COLLECTIONS.SETTINGS, 'main');
    const timeout = ms => new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة قراءة الإعدادات من الخادم.')), ms));
    const snap = await Promise.race([getDocFromServer(ref), timeout(timeoutMs)]);
    if (!snap || !snap.exists()) throw new Error('لم تُقرأ الإعدادات من الخادم.');
    const data = snap.data();
    this._cacheSet(this.KEYS.SETTINGS, data);
    return data;
  },
  /* تغييرات الإعدادات تصل للجلسات الأخرى بلا إعادة تحميل */
  listenToSettings(cb) {
    return onSnapshot(doc(db, COLLECTIONS.SETTINGS, 'main'),
      snap => { if (!snap.exists()) return; const data = snap.data(); this._cacheSet(this.KEYS.SETTINGS, data); cb(data); },
      () => {});
  },
  /* كتابة الإعدادات: المفاتيح المتغيّرة فقط، لا المستند كله.
     يُقارن ما وصل بما على الخادم الآن فيُكتب الفرق وحده، ويُرفض الحفظ إن بُني على
     إصدار قديم لأن شاشة أخرى كتبت بعده، فلا يمحو حفظٌ عمل غيره. */
  /* بوابة واحدة لكل كتابة إعدادات: تعريف المفتاح ونوعه وصلاحية من يكتب، ثم سجل
     تعديل واحد يحمل من غيّر وماذا تغيّر والترم إن كان المفتاح تابعًا لترم. */
  _guardSettingsWrite(data) {
    if (typeof SettingsGuard === 'undefined') return { unknown: [] };
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    const result = SettingsGuard.assert(data, user);
    return result;
  },

  async _logSettingsChange(before, after) {
    try {
      if (typeof SystemConfig === 'undefined' || typeof SystemConfig.logSettingChanges !== 'function') return;
      const scope = 'مركز الإعدادات';
      await SystemConfig.logSettingChanges(before || {}, after || {}, scope);
    } catch (_) { /* السجل لا يوقف الحفظ */ }
  },

  async setSettingsConfirmed(data, { timeoutMs = 12000, expectedVersion = null } = {}) {
    /* الفحص على ما طُلب كتابته، قبل أي قراءة أو كتابة: الرفض هنا برسالة تحمل اسم
       المفتاح، لا برسالة «لم يتأكد الحفظ» التي تخفي السبب الحقيقي. */
    this._guardSettingsWrite(data || {});
    const ref = doc(db, COLLECTIONS.SETTINGS, 'main');
    const timeout = ms => new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة تأكيد الحفظ من الخادم.')), ms));
    const stamp = new Date().toISOString();
    /* الإصدار نص «رئيسي.فرعي»: 2.10 أحدث من 2.9، ورقم عشري كان يقرأها 2.1 أصغر من 2.9 */
    const bump = version => {
      if (typeof SettingsStore !== 'undefined' && typeof SettingsStore.bumpVersion === 'function') {
        return SettingsStore.bumpVersion(version);
      }
      const parts = String(version || '0').split('.');
      const major = Number(parts[0]) || 1;
      const minor = Number(parts[1]) || 0;
      return `${major}.${minor + 1}`;
    };
    const compareVersions = (a, b) => {
      const [aMajor, aMinor = 0] = String(a || '0').split('.').map(Number);
      const [bMajor, bMinor = 0] = String(b || '0').split('.').map(Number);
      if (aMajor !== bMajor) return aMajor - bMajor;
      return aMinor - bMinor;
    };
    /* التعارض يُحمل معه أرقامه: أي إصدار كان في الصفحة، وأي إصدار على الخادم،
       وأي شرط رفض. بلا ذلك يصير التعارض رسالة عامة لا يُعرف سببها. */
    const conflict = details => {
      const error = new Error('تغيّرت الإعدادات من شاشة أخرى. أعد تحميل الصفحة قبل الحفظ حتى لا تمحو تعديل غيرك.');
      error.code = 'settings-version-conflict';
      error.details = details || {};
      return error;
    };
    try {
      const serverSnap = await Promise.race([getDocFromServer(ref), timeout(timeoutMs)]);
      const server = serverSnap && serverSnap.exists() ? serverSnap.data() : {};
      const serverVersion = String(server.settingsVersion || '0');
      if (expectedVersion !== null && String(expectedVersion) !== serverVersion) throw conflict({ reason: 'expected', expectedVersion: String(expectedVersion), serverVersion });
      const wanted = bump(serverVersion);
      const incoming = data?.settingsVersion;
      /* إصدار قادم أقدم من إصدار الخادم فقط يعني أن الحفظ بُني على نسخة قديمة.
         المساوي هو إصدار الصفحة الحالي، لا نسخة قديمة: كان يُرفض ظلماً فيتعارض
         حفظان في ضغطة واحدة. والكتابة نفسها تُبنى على المستند المقروء من الخادم
         هنا، فالإصدار يرفعه الخادم من قيمته الحالية ولا يضيع تعديل أحد. */
      if (incoming !== undefined && incoming !== null && compareVersions(incoming, serverVersion) < 0) {
        throw conflict({ reason: 'stale-incoming', incoming: String(incoming), serverVersion });
      }
      const patch = {};
      Object.keys(data || {}).forEach(key => {
        if (JSON.stringify(data[key]) !== JSON.stringify(server[key])) patch[key] = data[key];
      });
      /* لا تغيير فعلي: لا كتابة ولا رفع للإصدار. العملية الواحدة ترفع الإصدار مرة
         واحدة؛ والحفظ الذي لا يغيّر شيئًا كان يرفعه ثانيةً، فيبدو كأن شاشتين تسابقتا. */
      if (!Object.keys(patch).length) {
        this._cacheSet(this.KEYS.SETTINGS, server);
        return server;
      }
      patch.settingsVersion = wanted;
      patch.settingsUpdatedAt = stamp;
      this._guardSettingsWrite(patch);
      await Promise.race([Promise.resolve(setDoc(ref, patch, { merge: true })), timeout(timeoutMs)]);
      await Promise.race([Promise.resolve(waitForPendingWrites(db)), timeout(timeoutMs)]);
      const verify = await Promise.race([getDocFromServer(ref), timeout(timeoutMs)]);
      if (!verify || !verify.exists()) throw new Error('لم يُعثر على الإعدادات بعد الحفظ.');
      if (String(verify.data()?.settingsUpdatedAt || '') !== stamp) {
        throw new Error('الخادم لم يستلم هذا الحفظ (بصمة الحفظ لا تطابق).');
      }
      const merged = verify.data();
      this._cacheSet(this.KEYS.SETTINGS, merged);
      await this._logSettingsChange(server, merged);
      return merged;
    } catch (error) {
      if (error && error.code === 'settings-version-conflict') throw error;
      if (error && (error.code === 'settings-not-allowed' || error.code === 'settings-invalid-value' || error.code === 'settings-unknown-key')) throw error;
      /* رفض القواعد = الدور لا يملك الكتابة على مستند الإعدادات */
      if (error && error.code === 'permission-denied') {
        const denied = new Error('لا تملك صلاحية تعديل إعدادات الخدمة.');
        denied.code = 'settings-not-allowed';
        denied.cause = error;
        throw denied;
      }
      const failure = new Error('لم يتأكد وصول الحفظ إلى الخادم. تحقق من الاتصال أو من مانع الإعلانات في المتصفح ثم أعد المحاولة.');
      failure.code = error?.code || 'settings-not-confirmed';
      failure.cause = error;
      throw failure;
    }
  },
  async setSettings(data) {
    this._guardSettingsWrite(data);
    const before = (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
    await setDoc(doc(db, COLLECTIONS.SETTINGS, 'main'), data, { merge: true });
    this._cacheSet(this.KEYS.SETTINGS, data);
    await this._logSettingsChange(before, { ...before, ...data });
  },

  getSession() { try { return JSON.parse(localStorage.getItem(this.KEYS.SESSION) || 'null'); } catch { return null; } },
  setSession(d) {
    // ─── تأمين البيانات: لا تخزّن الكائن الكامل (قد يحوي بيانات حساسة) ───
    // نخزّن فقط الحد الأدنى اللازم لاستعادة الجلسة: النوع + الدور + المعرّفات
    const uid = auth.currentUser?.uid || AuthManager.currentUid;
    if (!uid) {
      this.clearSession();
      return;
    }
    const minimal = {
      type: d.type,
      role: d.role,
      data: {
        uid,
        id: d.data?.id,
        name: d.data?.name,
        profileId: d.data?.profileId
      }
    };
    localStorage.setItem(this.KEYS.SESSION, JSON.stringify(minimal));
  },
  clearSession() { localStorage.removeItem(this.KEYS.SESSION); },
  clearCache() {
    [this.KEYS.STUDENTS, this.KEYS.GRADUATES, this.KEYS.SERVANTS, this.KEYS.PRIESTS, this.KEYS.ADMINS,
      this.KEYS.ATTENDANCE, this.KEYS.SERVANTS_ATTENDANCE,
      this.KEYS.EVALUATIONS, this.KEYS.EXAMS, this.KEYS.NOTES, this.KEYS.LOGS, this.KEYS.SETTINGS,
      'habib_session_id']
      .forEach(key => { try { localStorage.removeItem(key); } catch (e) {} });
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.clear(); } catch (e) {}
  },

  listenToStudents(cb) {
    const ref = collection(db, COLLECTIONS.STUDENTS);
    const source = State.currentUser?.type === 'student' ? query(ref, where('uid', '==', AuthManager.currentUid)) : ref;
    return onSnapshot(source, snap => {
      let d = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(s => s.archived !== true);
      if (typeof Helpers !== 'undefined' && Helpers.filterStudentsByScope) d = Helpers.filterStudentsByScope(State.currentUser?.data, d);
      this._cacheSet(this.KEYS.STUDENTS, d); cb(d);
    }, () => {});
  },
  listenToServants(cb) { return onSnapshot(collection(db, COLLECTIONS.SERVANTS), snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(s => s.archived !== true); this._cacheSet(this.KEYS.SERVANTS, d); cb(d); }, () => {}); },
  listenToAttendance(cb) {
    const ref = collection(db, COLLECTIONS.ATTENDANCE);
    const source = State.currentUser?.type === 'student' ? query(ref, where('studentId', '==', State.currentUser.data.id)) : ref;
    return onSnapshot(source, snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.ATTENDANCE, d); cb(d); }, () => {});
  },
  listenToEvaluations(cb) {
    const ref = collection(db, COLLECTIONS.EVALUATIONS);
    const source = State.currentUser?.type === 'student' ? query(ref, where('studentId', '==', State.currentUser.data.id)) : ref;
    return onSnapshot(source, snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.EVALUATIONS, d); cb(d); }, () => {});
  },
  listenToExams(cb) {
    const ref = collection(db, COLLECTIONS.EXAMS);
    const source = State.currentUser?.type === 'student' ? query(ref, where('studentId', '==', State.currentUser.data.id)) : ref;
    return onSnapshot(source, snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.EXAMS, d); cb(d); }, () => {});
  },
  listenToServantsAttendance(cb) { return onSnapshot(collection(db, COLLECTIONS.SERVANTS_ATTENDANCE), snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })); this._cacheSet(this.KEYS.SERVANTS_ATTENDANCE, d); cb(d); }, () => {}); },
  listenToVisitationNotes(cb) {
    const ref = collection(db, COLLECTIONS.VISITATION_NOTES);
    const source = State.currentUser?.type === 'student' ? query(ref, where('studentId', '==', State.currentUser.data.id)) : ref;
    return onSnapshot(source, snap => { const d = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(note => note.archived !== true); this._cacheSet(this.KEYS.NOTES, d); cb(d); }, () => {});
  },
  listenToAnnouncements(cb) {
    const ref = collection(db, COLLECTIONS.ANNOUNCEMENTS);
    const source = State.currentUser?.type === 'student' ? query(ref, where('status', '==', 'published')) : ref;
    return onSnapshot(source, snap => { cb(snap.docs.map(x => ({ id: x.id, ...x.data() }))); }, () => {});
  },
  listenToNotifications(cb) {
    const uid = AuthManager.currentUid || State.currentUser?.data?.uid || State.currentUser?.data?.id;
    if (!uid) return () => {};
    const source = query(collection(db, COLLECTIONS.NOTIFICATIONS), where('recipientUid', '==', uid));
    return onSnapshot(source, snap => { cb(snap.docs.map(x => ({ id: x.id, ...x.data() }))); }, () => {});
  },
  /* مهام الدارس تُقرأ من سجلات المستلمين (استعلام يمكن للقواعد إثباته)، ثم تُقرأ
     وثيقة كل مهمة بمعرّفها. استعلام array-contains على targetUids ترفضه القواعد
     لأنها لا تستطيع إثباته من شرط الاستعلام. */
  listenToTasks(cb) {
    const ref = collection(db, COLLECTIONS.TASKS);
    const uid = AuthManager.currentUid || State.currentUser?.data?.uid;
    if (State.currentUser?.type === 'student' && uid) {
      const cache = new Map();
      const mine = query(collection(db, 'taskRecipients'), where('recipientUid', '==', uid));
      return onSnapshot(mine, async snap => {
        const ids = [...new Set(snap.docs.map(item => String(item.data().taskId || '')).filter(Boolean))];
        const tasks = [];
        for (const id of ids) {
          if (!cache.has(id)) {
            try {
              const found = await getDoc(doc(db, COLLECTIONS.TASKS, id));
              if (found.exists()) cache.set(id, { id, ...found.data() });
            } catch (e) { /* مهمة اختفت أو مُنع قراءتها: تُترك بلا عرض */ }
          }
          if (cache.has(id)) tasks.push(cache.get(id));
        }
        cb(tasks);
      }, () => {});
    }
    return onSnapshot(ref, snap => { cb(snap.docs.map(x => ({ id: x.id, ...x.data() }))); }, () => {});
  },

  listenToTaskRecipients(cb) {
    const ref = collection(db, COLLECTIONS.TASK_RECIPIENTS || 'taskRecipients');
    const uid = AuthManager.currentUid || State.currentUser?.data?.uid;
    const source = State.currentUser?.type === 'student' && uid
      ? query(ref, where('recipientUid', '==', uid))
      : ref;
    return onSnapshot(source, snap => { cb(snap.docs.map(x => ({ id: x.id, ...x.data() }))); }, () => {});
  },

  async clearCollection(collectionName) {
    throw new Error(`الحذف الجماعي محظور لحماية السجلات (${collectionName}). استخدم الأرشفة المعتمدة أو دعم إدارة محلياً.`);
  },
  async deleteAllStudents() { await this.clearCollection(COLLECTIONS.STUDENTS); },
  async deleteAllServants() { await this.clearCollection(COLLECTIONS.SERVANTS); },
  async deleteAllAttendance() { await this.clearCollection(COLLECTIONS.ATTENDANCE); },
  async deleteAllServantsAttendance() { await this.clearCollection(COLLECTIONS.SERVANTS_ATTENDANCE); },
  async deleteAllEvaluations() { await this.clearCollection(COLLECTIONS.EVALUATIONS); },
  async deleteAllExams() { await this.clearCollection(COLLECTIONS.EXAMS); },
  async deleteAllVisitationNotes() { await this.clearCollection(COLLECTIONS.VISITATION_NOTES); },
  async deleteAllLogs() { await this.clearCollection(COLLECTIONS.LOGS); }
};
