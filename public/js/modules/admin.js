function openNotesModal(studentId, studentName, week) {
  if (State.currentUser?.type === 'student') {
    showToast('⚠️ غير مصرح لك بعرض أو إضافة ملاحظات الافتقاد', 'error');
    return;
  }
  const notes = AppData.visitationNotes.filter(n => n.studentId === studentId && n.week === week);
  const name = State.currentUser?.data?.name || 'خادم إعداد خدام';
  const canAdd = State.currentUser?.type === 'servant' ? Helpers.canAddVisitationNotes(State.currentUser.data) : true;
  const safeStudentId = Helpers.escapeHtml(studentId);
  const safeNameAttr = Helpers.escapeHtml(String(name).replace(/['"\\]/g, ''));
  showModal(`
    <h3>📔 ملاحظات - ${Helpers.escapeHtml(studentName)}</h3>
    ${notes.length > 0 ? `<div style="max-height:250px;overflow-y:auto;margin-bottom:12px;">${notes.map(n => `
      <div class="note-card"><div class="note-header"><span class="badge badge-info">${Helpers.escapeHtml(Helpers.getCategoryLabel(n.category))}</span><span>${Helpers.escapeHtml(Helpers.formatDateTime(n.createdAt))}</span></div><div class="note-body">${Helpers.escapeHtml(n.text)}</div></div>
    `).join('')}</div>` : ''}
    ${canAdd ? `
      <hr><h4>➕ إضافة</h4>
      <div class="form-group"><label>التصنيف</label><select id="noteCategory">${Helpers.getNoteCategories().map(c => `<option value="${Helpers.escapeHtml(c.value)}">${Helpers.escapeHtml(c.label)}</option>`).join('')}</select></div>
      <div class="form-group"><label>الملاحظة</label><textarea id="noteText" rows="3"></textarea></div>
      <div class="modal-actions">
        <button class="btn btn-gold" onclick="saveNote('${safeStudentId}', ${Number(week) || 1}, '${safeNameAttr}')">💾 حفظ</button>
        <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
      </div>
    ` : `<div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`}
  `);
}

async function saveNote(studentId, week, servantName) {
  const user = State.currentUser;
  const canAdd = user?.type === 'admin' || (user?.type === 'servant' && Helpers.canAddVisitationNotes(user.data));
  if (!canAdd) { showToast('⚠️ لا تملك صلاحية إضافة ملاحظات', 'error'); return; }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveNote', 1500).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const cat = document.getElementById('noteCategory').value;
  const text = Helpers.sanitizeText(document.getElementById('noteText').value, 2000);
  if (!text) { showToast('اكتب الملاحظة', 'error'); return; }
  try {
    const saved = await DB.addVisitationNote({ studentId, week, category: cat, text, servantName: user?.data?.name || servantName, classGroup: AppData.students.find(s => s.id === studentId)?.classGroup || '' });
    AppData.visitationNotes.push(saved);
    closeModal();
    showToast('✅ تم');
    renderApp();
  } catch (e) { showToast('❌ فشل الحفظ', 'error'); }
}

function canManageActiveSessions() {
  const user = State.currentUser;
  if (!user) return false;
  return user.type === 'admin' || Helpers.isSuperAdmin(user.data) || Helpers.hasMatrixPermission(user.data, 'system', 'viewAuditLog');
}

async function forceLogoutUser(sessionId, userName) {
  if (!canManageActiveSessions()) { showToast('⚠️ لا تملك صلاحية إدارة الجلسات', 'error'); return; }
  if (!confirm(`هل تريد إخراج "${userName}" من النظام؟`)) return;
  try {
    showLoading('جارٍ إخراج المستخدم...');
    await SessionTracker.forceLogout(sessionId);
    DB.addLog({ action: 'إخراج مستخدم', target: userName, details: 'إخراج قسري بواسطة المسؤول' });
    showToast(`✅ تم إخراج "${userName}" من النظام`);
    renderApp();
  } catch (e) { showToast('❌ فشل الإخراج', 'error'); }
  finally { hideLoading(); }
}

async function cleanupSessions() {
  if (!canManageActiveSessions()) { showToast('⚠️ لا تملك صلاحية تنظيف الجلسات', 'error'); return; }
  if (!confirm('هل تريد تنظيف الجلسات القديمة (أكثر من 5 دقائق)؟')) return;
  try {
    showLoading('جارٍ التنظيف...');
    await SessionTracker.cleanupOldSessions();
    showToast('✅ تم تنظيف الجلسات القديمة');
    renderApp();
  } catch (e) { showToast('❌ فشل', 'error'); }
  finally { hideLoading(); }
}

function addCurriculumSubject() {
  const editor = document.getElementById('curriculumSubjectsEditor');
  if (!editor) return;
  const row = document.createElement('div');
  row.className = 'curriculum-subject-row';
  row.style.cssText = 'display:grid;grid-template-columns:minmax(180px,1.5fr) minmax(220px,1fr) 90px repeat(2,auto) auto;gap:8px;align-items:center;padding:10px;border:1px solid var(--border-color);border-radius:10px';
  row.innerHTML = `
    <input type="text" class="subject-name" value="" placeholder="اسم المادة الجديدة">
    <select class="subject-books" multiple size="2" title="الكتب المرتبطة بالمادة">
      ${SystemConfig.books().map(book => `<option value="${Helpers.escapeHtml(book)}" ${book === SystemConfig.books()[0] ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('')}
    </select>
    <input type="number" class="subject-exam-questions" min="1" value="30" title="عدد أسئلة الامتحان">
    <label><input type="checkbox" class="subject-count-total" checked> تدخل في المجموع</label>
    <label><input type="checkbox" class="subject-competition" checked> تدخل في المسابقة</label>
    <button type="button" class="btn btn-outline btn-sm" onclick="this.closest('.curriculum-subject-row').remove()">🗑️</button>
  `;
  editor.appendChild(row);
  row.querySelector('.subject-name').focus();
}

/* المنهج لا يملك عضوية المواد: يعدّل إعدادات كل مادة قائمة فقط،
   والإضافة والسحب من مكان واحد هو بطاقة المواد في القوائم المنسدلة. */
function collectCurriculumSubjects() {
  const subjects = [];
  const seen = new Set();
  document.querySelectorAll('#curriculumSubjectsEditor .curriculum-subject-row').forEach((row, index) => {
    const name = row.querySelector('.subject-name')?.value.trim();
    if (!name) return;
    const key = String(row.dataset.value || '').trim() || name;
    if (seen.has(key)) return;
    seen.add(key);
    /* القيمة الثابتة تُحفظ كما هي: تغيير الاسم لا يغيّر قيمة السجل القديم */
    const existingValue = row.dataset.value || '';
    const valueBase = name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || `subject-${index + 1}`;
    const value = existingValue || `${valueBase}-${index + 1}`;
    const selectedBooks = Array.from(row.querySelector('.subject-books')?.selectedOptions || []).map(option => option.value);
    subjects.push(normalizeSubject({
      id: value,
      value,
      label: name,
      icon: row.dataset.icon || '📚',
      books: selectedBooks.length ? selectedBooks : ['الكتاب الأول'],
      examQuestions: parseInt(row.querySelector('.subject-exam-questions')?.value) || 30,
      countInTotal: row.querySelector('.subject-count-total')?.checked === true,
      competition: row.querySelector('.subject-competition')?.checked === true,
      retired: row.dataset.retired === 'true'
    }));
  });
  return subjects;
}

function termCatalogRow(item = {}) {
  const selectedBook = item.studyBook || '';
  const active = item.id && item.id === AppData.settings.activeTermId;
  return `<tr class="term-catalog-row" data-existing-id="${Helpers.escapeHtml(item.id || '')}"><td><select class="term-book"><option value="">اختر الكتاب</option>${SystemConfig.books().map(book => `<option value="${Helpers.escapeHtml(book)}" ${book === selectedBook ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('')}</select></td><td><input class="term-year" value="${Helpers.escapeHtml(item.academicYear || AppData.settings.academicYear || '')}" placeholder="2026 / 2027"></td><td><input class="term-label" value="${Helpers.escapeHtml(item.termLabel || item.term || '')}" placeholder="الترم الأول"></td><td><input type="date" class="term-start" value="${Helpers.escapeHtml(item.startDate || '')}"></td><td><input type="date" class="term-end" value="${Helpers.escapeHtml(item.endDate || '')}"></td><td><label><input type="radio" name="activeTerm" class="term-active" ${active ? 'checked' : ''}> نشط</label> ${UI.iconAction({ name: 'reject', label: 'حذف السطر', tone: 'danger', onClick: `this.closest('tr').remove()` })}</td></tr>`;
}

function renderTermCatalogRows() {
  const catalog = Array.isArray(AppData.settings.termCatalog) ? AppData.settings.termCatalog : [];
  return (catalog.length ? catalog : []).map(termCatalogRow).join('') || '<tr class="term-catalog-empty"><td colspan="6">أضف الكتب والترمات مع تواريخها الفعلية.</td></tr>';
}

function addTermCatalogRow() {
  const container = document.getElementById('termCatalogRows');
  if (!container) return;
  container.querySelector('.term-catalog-empty')?.remove();
  container.insertAdjacentHTML('beforeend', termCatalogRow());
}

function collectTermCatalog() {
  const rows = [...document.querySelectorAll('.term-catalog-row')];
  const ids = new Set();
  const catalog = rows.map(row => {
    const studyBook = row.querySelector('.term-book')?.value.trim();
    const academicYear = row.querySelector('.term-year')?.value.trim();
    const termLabel = row.querySelector('.term-label')?.value.trim();
    const startDate = row.querySelector('.term-start')?.value || '';
    const endDate = row.querySelector('.term-end')?.value || '';
    if (!studyBook || !academicYear || !termLabel || !startDate || !endDate) throw new Error('أكمل الكتاب والعام والترم وتاريخي البداية والنهاية لكل صف');
    /* كتاب الترم يجب أن يكون من كتب ذلك الترم: الأول والثالث ← ١ أو ٣، الثاني والرابع ← ٢ أو ٤ */
    const termNumber = Helpers.termNumber({ termLabel, startDate });
    const check = Helpers.checkBookForTerm(studyBook, termNumber, null);
    if (!check.ok) throw new Error(`الترم ${termLabel}: ${check.message}`);
    if (startDate > endDate) throw new Error(`تاريخ بداية ${termLabel} يجب أن يسبق تاريخ النهاية`);
    const id = row.dataset.existingId || encodeURIComponent(`${academicYear}::${studyBook}::${termLabel}`);
    if (ids.has(id)) throw new Error('يوجد كتاب وترم مكرران في التقويم');
    ids.add(id);
    return { id, studyBook, academicYear, termLabel, startDate, endDate, active: row.querySelector('.term-active')?.checked === true };
  });
  return catalog;
}

/* ============================================================
   معالجات إعدادات النظام المركزية (بدون أي قيم مثبتة في الكود)
   ============================================================ */
function canEditSystemSettings() {
  const user = State.currentUser;
  if (!user) return false;
  if (Helpers.isDeveloper(user)) return false;
  const data = user.data || user;
  return Helpers.isFatherPriest(data) || Helpers.isServiceManager(data);
}

/* بوابة واحدة لكل كتابة إعدادات من الشاشة: أي مفتاح في السجل عليه approvalRequired
   يروح طلب اعتماد عبر SettingsDraft، والباقي يُكتب مباشرة لصاحب الصلاحية.
   لا استثناء في الشاشة: لو مفتاح المفروض ما يحتاجش اعتماد، يتغيّر في السجل نفسه. */
async function writeSettingsGated({ next, keys, reason, action, details = '' }) {
  const before = AppData.settings || {};
  const user = State.currentUser;
  if (!user || !canEditSystemSettings()) throw new Error('لا تملك صلاحية تعديل إعدادات النظام.');
  const entriesOk = (keys || []).every(key => typeof SettingsRegistry !== 'undefined' && SettingsRegistry.get(key));
  if (!entriesOk) throw new Error('مفتاح إعدادات غير معرّف في السجل.');
  const registryOn = key => (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.get === 'function')
    ? Boolean(SettingsRegistry.get(key)?.approvalRequired) || (typeof SettingsRegistry.isProtectedPolicy === 'function' && SettingsRegistry.isProtectedPolicy(key))
    : true;
  const changed = (keys || []).filter(key => JSON.stringify(next[key]) !== JSON.stringify(before[key]));
  const viaApproval = changed.filter(registryOn);
  const directKeys = changed.filter(key => !registryOn(key));
  let drafts = 0;
  if (viaApproval.length) {
    if (typeof SettingsDraft === 'undefined' || typeof SettingsDraft.submit !== 'function') {
      throw new Error('مسار الاعتماد غير محمّل، لم يُحفظ شيء');
    }
    for (const key of viaApproval) {
      const result = await SettingsDraft.submit({ key, value: next[key], reason: reason || 'تعديل إعدادات' });
      /* الأب الكاهن يكتب ويعتمد في خطوة واحدة: النتيجة direct لا draft */
      if (result && result.mode === 'draft') drafts += 1;
    }
  }
  if (directKeys.length) {
    const payload = {};
    directKeys.forEach(key => { payload[key] = next[key]; });
    const stamped = SystemConfig.snapshotInto({ ...before, ...payload, settingsVersion: bumpSettingsVersion(before) }, user.data);
    ['termSnapshots', 'termSnapshotHistory'].forEach(key => {
      if (JSON.stringify(stamped?.[key]) !== JSON.stringify(before[key])) payload[key] = stamped[key];
    });
    const saved = await DB.setSettingsConfirmed(payload);
    AppData.settings = saved || { ...before, ...payload };
  }
  if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
    await DB.addLog({ action, details: `${details}${drafts ? ` • ${drafts} طلب اعتماد` : ''}` });
  }
  return { mode: drafts && !directKeys.length ? 'draft' : 'direct', drafts, changed: changed.length };
}

function bumpSettingsVersion(settings) {
  const next = (parseFloat(settings.settingsVersion) || 1.0) + 0.1;
  return Number(next.toFixed(1));
}

function readTextareaLines(id) {
  return (document.getElementById(id)?.value || '').split('\n').map(line => line.trim()).filter(Boolean);
}

// قراءة ربط الكتب بالسنوات التدريبية من محرر الإعدادات العامة
function collectTrainingBooks() {
  const map = {};
  document.querySelectorAll('.training-year-books').forEach(select => {
    const year = select.dataset.year;
    const books = Array.from(select.selectedOptions).map(option => option.value);
    if (year && books.length) map[year] = books;
  });
  return map;
}

// إعادة حساب عدد الأسابيع تلقائيًا عند تعديل تاريخي بداية/نهاية الترم
/* عدد الأسابيع هنا وهذا الشاشة معاً من نفس الدالة: عدد مرات حلول يوم الخدمة
   بين التاريخين شاملاً. القسمة على سبعة كانت تزيد أسبوعاً حين لا تبدأ المدة
   في يوم الخدمة أو لا تنتهي فيه. */
function syncWeeksFromDates() {
  const start = document.getElementById('settingsStart')?.value;
  const end = document.getElementById('settingsEnd')?.value;
  const input = document.getElementById('settingsWeeks');
  if (!start || !end || !input) return;
  const serviceDay = (typeof SystemConfig !== 'undefined' && SystemConfig.service
    ? SystemConfig.service().serviceDay
    : 'السبت') || 'السبت';
  const weeks = (typeof TermSettings !== 'undefined' && typeof TermSettings.weeksBetween === 'function')
    ? TermSettings.weeksBetween(start, end, serviceDay)
    : Math.max(1, Math.ceil((Math.round((new Date(end) - new Date(start)) / 86400000) + 1) / 7));
  if (Number.isFinite(weeks) && weeks > 0) input.value = weeks;
}

function lookupDraftFor(key) {
  if (!lookupDrafts[key]) {
    const current = SystemConfig.lookup(key);
    lookupDrafts[key] = { active: current.active.slice(), retired: current.retired.slice() };
  }
  return lookupDrafts[key];
}

function syncLookupDraft(key) { return lookupDraftFor(key); }

/* إعادة التسمية: نص جديد لنفس الخيار، ويبقى ترتيبه */
function renameLookupOption(key, index) {
  const draft = syncLookupDraft(key);
  const current = draft.active[index];
  if (current === undefined) return;
  const next = typeof prompt === 'function' ? prompt('الاسم الجديد للخيار', current) : null;
  if (next === null || next === undefined) return;
  const value = String(next).trim();
  if (!value) { showToast('اكتب اسمًا للخيار', 'error'); return; }
  if (draft.active.some((item, i) => i !== index && item === value)) { showToast('هذا الخيار موجود بالفعل', 'error'); return; }
  draft.active[index] = value;
  lookupDrafts[key] = draft;
  renderLookupCard(key);
}

function lookupCard(list) {
  const draft = lookupDraftFor(list.key);
  const rows = draft.active.map((value, index) => `
    <tr class="lookup-row">
      <td style="font-weight:600">${Helpers.escapeHtml(value)}</td>
      <td style="white-space:nowrap;width:1%">
        ${UI.iconAction({ name: 'edit', label: 'إعادة تسمية', onClick: `renameLookupOption('${list.key}', ${index})` })}
        ${UI.iconAction({ name: 'up', label: 'أعلى', onClick: `moveLookupOption('${list.key}', ${index}, -1)` })}
        ${UI.iconAction({ name: 'down', label: 'أسفل', onClick: `moveLookupOption('${list.key}', ${index}, 1)` })}
        ${UI.iconAction({ name: 'archive', label: 'سحب من القائمة', tone: 'danger', onClick: `retireLookupOption('${list.key}', ${index})` })}
      </td>
    </tr>`).join('');
  const retired = draft.retired.length
    ? `<div class="info-msg">مسحوبة: ${draft.retired.map((value, index) => `<span class="badge">${Helpers.escapeHtml(value)} ${UI.iconAction({ name: 'restore', label: 'إرجاع', tone: 'ok', onClick: `restoreLookupOption('${list.key}', ${index})` })}</span>`).join(' ')}</div>`
    : '';
  return `<div class="card mb-2" id="lookupCard_${list.key}">
    <div class="card-title">${Helpers.escapeHtml(list.label)} <small style="font-weight:400;color:#667">(${draft.active.length} خيارًا)</small></div>
    <div class="gold-line"></div>
    <div class="info-msg">${Helpers.escapeHtml(list.where || '')}</div>
    <div class="table-wrap"><table><tbody>${rows || '<tr><td>لا خيارات بعد</td><td></td></tr>'}</tbody></table></div>
    ${retired}
    <div class="mt-2">
      <button class="btn btn-outline btn-sm" onclick="addLookupOption('${list.key}')">＋ إضافة خيار</button>
      <button class="btn btn-primary btn-sm" onclick="saveLookup('${list.key}')">💾 حفظ ${Helpers.escapeHtml(list.label)}</button>
    </div>
  </div>`;
}

/* قائمة المواد: نفس مصدر درجات الامتحانات والمنهج وجدول الامتحانات.
   الاسم يُعدَّل، والقيمة الثابتة لا تتغير. السحب يُبقي المادة لقراءة السجلات القديمة. */
function subjectListCard() {
  const subjects = (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects)) ? AppData.subjects : [];
  const rows = subjects.map(subject => `
    <tr class="lookup-row">
      <td style="font-weight:600">${Helpers.escapeHtml(subject.label)}</td>
      <td><small>${Helpers.escapeHtml((subject.books || []).join('، ') || '—')}</small></td>
      <td style="white-space:nowrap;width:1%">
        ${UI.iconAction({ name: 'edit', label: 'إعادة تسمية', onClick: `renameSubject('${Helpers.escapeHtml(subject.value)}')` })}
        ${UI.iconAction({ name: 'reject', label: 'حذف المادة', tone: 'danger', onClick: `deleteSubject('${Helpers.escapeHtml(subject.value)}')` })}
      </td>
    </tr>`).join('');
  return `<div class="card mb-2" id="lookupCard_subjects">
    <div class="card-title">📚 المواد الدراسية <small style="font-weight:400;color:#667">(${subjects.length} مادة)</small></div>
    <div class="gold-line"></div>
    <div class="info-msg">مصدر واحد للمواد: جدول الامتحانات، درجات الامتحانات في الدارسين، والمنهج. الاسم قابل للتعديل، والقيمة الثابتة لا تتغير فتبقى السجلات القديمة مقروءة باسمها المحفوظ. الحذف يحذف المادة من كل مكان.</div>
    <div class="table-wrap"><table><thead><tr><th>المادة</th><th>الكتب</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="3">لا مواد بعد</td></tr>'}</tbody></table></div>
    <div class="mt-2">
      <button class="btn btn-outline btn-sm" onclick="addSubjectToList()">＋ إضافة مادة</button>
      <button class="btn btn-primary btn-sm" onclick="saveSubjectList(list => list, 'حفظ المواد')">💾 حفظ المواد</button>
    </div>
  </div>`;
}

async function saveSubjectList(mutate, logLabel) {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const before = AppData.settings || {};
  const subjects = (Array.isArray(AppData.subjects) ? AppData.subjects : []).map(subject => ({ ...subject }));
  const next = mutate(subjects);
  if (!Array.isArray(next) || !next.length) { showToast('أضف مادة واحدة على الأقل', 'error'); return; }
  const settings = { ...before, subjects: next.map(normalizeSubject) };
  settings.settingsVersion = bumpSettingsVersion(settings);
  try {
    showLoading('جارٍ حفظ المواد...');
    const result = await writeSettingsGated({
      next: settings, keys: ['subjects'], reason: logLabel, action: logLabel, details: `${next.length} مادة`
    });
    if (result.mode !== 'draft') AppData.subjects = (AppData.settings.subjects || []).map(normalizeSubject);
    showToast(result.mode === 'draft' ? '✅ أُرسلت المواد إلى الأب الكاهن للاعتماد' : '✅ حُفظت المواد');
    if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
  } catch (e) { console.error(e); showToast(e.message || '❌ فشل حفظ المواد', 'error'); }
  finally { hideLoading(); }
}

function addSubjectToList() {
  const name = typeof prompt === 'function' ? prompt('اسم المادة الجديدة', '') : null;
  if (name === null || name === undefined) return;
  const label = String(name).trim();
  if (!label) { showToast('اكتب اسمًا للمادة', 'error'); return; }
  const valueBase = label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'subject';
  saveSubjectList(subjects => {
    if (subjects.some(subject => subject.retired !== true && String(subject.label || '').trim() === label)) { showToast('هذه المادة موجودة بالفعل', 'error'); return null; }
    let value = valueBase; let n = 1;
    while (subjects.some(subject => subject.value === value)) { n += 1; value = `${valueBase}-${n}`; }
    subjects.push(normalizeSubject({ id: value, value, label, icon: '📚', books: SystemConfig.books(), examQuestions: 30, countInTotal: true, competition: true }));
    return subjects;
  }, 'إضافة مادة');
}

function renameSubject(value) {
  const subjects = Array.isArray(AppData.subjects) ? AppData.subjects : [];
  const subject = subjects.find(item => String(item.value) === String(value));
  if (!subject) return;
  const next = typeof prompt === 'function' ? prompt('الاسم الجديد للمادة', subject.label) : null;
  if (next === null || next === undefined) return;
  const label = String(next).trim();
  if (!label) { showToast('اكتب اسمًا للمادة', 'error'); return; }
  saveSubjectList(list => {
    const row = list.find(item => String(item.value) === String(value));
    if (row) row.label = label;
    return list;
  }, 'إعادة تسمية مادة');
}

/* الحذف حذف: المادة تخرج من القائمة ومن كل اختيار.
   التأكيد يُطلب فقط إذا كانت سجلات تستخدمها، ويقول كم سجلاً. */
function deleteSubject(value) {
  /* العدّ في الترم الجاري وحده: الترمات السابقة محمية بقائمتها فلا تُقيّد الحذف هنا */
  const currentTermId = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.currentTermId === 'function')
    ? TermPerformance.currentTermId()
    : '';
  const count = (typeof Helpers !== 'undefined' && typeof Helpers.subjectUsageCount === 'function')
    ? Helpers.subjectUsageCount(value, currentTermId)
    : 0;
  if (count > 0) {
    const message = `المادة مستخدمة في ${count} سجلاً في الترم الحالي (درجات أو جداول امتحانات). سجلاتها تبقى كما هي باسمها المحفوظ، والترمات السابقة لا تتأثر لأن لكل ترم قائمته. متابعة الحذف؟`;
    if (typeof confirm === 'function' && !confirm(message)) return;
  }
  saveSubjectList(list => list.filter(item => String(item.value) !== String(value)), 'حذف مادة');
}

function renderLookupSettingsCard() {
  const lists = typeof LOOKUP_LISTS !== 'undefined' ? LOOKUP_LISTS : [];
  if (!lists.length) return '';
  return `<div class="card mb-2">
    <div class="card-title">🧾 القوائم المنسدلة</div>
    <div class="gold-line"></div>
    <div class="info-msg">كل قائمة هنا تُغذّي حقلها في النماذج. أضف وسمِّ ورتّب، والإيقاف بدل الحذف: يخرج الخيار من الإدخال الجديد ويبقى ظاهرًا على السجلات التي استخدمته. التغيير يسري فور الحفظ دون كود.</div>
    ${typeof subjectListCard === 'function' ? subjectListCard() : ''}
    ${lists.map(lookupCard).join('')}
  </div>`;
}

function renderLookupCard(key) {
  const host = document.getElementById(`lookupCard_${key}`);
  const list = SystemConfig.lookupDefinition(key);
  if (host && list) host.outerHTML = lookupCard(list);
}

function addLookupOption(key) {
  const draft = syncLookupDraft(key);
  const value = typeof prompt === 'function' ? prompt('اسم الخيار الجديد', '') : null;
  if (value === null || value === undefined) return;
  const text = String(value).trim();
  if (!text) { showToast('اكتب اسمًا للخيار', 'error'); return; }
  if (draft.active.includes(text)) { showToast('هذا الخيار موجود بالفعل', 'error'); return; }
  draft.active.push(text);
  lookupDrafts[key] = draft;
  renderLookupCard(key);
}

function moveLookupOption(key, index, delta) {
  const draft = syncLookupDraft(key);
  const target = index + delta;
  if (target < 0 || target >= draft.active.length) return;
  const [item] = draft.active.splice(index, 1);
  draft.active.splice(target, 0, item);
  lookupDrafts[key] = draft;
  renderLookupCard(key);
}

function retireLookupOption(key, index) {
  const draft = syncLookupDraft(key);
  const [item] = draft.active.splice(index, 1);
  if (item && item.trim()) draft.retired.push(item.trim());
  lookupDrafts[key] = draft;
  renderLookupCard(key);
}

function restoreLookupOption(key, index) {
  const draft = syncLookupDraft(key);
  const [item] = draft.retired.splice(index, 1);
  if (item) draft.active.push(item);
  lookupDrafts[key] = draft;
  renderLookupCard(key);
}

async function saveLookup(key) {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const list = SystemConfig.lookupDefinition(key);
  const draft = syncLookupDraft(key);
  const active = draft.active.map(value => String(value || '').trim()).filter(Boolean);
  const retired = draft.retired.map(value => String(value || '').trim()).filter(Boolean);
  if (!active.length) { showToast('أضف خيارًا واحدًا على الأقل', 'error'); return; }
  if (new Set(active).size !== active.length) { showToast('يوجد خيار مكرر في القائمة', 'error'); return; }
  const before = AppData.settings || {};
  const settings = { ...before, lookups: { ...(before.lookups || {}), [key]: { active, retired } } };
  settings.settingsVersion = bumpSettingsVersion(settings);
  try {
    showLoading('جارٍ حفظ القائمة...');
    const result = await writeSettingsGated({
      next: settings, keys: ['lookups'], reason: `تعديل قائمة ${list?.label || key}`,
      action: `تعديل قائمة ${list?.label || key}`, details: `${active.length} خيارًا — ${retired.length} مسحوب`
    });
    delete lookupDrafts[key];
    showToast(result.mode === 'draft' ? '✅ أُرسل تعديل القائمة إلى الأب الكاهن للاعتماد' : '✅ حُفظت القائمة');
    if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
  } catch (e) { console.error(e); showToast(e.message || '❌ فشل حفظ القائمة', 'error'); }
  finally { hideLoading(); }
}

/* ============================================================
   دورات الكتب: بيانات في الإعدادات، يضيفها ويسمّيها ويرتّب كتبها الأب الكاهن.
   لا دورة مكتوبة في الكود، والفحص يسبق الحفظ.
   ============================================================ */
function bookCycleRowTemplate(cycle = {}) {
  const books = Array.isArray(cycle.books) ? cycle.books : ['', '', '', ''];
  const cells = [1, 2, 3, 4].map(position => `<td><select class="cycle-book" data-position="${position}"><option value="">اختر الكتاب</option>${SystemConfig.books().map(book => `<option value="${Helpers.escapeHtml(book)}" ${book === books[position - 1] ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('')}</select></td>`).join('');
  return `<tr class="book-cycle-row" data-cycle-id="${Helpers.escapeHtml(cycle.id || '')}"><td><input class="cycle-name" value="${Helpers.escapeHtml(cycle.name || '')}" placeholder="اسم الدورة (أ، ب، ج…)"></td>${cells}<td>${UI.iconAction({ name: 'reject', label: 'حذف السطر', tone: 'danger', onClick: `this.closest('tr').remove()` })}</td></tr>`;
}

function renderBookCycleRows() {
  const list = Helpers.bookCycles();
  return list.map(bookCycleRowTemplate).join('') || '<tr class="book-cycle-empty"><td colspan="6">لا توجد دورات بعد — أضف دورة.</td></tr>';
}

function addBookCycleRow() {
  const container = document.getElementById('bookCycleRows');
  if (!container) return;
  container.querySelector('.book-cycle-empty')?.remove();
  container.insertAdjacentHTML('beforeend', bookCycleRowTemplate());
}

function nextCycleId(used) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const taken = new Set([...document.querySelectorAll('.book-cycle-row')].map(row => row.dataset.cycleId).filter(Boolean));
  used.forEach(id => taken.add(id));
  const free = letters.find(letter => !taken.has(letter));
  if (!free) throw new Error('لا يوجد معرّف دورة حر — احذف دورة قديمة أولًا.');
  return free;
}

function collectBookCycles() {
  const rows = [...document.querySelectorAll('.book-cycle-row')];
  const used = new Set();
  return rows.map(row => {
    const name = row.querySelector('.cycle-name')?.value.trim() || '';
    if (!name) throw new Error('اكتب اسمًا لكل دورة');
    const books = [...row.querySelectorAll('.cycle-book')]
      .sort((a, b) => Number(a.dataset.position) - Number(b.dataset.position))
      .map(select => select.value);
    const existingId = row.dataset.cycleId || '';
    const id = existingId || nextCycleId(used);
    if (used.has(id)) throw new Error('معرّف الدورة مكرر');
    used.add(id);
    const check = Helpers.validateCycleBooks(books);
    if (!check.ok) throw new Error(`${name}: ${check.errors[0].reason}`);
    return { id, name, books };
  });
}

async function saveBookCycles() {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  let cycles;
  try { cycles = collectBookCycles(); }
  catch (error) { showToast(error.message, 'error'); return; }
  if (!cycles.length) { showToast('أضف دورة واحدة على الأقل', 'error'); return; }

  /* من له نتيجة معتمدة في كتاب تغيّر موضعه لا يُحرَّك بصمت */
  const previous = Helpers.bookCycles();
  const students = Array.isArray(AppData.students) ? AppData.students : [];
  const impacted = [];
  cycles.forEach(cycle => {
    const before = previous.find(item => String(item.id) === String(cycle.id));
    if (!before || before.books.join('|') === cycle.books.join('|')) return;
    const impact = Helpers.cycleEditImpact(cycle.id, cycle.books, students);
    impact.affected.forEach(row => impacted.push({ ...row, cycleId: cycle.id, before: before.books.slice() }));
  });
  const keepStudents = document.getElementById('cyclesKeepStudents')?.checked === true;
  if (impacted.length && !keepStudents) {
    const names = impacted.slice(0, 3).map(row => row.name).join('، ');
    showToast(`التعديل يمسّ ${impacted.length} دارسًا لهم نتائج في كتب تغيّر موضعها (${names}). علّم «إبقاء الدارسين كما هم» ليُثبَّتوا على دورتهم القديمة، أو ألغِ التعديل.`, 'error');
    return;
  }

  const before = AppData.settings || {};
  const settings = {
    ...before,
    academicStructure: { ...(before.academicStructure || {}), bookCycles: cycles }
  };
  settings.settingsVersion = bumpSettingsVersion(settings);
  try {
    showLoading('جارٍ حفظ الدورات...');
    await writeSettingsGated({
      next: settings, keys: ['academicStructure'], reason: 'تعديل دورات الكتب',
      action: 'تعديل دورات الكتب', details: `${cycles.length} دورة`
    });
    /* التثبيت بعد نجاح الحفظ: الدارس يحتفظ بترتيب دورته القديمة وكتابه الحالي */
    const nowIso = new Date().toISOString();
    const byName = State.currentUser?.data?.name || '';
    for (const row of impacted) {
      const student = students.find(item => String(item.id) === String(row.id));
      if (!student) continue;
      student.pinnedCycleBooks = row.before;
      student.pinnedBook = student.studyBook || student.class || row.before[row.before.indexOf(row.books[0])] || '';
      student.pinnedAt = nowIso;
      student.pinnedBy = byName;
      student.pinnedReason = `تعديل ${Helpers.cycleName(row.cycleId)} — له نتيجة في كتاب تغيّر موضعه`;
      try {
        if (typeof DB !== 'undefined' && DB && typeof DB.updateStudent === 'function') {
          Promise.resolve(DB.updateStudent(student.id, {
            pinnedCycleBooks: student.pinnedCycleBooks, pinnedBook: student.pinnedBook,
            pinnedAt: student.pinnedAt, pinnedBy: student.pinnedBy, pinnedReason: student.pinnedReason
          })).catch(() => {});
        }
      } catch (_) {}
    }
    await DB.addLog({
      action: 'تعديل دورات الكتب',
      details: `${cycles.length} دورة — ${impacted.length ? `ثُبّت ${impacted.length} دارسًا على دوراتهم السابقة` : 'بلا أثر على الدارسين'}`
    });
    showToast(`✅ تم حفظ الدورات${impacted.length ? ` — ثُبّت ${impacted.length} دارسًا كما هم` : ''}`);
    if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
  } catch (e) { console.error(e); showToast('❌ فشل حفظ الدورات', 'error'); }
  finally { hideLoading(); }
}

async function saveCurriculum() {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const patches = collectCurriculumSubjects();
  if (!patches.length) { showToast('لا مواد لتعديلها', 'error'); return; }
  /* الدمج على القائمة كما هي على الخادم: لا تُضاف مادة ولا تُحذف من هنا،
     ولا تُعيد نافذة قديمة مادة سُحبت. العضوية لبطاقة المواد وحدها. */
  let serverSubjects = [];
  try {
    const serverSettings = (typeof DB !== 'undefined' && typeof DB.getSettingsFromServer === 'function')
      ? await DB.getSettingsFromServer()
      : null;
    if (!serverSettings) throw new Error('لم تُقرأ الإعدادات من الخادم.');
    serverSubjects = Array.isArray(serverSettings.subjects) ? serverSettings.subjects : [];
  } catch (e) {
    showToast(e.message || 'تعذّر قراءة المواد من الخادم، لم يُحفظ شيء', 'error');
    return;
  }
  const byValue = new Map(patches.map(item => [String(item.value), item]));
  const subjects = serverSubjects.map(current => {
    const patch = byValue.get(String(current.value));
    return patch ? normalizeSubject({ ...current, ...patch, value: current.value, id: current.value }) : { ...current };
  });
  if (!subjects.length) { showToast('لا مواد في القائمة', 'error'); return; }
  const settings = { ...AppData.settings, subjects };
  settings.settingsVersion = bumpSettingsVersion(settings);
  try {
    showLoading('جارٍ الحفظ...');
    const result = await writeSettingsGated({
      next: settings, keys: ['subjects'], reason: 'تعديل المواد والمناهج',
      action: 'تعديل المواد والمناهج', details: `${subjects.length} مادة`
    });
    if (result.mode !== 'draft') AppData.subjects = (AppData.settings.subjects || []).map(normalizeSubject);
    showToast(result.mode === 'draft' ? '✅ أُرسلت المواد والمناهج إلى الأب الكاهن للاعتماد' : '✅ تم حفظ المواد والمناهج');
    if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
  } catch (e) { console.error(e); showToast(e.message || '❌ فشل الحفظ', 'error'); }
  finally { hideLoading(); }
}

async function saveCourseworkWeights() {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const courseworkTypes = CourseworkEngine.types().map(item => {
    const input = document.querySelector(`.coursework-core-setting[data-key="${item.key}"]`);
    return { ...item, max: input ? Math.max(0, parseFloat(input.value) || 0) : item.max };
  });
  const courseworkBonus = CourseworkEngine.bonusItems().map(item => {
    const input = document.querySelector(`.coursework-bonus-setting[data-key="${item.key}"]`);
    return { ...item, max: input ? Math.max(0, parseFloat(input.value) || 0) : item.max };
  });
  const coreTotal = courseworkTypes.reduce((sum, item) => sum + (item.active ? item.max : 0), 0);
  const bonusTotal = courseworkBonus.reduce((sum, item) => sum + (item.active ? item.max : 0), 0);
  if (coreTotal !== 100) { showToast(`يجب أن يكون مجموع أعمال السنة الأساسي 100% (الحالي ${coreTotal}%)`, 'error'); return; }
  if (bonusTotal !== 20) { showToast(`يجب أن يكون مجموع البونص 20% (الحالي ${bonusTotal}%)`, 'error'); return; }
  const settings = {
    ...AppData.settings,
    courseworkTypes,
    courseworkBonus,
    totalEvaluations: parseInt(document.getElementById('settingsTotalEval')?.value) || 10
  };
  settings.settingsVersion = bumpSettingsVersion(settings);
  const commitSave = async () => {
    try {
      showLoading('جارٍ الحفظ...');
      const result = await writeSettingsGated({
        next: settings,
        keys: ['courseworkTypes', 'courseworkBonus', 'totalEvaluations'],
        reason: 'تعديل أوزان أعمال السنة',
        action: 'تعديل أوزان أعمال السنة',
        details: `${courseworkTypes.filter(item => item.active).length} بندًا — إجمالي ${coreTotal}% • بونص ${bonusTotal}%`
      });
      showToast(result.mode === 'draft' ? '✅ أُرسلت أوزان أعمال السنة إلى الأب الكاهن للاعتماد' : '✅ تم حفظ أوزان أعمال السنة');
      if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
    } catch (e) { console.error(e); showToast(e.message || '❌ فشل الحفظ', 'error'); }
    finally { hideLoading(); }
  };
  if (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.confirmImpact === 'function' && typeof showModal === 'function') {
    const impact = typeof SettingsRegistry !== 'undefined'
      ? SettingsRegistry.previewImpact({ courseworkTypes, courseworkBonus, totalEvaluations: settings.totalEvaluations }, AppData.settings)
      : { changes: [], affectedAreas: ['أعمال السنة'], requiresApproval: true };
    if (impact.changes.length) {
      SettingsCentre.confirmImpact({
        title: 'معاينة تأثير تعديل أوزان أعمال السنة',
        items: impact.changes.map(c => ({ label: c.label, from: 'القيمة الحالية', to: 'تحديث الأوزان' })),
        affected: impact.affectedAreas,
        requiresApproval: impact.requiresApproval,
        onConfirm: commitSave
      });
      return;
    }
  }
  await commitSave();
}

/* إعداد دروس التحضير للترم الحالي: العدد ودرجة الدرس الخام.
   يُرفض التغيير بعد تسجيل أول درس في الترم، لأن الدرجة المحققة تُثبَّت على العدد الذي سُجّلت به. */
async function saveCourseworkLessonPolicy() {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const types = CourseworkEngine.types();
  const item = types.find(entry => entry && CourseworkEngine.isLessonType(entry)) || types.find(entry => entry && entry.key === 'servicePreparation');
  if (!item) { showToast('لا يوجد بند دروس في أعمال السنة', 'error'); return; }
  const termId = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.currentTermId === 'function')
    ? TermPerformance.currentTermId()
    : (AppData.settings.activeTermId || '');
  const countInput = parseInt(document.getElementById('lessonRequiredCount')?.value);
  const rawInput = parseFloat(document.getElementById('lessonRawMax')?.value);
  const count = Math.max(1, Math.min(20, Number.isFinite(countInput) ? countInput : CourseworkEngine.lessonCount(item)));
  const lessonMax = Math.max(1, Math.min(100, Number.isFinite(rawInput) ? rawInput : CourseworkEngine.lessonMax(item)));
  /* سبب التغيير مكتوب ومطلوب: العدد قد يتغير في أي وقت، لكن كل تغيير يُسجَّل باسم صاحبه ووقته وسببه. */
  const reason = String(document.getElementById('lessonPolicyReason')?.value || '').trim();
  if (reason.length < 3) {
    showToast('⚠️ سبب تغيير عدد الدروس مطلوب، ويُحفط في سجل التدقيق', 'error');
    return;
  }
  const recorded = CourseworkEngine.recordedLessons(AppData.evaluations, termId, item.key);
  const actor = SystemConfig.actorStamp(State.currentUser?.data);
  const map = { ...(AppData.settings.courseworkLessonPolicy || {}) };
  map[String(termId)] = { occurrences: count, lessonMax, updatedAt: actor.at, updatedBy: actor.uid, updatedByName: actor.name };
  const settings = { ...AppData.settings, courseworkLessonPolicy: map };
  settings.settingsVersion = bumpSettingsVersion(settings);
  try {
    showLoading('جارٍ حفظ إعداد دروس التحضير...');
    const before = (AppData.settings.courseworkLessonPolicy || {})[String(termId)] || {};
    await writeSettingsGated({
      next: settings, keys: ['courseworkLessonPolicy'], reason,
      action: 'تعديل إعداد دروس التحضير',
      details: `${item.label || 'تحضير دروس الخدمة'} — الترم ${termId}: ${before.occurrences ?? '—'} ← ${count} درسًا، درجة الدرس ${before.lessonMax ?? '—'} ← ${lessonMax}، وزن الدرس ${Math.round(Number(item.max || 0) / count * 100) / 100}%${recorded.length ? ` • سُجّل ${recorded.length} درسًا، ودرجاته لا تتغير` : ''}`
    });
    await DB.addLog({
      action: 'تعديل إعداد دروس التحضير',
      reason,
      oldCount: Number(before.occurrences),
      newCount: Number(count),
      oldLessonMax: Number(before.lessonMax),
      newLessonMax: Number(lessonMax),
      recordedLessons: recorded.length,
      actorName: actor.name, actorUid: actor.uid, actorRole: actor.role, actorRoleLabel: actor.roleLabel
    });
    showToast(`✅ حُفظ إعداد الترم: ${count} دروس، وزن الدرس ${Math.round(Number(item.max || 0) / count * 100) / 100}%${recorded.length ? ' — الدرجات المسجلة كما هي' : ''}`);
    if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
  } catch (e) { console.error(e); showToast(e.message || '❌ فشل الحفظ', 'error'); }
  finally { hideLoading(); }
}

async function saveSystemPolicies() {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const successPolicy = {
    ...(AppData.settings.successPolicy || {}),
    minExamEntryPercent: parseInt(document.getElementById('successExamEntry')?.value) || 0,
    spiritualRequired: parseInt(document.getElementById('successSpiritualRequired')?.value) || 0,
    gradeGood: parseInt(document.getElementById('successGradeGood')?.value) || 65,
    gradeVeryGood: parseInt(document.getElementById('successGradeVeryGood')?.value) || 75,
    gradeExcellent: parseInt(document.getElementById('successGradeExcellent')?.value) || 85,
    minSubjectPass: parseInt(document.getElementById('successSubjectPass')?.value) || 0,
    courseworkRequired: parseInt(document.getElementById('successCoursework')?.value) || 0,
    allowResearchCompensation: document.getElementById('successResearch')?.value === 'true',
    allowSubjectRetake: document.getElementById('successRetake')?.value === 'true'
  };
  /* الحضور = minExamEntryPercent والنوتة = spiritualRequired؛ أي مفتاح قديم يُحذف من الإعدادات. */
  delete successPolicy.attendanceRequired;
  const bands = [successPolicy.minSubjectPass, successPolicy.gradeGood, successPolicy.gradeVeryGood, successPolicy.gradeExcellent];
  if (bands.some((value, index) => value < 0 || value > 100 || (index > 0 && value <= bands[index - 1]))) {
    showToast('حدود التقدير يجب أن تكون تصاعدية ولا تتجاوز ١٠٠', 'error'); return;
  }
  /* البنود اليومية بمقام واحد: أيام الشهر من الحقل الواحد، وحد ٦٥٪ يُشتق منه
     ولا يُقرأ من حقل مستقل، فلو صار الشهر ٢٥ يومًا صار الحد ١٧ يومًا في الحفظ نفسه. */
  const dailyFullDays = Math.max(1, Math.min(31, parseInt(document.getElementById('spiritualDailyFull')?.value) || 28));
  const noteGate = Math.max(0, Math.min(100, Number(successPolicy.spiritualRequired ?? 65) || 65));
  /* الحد: محسوب من أيام الشهر، إلا أن يكتب الأب الكاهن رقمًا بنفسه فيصير تجاوزًا مخزَّنًا.
     مسح التجاوز أو كتابة الرقم المحسوب نفسه يُعيده إلى «محسوب» فيتبع الأيام من جديد. */
  const derivedMinDays = Math.max(1, Math.ceil(noteGate / 100 * dailyFullDays));
  const minInput = document.getElementById('spiritualDailyMin');
  const typedMinDays = parseInt(minInput?.value);
  const overrideCleared = minInput?.dataset?.cleared === '1';
  const dailyMinDaysOverride = (!overrideCleared && Number.isFinite(typedMinDays) && typedMinDays >= 1 && typedMinDays !== derivedMinDays)
    ? Math.max(1, Math.min(31, typedMinDays))
    : null;
  const spiritualPolicy = {
    ...(AppData.settings.spiritualPolicy || {}),
    dailyFullDays,
    dailyMinDaysOverride,
    recordDays: dailyMinDaysOverride || derivedMinDays,
    confessionPerMonth: parseInt(document.getElementById('spiritualConfession')?.value) || 0,
    communionPerMonth: parseInt(document.getElementById('spiritualCommunion')?.value) || 0,
    confessionTermMin: Math.max(1, parseInt(document.getElementById('spiritualConfessionTerm')?.value) || 3),
    confessionTermFull: Math.max(1, parseInt(document.getElementById('spiritualConfessionFull')?.value) || 6),
    communionTermMin: Math.max(1, parseInt(document.getElementById('spiritualCommunionTerm')?.value) || 12),
    communionTermFull: Math.max(1, parseInt(document.getElementById('spiritualCommunionFull')?.value) || 24),
    nonSubmissionMonths: Math.max(1, Math.min(12, parseInt(document.getElementById('spiritualNonSubmissionMonths')?.value) || 3)),
    noteDeadlineDay: Math.max(1, Math.min(28, parseInt(document.getElementById('spiritualNoteDeadlineDay')?.value) || 5))
  };
  delete spiritualPolicy.fulfillmentPercent;
  const delayPolicy = {
    ...(AppData.settings.delayPolicy || {}),
    delaysPerAbsence: parseInt(document.getElementById('delayPerAbsence')?.value) || 4
  };
  const settings = { ...AppData.settings, successPolicy, spiritualPolicy, delayPolicy };
  settings.settingsVersion = bumpSettingsVersion(settings);
  const commitSave = async () => {
    try {
      showLoading('جارٍ الحفظ...');
      const result = await writeSettingsGated({
        next: settings,
        keys: ['successPolicy', 'spiritualPolicy', 'delayPolicy'],
        reason: 'تعديل السياسات واللوائح',
        action: 'تعديل السياسات واللوائح',
        details: `دخول الامتحان ${successPolicy.minExamEntryPercent}% • النوتة ${spiritualPolicy.spiritualRequired}% • أعمال السنة ${successPolicy.courseworkRequired}% • نجاح المادة ${successPolicy.minSubjectPass}%`
      });
      showToast(result.mode === 'draft' ? '✅ أُرسلت السياسات إلى الأب الكاهن للاعتماد' : '✅ تم حفظ السياسات واللوائح');
      if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
    } catch (e) { console.error(e); showToast(e.message || '❌ فشل الحفظ', 'error'); }
    finally { hideLoading(); }
  };
  if (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.confirmImpact === 'function' && typeof showModal === 'function') {
    const prevSuccess = AppData.settings?.successPolicy || {};
    const prevSpirit = AppData.settings?.spiritualPolicy || {};
    const prevDelay = AppData.settings?.delayPolicy || {};
    const items = [
      { label: 'دخول الامتحان (حضور)', from: `${prevSuccess.minExamEntryPercent ?? '—'}%`, to: `${successPolicy.minExamEntryPercent}%` },
      { label: 'النوتة الروحية المطلوبة', from: `${prevSuccess.spiritualRequired ?? '—'}%`, to: `${successPolicy.spiritualRequired}%` },
      { label: 'أعمال السنة المطلوبة', from: `${prevSuccess.courseworkRequired ?? '—'}%`, to: `${successPolicy.courseworkRequired}%` },
      { label: 'حد النجاح في المادة', from: `${prevSuccess.minSubjectPass ?? '—'}%`, to: `${successPolicy.minSubjectPass}%` },
      { label: 'أيام الشهر الكاملة', from: `${prevSpirit.dailyFullDays ?? '—'}`, to: `${spiritualPolicy.dailyFullDays}` },
      { label: 'التأخيرات المقابلة لغياب', from: `${prevDelay.delaysPerAbsence ?? '—'}`, to: `${delayPolicy.delaysPerAbsence}` }
    ].filter(row => row.from !== row.to);
    const impact = typeof SettingsRegistry !== 'undefined'
      ? SettingsRegistry.previewImpact({ successPolicy, spiritualPolicy, delayPolicy }, AppData.settings)
      : { affectedAreas: ['النتيجة النهائية', 'التقارير'], requiresApproval: true };
    if (items.length) {
      SettingsCentre.confirmImpact({
        title: 'معاينة تأثير تعديل السياسات واللوائح',
        items,
        affected: impact.affectedAreas,
        requiresApproval: impact.requiresApproval,
        onConfirm: commitSave
      });
      return;
    }
  }
  await commitSave();
}

async function saveGeneralSettings() {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const centerName = document.getElementById('setCenterName')?.value.trim() || '';
  const slogan = document.getElementById('setSlogan')?.value.trim() || '';
  const academicYear = document.getElementById('setAcademicYear')?.value.trim() || '';
  const studyBooks = readTextareaLines('setStudyBooks');
  const studentStatuses = readTextareaLines('setStudentStatuses');
  if (!studyBooks.length) { showToast('أضف كتابًا دراسيًا واحدًا على الأقل', 'error'); return; }
  if (!studentStatuses.length) { showToast('أضف حالة قيد واحدة على الأقل', 'error'); return; }
  const settings = {
    ...AppData.settings,
    serviceInfo: {
      ...(AppData.settings.serviceInfo || {}),
      serviceName: document.getElementById('setServiceName')?.value.trim() || '',
      centerName, slogan, academicYear
    },
    academicStructure: {
      /* الهيكل بيتقرأ قبل التعديل: الدفعات ودورات الكتب مش في الشاشة دي، فلا تُمسح */
      ...(AppData.settings.academicStructure || {}),
      studyBooks,
      trainingYears: readTextareaLines('setTrainingYears'),
      trainingBooks: collectTrainingBooks(),
      stages: readTextareaLines('setStages'),
      schoolYears: readTextareaLines('setSchoolYears'),
      classLetters: readTextareaLines('setClassLetters'),
      batchStartYear: parseInt(document.getElementById('setBatchStartYear')?.value) || 2017
    },
    studentStatuses,
    centerName, slogan, academicYear
  };
  settings.settingsVersion = bumpSettingsVersion(settings);
  try {
    showLoading('جارٍ الحفظ...');
    await writeSettingsGated({
      next: settings,
      keys: ['serviceInfo', 'academicStructure', 'studentStatuses', 'centerName', 'slogan'],
      reason: 'تعديل الإعدادات العامة',
      action: 'تعديل الإعدادات العامة',
      details: `${studyBooks.length} كتاب - ${studentStatuses.length} حالة قيد`
    });
    showToast('✅ تم حفظ الإعدادات العامة');
    if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
  } catch (e) { console.error(e); showToast(e.message || '❌ فشل الحفظ', 'error'); }
  finally { hideLoading(); }
}

function selectAttendancePolicyTerm(termKey) {
  State.activeTab.attendancePolicyTerm = termKey;
  renderApp();
}

async function saveAttendancePolicy() {
  const user = State.currentUser;
  if (!canEditSystemSettings()) {
    showToast('⚠️ لا تملك صلاحية تعديل سياسة الحضور', 'error');
    return;
  }
  const termKey = State.activeTab.attendancePolicyTerm || AttendanceEngine.currentTermKey();
  const termInfo = AttendanceEngine.termInfo(termKey);
  const previousPolicy = AttendanceEngine.policy(termKey);
  const partialAttendancePercent = Number(document.getElementById('partialAttendancePercent').value);
  const attendanceWeight = Number(document.getElementById('attendanceWeight').value);
  const questionsWeight = Number(document.getElementById('questionsWeight').value);
  const dailyTotalWeight = Number(document.getElementById('dailyTotalWeight').value);
  const delayDeductionPercent = Number(document.getElementById('delayDeductionPercent').value);
  const lecture1AttendanceScore = Number(document.getElementById('lecture1AttendanceScore').value);
  const lecture1QuestionsScore = Number(document.getElementById('lecture1QuestionsScore').value);
  const lecture2AttendanceScore = Number(document.getElementById('lecture2AttendanceScore').value);
  const lecture2QuestionsScore = Number(document.getElementById('lecture2QuestionsScore').value);
  const policy = {
    ...termInfo,
    termKey,
    termLabel: `${termInfo.term} - ${termInfo.academicYear}`,
    version: (parseInt(previousPolicy.version) || 0) + 1,
    effectiveFrom: new Date().toISOString(),
    eligibilityPercent: Math.max(0, Math.min(100, parseInt(document.getElementById('attendanceEligibility').value) || 65)),
    warningInterrupted: parseInt(document.getElementById('attendanceInterrupted').value) || 7,
    warningConsecutive: parseInt(document.getElementById('attendanceConsecutive').value) || 4,
    partialAttendancePercent: Number.isFinite(partialAttendancePercent) ? Math.max(0, Math.min(100, partialAttendancePercent)) : ATTENDANCE_POLICY_DEFAULT.partialAttendancePercent,
    attendanceWeight: Number.isFinite(attendanceWeight) ? attendanceWeight : 50,
    questionsWeight: Number.isFinite(questionsWeight) ? questionsWeight : 50,
    dailyTotalWeight: Number.isFinite(dailyTotalWeight) ? dailyTotalWeight : ATTENDANCE_POLICY_DEFAULT.dailyTotalWeight,
    delaySliceMinutes: previousPolicy.delaySliceMinutes || ATTENDANCE_POLICY_DEFAULT.delaySliceMinutes,
    delayDeductionPercent: Number.isFinite(delayDeductionPercent) ? delayDeductionPercent : ATTENDANCE_POLICY_DEFAULT.delayDeductionPercent,
    compareBoundary: document.getElementById('attendanceBoundary').value,
    lecture1: { quarterAfter: document.getElementById('lecture1Quarter').value, absenceAt: document.getElementById('lecture1Absent').value, attendanceScore: lecture1AttendanceScore, questionsScore: lecture1QuestionsScore },
    lecture2: { quarterAfter: document.getElementById('lecture2Quarter').value, absenceAt: document.getElementById('lecture2Absent').value, attendanceScore: lecture2AttendanceScore, questionsScore: lecture2QuestionsScore }
  };
  if (!Number.isFinite(partialAttendancePercent) || partialAttendancePercent < 0 || partialAttendancePercent > 100) { showToast('نسبة احتساب الغياب الجزئي يجب أن تكون بين 0 و100%', 'error'); return; }
  if (!Number.isFinite(delayDeductionPercent) || delayDeductionPercent < 0 || delayDeductionPercent > 100) { showToast('نسبة خصم التأخير يجب أن تكون بين 0 و100%', 'error'); return; }
  if (!Number.isFinite(dailyTotalWeight) || dailyTotalWeight <= 0) { showToast('إجمالي وزن اليوم يجب أن يكون أكبر من صفر', 'error'); return; }
  if (policy.attendanceWeight + policy.questionsWeight !== policy.dailyTotalWeight) { showToast('يجب أن يطابق مجموع وزن الحضور والأسئلة إجمالي وزن اليوم', 'error'); return; }
  if (![lecture1AttendanceScore, lecture1QuestionsScore, lecture2AttendanceScore, lecture2QuestionsScore].every(score => Number.isFinite(score) && score >= 0)) { showToast('أوزان المحاضرات يجب أن تكون أرقامًا موجبة أو صفرًا', 'error'); return; }
  if (lecture1AttendanceScore + lecture2AttendanceScore !== policy.attendanceWeight || lecture1QuestionsScore + lecture2QuestionsScore !== policy.questionsWeight) { showToast('يجب أن يطابق مجموع أوزان المحاضرتين وزن الحضور والأسئلة اليومي', 'error'); return; }
  if (policy.lecture1.quarterAfter >= policy.lecture1.absenceAt || policy.lecture2.quarterAfter >= policy.lecture2.absenceAt) { showToast('حدود الوقت غير متسلسلة', 'error'); return; }
  const policies = { ...(AppData.settings.attendancePoliciesByTerm || {}), [termKey]: policy };
  const histories = { ...(AppData.settings.attendancePolicyHistoryByTerm || {}) };
  const history = [...(histories[termKey] || (termKey === AttendanceEngine.currentTermKey() ? AppData.settings.attendancePolicyHistory || [] : []))];
  if (AppData.settings.attendancePoliciesByTerm?.[termKey]) history.push({ ...previousPolicy, archivedAt: new Date().toISOString() });
  else if (termKey === AttendanceEngine.currentTermKey() && AppData.settings.attendancePolicy) {
    history.push({ ...AppData.settings.attendancePolicy, termKey, termLabel: policy.termLabel, archivedAt: new Date().toISOString(), migratedFromLegacy: true });
  }
  histories[termKey] = history;
  const before = AppData.settings || {};
  const settings = SystemConfig.stampSettings({ ...AppData.settings, attendancePoliciesByTerm: policies, attendancePolicyHistoryByTerm: histories }, State.currentUser?.data);
  const commitSave = async () => {
    try {
      const result = await writeSettingsGated({
        next: { ...before, attendancePoliciesByTerm: policies, attendancePolicyHistoryByTerm: histories },
        keys: ['attendancePoliciesByTerm'],
        reason: `سياسة حضور ${policy.termLabel} - نسخة ${policy.version}`,
        action: 'اعتماد سياسة حضور',
        details: `${policy.termLabel} - نسخة ${policy.version}`
      });
      showToast(result.mode === 'draft' ? `✅ أُرسلت سياسة الحضور لـ ${policy.termLabel} إلى الأب الكاهن للاعتماد` : `✅ تم اعتماد سياسة الحضور لـ ${policy.termLabel}`);
      if (typeof refreshSystemTabBody !== 'function' || !refreshSystemTabBody()) renderApp();
    } catch (e) { console.error(e); showToast('فشل حفظ السياسة', 'error'); }
  };
  if (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.confirmImpact === 'function' && typeof showModal === 'function') {
    const items = [
      { label: 'نسبة الأهلية للحضور', from: `${previousPolicy.eligibilityPercent ?? '—'}%`, to: `${policy.eligibilityPercent}%` },
      { label: 'الحضور الجزئي', from: `${previousPolicy.partialAttendancePercent ?? '—'}%`, to: `${policy.partialAttendancePercent}%` },
      { label: 'وزن اليوم الكامل', from: `${previousPolicy.dailyTotalWeight ?? '—'}`, to: `${policy.dailyTotalWeight}` },
      { label: 'خصم التأخير', from: `${previousPolicy.delayDeductionPercent ?? '—'}%`, to: `${policy.delayDeductionPercent}%` }
    ].filter(r => r.from !== r.to);
    if (items.length) {
      SettingsCentre.confirmImpact({
        title: `معاينة تأثير سياسة الحضور — ${policy.termLabel}`,
        items,
        affected: ['تسجيل الحضور', 'نسبة الحضور', 'دخول الامتحان'],
        requiresApproval: true,
        onConfirm: commitSave
      });
      return;
    }
  }
  await commitSave();
}

function viewAttendancePolicyHistory() {
  const termKey = State.activeTab.attendancePolicyTerm || AttendanceEngine.currentTermKey();
  const history = AppData.settings.attendancePolicyHistoryByTerm?.[termKey] || (termKey === AttendanceEngine.currentTermKey() ? AppData.settings.attendancePolicyHistory || [] : []);
  const current = AppData.settings.attendancePoliciesByTerm?.[termKey] || (termKey === AttendanceEngine.currentTermKey() ? AppData.settings.attendancePolicy : null);
  const rows = [...history, ...(current ? [current] : [])].reverse().map((policy, index) => `
    <tr><td>${index + 1}</td><td>${policy.version || '—'}</td><td>${Helpers.escapeHtml(policy.effectiveFrom || policy.archivedAt || '—')}</td><td>${policy.eligibilityPercent}%</td><td>${policy.warningInterrupted}/${policy.warningConsecutive}</td><td>${policy.partialAttendancePercent ?? ATTENDANCE_POLICY_DEFAULT.partialAttendancePercent}%</td></tr>
  `).join('');
  showModal(`<h3 class="modal-title">نسخ سياسات الحضور المعتمدة</h3><div class="table-wrap"><table><thead><tr><th>#</th><th>النسخة</th><th>تاريخ السريان/الأرشفة</th><th>الأهلية</th><th>متقطع/متتالي</th><th>احتساب الجزئي</th></tr></thead><tbody>${rows || '<tr><td colspan="6">لا توجد نسخ سابقة</td></tr>'}</tbody></table></div><div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`);
}

/* ============================================================
   لقطات الإعدادات لكل ترم (حماية النتائج التاريخية من إعادة الحساب)
   ============================================================ */
function termSnapshotLabel(termId) {
  const period = TermPerformance.period(termId);
  return [period.studyBook, period.termLabel, period.academicYear].filter(Boolean).join(' — ') || '—';
}

/* ============================================================
   وسم السجلات القديمة بترم محدد — معاينة أولًا ثم تنفيذ صريح
   أي سجل بلا termId يُحسب في كل ترم عند القراءة، فتختلط بيانات
   التجربة بالسجل القديم. الأداة تعدّل مستندات موجودة في مكانها،
   لذلك لا تكتب شيئًا قبل معاينة يراها المستخدم ثم تأكيد منفصل.
   ============================================================ */
function untaggedRecordCounts() {
  const attendance = (AppData.attendance || []).filter(record => record && record.type !== 'visitation' && !record.termId).length;
  const servantsAttendance = (AppData.servantsAttendance || []).filter(record => record && !record.termId).length;
  const evaluations = (AppData.evaluations || []).filter(record => record && !record.termId).length;
  const exams = (AppData.exams || []).filter(record => record && !record.termId).length;
  const spiritualNotes = (AppData.visitationNotes || []).filter(note => note && note.type === 'spiritualDaily' && !note.termId).length;
  return { attendance, servantsAttendance, evaluations, exams, spiritualNotes, total: attendance + servantsAttendance + evaluations + exams + spiritualNotes };
}

function untaggedRecordTargets() {
  return [
    { collection: COLLECTIONS.ATTENDANCE, label: 'الحضور', match: data => data.type !== 'visitation' },
    { collection: COLLECTIONS.SERVANTS_ATTENDANCE, label: 'حضور الخدام' },
    { collection: COLLECTIONS.EVALUATIONS, label: 'التقييمات' },
    { collection: COLLECTIONS.EXAMS, label: 'الامتحانات' },
    {
      collection: COLLECTIONS.VISITATION_NOTES,
      label: 'النوتة الروحية',
      match: data => data.type === 'spiritualDaily',
      // النوتة المعتمدة لا تقبل التعديل حسب قواعد Firestore، فتُترك كما هي
      skipWhen: data => data.reviewStatus === 'approved'
    }
  ];
}

function canRunRetagging() {
  const user = State.currentUser;
  if (!user) return false;
  const data = user.data || {};
  return Helpers.isFatherPriest(data) || Helpers.isServiceManager(data);
}

function selectedRetagTerm() {
  return document.getElementById('retagTermSelect')?.value
    || State.activeTab['retagTerm']
    || AttendanceEngine.currentTermKey();
}

async function previewUntaggedRecords() {
  if (!canRunRetagging()) {
    return showToast('⚠️ المعاينة والوسم مقصوران على الأب الكاهن أو أمين الخدمة', 'error');
  }
  const termId = selectedRetagTerm();
  State.activeTab['retagTerm'] = termId;
  try {
    showLoading('جارٍ فحص السجلات بدون تعديل...');
    const result = await DB.inspectUntaggedRecords(termId, untaggedRecordTargets(), { dryRun: true });
    State.activeTab['retagPreview'] = { termId, at: new Date().toISOString(), report: result.report };
    const total = result.report.reduce((sum, row) => sum + row.wouldTag, 0);
    showToast(total ? `معاينة فقط: ${total} سجلًا سيُوسم — لم يُعدَّل أي مستند` : 'معاينة فقط: لا توجد سجلات ستُوسم');
    renderApp();
  } catch (error) {
    console.error(error);
    showToast('❌ تعذرت المعاينة', 'error');
  } finally {
    hideLoading();
  }
}

async function stampUntaggedRecords() {
  if (!canRunRetagging()) {
    return showToast('⚠️ المعاينة والوسم مقصوران على الأب الكاهن أو أمين الخدمة أو المطور', 'error');
  }
  const termId = selectedRetagTerm();
  const preview = State.activeTab['retagPreview'];
  if (!preview || preview.termId !== termId) {
    return showToast('اعمل «معاينة بدون تعديل» لهذا الترم أولًا، ثم نفّذ الوسم', 'warning');
  }
  const total = preview.report.reduce((sum, row) => sum + row.wouldTag, 0);
  if (!total) return showToast('لا توجد سجلات موسومة في المعاينة', 'warning');
  const termLabel = AttendanceEngine.termOptions().find(term => term.key === termId)?.label || termId;
  const lines = preview.report.map(row => `${row.label}: ${row.wouldTag}${row.skipped ? ` (يُترك ${row.skipped})` : ''}`);
  const confirmed = confirm(`سيتم تعديل ${total} مستندًا موجودًا وتوسيمها بالترم:\n${termLabel}\n\n${lines.join('\n')}\n\nهذه العملية تغيّر مستنداتك الحالية ولا يمكن التراجع عنها على الخطة المجانية. متابعة؟`);
  if (!confirmed) return;
  try {
    showLoading('جارٍ وسم السجلات...');
    const result = await DB.inspectUntaggedRecords(termId, untaggedRecordTargets(), { dryRun: false });
    const fields = result.termFields;
    const stamp = record => ({ ...record, ...fields });
    AppData.attendance = (AppData.attendance || []).map(record => record && !record.termId && record.type !== 'visitation' ? stamp(record) : record);
    AppData.servantsAttendance = (AppData.servantsAttendance || []).map(record => record && !record.termId ? stamp(record) : record);
    AppData.evaluations = (AppData.evaluations || []).map(record => record && !record.termId ? stamp(record) : record);
    AppData.exams = (AppData.exams || []).map(record => record && !record.termId ? stamp(record) : record);
    AppData.visitationNotes = (AppData.visitationNotes || []).map(note => note && note.type === 'spiritualDaily' && !note.termId && note.reviewStatus !== 'approved' ? stamp(note) : note);
    delete State.activeTab['retagPreview'];
    const summary = result.report.map(row => `${row.label} ${row.wouldTag}`).join(' • ');
    const failures = result.report.filter(row => row.error);
    await DB.addLog({ action: 'وسم سجلات بالترم', details: `${termLabel}: ${summary}${failures.length ? ` — تعذر: ${failures.map(row => row.label).join('، ')}` : ''}` });
    showToast(failures.length ? `⚠️ تم الوسم مع تعذر ${failures.length} مجموعة — راجع السجل` : '✅ تم وسم السجلات');
    renderApp();
  } catch (error) {
    console.error(error);
    showToast('❌ تعذر وسم السجلات', 'error');
  } finally {
    hideLoading();
  }
}

async function freezeTermSnapshot(termId) {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const actor = (typeof State !== 'undefined' && State.currentUser) ? (State.currentUser.data || State.currentUser) : {};
  const mayClose = typeof ResultEngine !== 'undefined' && typeof ResultEngine.isFinalApprover === 'function'
    ? ResultEngine.isFinalApprover(actor)
    : (typeof Helpers !== 'undefined' && typeof Helpers.isFatherPriest === 'function' && Helpers.isFatherPriest(actor));
  if (!mayClose) {
    showToast('⚠️ إغلاق الترم وتثبيت نسخته النهائية قرار الأب الكاهن', 'error');
    return { ok: false, code: 'FORBIDDEN_APPROVAL' };
  }
  const period = TermPerformance.catalog().find(item => item.id === termId);
  if (!period) { showToast('الترم غير موجود في التقويم', 'error'); return; }
  /* بوابة إغلاق الترم: لا يُغلق ترم قبل اعتماد جميع نتائج دارسيه، وتُعرض قائمة المتخلفين. */
  if (typeof ResultEngine === 'undefined' || typeof ResultEngine.termCloseGate !== 'function') {
    showToast('⚠️ محرك النتيجة غير محمّل — لا يمكن التحقق من اعتماد النتائج', 'error');
    return { ok: false, code: 'RESULT_ENGINE_UNAVAILABLE' };
  }
  const closeGate = ResultEngine.termCloseGate(termId);
  if (!closeGate.ok) {
    if (typeof showModal === 'function') {
      const rows = closeGate.unapproved.map(item => `<tr><td>${Helpers.escapeHtml(item.name || item.studentId)}</td><td>${Helpers.escapeHtml(item.studentId)}</td><td>${Helpers.escapeHtml(item.resultState || item.resultStatus || '')}</td></tr>`).join('');
      showModal(`<h3>لا يمكن إغلاق الترم (TERM_HAS_UNAPPROVED_RESULTS)</h3>
        <div class="gold-line"></div>
        <div class="warn-msg">${Helpers.escapeHtml(String(closeGate.count))} دارسًا لم تُعتمد نتائجهم بعد. لا يُغلق الترم إلا بعد اعتماد جميع النتائج.</div>
        <div class="table-wrap mt-2"><table><thead><tr><th>الدارس</th><th>الكود</th><th>حالة النتيجة</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="modal-actions mt-2"><button type="button" class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`, 'modal-lg');
    } else {
      showToast(`⚠️ لا يمكن إغلاق الترم: ${closeGate.count} دارسًا لم تُعتمد نتائجهم (TERM_HAS_UNAPPROVED_RESULTS)`, 'error');
    }
    return closeGate;
  }
  const label = termSnapshotLabel(termId);
  if (!confirm(`إغلاق الترم "${label}" وتثبيت نسخة الإعدادات (المناهج • الأوزان • السياسات)؟\nجميع النتائج معتمدة. لن تتأثر نتائج هذا الترم بأي تعديل لاحق على الإعدادات.`)) return;
  const snapshot = {
    termId,
    capturedAt: new Date().toISOString(),
    settingsVersion: AppData.settings.settingsVersion || '1.0',
    label,
    totalWeeks: Number(AppData.settings.totalWeeks) || 0,
    totalLectures: Number(AppData.settings.totalLectures) || 0,
    termPeriod: {
      id: period.id,
      studyBook: period.studyBook || '',
      academicYear: period.academicYear || '',
      termLabel: period.termLabel || '',
      startDate: period.startDate || '',
      endDate: period.endDate || ''
    },
    subjects: AppData.subjects,
    courseworkTypes: CourseworkEngine.types(),
    courseworkBonus: CourseworkEngine.bonusItems(),
    successPolicy: SystemConfig.successPolicy(),
    spiritualPolicy: SystemConfig.spiritualPolicy(),
    delayPolicy: SystemConfig.delayPolicy(),
    gradingWeights: SystemConfig.gradingWeights()
  };
  const actorInfo = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.actorStamp === 'function')
    ? SystemConfig.actorStamp(actor)
    : { uid: String(actor.uid || ''), name: String(actor.name || ''), role: String(actor.role || ''), roleLabel: String(actor.role || ''), at: snapshot.capturedAt };
  const closures = { ...(AppData.settings.termClosures || {}) };
  const previousClosure = closures[termId] || null;
  const closure = {
    termId,
    label,
    closedAt: snapshot.capturedAt,
    closedBy: actorInfo.name || '—',
    closedById: actorInfo.uid || '',
    closedByRole: actorInfo.role || '',
    closedByRoleLabel: actorInfo.roleLabel || '',
    settingsVersion: snapshot.settingsVersion,
    totalStudents: Number(closeGate.total) || 0,
    approvedResults: Number(closeGate.approvedCount) || 0,
    snapshotCapturedAt: snapshot.capturedAt
  };
  closures[termId] = closure;
  const snapshots = { ...(AppData.settings.termSnapshots || {}) };
  const history = { ...(AppData.settings.termSnapshotHistory || {}) };
  if (snapshots[termId]) history[termId] = [...(history[termId] || []), { ...snapshots[termId], archivedAt: new Date().toISOString() }];
  snapshots[termId] = snapshot;
  const settings = { ...AppData.settings, termSnapshots: snapshots, termSnapshotHistory: history, termClosures: closures };
  try {
    showLoading('جارٍ إغلاق الترم وتثبيت النسخة...');
    await DB.setSettingsConfirmed(settings);
    AppData.settings = settings;
    await DB.addLog({ action: 'تثبيت نسخة إعدادات ترم', details: `${label} - إصدار ${snapshot.settingsVersion}`, snapshotTerm: termId });
    await DB.addLog({
      action: 'إغلاق الترم',
      details: `${label} — ${closure.approvedResults}/${closure.totalStudents} نتيجة معتمدة • إغلاق بواسطة ${closure.closedBy}`,
      termId,
      actorName: closure.closedBy, actorUid: closure.closedById, actorRole: closure.closedByRole, actorRoleLabel: closure.closedByRoleLabel
    });
    if (typeof AuditEntry !== 'undefined' && typeof AuditEntry.append === 'function') {
      try {
        await AuditEntry.append(AuditEntry.build({
          actor: { uid: closure.closedById, name: closure.closedBy, role: closure.closedByRole, roleLabel: closure.closedByRoleLabel },
          action: 'term.close',
          targetType: 'Term',
          targetId: String(termId),
          before: previousClosure,
          after: closure,
          reason: 'إغلاق الترم بعد اعتماد جميع النتائج',
          at: closure.closedAt,
          result: { closed: true, termId, approvedResults: closure.approvedResults, totalStudents: closure.totalStudents }
        }), { termId: String(termId) });
      } catch (auditError) { console.error('تعذر كتابة قيد تدقيق إغلاق الترم', auditError); }
    }
    showToast('✅ تم إغلاق الترم وتثبيت نسخة الإعدادات');
    renderApp();
  } catch (e) { console.error(e); showToast('❌ فشل إغلاق الترم', 'error'); }
  finally { hideLoading(); }
}

async function removeTermSnapshot(termId) {
  if (!canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية تعديل إعدادات النظام', 'error'); return; }
  const label = termSnapshotLabel(termId);
  if (!confirm(`إزالة نسخة الإعدادات المثبّتة للترم "${label}"؟\nسيصبح الترم معتمداً على الإعدادات الحالية مرة أخرى.`)) return;
  const snapshots = { ...(AppData.settings.termSnapshots || {}) };
  if (!snapshots[termId]) return;
  const history = { ...(AppData.settings.termSnapshotHistory || {}) };
  history[termId] = [...(history[termId] || []), { ...snapshots[termId], archivedAt: new Date().toISOString() }];
  delete snapshots[termId];
  const settings = { ...AppData.settings, termSnapshots: snapshots, termSnapshotHistory: history };
  try {
    showLoading('جارٍ الإزالة...');
    await DB.setSettingsConfirmed(settings);
    AppData.settings = settings;
    await DB.addLog({ action: 'إزالة نسخة إعدادات ترم', details: label, snapshotTerm: termId });
    showToast('✅ تمت إزالة النسخة المثبّتة');
    renderApp();
  } catch (e) { console.error(e); showToast('❌ فشل الإزالة', 'error'); }
  finally { hideLoading(); }
}

/* معاينة حيّة: المحسوب من أيام الشهر، والفرق بينه وبين ما كتبه الأب الكاهن. */
function spiritualMinDerived() {
  const fullDays = Math.max(1, Math.min(31, parseInt(document.getElementById('spiritualDailyFull')?.value) || 28));
  const gate = Math.max(0, Math.min(100, parseInt(document.getElementById('successSpiritualRequired')?.value) || 65));
  return { fullDays, gate, derived: Math.max(1, Math.ceil(gate / 100 * fullDays)) };
}

function updateSpiritualMinDays() {
  const { fullDays, derived } = spiritualMinDerived();
  const hint = document.getElementById('spiritualMinDaysHint');
  const input = document.getElementById('spiritualDailyMin');
  if (!hint) return;
  const typed = parseInt(input?.value);
  if (!Number.isFinite(typed) || typed === derived) {
    hint.textContent = `محسوب: ${derived} من ${fullDays} يومًا`;
    return;
  }
  const diff = typed - derived;
  hint.textContent = `تجاوزك ${typed} يومًا • المحسوب ${derived} من ${fullDays} يومًا (فرق ${diff > 0 ? '+' : ''}${diff})`;
}

function clearSpiritualMinOverride() {
  const { derived } = spiritualMinDerived();
  const input = document.getElementById('spiritualDailyMin');
  if (input) { input.value = derived; input.dataset.cleared = '1'; }
  const hint = document.getElementById('spiritualMinDaysHint');
  if (hint) hint.textContent = `رجعت للمحسوب: ${derived} يومًا — ويتبع أيام الشهر من جديد`;
}

function viewTermSnapshot(termId) {
  const policies = SystemConfig.termPolicies(termId);
  if (!policies.frozen) { showToast('لا توجد نسخة مثبّتة لهذا الترم', 'warning'); return; }
  const coreTotal = policies.courseworkTypes.reduce((sum, item) => sum + (item.active === false ? 0 : Math.max(0, Number(item.max) || 0)), 0);
  const bonusTotal = policies.courseworkBonus.reduce((sum, item) => sum + (item.active === false ? 0 : Math.max(0, Number(item.max) || 0)), 0);
  const history = (AppData.settings.termSnapshotHistory?.[termId] || []);
  const rows = [
    ['تاريخ التثبيت', Helpers.formatDateTime(policies.capturedAt)],
    ['إصدار الإعدادات وقت التثبيت', policies.settingsVersion || '—'],
    ['عدد المواد', String((policies.subjects || []).length)],
    ['مجموع أوزان أعمال السنة', `${coreTotal}%`],
    ['مجموع البونص', `${bonusTotal}%`],
    ['حد دخول الامتحان', `${policies.successPolicy.minExamEntryPercent}%`],
    ['الحد الأدنى للنجاح في المادة', `${policies.successPolicy.minSubjectPass}%`],
    ['مطلوب نقاط الحضور لدخول الامتحان', `${policies.successPolicy.minExamEntryPercent}%`],
    ['مطلوب أعمال السنة', `${policies.successPolicy.courseworkRequired}%`],
    ['أيام الشهر في النوتة اليومية (١٠٠٪)', String(policies.spiritualPolicy.dailyFullDays)],
    ['حد النوتة اليومية (٦٥٪) بالأيام', String(policies.spiritualPolicy.recordDays)],
    ['شرط النوتة لدخول الامتحان', `${policies.successPolicy.spiritualRequired}%`],
    ['تأخيرات لكل غياب', String(policies.delayPolicy.delaysPerAbsence)],
    ['الترم كان جاريًا وقت التثبيت', policies.running ? 'نعم' : 'لا'],
    ['بداية الترم', policies.termPeriod?.startDate || '—'],
    ['نهاية الترم', policies.termPeriod?.endDate || '—']
  ].map(([k, v]) => `<tr><td>${Helpers.escapeHtml(k)}</td><td><strong>${Helpers.escapeHtml(v)}</strong></td></tr>`).join('');
  /* شكل دورات الكتب وقت هذه اللقطة: مرجع الترمات الماضية */
  const cycleRows = (policies.bookCycles || []).map(cycle => `<tr><td>${Helpers.escapeHtml(cycle.name || cycle.id)}</td><td>${Helpers.escapeHtml((cycle.books || []).join(' ← '))}</td></tr>`).join('');
  showModal(`<h3 class="modal-title">نسخة إعدادات الترم: ${Helpers.escapeHtml(termSnapshotLabel(termId))}</h3>
    <div class="table-wrap"><table><tbody>${rows}</tbody></table></div>
    ${cycleRows ? `<h4 class="mt-2">دورات الكتب كما كانت وقت التثبيت</h4><div class="table-wrap"><table><thead><tr><th>الدورة</th><th>ترتيب الكتب</th></tr></thead><tbody>${cycleRows}</tbody></table></div>` : ''}
    ${history.length ? `<h4 class="mt-2">سجل النسخ السابقة (${history.length})</h4><div class="table-wrap"><table><thead><tr><th>#</th><th>إصدار</th><th>أُرشفت في</th></tr></thead><tbody>${history.map((h, i) => `<tr><td>${i + 1}</td><td>${Helpers.escapeHtml(h.settingsVersion || '—')}</td><td>${Helpers.escapeHtml(h.archivedAt ? Helpers.formatDateTime(h.archivedAt) : '—')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
  `);
}

function backupFullData() {
  if (typeof BackupRestore !== 'undefined' && BackupRestore.exportFullBackup) {
    return BackupRestore.exportFullBackup();
  }
  showToast('⚠️ وحدة النسخ الاحتياطي غير محملة', 'error');
}

function restoreFullData(input) {
  if (input) input.value = '';
  if (typeof BackupRestore !== 'undefined' && BackupRestore.openRestoreBackupDialog) {
    return BackupRestore.openRestoreBackupDialog();
  }
  showToast('⚠️ وحدة الاستعادة غير محملة', 'error');
}

async function executeSystemReset() {
  showToast('إعادة الضبط والحذف الجماعي معطلان؛ البيانات الأكاديمية والتاريخية لا تُحذف من الواجهة', 'warning');
}
