/* ============================================================
   محرك نتيجة الترم — ResultEngine
   ------------------------------------------------------------
   الغرض: أن تخرج «نتيجة» فعلية من البيانات المسجّلة، بدل أن تبقى
   حالة النتيجة فارغة فيظهر لكل دارس «قيد الإنجاز».

   من أين يأتي كل رقم:
   - حدود النجاح: من سياسة النجاح المحفوظة في settings/main
     (successPolicy) عبر SystemConfig.termPolicies(termId) — أي أن
     ما يضبطه المسؤول في شاشة «السياسات واللوائح» هو ما يُحسب به.
   - درجة المادة: درجة الامتحان وحدها من ١٠٠. لا يدخل فيها حضور ولا
     تقييمات، ولا يوجد للمادة مجموع موزون.
   - نسب الحضور وأعمال السنة والنوتة: من TermPerformance.calculate
     نفسها التي تعرضها الشاشات والتقارير، حتى لا يختلف رقم عن رقم.

   الحكم بوابتان فقط، ولا شيء غيرهما:
   1) دخول الامتحان: نقاط الحضور ≥ minExamEntryPercent، وكل بند من
      بنود النوتة ≥ spiritualRequired.
   2) أهلية الخدمة: أعمال السنة ≥ courseworkRequired، ولا تُمنح إلا
      لمن دخل الامتحان.
   المادة ناجحة إذا كانت درجة امتحانها ≥ minSubjectPass، وإلا فهي
   محمولة على الترم القادم. ومادة بلا درجة امتحان تبقى ناقصة بيانات
   (لا صفر ولا رسوب).
   ============================================================ */
