/* ============================================================
   نموذج قيمة الإعدادات الموحد — التحسين 03.
   لكل قيمة إعداد محوران مستقلان يُعرَضان معًا دائمًا:
   1) مصدر القيمة: محسوبة / يدوية / موروثة — من SettingsRegistry.kind
      لمفاتيح السجل، ومن الحساب الفعلي لحقول إصدار الترم.
   2) حالة الاعتماد: تُقرأ من الحالات الموجودة فعلًا في النظام
      (إصدارات الترم، approvalRequests، settingsDrafts) ولا تُخترع،
      ولا تُستنتج من المفتاح وحده إذا كانت مرتبطة بطلب أو إصدار.
   المصدر والحالة لا يُستنتج أحدهما من الآخر: قيمة محسوبة قد تكون معتمدة
   وسارية، ويدوية قد تكون مسودة. والقيمة تحمل موضعها الزمني: قيمة الإصدار
   المعتمد غير قيمة مسودة الترم نفسه.
   الملف قراءة فقط: لا يكتب بيانات ولا يغيّر حالة أي كيان.
   نصوص المصادر والحالات هنا وحدها: لا تُكرَّر في ملف واجهة آخر.
   ============================================================ */
const ValueState = (() => {
  /* ---------------- المحور الأول: مصدر القيمة ---------------- */
  const SOURCES = {
    computed: { code: 'computed', label: 'محسوبة', icon: '🧮', hint: 'مشتقة من إعداد آخر أو من تواريخ الترم — للقراءة فقط' },
    manual: { code: 'manual', label: 'يدوية', icon: '✍️', hint: 'يكتبها المسؤول عنها من وحدتها وفق صلاحياته' },
    legacy: { code: 'legacy', label: 'موروثة', icon: '🗄️', hint: 'مفتاح قديم يُقرأ للتوافق — لا يُحرَّر من شاشات الإعدادات' },
    unclassified: { code: 'unclassified', label: 'غير مصنفة', icon: '❔', hint: 'لا يصنّفها السجل — تحتاج مراجعة قبل عرضها كقيمة قابلة للتحرير' }
  };
  /* تعيين kind إلى مصدر في مكان واحد: policy وconfig وstructure يدوية */
  const KIND_TO_SOURCE = { computed: 'computed', legacy: 'legacy', policy: 'manual', config: 'manual', structure: 'manual' };

  /* حقول إصدار الترم ليست مفاتيح سجل: ما يُحسب عند الحفظ (TermSettings.normalizeValues:
     الأسابيع من التاريخين ويوم الخدمة، والمحاضرات = الأسابيع × محاضرات الأسبوع)،
     وما يكتبه المستخدم. الغياب وجه إدخال ثانٍ للحضور (١٠٠ ناقص الحضور) لا قيمة مشتقة
     أحادية: النظام يقبل الكتابة من أيٍّ منهما، فهو يدوي. ما ليس هنا بيانات وصفية
     (معرّفات، طوابع وقت، أعلام) لا قيمة تُعرض. */
  const TERM_COMPUTED_FIELDS = ['weeks', 'lectures'];
  const TERM_MANUAL_FIELDS = [
    'startDate', 'endDate', 'serviceDay', 'studyBook', 'termLabel', 'academicYear',
    'lecturesPerWeek', 'excludedWeeks', 'attendancePercent', 'absencePercent',
    'spiritualPercent', 'examEntryPercent', 'yearWorksPercent', 'lessonsToPrepare',
    'confessionTermMin', 'communionTermMin', 'nonSubmissionMonths', 'noteDeadlineDay',
    'curriculum', 'curriculumMatrix'
  ];

  /* ---------------- المحور الثاني: حالة الاعتماد ----------------
     أسماء الحالات كما في نموذج القيمة: مسودة، بانتظار الاعتماد، معتمد وساري،
     معاد للتصحيح، مرفوض، منسحب، غير نشط أو مؤرشف — وما هو قائم فعلًا في النظام
     وله معنى مختلف يُظهر باسمه: معتمد ولم يسرِ بعد، ومعتمد ومعه تعديل ينتظر القرار. */
  const STATES = {
    approved: { code: 'approved', label: 'معتمد وساري', icon: '✅', tone: 'ok', hint: 'نافذ الآن على نطاقه' },
    scheduled: { code: 'scheduled', label: 'معتمد — يبدأ لاحقًا', icon: '🗓️', tone: 'info', hint: 'اعتُمد وتاريخ سريانه في المستقبل' },
    change_pending: { code: 'change_pending', label: 'معتمد — وتعديل بانتظار الاعتماد', icon: '⏳', tone: 'gold', hint: 'الإصدار الحالي معتمد وساري، ومعه مسودة تنتظر القرار' },
    pending: { code: 'pending', label: 'بانتظار الاعتماد', icon: '⏳', tone: 'gold', hint: 'أُرسل ولم يُبت فيه بعد' },
    pending_manager: { code: 'pending_manager', label: 'بانتظار تحويل الأمين', icon: '↪️', tone: 'gold', hint: 'اقتراح مساعد ينتظر أن يحوّله أمين الخدمة إلى الأب الكاهن' },
    pending_priest: { code: 'pending_priest', label: 'بانتظار اعتماد الأب الكاهن', icon: '⏳', tone: 'gold', hint: 'وصل إلى الأب الكاهن ولم يُبت فيه بعد' },
    draft: { code: 'draft', label: 'مسودة', icon: '📝', tone: 'gold', hint: 'محفوظ ولم يُرسل للاعتماد' },
    returned: { code: 'returned', label: 'معاد للتصحيح', icon: '↩️', tone: 'warn', hint: 'عاد لصاحبه بسبب مكتوب' },
    rejected: { code: 'rejected', label: 'مرفوض', icon: '⛔', tone: 'bad', hint: 'رُفض نهائيًا' },
    cancelled: { code: 'cancelled', label: 'منسحب', icon: '🚫', tone: 'muted', hint: 'سحبه صاحبه' },
    missing: { code: 'missing', label: 'لم يُسجَّل', icon: '❔', tone: 'muted', hint: 'لا إصدار ولا قيمة مسجلة بعد' },
    locked: { code: 'locked', label: 'مقفل', icon: '🔒', tone: 'muted', hint: 'بدأ الترم — التعديل يمر بطلب اعتماد' },
    inactive: { code: 'inactive', label: 'غير نشط أو مؤرشف', icon: '📦', tone: 'muted', hint: 'خارج التشغيل ومحفوظ للسجل' },
    subject: { code: 'subject', label: 'خاضع للاعتماد', icon: '⚖️', tone: 'gold', hint: 'لا يُطبَّق إلا باعتماد الأب الكاهن' },
    no_approval: { code: 'no_approval', label: 'لا يحتاج اعتمادًا', icon: 'ℹ️', tone: 'info', hint: 'يُطبَّق عند الحفظ وفق صلاحياته' }
  };
  /* ما يظهر في مفتاح الحالات الافتراضي: حالات الاعتماد التي تظهر على شاشات المركز */
  const LEGEND_STATES = ['approved', 'scheduled', 'change_pending', 'pending', 'draft', 'returned', 'rejected', 'cancelled', 'missing', 'locked'];
  const STATE_ORDER = Object.keys(STATES);

  /* موضع القيمة في الزمن: المعمول به الآن، أو مقترح لم يُعتمد */
  const POSITION_LABELS = { effective: 'القيمة المعمول بها', proposed: 'قيمة مقترحة' };

  /* خرائط الحالات المخزَّنة الفعلية إلى حالات العرض — لا حالة تخزين جديدة */
  const TERM_STATE_MAP = { missing: 'missing', draft: 'draft', change_pending: 'change_pending', approved: 'approved', scheduled: 'scheduled', locked: 'locked' };
  const REQUEST_STATE_MAP = { draft: 'draft', submitted: 'pending', returned: 'returned', approved: 'approved', rejected: 'rejected', cancelled: 'cancelled' };
  const SETTINGS_DRAFT_STATE_MAP = { pending_manager: 'pending_manager', pending_priest: 'pending_priest', approved: 'approved', rejected: 'rejected' };

  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, String(key ?? ''));
  const fromMap = (map, status) => (status === undefined || status === null || status === '') ? null
    : (own(map, status) ? { ...STATES[map[String(status)]], rawStatus: String(status) } : null);
  const registryEntry = key => (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.get === 'function')
    ? SettingsRegistry.get(key) : null;
  const termSettings = () => (typeof TermSettings !== 'undefined' ? TermSettings : null);

  function toMillis(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value?.toMillis === 'function') { try { return value.toMillis(); } catch (_) { return null; } }
    if (value instanceof Date) return value.getTime();
    const parsed = Date.parse(String(value).length <= 10 ? `${value}T00:00:00` : value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  /* مصدر مفتاح سجل. مفتاح غير معرّف أو بنوع غير معروف يخرج «غير مصنفة» لا تخمينًا */
  function sourceOf(key) {
    const entry = key === undefined || key === null || key === '' ? null : registryEntry(key);
    const code = entry && own(KIND_TO_SOURCE, entry.kind) ? KIND_TO_SOURCE[entry.kind] : 'unclassified';
    return { ...SOURCES[code], key: String(key ?? ''), valueLabel: (entry && entry.label) || '' };
  }

  /* مصدر حقل داخل إصدار ترم: محسوبة أو يدوية، وما ليس منهما غير مصنفة */
  function termFieldSource(field) {
    const name = String(field ?? '');
    const code = TERM_COMPUTED_FIELDS.includes(name) ? 'computed'
      : TERM_MANUAL_FIELDS.includes(name) ? 'manual' : 'unclassified';
    const labels = (termSettings() && termSettings().FIELD_LABELS) || {};
    return { ...SOURCES[code], field: name, valueLabel: own(labels, name) ? labels[name] : '' };
  }

  /* حالة إصدار بعينه من حقله هو: مسودة، أو معتمد بحسب تاريخ سريانه */
  function stateOfVersion(record, now = Date.now()) {
    if (!record || typeof record !== 'object') return null;
    if (record.status === 'draft') return { ...STATES.draft, rawStatus: 'draft' };
    if (record.status === 'approved') {
      const at = toMillis(record.effectiveFrom);
      /* معتمد بلا تاريخ سريان لم يبدأ أثره: يُعرض معتمدًا يبدأ لاحقًا لا ساريًا */
      return { ...((at !== null && at <= now) ? STATES.approved : STATES.scheduled), rawStatus: 'approved' };
    }
    return null;
  }

  function versionsOf(termId) {
    const ts = termSettings();
    if (!ts || typeof ts.versionsFor !== 'function') return [];
    try { return ts.versionsFor(termId) || []; } catch (_) { return []; }
  }

  function versionRecord(termId, version) {
    if (version === undefined || version === null) return null;
    if (typeof version === 'object') return version;
    const wanted = Number(version);
    return versionsOf(termId).find(item => Number(item && item.version) === wanted) || null;
  }

  /* حالة الترم ككل: من TermSettings.statusOf — إصدار نافذ ومعه مسودة تقول الاثنين */
  function stateOfTerm(termId) {
    const ts = termSettings();
    if (!ts || typeof ts.statusOf !== 'function') return null;
    try { return fromMap(TERM_STATE_MAP, ts.statusOf(termId)); } catch (_) { return null; }
  }

  /* حالة طلب اعتماد (approvalRequests.status) */
  function stateOfRequest(status) { return fromMap(REQUEST_STATE_MAP, status); }

  /* حالة اقتراح إعدادات (settingsDrafts.status) */
  function stateOfSettingsDraft(status) { return fromMap(SETTINGS_DRAFT_STATE_MAP, status); }

  /* حالة مفتاح سجل: اقتراح مفتوح يحال بحالته، ومفاتيح النظام بيد النظام،
     وما يحتاج اعتمادًا يُقال حالته من اعتماد الترم إن عُلم، وإلا قيل إنه خاضع للاعتماد */
  function stateOfKey(key, context = {}) {
    const entry = registryEntry(key);
    if (!entry) return null;
    if (context.proposal) return stateOfSettingsDraft(context.proposal.status);
    if (Array.isArray(entry.editableBy) && entry.editableBy.includes('system')) {
      return { ...STATES.approved, hint: 'يديره النظام نفسه مع كل حفظ' };
    }
    if (entry.approvalRequired) {
      if (context.termApproved === true) return { ...STATES.approved };
      if (context.termApproved === false) return { ...STATES.pending };
      return { ...STATES.subject };
    }
    return { ...STATES.no_approval };
  }

  /* الاقتراح المفتوح لمفتاح ما كما يراه هذا المستخدم: من SettingsDraft.pendingFor،
     قراءة فقط. لا اقتراح يُخترع: لا طلب مفتوح، لا قيمة مقترحة. */
  function proposalOf(key, user) {
    if (typeof SettingsDraft === 'undefined' || typeof SettingsDraft.pendingFor !== 'function') return null;
    let list = [];
    try { list = SettingsDraft.pendingFor(user) || []; } catch (_) { return null; }
    const hit = list.find(item => item && String(item.key) === String(key));
    return hit ? { state: stateOfSettingsDraft(hit.status), proposedValue: hit.value, item: hit } : null;
  }

  /* القيمة المعمول بها: تُمرَّر صراحة، وإلا تُقرأ من الإصدار المحدد أو النافذ،
     أو من إعدادات السجل. قراءة فقط، وبلا افتراض عند تعذّر المصدر. */
  function resolveEffectiveValue(context) {
    if (context.effectiveValue !== undefined) return context.effectiveValue;
    const ts = termSettings();
    const termId = context.termId;
    const field = context.field;
    if (ts && termId !== undefined && termId !== null && termId !== '' && field !== undefined) {
      try {
        const record = versionRecord(termId, context.version)
          || (typeof ts.currentVersion === 'function' ? ts.currentVersion(termId) : null);
        return record ? record[field] : undefined;
      } catch (_) { return undefined; }
    }
    const settings = (typeof AppData !== 'undefined' && AppData && typeof AppData.settings === 'object') ? AppData.settings : null;
    return settings && context.key !== undefined ? settings[context.key] : undefined;
  }

  /* التوصيف الموحد: المصدر والحالة والقيم وموضعها وإمكانية التحرير في كائن واحد.
     الأولوية للطلب أو الإصدار المحدد: فحالة القيمة من موضعها هي، لا من المفتاح. */
  function describe(context = {}) {
    const { key, field, termId, version, proposal, user } = context;
    const hasKey = key !== undefined && key !== null && key !== '';
    const source = hasKey ? sourceOf(key) : (field !== undefined ? termFieldSource(field) : null);
    const approved = context.termApproved;
    let state = null;
    let effectiveState = null;
    if (proposal) state = stateOfSettingsDraft(proposal.status);
    else if (version !== undefined && version !== null) state = stateOfVersion(versionRecord(termId, version) || (typeof version === 'object' ? version : null));
    else if (hasKey) state = stateOfKey(key, { termApproved: approved });
    else if (termId !== undefined && termId !== null && termId !== '') state = stateOfTerm(termId);
    /* حالة القيمة المعمول بها إن كانت غير حالة الاقتراح: النافذ معتمد والتعديل منتظر */
    if (hasKey && approved !== undefined) effectiveState = stateOfKey(key, { termApproved: approved });
    else if (hasKey && !proposal) effectiveState = state;

    const readOnly = !source || ['computed', 'legacy', 'unclassified'].includes(source.code);
    let editable = !readOnly;
    if (editable && user) {
      try {
        editable = hasKey
          ? (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.canEdit === 'function' ? SettingsRegistry.canEdit(key, user) : true)
          : Boolean(tsCanEdit(user));
      } catch (_) { editable = false; }
    }
    const proposedValue = context.proposedValue !== undefined ? context.proposedValue
      : (proposal ? proposal.proposedValue ?? proposal.value : undefined);
    return {
      source,
      state,
      effectiveState,
      effectiveValue: resolveEffectiveValue(context),
      proposedValue,
      label: context.label || (source && source.valueLabel) || (hasKey ? String(key) : String(field ?? '')),
      hint: [state && state.hint, source && source.hint].filter(Boolean).join(' · '),
      readOnly,
      editable
    };
  }
  function tsCanEdit(user) {
    const ts = termSettings();
    return Boolean(ts && typeof ts.canEdit === 'function' && ts.canEdit(user));
  }

  return {
    SOURCES, STATES, STATE_ORDER, LEGEND_STATES, POSITION_LABELS,
    KIND_TO_SOURCE, TERM_COMPUTED_FIELDS, TERM_MANUAL_FIELDS,
    TERM_STATE_MAP, REQUEST_STATE_MAP, SETTINGS_DRAFT_STATE_MAP,
    sourceOf, termFieldSource,
    stateOfVersion, stateOfTerm, stateOfRequest, stateOfSettingsDraft, stateOfKey,
    proposalOf, describe
  };
})();
