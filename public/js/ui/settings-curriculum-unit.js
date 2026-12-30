/* ============================================================
   الوحدة ٢: المناهج والمواد.
   المادة لها معرّف ثابت لا يتغيّر مع الاسم، والربط بالمادة يتم بالمعرّف لا بالاسم،
   فإعادة التسمية لا تكسر نتيجة قديمة. السحب بدل الحذف: المادة المسحوبة لا تدخل
   في تعيين جديد وتبقى على نتائجها القديمة، ولا تُحذف مادة استُخدمت في نتيجة.
   الكتاب والمرحلة يعيشان في مكان واحد: القوائم والهيكل، فتُعرض هنا للقراءة فقط.
   ============================================================ */
const SettingsCurriculum = (() => {
  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const toast = (message, type) => { if (typeof showToast === 'function') showToast(message, type || 'info'); };
  const canEdit = () => (typeof canEditSystemSettings === 'function' ? canEditSystemSettings() : false);
  const subjects = () => (Array.isArray(AppData?.subjects) ? AppData.subjects : []);

  /* استخدام المادة: امتحانات مسجّلة، وجلسات في جدول الامتحانات. كلها بالمعرّف أو بالاسم المخزَّن. */
  function usage(subject) {
    const keys = [subject.value, subject.id, subject.label].filter(Boolean).map(String);
    const hit = value => keys.includes(String(value || ''));
    const exams = (Array.isArray(AppData?.exams) ? AppData.exams : []).filter(row => hit(row?.subject)).length;
    const sittings = (Array.isArray(AppData?.examSchedules) ? AppData.examSchedules : []).reduce((total, day) => {
      const list = Array.isArray(day?.sittings) ? day.sittings : [];
      return total + list.filter(sitting => hit(sitting?.subject)).length;
    }, 0);
    const grades = (Array.isArray(AppData?.graduates) ? AppData.graduates : []).reduce((total, graduate) => {
      const byBook = graduate?.gradesByBook || {};
      return total + Object.values(byBook).reduce((sum, rows) => sum + (Array.isArray(rows) ? rows.filter(row => hit(row?.subject)).length : 0), 0);
    }, 0);
    return { exams, sittings, grades, total: exams + sittings + grades };
  }

  /* ملخص الكتب: العدد أولًا كما في التصميم، والأسماء تحته لا تُخفى */
  const booksCell = subject => {
    const list = Array.isArray(subject.books) ? subject.books.filter(Boolean) : [];
    if (!list.length) return '<span class="text-muted">لم تُربط بعد</span>';
    return `<b>${esc(ArCount.label(list.length, 'book'))}</b><div class="footnote">${esc(list.join('، '))}</div>`;
  };

  function renderSubjects() {
    const list = subjects();
    const edit = canEdit();
    const active = list.filter(subject => subject.retired !== true);
    const retired = list.filter(subject => subject.retired === true);
    const books = (typeof SystemConfig !== 'undefined') ? SystemConfig.books() : [];
    const stages = (typeof SystemConfig !== 'undefined') ? SystemConfig.stages() : [];

    return `<div id="settingsCurriculumUnit">
      <div class="card mb-2">
        <div class="card-head">
          <div>
            <div class="card-title">📚 المواد الدراسية</div>
          </div>
          <div><span class="badge badge-gold">الوحدة ٢</span></div>
        </div>
        <div class="gold-line"></div>
        <div class="table-wrap"><table class="table-responsive-cards">
          <thead><tr>
            <th>المادة</th><th>الكتب</th><th>أسئلة الامتحان</th><th>في المجموع</th><th>مسابقة</th><th>إجراءات</th>
          </tr></thead>
          <tbody>${list.map((subject, index) => renderRow(subject, index, edit)).join('') || '<tr><td colspan="6">لا مواد معرَّفة بعد</td></tr>'}</tbody>
        </table></div>
        <div class="text-muted mt-2" style="font-size:0.82rem">${esc(ArCount.count(active.length, 'subject', 'active'))} · ${esc(retired.length ? ArCount.count(retired.length, 'subject', 'retired') : 'لا مواد موقوفة')} · ${esc(ArCount.label(books.length, 'book'))} · ${esc(ArCount.label(stages.length, 'stage'))}</div>
        ${edit ? `<div class="table-actions mt-2"><button class="btn btn-outline btn-sm" onclick="SettingsCurriculum.addSubject()">＋ إضافة مادة</button><button class="btn btn-primary btn-sm" onclick="SettingsCurriculum.save()">💾 حفظ إعدادات المواد</button></div>` : '<div class="info-msg mt-2">عرض فقط — لا تملك صلاحية تعديل الإعدادات.</div>'}
      </div>

      <div class="grid2">
        <div class="card">
          <div class="card-title">✍️ من يكتبها</div>
          <div class="gold-line"></div>
          <div class="kv">
            <div class="k">الكاتب</div><div class="v">أمين الخدمة</div>
            <div class="k">يعتمدها</div><div class="v">الأب الكاهن</div>
            <div class="k">عدد المواد</div><div class="v">${esc(ArCount.number(list.length))}</div>
          </div>
          <div class="footnote" style="margin-top:10px">إضافة مادة أو إيقافها لا تمسّ درجات مسجّلة في ترم منتهٍ.</div>
        </div>
        <div class="card">
          <div class="card-title">🔗 ما تتأثر به</div>
          <div class="gold-line"></div>
          <div class="kv">
            <div class="k">الامتحانات</div><div class="v">عدد الأسئلة لكل مادة</div>
            <div class="k">أعمال السنة</div><div class="v">وزن المسابقة</div>
            <div class="k">المجموع</div><div class="v">احتساب المادة أو استثناؤها</div>
          </div>
          <div class="footnote" style="margin-top:10px">${esc(totalQuestionsLine(list))}</div>
        </div>
      </div>

<details class="unit-more"><summary>ما لا يُضبط هنا — من أين يُعدَّل</summary>
      <div class="card mb-2">
        <div class="card-title">🔒 ما لا يُضبط هنا</div>
        <div class="gold-line"></div>
        <div class="table-wrap"><table><tbody>
          <tr><td style="font-weight:600">الكتب الدراسية</td><td>${esc(books.join('، ') || '—')}</td><td><small class="text-muted">القوائم والبيانات</small></td><td style="width:1%"><button class="btn btn-outline btn-sm" onclick="SettingsCentre.openUnit('lists')">فتح ←</button></td></tr>
          <tr><td style="font-weight:600">المراحل</td><td>${esc(stages.join('، ') || '—')}</td><td><small class="text-muted">بيانات الخدمة</small></td><td style="width:1%"><button class="btn btn-outline btn-sm" onclick="SettingsCentre.openUnit('service')">فتح ←</button></td></tr>
          <tr><td style="font-weight:600">توزيع المواد على الترم</td><td>يتبع الترم وكتابه</td><td><small class="text-muted">الإدارة الأكاديمية</small></td><td style="width:1%"><button class="btn btn-outline btn-sm" onclick="SettingsCentre.openUnit('academic')">فتح ←</button></td></tr>
        </tbody></table></div>
      </div>
</details>
    </div>`;
  }

  /* المجموع الكلي للأسئلة: حساب على أرقام المواد نفسها، ولا يُكتب إذا كانت مادة بلا عدد */
  function totalQuestionsLine(list) {
    const withCount = list.filter(subject => subject.retired !== true);
    if (!withCount.length) return 'لا مواد بعد.';
    const per = withCount.map(subject => Math.max(1, parseInt(subject.examQuestions, 10) || 30));
    const same = per.every(value => value === per[0]);
    const total = per.reduce((sum, value) => sum + value, 0);
    return same
      ? `${ArCount.count(withCount.length, 'subject', 'active')} × ${per[0]} سؤالًا = ${total} سؤالًا لو امتُحنت كلها.`
      : `${ArCount.count(withCount.length, 'subject', 'active')} بمجموع ${total} سؤالًا لو امتُحنت كلها.`;
  }

  function renderRow(subject, index, edit) {
    const stats = usage(subject);
    const isRetired = subject.retired === true;
    const disabled = edit ? '' : 'disabled';
    const questions = Math.max(1, parseInt(subject.examQuestions, 10) || 30);
    const inTotal = subject.countInTotal !== false;
    const competition = subject.competition !== false;
    return `<tr class="curriculum-row ${isRetired ? 'retired' : ''}" data-index="${index}">
      <td data-label="المادة">${esc(subject.label || '—')}${isRetired ? ' <span class="badge badge-warning">موقوفة</span>' : ''}</td>
      <td data-label="الكتب">${booksCell(subject)}</td>
      <td data-label="أسئلة الامتحان">${esc(questions)}</td>
      <td data-label="في المجموع"><span class="chip ${inTotal ? 'ok' : 'navy'}">${inTotal ? 'تُحتسب' : 'لا تُحتسب'}</span></td>
      <td data-label="مسابقة"><span class="chip ${competition ? 'ok' : 'navy'}">${competition ? 'مسابقة' : 'لا'}</span></td>
      <td data-label="إجراءات" style="white-space:nowrap;width:1%">
        ${edit ? (isRetired
          ? UI.iconAction({ name: 'restore', label: 'إعادة المادة', tone: 'ok', onClick: `SettingsCurriculum.restore(${index})` })
          : UI.iconAction({ name: 'archive', label: 'إيقاف المادة', onClick: `SettingsCurriculum.retire(${index})` })) : '—'}
        <details class="row-more"><summary aria-label="المزيد">⋯</summary>
          <div class="row-more-body">
            <label><input type="checkbox" class="cu-total" ${inTotal ? 'checked' : ''} ${disabled}> تُحسب في المجموع</label>
            <label>أسئلة الامتحان <input type="number" class="cu-questions" min="1" value="${questions}" style="max-width:80px" ${disabled}></label>
            <label><input type="checkbox" class="cu-competition" ${competition ? 'checked' : ''} ${disabled}> تدخل في المسابقة</label>
            <div class="text-muted">${stats.total ? `الاستخدام: ${ArCount.label(stats.total, 'record')} (امتحانات ${stats.exams} · جدول ${stats.sittings} · خريجون ${stats.grades})` : 'لا سجلات تستخدم هذه المادة'}</div>
            <div class="text-muted">الاسم يُكتب من الوحدة ٤ — القوائم والبيانات</div>
          </div>
        </details>
      </td>
    </tr>`;
  }

  /* الحفظ: كائن المادة يُبنى من الصف، والمعرّف الثابت يُحفظ كما هو ولا يُشتق من الاسم */
  function collect() {
    const rows = [...document.querySelectorAll('#settingsCurriculumUnit .curriculum-row')];
    return subjects().map((subject, index) => {
      const row = rows[index];
      if (!row) return subject;
      return {
        ...subject,
        label: subject.label,
        examQuestions: Math.max(1, parseInt(row.querySelector('.cu-questions')?.value, 10) || 30),
        countInTotal: row.querySelector('.cu-total')?.checked === true,
        competition: row.querySelector('.cu-competition')?.checked === true,
        value: subject.value || subject.id,
        id: subject.id || subject.value
      };
    });
  }

  function persist(next, action) {
    const before = settings();
    return SettingsStore.set('subjects', next, { expectedVersion: SettingsStore.currentVersion(before) })
      .then(() => {
        if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') Promise.resolve(DB.addLog({ action, details: ArCount.label(next.length, 'subject') })).catch(() => {});
        toast('✅ حُفظت إعدادات المواد');
        if (typeof renderApp === 'function') renderApp();
      })
      .catch(error => toast(error?.message || '❌ فشل الحفظ', 'error'));
  }

  function save() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    return persist(collect(), 'تعديل إعدادات المواد');
  }

  /* إضافة مادة للمكتبة: الاسم يُكتب مرة، والقيمة الثابتة تُولَّد منه ولا تتكرر.
     المادة الجديدة تدخل المكتبة فقط؛ إدخالها في منهج ترم قرار من «مناهج الترمات». */
  function addSubject() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const name = typeof prompt === 'function' ? prompt('اسم المادة الجديدة', '') : null;
    if (name === null || name === undefined) return;
    const label = String(name).trim();
    if (!label) return toast('اكتب اسمًا للمادة', 'error');
    const list = collect();
    if (list.some(subject => subject.retired !== true && String(subject.label || '').trim() === label)) {
      return toast('هذه المادة موجودة بالفعل', 'error');
    }
    const base = label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'subject';
    let value = base;
    let n = 1;
    while (list.some(subject => String(subject.value) === value)) { n += 1; value = `${base}-${n}`; }
    const books = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.books === 'function') ? SystemConfig.books() : [];
    list.push({ id: value, value, label, icon: '📚', books, examQuestions: 30, countInTotal: true, competition: true, retired: false });
    return persist(list, `إضافة مادة ${label}`);
  }

  function retire(index) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const list = collect();
    const subject = list[index];
    if (!subject) return;
    const stats = usage(subject);
    list[index] = { ...subject, retired: true };
    if (stats.total) toast(`⚠️ المادة مستخدمة في ${ArCount.label(stats.total, 'record')}؛ الإيقاف يبقيها على السجلات القديمة`, 'warning');
    return persist(list, `إيقاف مادة ${subject.label}`);
  }

  function restore(index) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const list = collect();
    if (!list[index]) return;
    list[index] = { ...list[index], retired: false };
    return persist(list, `إرجاع مادة ${list[index].label}`);
  }

  /* ---------------- تاب الكتب: دورات الكتب وجدول الربط ----------------
     الجدول عرض محسوب لا مصدر ثانٍ: الكتاب من دورة الدفعة، والترم من موضعه
     في الدفعة، والحالة تُحسب من وجود الاثنين. الكتابة على دورة الكتب وحدها
     (academicStructure.bookCycles) مع الاحتفاظ بباقي مفاتيح الهيكل. */
  const booksOf = () => (typeof SystemConfig !== 'undefined' && typeof SystemConfig.books === 'function') ? SystemConfig.books() : [];
  const cyclesOf = () => (typeof SystemConfig !== 'undefined' && typeof SystemConfig.bookCycles === 'function') ? SystemConfig.bookCycles() : [];
  const batchesOf = () => (typeof AcademicBatches !== 'undefined' ? AcademicBatches.list() : []);

  function persistStructure(next, action) {
    const before = settings();
    const write = (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.submit === 'function')
      ? SettingsDraft.submit({ key: 'academicStructure', value: next, reason: action }).then(result => result.mode)
      : SettingsStore.set('academicStructure', next, { expectedVersion: SettingsStore.currentVersion(before) });
    return Promise.resolve(write)
      .then(mode => {
        if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') Promise.resolve(DB.addLog({ action, details: 'دورات الكتب' })).catch(() => {});
        toast(mode === 'draft' ? '✅ أُرسل تعديل الدورة إلى الأب الكاهن للاعتماد' : '✅ حُفظت دورة الكتب');
        if (mode !== 'draft' && typeof renderApp === 'function') renderApp();
      })
      .catch(error => toast(error?.message || '❌ فشل حفظ الدورة', 'error'));
  }

  function saveCycle(cycleId) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const cycles = cyclesOf().map(cycle => {
      if (String(cycle.id) !== String(cycleId)) return cycle;
      const books = [1, 2, 3, 4].map(position => {
        const select = document.querySelector(`.cycleBook[data-cycle="${cycleId}"][data-pos="${position}"]`);
        return String(select?.value || (cycle.books || [])[position - 1] || '');
      }).filter(Boolean);
      return { ...cycle, books };
    });
    const next = { ...(settings().academicStructure || {}), bookCycles: cycles };
    return persistStructure(next, `تعديل دورة الكتب ${cycleId}`);
  }

  function addCycle() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const name = String(document.getElementById('newCycleName')?.value || '').trim();
    if (!name) return toast('اسم الدورة مطلوب', 'error');
    const cycles = cyclesOf().slice();
    const id = `cycle_${Date.now()}`;
    cycles.push({ id, name, books: booksOf().slice(0, 4) });
    if (typeof closeModal === 'function') closeModal();
    return persistStructure({ ...(settings().academicStructure || {}), bookCycles: cycles }, `إضافة دورة الكتب ${name}`);
  }

  function openCycleModal() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    if (typeof showModal !== 'function') return;
    showModal(`<h3>إضافة دورة كتب</h3>
      <div class="form-group mt-2"><label>اسم الدورة</label><input type="text" id="newCycleName" placeholder="الدورة (ب)"></div>
      <div class="footnote mt-1">تُضاف الكتب الأربعة بترتيبها الحالي، وتُعدَّل من الجدول بعد الحفظ.</div>
      <div class="modal-actions mt-2">
        <button type="button" class="btn btn-gold" onclick="SettingsCurriculum.addCycle()">حفظ الدورة</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
  }

  function renderBooks() {
    const books = booksOf();
    const cycles = cyclesOf();
    const batches = batchesOf();
    const cards = (Array.isArray(cycles) ? cycles : []).map(cycle => {
      const batch = batches.find(item => String(item.cycleId) === String(cycle.id)) || null;
      const terms = batch ? batch.termIds.map(termById).filter(Boolean) : [];
      const rows = [1, 2, 3, 4].map(position => {
        const book = (cycle.books || [])[position - 1] || '';
        const term = terms[position - 1] || null;
        const linked = Boolean(book && term);
        const state = linked ? 'مربوط' : (book ? 'كتاب بلا ترم' : 'بلا كتاب');
        const options = ['<option value="">— بلا كتاب —</option>'].concat(
          books.map(item => `<option value="${esc(item)}" ${item === book ? 'selected' : ''}>${esc(item)}</option>`)
        ).join('');
        return `<tr>
          <td>${esc(batch ? batch.name : '—')}</td>
          <td><select class="cycleBook" data-cycle="${esc(cycle.id)}" data-pos="${position}" ${canEdit() ? '' : 'disabled'}>${options}</select></td>
          <td>${esc(term ? (term.termLabel || term.id) : '—')}</td>
          <td><span class="badge badge-${linked ? 'success' : 'warning'}">${esc(state)}</span></td>
        </tr>`;
      }).join('');
      return `<div class="card mb-2">
        <div class="card-head">
          <div><div class="card-title">🔁 ${esc(cycle.name || cycle.id)}</div></div>
          <div><span class="badge badge-gold">${esc(batch ? batch.name : 'غير مربوطة بدفعة')}</span></div>
        </div>
        <div class="gold-line"></div>
        <div class="table-wrap mt-2"><table>
          <thead><tr><th>السنة الدراسية</th><th>الكتاب</th><th>الترم</th><th>الحالة</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        ${canEdit() ? `<div class="flex gap-1 mt-2"><button type="button" class="btn btn-primary btn-sm" onclick="SettingsCurriculum.saveCycle('${esc(cycle.id)}')">💾 تحديث الدورة</button></div>` : ''}
      </div>`;
    }).join('');
    return `<div id="settingsCurriculumBooks">
      ${cards || '<div class="info-msg mb-2">لا دورات كتب بعد. أضف دورة واربطها بدفعة من قسم الأكاديمية.</div>'}
      ${canEdit() ? '<button type="button" class="btn btn-outline btn-sm mb-2" onclick="SettingsCurriculum.openCycleModal()">➕ إضافة دورة</button>' : ''}
      <div class="card mb-2">
        <div class="card-title">📘 الكتب الدراسية</div>
        <div class="gold-line"></div>
        <div class="table-wrap mt-2"><table>
          <thead><tr><th>#</th><th>الكتاب</th><th>المصدر</th></tr></thead>
          <tbody>${books.map((book, index) => `<tr><td>${index + 1}</td><td>${esc(book)}</td><td><small class="text-muted">الهيكل الأكاديمي</small></td></tr>`).join('') || '<tr><td colspan="3">لا كتب معرَّفة.</td></tr>'}</tbody>
        </table></div>
      </div>
    </div>`;
  }

  /* ---------------- تاب مناهج الترمات: المكتبة جانب منهج الترم ---------------- */
  const _sel = { termId: '' };
  const _edit = { termId: '', keys: null };

  const termList = () => {
    const catalog = Array.isArray(settings().termCatalog) ? settings().termCatalog.filter(term => term && term.id) : [];
    return catalog.slice().sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')));
  };
  const termById = id => termList().find(term => String(term.id) === String(id)) || null;
  function selectedTermId() {
    if (_sel.termId && termById(_sel.termId)) return String(_sel.termId);
    const active = String((typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
      ? AttendanceEngine.currentTermKey() : (settings().activeTermId || ''));
    if (active && termById(active)) return active;
    const first = termList()[0];
    return first ? String(first.id) : '';
  }
  const subjectKey = subject => String(subject.value || subject.id || subject.label || '');
  function curriculumKeys(termId) {
    if (typeof TermSettings === 'undefined' || typeof TermSettings.curriculumOf !== 'function') return subjects().filter(s => s.retired !== true).map(subjectKey);
    return TermSettings.curriculumOf(termId);
  }
  /* أعمدة الكتب: من هيكل الكتب الدراسية نفسه، لا نص حر */
  const bookColumns = () => ((typeof STUDY_BOOKS !== 'undefined' && Array.isArray(STUDY_BOOKS) && STUDY_BOOKS.length)
    ? [...STUDY_BOOKS]
    : ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']);
  /* المصفوفة قيد التحرير: مادة × كتاب. الغائب = مفعّلة، تمامًا كالسلوك الحالي. */
  function editingMatrix(termId) {
    if (_edit.termId !== String(termId) || !_edit.matrix) {
      _edit.termId = String(termId);
      const keys = curriculumKeys(termId).slice();
      const saved = (typeof TermSettings !== 'undefined' && typeof TermSettings.curriculumMatrixOf === 'function')
        ? (TermSettings.curriculumMatrixOf(termId) || {}) : {};
      const matrix = {};
      subjects().filter(subject => subject.retired !== true).forEach(subject => {
        const key = subjectKey(subject);
        const row = saved[key] || {};
        const on = keys.includes(key);
        matrix[key] = {};
        bookColumns().forEach(book => { matrix[key][book] = on ? (row[book] !== false) : false; });
      });
      _edit.keys = keys.slice();
      _edit.matrix = matrix;
    }
    return _edit.matrix;
  }
  const keysOfMatrix = matrix => Object.keys(matrix || {})
    .filter(key => Object.values(matrix[key] || {}).some(value => value !== false));
  function editingKeys(termId) {
    const matrix = editingMatrix(termId);
    _edit.keys = keysOfMatrix(matrix);
    return _edit.keys;
  }

  function renderCurricula() {
    const termId = selectedTermId();
    const term = termById(termId);
    const keys = termId ? editingKeys(termId) : [];
    const library = subjects().filter(subject => subject.retired !== true);
    const included = library.filter(subject => keys.includes(subjectKey(subject)));
    const excluded = library.filter(subject => !keys.includes(subjectKey(subject)));
    const terms = termList();
    const batch = (typeof AcademicBatches !== 'undefined' && termId) ? AcademicBatches.ofTerm(termId) : null;
    const matrix = termId ? editingMatrix(termId) : {};
    const books = bookColumns();
    const rows = library.map(subject => {
      const key = subjectKey(subject);
      const inTerm = keys.includes(key);
      const row = matrix[key] || {};
      const cells = books.map(book => {
        const on = row[book] !== false;
        const cell = canEdit()
          ? `<input type="checkbox" ${on ? 'checked' : ''} onchange="SettingsCurriculum.toggleCell('${esc(key)}','${esc(book)}')" title="${esc(`${subject.label || key} — ${book}`)}">`
          : (on ? '✅' : '—');
        return `<td style="text-align:center">${cell}</td>`;
      }).join('');
      return `<tr>
        <td style="font-weight:600">${esc(subject.label || '—')}</td>
        ${cells}
        <td>${inTerm ? '<span class="chip ok">مقررة</span>' : '<span class="chip gold">مستبعدة من هذا الترم فقط</span>'}</td>
      </tr>`;
    }).join('');
    return `<div id="settingsCurriculumCurricula">
      <div class="grid3 mb-2">
        <div class="stat-card"><div class="icon">📚</div><div class="num">${esc(ArCount.number(library.length))}</div><div class="lbl">مواد المكتبة</div></div>
        <div class="stat-card"><div class="icon">🗂️</div><div class="num">${esc(ArCount.number(included.length))}</div><div class="lbl">في منهج الترم</div></div>
        <div class="stat-card"><div class="icon">⛔</div><div class="num">${esc(ArCount.number(excluded.length))}</div><div class="lbl">مستبعدة من الترم</div></div>
      </div>
      <div class="grid2">
        <div class="card">
          <div class="card-head">
            <div><div class="card-title">منهج الترم</div></div>
            <div><span class="badge badge-gold">${esc(ArCount.label(included.length, 'subject'))}</span></div>
          </div>
          <div class="gold-line"></div>
          <div class="form-grid mt-2">
            <div class="form-group"><label>الدفعة</label><input type="text" value="${esc(batch ? batch.name : '—')}" disabled></div>
            <div class="form-group"><label>الترم</label>
              <select onchange="SettingsCurriculum.selectCurriculumTerm(this.value)">
                ${terms.map(item => `<option value="${esc(item.id)}" ${String(item.id) === String(termId) ? 'selected' : ''}>${esc(item.termLabel || item.id)} — ${esc(item.studyBook || 'بلا كتاب')}</option>`).join('') || '<option value="">لا ترمات بعد</option>'}
              </select></div>
          </div>
          <div class="table-wrap mt-2"><table class="table-responsive-cards">
            <thead><tr><th>المادة</th>${books.map(book => `<th style="text-align:center">${esc(book.replace('الكتاب ', ''))}</th>`).join('')}<th>الحالة في المنهج</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="${books.length + 2}">لا مواد في المكتبة.</td></tr>`}</tbody>
          </table></div>
          <div class="footnote mt-2">كل مادة تُفتح أو تُغلق لكل كتاب على حدة. غير المحدَّد = مفعّلة كما هي اليوم.</div>
          <div class="footnote mt-2">اللقطة المثبتة وقت بدء تشغيل الترم هي المرجع؛ أي تغيير بعدها يصدر بنسخة جديدة واعتماد مناسب.</div>
          ${canEdit() && termId ? `<div class="flex gap-1 mt-2">
            <button type="button" class="btn btn-gold btn-sm" onclick="SettingsCurriculum.saveCurriculum()">حفظ وإرسال للاعتماد</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="SettingsCurriculum.resetCurriculum()">إلغاء</button>
          </div>` : '<div class="info-msg mt-2">عرض فقط — لا تملك صلاحية تعديل الإعدادات.</div>'}
        </div>
        <div class="card">
          <div class="card-title">مكتبة المواد</div>
          <div class="gold-line"></div>
          <div class="kv mt-2">
            ${library.map(subject => `<div class="k">${esc(subject.label || '—')}</div><div class="v">${keys.includes(subjectKey(subject)) ? 'مقررة' : 'خارج الترم'}</div>`).join('') || '<div class="k">—</div><div class="v">لا مواد</div>'}
          </div>
          <div class="footnote mt-2">المكتبة عامة: إضافة مادة أو إيقافها لا يمسّ منهج الترمات المعتمدة.</div>
          <button type="button" class="btn btn-outline btn-sm mt-2" onclick="SettingsCentre.openTab('curriculum')">إدارة المكتبة ←</button>
        </div>
      </div>
    </div>`;
  }

  function selectCurriculumTerm(termId) {
    _sel.termId = String(termId || '');
    _edit.termId = '';
    _edit.keys = null;
    _edit.matrix = null;
    if (typeof renderApp === 'function') renderApp();
  }

  /* مفتاح المادة كاملًا: يُطفئ كل الكتب أو يُشعلها كلها */
  function toggleCurriculum(key) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const termId = selectedTermId();
    if (!termId) return toast('لا ترم محدد', 'error');
    const matrix = editingMatrix(termId);
    if (!matrix[key]) matrix[key] = {};
    const anyOn = bookColumns().some(book => matrix[key][book] !== false);
    bookColumns().forEach(book => { matrix[key][book] = !anyOn; });
    _edit.keys = keysOfMatrix(matrix);
    if (typeof renderApp === 'function') renderApp();
  }

  /* خلية واحدة: مادة واحدة في كتاب واحد */
  function toggleCell(key, book) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const termId = selectedTermId();
    if (!termId) return toast('لا ترم محدد', 'error');
    const matrix = editingMatrix(termId);
    if (!matrix[key]) matrix[key] = {};
    matrix[key][book] = matrix[key][book] === false;
    _edit.keys = keysOfMatrix(matrix);
    if (typeof renderApp === 'function') renderApp();
  }

  function resetCurriculum() {
    _edit.termId = '';
    _edit.keys = null;
    _edit.matrix = null;
    if (typeof renderApp === 'function') renderApp();
  }

  /* الحفظ: نسخة ترم جديدة (مسودة) تُرسل للاعتماد. المكتبة لا تُمسّ. */
  async function saveCurriculum() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const termId = selectedTermId();
    if (!termId || typeof TermSettings === 'undefined') return toast('لا ترم محدد', 'error');
    const keys = editingKeys(termId).slice();
    if (!keys.length) return toast('منهج بلا مواد: أبقِ مادة واحدة على الأقل', 'error');
    /* المصفوفة تُحفظ مقتصرة على ما أُوقف فعلًا، فتبقى صغيرة ومقروءة */
    const matrix = {};
    const edited = _edit.matrix || {};
    Object.keys(edited).forEach(key => {
      const off = bookColumns().filter(book => edited[key]?.[book] === false);
      if (!off.length) return;
      matrix[key] = {};
      off.forEach(book => { matrix[key][book] = false; });
    });
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ حفظ منهج الترم...');
      const saved = TermSettings.saveDraft(termId, { curriculum: keys, curriculumMatrix: matrix }, (typeof State !== 'undefined' ? State.currentUser : null), { reason: 'تعديل منهج الترم' });
      await saved.write;
      _edit.termId = '';
      _edit.keys = null;
      _edit.matrix = null;
      toast('✅ حُفظ المنهج وأُرسل إلى الأب الكاهن للاعتماد');
      if (typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ فشل حفظ المنهج', 'error');
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  /* الموزّع: كل تاب له شاشته، والبيانات نفسها */
  function render(tabKey = 'curriculum') {
    if (tabKey === 'books') return renderBooks();
    if (tabKey === 'curricula') return renderCurricula();
    return renderSubjects();
  }

  return { render, save, addSubject, retire, restore, usage, selectCurriculumTerm, toggleCurriculum, toggleCell, resetCurriculum, saveCurriculum, saveCycle, addCycle, openCycleModal };
})();
