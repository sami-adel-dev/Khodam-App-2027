/* ============================================================
   إعدادات الترم: نسخة لكل دفعة وكتاب، على مسار الاعتماد نفسه.
   الإصدار يُنشأ مسودة بتأثير مستقبلي (effectiveFrom)، ولا يُطبَّق قبل اعتماد
   الأب الكاهن. بعد الاعتماد لا يُعدَّل الإصدار أبداً: التغيير إصدار جديد.
   الافتراضي أن الترم مقفل بعد بدايته؛ ومفتاح settings.termSettingsMidTermChange
   يفتح إصداراً جديداً أثناء الترم دون تغيير شكل البيانات.
   النتيجة المحسوبة تحمل الإصدار الذي حُسبت به، فلا تُعاد عند وصول إصدار أحدث.
   ============================================================ */
const TermSettings = (() => {
  const STATUS_LABELS = {
    draft: 'مسودة — لا تُطبَّق',
    change_pending: 'نافذة — وتعديل بانتظار الاعتماد',
    approved: 'معتمدة ونافذة',
    scheduled: 'معتمدة — تبدأ لاحقاً',
    locked: 'مقفلة',
    missing: 'لم تُسجَّل'
  };

  function toMillis(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value?.toMillis === 'function') return value.toMillis();
    if (value instanceof Date) return value.getTime();
    const parsed = Date.parse(String(value).length <= 10 ? `${value}T00:00:00` : value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function catalog() {
    return (typeof AppData !== 'undefined' && Array.isArray(AppData.settings?.termCatalog))
      ? AppData.settings.termCatalog.filter(item => item && item.id)
      : [];
  }

  function all() {
    return (typeof AppData !== 'undefined' && Array.isArray(AppData.termSettings)) ? AppData.termSettings : [];
  }

  function versionsFor(termId) {
    return all()
      .filter(item => String(item.termId || item.id) === String(termId))
      .sort((a, b) => Number(a.version || 0) - Number(b.version || 0));
  }

  function nextVersion(termId) {
    const list = versionsFor(termId);
    return list.length ? Number(list[list.length - 1].version || 0) + 1 : 1;
  }

  /* الإصدار النافذ الآن: آخر إصدار معتمد بدأ تأثيره */
  function currentVersion(termId, at = Date.now()) {
    return versionsFor(termId)
      .filter(item => item.status === 'approved' && toMillis(item.effectiveFrom) !== null && toMillis(item.effectiveFrom) <= at)
      .sort((a, b) => toMillis(b.effectiveFrom) - toMillis(a.effectiveFrom) || Number(b.version) - Number(a.version))[0] || null;
  }

  function draftVersion(termId) {
    return versionsFor(termId).filter(item => item.status === 'draft').pop() || null;
  }

  /* هل الترم بدأ؟ القفل الافتراضي يمنع أي إصدار جديد بعد البداية إلا إذا فُتح المفتاح */
  function termStarted(term) {
    const start = toMillis(term?.startDateTs ?? term?.startDate);
    return start !== null && Date.now() >= start;
  }

  /* القفل يعني: لا تعديل مباشر. المسار الوحيد بعد بداية الترم طلب اعتماد */
  function isLocked(termId) {
    const approved = versionsFor(termId).filter(item => item.status === 'approved');
    /* القفل يحكمه الإصدار المعتمد وحده: صف الدليل قد يحمل تاريخًا قديمًا،
       فيُقفل ترم لم يبدأ ويُرفض أول حفظ له بلا سبب. وترم بلا إصدار معتمد لم يبدأ. */
    if (!approved.length) return false;
    return approved.some(item => termStarted(item));
  }

  function statusOf(termId) {
    const current = currentVersion(termId);
    const draft = draftVersion(termId);
    /* ترم نافذ عليه إصدار معتمد، ومعه تعديل ينتظر الاعتماد: الحالة تقول الاثنين */
    if (current && draft) return 'change_pending';
    if (draft) return 'draft';
    if (current) return 'approved';
    if (versionsFor(termId).some(item => item.status === 'approved')) return 'scheduled';
    return isLocked(termId) ? 'locked' : 'missing';
  }

  function canEdit(actor) {
    const data = actor?.data || actor || {};
    if (!actor || actor.type === 'student' || typeof Helpers === 'undefined') return false;
    return Helpers.isFatherPriest(data) || Helpers.isServiceManager(data);
  }

  /* الأب الكاهن ينشئ ويعتمد بنفسه: الاستثناء له وحده، والأمين والمساعد يحتاجان اعتمادًا خارجيًا */
  function isFatherPriestActor(actor) {
    const data = actor?.data || actor || {};
    return typeof Helpers !== 'undefined' && Helpers.isFatherPriest(data);
  }

  function canApprove(actor) {
    const data = actor?.data || actor || {};
    if (!actor || actor.type === 'student') return false;
    return typeof Helpers !== 'undefined' && Helpers.isFatherPriest(data);
  }

  /* يوم الخدمة: يُختار لكل ترم، والسبت هو الافتراضي */
  const SERVICE_DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
  const SERVICE_DAY_INDEX = { 'الأحد': 0, 'الاثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3, 'الخميس': 4, 'الجمعة': 5, 'السبت': 6 };
  /* المحاضرات في الأسبوع: إعداد لكل ترم، والافتراضي درسان كما اتُّفق. */
  const LECTURES_PER_WEEK_DEFAULT = 2;
  const MAX_LECTURES_PER_WEEK = 7;

  /* التواريخ تُقرأ بتوقيت UTC حتى لا يغيّر التوقيت الصيفي عدد الأيام أو يخطئ يوماً */
  function parseDay(value) {
    const text = String(value || '').slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (!match) return null;
    const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isFinite(ms) ? new Date(ms) : null;
  }

  /* أيام الخدمة داخل النطاق: تواريخ ISO. هذه هي الوحدة التي تُبنى عليها الأسابيع،
     فلا يُحتسب أسبوع لم تنعقد فيه محاضرة. */
  function serviceDaysBetween(startDate, endDate, serviceDay = 'السبت') {
    const start = parseDay(startDate);
    const end = parseDay(endDate);
    const target = SERVICE_DAY_INDEX[serviceDay];
    if (!start || !end || end < start || target === undefined) return [];
    const days = [];
    const cursor = new Date(start.getTime());
    while (cursor <= end) {
      if (cursor.getUTCDay() === target) days.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return days;
  }

  /* الأسابيع المستثناة (إجازة أو تعطيل): تواريخ أيام خدمة لا تُحتسب أسبوعًا. */
  function excludedDates(excludedWeeks) {
    return new Set((Array.isArray(excludedWeeks) ? excludedWeeks : [])
      .map(value => String(value || '').slice(0, 10))
      .filter(value => /^\d{4}-\d{2}-\d{2}$/.test(value)));
  }

  /* عدد أسابيع الترم = عدد مرات حلول يوم الخدمة بين البداية والنهاية شاملة،
     ناقص الأسابيع المستثناة. لا قسمة على سبعة: بداية في وسط الأسبوع لا تُنتج كسراً. */
  function weeksBetween(startDate, endDate, serviceDay = 'السبت', excludedWeeks = []) {
    const skip = excludedDates(excludedWeeks);
    return serviceDaysBetween(startDate, endDate, serviceDay).filter(day => !skip.has(day)).length;
  }

  /* الأسبوع الحالي = عدد أيام الخدمة التي حلّت فعلًا، بعد استثناء الإجازات.
     مرور سبعة أيام ليس محاضرة: اليوم الذي لم يأتِ لا يُحتسب، والمستثنى كذلك.
     فلا يُقرأ الأسبوع من حقل مخزّن ولا من قسمة الأيام على سبعة. */
  function currentWeekFor(term, now = Date.now()) {
    const start = parseDay(term?.startDate);
    if (!start) return 0;
    if (now < start.getTime()) return 0;
    const today = new Date(now).toISOString().slice(0, 10);
    const endText = String(term?.endDate || '').slice(0, 10);
    const upto = endText && endText < today ? endText : today;
    const skip = excludedDates(term?.excludedWeeks);
    const held = serviceDaysBetween(term?.startDate, upto, term?.serviceDay || 'السبت').filter(day => !skip.has(day)).length;
    const total = weeksBetween(term?.startDate, term?.endDate, term?.serviceDay || 'السبت', term?.excludedWeeks);
    return total > 0 ? Math.min(held, total) : held;
  }

  /* حالة الأسبوع: قبل البداية «لم يبدأ»، وبعد النهاية «انتهى»، وبينهما رقم الأسبوع.
     الترم الذي لم يبدأ لا يُقال عنه «الأسبوع ٢٢» لأن ٢٢ هو إجمالي الأسابيع لا موضعه. */
  function weekStateFor(term, now = Date.now()) {
    const start = parseDay(term?.startDate);
    const end = parseDay(term?.endDate);
    const total = weeksBetween(term?.startDate, term?.endDate, term?.serviceDay || 'السبت', term?.excludedWeeks);
    if (!start) return { week: 0, total, label: 'لا تاريخ بداية' };
    if (now < start.getTime()) return { week: 0, total, label: 'لم يبدأ' };
    if (end && now > end.getTime() + 86399999) return { week: total, total, label: 'انتهى' };
    const week = currentWeekFor(term, now);
    return { week, total, label: week > 0 ? `الأسبوع ${week}` : 'لم يبدأ' };
  }

  /* مفاتيح المواد النشطة في المكتبة: أساس منهج الترم حين لا يكون له منهج مسجّل. */
  function subjectKeys() {
    const list = (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects)) ? AppData.subjects : [];
    return list.filter(subject => subject && subject.retired !== true)
      .map(subject => String(subject.value || subject.id || subject.label || '')).filter(Boolean);
  }

  /* منهج الترم: المواد المختارة لهذا الترم وحده. غياب المنهج يعني كل المواد النشطة،
     فترم قديم بلا منهج مسجَّل يُقرأ كما كان (توافق خلفي بلا ترحيل).
     استبعاد مادة من ترم لا يمسّ مكتبة المواد ولا ترمًا آخر. */
  /* مصفوفة المادة × الكتاب للترم: { مفتاح المادة: { اسم الكتاب: true/false } }.
     الغائب يعني «نشطة»، فترم بلا مصفوفة يبقى على السلوك القديم. */
  function curriculumMatrixOf(termId) {
    let version = null;
    try {
      version = versionsFor(termId)
        .filter(item => item && item.status === 'approved')
        .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
    } catch (_) { version = null; }
    const raw = version && version.curriculumMatrix;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    Object.entries(raw).forEach(([key, row]) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return;
      const cells = {};
      Object.entries(row).forEach(([book, value]) => { if (typeof value === 'boolean') cells[String(book)] = value; });
      if (Object.keys(cells).length) out[String(key)] = cells;
    });
    return out;
  }

  /* الاختيار المسجَّل لمنهج الترم: مصفوفة المفاتيح، أو null لو الترم بلا منهج مسجَّل.
     الفرق مهم: «بلا منهج» يعني كل المواد النشطة، و«منهج فيه مادة واحدة» يعني مادة واحدة. */
  function curriculumSelection(termId) {
    let version = null;
    try {
      version = versionsFor(termId)
        .filter(item => item && item.status === 'approved')
        .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
    } catch (_) { version = null; }
    return version && Array.isArray(version.curriculum) ? version.curriculum.map(String) : null;
  }

  function curriculumOf(termId) {
    /* أحدث إصدار معتمد، لا «الساري»: منهج ترم قادم يُعتمد قبل بدايته ويجب أن يُقرأ
       من الآن، وإلا ظهرت الشاشة بمكتبة المواد كاملة حتى لحظة بدء الترم. */
    let version = null;
    try {
      version = versionsFor(termId)
        .filter(item => item && item.status === 'approved')
        .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
    } catch (_) { version = null; }
    const chosen = curriculumSelection(termId);
    if (chosen) return chosen;
    return subjectKeys();
  }

  /* المحاضرات في الأسبوع: إعداد لكل ترم، وافتراضيه درسان كما اتُّفق مع سامي. */
  function lecturesPerWeekOf(values = {}) {
    const raw = Number(values?.lecturesPerWeek);
    if (!Number.isFinite(raw) || raw <= 0) return LECTURES_PER_WEEK_DEFAULT;
    return Math.min(MAX_LECTURES_PER_WEEK, Math.max(1, Math.round(raw)));
  }

  /* المحاضرات = الأسابيع × محاضرات الأسبوع. العدد مشتق، لكن معدّله إعداد لا ثابت. */
  function lecturesFor(weeks, perWeek = LECTURES_PER_WEEK_DEFAULT) {
    const count = Number.isFinite(Number(perWeek)) && Number(perWeek) > 0 ? Number(perWeek) : LECTURES_PER_WEEK_DEFAULT;
    return Math.max(0, Number(weeks) || 0) * count;
  }

  /* الحضور والغياب وجهان لرقم واحد: مجموعهما مئة دائماً */
  function mirrorPair(values = {}) {
    const hasAttendance = values.attendancePercent !== undefined && values.attendancePercent !== null && values.attendancePercent !== '';
    const hasAbsence = values.absencePercent !== undefined && values.absencePercent !== null && values.absencePercent !== '';
    let attendance = hasAttendance ? Number(values.attendancePercent) : NaN;
    let absence = hasAbsence ? Number(values.absencePercent) : NaN;
    if (Number.isFinite(attendance)) {
      attendance = Math.min(100, Math.max(0, attendance));
      absence = 100 - attendance;
    } else if (Number.isFinite(absence)) {
      absence = Math.min(100, Math.max(0, absence));
      attendance = 100 - absence;
    }
    return { attendancePercent: attendance, absencePercent: absence };
  }

  /* كل قيمة مشتقة تُحسب هنا قبل الحفظ، فلا يخزّن سجل أسابيع أو دروساً أو زوجاً متناقضاً */
  function normalizeValues(values = {}) {
    const serviceDay = SERVICE_DAYS.includes(values.serviceDay) ? values.serviceDay : 'السبت';
    const perWeek = lecturesPerWeekOf(values);
    /* المستثنى يُقبل فقط لو كان يوم خدمة داخل الترم نفسه: تاريخ غريب لا يخصم أسبوعًا. */
    const withinTerm = new Set(serviceDaysBetween(values.startDate, values.endDate, serviceDay));
    const excludedWeeks = [...excludedDates(values.excludedWeeks)].filter(day => withinTerm.has(day)).sort();
    const weeks = weeksBetween(values.startDate, values.endDate, serviceDay, excludedWeeks);
    const pair = mirrorPair(values);
    const curriculum = Array.isArray(values.curriculum)
      ? [...new Set(values.curriculum.map(String).filter(Boolean))]
      : undefined;
    /* المصفوفة تُقبل بالمفاتيح وأسماء الكتب فقط، وبقيم منطقية — لا نص حر */
    const curriculumMatrix = (values.curriculumMatrix && typeof values.curriculumMatrix === 'object' && !Array.isArray(values.curriculumMatrix))
      ? Object.fromEntries(Object.entries(values.curriculumMatrix).map(([key, row]) => [
        String(key),
        Object.fromEntries(Object.entries(row && typeof row === 'object' ? row : {})
          .filter(([book, value]) => book && typeof value === 'boolean')
          .map(([book, value]) => [String(book), value]))
      ]).filter(([, row]) => Object.keys(row).length))
      : undefined;
    return {
      ...values,
      serviceDay,
      lecturesPerWeek: perWeek,
      excludedWeeks,
      weeks,
      lectures: lecturesFor(weeks, perWeek),
      ...(curriculum ? { curriculum } : {}),
      ...(curriculumMatrix ? { curriculumMatrix } : {}),
      attendancePercent: Number.isFinite(pair.attendancePercent) ? pair.attendancePercent : values.attendancePercent,
      absencePercent: Number.isFinite(pair.absencePercent) ? pair.absencePercent : values.absencePercent
    };
  }

  const FIELD_LABELS = {
    startDate: 'بداية الترم', endDate: 'نهاية الترم', serviceDay: 'يوم الخدمة',
    weeks: 'عدد الأسابيع', lectures: 'عدد المحاضرات', lecturesPerWeek: 'المحاضرات في الأسبوع',
    excludedWeeks: 'أسابيع مستثناة (إجازة)', attendancePercent: 'نسبة الحضور',
    absencePercent: 'نسبة الغياب', spiritualPercent: 'نسبة النوتة الروحية',
    examEntryPercent: 'نسبة دخول الامتحان', yearWorksPercent: 'نسبة أعمال السنة',
    lessonsToPrepare: 'دروس التحضير في الترم', confessionTermMin: 'حد الاعتراف في الترم',
    communionTermMin: 'حد التناول في الترم', nonSubmissionMonths: 'شهور عدم التقديم للحرمان',
    noteDeadlineDay: 'آخر يوم لتسجيل النوتة'
  };

  const CHANGE_KEYS = ['attendancePercent', 'absencePercent', 'spiritualPercent', 'examEntryPercent', 'yearWorksPercent', 'lessonsToPrepare'];

  function buildValues(term, base = {}) {
    const success = (typeof SystemConfig !== 'undefined' && SystemConfig.successPolicy) ? SystemConfig.successPolicy() : {};
    const spiritual = (typeof SystemConfig !== 'undefined' && SystemConfig.spiritualPolicy) ? SystemConfig.spiritualPolicy() : {};
    return {
      termId: String(term.id),
      academicYear: term.academicYear || '',
      studyBook: term.studyBook || '',
      termLabel: term.termLabel || term.term || '',
      startDate: term.startDate || '',
      endDate: term.endDate || '',
      termStartTs: startTimestamp(term.startDate),
      serviceDay: term.serviceDay || 'السبت',
      weeks: 0,
      lectures: 0,
      lecturesPerWeek: LECTURES_PER_WEEK_DEFAULT,
      excludedWeeks: [],
      attendancePercent: Number(success.minExamEntryPercent) || 65,
      absencePercent: Number(success.maxAbsencePercent) || 35,
      spiritualPercent: Number(success.spiritualRequired) || 65,
      examEntryPercent: Number(success.minExamEntryPercent) || 65,
      yearWorksPercent: Number(success.courseworkRequired) || 55,
      lessonsToPrepare: 5,
      confessionTermMin: Number(spiritual.confessionTermMin) || 3,
      communionTermMin: Number(spiritual.communionTermMin) || 12,
      nonSubmissionMonths: Number(spiritual.nonSubmissionMonths) || 3,
      noteDeadlineDay: Number(spiritual.noteDeadlineDay) || 5,
      ...base
    };
  }

  function normalize(value) {
    return value === null || value === undefined || value === '' ? null : Number(value);
  }

  function percentageChanges(previous, next) {
    if (!previous) return [];
    return CHANGE_KEYS.filter(key => {
      const before = normalize(previous[key]);
      const after = normalize(next[key]);
      if (before === null && after === null) return false;
      return before !== after;
    }).map(key => ({
      field: key,
      label: FIELD_LABELS[key] || key,
      /* القيمة الغائبة تُكتب null: Firestore يرفض undefined كله، فيفشل الاعتماد بلا سبب ظاهر */
      from: previous[key] === undefined ? null : previous[key],
      to: next[key] === undefined ? null : next[key]
    }));
  }

  function nowIso() { return new Date().toISOString(); }

  function startTimestamp(date) {
    const ms = toMillis(date);
    if (ms === null) return null;
    if (typeof Timestamp !== 'undefined' && typeof Timestamp.fromMillis === 'function') return Timestamp.fromMillis(ms);
    return ms;
  }

  /* تاريخ في تقويم المتصفح بعد عدد أيام: الغد يعني الغد عند من يقرأ الشاشة.
     حساب الغد عبر toISOString كان يرجّع تاريخ اليوم نفسه بعد منتصف الليل بتوقيت
     القاهرة، فيُرفض طلب التغيير بحجة أنه بأثر رجعي. */
  function localDateAfter(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /* ---------------- تواريخ الترم: بيت واحد ----------------
     الإصدار هو المرجع. وبعد كل كتابة (مسودة أو اعتماد) تُنسخ تواريخه إلى صف
     دليل الترمات، فكل شاشة تقرأ من الدليل ترى نفس التاريخ الذي تراه شاشة
     التفاصيل. قبل ذلك كان للترم تاريخان: يوليو في الدليل، ويناير في الإصدار. */
  function catalogRowPatch(record) {
    const patch = {
      startDate: record.startDate || '',
      endDate: record.endDate || '',
      serviceDay: record.serviceDay || ''
    };
    if (record.termLabel) patch.termLabel = record.termLabel;
    if (record.studyBook) patch.studyBook = record.studyBook;
    if (record.academicYear) patch.academicYear = record.academicYear;
    return patch;
  }

  function catalogWithDates(record) {
    const rows = (typeof AppData !== 'undefined' && Array.isArray(AppData.settings?.termCatalog))
      ? AppData.settings.termCatalog.slice() : [];
    const id = String(record?.termId || '');
    if (!id || !rows.length) return rows;
    let found = false;
    const next = rows.map(row => {
      if (String(row?.id) !== id) return row;
      found = true;
      return { ...row, ...catalogRowPatch(record) };
    });
    return found ? next : rows;
  }

  /* الترم الجاري: معتمد وتاريخ اليوم داخل مداه. المؤشر لا يُسلَب من ترم جارٍ. */
  function runningApprovedTerm(at = Date.now()) {
    const rows = (typeof AppData !== 'undefined' && Array.isArray(AppData.settings?.termCatalog))
      ? AppData.settings.termCatalog : [];
    return rows.find(row => {
      if (!row || !row.id) return false;
      let state = 'missing';
      try { state = statusOf(row.id); } catch (_) { state = 'missing'; }
      if (state !== 'approved') return false;
      const start = toMillis(row.startDate);
      const end = toMillis(row.endDate);
      if (start === null || end === null) return false;
      return start <= at && at <= end + 86399999;
    }) || null;
  }

  /* الاعتماد هو قرار الأب الكاهن بأن هذا هو الترم الذي يُشغَّل، فينتقل إليه المؤشر.
     الاستثناء الوحيد: ترم انتهى تاريخه، فلا يصبح هو النشط أبدًا. */
  function shouldActivate(record, at = Date.now()) {
    const end = toMillis(record?.endDate);
    if (end !== null && end + 86399999 < at) return false;
    return true;
  }

  /* الكتابة على settings/main من هنا، ومعها معالجة التعارض مرة واحدة:
     الحفظ يقرأ إصدار الخادم لحظة الكتابة، فإن تغيّر الإصدار بين تحميل الصفحة
     والكتابة (حفظان في ضغطة واحدة، أو شاشة أخرى) تُقرأ الإعدادات من الخادم
     ويُعاد الحفظ على أساسها. التعارض لا يُعرض للمستخدم إلا إذا تكرر بعد القراءة. */
  function syncSettingsFor(record, { activate = false } = {}) {
    return syncSettingsOnce(record, { activate }).catch(error => {
      if (!error || error.code !== 'settings-version-conflict') throw error;
      if (typeof DB === 'undefined' || typeof DB.getSettingsFromServer !== 'function') throw error;
      return Promise.resolve(DB.getSettingsFromServer())
        .then(server => {
          /* الذاكرة تتبع الخادم قبل إعادة المحاولة: الحفظ يُبنى على ما على السيرفر */
          if (server && typeof AppData !== 'undefined') AppData.settings = { ...(AppData.settings || {}), ...server };
          return syncSettingsOnce(record, { activate });
        });
    });
  }

  function syncSettingsOnce(record, { activate = false } = {}) {
    if (typeof AppData === 'undefined' || !AppData.settings) return Promise.resolve(null);
    const termCatalog = catalogWithDates(record);
    if (!termCatalog.length) return Promise.resolve(null);
    const patch = { termCatalog };
    if (activate) patch.activeTermId = String(record.termId);
    const base = AppData.settings;
    /* أوضاع التشغيل ليست شأن حفظ إعدادات الترم: كتابتها هنا تُرفض لقاعدة settings
       (runtimeControls ممنوعة على غير المطوّر)، وقد تدخل من الإعدادات المحمّلة.
       والإصدار لا يُحسب هنا: الحفظ يضبطه من قيمة الخادم. الحساب القديم
       (‎+0.1 مقرَّبة لخانة واحدة) كان يقفز من 1.17 إلى 1.3، فيراه حارس
       الإصدار ليس خطوة واحدة فيرفض الحفظ بـsettings-version-conflict. */
    const nextSettings = { ...base, ...patch };
    delete nextSettings.runtimeControls;
    delete nextSettings.settingsVersion;
    /* مسار واحد للكتابة: يُسمّى مرة واحدة، ويُستعمل في الوضعين */
    const confirm = (typeof DB !== 'undefined' && typeof DB.setSettingsConfirmed === 'function')
      ? () => DB.setSettingsConfirmed(nextSettings)
      : null;
    let write;
    if (diagOn() && confirm) {
      return diagInspectSettings(nextSettings)
        .then(() => diagStep('settings', 'settings/main', confirm, `keys=${Object.keys(nextSettings).join(',')}`))
        /* السجل يُكتب داخل حفظ الإعدادات، وفشله مكتوم هناك؛ هنا يُقاس وحده */
        .then(() => (typeof SystemConfig !== 'undefined' && typeof SystemConfig.logSettingChanges === 'function'
          ? diagStep('logs', 'logs/…', () => SystemConfig.logSettingChanges(base, nextSettings, 'إعدادات الترم'), 'سجل تغيير الإعدادات')
          : null))
        .then(() => AppData.settings);
    }
    if (confirm) {
      write = Promise.resolve(confirm());
    } else if (typeof DB !== 'undefined' && typeof DB.setSettings === 'function') {
      write = Promise.resolve(DB.setSettings(nextSettings)).then(() => nextSettings);
    } else {
      return Promise.resolve(null);
    }
    return write.then(merged => {
      AppData.settings = merged && typeof merged === 'object' ? { ...nextSettings, ...merged } : nextSettings;
      return AppData.settings;
    });
  }

  function versionDocId(termId, version) { return `${termId}_v${version}`; }

  /* ─── تشخيص الكتابة: ‎?diag=1 ───
     الحفظ والاعتماد يُكتبان دفعة واحدة، فالرفض يظهر برسالة واحدة لا تقول أي
     وثيقة رُفضت ولا أي شرط. مع هذا الوسم تُكتب كل وثيقة على حدة، ويُطبع مسارها
     ورمز الخطأ ورسالته، ومعها القيم التي تقارنها القواعد: معرّف المستخدم كما
     تراه القواعد وكما يراه التطبيق، والحالة، وتواريخ السريان. بلا الوسم لا
     يتغير أي سلوك: الشروط كلها مقيّدة بـdiagOn(). */
  function diagOn() {
    try { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('diag') === '1'; } catch (_) { return false; }
  }
  function diagSay(text, level) {
    try { console.warn('[diag]', text); } catch (_) {}
    try { if (typeof showToast === 'function') showToast(String(text).slice(0, 240), level || 'info'); } catch (_) {}
  }
  function diagIdentity() {
    const authUid = (typeof auth !== 'undefined' && auth && auth.currentUser) ? auth.currentUser.uid : '';
    const user = (typeof State !== 'undefined' && State.currentUser) ? State.currentUser : {};
    const data = user.data || {};
    return {
      authUid, stateUid: data.uid || '', role: data.role || user.role || '',
      active: data.active, accountStatus: data.accountStatus, name: data.name || ''
    };
  }
  function diagStamp(record) {
    const iso = value => (value && typeof value.toDate === 'function') ? value.toDate().toISOString() : String(value || '');
    return `status=${record?.status || ''} approvedByUid=${record?.approvedByUid || '—'} submittedByUid=${record?.submittedByUid || '—'} approvalPath=${record?.approvalPath || '—'} effectiveFrom=${iso(record?.effectiveFrom)} termStartTs=${iso(record?.termStartTs)}`;
  }
  /* خطوة واحدة: تُنفَّذ وتُبلَّغ، ولا توقف ما بعدها — الغرض رؤية كل الرفض مرة واحدة */
  async function diagStep(label, path, write, extra = '') {
    const id = diagIdentity();
    const who = `uid=${id.authUid || '—'} stateUid=${id.stateUid || '—'} role=${id.role || '—'}`;
    try {
      await write();
      diagSay(`✅ ${label} → ${path} | ${who}${extra ? ` | ${extra}` : ''}`);
      return { ok: true, label, path };
    } catch (error) {
      const detail = error?.details ? ` | ${JSON.stringify(error.details)}` : '';
      diagSay(`❌ ${label} → ${path} | ${error?.code || 'بلا رمز'} | ${error?.message || ''}${detail} | ${who}${extra ? ` | ${extra}` : ''}`, 'error');
      return { ok: false, label, path, code: error?.code || '', message: error?.message || '', details: error?.details || null };
    }
  }

  /* فحص الأنواع: القاعدة تسأل عن النوع لا عن القيمة (`is int`، `is timestamp`)،
     و«تاريخ» يصل كنص أو كرقم يُرفض ولو بدا صحيحًا في الطبع. */
  function diagTypeOf(value) {
    const isTimestamp = Boolean(value && (typeof value.toDate === 'function' || (typeof Timestamp !== 'undefined' && value instanceof Timestamp)));
    return {
      typeof: typeof value,
      ctor: value && value.constructor ? value.constructor.name : 'null',
      tag: Object.prototype.toString.call(value),
      isFirestoreTimestamp: isTimestamp
    };
  }
  function diagMillis(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value.toDate === 'function') { const d = value.toDate(); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null; }
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) ? parsed : null;
  }
  function diagIso(value) {
    const ms = diagMillis(value);
    return ms === null ? '—' : new Date(ms).toISOString();
  }
  function diagFlags(record) {
    const now = Date.now();
    const effective = diagMillis(record?.effectiveFrom);
    const start = diagMillis(record?.termStartTs);
    const version = record?.version;
    return {
      versionIsInteger: typeof version === 'number' && Number.isInteger(version),
      effectiveFromIsTimestampLike: diagTypeOf(record?.effectiveFrom).isFirestoreTimestamp,
      effectiveFromInFuture: effective !== null && now < effective,
      termStartTsInFuture: start !== null && now < start,
      statusValue: String(record?.status || ''),
      directApprovalReasonLength: String(record?.directApprovalReason || '').length,
      submittedByUid: String(record?.submittedByUid || '—'),
      approvedByUid: String(record?.approvedByUid || '—'),
      approvalPath: String(record?.approvalPath || '—')
    };
  }
  function diagReport(record) {
    const keys = Object.keys(record || {});
    const undefinedKeys = keys.filter(key => record[key] === undefined);
    const nanKeys = keys.filter(key => typeof record[key] === 'number' && Number.isNaN(record[key]));
    return { keys, undefinedKeys, nanKeys, flags: diagFlags(record) };
  }
  /* فحص وثيقة نسخة الترم قبل كتابتها: الأنواع، والمفاتيح، والأعلام، وحالها على الخادم */
  async function diagInspectTerm(label, id, record) {
    const report = diagReport(record);
    const fields = ['version', 'effectiveFrom', 'termStartTs', 'termId'];
    const types = {};
    fields.forEach(field => {
      const info = diagTypeOf(record?.[field]);
      types[field] = `${info.typeof}/${info.ctor}/${info.tag}/ts=${info.isFirestoreTimestamp}${field === 'effectiveFrom' || field === 'termStartTs' ? `/${diagIso(record?.[field])}` : ''}`;
    });
    let server = { exists: '?', status: '?' };
    try {
      if (typeof getDocFromServer === 'function' && typeof doc === 'function') {
        const snap = await getDocFromServer(doc(db, COLLECTIONS.TERM_SETTINGS, id));
        const data = snap.exists() ? snap.data() : null;
        server = snap.exists()
          ? {
            exists: true,
            status: String(data?.status || ''),
            version: data?.version,
            termId: String(data?.termId || ''),
            submittedByUid: String(data?.submittedByUid || '—'),
            effectiveFrom: diagIso(data?.effectiveFrom),
            termStartTs: diagIso(data?.termStartTs)
          }
          : { exists: false, status: '—' };
      }
    } catch (error) {
      server = { exists: 'err', status: error?.code || error?.message || '' };
    }
    const localDraft = (() => { try { return draftVersion(record?.termId)?.version ?? '—'; } catch (_) { return '—'; } })();
    diagSay(`🧪 ${label} → ${id}`);
    diagSay(`🧪 keys(${report.keys.length}): ${report.keys.join(', ')}`);
    diagSay(`🧪 undefined=[${report.undefinedKeys.join(',')}] nan=[${report.nanKeys.join(',')}]`);
    diagSay(`🧪 version=${types.version} | effectiveFrom=${types.effectiveFrom} | termStartTs=${types.termStartTs} | termId=${types.termId}`);
    diagSay(`🧪 flags=${JSON.stringify(report.flags)}`);
    diagSay(`🧪 server: ${JSON.stringify(server)} | localDraftVersion=${localDraft}`);
  }
  /* سجل التغيير كما يُبنى فعلًا: القاعدة تشترط actorUid وat==request.time
     وarea نصًا وtarget خريطة وsteps قائمة غير فارغة. أكثر ما يُرفض هنا هو
     الختم: serverTimestamp يُرسل كائنًا خاصًا، وأي شيء آخر يُرفض. */
  function diagInspectRecord(payload, actor) {
    try {
      if (typeof ChangeRecord === 'undefined' || typeof ChangeRecord.build !== 'function') {
        diagSay('🧪 changeRecords: ChangeRecord.build غير متاح');
        return;
      }
      const built = ChangeRecord.build(payload, actor);
      const at = built.at;
      const steps = Array.isArray(built.steps) ? built.steps.length : 'ليست قائمة';
      diagSay(`🧪 changeRecords: ${JSON.stringify({ actorUid: built.actorUid, area: built.area, path: built.path, requestId: built.requestId, approvalPath: built.approvalPath })}`);
      diagSay(`🧪 at: typeof=${typeof at} ctor=${at && at.constructor ? at.constructor.name : 'null'} tag=${Object.prototype.toString.call(at)} isServerTimestamp=${Boolean(at && at._methodName === 'serverTimestamp')}`);
      diagSay(`🧪 types: actorUid=${typeof built.actorUid} area=${typeof built.area} target=${Object.prototype.toString.call(built.target)} steps=${Object.prototype.toString.call(built.steps)} length=${steps}`);
      diagSay(`🧪 record: ${JSON.stringify(built).slice(0, 800)}`);
    } catch (error) {
      diagSay(`🧪 changeRecords build فشل: ${error?.message || error}`, 'error');
    }
  }

  /* حساب المطوّر: القواعد تقرأ dev/{uid} وDEV/{uid} لأدوار dev/developer */
  async function diagInspectDev() {
    const id = diagIdentity();
    if (!id.authUid || typeof getDocFromServer !== 'function' || typeof doc !== 'function') return;
    const read = async collectionName => {
      try {
        const snap = await getDocFromServer(doc(db, collectionName, id.authUid));
        return snap.exists() ? JSON.stringify(snap.data()) : 'غير موجود';
      } catch (error) {
        return `err:${error?.code || error?.message || ''}`;
      }
    };
    diagSay(`🧪 dev/${id.authUid}: ${await read('dev')}`);
    diagSay(`🧪 DEV/${id.authUid}: ${await read('DEV')}`);
    diagSay(`🧪 users.role=${id.role || '—'} active=${String(id.active)} accountStatus=${id.accountStatus || '—'}`);
  }

  /* فحص كتابة الإعدادات: هل settingsVersion متغيّر فعلًا عن الخادم؟ (شرط قاعدة التعديل) */
  async function diagInspectSettings(nextSettings) {
    let storedVersion = '—';
    let exists = '?';
    try {
      if (typeof getDocFromServer === 'function' && typeof doc === 'function') {
        const snap = await getDocFromServer(doc(db, COLLECTIONS.SETTINGS, 'main'));
        exists = snap.exists();
        storedVersion = snap.exists() ? String(snap.data()?.settingsVersion ?? '—') : '—';
      }
    } catch (error) {
      storedVersion = `err:${error?.code || error?.message || ''}`;
    }
    const incoming = String(nextSettings?.settingsVersion ?? '—');
    diagSay(`🧪 settings/main exists=${exists} stored=${storedVersion} incoming=${incoming} willAffect=${storedVersion !== incoming} keys(${Object.keys(nextSettings || {}).length})`);
  }

  /* الحفظ لا يكتب فوق نسخة معتمدة: القاعدة ترفض ذلك، والصواب أن تُنشأ التالية.
     تُقرأ حال الوثيقة من الخادم لا من الذاكرة، وإن كانت معتمدة تُرقّى النسخة
     وتُصفَّر حقول الاعتماد، فيرى المستدعي (بعد await) النسخة الجديدة. */
  function persistGuarded(record) {
    if (typeof db === 'undefined' || typeof getDocFromServer !== 'function' || typeof doc !== 'function') return persist(record);
    const target = versionDocId(record.termId, record.version);
    return Promise.resolve(getDocFromServer(doc(db, COLLECTIONS.TERM_SETTINGS, target)))
      .catch(() => null)
      .then(snap => {
        if (snap && snap.exists() && String(snap.data()?.status || '') === 'approved') {
          record.version = Number(record.version) + 1;
          record.status = 'draft';
          record.approvedByUid = '';
          record.approvedByName = '';
          record.approvedAt = '';
          record.approvalPath = '';
          record.directApprovalReason = '';
          record.approvalReason = '';
          record.changeLog = [];
        }
        return persist(record);
      });
  }

  function persist(record) {
    if (typeof db === 'undefined' || typeof setDoc !== 'function' || typeof doc !== 'function') {
      return Promise.reject(new Error('قاعدة البيانات غير متاحة الآن.'));
    }
    const id = versionDocId(record.termId, record.version);
    const write = () => setDoc(doc(db, COLLECTIONS.TERM_SETTINGS, id), record, { merge: true });
    if (diagOn()) {
      diagSay(`🧪 تشخيص: ${JSON.stringify(diagIdentity())}`);
      return diagInspectDev()
        .then(() => diagInspectTerm('termSettings', id, record))
        .then(() => diagStep('termSettings', id, write, diagStamp(record)))
        .then(() => record);
    }
    return Promise.resolve(write());
  }

  /* الأثر وسجله في دفعة واحدة: الإصدار المعتمد وسجل التغيير. لو وصل أحدهما وحده
     لكان عندنا اعتماد بلا سجل أو سجل بلا اعتماد. سقف الدفعة هنا كتابة واحدة
     للإصدار + سجل واحد، فالسقف بعيد. */
  function persistApproval(next, actor, { changes = [], path = 'direct', requestId = null, reason = '' } = {}) {
    const steps = (Array.isArray(changes) ? changes : []).map(change => ({
      field: String(change.field || change.label || ''),
      before: change.from === undefined ? null : change.from,
      after: change.to === undefined ? null : change.to
    }));
    steps.push({ field: 'status', before: 'draft', after: 'approved' });
    if (typeof db === 'undefined' || typeof writeBatch !== 'function' || typeof ChangeRecord === 'undefined') {
      return persist(next);
    }
    const id = versionDocId(next.termId, next.version);
    const record = {
      area: 'term_settings',
      path,
      approvalPath: next.approvalPath || null,
      requestId,
      reason: reason || next.approvalReason || '',
      effectiveFrom: next.effectiveFrom || null,
      target: {
        collection: 'termSettings',
        docId: id,
        label: `${next.studyBook || ''} — ${next.termLabel || next.termId}`.trim()
      },
      steps
    };
    /* تشخيص: الوثيقتان على حدة، كل واحدة بمسارها ورمزها، ولا واحدة توقف الأخرى */
    if (diagOn()) {
      diagSay(`🧪 تشخيص الاعتماد: ${JSON.stringify(diagIdentity())}`);
      return diagInspectDev()
        .then(() => diagInspectTerm('termSettings (approve)', id, next))
        .then(() => diagStep('termSettings', id, () => setDoc(doc(db, COLLECTIONS.TERM_SETTINGS, id), next, { merge: true }), diagStamp(next)))
        .then(() => { diagInspectRecord(record, actor); return null; })
        .then(() => diagStep('changeRecords', 'changeRecords/…', () => ChangeRecord.write(record, actor), `path=${path} requestId=${requestId || '—'}`))
        .then(() => next);
    }
    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.TERM_SETTINGS, id), next, { merge: true });
    ChangeRecord.appendTo(batch, record, actor);
    return batch.commit();
  }

  function policyAuditPayload(record) {
    const src = record || {};
    const success = {};
    const spiritual = {};
    if (src.examEntryPercent !== undefined && src.examEntryPercent !== null) success.minExamEntryPercent = Number(src.examEntryPercent);
    if (src.spiritualPercent !== undefined && src.spiritualPercent !== null) success.spiritualRequired = Number(src.spiritualPercent);
    if (src.yearWorksPercent !== undefined && src.yearWorksPercent !== null) success.courseworkRequired = Number(src.yearWorksPercent);
    if (src.minSubjectPass !== undefined && src.minSubjectPass !== null) success.minSubjectPass = Number(src.minSubjectPass);
    if (src.confessionTermMin !== undefined && src.confessionTermMin !== null) spiritual.confessionTermMin = Number(src.confessionTermMin);
    if (src.communionTermMin !== undefined && src.communionTermMin !== null) spiritual.communionTermMin = Number(src.communionTermMin);
    if (src.nonSubmissionMonths !== undefined && src.nonSubmissionMonths !== null) spiritual.nonSubmissionMonths = Number(src.nonSubmissionMonths);
    if (src.noteDeadlineDay !== undefined && src.noteDeadlineDay !== null) spiritual.noteDeadlineDay = Number(src.noteDeadlineDay);
    const payload = { successPolicy: success, spiritualPolicy: spiritual };
    if (src.lessonsToPrepare !== undefined && src.lessonsToPrepare !== null) payload.lessonsToPrepare = Number(src.lessonsToPrepare);
    return payload;
  }

  function writePolicyAudit(action, record, beforeRecord, actor, reason, extra = {}) {
    if (typeof AuditEntry === 'undefined' || typeof AuditEntry.append !== 'function') return Promise.resolve(null);
    const versionId = versionDocId(record.termId, record.version);
    const payload = policyAuditPayload(record);
    const before = beforeRecord ? policyAuditPayload(beforeRecord) : null;
    const after = {
      termId: String(record.termId), version: Number(record.version) || 1,
      status: record.status || '', policyVersionId: versionId, payload,
      fingerprint: typeof PolicyVersion !== 'undefined' ? PolicyVersion.fingerprint(payload) : ''
    };
    try {
      return AuditEntry.append(AuditEntry.build({
        actor, action, targetType: 'PolicyVersion', targetId: versionId,
        before, after, reason: reason || '', result: extra || null
      })).catch(() => null);
    } catch (_) { return Promise.resolve(null); }
  }

  function upsertLocal(record) {
    if (typeof AppData === 'undefined') return;
    const list = Array.isArray(AppData.termSettings) ? AppData.termSettings : [];
    const id = versionDocId(record.termId, record.version);
    const index = list.findIndex(item => String(item.id || versionDocId(item.termId, item.version)) === id);
    const withId = { ...record, id };
    if (index >= 0) list[index] = withId; else list.push(withId);
    AppData.termSettings = list;
  }

  /* إنشاء إصدار جديد كمسودة. تأثيره مستقبلي دائماً، ولا يُطبَّق قبل الاعتماد. */
  function saveDraft(termId, values, actor, options = {}) {
    if (!canEdit(actor)) throw new Error('حفظ إعدادات الترم لأمين الخدمة أو الأب الكاهن.');
    const term = catalog().find(item => String(item.id) === String(termId));
    if (!term) throw new Error('الترم غير موجود في تقويم الترمات.');
    const started = isLocked(termId);
    const changeReason = String(options.reason || '').trim();
    if (started) {
      /* لا منع مطلق بعد بداية الترم: التعديل يمر بطلب اعتماد للأب الكاهن،
         ولا يُطبَّق إلا باعتماده. السبب المكتوب شرط للطلب لا للسماح. */
      if (!changeReason) throw new Error('تعديل إعدادات ترم بدأ يحتاج سبباً مكتوباً يُرفع للأب الكاهن.');
    }
    const existingDraft = draftVersion(termId);
    const base = existingDraft || buildValues(term, currentVersion(termId) || {});
    const version = existingDraft ? Number(existingDraft.version) : nextVersion(termId);
    const next = normalizeValues({ ...base, ...values, termId: String(termId), version, status: 'draft' });
    next.termStartTs = startTimestamp(next.startDate);
    next.midTermChange = started;
    next.changeReason = started ? changeReason : '';
    next.effectiveFrom = startTimestamp(
      options.effectiveFrom || (started ? localDateAfter(1) : next.startDate)
    );
    if (!next.termStartTs) throw new Error('تاريخ بداية الترم مطلوب: عليه يقوم القفل.');
    const endTs = toMillis(next.endDate);
    if (endTs !== null && endTs < next.termStartTs) throw new Error('نهاية الترم قبل بدايته: صحّح التاريخين قبل الحفظ.');
    if (!next.effectiveFrom) throw new Error('تاريخ سريان الإصدار مطلوب.');
    if (toMillis(next.effectiveFrom) <= Date.now()) throw new Error('الإصدار يجب أن يسري في المستقبل، لا بأثر رجعي.');
    next.submittedByUid = actor?.data?.uid || actor?.uid || '';
    next.submittedByName = actor?.data?.name || '';
    next.submittedAt = nowIso();
    next.updatedAt = next.submittedAt;
    const previous = versionsFor(termId).filter(item => item.status === 'approved').sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
    const changes = started ? percentageChanges(previous, next) : [];
    /* الحفظ ثم الاعتماد في ضغطة واحدة: الاعتماد يكتب الإعدادات مرة واحدة،
       فلا تُرفع نسخة الإعدادات مرتين لعملية واحدة. المسار العادي (حفظ الأمين)
       يبقى كما هو ويكتب التواريخ بنفسه. */
    const write = persistGuarded(next)
      .then(() => {
        upsertLocal(next);
        return writePolicyAudit('policy.draft', next, previous, actor, changeReason, { changes });
      })
      .then(() => {
        /* الأب الكاهن اللي هيحفظ ويعتمد في خطوة واحدة لا يحتاج طلب اعتماد على نفسه:
           الاعتماد نفسه يُسجَّل باسمه وسببه. الطلب يبقى للأمين والمساعد. */
        return (started && !options.noRequest) ? raiseRequest(next, changes, actor, changeReason) : null;
      })
      .then(() => (options.deferSettings ? null : syncSettingsFor(next, { activate: false }).catch(() => {
        throw new Error('حُفظت المسودة، وتعذّر تثبيت تواريخ الترم في دليل الترمات — أعد الحفظ.');
      })))
      .then(() => next);
    write.catch(() => {});
    return { record: next, changes, write };
  }

  /* مسودة قديمة كُتب فيها الأسابيع والدروس يدوياً: تُعاد حسابها عند فتحها.
     الإصدار المعتمد لا يُمس: قيمه محفوظة كما اعتُمدت. */
  function valuesForEditor(termId, term) {
    const draft = draftVersion(termId);
    if (draft) return normalizeValues(draft);
    const approved = versionsFor(termId)
      .filter(item => item.status === 'approved')
      .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
    if (approved) return { ...approved };
    return normalizeValues(buildValues(term, {}));
  }

  /* طلب تعديل أثناء الترم: يظهر في طابور الأب الكاهن كتغيير إعدادات ترم بدأ، لا كمسودة عادية */
  function raiseRequest(record, changes, actor, reason) {
    if (typeof ApprovalCenter === 'undefined' || typeof ApprovalCenter.submitRequest !== 'function') return null;
    if (diagOn()) {
      return diagStep('approvalRequests', 'approvalRequests/…', () => Promise.resolve(ApprovalCenter.submitRequest(actor, {
        operationType: 'term_settings_midterm',
        operationLabel: `تعديل إعدادات ترم بدأ: ${record.studyBook || ''} — ${record.termLabel || record.termId}`.trim(),
        senderUnit: 'إدارة الخدمة',
        scope: { classGroups: [] },
        targetRef: { collection: 'termSettings', termId: record.termId, version: record.version, versionId: versionDocId(record.termId, record.version) },
        payloadSnapshot: {
          termId: record.termId, version: record.version, versionId: versionDocId(record.termId, record.version),
          reason, changes,
          attendancePercent: record.attendancePercent,
          examEntryPercent: record.examEntryPercent,
          spiritualPercent: record.spiritualPercent,
          yearWorksPercent: record.yearWorksPercent
        }
      })), `reason=${reason || '—'}`);
    }
    const versionId = versionDocId(record.termId, record.version);
    return ApprovalCenter.submitRequest(actor, {
      operationType: 'term_settings_midterm',
      operationLabel: `تعديل إعدادات ترم بدأ: ${record.studyBook || ''} — ${record.termLabel || record.termId}`.trim(),
      senderUnit: 'إدارة الخدمة',
      scope: { classGroups: [] },
      targetRef: { collection: 'termSettings', termId: record.termId, version: record.version, versionId },
      payloadSnapshot: {
        termId: record.termId, version: record.version, versionId,
        reason, changes,
        attendancePercent: record.attendancePercent,
        examEntryPercent: record.examEntryPercent,
        spiritualPercent: record.spiritualPercent,
        yearWorksPercent: record.yearWorksPercent
      }
    });
  }

  /* الاعتماد النهائي لإصدار بعينه. بعد الاعتماد لا يُعدَّل: أي تغيير إصدار جديد. */
  function approve(termId, actor, options = {}) {
    if (!canApprove(actor)) throw new Error('الاعتماد النهائي لإعدادات الترم للأب الكاهن وحده.');
    const draft = options.version ? versionsFor(termId).find(item => Number(item.version) === Number(options.version)) : draftVersion(termId);
    if (!draft) throw new Error('لا توجد مسودة لهذا الترم. احفظ المسودة أولاً.');
    if (draft.status !== 'draft') throw new Error('هذا الإصدار معتمد بالفعل ولا يُعدَّل.');
    const actorUid = actor?.data?.uid || actor?.uid || '';
    const direct = String(options.directReason || '').trim();
    const approvalReason = String(options.reason || direct || '').trim();
    const submittedBy = String(draft.submittedByUid || '');
    if (draft.midTermChange === true) {
      /* تعديل أثناء الترم: سبب مكتوب من الأب الكاهن، وسريان مستقبلي لا رجعي */
      if (!approvalReason) throw new Error('اعتماد تعديل إعدادات ترم بدأ يحتاج سبباً مكتوباً.');
      if (options.effectiveFrom) {
        const when = toMillis(options.effectiveFrom);
        if (when === null || when <= Date.now()) throw new Error('السريان يجب أن يكون في المستقبل، لا بأثر رجعي.');
        if (when < toMillis(draft.effectiveFrom)) throw new Error('لا يمكن تقديم السريان قبل التاريخ المطلوب في الطلب.');
        draft.effectiveFrom = startTimestamp(options.effectiveFrom);
      }
    } else if (!direct && submittedBy && submittedBy === actorUid && !isFatherPriestActor(actor)) {
      /* الأمين والمساعد لا يعتمدان ما كتباه؛ الأب الكاهن وحده ينشئ ويعتمد، واسمه وتاريخه يُسجَّلان */
      throw new Error('لا يعتمد من كتب المسودة طلبه؛ الاعتماد المباشر يحتاج سبباً مسجلاً.');
    }
    /* المقارنة تكون مع آخر إصدار معتمد، حتى لو لم يبدأ سريانه بعد:
       هذا هو التغيير الذي يجب أن يعرفه الدارسون والخدام */
    const previous = versionsFor(termId)
      .filter(item => item.status === 'approved')
      .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
    const next = {
      ...draft,
      status: 'approved',
      approvalPath: direct ? 'direct_final' : (submittedBy && submittedBy === actorUid ? 'priest_self' : 'two_stage'),
      directApprovalReason: direct,
      approvalReason,
      approvedByUid: actorUid,
      approvedByName: actor?.data?.name || 'الأب الكاهن',
      approvedAt: nowIso()
    };
    const changes = percentageChanges(previous, next);
    if (changes.length) {
      next.changeLog = [...(Array.isArray(draft.changeLog) ? draft.changeLog : []), { at: next.approvedAt, byUid: actorUid, byName: next.approvedByName, changes }];
    }
    /* مسار السجل يتبع وجود طلب مُبتّ فيه: قاعدة changeRecords لا تقبل مسار
       «approved» إلا بمعرّف طلب مقرَّر باسم هذا المستخدم. والاعتماد المباشر —
       للأب الكاهن أو لصاحب المسودة — مساره «direct»، وهو ما يمرّ. */
    const requestId = String(options.requestId || '') || null;
    /* حالة تثبيت التواريخ في تقويم الترمات: الاعتماد وقع بمجرد نجاح persistApproval،
       وفشل كتابة الإعدادات بعده لا يُرجعه ولا يُعرض كأن الاعتماد فشل. */
    const syncState = { done: false, ok: null, message: '', code: '' };
    const write = persistApproval(next, actor, { changes, path: requestId ? 'approved' : 'direct', requestId, reason: approvalReason })
      .then(() => { upsertLocal(next); return writePolicyAudit('policy.approve', next, previous, actor, approvalReason, { changes, approvalPath: next.approvalPath || '' }); })
      .then(() => notifyChange(next, changes))
      .then(() => syncSettingsFor(next, { activate: shouldActivate(next) })
        .then(() => { syncState.done = true; syncState.ok = true; return null; })
        .catch(error => {
          syncState.done = true;
          syncState.ok = false;
          syncState.code = error?.code || '';
          syncState.message = error?.message || '';
          return null;
        }))
      .then(() => next);
    write.catch(() => {});
    return { record: next, changes, write, syncState, activate: shouldActivate(next) };
  }

  /* إعادة تثبيت التواريخ في تقويم الترمات بعد اعتماد نجح وتثبيت تعثّر.
     تُستدعى من زر «إعادة المحاولة» وحده، فلا يُعاد الاعتماد ولا تُكتب نسخة جديدة. */
  function retrySync(record, { activate } = {}) {
    if (!record || !record.termId) return Promise.reject(new Error('لا يوجد إصدار ترم لإعادة تثبيت تواريخه.'));
    return syncSettingsFor(record, { activate: activate === undefined ? shouldActivate(record) : Boolean(activate) });
  }

  /* تغيير نسبة معتمدة: إشعار بالقديم والجديد لدارسي الكتاب وللخدام */
  function notifyChange(record, changes) {
    if (!changes.length || typeof DB === 'undefined' || typeof DB.addNotification !== 'function') return Promise.resolve([]);
    const students = (AppData.students || []).filter(s => s && !s.archived
      && String(s.studyBook || '') === String(record.studyBook || '')
      && String(s.status || '') !== 'متخرج');
    const servants = (AppData.servants || []).filter(s => s && !s.archived && s.uid);
    const text = changes.map(c => `${c.label}: ${c.from} ← ${c.to}`).join(' · ');
    const targets = [
      ...students.map(s => ({ uid: s.uid, audience: 'student' })),
      ...servants.map(s => ({ uid: s.uid, audience: 'servant' }))
    ].filter(t => t.uid);
    /* تشخيص: كل إشعار على حدة، فقاعدة الإشعارات تشترط وجود users للطرف الآخر */
    if (diagOn()) {
      return targets.reduce((chain, t) => chain.then(() => diagStep('notifications', `notifications/… (${t.audience})`,
        () => DB.addNotification({
          entityType: 'term_settings',
          sourceId: versionDocId(record.termId, record.version),
          recipientUid: t.uid,
          audience: t.audience,
          title: `تعديل نسب ترم ${record.termLabel || record.termId} (${record.studyBook || ''})`.trim(),
          message: `اعتمدها ${record.approvedByName}: ${text}`,
          changes,
          createdAt: new Date().toISOString(),
          readAt: null,
          status: 'unread'
        }), `recipient=${t.uid}`)), Promise.resolve([]));
    }
    return Promise.all(targets.map(t => Promise.resolve(DB.addNotification({
      entityType: 'term_settings',
      sourceId: versionDocId(record.termId, record.version),
      recipientUid: t.uid,
      audience: t.audience,
      title: `تعديل نسب ترم ${record.termLabel || record.termId} (${record.studyBook || ''})`.trim(),
      message: `اعتمدها ${record.approvedByName}: ${text}`,
      changes,
      createdAt: new Date().toISOString(),
      readAt: null,
      status: 'unread'
    })).catch(() => null)));
  }

  /* دارس جديد: ترمات كتابه بإصداراتها المعتمدة.
     الالتحاق لا يولّد سجلًا لكل ترمات الكتاب في التقويم: يُسجّل ترم الالتحاق
     وحده (onlyTermId)، وباقي الترمات تُكتب في سجله حين يحضرها فعلًا. */
  function scaffoldTermsFor(student = {}, options = {}) {
    const book = String(student.studyBook || student.class || '');
    const onlyTermId = String(options.onlyTermId || '');
    return catalog().reduce((entries, term) => {
      if (onlyTermId && String(term.id) !== onlyTermId) return entries;
      if (book && term.studyBook && String(term.studyBook) !== book) return entries;
      const version = currentVersion(term.id) || versionsFor(term.id).find(item => item.status === 'approved');
      if (!version) return entries;
      entries.push({
        termId: String(term.id),
        settingsVersion: version.version,
        settingsVersionId: versionDocId(version.termId, version.version),
        settingsStatus: 'published',
        termLabel: term.termLabel || term.term || '',
        studyBook: term.studyBook || book,
        registrationStatus: 'دارس',
        createdAt: new Date().toISOString()
      });
      return entries;
    }, []);
  }

  /* الإصدار الذي تحسب به النتيجة: إصدار اللقطة إن وُجد، وإلا الإصدار النافذ */
  function versionFor(termId, pinnedVersionId) {
    if (pinnedVersionId) {
      const pinned = all().find(item => String(item.id) === String(pinnedVersionId));
      if (pinned) return pinned;
    }
    return currentVersion(termId);
  }

  function statusLabel(termId) {
    return STATUS_LABELS[statusOf(termId)] || STATUS_LABELS.missing;
  }

  return {
    FIELD_LABELS, catalog, all, versionsFor, currentVersion, draftVersion, nextVersion,
    termStarted, isLocked, statusOf, statusLabel,
    runningApprovedTerm, shouldActivate, catalogWithDates, syncSettingsFor,
    canEdit, canApprove, buildValues, valuesForEditor, percentageChanges, saveDraft, approve, retrySync,
    SERVICE_DAYS, weeksBetween, currentWeekFor, weekStateFor, lecturesFor, mirrorPair, normalizeValues,
    LECTURES_PER_WEEK_DEFAULT, MAX_LECTURES_PER_WEEK, serviceDaysBetween, lecturesPerWeekOf,
    subjectKeys, curriculumOf, curriculumSelection, curriculumMatrixOf,
    scaffoldTermsFor, versionFor, versionDocId
  };
})();
