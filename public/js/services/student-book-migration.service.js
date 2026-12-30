/* ============================================================
   ترحيل الكتاب الحالي للدارس: الكتاب الحالي محسوب من دورة الدارس وموضعه.
   القرار (الأب الكاهن): الكتاب صفة الدارس لا صفة الترم — دورة تبدأ من كتاب
   البداية، والموضع يتقدم بعدد الترمات الناجحة. الدارس الذي لا تُحسب له دورة
   (بلا كتاب بداية ولا موضع، أو بلا دورة كتب) يُترك ولا يُكتب عليه شيء،
   ويُسمّى في التقرير بسببه. والسجل الأكاديمي يحفظ لكل ترم كتابه ونتيجته.
   - لا يُكتب شيء قبل معاينة يراها الأب الكاهن.
   - عملية واحدة، ثم مستند تدقيق يتيح الرجوع عنها.
   - ترم لم يُشغَّل فيه الدارس يُعلَّم «لم يُشغَّل»، فلا يُطبع كترم فارغ.
   ============================================================ */
const StudentBookMigration = (() => {
  const NOT_RUN = 'لم يُشغَّل';
  /* حالات القيد التي تجعل الكتاب قرارًا فرديًا لا يتبعه الترم */
  const EXCEPTION_STATUSES = ['معيد', 'عائد للدراسة', 'عائد', 'مؤجل', 'منقطع', 'مستمع'];
  const NOT_RUN_STATUS = NOT_RUN;

  function text(value) { return String(value == null ? '' : value); }

  function dateKey(value) {
    const time = new Date(`${text(value).slice(0, 10)}T00:00:00`).getTime();
    return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
  }

  function sortTerms(terms) {
    return terms.slice().sort((a, b) => dateKey(a.startDate) - dateKey(b.startDate) || text(a.id).localeCompare(text(b.id)));
  }

  /* عدد السجلات لكل ترم: الحضور والتقييمات والامتحانات والنوتة */
  function recordsByTerm(records = {}) {
    const counts = new Map();
    const bump = list => (Array.isArray(list) ? list : []).forEach(row => {
      const termId = text(row && row.termId);
      if (!termId) return;
      counts.set(termId, (counts.get(termId) || 0) + 1);
    });
    bump(records.attendance);
    bump(records.evaluations);
    bump(records.exams);
    bump(records.notes);
    return counts;
  }

  function entriesOf(student) {
    return Array.isArray(student && student.academicTerms) ? student.academicTerms.filter(item => item && item.termId) : [];
  }

  function entryFor(student, termId) {
    return entriesOf(student).find(item => text(item.termId) === text(termId)) || null;
  }

  /* لماذا لا يتبع هذا الدارس الترم: معيد، أو كتابه مثبّت بقرار */
  function exceptionOf(student, activeTermId) {
    const status = text(student && student.status);
    if (student && (student.bookPinned === true || student.pinnedBook === true)) return 'كتابه مثبّت بقرار';
    const entry = entryFor(student, activeTermId);
    if (entry && (entry.bookPinned === true || entry.pinnedBook === true)) return 'كتابه مثبّت بقرار';
    if (EXCEPTION_STATUSES.includes(status)) return `حالته ${status}`;
    return '';
  }

  function termRelation(student, term, activeTermId, counts) {
    const entry = entryFor(student, term.id);
    const records = counts.get(text(term.id)) || 0;
    const hasResult = Boolean(entry && entry.resultStatus);
    if (entry && (hasResult || records > 0)) return 'studied';
    if (text(term.id) === text(activeTermId)) return 'current';
    if (!entry && records > 0) return 'studied';
    return 'not_run';
  }

  function newEntry(term, version, migrationId, registrationStatus) {
    return {
      termId: text(term.id),
      settingsVersion: version ? text(version.version) : '',
      settingsVersionId: version ? text(version.docId || '') : '',
      settingsStatus: version ? 'published' : '',
      termLabel: text(term.termLabel || term.term),
      studyBook: text(term.studyBook),
      registrationStatus: text(registrationStatus) || NOT_RUN,
      createdAt: new Date().toISOString(),
      migrationId: text(migrationId)
    };
  }

  /* المعاينة: لا تكتب شيئًا، تصف ما سيحدث لكل دارس ولكل ترم */
  function buildPlan(input = {}) {
    const students = (Array.isArray(input.students) ? input.students : [])
      .filter(student => student && student.id && text(student.status) !== 'خريج' && student.archived !== true);
    const catalog = sortTerms((Array.isArray(input.catalog) ? input.catalog : []).filter(term => term && term.id));
    const activeTermId = text(input.activeTermId);
    const activeTerm = catalog.find(term => text(term.id) === activeTermId) || null;
    const counts = recordsByTerm(input.records || {});
    const versionFor = typeof input.versionFor === 'function' ? input.versionFor : () => null;
    const migrationId = text(input.migrationId);

    /* الكتاب المحسوب: من دورة الدارس وموضعه، لا من كتاب الترم النشط */
    const resolveBook = typeof input.bookFor === 'function' ? input.bookFor
      : ((student, term) => (typeof Helpers !== 'undefined' && typeof Helpers.currentBookFor === 'function')
        ? text(Helpers.currentBookFor(student, term)) : '');
    const items = students.map(student => {
      const currentBook = text(student.studyBook || student.class);
      const computable = Boolean(text(student.entryBook) || Number(student.entryPosition));
      const computedBook = computable ? text(resolveBook(student, activeTerm)) : '';
      const targetBook = computedBook;
      const exception = exceptionOf(student, activeTermId);
      const terms = catalog.map(term => {
        const relation = termRelation(student, term, activeTermId, counts);
        const entry = entryFor(student, term.id);
        return {
          termId: text(term.id),
          termLabel: text(term.termLabel || term.term),
          book: text(term.studyBook),
          relation,
          entryExists: Boolean(entry),
          /* يبقى سجل الترم كما هو: كتابه ونتيجته لا يُمسّان */
          keepsOwnBook: Boolean(entry),
          add: !entry && relation !== 'studied',
          mark: Boolean(entry) && relation === 'not_run' && text(entry.registrationStatus) !== NOT_RUN,
          markBefore: entry ? text(entry.registrationStatus) : '',
          registrationStatus: relation === 'current' ? 'دارس' : NOT_RUN
        };
      });
      /* المعيد وصاحب الكتاب المثبّت يُعرضان ولا يُمسّان، ومن لا تُحسب له دورة يُترك */
      const skipReason = exception ? ''
        : (!computable ? 'كتاب بدايته وموضعه غير مسجَّلين'
          : (!targetBook ? 'لا دورة كتب تُحسب له' : ''));
      const adds = exception || skipReason ? [] : terms.filter(term => term.add);
      const marks = exception || skipReason ? [] : terms.filter(term => term.mark);
      const action = exception ? 'keep' : (skipReason ? 'skip' : (currentBook !== targetBook ? 'set' : 'ok'));
      return {
        studentId: text(student.id),
        name: text(student.name),
        /* بصمة ما رآه الأب الكاهن في المعاينة: الترحيل يرفض أن يكتب فوق غيره */
        revision: signature(student),
        currentBook,
        targetBook,
        action,
        reason: exception || skipReason,
        terms,
        addedTerms: adds.map(term => term.termId),
        markedTerms: marks.map(term => term.termId),
        changes: action === 'set' || adds.length > 0 || marks.length > 0
      };
    });

    const skipped = items.filter(item => item.action === 'skip');
    const summary = {
      total: items.length,
      changing: items.filter(item => item.action === 'set').length,
      alreadyOnTerm: items.filter(item => item.action === 'ok').length,
      exceptions: items.filter(item => item.action === 'keep').length,
      skipped: skipped.length,
      /* من تُخطّي ولماذا: يُقرأ في المعاينة والتقرير، ولا يُكتب عليه شيء */
      skippedItems: skipped.map(item => ({ studentId: item.studentId, name: item.name, reason: item.reason })),
      untouched: items.filter(item => !item.changes).length,
      termsAdded: items.reduce((sum, item) => sum + item.addedTerms.length, 0),
      termsMarkedNotRun: items.reduce((sum, item) => sum + item.markedTerms.length, 0),
      termId: activeTermId,
      termLabel: activeTerm ? text(activeTerm.termLabel || activeTerm.term) : '',
      termBook: activeTerm ? text(activeTerm.studyBook) : ''
    };
    return { migrationId, summary, items };
  }

  /* ما سيُكتب فعلًا لدارس واحد: الكتاب الحالي، وسجل الترمات كما هو مع الإضافات */
  function nextAcademicTerms(student, item, catalog, versionFor, migrationId) {
    const current = entriesOf(student).map(entry => ({ ...entry }));
    const byTerm = new Map(current.map(entry => [text(entry.termId), entry]));
    const terms = (Array.isArray(catalog) ? catalog : []).filter(term => term && term.id);
    item.addedTerms.forEach(termId => {
      const term = terms.find(row => text(row.id) === text(termId));
      if (!term) return;
      const planned = (item.terms || []).find(row => text(row.termId) === text(termId)) || {};
      byTerm.set(text(termId), newEntry(term, versionFor(term.id), migrationId, planned.registrationStatus));
    });
    item.markedTerms.forEach(termId => {
      const entry = byTerm.get(text(termId));
      if (entry) entry.registrationStatus = NOT_RUN;
    });
    /* ترتيب السجل بترتيب الترمات في التقويم، وما لا ترم له يبقى في آخره */
    const order = new Map(terms.map((term, index) => [text(term.id), index]));
    return [...byTerm.values()].sort((a, b) => {
      const left = order.has(text(a.termId)) ? order.get(text(a.termId)) : Number.MAX_SAFE_INTEGER;
      const right = order.has(text(b.termId)) ? order.get(text(b.termId)) : Number.MAX_SAFE_INTEGER;
      return left - right;
    });
  }

  /* ما يكفي للرجوع عن الترحيل: الكتاب قبل، والترمات التي أُضيفت أو عُلِّمت */
  function undoEntries(plan) {
    return plan.items.filter(item => item.changes).map(item => ({
      studentId: item.studentId,
      name: item.name,
      beforeBook: item.currentBook,
      afterBook: item.targetBook,
      addedTerms: item.terms.filter(term => item.addedTerms.includes(term.termId))
        .map(term => ({ termId: term.termId, registrationStatus: term.registrationStatus })),
      markedTerms: item.terms.filter(term => item.markedTerms.includes(term.termId))
        .map(term => ({ termId: term.termId, before: term.markBefore }))
    }));
  }

  /* ============================================================
     حارسان قبل أي كتابة على قاعدة حقيقية:
     ١) ما تغيّر تحت المعاينة يوقف الترحيل كله قبل أن يُكتب شيء.
     ٢) الرجوع لا يكتب فوق تعديل لاحق: يعيد فقط ما ما زال كما كتبه الترحيل.
     ============================================================ */

  /* بصمة مستقرة لسجل الدارس: الكتاب الحالي ومحتوى سجل الترمات، بلا ترتيب ولا طوابع وقت */
  function hash(text) {
    let value = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      value ^= text.charCodeAt(index);
      value = Math.imul(value, 0x01000193) >>> 0;
    }
    return value.toString(16);
  }

  function signature(student) {
    const terms = (Array.isArray(student && student.academicTerms) ? student.academicTerms : [])
      .filter(term => term && term.termId)
      .map(term => Object.keys(term).sort()
        .filter(key => key !== 'createdAt')
        .map(key => `${key}=${term[key] && typeof term[key] === 'object' ? JSON.stringify(term[key]) : text(term[key])}`)
        .join('|'))
      .sort();
    return hash([text(student && (student.studyBook || student.class)), ...terms].join('\n'));
  }

  /* ما تغيّر منذ المعاينة: قائمة بأسماء من تغيّر، لا كتابة قبلها */
  function changedSincePreview(items, liveById) {
    const changed = [];
    (Array.isArray(items) ? items : []).filter(item => item && item.changes).forEach(item => {
      const live = liveById && typeof liveById.get === 'function' ? liveById.get(text(item.studentId)) : undefined;
      if (live === undefined) { changed.push({ studentId: item.studentId, name: item.name, reason: 'تعذّرت قراءته' }); return; }
      if (live === null) { changed.push({ studentId: item.studentId, name: item.name, reason: 'لم يبق موجودًا' }); return; }
      if (signature(live) !== text(item.revision)) changed.push({ studentId: item.studentId, name: item.name, reason: 'تغيّر سجله بعد المعاينة' });
    });
    return changed;
  }

  /* قرار الرجوع لكل دارس: يُعاد فقط من ما زال كما كتبه الترحيل */
  function undoDecisions(entries, liveById, afterSignatures) {
    const signatures = afterSignatures && typeof afterSignatures === 'object' ? afterSignatures : {};
    return (Array.isArray(entries) ? entries : []).map(entry => {
      const live = liveById && typeof liveById.get === 'function' ? liveById.get(text(entry.studentId)) : undefined;
      const expected = text(signatures[text(entry.studentId)]);
      if (live === undefined) return { entry, student: null, restorable: false, reason: 'تعذّرت قراءته' };
      if (live === null) return { entry, student: null, restorable: false, reason: 'لم يبق موجودًا' };
      if (!expected) return { entry, student: live, restorable: false, reason: 'لا بصمة لما كتبه الترحيل' };
      if (signature(live) !== expected) return { entry, student: live, restorable: false, reason: 'تغيّر بعد الترحيل' };
      if (text(live.studyBook || live.class) !== text(entry.afterBook)) return { entry, student: live, restorable: false, reason: 'كتابه تغيّر بعد الترحيل' };
      return { entry, student: live, restorable: true, reason: '' };
    });
  }

  return {
    NOT_RUN: NOT_RUN_STATUS,
    signature, changedSincePreview, undoDecisions,
    EXCEPTION_STATUSES,
    recordsByTerm, buildPlan, nextAcademicTerms, undoEntries, entryFor, exceptionOf
  };
})();
