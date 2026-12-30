/* ============================================================
   شاشة جدول الامتحانات: بناء من الأمين، اعتماد من الأب الكاهن،
   عرض للدارس من النسخة المعتمدة لترمه وكتابه فقط.
   ============================================================ */
const ExamScheduleUI = (() => {
  function esc(value) { return typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''); }
  function toast(message, type = 'success') { if (typeof showToast === 'function') showToast(message, type); }
  function user() { return typeof State !== 'undefined' ? State.currentUser : null; }

  function terms() { return (typeof AppData !== 'undefined' && Array.isArray(AppData.settings?.termCatalog)) ? AppData.settings.termCatalog : []; }
  function books() {
    const list = new Set();
    terms().forEach(term => { if (term.studyBook) list.add(String(term.studyBook)); });
    ((typeof AppData !== 'undefined' && AppData.students) || []).forEach(s => { if (s.studyBook) list.add(String(s.studyBook)); });
    return [...list];
  }

  /* ---------------- الاختيار: دفعة ← ترم ← كتاب ---------------- */
  const _sel = { batchId: '', termId: '', book: '' };
  const batches = () => (typeof AcademicBatches !== 'undefined' ? AcademicBatches.list() : []);

  function currentBatch() {
    const list = batches();
    if (!list.length) return null;
    if (_sel.batchId) {
      const chosen = list.find(batch => String(batch.id) === String(_sel.batchId));
      if (chosen) return chosen;
    }
    const running = String((typeof AttendanceEngine !== 'undefined' && AttendanceEngine.currentTermKey) ? AttendanceEngine.currentTermKey() : '');
    const owner = running && typeof AcademicBatches !== 'undefined' ? AcademicBatches.ofTerm(running) : null;
    return owner || list[0];
  }

  function batchTerms(batch) {
    if (!batch) return terms();
    return (typeof AcademicBatches !== 'undefined' ? AcademicBatches.termsOf(batch.id) : []);
  }

  function currentTerm(batch) {
    const list = batchTerms(batch);
    if (_sel.termId) {
      const chosen = list.find(term => String(term.id) === String(_sel.termId));
      if (chosen) return chosen;
    }
    const running = String((typeof AttendanceEngine !== 'undefined' && AttendanceEngine.currentTermKey) ? AttendanceEngine.currentTermKey() : '');
    return list.find(term => String(term.id) === running) || list[0] || null;
  }

  /* الكتاب: كتاب الترم نفسه، وإلا كتاب موضعه في دورة الدفعة */
  function currentBook(term, batch) {
    if (_sel.book) return _sel.book;
    if (term && term.studyBook) return String(term.studyBook);
    if (!term || !batch || typeof AcademicBatches === 'undefined') return '';
    const position = batch.termIds.findIndex(id => String(id) === String(term.id)) + 1;
    return AcademicBatches.bookForSlot(batch.id, position || 1);
  }

  /* لوحة الأمين والأب الكاهن: دفعة ← ترم ← كتاب، وجدول الترم المختار وحده */
  function renderPanel() {
    if (typeof ExamSchedule === 'undefined') return '';
    const mayBuild = ExamSchedule.canBuild(user());
    const mayApprove = ExamSchedule.canApprove(user());
    const batch = currentBatch();
    const term = currentTerm(batch);
    const book = currentBook(term, batch);
    const approved = (term && book) ? ExamSchedule.approvedFor(term.id, book) : null;
    const draft = (term && book) ? ExamSchedule.draftFor(term.id, book) : null;
    const status = draft ? { label: 'مسودة بانتظار الاعتماد', badge: 'badge-warning' }
      : approved ? { label: 'معتمد ومنشور', badge: 'badge-success' }
        : { label: 'لم يُبنَ', badge: 'badge-info' };
    const resits = approved ? ExamSchedule.resitRows(approved) : [];
    const sittings = approved ? ExamSchedule.normalizeRows(approved.rows) : [];

    const selector = `<div class="card mb-2">
      <div class="card-title">جدول الامتحانات</div>
      <div class="gold-line"></div>
      <div class="form-grid mt-2">
        <div class="form-group"><label>الدفعة</label>
          <select onchange="ExamScheduleUI.selectBatch(this.value)">
            ${batches().map(item => `<option value="${esc(item.id)}" ${batch && String(item.id) === String(batch.id) ? 'selected' : ''}>${esc(item.name)}</option>`).join('') || '<option value="">لا دفعات</option>'}
          </select></div>
        <div class="form-group"><label>الترم</label>
          <select onchange="ExamScheduleUI.selectTerm(this.value)">
            ${batchTerms(batch).map(item => `<option value="${esc(item.id)}" ${term && String(item.id) === String(term.id) ? 'selected' : ''}>${esc(item.termLabel || item.id)}</option>`).join('') || '<option value="">لا ترمات في هذه الدفعة</option>'}
          </select></div>
        <div class="form-group"><label>الكتاب</label>
          <select onchange="ExamScheduleUI.selectBook(this.value)">
            ${booksOf(term, batch).map(item => `<option value="${esc(item)}" ${String(item) === String(book) ? 'selected' : ''}>${esc(item)}</option>`).join('') || '<option value="">لا كتاب</option>'}
          </select></div>
        <div class="form-group"><label>الحالة</label><div class="mt-1"><span class="badge ${status.badge}">${esc(status.label)}</span></div></div>
      </div>
      <div class="flex gap-1 mt-2">
        ${(approved || draft) ? `<button class="btn btn-outline btn-sm" onclick="ExamScheduleUI.openView('${esc(term.id)}','${esc(book)}')">عرض الجدول</button>` : ''}
        ${mayBuild && term && book ? `<button class="btn btn-primary btn-sm" onclick="ExamScheduleUI.openBuilder('${esc(term.id)}','${esc(book)}')">${draft ? 'تعديل المسودة' : approved ? 'طلب تعديل' : 'بناء الجدول'}</button>` : ''}
        ${mayApprove && draft ? `<button class="btn btn-gold btn-sm" onclick="ExamScheduleUI.approve('${esc(term.id)}','${esc(book)}')">✅ اعتماد v${esc(draft.version)}</button>` : ''}
      </div>
      ${approved ? `<div class="footnote mt-2">v${esc(approved.version)} — اعتمده ${esc(approved.approvedByName || '—')} في ${esc(String(approved.approvedAt || '').slice(0, 10))}</div>` : ''}
    </div>`;

    const mainTable = `<div class="card mb-2">
      <div class="card-title">مواد الجدول الأساسي</div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>المادة</th><th>التاريخ</th><th>الوقت</th><th>المدة (دقيقة)</th><th>ملاحظة</th></tr></thead>
        <tbody>${sittings.map(row => `<tr>
          <td style="font-weight:600">${esc(row.subjectLabel || row.subject)}</td>
          <td>${esc(row.date)}</td>
          <td>${esc(row.time || '—')}</td>
          <td>${esc(row.duration || '—')}</td>
          <td>${esc(row.note || '—')}</td>
        </tr>`).join('') || '<tr><td colspan="5">لا جدول منشور لهذا الترم والكتاب بعد.</td></tr>'}</tbody>
      </table></div>
    </div>`;

    /* قسم مستقل: امتحانات التخلفات لا تختلط بالجدول الأساسي */
    const resitCard = `<div class="card mb-2">
      <div class="card-title">امتحانات التخلفات</div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>المادة</th><th>التاريخ</th><th>الوقت</th><th>المدة (دقيقة)</th><th>ملاحظة</th></tr></thead>
        <tbody>${resits.map(row => `<tr>
          <td style="font-weight:600">${esc(row.subjectLabel || row.subject)}</td>
          <td>${esc(row.date)}</td>
          <td>${esc(row.time || '—')}</td>
          <td>${esc(row.duration || '—')}</td>
          <td>${esc(row.note || '—')}</td>
        </tr>`).join('') || '<tr><td colspan="5">لا امتحانات تخلفات لهذا الترم.</td></tr>'}</tbody>
      </table></div>
      <div class="footnote mt-2">قسم مستقل يُدار في نهاية الترم الثاني ولا يختلط بالجدول الأساسي.</div>
    </div>`;

    /* جدول كل الترمات للمقارنة، مطويّ حتى لا يزاحم الشاشة */
    const allRows = [];
    terms().forEach(item => {
      const itemBook = String(item.studyBook || '');
      if (!itemBook) return;
      const itemApproved = ExamSchedule.approvedFor(item.id, itemBook);
      const itemDraft = ExamSchedule.draftFor(item.id, itemBook);
      const itemStatus = itemDraft ? 'مسودة بانتظار الاعتماد' : itemApproved ? 'معتمد ومنشور' : 'لم يُبنَ';
      allRows.push(`<tr>
        <td>${esc(item.termLabel || item.term || '—')}</td>
        <td>${esc(itemBook)}</td>
        <td>${itemApproved ? ExamSchedule.normalizeRows(itemApproved.rows).length : itemDraft ? ExamSchedule.normalizeRows(itemDraft.rows).length : 0}</td>
        <td>${itemApproved ? ExamSchedule.resitRows(itemApproved).length : 0}</td>
        <td>${esc(itemStatus)}</td>
        <td style="width:1%"><button class="btn btn-ghost btn-sm" onclick="ExamScheduleUI.selectTerm('${esc(item.id)}')">فتح</button></td>
      </tr>`);
    });

    return `<div id="examSchedulePanel">
      ${selector}
      ${mainTable}
      ${resitCard}
      <details class="unit-more"><summary>كل الترمات والكتب</summary>
        <div class="table-wrap mt-2"><table>
          <thead><tr><th>الترم</th><th>الكتاب</th><th>المواد</th><th>التخلفات</th><th>الحالة</th><th></th></tr></thead>
          <tbody>${allRows || '<tr><td colspan="6">لا ترمات بكتب بعد.</td></tr>'}</tbody>
        </table></div>
      </details>
    </div>`;
  }

  /* كتب الترم: كتاب الترم، وكتاب موضعه، وكل كتب فصله — بلا تكرار.
     الترم الواحد بيضم دارسين على كتابين (مثال: ٢ و٤ في ترم يناير)، ولكل كتاب
     جدوله وامتحاناته، فالقائمة تُبنى من فصل الترم لا من كتاب الترم وحده. */
  function booksOf(term, batch) {
    const list = new Set();
    if (term && term.studyBook) list.add(String(term.studyBook));
    if (term && batch && typeof AcademicBatches !== 'undefined') {
      const position = batch.termIds.findIndex(id => String(id) === String(term.id)) + 1;
      const slotBook = AcademicBatches.bookForSlot(batch.id, position || 1);
      if (slotBook) list.add(slotBook);
    }
    if (term && typeof Helpers !== 'undefined' && typeof Helpers.allowedBooksForTerm === 'function') {
      const number = typeof Helpers.termNumber === 'function' ? Helpers.termNumber(term) : 1;
      (Helpers.allowedBooksForTerm(number) || []).forEach(book => { if (book) list.add(String(book)); });
    }
    /* كتاب الترم وكتاب موضعه أولًا؛ وبلا أي منهما تُعرض الكتب المعروفة */
    return list.size ? [...list].filter(Boolean) : books();
  }

  function selectBatch(batchId) {
    _sel.batchId = String(batchId || '');
    _sel.termId = '';
    _sel.book = '';
    if (typeof renderApp === 'function') renderApp();
  }
  function selectTerm(termId) {
    _sel.termId = String(termId || '');
    _sel.book = '';
    if (typeof renderApp === 'function') renderApp();
  }
  function selectBook(book) {
    _sel.book = String(book || '');
    if (typeof renderApp === 'function') renderApp();
  }

  /* المواد من نفس قائمة درجات الامتحانات والمنهج، لا نص حر */
  function subjectOptions(currentValue) {
    /* مواد الترم من منهجه: مادة أُسقطت من الترم لا تُدرج في جدوله */
    const term = currentTerm(currentBatch());
    const termBook = currentBook(term, currentBatch());
    const base = (typeof Helpers !== 'undefined' && typeof Helpers.getSubjectsForTerm === 'function')
      ? Helpers.getSubjectsForTerm(term?.id, termBook)
      : ((typeof Helpers !== 'undefined' && typeof Helpers.getSubjectsAll === 'function') ? Helpers.getSubjectsAll() : []);
    const all = (typeof Helpers !== 'undefined' && typeof Helpers.getSubjectsAll === 'function') ? Helpers.getSubjectsAll() : [];
    const subjects = base.slice();
    /* صف قديم بمادة خرجت من المنهج يبقى قابلًا للقراءة والاختيار، فلا يضيع سطره */
    if (currentValue && !subjects.some(subject => String(subject.value) === String(currentValue))) {
      const kept = all.find(subject => String(subject.value) === String(currentValue));
      if (kept) subjects.push(kept);
    }
    return subjects
      .filter(subject => subject.retired !== true || String(subject.value) === String(currentValue))
      .map(subject => `<option value="${esc(subject.value)}" ${String(subject.value) === String(currentValue) ? 'selected' : ''}>${esc(`${subject.icon || ''} ${subject.label}`.trim())}${subject.retired === true ? ' (مسحوبة)' : ''}</option>`)
      .join('');
  }

  function rowInputs(prefix, rows) {
    const list = rows.length ? rows : [{ subject: '', date: '', time: '', note: '' }];
    return list.map((row, index) => `<tr>
      <td><select id="${prefix}Subject${index}"><option value="">اختر المادة</option>${subjectOptions(row.subject)}</select></td>
      <td><input type="date" id="${prefix}Date${index}" value="${esc(row.date)}"></td>
      <td><input type="time" id="${prefix}Time${index}" value="${esc(row.time)}"></td>
      <td><input type="number" id="${prefix}Duration${index}" min="0" max="300" value="${esc(row.duration || '')}" placeholder="دقيقة"></td>
      <td><input type="text" id="${prefix}Note${index}" value="${esc(row.note)}" placeholder="ملاحظة"></td>
    </tr>`).join('');
  }

  /* اليوم هو الوحدة: تاريخ واحد وعدة مواد، لكل مادة وقتها */
  function dayBlock(day = { date: '', sittings: [] }, dayIndex = 0) {
    const sittings = day.sittings && day.sittings.length ? day.sittings : [{ subject: '', time: '', note: '' }];
    return `<div class="card mb-1 es-day" data-day="${dayIndex}">
      <div class="flex-between" style="gap:8px;align-items:flex-end;flex-wrap:wrap">
        <div class="form-group" style="margin:0"><label>تاريخ اليوم</label><input type="date" class="es-day-date" value="${esc(day.date)}"></div>
        <div class="flex gap-1">
          <button type="button" class="btn btn-outline btn-sm" onclick="ExamScheduleUI.addSitting(this)">＋ مادة في هذا اليوم</button>
          ${UI.iconAction({ name: 'reject', label: 'حذف اليوم', tone: 'danger', onClick: `this.closest('.es-day').remove()` })}
        </div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>المادة</th><th>الوقت</th><th>المدة (دقيقة)</th><th>ملاحظة</th><th></th></tr></thead>
        <tbody class="es-sittings">${sittings.map((sitting, i) => `<tr class="es-sitting">
          <td><select class="es-subject"><option value="">اختر المادة</option>${subjectOptions(sitting.subject)}</select></td>
          <td><input type="time" class="es-time" value="${esc(sitting.time)}"></td>
          <td><input type="number" class="es-duration" min="0" max="300" value="${esc(sitting.duration || '')}" placeholder="دقيقة"></td>
          <td><input type="text" class="es-note" value="${esc(sitting.note)}" placeholder="ملاحظة"></td>
          <td style="width:1%">${UI.iconAction({ name: 'reject', label: 'حذف المادة', tone: 'danger', onClick: `this.closest('tr').remove()` })}</td>
        </tr>`).join('')}</tbody></table></div>
    </div>`;
  }

  function addDay() {
    const host = document.getElementById('esDays');
    if (!host) return;
    const index = host.querySelectorAll('.es-day').length;
    host.insertAdjacentHTML('beforeend', dayBlock({ date: '', sittings: [] }, index));
  }

  function addSitting(button) {
    const day = button.closest('.es-day');
    const body = day?.querySelector('.es-sittings');
    if (!body) return;
    body.insertAdjacentHTML('beforeend', `<tr class="es-sitting">
      <td><select class="es-subject"><option value="">اختر المادة</option>${subjectOptions('')}</select></td>
      <td><input type="time" class="es-time"></td>
      <td><input type="number" class="es-duration" min="0" max="300" placeholder="دقيقة"></td>
      <td><input type="text" class="es-note" placeholder="ملاحظة"></td>
      <td style="width:1%">${UI.iconAction({ name: 'reject', label: 'حذف المادة', tone: 'danger', onClick: `this.closest('tr').remove()` })}</td>
    </tr>`);
  }

  function readDays() {
    const days = [];
    document.querySelectorAll('#esDays .es-day').forEach(block => {
      const date = block.querySelector('.es-day-date')?.value || '';
      const sittings = [];
      block.querySelectorAll('.es-sitting').forEach(row => {
        const select = row.querySelector('.es-subject');
        if (!select || !select.value) return;
        const label = select.selectedOptions?.[0]?.textContent || '';
        sittings.push({
          subject: select.value,
          subjectLabel: label.replace(' (مسحوبة)', '').trim(),
          time: row.querySelector('.es-time')?.value || '',
          duration: row.querySelector('.es-duration')?.value || '',
          note: row.querySelector('.es-note')?.value || ''
        });
      });
      if (date && sittings.length) days.push({ date, sittings });
    });
    return days;
  }

  function openBuilder(termId, bookId) {
    const term = terms().find(item => String(item.id) === String(termId)) || {};
    const draft = ExamSchedule.draftFor(termId, bookId);
    const base = draft || ExamSchedule.approvedFor(termId, bookId) || { rows: [], resits: [] };
    const approved = ExamSchedule.approvedFor(termId, bookId);
    const content = `
      <h3 style="margin-top:0">جدول امتحانات ${esc(bookId)} — ${esc(term.termLabel || term.term || '')}</h3>
      <div class="gold-line"></div>
      ${approved
        ? `<div class="info-msg">يوجد جدول معتمد (v${esc(approved.version)}). أي تغيير يحتاج سبباً ويُرفع للأب الكاهن.</div>`
        : `<div class="info-msg">الجدول يُحفظ مسودة ويُرفع إلى الأب الكاهن في مركز الاعتمادات باسم «اعتماد جدول الامتحانات»، ولا يُنشر للدارسين قبل اعتماده.</div>`}
      <div class="section-header">أيام الامتحان (لكل يوم عدة مواد، ولكل مادة وقتها)</div>
      <div id="esDays">${ExamSchedule.groupedByDay(base).map((day, index) => dayBlock(day, index)).join('') || dayBlock({ date: '', sittings: [] }, 0)}</div>
      <button type="button" class="btn btn-outline btn-sm mt-1" onclick="ExamScheduleUI.addDay()">＋ إضافة يوم امتحان</button>
      <div class="section-header">الامتحانات الإضافية (قسم مستقل)</div>
      <div class="table-wrap"><table><thead><tr><th>المادة</th><th>التاريخ</th><th>الوقت</th><th>المدة (دقيقة)</th><th>ملاحظة</th></tr></thead>
        <tbody id="resitRows">${rowInputs('rs', ExamSchedule.normalizeRows(base.resits))}</tbody></table></div>
      ${approved ? `<div class="form-group"><label>سبب التغيير</label><input type="text" id="esReason" placeholder="يُرسل مع الطلب إلى الأب الكاهن"></div>` : ''}
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-primary" onclick="ExamScheduleUI.saveDraft('${esc(termId)}','${esc(bookId)}')">💾 حفظ المسودة</button>
      </div>`;
    if (typeof showModal === 'function') showModal(content, 'modal-lg');
  }

  function readRows(prefix) {
    const rows = [];
    for (let index = 0; index < 200; index += 1) {
      const subject = document.getElementById(`${prefix}Subject${index}`);
      if (!subject) break;
      const label = subject.selectedOptions?.[0]?.textContent || '';
      rows.push({
        subject: subject.value,
        subjectLabel: label.replace(' (مسحوبة)', '').trim(),
        date: document.getElementById(`${prefix}Date${index}`)?.value || '',
        time: document.getElementById(`${prefix}Time${index}`)?.value || '',
        duration: document.getElementById(`${prefix}Duration${index}`)?.value || '',
        note: document.getElementById(`${prefix}Note${index}`)?.value || ''
      });
    }
    return rows.filter(row => String(row.subject || '').trim() && row.date);
  }

  function saveDraft(termId, bookId) {
    const reason = document.getElementById('esReason')?.value || '';
    let saved;
    try {
      saved = ExamSchedule.saveDraft(termId, bookId, { days: readDays(), resits: readRows('rs') }, user(), { reason });
    } catch (error) {
      return toast(error.message, 'error');
    }
    toast('⏳ جارٍ حفظ المسودة...', 'info');
    saved.write.then(() => {
      if (saved.selfApproved) {
        toast(saved.record.midTermChange
          ? '✅ حُفظ تعديل الجدول واعتُمد ونُشر باسمك، وسُجّل السبب معه.'
          : '✅ حُفظ الجدول واعتُمد ونُشر للدارسين باسمك.');
      } else {
        toast(saved.record.midTermChange
          ? '✅ رُفع طلب تعديل الجدول إلى الأب الكاهن. لا يُنشر قبل اعتماده.'
          : '✅ حُفظ الجدول مسودة، ورُفع طلب اعتماده إلى الأب الكاهن في مركز الاعتمادات. لا يُنشر حتى يعتمده.');
      }
      if (typeof closeModal === 'function') closeModal();
      if (typeof renderApp === 'function') renderApp();
    }).catch(error => toast(error.message || 'تعذّر حفظ الجدول', 'error'));
  }

  function approve(termId, bookId) {
    const draft = ExamSchedule.draftFor(termId, bookId);
    let reason = '';
    if (draft && draft.midTermChange === true) {
      reason = typeof prompt === 'function' ? (prompt('سبب اعتماد تعديل الجدول (يُسجَّل ويُبلَّغ للدارسين):') || '') : '';
      if (!String(reason).trim()) return toast('اعتماد تعديل الجدول يحتاج سبباً مكتوباً', 'error');
    }
    let result;
    try {
      result = ExamSchedule.approve(termId, bookId, user(), { reason, version: draft?.version });
    } catch (error) {
      return toast(error.message, 'error');
    }
    toast('⏳ جارٍ اعتماد الجدول...', 'info');
    result.write.then(() => {
      closeMatchingRequest(termId, bookId, result.record);
      toast(`✅ اعتُمد الجدول v${result.record.version} ونُشر على دارسي الكتاب والخدام`);
      if (typeof renderApp === 'function') renderApp();
    }).catch(error => toast(error.message || 'تعذّر اعتماد الجدول', 'error'));
  }

  function closeMatchingRequest(termId, bookId, record) {
    if (typeof ApprovalCenter === 'undefined' || typeof ApprovalCenter.reviewRequest !== 'function') return;
    const open = (AppData.approvalRequests || []).find(r => r.status === 'submitted'
      && r.operationType === 'exam_schedule'
      && String(r.targetRef?.termId || '') === String(termId)
      && String(r.targetRef?.bookId || '') === String(bookId)
      && Number(r.targetRef?.version || 0) === Number(record.version));
    if (!open) return;
    try {
      ApprovalCenter.reviewRequest({ requestId: open.id, actor: user(), decision: 'approved', reason: record.approvalReason || '' });
    } catch (_) {}
  }

  /* العرض: مجمّع باليوم، والإضافي قسم مستقل في النهاية */
  function renderSchedule(version, options = {}) {
    if (!version) return '';
    const days = ExamSchedule.groupedByDay(version);
    const resits = ExamSchedule.resitRows(version);
    const dayHtml = days.length ? days.map(day => `
      <div class="card mb-1">
        <div class="card-title">📅 ${esc(day.date)}</div>
        <div class="table-wrap"><table><thead><tr><th>المادة</th><th>الوقت</th><th>ملاحظة</th></tr></thead><tbody>
          ${(day.sittings || day.rows || []).map(row => `<tr><td>${esc(row.subjectLabel || row.subject)}</td><td>${esc(row.time || '—')}</td><td>${esc(row.note || '—')}</td></tr>`).join('')}
        </tbody></table></div>
      </div>`).join('') : '<div class="info-msg">لا مواد في الجدول بعد.</div>';
    const resitHtml = resits.length ? `
      <div class="card mb-1" style="border-color:#c62828">
        <div class="card-title">🔁 الامتحانات الإضافية (قسم مستقل)</div>
        <div class="table-wrap"><table><thead><tr><th>المادة</th><th>التاريخ</th><th>الوقت</th><th>ملاحظة</th></tr></thead><tbody>
          ${resits.map(row => `<tr><td>${esc(row.subjectLabel || row.subject)}</td><td>${esc(row.date)}</td><td>${esc(row.time || '—')}</td><td>${esc(row.note || '—')}</td></tr>`).join('')}
        </tbody></table></div>
      </div>` : '';
    return `${options.title ? `<div class="card-title">${esc(options.title)}</div><div class="gold-line"></div>` : ''}${dayHtml}${resitHtml}`;
  }

  function openView(termId, bookId) {
    const version = ExamSchedule.draftFor(termId, bookId) || ExamSchedule.approvedFor(termId, bookId);
    if (!version) return toast('لا جدول لعرضه', 'error');
    const content = `<h3 style="margin-top:0">عرض جدول الامتحانات — ${esc(version.studyBook || bookId)}</h3>
      <div class="gold-line"></div>
      <div class="info-msg">الإصدار v${esc(version.version)} — ${version.status === 'approved' ? `معتمد من ${esc(version.approvedByName || '')}` : 'مسودة لم تُنشر'}${version.midTermChange ? ' • تعديل على جدول معتمد' : ''}${version.changeReason ? ` • السبب: ${esc(version.changeReason)}` : ''}</div>
      ${renderSchedule(version)}
      <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
      ${ExamSchedule.canBuild(user()) ? `<button class="btn btn-outline" onclick="ExamScheduleUI.openBuilder('${esc(termId)}','${esc(bookId)}')">✏️ تعديل</button>` : ''}
      ${ExamSchedule.canApprove(user()) && version.status === 'draft' ? `<button class="btn btn-gold" onclick="ExamScheduleUI.approve('${esc(termId)}','${esc(bookId)}')">✅ اعتماد</button>` : ''}</div>`;
    if (typeof showModal === 'function') showModal(content, 'modal-lg');
  }

  /* الدارس: النسخة المعتمدة لترمه وكتابه فقط، وبلا شيء غيره */
  function renderForStudent(student, termId) {
    const version = ExamSchedule.forStudent(student, termId);
    if (!version) {
      return typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
        icon: '🗓️', title: 'لم يُنشر جدول امتحانات بعد',
        message: 'يظهر هنا جدول ترمك وكتابك بعد اعتماده من الأب الكاهن.'
      }) : '<div class="empty-state">لم يُنشر جدول امتحانات بعد</div>';
    }
    return renderSchedule(version);
  }

  return { renderPanel, openBuilder, saveDraft, approve, openView, renderSchedule, renderForStudent, addDay, addSitting, readDays, selectBatch, selectTerm, selectBook, booksOf };
})();
