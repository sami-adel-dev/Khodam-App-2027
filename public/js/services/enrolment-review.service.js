/* ============================================================
   مراجعة بيانات الالتحاق (نموذج V5.0).
   الكتاب صفة الدارس لا صفة الترم: لكل دارس دفعة تسجيل (سنة انضمام)
   وكتاب بداية، ومنهما تُشتق دورته الشخصية وموضعه فيها.
   الدارسون القدامى لم تُسجَّل لهم هذه الحقول، فهذه الشاشة تستنتجها
   من الكتاب المخزَّن وعدد ترماته الناجحة، وتعرض الاستنتاج بحالته،
   ولا تحفظ شيئًا إلا بعد تأكيد الأب الكاهن.
   المنطق هنا خالص بلا واجهة: يُختبر وحده.
   ============================================================ */
const EnrolmentReview = (() => {
  const CONFIRMED = 'confirmed';
  const CONSISTENT = 'consistent';
  const NEEDS_REVIEW = 'needs_review';

  function text(value) { return String(value == null ? '' : value); }

  function termById(catalog, termId) {
    const key = text(termId);
    if (!key) return null;
    return (Array.isArray(catalog) ? catalog : []).find(term => term && text(term.id) === key) || null;
  }

  /* دفعة التسجيل: تُكتب مرة واحدة. ما لم تُسجَّل بعد تُقرأ من الحقول القديمة. */
  function enrolmentBatchOf(student) {
    const s = student || {};
    const stored = text(s.enrolmentBatch);
    if (stored) return { value: stored, source: 'stored' };
    const legacy = text(s.originalBatchYear) || text(s.batchYear) || text(s.classGroup);
    return { value: legacy, source: legacy ? 'derived' : 'missing' };
  }

  /* فصل الالتحاق: المخزَّن، وإلا من ترم الالتحاق، وإلا من أول ترم في سجله، وإلا أول فصل */
  function enrolmentSeasonOf(student, catalog, activeTerm) {
    const s = student || {};
    const stored = text(s.enrolmentSeason);
    if (stored === 'first' || stored === 'second') return { value: stored, source: 'stored' };
    const enrolmentTerm = termById(catalog, s.enrolmentTermId) || activeTerm;
    if (enrolmentTerm && typeof Helpers !== 'undefined') {
      return { value: Helpers.seasonOfTerm(enrolmentTerm), source: 'term' };
    }
    const studied = (typeof Helpers !== 'undefined')
      ? Helpers.studiedTermsOf(s, { catalog }).filter(row => row.term)
      : [];
    if (studied.length) return { value: Helpers.seasonOfTerm(studied[0].term), source: 'history' };
    return { value: 'first', source: 'default' };
  }

  /* سطر واحد لكل دارس: الاستنتاج وحالته وسببه */
  function rowFor(student, ctx = {}) {
    const s = student || {};
    const catalog = Array.isArray(ctx.catalog) ? ctx.catalog : [];
    const activeTerm = ctx.activeTerm || null;
    const cycleBooks = (typeof Helpers !== 'undefined') ? Helpers.cycleBooksForStudent(s) : [];
    const cycleId = (typeof Helpers !== 'undefined') ? Helpers.bookCycleOf(s) : text(s.bookCycle);
    const storedBook = text(s.studyBook || s.class);
    const passed = (typeof Helpers !== 'undefined') ? Helpers.passedTermCount(s) : 0;
    const batch = enrolmentBatchOf(s);
    const season = enrolmentSeasonOf(s, catalog, activeTerm);
    const storedEntry = text(s.entryBook);
    const reasons = [];
    const notes = [];
    let entryBook = storedEntry;
    let entryBookSource = storedEntry ? 'stored' : 'inferred';

    if (!cycleBooks.length) reasons.push('لا دورة كتب معروفة لهذا الدارس');
    if (!storedBook) reasons.push('لا كتاب مخزَّن — يُقترح أول كتاب في دورته');
    if (storedBook && cycleBooks.length && !cycleBooks.includes(storedBook)) {
      reasons.push(`الكتاب المخزَّن (${storedBook}) ليس في دورة الدارس`);
    }
    if (!entryBook && cycleBooks.length) {
      if (!storedBook) {
        /* لا كتاب مخزَّن: المقترح هو أول كتاب يُدرَّس في ترمه، لا أول كتاب في الدورة */
        entryBook = (activeTerm && typeof Helpers !== 'undefined' && typeof Helpers.entryBookForTerm === 'function')
          ? Helpers.entryBookForTerm(activeTerm) : cycleBooks[0];
      }
      const index = cycleBooks.indexOf(storedBook);
      if (storedBook && index >= 0) {
        const size = cycleBooks.length;
        entryBook = cycleBooks[(((index - passed) % size) + size) % size];
      } else if (!entryBook) {
        entryBook = cycleBooks[0];
      }
    }
    if (!entryBook) entryBook = storedBook;

    const probe = { ...s, entryBook };
    const currentBook = (typeof Helpers !== 'undefined') ? Helpers.currentBookFor(probe, activeTerm) : storedBook;
    if (storedBook && currentBook && currentBook !== storedBook) {
      reasons.push(`الكتاب المحسوب (${currentBook}) يخالف المخزَّن (${storedBook})`);
    }
    if (!activeTerm) notes.push('لا ترم نشط — الموضع محسوب من سجله وحده');
    /* فحص فصل الكتاب لا معنى له حين لا كتاب مخزَّن: المقترح مجرد بداية */
    else if (storedBook && typeof Helpers !== 'undefined') {
      const allowed = Helpers.allowedBooksForTerm(Helpers.termNumber(activeTerm));
      if (currentBook && allowed.length && !allowed.includes(currentBook) && !Helpers.isRepeatBookCase(s)) {
        reasons.push(`الكتاب المحسوب (${currentBook}) لا يُدرَّس في الترم النشط (${allowed.join(' أو ')})`);
      }
    }
    if (s.pinnedBook) notes.push(`كتابه مثبّت بقرار: ${text(s.pinnedBook)}`);
    if (typeof Helpers !== 'undefined' && Helpers.isRepeatBookCase(s)) notes.push('حالة إعادة — موضعه لا يتقدم حتى ينجح');

    const confirmed = Boolean(storedEntry && (s.entryBookConfirmedAt || s.entryBookSource === 'enrolment'));
    /* سبب قائم يسبق التأكيد السابق: السجل الذي لم يعد يوافق دورته يُراجَع ثانية */
    const state = reasons.length ? NEEDS_REVIEW : (confirmed ? CONFIRMED : CONSISTENT);

    return {
      studentId: text(s.id),
      name: text(s.name || s.id),
      status: text(s.status),
      cycleId: text(cycleId),
      cycleName: (typeof Helpers !== 'undefined' ? Helpers.cycleName(cycleId) : text(cycleId)),
      cycleBooks: cycleBooks.slice(),
      entryBook: text(entryBook),
      entryBookSource,
      entryPosition: (typeof Helpers !== 'undefined')
        ? Helpers.entryPositionOf({ ...probe, entryBook })
        : 1,
      passedTerms: passed,
      enrolmentBatch: batch.value,
      enrolmentBatchSource: batch.source,
      enrolmentSeason: season.value,
      enrolmentSeasonSource: season.source,
      storedBook,
      currentBook: text(currentBook),
      bookChanges: Boolean(storedBook && currentBook && currentBook !== storedBook),
      state,
      reasons,
      notes,
      confirmedAt: text(s.entryBookConfirmedAt),
      revision: revisionOf(s)
    };
  }

  /* بصمة سجل الدارس: ما رآه المراجع هو ما يُكتب فوقه، لا شيء تغيّر تحته */
  function revisionOf(student) {
    const s = student || {};
    const terms = (Array.isArray(s.academicTerms) ? s.academicTerms : [])
      .filter(term => term && term.termId)
      .map(term => [text(term.termId), text(term.resultStatus), text(term.studyBook)].join(':'))
      .sort();
    return [text(s.studyBook || s.class), text(s.entryBook), text(s.batchYear || s.classGroup), ...terms].join('|');
  }

  function buildPlan(input = {}) {
    const students = (Array.isArray(input.students) ? input.students : [])
      .filter(student => student && student.id && student.archived !== true && text(student.status) !== 'خريج');
    const catalog = Array.isArray(input.catalog) ? input.catalog.filter(term => term && term.id) : [];
    const activeTerm = termById(catalog, input.activeTermId) || null;
    const ctx = { catalog, activeTerm };
    const rows = students.map(student => rowFor(student, ctx));
    const order = { [NEEDS_REVIEW]: 0, [CONSISTENT]: 1, [CONFIRMED]: 2 };
    rows.sort((a, b) => (order[a.state] - order[b.state]) || a.name.localeCompare(b.name, 'ar'));
    return {
      rows,
      ctx,
      summary: {
        total: rows.length,
        needsReview: rows.filter(row => row.state === NEEDS_REVIEW).length,
        consistent: rows.filter(row => row.state === CONSISTENT).length,
        confirmed: rows.filter(row => row.state === CONFIRMED).length,
        bookChanges: rows.filter(row => row.bookChanges).length,
        missingBatch: rows.filter(row => row.enrolmentBatchSource === 'missing').length
      }
    };
  }

  /* ما ينتظر المراجعة: سطر «محتاج تأكيد» لم يُفتح ولم يُراجَع */
  function pendingRows(rows, acked = new Set()) {
    return (Array.isArray(rows) ? rows : []).filter(row => row
      && row.state === NEEDS_REVIEW
      && !acked.has(row.studentId));
  }

  /* التأكيد الجماعي لا يمرّ وفي الشاشة سطر يحتاج تأكيدًا لم يُراجَع */
  function bulkReady(rows, acked = new Set()) {
    const pending = pendingRows(rows, acked);
    return { ok: pending.length === 0, pending, count: pending.length };
  }

  /* ما سيُكتب لدارس واحد */
  function patchFor(row, actor = {}, now = new Date().toISOString()) {
    const patch = {
      enrolmentBatch: text(row.enrolmentBatch),
      enrolmentSeason: row.enrolmentSeason === 'second' ? 'second' : 'first',
      entryBook: text(row.entryBook),
      entryPosition: Number(row.entryPosition) || 1,
      entryBookSource: 'review',
      entryBookOrigin: text(row.entryBookSource),
      entryBookConfirmedAt: now,
      entryBookConfirmedBy: text(actor.name)
    };
    /* الكتاب الحالي المخزَّن يُصحَّح حين يوافق الأب الكاهن على المحسوب */
    if (row.bookChanges && row.currentBook) {
      patch.studyBook = text(row.currentBook);
      patch.class = text(row.currentBook);
    }
    return patch;
  }

  return {
    CONFIRMED, CONSISTENT, NEEDS_REVIEW,
    rowFor, buildPlan, pendingRows, bulkReady, patchFor, revisionOf,
    enrolmentBatchOf, enrolmentSeasonOf
  };
})();
