/* ============================================================
   الخريجون القدامى (السجل التاريخي)
   نموذج مستقل لا ينشئ حساب دخول، ويفصل دفعة الالتحاق عن دفعة التخرج،
   ويحفظ الكتب المكتملة كسجل تاريخي بلا درجات مُختلقة.
   ============================================================ */
const Graduates = (() => {
  const BOOKS = ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'];
  const BOOK_STATE = { complete: 'مكتمل تاريخيًا — دون تفاصيل درجات' };
  const PRIOR_STATE = (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.state) || 'معتمدة سابقاً';
  /* حالات التخرج من قائمة الإعدادات، وتُبقى قيمة السجل حتى لو سُحبت من القائمة */
  function graduationStatuses(current) {
    if (typeof Helpers !== 'undefined' && typeof Helpers.getGraduationStatuses === 'function') return Helpers.getGraduationStatuses(current);
    return ['مؤكد', 'قيد المراجعة'];
  }
  const TEMPLATE_COLUMNS = [
    'الاسم', 'النوع', 'تاريخ الميلاد', 'البريد الإلكتروني', 'هاتف 1', 'هاتف 2', 'الرقم القومي',
    'العنوان', 'المدرسة / الوظيفة', 'أب الاعتراف', 'الدرجة الشماسية',
    'دفعة الالتحاق', 'تاريخ الالتحاق', 'دفعة التخرج', 'تاريخ التخرج', 'بيان التخرج', 'حالة التخرج',
    ...BOOKS, 'ملاحظات'
  ];

  let pending = null; /* نتيجة فحص ملف الاستيراد قبل التأكيد */

  function todayIso() { return new Date().toISOString().slice(0, 10); }
  function clean(value) { return String(value ?? '').trim(); }
  function isIsoDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(clean(value)); }
  function graduatesList() { return typeof AppData !== 'undefined' ? (AppData.graduates || []) : []; }
  function studentsList() { return typeof AppData !== 'undefined' ? (AppData.students || []) : []; }

  /* تاريخ من خلية Excel: نص ISO أو رقم تسلسلي أو Date */
  function parseDate(value) {
    if (value === null || value === undefined || value === '') return '';
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
    if (typeof value === 'number' && Number.isFinite(value)) {
      const ms = Math.round((value - 25569) * 86400 * 1000);
      const date = new Date(ms);
      return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
    }
    const text = clean(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const match = text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (match) return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }

  function normalizeCode(value) { return clean(value).toUpperCase(); }

  /* سجل الخريج بالحقول التي حددتها الخطة، بلا حساب دخول وبلا درجات مخترعة. */
  function buildRecord(fields = {}, actor = null) {
    const books = Array.isArray(fields.completedBooks) ? fields.completedBooks : [];
    const completedBooks = BOOKS.map(book => ({
      book,
      state: books.includes(book) ? 'complete' : 'not_recorded',
      label: books.includes(book) ? BOOK_STATE.complete : 'غير مسجل في السجل التاريخي'
    }));
    const enrollmentBatch = clean(fields.originalBatchYear);
    const graduationBatch = clean(fields.graduationBatch);
    const nowIso = new Date().toISOString();
    return {
      id: normalizeCode(fields.code) || `GRD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      code: normalizeCode(fields.code) || '',
      name: clean(fields.name),
      gender: clean(fields.gender),
      birthdate: parseDate(fields.birthdate),
      email: clean(fields.email).toLowerCase(),
      phone1: clean(fields.phone1),
      phone2: clean(fields.phone2),
      nationalId: clean(fields.nationalId).replace(/\s+/g, ''),
      address: clean(fields.address),
      school: clean(fields.school),
      confessionFather: clean(fields.confessionFather),
      deaconRank: clean(fields.deaconRank),
      notes: clean(fields.notes),
      /* دفعة الالتحاق تبقى هي دفعة الدارس، ودفعة التخرج تُحفظ في حقولها */
      originalBatchYear: enrollmentBatch,
      batchYear: enrollmentBatch,
      classGroup: enrollmentBatch,
      graduationBatch,
      graduationYear: graduationBatch,
      graduationName: clean(fields.graduationName) || (graduationBatch ? `خريج دفعة ${graduationBatch}` : ''),
      graduationDate: parseDate(fields.graduationDate),
      enrollmentDate: parseDate(fields.enrollmentDate),
      graduationStatus: graduationStatuses(clean(fields.graduationStatus)).includes(clean(fields.graduationStatus)) ? clean(fields.graduationStatus) : (graduationStatuses()[0] || 'مؤكد'),
      completedBooks,
      completedBookNames: BOOKS.filter(book => books.includes(book)),
      bookGrades: normalizeBookGrades(fields.bookGrades),
      historicalRecord: true,
      accountCreated: false,
      status: 'متخرج',
      type: 'خريج تاريخي',
      archived: false,
      source: clean(fields.source) || 'form',
      createdByName: actor?.data?.name || '',
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  /* فحص صف واحد: أخطاء تمنع الحفظ، أو تحذيرات تحتاج مراجعة */
  function validateRecord(record, context = {}) {
    const errors = [];
    const warnings = [];
    const existingGraduates = context.graduates || graduatesList();
    const existingStudents = context.students || studentsList();
    const seen = context.seen || {};
    const today = todayIso();

    if (!record.name) errors.push('الاسم مطلوب.');
    if (record.gender && !['ذكر', 'أنثى'].includes(record.gender)) errors.push('النوع يجب أن يكون "ذكر" أو "أنثى".');
    if (record.birthdate && record.birthdate > today) errors.push('تاريخ الميلاد لا يمكن أن يكون في المستقبل.');
    if (!record.birthdate && context.requireBirthdate) warnings.push('تاريخ الميلاد غير مسجل.');
    if (!record.originalBatchYear) errors.push('دفعة الالتحاق الأصلية مطلوبة.');
    if (!record.graduationBatch) errors.push('دفعة التخرج مطلوبة.');
    if (record.graduationDate && !isIsoDate(record.graduationDate)) errors.push('تاريخ التخرج غير صالح (YYYY-MM-DD).');
    if (record.graduationDate && record.graduationDate > today) errors.push('تاريخ التخرج لا يمكن أن يكون في المستقبل.');
    if (record.enrollmentDate && record.enrollmentDate > today) errors.push('تاريخ الالتحاق لا يمكن أن يكون في المستقبل.');
    if (record.enrollmentDate && record.graduationDate && record.graduationDate < record.enrollmentDate) errors.push('تاريخ التخرج قبل تاريخ الالتحاق.');
    if (record.graduationDate && record.birthdate && record.graduationDate <= record.birthdate) errors.push('تاريخ التخرج قبل تاريخ الميلاد.');
    if (record.nationalId && !/^\d{14}$/.test(record.nationalId)) errors.push('الرقم القومي يجب أن يكون 14 رقمًا.');
    if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) errors.push('صيغة البريد الإلكتروني غير صحيحة.');
    if (!record.completedBookNames.length) warnings.push('لم يُحدد أي كتاب مكتمل في السجل التاريخي.');
    Object.entries(record.bookGrades || {}).forEach(([book, rows]) => {
      rows.forEach(row => {
        if (row.grade === null || row.grade === undefined) errors.push(`درجة مادة في ${book} غير مسجلة.`);
        else if (Number(row.grade) < 0 || Number(row.grade) > 100) errors.push(`درجة ${row.subject} في ${book} يجب أن تكون من 0 إلى 100.`);
      });
      const names = rows.map(row => clean(row.subject));
      if (new Set(names).size !== names.length) errors.push(`اسم مادة مكرر داخل ${book}.`);
    });

    if (record.code && seen.code && seen.code.has(record.code)) errors.push(`الكود ${record.code} مكرر داخل الملف.`);
    if (record.email && seen.email && seen.email.has(record.email)) errors.push('البريد الإلكتروني مكرر داخل الملف.');
    if (record.nationalId && seen.nationalId && seen.nationalId.has(record.nationalId)) errors.push('الرقم القومي مكرر داخل الملف.');

    /* التطابق مع دارس أو خريج موجود: يُعرض السجل ويقرر المسؤول تحديثه أو تجاهله */
    const byCode = record.code ? existingGraduates.find(g => normalizeCode(g.code || g.id) === record.code)
      || existingStudents.find(s => normalizeCode(s.id) === record.code || normalizeCode(s.code) === record.code) : null;
    const byNational = record.nationalId ? existingGraduates.find(g => clean(g.nationalId) === record.nationalId)
      || existingStudents.find(s => clean(s.nationalId) === record.nationalId) : null;
    const byEmail = record.email ? existingGraduates.find(g => clean(g.email).toLowerCase() === record.email)
      || existingStudents.find(s => clean(s.email).toLowerCase() === record.email) : null;
    const match = byCode || byNational || byEmail || null;
    if (match) {
      warnings.push(`موجود بالفعل: ${match.name || match.id} (${match.status || match.type || 'دارس'}) — يمكن تحديثه أو تجاهله.`);
    }
    return { errors, warnings, match: match ? { id: match.id, name: match.name, status: match.status || '' } : null };
  }

  /* فحص كل صفوف الملف قبل كتابة أي شيء */
  function validateRows(rows, context = {}) {
    const seen = { code: new Set(), email: new Set(), nationalId: new Set() };
    const results = [];
    (rows || []).forEach((record, index) => {
      const outcome = validateRecord(record, { ...context, seen });
      if (record.code) seen.code.add(record.code);
      if (record.email) seen.email.add(record.email);
      if (record.nationalId) seen.nationalId.add(record.nationalId);
      results.push({
        row: index + 1,
        record,
        errors: outcome.errors,
        warnings: outcome.warnings,
        match: outcome.match,
        action: outcome.errors.length ? 'error' : (outcome.match ? 'update' : 'create')
      });
    });
    return {
      rows: results,
      errorCount: results.filter(row => row.errors.length).length,
      updateCount: results.filter(row => row.action === 'update').length,
      createCount: results.filter(row => row.action === 'create').length,
      canImport: results.length > 0 && results.every(row => row.errors.length === 0)
    };
  }

  function audit(actor, action, details = {}) {
    const entry = {
      action,
      entityType: 'graduate',
      actorUid: actor?.data?.uid || '',
      actorName: actor?.data?.name || '',
      actorRole: actor?.data?.role || actor?.role || '',
      at: new Date().toISOString(),
      ...details
    };
    try {
      if (typeof AppData !== 'undefined') AppData.sensitiveAuditLogs = [entry, ...(AppData.sensitiveAuditLogs || [])];
    } catch (_) {}
    try {
      if (typeof DB !== 'undefined' && DB && typeof DB.addLog === 'function') {
        Promise.resolve(DB.addLog({ action, target: details.id || '', entityType: 'graduate', reason: details.reason || '', details })).catch(() => {});
      }
    } catch (_) {}
    return entry;
  }

  /* كتابة النتيجة: create أو update أو ignore، مع سجل التدقيق. لا يُمسّ أي سجل أكاديمي معتمد. */
  function applyRows(rows, mode = 'create_only', actor = null) {
    const results = Array.isArray(rows) ? rows : [];
    if (!results.length) throw new Error('لا توجد صفوف للاستيراد.');
    if (results.some(row => row.errors && row.errors.length)) {
      throw new Error('الملف يحتوي أخطاء: لا يُكتب أي صف قبل تصحيحها.');
    }
    const list = graduatesList();
    const applied = { created: 0, updated: 0, ignored: 0 };
    results.forEach(row => {
      const record = row.record;
      const match = row.match;
      if (match && mode === 'ignore_matches') { applied.ignored += 1; return; }
      if (match && mode === 'update_matches') {
        const index = list.findIndex(g => String(g.id) === String(match.id));
        if (index >= 0) {
          const previous = { ...list[index] };
          list[index] = { ...previous, ...record, id: previous.id, createdAt: previous.createdAt || record.createdAt, updatedAt: new Date().toISOString(), updatedByName: actor?.data?.name || '' };
          applied.updated += 1;
          return;
        }
        /* التطابق مع دارس حالته متخرج: لا ننشئ ملفًا ثانيًا، نسجّل الخريج على سجله */
        const student = studentsList().find(s => String(s.id) === String(match.id));
        if (student) {
          Object.assign(student, {
            originalBatchYear: record.originalBatchYear,
            graduationBatch: record.graduationBatch,
            graduationYear: record.graduationBatch,
            graduationDate: record.graduationDate,
            graduationName: record.graduationName,
            graduationStatus: record.graduationStatus,
            completedBooks: record.completedBooks,
            historicalRecord: true,
            status: 'متخرج'
          });
          applied.updated += 1;
          return;
        }
      }
      if (match) { applied.ignored += 1; return; }
      list.push(record);
      applied.created += 1;
    });
    if (typeof AppData !== 'undefined') AppData.graduates = list;
    audit(actor, 'استيراد/تسجيل خريجين', { reason: mode, ...applied, rows: results.length });
    return applied;
  }

  /* ---------- الواجهة ---------- */
  /* الأدوار التي تسجّل خريجًا تاريخيًا: الأب الكاهن، أمين الخدمة، الأمين المساعد، المطوّر،
     وأي دور إداري يملك صلاحية تعديل الدارسين. الخادم والدارس لا يسجّلان. */
  const GRADUATE_ROLES = ['dev', 'developer', 'admin', 'priest', 'service_manager', 'assistant_service_manager'];
  function roleOf(user) {
    return String(user?.role || user?.data?.role || user?.data?.dutyKey || '');
  }
  /* حساب موقوف أو غير فعّال لا يكتب، حتى لو كان دوره إداريًا. */
  function isSuspendedAccount(user) {
    const data = user?.data || {};
    const status = String(data.accountStatus || user?.accountStatus || '');
    if (data.active === false || user?.active === false) return true;
    return ['suspended', 'disabled', 'inactive'].includes(status);
  }
  function canManageGraduates(user) {
    if (!user || user.type === 'student') return false;
    if (isSuspendedAccount(user)) return false;
    const data = user.data || {};
    const role = roleOf(user);
    if (GRADUATE_ROLES.includes(role)) return true;
    if (typeof Helpers !== 'undefined') {
      if (Helpers.isDeveloper(user) || Helpers.isFatherPriest(data) || Helpers.isServiceManager(data)) return true;
      if (typeof Helpers.isAssistantManager === 'function' && Helpers.isAssistantManager(data)) return true;
      if (typeof Helpers.canEditStudents === 'function' && Helpers.canEditStudents(data)) return true;
    }
    return false;
  }

  /* تسجيل خريج جديد ليس من صلاحيات أدمن المنصة (قرار P1)؛ تعديل الخريج التشغيلي يبقى بيده. */
  function canRegisterGraduates(user) {
    return roleOf(user) !== 'admin' && canManageGraduates(user);
  }

  function bookCheckboxes(selected = []) {
    return BOOKS.map((book, index) => `
      <label class="flex gap-1" style="align-items:center;margin:4px 0">
        <input type="checkbox" id="grdBook${index}" ${selected.includes(book) ? 'checked' : ''}>
        <span>${Helpers.escapeHtml(book)}</span>
        <small style="color:#666">${Helpers.escapeHtml(BOOK_STATE.complete)}</small>
      </label>`).join('');
  }

  function openForm() {
    if (typeof showModal !== 'function') return;
    if (!canRegisterGraduates(State.currentUser)) { if (typeof showToast === 'function') showToast('غير مصرح لك بتسجيل الخريجين', 'error'); return; }
    const batches = typeof Helpers !== 'undefined' && typeof Helpers.getBatchYears === 'function' ? Helpers.getBatchYears() : [];
    const datalist = batches.length ? `<datalist id="grdBatches">${batches.map(year => `<option value="${Helpers.escapeHtml(year)}"></option>`).join('')}</datalist>` : '';
    showModal(`
      <h3 class="modal-title">🎓 إضافة خريج تاريخي</h3>
      <div class="info-msg">سجل تاريخي لخريج أنهى الدراسة قبل النظام: لا يُنشأ له حساب دخول، ولا تُخترع له درجات. تحديد الكتاب يعني «مكتمل تاريخيًا — دون تفاصيل درجات».</div>
      <h4 style="margin:10px 0 6px">١) البيانات الشخصية</h4>
      <div class="form-grid">
        <div class="form-group"><label>الاسم الكامل *</label><input id="grdName" type="text"></div>
        <div class="form-group"><label>النوع</label><select id="grdGender"><option value="">—</option><option value="ذكر">ذكر</option><option value="أنثى">أنثى</option></select></div>
        <div class="form-group"><label>تاريخ الميلاد</label><input id="grdBirth" type="date" max="${todayIso()}"></div>
        <div class="form-group"><label>البريد الإلكتروني</label><input id="grdEmail" type="email"></div>
        <div class="form-group"><label>هاتف 1</label><input id="grdPhone1" type="text"></div>
        <div class="form-group"><label>هاتف 2</label><input id="grdPhone2" type="text"></div>
        <div class="form-group"><label>الرقم القومي</label><input id="grdNationalId" type="text" maxlength="14"></div>
        <div class="form-group"><label>أب الاعتراف</label><input id="grdConfessionFather" type="text"></div>
        <div class="form-group"><label>المدرسة / الوظيفة</label><input id="grdSchool" type="text"></div>
        <div class="form-group"><label>الدرجة الشماسية</label><input id="grdDeaconRank" type="text"></div>
      </div>
      <div class="form-group mt-1"><label>العنوان</label><input id="grdAddress" type="text"></div>
      <h4 style="margin:10px 0 6px">٢) الالتحاق والتخرج</h4>
      <div class="form-grid">
        <div class="form-group"><label>دفعة الالتحاق الأصلية *</label><input id="grdOriginalBatch" type="text" list="grdBatches" placeholder="مثال: 2018"></div>
        <div class="form-group"><label>تاريخ الالتحاق</label><input id="grdEnrollmentDate" type="date" max="${todayIso()}"></div>
        <div class="form-group"><label>دفعة التخرج *</label><input id="grdGraduationBatch" type="text" list="grdBatches" placeholder="مثال: 2022"></div>
        <div class="form-group"><label>تاريخ التخرج</label><input id="grdGraduationDate" type="date" max="${todayIso()}"></div>
        <div class="form-group"><label>بيان / اسم دفعة التخرج</label><input id="grdGraduationName" type="text" placeholder="خريج دفعة 2022"></div>
        <div class="form-group"><label>حالة التخرج</label><select id="grdGraduationStatus">${graduationStatuses().map(status => `<option value="${Helpers.escapeHtml(status)}">${Helpers.escapeHtml(status)}</option>`).join('')}</select></div>
      </div>
      ${datalist}
      <h4 style="margin:10px 0 6px">٣) الكتب التي أتمها</h4>
      <div class="card" style="padding:10px">${bookCheckboxes()}</div>
      <div class="card" style="padding:10px;margin-top:8px">${BOOKS.map((book, index) => bookGradeEditor(null, index, book)).join('')}</div>
      <div class="form-group mt-1"><label>ملاحظات</label><textarea id="grdNotes" rows="2"></textarea></div>
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" onclick="Graduates.saveFromForm()">حفظ الخريج</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `, 'wide');
  }

  function readForm() {
    const value = id => document.getElementById(id)?.value || '';
    const checked = index => Boolean(document.getElementById(`grdBook${index}`)?.checked);
    return {
      name: value('grdName'), gender: value('grdGender'), birthdate: value('grdBirth'),
      email: value('grdEmail'), phone1: value('grdPhone1'), phone2: value('grdPhone2'),
      nationalId: value('grdNationalId'), address: value('grdAddress'), school: value('grdSchool'),
      confessionFather: value('grdConfessionFather'), deaconRank: value('grdDeaconRank'),
      originalBatchYear: value('grdOriginalBatch'), graduationBatch: value('grdGraduationBatch'),
      graduationDate: value('grdGraduationDate'), enrollmentDate: value('grdEnrollmentDate'), graduationName: value('grdGraduationName'),
      graduationStatus: value('grdGraduationStatus'), notes: value('grdNotes'),
      completedBooks: BOOKS.filter((book, index) => checked(index)),
      bookGrades: readBookGrades(),
      source: 'form'
    };
  }

  function saveFromForm() {
    const actor = State.currentUser;
    if (!canRegisterGraduates(actor)) { if (typeof showToast === 'function') showToast('غير مصرح لك بتسجيل الخريجين', 'error'); return; }
    const record = buildRecord(readForm(), actor);
    const check = validateRecord(record, {});
    if (check.errors.length) { if (typeof showToast === 'function') showToast(check.errors[0], 'error'); return; }
    if (check.match) {
      if (typeof showConfirmDuplicate === 'function') { /* لا يوجد مساعد تأكيد موحد */ }
      const decision = typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(`${check.warnings[0]}\n\nموافق = تحديث السجل الموجود، إلغاء = إيقاف الحفظ.`)
        : false;
      if (!decision) return;
      applyRows([{ record, errors: [], match: check.match, action: 'update' }], 'update_matches', actor);
    } else {
      applyRows([{ record, errors: [], match: null, action: 'create' }], 'create_only', actor);
    }
    persist(State.currentUser)
      .then(() => {
        if (typeof closeModal === 'function') closeModal();
        if (typeof showToast === 'function') showToast('✅ تم تسجيل الخريج في السجل التاريخي');
        if (typeof renderApp === 'function') renderApp();
      })
      .catch(err => { if (typeof showToast === 'function') showToast(err.message, 'error'); });
  }

  /* كتابة سجلات الخريجين في مجموعتهم، وتسمية الفشل بدوره بدل رسالة عامة. */
  async function persist(actor) {
    const records = graduatesList();
    if (typeof DB === 'undefined' || !DB || typeof DB.saveGraduate !== 'function') return { saved: 0 };
    let saved = 0;
    for (const record of records) {
      try {
        await DB.saveGraduate(record);
        saved += 1;
      } catch (err) {
        const role = roleOf(actor) || 'غير محدد';
        const error = new Error(Helpers.firestoreWriteError(err, {
          collection: 'graduates',
          role,
          fallback: `تعذر حفظ سجل الخريج: ${err?.message || 'خطأ غير معروف'}`
        }));
        error.code = err?.code;
        error.savedBeforeFailure = saved;
        throw error;
      }
    }
    return { saved };
  }

  /* ---------- الاستيراد من Excel ---------- */
  function downloadTemplate() {
    if (typeof XLSX === 'undefined') {
      if (typeof LazyLibs !== 'undefined') {
        LazyLibs.run('xlsx', () => downloadTemplate(),
          () => { if (typeof showToast === 'function') showToast('تعذر تحميل مكتبة Excel — تحقق من الاتصال', 'error'); });
      } else if (typeof showToast === 'function') showToast('تعذر تحميل مكتبة Excel', 'error');
      return;
    }
    const example = ['اسم تجريبي للتوضيح', 'ذكر', '1998-05-14', 'example@test.invalid', '01000000000', '', '', 'القاهرة', 'طالب', 'أبونا', 'أغنسطس', '2016', '2020', '2020-06-30', 'خريج دفعة 2020', 'مؤكد', 'نعم', 'نعم', 'لا', 'لا', 'صف توضيحي يُحذف قبل الاستخدام'];
    const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_COLUMNS, example]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'الخريجون');
    XLSX.writeFile(book, 'khodam-graduates-template.xlsx');
    audit(State.currentUser, 'تنزيل قالب استيراد الخريجين', { columns: TEMPLATE_COLUMNS.length });
  }

  function openImportDialog() {
    if (typeof showModal !== 'function') return;
    showModal(`
      <h3 class="modal-title">📥 استيراد الخريجين من Excel</h3>
      <div class="info-msg">١) نزّل قالب الخريجين. ٢) املأ البيانات الشخصية ودفعة الالتحاق ودفعة التخرج والكتب المكتملة. ٣) ارفع الملف. ٤) راجع المعاينة والأخطاء. ٥) أكّد الإضافة. لا يُكتب أي صف قبل خلو الملف من الأخطاء.</div>
      <div class="flex gap-1" style="margin:10px 0">
        <button class="btn btn-outline" onclick="Graduates.downloadTemplate()">⬇️ تنزيل قالب الخريجين</button>
        <label class="btn btn-primary" style="cursor:pointer">📂 اختيار الملف<input id="grdImportFile" type="file" accept=".xlsx,.xls,.csv" style="display:none" onchange="Graduates.handleFile(this)"></label>
      </div>
      <div id="grdPreview"></div>
    `, 'wide');
  }

  function mapSheetRows(sheetRows) {
    const header = (sheetRows[0] || []).map(cell => clean(cell));
    const indexOf = name => header.indexOf(name);
    const rows = [];
    for (let i = 1; i < sheetRows.length; i += 1) {
      const raw = sheetRows[i] || [];
      const get = name => { const at = indexOf(name); return at >= 0 ? raw[at] : ''; };
      const name = clean(get('الاسم'));
      if (!name && !clean(get('دفعة التخرج'))) continue;
      rows.push({
        name,
        gender: clean(get('النوع')),
        birthdate: parseDate(get('تاريخ الميلاد')),
        email: clean(get('البريد الإلكتروني')).toLowerCase(),
        phone1: clean(get('هاتف 1')),
        phone2: clean(get('هاتف 2')),
        nationalId: clean(get('الرقم القومي')).replace(/\s+/g, ''),
        address: clean(get('العنوان')),
        school: clean(get('المدرسة / الوظيفة')),
        confessionFather: clean(get('أب الاعتراف')),
        deaconRank: clean(get('الدرجة الشماسية')),
        originalBatchYear: clean(get('دفعة الالتحاق')),
        enrollmentDate: parseDate(get('تاريخ الالتحاق')),
        graduationBatch: clean(get('دفعة التخرج')),
        graduationDate: parseDate(get('تاريخ التخرج')),
        graduationName: clean(get('بيان التخرج')),
        graduationStatus: clean(get('حالة التخرج')),
        notes: clean(get('ملاحظات')),
        completedBooks: BOOKS.filter(book => /^(نعم|yes|true|1|✓)$/i.test(clean(get(book)))),
        source: 'excel'
      });
    }
    return rows;
  }

  function handleFile(input) {
    const file = input?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        /* الملف مقروء بالفعل؛ نحتاج المكتبة فقط لقراءته */
        if (typeof XLSX === 'undefined' && typeof LazyLibs !== 'undefined') await LazyLibs.load('xlsx');
        if (typeof XLSX === 'undefined') throw new Error('تعذر تحميل مكتبة Excel — تحقق من الاتصال');
        const workbook = XLSX.read(new Uint8Array(reader.result), { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const sheetRows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
        const records = mapSheetRows(sheetRows).map(fields => buildRecord(fields, State.currentUser));
        pending = validateRows(records, {});
        renderPreview();
      } catch (err) {
        if (typeof showToast === 'function') showToast(err.message || 'تعذر قراءة الملف', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function renderPreview() {
    const target = typeof document !== 'undefined' ? document.getElementById('grdPreview') : null;
    if (!target || !pending) return;
    const rows = pending.rows.map(row => {
      const status = row.errors.length ? `<span class="badge badge-danger">خطأ</span>` : (row.match ? '<span class="badge badge-warning">موجود</span>' : '<span class="badge badge-success">جديد</span>');
      const notes = [...row.errors, ...row.warnings].map(text => Helpers.escapeHtml(text)).join(' • ') || '—';
      return `<tr><td>${row.row}</td><td>${Helpers.escapeHtml(row.record.name || '—')}</td><td>${Helpers.escapeHtml(row.record.originalBatchYear || '—')}</td><td>${Helpers.escapeHtml(row.record.graduationBatch || '—')}</td><td>${row.record.completedBookNames.length}</td><td>${status}</td><td><small>${notes}</small></td></tr>`;
    }).join('');
    target.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${pending.rows.length}</div><div class="lbl">صفوف في الملف</div></div>
        <div class="stat-card"><div class="num">${pending.createCount}</div><div class="lbl">جديد</div></div>
        <div class="stat-card"><div class="num">${pending.updateCount}</div><div class="lbl">موجود بالفعل</div></div>
        <div class="stat-card"><div class="num" style="color:${pending.errorCount ? '#c62828' : '#2e7d32'}">${pending.errorCount}</div><div class="lbl">صفوف بها أخطاء</div></div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>الاسم</th><th>دفعة الالتحاق</th><th>دفعة التخرج</th><th>كتب</th><th>الحالة</th><th>ملاحظات الفحص</th></tr></thead><tbody>${rows || '<tr><td colspan="7">لا توجد صفوف</td></tr>'}</tbody></table></div>
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" ${pending.canImport ? '' : 'disabled'} onclick="Graduates.confirmImport('create_only')">تأكيد إضافة الجديد فقط</button>
        <button class="btn btn-outline" ${pending.canImport && pending.updateCount ? '' : 'disabled'} onclick="Graduates.confirmImport('update_matches')">تحديث السجلات المطابقة</button>
        <button class="btn btn-outline" ${pending.canImport && pending.updateCount ? '' : 'disabled'} onclick="Graduates.confirmImport('ignore_matches')">تجاهل المطابقات وإضافة الباقي</button>
      </div>
      <div class="info-msg">${pending.canImport ? 'الملف سليم: لن يُكتب أي صف إلا بعد الضغط على أحد الأزرار.' : 'لن يُكتب أي صف: صحّح الصفوف التي بها أخطاء ثم ارفع الملف مرة أخرى.'}</div>
    `;
  }

  /* فحص صفوف جاهزة وعرض المعاينة: يستخدمه رفع الملف، ويُستدعى عند إعادة الفحص. */
  function previewRows(records, context = {}) {
    pending = validateRows(records, context);
    renderPreview();
    return pending;
  }

  function confirmImport(mode) {
    if (!pending) return;
    try {
      const applied = applyRows(pending.rows, mode, State.currentUser);
      persist(State.currentUser)
        .then(() => {
          if (typeof showToast === 'function') showToast(`✅ تم: ${applied.created} جديد، ${applied.updated} تحديث، ${applied.ignored} متجاهل`);
          pending = null;
          if (typeof closeModal === 'function') closeModal();
          if (typeof renderApp === 'function') renderApp();
        })
        .catch(err => { if (typeof showToast === 'function') showToast(err.message, 'error'); });
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  }



  /* ---------- درجات مواد الكتب (اختيارية) ---------- */
  /* أسماء المواد تُقرأ من منهج النظام (المواد ولها كتب) حتى لا يكتبها بيده. */
  function subjectCatalog() {
    let list = [];
    try {
      if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.termPolicies === 'function') {
        const policies = SystemConfig.termPolicies();
        if (policies && Array.isArray(policies.subjects) && policies.subjects.length) list = policies.subjects;
      }
    } catch (_) {}
    if (!list.length && typeof AppData !== 'undefined' && Array.isArray(AppData.subjects)) list = AppData.subjects;
    return list.filter(item => item && (item.value || item.label) && item.countInTotal !== false);
  }

  function subjectNamesForBook(book) {
    return subjectCatalog()
      .filter(item => !Array.isArray(item.books) || !item.books.length || item.books.includes(book))
      .map(item => String(item.label || item.value || '').trim())
      .filter(Boolean);
  }

  /* الشكل المحفوظ: { 'الكتاب الأول': [{ subject, grade }] } — والدرجة من 100. */
  function normalizeBookGrades(input) {
    const out = {};
    const source = input && typeof input === 'object' ? input : {};
    BOOKS.forEach(book => {
      const rows = Array.isArray(source[book]) ? source[book] : [];
      const cleaned = rows.map(row => {
        const subject = clean(row && (row.subject || row.label || row.name));
        const raw = row ? row.grade : '';
        const grade = raw === '' || raw === null || raw === undefined ? null : Number(raw);
        /* المدى يُفحص في التحقق ليُرفض برسالة واضحة، لا يُبتلع بصمت */
        return { subject, grade: Number.isFinite(grade) ? grade : null };
      }).filter(row => row.subject || row.grade !== null);
      if (cleaned.length) out[book] = cleaned;
    });
    return out;
  }

  function bookTotals(rows) {
    const list = Array.isArray(rows) ? rows.filter(row => row && Number.isFinite(Number(row.grade))) : [];
    const count = list.length;
    const total = list.reduce((sum, row) => sum + Number(row.grade), 0);
    const max = count * 100;
    const percent = count ? Math.round((total / max) * 1000) / 10 : null;
    return { count, total, max, percent };
  }

  function bookGradesOf(record, book) {
    const map = record && record.bookGrades && typeof record.bookGrades === 'object' ? record.bookGrades : {};
    const rows = Array.isArray(map[book]) ? map[book] : [];
    return rows.filter(row => row && (row.subject || Number.isFinite(Number(row.grade))));
  }

  /* جدول مواد كتاب في العرض والطباعة، أو سطر الحالة كما هو حين لا مواد. */
  function renderBookGrades(record, book, mode = 'view') {
    const rows = bookGradesOf(record, book);
    const done = completedBookNames(record).includes(book);
    if (!rows.length) {
      return done
        ? `<span class="badge badge-success">${Helpers.escapeHtml(BOOK_STATE.complete)}</span>`
        : '<span class="badge">غير مسجل في السجل التاريخي</span>';
    }
    const totals = bookTotals(rows);
    const body = rows.map(row => `<tr><td>${Helpers.escapeHtml(row.subject || '—')}</td><td>${Number.isFinite(Number(row.grade)) ? Number(row.grade) : '—'} / 100</td></tr>`).join('');
    if (mode === 'print') {
      return `<table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr><th style="text-align:right;padding:5px 8px;background:#eef2f7">المادة</th><th style="text-align:right;padding:5px 8px;background:#eef2f7">الدرجة</th></tr></thead>
        <tbody>${body}</tbody>
        <tfoot><tr><th style="text-align:right;padding:5px 8px;background:#f7f9fc">المجموع</th><th style="text-align:right;padding:5px 8px;background:#f7f9fc">${totals.total} / ${totals.max} — ${totals.percent}%</th></tr></tfoot>
      </table>`;
    }
    return `<table><thead><tr><th>المادة</th><th>الدرجة</th></tr></thead><tbody>${body}</tbody>
      <tfoot><tr><th>المجموع</th><th>${totals.total} / ${totals.max} — التقدير العام ${totals.percent}%</th></tr></tfoot></table>`;
  }

  /* صفوف الإدخال داخل النموذج: تُفتح عند الحاجة فقط حتى لا يطول النموذج على من لا يملك درجات. */
  function bookGradeEditor(record, bookIndex, book) {
    const rows = record ? bookGradesOf(record, book) : [];
    const prefilled = rows.length ? rows : subjectNamesForBook(book).map(name => ({ subject: name, grade: null }));
    const totals = bookTotals(rows);
    return `<details class="book-grades" ${rows.length ? 'open' : ''}>
      <summary>درجات مواد ${Helpers.escapeHtml(book)} (اختياري)</summary>
      <div class="info-msg" style="margin:6px 0">أسماء المواد من منهج النظام. الدرجة من 100، والمجموع والتقدير العام يُحسبان تلقائيًا. اتركها فارغة إن لم تكن هناك درجات موثقة.</div>
      <table id="grdBookTable${bookIndex}"><tbody>
        ${prefilled.map(row => `<tr>
          <td><input class="grdSubjectName" type="text" value="${Helpers.escapeHtml(row.subject || '')}" placeholder="اسم المادة"></td>
          <td><input class="grdSubjectGrade" type="number" min="0" max="100" value="${Number.isFinite(Number(row.grade)) && row.grade !== null ? Number(row.grade) : ''}" placeholder="من 100" oninput="Graduates.recalcBook(${bookIndex})"></td>
          <td>${UI.iconAction({ name: 'reject', label: 'حذف الكتاب', tone: 'danger', onClick: `this.closest('tr').remove();Graduates.recalcBook(${bookIndex})` })}</td>
        </tr>`).join('')}
      </tbody></table>
      <div class="flex gap-1 mt-1">
        <button type="button" class="btn btn-outline btn-sm" onclick="Graduates.addSubjectRow(${bookIndex})">+ إضافة مادة</button>
        <span id="grdBookTotal${bookIndex}" style="align-self:center;font-size:13px">${rows.length ? `المجموع: ${totals.total} / ${totals.max} — ${totals.percent}%` : 'لا درجات مسجلة'}</span>
      </div>
    </details>`;
  }

  function addSubjectRow(bookIndex) {
    if (typeof document === 'undefined') return;
    const table = document.getElementById(`grdBookTable${bookIndex}`);
    if (!table) return;
    const body = table.querySelector('tbody') || table;
    const row = document.createElement('tr');
    row.innerHTML = `<td><input class="grdSubjectName" type="text" placeholder="اسم المادة"></td>
      <td><input class="grdSubjectGrade" type="number" min="0" max="100" placeholder="من 100" oninput="Graduates.recalcBook(${bookIndex})"></td>
      <td>${UI.iconAction({ name: 'reject', label: 'حذف الكتاب', tone: 'danger', onClick: `this.closest('tr').remove();Graduates.recalcBook(${bookIndex})` })}</td>`;
    body.appendChild(row);
  }

  function recalcBook(bookIndex) {
    if (typeof document === 'undefined') return null;
    const table = document.getElementById(`grdBookTable${bookIndex}`);
    const target = document.getElementById(`grdBookTotal${bookIndex}`);
    if (!table || !target) return null;
    const rows = Array.from(table.querySelectorAll('tbody tr')).map(row => ({
      subject: row.querySelector('.grdSubjectName')?.value || '',
      grade: row.querySelector('.grdSubjectGrade')?.value ?? ''
    })).filter(row => row.subject || row.grade !== '');
    const totals = bookTotals(rows.map(row => ({ ...row, grade: row.grade === '' ? null : Number(row.grade) })));
    target.textContent = totals.count ? `المجموع: ${totals.total} / ${totals.max} — ${totals.percent}%` : 'لا درجات مسجلة';
    return totals;
  }

  /* قراءة الجداول من النموذج بعد التعديل */
  function readBookGrades() {
    if (typeof document === 'undefined') return {};
    const out = {};
    BOOKS.forEach((book, index) => {
      const table = document.getElementById(`grdBookTable${index}`);
      if (!table) return;
      const rows = Array.from(table.querySelectorAll('tbody tr')).map(row => ({
        subject: row.querySelector('.grdSubjectName')?.value || '',
        grade: row.querySelector('.grdSubjectGrade')?.value ?? ''
      })).filter(row => clean(row.subject) && row.grade !== '');
      if (rows.length) out[book] = rows.map(row => ({ subject: clean(row.subject), grade: Number(row.grade) }));
    });
    return normalizeBookGrades(out);
  }


  /* ---------- التخرج باعتماد الأب الكاهن، لا بمربع اختيار ---------- */
  /* دورة الدارس: أربعة كتب بالترتيب، والكتاب يُعدّ ناجحًا إذا اعتُمدت نتيجة ترمه
     ونجحت كل مواده فيه. لا يُخترع نجاح من لا نتيجة له. */
  function cycleBooks(student) {
    if (typeof Helpers === 'undefined' || typeof Helpers.cycleBooksForStudent !== 'function') return [];
    return Helpers.cycleBooksForStudent(student || {});
  }

  function approvedTermForBook(student, book) {
    const terms = Array.isArray(student?.academicTerms) ? student.academicTerms : [];
    return terms.find(record => record && record.resultStatus === 'approved' && String(record.studyBook || '') === String(book)) || null;
  }

  function priorBooks(record) {
    if (typeof Helpers === 'undefined' || typeof Helpers.priorApprovedBooks !== 'function') return [];
    return Helpers.priorApprovedBooks(record);
  }

  /* سطر الملف الأكاديمي للكتب المعتمدة سابقاً: «الكتاب الأول والثاني — معتمد سابقاً، دون تفاصيل» */
  function priorLine(record) {
    if (typeof Helpers === 'undefined' || typeof Helpers.priorBooksLine !== 'function') return '';
    return Helpers.priorBooksLine(record);
  }

  /* التفاصيل التي تصل لاحقًا تُضاف إلى نفس السجل، والحالة تبقى «معتمدة سابقاً»، ولا يُنشأ ترم. */
  function attachPriorDetails(studentId, book, details, actor) {
    const target = studentsList().concat(graduatesList()).find(item => String(item.id) === String(studentId));
    if (!target) throw new Error('السجل غير موجود.');
    if (!Array.isArray(target.priorApprovedBooks)) target.priorApprovedBooks = [];
    const row = target.priorApprovedBooks.find(item => String(item.book) === String(book));
    if (!row) throw new Error('هذا الكتاب ليس مسجلًا كمعتمد سابقاً.');
    row.details = details || null;
    row.detailsAddedAt = new Date().toISOString();
    row.detailsAddedBy = actor?.data?.name || '';
    row.state = row.state || PRIOR_STATE;
    audit(actor, 'إضافة تفاصيل كتاب معتمد سابقاً', { id: studentId, reason: String(book), details: details ? 'مضافة' : 'محذوفة' });
    return row;
  }

  /* قائمة واحدة من مصادر: كتب نجحت بنتيجة معتمدة داخل النظام (تُعلَّم تلقائيًا ولا تُعدَّل بيد)،
     وكتب أتمها الدارس قبل النظام أو في منتصف الدورة فيعلّمها الخادم بيده. */
  function manualBooks(student) {
    const list = Array.isArray(student?.manualCompletedBooks) ? student.manualCompletedBooks
      : (Array.isArray(student?.completedBooks) ? student.completedBooks : []);
    return list.map(book => (typeof book === 'string' ? book : book && book.book)).filter(Boolean);
  }

  function bookResult(student, book) {
    const record = approvedTermForBook(student, book);
    if (!record) {
      const prior = priorBooks(student).find(row => String(row.book) === String(book));
      if (prior) {
        return { book, passed: true, state: 'prior', source: 'prior', prior, reason: prior.details ? 'معتمدة سابقاً — بتفاصيل مضافة' : 'معتمدة سابقاً — دون تفاصيل' };
      }
      const manual = manualBooks(student).includes(book);
      return manual
        ? { book, passed: true, state: 'manual', source: 'manual', reason: 'أتمّه الدارس قبل النظام أو في منتصف الدورة — تعليم يدوي' }
        : { book, passed: false, state: 'no_result', source: 'none', reason: 'لا توجد نتيجة معتمدة لهذا الكتاب بعد' };
    }
    const subjects = record?.sections?.exams?.subjects || record?.subjects || [];
    const failed = subjects.filter(row => row && (row.status === 'failed' || row.carried === true));
    const missing = subjects.filter(row => row && (row.status === 'missing' || row.examEntered === false));
    if (!subjects.length) return { book, passed: false, state: 'no_subjects', source: 'results', reason: 'النتيجة المعتمدة بلا مواد', record };
    if (missing.length) return { book, passed: false, state: 'missing', source: 'results', reason: `${missing.length} مادة بلا درجة`, record };
    if (failed.length) return { book, passed: false, state: 'failed', source: 'results', reason: `${failed.length} مادة محمولة أو راسبة`, record };
    return { book, passed: true, state: 'passed', source: 'results', reason: 'نجح في كل المواد', record };
  }

  function graduationProgress(student) {
    const books = cycleBooks(student).map(book => bookResult(student, book));
    const passed = books.filter(row => row.passed).length;
    const graduate = isGraduate(student);
    const pending = (typeof AppData !== 'undefined' ? (AppData.graduationRequests || []) : [])
      .find(row => String(row.studentId) === String(student?.id) && row.status === 'pending') || null;
    return {
      cycle: typeof Helpers !== 'undefined' && Helpers.bookCycleOf ? Helpers.bookCycleOf(student) : 'A',
      books,
      passed,
      required: books.length,
      complete: books.length > 0 && passed === books.length,
      graduate,
      pending,
      eligible: books.length > 0 && passed === books.length && !graduate
    };
  }

  /* رفع طلب التخرج للأب الكاهن: يفعله من يملك صلاحية الطلبات، والاعتماد للكاهن وحده. */
  function raiseGraduationRequest(student, actor) {
    /* الأب الكاهن لا يرفع طلبًا لنفسه: طلب لا يستطيع اعتماده (القاعدة تمنع اعتماد
       مقدمه) يبقى في الطابور إلى الأبد. طريقه زر «اعتماد التخرج» مباشرة. */
    if (canApproveGraduation(actor)) {
      throw new Error('اعتماد التخرج من زر «اعتماد التخرج» مباشرة: الأب الكاهن لا يرفع طلبًا لنفسه.');
    }
    const progress = graduationProgress(student);
    if (!progress.eligible) {
      throw new Error(progress.complete ? 'الدارس متخرج بالفعل.' : `لم تُستكمل الكتب الأربعة: ${progress.passed} من ${progress.required}.`);
    }
    if (progress.pending) throw new Error('يوجد طلب تخرج مرفوع لهذا الدارس بانتظار اعتماد الأب الكاهن.');
    const request = {
      id: `grad_${student.id}_${Date.now()}`,
      studentId: student.id,
      studentName: student.name || '',
      cycle: progress.cycle,
      books: progress.books.map(row => ({ book: row.book, passed: row.passed, state: row.state, reason: row.reason })),
      requestedByUid: actor?.data?.uid || '',
      requestedByName: actor?.data?.name || '',
      requestedAt: new Date().toISOString(),
      status: 'pending'
    };
    /* يظهر فوراً في الشاشة، ويُحفظ في القاعدة: الطلب في الذاكرة وحدها كان يضيع بإعادة التحميل.
       ولو فشل الحفظ يُسحب من الشاشة ويُقال للمستخدم، فلا يبقى طلب وهمي. */
    if (typeof AppData !== 'undefined') {
      AppData.graduationRequests = [request, ...(AppData.graduationRequests || []).filter(row => String(row.id) !== String(request.id))];
    }
    const write = (typeof DB !== 'undefined' && typeof DB.saveGraduationRequest === 'function')
      ? Promise.resolve(DB.saveGraduationRequest(request))
      : Promise.reject(new Error('حفظ طلب التخرج غير متاح في هذا الإصدار.'));
    const tracked = write.catch(error => {
      if (typeof AppData !== 'undefined') {
        AppData.graduationRequests = (AppData.graduationRequests || []).filter(row => String(row.id) !== String(request.id));
      }
      if (typeof showToast === 'function') showToast(error?.message || 'لم يُحفظ طلب التخرج، أعد المحاولة', 'error');
      throw error;
    });
    tracked.catch(() => {});
    audit(actor, 'رفع طلب تخرج', { id: student.id, reason: `اكتملت كتب الدورة ${progress.cycle}`, books: progress.passed });
    /* يُسجَّل في مركز الاعتمادات أيضًا حتى يظهر للأب الكاهن في مكانه المعتاد */
    try {
      if (typeof ApprovalCenter !== 'undefined' && typeof ApprovalCenter.submitRequest === 'function') {
        const approvalRequest = ApprovalCenter.submitRequest(actor, {
          operationType: 'graduation',
          operationLabel: 'اعتماد تخرج',
          targetRef: { collection: 'students', id: student.id },
          payloadSnapshot: { studentId: student.id, cycle: progress.cycle, books: request.books }
        });
        if (approvalRequest && typeof ApprovalCenter.whenSaved === 'function') {
          ApprovalCenter.whenSaved(approvalRequest.id).then(result => {
            if (typeof showToast !== 'function' || result.state === 'saved') return;
            showToast(ApprovalCenter.sendOutcomeMessage(result).text, 'warning');
          }).catch(error => {
            if (typeof showToast === 'function') showToast(error.message || 'لم يُرسل طلب التخرج إلى مركز الاعتمادات', 'error');
          });
        }
      }
    } catch (error) {
      if (typeof showToast === 'function') showToast(error.message || 'لم يُرسل طلب التخرج إلى مركز الاعتمادات', 'error');
    }
    request.write = tracked;
    return request;
  }

  /* اعتماد التخرج: الأب الكاهن وحده. يضبط الحالة، ويكتب سجل الخريج، ويحفظ تاريخه كما هو. */
  function canApproveGraduation(actor) {
    const data = actor?.data || {};
    if (!actor || actor.type === 'student') return false;
    if (typeof Helpers === 'undefined') return false;
    return Boolean(Helpers.isFatherPriest(data));
  }

  function approveGraduation(studentId, actor, reason = '') {
    if (!canApproveGraduation(actor)) throw new Error('اعتماد التخرج للأب الكاهن وحده.');
    const student = studentsList().find(item => String(item.id) === String(studentId));
    if (!student) throw new Error('الدارس غير موجود.');
    const progress = graduationProgress(student);
    if (!progress.complete) throw new Error(`لا يمكن اعتماد التخرج: ${progress.passed} من ${progress.required} كتب مكتملة.`);
    const nowIso = new Date().toISOString();
    /* الحالة قبل الاعتماد تُقرأ أولًا: بعد الكتابة لا يعرف السجل من أين جاء */
    const beforeState = {
      status: student.status || '',
      isGraduate: student.isGraduate === true,
      completedBooks: Array.isArray(student.completedBooks) ? student.completedBooks.length : 0
    };
    const passedBooks = progress.books.filter(row => row.passed).map(row => row.book);
    const manualPassed = progress.books.filter(row => row.passed && row.source === 'manual').map(row => row.book);
    /* الحالة والسجل: النتيجة المعتمدة تبقى كما هي، ويُضاف إليها اعتماد التخرج */
    student.status = 'متخرج';
    student.isGraduate = true;
    student.graduationApprovedAt = nowIso;
    student.graduationApprovedBy = actor?.data?.name || '';
    student.graduationCycle = progress.cycle;
    student.completedBooks = passedBooks;
    student.completedBookNames = passedBooks.slice();
    student.manualCompletedBooks = manualPassed;
    student.graduationBatch = student.graduationBatch || String(student.originalBatchYear || student.batchYear || '');
    /* سجل الخريج: نفس الهوية، والتاريخ الأكاديمي يبقى داخل السجل */
    const existing = graduatesList().find(item => String(item.id) === String(student.id));
    const record = buildRecord({
      code: student.id,
      name: student.name, gender: student.gender, birthdate: student.birthdate,
      email: student.email, phone1: student.phone1 || student.phone, phone2: student.phone2,
      nationalId: student.nationalId, address: student.address, school: student.school,
      confessionFather: student.confessionFather, deaconRank: student.deaconRank,
      originalBatchYear: student.originalBatchYear || student.batchYear || student.classGroup,
      enrollmentDate: student.joinDate || student.enrollmentDate,
      graduationBatch: student.graduationBatch,
      graduationDate: student.graduationDate || nowIso.slice(0, 10),
      graduationName: student.graduationName || `خريج دفعة ${student.graduationBatch || ''}`.trim(),
      graduationStatus: 'مؤكد',
      completedBooks: passedBooks,
      bookGrades: student.bookGrades || {},
      notes: student.notes,
      source: 'approval'
    }, actor);
    /* من اعتمد ومتى يُحفظ في سجل الخريج نفسه: ملف الخريج أول ما يُنكر */
    record.graduationApprovedBy = student.graduationApprovedBy || actor?.data?.name || '';
    record.graduationApprovedById = actor?.data?.uid || '';
    record.graduationApprovedAt = nowIso;
    record.graduationBooksAtApproval = passedBooks.slice();
    const merged = existing
      ? { ...existing, ...record, id: student.id, createdAt: existing.createdAt || record.createdAt, academicTerms: student.academicTerms || [] }
      : { ...record, id: student.id, academicTerms: student.academicTerms || [] };
    /* كتب السنة الأولى المعتمدة سابقاً تبقى في سجل الخريج كما هي */
    merged.priorApprovedBooks = Array.isArray(student.priorApprovedBooks) ? student.priorApprovedBooks : [];
    merged.entryYear = student.entryYear || '';
    const index = graduatesList().findIndex(item => String(item.id) === String(student.id));
    if (index >= 0) AppData.graduates[index] = merged;
    else AppData.graduates = [merged, ...graduatesList()];
    /* الطلب يُغلق */
    const requests = typeof AppData !== 'undefined' ? (AppData.graduationRequests || []) : [];
    requests.forEach(row => {
      if (String(row.studentId) === String(student.id) && row.status === 'pending') {
        row.status = 'approved';
        row.decidedAt = nowIso;
        row.decidedByName = actor?.data?.name || '';
        row.decisionReason = String(reason || '');
      }
    });
    if (typeof AppData !== 'undefined') AppData.graduationRequests = requests;
    const changed = requests.filter(row => String(row.studentId) === String(student.id) && row.status !== 'pending');
    changed.forEach(row => {
      if (typeof DB !== 'undefined' && typeof DB.saveGraduationRequest === 'function') {
        Promise.resolve(DB.saveGraduationRequest(row)).catch(() => {});
      }
    });
    audit(actor, 'اعتماد تخرج', { id: student.id, reason: reason || 'اكتملت كتب الدورة', books: passedBooks.length });
    persist(actor).catch(() => {});
    /* أثر الاعتماد أولًا، وسجل التغيير بعده: لا سجل لاعتماد لم يُحفظ.
       الشكل نفسه الذي يكتبه اعتماد النوتة وإعدادات الترم — مجال واحد، خطوة لكل
       حقل تحرّك، وقبله وبعده. */
    const studentUpdate = (() => {
      try {
        if (typeof DB !== 'undefined' && DB && typeof DB.updateStudent === 'function') {
          return Promise.resolve(DB.updateStudent(student.id, {
            status: 'متخرج', isGraduate: true, completedBooks: passedBooks,
            graduationApprovedAt: nowIso, graduationApprovedBy: student.graduationApprovedBy,
            graduationCycle: progress.cycle
          }));
        }
      } catch (_) {}
      return Promise.resolve(null);
    })();
    studentUpdate
      .then(() => {
        if (typeof ChangeRecord === 'undefined' || typeof ChangeRecord.write !== 'function') return null;
        return ChangeRecord.write({
          area: 'graduation',
          path: 'direct',
          target: {
            collection: 'students',
            docId: String(student.id),
            label: `${student.name || ''} — دفعة ${student.graduationBatch || ''}`.trim()
          },
          reason: String(reason || '').trim(),
          steps: [
            { field: 'status', before: beforeState.status, after: 'متخرج' },
            { field: 'isGraduate', before: beforeState.isGraduate, after: true },
            { field: 'completedBooks', before: beforeState.completedBooks, after: passedBooks.length }
          ]
        }, actor);
      })
      .catch(() => {});
    return { student, record: merged };
  }

  /* قسم طلبات التخرج في شاشة الخريجين */
  function renderGraduationRequests(user) {
    const list = typeof AppData !== 'undefined' ? (AppData.graduationRequests || []) : [];
    const students = studentsList().filter(item => item && !isGraduate(item));
    const ready = students.map(item => ({ student: item, progress: graduationProgress(item) })).filter(row => row.progress.complete);
    const isPriest = canApproveGraduation(user);
    const rows = list.filter(row => row.status === 'pending').map(row => `
      <tr>
        <td>${Helpers.escapeHtml(row.studentName || row.studentId)}</td>
        <td>${Helpers.escapeHtml(Helpers.cycleName(row.cycle))}</td>
        <td>${row.books.filter(book => book.passed).length} / ${row.books.length}</td>
        <td><small>${Helpers.escapeHtml(row.requestedByName || '')} • ${Helpers.escapeHtml(String(row.requestedAt || '').slice(0, 10))}</small></td>
        <td>${isPriest
          ? `<button class="btn btn-gold btn-sm" onclick="Graduates.approveFromScreen('${Helpers.escapeHtml(row.studentId)}')">✅ اعتماد التخرج</button>`
          : '<small>بانتظار اعتماد الأب الكاهن</small>'}</td>
      </tr>`).join('');
    const readyRows = ready.filter(row => !list.some(request => String(request.studentId) === String(row.student.id) && request.status === 'pending')).map(row => `
      <tr>
        <td>${Helpers.escapeHtml(row.student.name)}</td>
        <td>${Helpers.escapeHtml(Helpers.cycleName(row.progress.cycle))}</td>
        <td>${row.progress.passed} / ${row.progress.required}</td>
        <td>${isPriest
          ? UI.iconAction({ name: 'approve', label: 'اعتماد التخرج', tone: 'ok', onClick: `Graduates.approveFromScreen('${Helpers.escapeHtml(row.student.id)}')` })
          : UI.iconAction({ name: 'add', label: 'رفع طلب تخرج', onClick: `Graduates.raiseFromScreen('${Helpers.escapeHtml(row.student.id)}')` })}</td>
      </tr>`).join('');
    if (!rows && !readyRows) {
      return `<div class="card"><div class="card-title">🎓 طلبات التخرج</div><div class="gold-line"></div><div class="info-msg">لا يوجد دارس أكمل كتب دورته الأربعة بعد. التخرج يُعتمد من نتائج الكتب المعتمدة، لا من مربع اختيار.</div></div>`;
    }
    return `<div class="card">
      <div class="card-title">🎓 طلبات التخرج</div><div class="gold-line"></div>
      <div class="info-msg">التخرج يقرره النظام من نتائج الكتب الأربعة المعتمدة، ويعتمده الأب الكاهن وحده. حتى الاعتماد يبقى الدارس في الدارسين الحاليين.</div>
      ${rows ? `<div class="table-wrap"><table><thead><tr><th>الدارس</th><th>الدورة</th><th>الكتب</th><th>الطلب</th><th>إجراء</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
      ${readyRows ? `<h4 style="margin:10px 0 6px">أكملوا كتب دورتهم ولم يُرفع لهم طلب</h4><div class="table-wrap"><table><thead><tr><th>الدارس</th><th>الدورة</th><th>الكتب</th><th>إجراء</th></tr></thead><tbody>${readyRows}</tbody></table></div>` : ''}
    </div>`;
  }

  function raiseFromScreen(studentId) {
    try {
      const student = studentsList().find(item => String(item.id) === String(studentId));
      raiseGraduationRequest(student, State.currentUser);
      if (typeof showToast === 'function') showToast('✅ رُفع طلب التخرج لاعتماد الأب الكاهن');
      if (typeof renderApp === 'function') renderApp();
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  }

  function approveFromScreen(studentId) {
    try {
      const reason = typeof window !== 'undefined' && typeof window.prompt === 'function' ? (window.prompt('سبب الاعتماد (يُسجَّل في سجل التدقيق)') || '') : '';
      approveGraduation(studentId, State.currentUser, reason);
      if (typeof showToast === 'function') showToast('🎓 تم اعتماد التخرج ونقل الدارس إلى الخريجين');
      if (typeof renderApp === 'function') renderApp();
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  }

  /* ---------- ملف الخريج: عرض وتعديل وطباعة ببيانات الخريج ---------- */
  /* خريج: سجل تاريخي، أو حالة خريج/متخرج، أو معلَّم كخريج. */
  function isGraduate(record) {
    if (!record) return false;
    return record.historicalRecord === true || record.isGraduate === true || ['خريج', 'متخرج'].includes(String(record.status || ''));
  }

  function findGraduate(id) {
    const inGraduates = graduatesList().find(item => String(item.id) === String(id));
    if (inGraduates) return inGraduates;
    const inStudents = studentsList().find(item => String(item.id) === String(id));
    return inStudents || null;
  }

  function completedBookNames(record) {
    if (Array.isArray(record.completedBooks) && record.completedBooks.length && typeof record.completedBooks[0] === 'object') {
      return record.completedBooks.filter(row => row && row.state === 'complete').map(row => row.book);
    }
    if (Array.isArray(record.completedBookNames)) return record.completedBookNames.slice();
    if (Array.isArray(record.completedBooks)) return record.completedBooks.slice();
    return [];
  }

  function carriedBooks(record) {
    const list = Array.isArray(record.carriedBooks) ? record.carriedBooks
      : (Array.isArray(record.carriedSubjects) ? record.carriedSubjects : []);
    return list.map(item => (typeof item === 'string' ? item : (item.label || item.subject || ''))).filter(Boolean);
  }

  function renderProfile(id) {
    const record = findGraduate(id);
    if (!record) return '';
    const priorRow = priorBooks(record);
    const books = BOOKS.map(book => {
      const prior = priorRow.find(row => String(row.book) === String(book));
      const cell = prior ? Helpers.escapeHtml(prior.details ? `${PRIOR_STATE} — بتفاصيل مضافة` : PRIOR_STATE) : renderBookGrades(record, book);
      return `<tr><td>${Helpers.escapeHtml(book)}</td><td>${cell}</td></tr>`;
    }).join('');
    const carried = carriedBooks(record);
    const row = (label, value) => `<tr><th style="width:210px">${label}</th><td>${value === undefined || value === null || value === '' ? '—' : value}</td></tr>`;
    return `
      <h3 class="modal-title">🎓 ملف الخريج — ${Helpers.escapeHtml(record.name || '—')}</h3>
      <div class="info-msg">${record.historicalRecord ? 'سجل تاريخي: أُدخل بعد انتهاء الدراسة، وبلا حساب دخول.' : 'خريج مسجل في النظام.'} الكود: <code>${Helpers.escapeHtml(record.id || '—')}</code> • الحالة: ${Helpers.escapeHtml(record.status || '—')}</div>
      <h4 style="margin:10px 0 6px">البيانات الشخصية</h4>
      <div class="card"><table>
        ${row('الاسم', Helpers.escapeHtml(record.name || ''))}
        ${row('النوع', Helpers.escapeHtml(record.gender || ''))}
        ${row('تاريخ الميلاد', Helpers.escapeHtml(record.birthdate || ''))}
        ${row('البريد الإلكتروني', Helpers.escapeHtml(record.email || ''))}
        ${row('هاتف 1', Helpers.escapeHtml(record.phone1 || record.phone || ''))}
        ${row('هاتف 2', Helpers.escapeHtml(record.phone2 || ''))}
        ${row('الرقم القومي', Helpers.escapeHtml(record.nationalId || ''))}
        ${row('العنوان', Helpers.escapeHtml(record.address || ''))}
        ${row('المدرسة / الوظيفة', Helpers.escapeHtml(record.school || ''))}
        ${row('أب الاعتراف', Helpers.escapeHtml(record.confessionFather || ''))}
        ${row('الدرجة الشماسية', Helpers.escapeHtml(record.deaconRank || ''))}
      </table></div>
      <h4 style="margin:10px 0 6px">الالتحاق والتخرج</h4>
      <div class="card"><table>
        ${row('دفعة الالتحاق الأصلية', Helpers.escapeHtml(record.originalBatchYear || record.batchYear || record.classGroup || ''))}
        ${row('تاريخ الالتحاق', Helpers.escapeHtml(record.enrollmentDate || record.joinDate || ''))}
        ${row('دفعة التخرج', Helpers.escapeHtml(record.graduationBatch || record.graduationYear || ''))}
        ${row('تاريخ التخرج', Helpers.escapeHtml(record.graduationDate || ''))}
        ${row('بيان التخرج', Helpers.escapeHtml(record.graduationName || ''))}
        ${row('حالة التخرج', Helpers.escapeHtml(record.graduationStatus || ''))}
        ${row('اعتمد التخرج', Helpers.escapeHtml(record.graduationApprovedBy || record.approvedByName || ''))}
        ${row('تاريخ الاعتماد', Helpers.escapeHtml(record.graduationApprovedAt ? (typeof DateFmt !== 'undefined' ? (DateFmt.arabic(record.graduationApprovedAt) || record.graduationApprovedAt) : record.graduationApprovedAt) : ''))}
        ${row('الكتب المكتملة عند الاعتماد', Helpers.escapeHtml((Array.isArray(record.graduationBooksAtApproval) ? record.graduationBooksAtApproval : (record.completedBookNames || [])).join(' • ')))}
        ${row('نوع السجل', record.historicalRecord ? 'سجل تاريخي (historicalRecord)' : 'سجل نظام')}
        ${row('حساب الدخول', record.accountCreated === false || record.uid ? (record.uid ? 'مرتبط بحساب' : 'لم يُنشأ حساب') : 'لم يُنشأ حساب')}
      </table></div>
      <h4 style="margin:10px 0 6px">الكتب الدراسية</h4>
      ${priorLine(record) ? `<div class="info-msg">${Helpers.escapeHtml(priorLine(record))}</div>` : ''}
      <div class="card"><table><thead><tr><th>الكتاب</th><th>الحالة / درجات المواد</th></tr></thead><tbody>${books}</tbody></table></div>
      ${carried.length ? `<h4 style="margin:10px 0 6px">كتب محمولة</h4><div class="card"><div>${carried.map(book => Helpers.escapeHtml(book)).join(' • ')}</div></div>` : ''}
      ${record.notes ? `<h4 style="margin:10px 0 6px">ملاحظات</h4><div class="card">${Helpers.escapeHtml(record.notes)}</div></div>` : ''}
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" onclick="Graduates.openEditForm('${Helpers.escapeHtml(record.id)}')">✏️ تعديل بيانات الخريج</button>
        <button class="btn btn-outline" onclick="Graduates.printFile('${Helpers.escapeHtml(record.id)}')">🖨️ طباعة ملف الخريج</button>
        <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
      </div>`;
  }

  function openProfile(id) {
    const record = findGraduate(id);
    if (!record || !isGraduate(record)) return false;
    if (typeof showModal === 'function') showModal(renderProfile(id), 'wide');
    return true;
  }

  function openEditForm(id) {
    const record = findGraduate(id);
    if (!record) return;
    if (!canManageGraduates(State.currentUser)) {
      if (typeof showToast === 'function') showToast('ليس لديك صلاحية تعديل بيانات الخريج', 'error');
      return;
    }
    const books = completedBookNames(record);
    const field = (label, inputId, type, value, extra = '') => `<div class="form-group"><label>${label}</label><input id="${inputId}" type="${type}" value="${Helpers.escapeHtml(String(value || ''))}" ${extra}></div>`;
    if (typeof showModal !== 'function') return;
    showModal(`
      <h3 class="modal-title">✏️ تعديل بيانات الخريج — ${Helpers.escapeHtml(record.name || '')}</h3>
      <div class="info-msg">هذا نموذج الخريج: دفعة الالتحاق ودفعة التخرج وتاريخ التخرج والكتب، لا حقول الدارس الأكاديمية. الكود <code>${Helpers.escapeHtml(record.id)}</code> لا يتغير.</div>
      <h4 style="margin:10px 0 6px">البيانات الشخصية</h4>
      <div class="form-grid">
        ${field('الاسم الكامل *', 'grdEditName', 'text', record.name)}
        <div class="form-group"><label>النوع</label><select id="grdEditGender"><option value="">—</option>${['ذكر', 'أنثى'].map(value => `<option value="${value}" ${record.gender === value ? 'selected' : ''}>${value}</option>`).join('')}</select></div>
        ${field('تاريخ الميلاد', 'grdEditBirth', 'date', record.birthdate, `max="${todayIso()}"`)}
        ${field('البريد الإلكتروني', 'grdEditEmail', 'email', record.email)}
        ${field('هاتف 1', 'grdEditPhone1', 'text', record.phone1 || record.phone)}
        ${field('هاتف 2', 'grdEditPhone2', 'text', record.phone2)}
        ${field('الرقم القومي', 'grdEditNationalId', 'text', record.nationalId, 'maxlength="14"')}
        ${field('أب الاعتراف', 'grdEditConfessionFather', 'text', record.confessionFather)}
        ${field('المدرسة / الوظيفة', 'grdEditSchool', 'text', record.school)}
        ${field('الدرجة الشماسية', 'grdEditDeaconRank', 'text', record.deaconRank)}
      </div>
      <div class="form-group mt-1"><label>العنوان</label><input id="grdEditAddress" type="text" value="${Helpers.escapeHtml(record.address || '')}"></div>
      <h4 style="margin:10px 0 6px">الالتحاق والتخرج</h4>
      <div class="form-grid">
        ${field('دفعة الالتحاق الأصلية *', 'grdEditOriginalBatch', 'text', record.originalBatchYear || record.batchYear || record.classGroup)}
        ${field('تاريخ الالتحاق', 'grdEditEnrollmentDate', 'date', record.enrollmentDate || record.joinDate, `max="${todayIso()}"`)}
        ${field('دفعة التخرج *', 'grdEditGraduationBatch', 'text', record.graduationBatch || record.graduationYear)}
        ${field('تاريخ التخرج', 'grdEditGraduationDate', 'date', record.graduationDate, `max="${todayIso()}"`)}
        ${field('بيان / اسم دفعة التخرج', 'grdEditGraduationName', 'text', record.graduationName)}
        <div class="form-group"><label>حالة التخرج</label><select id="grdEditGraduationStatus">${graduationStatuses(record.graduationStatus).map(status => `<option value="${Helpers.escapeHtml(status)}" ${record.graduationStatus === status ? 'selected' : ''}>${Helpers.escapeHtml(status)}</option>`).join('')}</select></div>
      </div>
      <h4 style="margin:10px 0 6px">الكتب التي أتمها</h4>
      <div class="card" style="padding:10px">${BOOKS.map((book, index) => `
        <label class="flex gap-1" style="align-items:center;margin:4px 0">
          <input type="checkbox" id="grdEditBook${index}" ${books.includes(book) ? 'checked' : ''}>
          <span>${Helpers.escapeHtml(book)}</span>
        </label>`).join('')}</div>
      <div class="card" style="padding:10px;margin-top:8px">${BOOKS.map((book, index) => bookGradeEditor(record, index, book)).join('')}</div>
      <div class="form-group mt-1"><label>ملاحظات</label><textarea id="grdEditNotes" rows="2">${Helpers.escapeHtml(record.notes || '')}</textarea></div>
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" onclick="Graduates.saveEdit('${Helpers.escapeHtml(record.id)}')">حفظ التعديلات</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `, 'wide');
  }

  function saveEdit(id) {
    const record = findGraduate(id);
    if (!record) return;
    const value = inputId => document.getElementById(inputId)?.value || '';
    const checked = index => Boolean(document.getElementById(`grdEditBook${index}`)?.checked);
    const updates = buildRecord({
      code: record.id,
      name: value('grdEditName'), gender: value('grdEditGender'), birthdate: value('grdEditBirth'),
      email: value('grdEditEmail'), phone1: value('grdEditPhone1'), phone2: value('grdEditPhone2'),
      nationalId: value('grdEditNationalId'), address: value('grdEditAddress'), school: value('grdEditSchool'),
      confessionFather: value('grdEditConfessionFather'), deaconRank: value('grdEditDeaconRank'),
      originalBatchYear: value('grdEditOriginalBatch'), enrollmentDate: value('grdEditEnrollmentDate'),
      graduationBatch: value('grdEditGraduationBatch'), graduationDate: value('grdEditGraduationDate'),
      graduationName: value('grdEditGraduationName'), graduationStatus: value('grdEditGraduationStatus'),
      notes: value('grdEditNotes'),
      completedBooks: BOOKS.filter((book, index) => checked(index)),
      bookGrades: readBookGrades(),
      source: record.source || 'form'
    }, State.currentUser);
    const check = validateRecord({ ...updates, id: record.id }, { graduates: graduatesList().filter(item => String(item.id) !== String(record.id)), students: studentsList() });
    if (check.errors.length) {
      if (typeof showToast === 'function') showToast(check.errors[0], 'error');
      return;
    }
    const index = graduatesList().findIndex(item => String(item.id) === String(record.id));
    const merged = { ...record, ...updates, id: record.id, createdAt: record.createdAt || updates.createdAt, updatedAt: new Date().toISOString(), updatedByName: State.currentUser?.data?.name || '' };
    if (index >= 0) AppData.graduates[index] = merged;
    else AppData.graduates = [merged, ...graduatesList()];
    /* دارس حالته خريج: يُحدَّث سجله في مجموعته أيضًا حتى لا يختلف الملف عن القائمة */
    const studentIndex = studentsList().findIndex(item => String(item.id) === String(record.id));
    if (studentIndex >= 0) {
      Object.assign(AppData.students[studentIndex], {
        name: merged.name, gender: merged.gender, birthdate: merged.birthdate, email: merged.email,
        phone1: merged.phone1, phone2: merged.phone2, nationalId: merged.nationalId, address: merged.address,
        originalBatchYear: merged.originalBatchYear, enrollmentDate: merged.enrollmentDate,
        graduationBatch: merged.graduationBatch, graduationYear: merged.graduationBatch,
        graduationDate: merged.graduationDate, graduationName: merged.graduationName,
        graduationStatus: merged.graduationStatus, completedBooks: merged.completedBooks,
        completedBookNames: merged.completedBookNames
      });
    }
    audit(State.currentUser, 'تعديل بيانات خريج', { id: record.id, reason: 'تعديل من نموذج الخريج' });
    persist(State.currentUser)
      .then(() => {
        if (typeof closeModal === 'function') closeModal();
        if (typeof showToast === 'function') showToast('✅ تم حفظ بيانات الخريج');
        if (typeof renderApp === 'function') renderApp();
      })
      .catch(err => { if (typeof showToast === 'function') showToast(err.message, 'error'); });
  }

  /* طباعة ملف الخريج: بيان تخرج ببياناته، لا سجل الدارس الأكاديمي. */
  function buildPrintHtml(record) {
    const center = (typeof AppData !== 'undefined' && AppData.settings?.centerName) || 'إعداد الخدام';
    const slogan = (typeof AppData !== 'undefined' && AppData.settings?.slogan) || '';
    const priorRow = priorBooks(record);
    const books = BOOKS.map(book => {
      const hasGrades = bookGradesOf(record, book).length > 0;
      const prior = priorRow.find(row => String(row.book) === String(book));
      const cell = hasGrades ? renderBookGrades(record, book, 'print')
        : (prior ? Helpers.escapeHtml(prior.details ? `${PRIOR_STATE} — بتفاصيل مضافة` : PRIOR_STATE)
          : (completedBookNames(record).includes(book) ? Helpers.escapeHtml(BOOK_STATE.complete) : '—'));
      return `<tr><td style="padding:6px 10px;border-bottom:1px solid #ddd;vertical-align:top">${Helpers.escapeHtml(book)}</td><td style="padding:6px 10px;border-bottom:1px solid #ddd">${cell}</td></tr>`;
    }).join('');
    const carried = carriedBooks(record);
    const row = (label, value) => `<tr><th style="text-align:right;padding:6px 10px;width:200px;background:#f5f7fa;border-bottom:1px solid #ddd">${label}</th><td style="padding:6px 10px;border-bottom:1px solid #ddd">${value || '—'}</td></tr>`;
    return `<div class="print-area">
      <div class="print-header"><h1>☩ ${Helpers.escapeHtml(center)} ☩</h1><p>${Helpers.escapeHtml(slogan)}</p></div>
      <h2 style="text-align:center;margin:14px 0">بيان تخرج</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        ${row('الاسم', Helpers.escapeHtml(record.name || ''))}
        ${row('الكود', Helpers.escapeHtml(record.id || ''))}
        ${row('النوع', Helpers.escapeHtml(record.gender || ''))}
        ${row('تاريخ الميلاد', Helpers.escapeHtml(record.birthdate || ''))}
        ${row('دفعة الالتحاق الأصلية', Helpers.escapeHtml(record.originalBatchYear || record.batchYear || record.classGroup || ''))}
        ${row('تاريخ الالتحاق', Helpers.escapeHtml(record.enrollmentDate || record.joinDate || ''))}
        ${row('دفعة التخرج', Helpers.escapeHtml(record.graduationBatch || record.graduationYear || ''))}
        ${row('تاريخ التخرج', Helpers.escapeHtml(record.graduationDate || ''))}
        ${row('بيان التخرج', Helpers.escapeHtml(record.graduationName || ''))}
        ${row('حالة التخرج', Helpers.escapeHtml(record.graduationStatus || ''))}
        ${row('اعتمد التخرج', Helpers.escapeHtml(record.graduationApprovedBy || record.approvedByName || ''))}
        ${row('تاريخ الاعتماد', Helpers.escapeHtml(record.graduationApprovedAt ? (typeof DateFmt !== 'undefined' ? (DateFmt.arabic(record.graduationApprovedAt) || record.graduationApprovedAt) : record.graduationApprovedAt) : ''))}
        ${row('الكتب المكتملة عند الاعتماد', Helpers.escapeHtml((Array.isArray(record.graduationBooksAtApproval) ? record.graduationBooksAtApproval : (record.completedBookNames || [])).join(' • ')))}
        ${row('أب الاعتراف', Helpers.escapeHtml(record.confessionFather || ''))}
        ${row('الدرجة الشماسية', Helpers.escapeHtml(record.deaconRank || ''))}
      </table>
      <h3 style="margin:14px 0 6px;font-size:14px">الكتب الدراسية</h3>
      ${priorLine(record) ? `<div style="font-size:13px;margin-bottom:6px">${Helpers.escapeHtml(priorLine(record))}</div>` : ''}
      <table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr><th style="text-align:right;padding:6px 10px;background:#0f2c4c;color:#fff">الكتاب</th><th style="text-align:right;padding:6px 10px;background:#0f2c4c;color:#fff">الحالة</th></tr></thead><tbody>${books}</tbody></table>
      ${carried.length ? `<h3 style="margin:14px 0 6px;font-size:14px">كتب محمولة</h3><div style="font-size:13px">${carried.map(book => Helpers.escapeHtml(book)).join(' • ')}</div>` : ''}
      ${record.historicalRecord ? '<p style="margin-top:14px;font-size:12px;color:#555">سجل تاريخي: أُدخل بعد انتهاء الدراسة، ولا يحمل درجات أو نسبًا غير موثقة.</p>' : ''}
      <div style="margin-top:26px;display:flex;justify-content:space-between;font-size:12px">
        <div>التاريخ: ${new Date().toLocaleDateString('ar-EG')}</div>
        <div>التوقيع: ...............................</div>
      </div>
    </div>`;
  }

  function printFile(id) {
    const record = findGraduate(id);
    if (!record) return;
    const html = buildPrintHtml(record);
    if (typeof openPrintWindow === 'function') openPrintWindow(html, `ملف_الخريج_${record.name || record.id}`);
    return html;
  }

  return {
    BOOKS,
    BOOK_STATE,
    graduationStatuses,
    TEMPLATE_COLUMNS,
    buildRecord,
    validateRecord,
    validateRows,
    applyRows,
    parseDate,
    mapSheetRows,
    canManageGraduates,
    isSuspendedAccount,
    isGraduate,
    cycleBooks,
    manualBooks,
    priorBooks,
    priorLine,
    attachPriorDetails,
    bookResult,
    graduationProgress,
    raiseGraduationRequest,
    canApproveGraduation,
    approveGraduation,
    renderGraduationRequests,
    raiseFromScreen,
    approveFromScreen,
    findGraduate,
    completedBookNames,
    carriedBooks,
    subjectCatalog,
    subjectNamesForBook,
    normalizeBookGrades,
    bookTotals,
    bookGradesOf,
    renderBookGrades,
    bookGradeEditor,
    addSubjectRow,
    recalcBook,
    readBookGrades,
    renderProfile,
    openProfile,
    openEditForm,
    saveEdit,
    buildPrintHtml,
    printFile,
    roleOf,
    persist,
    openForm,
    saveFromForm,
    downloadTemplate,
    openImportDialog,
    handleFile,
    renderPreview,
    previewRows,
    confirmImport,
    getPending: () => pending
  };
})();
