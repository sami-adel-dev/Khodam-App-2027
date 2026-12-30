const AttendanceEngine = {
  currentTermKey() {
    const settings = AppData.settings || {};
    // activeTermId is the new, unique calendar identifier.  Keeping the
    // legacy key here preserves all attendance registered before the calendar.
    if (settings.activeTermId) return settings.activeTermId;
    return encodeURIComponent(`${settings.academicYear || 'عام غير محدد'}::${settings.currentTerm || 'ترم غير محدد'}`);
  },
  /* ---------- الترم من كتاب الدارس ----------
     النظام يسمح بترمين متوازيين: نفس التواريخ وكتابان مختلفان (يناير 2027:
     الكتاب الثاني وكتاب الرابع، كل واحد بترمه). فسجل الدارس لا يُوقَّع بترم
     الكتاب الآخر. الترتيب: ترم جارٍ بالتواريخ، ثم معتمد، ثم أي ترم بهذا الكتاب.
     ولو مافيش ترم بهذا الكتاب نرجع للترم النشط، فالترم الواحد لا يتغيّر سلوكه. */
  termKeyForBook(book) {
    const active = this.currentTermKey();
    const wanted = String(book || '').trim();
    if (!wanted) return active;
    const catalog = (AppData.settings?.termCatalog || []).filter(term => term && term.id);
    const matches = catalog.filter(term => String(term.studyBook || '').trim() === wanted);
    if (!matches.length) return active;
    const today = Date.now();
    const running = matches.filter(term => {
      const start = Date.parse(`${String(term.startDate || '').slice(0, 10)}T00:00:00`);
      const end = Date.parse(`${String(term.endDate || '').slice(0, 10)}T23:59:59`);
      return Number.isFinite(start) && Number.isFinite(end) && today >= start && today <= end;
    });
    const approved = list => list.filter(term => {
      try { return typeof TermSettings !== 'undefined' && typeof TermSettings.statusOf === 'function' && TermSettings.statusOf(term.id) === 'approved'; }
      catch (error) { return false; }
    });
    const pick = approved(running)[0] || running[0] || approved(matches)[0] || matches[0];
    return String(pick?.id || active);
  },
  /* كتاب الدارس اليوم: من دورته وسجله، وإلا المخزَّن */
  bookOfStudent(student) {
    const s = (typeof student === 'string')
      ? (AppData.students || []).find(item => item && String(item.id) === String(student))
      : student;
    if (!s) return '';
    try {
      if (typeof Helpers !== 'undefined' && typeof Helpers.currentBookState === 'function') {
        const state = Helpers.currentBookState(s, this.termInfo(this.currentTermKey()));
        if (state && state.book) return String(state.book);
      }
    } catch (error) { /* حساب الكتاب لا يمنع الكتابة: نرجع للمخزَّن */ }
    return String(s.studyBook || s.class || '');
  },
  termKeyForStudent(student) { return this.termKeyForBook(this.bookOfStudent(student)); },
  /* حقول الوسم لدارس بعينه */
  termFieldsFor(student) { return this.termFields(this.termKeyForStudent(student)); },
  /* ترمات متوازية: تواريخ متقاطعة وكتاب مختلف. وجودها هو ما يفعّل فصل الشاشات */
  parallelTerms() {
    const catalog = (AppData.settings?.termCatalog || []).filter(term => term && term.id && term.startDate && term.endDate);
    const out = [];
    const add = term => { if (!out.some(item => String(item.id) === String(term.id))) out.push(term); };
    catalog.forEach(term => {
      const start = String(term.startDate).slice(0, 10);
      const end = String(term.endDate).slice(0, 10);
      const twin = catalog.find(other => String(other.id) !== String(term.id)
        && String(other.studyBook || '') !== String(term.studyBook || '')
        && String(other.startDate).slice(0, 10) <= end && String(other.endDate).slice(0, 10) >= start);
      if (twin) { add(term); add(twin); }
    });
    return out;
  },
  /* ترم الشاشة لكتاب معيّن: بترمات متوازية الكتاب يحدد الترم، وبلا توازٍ لا يتغير شيء */
  screenTermKey(book) {
    return this.parallelTerms().length ? this.termKeyForBook(book) : this.currentTermKey();
  },
  /* الأسبوع يُحسب من تواريخ الترم نفسه: عدد أيام الخدمة التي حلّت فعلًا، لا من
     عدّاد عام مشترك. العدّاد (settings.currentWeek) يبقى بديلًا لترم بلا تواريخ.
     ملاحظة ترحيل: السجلات المكتوبة قبل هذا التغيير محفوظة برقم الأسبوع القديم،
     فلا تُعاد كتابتها؛ تُصحَّح من مسار تصحيح الحضور لو انزاحت. */
  currentWeek(now = Date.now()) {
    const key = this.currentTermKey();
    const term = (AppData.settings?.termCatalog || []).find(item => item && String(item.id) === String(key));
    if (term && term.startDate && typeof TermSettings !== 'undefined' && typeof TermSettings.currentWeekFor === 'function') {
      const week = Number(TermSettings.currentWeekFor(term, now));
      /* صفر معناه «لم يبدأ»: أول أسبوع هو المفتاح الصحيح للتسجيل، لا صفر */
      if (Number.isFinite(week)) return week > 0 ? week : 1;
    }
    return Number(AppData.settings?.currentWeek) || 1;
  },
  termInfo(termKey) {
    try {
      const key = termKey || this.currentTermKey();
      const configured = (AppData.settings?.termCatalog || []).find(item => item.id === key);
      if (configured) return {
        academicYear: configured.academicYear || '', term: configured.termLabel || configured.term || '',
        studyBook: configured.studyBook || '', startDate: configured.startDate || '', endDate: configured.endDate || '', id: configured.id
      };
      const pieces = decodeURIComponent(key).split('::');
      const [academicYear, maybeBook, maybeTerm] = pieces;
      return { academicYear, studyBook: maybeTerm ? maybeBook : '', term: maybeTerm || maybeBook || '', id: key };
    } catch {
      return { academicYear: AppData.settings.academicYear || '', term: AppData.settings.currentTerm || '', studyBook: '', id: termKey || '' };
    }
  },
  // حقول الترم التي تُختم بها السجلات عند الحفظ (بدون مفتاح id حتى لا يتعارض مع معرّف المستند)
  termFields(termKey = this.currentTermKey()) {
    const info = this.termInfo(termKey);
    return {
      termId: termKey,
      academicYear: info.academicYear || '',
      term: info.term || '',
      studyBook: info.studyBook || ''
    };
  },
  policy(termKey = this.currentTermKey()) {
    const settings = AppData.settings || {};
    const saved = settings.attendancePoliciesByTerm?.[termKey] || settings.attendancePolicy || {};
    return {
      ...ATTENDANCE_POLICY_DEFAULT,
      ...saved,
      lecture1: { ...ATTENDANCE_POLICY_DEFAULT.lecture1, ...(saved.lecture1 || {}) },
      lecture2: { ...ATTENDANCE_POLICY_DEFAULT.lecture2, ...(saved.lecture2 || {}) }
    };
  },
  termOptions() {
    const settings = AppData.settings || {};
    const keys = new Set([this.currentTermKey(), ...Object.keys(settings.attendancePoliciesByTerm || {}), ...(settings.termCatalog || []).map(item => item.id)]);
    return [...keys].map(key => {
      const policy = settings.attendancePoliciesByTerm?.[key] || {};
      const { academicYear, term, studyBook } = this.termInfo(key);
      return { key, label: policy.termLabel || [studyBook, term, academicYear].filter(Boolean).join(' - ') };
    });
  },
  record(records, studentId, week, lecture, termKey = this.currentTermKey()) {
    const matching = records.filter(record => String(record.studentId) === String(studentId)
      && Number(record.week) === Number(week)
      && Number(record.lecture) === Number(lecture)
      && record.type !== 'visitation');
    const termRecord = matching.find(record => record.termId === termKey);
    return termRecord || matching.find(record => !record.termId) || null;
  },
  minutesFromMidnight(time) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return null;
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  },
  delayMinutes(arrivalTime, scheduledStartTime) {
    const arrival = this.minutesFromMidnight(arrivalTime);
    const start = this.minutesFromMidnight(scheduledStartTime);
    return arrival === null || start === null ? null : Math.max(0, arrival - start);
  },
  lectureScore(record = {}, termKey = this.currentTermKey()) {
    const snapshot = record.policySnapshot;
    const policy = snapshot
      ? {
          ...ATTENDANCE_POLICY_DEFAULT,
          ...snapshot,
          lecture1: { ...ATTENDANCE_POLICY_DEFAULT.lecture1, ...(snapshot.lecture1 || {}) },
          lecture2: { ...ATTENDANCE_POLICY_DEFAULT.lecture2, ...(snapshot.lecture2 || {}) }
        }
      : this.policy(termKey);
    const lectureNumber = Number(record.lecture) === 2 ? 2 : 1;
    const lecturePolicy = lectureNumber === 2 ? policy.lecture2 : policy.lecture1;
    const configuredAttendanceMax = Number(lecturePolicy?.attendanceScore ?? policy.lectureAttendanceScore);
    const configuredQuestionsMax = Number(lecturePolicy?.questionsScore ?? policy.lectureQuestionsScore);
    const attendanceMax = Number.isFinite(configuredAttendanceMax) ? Math.max(0, configuredAttendanceMax) : 25;
    const questionsMax = Number.isFinite(configuredQuestionsMax) ? Math.max(0, configuredQuestionsMax) : 25;
    const delay = Number.isFinite(Number(record.delayMinutes))
      ? Math.max(0, Number(record.delayMinutes))
      : this.delayMinutes(record.actualArrivalTime, record.scheduledStartTime) || 0;
    /* الغائب لا يُسأل: لا رصيد حضور ولا نقاط أسئلة، ولو كان في السطر رقم محفوظ. */
    const absentStates = ['absent', 'excused', 'cancelled'];
    const questionInput = Number(record.questionsScore);
    const questionsScore = absentStates.includes(record.status)
      ? 0
      : (Number.isFinite(questionInput) ? Math.max(0, Math.min(questionsMax, questionInput)) : 0);
    let attendanceScore = attendanceMax;
    let attendanceDeduction = 0;
    if (record.status === 'late') {
      /* خصم واحد ثابت داخل نافذة التأخير: ربع رصيد حضور المحاضرة، أيًّا كانت الدقيقة
         التي وصل فيها (٦:٣٠ إلى ٧:٠٠ = ربع واحد). أربعة أرباع = رصيد محاضرة كامل،
         وهو نفس ما يحدث عند بداية المحاضرة التالية (غياب). */
      const deductionPercent = Math.max(0, Math.min(100, Number(policy.delayDeductionPercent) || 25));
      attendanceDeduction = Math.min(attendanceMax, Math.round(attendanceMax * deductionPercent) / 100);
      attendanceScore = attendanceMax - attendanceDeduction;
    } else if (record.status === 'partial') {
      attendanceScore = attendanceMax * Math.max(0, Math.min(100, Number(policy.partialAttendancePercent) || 0)) / 100;
    } else if (absentStates.includes(record.status)) {
      attendanceScore = 0;
    }
    attendanceScore = Math.round(attendanceScore * 100) / 100;
    attendanceDeduction = Math.round(attendanceDeduction * 100) / 100;
    return {
      attendanceMax,
      questionsMax,
      delayMinutes: delay,
      attendanceDeduction,
      attendanceScore,
      questionsScore,
      lectureTotal: Math.round((attendanceScore + questionsScore) * 100) / 100
    };
  },
  dailyScore(firstLecture = {}, secondLecture = {}) {
    const first = this.lectureScore({ ...firstLecture, lecture: 1 });
    const second = this.lectureScore({ ...secondLecture, lecture: 2 });
    return { total: Math.round((first.lectureTotal + second.lectureTotal) * 100) / 100, max: first.attendanceMax + first.questionsMax + second.attendanceMax + second.questionsMax };
  },
  recordedDayScore(first, second, termKey = this.currentTermKey()) {
    return [first, second].reduce((day, record, index) => {
      if (record?.status === 'cancelled') return day;
      const score = this.lectureScore({ ...(record || {}), lecture: index + 1 }, termKey);
      day.max += score.attendanceMax + score.questionsMax;
      if (record?.status) day.total += score.lectureTotal;
      return day;
    }, { total: 0, max: 0 });
  },
  termPoints(records, termKey, held) {
    const unique = new Map();
    (records || []).forEach(record => {
      const key = this._sessionKey(record);
      if (!key) return;
      const previous = unique.get(key);
      if (!previous || (record.termId === termKey && previous.termId !== termKey)) unique.set(key, record);
    });
    let points = 0, max = 0, counted = 0;
    unique.forEach(record => {
      if (record.status === 'cancelled') return;
      const value = this.lectureScore(record, termKey);
      counted++;
      max += value.attendanceMax + value.questionsMax;
      if (record.status) points += value.lectureTotal;
    });
    const defaultLectureMax = this.recordedDayScore(null, null, termKey).max / 2;
    max += Math.max(0, held - counted) * defaultLectureMax;
    return { points: Math.round(points * 100) / 100, max };
  },
  statusLabel(status) {
    return { present: 'حاضر', late: 'متأخر', absent: 'غائب', partial: 'غياب جزئي', excused: 'غياب بعذر', cancelled: 'ملغاة/غير منعقدة' }[status] || status;
  },
  _sessionKey(record) {
    if (!record) return null;
    if (record.week !== undefined && record.week !== null && record.week !== '') return `w_${record.week}_l_${record.lecture || 1}`;
    if (record.studyDay !== undefined && record.studyDay !== null && record.studyDay !== '') return `d_${record.studyDay}_l_${record.lecture || 1}`;
    if (record.date) return `dt_${record.date}_l_${record.lecture || 1}`;
    return null;
  },
  /* تقويم الترم: تواريخه ويوم خدمته وأسابيبه المستثناة ومحاضرات يومه.
     صفّ التقويم أولًا (تواريخه تُزامَن مع الإصدار المعتمد)، وإلا لقطة الترم. */
  termCalendar(termKey = this.currentTermKey()) {
    const settings = (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
    const row = Array.isArray(settings.termCatalog)
      ? settings.termCatalog.find(item => item && String(item.id) === String(termKey)) || null
      : null;
    const policies = typeof SystemConfig !== 'undefined' && SystemConfig.termPolicies
      ? SystemConfig.termPolicies(termKey)
      : null;
    const period = policies?.termPeriod || null;
    const pick = key => {
      const fromRow = row ? row[key] : undefined;
      if (fromRow !== undefined && fromRow !== null && fromRow !== '') return fromRow;
      const fromPeriod = period ? period[key] : undefined;
      if (fromPeriod !== undefined && fromPeriod !== null && fromPeriod !== '') return fromPeriod;
      return undefined;
    };
    const excluded = pick('excludedWeeks');
    return {
      startDate: String(pick('startDate') || '').slice(0, 10),
      endDate: String(pick('endDate') || '').slice(0, 10),
      serviceDay: String(pick('serviceDay') || 'السبت'),
      excludedWeeks: Array.isArray(excluded) ? excluded : [],
      lecturesPerDay: this.lecturesPerDay(pick('lecturesPerWeek'))
    };
  },
  /* محاضرات يوم الخدمة: من إعداد الترم، والافتراض اثنتان — «محاضرتان كل سبت» */
  lecturesPerDay(value) {
    if (typeof TermSettings !== 'undefined' && typeof TermSettings.lecturesPerWeekOf === 'function') {
      const fromSettings = Number(TermSettings.lecturesPerWeekOf({ lecturesPerWeek: value }));
      if (fromSettings > 0) return fromSettings;
    }
    const direct = Number(value);
    return Number.isFinite(direct) && direct > 0 ? Math.min(7, Math.floor(direct)) : 2;
  },
  /* أسابيع الترم من تقويمه: أيام الخدمة بين التاريخين ناقص المستثناة */
  calendarWeeks(termKey = this.currentTermKey()) {
    const calendar = this.termCalendar(termKey);
    if (!calendar.startDate || !calendar.endDate || calendar.endDate < calendar.startDate) return 0;
    if (typeof TermSettings === 'undefined' || typeof TermSettings.weeksBetween !== 'function') return 0;
    const weeks = Number(TermSettings.weeksBetween(calendar.startDate, calendar.endDate, calendar.serviceDay, calendar.excludedWeeks));
    return Number.isFinite(weeks) && weeks > 0 ? weeks : 0;
  },
  configuredLectureCount(termKey = this.currentTermKey()) {
    const policies = typeof SystemConfig !== 'undefined' && SystemConfig.termPolicies
      ? SystemConfig.termPolicies(termKey)
      : null;
    const period = policies?.termPeriod;
    const calendar = this.termCalendar(termKey);
    if (Number(period?.totalLectures) > 0) return Number(period.totalLectures);
    if (Number(period?.totalWeeks) > 0) return Number(period.totalWeeks) * calendar.lecturesPerDay;
    if (Number(policies?.totalLectures) > 0) return Number(policies.totalLectures);
    if (Number(policies?.totalWeeks) > 0) return Number(policies.totalWeeks) * calendar.lecturesPerDay;
    const settings = (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
    if (!policies?.frozen) {
      if (Number(settings.totalLectures) > 0) return Number(settings.totalLectures);
      if (Number(settings.totalWeeks) > 0) return Number(settings.totalWeeks) * calendar.lecturesPerDay;
    }
    /* لا عدد محفوظ: يُحسب من تقويم الترم — أسابيع الخدمة × محاضرات يومها.
       بلا هذا السطر كان المقام يسقط إلى المحاضرات المسجَّلة وحدها، فيقرأ
       دارس عليه محاضرة واحدة ١٠٠٪ في ترم كامل لم يبدأ. */
    const weeks = this.calendarWeeks(termKey);
    if (weeks > 0) return weeks * calendar.lecturesPerDay;
    return 0;
  },
  calculate(records, studentId, termKey = this.currentTermKey()) {
    const policy = this.policy(termKey);
    /* سياسة التأخير من إعدادات الترم المحلولة، لا من الإعداد العام الحالي */
    const termSettings = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function')
      ? SystemConfig.settingsFor(termKey)
      : null;
    const termRecords = (records || []).filter(r => r && r.type !== 'visitation' && (!r.termId || r.termId === termKey));
    const heldSessions = new Set();
    const cancelledSessions = new Set();
    termRecords.forEach(r => {
      const key = this._sessionKey(r);
      if (!key) return;
      if (r.status === 'cancelled') cancelledSessions.add(key);
      else heldSessions.add(key);
    });
    heldSessions.forEach(key => cancelledSessions.delete(key));
    /* الانقطاع: الأسابيع الواقعة داخل فترة انقطاع لا تُحسب غيابًا ولا تُحسب
       من أيام الترم عليه. القاعدة تبقى على الحضور الفعلي وحده. */
    const leaveStudent = (typeof AppData !== 'undefined' && Array.isArray(AppData.students))
      ? AppData.students.find(item => String(item.id) === String(studentId)) : null;
    const leaveWeeks = (typeof StudentLeave !== 'undefined' && leaveStudent)
      ? StudentLeave.weekNumbers(leaveStudent, this.calendarWeeks(termKey), week => {
        const row = typeof Helpers !== 'undefined' && typeof Helpers.getWeekWithDate === 'function'
          ? Helpers.getWeekWithDate(week) : null;
        return row && row.date && row.date !== '—' ? row.date : '';
      })
      : new Set();
    const studentRecords = termRecords.filter(r => String(r.studentId) === String(studentId)
      && r.status !== 'cancelled'
      && !leaveWeeks.has(Number(r.week)));
    const counted = studentRecords;
    const late = studentRecords.filter(r => r.status === 'late').length;
    const rawPresent = studentRecords.filter(r => ['present', 'late'].includes(r.status)).length;
    /* بلا سياسة ترم محلولة لا نخمّن: الافتراضي المعلن في المحرك */
    const delaysPerAbsence = Math.max(1, Number(termSettings && termSettings.delayPolicy ? termSettings.delayPolicy.delaysPerAbsence : null) || 4);
    const delayAbsences = Math.floor(late / delaysPerAbsence);
    const present = Math.max(0, rawPresent - delayAbsences);
    const absent = studentRecords.filter(r => r.status === 'absent').length + delayAbsences;
    const excused = studentRecords.filter(r => r.status === 'excused').length;
    const partial = studentRecords.filter(r => r.status === 'partial').length;
    const partialCredit = studentRecords.reduce((sum, record) => {
      if (record.status !== 'partial') return sum;
      const recordPolicy = record.policySnapshot || (record.termId ? this.policy(record.termId) : (AppData.settings.attendancePolicy || ATTENDANCE_POLICY_DEFAULT));
      return sum + (Number(recordPolicy.partialAttendancePercent ?? ATTENDANCE_POLICY_DEFAULT.partialAttendancePercent) / 100);
    }, 0);
    const attendanceUnits = present + partialCredit;
    const configured = this.configuredLectureCount(termKey);
    const effectiveConfigured = configured > 0 ? Math.max(0, configured - cancelledSessions.size) : 0;
    /* مقام الدارس المنقطع ينقص بقدر جلسات أسابيعه: أسبوع لم يكن فيه لا يُحسب عليه */
    const weekOfSession = new Map();
    termRecords.forEach(record => {
      const key = this._sessionKey(record);
      if (key) weekOfSession.set(key, Number(record.week));
    });
    const leaveHeldSessions = leaveWeeks.size
      ? [...heldSessions].filter(key => leaveWeeks.has(weekOfSession.get(key))).length
      : 0;
    const held = Math.max(0, (Math.max(heldSessions.size, effectiveConfigured) || counted.length) - leaveHeldSessions);
    const percentage = held ? Math.round(attendanceUnits / held * 1000) / 10 : 0;
    const eligible = held > 0 && percentage >= policy.eligibilityPercent;
    const sessions = [...new Set(studentRecords.map(r => r.studyDay || r.week || r.date).filter(Boolean))];
    let currentConsecutive = 0;
    let consecutiveAbsentDays = 0;
    let interruptedAbsences = 0;
    sessions.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).forEach(week => {
      const dayRecords = studentRecords.filter(r => (r.studyDay || r.week || r.date) === week);
      const fullAbsence = dayRecords.length > 0 && dayRecords.every(r => r.status === 'absent');
      if (fullAbsence) { currentConsecutive++; consecutiveAbsentDays = Math.max(consecutiveAbsentDays, currentConsecutive); }
      else currentConsecutive = 0;
    });
    interruptedAbsences = new Set(studentRecords.filter(r => r.status === 'absent').map(r => r.studyDay || r.week || r.date).filter(Boolean)).size;
    return {
      percentage, eligible: eligible ? 'مؤهل' : 'غير مؤهل',
      total: held, held, recorded: counted.length,
      present: present + partial,
      absent, late, excused,
      partial,
      delayAbsences,
      interruptedAbsences,
      consecutiveAbsentDays,
      consecutive: consecutiveAbsentDays,
      remainingInterrupted: Math.max(0, policy.warningInterrupted - interruptedAbsences),
      remainingConsecutive: Math.max(0, policy.warningConsecutive - consecutiveAbsentDays),
      needsWarning: interruptedAbsences >= policy.warningInterrupted || consecutiveAbsentDays >= policy.warningConsecutive,
      warning: interruptedAbsences >= policy.warningInterrupted
        ? `تم بلوغ حد الغياب المتقطع (${policy.warningInterrupted})`
        : consecutiveAbsentDays >= policy.warningConsecutive
          ? `تم بلوغ حد الغياب المتتالي (${policy.warningConsecutive})`
          : ''
    };
  },
  getStatusByArrival(arrivalTime, lectureNumber) {
    const policy = this.policy();
    const rules = lectureNumber === 2 ? policy.lecture2 : policy.lecture1;
    if (this.minutesFromMidnight(arrivalTime) === null) return null;
    const inclusiveBoundary = policy.compareBoundary === 'at';
    if (inclusiveBoundary ? arrivalTime <= rules.quarterAfter : arrivalTime < rules.quarterAfter) return 'present';
    if (inclusiveBoundary ? arrivalTime <= rules.absenceAt : arrivalTime < rules.absenceAt) return 'late';
    return 'absent';
  }
};

function normalizeSubject(subject) {
  const availableBooks = (typeof SystemConfig !== 'undefined' ? SystemConfig.books() : STUDY_BOOKS) || STUDY_BOOKS;
  const safeBooks = Array.isArray(subject.books) ? subject.books.filter(book => availableBooks.includes(book)) : [];
  const value = String(subject.value || subject.id || subject.label || '').trim().toLowerCase().replace(/\s+/g, '-');
  return {
    id: String(subject.id || value),
    value: String(subject.value || value),
    label: String(subject.label || subject.name || 'مادة جديدة'),
    icon: String(subject.icon || '📚'),
    books: safeBooks.length ? safeBooks : availableBooks.slice(0, 1),
    countInTotal: subject.countInTotal !== false,
    competition: subject.competition !== false,
    examQuestions: Math.max(1, parseInt(subject.examQuestions) || 30),
    /* السحب يُحفظ: بلا هذا الحقل يُمحى العلم عند كل حفظ فتعود المادة نشطة */
    retired: subject.retired === true
  };
}

/* ============================================================
   نظام الدرجات
   ============================================================ */
