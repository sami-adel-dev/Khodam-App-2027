/* ============================================================
   واجهة ترحيل الكتاب الحالي: معاينة، تنفيذ واحد، ورجوع عن الترحيل.
   القرار للأب الكاهن وحده، والمعاينة تسبق أي كتابة.
   ============================================================ */
const StudentBookMigrationUI = (() => {
  let currentPlan = null;

  function esc(value) { return typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value == null ? '' : value); }
  function toast(message, type = 'success') { if (typeof showToast === 'function') showToast(message, type); }
  function user() { return typeof State !== 'undefined' ? State.currentUser : null; }
  function isPriest() {
    try { return typeof Helpers !== 'undefined' && typeof Helpers.isFatherPriest === 'function' ? Helpers.isFatherPriest(user()) : false; }
    catch (_) { return false; }
  }
  function count(n, key) {
    try { return typeof ArCount !== 'undefined' ? ArCount.label(Number(n) || 0, key) : String(n); }
    catch (_) { return String(n); }
  }
  /* جملة واحدة تجمع الأعداد، فلا يُطبع رقم بجانب مفرد أو مثنى، ولا عبارة صفر بلا معنى */
  function summaryLine(summary) {
    const parts = [];
    /* النقطتان تحلّان اتفاق الفعل مع العدد: «يتبع الترم النشط: 3 دارسين» */
    if (summary.changing) parts.push(`كتابه يتغيّر إلى المحسوب: ${count(summary.changing, 'student')}`);
    if (summary.alreadyOnTerm) parts.push(`على الكتاب المحسوب: ${count(summary.alreadyOnTerm, 'student')}`);
    if (summary.exceptions) parts.push(`المستثنون: ${count(summary.exceptions, 'student')}`);
    if (summary.skipped) parts.push(`يُترك ولا يُكتب عليه: ${count(summary.skipped, 'student')}`);
    if (summary.termsAdded) parts.push(`تُضاف إلى السجل: ${count(summary.termsAdded, 'term')}`);
    if (summary.termsMarkedNotRun) parts.push(`تُعلَّم بأنها لم تُشغَّل: ${count(summary.termsMarkedNotRun, 'term')}`);
    return parts.length ? parts.join(' • ') : 'كل الدارسين على كتاب الترم النشط، ولا شيء يُرحَّل.';
  }
  function nextMigrationId() {
    return `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function versionFor(termId) {
    if (typeof TermSettings === 'undefined') return null;
    const version = TermSettings.currentVersion(termId);
    if (!version) return null;
    return { ...version, docId: TermSettings.versionDocId(termId, version.version) };
  }

  function buildPlan() {
    if (typeof StudentBookMigration === 'undefined') return null;
    return StudentBookMigration.buildPlan({
      students: AppData.students || [],
      catalog: typeof TermSettings !== 'undefined' ? TermSettings.catalog() : [],
      activeTermId: AppData.settings?.activeTermId || '',
      records: {
        attendance: AppData.attendance || [],
        evaluations: AppData.evaluations || [],
        exams: AppData.exams || [],
        notes: AppData.visitationNotes || []
      },
      versionFor,
      migrationId: nextMigrationId()
    });
  }

  /* ---------------- البطاقة داخل شاشة إعدادات الترم ---------------- */
  function renderCard() {
    if (!isPriest()) return '';
    const plan = buildPlan();
    if (!plan) return '';
    const summary = plan.summary;
    const ready = summary.changing > 0 || summary.termsAdded > 0 || summary.termsMarkedNotRun > 0;
    const line = summary.total
      ? `الترم النشط: <strong>${esc(summary.termBook || '—')} — ${esc(summary.termLabel || '')}</strong> • ${summaryLine(summary)}`
      : 'لا دارسين في الترحيل.';
    return `<div class="card mb-2">
      <div class="card-title">📚 الكتاب الحالي للدارس والترم النشط</div>
      <div class="gold-line"></div>
      <div class="info-msg">الكتاب الحالي محسوب من دورة الدارس: يبدأ من كتاب بدايته، ويتقدم بعدد ترماته الناجحة — فالراسب يعيد كتابه والباقي يتقدم. الدارس الذي لم تُسجَّل له بداية ولا موضع يُترك ولا يُكتب عليه شيء، ويُسمّى في المعاينة بسببه. ويبقى في السجل الأكاديمي كتاب كل ترم ونتيجته.</div>
      <div class="info-msg">${line}</div>
      <div class="table-actions">
        <button class="btn btn-gold btn-sm" ${ready ? '' : 'disabled'} onclick="StudentBookMigrationUI.openPreview()">🔍 معاينة الترحيل</button>
        <button class="btn btn-outline btn-sm" onclick="StudentBookMigrationUI.openHistory()">↩️ الرجوع عن ترحيل سابق</button>
      </div>
    </div>`;
  }

  /* ---------------- المعاينة: لا تكتب شيئًا ---------------- */
  function openPreview() {
    if (!isPriest()) { toast('الترحيل قرار الأب الكاهن', 'error'); return; }
    const plan = buildPlan();
    if (!plan) { toast('تعذّرت المعاينة', 'error'); return; }
    currentPlan = plan;
    const summary = plan.summary;
    const rows = plan.items.filter(item => item.changes || item.action === 'keep');
    const body = rows.length ? rows.map(item => `<tr>
        <td data-label="الدارس">${esc(item.name)} <small>${esc(item.studentId)}</small></td>
        <td data-label="الكتاب الحالي">${esc(item.currentBook || '—')}</td>
        <td data-label="بعد الترحيل">${item.action === 'set' ? esc(item.targetBook) : `<span class="text-muted">${esc(item.currentBook || '—')}</span>`}</td>
        <td data-label="الحالة">${item.action === 'keep'
          ? `<span class="badge badge-warning">يُستثنى: ${esc(item.reason)}</span>`
          : item.action === 'ok' ? '<span class="badge badge-success">على الكتاب نفسه</span>' : '<span class="badge badge-info">يتبع الترم النشط</span>'}</td>
        <td data-label="السجل">${item.addedTerms.length ? `<span class="badge badge-info">يُضاف ${count(item.addedTerms.length, 'term')}</span>` : ''}${item.markedTerms.length ? ` <span class="badge badge-warning">لم يُشغَّل: ${count(item.markedTerms.length, 'term')}</span>` : ''}${!item.addedTerms.length && !item.markedTerms.length ? '—' : ''}</td>
      </tr>`).join('') : '<tr><td colspan="5">لا يوجد ما يُرحَّل: كل دارس على كتاب الترم النشط.</td></tr>';
    showModal(`<div class="flex-between"><div class="card-title">🔍 معاينة ترحيل الكتاب الحالي</div>${UI.iconAction({ name: 'reject', label: 'إغلاق', onClick: `closeModal()` })}</div>
      <div class="gold-line"></div>
      <div class="info-msg">هذه معاينة فقط، ولم يُكتب شيء بعد. الترحيل إلى <strong>${esc(summary.termBook || '—')} — ${esc(summary.termLabel || '')}</strong>.</div>
      <div class="info-msg">${summaryLine(summary)}</div>
      <div class="table-wrap"><table class="table-responsive-cards"><thead><tr><th>الدارس</th><th>الكتاب الحالي</th><th>بعد الترحيل</th><th>الحالة</th><th>السجل</th></tr></thead><tbody>${body}</tbody></table></div>
      ${(summary.skippedItems || []).length ? `<div class="warn-msg">يُترك ولا يُكتب عليه: ${summary.skippedItems.map(row => `${esc(row.name)} (${esc(row.reason)})`).join(' • ')}</div>` : ''}
      <div class="warn-msg">المستثنون (معيدون، أو كتابهم مثبّت بقرار، أو حالتهم مؤجل/منقطع/مستمع) يظهرون هنا ولا يُمسّون. سجل كل ترم يحفظ كتابه ونتيجته، ولا يُحذف منه شيء. الترم الذي لم يُشغَّل فيه الدارس يُعلَّم «لم يُشغَّل» فلا يُطبع كترم فارغ.</div>
      <div class="table-actions mt-2">
        <button class="btn btn-gold" ${rows.length ? '' : 'disabled'} onclick="StudentBookMigrationUI.confirmRun()">تنفيذ الترحيل</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`, 'modal-lg');
  }

  function confirmRun() {
    if (!currentPlan) return;
    const summary = currentPlan.summary;
    showModal(`<div class="card-title">⚠️ تأكيد الترحيل</div><div class="gold-line"></div>
      <div class="warn-msg">سيُكتب الآن: الكتاب الحالي عند ${count(summary.changing, 'student')} يصير <strong>${esc(summary.termBook)}</strong>${summary.termsAdded ? `، وتُضاف إلى سجلاتهم ${count(summary.termsAdded, 'term')}` : ''}${summary.termsMarkedNotRun ? `، وتُعلَّم ${count(summary.termsMarkedNotRun, 'term')} بأنها لم تُشغَّل` : ''}. يُحفظ مستند تدقيق قبل الكتابة، ويمكن الرجوع عنه.</div>
      <div class="table-actions mt-2">
        <button class="btn btn-gold" onclick="StudentBookMigrationUI.run()">نعم، نفّذ الترحيل</button>
        <button class="btn btn-outline" onclick="StudentBookMigrationUI.openPreview()">رجوع إلى المعاينة</button>
      </div>`);
  }

  /* ---------------- التنفيذ: تحقق أولًا، ثم مستند تدقيق، ثم الكتابة ---------------- */
  async function run() {
    if (!isPriest() || !currentPlan) return;
    const plan = currentPlan;
    const catalog = typeof TermSettings !== 'undefined' ? TermSettings.catalog() : [];
    const entries = StudentBookMigration.undoEntries(plan);
    const actorUid = (typeof AuthManager !== 'undefined' && AuthManager.currentUid) || '';
    const auditId = plan.migrationId;
    const affected = plan.items.filter(row => row.changes);
    showModal(`<div class="card-title">⏳ جارٍ التحقق من البيانات</div><div class="gold-line"></div><div class="info-msg">يُقرأ سجل كل دارس معنيّ كما هو الآن قبل أن يُكتب أي شيء. لا تُغلق الصفحة.</div>`);

    /* ١) الحارس الأول: ما تغيّر بعد المعاينة يوقف الترحيل كله قبل أي كتابة */
    const liveById = new Map();
    for (const item of affected) {
      try {
        const snapshot = await getDoc(doc(db, COLLECTIONS.STUDENTS, item.studentId));
        liveById.set(item.studentId, snapshot.exists() ? snapshot.data() : null);
      } catch (_) { /* تبقى غير معروفة، ويوقفها الحارس */ }
    }
    const changed = StudentBookMigration.changedSincePreview(plan.items, liveById);
    if (changed.length) {
      currentPlan = null;
      showModal(`<div class="card-title">⚠️ لم يُنفَّذ الترحيل: البيانات تغيّرت</div><div class="gold-line"></div>
        <div class="warn-msg">تغيّر سجل ${count(changed.length, 'student')} بعد أن فتحت المعاينة، فلم يُكتب شيء على أي دارس. أغلق هذه النافذة وافتح المعاينة من جديد لترى الحالة الحالية.</div>
        <div class="table-wrap"><table><thead><tr><th>الدارس</th><th>السبب</th></tr></thead><tbody>${changed.map(row => `<tr><td>${esc(row.name)} <small>${esc(row.studentId)}</small></td><td>${esc(row.reason)}</td></tr>`).join('')}</tbody></table></div>
        <div class="table-actions mt-2"><button class="btn btn-gold" onclick="closeModal();renderApp()">إغلاق</button></div>`);
      return;
    }

    /* ٢) مستند التدقيق قبل الكتابة، وفيه ما يكفي للرجوع */
    try {
      await setDoc(doc(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS, `mig_${auditId}`), {
        type: 'bookMigration',
        state: 'planned',
        migrationId: auditId,
        termId: plan.summary.termId,
        termBook: plan.summary.termBook,
        termLabel: plan.summary.termLabel,
        summary: plan.summary,
        entries,
        actorUid,
        actorName: user()?.data?.name || '',
        timestamp: serverTimestamp()
      });
    } catch (error) {
      showModal(`<div class="card-title">⚠️ لم يبدأ الترحيل</div><div class="gold-line"></div>
        <div class="error-msg">تعذّر حفظ مستند التدقيق، ولم يُكتب أي دارس. أعد المحاولة بعد قليل.</div>
        <div class="table-actions mt-2"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`);
      return;
    }

    const done = [];
    const failed = [];
    const afterSignatures = {};
    for (const item of affected) {
      const student = liveById.get(item.studentId);
      if (!student) { failed.push({ studentId: item.studentId, reason: 'غير موجود' }); continue; }
      try {
        const academicTerms = StudentBookMigration.nextAcademicTerms(student, item, catalog, versionFor, auditId);
        const updates = { academicTerms };
        if (item.action === 'set') updates.studyBook = item.targetBook;
        if (typeof EnrollmentModel !== 'undefined' && typeof EnrollmentModel.enrollmentsFromTerms === 'function') {
          updates.enrollments = EnrollmentModel.enrollmentsFromTerms({ ...student, academicTerms, studyBook: updates.studyBook || student.studyBook });
        }
        await DB.updateStudent(item.studentId, updates);
        student.academicTerms = academicTerms;
        if (Array.isArray(updates.enrollments)) student.enrollments = updates.enrollments;
        if (item.action === 'set') student.studyBook = item.targetBook;
        /* بصمة ما كتبه الترحيل نفسه: الرجوع يقارن بها ولا يكتب فوق تعديل لاحق */
        afterSignatures[item.studentId] = StudentBookMigration.signature(student);
        done.push(item.studentId);
      } catch (error) {
        failed.push({ studentId: item.studentId, reason: String(error && error.message || error).slice(0, 120) });
      }
    }
    let outcomeSaved = true;
    try {
      await setDoc(doc(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS, `migres_${auditId}`), {
        type: 'bookMigrationOutcome',
        migrationId: auditId,
        done,
        failed,
        afterSignatures,
        actorUid,
        timestamp: serverTimestamp()
      });
    } catch (_) { outcomeSaved = false; }
    currentPlan = null;
    showModal(`<div class="card-title">${failed.length ? '⚠️ تم الترحيل مع ملاحظات' : '✅ تم الترحيل'}</div><div class="gold-line"></div>
      <div class="info-msg">تم ترحيل ${count(done.length, 'student')}${failed.length ? `، وتعذّر ${count(failed.length, 'student')}` : ''}. مستند التدقيق محفوظ برقم <code>${esc(auditId)}</code>، ويمكن الرجوع عنه من بطاقة الترحيل.</div>
      ${outcomeSaved ? '' : '<div class="warn-msg">تعذّر حفظ بصمة ما كُتب، فلا يستطيع الرجوع أن يتحقق من التعديلات اللاحقة. أبلغ مسؤول النظام قبل أي رجوع.</div>'}
      ${failed.length ? `<div class="table-wrap"><table><thead><tr><th>الدارس</th><th>السبب</th></tr></thead><tbody>${failed.map(row => `<tr><td>${esc(row.studentId)}</td><td>${esc(row.reason)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="table-actions mt-2"><button class="btn btn-gold" onclick="closeModal();renderApp()">تم</button></div>`);
  }

  /* ---------------- الرجوع عن ترحيل سابق ---------------- */
  async function openHistory() {
    if (!isPriest()) return;
    showModal(`<div class="card-title">↩️ الترحيلات السابقة</div><div class="gold-line"></div><div class="info-msg">جارٍ التحميل…</div>`);
    let docs = [];
    try {
      const snap = await getDocs(query(collection(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS), where('type', '==', 'bookMigration')));
      docs = snap.docs.map(row => row.data()).sort((a, b) => String(b.migrationId).localeCompare(String(a.migrationId)));
    } catch (error) {
      showModal(`<div class="card-title">↩️ الترحيلات السابقة</div><div class="gold-line"></div><div class="error-msg">تعذّر تحميل سجل الترحيلات.</div><div class="table-actions mt-2"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`);
      return;
    }
    const body = docs.length ? docs.map(docRow => `<tr>
        <td data-label="الرقم"><code>${esc(docRow.migrationId)}</code></td>
        <td data-label="الترم">${esc(docRow.termBook || '—')} — ${esc(docRow.termLabel || '')}</td>
        <td data-label="الدارسون">${(docRow.entries || []).length}</td>
        <td data-label="الإجراء"><button class="btn btn-outline btn-sm" onclick="StudentBookMigrationUI.undo('${esc(docRow.migrationId)}')">↩️ رجوع</button></td>
      </tr>`).join('') : '<tr><td colspan="4">لا يوجد ترحيل سابق.</td></tr>';
    showModal(`<div class="flex-between"><div class="card-title">↩️ الترحيلات السابقة</div>${UI.iconAction({ name: 'reject', label: 'إغلاق', onClick: `closeModal()` })}</div>
      <div class="gold-line"></div>
      <div class="info-msg">الرجوع يعيد كتاب كل دارس كما كان، ويرفع الترمات التي أضافها الترحيل. لا يُعاد دارس تغيّر كتابه بعد الترحيل.</div>
      <div class="table-wrap"><table><thead><tr><th>الرقم</th><th>الترم</th><th>الدارسون</th><th>الإجراء</th></tr></thead><tbody>${body}</tbody></table></div>
      <div class="table-actions mt-2"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`, 'modal-lg');
  }

  async function undo(migrationId) {
    if (!isPriest()) return;
    showModal(`<div class="card-title">⏳ جارٍ الرجوع</div><div class="gold-line"></div><div class="info-msg">يُقرأ سجل كل دارس كما هو الآن قبل أن يُعاد أي شيء. لا تُغلق الصفحة.</div>`);
    let audit = null;
    let afterSignatures = {};
    try {
      const snapshot = await getDoc(doc(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS, `mig_${migrationId}`));
      audit = snapshot.exists() ? snapshot.data() : null;
    } catch (_) { audit = null; }
    if (!audit) {
      showModal(`<div class="card-title">↩️ لم يتم الرجوع</div><div class="gold-line"></div><div class="error-msg">لم يُعثر على مستند التدقيق.</div><div class="table-actions mt-2"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`);
      return;
    }
    try {
      const outcome = await getDoc(doc(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS, `migres_${migrationId}`));
      if (outcome.exists()) afterSignatures = outcome.data().afterSignatures || {};
    } catch (_) { afterSignatures = {}; }

    /* الحارس الثاني: كل دارس يُقرأ الآن، ويُعاد فقط من ما زال كما كتبه الترحيل */
    const liveById = new Map();
    for (const entry of (audit.entries || [])) {
      try {
        const snapshot = await getDoc(doc(db, COLLECTIONS.STUDENTS, entry.studentId));
        liveById.set(entry.studentId, snapshot.exists() ? snapshot.data() : null);
      } catch (_) { /* تبقى غير معروفة، فلا تُمسّ */ }
    }
    const decisions = StudentBookMigration.undoDecisions(audit.entries || [], liveById, afterSignatures);
    const restored = [];
    const skipped = [];
    for (const decision of decisions) {
      const entry = decision.entry;
      if (!decision.restorable) { skipped.push({ studentId: entry.studentId, name: entry.name, reason: decision.reason }); continue; }
      const student = decision.student;
      const addedIds = new Set((entry.addedTerms || []).map(term => String(term.termId)));
      const marked = new Map((entry.markedTerms || []).map(term => [String(term.termId), term.before]));
      const academicTerms = (Array.isArray(student.academicTerms) ? student.academicTerms : [])
        .filter(term => !(addedIds.has(String(term.termId)) && String(term.migrationId || '') === String(migrationId)))
        .map(term => marked.has(String(term.termId)) ? { ...term, registrationStatus: marked.get(String(term.termId)) } : term);
      try {
        const updates = { studyBook: entry.beforeBook || '', academicTerms };
        if (typeof EnrollmentModel !== 'undefined' && typeof EnrollmentModel.enrollmentsFromTerms === 'function') {
          updates.enrollments = EnrollmentModel.enrollmentsFromTerms({ ...student, academicTerms, studyBook: updates.studyBook });
        }
        await DB.updateStudent(entry.studentId, updates);
        restored.push(entry.studentId);
      } catch (_) { skipped.push({ studentId: entry.studentId, name: entry.name, reason: 'تعذّرت الكتابة' }); }
    }
    try {
      await setDoc(doc(db, COLLECTIONS.SENSITIVE_AUDIT_LOGS, `migundo_${migrationId}_${Date.now().toString(36)}`), {
        type: 'bookMigrationUndo',
        migrationId,
        restored,
        skipped,
        actorUid: (typeof AuthManager !== 'undefined' && AuthManager.currentUid) || '',
        timestamp: serverTimestamp()
      });
    } catch (_) { /* الرجوع نفسه وقع، وهذا يسجّله */ }
    showModal(`<div class="card-title">${skipped.length ? '↩️ تم الرجوع مع ملاحظات' : '↩️ تم الرجوع'}</div><div class="gold-line"></div>
      <div class="info-msg">أُعيد ${count(restored.length, 'student')} إلى كتابه السابق${skipped.length ? `، ولم يُمسّ ${count(skipped.length, 'student')}` : ''}.</div>
      ${skipped.length ? `<div class="table-wrap"><table><thead><tr><th>الدارس</th><th>لماذا لم يُمسّ</th></tr></thead><tbody>${skipped.map(row => `<tr><td>${esc(row.name || row.studentId)}</td><td>${esc(row.reason)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="table-actions mt-2"><button class="btn btn-gold" onclick="closeModal();renderApp()">تم</button></div>`);
  }

  return { renderCard, openPreview, confirmRun, run, openHistory, undo, buildPlan };
})();
