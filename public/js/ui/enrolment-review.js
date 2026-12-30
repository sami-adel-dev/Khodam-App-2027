/* ============================================================
   شاشة مراجعة بيانات الالتحاق (V5.0).
   تُفتح من «الإدارة الأكاديمية» في مركز الإعدادات — لا بند جديد في القائمة.
   جدول واحد: الدارس، دفعة تسجيله، كتاب بدايته، دورته، كتابه الحالي، وحالته.
   السطر الذي يحتاج تأكيدًا لا يُقبل جماعًا حتى يُراجَع، والحفظ يكتب
   الحقول الخمسة وحدها، ويوقف نفسه لو تغيّر سجل الدارس تحت المعاينة.
   ============================================================ */
const EnrolmentReviewUI = (() => {
  let _open = false;
  let _busy = false;
  let _acked = new Set();
  let _edits = new Map();
  let _plan = null;

  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value == null ? '' : value));
  const toast = (message, type = 'success') => { if (typeof showToast === 'function') showToast(message, type); };
  const user = () => (typeof State !== 'undefined' ? State.currentUser : null);
  function canReview() {
    try {
      return typeof TermSettings !== 'undefined' && typeof TermSettings.canApprove === 'function'
        ? Boolean(TermSettings.canApprove(user())) : false;
    } catch (_) { return false; }
  }
  const count = (n, key) => {
    try { return typeof ArCount !== 'undefined' ? ArCount.label(Number(n) || 0, key) : String(n); } catch (_) { return String(n); }
  };
  const actor = () => ({ name: user()?.data?.name || user()?.name || '' });

  function studentsWithEdits() {
    const list = (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [];
    return list.map(student => (_edits.has(String(student.id)) ? { ...student, ..._edits.get(String(student.id)) } : student));
  }

  function build() {
    if (typeof EnrolmentReview === 'undefined') return null;
    const catalog = (typeof TermSettings !== 'undefined' && typeof TermSettings.catalog === 'function') ? TermSettings.catalog() : [];
    const activeTermId = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
      ? AttendanceEngine.currentTermKey()
      : (typeof AppData !== 'undefined' ? AppData.settings?.activeTermId : '');
    return EnrolmentReview.buildPlan({ students: studentsWithEdits(), catalog, activeTermId });
  }

  function refresh() { _plan = build(); }
  function isOpen() { return _open; }

  function open() {
    if (!canReview()) { toast('مراجعة بيانات الالتحاق للأب الكاهن', 'error'); return; }
    _open = true;
    _acked = new Set();
    _edits = new Map();
    refresh();
    if (typeof renderApp === 'function') renderApp();
  }

  function close() {
    _open = false;
    _plan = null;
    _edits = new Map();
    _acked = new Set();
    if (typeof renderApp === 'function') renderApp();
  }

  /* مراجعة سطر: يفتح سببه، ولا يُحتسب مقبولًا صامتًا */
  function acknowledge(studentId) {
    _acked.add(String(studentId));
    refresh();
    if (typeof renderApp === 'function') renderApp();
  }

  function editOf(studentId) {
    const key = String(studentId);
    if (!_edits.has(key)) _edits.set(key, {});
    return _edits.get(key);
  }

  function setEntryBook(studentId, book) {
    editOf(studentId).entryBook = String(book || '');
    _acked.add(String(studentId));
    refresh();
    if (typeof renderApp === 'function') renderApp();
  }

  function setSeason(studentId, season) {
    editOf(studentId).enrolmentSeason = String(season) === 'second' ? 'second' : 'first';
    _acked.add(String(studentId));
    refresh();
    if (typeof renderApp === 'function') renderApp();
  }

  async function readStudent(studentId) {
    const snapshot = await getDoc(doc(db, COLLECTIONS.STUDENTS, String(studentId)));
    return snapshot.exists() ? snapshot.data() : null;
  }

  /* الحارس: ما رآه المراجع هو ما يُكتب فوقه */
  async function writeRow(row) {
    const live = await readStudent(row.studentId);
    if (!live) return { studentId: row.studentId, name: row.name, ok: false, reason: 'لم يبق موجودًا' };
    if (EnrolmentReview.revisionOf(live) !== row.revision) {
      return { studentId: row.studentId, name: row.name, ok: false, reason: 'تغيّر سجله بعد فتح المراجعة' };
    }
    const patch = EnrolmentReview.patchFor(row, actor());
    await DB.updateStudent(row.studentId, patch);
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      DB.addLog({
        action: 'مراجعة بيانات الالتحاق',
        target: row.name,
        details: `دفعة التسجيل: ${patch.enrolmentBatch || '—'} • كتاب البداية: ${patch.entryBook || '—'} • الكتاب الحالي: ${patch.studyBook || row.storedBook || '—'}`
      }).catch(() => {});
    }
    return { studentId: row.studentId, name: row.name, ok: true, reason: '' };
  }

  async function saveRows(rows) {
    if (_busy) return;
    if (!canReview()) { toast('مراجعة بيانات الالتحاق للأب الكاهن', 'error'); return; }
    if (!rows.length) { toast('لا شيء يُحفظ'); return; }
    _busy = true;
    if (typeof showLoading === 'function') showLoading(`جارٍ حفظ ${count(rows.length, 'student')}…`);
    const results = [];
    try {
      for (const row of rows) {
        try { results.push(await writeRow(row)); }
        catch (error) { results.push({ studentId: row.studentId, name: row.name, ok: false, reason: Helpers.safeErrorMessage(error, 'تعذّر الحفظ') }); }
      }
    } finally {
      _busy = false;
      if (typeof hideLoading === 'function') hideLoading();
    }
    const saved = results.filter(row => row.ok).length;
    const failed = results.filter(row => !row.ok);
    _edits = new Map();
    _acked = new Set();
    refresh();
    if (typeof renderApp === 'function') renderApp();
    if (failed.length) {
      toast(`حُفظ ${count(saved, 'student')}، وتعذّر ${count(failed.length, 'student')}: ${failed.slice(0, 3).map(row => `${row.name} — ${row.reason}`).join(' • ')}`, 'error');
    } else {
      toast(`تم حفظ بيانات ${count(saved, 'student')}`);
    }
  }

  function saveOne(studentId) {
    const row = (_plan?.rows || []).find(item => item.studentId === String(studentId));
    if (row) saveRows([row]);
  }

  function saveAll() {
    const rows = _plan?.rows || [];
    const ready = EnrolmentReview.bulkReady(rows, _acked);
    if (!ready.ok) {
      toast(`فيه ${count(ready.count, 'student')} محتاج تأكيد ولم يُراجَع بعد: ${ready.pending.slice(0, 3).map(row => row.name).join('، ')}`, 'warning');
      return;
    }
    saveRows(rows.filter(row => row.state !== EnrolmentReview.CONFIRMED));
  }

  function stateChip(row) {
    if (row.state === EnrolmentReview.NEEDS_REVIEW) {
      const acked = _acked.has(row.studentId);
      return `<span class="badge badge-warning">${acked ? 'رُوجع — بانتظار الحفظ' : 'محتاج تأكيد'}</span>`;
    }
    if (row.state === EnrolmentReview.CONFIRMED) return '<span class="badge badge-success">مؤكد</span>';
    return '<span class="badge badge-info">متسق</span>';
  }

  function reasonLine(row) {
    const parts = [];
    if (row.reasons.length) parts.push(`<div class="footnote" style="color:var(--danger)">${esc(row.reasons.join(' • '))}</div>`);
    if (row.notes.length) parts.push(`<div class="footnote">${esc(row.notes.join(' • '))}</div>`);
    return parts.join('');
  }

  function bookSelect(row) {
    const options = row.cycleBooks.length ? row.cycleBooks : [row.entryBook].filter(Boolean);
    const list = options.includes(row.entryBook) || !row.entryBook ? options : [row.entryBook, ...options];
    return `<select class="input-sm" onchange="EnrolmentReviewUI.setEntryBook('${esc(row.studentId)}', this.value)">
      ${list.map(book => `<option value="${esc(book)}" ${book === row.entryBook ? 'selected' : ''}>${esc(book)}</option>`).join('')}
    </select>`;
  }

  function seasonSelect(row) {
    return `<select class="input-sm" onchange="EnrolmentReviewUI.setSeason('${esc(row.studentId)}', this.value)">
      <option value="first" ${row.enrolmentSeason === 'first' ? 'selected' : ''}>يوليو ← ديسمبر</option>
      <option value="second" ${row.enrolmentSeason === 'second' ? 'selected' : ''}>يناير ← يونيو</option>
    </select>`;
  }

  function rowHtml(row) {
    const acked = _acked.has(row.studentId);
    const action = (row.state === EnrolmentReview.NEEDS_REVIEW && !acked)
      ? `<button type="button" class="btn btn-outline btn-sm" onclick="EnrolmentReviewUI.acknowledge('${esc(row.studentId)}')">راجعته</button>`
      : `<button type="button" class="btn btn-ghost btn-sm" onclick="EnrolmentReviewUI.saveOne('${esc(row.studentId)}')">حفظ</button>`;
    return `<tr>
      <td data-label="الدارس">${esc(row.name)}<div class="footnote">${esc(row.studentId)}</div></td>
      <td data-label="دفعة التسجيل">${esc(row.enrolmentBatch || '—')}${row.enrolmentBatchSource === 'derived' ? ' <small>(مستنتجة)</small>' : ''}
        <div class="footnote">فصل الالتحاق: ${seasonSelect(row)}</div></td>
      <td data-label="كتاب البداية">${bookSelect(row)}${row.entryBookSource === 'inferred' ? ' <small>مقترح</small>' : ''}
        <div class="footnote">${esc(row.cycleName || '—')}: ${esc(row.cycleBooks.join(' ← '))}</div></td>
      <td data-label="الكتاب الحالي">${esc(row.currentBook || '—')}${row.bookChanges ? `<div class="footnote">يتغيّر عن ${esc(row.storedBook || '—')}</div>` : ''}</td>
      <td data-label="الحالة">${stateChip(row)}${reasonLine(row)}</td>
      <td data-label="إجراء">${action}</td>
    </tr>`;
  }

  function render() {
    if (typeof EnrolmentReview === 'undefined') return '';
    refresh();
    const rows = _plan?.rows || [];
    const summary = _plan?.summary || { total: 0, needsReview: 0, consistent: 0, confirmed: 0, bookChanges: 0, missingBatch: 0 };
    const ready = EnrolmentReview.bulkReady(rows, _acked);
    const pendingNames = ready.pending.slice(0, 5).map(row => row.name).join('، ');
    const toWrite = rows.filter(row => row.state !== EnrolmentReview.CONFIRMED).length;
    const line = [
      `المجموع: ${count(summary.total, 'student')}`,
      `محتاج تأكيد: ${count(summary.needsReview, 'student')}`,
      `متسق: ${count(summary.consistent, 'student')}`,
      `مؤكد: ${count(summary.confirmed, 'student')}`
    ].join(' • ');
    return `<div class="page-head">
        <div><h1>مراجعة بيانات الالتحاق</h1>
          <div class="sub">دفعة التسجيل وكتاب البداية لكل دارس، ومنهما تُحسب دورته وكتابه الحالي. لا يُحفظ شيء قبل تأكيدك.</div></div>
        <div class="acts">
          <button type="button" class="btn btn-ghost btn-sm" onclick="EnrolmentReviewUI.close()">← رجوع إلى الإدارة الأكاديمية</button>
        </div>
      </div>
      <div class="info-msg">${esc(line)}</div>
      ${summary.bookChanges ? `<div class="warn-msg">الكتاب الحالي سيتغيّر عند ${count(summary.bookChanges, 'student')} بعد الحفظ، لأن المحسوب من الدورة والموضع يخالف المخزَّن.</div>` : ''}
      <div class="card">
        <div class="table-wrap"><table class="table-responsive-cards">
          <thead><tr><th>الدارس</th><th>دفعة التسجيل</th><th>كتاب البداية والدورة</th><th>الكتاب الحالي</th><th>الحالة</th><th>إجراء</th></tr></thead>
          <tbody>${rows.length ? rows.map(rowHtml).join('') : '<tr><td colspan="6"><div class="empty-state">لا دارسين مسجّلين</div></td></tr>'}</tbody>
        </table></div>
        <div class="table-actions mt-2">
          <button type="button" class="btn btn-gold" ${ready.ok && toWrite ? '' : 'disabled'} onclick="EnrolmentReviewUI.saveAll()">تأكيد وحفظ الكل (${esc(String(toWrite))})</button>
        </div>
        ${ready.ok ? '' : `<div class="footnote">قبل الحفظ الجماعي: ${count(ready.count, 'student')} محتاج تأكيد ولم يُراجَع${pendingNames ? ` — ${esc(pendingNames)}` : ''}. اضغط «راجعته» على كل سطر بعد قراءة سببه، أو عدّل كتاب البداية.</div>`}
        <div class="footnote">الاستنتاج للدارسين القدامى: كتاب البداية = الكتاب المخزَّن رجوعًا بعدد ترماته الناجحة. والحفظ يكتب دفعة التسجيل وفصل الالتحاق وكتاب البداية وموضعه، ويُبقي سجل كل ترم كما هو.</div>
      </div>`;
  }

  return { isOpen, open, close, render, acknowledge, setEntryBook, setSeason, saveOne, saveAll, refresh };
})();
