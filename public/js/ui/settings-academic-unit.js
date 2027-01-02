/* ============================================================
   الوحدة ١: الإدارة الأكاديمية.
   الدفعة كيان: أربعة ترمات بتواريخها، ولكل موضع كتابه من دورة الكتب.
   الترم هو وحدة التشغيل (المنهج والسياسات والجدول)، والدفعة تجمعه.

   الشاشة تعرض ولا تكرّر الكتابة: تواريخ الترم تُكتب في محرّر الترمات أو المعالج،
   والأرقام (الأسابيع، المحاضرات، الأسبوع الحالي) تُحسب من التواريخ ويوم الخدمة.
   الترمات القديمة المسطحة تُقرأ كدفعة مشتقة من عامها بلا ترحيل.
   ============================================================ */
const SettingsAcademic = (() => {
  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const toast = (message, type) => { if (typeof showToast === 'function') showToast(message, type || 'info'); };
  const canEdit = () => (typeof canEditSystemSettings === 'function' ? canEditSystemSettings() : false);
  const isReviewer = () => {
    try {
      const current = (typeof State !== 'undefined') ? State.currentUser : null;
      return typeof TermSettings !== 'undefined' && typeof TermSettings.canApprove === 'function' ? Boolean(TermSettings.canApprove(current)) : false;
    } catch { return false; }
  };
  const when = value => {
    if (!value) return '—';
    if (typeof Helpers !== 'undefined' && typeof Helpers.formatDateTime === 'function') return Helpers.formatDateTime(value);
    return String(value);
  };
  /* التاريخ بالحروف العربية: النطاق يُقرأ صحيحًا داخل سطر عربي */
  const day = value => {
    if (!value) return '—';
    if (typeof DateFmt !== 'undefined' && typeof DateFmt.arabic === 'function') return DateFmt.arabic(value);
    if (typeof DateFmt !== 'undefined' && typeof DateFmt.dmy === 'function') return DateFmt.dmy(value);
    return String(value).slice(0, 10);
  };

  const catalog = () => (Array.isArray(settings().termCatalog) ? settings().termCatalog.filter(term => term && term.id) : []);
  /* الترم يُقرأ بمعرّفه، وبمعرّف قديم محفوظ في aliases، وبالمعرّف المحسوب من
     بياناته — فترم تغيّرت بياناته قبل تثبيت المعرّف مايفقدش مراجعه. */
  const termById = id => {
    const key = String(id || '');
    if (!key) return null;
    const list = catalog();
    return list.find(term => String(term.id) === key)
      || list.find(term => Array.isArray(term.aliases) && term.aliases.some(alias => String(alias) === key))
      || list.find(term => termRowId(term) === key)
      || null;
  };
  /* نفس مصدر المركز: ترم واحد للشاشة كلها */
  const activeId = () => (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.currentTerm === 'function')
    ? (SettingsCentre.currentTerm()?.id || '')
    : ((typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
      ? AttendanceEngine.currentTermKey() : (settings().activeTermId || ''));
  const activeTerm = () => termById(activeId());

  /* اختيار الشاشة: الدفعة والترم. يبدأ من الترم الجاري ثم أول دفعة. */
  const _sel = { batchId: '', termId: '' };
  const batches = () => (typeof AcademicBatches !== 'undefined' ? AcademicBatches.list() : []);

  function currentBatch() {
    const list = batches();
    if (!list.length) return null;
    if (_sel.batchId) {
      const chosen = list.find(batch => String(batch.id) === String(_sel.batchId));
      if (chosen) return chosen;
    }
    /* الدفعة اللي فيها الترم الجاري قبل أول دفعة في القائمة */
    const running = activeTerm();
    if (running) {
      const owner = typeof AcademicBatches !== 'undefined' ? AcademicBatches.ofTerm(running.id) : null;
      if (owner) return owner;
      const holder = list.find(batch => batch.termIds.some(id => String(id) === String(running.id)));
      if (holder) return holder;
    }
    const live = list.find(batch => batch.termIds.map(termById).filter(Boolean).some(term => phase(term).key === 'current'));
    return live || list[0];
  }

  function selectedTerm() {
    const batch = currentBatch();
    if (_sel.termId) {
      const chosen = termById(_sel.termId);
      if (chosen) return chosen;
    }
    const running = activeTerm();
    if (running && (!batch || batch.termIds.some(id => String(id) === String(running.id)))) return running;
    const first = batch && batch.termIds.length ? termById(batch.termIds[0]) : null;
    return first || running || null;
  }

  /* حالة الترم من تواريخه: لم يبدأ، جارٍ، انتهى */
  function phase(term) {
    if (!term) return { key: 'none', label: 'لا يوجد ترم', tone: 'warning' };
    const start = term.startDate ? Date.parse(`${String(term.startDate).slice(0, 10)}T00:00:00`) : null;
    const end = term.endDate ? Date.parse(`${String(term.endDate).slice(0, 10)}T23:59:59`) : null;
    const now = Date.now();
    if (Number.isFinite(end) && now > end) return { key: 'past', label: 'منتهٍ', tone: 'info' };
    if (Number.isFinite(start) && now >= start) return { key: 'current', label: 'نشط', tone: 'success' };
    if (Number.isFinite(start)) return { key: 'upcoming', label: 'قادم', tone: 'gold' };
    return { key: 'nodates', label: 'لم تُحدد', tone: 'warning' };
  }

  const approvedValues = id => {
    if (typeof TermSettings === 'undefined' || !id) return {};
    try {
      const list = TermSettings.versionsFor(id).filter(item => item && item.status === 'approved');
      return list.sort((a, b) => Number(b.version) - Number(a.version))[0] || {};
    } catch { return {}; }
  };
  const excludedOf = id => approvedValues(id).excludedWeeks || [];
  const perWeekOf = id => (typeof TermSettings !== 'undefined' && typeof TermSettings.lecturesPerWeekOf === 'function')
    ? TermSettings.lecturesPerWeekOf(approvedValues(id)) : 2;

  function weeksOf(term) {
    if (!term || typeof TermSettings === 'undefined') return 0;
    return TermSettings.weeksBetween(term.startDate, term.endDate, term.serviceDay || 'السبت', excludedOf(term.id));
  }
  function weekLabel(term) {
    if (!term || typeof TermSettings === 'undefined' || typeof TermSettings.weekStateFor !== 'function') return '—';
    const state = TermSettings.weekStateFor({ ...term, excludedWeeks: excludedOf(term.id) });
    if (state.label === 'لم يبدأ') return '— يُحسب بعد بدء الترم';
    if (state.label === 'انتهى') return `انتهى — ${state.total} أسبوعًا`;
    return `الأسبوع ${state.week} من ${state.total}`;
  }

  /* المحاضرات المنفَّذة فعلاً: من سجلات الحضور لنفس الترم، لا من التواريخ.
     بلا سجلات نرجع null، والشاشة تقول «غير متاح» بدل رقم مخترع. */
  function deliveredLectures(term) {
    if (!term) return null;
    const records = (typeof AppData !== 'undefined' && Array.isArray(AppData.attendance)) ? AppData.attendance : [];
    const mine = records.filter(record => record && record.type !== 'visitation' && String(record.termId || '') === String(term.id));
    if (!mine.length) return null;
    const slots = new Set();
    mine.forEach(record => {
      if (record.week === undefined || record.week === null) return;
      slots.add(`${record.week}-${Number(record.lecture) === 2 ? 2 : 1}`);
    });
    return slots.size || null;
  }

  /* ---------------- جدول الدفعات: كل الدفعات وحالتها محسوبة من تواريخ ترماتها ---------------- */
  /* الدارسون على سنة الدفعة: الدارس بيحمل سنة الالتحاق نصًا لا معرّف دفعة،
     فالسنة هي الرابط الوحيد بينه وبين الدفعة. لذلك صفّان بنفس السنة يحملان
     نفس الدارسين — وده اللي بيكشف التكرار. */
  const studentBatchYear = student => {
    const s = student || {};
    return String(s.enrolmentBatch || s.originalBatchYear || s.batchYear || s.classGroup || '');
  };
  function studentsOnYear(year) {
    const key = String(year || '').trim();
    if (!key) return [];
    return (typeof AppData !== 'undefined' && Array.isArray(AppData.students) ? AppData.students : [])
      .filter(student => student && student.archived !== true && String(student.status || '') !== 'خريج'
        && studentBatchYear(student).trim() === key);
  }

  function batchRow(batch) {
    const terms = batch.termIds.map(termById).filter(Boolean);
    const starts = terms.map(term => String(term.startDate || '')).filter(Boolean).sort();
    const ends = terms.map(term => String(term.endDate || '')).filter(Boolean).sort();
    const phases = terms.map(term => phase(term).key);
    const state = phases.includes('current') ? 'نشطة'
      : (phases.includes('upcoming') ? 'قادمة'
        : (terms.length && phases.every(key => key === 'past') ? 'مقفولة' : 'بلا تواريخ'));
    const tone = state === 'نشطة' ? 'success' : (state === 'مقفولة' ? 'info' : (state === 'قادمة' ? 'gold' : 'warning'));
    const chosen = _sel.batchId && String(_sel.batchId) === String(batch.id);
    const students = studentsOnYear(batch.academicYear).length;
    /* الأزرار كلها في عمود الإجراءات: اختيار، وتعديل، وحذف للدفعة الصريحة وحدها.
       المشتقة زرّها «تعديل» بيحوّلها دفعة صريحة، فمافيش زر بيكتب حاجة ممنوعة. */
    const actions = [
      `<button type="button" class="btn btn-ghost btn-sm" onclick="SettingsAcademic.selectBatch('${esc(batch.id)}')">${chosen ? '✓ مختارة' : 'اختيار'}</button>`,
      `<button type="button" class="btn btn-outline btn-sm" onclick="SettingsAcademic.openBatchModal('${esc(batch.id)}')">تعديل</button>`,
      batch.derived ? '' : `<button type="button" class="btn btn-ghost btn-sm" onclick="SettingsAcademic.deleteBatch('${esc(batch.id)}')">حذف</button>`
    ].filter(Boolean).join(' ');
    return `<tr style="${chosen ? 'background:rgba(0,0,0,0.03)' : ''}">
      <td style="font-weight:600">${esc(batch.name)}${batch.derived ? ' <small class="text-muted">(مشتقة)</small>' : ''}
        <div><small class="text-muted"><code>${esc(batch.id)}</code>${batch.academicYear ? ` · ${esc(batch.academicYear)}` : ''}</small></div></td>
      <td>${esc(ArCount.number(terms.length))}</td>
      <td>${esc(ArCount.number(students))}</td>
      <td>${esc(starts.length ? day(starts[0]) : '—')}</td>
      <td>${esc(ends.length ? day(ends[ends.length - 1]) : '—')}</td>
      <td><span class="badge badge-${tone}">${esc(state)}</span></td>
      <td style="width:1%">${actions}</td>
    </tr>`;
  }

  function batchTable() {
    const list = batches();
    const loose = (typeof AcademicBatches !== 'undefined' && typeof AcademicBatches.unattached === 'function') ? AcademicBatches.unattached() : [];
    return `<div class="card mb-2" id="academicBatchTable">
      <div class="card-head">
        <div><div class="card-title">🏛️ إدارة الدفعات</div></div>
        <div><span class="badge badge-gold">${esc(ArCount.label(list.length, 'batch'))}</span></div>
      </div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>الدفعة</th><th>عدد الترمات</th><th>الدارسون</th><th>تاريخ البداية</th><th>تاريخ النهاية</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>${list.map(batchRow).join('') || '<tr><td colspan="7">لا دفعات بعد.</td></tr>'}</tbody>
      </table></div>
      <div class="flex gap-1 mt-2">
        <button type="button" class="btn btn-primary btn-sm" onclick="SettingsAcademic.openBatchModal('')">➕ إضافة دفعة جديدة</button>
        ${_sel.batchId ? `<button type="button" class="btn btn-outline btn-sm" onclick="SettingsAcademic.openBatchModal('${esc(_sel.batchId)}')">تعديل الدفعة</button>` : ''}
      </div>
      ${list.some(item => !item.termIds.length) ? '<div class="notice-item notice-warn mt-2"><div class="notice-title">دفعة بلا ترمات</div><div class="notice-text">فيه دفعة محفوظة بلا ترمات، فما بتحمل ترمًا ولا ترمًا جاريًا. اربطها بترماتها من «تعديل الدفعة».</div></div>' : ''}
      ${loose.length ? `<div class="footnote mt-2">${esc(ArCount.number(loose.length))} ترم مش داخل في أي دفعة صريحة، بيتقرأ في دفعته المشتقة: ${esc(loose.map(term => term.termLabel || term.id).join('، '))}</div>` : ''}
    </div>`;
  }

  /* ---------------- بيانات الالتحاق (V5.0) ----------------
     دفعة التسجيل وكتاب البداية على الدارس: منهما تُشتق دورته وكتابه الحالي.
     الدارسون القدامى يُستنتج لهم، والشاشة تُفتح للمراجعة ولا تحفظ بلا تأكيد. */
  function enrolmentCard() {
    if (!canEdit() && !isReviewer()) return '';
    const students = (typeof AppData !== 'undefined' && Array.isArray(AppData.students) ? AppData.students : [])
      .filter(student => student && student.archived !== true && String(student.status || '') !== 'خريج');
    if (!students.length) return '';
    const missingEntry = students.filter(student => !String(student.entryBook || '')).length;
    const missingBatch = students.filter(student => !String(student.enrolmentBatch || student.originalBatchYear || '')).length;
    /* الشرح الطويل يُشال من شاشات الأقسام، فالحقائق هنا شارات قصيرة */
    const facts = [
      `<span class="badge badge-gold">${esc(ArCount.label(students.length, 'student'))}</span>`,
      missingEntry ? `<span class="badge badge-warning">${esc(ArCount.number(missingEntry))} بلا كتاب بداية</span>` : '<span class="badge badge-success">كتاب البداية مسجَّل للجميع</span>',
      missingBatch ? `<span class="badge badge-info">${esc(ArCount.number(missingBatch))} بلا دفعة صريحة</span>` : ''
    ].filter(Boolean).join(' ');
    return `<div class="card mb-2" id="academicEnrolmentCard">
      <div class="card-head">
        <div><div class="card-title">🎓 بيانات الالتحاق</div></div>
        <div>${facts}</div>
      </div>
      <div class="gold-line"></div>
      <div class="table-actions mt-2">
        <button type="button" class="btn btn-gold btn-sm" onclick="EnrolmentReviewUI.open()">🔍 مراجعة بيانات الالتحاق</button>
      </div>
    </div>`;
  }

  /* ---------------- الحفظ: مسار واحد مع الاعتماد ---------------- */
  async function persist(key, value, reason) {
    if (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.submit === 'function') {
      const result = await SettingsDraft.submit({ key, value, reason });
      return result.mode;
    }
    if (typeof SettingsStore === 'undefined') throw new Error('مخزن الإعدادات غير متاح.');
    await SettingsStore.set(key, value, { expectedVersion: SettingsStore.currentVersion(settings()) });
    return 'direct';
  }

  /* ---------------- بطاقتا الترمين جنب بعض (V5.0) ----------------
     كل بطاقة ترم واحد: تواريخه، أسابيعه، لقاءاته، كتبه، منهجه، معلموه،
     امتحاناته، وموقف اعتماده. كل رقم محسوب من التواريخ والبيانات، وما لا
     نعرفه يُقال عنه «—» أو لا يُعرض. */
  function pairTerms() {
    const batch = currentBatch();
    const pool = (batch ? batch.termIds.map(termById).filter(Boolean) : catalog());
    const startOf = term => {
      const at = Date.parse(`${String(term?.startDate || '').slice(0, 10)}T00:00:00`);
      return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
    };
    const endOf = term => Date.parse(`${String(term?.endDate || '').slice(0, 10)}T23:59:59`);
    const sorted = pool.slice().sort((a, b) => startOf(a) - startOf(b));
    const now = Date.now();
    const picked = [];
    const runningIndex = sorted.findIndex(term => {
      const start = startOf(term);
      const end = endOf(term);
      return Number.isFinite(start) && Number.isFinite(end) && now >= start && now <= end;
    });
    if (runningIndex >= 0) picked.push(...sorted.slice(runningIndex, runningIndex + 2));
    else {
      const nextIndex = sorted.findIndex(term => startOf(term) > now);
      picked.push(...(nextIndex >= 0 ? sorted.slice(nextIndex, nextIndex + 2) : sorted.slice(-2)));
    }
    /* الترم المختار من الشريط يظهر أولًا، ولو كان خارج الترمين المحسوبين */
    const chosen = selectedTerm();
    if (chosen && !picked.some(term => String(term.id) === String(chosen.id))) {
      picked.unshift(chosen);
      picked.splice(2);
    }
    return picked.filter(Boolean);
  }

  /* ---------------- إنشاء الترم وتعديل بياناته ----------------
     محرّر الترمات كان في الشاشة القديمة، ومركز الإعدادات حلّ محلها، فبقيت
     الشاشة الجديدة تعرض ترمات موجودة ولا تُنشئ ترمًا — فماكانش ممكن يبدأ ترم
     على قاعدة فاضية. القاعدة: الترم يُكتب هنا في تقويم الترمات، وإعداداته
     (النسب والمنهج والأسابيع) تُعتمد من المعالج كما كانت، والاعتماد هو الذي
     يجعله الترم النشط. */
  const TERM_LABELS = ['الترم الأول', 'الترم الثاني', 'الترم الثالث', 'الترم الرابع'];
  const SERVICE_DAYS = (typeof TermSettings !== 'undefined' && Array.isArray(TermSettings.SERVICE_DAYS) && TermSettings.SERVICE_DAYS.length)
    ? TermSettings.SERVICE_DAYS
    : ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

  function termRowId(row) {
    return encodeURIComponent(`${String(row.academicYear || '').trim()}::${String(row.studyBook || '').trim()}::${String(row.termLabel || '').trim()}`);
  }

  /* صف ترم من مدخلات الشاشة، يُفحص في مكان واحد حتى يُختبر وحده */
  function termCandidate(input = {}, currentCatalog = [], helpers = (typeof Helpers !== 'undefined' ? Helpers : null)) {
    const studyBook = String(input.studyBook || '').trim();
    const academicYear = String(input.academicYear || '').trim();
    const termLabel = String(input.termLabel || '').trim();
    const startDate = String(input.startDate || '').slice(0, 10);
    const endDate = String(input.endDate || '').slice(0, 10);
    const serviceDay = String(input.serviceDay || '').trim();
    const errors = [];
    if (!studyBook) errors.push('اختر كتاب الترم');
    if (!academicYear) errors.push('اكتب العام الدراسي');
    if (!TERM_LABELS.includes(termLabel)) errors.push('اختر اسم الترم');
    if (!startDate || !endDate) errors.push('اكتب تاريخي البداية والنهاية');
    else if (startDate > endDate) errors.push('تاريخ البداية يجب أن يسبق تاريخ النهاية');
    if (!serviceDay) errors.push('اختر يوم الخدمة');
    const id = termRowId({ academicYear, studyBook, termLabel });
    if (!errors.length && helpers) {
      /* كتاب الترم يجب أن يكون من كتب ترمه: الأول والثالث ← ١ أو ٣، الثاني والرابع ← ٢ أو ٤ */
      const number = helpers.termNumber({ termLabel, startDate });
      const check = helpers.checkBookForTerm(studyBook, number, null);
      if (!check.ok) errors.push(check.message);
    }
    /* التكرار يُفحص بالحقول: العام + الكتاب + اسم الترم. المعرّف ثابت لا يتغيّر
       مع التعديل، فمقارنته كانت هتسمح بترمين متطابقين بعد إعادة تسمية. */
    const sameTerm = term => String(term.studyBook || '').trim() === studyBook
      && String(term.academicYear || '').trim() === academicYear
      && String(term.termLabel || '').trim() === termLabel;
    if (!errors.length && (Array.isArray(currentCatalog) ? currentCatalog : [])
      .some(term => term && String(term.id) !== String(input.id || '') && sameTerm(term))) {
      errors.push('هذا الكتاب وهذا الترم مسجّلان بالفعل في التقويم');
    }
    if (errors.length) return { ok: false, errors, id, row: null };
    return {
      ok: true, errors: [], id,
      row: { id, studyBook, academicYear, termLabel, startDate, endDate, serviceDay, active: Boolean(input.active) }
    };
  }

  function termToolbar() {
    if (!canEdit() && !isReviewer()) return '';
    const list = catalog();
    const chosen = selectedTerm();
    return `<div class="card mb-2" id="academicTermCalendar">
      <div class="card-head">
        <div><div class="card-title">📅 تقويم الترمات</div></div>
        <div><span class="badge badge-gold">${esc(ArCount.label(list.length, 'term'))}</span></div>
      </div>
      <div class="gold-line"></div>
      ${list.length ? '' : `<div class="notice-item notice-warn mt-2"><div class="notice-title">لا ترمات بعد</div><div class="notice-text">أضف أول ترم: الكتاب والعام والتاريخان ويوم الخدمة. بعده تُكمل إعداداته من بطاقته ويُعتمد، فيصير الترم النشط.</div></div>`}
      ${canEdit() ? `<div class="table-actions mt-2">
        <button type="button" class="btn btn-gold btn-sm" onclick="SettingsAcademic.openTermModal('')">＋ إضافة ترم</button>
        ${chosen ? `<button type="button" class="btn btn-outline btn-sm" onclick="SettingsAcademic.openTermModal('${esc(chosen.id)}')">تعديل بيانات ${esc(chosen.termLabel || chosen.id)}</button>` : ''}
      </div>` : `<div class="footnote mt-2">تقويم الترمات يُكتب من حساب الأب الكاهن أو المطوّر. تقدر تراجع وتاعتمد الترم من بطاقته تحت.</div>`}
    </div>`;
  }

  function openTermModal(termId) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    if (typeof showModal !== 'function') return;
    const existing = termId ? termById(termId) : null;
    const books = (typeof Helpers !== 'undefined' && typeof Helpers.getStudyBooks === 'function') ? Helpers.getStudyBooks() : [];
    /* اقتراحات العام الدراسي بصيغته المتعارف عليها في الخدمة: «2026 / 2027».
       مايصحّش نستعمل قوائم «السنة الدراسية» (الصفوف) — دي بتاعة نموذج الدارس. */
    const thisYearNumber = new Date().getFullYear();
    const thisYear = `${thisYearNumber} / ${thisYearNumber + 1}`;
    const years = [...new Set([
      String(settings()?.serviceInfo?.academicYear || ''),
      `${thisYearNumber - 1} / ${thisYearNumber}`,
      thisYear,
      `${thisYearNumber + 1} / ${thisYearNumber + 2}`
    ].map(year => year.trim()).filter(Boolean))];
    const defaultYear = String(existing?.academicYear || settings()?.serviceInfo?.academicYear || thisYear);
    const book = String(existing?.studyBook || books[0] || '');
    const label = String(existing?.termLabel || TERM_LABELS[0]);
    const day = String(existing?.serviceDay || SERVICE_DAYS[0] || 'السبت');
    showModal(`<h3>${existing ? '✏️ تعديل بيانات الترم' : '📅 إضافة ترم'}</h3>
      <div class="info-msg">بيانات الترم تُكتب في تقويم الترمات. إعداداته — النسب والمنهج والأسابيع — تُعتمد بعدها من بطاقة الترم، والاعتماد هو الذي يجعله الترم النشط.</div>
      <div class="form-grid">
        <div class="form-group"><label>كتاب الترم (مرجع جدول الامتحانات والمنهج) *</label><select id="termBook">${books.map(item => `<option value="${esc(item)}" ${item === book ? 'selected' : ''}>${esc(item)}</option>`).join('')}</select></div>
        <div class="form-group"><label>العام الدراسي *</label><input type="text" id="termYear" list="termYearOptions" value="${esc(defaultYear)}" placeholder="2026 / 2027"><datalist id="termYearOptions">${years.map(year => `<option value="${esc(year)}"></option>`).join('')}</datalist></div>
        <div class="form-group"><label>اسم الترم *</label><select id="termName">${TERM_LABELS.map(item => `<option value="${esc(item)}" ${item === label ? 'selected' : ''}>${esc(item)}</option>`).join('')}</select></div>
        <div class="form-group"><label>يوم الخدمة *</label><select id="termDay">${SERVICE_DAYS.map(item => `<option value="${esc(item)}" ${item === day ? 'selected' : ''}>${esc(item)}</option>`).join('')}</select></div>
        <div class="form-group"><label>بداية الترم *</label><input type="date" id="termStart" value="${esc(existing?.startDate || '')}"></div>
        <div class="form-group"><label>نهاية الترم *</label><input type="date" id="termEnd" value="${esc(existing?.endDate || '')}"></div>
      </div>
      <div class="footnote mt-2">كتاب الترم بيحدد جدول امتحانات الترم ومنهجه — مش بيسجّل كتاب لأي دارس. كتاب كل دارس بيتحسب من دورته.</div>
      <div class="modal-actions">
        <button type="button" class="btn btn-gold" onclick="SettingsAcademic.saveTerm('${existing ? esc(existing.id) : ''}')">💾 ${existing ? 'حفظ التعديل' : 'إضافة الترم'}</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
  }

  async function saveTerm(termId) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const existing = termId ? termById(termId) : null;
    const check = termCandidate({
      id: existing ? existing.id : '',
      studyBook: document.getElementById('termBook')?.value || '',
      academicYear: document.getElementById('termYear')?.value || '',
      termLabel: document.getElementById('termName')?.value || '',
      serviceDay: document.getElementById('termDay')?.value || '',
      startDate: document.getElementById('termStart')?.value || '',
      endDate: document.getElementById('termEnd')?.value || '',
      active: existing ? existing.active === true : false
    }, catalog());
    if (!check.ok) return toast(`⚠️ ${check.errors[0]}`, 'error');
    /* المعرّف يُكتب مرة واحدة عند الإنشاء ولا يتغيّر أبدًا: تعديل العام أو الكتاب
       أو اسم الترم بيغيّر العرض فقط. لو تغيّرت البيانات، المعرّف المحسوب الجديد
       يُسجَّل اسمًا بديلًا حتى يظل أي مرجع قديم يفتح الترم. */
    const row = { ...(existing || {}), ...check.row, id: existing ? existing.id : check.row.id };
    if (existing && check.id !== existing.id) {
      row.aliases = [...new Set([...(Array.isArray(existing.aliases) ? existing.aliases : []), String(check.id)])];
    }
    const next = catalog()
      .filter(term => String(term.id) !== String(existing?.id || ''))
      .concat([row]);
    try {
      await persist('termCatalog', next, existing ? `تعديل بيانات ترم ${check.row.termLabel}` : `إضافة ترم ${check.row.termLabel} ${check.row.academicYear}`);
      if (typeof closeModal === 'function') closeModal();
      toast(existing ? '✅ حُفظ تعديل الترم' : '✅ أُضيف الترم — أكمل إعداداته من بطاقته ثم اعتمدها');
      if (typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ تعذر حفظ الترم', 'error');
    }
  }

  function termPicker() {
    const batch = currentBatch();
    const terms = batch ? batch.termIds.map(termById).filter(Boolean) : catalog();
    if (!terms.length) return '';
    const current = selectedTerm();
    return `<div class="term-picker">
      ${terms.map(term => `<button type="button" class="chip ${current && String(current.id) === String(term.id) ? 'navy on' : ''}" onclick="SettingsAcademic.selectTerm('${esc(term.id)}')">${esc(term.termLabel || term.id)}</button>`).join('')}
    </div>`;
  }

  function termPanel(term) {
    if (!term) return '';
    const state = phase(term);
    const batch = currentBatch();
    const position = batch ? batch.termIds.findIndex(id => String(id) === String(term.id)) + 1 : 0;
    const approved = (() => {
      if (typeof TermSettings === 'undefined' || typeof TermSettings.versionsFor !== 'function') return false;
      try { return TermSettings.versionsFor(term.id).some(item => item && item.status === 'approved'); } catch { return false; }
    })();
    const weeks = weeksOf(term);
    const perWeek = perWeekOf(term.id);
    const subjects = (typeof TermSettings !== 'undefined' && typeof TermSettings.curriculumOf === 'function')
      ? (TermSettings.curriculumOf(term.id) || []) : [];
    const teacherSubjects = new Set((AppData.servants || []).flatMap(servant => {
      const list = servant?.subjectSpecialty;
      return Array.isArray(list) ? list : (list ? [list] : []);
    }));
    const taught = subjects.filter(key => teacherSubjects.has(key)).length;
    const exams = (Array.isArray(AppData.examSchedules) ? AppData.examSchedules : [])
      .filter(record => record && String(record.termId || '') === String(term.id));
    const book = term.studyBook
      || (batch && typeof AcademicBatches !== 'undefined' && position > 0 ? AcademicBatches.bookForSlot(batch.id, position) : '');
    const snapshot = Boolean((settings().termSnapshots || {})[term.id]);
    /* شارة حالة الترم من النموذج الموحد، وبلا نموذج رُجع البديل القديم */
    const fallbackBadge = `<span class="chip ${approved ? 'ok' : 'gold'}">${approved ? 'معتمد' : 'مسودة'}</span>`;
    const termBadgeHtml = (typeof UI !== 'undefined' && typeof UI.termStateBadge === 'function')
      ? UI.termStateBadge(term.id, fallbackBadge)
      : fallbackBadge;
    const resultsPending = (AppData.students || []).reduce((sum, student) => sum + (Array.isArray(student?.academicTerms)
      ? student.academicTerms.filter(item => item && String(item.termId || '') === String(term.id)
        && ['under_review', 'pending_approval', 'correction_requested'].includes(item.resultStatus)).length
      : 0), 0);
    const checks = reviewChecks(term);
    const missing = checks.filter(item => !item.ok);
    const box = (label, value) => `<div><div class="pair-label">${esc(label)}</div><div class="pair-box">${esc(value)}</div></div>`;
    const row = (label, valueHtml) => `<div class="line"><span class="sub-note">${esc(label)}</span><b>${valueHtml}</b></div>`;
    const chipList = subjects.length
      ? `<div class="subject-chips">${subjects.map(key => `<span class="chip navy">${esc(key)}</span>`).join('')}</div>`
      : '<span class="text-muted">لم يُحدد</span>';
    return `<div class="card term-panel ${approved ? 'approved' : 'draft'}">
      <div class="card-head">
        <div>
          <div class="card-title">${navIconHtml('📅')} ${esc(term.termLabel || term.id)}</div>
          <div class="card-note">${esc(book || 'بلا كتاب مقرر')}${term.academicYear ? ` · ${esc(term.academicYear)}` : ''}</div>
        </div>
        ${termBadgeHtml}
      </div>
      <div class="gold-line"></div>
      <div class="pair-row">
        ${box('بداية الترم', day(term.startDate))}
        ${box('نهاية الترم', day(term.endDate))}
      </div>
      <div class="pair-row mt-2">
        ${box('عدد الأسابيع', weeks ? `${ArCount.number(weeks)} أسبوعًا` : '—')}
        ${box('المحاضرات في اللقاء', `${ArCount.number(perWeek)} محاضرات`)}
      </div>
      <div class="lines mt-2">
        ${row('يوم الخدمة', esc(term.serviceDay || 'السبت'))}
        ${row('الأسبوع الحالي', esc(weekLabel(term)))}
        ${row('الكتب المقررة', esc(book || '—'))}
        ${row('الامتحانات', exams.length ? esc(ArCount.label(exams.length, 'record')) : '<span class="text-muted">لا جدول منشور</span>')}
        ${row('معلمو المواد', subjects.length ? esc(`${ArCount.number(taught)} من ${ArCount.number(subjects.length)} معيّنون`) : '<span class="text-muted">لا مواد</span>')}
        ${row('النتائج', resultsPending ? `<span class="chip warn">${esc(ArCount.label(resultsPending, 'record'))} تحت الاعتماد</span>` : '<span class="text-muted">لا نتائج معلّقة</span>')}
        ${row('لقطة السياسات', snapshot ? '<span class="chip ok">محفوظة</span>' : '<span class="text-muted">غير محفوظة</span>')}
      </div>
      <div class="term-subjects">
        <div class="pair-label">منهج الترم</div>
        ${chipList}
      </div>
      ${missing.length ? `<div class="unit-gap">قبل الاعتماد: ${esc(missing.map(item => item.label).join(' · '))}</div>` : ''}
      <div class="footnote mt-2">${[
        term.startDate ? `أول لقاء: ${day(term.startDate)}` : '',
        term.endDate ? `آخر لقاء: ${day(term.endDate)}` : '',
        weeks ? `${ArCount.number(weeks)} لقاء` : ''
      ].filter(Boolean).map(esc).join(' · ') || 'التواريخ غير محددة'}</div>
      <div class="flex gap-1 mt-2">
        ${term ? `<button type="button" class="btn ${approved ? 'btn-outline' : 'btn-gold'} btn-sm" onclick="SettingsAcademic.reviewTerm('${esc(term.id)}')">${approved ? 'مراجعة الإعدادات' : 'استكمل الإعداد'}</button>` : ''}
        ${term && canEdit() ? (() => {
          const blockers = deleteBlockers(term);
          return blockers.length
            ? `<button type="button" class="btn btn-ghost btn-sm term-delete" disabled title="${esc(blockers.join(' · '))}">حذف الترم</button>`
            : `<button type="button" class="btn btn-ghost btn-sm term-delete" onclick="SettingsAcademic.deleteTerm('${esc(term.id)}')">حذف الترم</button>`;
        })() : ''}
      </div>
    </div>`;
  }

  function termPair() {
    const terms = pairTerms();
    if (!terms.length) return '<div class="card"><div class="info-msg">لا ترمات في هذه الدفعة بعد.</div></div>';
    return `<div class="term-pair">${terms.map(termPanel).join('')}</div>`;
  }

  /* ---------------- إغلاق الترم: على محرك التثبيت، وقرار الأب الكاهن ---------------- */
  function showCloseBlockers(term, gate) {
    const label = typeof RESULT_STATUSES !== 'undefined' ? RESULT_STATUSES : {};
    if (typeof showModal !== 'function') {
      toast(`لا يمكن إغلاق الترم: ${gate.count} دارسًا لم تُعتمد نتائجهم (TERM_HAS_UNAPPROVED_RESULTS)`, 'error');
      return gate;
    }
    const rows = (gate.unapproved || []).map(item => `<tr>
      <td>${esc(item.name || item.studentId)}</td>
      <td>${esc(item.studentId)}</td>
      <td>${esc(item.resultState || '')}</td>
      <td>${esc(label[item.resultStatus] || item.resultStatus || '—')}</td>
    </tr>`).join('');
    showModal(`<h3>لا يمكن إغلاق الترم ${term ? `— ${esc(term.termLabel || term.id)}` : ''}</h3>
      <div class="gold-line"></div>
      <div class="warn-msg">لا يُغلق الترم قبل اعتماد جميع نتائج دارسيه. رمز المنع: <b>TERM_HAS_UNAPPROVED_RESULTS</b> — ${esc(ArCount.number(gate.count))} دارسًا لم تُعتمد نتائجهم:</div>
      <div class="table-wrap mt-2"><table><thead><tr><th>الدارس</th><th>الكود</th><th>حالة النتيجة</th><th>الوصف</th></tr></thead><tbody>${rows || '<tr><td colspan="4">—</td></tr>'}</tbody></table></div>
      <div class="modal-actions mt-2"><button type="button" class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`, 'modal-lg');
    return gate;
  }

  function closeTerm() {
    const term = selectedTerm();
    if (!term) return toast('اختر ترمًا أولًا', 'error');
    if (!isReviewer()) return toast('إغلاق الترم قرار الأب الكاهن', 'error');
    if (typeof ResultEngine !== 'undefined' && typeof ResultEngine.termCloseGate === 'function') {
      const gate = ResultEngine.termCloseGate(term.id);
      if (!gate.ok) return showCloseBlockers(term, gate);
    }
    if (typeof showModal !== 'function') return;
    const frozen = Boolean((settings().termSnapshots || {})[term.id]);
    showModal(`<h3>إغلاق الترم</h3>
      <div class="info-msg mt-2">إغلاق ${esc(term.termLabel || term.id)} يثبّت نسخة إعداداته الحالية (السياسات والمنهج والكتب) على سجلاته، وما تتغيّرش بعد كده إلا بإصدار جديد معتمد.</div>
      ${frozen ? '<div class="notice-item notice-warn mt-2"><div class="notice-title">فيه نسخة مثبتة بالفعل</div><div class="notice-text">الإغلاق هيثبّت نسخة جديدة ويحفظ القديمة في سجل النسخ.</div></div>' : ''}
      <div class="modal-actions mt-2">
        <button type="button" class="btn btn-gold" onclick="SettingsAcademic.confirmCloseTerm('${esc(term.id)}')">تأكيد إغلاق الترم</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
  }

  function confirmCloseTerm(termId) {
    if (typeof closeModal === 'function') closeModal();
    if (!isReviewer()) return toast('إغلاق الترم قرار الأب الكاهن', 'error');
    if (typeof ResultEngine === 'undefined' || typeof ResultEngine.termCloseGate !== 'function') {
      return toast('محرك النتيجة غير محمّل — لا يمكن التحقق من اعتماد النتائج', 'error');
    }
    const gate = ResultEngine.termCloseGate(termId);
    if (!gate.ok) return showCloseBlockers(termById(termId), gate);
    if (typeof freezeTermSnapshot !== 'function') return toast('محرك التثبيت غير محمّل', 'error');
    /* الكتابة على محرك التثبيت القائم: لا نسخة ثانية من المنطق */
    return freezeTermSnapshot(termId);
  }

  /* ---------------- مراجعة شاملة: نفس شروط المعالج معروضة للقراءة ----------------
     العرض هنا لا يعتمد: الاعتماد من مكان واحد (خطوة المراجعة في المعالج). */
  function reviewChecks(term) {
    const batch = currentBatch();
    const out = [];
    const start = term?.startDate ? Date.parse(`${String(term.startDate).slice(0, 10)}T00:00:00`) : NaN;
    const end = term?.endDate ? Date.parse(`${String(term.endDate).slice(0, 10)}T00:00:00`) : NaN;
    const datesOk = Number.isFinite(start) && Number.isFinite(end) && end > start && Boolean(term?.serviceDay);
    out.push({ label: 'تواريخ الترم كاملة وصحيحة', ok: datesOk, note: datesOk ? `${day(term.startDate)} ← ${day(term.endDate)}` : 'ناقصة أو النهاية قبل البداية' });

    const weeks = weeksOf(term);
    out.push({ label: 'عدد الأسابيع محسوب من التواريخ', ok: weeks > 0, note: weeks > 0 ? `${ArCount.number(weeks)} أسبوعًا` : 'لا يحل يوم الخدمة بين التاريخين' });

    const curriculum = (term && typeof TermSettings !== 'undefined' && typeof TermSettings.curriculumOf === 'function') ? TermSettings.curriculumOf(term.id) : [];
    out.push({ label: 'منهج الترم ومواده محدد', ok: Array.isArray(curriculum) && curriculum.length > 0, note: Array.isArray(curriculum) && curriculum.length ? ArCount.label(curriculum.length, 'subject') : 'لم يُحدد منهج لهذا الترم' });

    const approved = (() => {
      if (!term || typeof TermSettings === 'undefined' || typeof TermSettings.versionsFor !== 'function') return false;
      try { return TermSettings.versionsFor(term.id).some(item => item && item.status === 'approved'); } catch { return false; }
    })();
    out.push({ label: 'سياسات الترم معتمدة', ok: approved, note: approved ? 'فيه إصدار معتمد' : 'لا إصدار معتمد بعد' });

    const cycle = batch && batch.cycleId && typeof SystemConfig !== 'undefined' && typeof SystemConfig.bookCycles === 'function'
      ? SystemConfig.bookCycles().find(item => String(item.id) === String(batch.cycleId)) : null;
    const position = batch ? batch.termIds.findIndex(id => String(id) === String(term?.id)) + 1 : 0;
    const book = cycle && position > 0 ? (cycle.books || [])[position - 1] : '';
    out.push({ label: 'دورة كتب مرتبطة بالدفعة وكتاب الموضع', ok: Boolean(cycle && book), note: cycle ? (book || 'الموضع بلا كتاب') : 'الدفعة بلا دورة كتب' });
    return out;
  }

  function reviewCard(term) {
    if (!term) return '';
    const checks = reviewChecks(term);
    const ready = checks.every(item => item.ok);
    return `<div class="card mb-2" id="academicReviewCard">
      <div class="card-head">
        <div><div class="card-title">✅ مراجعة شاملة لإعدادات الترم</div></div>
        <div><span class="badge badge-${ready ? 'success' : 'warning'}">${ready ? 'جاهز للاعتماد' : 'ناقص'}</span></div>
      </div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>الشرط</th><th>النتيجة</th><th>التفاصيل</th></tr></thead>
        <tbody>${checks.map(item => `<tr>
          <td>${item.ok ? '✅' : '⛔'} ${esc(item.label)}</td>
          <td><span class="badge badge-${item.ok ? 'success' : 'warning'}">${item.ok ? 'مكتمل' : 'ناقص'}</span></td>
          <td><small class="text-muted">${esc(item.note)}</small></td>
        </tr>`).join('')}</tbody>
      </table></div>
      <div class="flex gap-1 mt-2">
        ${canEdit() || isReviewer() ? `<button type="button" class="btn btn-gold btn-sm" onclick="SettingsAcademic.reviewTerm()">مراجعة واعتماد الترم</button>` : ''}
        ${isReviewer() ? `<button type="button" class="btn btn-outline btn-sm" onclick="SettingsAcademic.closeTerm()">🔒 إغلاق الترم</button>` : ''}
        <span class="text-muted" style="font-size:0.8rem">الاعتماد من خطوة المراجعة في المعالج، مرة واحدة.</span>
      </div>
    </div>`;
  }

  /* ---------------- سجل التعديلات: قراءة من نفس سجل التدقيق والطلبات ---------------- */
  function changeLogCard() {
    const logs = (typeof AppData !== 'undefined' && Array.isArray(AppData.logs)) ? AppData.logs.slice() : [];
    const drafts = (typeof AppData !== 'undefined' && Array.isArray(AppData.settingsDrafts)) ? AppData.settingsDrafts.slice() : [];
    const rows = logs
      .filter(log => log && /إعداد|سياس|ترم|دفع|دور|هيكل|مواد|قائم/.test(String(log.action || '')))
      .sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0))
      .slice(0, 8)
      .map(log => {
        const status = log.approved ? 'معتمد' : (log.status || 'مسجَّل');
        return `<tr>
          <td><small>${esc(when(log.timestamp))}</small></td>
          <td>${esc(log.action || 'تغيير')}</td>
          <td><small class="text-muted">${esc(String(log.details || '—').slice(0, 90))}</small></td>
          <td><span class="badge badge-${log.approved ? 'success' : 'info'}">${esc(status)}</span></td>
        </tr>`;
      }).join('');
    const pending = drafts.filter(item => item && item.status === 'pending').length;
    return `<div class="card mb-2" id="academicChangeLogCard">
      <div class="card-head">
        <div><div class="card-title">🧾 سجل التعديلات</div></div>
        <div>${pending ? `<span class="badge badge-warning">${esc(ArCount.number(pending))} بانتظار الاعتماد</span>` : '<span class="badge badge-info">لا طلبات معلّقة</span>'}</div>
      </div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>التاريخ والوقت</th><th>نوع التعديل</th><th>التفاصيل</th><th>الحالة</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">لا تعديلات مسجَّلة بعد.</td></tr>'}</tbody>
      </table></div>
      <div class="footnote mt-2">نفس مصدر سجل التدقيق في مركز التقارير. السجل الكامل والتصدير من هناك.</div>
    </div>`;
  }


  /* ---------------- حذف ترم ----------------
     الحذف للترم الذي أُضيف بالغلط: ترم معتمد أو عليه بيانات مايتحذفش،
     والترم الجاري مايتحذفش. التأكيد بكتابة اسم الترم بخط اليد. */
  function termUsage(term) {
    const id = String(term?.id || '');
    const students = (AppData.students || []).filter(student => Array.isArray(student?.academicTerms)
      && student.academicTerms.some(item => item && String(item.termId || '') === id)).length;
    const exams = (AppData.exams || []).filter(record => record && String(record.termId || '') === id).length;
    const evaluations = (AppData.evaluations || []).filter(record => record && String(record.termId || '') === id).length;
    const attendance = (AppData.attendance || []).filter(record => record && String(record.termId || '') === id).length;
    const schedules = (AppData.examSchedules || []).filter(record => record && String(record.termId || '') === id).length;
    const approved = (() => {
      if (typeof TermSettings === 'undefined' || typeof TermSettings.versionsFor !== 'function') return false;
      try { return TermSettings.versionsFor(id).some(item => item && item.status === 'approved'); } catch { return false; }
    })();
    return { students, exams, evaluations, attendance, schedules, approved };
  }

  function deleteBlockers(term) {
    const reasons = [];
    if (!term) return ['الترم غير موجود'];
    if (String(term.id) === String(activeId())) reasons.push('الترم الجاري مايتحذفش');
    const usage = termUsage(term);
    if (usage.approved) reasons.push('الترم معتمد — مايتحذفش ترم معتمد');
    if (usage.students) reasons.push(`عليه ${ArCount.label(usage.students, 'student')} في سجلاتهم`);
    if (usage.exams) reasons.push(`عليه ${ArCount.label(usage.exams, 'record')} امتحان`);
    if (usage.evaluations) reasons.push(`عليه ${ArCount.label(usage.evaluations, 'record')} تقييم`);
    if (usage.attendance) reasons.push(`عليه ${ArCount.label(usage.attendance, 'record')} حضور`);
    if (usage.schedules) reasons.push('عليه جدول امتحانات');
    return reasons;
  }

  function deleteTerm(termId) {
    if (!canEdit()) return toast('حذف الترم لأمين الخدمة أو الأب الكاهن', 'error');
    const term = termById(termId);
    const blockers = deleteBlockers(term);
    if (blockers.length) {
      return toast(`مايتحذفش: ${blockers.join(' · ')}`, 'error');
    }
    if (typeof showModal !== 'function') return;
    const label = term.termLabel || term.id;
    showModal(`<h3>حذف ${esc(label)}</h3>
      <div class="notice-item notice-warn mt-2">
        <div class="notice-title">حذف نهائي من تقويم الترمات</div>
        <div class="notice-text">الترم يختفي من شاشات الترم والدفعات، ويتشال من أي دفعة مربوطة بيه. مفيش بيانات دارسين ولا نتائج ولا حضور على الترم ده.</div>
      </div>
      <div class="form-group mt-2"><label>اكتب اسم الترم للتأكيد: ${esc(label)}</label>
        <input type="text" id="deleteTermConfirm" autocomplete="off" placeholder="${esc(label)}"></div>
      <div class="modal-actions mt-2">
        <button type="button" class="btn btn-danger" onclick="SettingsAcademic.confirmDeleteTerm('${esc(term.id)}')">احذف الترم</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
  }

  async function confirmDeleteTerm(termId) {
    const term = termById(termId);
    if (!term) return;
    const typed = String(document.getElementById('deleteTermConfirm')?.value || '').trim();
    if (typed !== String(term.termLabel || term.id).trim()) {
      return toast('التأكيد لازم يطابق اسم الترم بالحرف', 'error');
    }
    const blockers = deleteBlockers(term);
    if (blockers.length) return toast(`مايتحذفش: ${blockers.join(' · ')}`, 'error');
    const nextCatalog = catalog().filter(item => String(item.id) !== String(term.id));
    const structure = settings().academicStructure || {};
    const batchesList = Array.isArray(structure.batches) ? structure.batches : [];
    const nextStructure = {
      ...structure,
      batches: batchesList.map(batch => ({ ...batch, termIds: (batch.termIds || []).filter(id => String(id) !== String(term.id)) }))
    };
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ حذف الترم...');
      await persist('termCatalog', nextCatalog, `حذف الترم ${term.termLabel || term.id}`);
      await persist('academicStructure', nextStructure, `حذف الترم ${term.termLabel || term.id} من الدفعات`);
      if (typeof closeModal === 'function') closeModal();
      toast('✅ اتحذف الترم من تقويم الترمات');
      _sel.termId = '';
      if (typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ تعذّر حذف الترم', 'error');
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  function render() {
    /* شاشة المراجعة تحل مكان الإدارة الأكاديمية، ولها زر رجوع إليها */
    if (typeof EnrolmentReviewUI !== 'undefined' && EnrolmentReviewUI.isOpen()) {
      return `<div id="settingsAcademicUnit">${EnrolmentReviewUI.render()}</div>`;
    }
    /* المعالج يترسم هنا لما يكون مفتوحًا: من غيره كان الزر يفتح حالته ولا شاشة
       ترسمها، فيبدو ميتًا. مكانه فوق شاشة الدفعة، ولا يخفيها. */
    const wizard = (typeof TermWizard !== 'undefined' && typeof TermWizard.isOpen === 'function' && TermWizard.isOpen())
      ? TermWizard.render() : '';
    return `<div id="settingsAcademicUnit">
      ${wizard}
      ${batchTable()}
      ${enrolmentCard()}
      ${termToolbar()}
      ${termPicker()}
      ${termPair()}
      ${reviewCard(selectedTerm())}
      ${changeLogCard()}
    </div>`;
  }

  /* ---------------- نافذة الدفعة ---------------- */
  function openBatchModal(batchId) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    if (typeof showModal !== 'function') return;
    const existing = batchId && typeof AcademicBatches !== 'undefined' ? AcademicBatches.byId(batchId) : null;
    const cycles = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.bookCycles === 'function') ? SystemConfig.bookCycles() : [];
    const chosen = existing ? existing.termIds.map(String) : [];
    const rows = catalog().map(term => `<label style="display:flex;gap:8px;align-items:center;margin:4px 0">
      <input type="checkbox" class="acadBatchTerm" value="${esc(term.id)}" ${chosen.includes(String(term.id)) ? 'checked' : ''}>
      <span>${esc(term.termLabel || term.id)} — ${esc(term.studyBook || 'بلا كتاب')} (${esc(term.academicYear || 'بلا عام')})</span></label>`).join('');
    showModal(`
      <h3>${existing ? 'تعديل الدفعة' : 'إضافة دفعة جديدة'}</h3>
      ${existing && existing.derived ? `<div class="notice-item notice-warn mt-2"><div class="notice-title">دي دفعة مشتقة</div><div class="notice-text">مش محفوظة في الإعدادات: بتتحسب من ترمات التقويم اللي مش مربوطة بدفعة. لو حفظتها هنا بتبقى دفعة صريحة بترماتها، والمشتقة تختفي.</div></div>` : ''}
      <div class="form-grid mt-2">
        <div class="form-group"><label>اسم الدفعة</label><input type="text" id="acadBatchName" value="${esc(existing ? existing.name : '')}" placeholder="دفعة 2026 / 2027"></div>
        <div class="form-group"><label>العام الدراسي</label><input type="text" id="acadBatchYear" value="${esc(existing ? existing.academicYear : '')}" placeholder="2026 / 2027"></div>
        <div class="form-group"><label>دورة الكتب</label>
          <select id="acadBatchCycle"><option value="">بلا دورة (كتب المواضع)</option>
            ${(Array.isArray(cycles) ? cycles : []).map(cycle => `<option value="${esc(cycle.id)}" ${existing && String(existing.cycleId) === String(cycle.id) ? 'selected' : ''}>${esc(cycle.name)}</option>`).join('')}
          </select></div>
      </div>
      <div class="section-header mt-2">الترمات الأربعة</div>
      <div class="mt-1">${rows || '<div class="text-muted">لا ترمات في التقويم بعد — أضفها من محرّر الترمات.</div>'}</div>
      <div class="modal-actions mt-2">
        <button type="button" class="btn btn-gold" onclick="SettingsAcademic.saveBatch('${esc(existing ? existing.id : '')}')">حفظ الدفعة</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `);
  }

  async function saveBatch(batchId) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const name = String(document.getElementById('acadBatchName')?.value || '').trim();
    const academicYear = String(document.getElementById('acadBatchYear')?.value || '').trim();
    const cycleId = String(document.getElementById('acadBatchCycle')?.value || '');
    const termIds = [...document.querySelectorAll('.acadBatchTerm:checked')].map(input => String(input.value));
    const id = batchId || `batch_${Date.now()}`;
    const candidate = { id, name, academicYear, cycleId, termIds };
    if (typeof AcademicBatches === 'undefined') return toast('نموذج الدفعات غير محمّل', 'error');
    const check = AcademicBatches.validate(candidate);
    if (!check.ok) return toast(check.errors[0], 'error');
    const current = Array.isArray(settings().academicStructure?.batches) ? settings().academicStructure.batches : [];
    const next = { ...(settings().academicStructure || {}), batches: AcademicBatches.withBatch(current, candidate) };
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ حفظ الدفعة...');
      const mode = await persist('academicStructure', next, `حفظ الدفعة ${name}`);
      if (typeof closeModal === 'function') closeModal();
      toast(mode === 'draft' ? '✅ أُرسلت الدفعة إلى الأب الكاهن للاعتماد' : '✅ حُفظت الدفعة');
      if (mode === 'direct' && typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ فشل حفظ الدفعة', 'error');
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  function selectBatch(batchId) {
    _sel.batchId = String(batchId || '');
    _sel.termId = '';
    if (typeof renderApp === 'function') renderApp();
  }

  /* ---------------- حذف الدفعة ----------------
     الدفعة تجميع لا وعاء بيانات: ترماتها تبقى في التقويم، والدارسون في سجلاتهم.
     فالحذف مش بيضيّع سجل — لكنه بيفكّك دفعة، فيحتاج حماية وتأكيد صريح.
     الحمايات في AcademicBatches.removalBlockers: مشتقة، أو عليها الترم الجاري
     أو دارسون ومفيش دفعة تانية بنفس السنة. */
  function batchBlockers(batch) {
    if (typeof AcademicBatches === 'undefined' || typeof AcademicBatches.removalBlockers !== 'function') {
      return ['نموذج الدفعات غير محمّل'];
    }
    return AcademicBatches.removalBlockers(batch && batch.id, {
      students: (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [],
      studentYear: studentBatchYear,
      runningTermId: activeId()
    });
  }

  function deleteBatch(batchId) {
    if (!canEdit()) return toast('حذف الدفعة لأمين الخدمة أو الأب الكاهن', 'error');
    const batch = batches().find(item => String(item.id) === String(batchId));
    if (!batch) return toast('الدفعة غير موجودة', 'error');
    const blockers = batchBlockers(batch);
    if (blockers.length) return toast(`مايتحذفش: ${blockers.join(' · ')}`, 'error');
    if (typeof showModal !== 'function') return;
    const terms = batch.termIds.map(termById).filter(Boolean);
    const students = studentsOnYear(batch.academicYear).length;
    const termNames = terms.map(term => term.termLabel || term.id).join('، ');
    showModal(`<h3>حذف الدفعة ${esc(batch.name)}</h3>
      <div class="notice-item notice-warn mt-2">
        <div class="notice-title">حذف التجميع، لا البيانات</div>
        <div class="notice-text">الدفعة تتشال من قائمة الدفعات. ${terms.length ? `ترماتها (${esc(termNames)}) تبقى في تقويم الترمات وتظهر في دفعة مشتقة لحد ما تربطها بدفعة.` : 'وهي أصلًا بلا ترمات.'} مفيش دارس ولا سجل بيتحذف${students ? `، والدارسون على سنة ${esc(batch.academicYear)} (${esc(ArCount.number(students))}) بيفضلوا في سجلاتهم زي ما هم.` : '.'}</div>
      </div>
      <div class="form-group mt-2"><label>اكتب اسم الدفعة للتأكيد: ${esc(batch.name)}</label>
        <input type="text" id="deleteBatchConfirm" autocomplete="off" placeholder="${esc(batch.name)}"></div>
      <div class="modal-actions mt-2">
        <button type="button" class="btn btn-danger" onclick="SettingsAcademic.confirmDeleteBatch('${esc(batch.id)}')">احذف الدفعة</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
  }

  async function confirmDeleteBatch(batchId) {
    if (!canEdit()) return toast('حذف الدفعة لأمين الخدمة أو الأب الكاهن', 'error');
    const batch = batches().find(item => String(item.id) === String(batchId));
    if (!batch) return;
    const typed = String(document.getElementById('deleteBatchConfirm')?.value || '').trim();
    if (typed !== String(batch.name).trim()) return toast('التأكيد لازم يطابق اسم الدفعة بالحرف', 'error');
    /* الحماية تُعاد لحظة الحذف: الحالة قد تتغيّر بين فتح النافذة والتأكيد */
    const blockers = batchBlockers(batch);
    if (blockers.length) return toast(`مايتحذفش: ${blockers.join(' · ')}`, 'error');
    const structure = settings().academicStructure || {};
    const current = Array.isArray(structure.batches) ? structure.batches : [];
    const next = { ...structure, batches: AcademicBatches.withoutBatch(current, batch.id) };
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ حذف الدفعة...');
      await persist('academicStructure', next, `حذف الدفعة ${batch.name}`);
      if (typeof closeModal === 'function') closeModal();
      if (String(_sel.batchId) === String(batch.id)) _sel.batchId = '';
      toast('✅ اتحذفت الدفعة، وترماتها باقية في تقويم الترمات');
      if (typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ تعذّر حذف الدفعة', 'error');
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  function selectTerm(termId) {
    _sel.termId = String(termId || '');
    if (typeof renderApp === 'function') renderApp();
  }

  function reviewTerm(termId) {
    const term = (termId ? termById(termId) : null) || selectedTerm();
    if (!term) return toast('اختر ترمًا أولًا', 'error');
    if (typeof TermWizard === 'undefined' || typeof TermWizard.start !== 'function') return toast('معالج الترم غير محمّل', 'error');
    TermWizard.start(term.id);
  }

  return { render, phase, selectBatch, selectTerm, reviewTerm, openBatchModal, saveBatch, deleteBatch, confirmDeleteBatch, batchBlockers, studentsOnYear, weeksOf, weekLabel, persist, closeTerm, confirmCloseTerm, deliveredLectures, reviewChecks, deleteTerm, confirmDeleteTerm, deleteBlockers, openTermModal, saveTerm, termCandidate, termRowId, termById };
})();
