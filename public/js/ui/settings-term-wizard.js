/* ============================================================
   معالج الترم الجديد: أربع خطوات، والقيم تبدأ من إعدادات الترم المعتمد السابق.
   الخطوات: (١) بيانات الترم، (٢) المواد والمناهج، (٣) قواعد التشغيل، (٤) مراجعة واعتماد.
   كل خطوة تُحفظ قبل الانتقال، ولا يُعتمد ترم ناقص أو متعارض.
   لا رقم بديل لقيمة ناقصة: النقص يظهر ويُذكر، ولا يُملأ بتخمين.
   ============================================================ */
const TermWizard = (() => {
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const toast = (message, type) => { if (typeof showToast === 'function') showToast(message, type || 'info'); };
  const user = () => (typeof State !== 'undefined' ? State.currentUser : null);
  const mayEdit = () => (typeof TermSettings !== 'undefined' ? TermSettings.canEdit(user()) : false);
  const mayApprove = () => (typeof TermSettings !== 'undefined' ? TermSettings.canApprove(user()) : false);

  const STEPS = [
    { n: 1, key: 'data', title: 'بيانات الترم' },
    { n: 2, key: 'subjects', title: 'المواد والمناهج' },
    { n: 3, key: 'rules', title: 'قواعد التشغيل' },
    { n: 4, key: 'review', title: 'مراجعة واعتماد' }
  ];

  const TEXT_FIELDS = ['startDate', 'endDate', 'serviceDay', 'studyBook', 'termLabel', 'academicYear'];
  const NUMBER_FIELDS = ['attendancePercent', 'absencePercent', 'spiritualPercent', 'examEntryPercent',
    'yearWorksPercent', 'lessonsToPrepare', 'confessionTermMin', 'communionTermMin',
    'nonSubmissionMonths', 'noteDeadlineDay', 'lecturesPerWeek'];
  const REQUIRED_NUMBERS = ['attendancePercent', 'spiritualPercent', 'examEntryPercent', 'yearWorksPercent',
    'lessonsToPrepare', 'confessionTermMin', 'communionTermMin', 'nonSubmissionMonths', 'noteDeadlineDay'];

  const LABELS = {
    startDate: 'بداية الترم', endDate: 'نهاية الترم', serviceDay: 'يوم الخدمة',
    studyBook: 'الكتاب', termLabel: 'اسم الترم', academicYear: 'العام الدراسي',
    attendancePercent: 'نسبة الحضور %', absencePercent: 'نسبة الغياب %',
    spiritualPercent: 'نسبة النوتة الروحية المطلوبة %', examEntryPercent: 'نسبة الحضور المطلوبة لدخول الامتحان %',
    yearWorksPercent: 'نسبة أعمال السنة %', lessonsToPrepare: 'دروس التحضير في الترم',
    confessionTermMin: 'حد الاعتراف في الترم', communionTermMin: 'حد التناول في الترم',
    nonSubmissionMonths: 'شهور عدم التقديم للحرمان', noteDeadlineDay: 'آخر يوم لتسجيل النوتة',
    lecturesPerWeek: 'المحاضرات في الأسبوع', excludedWeeks: 'أسابيع مستثناة (إجازة)'
  };

  let state = null; /* { termId, step, values, restored } */
  /* ترم اعتُمد وتثبيت تواريخه في التقويم تعثّر: يُعرض زر إعادة المحاولة، ولا يُعاد الاعتماد */
  let pendingSync = null; /* { termId, record, activate } */
  const STORE_KEY = id => `khodam:term-wizard:${id}`;

  /* القيم تُحفظ على الجهاز وحده بين الخطوات: لا كتابة على Firestore قبل خطوة ٤ */
  function stash() {
    try {
      if (!state) return;
      window.localStorage.setItem(STORE_KEY(state.termId), JSON.stringify({ values: state.values, step: state.step, changeReason: state.changeReason || '', effectiveFrom: state.effectiveFrom || '', at: new Date().toISOString() }));
    } catch (_) { /* التخزين المحلي قد يكون مغلقًا */ }
  }
  function unstash(termId) {
    try {
      const raw = window.localStorage.getItem(STORE_KEY(termId));
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }
  function clearStash(termId) {
    try { window.localStorage.removeItem(STORE_KEY(termId)); } catch (_) {}
  }
  /* لا تُفقد القيم لو أُغلقت الصفحة قبل المراجعة */
  function guardUnload(event) {
    if (!state) return undefined;
    event.preventDefault();
    event.returnValue = '';
    return '';
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', guardUnload);
  }

  const catalog = () => (typeof TermSettings !== 'undefined' ? TermSettings.catalog() : []);
  const termOf = id => catalog().find(term => String(term.id) === String(id)) || null;

  /* القيم المناظرة من الترم المعتمد السابق لنفس الكتاب، ثم قيم هذا الترم، بلا أي رقم مخترع */
  function prefill(termId) {
    const term = termOf(termId);
    if (!term) return {};
    const book = String(term.studyBook || '');
    const previous = catalog()
      .filter(item => String(item.id) !== String(termId) && String(item.studyBook || '') === book)
      .map(item => ({ term: item, version: TermSettings.currentVersion(item.id) }))
      .filter(entry => entry.version)
      .sort((a, b) => String(b.term.startDate || '').localeCompare(String(a.term.startDate || '')))[0];
    const fromPrevious = previous ? { ...previous.version } : {};
    const own = typeof TermSettings.valuesForEditor === 'function' ? TermSettings.valuesForEditor(termId, term) : {};
    const values = {};
    [...TEXT_FIELDS, ...NUMBER_FIELDS].forEach(key => {
      if (key === 'startDate' || key === 'endDate' || key === 'serviceDay') {
        values[key] = (own[key] !== undefined && own[key] !== null && own[key] !== '') ? own[key] : (term[key] || '');
        return;
      }
      const source = (fromPrevious[key] !== undefined && fromPrevious[key] !== null && fromPrevious[key] !== '')
        ? fromPrevious[key]
        : (own[key] !== undefined ? own[key] : '');
      values[key] = source === null ? '' : source;
    });
    values.studyBook = term.studyBook || fromPrevious.studyBook || '';
    values.termLabel = term.termLabel || term.term || fromPrevious.termLabel || '';
    values.academicYear = term.academicYear || fromPrevious.academicYear || '';
    /* الأسابيع المستثناة تخص تواريخ هذا الترم وحده: لا تُورَث من الترم السابق */
    values.excludedWeeks = Array.isArray(own.excludedWeeks) ? own.excludedWeeks.slice() : [];
    if (values.lecturesPerWeek === '' || values.lecturesPerWeek === undefined) {
      values.lecturesPerWeek = (typeof TermSettings !== 'undefined' && TermSettings.LECTURES_PER_WEEK_DEFAULT) || 2;
    }
    values.termId = String(term.id);
    return values;
  }

  function start(termId) {
    const term = termOf(termId);
    if (!term) return toast('الترم غير موجود في تقويم الترمات', 'error');
    const stored = unstash(String(termId));
    const values = { ...prefill(termId) };
    /* القيم المحفوظة على الجهاز تُستعاد، لكن الفارغ منها لا يمحو قيمة الترم:
       الحقل الفاضي في المحفوظ معناه «مااتعبّاش»، لا «امسح اللي في الترم». */
    Object.entries((stored && stored.values) || {}).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined) return;
      if (Array.isArray(value) && value.length === 0) return;
      values[key] = value;
    });
    state = { termId: String(termId), step: (stored && stored.step) || 1, values, restored: Boolean(stored), changeReason: (stored && stored.changeReason) || '', effectiveFrom: (stored && stored.effectiveFrom) || '' };
    if (stored) toast('رجعت قيم المعالج المحفوظة على جهازك', 'info');
    return refresh();
  }

  /* بداية جديدة: يمسح ما على الجهاز ويعيد القيم من الترم المعتمد السابق */
  function restart() {
    if (!state) return;
    clearStash(state.termId);
    state = { termId: state.termId, step: 1, values: prefill(state.termId), restored: false, changeReason: '', effectiveFrom: '' };
    refresh();
  }

  function refresh() {
    if (typeof renderApp === 'function') renderApp();
  }

  /* الترم اللي بدأ: القفل شغال، والتعديل يمر بسبب مكتوب مع المسودة */
  const midTermLocked = () => {
    if (!state || typeof TermSettings === 'undefined' || typeof TermSettings.isLocked !== 'function') return false;
    try { return Boolean(TermSettings.isLocked(state.termId)); } catch { return false; }
  };
  const changeReason = () => String(state?.changeReason || '').trim();

  /* تاريخ السريان: التعديل بعد بداية الترم يسري من تاريخ لاحق، لا بأثر رجعي.
     الحقل يظهر في الخطوة ٤ فقط، والقيمة تُمرَّر مع الاعتماد. */
  const tomorrowIso = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  function setEffectiveFrom(value) {
    if (!state) return;
    state.effectiveFrom = String(value || '');
    stash();
    refreshApprovalButtons();
  }

  /* الأزرار تتفعّل بمجرد اكتمال السبب وتاريخ السريان، من غير إعادة رسم تفقد المؤشر */
  function refreshApprovalButtons() {
    if (typeof document === 'undefined') return;
    const ready = canApproveNow();
    document.querySelectorAll('#termWizard [onclick*="saveOnce"], #termWizard [onclick*="approve"]').forEach(button => {
      button.disabled = !ready;
    });
  }

  function setChangeReason(value) {
    if (!state) return;
    state.changeReason = String(value || '');
    refreshApprovalButtons();
  }

  function setField(key, value) {
    if (!state) return;
    if (key === 'excludedWeeks') {
      /* تاريخ أو أكثر مفصولًا بفاصلة أو مسافة؛ غير الصالح يُهمل ولا يُخزّن */
      state.values.excludedWeeks = String(value || '')
        .split(/[\s,،]+/)
        .map(part => part.trim().slice(0, 10))
        .filter(part => /^\d{4}-\d{2}-\d{2}$/.test(part));
      stash();
      return;
    }
    if (NUMBER_FIELDS.includes(key)) {
      state.values[key] = value === '' ? '' : Number(value);
      if (key === 'attendancePercent' && Number.isFinite(state.values[key])) state.values.absencePercent = 100 - state.values[key];
      if (key === 'absencePercent' && Number.isFinite(state.values[key])) state.values.attendancePercent = 100 - state.values[key];
      stash();
      return;
    }
    state.values[key] = value;
    stash();
  }

  function weeks() {
    if (!state || typeof TermSettings === 'undefined') return 0;
    const { startDate, endDate, serviceDay, excludedWeeks } = state.values;
    return TermSettings.weeksBetween(startDate, endDate, serviceDay || 'السبت', excludedWeeks || []);
  }
  function perWeek() {
    return (typeof TermSettings !== 'undefined' && typeof TermSettings.lecturesPerWeekOf === 'function')
      ? TermSettings.lecturesPerWeekOf(state?.values || {}) : 2;
  }

  /* النقص والتعارض: قائمتان صريحتان، ولا اعتماد وفيه واحدة منهما */
  function checks() {
    const missing = [];
    const conflicts = [];
    if (!state) return { missing, conflicts };
    const values = state.values;
    ['startDate', 'endDate', 'serviceDay', 'studyBook', 'termLabel'].forEach(key => {
      if (!String(values[key] ?? '').trim()) missing.push(LABELS[key]);
    });
    REQUIRED_NUMBERS.forEach(key => {
      const value = values[key];
      if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value))) missing.push(LABELS[key]);
    });
    const start = values.startDate ? Date.parse(`${String(values.startDate).slice(0, 10)}T00:00:00`) : NaN;
    const end = values.endDate ? Date.parse(`${String(values.endDate).slice(0, 10)}T00:00:00`) : NaN;
    if (Number.isFinite(start) && Number.isFinite(end) && end < start) conflicts.push('نهاية الترم قبل بدايته');
    const computed = weeks();
    if (values.startDate && values.endDate && computed === 0) conflicts.push('لا يحل يوم الخدمة بين التاريخين');
    if (Number.isFinite(Number(values.attendancePercent)) && Number.isFinite(Number(values.absencePercent))
      && Number(values.attendancePercent) + Number(values.absencePercent) !== 100) {
      conflicts.push('الحضور والغياب لا يساويان 100%');
    }
    ['attendancePercent', 'spiritualPercent', 'examEntryPercent', 'yearWorksPercent'].forEach(key => {
      const value = Number(values[key]);
      if (Number.isFinite(value) && (value < 0 || value > 100)) conflicts.push(`${LABELS[key]} خارج المدى 0–100`);
    });
    if (Number.isFinite(Number(values.lessonsToPrepare)) && computed > 0 && Number(values.lessonsToPrepare) > computed) {
      conflicts.push('دروس التحضير أكثر من أسابيع الترم');
    }
    if (midTermLocked() && !changeReason()) conflicts.push('سبب التعديل مطلوب: الترم بدأ، والتعديل يمر للأب الكاهن بسبب مكتوب');
    if (midTermLocked()) {
      const from = Date.parse(`${String(state.effectiveFrom || '').slice(0, 10)}T00:00:00`);
      if (!state.effectiveFrom) conflicts.push('تاريخ السريان مطلوب: التعديل بعد بداية الترم يسري من تاريخ لاحق');
      else if (!Number.isFinite(from) || from <= Date.now()) conflicts.push('تاريخ السريان يجب أن يكون في المستقبل، لا بأثر رجعي');
    }
    return { missing, conflicts };
  }

  const canApproveNow = () => {
    const { missing, conflicts } = checks();
    return missing.length === 0 && conflicts.length === 0;
  };

  /* الكتابة الوحيدة: مسودة الترم عند خطوة المراجعة. يستخدمها الإرسال والاعتماد،
     فلا يبقى مسار اعتماد يطلب مسودة مالهاش طريق تتكتب. */
  function writeDraft({ deferSettings = false } = {}) {
    if (!state) return Promise.reject(new Error('لا يوجد ترم مفتوح في المعالج'));
    const { missing, conflicts } = checks();
    if (missing.length || conflicts.length) {
      toast('لا تُحفظ مسودة ناقصة: راجع القيم الناقصة أو المتعارضة في الخطوة ٤', 'error');
      return Promise.reject(new Error('incomplete'));
    }
    if (!mayEdit()) {
      toast('إعداد الترم لأمين الخدمة أو الأب الكاهن', 'error');
      return Promise.reject(new Error('forbidden'));
    }
    const options = midTermLocked()
      ? { reason: changeReason(), effectiveFrom: `${String(state.effectiveFrom).slice(0, 10)}T00:00:00` }
      : {};
    /* الأب الكاهن بيكتب ويعتمد في نفس الضغطة: مفيش طلب اعتماد على نفسه */
    if (mayApprove()) options.noRequest = true;
    /* الاعتماد في نفس الضغطة يكتب الإعدادات مرة واحدة بعد نجاح الاعتماد،
       فلا تُرفع نسخة الإعدادات مرتين لعملية واحدة. */
    if (deferSettings) options.deferSettings = true;
    let saved;
    try {
      saved = TermSettings.saveDraft(state.termId, state.values, user(), options);
    } catch (error) {
      toast(error.message || 'تعذّر الحفظ', 'error');
      return Promise.reject(error);
    }
    return Promise.resolve(saved.write).then(() => saved);
  }

  /* الأمين: مسودة واحدة تروح للأب الكاهن */
  function saveOnce() {
    if (!state) return Promise.resolve(false);
    return writeDraft().then(() => {
      clearStash(state.termId);
      toast('✅ حُفظت مسودة واحدة للترم، ووصلت إلى الأب الكاهن للاعتماد', 'success');
      state = null;
      refresh();
      return true;
    }).catch(error => {
      if (error && !['incomplete', 'forbidden'].includes(error.message)) toast(error?.message || 'تعذّر حفظ المسودة', 'error');
      return false;
    });
  }

  function saveStep() {
    if (!state) return Promise.resolve(false);
    if (!mayEdit()) { toast('إعداد الترم لأمين الخدمة أو الأب الكاهن', 'error'); return Promise.resolve(false); }
    let saved;
    try {
      saved = TermSettings.saveDraft(state.termId, state.values, user(), midTermLocked() ? { reason: changeReason() } : {});
    } catch (error) {
      toast(error.message || 'تعذّر الحفظ', 'error');
      return Promise.resolve(false);
    }
    return Promise.resolve(saved.write).then(() => {
      toast(`✅ حُفظت الخطوة ${state.step} من إعداد الترم`, 'success');
      return true;
    }).catch(error => {
      toast(error?.message || 'تعذّر حفظ الخطوة', 'error');
      return false;
    });
  }

  function next() {
    if (!state) return;
    if (state.step >= 4) return;
    /* لا كتابة قبل خطوة المراجعة: القيم تنتقل في الذاكرة، والمسودة الواحدة تُحفظ هناك */
    state.step = Math.min(4, state.step + 1);
    stash();
    refresh();
  }

  function prev() {
    if (!state) return;
    state.step = Math.max(1, state.step - 1);
    refresh();
  }

  function close() { state = null; refresh(); }

  /* الاعتماد ينقل «الترم النشط» إليه (settings.activeTermId). لو فيه ترم نشط
     تاني، النقل مش بيقع في صمت: بنقول أي ترم هيبقى النشط وأي ترم هيخرج منه. */
  let switchConfirmed = false;
  function otherActiveTerm(termId) {
    const active = String((typeof AppData !== 'undefined' && AppData.settings ? AppData.settings.activeTermId : '') || '');
    if (!active || active === String(termId)) return null;
    const catalog = Array.isArray(AppData.settings?.termCatalog) ? AppData.settings.termCatalog : [];
    const term = catalog.find(item => item && String(item.id) === active);
    if (!term) return null;
    return { id: active, label: [term.studyBook, term.termLabel || term.term, term.academicYear].filter(Boolean).join(' — ') || active };
  }

  /* حارس أخير: ما دامت الشاشة مفتوحة على ترم، لا يُعتمد ترم آخر */
  function approve() {
    if (!state) return;
    if (!mayApprove()) return toast('اعتماد الترم للأب الكاهن وحده', 'error');
    const { missing, conflicts } = checks();
    if (missing.length || conflicts.length) {
      return toast(`لا يُعتمد الترم وفيه ${missing.length ? `${missing.length} قيمة ناقصة` : ''}${missing.length && conflicts.length ? ' و' : ''}${conflicts.length ? `${conflicts.length} تعارض` : ''}. راجع الخطوة ٤.`, 'error');
    }
    if (typeof TermSettings === 'undefined' || typeof TermSettings.approve !== 'function') return toast('مسار الاعتماد غير متاح الآن', 'error');
    /* ترم نشط آخر: الاعتماد هيحوّل النشاط له، فالقرار يُقال بجملته قبل الكتابة */
    const previous = otherActiveTerm(state.termId);
    if (previous && !switchConfirmed) {
      const nextInfo = [state.values?.studyBook, state.values?.termLabel, state.values?.academicYear].filter(Boolean).join(' — ') || String(state.termId);
      if (typeof showModal === 'function') {
        showModal(`<h3>الاعتماد هيغيّر الترم النشط</h3>
          <div class="info-msg mt-2">الترم النشط دلوقتي: <strong>${Helpers.escapeHtml(previous.label)}</strong>. لو اعتمدت، النشاط هينتقل إلى <strong>${Helpers.escapeHtml(nextInfo)}</strong>، وكل السجلات الجديدة اللي مش مربوطة بكتاب ترم تاني هتتحفظ عليه.</div>
          <div class="modal-actions mt-2">
            <button type="button" class="btn btn-gold" onclick="TermWizard.approveAnyway()">اعتمد وانقل النشاط</button>
            <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
          </div>`);
      }
      return;
    }
    switchConfirmed = false;
    let result;
    /* سبب الاعتماد يُكتب دائمًا: قاعدة إنشاء نسخة معتمدة تشترط directApprovalReason
       غير فارغ، وقاعدة التعديل تقبله على مسار direct_final. وبلا سبب كان الاعتماد
       يُرفض بـ permission-denied بلا أن يقول السبب. */
    const options = midTermLocked()
      ? { reason: changeReason(), effectiveFrom: `${String(state.effectiveFrom).slice(0, 10)}T00:00:00` }
      : { directReason: 'اعتماد الأب الكاهن لإعداد الترم' };
    /* الاعتماد = كتابة + اعتماد في خطوة واحدة: المسودة تُكتب من قيم المعالج
       الحالية ثم تُعتمد، فلا يبقى اعتماد بلا مسودة. */
    const termId = state.termId;
    return writeDraft({ deferSettings: true }).then(() => {
      let approved;
      try { approved = TermSettings.approve(termId, user(), options); }
      catch (error) { return toast(error.message || 'تعذّر الاعتماد', 'error'); }
      return Promise.resolve(approved?.write).then(() => {
        clearStash(termId);
        toast('✅ اعتُمد إعداد الترم وسرى على دارسي هذا الكتاب', 'success');
        /* الاعتماد وقع فعلًا. تعثّر تثبيت التواريخ في التقويم بعده لا يُعرض كأن
           الاعتماد فشل: رسالة منفصلة، وزر إعادة محاولة للتواريخ وحده. */
        const sync = approved?.syncState;
        pendingSync = (sync && sync.ok === false)
          ? { termId: String(termId), record: approved.record, activate: approved.activate !== false }
          : null;
        if (pendingSync) toast('اعتُمد الترم، لكن تواريخه لم تُثبَّت في تقويم الترمات. اضغط «إعادة تثبيت التواريخ» لإتمامها.', 'warning');
        state = null;
        refresh();
      }).catch(error => toast(error?.message || 'تعذّر الاعتماد', 'error'));
    }).catch(error => {
      if (error && !['incomplete', 'forbidden'].includes(error.message)) toast(error?.message || 'تعذّر الحفظ قبل الاعتماد', 'error');
    });
  }

  /* إعادة تثبيت التواريخ وحدها بعد اعتماد نجح: لا تُكتب نسخة جديدة ولا يُعاد الاعتماد */
  function retrySync() {
    if (!pendingSync) return;
    const target = pendingSync;
    if (typeof TermSettings === 'undefined' || typeof TermSettings.retrySync !== 'function') return toast('مسار تثبيت التواريخ غير متاح الآن', 'error');
    return Promise.resolve(TermSettings.retrySync(target.record, { activate: target.activate }))
      .then(() => {
        pendingSync = null;
        toast('✅ ثُبِّتت تواريخ الترم في تقويم الترمات', 'success');
        refresh();
      })
      .catch(error => toast(error?.message || 'لم تُثبَّت التواريخ بعد — أعد المحاولة', 'error'));
  }

  /* ---------------- العرض ---------------- */
  function renderPicker() {
    const terms = catalog();
    const rows = terms.map(term => {
      const id = String(term.id);
      const status = TermSettings.statusOf(id);
      const draft = TermSettings.draftVersion(id);
      const current = TermSettings.currentVersion(id);
      const label = status === 'approved' ? 'معتمد' : status === 'change_pending' ? 'تعديل بانتظار الاعتماد'
        : status === 'draft' ? 'مسودة' : status === 'scheduled' ? 'معتمد — يبدأ لاحقًا' : status === 'locked' ? 'مقفل' : 'لم يُسجَّل';
      const fallbackBadge = `<span class="badge ${status === 'approved' ? 'badge-success' : status === 'draft' || status === 'change_pending' ? 'badge-warning' : 'badge-info'}">${esc(label)}</span>`;
      const stateBadge = (typeof UI !== 'undefined' && typeof UI.termStateBadge === 'function')
        ? UI.termStateBadge(id, fallbackBadge)
        : fallbackBadge;
      const action = mayEdit()
        ? `<button type="button" class="btn btn-gold btn-sm" onclick="TermWizard.start('${esc(id)}')">${draft ? 'كمّل المسودة المفتوحة' : (current ? 'إصدار جديد بالمعالج' : 'إعداد الترم')}</button>`
        : '<span class="text-muted">—</span>';
      const openDraft = draft ? '<div><small class="text-muted">فيه مسودة مفتوحة للترم ده — كمّلها أو اطلب اعتمادها</small></div>' : '';
      return `<tr>
        <td>${esc(term.studyBook || '—')}</td>
        <td>${esc(term.termLabel || term.term || '—')}</td>
        <td>${esc(term.startDate || '—')}</td>
        <td>${stateBadge}</td>
        <td>${action}${openDraft}</td>
      </tr>`;
    }).join('');
    /* اعتماد نجح وتثبيت تواريخه تعثّر: تحذير صريح وزر إعادة محاولة، لا شاشة خطأ */
    const syncWarning = pendingSync ? `<div class="info-msg mt-2">⚠️ الترم <strong>${esc((termOf(pendingSync.termId) || {}).termLabel || pendingSync.termId)}</strong> اعتُمد، وتواريخه لم تُثبَّت بعد في تقويم الترمات. <button type="button" class="btn btn-outline btn-sm" onclick="TermWizard.retrySync()">إعادة تثبيت التواريخ</button></div>` : '';
    return `<div class="card mb-2" id="termWizard">
      <div class="card-title">🧭 ترم جديد في أربع خطوات</div>
      <div class="gold-line"></div>
      <div class="text-muted">بيانات الترم، ثم المواد والمناهج، ثم قواعد التشغيل، ثم مراجعة واعتماد. يبدأ المعالج من القيم المعتمدة في الترم السابق، ولا يُعتمد ترم فيه قيمة ناقصة أو تعارض.</div>${syncWarning}
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>الكتاب</th><th>الترم</th><th>البداية</th><th>الحالة</th><th>المعالج</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">لا ترمات في تقويم الترمات بعد.</td></tr>'}</tbody>
      </table></div>
    </div>`;
  }

  const input = (key, type, extra = '') => `<div class="form-group"><label>${esc(LABELS[key])}</label>
    <input type="${type}" id="wiz_${key}" value="${esc(state.values[key] ?? '')}" ${extra}
      oninput="TermWizard.setField('${key}', this.value)"></div>`;

  function renderStep() {
    const step = STEPS.find(item => item.n === state.step) || STEPS[0];
    if (step.key === 'data') {
      return `<div class="form-grid">
        ${input('startDate', 'date')}
        ${input('endDate', 'date')}
        <div class="form-group"><label>${esc(LABELS.serviceDay)}</label>
          <select id="wiz_serviceDay" onchange="TermWizard.setField('serviceDay', this.value)">
            ${(TermSettings.SERVICE_DAYS || []).map(day => `<option ${day === state.values.serviceDay ? 'selected' : ''}>${esc(day)}</option>`).join('')}
          </select></div>
        ${input('studyBook', 'text')}
        ${input('termLabel', 'text')}
        ${input('academicYear', 'text')}
        ${input('lecturesPerWeek', 'number', 'min="1" max="7" step="1"')}
        <div class="form-group"><label>${esc(LABELS.excludedWeeks)}</label>
          <input type="text" id="wiz_excludedWeeks" value="${esc((state.values.excludedWeeks || []).join('، '))}"
            placeholder="2027-01-16، 2027-02-13" oninput="TermWizard.setField('excludedWeeks', this.value)">
          <small class="text-muted">تواريخ أيام خدمة لا تُحتسب (إجازة). تُخصم من الأسابيع ومن الأسبوع الحالي.</small></div>
      </div>
      <div class="info-msg mt-2">عدد الأسابيع محسوب من التواريخ ويوم الخدمة: ${ArCount.label(weeks(), 'term')} — ${weeks()} أسبوعًا، و${TermSettings.lecturesFor(weeks(), perWeek())} محاضرة (${perWeek()} في الأسبوع). لا تُكتب هذه الأرقام يدويًا.</div>`;
    }
    if (step.key === 'subjects') {
      const book = String(state.values.studyBook || '');
      /* مواد الترم = منهجه المسجَّل إن وُجد، وإلا كل المواد النشطة. الشاشة تقول
         أي مادة داخلة وأي مادة مسقوطة، ومكان التعديل — ولا تعدّل هي. */
      const chosen = (typeof TermSettings !== 'undefined' && typeof TermSettings.curriculumSelection === 'function')
        ? TermSettings.curriculumSelection(state.termId) : null;
      const inTerm = chosen ? new Set(chosen.map(String)) : null;
      /* مصفوفة المادة × الكتاب: المادة قد تكون داخلة في الترم وموقوفة لكتاب واحد */
      const matrix = (typeof TermSettings !== 'undefined' && typeof TermSettings.curriculumMatrixOf === 'function')
        ? (TermSettings.curriculumMatrixOf(state.termId) || {}) : {};
      const library = (Array.isArray(AppData?.subjects) ? AppData.subjects : [])
        .filter(subject => !book || !Array.isArray(subject.books) || !subject.books.length || subject.books.includes(book));
      const included = library.filter(subject => !inTerm || inTerm.has(String(subject.value || subject.id || subject.label || '')));
      const excluded = library.filter(subject => inTerm && !inTerm.has(String(subject.value || subject.id || subject.label || '')));
      const row = (subject, isIn) => {
        const key = String(subject.value || subject.id || subject.label || '');
        const offBooks = Object.keys(matrix[key] || {}).filter(book => matrix[key][book] === false);
        return `<tr>
        <td>${esc(subject.label || '—')}</td>
        <td>${isIn ? '<span class="badge badge-success">داخلة في الترم</span>' : '<span class="badge badge-warning">مسقوطة من الترم</span>'}</td>
        <td>${offBooks.length ? esc(offBooks.join('، ')) : '—'}</td>
        <td>${esc((subject.books || []).join('، ') || '—')}</td>
        <td>${esc(subject.examQuestions ?? '—')}</td>
        <td>${subject.countInTotal !== false ? 'نعم' : 'لا'}</td>
      </tr>`;
      };
      const rows = [...included.map(subject => row(subject, true)), ...excluded.map(subject => row(subject, false))].join('');
      const summary = inTerm
        ? `${included.length} مادة داخلة في منهج هذا الترم${excluded.length ? `، و${excluded.length} مسقوطة` : '، ولا مادة مسقوطة'}`
        : 'لم يُسجَّل منهج لهذا الترم بعد، فكل المواد النشطة داخلة فيه';
      return `<div class="info-msg">${esc(summary)}.</div>
        <div class="table-wrap mt-2"><table class="table-responsive-cards">
          <thead><tr><th>المادة</th><th>الموقف من الترم</th><th>موقوفة لهذا الكتاب</th><th>الكتب</th><th>أسئلة الامتحان</th><th>داخل المجموع</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="6">لا مواد مطابقة لكتاب هذا الترم.</td></tr>'}</tbody>
        </table></div>
        <div class="info-msg mt-2">المواد لا تُضاف ولا تُسقط من هنا. مكان التعديل: <strong>إعدادات النظام ← المناهج والمواد ← مناهج الترمات</strong> (اختيار مواد كل ترم)، وإضافة مادة للمكتبة من <strong>المواد الدراسية</strong>. المادة المسقوطة لا تظهر في جدول امتحانات الترم ولا في إدخال الدرجات ولا في النتيجة.</div>`;
    }
    if (step.key === 'rules') {
      /* خمسة حقول ظاهرة، والباقي مطويّ: الخطوة شاشة واحدة لا صفحة طويلة */
      return `<div class="form-grid">
        ${input('attendancePercent', 'number', 'min="0" max="100"')}
        ${input('spiritualPercent', 'number', 'min="0" max="100"')}
        ${input('examEntryPercent', 'number', 'min="0" max="100"')}
        ${input('yearWorksPercent', 'number', 'min="0" max="100"')}
        ${input('lessonsToPrepare', 'number', 'min="0"')}
      </div>
      <div class="info-msg mt-2">الحضور والغياب وجهان لرقم واحد: تعديل الحضور يضبط الغياب على ١٠٠ ناقصه (الغياب الآن ${esc(state.values.absencePercent)}%).</div>
      <details class="wizard-more mt-2">
        <summary>تفاصيل النوتة والمواعيد (${5} حقول)</summary>
        <div class="form-grid mt-2">
          ${input('absencePercent', 'number', 'min="0" max="100"')}
          ${input('confessionTermMin', 'number', 'min="0"')}
          ${input('communionTermMin', 'number', 'min="0"')}
          ${input('nonSubmissionMonths', 'number', 'min="0"')}
          ${input('noteDeadlineDay', 'number', 'min="1" max="31"')}
        </div>
      </details>`;
    }
    const { missing, conflicts } = checks();
    const rows = [...TEXT_FIELDS, ...NUMBER_FIELDS].map(key => {
      const value = state.values[key];
      const shown = value === '' || value === null || value === undefined ? '<span class="badge badge-danger">ناقص</span>' : esc(value);
      return `<tr><td>${esc(LABELS[key])}</td><td>${shown}</td></tr>`;
    }).join('') + `<tr><td>${esc(LABELS.excludedWeeks)}</td><td>${(state.values.excludedWeeks || []).length
      ? esc((state.values.excludedWeeks || []).join('، ')) + ` <small class="text-muted">(${ArCount.label(weeks(), 'term')} بعد الخصم)</small>`
      : 'لا شيء'}</td></tr>`;
    const problems = [
      ...missing.map(label => `<li>ناقص: ${esc(label)}</li>`),
      ...conflicts.map(text => `<li>تعارض: ${esc(text)}</li>`)
    ].join('');
    const reasonField = midTermLocked()
      ? `<div class="form-grid mt-2">
          <div class="form-group"><label>سبب التعديل (مطلوب — الترم بدأ)</label>
            <textarea id="wizardChangeReason" rows="2" oninput="TermWizard.setChangeReason(this.value)">${esc(state.changeReason || '')}</textarea>
          </div>
          <div class="form-group"><label>تاريخ السريان (مطلوب — من الغد فأبعد)</label>
            <input type="date" id="wizardEffectiveFrom" min="${tomorrowIso()}" value="${esc(state.effectiveFrom || '')}" onchange="TermWizard.setEffectiveFrom(this.value)">
            <small class="text-muted">التعديل يسري من هذا التاريخ فقط، ولا يغيّر نتائج أو سياسات عدّت.</small>
          </div>
        </div>`
      : '';
    return `<div class="table-wrap"><table><tbody>${rows}</tbody></table></div>
      ${reasonField}
      ${problems ? `<div class="notice-item notice-danger mt-2">
        <div class="notice-title">لا يُعتمد الترم الآن</div>
        <ul class="notice-text" style="margin:0;padding-inline-start:18px">${problems}</ul>
      </div>` : `<div class="notice-item notice-muted mt-2"><div class="notice-title">جاهز للاعتماد</div><div class="notice-text">كل القيم مكتملة ولا تعارض بينها.</div></div>`}
      <div class="info-msg mt-2">${mayApprove()
        ? 'الاعتماد للأب الكاهن: يُثبِّت الإصدار ويسري على دارسي هذا الكتاب، ويُسجَّل اسمه وتاريخه في الإصدار.'
        : 'هذا الملخص يُحفظ كمسودة، ويصل إلى الأب الكاهن للاعتماد. لا زر اعتماد لمن لا يملكه.'}</div>`;
  }

  function render() {
    if (!state) return renderPicker();
    const step = STEPS.find(item => item.n === state.step) || STEPS[0];
    const term = termOf(state.termId);
    const bar = STEPS.map(item => `<span class="wizard-step ${item.n === state.step ? 'active' : item.n < state.step ? 'done' : ''}">
      <span class="wizard-num">${item.n}</span> ${esc(item.title)}</span>`).join('');
    const footer = `<div class="flex gap-1 mt-2" style="flex-wrap:wrap;align-items:center">
      <button type="button" class="btn btn-outline btn-sm" onclick="TermWizard.close()">إغلاق</button>
      <button type="button" class="btn btn-outline btn-sm" onclick="TermWizard.restart()">ابدأ من جديد</button>
      ${state.step > 1 ? '<button type="button" class="btn btn-outline btn-sm" onclick="TermWizard.prev()">السابق</button>' : ''}
      ${state.step < 4 ? '<button type="button" class="btn btn-primary btn-sm" onclick="TermWizard.next()">حفظ والانتقال</button>' : ''}
      ${state.step === 4 && mayApprove() ? `<button type="button" class="btn btn-gold btn-sm" ${canApproveNow() ? '' : 'disabled'} onclick="TermWizard.approve()">اعتماد الترم</button>` : ''}
      ${state.step === 4 && mayEdit() && !mayApprove() ? `<button type="button" class="btn btn-primary btn-sm" ${canApproveNow() ? '' : 'disabled'} onclick="TermWizard.saveOnce()">حفظ مسودة واحدة وإرسالها للاعتماد</button>` : ''}
    </div>`;
    return `<div class="card mb-2" id="termWizard">
      <div class="card-title">🧭 إعداد ${esc(term ? (term.termLabel || term.term || '') : '')} — ${esc(term?.studyBook || '')}</div>
      <div class="gold-line"></div>
      <div class="wizard-bar">${bar}</div>
      <div class="info-msg mt-2">${state.step === 4
        ? (mayApprove()
          ? 'الاعتماد هو الخطوة الوحيدة هنا: يثبّت الإصدار ويسري على دارسي هذا الكتاب. ولو أغلقت قبل الاعتماد، قيمك تفضل محفوظة على جهازك.'
          : 'هيتم حفظ مسودة واحدة للترم، وتوصل إلى الأب الكاهن للاعتماد. لا يُطبَّق شيء على الدارسين قبل اعتماده.')
        : 'لم يُحفظ بعد — القيم محفوظة على جهازك لحد خطوة المراجعة، ولو أغلقت الصفحة ترجع لها.'}</div>
      <div class="mt-2">${renderStep()}</div>
      ${footer}
    </div>`;
  }

  /* الضغطة الصريحة الثانية: بعد ما المستخدم شاف الترم النشط القديم والجديد */
  function approveAnyway() {
    switchConfirmed = true;
    if (typeof closeModal === 'function') closeModal();
    return approve();
  }

  return { render, start, restart, close, next, prev, setField, setChangeReason, setEffectiveFrom, approve, approveAnyway, saveOnce, retrySync, checks, weeks, midTermLocked, isOpen: () => Boolean(state), state: () => state, pendingSync: () => pendingSync };
})();
