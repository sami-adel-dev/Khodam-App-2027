const CourseworkEngine = {
  types() { return AppData.settings.courseworkTypes?.length ? AppData.settings.courseworkTypes.map(item => ({ max: 20, active: true, ...item })) : COURSEWORK_TYPES_DEFAULT.map(item => ({ ...item })); },
  bonusItems() { return AppData.settings.courseworkBonus?.length ? AppData.settings.courseworkBonus.map(item => ({ max: 0, active: true, ...item })) : COURSEWORK_BONUS_DEFAULT.map(item => ({ ...item })); },
  safeScore(value, max) { return Math.max(0, Math.min(max, parseFloat(value) || 0)); },

  // سقوف أعمال السنة كما هي مضبوطة الآن (لا أرقام مثبتة في الشاشات)
  maxima(types, bonusItems) {
    const coreList = Array.isArray(types) ? types : this.types();
    const bonusList = Array.isArray(bonusItems) ? bonusItems : this.bonusItems();
    const core = coreList.filter(item => item.active !== false).reduce((sum, item) => sum + (Number(item.max) || 0), 0);
    const bonus = bonusList.filter(item => item.active !== false).reduce((sum, item) => sum + (Number(item.max) || 0), 0);
    return { core, bonus, total: core + bonus };
  },

  /* بند الدرس: عنصر له عدد دروس محدَّد في الترم، ولكل درس درجة قصوى (١٠).
     يبقى للبند وزن واحد من أعمال السنة، وتُجمع دروسه ثم تُنسب إلى (عدد الدروس × درجة الدرس). */
  isLessonType(source) { return Number(source?.occurrences) > 1; },
  lessonCount(source) { return Math.max(1, Number(source?.occurrences) || 1); },
  lessonMax(source) { return Math.max(1, Number(source?.lessonMax) || 10); },
  /* وزن الدرس الواحد من وزن البند نفسه: 20% على خمسة دروس = 4% لكل درس.
     الرقم مشتق لا مخزَّن، حتى لا يختلف عن وزن البند أبدًا. */
  lessonWeight(source) {
    const count = this.lessonCount(source);
    const max = Math.max(0, Number(source?.max) || 0);
    return Math.round((max / count) * 100) / 100;
  },

  /* الدروس المسجّلة لبند في ترم واحد: للعرض والمتبقي، ولقفل عدد الدروس بعد أول تسجيل. */
  recordedLessons(records, termId, key) {
    return (records || []).filter(r => r && r.courseworkType === key && r.isDeduction !== true
      && Number(r.lesson) >= 1 && (!termId || String(r.termId || '') === String(termId)));
  },

  // آخر درجة لكل درس (لا تُجمع إعادة الإدخال لنفس الدرس مرتين)
  lessonRows(records, studentId, key) {
    const rows = (records || []).filter(r => String(r.studentId) === String(studentId)
      && r.courseworkType === key && r.isDeduction !== true);
    const byLesson = new Map();
    rows.forEach(record => {
      const lesson = Math.max(1, Number(record.lesson) || 1);
      const stamp = String(record.updatedAt || record.createdAt || '');
      const previous = byLesson.get(lesson);
      if (!previous || stamp >= String(previous.updatedAt || previous.createdAt || '')) byLesson.set(lesson, record);
    });
    return [...byLesson.entries()].sort((a, b) => a[0] - b[0]).map(([lesson, record]) => ({ lesson, record }));
  },

  /* درجة بند واحد: {score, max, percent} — score دائمًا من درجة البند (max) ليتساوى العرض مع الحساب.
     بنود الدروس تُقاس على (عدد الدروس × ١٠) ثم تُحوَّل إلى درجة البند. */
  scoreItem(records, studentId, source, isBonus) {
    const itemMax = Math.max(0, Number(source.max) || 0);
    if (this.isLessonType(source)) {
      const lessonMax = this.lessonMax(source);
      const count = this.lessonCount(source);
      const rows = this.lessonRows(records, studentId, source.key);
      const lessons = rows.map(row => ({
        lesson: row.lesson,
        score: this.safeScore(row.record.score, lessonMax),
        max: lessonMax,
        note: row.record.note || '',
        submittedAt: row.record.submittedAt || row.record.updatedAt || row.record.createdAt || '',
        submittedByName: row.record.submittedByName || '',
        /* درس بعد العدد المقرر للترم: يبقى في السجل ولا يدخل في المجموع */
        counted: row.lesson <= count
      }));
      const raw = lessons.filter(lesson => lesson.counted).reduce((sum, lesson) => sum + lesson.score, 0);
      const rawMax = count * lessonMax;
      const percent = rawMax > 0 ? Math.min(100, raw / rawMax * 100) : 0;
      const missing = [];
      for (let lesson = 1; lesson <= count; lesson++) {
        if (!lessons.some(row => row.lesson === lesson)) missing.push(lesson);
      }
      return {
        score: Math.round(percent / 100 * itemMax * 100) / 100,
        max: itemMax, percent: Math.round(percent * 10) / 10,
        raw: Math.round(raw * 100) / 100, rawMax,
        lessons, missingLessons: missing, extraLessons: lessons.filter(lesson => !lesson.counted).map(lesson => lesson.lesson),
        lessonMax, occurrences: count, lessonWeight: this.lessonWeight(source)
      };
    }
    const rows = (records || []).filter(r => String(r.studentId) === String(studentId)
      && r.courseworkType === source.key && Boolean(r.isBonus) === Boolean(isBonus) && r.isDeduction !== true);
    const raw = rows.length > 1
      ? rows.reduce((total, record) => total + this.safeScore(record.score, record.maxScore || itemMax), 0)
      : this.safeScore(rows[0]?.score, itemMax);
    const score = Math.round(Math.min(itemMax, raw) * 100) / 100;
    return {
      score, max: itemMax,
      percent: itemMax > 0 ? Math.round(score / itemMax * 1000) / 10 : 0
    };
  },

  /* جدول بونص تسميع المزامير بالتواريخ: لكل نافذة نسبة، تُقرأ من تاريخ تسجيل التسميع لا يدويًا.
     الشرائح بشهور الترم، فيتماشى الجدول مع أي ترم. */
  scheduleOptions(options = {}) {
    /* جدول المزامير وتاريخ الترم وشهر بدايته من إعدادات الترم المطلوب نفسه،
       لا من الإعداد العام الحالي ولا من الترم الجاري. */
    const termId = options.termId
      || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
    const termSettings = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function' && termId)
      ? SystemConfig.settingsFor(termId)
      : null;
    const settings = termSettings || ((typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {});
    const schedule = (Array.isArray(options.schedule) && options.schedule.length) ? options.schedule
      : ((Array.isArray(settings.courseworkPsalmsSchedule) && settings.courseworkPsalmsSchedule.length) ? settings.courseworkPsalmsSchedule
        : (typeof PSALMS_BONUS_SCHEDULE_DEFAULT !== 'undefined' ? PSALMS_BONUS_SCHEDULE_DEFAULT : []));
    let termStart = options.termStart || '';
    let termEnd = options.termEnd || '';
    if ((!termStart || !termEnd) && typeof SystemConfig !== 'undefined' && typeof SystemConfig.termPolicies === 'function') {
      try {
        const period = SystemConfig.termPolicies(termId).termPeriod || {};
        termStart = termStart || period.startDate || '';
        termEnd = termEnd || period.endDate || '';
      } catch { /* بلا تقويم ترم: تُستخدم أول نافذة */ }
    }
    let startTermMonth = Number(options.startTermMonth) || 0;
    if (!startTermMonth && settings && Number(settings.courseworkPsalmsStartTermMonth) >= 1) {
      startTermMonth = Number(settings.courseworkPsalmsStartTermMonth);
    }
    if (!startTermMonth && typeof SystemConfig !== 'undefined' && typeof SystemConfig.psalmsStartTermMonth === 'function') {
      try { startTermMonth = Number(SystemConfig.psalmsStartTermMonth()) || 0; } catch { /* الشهر الثاني افتراضيًا */ }
    }
    if (!startTermMonth) startTermMonth = (typeof PSALMS_BONUS_START_TERM_MONTH !== 'undefined' ? PSALMS_BONUS_START_TERM_MONTH : 2);
    return { schedule, termStart, termEnd, startTermMonth };
  },

  psalmsSchedule(records, studentId, options = {}) {
    const resolved = this.scheduleOptions(options);
    const schedule = resolved.schedule;
    if (!Array.isArray(schedule) || !schedule.length) return null;
    const key = options.key || 'psalms';
    const rows = (records || []).filter(r => String(r.studentId) === String(studentId)
      && r.courseworkType === key && r.isDeduction !== true && r.isBonus !== true);
    const dates = rows.map(r => this.localDate(r.updatedAt || r.createdAt || r.date || '')).filter(Boolean).sort();
    if (!dates.length) return null;
    return this.scheduleBand(dates[0], schedule, resolved.termStart, resolved.termEnd, resolved.startTermMonth);
  },

  // تاريخ محلي بصيغة YYYY-MM-DD (لا UTC) حتى لا ينتقل تسجيل الليل ليوم سابق
  localDate(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  // شهور الترم بالترتيب: 'YYYY-MM' من بداية الترم إلى نهايته
  termMonths(termStart, termEnd) {
    const start = this.localDate(termStart).slice(0, 7);
    const end = this.localDate(termEnd).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(start) || !/^\d{4}-\d{2}$/.test(end) || start > end) return [];
    const list = [];
    let [year, month] = start.split('-').map(Number);
    const [endYear, endMonth] = end.split('-').map(Number);
    for (let i = 0; i < 24 && (year < endYear || (year === endYear && month <= endMonth)); i++) {
      list.push(`${year}-${String(month).padStart(2, '0')}`);
      month++;
      if (month > 12) { month = 1; year++; }
    }
    return list;
  },

  // آخر يوم في شهر 'YYYY-MM'
  monthEndOf(monthKey) {
    const [year, month] = String(monthKey || '').split('-').map(Number);
    if (!year || !month) return '';
    return new Date(Date.UTC(year, month, 0, 12, 0, 0)).toISOString().slice(0, 10);
  },

  /* الشريحة حسب موقع تاريخ التسميع داخل شهور الترم:
     قبل بداية الترم = أول نافذة، وبعد آخر شهر = آخر نافذة (بخصمها). */
  /* الشريحة تُقرأ من شهر التسميع لا من شهر الترم: التسميع يبدأ من الشهر الثاني من الترم
     (أغسطس في ترم يوليو-ديسمبر، وفبراير في ترم يناير-يونيو)، ثم خمس شرائح متتابعة. */
  scheduleBand(recordDate, schedule, termStart, termEnd, startTermMonth = 2) {
    const date = this.localDate(recordDate);
    if (!date) return null;
    let months = this.termMonths(termStart, termEnd);
    if (!months.length) {
      /* بلا نهاية ترم معروفة: تُبنى الشهور من بداية الترم حتى تكفي شرائح الجدول */
      const start = this.localDate(termStart).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(start)) {
        const [year0, month0] = start.split('-').map(Number);
        for (let i = 0; i < 12; i++) {
          const total = month0 - 1 + i;
          months.push(`${year0 + Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, '0')}`);
        }
      }
    }
    const key = date.slice(0, 7);
    let termMonth = 1;
    let beforeTerm = false;
    let afterTerm = false;
    if (months.length) {
      const found = months.indexOf(key);
      if (found >= 0) termMonth = found + 1;
      else if (key < months[0]) { termMonth = 1; beforeTerm = true; }
      else { termMonth = months.length; afterTerm = true; }
    }
    const offset = Math.max(1, Number(startTermMonth) || 2) - 1;
    const recitationMonth = termMonth - offset;
    const beforeStart = recitationMonth < 1;
    const sorted = [...schedule].sort((a, b) => (Number(a.throughRecitationMonth) || 0) - (Number(b.throughRecitationMonth) || 0));
    /* بعد آخر شهر في الترم تُطبق آخر شريحة، حتى لو كان الترم أقصر من الجدول */
    const band = afterTerm ? null : sorted.find(item => Math.max(1, recitationMonth) <= (Number(item.throughRecitationMonth) || 0));
    const chosen = band || sorted[sorted.length - 1];
    const bandTermMonth = (Number(chosen.throughRecitationMonth) || Math.max(1, recitationMonth)) + offset;
    const deadlineMonth = months.length ? months[Math.min(bandTermMonth, months.length) - 1] : '';
    return {
      percent: Number(chosen.percent) || 0,
      label: chosen.label || '',
      termMonth,
      recitationMonth: Math.max(1, recitationMonth),
      startTermMonth: offset + 1,
      throughRecitationMonth: Number(chosen.throughRecitationMonth) || Math.max(1, recitationMonth),
      deadline: deadlineMonth ? this.monthEndOf(deadlineMonth) : '',
      recordedAt: date,
      afterLast: !band,
      beforeTerm,
      beforeStart,
      afterTerm
    };
  },

  // تفصيل كل بند على حدة (المسابقات الخمس + بنود البونص + الخصومات + جدول التسميع)
  breakdown(records, studentId, options = {}) {
    const coreTypes = (Array.isArray(options.types) ? options.types : this.types()).filter(item => item.active);
    const bonusTypes = (Array.isArray(options.bonusItems) ? options.bonusItems : this.bonusItems()).filter(item => item.active);
    const item = (source, isBonus) => {
      const value = this.scoreItem(records, studentId, source, isBonus);
      return {
        key: source.key, label: source.label || source.key, icon: source.icon || '',
        max: Number(source.max) || 0, score: value.score, isBonus: Boolean(isBonus),
        percent: value.percent,
        lessons: value.lessons || null, missingLessons: value.missingLessons || null,
        extraLessons: value.extraLessons || null, occurrences: value.occurrences || null,
        lessonMax: value.lessonMax || null, lessonWeight: value.lessonWeight === undefined ? null : value.lessonWeight,
        raw: value.raw === undefined ? null : value.raw, rawMax: value.rawMax === undefined ? null : value.rawMax
      };
    };
    const deductions = (records || []).filter(r => String(r.studentId) === String(studentId) && r.isDeduction === true)
      .reduce((sum, r) => sum + this.safeScore(r.score, 20), 0);
    const schedule = this.psalmsSchedule(records, studentId, options);
    const bonus = bonusTypes.map(source => item(source, true));
    if (schedule) {
      bonus.push({
        key: 'psalmsSchedule', label: 'بونص تسميع مسابقة المزامير (بالتاريخ)', icon: '🗓️',
        itemKey: 'psalms', max: Math.max(0, schedule.percent), score: schedule.percent, isBonus: true,
        percent: Math.max(0, schedule.percent), derived: true, schedule
      });
    }
    return {
      core: coreTypes.map(source => item(source, false)),
      bonus,
      deductions: Math.round(deductions * 100) / 100,
      schedule
    };
  },

  total(records, studentId, options = {}) {
    const coreTypes = Array.isArray(options.types) ? options.types : this.types();
    const bonusTypes = Array.isArray(options.bonusItems) ? options.bonusItems : this.bonusItems();
    const core = coreTypes.filter(item => item.active).reduce((sum, source) =>
      sum + this.scoreItem(records, studentId, source, false).score, 0);
    const bonus = bonusTypes.filter(item => item.active).reduce((sum, source) =>
      sum + this.scoreItem(records, studentId, source, true).score, 0);
    const schedule = this.psalmsSchedule(records, studentId, options);
    const schedulePercent = schedule ? Number(schedule.percent) || 0 : 0;
    const deductions = records.filter(r => String(r.studentId) === String(studentId) && r.isDeduction === true)
      .reduce((sum, r) => sum + this.safeScore(r.score, 20), 0);
    return {
      core: Math.round(core * 100) / 100,
      bonus: Math.round(bonus * 100) / 100,
      schedule: schedulePercent,
      deductions: Math.round(deductions * 100) / 100,
      total: Math.max(0, Math.round((core + bonus + schedulePercent - deductions) * 100) / 100)
    };
  }
};
