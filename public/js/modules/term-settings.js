/* ============================================================
   شاشة إعدادات الترم: كل دفعة وكتاب بترمه، وكل تغيير إصدار.
   أمين الخدمة ينشئ مسودة بتأثير مستقبلي، والأب الكاهن يعتمدها،
   وبعد الاعتماد لا تُعدَّل. بعد بداية الترم لا إصدار جديد إلا إذا فُتح مساره.
   ============================================================ */
const TermSettingsUI = (() => {
  function esc(value) { return typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''); }
  function toast(message, type = 'success') { if (typeof showToast === 'function') showToast(message, type); }
  function currentUser() { return typeof State !== 'undefined' ? State.currentUser : null; }

  function renderPanel() {
    if (typeof TermSettings === 'undefined') return '';
    const user = currentUser();
    const mayEdit = TermSettings.canEdit(user);
    const mayApprove = TermSettings.canApprove(user);
    const rows = TermSettings.catalog().map(term => {
      const termId = String(term.id);
      const status = TermSettings.statusOf(termId);
      const current = TermSettings.currentVersion(termId);
      const draft = TermSettings.draftVersion(termId);
      const badge = status === 'approved' ? 'badge-success'
        : status === 'change_pending' ? 'badge-warning'
        : status === 'draft' ? 'badge-warning'
        : status === 'scheduled' ? 'badge-info'
        : status === 'locked' ? 'badge-danger'
        : 'badge-info';
      /* شارة الحالة من النموذج الموحد: نص وأيقونة وaria، واللون مساند فقط */
      const fallbackBadge = `<span class="badge ${badge}">${esc(TermSettings.statusLabel(termId))}</span>`;
      const stateBadge = (typeof UI !== 'undefined' && typeof UI.termStateBadge === 'function')
        ? UI.termStateBadge(termId, fallbackBadge)
        : fallbackBadge;
      const locked = TermSettings.isLocked(termId);
      const actions = locked
        ? `${(current || draft) ? `<button class="btn btn-outline btn-sm" onclick="TermSettingsUI.openView('${esc(termId)}')">👁️ عرض</button>` : ''}${mayEdit ? ` <button class="btn btn-outline btn-sm" onclick="TermSettingsUI.requestChange('${esc(termId)}')">✉️ طلب تعديل</button>` : ''}<br><small>مقفلة: بدأ الترم — التعديل يمر بطلب اعتماد إلى الأب الكاهن.</small>`
        : `${(current || draft) ? `<button class="btn btn-outline btn-sm" onclick="TermSettingsUI.openView('${esc(termId)}')">👁️ عرض</button> ` : ''}${mayEdit ? `<button class="btn btn-outline btn-sm" onclick="TermSettingsUI.openEditor('${esc(termId)}')">${draft ? 'تعديل المسودة' : (current ? 'إصدار جديد' : 'إعداد الترم')}</button>` : ''}
           ${mayApprove && draft ? `<button class="btn btn-gold btn-sm" onclick="TermSettingsUI.approve('${esc(termId)}')">✅ اعتماد الإصدار ${esc(draft.version)}</button>` : ''}`;
      const versions = TermSettings.versionsFor(termId).map(v => `v${esc(v.version)} ${v.status === 'approved' ? 'معتمد' : 'مسودة'}`).join(' · ');
      return `<tr>
        <td data-label="الكتاب">${esc(term.studyBook || '—')}</td>
        <td data-label="الترم">${esc(term.termLabel || term.term || '—')}</td>
        <td data-label="البداية">${esc(term.startDate || '—')}</td>
        <td data-label="الحالة">${stateBadge}${current ? `<br><small>الإصدار ${esc(current.version)} • ${esc(current.approvedByName || '')}</small>` : ''}</td>
        <td data-label="الإصدارات"><small>${esc(versions || '—')}</small></td>
        <td data-label="الإجراءات"><div class="table-actions">${actions}</div>${mayApprove && locked ? '<div class="mt-1"><span class="badge badge-info">التعديل أثناء الترم بطلب اعتماد</span></div>' : ''}</td>
      </tr>`;
    }).join('');
    return `<div class="card mb-2">
      <div class="card-title">📘 إعدادات الترم لكل كتاب</div>
      <div class="gold-line"></div>
      <div class="info-msg">كل تغيير إصدار مستقل: المسودة لا تُطبَّق، والمعتمد لا يُعدَّل. النتائج المحسوبة تحمل الإصدار الذي حُسبت به ولا تُعاد عند وصول إصدار أحدث. بعد بداية الترم: لا تعديل مباشر — الطلب يمر إلى الأب الكاهن، ولا يُطبَّق إلا باعتماده.</div>
      <div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr><th>الكتاب</th><th>الترم</th><th>البداية</th><th>الحالة</th><th>الإصدارات</th><th>الإجراءات</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6">لا توجد ترمات في تقويم الترمات بعد.</td></tr>'}</tbody>
      </table></div>
    </div>${typeof StudentBookMigrationUI !== 'undefined' ? StudentBookMigrationUI.renderCard() : ''}`;
  }

  /* بطاقة الأب الكاهن: كل ترم ينتظر اعتماده، بلا أزرار لمن لا يعتمد */
  function renderPendingCard() {
    if (typeof TermSettings === 'undefined') return '';
    const pending = TermSettings.catalog().filter(term => Boolean(TermSettings.draftVersion(term.id)));
    if (!pending.length) return '';
    return `<div class="card mb-2">
      <div class="card-title">📘 إعدادات ترم تنتظر اعتمادك (${pending.length})</div>
      <div class="gold-line"></div>
      <div class="info-msg">كتبها أمين الخدمة ولم تُطبَّق على أحد بعد. الإصدار المعتمد لا يُعدَّل: أي تغيير لاحق إصدار جديد.</div>
      <div class="table-wrap"><table><thead><tr><th>الكتاب</th><th>الترم</th><th>النوع</th><th>البداية</th><th>كتبها</th><th>الإصدار</th><th></th></tr></thead><tbody>
        ${pending.map(term => {
          const draft = TermSettings.draftVersion(term.id);
          const termId = String(term.id);
          const midTerm = draft.midTermChange === true;
          return `<tr>
            <td>${esc(term.studyBook || '—')}</td>
            <td>${esc(term.termLabel || term.term || '—')}</td>
            <td>${midTerm
              ? `<span class="badge badge-warning">تعديل أثناء الترم</span>${draft.changeReason ? `<br><small>السبب: ${esc(draft.changeReason)}</small>` : ''}`
              : '<span class="badge badge-info">إعداد الترم</span>'}</td>
            <td>${esc(draft.startDate || term.startDate || '—')}${midTerm && draft.effectiveFrom ? `<br><small>يسري: ${esc(String(draft.effectiveFrom).slice(0, 10))}</small>` : ''}</td>
            <td>${esc(draft.submittedByName || '—')}</td>
            <td>v${esc(draft.version)}</td>
            <td><div class="table-actions">${UI.iconAction({ name: 'view', label: 'عرض', onClick: `TermSettingsUI.openView('${esc(termId)}', ${esc(draft.version)})` })}<button class="btn btn-gold btn-sm" onclick="TermSettingsUI.approve('${esc(termId)}')">✅ اعتماد الإصدار ${esc(draft.version)}</button></div></td>
          </tr>`;
        }).join('')}
      </tbody></table></div>
    </div>`;
  }

  /* عرض الإصدار كما هو، مع فرق لكل حقل عن آخر إصدار معتمد: لا اعتماد أعمى */
  function previousApproved(termId, version) {
    return TermSettings.versionsFor(termId)
      .filter(item => item.status === 'approved' && Number(item.version) < Number(version))
      .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
  }

  function diffRows(previous, current) {
    return Object.keys(TermSettings.FIELD_LABELS).map(key => {
      const label = TermSettings.FIELD_LABELS[key];
      const to = current ? current[key] : '';
      const from = previous ? previous[key] : null;
      const changed = previous !== null && String(from ?? '') !== String(to ?? '');
      return { key, label, from, to, changed };
    });
  }

  function renderValue(value) {
    return value === null || value === undefined || value === '' ? '—' : esc(value);
  }

  function openView(termId, version) {
    if (typeof TermSettings === 'undefined') return;
    const list = TermSettings.versionsFor(termId);
    const record = version
      ? list.find(item => Number(item.version) === Number(version))
      : (TermSettings.draftVersion(termId) || TermSettings.currentVersion(termId));
    if (!record) return toast('لا يوجد إصدار لعرضه لهذا الترم', 'error');
    const term = TermSettings.catalog().find(item => String(item.id) === String(termId)) || {};
    const previous = previousApproved(termId, record.version);
    const rows = diffRows(previous, record);
    const changedCount = rows.filter(row => row.changed).length;
    const canApprove = TermSettings.canApprove(currentUser()) && record.status === 'draft';
    const canEdit = TermSettings.canEdit(currentUser()) && record.status === 'draft';
    const head = previous
      ? `مقارنة بالإصدار ${esc(previous.version)} المعتمد${previous.approvedAt ? ` في ${esc(String(previous.approvedAt).slice(0, 10))}` : ''} — ${changedCount} حقل تغيّر`
      : 'أول إصدار لهذا الترم: لا يوجد إصدار معتمد سابق للمقارنة';
    const body = rows.map(row => {
      /* مصدر الحقل يظهر معه: المحسوبة (الأسابيع والمحاضرات) تُعلَم أنها لا تُحرَّر */
      const srcDesc = typeof ValueState !== 'undefined' ? ValueState.termFieldSource(row.key) : null;
      const srcBadge = (srcDesc && srcDesc.code === 'computed' && typeof UI !== 'undefined' && typeof UI.valueBadge === 'function')
        ? ' ' + UI.valueBadge({ source: srcDesc })
        : '';
      return `
      <tr${row.changed ? ' style="background:#fff7e0"' : ''}>
        <td data-label="الحقل">${esc(row.label)}${srcBadge}</td>
        <td data-label="القيمة">${row.changed
          ? `<span class="text-muted">${renderValue(row.from)}</span> ← <strong>${renderValue(row.to)}</strong>`
          : renderValue(row.to)}</td>
      </tr>`;
    }).join('');
    const content = `
      <h3 style="margin-top:0">عرض إعدادات ترم ${esc(term.termLabel || record.termLabel || '')} — ${esc(term.studyBook || record.studyBook || '')}</h3>
      <div class="gold-line"></div>
      <div class="info-msg">${head}${record.midTermChange ? ' • تعديل أثناء الترم' : ''}${record.changeReason ? ` • السبب: ${esc(record.changeReason)}` : ''}</div>
      <div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr><th>الحقل</th><th>القيمة${previous ? ' (القديم ← الجديد)' : ''}</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
      <div class="info-msg">الإصدار ${esc(record.version)} — ${record.status === 'approved' ? `معتمد من ${esc(record.approvedByName || '—')}` : 'مسودة لم تُطبَّق'}${record.submittedByName ? ` • كتبها ${esc(record.submittedByName)}` : ''}${record.effectiveFrom ? ` • يسري من ${esc(String(record.effectiveFrom).slice(0, 10))}` : ''}</div>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
        ${canEdit ? `<button class="btn btn-outline" onclick="TermSettingsUI.openEditor('${esc(String(termId))}')">✏️ تعديل</button>` : ''}
        ${canApprove ? `<button class="btn btn-gold" onclick="TermSettingsUI.approve('${esc(String(termId))}')">✅ اعتماد</button>` : ''}
      </div>`;
    if (typeof showModal === 'function') showModal(content, 'modal-lg');
  }

  /* طلب تعديل أثناء الترم: سبب مكتوب، ثم مسودة إصدار تظهر في طابور الأب الكاهن */
  function requestChange(termId) {
    const reason = typeof prompt === 'function'
      ? (prompt('سبب تعديل إعدادات ترم بدأ (يُرفع للأب الكاهن مع الطلب):') || '')
      : '';
    if (!String(reason).trim()) return toast('الطلب يحتاج سبباً مكتوباً', 'error');
    State.termSettingsChangeReason = String(reason).trim();
    openEditor(termId);
  }

  function openEditor(termId) {
    const term = TermSettings.catalog().find(item => String(item.id) === String(termId));
    if (!term) return toast('الترم غير موجود', 'error');
    /* شاشة قديمة قد تحمل الزر بعد بداية الترم: نقول السبب بدل أن يبدو الزر معطلاً */
    if (TermSettings.isLocked(termId)) {
      return toast('الترم بدأ وإعداداته مقفلة. التغيير أثناء الترم يحتاج فتح مساره بقرار.', 'warning');
    }
    const draft = TermSettings.draftVersion(termId);
    const base = TermSettings.valuesForEditor(termId, term);
    const field = (id, label, value, type = 'number') => `<div class="form-group"><label>${label}</label><input type="${type}" id="${id}" value="${esc(value)}"></div>`;
    const started = TermSettings.termStarted(term);
    const reason = (typeof State !== 'undefined' && State.termSettingsChangeReason) || '';
    const content = `
      <h3 style="margin-top:0">إعدادات ترم ${esc(term.termLabel || term.term || term.id)} — ${esc(term.studyBook || '')}</h3>
      <div class="gold-line"></div>
      <div class="form-grid">
        <div class="form-group"><label>بداية الترم</label><input type="date" id="tsStart" value="${esc(base.startDate || term.startDate || '')}" onchange="TermSettingsUI.syncComputed()"></div>
        <div class="form-group"><label>نهاية الترم</label><input type="date" id="tsEnd" value="${esc(base.endDate || term.endDate || '')}" onchange="TermSettingsUI.syncComputed()"></div>
        <div class="form-group"><label>يوم الخدمة</label><select id="tsServiceDay" onchange="TermSettingsUI.syncComputed()">${TermSettings.SERVICE_DAYS.map(day => `<option ${day === (base.serviceDay || 'السبت') ? 'selected' : ''}>${esc(day)}</option>`).join('')}</select></div>
        <div class="form-group"><label>عدد الأسابيع (يُحسب من التواريخ)</label><input type="text" id="tsWeeks" value="${esc(base.weeks)}" readonly></div>
        <div class="form-group"><label>عدد المحاضرات (٢ لكل أسبوع)</label><input type="text" id="tsLectures" value="${esc(base.lectures)}" readonly></div>
        <div class="form-group"><label>نسبة الحضور %</label><input type="number" id="tsAttendance" min="0" max="100" value="${esc(base.attendancePercent)}" oninput="TermSettingsUI.mirrorFrom('attendance')"></div>
        <div class="form-group"><label>نسبة الغياب %</label><input type="number" id="tsAbsence" min="0" max="100" value="${esc(base.absencePercent)}" oninput="TermSettingsUI.mirrorFrom('absence')"></div>
        ${field('tsSpiritual', 'نسبة النوتة الروحية %', base.spiritualPercent)}
        ${field('tsExamEntry', 'نسبة دخول الامتحان %', base.examEntryPercent)}
        ${field('tsYearWorks', 'نسبة أعمال السنة %', base.yearWorksPercent)}
        ${field('tsLessons', 'دروس التحضير في الترم', base.lessonsToPrepare)}
        ${field('tsConfession', 'حد الاعتراف في الترم', base.confessionTermMin)}
        ${field('tsCommunion', 'حد التناول في الترم', base.communionTermMin)}
        ${field('tsNonSubmit', 'شهور عدم التقديم للحرمان', base.nonSubmissionMonths)}
        ${field('tsDeadline', 'آخر يوم لتسجيل النوتة', base.noteDeadlineDay)}
        ${started ? field('tsEffective', 'يسري من (يحدده الأب الكاهن عند الاعتماد)', base.effectiveFrom || '', 'date') : ''}
        ${started ? `<div class="form-group" style="grid-column:1/-1"><label>سبب التعديل</label><input type="text" id="tsReason" value="${esc(reason)}" placeholder="يُرسل مع الطلب إلى الأب الكاهن"></div>` : ''}
      </div>
      <div class="info-msg">${started
        ? 'الترم بدأ: هذا الإصدار لا يُطبَّق قبل اعتماد الأب الكاهن، ويسري من التاريخ الذي يحدده هو، ولا يمس ما حُسب قبله.'
        : 'الحفظ يُنشئ إصداراً مسودة لا يُطبَّق على أحد حتى يعتمده الأب الكاهن.'}</div>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-primary" onclick="TermSettingsUI.saveDraft('${esc(termId)}')">💾 حفظ المسودة</button>
      </div>`;
    if (typeof showModal === 'function') showModal(content, 'modal-lg');
  }

  /* الحساب المشتق في النموذج: أسابيع من يوم الخدمة، ومحاضرات = أسابيع × ٢ */
  function syncComputed() {
    const start = document.getElementById('tsStart')?.value || '';
    const end = document.getElementById('tsEnd')?.value || '';
    const serviceDay = document.getElementById('tsServiceDay')?.value || 'السبت';
    const weeks = TermSettings.weeksBetween(start, end, serviceDay);
    const weeksInput = document.getElementById('tsWeeks');
    const lecturesInput = document.getElementById('tsLectures');
    if (weeksInput) weeksInput.value = String(weeks);
    if (lecturesInput) lecturesInput.value = String(TermSettings.lecturesFor(weeks));
    if (start && end && weeks === 0) toast('لا يحل يوم الخدمة بين التاريخين: راجع التاريخين أو يوم الخدمة', 'warning');
  }

  /* الحضور والغياب: تعديل أحدهما يضبط الآخر على ١٠٠ ناقصه، بلا حلقة تُشعل نفسها */
  let mirroring = false;
  function mirrorFrom(source) {
    if (mirroring) return;
    const attendance = document.getElementById('tsAttendance');
    const absence = document.getElementById('tsAbsence');
    if (!attendance || !absence) return;
    const value = Number(source === 'attendance' ? attendance.value : absence.value);
    if (!Number.isFinite(value)) return;
    const clamped = Math.min(100, Math.max(0, value));
    mirroring = true;
    if (source === 'attendance') {
      attendance.value = String(clamped);
      absence.value = String(100 - clamped);
    } else {
      absence.value = String(clamped);
      attendance.value = String(100 - clamped);
    }
    mirroring = false;
  }

  function readEditorValues() {
    const num = id => Number(document.getElementById(id)?.value || 0);
    return {
      startDate: document.getElementById('tsStart')?.value || '',
      endDate: document.getElementById('tsEnd')?.value || '',
      serviceDay: document.getElementById('tsServiceDay')?.value || 'السبت',
      attendancePercent: num('tsAttendance'),
      absencePercent: num('tsAbsence'),
      spiritualPercent: num('tsSpiritual'),
      examEntryPercent: num('tsExamEntry'),
      yearWorksPercent: num('tsYearWorks'),
      lessonsToPrepare: num('tsLessons'),
      confessionTermMin: num('tsConfession'),
      communionTermMin: num('tsCommunion'),
      nonSubmissionMonths: num('tsNonSubmit'),
      noteDeadlineDay: num('tsDeadline')
    };
  }

  function saveDraft(termId) {
    const effectiveFrom = document.getElementById('tsEffective')?.value || '';
    const reason = document.getElementById('tsReason')?.value || (typeof State !== 'undefined' ? State.termSettingsChangeReason : '') || '';
    let saved;
    try {
      saved = TermSettings.saveDraft(termId, readEditorValues(), currentUser(), { effectiveFrom, reason });
    } catch (error) {
      return toast(error.message, 'error');
    }
    const midTerm = saved.record.midTermChange === true;
    toast(midTerm ? '⏳ جارٍ رفع طلب التعديل...' : '⏳ جارٍ حفظ المسودة...', 'info');
    saved.write.then(() => {
      if (typeof State !== 'undefined') State.termSettingsChangeReason = '';
      toast(midTerm
        ? `✅ رُفع طلب تعديل الإصدار ${saved.record.version} إلى الأب الكاهن. لا يُطبَّق قبل اعتماده.`
        : `✅ حُفظ الإصدار ${saved.record.version} مسودة. لا يُطبَّق حتى يعتمده الأب الكاهن.`);
      if (typeof closeModal === 'function') closeModal();
      if (typeof renderApp === 'function') renderApp();
    }).catch(error => toast(error.message || 'تعذّر حفظ المسودة', 'error'));
  }

  function approve(termId) {
    const draft = TermSettings.draftVersion(termId);
    const actorUid = currentUser()?.data?.uid || currentUser()?.uid || '';
    const wroteIt = draft && String(draft.submittedByUid || '') === String(actorUid);
    let directReason = '';
    let midTermReason = '';
    if (draft && draft.midTermChange === true) {
      midTermReason = typeof prompt === 'function'
        ? (prompt('سبب اعتماد تعديل إعدادات الترم أثناء سيره (يُسجَّل ويُرسل للدارسين والخدام):') || '')
        : '';
      if (!String(midTermReason).trim()) return toast('اعتماد تعديل أثناء الترم يحتاج سبباً مكتوباً', 'error');
    }
    if (wroteIt) {
      directReason = typeof prompt === 'function'
        ? (prompt('هذه المسودة كتبتها أنت. الاعتماد المباشر يحتاج سبباً يُسجَّل:') || '')
        : '';
      if (!String(directReason).trim()) return toast('الاعتماد المباشر يحتاج سبباً مسجلاً', 'error');
    }
    let result;
    try {
      result = TermSettings.approve(termId, currentUser(), { directReason, reason: midTermReason, version: draft?.version });
    } catch (error) {
      return toast(error.message, 'error');
    }
    toast('⏳ جارٍ اعتماد الإصدار...', 'info');
    result.write.then(() => {
      closeMatchingRequest(termId, result.record);
      const changed = (result.changes || []).length;
      toast(changed
        ? `✅ اعتُمد الإصدار ${result.record.version} ونُبِّه دارسو الكتاب والخدام على ${changed} تغيير في النسب`
        : `✅ اعتُمد الإصدار ${result.record.version} ونُفِّذ على دارسي الكتاب`);
      if (typeof renderApp === 'function') renderApp();
    }).catch(error => toast(error.message || 'تعذّر اعتماد الإصدار', 'error'));
  }

  /* اعتماد من الشاشة يغلق طلب الاعتماد المفتوح نفسه حتى لا يبقى في الطابور */
  function closeMatchingRequest(termId, record) {
    if (typeof ApprovalCenter === 'undefined' || typeof ApprovalCenter.reviewRequest !== 'function') return;
    const versionId = TermSettings.versionDocId(termId, record.version);
    const open = (AppData.approvalRequests || []).find(r => r.status === 'submitted'
      && r.operationType === 'term_settings_midterm'
      && (String(r.targetRef?.versionId || '') === versionId || String(r.targetRef?.termId || '') === String(termId)));
    if (!open) return;
    try {
      ApprovalCenter.reviewRequest({ requestId: open.id, actor: currentUser(), decision: 'approved', reason: record.approvalReason || '' });
    } catch (_) {}
  }

  return { renderPanel, renderPendingCard, openView, openEditor, requestChange, saveDraft, approve, syncComputed, mirrorFrom };
})();
