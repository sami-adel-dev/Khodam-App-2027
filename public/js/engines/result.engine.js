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
      policySnapshot: performance.policy?.successPolicy || this.policy(term),
      /* سياسة الترم كاملة كما كانت وقت الاحتساب: حدود، نوتة، أوزان، بنود أعمال سنة،
         تقويم الترم، وإصدار الإعدادات. تُحفظ في سجل الدارس حتى يُطبع السجل الأكاديمي
         بعد سنين بالقيم التي حُكم بها فعلًا، ولا تُقرأ من الإعدادات الحية وقت العرض. */
      policyUsed: performance.policy ? {
        termId: term,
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
    const record = {
      termId: evaluation.termId,
      academicYear: period.academicYear || '',
      term: period.termLabel || period.term || '',
      studyBook: period.studyBook || '',
      termStart: period.startDate || '',
      termEnd: period.endDate || '',
      resultStatus: status || 'under_review',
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
      updatedAt: stamp
    };
    if (status === 'approved') {
      record.approvedBy = who.name || '—';
      record.approvedById = who.uid;
      record.approvedByRole = who.role;
      record.approvedByRoleLabel = who.roleLabel;
      record.approvedAt = stamp;
    }
    return record;
  },

  // كتابة سجل الترم في ملف الدارس (يستبدل سجل نفس الترم فقط)
  async writeAcademicTerm(student, record) {
    const existing = (Array.isArray(student.academicTerms) ? student.academicTerms : [])
      .filter(item => item && String(item.termId) !== String(record.termId));
    const academicTerms = [...existing, record];
    await DB.updateStudent(student.id, { academicTerms });
    /* مرآة الحالة: القواعد تقرأها لتمنع تعديل سجلات نتيجة معتمدة */
    if (typeof DB.setTermResultStatus === 'function') {
      try { await DB.setTermResultStatus(student.id, record.termId, record.resultStatus); }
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
    const previous = TermPerformance.resultEntry(student, term);
    const evaluation = this.evaluate(student, term);
    let status = options.status || 'under_review';
    /* إعادة احتساب على نتيجة معتمدة مبدئيًا: لا تسقط من طابور الأب بصمت.
       الأرقام لم تتحرك ⇒ تبقى «تحت الاعتماد» بختمها. تحركت ⇒ تُسحب بكتابة
       صريحة في سجل التغيير، وتصير «تحت المراجعة» ليراها الأب. */
    const wasPending = previous && previous.resultStatus === 'pending_approval';
    let withdrawn = false;
    if (wasPending && status === 'under_review') {
      if (!this.resultNumbersMoved(previous, evaluation)) status = 'pending_approval';
      else withdrawn = true;
    }
    const record = this.buildRecord(evaluation, status, actor);
    if (wasPending && status === 'pending_approval') {
      record.preliminaryApprovedBy = previous.preliminaryApprovedBy || '';
      record.preliminaryApprovedById = previous.preliminaryApprovedById || '';
      record.preliminaryApprovedByRoleLabel = previous.preliminaryApprovedByRoleLabel || '';
      record.preliminaryApprovedAt = previous.preliminaryApprovedAt || '';
      record.awaitingFinalApproval = true;
      record.recomputedAt = new Date().toISOString();
      record.recomputedBy = actor?.name || actor?.email || '';
    }
    await this.writeAcademicTerm(student, record);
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
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: status === 'approved' ? 'اعتماد نتيجة ترم' : 'احتساب نتيجة ترم',
        studentId: student.id,
        details: `${[record.studyBook, record.term].filter(Boolean).join(' - ')}: ${record.verdictLabel}`,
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
    if (!saved || !saved.resultStatus || saved.resultStatus === 'not_created') {
      throw new Error('لا توجد نتيجة محتسبة لهذا الترم');
    }
    if (saved.resultStatus === 'approved') {
      throw new Error('النتيجة معتمدة بالفعل');
    }
    const finalStage = this.isFinalApprover(actor);
    if (saved.resultStatus === 'pending_approval' && !finalStage) {
      throw new Error('النتيجة معتمدة مبدئيًا وتنتظر اعتماد الأب الكاهن');
    }
    /* حارس الاعتماد: لا تُعتمد نتيجة نوتتها مبدئية لأن شهرًا بلا تسجيل.
       الاعتماد يحوّل الصفر المؤقت إلى حكم نهائي، فالمطلوب إكمال التسجيل أو تأكيد الشهر. */
    if (saved.verdictKey === 'pending') {
      const pending = Array.isArray(saved.sections?.spiritual?.pendingMonths) ? saved.sections.spiritual.pendingMonths : [];
      throw new Error(`لا يمكن اعتماد النتيجة: الحكم موقوف على النوتة الروحية — ${pending.length} شهر بلا تسجيل${pending.length ? ` (${pending.join('، ')})` : ''}. أكمل التسجيل أو أكّد الشهر كعدم تقديم، ثم أعد الاحتساب.`);
    }
    const stamp = new Date().toISOString();
    const actorInfo = this.actorStamp(actor);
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
    const finalizing = finalStage && saved.resultStatus === 'pending_approval';
    const record = finalizing
      ? {
        ...saved,
        resultStatus: 'approved',
        approvedBy: who,
        approvedById: actorInfo.uid,
        approvedByRole: actorInfo.role,
        approvedByRoleLabel: actorInfo.roleLabel,
        approvedAt: stamp,
        approvedFromComputedAt: saved.approvedFromComputedAt || saved.computedAt || '',
        finalizedBy: who,
        finalizedById: actorInfo.uid,
        finalizedAt: stamp,
        updatedAt: stamp
      }
      : {
        ...saved,
        resultStatus: finalStage ? 'approved' : 'pending_approval',
        approvedBy: finalStage ? who : (saved.approvedBy || ''),
        approvedById: finalStage ? actorInfo.uid : (saved.approvedById || ''),
        approvedByRole: finalStage ? actorInfo.role : (saved.approvedByRole || ''),
        approvedByRoleLabel: finalStage ? actorInfo.roleLabel : (saved.approvedByRoleLabel || ''),
        approvedAt: finalStage ? stamp : (saved.approvedAt || ''),
        approvedFromComputedAt: saved.computedAt || '',
        preliminaryApprovedBy: finalStage ? (saved.preliminaryApprovedBy || '') : who,
        preliminaryApprovedById: finalStage ? (saved.preliminaryApprovedById || '') : actorInfo.uid,
        preliminaryApprovedByRoleLabel: finalStage ? (saved.preliminaryApprovedByRoleLabel || '') : actorInfo.roleLabel,
        preliminaryApprovedAt: finalStage ? (saved.preliminaryApprovedAt || '') : stamp,
        awaitingFinalApproval: !finalStage,
        carriedAdded: added,
        carriedResolved: resolved,
        updatedAt: stamp
      };
    if (!finalizing && (added.length || resolved.length)) await this.writeCarried(student, carriedSubjects);
    await this.writeAcademicTerm(student, record);
    await this.writeResultChangeRecord(student, term, saved, record, actor, finalizing || finalStage);
    /* تثبيت سياسة الترم لحظة الاعتماد من القيم التي حُكم بها فعلًا (policyUsed):
       بعد كده إعادة احتساب هذا الترم تقرأ اللقطة، فلا يغيّرها تعديل لاحق على الإعدادات. */
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.ensureTermSnapshot === 'function') {
      try { await SystemConfig.ensureTermSnapshot(term, record.policyUsed, { ...actorInfo, name: who }); }
      catch (error) { console.error('تعذر تثبيت لقطة سياسة الترم', error); }
    }
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: 'اعتماد نتيجة ترم',
        studentId: student.id,
        details: `${[record.studyBook, record.term].filter(Boolean).join(' - ')}: ${record.verdictLabel} — اعتماد الاحتساب المحفوظ${added.length ? ` • مواد محمولة أُضيفت: ${added.map(item => item.label).join('، ')}` : ''}`,
        actorName: actorInfo.name, actorUid: actorInfo.uid, actorRole: actorInfo.role, actorRoleLabel: actorInfo.roleLabel
      });
    }
    /* الكتاب الحالي بعد الاعتماد: القواعد تفلتر عليه، فالاعتماد يثبّته على الملف */
    if (typeof DB !== 'undefined' && typeof DB.syncStudentCurrentBook === 'function') {
      try { await DB.syncStudentCurrentBook(student.id); } catch (error) { console.error('تعذر تثبيت الكتاب الحالي', error); }
    }
    return record;
  },

  /* تصحيح سجل تُحسب منه نتيجة معتمدة: الاعتماد لا يبقى فوق رقم تحرّك.
     النتيجة ترجع «تحت المراجعة» فيلزم اعتماد جديد، والسجل يقول من صحّح
     وماذا تحرّك ولماذا رجعت النتيجة. لا تُفتح نتيجة معتمدة على سجل لم يتحرك. */
  async reopenAfterCorrection(student, termId, actor = {}, details = {}) {
    const term = this.termId(termId);
    const saved = TermPerformance.resultEntry(student, term);
    if (!saved || saved.resultStatus !== 'approved') return null;
    const stamp = new Date().toISOString();
    const actorInfo = this.actorStamp(actor);
    const who = actorInfo.name || '—';
    const record = {
      ...saved,
      resultStatus: 'under_review',
      reopenedAt: stamp,
      reopenedBy: who,
      reopenedById: actorInfo.uid,
      reopenedByRole: actorInfo.role,
      reopenReason: details.reason || 'تصحيح سجل محسوب',
      previousApproval: {
        approvedAt: saved.approvedAt || '',
        approvedBy: saved.approvedBy || '',
        approvedById: saved.approvedById || '',
        verdictLabel: saved.verdictLabel || ''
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
        studentId: String(student.id), termId: String(term), status: 'under_review',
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
    if (typeof DB.addLog === 'function') {
      await DB.addLog({
        action: 'إرجاع نتيجة معتمدة للمراجعة بعد تصحيح',
        studentId: student.id,
        details: `${[record.studyBook, record.term].filter(Boolean).join(' - ')}: ${details.reason || 'تصحيح سجل محسوب'}`,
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

  /* الاعتماد مرحلتان: الأمين يعتمد مبدئيًا (فتنتظر النتيجة اعتماد الأب)،
     والأب يعتمد نهائيًا. مشغّلو المنصة يُعدّون اعتمادًا نهائيًا كالأب. */
  /* لا نتيجة على ترم لم يُقرأ: إعدادات لم تصل من الخادم تعني أن معرّف الترم
     سيُخمَّن، وحساب على ترم مخمَّن أسوأ من رسالة خطأ. */
  requireLoadedSettings() {
    if (typeof AppData !== 'undefined' && AppData.settingsLoaded === false) {
      throw new Error('لم تُقرأ إعدادات الترم من الخادم — لا تُحتسب نتيجة على ترم غير معروف. أعد تحميل الصفحة.');
    }
  },
  isFinalApprover(actor = {}) {
    const data = actor?.data || actor || {};
    const role = String(data.role || '').toLowerCase();
    if (typeof Helpers !== 'undefined' && typeof Helpers.isFatherPriest === 'function' && Helpers.isFatherPriest(data)) return true;
    return ['priest', 'dev', 'developer', 'admin'].includes(role);
  },

  canCompute(user) {
    if (!user || user.type === 'student') return false;
    const data = user.data || {};
    return user.type === 'admin' || Helpers.isSuperAdmin(data) || Helpers.canEditGrades(data) || Helpers.canViewAllGrades(data);
  },

  canApprove(user) {
    if (!user || user.type === 'student') return false;
    const data = user.data || {};
    if (Helpers.isSuperAdmin(data)) return true;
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
