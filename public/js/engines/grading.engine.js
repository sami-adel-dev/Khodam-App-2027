const GRADING_SYSTEM = {
  regular: { attendance: 20, evaluations: 30, exam: 50, total: 100 },
  hymns: { attendance: 20, evaluations: 20, exam: 60, total: 100 },
  /* الأوزان من إعدادات الترم المطلوب: الترم مطلوب صراحةً، ولا ترم افتراضي،
     لأن الوزن الذي حُكم به سجل ترم سابق هو وزن ذلك الترم لا وزن اليوم. */
  getWeights(subject, termId) {
    if (!termId) throw new Error('GradingEngine.getWeights: معرّف الترم مطلوب — مرّر الترم الذي تُحسب له الدرجة');
    const kind = subject === 'hymns' ? 'hymns' : 'regular';
    const resolved = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function')
      ? SystemConfig.settingsFor(termId) : null;
    const configured = resolved && resolved.gradingWeights ? resolved.gradingWeights[kind] : null;
    if (configured && Number(configured.total) > 0) return configured;
    return kind === 'hymns' ? this.hymns : this.regular;
  },
  calculateSubjectGrade(studentId, subject, totalWeeks, totalEvaluations, termId) {
    const weights = this.getWeights(subject, termId);
    let attRecords = AppData.attendance.filter(a => a.studentId === studentId && a.type !== 'visitation' && a.subject === subject);
    if (attRecords.length === 0) attRecords = AppData.attendance.filter(a => a.studentId === studentId && a.type !== 'visitation');
    const presentCount = attRecords.filter(a => a.status === 'present').length;
    const attendancePercent = totalWeeks > 0 ? presentCount / totalWeeks : 0;
    const attendanceScore = Math.round(attendancePercent * weights.attendance * 100) / 100;
    const evals = AppData.evaluations.filter(e => e.studentId === studentId && e.subject === subject);
    let evalScore = 0;
    if (totalEvaluations > 0) {
      const evalTotal = evals.reduce((sum, e) => sum + (e.score || 0), 0);
      const maxEvalTotal = 10 * totalEvaluations;
      const evalPercent = maxEvalTotal > 0 ? evalTotal / maxEvalTotal : 0;
      evalScore = Math.round(evalPercent * weights.evaluations * 100) / 100;
    }
    const exam = AppData.exams.find(e => e.studentId === studentId && e.subject === subject);
    const examRaw = exam ? (Number(exam.score) || 0) : 0;
    const examMaxRaw = exam ? (Number(exam.maxScore) || 100) : 100;
    const examPercent = exam ? Math.round(examRaw / examMaxRaw * 1000) / 10 : 0;
    /* درجة المادة = درجة الامتحان وحدها من ١٠٠ (قرار مثبّت).
       الحضور والتقييمات تُعرض للتفصيل فقط ولا تدخل في درجة المادة. */
    return {
      attendanceScore, attendancePresent: presentCount, attendanceTotal: totalWeeks,
      evalScore, evalCount: evals.length,
      examScore: examRaw, examMax: examMaxRaw, examPercent, hasExam: Boolean(exam),
      basis: 'exam',
      total: exam ? examPercent : 0,
      max: 100,
      weights
    };
  },
  getGradeLetter(score) {
    if (score >= 90) return { letter: 'A', label: 'ممتاز', color: '#2e7d32' };
    if (score >= 80) return { letter: 'B', label: 'جيد جدًا', color: '#1976d2' };
    if (score >= 70) return { letter: 'C', label: 'جيد', color: '#f9a825' };
    if (score >= 60) return { letter: 'D', label: 'مقبول', color: '#e65100' };
    return { letter: 'F', label: 'ضعيف', color: '#c62828' };
  }
};

