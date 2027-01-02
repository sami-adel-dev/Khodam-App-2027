/* الأداء الأكاديمي يعتمد على السجلات الأصلية، ولا ينشئ مجاميع أو سجلات مكررة. */
const TermPerformance = {
  currentTermId() { return AttendanceEngine.currentTermKey(); },
  catalog() {
    const configured = Array.isArray(AppData.settings?.termCatalog) ? AppData.settings.termCatalog : [];
    const normalized = configured.filter(item => item && item.id).map(item => ({
      id: String(item.id), studyBook: item.studyBook || '', academicYear: item.academicYear || '',
      termLabel: item.termLabel || item.term || '', startDate: item.startDate || '', endDate: item.endDate || ''
    }));
    const legacyId = this.currentTermId();
    if (!normalized.some(item => item.id === legacyId)) {
      const info = AttendanceEngine.termInfo(legacyId);
      normalized.unshift({ id: legacyId, studyBook: info.studyBook || '', academicYear: info.academicYear || '', termLabel: info.term || '', startDate: AppData.settings?.termStart || '', endDate: AppData.settings?.termEnd || '' });
    }
    return normalized;
  },
  period(termId = this.currentTermId()) {
    return this.catalog().find(item => item.id === termId) || { id: termId, ...AttendanceEngine.termInfo(termId) };
  },
  termState(period, now = new Date()) {
    const start = period?.startDate ? new Date(`${period.startDate}T00:00:00`) : null;
    const end = period?.endDate ? new Date(`${period.endDate}T23:59:59`) : null;
    if (!start || Number.isNaN(start.getTime()) || !end || Number.isNaN(end.getTime())) return { key: 'undated', label: 'التواريخ غير مكتملة' };
    if (end < start) return { key: 'undated', label: 'التواريخ غير مرتبة' };
    if (now < start) return { key: 'upcoming', label: 'لم يبدأ' };
    if (now > end) return { key: 'ended', label: 'منتهٍ' };
    return { key: 'current', label: 'حالي وجارٍ' };
  },
  resultEntry(student, termId) {
    return (Array.isArray(student.academicTerms) ? student.academicTerms : []).find(item => item.termId === termId) || {};
  },
  /* علامات الشهور: تُقرأ من السجلات المحفوظة في visitation_notes بنوع spiritualMonthMark،
     ومعهما أي علامات قديمة في AppData.spiritualMonthMarks حتى لا يضيع قديم. */
  monthMarks(studentId, termId) {
    const fromNotes = (AppData.visitationNotes || [])
      .filter(note => note && note.type === 'spiritualMonthMark'
        && String(note.studentId) === String(studentId)
        && (!note.termId || note.termId === termId))
      .map(note => ({ month: String(note.month || ''), status: String(note.status || ''), noteId: note.id || '' }));
    const legacy = (AppData.spiritualMonthMarks || [])
      .filter(mark => mark && String(mark.studentId) === String(studentId)
        && (!mark.termId || mark.termId === termId))
      .map(mark => ({ month: String(mark.month || ''), status: String(mark.status || ''), noteId: '' }));
    const merged = new Map();
    [...legacy, ...fromNotes].forEach(mark => { if (mark.month) merged.set(mark.month, mark); });
    return [...merged.values()];
  },
  resultStatus(student, termId) { return this.resultEntry(student, termId).resultStatus || 'not_created'; },
  recordsForStudent(records, studentId, termId = this.currentTermId()) {
    return (records || []).filter(record => String(record.studentId) === String(studentId) && (!record.termId || record.termId === termId));
  },
  courseworkMax(types) {
    const list = Array.isArray(types) ? types : CourseworkEngine.types();
    return list.reduce((total, item) => total + (item.countInTotal === false ? 0 : Math.max(0, Number(item.max) || 0)), 0);
  },
  // سياسات وأوزان الترم (من لقطة الترم إن وُجدت، وإلا من الإعدادات الحالية)
  policies(termId = this.currentTermId()) { return SystemConfig.termPolicies(termId); },
  spiritualMonths(period = null, termNotes = [], fallbackNotes = []) {
    const start = String(period?.startDate || '').slice(0, 7);
    const end = String(period?.endDate || '').slice(0, 7);
    const fromDates = [];
    if (/^\d{4}-\d{2}$/.test(start) && /^\d{4}-\d{2}$/.test(end) && start <= end) {
      let [y, m] = start.split('-').map(Number);
      const [ey, em] = end.split('-').map(Number);
      for (let i = 0; i < 24 && (y < ey || (y === ey && m <= em)); i++) {
        fromDates.push(`${y}-${String(m).padStart(2, '0')}`);
        m++;
        if (m > 12) { m = 1; y++; }
      }
    }
    const sourceNotes = (Array.isArray(termNotes) && termNotes.length) ? termNotes : fallbackNotes;
    const fromNotes = [...new Set((sourceNotes || [])
      .filter(n => n && n.type === 'spiritualDaily' && n.noteDate)
      .map(n => String(n.noteDate).slice(0, 7))
      .filter(m => /^\d{4}-\d{2}$/.test(m)))];
    return [...new Set([...fromDates, ...fromNotes])].sort();
  },
  /* بنود النوتة الروحية الستة كما حددها: أربعة يومية + اعتراف شهري + تناول شهري.
     المطلوب الشهري ثابت من الإعداد ولا يتضخم: نقص شهر لا يُضاف إلى الشهر التالي،
     ولا يُعوَّض بمضاعفة الشهر القادم. الشهر الناقص يبقى ناقصًا ويُسمّى،
     والحكم على الترم تراكمي من الحد الأدنى في الإعدادات. */
  /* سياسة النوتة مطلوبة: لا قراءة عامة ولا ترم افتراضي داخل المحرك */
  requireSpiritualPolicy(spiritualPolicy, where) {
    if (spiritualPolicy && typeof spiritualPolicy === 'object' && Object.keys(spiritualPolicy).length) return spiritualPolicy;
    throw new Error(`TermPerformance.${where}: سياسة النوتة مطلوبة — مرّر SystemConfig.settingsFor(termId).spiritualPolicy`);
  },
  spiritualItems(spiritualPolicy) {
    const policy = this.requireSpiritualPolicy(spiritualPolicy, 'spiritualItems');
    const confessionPerMonth = Math.max(1, Number(policy.confessionPerMonth) || 1);
    const communionPerMonth = Math.max(1, Number(policy.communionPerMonth) || 2);
    return [
      { key: 'gospel', label: 'قراءة الإنجيل', short: 'الإنجيل', kind: 'daily', unit: 'يوم' },
      { key: 'morningPrayer', label: 'صلاة باكر', short: 'باكر', kind: 'daily', unit: 'يوم' },
      { key: 'eveningPrayer', label: 'صلاة الغروب', short: 'الغروب', kind: 'daily', unit: 'يوم' },
      { key: 'nightPrayer', label: 'صلاة النوم', short: 'النوم', kind: 'daily', unit: 'يوم' },
      /* الاعتراف: مرة في الشهر = ١٠٠٪ للشهر (هدف متابعة)، والتناول: ٢ = ٦٥٪ و٤ = ١٠٠٪ */
      { key: 'confession', label: 'الاعتراف', short: 'اعتراف', kind: 'monthly', unit: 'مرة',
        perMonth: confessionPerMonth, fullPerMonth: confessionPerMonth,
        minCount: Math.max(1, Number(policy.confessionTermMin) || 3), fullCount: Math.max(1, Number(policy.confessionTermFull) || 6) },
      { key: 'communion', label: 'التناول', short: 'تناول', kind: 'monthly', unit: 'مرة',
        perMonth: communionPerMonth, fullPerMonth: communionPerMonth * 2,
        minCount: Math.max(1, Number(policy.communionTermMin) || 12), fullCount: Math.max(1, Number(policy.communionTermFull) || 24) }
    ];
  },
  /* مقياس البنود اليومية، وهو المقياس الوحيد في النظام كله: المقام هو عدد أيام الشهر
     الذي يضبطه الأب الكاهن في الإعدادات (٢٨ افتراضيًا، ويجوز ٢٥ أو ٢٩ أو ٣٠)، والنسبة
     قسمة مباشرة على المقام. وخط الحد الأدنى (٦٥٪ افتراضيًا) مشتق من العدد نفسه:
     الحد الأدنى بالأيام = ٦٥٪ × أيام الشهر (١٩ يومًا عند ٢٨، و١٧ عند ٢٥). */
  dailyScale(spiritualPolicy) {
    const policy = this.requireSpiritualPolicy(spiritualPolicy, 'dailyScale');
    const gate = Math.max(0, Math.min(100, Number(policy.fulfillmentPercent) || 65));
    const fullDays = Math.max(1, Math.min(31, Number(policy.dailyFullDays) || 28));
    const derivedMinDays = Math.max(1, Math.ceil(gate / 100 * fullDays));
    const typed = Number(policy.dailyMinDaysOverride);
    const hasOverride = Number.isFinite(typed) && typed >= 1;
    const minDays = hasOverride ? Math.max(1, Math.min(31, Math.round(typed))) : derivedMinDays;
    return {
      gate, fullDays, minDays, derivedMinDays, hasOverride,
      /* النسبة المكافئة لخط النجاح، للعرض فقط: النسبة نفسها تبقى المسجَّل ÷ الأيام. */
      passPercent: Math.round(minDays / fullDays * 1000) / 10
    };
  },
  /* النسبة الوحيدة للبنود اليومية: المسجَّل ÷ (أيام الشهر × عدد الشهور) × ١٠٠. */
  dailyPercent(done, spiritualPolicy, months = 1) {
    const { fullDays } = this.dailyScale(spiritualPolicy);
    const denominator = fullDays * Math.max(1, Number(months) || 1);
    const value = Math.max(0, Number(done) || 0);
    return Math.min(100, Math.round(value / denominator * 1000) / 10);
  },
  /* تفصيل النوتة: كل بند من ١٠٠، والسقف الشهري محسوب لكل شهر على حدة
     (أيام الشهر للبنود اليومية، والاعتراف والتناول بعدد المرات المطلوب شهريًا). */
  spiritualBreakdown(notes, spiritualPolicy, options = {}) {
    const policy = this.requireSpiritualPolicy(spiritualPolicy, 'spiritualBreakdown');
    const scale = this.dailyScale(policy);
    const recordDays = scale.minDays;
    const fullDays = scale.fullDays;
    const required = Number(options.required !== undefined && options.required !== null ? options.required : scale.gate);
    const dailyRaw = (notes || []).filter(note => note.type === 'spiritualDaily' && note.noteDate);
    const byDate = new Map();
    dailyRaw.forEach(note => {
      const prev = byDate.get(note.noteDate);
      byDate.set(note.noteDate, prev ? { ...prev, ...note, items: { ...(prev.items || {}), ...(note.items || {}) } } : note);
    });
    const daily = [...byDate.values()];
    const months = this.spiritualMonths(options.period, options.termNotes, daily);
    const configuredMonths = Number(policy.termMonths) > 0 ? Number(policy.termMonths) : 0;
    const monthCount = Math.max(months.length, configuredMonths);
    const todayMonth = this.monthKey(options.today);
    /* الشهر يُغلق بانقضاء موعد نوتته لا بنهاية أيامه، فالشهر الذي انقضى وما زال داخل
       المهلة يظل «جارٍ» ولا يُحسب ناقصًا. */
    const monthClosed = month => !this.monthEntryOpen(month, { today: options.today, policy });
    const closedMonths = months.filter(month => monthClosed(month));
    const openMonths = months.filter(month => !monthClosed(month));
    const perMonth = {};
    months.forEach(month => { perMonth[month] = {}; });
    daily.forEach(note => {
      const month = String(note.noteDate).slice(0, 7);
      if (!perMonth[month]) perMonth[month] = {};
      Object.keys(note.items || {}).forEach(key => {
        if (note.items[key] === true) perMonth[month][key] = (perMonth[month][key] || 0) + 1;
      });
    });
    const items = this.spiritualItems(policy).map(def => {
      let percent = 0;
      let done = 0;
      let requiredCount = 0;
      let fullCount = 0;
      let monthly = [];
      if (monthCount) {
        if (def.kind === 'daily') {
          /* قسمة مباشرة على أيام الشهر: ٢٨ يومًا = ١٠٠٪، و١٩ يومًا = ٦٧.٩٪.
             المطلوب الشهري ثابت لا يزيد بنقص الشهر السابق، ولكل شهر نسبته المحفوظة،
             والشهر المنتهي الناقص يُسمّى بما نقص فيه. الحكم للحد التراكمي في الترم. */
          monthly = months.map(month => {
            const days = Math.min(fullDays, perMonth[month]?.[def.key] || 0);
            const monthPercent = this.dailyPercent(days, policy);
            const closed = monthClosed(month);
            return {
              month, done: days, required: fullDays, minDays: scale.minDays, fullRequired: fullDays,
              percent: Math.round(monthPercent * 10) / 10,
              below: days < scale.minDays,
              closed
            };
          });
          done = monthly.reduce((sum, row) => sum + row.done, 0);
          /* نسبة الترم تراكمية على المقام نفسه: أيام الشهر × شهور الترم. */
          requiredCount = months.length * fullDays;
          fullCount = months.length * fullDays;
          percent = this.dailyPercent(done, policy, months.length);
        } else {
          /* الاعتراف والتناول شهرًا بشهر: لكل شهر حده الأدنى من الإعداد، ولا يُزاد
             لأن الشهر السابق نقص، ولا يُعوَّض بمضاعفة الشهر التالي.
             أما الحكم فتراكمي على الترم بالحد الأدنى المختار في الإعدادات
             (٣ اعتراف = ٦٥٪ و٦ = ١٠٠٪؛ ١٢ تناول = ٦٥٪ و٢٤ = ١٠٠٪ افتراضيًا).
             شهر ناقص وحده لا يُسقط الأهلية. */
          const fullPerMonth = Math.max(def.perMonth, Number(def.fullPerMonth) || def.perMonth);
          monthly = months.map(month => {
            const target = def.perMonth;
            const full = fullPerMonth;
            const done = perMonth[month]?.[def.key] || 0;
            const monthPercent = this.termCountPercent(done, target, full, required);
            const closed = monthClosed(month);
            return {
              month, done, required: target, fullRequired: full,
              percent: Math.round(monthPercent * 10) / 10,
              below: monthPercent < required,
              closed
            };
          });
          done = months.reduce((sum, month) => sum + (perMonth[month]?.[def.key] || 0), 0);
          requiredCount = def.minCount;
          fullCount = def.fullCount;
          percent = this.termCountPercent(done, def.minCount, def.fullCount, required);
        }
      }
      percent = Math.min(100, Math.round(percent * 10) / 10);
      /* خط النجاح: للبند اليومي عدد أيام (حد الأب الكاهن × شهور الترم)، وللدوري عدده
         التراكمي في الترم. الحكم على العدد لا على النسبة، فالتجاوز اليدوي يغيّر الخط
         ولا يغيّر قسمة النسبة. */
      const passLine = def.kind === 'daily' ? scale.minDays * Math.max(1, months.length) : Number(def.minCount) || 1;
      return {
        key: def.key, label: def.label, short: def.short || def.label, kind: def.kind,
        unit: def.unit || 'يوم',
        perMonth: def.perMonth || null,
        fullPerMonth: def.fullPerMonth || null,
        minCount: def.minCount || null, fullCount: fullCount || null,
        minDays: def.kind === 'daily' ? scale.minDays : null,
        passLine,
        done, required: requiredCount,
        percent, passed: def.kind === 'daily' ? done >= passLine : percent >= required,
        monthly,
        provisional: false
      };
    });
    const overall = items.length ? Math.round(items.reduce((sum, item) => sum + item.percent, 0) / items.length * 10) / 10 : 0;
    const recordedMonths = months.filter(month => perMonth[month] && Object.keys(perMonth[month]).length).length;
    /* الأهلية بند بند: كل بند من الستة يجب أن يصل ٦٥٪ بنفسه على الترم كله.
       التعويض مسموح داخل البند الواحد عبر الشهور، وممنوع بين البنود. */
    const shortItems = items.filter(item => !item.passed)
      .map(item => ({ key: item.key, label: item.label, percent: item.percent, passLine: item.passLine, done: item.done }));
    const allItemsPassed = items.length > 0 && shortItems.length === 0;
    const dailyItems = items.filter(item => item.kind === 'daily');
    const monthlyItems = items.filter(item => item.kind === 'monthly');
    /* خط الحد الأدنى بالأيام أو بالمرات: للبند اليومي ٦٥٪ × أيام الشهر، وللدوري عدده الشهري. */
    const passLine = row => Number(row.minDays !== undefined && row.minDays !== null ? row.minDays : row.required);
    /* شهور لم تصل حدها الشهري: تُسمى بالاسم ويُذكر ما نقص فيها، يومًا كان أو مرة. */
    const lateMonths = months.map(month => {
      const short = items.map(item => {
        const row = (item.monthly || []).find(entry => entry.month === month);
        if (!row || !row.closed) return null;
        const missing = Math.max(0, passLine(row) - Number(row.done));
        return missing ? { key: item.key, label: item.label, unit: item.unit || 'يوم', missing } : null;
      }).filter(Boolean);
      return { month, short };
    }).filter(row => row.short.length);
    /* شهور ناقصة لكل بند على حدة: بديل الترحيل. النقص لا ينتقل إلى الشهر التالي،
       فيبقى مسمّى هنا وفي تقرير ذلك الشهر، والحد التراكمي في الترم هو الذي يحكم. */
    const shortMonthsOf = item => (item.monthly || [])
      .filter(row => row.closed && Number(row.done) < passLine(row))
      .map(row => ({ month: row.month, missing: Math.max(0, passLine(row) - Number(row.done)) }));
    const monthlyMinimum = {
      days: fullDays,
      minDays: recordDays,
      derivedMinDays: scale.derivedMinDays,
      overridden: scale.hasOverride,
      percent: required,
      months,
      closedMonths,
      items: items.map(item => ({
        key: item.key, label: item.label, short: item.short || item.label,
        kind: item.kind, unit: item.unit || 'يوم', perMonth: item.perMonth || null,
        months: item.monthly || [], shortMonths: shortMonthsOf(item)
      })),
      shortMonths: items.map(item => ({
        key: item.key, label: item.label, kind: item.kind, unit: item.unit || 'يوم',
        months: shortMonthsOf(item)
      })).filter(row => row.months.length),
      lateMonths,
      allMet: !items.some(item => shortMonthsOf(item).length),
      dailyAllMet: !dailyItems.some(item => shortMonthsOf(item).length)
    };
    /* شرط الثلاثة أشهر: يُحسب من علامات «عدم تقديم مؤكد» فقط، ولا يُستنتج من غياب التسجيل. */
    const nonSubmission = this.nonSubmissionBar(months, options.marks, options.today, Number(policy.nonSubmissionMonths) || 3, policy);
    /* شهور منتهية بلا اعتراف مسجل: تحتاج تذكير متابعة، وليست حكمًا بعدم التقديم. */
    const catchUpMonths = months.filter(month => month < todayMonth && !(perMonth[month]?.confession || 0));
    /* فرق جوهري: شهر منتهٍ بلا تسجيل = «غير مسجل» (مبدئي، قد يُدخل بعدين)،
       وشهر بعلامة عدم تقديم مؤكدة = «مفقود مؤكد» يُحسب صفرًا بقرار لا بالاستنتاج.
       الشهر الجاري وما بعده لا يُحسب أصلًا في الحكم. */
    const confirmedMissing = closedMonths.filter(month => (options.marks || []).some(mark => String(mark.month) === month && String(mark.status) === 'not_submitted'));
    const unrecordedClosed = closedMonths.filter(month => !(perMonth[month] && Object.keys(perMonth[month]).length) && !confirmedMissing.includes(month));
    const pendingMonths = [...new Set([...openMonths, ...unrecordedClosed])];
    const provisional = pendingMonths.length > 0;
    items.forEach(item => { item.provisional = provisional; });
    return { items, overall, required, passed: allItemsPassed && !nonSubmission.barred, allItemsPassed,
      shortItems, nonSubmission, catchUpMonths, months: months.length, recordedMonths,
      monthlyMinimum,
      provisional, pendingMonths, openMonths, unrecordedClosed, confirmedMissing };
  },
  /* مقياس العدّ: من صفر إلى الحد الأدنى خطّي حتى ٦٥٪، ثم من الحد الأدنى إلى السقف
     خطّي من ٦٥٪ إلى ١٠٠٪، وما فوق السقف ١٠٠٪. لا سقف شهري لأن التوزيع حر. */
  termCountPercent(count, minCount, fullCount, required = 65) {
    const value = Math.max(0, Number(count) || 0);
    const min = Math.max(1, Number(minCount) || 1);
    const full = Math.max(min, Number(fullCount) || min);
    const gate = Math.max(0, Math.min(100, Number(required) || 65));
    if (value >= full) return 100;
    if (value >= min) return gate + (100 - gate) * (value - min) / (full - min);
    return gate * value / min;
  },
  // النسبة الإجمالية للنوتة = متوسط البنود الستة
  spiritualCommitment(notes, spiritualPolicy, options = {}) {
    return this.spiritualBreakdown(notes, spiritualPolicy, options).overall;
  },
  finalStatus(student, result = {}) {
    const computedGraduate = typeof ResultEngine !== 'undefined' && typeof ResultEngine.graduation === 'function'
      ? ResultEngine.graduation(student).graduated
      : false;
    if (computedGraduate || Helpers.isTrainingGraduate(student) || student?.status === 'خريج' || student?.status === 'متخرج') {
      return { key: 'graduated', label: '🎓 متخرج', color: '#795548' };
    }
    if (result.resultStatus === 'correction_requested') return { key: 'correction', label: '✏️ بها طلب تصحيح', color: '#f57c00' };
    if (result.resultStatus === 'rejected') return { key: 'rejected', label: '❌ مرفوضة', color: '#c62828' };
    if (result.resultStatus === 'pending_approval') return { key: 'pending', label: '⏳ تحت الاعتماد', color: '#1976d2' };
    if (result.resultStatus === 'under_review') return { key: 'review', label: '🔎 تحت المراجعة', color: '#6a1b9a' };
    if (result.resultStatus === 'approved') {
      if (!result.examEntry) return { key: 'denied', label: '🚫 غير مؤهل لدخول الامتحان', color: '#c62828' };
      if (!result.service) return { key: 'exam_only', label: '📝 مؤهل للامتحان — غير مؤهل للخدمة', color: '#f57c00' };
      return { key: 'qualified', label: '✅ مستوفٍ لشروط الامتحان والخدمة', color: '#2e7d32' };
    }
    return { key: 'in_progress', label: '🟢 قيد الإنجاز', color: '#616161' };
  },
  /* إحصاء الشهر لبند بند: نفس مقياس الترم لكن على شهر واحد، والمطلوب الشهري ثابت
     لا يُزاد بنقص الشهر السابق.
     البنود اليومية: ٢١ يومًا = ٦٥٪ و٢٨ = ١٠٠٪؛ الاعتراف: مرة = ١٠٠٪ للشهر (هدف متابعة)؛
     التناول: ٢ = ٦٥٪ و٤ = ١٠٠٪. الأرقام للعرض والمراجعة، ولا تُغيّر مقياس الترم. */
  monthlyItemStats(notes, spiritualPolicy, month) {
    const policy = this.requireSpiritualPolicy(spiritualPolicy, 'monthlyItemStats');
    const scale = this.dailyScale(policy);
    const required = scale.gate;
    const rows = (notes || []).filter(note => note && note.type === 'spiritualDaily' && String(note.noteDate || '').startsWith(month));
    const byDate = new Map();
    rows.forEach(note => {
      const prev = byDate.get(note.noteDate);
      byDate.set(note.noteDate, prev ? { ...prev, items: { ...(prev.items || {}), ...(note.items || {}) } } : note);
    });
    const days = [...byDate.values()];
    const count = key => days.filter(note => note.items?.[key] === true).length;
    const stats = this.spiritualItems(policy).map(def => {
      const done = count(def.key);
      const target = def.kind === 'monthly' ? def.perMonth : scale.fullDays;
      const full = def.kind === 'monthly' ? Math.max(def.perMonth, Number(def.fullPerMonth) || def.perMonth) : scale.fullDays;
      const percent = def.kind === 'monthly'
        ? Math.round(this.termCountPercent(done, target, full, required) * 10) / 10
        : this.dailyPercent(done, policy);
      const minDays = def.kind === 'monthly' ? def.perMonth : scale.minDays;
      return {
        key: def.key, label: def.label, short: def.short || def.label, kind: def.kind,
        unit: def.unit || 'يوم', done, required: target, fullRequired: full,
        minDays,
        percent, below: done < minDays, passed: done >= minDays
      };
    });
    return { month, days: days.length, stats, below: stats.filter(item => item.below) };
  },
  /* الموعد النهائي لتسجيل نوتة شهر: يوم في الشهر التالي من الإعدادات (٥ افتراضيًا)،
     ويجوز أن يُتجاوَز لدارس بعينه في شهر بعينه بتذكير أُرسل بموعد استثنائي. */
  noteDeadline(month, options = {}) {
    const policy = this.requireSpiritualPolicy(options.policy, 'noteDeadline');
    const day = Math.max(1, Math.min(28, Number(policy.noteDeadlineDay) || 5));
    const [year, monthNumber] = String(month || '').split('-').map(Number);
    if (!year || !monthNumber) {
      return { month: String(month || ''), deadline: '', defaultDeadline: '', day, source: 'default' };
    }
    const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
    const nextYear = monthNumber === 12 ? year + 1 : year;
    const defaultDeadline = `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const reminders = Array.isArray(options.reminders) ? options.reminders : [];
    const override = reminders.find(item => item && item.type === 'spiritualReminder'
      && String(item.studentId) === String(options.studentId)
      && String(item.month) === String(month)
      && /^\d{4}-\d{2}-\d{2}$/.test(String(item.deadline || '')));
    return {
      month: String(month), day,
      deadline: override ? String(override.deadline) : defaultDeadline,
      defaultDeadline,
      source: override ? 'override' : 'default',
      sentAt: override ? String(override.sentAt || '') : ''
    };
  },

  dateKey(value = new Date()) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  /* الشهر يبقى مفتوحًا حتى ينقضي موعد تسجيل نوتته (يوم من الشهر التالي، أو موعد
     استثنائي لدارس بعينه). قبل ذلك لا يُحكم عليه بنجاح ولا بفشل: «جارٍ».
     هذا هو الفاصل الوحيد المستخدم في بطاقة الترم وفي التقرير الشهري معًا. */
  monthEntryOpen(month, options = {}) {
    const info = this.noteDeadline(month, options);
    const today = this.dateKey(options.today || new Date());
    if (!info.deadline || !today) return true;
    return today <= info.deadline;
  },

  /* «عدم التقديم» يُفتح بعد انتهاء الموعد النهائي فقط. */
  nonSubmissionOpen(month, options = {}) {
    const info = this.noteDeadline(month, options);
    const today = this.dateKey(options.today || new Date());
    return { ...info, today, open: Boolean(info.deadline) && today > info.deadline };
  },

  /* مسودة تذكير يدوي: النص المخزَّن عام بلا بند وبلا رقم، وتفصيل البند يبقى للدارس وحده. */
  spiritualReminder(studentId, month, itemKey, deadline = '') {
    const labels = { gospel: 'قراءة الإنجيل', morningPrayer: 'صلاة باكر', eveningPrayer: 'صلاة الغروب', nightPrayer: 'صلاة النوم', confession: 'الاعتراف', communion: 'التناول' };
    return {
      type: 'spiritual_followup',
      studentId: String(studentId),
      month: String(month),
      itemKey: itemKey || null,
      deadline: String(deadline || ''),
      recipients: [String(studentId)],
      notification: {
        title: `متابعة النوتة الروحية — ${month}`,
        body: `انتهت مراجعة الشهر وهناك حاجة لمراجعة متابعتك الروحية. آخر موعد لتسجيل نوتة ${month} هو ${deadline ? (typeof DateFmt !== 'undefined' ? DateFmt.arabic(deadline) : deadline) : '—'}، وبعده يُعتمد عدم التقديم.`
      },
      learnerDetail: itemKey && labels[itemKey] ? { month: String(month), label: labels[itemKey] } : null,
      sent: false
    };
  },
  monthKey(value = new Date()) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  },
  /* علامات الشهر: status = not_submitted (مؤكد عدم التقديم) أو submitted (تم التقديم).
     الشهر بلا علامة = غير مسجل، ولا يُحسب عدم تقديم ولا يقطع سلسلة مؤكدة إلا بحسب موضعه. */
  nonSubmissionBar(months = [], marks = [], today = new Date(), threshold = 3, spiritualPolicy = null) {
    const limit = Math.max(1, Number(threshold) || 3);
    const todayMonth = this.monthKey(today);
    const list = (marks || []).filter(mark => mark && /^\d{4}-\d{2}$/.test(String(mark.month || '')));
    /* الشهور التي انقضى موعدها فقط: الشهر داخل مهلته ليس «منتهيًا بلا علامة». */
    const rows = months.filter(month => !this.monthEntryOpen(month, { today, policy: spiritualPolicy })).map(month => {
      const mark = list.find(item => String(item.month) === month);
      const status = mark ? String(mark.status || '') : '';
      return { month, status: status === 'not_submitted' ? 'confirmed' : (status === 'submitted' ? 'submitted' : 'unrecorded') };
    });
    let run = 0, longest = 0, longestRun = [];
    let current = [];
    rows.forEach(row => {
      if (row.status === 'confirmed') {
        run += 1; current.push(row.month);
        if (run > longest) { longest = run; longestRun = [...current]; }
      } else { run = 0; current = []; }
    });
    return {
      months: rows, streak: longest, streakMonths: longestRun,
      threshold: limit,
      barred: longest >= limit,
      confirmed: rows.filter(row => row.status === 'confirmed').map(row => row.month),
      unrecorded: rows.filter(row => row.status === 'unrecorded').map(row => row.month)
    };
  },
  calculate(student, termId = this.currentTermId(), options = {}) {
    const policy = SystemConfig.termPolicies(termId);
    const period = policy.termPeriod || this.period(termId);
    const termAttendanceRecords = (AppData.attendance || []).filter(record => record.type !== 'visitation' && (!record.termId || record.termId === termId));
    const attendanceRecords = this.recordsForStudent(termAttendanceRecords, student.id, termId);
    const evaluations = this.recordsForStudent(AppData.evaluations, student.id, termId);
    const exams = this.recordsForStudent(AppData.exams, student.id, termId);
    const termNotes = (AppData.visitationNotes || []).filter(note => note.type === 'spiritualDaily'
      && (note.termId === termId || (!note.termId && period?.startDate && period?.endDate
        && String(note.noteDate || '') >= period.startDate && String(note.noteDate || '') <= period.endDate)));
    const notes = this.recordsForStudent(AppData.visitationNotes, student.id, termId);
    const attendance = AttendanceEngine.calculate(termAttendanceRecords, student.id, termId);
    const dayScores = [...new Set(attendanceRecords.map(record => Number(record.week)).filter(Number.isFinite))].map(week => {
      const first = AttendanceEngine.record(attendanceRecords, student.id, week, 1, termId);
      const second = AttendanceEngine.record(attendanceRecords, student.id, week, 2, termId);
      return { week, ...AttendanceEngine.recordedDayScore(first, second, termId) };
    });
    const { points: attendancePoints, max: attendanceMax } = AttendanceEngine.termPoints(attendanceRecords, termId, attendance.held || 0);
    const attendanceScorePercent = attendanceMax ? Math.round(attendancePoints / attendanceMax * 1000) / 10 : 0;
    const coursework = CourseworkEngine.total(evaluations, student.id, {
      types: policy.courseworkTypes, bonusItems: policy.courseworkBonus,
      schedule: policy.psalmsSchedule, termStart: period?.startDate || '', termEnd: period?.endDate || ''
    });
    const courseworkMax = this.courseworkMax(policy.courseworkTypes);
    const courseworkRawPercent = courseworkMax ? Math.round(Math.max(0, coursework.total) / courseworkMax * 1000) / 10 : 0;
    const courseworkPercent = Math.min(100, courseworkRawPercent);
    const examPoints = exams.reduce((sum, exam) => sum + Math.max(0, Number(exam.score) || 0), 0);
    const examMax = exams.reduce((sum, exam) => sum + Math.max(0, Number(exam.maxScore) || 0), 0);
    const examPercent = examMax ? Math.round(examPoints / examMax * 1000) / 10 : 0;
    const success = policy.successPolicy;
    const spiritualRequired = Number(success.spiritualRequired !== undefined ? success.spiritualRequired : 65);
    const marks = this.monthMarks(student.id, termId);
    const spiritual = this.spiritualBreakdown(notes, policy.spiritualPolicy, { period, termNotes, required: spiritualRequired, marks, today: options.today });
    const examEntryRequired = Number(success.minExamEntryPercent);
    const serviceRequired = Number(success.courseworkRequired);
    /* بوابة دخول الامتحان: نقاط الحضور + النوتة بندًا بندًا (تراكمي على الترم) + شرط عدم التقديم.
       أعمال السنة ليست شرطًا لدخول الامتحان، ولها حكم مستقل اسمه أهلية الخدمة. */
    const attendanceGatePassed = attendanceScorePercent >= examEntryRequired;
    const spiritualBarred = Boolean(spiritual.nonSubmission && spiritual.nonSubmission.barred);
    const examEntry = attendanceGatePassed && spiritual.passed;
    /* أهلية الخدمة لا توجد بلا دخول الامتحان: شرط أعمال السنة يُطبَّق بعد اجتياز
       شرطي الحضور والنوتة، لا كحكم مستقل. */
    const courseworkPassed = courseworkPercent >= serviceRequired;
    const service = examEntry && courseworkPassed;
    const eligible = examEntry && service;
    const examEligibility = {
      eligible: examEntry,
      blockedBy: [
        ...(attendanceGatePassed ? [] : ['attendance']),
        ...(spiritual.allItemsPassed ? [] : ['spiritual_item']),
        ...(spiritualBarred ? ['spiritual_bar'] : [])
      ],
      attendance: { value: attendanceScorePercent, required: examEntryRequired, passed: attendanceGatePassed },
      spiritual: {
        required: spiritualRequired,
        items: (spiritual.items || []).map(item => ({
          key: item.key, label: item.label, percent: item.percent,
          done: item.done, daysRequired: item.required,
          passLine: item.passLine,
          passed: item.passed !== undefined ? Boolean(item.passed) : Number(item.percent) >= spiritualRequired
        })),
        lowestItem: (spiritual.items || []).reduce((low, item) =>
          (!low || Number(item.percent) < Number(low.percent)) ? { key: item.key, label: item.label, percent: item.percent } : low, null),
        allItemsPassed: spiritual.allItemsPassed,
        barred: spiritualBarred,
        streakMonths: (spiritual.nonSubmission && spiritual.nonSubmission.streakMonths) || [],
        provisional: Boolean(spiritual.provisional),
        pendingMonths: spiritual.pendingMonths || [],
        passed: spiritual.passed
      },
      policy: { frozen: Boolean(policy.frozen), termId }
    };
    const serviceEligibility = {
      eligible: service, value: courseworkPercent, required: serviceRequired,
      courseworkPassed, requiresExamEntry: true, blockedByExamEntry: !examEntry
    };
    const resultStatus = this.resultStatus(student, termId);
    const finalStatus = this.finalStatus(student, { resultStatus, examEntry, service });
    return { termId, frozen: policy.frozen, policy, attendance, attendanceRecords, evaluations, exams, notes, dayScores, attendancePoints, attendanceMax, attendanceScorePercent, coursework, courseworkMax, courseworkPercent, courseworkRawPercent, examPoints, examMax, examPercent, eligible, examEntry, service, examEntryRequired, serviceRequired, examEligibility, serviceEligibility, spiritual, spiritualCommitment: spiritual.overall, resultStatus, finalStatus };
  }
};

/* جدول نسب الشهور: عمود لكل بند يومي، وسطر لكل شهر، ونسبته المحفوظة كما هي.
   لا ترحيل: مطلوب كل شهر ثابت، والشهر الناقص يُسمّى ولا يُضاف إلى الشهر التالي.
   يستخدمه ملف الدارس وبطاقة النتيجة وشاشة النوتة عند الدارس، فالنسبة المحفوظة تُعرض في كل مكان. */
function renderSpiritualMonthlyTable(monthly, options = {}) {
  if (!monthly || !Array.isArray(monthly.items) || !monthly.items.length) return '';
  const months = Array.isArray(monthly.months) ? monthly.months : [];
  if (!months.length) return '';
  const fmt = value => (value === null || value === undefined || Number.isNaN(Number(value)))
    ? '—' : Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const unitOf = item => Helpers.escapeHtml(item.unit || 'يوم');
  const passLine = row => Number(row.minDays !== undefined && row.minDays !== null ? row.minDays : row.required);
  const head = `<tr><th>الشهر</th>${monthly.items.map(item => `<th>${Helpers.escapeHtml(item.short || item.label)}</th>`).join('')}</tr>`;
  const body = months.map(month => {
    const cells = monthly.items.map(item => {
      const row = (item.months || []).find(entry => entry.month === month);
      if (!row) return '<td>—</td>';
      const ok = Number(row.percent) >= Number(monthly.percent);
      const tone = ok ? '#2e7d32' : '#c62828';
      const mark = row.closed ? '' : ' <small>(جارٍ)</small>';
      const missing = row.closed && Number(row.done) < passLine(row)
        ? `<br><small style="color:#c62828">ناقص ${fmt(Math.max(0, passLine(row) - Number(row.done)))}</small>` : '';
      return `<td><strong style="color:${tone}">${fmt(row.percent)}%</strong>${mark}<br><small>${typeof Helpers.numPair === 'function' ? Helpers.numPair(row.done, row.required, unitOf(item)) : `${fmt(row.done)} / ${fmt(row.required)} ${unitOf(item)}`}</small>${missing}</td>`;
    }).join('');
    return `<tr><td>${Helpers.escapeHtml(month)}</td>${cells}</tr>`;
  }).join('');
  const monthlyItems = monthly.items.filter(item => item.kind === 'monthly' && item.perMonth);
  const monthlyText = monthlyItems.map(item => `${item.label} ${fmt(item.perMonth)} ${item.unit || 'مرة'}`).join(' • ');
  const note = options.note || `أيام الشهر ${fmt(monthly.days)} يومًا في البنود اليومية، والحد الأدنى ${fmt(monthly.percent)}% = ${fmt(monthly.minDays)} يومًا${monthlyText ? `، و${monthlyText} شهريًا` : ''}. المطلوب الشهري ثابت: الشهر الناقص يبقى ناقصًا في تقريره ولا يُضاف إلى الشهر التالي، والحد التراكمي في الترم هو الحاكم على الأهلية.`;
  return `<div class="table-wrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div><div class="info-msg">${Helpers.escapeHtml(note)}</div>`;
}

function setTermPerformanceFilter(key, value) {
  State.activeTab[`termPerformance_${key}`] = value;
  /* ملف الطالب نافذة فوق الصفحة: إعادة رسم الصفحة خلفها لا تغيّر ما يراه المستخدم،
     فيبدو الاختيار بلا أثر حتى تُفتح قائمة أخرى. تُعاد النافذة نفسها. */
  const overlay = document.getElementById('modalOverlay');
  const fileId = State.activeTab.studentFileId;
  if (fileId && overlay && overlay.classList.contains('show') && typeof openStudentFile === 'function') {
    openStudentFile(fileId, State.activeTab.studentFileTab || 'performance');
    return;
  }
  renderApp();
}

/* القائمة تُبنى لدارس بعينه لما يُمرَّر: ترماته هو (كتابه المتوقع + أي ترم عليه
   سجل)، فلا يظهر ترم كتاب آخر لمجرد أنه متوازٍ في التقويم. وفي الشاشات الجماعية
   (الدفعة، الاعتماد) تُمرَّر بلا دارس فتبقى كل الترمات. */
function termPerformancePicker(selectedId, student) {
  const all = TermPerformance.catalog();
  const periods = (student && typeof Helpers !== 'undefined' && typeof Helpers.termsForStudent === 'function')
    ? Helpers.termsForStudent(student, all) : all;
  /* سطر واحد لكل ترم: التقويم نفسه قد يحمل سطرين بنفس المعرّف، والقائمة اختيار */
  const seen = new Set();
  const list = (periods.length ? periods : all).filter(period => {
    const id = String(period?.id || '');
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const chosen = list.some(period => String(period.id) === String(selectedId)) ? selectedId : (list[0] ? list[0].id : selectedId);
  return `<div class="filters-bar"><div class="form-group"><label>الكتاب والترم</label><select onchange="setTermPerformanceFilter('termId',this.value)">${list.map(period => {
    /* تاريخ الترم جزء من اسمه في القائمة: كتابان بنفس الاسم يختلفان بالتاريخ،
       وبلا التاريخ يظهر الترم الواحد مرتين بالاسم نفسه. */
    const span = period.startDate && period.endDate ? ` (${Helpers.formatDate(period.startDate)} ← ${Helpers.formatDate(period.endDate)})` : '';
    return `<option value="${Helpers.escapeHtml(period.id)}" ${String(period.id) === String(chosen) ? 'selected' : ''}>${Helpers.escapeHtml([period.studyBook, period.termLabel, period.academicYear].filter(Boolean).join(' — ') + span)}</option>`;
  }).join('')}</select></div></div>`;
}

function termStatusBadge(period) {
  const state = TermPerformance.termState(period);
  return `<span class="badge">${state.label}</span>`;
}

function resultStatusBadge(status) { return `<span class="badge">${RESULT_STATUSES[status] || RESULT_STATUSES.not_created}</span>`; }
/* الحكم يأتي من المحرك بالنص والمفتاح فقط، فنلونه هنا مرة واحدة. */
const VERDICT_COLORS = { qualified: '#2e7d32', exam_only: '#f57c00', denied: '#c62828', pending: '#6a1b9a' };
function verdictColor(verdict) { return verdict?.color || VERDICT_COLORS[verdict?.key] || '#6a1b9a'; }

/* ============================================================
   بطاقة نتيجة الترم — تُحسب بمحرك النتيجة وتُكتب في سجل الدارس
   بعد الاعتماد تُقرأ النتيجة من السجل المحفوظ نفسه، لا من إعادة حساب
   جديدة، حتى لا يظهر موقف غير الموقف المعتمد.
   ============================================================ */
function termGateBadge(ok, label) {
  return `<span class="badge" style="background:${ok ? '#2e7d32' : '#c62828'}18;color:${ok ? '#2e7d32' : '#c62828'};border:1px solid ${ok ? '#2e7d32' : '#c62828'}55;font-weight:700">${ok ? '✅' : '⛔'} ${Helpers.escapeHtml(label)}</span>`;
}

async function publishApprovedExamRanks(termId) {
  if (!RankingEngine.canPublish()) return showToast('نشر المركز مقصور على الأب الكاهن أو أمين الخدمة', 'error');
  try {
    showLoading('جارٍ قراءة سجلات الدارسين من الخادم...');
    const plan = RankingEngine.buildPublications(await DB.rankPopulationFromServer(), termId);
    hideLoading();
    if (!plan.publications.length) return showToast('لا توجد نتائج معتمدة قابلة للترتيب', 'warning');
    const ok = confirm([
      `نشر لقطة ترتيب ${plan.publications.length} دارسًا من النتائج المعتمدة فقط.`,
      `السجلات المقروءة من الخادم: ${plan.meta.population} — المعتمدون: ${plan.meta.approved}.`,
      'كل دارس يرى مركزه هو فقط داخل ملفه، بلا أسماء أو درجات زملاء.',
      'بعد أي اعتماد لاحق تصبح اللقطة قديمة وتحتاج إعادة نشر.'
    ].join('\n'));
    if (!ok) return;
    const fresh = RankingEngine.buildPublications(await DB.rankPopulationFromServer(), termId);
    if (JSON.stringify(fresh) !== JSON.stringify(plan)) return showToast('تغيرت النتائج أثناء المراجعة. افتح النشر مرة أخرى.', 'warning');
    await DB.storePublishedRanks(fresh);
    showToast(`نُشرت لقطة ترتيب ${fresh.publications.length} دارسًا`);
    checkRankPublication(termId);
  } catch (error) { hideLoading(); showToast(Helpers.safeErrorMessage(error, 'تعذر نشر الترتيب'), 'error'); }
}

async function checkRankPublication(termId) {
  const target = document.getElementById('rankPublicationStatus');
  if (!target) return;
  try {
    const meta = await DB.getRankPublication(termId);
    if (!meta) { target.textContent = 'لم تُنشر لقطة ترتيب لهذا الترم بعد.'; return; }
    const at = meta.publishedAt?.toDate?.();
    const live = RankingEngine.eligibleStudents(AppData.students || []).filter(student => RankingEngine.approvedRecord(student, termId)).length;
    target.textContent = `آخر نشر: ${at ? at.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' }) : '—'} • معتمدون وقت النشر: ${meta.approved} • معتمدون في السجلات المحملة الآن: ${live}`
      + (Number(meta.approved) !== live ? ' — اللقطة قديمة، أعد النشر بعد إغلاق الاعتماد.' : '');
  } catch (error) { target.textContent = 'تعذر قراءة حالة النشر الآن.'; }
}

async function loadOwnApprovedExamRank(termId) {
  const user = State.currentUser;
  if (user?.type !== 'student') return;
  const ownId = String(user.id || user.data?.id || '');
  const student = (AppData.students || []).find(item => String(item.id) === ownId);
  const saved = student && RankingEngine.approvedRecord(student, termId);
  const target = document.getElementById('ownPublishedRank');
  if (!saved || !target) return;
  try {
    const result = await DB.getOwnPublishedRank(student.id, termId);
    if (!target.isConnected || State.currentUser !== user) return;
    if (result && (String(result.studentId) !== String(student.id) || String(result.termId) !== String(termId))) {
      target.textContent = 'تعذر عرض المركز: السجل المقروء لا يخص هذا الحساب أو هذا الترم.';
      return;
    }
    if (!result || result.approvedAt !== saved.approvedAt) { target.textContent = 'لم يُنشر ترتيب هذه النتيجة بعد.'; return; }
    const scopes = [['على الدفعة', result.batch], ['على الكتاب', result.book]];
    const at = result.publishedAt?.toDate?.();
    const incomplete = result.complete === false;
    const missing = Array.isArray(result.missing) && result.missing.length ? ` | مواد بلا درجة: ${result.missing.join('، ')}` : '';
    target.textContent = (incomplete ? 'مبدئي غير مكتمل — ' : '') + scopes.filter(([, rank]) => rank).map(([label, rank]) => `${label}: ${RankingEngine.text(rank)}`).join(' • ')
      + (incomplete && result.total ? ` (${result.recorded} من ${result.total} مادة)` : '') + missing
      + (at ? ` | لقطة نشر ${at.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })}` : '')
      + (result.approvedCount ? ` | عدد النتائج المعتمدة وقت النشر: ${result.approvedCount}` : '')
      + (incomplete ? ' | المركز مبدئي لأن مواد بلا درجة، ويتغير عند تسجيلها.' : '')
      + ' | قد يتغير المركز بعد اعتماد نتائج أخرى وإعادة النشر.';
  } catch (error) { if (target.isConnected) target.textContent = 'لم يمكن التحقق من ترتيبك المنشور الآن.'; }
}

function resultSodIdentity(user, saved = {}) {
  const actor = (user && user.data) || user || {};
  const uid = String(actor.uid || actor.id || '');
  const preparedId = String(saved.preparedById || saved.computedById || '');
  const reviewedId = String(saved.reviewedById || saved.preliminaryApprovedById || '');
  return {
    uid, preparedId, reviewedId,
    canReview: Boolean(uid) && uid !== preparedId,
    canFinal: Boolean(uid) && uid !== preparedId && uid !== reviewedId
  };
}

function renderTermResultCard(student, termId) {
  const user = (typeof State !== 'undefined' && State.currentUser) ? State.currentUser : {};
  const isStudent = user.type === 'student';
  const saved = TermPerformance.resultEntry(student, termId);
  const status = saved.resultStatus || 'not_created';
  if (isStudent && status !== 'approved') {
    return `<div class="card"><div class="card-title">🏁 نتيجة الترم</div><div class="gold-line"></div><div class="info-msg">لم تُعتمد نتيجة هذا الترم بعد. تظهر النتيجة للدارس بعد اعتمادها.</div></div>`;
  }
  if (typeof ResultEngine === 'undefined') return '';
  const canonical = ResultEngine.resultView(student, termId, { withLive: true });
  const live = canonical.live;
  const ranks = isStudent ? [] : RankingEngine.academicRankLines(student, termId);
  const useSaved = canonical.useSaved;
  const view = canonical.view;
  const fmt = value => (value === null || value === undefined || Number.isNaN(Number(value)))
    ? '—'
    : Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
  /* الكسر «س / ص» في خلية واحدة لا يُكسر بين الرقمين مهما ضاق العمود. */
  const frac = (value, total, options) => (typeof Helpers.fraction === 'function' ? Helpers.fraction(value, total, options) : `${fmt(value)} / ${fmt(total)}`);
  const att = view.sections.attendance || {};
  const spi = view.sections.spiritual || {};
  const yw = view.sections.yearWork || {};
  const ex = view.sections.exams || {};
  const limits = view.limits || {};
  /* التحذير يخصّ تغيّر الحكم فقط: مفتاح بمفتاح، ووسم بوسم إن كان السجل القديم بلا مفتاح.
     تغيّر الأرقام أو الدرجات وحده ليس تغيّرًا في الموقف، فلا يُطلق تحذير الموقف. */
  const savedVerdictKey = String(saved.verdictKey || '');
  const savedVerdictLabel = String(saved.verdictLabel || '');
  const verdictChanged = useSaved && (savedVerdictKey
    ? live.verdict.key !== savedVerdictKey
    : Boolean(savedVerdictLabel) && savedVerdictLabel !== live.verdict.label);
  const verdictColor = view.verdictKey === 'qualified' ? '#2e7d32' : (view.verdictKey === 'denied' ? '#c62828' : '#e65100');

  /* ---------- ١) الحضور ---------- */
  const attendanceBlock = `<div class="section-header mt-2">١) الحضور</div>
    <div class="stats-grid">
      <div class="stat-card"><div class="num">${fmt(att.percent)}%</div><div class="lbl">نسبة الحضور المعتمدة</div></div>
      <div class="stat-card"><div class="num">${fmt(att.actualPercent)}%</div><div class="lbl">الحضور الفعلي</div></div>
      <div class="stat-card"><div class="num">${fmt(limits.minExamEntryPercent)}%</div><div class="lbl">الشرط لدخول الامتحان</div></div>
      <div class="stat-card"><div class="num">${frac(att.points, att.max)}</div><div class="lbl">نقاط الحضور</div></div>
    </div>
    <div class="info-msg">حاضر: ${fmt(att.present)} • غائب: ${fmt(att.absent)} • تأخير: ${fmt(att.late)} • محاضرات محسوبة: ${fmt(att.held)} — ${termGateBadge(Boolean(att.passed), att.passed ? 'الحضور مستوفٍ' : 'الحضور أقل من الشرط')}</div>`;

  /* ---------- ٢) النوتة الروحية ---------- */
  const spiritualRows = (spi.items || []).map(item => `<tr>
      <td>${Helpers.escapeHtml(item.label || item.key)}</td>
      <td>${item.kind === 'monthly' ? `${fmt(item.perMonth)} مرة شهريًا` : 'يوميًا'}</td>
      <td>${typeof Helpers.numPair === 'function' ? Helpers.numPair(item.done, item.required) : `${fmt(item.done)} / ${fmt(item.required)}`}${item.fullCount ? ` <small>(١٠٠٪ عند ${fmt(item.fullCount)}${item.key === 'communion' ? ' — مبدئي' : ''})</small>` : ''}</td>
      <td><strong>${fmt(item.percent)}%</strong>${item.provisional ? ' <small>(مبدئي)</small>' : ''}</td>
      <td>${item.passed ? '<span class="badge badge-success">مستوفٍ</span>' : '<span class="badge badge-danger">أقل من الحد</span>'}</td>
    </tr>`).join('');
  const spiShort = Array.isArray(spi.shortItems) ? spi.shortItems
    : (spi.items || []).filter(item => (item.passed !== undefined
      ? !item.passed
      : Number(item.percent) < Number(limits.spiritualRequired ?? 65)))
      .map(item => ({ key: item.key, label: item.label, percent: item.percent, passLine: item.passLine }));
  const spiBar = spi.nonSubmission || { streak: 0, streakMonths: [], barred: false, threshold: 3, confirmed: [], unrecorded: [] };
  const spiPassed = spi.items && spi.items.length ? (spiShort.length === 0 && !spiBar.barred) : null;
  /* سطر الحد من مقياس النوتة نفسه (وسياسة الترم المجمّدة إن كان معتمدًا)، لا من رقم مكتوب. */
  const spiMonthly = spi.monthly || null;
  const spiLineText = spiMonthly && Number(spiMonthly.minDays)
    ? (spiMonthly.overridden
      ? `حد البنود اليومية ${fmt(spiMonthly.minDays)} يومًا من ${fmt(spiMonthly.days)} (تجاوز يدوي، والمحسوب ${fmt(spiMonthly.derivedMinDays)})`
      : `حد البنود اليومية ${fmt(spiMonthly.percent)}% = ${fmt(spiMonthly.minDays)} يومًا من ${fmt(spiMonthly.days)}`)
    : `الحد الأدنى ${fmt(limits.spiritualRequired)}% لكل بند`;
  const spiritualBlock = `<div class="section-header mt-2">٢) النوتة الروحية — ستة بنود، كل بند من ١٠٠، ${spiLineText}${typeof helpLink === 'function' ? ` ${helpLink(isStudent ? 'student-note' : 'staff-spiritual')}` : ''}</div>
    <div class="stats-grid">
      <div class="stat-card"><div class="num">${fmt(spi.overall)}%</div><div class="lbl">متوسط البنود الستة</div></div>
      <div class="stat-card"><div class="num">${frac((spi.items || []).length - spiShort.length, (spi.items || []).length)}</div><div class="lbl">بنود وصلت الحد</div></div>
      <div class="stat-card"><div class="num">${frac(spi.recordedMonths ?? 0, spi.months)}</div><div class="lbl">شهور لها تسجيل</div></div>
      <div class="stat-card"><div class="num" style="color:${spiPassed === true ? '#2e7d32' : (spiPassed === false ? '#c62828' : '#5b6b80')}">${spiPassed === true ? (spi.provisional ? 'كل بند مستوفٍ (مبدئي)' : 'كل بند مستوفٍ') : (spiPassed === false ? (spi.provisional ? 'بنود ناقصة (مبدئي)' : 'بنود ناقصة') : 'غير محدد في اللقطة')}</div><div class="lbl">حالة البنود (الأهلية)</div></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>البند</th><th>المطلوب</th><th>المُنفَّذ / المطلوب</th><th>النسبة</th><th>الحالة</th></tr></thead><tbody>${spiritualRows || '<tr><td colspan="5">لا توجد بنود</td></tr>'}</tbody></table></div>
    ${spiShort.length ? `<div class="info-msg" style="border-color:${spi.provisional ? '#f57c00' : '#c62828'};background:${spi.provisional ? '#fff3e0' : '#ffecec'};">بنود تحت ${fmt(limits.spiritualRequired)}٪: ${spiShort.map(item => `${Helpers.escapeHtml(item.label || item.key)} ${fmt(item.percent)}٪`).join('، ')} — تمنع دخول الامتحان.</div>` : ''}
    ${spiBar.confirmed && spiBar.confirmed.length ? `<div class="info-msg" style="border-color:${spiBar.barred ? '#c62828' : '#f57c00'};background:${spiBar.barred ? '#ffecec' : '#fff3e0'};">أشهر بعدم تقديم مؤكد: ${spiBar.confirmed.map(month => Helpers.escapeHtml(month)).join('، ')} • أطول سلسلة متتالية: ${fmt(spiBar.streak)} من ${fmt(spiBar.threshold || 3)}${spiBar.barred ? ' — تمنع دخول الامتحان' : ''}</div>` : ''}
    ${spiBar.unrecorded && spiBar.unrecorded.length ? `<div class="info-msg">شهور منتهية بلا علامة تأكيد من المسؤول: ${spiBar.unrecorded.map(month => Helpers.escapeHtml(month)).join('، ')} — لا تمنع الدخول.</div>` : ''}
    ${spi.months ? `<div class="info-msg">شهور لها تسجيل: ${fmt(spi.recordedMonths ?? 0)} من ${fmt(spi.months)}</div>` : ''}
    ${spi.provisional ? `<div class="info-msg" style="border-color:#f57c00;background:#fff3e0;">نسب البنود <strong>مبدئية</strong>: ${fmt((spi.pendingMonths || []).length)} شهر بلا تسجيل (${(spi.pendingMonths || []).map(month => Helpers.escapeHtml(month)).join('، ')})</div>` : ''}
    ${(() => {
      const monthly = spi.monthly;
      if (!monthly || !monthly.days) return '';
      const short = Array.isArray(monthly.shortMonths) ? monthly.shortMonths : [];
      /* لا ترحيل: الشهر الناقص يبقى مسمّى في تقريره، والحد التراكمي في الترم هو الذي يحكم. */
      const summary = short.length
        ? `<div class="info-msg" style="border-color:#f57c00;background:#fff3e0;"><strong>شهور ناقصة (لا تُعوَّض بمضاعفة شهر آخر):</strong> ${short.map(item => `${Helpers.escapeHtml(item.label)} في ${item.months.map(row => `${Helpers.escapeHtml(row.month)} (ناقص ${fmt(row.missing)} ${Helpers.escapeHtml(item.unit || 'يوم')})`).join('، ')}`).join(' • ')} — الشهر الناقص يبقى ناقصًا في تقريره، ويُعوَّض فقط بالحد التراكمي في الترم.</div>`
        : `<div class="info-msg">الحد الأدنى الشهري: ${fmt(monthly.days)} يومًا في كل بند يومي، والاعتراف والتناول بحدّهما الشهري — كل الشهور المنتهية مستوفية.</div>`;
      return `${summary}${typeof renderSpiritualMonthlyTable === 'function' ? renderSpiritualMonthlyTable(monthly) : ''}`;
    })()}
    ${(spi.confirmedMissing || []).length ? `<div class="info-msg" style="border-color:#c62828;background:#ffecec;">شهور مفقودة <strong>مؤكدة</strong>: ${spi.confirmedMissing.map(month => Helpers.escapeHtml(month)).join('، ')}</div>` : ''}`;

  /* ---------- ٣) أعمال السنة ---------- */
  const yearWorkRows = (yw.items || []).map(item => `<tr>
      <td>${item.icon ? `${item.icon} ` : ''}${Helpers.escapeHtml(item.label || item.key)}
        ${item.occurrences ? `<br><small>المطلوب ${fmt(item.occurrences)} دروس في الترم • وزن الدرس ${fmt(item.lessonWeight)}%${item.extraLessons && item.extraLessons.length ? ` • دروس إضافية لا تُحتسب: ${item.extraLessons.map(lesson => `الدرس ${fmt(lesson)}`).join('، ')}` : ''}</small>` : ''}
        ${item.lessons && item.lessons.length ? `<br><small>${item.lessons.map(lesson => `الدرس ${fmt(lesson.lesson)}: ${frac(lesson.score, lesson.max)}${lesson.submittedAt && typeof Helpers.formatDate === 'function' ? ` — ${Helpers.escapeHtml(Helpers.formatDate(lesson.submittedAt) || '')}` : ''}${lesson.counted === false ? ' (لا تُحتسب)' : ''}`).join(' • ')}</small>` : ''}
        ${item.missingLessons && item.missingLessons.length ? `<br><small style="color:#e65100">لم يُسجَّل: ${item.missingLessons.map(lesson => `الدرس ${fmt(lesson)}`).join('، ')}</small>` : ''}
        ${item.derived && item.schedule ? `<br><small>${Helpers.escapeHtml(item.schedule.label)} — آخر موعد ${typeof DateFmt !== 'undefined' ? DateFmt.render(item.schedule.deadline) : Helpers.escapeHtml(item.schedule.deadline)}${item.schedule.afterLast ? ' (بعد آخر نافذة)' : ''}</small>` : ''}
      </td>
      <td>${item.derived ? 'بونص تلقائي' : (item.isBonus ? 'بونص' : 'مسابقة')}</td>
      <td>${item.derived ? '—' : frac(item.score, item.max, { strong: true })}</td>
      <td>${fmt(item.percent)}%</td>
    </tr>`).join('');
  const yearWorkBlock = `<div class="section-header mt-2">٣) أعمال السنة — المسابقات الخمس + البونص</div>
    <div class="stats-grid">
      <div class="stat-card"><div class="num">${fmt(yw.percent)}%</div><div class="lbl">النسبة المعروضة (بسقف ١٠٠)</div></div>
      <div class="stat-card"><div class="num">${frac(yw.total, yw.max)}</div><div class="lbl">المجموع الخام</div></div>
      <div class="stat-card"><div class="num">${fmt(yw.bonus)}</div><div class="lbl">البونص</div></div>
      <div class="stat-card"><div class="num">${fmt(limits.serviceRequired)}%</div><div class="lbl">شرط أهلية الخدمة</div></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>البند</th><th>النوع</th><th>الدرجة</th><th>النسبة</th></tr></thead><tbody>${yearWorkRows || '<tr><td colspan="4">لا توجد بنود أعمال سنة</td></tr>'}</tbody></table></div>
    ${yw.deductionItems ? `<div class="info-msg">خصومات: ${fmt(yw.deductionItems)}</div>` : ''}
    <div class="info-msg">${yw.blockedByExamEntry
      ? termGateBadge(false, 'أعمال السنة مستوفاة — وأهلية الخدمة موقوفة على دخول الامتحان')
      : termGateBadge(Boolean(yw.passed), yw.passed ? 'أهلية الخدمة مستوفاة' : 'أعمال السنة أقل من شرط أهلية الخدمة')}</div>`;

  /* ---------- ٤) الامتحانات ---------- */
  const examRows = (ex.subjects || []).map(row => {
    const statusKey = row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'));
    const grade = row.grade === undefined || row.grade === null
      ? (row.examPercent === undefined || row.examPercent === null ? null : row.examPercent)
      : row.grade;
    const statusBadge = statusKey === 'passed'
      ? '<span class="badge badge-success">ناجح</span>'
      : (statusKey === 'failed' ? '<span class="badge badge-danger">محمولة — تُعاد</span>' : '<span class="badge badge-warning">بلا امتحان</span>');
    return `<tr>
      <td>${row.icon ? `${row.icon} ` : ''}${Helpers.escapeHtml(row.label || (row.subject && Helpers.getSubjectLabel(row.subject) !== '—' ? Helpers.getSubjectLabel(row.subject) : (row.subject || '—')))}${row.carried ? ' <span class="badge badge-info" title="مادة محمولة من ترم سابق">↩ محمولة</span>' : ''}</td>
      <td>${grade === null ? '—' : frac(grade, 100, { strong: true })}</td>
      <td>${statusKey === 'passed' ? Helpers.escapeHtml(row.gradeLabel || RankingEngine.gradeLabel(grade, { minSubjectPass: limits.minSubjectPass }).label) : '—'}</td>
      <td>${statusBadge}</td>
    </tr>`;
  }).join('');
  const basisNote = (ex.subjects || []).length
    ? `<div class="info-msg">حد النجاح في المادة ${fmt(limits.minSubjectPass)}%. ${typeof helpLink === 'function' ? helpLink('staff-results') : ''}</div>`
    : '';
  const carriedIn = (ex.carriedIn || []).length
    ? `<div class="info-msg" style="border-color:#1976d2;background:#e3f2fd;">↩ مواد محمولة على هذا الترم: ${ex.carriedIn.map(item => `${Helpers.escapeHtml(item.label || item.subject)}${item.fromTermId ? ` (من ${Helpers.escapeHtml(item.fromTermId)})` : ''}`).join('، ')}</div>`
    : '';
  const examBlock = `<div class="section-header mt-2">٤) الامتحانات — مادة مادة</div>
    <div class="stats-grid">
      <div class="stat-card"><div class="num">${frac(ex.entered, (ex.subjects || []).length)}</div><div class="lbl">مواد لها درجة</div></div>
      <div class="stat-card"><div class="num" style="color:#2e7d32">${fmt((ex.subjects || []).filter(row => (row.status || (row.passed ? 'passed' : '')) === 'passed').length)}</div><div class="lbl">مواد ناجحة</div></div>
      <div class="stat-card"><div class="num" style="color:#c62828">${fmt((ex.failed || []).length)}</div><div class="lbl">مواد محمولة (تحت ٥٠)</div></div>
      <div class="stat-card"><div class="num" style="color:#e65100">${fmt((ex.missing || []).length)}</div><div class="lbl">مواد بلا امتحان</div></div>
    </div>
    ${carriedIn}
    <div class="table-wrap"><table><thead><tr><th>المادة</th><th>درجة الامتحان</th><th>التقدير</th><th>الحالة</th></tr></thead><tbody>${examRows || '<tr><td colspan="4">لا توجد مواد في المنهج</td></tr>'}</tbody></table></div>
    ${basisNote}`;

  const actions = [];
  if (!isStudent && ResultEngine.canCompute(user)) {
    actions.push(`<button class="btn btn-outline btn-sm" onclick="computeStudentTermResult('${Helpers.escapeHtml(student.id)}',${Helpers.escapeHtml(JSON.stringify(termId))})">${useSaved ? '🔄 إعادة الاحتساب' : '💾 احتساب وحفظ'}</button>`);
  }
  const identity = resultSodIdentity(user, saved || {});
  if (!isStudent && ResultEngine.canApprove(user) && status !== 'approved') {
    const isFinal = typeof ResultEngine.isFinalApprover === 'function' && ResultEngine.isFinalApprover(user.data || user, saved || null);
    const resultState = typeof ResultEngine.resultStateOf === 'function' ? ResultEngine.resultStateOf(saved) : status;
    const hasResult = Boolean(saved && status && status !== 'not_created');
    if (hasResult && resultState === 'NOT_REVIEWED') {
      if (!identity.canReview) {
        actions.push(`<span class="badge badge-warning" title="فصل المهام: المحضّر لا يراجع النتيجة نفسها">🔒 المحضّر لا يراجع نتيجته</span>`);
      } else if (view.verdictKey === 'pending') {
        actions.push(`<button class="btn btn-outline btn-sm" disabled title="المراجعة موقوفة حتى استكمال التسجيل أو تأكيد الشهور">🔎 مراجعة</button>`);
      } else {
        actions.push(`<button class="btn btn-outline btn-sm" onclick="reviewStudentTermResult('${Helpers.escapeHtml(student.id)}',${Helpers.escapeHtml(JSON.stringify(termId))})">🔎 مراجعة ورفع للاعتماد</button>`);
      }
    } else if (hasResult && resultState === 'PENDING_APPROVAL') {
      if (isFinal) {
        if (!identity.canFinal) {
          actions.push(`<span class="badge badge-warning" title="فصل المهام: المعتمد النهائي يجب أن يختلف عن المحضّر والمراجع">🔒 الاعتماد النهائي يلزمه معتمد مستقل</span>`);
        } else if (view.verdictKey === 'pending') {
          actions.push(`<button class="btn btn-outline btn-sm" disabled title="الاعتماد موقوف حتى استكمال التسجيل أو تأكيد الشهور">⏳ الاعتماد موقوف — ${fmt((spi.pendingMonths || []).length)} شهر بلا تسجيل</button>`);
        } else {
          actions.push(`<button class="btn btn-gold btn-sm" onclick="approveStudentTermResult('${Helpers.escapeHtml(student.id)}',${Helpers.escapeHtml(JSON.stringify(termId))})">✅ الاعتماد النهائي</button>`);
        }
      } else {
        actions.push(`<span class="badge badge-info" title="رُفعت للاعتماد وتنتظر المعتمد النهائي">⏳ تحت الاعتماد — تنتظر المعتمد النهائي</span>`);
      }
    }
  }
  actions.push(`<button class="btn btn-outline btn-sm" onclick="printStudentResultStatement('${Helpers.escapeHtml(student.id)}',${Helpers.escapeHtml(JSON.stringify(termId))})">🖨️ بيان النتيجة</button>`);
  const reasons = (view.reasons || []).length
    ? `<ul style="margin:8px 0;padding-inline-start:20px;">${view.reasons.map(reason => `<li>${Helpers.escapeHtml(reason)}</li>`).join('')}</ul>`
    : '<div class="info-msg">كل الشروط مستوفاة.</div>';
  const savedInfo = status === 'not_created'
    ? 'لم تُحفظ نتيجة لهذا الترم بعد — ما يظهر هنا حساب حالي غير محفوظ.'
    : `آخر احتساب: ${Helpers.escapeHtml(Helpers.formatDateTime(saved.computedAt) || '—')} — ${Helpers.escapeHtml(saved.computedBy || '—')}${saved.computedByRoleLabel ? ` (${Helpers.escapeHtml(saved.computedByRoleLabel)})` : ''}${saved.preliminaryApprovedAt ? ` • اعتماد مبدئي: ${Helpers.escapeHtml(Helpers.formatDateTime(saved.preliminaryApprovedAt) || '—')} — ${Helpers.escapeHtml(saved.preliminaryApprovedBy || '—')}${saved.preliminaryApprovedByRoleLabel ? ` (${Helpers.escapeHtml(saved.preliminaryApprovedByRoleLabel)})` : ''}` : ''}${saved.approvedAt ? ` • الاعتماد النهائي: ${Helpers.escapeHtml(Helpers.formatDateTime(saved.approvedAt) || '—')} — ${Helpers.escapeHtml(saved.approvedBy || '—')}${saved.approvedByRoleLabel ? ` (${Helpers.escapeHtml(saved.approvedByRoleLabel)})` : ''}` : ''}`;
  /* من أرج النتيجة ولماذا: شارة «تحت المراجعة» بلا سبب تبدو كخلل لا كتصحيح. */
  const reopenNote = (saved.resultStatus === 'under_review' && saved.reopenedAt)
    ? `<div class="info-msg" style="border-color:#6a1b9a;background:#f3e5f5;">🔎 أُرجعت النتيجة للمراجعة بعد تصحيح: ${Helpers.escapeHtml(saved.reopenedBy || '—')}${saved.reopenedByRole ? ` (${Helpers.escapeHtml(saved.reopenedByRole)})` : ''} • ${Helpers.escapeHtml(Helpers.formatDateTime(saved.reopenedAt) || '—')}${saved.reopenReason ? ` • السبب: ${Helpers.escapeHtml(saved.reopenReason)}` : ''}${saved.previousApproval?.approvedBy ? ` • الاعتماد السابق: ${Helpers.escapeHtml(saved.previousApproval.approvedBy)}${saved.previousApproval.approvedAt ? ` — ${Helpers.escapeHtml(Helpers.formatDateTime(saved.previousApproval.approvedAt) || '')}` : ''}` : ''}</div>`
    : '';
  const sourceNote = useSaved
    ? `<div class="info-msg">موقف معتمد ومحفوظ — الأرقام من لقطة الاعتماد. ${typeof helpLink === 'function' ? helpLink('student-record') : ''}</div>`
    : '';
  const changedNote = verdictChanged
    ? `<div class="info-msg" style="border-color:#f57c00;background:#fff3e0;">⚠️ السجلات الحالية تعطي موقفًا دراسيًا مختلفًا: <strong>${Helpers.escapeHtml(live.verdict.label)}</strong> (المعتمد: ${Helpers.escapeHtml(view.verdictLabel)}).</div>`
    : '';
  return `<div class="card">
    <div class="flex-between mb-2"><div class="card-title">🏁 نتيجة الترم ${typeof helpLink === 'function' ? helpLink('student-eligibility') : ''}</div><span class="badge" style="background:${verdictColor}18;color:${verdictColor};border:1px solid ${verdictColor}55;font-weight:700">${Helpers.escapeHtml(view.verdictLabel)}${spi.provisional && view.verdictKey !== 'pending' ? ' (مبدئي)' : ''}</span></div>
    <div class="gold-line"></div>
    ${sourceNote}
    ${reopenNote}
    ${changedNote}
    ${isStudent ? `<div class="info-msg"><strong>مركزي بعد الاعتماد:</strong> <span id="ownPublishedRank">اضغط لعرض ترتيبك المنشور فقط.</span> <button class="btn btn-outline btn-sm" onclick="loadOwnApprovedExamRank(${Helpers.escapeHtml(JSON.stringify(termId))})">عرض مركزي</button></div>` : ''}
    ${ranks.length ? `<div class="info-msg"><strong>ترتيب حالي مستقل عن الاعتماد:</strong> ${RankingEngine.reportScope()}<br>${ranks.join(' • ')}</div>` : ''}
    <div class="flex-between mt-2" style="gap:8px;flex-wrap:wrap;">
      ${useSaved && !view.gates
        ? '<span class="badge badge-info">الموقف غير محفوظ في اللقطة — أعد الاحتساب والاعتماد</span>'
        : `${termGateBadge(Boolean(view.gates?.examEntry), view.gates?.examEntry ? 'دخول الامتحان: مؤهل' : 'دخول الامتحان: غير مؤهل')}
           ${termGateBadge(Boolean(view.gates?.service), view.gates?.service ? 'أهلية الخدمة: مستوفاة' : 'أهلية الخدمة: غير مستوفاة')}`}
    </div>
    <div class="info-msg">الحدود المستخدمة: ${Helpers.escapeHtml(ResultEngine.limitsSummary({ limits }))}</div>
    ${(() => {
      const grad = (useSaved && saved.graduation) ? saved.graduation : live.graduation;
      if (!grad) return '';
      const booksLine = (grad.books || []).map(item => `${item.passed ? '✅' : '⬜'} ${Helpers.escapeHtml(item.book)}`).join(' • ');
      return `<div class="info-msg">🎓 التخرج: ${grad.passedBooks} من ${grad.totalBooks} كتب مجتازة${grad.openCarried ? ` • مواد محمولة مفتوحة: ${grad.openCarried}` : ''}${grad.graduated ? ' — <strong>مستوفٍ لشروط التخرج</strong>' : ''}<br><small>${booksLine}</small></div>`;
    })()}
    ${attendanceBlock}
    ${spiritualBlock}
    ${yearWorkBlock}
    ${examBlock}
    <div class="section-header mt-2">موقف الدارس الحالي بسبب</div>
    ${reasons}
    <div class="info-msg">حالة النتيجة: ${resultStatusBadge(status)} • ${savedInfo}</div>
    <div class="flex-between mt-2" style="gap:8px;flex-wrap:wrap;">${actions.join(' ')}</div>
  </div>`;
}

async function computeStudentTermResult(studentId, termId) {
  const user = State.currentUser;
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canCompute(user)) {
    return showToast('⚠️ لا تملك صلاحية احتساب النتيجة', 'error');
  }
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  /* إعادة الاحتساب لا تفتح نتيجة معتمدة بصمت: الفتح قرار له سجل، ومساره
     إرجاع النتيجة للمراجعة من بطاقة النتيجة أو من طلب تصحيح معتمد. */
  if (TermPerformance.resultStatus(student, termId || TermPerformance.currentTermId()) === 'approved') {
    return showToast('🔒 النتيجة معتمدة: لا تُعاد بصمت. استخدم مسار التصحيح (إرجاع للمراجعة) ثم أعد الاحتساب.', 'error');
  }
  try {
    showLoading('جارٍ احتساب النتيجة...');
    const record = await ResultEngine.apply(student, termId || TermPerformance.currentTermId(), { status: 'under_review', actor: user.data });
    showToast(`✅ حُفظت النتيجة: ${record.verdictLabel}`);
    renderApp();
  } catch (error) {
    console.error(error);
    showToast('❌ تعذر حفظ النتيجة', 'error');
  } finally {
    hideLoading();
  }
}

/* الاعتماد يعتمد الاحتساب المحفوظ كما هو. المواد التي تحت حد النجاح تُقترح
   تلقائيًا كمواد محمولة، وخادم إعداد خدام يختار أيها يُضاف لتحميل الترم القادم. */
function approveStudentTermResult(studentId, termId) {
  const user = State.currentUser;
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canApprove(user)) {
    return showToast('⚠️ اعتماد النتيجة مقصور على من يملك صلاحية الاعتماد', 'error');
  }
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const term = termId || TermPerformance.currentTermId();
  const state = ResultEngine.staleness(student, term);
  if (!state.hasRecord) return showToast('⚠️ لا توجد نتيجة محتسبة لهذا الترم — احتسبها أولًا', 'error');
  if (state.saved.resultStatus === 'approved') return showToast('النتيجة معتمدة بالفعل', 'warning');
  const finalStage = typeof ResultEngine.isFinalApprover === 'function' && ResultEngine.isFinalApprover(user.data || user, state.saved);
  const resultState = typeof ResultEngine.resultStateOf === 'function' ? ResultEngine.resultStateOf(state.saved) : state.saved.resultStatus;
  const identity = resultSodIdentity(user, state.saved);
  if (finalStage && resultState === 'NOT_REVIEWED') {
    return showToast('🔎 النتيجة غير مراجعة — استخدم زر «مراجعة» أولًا قبل الاعتماد النهائي', 'warning');
  }
  if (finalStage && resultState === 'PENDING_APPROVAL' && !identity.canFinal) {
    return showToast('🔒 فصل المهام: المعتمد النهائي يجب أن يختلف عن المحضّر والمراجع', 'error');
  }
  if (!finalStage && !identity.canReview) {
    return showToast('🔒 فصل المهام: المحضّر لا يراجع النتيجة نفسها — يلزم مراجع مستقل', 'error');
  }
  if (resultState === 'RETURNED' || resultState === 'REJECTED') {
    return showToast(resultState === 'RETURNED'
      ? '↩️ النتيجة مُرجعة للمراجعة — أعد احتسابها قبل الاعتماد'
      : '⛔ النتيجة مرفوضة — أعد احتسابها قبل الاعتماد', 'warning');
  }
  if (state.saved.resultStatus === 'pending_approval' && !finalStage) {
    return showToast('النتيجة معتمدة مبدئيًا وتنتظر اعتماد الأب الكاهن', 'warning');
  }
  if (state.stale) {
    return showToast(`⚠️ السجلات تغيّرت بعد الاحتساب (الحالي: ${state.live.verdict.label}) — أعد الاحتساب ثم اعتمد`, 'error');
  }
  if (state.live?.verdict?.key === 'pending' || state.saved?.verdictKey === 'pending') {
    const pending = state.saved?.sections?.spiritual?.pendingMonths || state.live?.sections?.spiritual?.pendingMonths || [];
    return showToast(`⚠️ لا يمكن الاعتماد: الحكم موقوف على النوتة الروحية — ${pending.length} شهر بلا تسجيل (${pending.join('، ')}). أكمل التسجيل أو أكّد الشهر كعدم تقديم، ثم أعد الاحتساب`, 'error');
  }
  const savedSubjects = Array.isArray(state.saved.sections?.exams?.subjects) && state.saved.sections.exams.subjects.length
    ? state.saved.sections.exams.subjects
    : (Array.isArray(state.saved.subjects) ? state.saved.subjects : []);
  const failed = savedSubjects.filter(row => (row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'))) === 'failed');
  State.approvalDraft = { studentId: student.id, termId: term, carried: failed.map(row => String(row.subject)), finalStage };
  const openCarried = ResultEngine.openCarried(student);
  const carriedRows = failed.length
    ? failed.map(row => `<tr><td><label style="display:flex;gap:8px;align-items:center;"><input type="checkbox" checked onchange="toggleApprovalCarried('${Helpers.escapeHtml(String(row.subject))}')"> ${Helpers.escapeHtml(row.label || row.subject)}</label></td><td>${row.grade === null || row.grade === undefined ? '—' : Number(row.grade).toLocaleString('en-US', { maximumFractionDigits: 1 })}</td><td>${openCarried.some(item => String(item.subject) === String(row.subject)) ? '<span class="badge badge-info">محمولة بالفعل</span>' : 'تُضاف للتحميل'}</td></tr>`).join('')
    : '<tr><td colspan="3">لا توجد مواد تحت حد النجاح في هذه النتيجة</td></tr>';
  showModal(`
    <h3 style="margin-top:0">${finalStage ? '✅ الاعتماد النهائي لنتيجة' : '✅ اعتماد مبدئي لنتيجة'}: ${Helpers.escapeHtml(student.name || student.id)}</h3>
    <div class="gold-line"></div>
    <div class="info-msg">موقف الدارس المحفوظ: <strong>${Helpers.escapeHtml(state.saved.verdictLabel || '—')}</strong> — يُعتمد كما احتُسب بدون إعادة حساب. ${helpLink('staff-results')}</div>
    <div class="info-msg">${finalStage
      ? 'اعتمادك نهائي: تظهر النتيجة للدارس وتدخل الترتيب المنشور.'
      : `اعتمادك مبدئي: تنتقل النتيجة إلى «⏳ تحت الاعتماد» وتظهر في لوحة الأب الكاهن للاعتماد النهائي${state.saved.preliminaryApprovedBy ? ` (سبق أن اعتمدها ${Helpers.escapeHtml(state.saved.preliminaryApprovedBy)})` : ''}.`}</div>
    <div class="section-header">المواد تحت حد النجاح — تُحمَّل على الترم القادم</div>
    <div class="table-wrap"><table><thead><tr><th>أضفها للتحميل</th><th>الدرجة</th><th>الوضع</th></tr></thead><tbody>${carriedRows}</tbody></table></div>
    <div class="info-msg">إلغاء التحديد يترك المادة غير محمولة؛ تُسجَّل في ملف الدارس كمادة لم تبلغ الحد المطلوب.</div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إلغاء</button><button class="btn btn-gold" onclick="confirmApproveTermResult()">${finalStage ? '✅ الاعتماد النهائي' : '✅ اعتماد مبدئي (يُرفع للأب)'}</button></div>
  `, 'modal-lg');
}

function toggleApprovalCarried(subject) {
  if (!State.approvalDraft) return;
  const key = String(subject);
  const list = State.approvalDraft.carried || [];
  State.approvalDraft.carried = list.includes(key) ? list.filter(item => item !== key) : [...list, key];
}

async function confirmApproveTermResult() {
  const draft = State.approvalDraft;
  if (!draft) return showToast('لا توجد مسودة اعتماد', 'error');
  const user = State.currentUser;
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canApprove(user)) {
    return showToast('⚠️ اعتماد النتيجة مقصور على من يملك صلاحية الاعتماد', 'error');
  }
  const student = (AppData.students || []).find(item => String(item.id) === String(draft.studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const state = ResultEngine.staleness(student, draft.termId);
  if (!state.hasRecord) return showToast('⚠️ لا توجد نتيجة محتسبة لهذا الترم — احتسبها أولًا', 'error');
  if (state.stale) return showToast('⚠️ السجلات تغيّرت بعد الاحتساب — أعد الاحتساب ثم اعتمد', 'error');
  const finalStage = typeof ResultEngine.isFinalApprover === 'function' && ResultEngine.isFinalApprover(user.data || user, state.saved);
  const resultState = typeof ResultEngine.resultStateOf === 'function' ? ResultEngine.resultStateOf(state.saved) : state.saved.resultStatus;
  const identity = resultSodIdentity(user, state.saved);
  if (finalStage && resultState === 'NOT_REVIEWED') {
    closeModal();
    return showToast('🔎 النتيجة غير مراجعة — استخدم زر «مراجعة» أولًا قبل الاعتماد النهائي', 'warning');
  }
  if (finalStage && resultState === 'PENDING_APPROVAL' && !identity.canFinal) {
    closeModal();
    return showToast('🔒 فصل المهام: المعتمد النهائي يجب أن يختلف عن المحضّر والمراجع', 'error');
  }
  if (!finalStage && !identity.canReview) {
    closeModal();
    return showToast('🔒 فصل المهام: المحضّر لا يراجع النتيجة نفسها — يلزم مراجع مستقل', 'error');
  }
  if (resultState === 'RETURNED' || resultState === 'REJECTED') {
    closeModal();
    return showToast(resultState === 'RETURNED'
      ? '↩️ النتيجة مُرجعة للمراجعة — أعد احتسابها قبل الاعتماد'
      : '⛔ النتيجة مرفوضة — أعد احتسابها قبل الاعتماد', 'warning');
  }
  if (state.saved.resultStatus === 'approved') { closeModal(); return showToast('النتيجة معتمدة بالفعل', 'warning'); }
  if (state.saved.resultStatus === 'pending_approval' && !finalStage) {
    closeModal();
    return showToast('النتيجة معتمدة مبدئيًا وتنتظر اعتماد الأب الكاهن', 'warning');
  }
  if (state.saved?.verdictKey === 'pending' || state.live?.verdict?.key === 'pending') {
    const pending = state.saved?.sections?.spiritual?.pendingMonths || state.live?.sections?.spiritual?.pendingMonths || [];
    closeModal();
    return showToast(`⚠️ لا يمكن الاعتماد: الحكم موقوف على النوتة الروحية — ${pending.length} شهر بلا تسجيل (${pending.join('، ')}). أكمل التسجيل أو أكّد الشهر كعدم تقديم، ثم أعد الاحتساب`, 'error');
  }
  closeModal();
  try {
    showLoading('جارٍ اعتماد النتيجة...');
    const record = await ResultEngine.markApproved(student, draft.termId, user.data, { carriedSubjects: draft.carried || [] });
    const added = Array.isArray(record.carriedAdded) ? record.carriedAdded.length : 0;
    showToast(record.resultStatus === 'pending_approval'
      ? `⏳ اعتماد مبدئي: ${record.verdictLabel} — النتيجة الآن «تحت الاعتماد» في لوحة الأب الكاهن${added ? ` • ${added} مادة محمولة أُضيفت للتحميل` : ''}`
      : `✅ اعتُمدت النتيجة نهائيًا: ${record.verdictLabel}${added ? ` — ${added} مادة محمولة أُضيفت للتحميل` : ''}`);
    State.approvalDraft = null;
    renderApp();
  } catch (error) {
    console.error(error);
    showToast(`❌ ${error.message || 'تعذر اعتماد النتيجة'}`, 'error');
  } finally {
    hideLoading();
  }
}

/* المراجعة خطوة مستقلة للأب الكاهن: ترفع النتيجة NOT_REVIEWED إلى
   PENDING_APPROVAL قبل الاعتماد النهائي، ولا تعتمدها نهائيًا. */
function reviewStudentTermResult(studentId, termId) {
  const user = State.currentUser;
  const actor = (user && user.data) || user || {};
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canApprove(user)) {
    return showToast('⚠️ مراجعة النتيجة من صلاحية أمين الخدمة أو الأمين المساعد أو مسؤول الكنترول أو الأب الكاهن', 'error');
  }
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const term = termId || TermPerformance.currentTermId();
  const state = ResultEngine.staleness(student, term);
  if (!state.hasRecord) return showToast('⚠️ لا توجد نتيجة محتسبة لهذا الترم — احتسبها أولًا', 'error');
  const resultState = typeof ResultEngine.resultStateOf === 'function' ? ResultEngine.resultStateOf(state.saved) : state.saved.resultStatus;
  if (resultState !== 'NOT_REVIEWED' || state.saved.resultStatus === 'not_created') {
    return showToast('النتيجة ليست تحت المراجعة — لا تحتاج إلى مراجعة', 'warning');
  }
  if (state.stale) {
    return showToast(`⚠️ السجلات تغيّرت بعد الاحتساب (الحالي: ${state.live.verdict.label}) — أعد الاحتساب ثم راجع`, 'error');
  }
  const identity = resultSodIdentity(user, state.saved);
  if (!identity.canReview) {
    return showToast('🔒 فصل المهام: المحضّر لا يراجع النتيجة نفسها — يلزم مراجع مستقل', 'error');
  }
  if (state.live?.verdict?.key === 'pending' || state.saved?.verdictKey === 'pending') {
    const pending = state.saved?.sections?.spiritual?.pendingMonths || state.live?.sections?.spiritual?.pendingMonths || [];
    return showToast(`⚠️ لا يمكن مراجعة النتيجة: الحكم موقوف على النوتة الروحية — ${pending.length} شهر بلا تسجيل (${pending.join('، ')}). أكمل التسجيل أو أكّد الشهر كعدم تقديم، ثم أعد الاحتساب`, 'error');
  }
  State.reviewDraft = { studentId: student.id, termId: term };
  showModal(`
    <h3 style="margin-top:0">🔎 مراجعة النتيجة: ${Helpers.escapeHtml(student.name || student.id)}</h3>
    <div class="gold-line"></div>
    <div class="info-msg">المراجعة تنقل النتيجة من «تحت المراجعة (NOT_REVIEWED)» إلى «تحت الاعتماد (PENDING_APPROVAL)» لتظهر جاهزة للاعتماد النهائي. لا تُعتمد النتيجة نهائيًا في هذه الخطوة.</div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إلغاء</button><button class="btn btn-gold" onclick="confirmReviewStudentTermResult()">🔎 تأكيد المراجعة</button></div>
  `, 'modal');
}

async function confirmReviewStudentTermResult() {
  const draft = State.reviewDraft;
  if (!draft) return showToast('لا توجد مسودة مراجعة', 'error');
  const user = State.currentUser;
  const actor = (user && user.data) || user || {};
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canApprove(user)) {
    closeModal();
    return showToast('⚠️ مراجعة النتيجة من صلاحية أمين الخدمة أو الأمين المساعد أو مسؤول الكنترول أو الأب الكاهن', 'error');
  }
  const student = (AppData.students || []).find(item => String(item.id) === String(draft.studentId));
  if (!student) { closeModal(); return showToast('لم يتم العثور على الدارس', 'error'); }
  const state = ResultEngine.staleness(student, draft.termId);
  if (!state.hasRecord) { closeModal(); return showToast('⚠️ لا توجد نتيجة محتسبة لهذا الترم — احتسبها أولًا', 'error'); }
  const resultState = typeof ResultEngine.resultStateOf === 'function' ? ResultEngine.resultStateOf(state.saved) : state.saved.resultStatus;
  if (resultState !== 'NOT_REVIEWED' || state.saved.resultStatus === 'not_created') {
    closeModal();
    return showToast('النتيجة ليست تحت المراجعة — لا تحتاج إلى مراجعة', 'warning');
  }
  if (state.stale) {
    closeModal();
    return showToast('⚠️ السجلات تغيّرت بعد الاحتساب — أعد الاحتساب ثم راجع', 'error');
  }
  const identity = resultSodIdentity(user, state.saved);
  if (!identity.canReview) {
    closeModal();
    return showToast('🔒 فصل المهام: المحضّر لا يراجع النتيجة نفسها — يلزم مراجع مستقل', 'error');
  }
  if (state.live?.verdict?.key === 'pending' || state.saved?.verdictKey === 'pending') {
    const pending = state.saved?.sections?.spiritual?.pendingMonths || state.live?.sections?.spiritual?.pendingMonths || [];
    closeModal();
    return showToast(`⚠️ لا يمكن مراجعة النتيجة: الحكم موقوف على النوتة الروحية — ${pending.length} شهر بلا تسجيل (${pending.join('، ')}). أكمل التسجيل أو أكّد الشهر كعدم تقديم، ثم أعد الاحتساب`, 'error');
  }
  closeModal();
  try {
    showLoading('جارٍ مراجعة النتيجة...');
    const record = await ResultEngine.markReviewed(student, draft.termId, actor, { reason: 'مراجعة النتيجة ورفعها للاعتماد' });
    State.reviewDraft = null;
    showToast(`🔎 تمت مراجعة النتيجة: ${record.verdictLabel || ''} — أصبحت «تحت الاعتماد» وجاهزة للاعتماد النهائي`);
    renderApp();
  } catch (error) {
    console.error(error);
    showToast(`❌ ${error.message || 'تعذرت مراجعة النتيجة'}`, 'error');
  } finally {
    hideLoading();
  }
}

function renderStudentTermPerformance(student, options = {}) {
  const thirdPerson = Boolean(options.thirdPerson);
  const candidate = State.activeTab.termPerformance_termId || TermPerformance.currentTermId();
  /* اختيار قديم من ترم مش بتاعه (فتح ملف تاني بعد شاشة الدفعة) ما يفضلش ماسكًا:
     القائمة والمحتوى الاتنين على ترماته هو. */
  const ownRaw = (typeof Helpers !== 'undefined' && typeof Helpers.termsForStudent === 'function')
    ? Helpers.termsForStudent(student, TermPerformance.catalog()) : [];
  /* المعرّف هو الحكم: نفس الترم مرتين يعني اختيارًا واحدًا، والاختيار القديم
     يُطابَق بالمعرّف لا بموضعه في القائمة. */
  const ownSeen = new Set();
  const own = ownRaw.filter(period => {
    const id = String(period?.id || '');
    if (!id || ownSeen.has(id)) return false;
    ownSeen.add(id);
    return true;
  });
  const selected = own.some(period => String(period.id) === String(candidate)) ? candidate : (own[0] ? String(own[0].id) : candidate);
  const period = TermPerformance.period(selected);
  const termState = TermPerformance.termState(period);
  const undated = termState.key === 'undated';
  /* المدى يُكتب كما في قائمة الترم: تاريخ مقروء، ولا يظهر مدى مقلوب. */
  const rangeLine = termState.key === 'undated' ? '' : `${Helpers.escapeHtml(Helpers.formatDate(period.startDate) || period.startDate)} إلى ${Helpers.escapeHtml(Helpers.formatDate(period.endDate) || period.endDate)} • `;
  const periodLine = undated ? 'تواريخ الترم غير محددة، فلم تُنشأ نتيجته بعد. تُضبط من إعدادات الترم.' : '';
  if (typeof ResultEngine === 'undefined' || typeof ResultEngine.resultView !== 'function') return '';
  const canonical = ResultEngine.resultView(student, selected, { withLive: true });
  const result = canonical.live;
  const view = canonical.view;
  const sections = view.sections || {};
  const att = sections.attendance || {};
  const spi = sections.spiritual || {};
  const yw = sections.yearWork || {};
  const limits = view.limits || {};
  const gates = view.gates || {};
  const resultStatus = canonical.status;
  const finalStatus = TermPerformance.finalStatus(student, {
    resultStatus,
    examEntry: Boolean(gates.examEntry),
    service: Boolean(gates.service)
  });
  const fmt = value => Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  /* الكسر «س / ص» في خلية واحدة لا يُكسر بين الرقمين مهما ضاق العمود. */
  const frac = (value, total, opts) => (typeof Helpers.fraction === 'function' ? Helpers.fraction(value, total, opts) : `${fmt(value)} / ${fmt(total)}`);
  const registration = TermPerformance.resultEntry(student, selected).registrationStatus || student.status || 'غير محددة';
  /* رقم بلا سجلات ليس صفرًا: يُكتب «—» ويُسمّى سبب غيابه، فلا يُقرأ صفرًا كرسوب. */
  const has = {
    attendance: (result.attendanceRecords || []).length > 0,
    spiritual: (result.notes || []).length > 0,
    coursework: (result.evaluations || []).length > 0,
    exams: (result.exams || []).length > 0
  };
  const figure = (recorded, value) => (recorded ? `${value}%` : '—');
  const caption = (recorded, label) => (recorded ? label : 'لم تُسجَّل بعد');
  const help = (title, body) => `<details class="help-inline"><summary>${title}</summary><div class="footnote">${body}</div></details>`;
  const statusDetail = `${rangeLine}${termStatusBadge(period)} • حالة النتيجة: ${resultStatusBadge(resultStatus)} • ${result.frozen ? 'إعدادات الترم مثبّتة عند بداية الترم' : 'تعتمد على الإعدادات الحالية'}`;
  const detailLine = `القيد: <strong>${Helpers.escapeHtml(registration)}</strong> • حضور: ${att.present ?? 0} • غياب: ${att.absent ?? 0} • تأخير: ${att.late ?? 0} • نقاط اليوم: ${fmt(att.points)} / ${fmt(att.max)} • أعمال السنة: ${fmt(yw.total)} / ${fmt(yw.max)} • البونص: ${fmt(yw.bonus)} • الأهلية: <strong>${gates.examEntry ? 'مستوفاة' : 'غير مستوفاة'}</strong>`;
  const nothingRecorded = !has.attendance && !has.spiritual && !has.coursework && !has.exams;
  const dayScores = result.dayScores || [];
  const weekTable = dayScores.length
    ? `<div class="table-wrap"><table><thead><tr><th>الأسبوع</th><th>إجمالي اليوم</th></tr></thead><tbody>${dayScores.map(day => `<tr><td>${day.week}</td><td>${frac(day.total, day.max)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="footnote">${has.attendance ? 'سجلات الحضور مسجّلة لكنها غير مرتبطة بأسبوع محاضرة، فلا سجل أسبوعي بعد.' : 'لا توجد سجلات حضور لهذا الترم.'}</div>`;
  return `<div class="card">${thirdPerson ? '' : '<div class="card-title">📊 أدائي حسب الكتاب والترم</div><div class="gold-line"></div>'}
    ${termPerformancePicker(selected, student)}
    ${periodLine ? `<div class="footnote">${periodLine}</div>` : ''}
    <div class="stats-grid"><div class="stat-card"><div class="num">${figure(has.attendance, att.actualPercent)}</div><div class="lbl">${caption(has.attendance, 'الحضور الفعلي')}</div></div><div class="stat-card"><div class="num">${figure(has.attendance, att.percent)}</div><div class="lbl">${caption(has.attendance, `نقاط الحضور (الشرط ${limits.minExamEntryPercent ?? '—'}%)`)}</div></div><div class="stat-card"><div class="num">${figure(has.spiritual, spi.overall)}</div><div class="lbl">${caption(has.spiritual, `النوتة الروحية (الشرط ${limits.spiritualRequired ?? '—'}%)`)}</div></div><div class="stat-card"><div class="num">${figure(has.coursework, yw.percent)}</div><div class="lbl">${caption(has.coursework, `أعمال السنة (الشرط ${limits.serviceRequired ?? '—'}%)`)}</div></div><div class="stat-card"><div class="num">${result.examMax ? `${result.examPercent}%` : '—'}</div><div class="lbl">${result.examMax ? 'الامتحانات' : 'لم تُسجَّل بعد'}</div></div><div class="stat-card"><div class="num" style="color:${nothingRecorded ? 'var(--muted-2)' : finalStatus.color}">${nothingRecorded ? '—' : finalStatus.label}</div><div class="lbl">${nothingRecorded ? 'لم تُسجَّل بعد' : 'الموقف النهائي'}</div></div></div>
    ${help('من أين جاءت هذه الأرقام', `${statusDetail}<br>${detailLine}`)}
    ${weekTable}</div>${renderTermResultCard(student, selected)}`;
}

function termPerformanceFilters() {
  return {
    termId: State.activeTab.termPerformance_termId || TermPerformance.currentTermId(),
    search: String(State.activeTab.termPerformance_search || ''),
    batch: State.activeTab.termPerformance_batch || 'all',
    status: State.activeTab.termPerformance_status || 'all'
  };
}

function termPerformanceFiltered(students) {
  const filters = termPerformanceFilters();
  return (students || []).filter(student => {
    const actualBatch = student.studyBatchYear || student.batchYear || student.classGroup || '';
    return RankingEngine.matches(student, filters.search)
      && (filters.batch === 'all' || String(actualBatch) === String(filters.batch))
      && (filters.status === 'all' || student.status === filters.status);
  });
}

/* ============================================================
   أداء الترم — جدول واحد يجيب عن سؤال واحد: ما موقف كل دارس في هذا الترم؟
   كل رقم يأتي من محرك النتيجة مرة واحدة (RankingEngine.performanceRanks)،
   والمعتمد يُقرأ من لقطة اعتماده لا من إعادة حساب، فلا يظهر موقف غير المعتمد.
   ============================================================ */
/* ---------- أداء الترم: أربع بطاقات، ثم جدول الحكم سطرًا لكل دارس ---------- */
function termStandingV4Model(students, population = students) {
  const selected = termPerformanceFilters().termId;
  const filtered = termPerformanceFiltered(students || []);
  const examRanks = RankingEngine.examRanks(selected, RankingEngine.currentScope(), population);
  const rows = filtered.map(student => {
    const canonical = ResultEngine.resultView(student, selected, { withLive: true });
    const cview = canonical.view;
    const att = cview.sections?.attendance || {};
    const approved = canonical.useSaved ? canonical.saved : null;
    const evaluation = canonical.useSaved ? null : canonical.live;
    const view = canonical.useSaved ? {
      live: false,
      attendance: att.percent,
      coursework: cview.sections?.yearWork?.percent,
      spiritual: cview.sections?.spiritual?.overall,
      examEntry: Boolean(cview.gates && cview.gates.examEntry),
      service: Boolean(cview.gates && cview.gates.service),
      verdict: { key: cview.verdictKey || 'approved', label: cview.verdictLabel || '—' },
      reasons: Array.isArray(cview.reasons) ? cview.reasons : []
    } : {
      live: true,
      attendance: att.percent,
      coursework: cview.sections?.yearWork?.percent,
      spiritual: cview.sections?.spiritual?.overall,
      examEntry: Boolean(cview.gates && cview.gates.examEntry),
      service: Boolean(cview.gates && cview.gates.service),
      verdict: { key: cview.verdictKey || 'pending', label: cview.verdictLabel || '—' },
      reasons: Array.isArray(cview.reasons) ? cview.reasons : []
    };
    const finalStatus = TermPerformance.finalStatus(student, {
      resultStatus: canonical.status,
      examEntry: view.examEntry,
      service: view.service
    });
    /* سجل غائب لا يُعرض صفرًا: «—» حتى يُسجَّل شيء. */
    const sameTerm = record => !record.termId || String(record.termId) === String(selected);
    const hasAttendance = (AppData.attendance || []).some(record => String(record.studentId) === String(student.id)
      && record.type !== 'visitation' && sameTerm(record));
    const hasCoursework = (AppData.evaluations || []).some(record => String(record.studentId) === String(student.id) && sameTerm(record));
    const hasNotes = (AppData.visitationNotes || []).some(note => String(note.studentId) === String(student.id)
      && note.type === 'spiritualDaily' && sameTerm(note));
    /* غياب السجل ليس حكمًا: ما دام البند المانع بلا سجل، خانة دخول الامتحان
       «لم يُحدَّد بعد» ولا تصير «ممنوع» إلا بسجل فعلي يمنع (حضور أقل من الحد،
       أو نوتة مكتملة الشهور ببنود تحت الحد، أو عدم تقديم مؤكد). */
    const gateInfo = approved ? (approved.examEligibility || null) : (evaluation && evaluation.examEligibility ? evaluation.examEligibility : null);
    const spiritualProvisional = Boolean(gateInfo && gateInfo.spiritual && gateInfo.spiritual.provisional);
    /* الغياب يمنع الحكم في الاتجاهين: لا «ممنوع» على سجل غائب، ولا «مؤهل» قبل أن يوجد سجل. */
    const attendanceFailed = Boolean(gateInfo && gateInfo.attendance && gateInfo.attendance.passed === false);
    const examEntryPending = !hasAttendance || !hasCoursework
      || (!view.examEntry && spiritualProvisional && !attendanceFailed);
    const examEntryReady = Boolean(view.examEntry) && !examEntryPending;
    return { student, view, finalStatus, rank: RankingEngine.examPlace(examRanks, student), hasAttendance, hasCoursework, hasNotes, examEntryPending, examEntryReady };
  });
  const examEntryCount = rows.filter(row => row.examEntryReady).length;
  const pendingCount = rows.filter(row => row.examEntryPending).length;
  const deniedCount = rows.length - examEntryCount - pendingCount;
  const percents = rows.map(row => row.view.attendance).filter(value => typeof value === 'number' && Number.isFinite(value));
  const average = percents.length ? Math.round(percents.reduce((sum, value) => sum + value, 0) / percents.length) : null;
  return { selected, filtered, rows, examEntryCount, pendingCount, deniedCount, average };
}

function renderTermStandingV4Head(students, population = students) {
  const model = termStandingV4Model(students, population);
  return `<div class="page-head">
      <div><h1>أداء الترم — ${Helpers.escapeHtml(servantScreenClassLabel())}</h1>
        <div class="sub">${model.filtered.length} دارسًا · ${model.examEntryCount} مؤهلًا · ${model.pendingCount} لم يُحدَّد بعد · ${model.deniedCount} خارج الحد</div></div>
      <div class="acts">
        ${typeof UI !== 'undefined' ? UI.button({ label: 'تصدير الكشف', icon: '🖨️', size: 'lg', onClick: 'exportTermRankingReports()' }) : ''}
      </div>
    </div>`;
}

function renderTermStandingV4(students, population = students) {
  const model = termStandingV4Model(students, population);
  const num = value => (value === null || value === undefined || Number.isNaN(Number(value))) ? '—' : `${Number(value)}%`;
  const columns = [
    { label: 'الدارس', width: '168px' },
    { label: 'الحضور', width: '68px' },
    { label: 'النوتة', width: '68px' },
    { label: 'أعمال السنة', width: '88px' },
    { label: 'دخول الامتحان', width: '108px' },
    { label: 'الخدمة', width: '84px' },
    { label: 'الموقف', width: '108px' },
    { label: 'الحكم النهائي', width: '112px' },
    { label: 'الملف', width: '76px' }
  ];
  /* تسميات الحكم قصيرة داخل الجدول: النص الكامل يبقى في السبب تحته. */
  const verdictShort = { qualified: 'مستوفٍ', exam_only: 'امتحان فقط', denied: 'غير مؤهل', approved: 'معتمد', pending: 'قيد المراجعة' };
  const shortLabel = value => String(value || '—').split(' — ')[0];
  const rows = model.rows.map(row => {
    const student = row.student;
    const reasonText = row.view.reasons.length ? row.view.reasons.join(' • ') : 'مستوفٍ للشروط — لا مانع';
    return {
      cells: [
        `<div class="nm">${Helpers.escapeHtml(student.name)}</div>
         <div class="footnote">${Helpers.escapeHtml(student.id)} · دفعة ${Helpers.escapeHtml(student.studyBatchYear || student.batchYear || '—')}</div>
         <details class="row-more"><summary>السبب والترتيب</summary>
           <div class="row-more-body"><div><b>السبب:</b> ${Helpers.escapeHtml(reasonText)}</div><div><b>الترتيب:</b> ${Helpers.escapeHtml(row.rank || '—')}</div></div>
         </details>`,
        `${row.hasAttendance ? num(row.view.attendance) : '—'}${row.view.live && row.hasAttendance ? '<div class="footnote">حالي</div>' : ''}`,
        row.hasNotes ? num(row.view.spiritual) : '—',
        row.hasCoursework ? num(row.view.coursework) : '—',
        row.examEntryPending
          ? UI.chip({ label: 'لم يُحدَّد بعد', tone: 'navy', title: 'لا يوجد سجل يحكم بعد — الغياب ليس منعًا' })
          : (row.view.examEntry ? UI.chip({ label: 'مؤهل', tone: 'ok' }) : UI.chip({ label: 'ممنوع', tone: 'bad' })),
        row.view.service ? UI.chip({ label: 'مؤهل', tone: 'ok' }) : UI.chip({ label: 'غير مؤهل', tone: 'warn' }),
        UI.chip({ label: verdictShort[row.view.verdict.key] || shortLabel(row.view.verdict.label), tone: row.view.verdict.key === 'approved' ? 'ok' : (row.view.verdict.key === 'pending' ? 'navy' : 'bad') }),
        UI.chip({ label: shortLabel(row.finalStatus.label), tone: 'navy' }),
        UI.button({ label: 'الملف', onClick: `openStudentFile('${student.id}','performance')` })
      ]
    };
  });
  return `
    ${UI.stats([
      { value: `${model.filtered.length}`, label: 'في دفعتك' },
      { value: `${model.examEntryCount}`, label: 'مؤهلون لدخول الامتحان' },
      { value: `${model.pendingCount}`, label: 'لم يُحدَّد بعد' },
      { value: model.average === null ? '—' : `${model.average}%`, label: 'متوسط حضور الدفعة' }
    ])}
    <div class="card">
      ${UI.cardHead({
        title: `أداء الترم — ${Helpers.escapeHtml(servantScreenClassLabel())}`,
        note: `${model.examEntryCount} مؤهل + ${model.pendingCount} لم يُحدَّد + ${model.deniedCount} ممنوع = ${model.filtered.length} · الأرقام من محركاتها، والحكم سطر واحد.`
      })}
      <div class="gold-line"></div>
      ${termPerformancePicker(model.selected)}
      ${UI.dataTable({ columns, rows, emptyText: 'لا يوجد دارسون يطابقون الفلاتر' })}
      ${UI.pager({ total: model.rows.length })}
    </div>
    <div class="card plain">
      ${UI.cardHead({ title: 'كيف يُقرأ هذا الجدول', note: 'المعتمد يُعرض من لقطة اعتماده، وغير المعتمد يظهر «حالي» وبلا مركز رسمي. السبب يذكر البند المانع ورقمه.' })}
    </div>`;
}

function renderTermStandingTable(students, population = students, options = {}) {
  /* نسخة V4.0 من نفس الجدول: نفس الأرقام ونفس الأدوار، بترتيب الشاشات المرسومة. */
  if (options && options.variant === 'v4') return renderTermStandingV4(students, population);
  const filters = termPerformanceFilters();
  const selected = filters.termId;
  const period = TermPerformance.period(selected);
  const batches = [...new Set((students || []).map(student => student.studyBatchYear || student.batchYear || student.classGroup).filter(Boolean))];
  /* نفس الحماية: عنصر مفقود في القائمة لا يُسقط جدول النتائج */
  const filtered = termPerformanceFiltered((students || []).filter(Boolean));
  const examRanks = RankingEngine.examRanks(selected, RankingEngine.currentScope(), population);
  const num = value => (value === null || value === undefined || Number.isNaN(Number(value))) ? '—' : `${Number(value)}%`;
  const pill = (ok, yes, no) => `<span class="badge" style="background:${ok ? '#2e7d32' : '#c62828'}18;color:${ok ? '#2e7d32' : '#c62828'};border:1px solid ${ok ? '#2e7d32' : '#c62828'}55;font-weight:700">${ok ? '✅' : '⛔'} ${Helpers.escapeHtml(ok ? yes : no)}</span>`;
  const counts = { qualified: 0, exam_only: 0, denied: 0, pending: 0 };
  const rows = filtered.map(student => {
    const canonical = ResultEngine.resultView(student, selected, { withLive: true });
    const cview = canonical.view;
    const att = cview.sections?.attendance || {};
    const view = canonical.useSaved ? {
      live: false,
      attendance: att.percent,
      coursework: cview.sections?.yearWork?.percent,
      spiritual: cview.sections?.spiritual?.overall,
      examEntry: Boolean(cview.gates?.examEntry),
      service: Boolean(cview.gates?.service),
      verdict: { key: cview.verdictKey || 'approved', label: cview.verdictLabel || '—', color: '#2e7d32' },
      reasons: Array.isArray(cview.reasons) ? cview.reasons : [],
      resultStatus: canonical.status
    } : {
      live: true,
      attendance: att.percent,
      coursework: cview.sections?.yearWork?.percent,
      spiritual: cview.sections?.spiritual?.overall,
      examEntry: Boolean(cview.gates?.examEntry),
      service: Boolean(cview.gates?.service),
      verdict: { ...(canonical.live?.verdict || { key: 'pending', label: '—' }), color: verdictColor(canonical.live?.verdict) },
      reasons: Array.isArray(cview.reasons) ? cview.reasons : [],
      resultStatus: canonical.status
    };
    const key = view.live ? view.verdict.key : 'approved';
    if (counts[key] !== undefined) counts[key] += 1;
    const finalStatus = TermPerformance.finalStatus(student, { resultStatus: view.resultStatus, examEntry: view.examEntry, service: view.service });
    const liveTag = view.live ? ' <small title="قيم السجلات الحالية قبل الاعتماد — بلا مركز رسمي">حالي</small>' : '';
    const reasonText = view.reasons.length ? view.reasons.join(' • ') : 'مستوفٍ للشروط — لا مانع';
    return `<tr>
      <td><strong>${Helpers.escapeHtml(student.name)}</strong><br><small>${Helpers.escapeHtml(student.id)}</small></td>
      <td>${Helpers.escapeHtml(student.studyBatchYear || student.batchYear || '—')}</td>
      <td>${num(view.attendance)}${liveTag}</td>
      <td>${num(view.coursework)}</td>
      <td>${num(view.spiritual)}</td>
      <td>${pill(view.examEntry, 'دخول الامتحان', 'ممنوع من الامتحان')}</td>
      <td>${pill(view.service, 'أهلية الخدمة', 'غير مؤهل للخدمة')}</td>
      <td><span class="badge" style="background:${view.verdict.color}18;color:${view.verdict.color};border:1px solid ${view.verdict.color}55;font-weight:700">${Helpers.escapeHtml(view.verdict.label)}</span></td>
      <td style="max-width:300px"><small>${Helpers.escapeHtml(reasonText)}</small></td>
      <td><span class="badge" style="background:${finalStatus.color}18;color:${finalStatus.color};border:1px solid ${finalStatus.color}55;font-weight:700">${Helpers.escapeHtml(finalStatus.label)}</span></td>
      <td><small>${Helpers.escapeHtml(RankingEngine.examPlace(examRanks, student))}</small></td>
      <td>${UI.iconAction({ name: 'open', label: 'فتح الملف', onClick: `openStudentFile('${student.id}','performance')` })}</td>
    </tr>`;
  }).join('');
  const policies = TermPerformance.policies(selected);
  const frozenInfo = policies.frozen
    ? ` • <span class="badge badge-success" title="نسخة إعدادات محفوظة لهذا الترم: الحدود والأوزان والمناهج">🔒 إعدادات الترم مثبّتة</span>`
    : '';
  return `<div class="card"><div class="card-title">📈 أداء الترم</div><div class="gold-line"></div>${termPerformancePicker(selected)}
    <div class="info-msg">${Helpers.escapeHtml(period.startDate || 'بداية غير مسجلة')} إلى ${Helpers.escapeHtml(period.endDate || 'نهاية غير مسجلة')} • ${termStatusBadge(period)}${frozenInfo} • ${filtered.length} دارسًا بعد الفلاتر</div>
    <div class="filters-bar"><div class="search-box filter-item"><label>بحث</label><input type="text" value="${Helpers.escapeHtml(filters.search)}" placeholder="الاسم أو الكود أو الهاتف" id="termStandingSearch" oninput="setTableSearch('termPerformance_search', this.value, 'termStandingSearch')"></div><div class="form-group"><label>الدفعة</label><select onchange="setTermPerformanceFilter('batch',this.value)"><option value="all">كل الدفعات</option>${batches.map(item => `<option value="${Helpers.escapeHtml(item)}" ${String(item) === String(filters.batch) ? 'selected' : ''}>${Helpers.escapeHtml(item)}</option>`).join('')}</select></div><div class="form-group"><label>الحالة الأكاديمية</label><select onchange="setTermPerformanceFilter('status',this.value)"><option value="all">كل الحالات</option>${STUDENT_STATUSES.map(item => `<option value="${Helpers.escapeHtml(item)}" ${item === filters.status ? 'selected' : ''}>${Helpers.escapeHtml(item)}</option>`).join('')}</select></div></div>
    <div class="stats-grid">
      <div class="stat-card"><div class="num" style="color:#2e7d32">${counts.qualified}</div><div class="lbl">مستوفٍ للشرطين</div></div>
      <div class="stat-card"><div class="num" style="color:#f57c00">${counts.exam_only}</div><div class="lbl">مؤهل للامتحان — غير مؤهل للخدمة</div></div>
      <div class="stat-card"><div class="num" style="color:#c62828">${counts.denied}</div><div class="lbl">غير مؤهل لدخول الامتحان</div></div>
      <div class="stat-card"><div class="num" style="color:#6a1b9a">${counts.pending}</div><div class="lbl">قيد المراجعة</div></div>
    </div>
    <div class="info-msg">الموقف العام من محرك النتيجة؛ المعتمد يُعرض من لقطة اعتماده، وغير المعتمد يظهر «حالي» وبلا مركز رسمي. سبب الموقف يذكر البند المانع ورقمه، والترتيب مبدئي قبل الاعتماد. ${typeof helpLink === 'function' ? helpLink('staff-results') : ''}</div>
    <div class="table-wrap"><table><thead><tr><th>الدارس</th><th>الدفعة</th><th>نسبة نقاط الحضور</th><th>أعمال السنة</th><th>النوتة الروحية</th><th>دخول الامتحان</th><th>أهلية الخدمة</th><th>الموقف العام</th><th>سبب الموقف</th><th>الموقف النهائي</th><th>الترتيب</th><th>إجراءات</th></tr></thead><tbody>${rows || '<tr><td colspan="12">لا يوجد دارسون يطابقون الفلاتر</td></tr>'}</tbody></table></div></div>`;
}

function renderTermPerformanceOverview(students, population = students) {
  const filters = termPerformanceFilters();
  const selected = filters.termId;
  const period = TermPerformance.period(selected);
  const batches = [...new Set((students || []).map(student => student.studyBatchYear || student.batchYear || student.classGroup).filter(Boolean))];
  const filtered = termPerformanceFiltered(students);
  const statusOf = student => TermPerformance.resultStatus(student, selected);
  const approvedCount = filtered.filter(student => statusOf(student) === 'approved').length;
  const awaitingCount = filtered.filter(student => ['under_review', 'pending_approval'].includes(statusOf(student))).length;
  const notComputedCount = filtered.filter(student => statusOf(student) === 'not_created').length;
  const ranks = RankingEngine.performanceRanks(population, selected, RankingEngine.currentScope());
  const showRank = (map, student, text) => `${text}<br><small>المركز: ${RankingEngine.badge(map.get(String(student.id)))}</small>`;
  /* الموقف العام وسببه من محرك النتيجة نفسه، ويُحسب مرة واحدة لكل دارس عند الطلب. */
  const viewCache = new Map();
  const viewOf = student => {
    const key = String(student.id);
    if (!viewCache.has(key)) {
      try { viewCache.set(key, ResultEngine.resultView(student, selected, { withLive: true })); }
      catch (err) { viewCache.set(key, null); }
    }
    return viewCache.get(key);
  };
  const verdictOf = student => {
    const resolved = viewOf(student);
    const verdict = resolved ? { key: resolved.view.verdictKey || 'pending', label: resolved.view.verdictLabel || '—' } : { key: 'pending', label: '—' };
    return { ...verdict, color: verdictColor(verdict) };
  };
  const reasonsOf = student => {
    const resolved = viewOf(student);
    return resolved && Array.isArray(resolved.view.reasons) ? resolved.view.reasons : [];
  };
  const canApproveRows = typeof ResultEngine !== 'undefined' && ResultEngine.canApprove(currentUserForRows());
  const rowsUser = currentUserForRows();
  const rows = filtered.map(student => {
    const registration = TermPerformance.resultEntry(student, selected).registrationStatus || student.status || '—';
    const canonical = viewOf(student);
    const cview = canonical ? canonical.view : { sections: {}, gates: {}, reasons: [] };
    const att = cview.sections?.attendance || {};
    const finalStatus = TermPerformance.finalStatus(student, {
      resultStatus: canonical ? canonical.status : 'not_created',
      examEntry: Boolean(cview.gates?.examEntry),
      service: Boolean(cview.gates?.service)
    });
    const view = canonical && canonical.useSaved ? {
      live: false,
      presence: att.actualPercent, attendance: att.percent, late: att.late,
      spiritual: cview.sections?.spiritual?.overall, coursework: cview.sections?.yearWork?.percent,
      examEntry: Boolean(cview.gates?.examEntry), service: Boolean(cview.gates?.service),
      verdict: { label: cview.verdictLabel || '—', color: '#2e7d32' },
      reasons: Array.isArray(cview.reasons) ? cview.reasons : [],
      status: { label: cview.verdictLabel || '—', color: '#2e7d32' }
    } : {
      live: true,
      presence: att.actualPercent, attendance: att.percent, late: att.late,
      spiritual: cview.sections?.spiritual?.overall, coursework: cview.sections?.yearWork?.percent,
      examEntry: Boolean(cview.gates?.examEntry), service: Boolean(cview.gates?.service),
      verdict: verdictOf(student),
      reasons: Array.isArray(cview.reasons) ? cview.reasons : [],
      status: finalStatus
    };
    /* زر الاعتماد في الصف يظهر لما تقبله البوابة نفسها التي يقبلها الاعتماد الفردي */
    const rowApproval = canApproveRows ? termApprovalCheck(student, selected, rowsUser) : { ok: false };
    const rowSaved = TermPerformance.resultEntry(student, selected) || {};
    const rowState = typeof ResultEngine.resultStateOf === 'function' ? ResultEngine.resultStateOf(rowSaved) : (rowSaved.resultState || rowSaved.resultStatus);
    const rowIdentity = resultSodIdentity(rowsUser, rowSaved);
    const rowCanReview = canApproveRows && rowIdentity.canReview && rowSaved.resultStatus && rowSaved.resultStatus !== 'not_created' && rowSaved.resultStatus !== 'approved' && rowState === 'NOT_REVIEWED';
    const num = value => (value === null || value === undefined || Number.isNaN(Number(value))) ? '—' : `${Number(value)}%`;
    const liveTag = view.live ? ' <small title="قيم السجلات الحالية قبل الاعتماد — بلا مركز رسمي">حالي</small>' : '';
    return `<tr><td><strong>${Helpers.escapeHtml(student.name)}</strong><br><small>${Helpers.escapeHtml(student.id)}</small></td><td>${Helpers.escapeHtml(student.studyBatchYear || student.batchYear || '—')}</td><td>${Helpers.escapeHtml(registration)}</td><td>${showRank(ranks.presence, student, num(view.presence))}${liveTag}</td><td>${showRank(ranks.attendance, student, num(view.attendance))}</td><td>${view.late ?? '—'}</td><td>${showRank(ranks.spiritual, student, num(view.spiritual))}</td><td>${showRank(ranks.coursework.total, student, num(view.coursework))}</td><td>${ranks.exams.averageOf(student) === null ? '—' : `${ranks.exams.averageOf(student)}%`}<br><small>${Helpers.escapeHtml(RankingEngine.examPlace(ranks.exams, student))}</small></td><td>${view.examEntry ? '<span class="badge badge-success">امتحان ✅</span>' : '<span class="badge badge-danger">امتحان ⛔</span>'} ${view.service ? '<span class="badge badge-success">خدمة ✅</span>' : '<span class="badge badge-warning">خدمة ⛔</span>'}</td><td><span class="badge" style="background:${view.verdict.color}18;color:${view.verdict.color};border:1px solid ${view.verdict.color}55;font-weight:700">${Helpers.escapeHtml(view.verdict.label)}</span></td><td style="max-width:300px"><small>${Helpers.escapeHtml(view.reasons.length ? view.reasons.join(' • ') : 'مستوفٍ للشروط — لا مانع')}</small></td><td><span class="badge" style="background:${view.status.color}18;color:${view.status.color};border:1px solid ${view.status.color}55;font-weight:700">${Helpers.escapeHtml(view.status.label)}</span></td><td><div class="table-actions">${rowApproval.ok && rowApproval.finalStage ? UI.iconAction({ name: 'approve', label: 'اعتماد نتيجة الدارس', tone: 'ok', onClick: `approveStudentTermResult('${Helpers.escapeHtml(String(student.id))}',${Helpers.escapeHtml(JSON.stringify(String(selected)))})` }) : ''}${rowCanReview ? UI.iconAction({ name: 'review', label: 'مراجعة', tone: 'info', onClick: `reviewStudentTermResult('${Helpers.escapeHtml(String(student.id))}',${Helpers.escapeHtml(JSON.stringify(String(selected)))})` }) : ''}${UI.iconAction({ name: 'open', label: 'فتح الملف', onClick: `openStudentFile('${student.id}','performance')` })}${UI.iconAction({ name: 'print', label: 'طباعة السجل الأكاديمي', onClick: `printStudentAcademicFile('${student.id}')` })}</div></td></tr>`;
  }).join('');
  const currentUser = (typeof State !== 'undefined' && State.currentUser) ? State.currentUser : null;
  const canBulkCompute = typeof ResultEngine !== 'undefined' && ResultEngine.canCompute(currentUser);
  const canBulkApprove = typeof ResultEngine !== 'undefined' && ResultEngine.canApprove(currentUser);
  const staleCount = canBulkApprove
    ? filtered.filter(student => ['under_review', 'pending_approval'].includes(statusOf(student)) && ResultEngine.staleness(student, selected).stale).length
    : 0;
  const policies = TermPerformance.policies(selected);
  const frozenInfo = policies.frozen
    ? ` • <span class="badge badge-success" title="نسخة إعدادات محفوظة لهذا الترم: الحدود والأوزان والمناهج">🔒 إعدادات الترم مثبّتة${policies.capturedAt ? ` — ${Helpers.escapeHtml(Helpers.formatDateTime(policies.capturedAt) || '')}` : ''}</span>`
    : '';
  /* اعتماد النتائج: كل رقم هنا من نفس تقييم الدارس الذي يقرأه الجدول تحته،
     والحالة الواحدة تحمل اسمًا واحدًا في البطاقة وفي صف الدفعة. */
  const blocked = filtered.filter(student => verdictOf(student).key === 'denied');
  /* الأرقام الأربعة لا تتداخل ولا تزيد على العدد الكلي: المانع يُستبعد من «جاهز»،
     والمعتمد والمحتسب يُعدّان مرة واحدة، وما بقي بحالة أخرى يُسمّى صراحةً. */
  const approvedTotal = filtered.filter(student => statusOf(student) === 'approved').length;
  const readyCount = Math.max(0, awaitingCount - blocked.length);
  const accounted = readyCount + blocked.length + approvedTotal + notComputedCount;
  const otherCount = Math.max(0, filtered.length - accounted);
  const breakdown = [
    `${readyCount} جاهز للاعتماد`,
    blocked.length ? `${blocked.length} يوقف الاعتماد` : '',
    `${approvedTotal} معتمد`,
    `${notComputedCount} لم تُحتسب`,
    otherCount ? `${otherCount} بحالة أخرى` : ''
  ].filter(Boolean).join(' · ');
  const classKeys = [...new Set(filtered.map(student => Helpers.studyBatch(student) || 'غير محدد'))];
  /* الدفعة هي التجميع، والكتاب على السطر: ترم واحد يسير بكتابين معًا. */
  const booksOf = list => [...new Set(list.map(student => String(student.studyBook || student.class || ''))
    .filter(value => value && value !== 'غير محدد'))];
  const classRows = typeof UI !== 'undefined' ? classKeys.map(key => {
    const list = filtered.filter(student => (Helpers.studyBatch(student) || 'غير محدد') === key);
    const blockedInClass = list.filter(student => verdictOf(student).key === 'denied').length;
    const ready = Math.max(0, list.filter(student => ['under_review', 'pending_approval'].includes(statusOf(student))).length - blockedInClass);
    const approvedInClass = list.filter(student => statusOf(student) === 'approved').length;
    /* اللون يتبع الحالة لا العكس: المحسوم أخضر، والمانع أحمر، والجاهز للاعتماد أصفر،
       وما لم تُحتسب نتيجته بعد يبقى محايدًا — لا يُعطى لون «جاهز» ولا لون «ممنوع». */
    const allApproved = list.length > 0 && approvedInClass === list.length;
    const tone = allApproved ? 'ok' : (blockedInClass ? 'bad' : (ready ? 'warn' : ''));
    const label = allApproved ? 'معتمد' : (blockedInClass ? `${blockedInClass} يوقف الاعتماد` : (ready ? 'جاهز' : 'لم تُحتسب'));
    return {
      cells: [
        `<div class="nm">${Helpers.escapeHtml(key)}</div><div class="sm">${Helpers.escapeHtml(booksOf(list).length ? booksOf(list).join(' · ') : 'الكتاب غير محدد')}</div>`,
        Helpers.escapeHtml(String(list.length)),
        Helpers.escapeHtml(String(ready)),
        Helpers.escapeHtml(String(blockedInClass)),
        Helpers.escapeHtml(String(approvedInClass)),
        UI.chip({ label, tone }),
        UI.button({ label: 'اعرض النتائج', onClick: `setTermPerformanceFilter('batch','${Helpers.escapeHtml(key)}')` })
      ]
    };
  }) : [];
  const approvalTop = typeof UI !== 'undefined' ? `
    ${UI.stats([
      { value: filtered.length, label: 'دارسًا في الترم' },
      { value: readyCount, label: 'جاهز للاعتماد' },
      { value: blocked.length, label: 'حالة تحتاج قرارًا' }
    ], 'style="grid-template-columns:repeat(3,1fr);align-items:stretch"')}
    <div class="card">
      ${UI.cardHead({
        title: 'النتائج حسب الدفعة',
        note: `${filtered.length} دارسًا في الترم — ${breakdown}. كل رقم من محرك النتيجة نفسه الذي يطبع الشهادة.`
      })}
      <div class="gold-line"></div>
      ${UI.dataTable({
        columns: [
          { label: 'الدفعة', width: '300px' },
          { label: 'الدارسون', width: '110px' },
          { label: 'جاهز', width: '100px' },
          { label: 'حالات', width: '100px' },
          { label: 'معتمد', width: '100px' },
          { label: 'الحالة', width: '170px' },
          { label: '', width: '140px' }
        ],
        rows: classRows,
        empty: AppShell.renderEmptyState({ icon: '📊', title: 'لا يوجد دارسون', message: 'لا يوجد دارسون يطابقون الفلاتر.' })
      })}
    </div>
    ${blocked.length ? `<div class="card">
      ${UI.cardHead({
        title: 'ما يوقف الاعتماد',
        note: `${Helpers.caseCount(blocked.length)} من الموقف العام لمحرك النتيجة — القرار فيها من ملف الدارس أو من مركز الاعتمادات.`
      })}
      <div class="gold-line"></div>
      <div class="lines">${blocked.slice(0, 6).map(student => `<div class="line"><div><span>${Helpers.escapeHtml(student.name || student.id)}</span><div class="footnote">${Helpers.escapeHtml(reasonsOf(student).join(' • ') || 'موقف مانع بلا سبب مسجَّل')}</div></div><b>${Helpers.escapeHtml(String(student.id || ''))}</b></div>`).join('')}</div>
      ${blocked.length > 6 ? `<div class="footnote">و${Helpers.escapeHtml(String(blocked.length - 6))} غيرهم في الجدول تحته.</div>` : ''}
    </div>` : ''}` : '';

  return `${approvalTop}<div class="card"><div class="card-title">📊 قياس الأداء العام</div><div class="gold-line"></div>${termPerformancePicker(selected)}
    <div class="info-msg">${Helpers.escapeHtml(period.startDate || 'بداية غير مسجلة')} إلى ${Helpers.escapeHtml(period.endDate || 'نهاية غير مسجلة')} • ${termStatusBadge(period)}${frozenInfo}. ${helpLink('staff-performance')}</div>
    <div class="filters-bar"><div class="search-box filter-item"><label>بحث</label><input type="text" value="${Helpers.escapeHtml(filters.search)}" placeholder="الاسم أو الكود أو الهاتف" id="termPerfSearch" oninput="setTableSearch('termPerformance_search', this.value, 'termPerfSearch')"></div><div class="form-group"><label>الدفعة</label><select onchange="setTermPerformanceFilter('batch',this.value)"><option value="all">كل الدفعات</option>${batches.map(item => `<option value="${Helpers.escapeHtml(item)}" ${String(item) === String(filters.batch) ? 'selected' : ''}>${Helpers.escapeHtml(item)}</option>`).join('')}</select></div><div class="form-group"><label>الحالة الأكاديمية</label><select onchange="setTermPerformanceFilter('status',this.value)"><option value="all">كل الحالات</option>${STUDENT_STATUSES.map(item => `<option value="${Helpers.escapeHtml(item)}" ${item === filters.status ? 'selected' : ''}>${Helpers.escapeHtml(item)}</option>`).join('')}</select></div></div>
    <div class="stats-grid">
      <div class="stat-card"><div class="num">${filtered.length}</div><div class="lbl">المعروضون الآن</div></div>
      <div class="stat-card"><div class="num">${notComputedCount}</div><div class="lbl">لم تُحتسب</div></div>
      <div class="stat-card"><div class="num">${awaitingCount}</div><div class="lbl">محتسبة بانتظار الاعتماد</div></div>
      <div class="stat-card"><div class="num">${approvedCount}</div><div class="lbl">معتمدة</div></div>
      ${staleCount ? `<div class="stat-card"><div class="num" style="color:#e65100">${staleCount}</div><div class="lbl">تحتاج إعادة احتساب</div></div>` : ''}
    </div>
    <div class="filters-bar">
      ${RankingEngine.scopeSwitcher()}
      ${(currentUser?.type === 'admin' || Helpers.canPrintReports(currentUser?.data)) ? '<button class="btn btn-outline btn-sm" onclick="exportTermRankingReports()">📊 تصدير كشوف الترم</button>' : ''}
      ${canBulkCompute ? '<button class="btn btn-outline btn-sm" onclick="bulkComputeTermResults()" title="يحسب النتيجة ويكتبها بحالة تحت المراجعة — لا يعتمدها">🧮 احتساب النتائج</button>' : ''}
      ${RankingEngine.canPublish(currentUser) ? `<button class="btn btn-outline btn-sm" onclick="publishApprovedExamRanks(${Helpers.escapeHtml(JSON.stringify(selected))})">نشر المراكز المعتمدة | تجريبي</button>` : ''}
      ${RankingEngine.canPublish(currentUser) ? `<button class="btn btn-outline btn-sm" onclick="checkRankPublication(${Helpers.escapeHtml(JSON.stringify(selected))})">حالة نشر المراكز</button>` : ''}
      <button class="btn btn-outline btn-sm" onclick="bulkPrintResultStatements()" title="سجل أكاديمي كامل لكل دارس، كل ترماته في صفحته">🖨️ طباعة السجل الأكاديمي</button>
    </div>
    ${RankingEngine.canPublish(currentUser) ? `<div class="info-msg"><strong>لقطة المراكز المنشورة:</strong> <span id="rankPublicationStatus">اضغط «حالة نشر المراكز» لعرض آخر نشر.</span></div>` : ''}
    <div class="info-msg">غير المعتمد يظهر «حالي» وبلا مركز رسمي؛ المعتمد يُعرض من لقطة اعتماده. ${typeof helpLink === 'function' ? helpLink('staff-results') : ''}</div>
    <div class="table-wrap"><table><thead><tr><th>الدارس</th><th>الدفعة الأصلية</th><th>القيد</th><th>الحضور الفعلي</th><th>نسبة نقاط الحضور</th><th>تأخير</th><th>النوتة الروحية</th><th>أعمال السنة</th><th>متوسط الامتحانات</th><th>دخول الامتحان / الخدمة</th><th>الموقف العام</th><th>سبب الموقف</th><th>الموقف النهائي</th><th>إجراءات</th></tr></thead><tbody>${rows || '<tr><td colspan="14">لا يوجد دارسون يطابقون الفلاتر</td></tr>'}</tbody></table></div></div>`;
}

/* ============================================================
   إجراءات جماعية — تعمل على المعروضين بعد الفلاتر
   ============================================================ */
async function bulkComputeTermResults() {
  const user = State.currentUser;
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canCompute(user)) {
    return showToast('⚠️ لا تملك صلاحية احتساب النتيجة', 'error');
  }
  const termId = termPerformanceFilters().termId;
  const shown = termPerformanceFiltered(AppData.students || []);
  if (!shown.length) return showToast('لا يوجد دارسون مطابقون للفلاتر', 'warning');
  const targets = shown.filter(student => TermPerformance.resultStatus(student, termId) !== 'approved');
  const skipped = shown.length - targets.length;
  if (!targets.length) return showToast('كل النتائج المعروضة معتمدة بالفعل', 'warning');
  const message = `احتساب نتيجة ${targets.length} دارس للترم المختار؟\nتُكتب النتيجة في ملف كل دارس بحالة «تحت المراجعة»، ولا تظهر للدارس قبل الاعتماد.${skipped ? `\n${skipped} دارس نتيجته معتمدة سيُتخطى حتى لا تُستبدل.` : ''}`;
  if (!confirm(message)) return;
  let done = 0;
  let failed = 0;
  try {
    for (const student of targets) {
      showLoading(`جارٍ الاحتساب... ${done + failed + 1} من ${targets.length}`);
      try {
        await ResultEngine.apply(student, termId, { status: 'under_review', actor: user.data });
        done++;
      } catch (error) {
        console.error(error);
        failed++;
      }
    }
    showToast(failed ? `⚠️ حُسبت ${done} وفشلت ${failed} — راجع السجلات` : `✅ حُسبت ${done} نتيجة بحالة تحت المراجعة`, failed ? 'warning' : 'success');
    renderApp();
  } finally {
    hideLoading();
  }
}

function currentUserForRows() {
  return (typeof State !== 'undefined' && State.currentUser) ? State.currentUser : null;
}

/* بوابة الاعتماد: الفردي والجماعي والصفحة كلهم يقرأون منها. أي شرط يمنع الاعتماد
   الفردي يمنع الجماعي، ولا يُعتمد دارس لم تُقبل حالته هنا. */
function termApprovalCheck(student, termId, user) {
  if (typeof ResultEngine === 'undefined') return { ok: false, reason: 'محرك النتيجة غير متاح' };
  const current = user || currentUserForRows();
  const state = ResultEngine.staleness(student, termId);
  if (!state.hasRecord) return { ok: false, reason: 'لا توجد نتيجة محتسبة' };
  if (state.saved.resultStatus === 'approved') return { ok: false, reason: 'معتمدة بالفعل' };
  const finalStage = typeof ResultEngine.isFinalApprover === 'function' && ResultEngine.isFinalApprover(current?.data || current, state.saved);
  const resultState = typeof ResultEngine.resultStateOf === 'function'
    ? ResultEngine.resultStateOf(state.saved)
    : ({ under_review: 'NOT_REVIEWED', pending_approval: 'PENDING_APPROVAL', approved: 'APPROVED', correction_requested: 'RETURNED', rejected: 'REJECTED' }[state.saved.resultStatus] || 'NOT_REVIEWED');
  const identity = resultSodIdentity(current, state.saved);
  if (!identity.preparedId && resultState !== 'NOT_REVIEWED') {
    return { ok: false, reason: 'SOD_VIOLATION: لا اعتماد بلا هوية محضّر مسجلة — أعد احتساب النتيجة' };
  }
  if (resultState === 'NOT_REVIEWED' && finalStage) {
    return { ok: false, reason: 'NOT_REVIEWED: النتيجة غير مراجعة — الاعتماد النهائي يتطلب مراجعة مستقلة أولًا' };
  }
  if (resultState === 'PENDING_APPROVAL' && !finalStage) return { ok: false, reason: 'رُفعت للاعتماد وتنتظر المعتمد النهائي' };
  if (!finalStage && !identity.canReview) {
    return { ok: false, reason: 'SOD_VIOLATION: المحضّر لا يراجع النتيجة نفسها — يلزم مراجع مستقل' };
  }
  if (finalStage && resultState === 'PENDING_APPROVAL') {
    if (!identity.preparedId || !identity.reviewedId) {
      return { ok: false, reason: 'SOD_VIOLATION: الاعتماد النهائي يلزمه محضّر ومراجع مستقل مسجلان' };
    }
    if (identity.preparedId === identity.reviewedId) {
      return { ok: false, reason: 'SOD_VIOLATION: المراجع والمحضّر شخص واحد' };
    }
    if (!identity.canFinal) {
      return { ok: false, reason: 'SOD_VIOLATION: المعتمد النهائي يجب أن يختلف عن المحضّر والمراجع' };
    }
  }
  if (state.stale) return { ok: false, reason: 'السجلات تغيّرت بعد الاحتساب — أعد الاحتساب' };
  const pending = state.saved?.sections?.spiritual?.pendingMonths || state.live?.sections?.spiritual?.pendingMonths || [];
  if (state.live?.verdict?.key === 'pending' || state.saved?.verdictKey === 'pending') {
    return { ok: false, reason: `النوتة الروحية: ${pending.length} شهر بلا تسجيل` };
  }
  if (!['NOT_REVIEWED', 'PENDING_APPROVAL'].includes(resultState)) {
    return { ok: false, reason: `حالة النتيجة (${state.saved.resultState || state.saved.resultStatus || 'غير معروفة'}) لا تُعتمد` };
  }
  const subjects = Array.isArray(state.saved.sections?.exams?.subjects) && state.saved.sections.exams.subjects.length
    ? state.saved.sections.exams.subjects
    : (Array.isArray(state.saved.subjects) ? state.saved.subjects : []);
  const carried = subjects
    .filter(row => (row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'))) === 'failed')
    .map(row => String(row.subject));
  return { ok: true, state, finalStage, resultState, carried };
}

/* الاعتماد الجماعي: نفس بوابة الفردي. من ترفضه البوابة يُتخطى ويُسمّى بسببه،
   ولا يوقف الدفعة، ولا يُعتمد صامتًا. */
function bulkApproveTermResults() {
  const user = currentUserForRows();
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canApprove(user)) {
    return showToast('⚠️ اعتماد النتيجة مقصور على من يملك صلاحية الاعتماد', 'error');
  }
  const termId = termPerformanceFilters().termId;
  const shown = termPerformanceFiltered(AppData.students || []);
  if (!shown.length) return showToast('لا يوجد دارسون مطابقون للفلاتر', 'warning');
  const ready = [];
  const skipped = [];
  shown.forEach(student => {
    const check = termApprovalCheck(student, termId, user);
    if (check.ok) ready.push({ student, check });
    else skipped.push({ name: String(student.name || student.id), reason: check.reason });
  });
  if (!ready.length) {
    const reasons = [...new Set(skipped.map(item => item.reason))];
    return showModal(`
      <h3 style="margin-top:0">لا أحد جاهز للاعتماد</h3>
      <div class="gold-line"></div>
      <div class="info-msg">${Helpers.escapeHtml(String(shown.length))} دارسًا في العرض، وكلهم خارج شرط الاعتماد:</div>
      <div class="lines">${reasons.map(reason => `<div class="line"><div><span>${Helpers.escapeHtml(reason)}</span><div class="footnote">${Helpers.escapeHtml(skipped.filter(item => item.reason === reason).map(item => item.name).slice(0, 8).join('، '))}</div></div><b>${Helpers.escapeHtml(String(skipped.filter(item => item.reason === reason).length))}</b></div>`).join('')}</div>
      <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
    `, 'modal-lg');
  }
  State.bulkApprovalPlan = {
    termId,
    ready: ready.map(item => ({ id: String(item.student.id), name: String(item.student.name || item.student.id), carried: item.check.carried })),
    skipped
  };
  const reasonGroups = [...new Set(skipped.map(item => item.reason))].map(reason => ({
    reason,
    names: skipped.filter(item => item.reason === reason).map(item => item.name)
  }));
  showModal(`
    <h3 style="margin-top:0">✅ اعتماد نتائج ${Helpers.escapeHtml(String(ready.length))} دارسًا</h3>
    <div class="gold-line"></div>
    <div class="info-msg">يُعتمد الاحتساب المحفوظ كما هو، بدون إعادة حساب. كل دارس يأخذ سجل التغيير والسجل نفسه الذي يأخذه في الاعتماد الفردي: من اعتمد ومتى.</div>
    ${skipped.length ? `<div class="warn-msg">${Helpers.escapeHtml(String(skipped.length))} دارسًا لن يُعتمدوا، ولا يوقفون الباقي:</div>
      <div class="lines">${reasonGroups.map(group => `<div class="line"><div><span>${Helpers.escapeHtml(group.reason)}</span><div class="footnote">${Helpers.escapeHtml(group.names.slice(0, 8).join('، '))}${group.names.length > 8 ? ` وآخرون (${group.names.length})` : ''}</div></div><b>${Helpers.escapeHtml(String(group.names.length))}</b></div>`).join('')}</div>` : '<div class="info-msg">لا دارس متخطى — كل المعروضين جاهزون.</div>'}
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-gold" onclick="confirmBulkApproveTermResults()">✅ اعتماد ${Helpers.escapeHtml(String(ready.length))} نتيجة</button>
    </div>
  `, 'modal-lg');
}

async function confirmBulkApproveTermResults() {
  const plan = State.bulkApprovalPlan;
  const user = currentUserForRows();
  if (!plan || !plan.ready.length) return showToast('لا توجد خطة اعتماد', 'error');
  if (typeof ResultEngine === 'undefined' || !ResultEngine.canApprove(user)) {
    return showToast('⚠️ اعتماد النتيجة مقصور على من يملك صلاحية الاعتماد', 'error');
  }
  closeModal();
  const approved = [];
  const failed = [];
  const skipped = (plan.skipped || []).slice();
  try {
    for (let i = 0; i < plan.ready.length; i++) {
      const item = plan.ready[i];
      showLoading(`جارٍ الاعتماد... ${i + 1} من ${plan.ready.length}`);
      const student = (AppData.students || []).find(row => String(row.id) === String(item.id));
      if (!student) { skipped.push({ name: item.name, reason: 'لم يُعثر على ملف الدارس' }); continue; }
      /* الحالة تُفحص مرة أخرى قبل كل كتابة: الدفعة تطول، وقد يتغيّر سجل بينهما */
      const check = termApprovalCheck(student, plan.termId, user);
      if (!check.ok) { skipped.push({ name: item.name, reason: check.reason }); continue; }
      try {
        await ResultEngine.markApproved(student, plan.termId, user.data, { carriedSubjects: check.carried || [] });
        approved.push(item.name);
      } catch (error) {
        console.error(error);
        failed.push({ name: item.name, reason: error?.message || 'تعذر الاعتماد' });
      }
    }
    const reasonGroups = [...new Set(skipped.map(item => item.reason))].map(reason => ({
      reason, names: skipped.filter(item => item.reason === reason).map(item => item.name)
    }));
    showModal(`
      <h3 style="margin-top:0">${failed.length ? '⚠️' : '✅'} نتيجة الاعتماد الجماعي</h3>
      <div class="gold-line"></div>
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${approved.length}</div><div class="lbl">اعتُمدت</div></div>
        <div class="stat-card"><div class="num">${skipped.length}</div><div class="lbl">تُخطّي</div></div>
        <div class="stat-card"><div class="num">${failed.length}</div><div class="lbl">فشل</div></div>
      </div>
      ${reasonGroups.length ? `<div class="section-header">من لم يُعتمد ولماذا</div>
        <div class="lines">${reasonGroups.map(group => `<div class="line"><div><span>${Helpers.escapeHtml(group.reason)}</span><div class="footnote">${Helpers.escapeHtml(group.names.slice(0, 10).join('، '))}${group.names.length > 10 ? ` وآخرون (${group.names.length})` : ''}</div></div><b>${Helpers.escapeHtml(String(group.names.length))}</b></div>`).join('')}</div>` : ''}
      ${failed.length ? `<div class="section-header">أخطاء الكتابة</div>
        <div class="lines">${failed.map(item => `<div class="line"><div><span>${Helpers.escapeHtml(item.name)}</span><div class="footnote">${Helpers.escapeHtml(item.reason)}</div></div></div>`).join('')}</div>` : ''}
      <div class="modal-actions"><button class="btn btn-primary" onclick="closeModal()">إغلاق</button></div>
    `, 'modal-lg');
    State.bulkApprovalPlan = null;
    renderApp();
  } finally { hideLoading(); }
}

function bulkPrintResultStatements() {
  const termId = termPerformanceFilters().termId;
  const shown = termPerformanceFiltered(AppData.students || []);
  if (!shown.length) return showToast('لا يوجد دارسون مطابقون للفلاتر', 'warning');
  if (typeof printStudentsAcademicFiles !== 'function') return showToast('دالة الطباعة غير متاحة', 'error');
  const approvedCount = shown.filter(student => TermPerformance.resultStatus(student, termId) === 'approved').length;
  const message = `طباعة السجل الأكاديمي الكامل لـ ${shown.length} دارس في نافذة واحدة؟\nكل دارس في صفحة، وفيها كل ترماته — بما فيها الترمات التي لم يجتزها.\n${approvedCount} منهم عندهم ترم معتمد، والباقي تُطبع نتيجته الحالية دون اعتماد.`;
  if (!confirm(message)) return;
  printStudentsAcademicFiles(shown);
}