const ResultEngine = {
  statuses: RESULT_STATUSES,
  /* آلة حالات النتيجة (المرحلة 3): الحالات القانونية الخمس، وخريطة انتقالها.
     الحالة المخزّنة تبقى بصيغة resultStatus القديمة للتوافق مع الشاشات،
     وبجانبها resultState بالحالة القانونية. */
  resultStates: {
    NOT_REVIEWED: 'NOT_REVIEWED',
    PENDING_APPROVAL: 'PENDING_APPROVAL',
    APPROVED: 'APPROVED',
    RETURNED: 'RETURNED',
    REJECTED: 'REJECTED'
  },
  transitions: {
    NOT_REVIEWED: ['PENDING_APPROVAL', 'RETURNED', 'REJECTED'],
    PENDING_APPROVAL: ['APPROVED', 'RETURNED', 'REJECTED', 'NOT_REVIEWED'],
    APPROVED: ['NOT_REVIEWED'],
    RETURNED: ['NOT_REVIEWED'],
    REJECTED: ['NOT_REVIEWED']
  },
  resultStatusByState: {
    NOT_REVIEWED: 'under_review',
    PENDING_APPROVAL: 'pending_approval',
    APPROVED: 'approved',
    RETURNED: 'correction_requested',
    REJECTED: 'rejected'
  },
  stateByResultStatus: {
    not_created: 'NOT_REVIEWED',
    under_review: 'NOT_REVIEWED',
    pending_approval: 'PENDING_APPROVAL',
    approved: 'APPROVED',
    correction_requested: 'RETURNED',
    returned: 'RETURNED',
    rejected: 'REJECTED'
  },

  resultStateOf(recordOrStatus) {
    if (typeof recordOrStatus === 'string') {
      const key = recordOrStatus.trim();
      const lower = key.toLowerCase();
      if (this.stateByResultStatus[lower]) return this.stateByResultStatus[lower];
      return this.resultStates[key.toUpperCase()] || 'NOT_REVIEWED';
    }
    const record = recordOrStatus || {};
    const status = String(record.resultStatus || '').toLowerCase();
    if (status && this.stateByResultStatus[status]) return this.stateByResultStatus[status];
    const state = String(record.resultState || '').toUpperCase();
    return this.resultStates[state] ? state : 'NOT_REVIEWED';
  },

  resultStatusForState(state) {
    const key = String(state || '').toUpperCase();
    return this.resultStatusByState[key] || 'under_review';
  },

  canTransition(from, to) {
    const a = typeof from === 'string' ? (this.resultStates[from.toUpperCase()] || this.resultStateOf(from)) : this.resultStateOf(from);
    const b = this.resultStates[String(to || '').toUpperCase()];
    return Boolean(b && Array.isArray(this.transitions[a]) && this.transitions[a].includes(b));
  },

  resultError(code, message, details = {}) {
    const error = new Error(`${code}: ${message}`);
    error.code = code;
    Object.assign(error, details || {});
    return error;
  },

  isTechnicalActor(actor = {}) {
    const data = (actor && actor.data) || actor || {};
    if (!data || typeof data !== 'object') return false;
    const technical = ['dev', 'developer', 'admin', 'platform_admin', 'platformadmin', 'super_admin'];
    const role = String(data.role || '').toLowerCase();
    if (technical.includes(role)) return true;
    if (typeof Helpers !== 'undefined' && typeof Helpers.isDeveloper === 'function') {
      try { if (Helpers.isDeveloper(data)) return true; } catch (_) { /* ignore */ }
    }
    const roles = [
      ...(Array.isArray(data.roles) ? data.roles : []),
      ...(Array.isArray(data.adminRoles) ? data.adminRoles : [])
    ].map(value => String(value || '').toLowerCase());
    if (roles.some(value => technical.includes(value))) return true;
    if (String(data.collectionName || '').toLowerCase() === 'dev') return true;
    return ['developer', 'dev'].includes(String(data.type || data.accountType || '').toLowerCase());
  },

  round(value, digits = 1) {
    const factor = Math.pow(10, digits);
    return Math.round((Number(value) || 0) * factor) / factor;
  },

  termId(termId) {
    return termId || TermPerformance.currentTermId();
  },

  policy(termId) {
    /* سياسة الترم المحلولة، وبلا قراءة عامة: نفس المصدر الذي يُحكم به على السجل */
    const id = this.termId(termId);
    const resolved = (typeof SystemConfig.settingsFor === 'function') ? SystemConfig.settingsFor(id) : null;
    if (resolved && resolved.successPolicy) return resolved.successPolicy;
    const policies = SystemConfig.termPolicies(id) || {};
    return policies.successPolicy || {};
  },

  /* إصدار السياسة الذي يحكم هذا الترم: يُقرأ من policy المحلولة (اللقطة/الإعدادات
     المعتمدة/العامة) ويُشتق منه معرّف وبصمة حتمية. */
  policyVersionFor(term, policy) {
    if (!policy || typeof PolicyVersion === 'undefined') return null;
    if (policy.policyVersion && policy.policyVersion.policyVersionId) return policy.policyVersion;
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.policyVersionFor === 'function') {
      try {
        const version = SystemConfig.policyVersionFor(term, policy, {});
        if (version) return version;
      } catch (_) { /* fall through to pure builder */ }
    }
    return PolicyVersion.fromPolicy(term, policy, {});
  },
  /* ربط أي سجل نتيجة بإصداره: السجلات الجديدة تحمل الإصدار من الاحتساب،
     والسجلات القديمة تُربط من سياستها المحفوظة أو من سياسة ترمها عند الكتابة. */
  ensurePolicyLink(record, term) {
    if (!record) return record;
    if (typeof PolicyVersion === 'undefined') return record;
    const existingVersion = record.policyVersion || (record.policyUsed && record.policyUsed.policyVersion) || null;
    if (record.policyVersionId && record.policyFingerprint && existingVersion) return record;
    let pv = (existingVersion && existingVersion.policyVersionId) ? existingVersion : null;
    if (!pv && record.policyVersionId && record.policyFingerprint) {
      pv = {
        policyVersionId: record.policyVersionId,
        termRef: String(term || record.termId || ''),
        version: Number(existingVersion && existingVersion.version) || 1,
        effectiveFrom: (existingVersion && existingVersion.effectiveFrom) || '',
        payload: PolicyVersion.normalizePolicy(record.policyUsed || record),
        fingerprint: record.policyFingerprint,
        payloadFingerprint: record.policyFingerprint,
        frozen: Boolean(record.policyUsed && record.policyUsed.frozen),
        source: record.policyUsed && record.policyUsed.frozen ? 'frozen' : 'live'
      };
    }
    if (!pv) {
      let source = record.policyUsed || null;
      if (!source && typeof SystemConfig !== 'undefined' && typeof SystemConfig.termPolicies === 'function') {
        try { source = SystemConfig.termPolicies(term || record.termId); } catch (_) { source = null; }
      }
      if (!source) source = record.policySnapshot || {};
      if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.policyVersionFor === 'function') {
        try { pv = SystemConfig.policyVersionFor(term || record.termId, source, {}); } catch (_) { pv = null; }
      }
      if (!pv) pv = PolicyVersion.fromPolicy(term || record.termId, source, { frozen: Boolean(record.policyUsed && record.policyUsed.frozen) });
    }
    if (!pv) return record;
    return {
      ...record,
      policyVersionId: record.policyVersionId || pv.policyVersionId,
      policyFingerprint: record.policyFingerprint || pv.fingerprint,
      policyVersion: record.policyVersion || pv,
      policyUsed: record.policyUsed ? {
        ...record.policyUsed,
        policyVersionId: record.policyUsed.policyVersionId || pv.policyVersionId,
        policyFingerprint: record.policyUsed.policyFingerprint || pv.fingerprint,
        policyVersion: record.policyUsed.policyVersion || pv
      } : record.policyUsed
    };
  },
  /* أرقام النتيجة الموحّدة: تُقرأ من سجل محفوظ (معتمد/محسوب) أو من حساب حي
     بنفس الشكل، للمقارنة الآلية بين الشاشة والتقرير والطباعة والتدقيق. */
  numbersFrom(record) {
    if (!record) return null;
    const sections = record.sections || {};
    const att = sections.attendance || {};
    const yw = sections.yearWork || {};
    const spi = sections.spiritual || {};
    const ex = sections.exams || {};
    const subjects = Array.isArray(ex.subjects) ? ex.subjects : (Array.isArray(record.subjects) ? record.subjects : []);
    const gates = record.gates || {};
    const limits = record.limits || {};
    return {
      termId: String(record.termId || ''),
      policyVersionId: record.policyVersionId || (record.policyUsed && record.policyUsed.policyVersionId) || '',
      policyFingerprint: record.policyFingerprint || (record.policyUsed && record.policyUsed.policyFingerprint) || '',
      attendancePercent: att.percent !== undefined ? att.percent : record.attendancePercent,
      attendanceActualPercent: att.actualPercent !== undefined ? att.actualPercent : record.attendanceActualPercent,
      courseworkPercent: yw.percent !== undefined ? yw.percent : record.courseworkPercent,
      spiritualCommitment: spi.overall !== undefined ? spi.overall : record.spiritualCommitment,
      examEntry: Boolean(gates.examEntry !== undefined ? gates.examEntry : record.examEntry),
      service: Boolean(gates.service !== undefined ? gates.service : record.serviceQualified),
      verdictKey: record.verdictKey || (record.verdict && record.verdict.key) || '',
      verdictLabel: record.verdictLabel || (record.verdict && record.verdict.label) || '',
      limits: { ...limits },
      subjects: subjects.map(row => ({
        subject: row.subject,
        status: row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed')),
        grade: row.grade !== undefined && row.grade !== null ? row.grade : (row.examPercent !== undefined ? row.examPercent : null)
      })),
      reasons: Array.isArray(record.reasons) ? record.reasons.slice() : []
    };
  },
  /* العرض الموحّد للنتيجة: مصدر واحد للشاشة والتقرير والطباعة.
     المعتمد يُقرأ من سجل اعتماده المحفوظ كما هو؛ وغير المعتمد يُحسب الآن.
     لا يعيد أي مُستدعٍ قرار «محفوظ أم حيّ» بنفسه. */
  resultView(student, termId, options = {}) {
    const term = this.termId(termId);
    const saved = TermPerformance.resultEntry(student, term) || {};
    const status = saved.resultStatus || 'not_created';
    const hasSnapshot = (Array.isArray(saved.subjects) && saved.subjects.length > 0) || Boolean(saved.sections) || Boolean(saved.gates);
    const useSaved = status === 'approved' && hasSnapshot;
    if (useSaved) {
      const live = options.withLive ? this.evaluate(student, term) : null;
      const view = {
        verdictLabel: saved.verdictLabel || '',
        verdictKey: saved.verdictKey || '',
        gates: saved.gates || null,
        limits: saved.limits || {},
        sections: saved.sections || {},
        reasons: Array.isArray(saved.reasons) ? saved.reasons.slice() : [],
        graduation: saved.graduation || null
      };
      return {
        termId: term, status, useSaved: true, source: 'approved', saved, view, live,
        period: (live && live.period) || {
          studyBook: saved.studyBook || '', termLabel: saved.term || '',
          academicYear: saved.academicYear || '', startDate: saved.termStart || '', endDate: saved.termEnd || ''
        },
        policyVersionId: saved.policyVersionId || (saved.policyUsed && saved.policyUsed.policyVersionId) || '',
        policyFingerprint: saved.policyFingerprint || (saved.policyUsed && saved.policyUsed.policyFingerprint) || ''
      };
    }
    const live = options.evaluation || this.evaluate(student, term);
    const view = {
      verdictLabel: live.verdict.label,
      verdictKey: live.verdict.key,
      gates: live.gates,
      limits: live.limits,
      sections: live.sections,
      reasons: live.reasons,
      graduation: live.graduation
    };
    return {
      termId: term, status, useSaved: false,
      source: status === 'approved' ? 'approved_missing_details' : 'live',
      saved, view, live, evaluation: live,
      period: live.period || (typeof TermPerformance !== 'undefined' && typeof TermPerformance.period === 'function' ? TermPerformance.period(term) : {}) || {},
      policyVersionId: live.policyVersionId || (live.policyUsed && live.policyUsed.policyVersionId) || '',
      policyFingerprint: live.policyFingerprint || (live.policyUsed && live.policyUsed.policyFingerprint) || ''
    };
  },
  resultNumbers(student, termId) {
    const resolved = this.resultView(student, termId, { withLive: true });
    return this.numbersFrom(resolved.useSaved ? resolved.saved : resolved.live);
  },
  async writeResultAudit(student, term, action, before, after, actor, reason, result) {
    if (typeof AuditEntry === 'undefined' || typeof AuditEntry.append !== 'function') return null;
    try {
      const actorInfo = this.actorStamp(actor);
      return await AuditEntry.append(AuditEntry.build({
        actor: { uid: actorInfo.uid, name: actorInfo.name, role: actorInfo.role, roleLabel: actorInfo.roleLabel },
        action,
        targetType: 'Result',
        targetId: `${student.id}:${term}`,
        before,
        after,
        reason,
        at: new Date().toISOString(),
        result
      }), { studentId: student.id, termId: term });
    } catch (error) {
      console.error('تعذر كتابة قيد تدقيق النتيجة', error);
      return null;
    }
  },
  limits(termId) {
    const policy = this.policy(termId);
    return {
      minExamEntryPercent: Number(policy.minExamEntryPercent),
      spiritualRequired: Number(policy.spiritualRequired !== undefined ? policy.spiritualRequired : 65),
      serviceRequired: Number(policy.courseworkRequired),
      minSubjectPass: Number(policy.minSubjectPass),
      attendanceRequired: Number(policy.minExamEntryPercent),
      courseworkRequired: Number(policy.courseworkRequired),
      allowSubjectRetake: policy.allowSubjectRetake !== false,
      allowResearchCompensation: policy.allowResearchCompensation === true
    };
  },

  /* درجة المادة = درجة الامتحان وحدها من ١٠٠. الحضور والتقييمات ليست داخلها.
     (قرار مثبّت — لا يُقرأ من السياسات.) */
  subjectGradeBasis() {
    return 'exam';
  },

  /* التخرج محسوب من السجلات: كل مادة في الكتب الأربعة ناجحة في ترم معتمد،
     ولا توجد مادة محمولة مفتوحة. */
  graduation(student, successPolicy = null) {
    /* كتب التخرج من سياسة آخر ترم معتمد للدارس نفسه، لا من إعداد اليوم */
    let policy = successPolicy;
    if (!policy) {
      const terms = (Array.isArray(student?.academicTerms) ? student.academicTerms : []).filter(term => term && term.resultStatus === 'approved');
      const lastTerm = terms.length ? String(terms[terms.length - 1].termId || '') : '';
      const resolved = (lastTerm && typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function')
        ? SystemConfig.settingsFor(lastTerm) : null;
      policy = (resolved && resolved.successPolicy) || {};
    }
    const configured = Array.isArray(policy.graduationBooks) && policy.graduationBooks.length ? policy.graduationBooks : [];
    const books = configured.length ? configured : (typeof STUDY_BOOKS !== 'undefined' ? [...STUDY_BOOKS] : []);
    const approvedTerms = (Array.isArray(student?.academicTerms) ? student.academicTerms : [])
      .filter(term => term && term.resultStatus === 'approved');
    const done = {};
    books.forEach(book => { done[book] = false; });
    approvedTerms.forEach(term => {
      const book = term.studyBook || (TermPerformance.period(term.termId) || {}).studyBook || '';
      const subjects = Array.isArray(term.sections?.exams?.subjects) && term.sections.exams.subjects.length
        ? term.sections.exams.subjects
        : (Array.isArray(term.subjects) ? term.subjects : []);
      const allPassed = subjects.length > 0 && subjects.every(row => {
        const status = row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'));
        return status === 'passed';
      });
      if (allPassed && done[book] !== undefined) done[book] = true;
    });
    const openCarried = this.openCarried(student);
    const passedBooks = books.filter(book => done[book]);
    return {
      graduated: books.length > 0 && passedBooks.length === books.length && openCarried.length === 0,
      books: books.map(book => ({ book, passed: Boolean(done[book]) })),
      passedBooks: passedBooks.length,
      totalBooks: books.length,
      openCarried: openCarried.length,
      manualFlag: (typeof Helpers !== 'undefined' && typeof Helpers.isTrainingGraduate === 'function') ? Helpers.isTrainingGraduate(student) : false
    };
  },

  subjectExam(studentId, subjectValue, termId) {
    const record = RankingEngine.examRecord(studentId, subjectValue, termId);
    const percent = RankingEngine.examPercent(record);
    if (percent === null) return { entered: false, score: 0, max: 0, percent: null };
    return { entered: true, score: Number(record.score), max: Number(record.maxScore) || 100, percent };
  },

  // تقييمات المادة الأسبوعية (درجة من 10 لكل أسبوع) — نفس مدخلات GRADING_SYSTEM
  subjectEvaluations(studentId, subjectValue, evaluations) {
    const records = (evaluations || []).filter(record =>
      String(record.studentId) === String(studentId)
      && String(record.subject || '') === String(subjectValue || '')
      && !record.courseworkType
      && record.isBonus !== true
      && record.isDeduction !== true);
    const scores = records.map(record => Number(record.score)).filter(Number.isFinite);
    if (!scores.length) return { count: 0, percent: null };
    const average = scores.reduce((sum, score) => sum + Math.min(10, Math.max(0, score)), 0) / scores.length;
    return { count: scores.length, percent: this.round(average / 10 * 100) };
  },

  /* المواد المحمولة: تُكتشف آليًا (أي مادة تحت حد النجاح)، ونقلها لتحميل الترم
     التالي إجراء من خادم إعداد خدام وقت الاعتماد. التخزين في حقل carriedSubjects بملف الدارس. */
  openCarried(student) {
    return (Array.isArray(student?.carriedSubjects) ? student.carriedSubjects : [])
      .filter(item => item && item.subject && !item.resolvedTermId);
  },

  async writeCarried(student, carriedSubjects) {
    await DB.updateStudent(student.id, { carriedSubjects });
    student.carriedSubjects = carriedSubjects;
    if (Array.isArray(AppData.students)) {
      const index = AppData.students.findIndex(item => String(item.id) === String(student.id));
      if (index !== -1) AppData.students[index] = { ...AppData.students[index], carriedSubjects };
    }
    return carriedSubjects;
  },

  /* ============================================================
     النتيجة العامة = أربعة أقسام مستقلة، لكل قسم نسبته وحدوده.
     موقف الدارس (دخول الامتحان / أهلية الخدمة) من الأقسام الثلاثة الأولى
     فقط، ولا يدخل فيه متوسط المواد.
     ============================================================ */
  evaluate(student, termId, options = {}) {
    const term = this.termId(termId);
    return this._evaluateUncached(student, term, options);
  },
  _evaluateUncached(student, term, options = {}) {
    const performance = TermPerformance.calculate(student, term, options);
    const policyVersion = this.policyVersionFor(term, performance.policy || null);
    const limits = this.limits(term);
    const basis = this.subjectGradeBasis(term);
    const configured = SystemConfig.termPolicies(term).subjects;
    const book = TermPerformance.period(term)?.studyBook || student.studyBook || student.class;
    const subjects = (configured?.length ? configured : (AppData.subjects || []))
      .filter(subject => subject && subject.countInTotal !== false && (!book || !subject.books?.length || subject.books.includes(book)));
    /* مصفوفة الترم: مادة موقوفة لهذا الكتاب لا تُقاس على صاحبه هذا الترم */
    const scopedSubjects = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.applyCurriculum === 'function')
      ? SystemConfig.applyCurriculum(subjects, term, book) : subjects;
    const knownSubjects = configured?.length ? configured : (AppData.subjects || []);
    const carried = this.openCarried(student);
    carried.forEach(item => {
      const subject = knownSubjects.find(row => row.value === item.subject);
      if (subject && !scopedSubjects.some(row => row.value === subject.value)) scopedSubjects.push(subject);
    });

    const rows = scopedSubjects.map(subject => {
      const exam = this.subjectExam(student.id, subject.value, term);
      const evaluation = this.subjectEvaluations(student.id, subject.value, performance.evaluations);
      const grade = exam.entered ? exam.percent : null;
      const gradeLabel = RankingEngine.gradeLabel(grade, this.policy(term));
      const attendancePercent = performance.attendanceScorePercent;
      return {
        subject: subject.value,
        label: subject.label,
        icon: subject.icon || '📚',
        attendancePercent,
        evaluationCount: evaluation.count,
        evaluationPercent: evaluation.percent,
        examEntered: exam.entered,
        examRaw: exam.score,
        examMaxRaw: exam.max,
        examPercent: exam.percent,
        grade,
        gradeLabel: gradeLabel.passed ? gradeLabel.label : '',
        gradeBasis: basis,
        max: 100,
        hasData: exam.entered || evaluation.count > 0 || attendancePercent > 0,
        status: !exam.entered ? 'missing' : ((grade !== null && grade >= limits.minSubjectPass) ? 'passed' : 'failed')
      };
    });

    const openCarried = this.openCarried(student);
    rows.forEach(row => {
      const hit = openCarried.find(item => String(item.subject) === String(row.subject));
      row.carried = Boolean(hit);
      row.carriedFrom = hit ? (hit.fromTermId || '') : '';
    });

    const yearWork = CourseworkEngine.total(performance.evaluations, student.id, {
      types: performance.policy?.courseworkTypes, bonusItems: performance.policy?.courseworkBonus,
      schedule: performance.policy?.psalmsSchedule, termStart: performance.policy?.termPeriod?.startDate || '', termEnd: performance.policy?.termPeriod?.endDate || ''
    });
    const yearWorkItems = CourseworkEngine.breakdown(performance.evaluations, student.id, {
      types: performance.policy?.courseworkTypes, bonusItems: performance.policy?.courseworkBonus,
      schedule: performance.policy?.psalmsSchedule, termStart: performance.policy?.termPeriod?.startDate || '', termEnd: performance.policy?.termPeriod?.endDate || ''
    });
    const courseworkPercent = Math.min(100, performance.courseworkPercent);

    const attendance = {
      percent: performance.attendanceScorePercent,
      actualPercent: performance.attendance?.percentage || 0,
      points: performance.attendancePoints,
      max: performance.attendanceMax,
      held: performance.attendance?.held || 0,
      present: performance.attendance?.present || 0,
      absent: performance.attendance?.absent || 0,
      late: performance.attendance?.late || 0,
      required: limits.minExamEntryPercent,
      passed: performance.attendanceScorePercent >= limits.minExamEntryPercent
    };

    /* الأهلية بند بند: لا يُعوَّض بند ضعيف ببند قوي، ولا يدخل المتوسط في القرار. */
    const spiritualItems = performance.spiritual?.items || [];
    const spiritualShort = spiritualItems
      .filter(item => (item.passed !== undefined ? !item.passed : Number(item.percent) < limits.spiritualRequired))
      .map(item => ({ key: item.key, label: item.label, percent: item.percent }));
    const nonSubmission = performance.spiritual?.nonSubmission || { months: [], streak: 0, streakMonths: [], barred: false, confirmed: [], unrecorded: [] };
    const spiritual = {
      items: spiritualItems,
      overall: performance.spiritual?.overall || 0,
      months: performance.spiritual?.months || 0,
      recordedMonths: performance.spiritual?.recordedMonths ?? 0,
      required: limits.spiritualRequired,
      shortItems: spiritualShort,
      allItemsPassed: spiritualItems.length > 0 && spiritualShort.length === 0,
      nonSubmission,
      monthly: performance.spiritual?.monthlyMinimum || null,
      catchUpMonths: performance.spiritual?.catchUpMonths || [],
      provisional: Boolean(performance.spiritual?.provisional),
      pendingMonths: performance.spiritual?.pendingMonths || [],
      confirmedMissing: performance.spiritual?.confirmedMissing || [],
      passed: spiritualItems.length > 0 && spiritualShort.length === 0 && !nonSubmission.barred
    };

    const yearWorkSection = {
      core: yearWork.core,
      bonus: yearWork.bonus,
      schedule: yearWork.schedule || 0,
      scheduleDetail: yearWorkItems.schedule || null,
      deductions: yearWork.deductions,
      total: yearWork.total,
      capped: Math.min(100, yearWork.total),
      percent: courseworkPercent,
      max: performance.courseworkMax,
      required: limits.serviceRequired,
      passed: courseworkPercent >= limits.serviceRequired,
      items: [...(yearWorkItems.core || []), ...(yearWorkItems.bonus || [])],
      deductionItems: yearWorkItems.deductions
    };

    const examSection = {
      subjects: rows.map(row => ({
        subject: row.subject, label: row.label, icon: row.icon,
        grade: row.grade, gradeLabel: row.gradeLabel, gradeBasis: row.gradeBasis,
        examEntered: row.examEntered, examPercent: row.examPercent,
        status: row.status, carried: row.carried, carriedFrom: row.carriedFrom
      })),
      entered: rows.filter(row => row.examEntered).length,
      missing: rows.filter(row => !row.examEntered).map(row => row.label),
      failed: rows.filter(row => row.status === 'failed').map(row => row.label),
      carriedIn: openCarried.map(item => ({
        subject: item.subject, label: item.label || item.subject,
        fromTermId: item.fromTermId || '', fromBook: item.fromBook || '', grade: item.grade
      })),
      carriedOut: rows.filter(row => row.status === 'failed').map(row => ({
        subject: row.subject, label: row.label, grade: row.grade
      }))
    };

    /* الحكم النهائي يُقرأ من الكائن الموحّد الذي يبنيه TermPerformance،
       حتى لا تختلف الشاشة والتقرير والطباعة عن المحرك. */
    const examGate = performance.examEligibility || {
      eligible: attendance.passed && spiritual.passed,
      blockedBy: [],
      attendance: { value: attendance.percent, required: limits.minExamEntryPercent, passed: attendance.passed },
      spiritual: { required: limits.spiritualRequired, items: spiritual.items, allItemsPassed: spiritual.allItemsPassed, barred: spiritual.nonSubmission.barred, streakMonths: spiritual.nonSubmission.streakMonths || [], provisional: spiritual.provisional, pendingMonths: spiritual.pendingMonths || [], passed: spiritual.passed },
      policy: { frozen: Boolean(performance.frozen), termId: term }
    };
    const serviceGate = performance.serviceEligibility || { eligible: yearWorkSection.passed, value: yearWorkSection.percent, required: limits.serviceRequired };
    const gates = { examEntry: Boolean(examGate.eligible), service: Boolean(serviceGate.eligible) };
    /* بند أعمال السنة يبقى محسوبًا بنسبته، لكن أهليته للخدمة لا تُمنح إلا بعد دخول الامتحان. */
    yearWorkSection.courseworkPassed = Boolean(yearWorkSection.passed);
    yearWorkSection.passed = gates.service;
    yearWorkSection.blockedByExamEntry = !gates.examEntry && yearWorkSection.courseworkPassed;

    const reasons = [];
    /* الانقطاع لا يمنح أهلية ولا يسلبها: أيامه مستبعدة من حساب الحضور أصلًا،
       وفترة مفتوحة تُكتب هنا ليقرأها من يعتمد القرار بدل أن تمرّ صامتة. */
    if (typeof StudentLeave !== 'undefined') {
      const openLeave = StudentLeave.openPeriod(student);
      if (openLeave) {
        reasons.push(`منقطع من ${openLeave.startDate}${openLeave.reason ? ` — ${openLeave.reason}` : ''}: لم يُسجَّل رجوعه، وأيام انقطاعه لا تُحسب غيابًا`);
      }
    }
    if (!attendance.passed) {
      reasons.push(`نقاط الحضور ${attendance.percent}% أقل من شرط دخول الامتحان ${limits.minExamEntryPercent}%`);
    }
    if (!spiritual.passed) {
      if (spiritual.shortItems.length) {
        reasons.push(`النوتة الروحية${spiritual.provisional ? ' (مبدئي)' : ''}: ${spiritual.shortItems.length} بند تحت ${limits.spiritualRequired}% — ${spiritual.shortItems.map(item => `${item.label} ${item.percent}%`).join('، ')}${spiritual.provisional ? ` — مبدئي: ${spiritual.pendingMonths.length} شهر بلا تسجيل (${spiritual.pendingMonths.join('، ')}) لم يُحسم بعد` : ''}`);
      }
      if (spiritual.nonSubmission.barred) {
        reasons.push(`النوتة الروحية: ${spiritual.nonSubmission.streak} أشهر متتالية بعدم تقديم مؤكد (${spiritual.nonSubmission.streakMonths.join('، ')}) — يمنع دخول الامتحان`);
      }
    }
    if (!yearWorkSection.passed) {
      reasons.push(`أعمال السنة ${yearWorkSection.percent}% أقل من شرط أهلية الخدمة ${limits.serviceRequired}%`);
    }

    /* الحكم موقوف فقط حين تكون النوتة مبدئية ويكون قرار دخول الامتحان معلّقًا عليها.
       لو كان الحضور نفسه هو المانع، فالقرار محسوم بالحضور ولا يتوقف على النوتة. */
    const pendingSpiritual = Boolean(spiritual.provisional) && Boolean(attendance.passed);
    let verdict = { key: 'qualified', label: 'مستوفٍ لشروط الامتحان والخدمة' };
    if (!gates.examEntry) verdict = { key: 'denied', label: 'غير مؤهل لدخول الامتحان' };
    else if (!gates.service) verdict = { key: 'exam_only', label: 'مؤهل للامتحان — غير مؤهل للخدمة' };
    if (pendingSpiritual) verdict = { key: 'pending', label: 'قيد المراجعة — بيانات النوتة غير مكتملة' };
    if (verdict.key === 'pending') {
      reasons.push(`الحكم موقوف: النوتة الروحية مبدئية — ${spiritual.pendingMonths.length} شهر بلا تسجيل (${spiritual.pendingMonths.join('، ')})؛ لا يُصدر حكم نهائي قبل التسجيل أو تأكيد الشهر`);
    }

    return {
      studentId: student.id,
      studentName: student.name || '',
      termId: term,
      period: TermPerformance.period(term),
      limits,
      graduation: this.graduation(student),
      subjectGradeBasis: basis,
      sections: { attendance, spiritual, yearWork: yearWorkSection, exams: examSection },
      gates,
      rows,
      attendancePercent: attendance.percent,
      attendanceActualPercent: attendance.actualPercent,
      attendancePoints: attendance.points,
      attendanceMax: attendance.max,
      courseworkPercent: yearWorkSection.percent,
      courseworkTotal: yearWork.total,
      courseworkMax: performance.courseworkMax,
      spiritualCommitment: spiritual.overall,
      spiritualItems: spiritual.items,
      examEntry: gates.examEntry,
      serviceQualified: gates.service,
      examEligibility: examGate,
      serviceEligibility: serviceGate,
      failedSubjects: examSection.failed,
      missingExamSubjects: examSection.missing,
      noDataSubjects: rows.filter(row => !row.hasData).map(row => row.label),
      verdict,
      eligible: gates.examEntry,
      reasons,
      dayScores: performance.dayScores || [],
      examMax: performance.examMax,
      examPercent: performance.examPercent,
      frozen: Boolean(performance.frozen),
      attendanceRecords: performance.attendanceRecords || [],
      evaluations: performance.evaluations || [],
      exams: performance.exams || [],
      notes: performance.notes || [],
      policySnapshot: performance.policy?.successPolicy || this.policy(term),
      /* ربط النتيجة بإصدار سياستها (INV-01): المعرّف والبصمة لا يتغيران بتعديل لاحق */
      policyVersionId: policyVersion ? policyVersion.policyVersionId : '',
      policyFingerprint: policyVersion ? policyVersion.fingerprint : '',
      policyVersion: policyVersion || null,
      /* سياسة الترم كاملة كما كانت وقت الاحتساب: حدود، نوتة، أوزان، بنود أعمال سنة،
         تقويم الترم، وإصدار الإعدادات. تُحفظ في سجل الدارس حتى يُطبع السجل الأكاديمي
         بعد سنين بالقيم التي حُكم بها فعلًا، ولا تُقرأ من الإعدادات الحية وقت العرض. */
      policyUsed: performance.policy ? {
        termId: term,
        policyVersionId: policyVersion ? policyVersion.policyVersionId : '',
        policyFingerprint: policyVersion ? policyVersion.fingerprint : '',
        policyVersion: policyVersion || null,
        frozen: Boolean(performance.policy.frozen),
        capturedAt: performance.policy.capturedAt || '',
        settingsVersion: performance.policy.settingsVersion || '',
        /* إصدار إعدادات الترم الذي حُسبت به النتيجة: لا تُعاد إذا وصل إصدار أحدث */
        termSettingsVersionId: performance.policy.termSettingsVersionId
          || (typeof SystemConfig !== 'undefined' && SystemConfig.termSettingsOverlay
            ? (SystemConfig.termSettingsOverlay(term) || {}).versionId || ''
            : ''),
        termPeriod: performance.policy.termPeriod || null,
        totalWeeks: performance.policy.totalWeeks,
        totalLectures: performance.policy.totalLectures,
        successPolicy: { ...(performance.policy.successPolicy || {}) },
        spiritualPolicy: { ...(performance.policy.spiritualPolicy || {}) },
        delayPolicy: { ...(performance.policy.delayPolicy || {}) },
        gradingWeights: { ...(performance.policy.gradingWeights || {}) },
        courseworkTypes: (performance.policy.courseworkTypes || []).map(item => ({ ...item })),
        courseworkBonus: (performance.policy.courseworkBonus || []).map(item => ({ ...item })),
        /* من ضبط هذه القيم: الاسم والدور والحساب لحظة الحفظ، مع وقت التثبيت. */
        setBy: {
          name: performance.policy.capturedBy || '',
          uid: performance.policy.capturedById || '',
          role: performance.policy.capturedByRole || '',
          roleLabel: performance.policy.capturedByRoleLabel || '',
          at: performance.policy.capturedAt || ''
        }
      } : null,
      computedAt: new Date().toISOString()
    };
  },

  /* بصمة من نفّذ الفعل: اسمه ودوره وحسابه كما كانت لحظتها، تُحفظ في السجل نفسه. */
  actorStamp(actor) {
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.actorStamp === 'function') return SystemConfig.actorStamp(actor);
    const a = (actor && typeof actor === 'object') ? actor : {};
    return { uid: String(a.uid || ''), name: String(a.name || a.email || ''), role: String(a.role || ''), roleLabel: String(a.role || ''), at: new Date().toISOString() };
  },
  /* ملخص الحدود التي حُكم بها، للطبع مع سجل الترم ومن غير قراءة الإعدادات الحالية. */
  policySummary(policyUsed) {
    const policy = policyUsed || {};
    const s = policy.successPolicy || {};
    const sp = policy.spiritualPolicy || {};
    const parts = [];
    const push = (label, value) => {
      if (value === undefined || value === null || value === '') return;
      parts.push(`${label} ${value}%`);
    };
    push('الحضور', s.minExamEntryPercent);
    push('النوتة', s.spiritualRequired);
    push('أعمال السنة', s.courseworkRequired);
    push('نجاح المادة', s.minSubjectPass);
    if (sp.dailyFullDays) parts.push(`أيام الشهر ${sp.dailyFullDays} يومًا • حد النوتة ${sp.recordDays} يومًا${Number(sp.dailyMinDaysOverride) >= 1 ? ' (تجاوز يدوي)' : ''}`);
    if (sp.confessionTermMin) parts.push(`اعتراف ${sp.confessionTermMin}/${sp.confessionTermFull || '—'}`);
    if (sp.communionTermMin) parts.push(`تناول ${sp.communionTermMin}/${sp.communionTermFull || '—'}`);
    return parts.join(' • ');
  },

  buildRecord(evaluation, status, actor) {
    const period = evaluation.period || {};
    const stamp = new Date().toISOString();
    const who = this.actorStamp(actor);
    const requested = String(status || 'under_review');
    const resultState = this.resultStates[requested.toUpperCase()]
      || this.stateByResultStatus[requested.toLowerCase()]
      || 'NOT_REVIEWED';
    const resultStatus = this.resultStatusForState(resultState);
    const record = {
      termId: evaluation.termId,
      academicYear: period.academicYear || '',
      term: period.termLabel || period.term || '',
      studyBook: period.studyBook || '',
      termStart: period.startDate || '',
      termEnd: period.endDate || '',
      resultStatus,
      resultState,
      resultVersion: 1,
      resultVersions: [],
      verdictKey: evaluation.verdict.key,
      verdictLabel: evaluation.verdict.label,
      gates: evaluation.gates,
      sections: {
        attendance: { ...evaluation.sections.attendance },
        spiritual: { ...evaluation.sections.spiritual },
        yearWork: { ...evaluation.sections.yearWork },
        exams: { ...evaluation.sections.exams }
      },
      subjectGradeBasis: evaluation.subjectGradeBasis,
      graduation: evaluation.graduation,
      attendancePercent: evaluation.attendancePercent,
      attendanceActualPercent: evaluation.attendanceActualPercent,
      courseworkPercent: evaluation.courseworkPercent,
      spiritualCommitment: evaluation.spiritualCommitment,
      examEntry: evaluation.examEntry,
      serviceQualified: evaluation.serviceQualified,
      limits: evaluation.limits,
      policySnapshot: evaluation.policySnapshot,
      policyUsed: evaluation.policyUsed || null,
      policyVersionId: evaluation.policyVersionId || (evaluation.policyUsed && evaluation.policyUsed.policyVersionId) || '',
      policyFingerprint: evaluation.policyFingerprint || (evaluation.policyUsed && evaluation.policyUsed.policyFingerprint) || '',
      policyVersion: evaluation.policyVersion || (evaluation.policyUsed && evaluation.policyUsed.policyVersion) || null,
      /* اللقطة التي حُكم بها هذا الترم، ودورة الكتب كما كانت وقتها */
      snapshotTermId: String(evaluation.termId || ''),
      cycleUsed: (typeof SystemConfig !== 'undefined' && typeof SystemConfig.termSnapshot === 'function')
        ? ((SystemConfig.termSnapshot(evaluation.termId)?.bookCycles || []).map(cycle => ({ id: cycle.id, name: cycle.name, books: (cycle.books || []).slice() })))
        : [],
      reasons: evaluation.reasons,
      subjects: evaluation.rows.map(row => ({
        subject: row.subject, label: row.label,
        examPercent: row.examPercent, grade: row.grade, gradeLabel: row.gradeLabel, gradeBasis: row.gradeBasis,
        status: row.status, max: row.max, passed: row.status === 'passed'
      })),
      computedAt: stamp,
      computedBy: who.name || '—',
      computedById: who.uid,
      computedByRole: who.role,
      computedByRoleLabel: who.roleLabel,
      /* D2: هوية المحضّر جزء من السجل، فلا يُعتمد لاحقًا بلا فصل مهام */
      preparedBy: who.name || '—',
      preparedById: who.uid,
      preparedByRole: who.role,
      preparedByRoleLabel: who.roleLabel,
      preparedAt: stamp,
      updatedAt: stamp
    };
    if (resultState === 'APPROVED') {
      record.approvedBy = who.name || '—';
      record.approvedById = who.uid;
      record.approvedByRole = who.role;
      record.approvedByRoleLabel = who.roleLabel;
      record.approvedAt = stamp;
    }
    return record;
  },

  /* حقول الهوية التي تحرسها قواعد Firestore في مرآة الحالة (D2) */
  resultIdentityForMirror(record = {}) {
    const preparedId = record.preparedById || record.computedById || '';
    const reviewedId = record.reviewedById || record.preliminaryApprovedById || '';
    return {
      preparedById: String(preparedId || ''),
      preparedBy: String(record.preparedBy || record.computedBy || ''),
      preparedByRole: String(record.preparedByRole || record.computedByRole || ''),
      reviewedById: String(reviewedId || ''),
      reviewedBy: String(record.reviewedBy || record.preliminaryApprovedBy || ''),
      reviewedByRole: String(record.reviewedByRole || record.preliminaryApprovedByRole || ''),
      approvedById: String(record.approvedById || ''),
      approvedBy: String(record.approvedBy || ''),
      approvedByRole: String(record.approvedByRole || ''),
      preliminaryApprovedById: String(record.preliminaryApprovedById || ''),
      preliminaryApprovedBy: String(record.preliminaryApprovedBy || '')
    };
  },

  // كتابة سجل الترم في ملف الدارس (يستبدل سجل نفس الترم فقط)
  async writeAcademicTerm(student, record) {
    record = { ...record, resultState: this.resultStateOf(record) };
    record = this.ensurePolicyLink(record, record.termId);
    if (typeof PolicyVersion !== 'undefined') PolicyVersion.assertResultLink(record);
    const existing = (Array.isArray(student.academicTerms) ? student.academicTerms : [])
      .filter(item => item && String(item.termId) !== String(record.termId));
    const academicTerms = [...existing, record];
    await DB.updateStudent(student.id, { academicTerms });
    /* مرآة الحالة: القواعد تقرأها لتمنع تعديل سجلات نتيجة معتمدة */
    if (typeof DB.setTermResultStatus === 'function') {
      try { await DB.setTermResultStatus(student.id, record.termId, record.resultStatus, record.resultState, this.resultIdentityForMirror(record)); }
      catch (error) { console.error('تعذر تحديث مرآة حالة النتيجة', error); }
    }
    student.academicTerms = academicTerms;
    if (Array.isArray(AppData.students)) {
      const index = AppData.students.findIndex(item => String(item.id) === String(student.id));
      if (index !== -1) AppData.students[index] = { ...AppData.students[index], academicTerms };
    }
    return record;
  },

  /* هل تغيّر رقم يُحكم به بين نتيجة محفوظة وحساب جديد؟ يُستخدم عند إعادة
     الاحتساب على نتيجة معتمدة مبدئيًا: الأرقام لا تتحرك والسجلات مقفولة،
     فإن تحركت فليس الاعتماد المبدئي صالحًا لها. */
  resultNumbersMoved(saved, live) {
    if (!saved || !live) return true;
    const same = (a, b) => Math.abs(Number(a) - Number(b)) <= 0.05;
    if (String(saved.verdictKey || '') !== String(live.verdict?.key || '')) return true;
    if (!same(saved.attendancePercent ?? 0, live.attendancePercent ?? 0)) return true;
    if (!same(saved.spiritualCommitment ?? 0, live.spiritualCommitment ?? 0)) return true;
    if (!same(saved.courseworkPercent ?? 0, live.courseworkPercent ?? 0)) return true;
    if (typeof this.examsChanged === 'function' && this.examsChanged(saved, live)) return true;
    if (typeof this.policyChanged === 'function' && this.policyChanged(saved, live)) return true;
    return false;
  },

  async apply(student, termId, options = {}) {
    this.requireLoadedSettings();
    const term = this.termId(termId);
    const actor = options.actor || (typeof State !== 'undefined' ? State.currentUser?.data : null) || {};
    if (!this.canCompute(actor)) {
      throw this.resultError('FORBIDDEN_COMPUTE', 'ليس لديك صلاحية احتساب نتائج الترم');
    }
    const previous = TermPerformance.resultEntry(student, term);
    const previousState = previous && previous.resultStatus && previous.resultStatus !== 'not_created'
      ? this.resultStateOf(previous) : null;
    /* النتيجة المعتمدة لا تُستبدل بإعادة احتساب صامتة: مسارها الوحيد هو
       إنشاء إصدار جديد عبر إرجاعها للتصحيح. */
    if (previousState === 'APPROVED') {
      throw this.resultError('ALREADY_APPROVED', 'النتيجة معتمدة بالفعل ولا تُستبدل بإعادة الاحتساب — استخدم مسار التصحيح', { termId: term });
    }
    let status = options.status || 'under_review';
    const requestedState = this.resultStateOf(status);
    if (requestedState !== 'NOT_REVIEWED') {
      throw this.resultError('INVALID_STATE', 'الاحتساب ينقل النتيجة إلى NOT_REVIEWED فقط؛ الاعتماد والرفض والإرجاع لها مساراتها', { requestedState });
    }
    const evaluation = this.evaluate(student, term);
    /* إعادة احتساب على نتيجة معتمدة مبدئيًا: لا تسقط من طابور الأب بصمت.
       الأرقام لم تتحرك ⇒ تبقى «تحت الاعتماد» بختمها. تحركت ⇒ تُسحب بكتابة
       صريحة في سجل التغيير، وتصير «تحت المراجعة» ليراها الأب. */
    const wasPending = previousState === 'PENDING_APPROVAL';
    let withdrawn = false;
    if (wasPending && requestedState === 'NOT_REVIEWED') {
      if (!this.resultNumbersMoved(previous, evaluation)) status = 'pending_approval';
      else withdrawn = true;
    }
    let record = this.ensurePolicyLink(this.buildRecord(evaluation, status, actor), term);
    if (previous && previousState) {
      record.resultVersion = Number(previous.resultVersion) || 1;
      record.resultVersions = Array.isArray(previous.resultVersions)
        ? JSON.parse(JSON.stringify(previous.resultVersions)) : [];
      ['reopenedAt', 'reopenedBy', 'reopenedById', 'reopenedByRole', 'reopenReason', 'previousApproval'].forEach(key => {
        if (previous[key] !== undefined && record[key] === undefined) record[key] = JSON.parse(JSON.stringify(previous[key]));
      });
    }
    if (wasPending && this.resultStateOf(record) === 'PENDING_APPROVAL') {
      record.reviewedBy = previous.reviewedBy || previous.preliminaryApprovedBy || '';
      record.reviewedById = previous.reviewedById || previous.preliminaryApprovedById || '';
      record.reviewedByRole = previous.reviewedByRole || '';
      record.reviewedByRoleLabel = previous.reviewedByRoleLabel || previous.preliminaryApprovedByRoleLabel || '';
      record.reviewedAt = previous.reviewedAt || previous.preliminaryApprovedAt || '';
      record.preliminaryApprovedBy = record.reviewedBy;
      record.preliminaryApprovedById = record.reviewedById;
      record.preliminaryApprovedByRoleLabel = record.reviewedByRoleLabel;
      record.preliminaryApprovedAt = record.reviewedAt;
      record.awaitingFinalApproval = true;
      record.recomputedAt = new Date().toISOString();
      record.recomputedBy = actor?.name || actor?.email || '';
    }
    record = await this.writeAcademicTerm(student, record);
    if (withdrawn && typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.write === 'function') {
      try {
        await ChangeRecord.write({
          area: 'term_result',
          path: 'direct',
          reason: 'سحب الاعتماد المبدئي: تغيّرت الأرقام بعد إعادة الاحتساب',
          target: {
            collection: 'students',
            docId: String(student.id),
            label: `${student.name || student.id} — ${record.termLabel || record.term || term}`
          },
          steps: [
            { field: `academicTerms.${term}.resultStatus`, before: 'pending_approval', after: 'under_review' },
            { field: `academicTerms.${term}.preliminaryApprovedBy`, before: previous.preliminaryApprovedBy || '', after: '' }
          ]
        }, actor);
      } catch (error) { console.error('تعذر كتابة سحب الاعتماد المبدئي', error); }
    }
    if (status === 'approved' && typeof SystemConfig !== 'undefined' && typeof SystemConfig.ensureTermSnapshot === 'function') {
      try { await SystemConfig.ensureTermSnapshot(term, record.policyUsed, actor); }
      catch (error) { console.error('تعذر تثبيت لقطة سياسة الترم', error); }
    }
    await this.writeResultAudit(student, term,
      status === 'approved' ? 'result.compute_approved' : (withdrawn ? 'result.withdraw_approval' : 'result.compute'),
      previous ? {
        resultStatus: previous.resultStatus || 'not_created',
        resultState: this.resultStateOf(previous),
        resultVersion: Number(previous.resultVersion) || 1,
        policyVersionId: previous.policyVersionId || (previous.policyUsed && previous.policyUsed.policyVersionId) || '',
        verdictKey: previous.verdictKey || ''
      } : null,
      {
        resultStatus: record.resultStatus,
        resultState: record.resultState || this.resultStateOf(record),
        resultVersion: Number(record.resultVersion) || 1,
        policyVersionId: record.policyVersionId || '',
        policyFingerprint: record.policyFingerprint || '',
        verdictKey: record.verdictKey,
        verdictLabel: record.verdictLabel
      },
      actor,
      withdrawn ? 'سحب الاعتماد المبدئي: تغيّرت الأرقام بعد إعادة الاحتساب' : 'احتساب نتيجة ترم',
      this.numbersFrom(record)
    );
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: status === 'approved' ? 'اعتماد نتيجة ترم' : 'احتساب نتيجة ترم',
        studentId: student.id,
        details: `${[record.studyBook, record.term].filter(Boolean).join(' - ')}: ${record.verdictLabel}${record.policyVersionId ? ` • سياسة ${record.policyVersionId} (${record.policyFingerprint})` : ''}`,
        policyVersionId: record.policyVersionId || '',
        policyFingerprint: record.policyFingerprint || '',
        actorName: record.computedBy, actorUid: record.computedById, actorRole: record.computedByRole, actorRoleLabel: record.computedByRoleLabel
      });
    }
    return record;
  },

  /* سجل تغيير لكل مرحلة اعتماد: من اعتمد ومتى، وبأي مرحلة. سجلان لنتيجة
     واحدة حين تمرّ بالمرحلتين، لا سجل واحد يمحو الأولى. */
  async writeResultChangeRecord(student, term, before, after, actor, finalStage) {
    if (typeof ChangeRecord === 'undefined' || typeof ChangeRecord.write !== 'function') return null;
    try {
      return await ChangeRecord.write({
        area: 'term_result',
        path: 'direct',
        reason: finalStage ? 'الاعتماد النهائي للأب الكاهن' : 'الاعتماد المبدئي — ينتظر اعتماد الأب الكاهن',
        target: {
          collection: 'students',
          docId: String(student.id),
          label: `${student.name || student.id} — ${after.termLabel || after.term || term}`
        },
        steps: [
          { field: `academicTerms.${term}.resultStatus`, before: before?.resultStatus || 'not_created', after: after?.resultStatus || '' }
        ]
      }, actor);
    } catch (error) {
      console.error('تعذر كتابة سجل تغيير النتيجة', error);
      return null;
    }
  },

  /* الاعتماد يعتمد النتيجة المحتسبة كما هي — لا يعيد الحساب.
     لو السجلات تغيّرت بعد الاحتساب، يُرفض ويُطلب إعادة احتساب. */
  async markApproved(student, termId, actor = {}, options = {}) {
    this.requireLoadedSettings();
    const term = this.termId(termId);
    const saved = TermPerformance.resultEntry(student, term);
    if (!this.canApprove(actor)) {
      throw this.resultError('FORBIDDEN_APPROVAL', 'ليس لديك صلاحية اعتماد نتائج الترم');
    }
    if (!saved || !saved.resultStatus || saved.resultStatus === 'not_created') {
      throw this.resultError('NOT_REVIEWED', 'لا توجد نتيجة محتسبة لهذا الترم', { termId: term });
    }
    const currentState = this.resultStateOf(saved);
    if (currentState === 'APPROVED') {
      throw this.resultError('ALREADY_APPROVED', 'النتيجة معتمدة بالفعل', { termId: term });
    }
    /* إرجاع/رفض سابقان لا يُعتمدان مباشرة: يُعاد الاحتساب أولًا فيعودان NOT_REVIEWED. */
    if (currentState === 'RETURNED' || currentState === 'REJECTED') {
      throw this.resultError('INVALID_STATE', currentState === 'RETURNED'
        ? 'النتيجة مُرجعة للمراجعة — أعد الاحتساب قبل الاعتماد'
        : 'النتيجة مرفوضة — أعد الاحتساب قبل الاعتماد', { termId: term, state: currentState });
    }
    const reviewOnly = options.stage === 'review';
    const finalStage = reviewOnly ? false : this.isFinalApprover(actor, saved);
    const actorInfo = this.actorStamp(actor);
    const preparedId = String(saved.preparedById || saved.computedById || '');
    const reviewedId = String(saved.reviewedById || saved.preliminaryApprovedById || '');
    /* لا اعتماد نهائي لنتيجة لم تُراجع: القانون يفصل NOT_REVIEWED عن PENDING_APPROVAL. */
    if (currentState === 'NOT_REVIEWED' && finalStage) {
      throw this.resultError('NOT_REVIEWED', 'لا يمكن اعتماد النتيجة نهائيًا قبل مراجعتها واعتمادها مبدئيًا', { termId: term, state: currentState });
    }
    if (currentState === 'PENDING_APPROVAL' && !finalStage) {
      throw this.resultError('INVALID_STATE', 'النتيجة معتمدة مبدئيًا وتنتظر اعتماد الأب الكاهن', { termId: term, state: currentState });
    }
    const targetState = finalStage ? 'APPROVED' : 'PENDING_APPROVAL';
    if (!this.canTransition(currentState, targetState)) {
      throw this.resultError('INVALID_STATE', `انتقال غير مسموح من ${currentState} إلى ${targetState}`, { termId: term, from: currentState, to: targetState });
    }
    /* D2 فصل المهام: المحضّر لا يراجع عمله، والمراجع لا يعتمد نفسه، والمعتمِد
       النهائي شخص ثالث مستقل عن المحضّر والمراجع. غياب الهويات = رفض افتراضي. */
    if (!finalStage) {
      if (!preparedId) {
        throw this.resultError('SOD_VIOLATION', 'لا تُراجع نتيجة بلا هوية محضّر مسجلة — أعد احتساب النتيجة أولًا', { termId: term });
      }
      if (actorInfo.uid && actorInfo.uid === preparedId) {
        throw this.resultError('SOD_VIOLATION', 'لا يجوز أن يراجع المحضّر النتيجة نفسها — يلزم مراجع مستقل', { termId: term });
      }
    } else {
      if (!preparedId || !reviewedId) {
        throw this.resultError('SOD_VIOLATION', 'الاعتماد النهائي يلزمه محضّر ومراجع مستقل مسجلان — لا اعتماد بلا مراجعة', { termId: term });
      }
      if (preparedId === reviewedId) {
        throw this.resultError('SOD_VIOLATION', 'المراجع والمحضّر شخص واحد — يلزم فصل المهام', { termId: term });
      }
      if (actorInfo.uid && (actorInfo.uid === preparedId || actorInfo.uid === reviewedId)) {
        throw this.resultError('SOD_VIOLATION', 'المعتمِد النهائي يجب أن يكون مستقلاً عن المحضّر والمراجع', { termId: term });
      }
    }
    /* حارس الاعتماد: لا تُعتمد نتيجة نوتتها مبدئية لأن شهرًا بلا تسجيل.
       الاعتماد يحوّل الصفر المؤقت إلى حكم نهائي، فالمطلوب إكمال التسجيل أو تأكيد الشهر. */
    if (saved.verdictKey === 'pending') {
      const pending = Array.isArray(saved.sections?.spiritual?.pendingMonths) ? saved.sections.spiritual.pendingMonths : [];
      throw new Error(`لا يمكن اعتماد النتيجة: الحكم موقوف على النوتة الروحية — ${pending.length} شهر بلا تسجيل${pending.length ? ` (${pending.join('، ')})` : ''}. أكمل التسجيل أو أكّد الشهر كعدم تقديم، ثم أعد الاحتساب.`);
    }
    const stamp = new Date().toISOString();
    const who = actorInfo.name || '—';
    const savedSubjects = Array.isArray(saved.sections?.exams?.subjects) && saved.sections.exams.subjects.length
      ? saved.sections.exams.subjects
      : (Array.isArray(saved.subjects) ? saved.subjects : []);

    /* المواد المحمولة: اللي تحت حد النجاح يُضاف لتحميل الترم القادم (باختيار خادم إعداد خدام)،
       واللي نجح فيه دلوقتي بيتقفل. الاعتماد نفسه لا يعيد حساب أي درجة. */
    const open = this.openCarried(student);
    const chosen = Array.isArray(options.carriedSubjects) ? options.carriedSubjects.map(String) : [];
    const added = savedSubjects
      .filter(row => row.status === 'failed' && chosen.includes(String(row.subject)))
      .filter(row => !open.some(item => String(item.subject) === String(row.subject)))
      .map(row => ({
        subject: row.subject, label: row.label || row.subject,
        fromTermId: term, fromBook: saved.studyBook || '',
        grade: row.grade === undefined ? null : row.grade,
        addedAt: stamp, addedBy: who, addedById: actorInfo.uid
      }));
    const resolved = open
      .filter(item => {
        const row = savedSubjects.find(sub => String(sub.subject) === String(item.subject));
        return row && row.status === 'passed';
      })
      .map(item => ({ ...item, resolvedTermId: term, resolvedAt: stamp, resolvedBy: who, resolvedById: actorInfo.uid }));
    const carriedSubjects = open
      .filter(item => !resolved.some(done => String(done.subject) === String(item.subject)))
      .concat(added);

    /* الاعتماد النهائي يمرّ على نتيجة معتمدة مبدئيًا كما هي: لا يعيد احتساب
       ولا يعيد المواد المحمولة التي حُددت في المرحلة الأولى. */
    const finalizing = finalStage && currentState === 'PENDING_APPROVAL';
    let record = finalizing
      ? {
        ...saved,
        resultStatus: 'approved',
        resultState: 'APPROVED',
        approvedBy: who,
        approvedById: actorInfo.uid,
        approvedByRole: actorInfo.role,
        approvedByRoleLabel: actorInfo.roleLabel,
        approvedAt: stamp,
        reviewedBy: saved.reviewedBy || saved.preliminaryApprovedBy || '',
        reviewedById: saved.reviewedById || saved.preliminaryApprovedById || '',
        reviewedByRole: saved.reviewedByRole || '',
        reviewedByRoleLabel: saved.reviewedByRoleLabel || saved.preliminaryApprovedByRoleLabel || '',
        reviewedAt: saved.reviewedAt || saved.preliminaryApprovedAt || '',
        approvedFromComputedAt: saved.approvedFromComputedAt || saved.computedAt || '',
        finalizedBy: who,
        finalizedById: actorInfo.uid,
        finalizedAt: stamp,
        awaitingFinalApproval: false,
        updatedAt: stamp
      }
      : {
        ...saved,
        resultStatus: 'pending_approval',
        resultState: 'PENDING_APPROVAL',
        approvedBy: saved.approvedBy || '',
        approvedById: saved.approvedById || '',
        approvedByRole: saved.approvedByRole || '',
        approvedByRoleLabel: saved.approvedByRoleLabel || '',
        approvedAt: saved.approvedAt || '',
        approvedFromComputedAt: saved.computedAt || '',
        reviewedBy: who,
        reviewedById: actorInfo.uid,
        reviewedByRole: actorInfo.role,
        reviewedByRoleLabel: actorInfo.roleLabel,
        reviewedAt: stamp,
        preliminaryApprovedBy: who,
        preliminaryApprovedById: actorInfo.uid,
        preliminaryApprovedByRoleLabel: actorInfo.roleLabel,
        preliminaryApprovedAt: stamp,
        awaitingFinalApproval: true,
        carriedAdded: added,
        carriedResolved: resolved,
        updatedAt: stamp
      };
    record = this.ensurePolicyLink(record, term);
    if (!finalizing && (added.length || resolved.length)) await this.writeCarried(student, carriedSubjects);
    record = await this.writeAcademicTerm(student, record);
    await this.writeResultChangeRecord(student, term, saved, record, actor, finalizing || finalStage);
    /* تثبيت سياسة الترم لحظة الاعتماد من القيم التي حُكم بها فعلًا (policyUsed):
       بعد كده إعادة احتساب هذا الترم تقرأ اللقطة، فلا يغيّرها تعديل لاحق على الإعدادات. */
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.ensureTermSnapshot === 'function') {
      try { await SystemConfig.ensureTermSnapshot(term, record.policyUsed, { ...actorInfo, name: who }); }
      catch (error) { console.error('تعذر تثبيت لقطة سياسة الترم', error); }
    }
    await this.writeResultAudit(student, term,
      finalizing || finalStage ? 'result.approve_final' : 'result.approve_preliminary',
      {
        resultStatus: saved.resultStatus,
        resultState: currentState,
        resultVersion: Number(saved.resultVersion) || 1,
        policyVersionId: saved.policyVersionId || (saved.policyUsed && saved.policyUsed.policyVersionId) || '',
        verdictKey: saved.verdictKey || ''
      },
      {
        resultStatus: record.resultStatus,
        resultState: record.resultState || this.resultStateOf(record),
        resultVersion: Number(record.resultVersion) || 1,
        policyVersionId: record.policyVersionId || '',
        policyFingerprint: record.policyFingerprint || '',
        verdictKey: record.verdictKey || '',
        verdictLabel: record.verdictLabel || '',
        approvedBy: record.approvedBy || '',
        approvedAt: record.approvedAt || record.preliminaryApprovedAt || ''
      },
      actor,
      finalizing || finalStage ? 'الاعتماد النهائي للأب الكاهن' : 'الاعتماد المبدئي — ينتظر اعتماد الأب الكاهن',
      this.numbersFrom(record)
    );
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: 'اعتماد نتيجة ترم',
        studentId: student.id,
        details: `${[record.studyBook, record.term].filter(Boolean).join(' - ')}: ${record.verdictLabel} — اعتماد الاحتساب المحفوظ${record.policyVersionId ? ` • سياسة ${record.policyVersionId} (${record.policyFingerprint})` : ''}${added.length ? ` • مواد محمولة أُضيفت: ${added.map(item => item.label).join('، ')}` : ''}`,
        policyVersionId: record.policyVersionId || '',
        policyFingerprint: record.policyFingerprint || '',
        actorName: actorInfo.name, actorUid: actorInfo.uid, actorRole: actorInfo.role, actorRoleLabel: actorInfo.roleLabel
      });
    }
    /* الكتاب الحالي بعد الاعتماد: القواعد تفلتر عليه، فالاعتماد يثبّته على الملف */
    if (typeof DB !== 'undefined' && typeof DB.syncStudentCurrentBook === 'function') {
      try { await DB.syncStudentCurrentBook(student.id); } catch (error) { console.error('تعذر تثبيت الكتاب الحالي', error); }
    }
    return record;
  },

  /* مراجعة النتيجة ورفعها للاعتماد: NOT_REVIEWED → PENDING_APPROVAL.
     منفصلة عن الاعتماد النهائي حتى لا يستطيع الأب الكاهن تجاوز المراجعة. */
  async markReviewed(student, termId, actor = {}, options = {}) {
    return this.markApproved(student, termId, actor, { ...options, stage: 'review' });
  },

  async submitForApproval(student, termId, actor = {}, options = {}) {
    return this.markReviewed(student, termId, actor, options);
  },

  async writeStateTransitionChangeRecord(student, term, before, after, actor, reason) {
    if (typeof ChangeRecord === 'undefined' || typeof ChangeRecord.write !== 'function') return null;
    try {
      return await ChangeRecord.write({
        area: 'term_result',
        path: 'direct',
        reason: reason || '',
        target: {
          collection: 'students',
          docId: String(student.id),
          label: `${student.name || student.id} — ${after.termLabel || after.term || term}`
        },
        steps: [
          { field: `academicTerms.${term}.resultStatus`, before: before?.resultStatus || 'not_created', after: after?.resultStatus || '' },
          { field: `academicTerms.${term}.resultState`, before: this.resultStateOf(before || {}), after: this.resultStateOf(after || {}) }
        ]
      }, actor);
    } catch (error) {
      console.error('تعذر كتابة سجل تغيير حالة النتيجة', error);
      return null;
    }
  },

  async transitionResultState(student, termId, actor, targetState, details = {}) {
    this.requireLoadedSettings();
    const term = this.termId(termId);
    const target = String(targetState || '').toUpperCase();
    const action = details.action || (target === 'RETURNED' ? 'result.return' : 'result.reject');
    const reason = details.reason || (target === 'RETURNED' ? 'إرجاع النتيجة للمراجعة' : 'رفض النتيجة');
    const savedForAllow = TermPerformance.resultEntry(student, term);
    const allowed = details.allow ? details.allow(actor, savedForAllow) : this.canApprove(actor);
    if (!allowed) {
      throw this.resultError('FORBIDDEN_APPROVAL', 'ليس لديك صلاحية اتخاذ قرار على النتيجة', { termId: term });
    }
    const saved = TermPerformance.resultEntry(student, term);
    if (!saved || !saved.resultStatus || saved.resultStatus === 'not_created') {
      throw this.resultError('NOT_REVIEWED', 'لا توجد نتيجة محتسبة لهذا الترم', { termId: term });
    }
    const currentState = this.resultStateOf(saved);
    if (currentState === 'APPROVED') {
      throw this.resultError('INVALID_STATE', 'النتيجة معتمدة — التصحيح يمر بإنشاء إصدار جديد لا بتغيير حالتها مباشرة', { termId: term, state: currentState });
    }
    if (!this.canTransition(currentState, target)) {
      throw this.resultError('INVALID_STATE', `انتقال غير مسموح من ${currentState} إلى ${target}`, { termId: term, from: currentState, to: target });
    }
    const stamp = new Date().toISOString();
    const actorInfo = this.actorStamp(actor);
    const who = actorInfo.name || '—';
    const preparedId = String(saved.preparedById || saved.computedById || '');
    const reviewedId = String(saved.reviewedById || saved.preliminaryApprovedById || '');
    if (actorInfo.uid && ((preparedId && actorInfo.uid === preparedId) || (reviewedId && actorInfo.uid === reviewedId))) {
      throw this.resultError('SOD_VIOLATION', 'قرار النتيجة يجب أن يتخذه شخص مستقل عن المحضّر والمراجع', { termId: term });
    }
    const resultStatus = this.resultStatusForState(target);
    const record = {
      ...saved,
      resultStatus,
      resultState: target,
      awaitingFinalApproval: false,
      updatedAt: stamp
    };
    if (target === 'RETURNED') {
      record.returnedAt = stamp;
      record.returnedBy = who;
      record.returnedById = actorInfo.uid;
      record.returnedByRole = actorInfo.role;
      record.returnReason = reason;
    } else {
      record.rejectedAt = stamp;
      record.rejectedBy = who;
      record.rejectedById = actorInfo.uid;
      record.rejectedByRole = actorInfo.role;
      record.rejectReason = reason;
    }
    const written = await this.writeAcademicTerm(student, record);
    await this.writeStateTransitionChangeRecord(student, term, saved, written, actor, reason);
    await this.writeResultAudit(student, term, action,
      { resultStatus: saved.resultStatus, resultState: currentState, resultVersion: Number(saved.resultVersion) || 1 },
      { resultStatus: written.resultStatus, resultState: target, resultVersion: Number(written.resultVersion) || 1, reason },
      actor, reason, this.numbersFrom(written));
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: target === 'RETURNED' ? 'إرجاع نتيجة ترم للمراجعة' : 'رفض نتيجة ترم',
        studentId: student.id,
        details: `${[written.studyBook, written.term].filter(Boolean).join(' - ')}: ${reason}`,
        policyVersionId: written.policyVersionId || '',
        actorName: who, actorUid: actorInfo.uid, actorRole: actorInfo.role, actorRoleLabel: actorInfo.roleLabel
      });
    }
    return written;
  },

  async markReturned(student, termId, actor = {}, details = {}) {
    return this.transitionResultState(student, termId, actor, 'RETURNED', { ...details, action: 'result.return' });
  },

  async markRejected(student, termId, actor = {}, details = {}) {
    return this.transitionResultState(student, termId, actor, 'REJECTED', {
      ...details,
      action: 'result.reject',
      allow: (candidate, rec) => this.isFinalApprover(candidate, rec)
    });
  },

  /* تصحيح سجل تُحسب منه نتيجة معتمدة: الاعتماد لا يبقى فوق رقم تحرّك.
     النتيجة ترجع «تحت المراجعة» فيلزم اعتماد جديد، والسجل يقول من صحّح
     وماذا تحرّك ولماذا رجعت النتيجة. لا تُفتح نتيجة معتمدة على سجل لم يتحرك. */
  async reopenAfterCorrection(student, termId, actor = {}, details = {}) {
    const term = this.termId(termId);
    const saved = TermPerformance.resultEntry(student, term);
    if (!saved || saved.resultStatus !== 'approved') return null;
    if (!this.isFinalApprover(actor, saved)) {
      throw this.resultError('FORBIDDEN_APPROVAL', 'إرجاع النتيجة المعتمدة للتصحيح من صلاحية الأب الكاهن أو مفوّضه النهائي', { termId: term });
    }
    const stamp = new Date().toISOString();
    const actorInfo = this.actorStamp(actor);
    const who = actorInfo.name || '—';
    const previousVersion = Number(saved.resultVersion) || 1;
    const nextVersion = previousVersion + 1;
    const history = Array.isArray(saved.resultVersions) ? JSON.parse(JSON.stringify(saved.resultVersions)) : [];
    /* الإصدار السابق يُحفظ كما اعتمده الأب الكاهن تمامًا، ولا تُعدَّل أرقامه ولا ختمه. */
    const archived = JSON.parse(JSON.stringify(saved));
    delete archived.resultVersions;
    archived.resultStatus = 'approved';
    archived.resultState = 'APPROVED';
    archived.resultVersion = previousVersion;
    const resultVersions = [...history, archived];
    const record = {
      ...saved,
      resultStatus: 'under_review',
      resultState: 'NOT_REVIEWED',
      resultVersion: nextVersion,
      resultVersions,
      approvedAt: '',
      approvedBy: '',
      approvedById: '',
      approvedByRole: '',
      approvedByRoleLabel: '',
      reviewedBy: '',
      reviewedById: '',
      reviewedByRole: '',
      reviewedByRoleLabel: '',
      reviewedAt: '',
      preliminaryApprovedBy: '',
      preliminaryApprovedById: '',
      preliminaryApprovedByRoleLabel: '',
      preliminaryApprovedAt: '',
      preparedBy: '',
      preparedById: '',
      preparedByRole: '',
      preparedByRoleLabel: '',
      preparedAt: '',
      finalizedBy: '',
      finalizedById: '',
      finalizedAt: '',
      awaitingFinalApproval: false,
      reopenedAt: stamp,
      reopenedBy: who,
      reopenedById: actorInfo.uid,
      reopenedByRole: actorInfo.role,
      reopenReason: details.reason || 'تصحيح سجل محسوب',
      previousApproval: {
        approvedAt: saved.approvedAt || '',
        approvedBy: saved.approvedBy || '',
        approvedById: saved.approvedById || '',
        verdictLabel: saved.verdictLabel || '',
        resultVersion: previousVersion
      },
      updatedAt: stamp
    };
    const existing = (Array.isArray(student.academicTerms) ? student.academicTerms : [])
      .filter(item => item && String(item.termId) !== String(term));
    const academicTerms = [...existing, record];
    const changePayload = {
      area: 'term_result',
      path: 'direct',
      reason: details.reason || '',
      target: {
        collection: 'students',
        docId: String(student.id),
        label: `${student.name || student.id} — ${record.termLabel || record.term || term}`
      },
      steps: [
        { field: `academicTerms.${term}.resultStatus`, before: 'approved', after: 'under_review' },
        { field: `academicTerms.${term}.resultVersion`, before: previousVersion, after: nextVersion },
        ...(Array.isArray(details.steps) ? details.steps : [])
      ]
    };
    const collection = (typeof COLLECTIONS !== 'undefined' && COLLECTIONS.STUDENTS) || 'students';
    if (typeof db !== 'undefined' && typeof writeBatch === 'function' && typeof ChangeRecord !== 'undefined') {
      const batch = writeBatch(db);
      batch.update(doc(db, collection, String(student.id)), {
        academicTerms,
        updatedAt: typeof serverTimestamp === 'function' ? serverTimestamp() : stamp
      });
      /* المرآة في الدفعة نفسها: القواعد تمنع تعديل السجلات المعتمدة، فالفتح يسبق التصحيح */
      batch.set(doc(db, 'termResultStatus', `${student.id}__${term}`), {
        studentId: String(student.id), termId: String(term), status: 'under_review', state: 'NOT_REVIEWED',
        preparedById: '', preparedBy: '', preparedByRole: '',
        reviewedById: '', reviewedBy: '', reviewedByRole: '',
        approvedById: '', approvedBy: '', approvedByRole: '',
        preliminaryApprovedById: '', preliminaryApprovedBy: '',
        updatedAt: typeof serverTimestamp === 'function' ? serverTimestamp() : stamp
      }, { merge: true });
      ChangeRecord.appendTo(batch, changePayload, actor);
      await batch.commit();
    } else {
      await DB.updateStudent(student.id, { academicTerms });
      if (typeof ChangeRecord !== 'undefined') await ChangeRecord.write(changePayload, actor);
    }
    student.academicTerms = academicTerms;
    if (Array.isArray(AppData.students)) {
      const index = AppData.students.findIndex(item => String(item.id) === String(student.id));
      if (index !== -1) AppData.students[index] = { ...AppData.students[index], academicTerms };
    }
    await this.writeResultAudit(student, term, 'result.reopen',
      {
        resultStatus: 'approved',
        resultState: 'APPROVED',
        resultVersion: previousVersion,
        policyVersionId: saved.policyVersionId || (saved.policyUsed && saved.policyUsed.policyVersionId) || '',
        approvedAt: saved.approvedAt || ''
      },
      {
        resultStatus: 'under_review',
        resultState: 'NOT_REVIEWED',
        resultVersion: nextVersion,
        policyVersionId: record.policyVersionId || '',
        reopenedAt: stamp,
        reopenReason: record.reopenReason || '',
        reason: record.reopenReason || '',
        actor: { uid: actorInfo.uid, name: who, role: actorInfo.role }
      },
      actor,
      details.reason || 'تصحيح سجل محسوب',
      { previousApproval: record.previousApproval || {}, previousVersion, newVersion: nextVersion, numbers: this.numbersFrom(record) }
    );
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: 'إرجاع نتيجة معتمدة للمراجعة بعد تصحيح',
        studentId: student.id,
        details: `${[record.studyBook, record.term].filter(Boolean).join(' - ')}: ${details.reason || 'تصحيح سجل محسوب'} • إصدار ${nextVersion} (السابق ${previousVersion} محفوظ)${record.policyVersionId ? ` • سياسة ${record.policyVersionId}` : ''}`,
        policyVersionId: record.policyVersionId || '',
        policyFingerprint: record.policyFingerprint || '',
        actorName: who, actorUid: actorInfo.uid, actorRole: actorInfo.role, actorRoleLabel: actorInfo.roleLabel
      });
    }
    return record;
  },

  /* هل تغيّرت السجلات بعد آخر احتساب؟ يُستخدم قبل الاعتماد وبعد الاعتماد للتنبيه. */
  staleness(student, termId) {
    const term = this.termId(termId);
    const saved = TermPerformance.resultEntry(student, term);
    const status = saved.resultStatus || 'not_created';
    if (status === 'not_created' || !Array.isArray(saved.subjects) || !saved.subjects.length) {
      return { hasRecord: false, stale: false, saved, live: null };
    }
    const live = this.evaluate(student, term);
    const savedAttendance = Number(saved.attendancePercent);
    const savedSpiritual = Number(saved.spiritualCommitment);
    const savedCoursework = Number(saved.courseworkPercent);
    const stale = live.verdict.key !== (saved.verdictKey || '')
      || live.verdict.label !== (saved.verdictLabel || '')
      || Math.abs(live.attendancePercent - (Number.isFinite(savedAttendance) ? savedAttendance : live.attendancePercent)) > 0.05
      || Math.abs(live.spiritualCommitment - (Number.isFinite(savedSpiritual) ? savedSpiritual : live.spiritualCommitment)) > 0.05
      || Math.abs(live.courseworkPercent - (Number.isFinite(savedCoursework) ? savedCoursework : live.courseworkPercent)) > 0.05
      || this.examsChanged(saved, live)
      || this.policyChanged(saved, live);
    return { hasRecord: true, stale, saved, live };
  },

  /* تغيّر سياسة الترم بعد الاحتساب: نفس المفاتيح التي يُحكم بها، مقارنةً واحدة واحدة.
     بدونه قد يُعتمد حكم محسوب بحدود قديمة بعد أن غيّر الأب الكاهن الحدود. */
  policyChanged(saved, live) {
    const before = saved?.policyUsed || null;
    const after = live?.policyUsed || null;
    if (!before || !after) return false;
    const successKeys = ['minExamEntryPercent', 'spiritualRequired', 'courseworkRequired', 'minSubjectPass'];
    const spiritualKeys = ['recordDays', 'dailyFullDays', 'confessionTermMin', 'confessionTermFull', 'communionTermMin', 'communionTermFull'];
    const changed = successKeys.some(key => Number(before.successPolicy?.[key]) !== Number(after.successPolicy?.[key]))
      || spiritualKeys.some(key => Number(before.spiritualPolicy?.[key]) !== Number(after.spiritualPolicy?.[key]));
    return changed;
  },

  /* تغيّر امتحان بعد الاحتساب: إدخال درجة جديدة أو تعديل درجة أو تغيّر حالة المادة.
     بدونه قد يُعتمد ترتيب مبني على درجة امتحان قديمة. */
  examsChanged(saved, live) {
    const rows = (Array.isArray(saved?.sections?.exams?.subjects) && saved.sections.exams.subjects.length)
      ? saved.sections.exams.subjects
      : (Array.isArray(saved?.subjects) ? saved.subjects : []);
    const current = live?.sections?.exams?.subjects || [];
    const scoreOf = row => (row && row.examEntered !== false && row.examPercent !== null && row.examPercent !== undefined && Number.isFinite(Number(row.examPercent)))
      ? Number(row.examPercent) : null;
    return rows.some(row => {
      const now = current.find(item => String(item.subject) === String(row.subject));
      if (!now) return true;
      const before = scoreOf(row), after = scoreOf(now);
      if (before === null && after === null) return String(row.status || '') !== String(now.status || '');
      if (before === null || after === null) return true;
      return Math.abs(before - after) > 0.05 || String(row.status || '') !== String(now.status || '');
    });
  },

  /* بوابة إغلاق الترم: لا يُغلق ترم قبل اعتماد جميع نتائج دارسيه، وتُعاد
     قائمة من لم تُعتمد نتيجته (بما فيهم من لا نتيجة له) بسبب كل واحد. */
  termMembers(termId) {
    const term = String(termId || '');
    const students = (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [];
    const belongs = student => {
      const terms = Array.isArray(student?.academicTerms) ? student.academicTerms : [];
      if (terms.some(item => String(item?.termId) === term)) return true;
      const enrollments = Array.isArray(student?.enrollments) ? student.enrollments : [];
      return enrollments.some(item => String(item?.termId) === term);
    };
    return students.filter(student => student && belongs(student));
  },

  termCloseGate(termId) {
    const term = this.termId(termId);
    const members = this.termMembers(term);
    const unapproved = [];
    members.forEach(student => {
      const saved = TermPerformance.resultEntry(student, term) || {};
      const resultStatus = saved.resultStatus || 'not_created';
      const state = resultStatus === 'not_created' ? 'NOT_REVIEWED' : this.resultStateOf(saved);
      if (state !== 'APPROVED') {
        unapproved.push({
          studentId: student.id,
          name: student.name || student.id,
          code: student.code || '',
          resultStatus,
          resultState: state,
          reason: resultStatus === 'not_created' ? 'NO_RESULT' : state
        });
      }
    });
    return {
      ok: unapproved.length === 0,
      termId: term,
      code: unapproved.length === 0 ? null : 'TERM_HAS_UNAPPROVED_RESULTS',
      total: members.length,
      approvedCount: members.length - unapproved.length,
      count: unapproved.length,
      unapproved
    };
  },

  assertTermCanClose(termId) {
    const gate = this.termCloseGate(termId);
    if (gate.ok) return gate;
    throw this.resultError('TERM_HAS_UNAPPROVED_RESULTS',
      `لا يمكن إغلاق الترم: ${gate.count} دارسًا لم تُعتمد نتائجهم`, {
        termId: gate.termId,
        unapproved: gate.unapproved,
        count: gate.count,
        gate
      });
  },

  /* الاعتماد مرحلتان: الأمين يعتمد مبدئيًا (فتنتظر النتيجة اعتماد الأب)،
     والأب يعتمد نهائيًا. مشغّلو المنصة (R-TEC) ليسوا معتمدين بأي مسار. */
  /* لا نتيجة على ترم لم يُقرأ: إعدادات لم تصل من الخادم تعني أن معرّف الترم
     سيُخمَّن، وحساب على ترم مخمَّن أسوأ من رسالة خطأ. */
  requireLoadedSettings() {
    if (typeof AppData !== 'undefined' && AppData.settingsLoaded === false) {
      throw new Error('لم تُقرأ إعدادات الترم من الخادم — لا تُحتسب نتيجة على ترم غير معروف. أعد تحميل الصفحة.');
    }
  },
  /* D2: الاعتماد النهائي للأب الكاهن أو مفوّض نهائي نشط وسارٍ في نطاق السجل،
     ولا يشمل المطوّر ولا أدمن المنصة ولا أمين الخدمة بلا تفويض. */
  hasActiveFinalDelegation(actor = {}, record = null) {
    const data = actor?.data || actor || {};
    const uid = String(data.uid || data.id || actor?.uid || '');
    if (!uid) return false;
    const pools = [];
    const push = value => {
      if (!value) return;
      if (Array.isArray(value)) pools.push(...value);
      else pools.push(value);
    };
    if (actor.finalApprovalDelegations) push(actor.finalApprovalDelegations);
    if (actor.finalApprovalDelegation) push(actor.finalApprovalDelegation);
    if (actor.delegation) push(actor.delegation);
    if (typeof State !== 'undefined') {
      if (State.finalApprovalDelegations) push(State.finalApprovalDelegations);
      if (State.finalApprovalDelegation) push(State.finalApprovalDelegation);
    }
    if (typeof AppData !== 'undefined') {
      if (AppData.finalApprovalDelegations) push(AppData.finalApprovalDelegations);
      if (AppData.finalApprovalDelegation) push(AppData.finalApprovalDelegation);
    }
    const toMillis = value => {
      if (!value) return null;
      if (typeof value?.toMillis === 'function') return value.toMillis();
      if (typeof value?.seconds === 'number') return value.seconds * 1000;
      const parsed = Date.parse(String(value));
      return Number.isNaN(parsed) ? null : parsed;
    };
    const now = Date.now();
    return pools.some(raw => {
      if (!raw || typeof raw !== 'object') return false;
      const owner = String(raw.uid || raw.delegationId || raw.id || '');
      if (owner && owner !== uid) return false;
      if (raw.active === false || raw.status === 'revoked' || raw.revoked === true) return false;
      const start = toMillis(raw.startDateTs || raw.startDate || raw.validFrom);
      const end = toMillis(raw.endDateTs || raw.endDate || raw.validUntil);
      if (start !== null && now < start) return false;
      if (end !== null && now > end) return false;
      const classes = Array.isArray(raw.classGroups) ? raw.classGroups.map(String) : [];
      const subjects = Array.isArray(raw.subjects) ? raw.subjects.map(String) : [];
      if (record) {
        const classGroup = String(record.classGroup || record.batchYear || record.class || '');
        const subject = String(record.subject || record.studySubject || '');
        if (classes.length && !classes.includes(classGroup)) return false;
        if (subjects.length && !subjects.includes(subject)) return false;
      }
      return true;
    });
  },

  isFinalApprover(actor = {}, record = null) {
    const data = actor?.data || actor || {};
    if (!data || typeof data !== 'object') return false;
    if (this.isTechnicalActor(data)) return false;
    if (typeof Helpers !== 'undefined' && typeof Helpers.isFatherPriest === 'function') {
      try { if (Helpers.isFatherPriest(data)) return true; } catch (_) { /* ignore */ }
    }
    if (String(data.role || '').toLowerCase() === 'priest') return true;
    return this.hasActiveFinalDelegation(actor, record);
  },

  canCompute(user) {
    if (!user || user.type === 'student') return false;
    const data = user.data || user || {};
    if (!data || typeof data !== 'object') return false;
    if (String(data.role || '').toLowerCase() === 'student' || data.type === 'student') return false;
    if (this.isTechnicalActor(data)) return false;
    const role = String(data.role || '').toLowerCase();
    if (role === 'priest' || role === 'service_manager') return true;
    if (typeof Helpers === 'undefined') return false;
    try {
      if (typeof Helpers.isSuperAdmin === 'function' && Helpers.isSuperAdmin(data)) return true;
    } catch (_) { /* ignore */ }
    try {
      if (typeof Helpers.canEditGrades === 'function' && Helpers.canEditGrades(data)) return true;
    } catch (_) { /* ignore */ }
    try {
      if (typeof Helpers.canViewAllGrades === 'function' && Helpers.canViewAllGrades(data)) return true;
    } catch (_) { /* ignore */ }
    return false;
  },

  canApprove(user) {
    if (!user || user.type === 'student') return false;
    const data = user.data || user || {};
    if (!data || typeof data !== 'object') return false;
    if (String(data.role || '').toLowerCase() === 'student' || data.type === 'student') return false;
    if (this.isTechnicalActor(data)) return false;
    if (this.isFinalApprover(user)) return true;
    const role = String(data.role || '').toLowerCase();
    if (role === 'service_manager' || role === 'assistant_service_manager') return true;
    if (typeof Helpers === 'undefined') return false;
    try {
      if (typeof Helpers.isSuperAdmin === 'function' && Helpers.isSuperAdmin(data)) return true;
    } catch (_) { /* ignore */ }
    try {
      if (typeof Helpers.isServiceManager === 'function' && Helpers.isServiceManager(data)) return true;
    } catch (_) { /* ignore */ }
    return typeof Helpers.hasMatrixPermission === 'function'
      && Helpers.hasMatrixPermission(data, 'grades', 'approve') === true;
  },

  // وصف قصير للحدود المستخدمة — يظهر في الشاشة والبيان المطبوع
  limitsSummary(evaluation) {
    const limits = evaluation.limits || {};
    const parts = [
      `دخول الامتحان: حضور ${limits.minExamEntryPercent}% + كل بند نوتة ${limits.spiritualRequired}%`,
      `أهلية الخدمة: أعمال سنة ${limits.serviceRequired}%`
    ];
    if (limits.minSubjectPass !== undefined) parts.push(`نجاح المادة ${limits.minSubjectPass}%`);
    return parts.join(' • ');
  }
};
