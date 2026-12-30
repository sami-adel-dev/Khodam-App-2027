/* ============================================================
   جدول الامتحانات: نسخة لكل ترم وكتاب، مستقلة عن غيرهما.
   أمين الخدمة يبني المسودة، والأب الكاهن يعتمدها، وبعد الاعتماد لا تُعدَّل:
   أي تغيير نسخة جديدة تمر بطلب تعديل. النسخ السابقة وسجل التغييرات يبقيان.
   الدارس يرى النسخة المعتمدة لترمه وكتابه فقط. الامتحانات الإضافية قسم مستقل.
   ============================================================ */
const ExamSchedule = (() => {
  function nowIso() { return new Date().toISOString(); }

  function all() {
    return (typeof AppData !== 'undefined' && Array.isArray(AppData.examSchedules)) ? AppData.examSchedules : [];
  }

  function versionsFor(termId, bookId) {
    return all()
      .filter(item => String(item.termId) === String(termId) && String(item.bookId) === String(bookId))
      .sort((a, b) => Number(a.version || 0) - Number(b.version || 0));
  }

  function approvedFor(termId, bookId) {
    return versionsFor(termId, bookId)
      .filter(item => item.status === 'approved')
      .sort((a, b) => Number(b.version) - Number(a.version))[0] || null;
  }

  function draftFor(termId, bookId) {
    return versionsFor(termId, bookId).filter(item => item.status === 'draft').pop() || null;
  }

  function nextVersion(termId, bookId) {
    const list = versionsFor(termId, bookId);
    return list.length ? Number(list[list.length - 1].version || 0) + 1 : 1;
  }

  function canBuild(actor) {
    const data = actor?.data || actor || {};
    if (!actor || actor.type === 'student' || typeof Helpers === 'undefined') return false;
    return Helpers.isServiceManager(data) || Helpers.isFatherPriest(data);
  }

  function canApprove(actor) {
    const data = actor?.data || actor || {};
    if (!actor || actor.type === 'student') return false;
    return typeof Helpers !== 'undefined' && Helpers.isFatherPriest(data);
  }

  /* صف واحد لكل مادة: تاريخ ومادة ووقت وملاحظة */
  function normalizeRows(rows) {
    return (Array.isArray(rows) ? rows : [])
      .filter(row => row && (row.subject || row.subjectLabel) && row.date)
      .map(row => ({
        subject: String(row.subject || row.subjectLabel || ''),
        subjectLabel: String(row.subjectLabel || row.subject || ''),
        date: String(row.date).slice(0, 10),
        time: String(row.time || ''),
        /* المدة بالدقائق: تُحفظ مع المادة، وغيابها في جدول قديم لا يكسره */
        duration: String(row.duration || ''),
        note: String(row.note || '')
      }))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time)));
  }

  /* اليوم هو الوحدة: عدة مواد في اليوم نفسه، ولكل مادة وقتها.
     الشكل القديم (صف لكل مادة) يُقرأ كما هو ويُجمَّع بالتاريخ، فلا ينكسر جدول محفوظ. */
  function normalizeDays(input) {
    const rawDays = Array.isArray(input) ? input : [];
    const days = new Map();
    rawDays.forEach(day => {
      const date = String(day?.date || '').slice(0, 10);
      if (!date) return;
      const sittings = (Array.isArray(day.sittings) ? day.sittings : [])
        .filter(sitting => sitting && (sitting.subject || sitting.subjectLabel))
        .map(sitting => ({
          subject: String(sitting.subject || sitting.subjectLabel || ''),
          subjectLabel: String(sitting.subjectLabel || sitting.subject || ''),
          time: String(sitting.time || ''),
          duration: String(sitting.duration || ''),
          note: String(sitting.note || '')
        }))
        .sort((a, b) => String(a.time).localeCompare(String(b.time)));
      if (!sittings.length) return;
      const existing = days.get(date);
      days.set(date, { date, sittings: existing ? [...existing.sittings, ...sittings] : sittings });
    });
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  /* توافق: يوم من صفوف قديمة، أو صفوف مسطّحة من أيام جديدة */
  function daysOf(version) {
    if (!version) return [];
    if (Array.isArray(version.days) && version.days.length) return normalizeDays(version.days);
    const groups = new Map();
    normalizeRows(version.rows).forEach(row => {
      if (!groups.has(row.date)) groups.set(row.date, []);
      groups.get(row.date).push({ subject: row.subject, subjectLabel: row.subjectLabel, time: row.time, duration: row.duration, note: row.note });
    });
    return [...groups.entries()].map(([date, sittings]) => ({ date, sittings })).sort((a, b) => a.date.localeCompare(b.date));
  }

  /* الصفوف المسطّحة تُحفظ مع الأيام: أي قارئ قديم يجد rows كما اعتاد */
  function flattenDays(days) {
    return normalizeDays(days).flatMap(day => day.sittings.map(sitting => ({ ...sitting, date: day.date })))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time).localeCompare(String(b.time)));
  }

  function groupedByDay(version) { return daysOf(version); }

  function resitRows(version) {
    return normalizeRows(version?.resits);
  }

  function persist(record) {
    if (typeof db === 'undefined' || typeof setDoc !== 'function' || typeof doc !== 'function') {
      return Promise.reject(new Error('قاعدة البيانات غير متاحة الآن.'));
    }
    return Promise.resolve(setDoc(doc(db, COLLECTIONS.EXAM_SCHEDULES, docId(record)), record, { merge: true }));
  }

  function docId(record) { return `${record.termId}__${record.bookId}_v${record.version}`; }

  /* الاعتماد وسجل التغيير في دفعة واحدة. */
  function persistApproval(next, actor, { steps = [], requestId = null } = {}) {
    if (typeof db === 'undefined' || typeof writeBatch !== 'function' || typeof ChangeRecord === 'undefined') {
      return persist(next);
    }
    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.EXAM_SCHEDULES, docId(next)), next, { merge: true });
    ChangeRecord.appendTo(batch, {
      area: 'exam_schedule',
      /* مسار «approved» لا يُكتب إلا بطلب مُبتّ فيه: قاعدته تتحقق من مستند الطلب */
      path: requestId ? 'approved' : 'direct',
      approvalPath: next.approvalPath || null,
      requestId,
      reason: next.approvalReason || '',
      target: {
        collection: 'examSchedules',
        docId: docId(next),
        label: `${next.studyBook || next.bookId || ''} — ${next.termLabel || next.termId} (v${next.version})`
      },
      steps
    }, actor);
    return batch.commit();
  }

  function upsertLocal(record) {
    if (typeof AppData === 'undefined') return;
    const list = Array.isArray(AppData.examSchedules) ? AppData.examSchedules : [];
    const id = docId(record);
    const index = list.findIndex(item => String(item.id || docId(item)) === id);
    const withId = { ...record, id };
    if (index >= 0) list[index] = withId; else list.push(withId);
    AppData.examSchedules = list;
  }

  /* بناء المسودة: بعد اعتماد سابق تصبح نسخة تغيير بسبب مكتوب، وتُرفع للأب الكاهن */
  function saveDraft(termId, bookId, { days = null, rows = [], resits = [] } = {}, actor, options = {}) {
    if (!canBuild(actor)) throw new Error('بناء جدول الامتحانات لأمين الخدمة أو الأب الكاهن.');
    if (!termId || !bookId) throw new Error('الجدول يحتاج ترمًا وكتابًا محددين.');
    const previous = approvedFor(termId, bookId);
    const changeReason = String(options.reason || '').trim();
    if (previous && !changeReason) throw new Error('تغيير جدول معتمد يحتاج سبباً مكتوباً يُرفع للأب الكاهن.');
    const normalizedDays = days ? normalizeDays(days) : daysOf({ rows });
    const existingDraft = draftFor(termId, bookId);
    const version = existingDraft ? Number(existingDraft.version) : nextVersion(termId, bookId);
    const term = (typeof AppData !== 'undefined' ? (AppData.settings?.termCatalog || []) : []).find(item => String(item.id) === String(termId)) || {};
    const next = {
      termId: String(termId),
      bookId: String(bookId),
      studyBook: term.studyBook || options.studyBook || '',
      termLabel: term.termLabel || term.term || '',
      version,
      status: 'draft',
      days: normalizedDays,
      rows: flattenDays(normalizedDays),
      resits: normalizeRows(resits),
      midTermChange: Boolean(previous),
      changeReason: previous ? changeReason : '',
      supersedesVersion: previous ? Number(previous.version) : 0,
      submittedByUid: actor?.data?.uid || actor?.uid || '',
      submittedByName: actor?.data?.name || '',
      submittedAt: nowIso(),
      approvedByUid: '',
      approvedByName: '',
      approvedAt: '',
      approvalPath: '',
      directApprovalReason: '',
      approvalReason: '',
      changeLog: previous ? [...(Array.isArray(previous.changeLog) ? previous.changeLog : [])] : []
    };
    /* الأب الكاهن لا يقف في طابور نفسه: حفظه يصير اعتمادًا مباشرًا. النسخة تُنشأ
       مسودة ثم تُعتمد في الكتابة الثانية، لأن القاعدة لا تقبل إنشاء نسخة معتمدة
       ابتداءً. ولا يُنشأ له طلب في المركز أبدًا. */
    const priestSelf = canApprove(actor);
    const write = persist(next)
      .then(() => {
        upsertLocal(next);
        if (priestSelf) return approve(termId, bookId, actor, { version: next.version, reason: changeReason }).write;
        return raiseRequest(next, actor, changeReason, Boolean(previous));
      })
      .then(() => next);
    write.catch(() => {});
    return { record: next, write, selfApproved: priestSelf };
  }

  /* طلب تعديل جدول معتمد: يظهر في طابور الأب الكاهن كتغيير جدول امتحانات */
  function raiseRequest(record, actor, reason, isChange = false) {
    if (typeof ApprovalCenter === 'undefined' || typeof ApprovalCenter.submitRequest !== 'function') return null;
    return ApprovalCenter.submitRequest(actor, {
      operationType: 'exam_schedule',
      operationLabel: `${isChange ? 'تعديل جدول امتحانات' : 'اعتماد جدول الامتحانات'}: ${record.studyBook || record.bookId} — ${record.termLabel || record.termId}`.trim(),
      senderUnit: 'إدارة الخدمة',
      scope: { classGroups: [] },
      targetRef: { collection: 'examSchedules', termId: record.termId, bookId: record.bookId, version: record.version, versionId: docId(record) },
      payloadSnapshot: {
        termId: record.termId, bookId: record.bookId, version: record.version, versionId: docId(record),
        reason, days: record.days, rows: record.rows, resits: record.resits
      }
    });
  }

  function approve(termId, bookId, actor, options = {}) {
    if (!canApprove(actor)) throw new Error('اعتماد جدول الامتحانات للأب الكاهن وحده.');
    const draft = options.version
      ? versionsFor(termId, bookId).find(item => Number(item.version) === Number(options.version))
      : draftFor(termId, bookId);
    if (!draft) throw new Error('لا يوجد جدول مسودة لهذا الترم والكتاب.');
    if (draft.status !== 'draft') throw new Error('هذا الجدول معتمد بالفعل ولا يُعدَّل.');
    const reason = String(options.reason || options.directReason || '').trim();
    if (draft.midTermChange === true && !reason) throw new Error('اعتماد تعديل جدول معتمد يحتاج سبباً مكتوباً.');
    const actorUid = actor?.data?.uid || actor?.uid || '';
    const previous = approvedFor(termId, bookId);
    const next = {
      ...draft,
      status: 'approved',
      approvalPath: reason && String(draft.submittedByUid || '') === String(actorUid) ? 'direct_final' : 'two_stage',
      directApprovalReason: reason && String(draft.submittedByUid || '') === String(actorUid) ? reason : '',
      approvalReason: reason,
      approvedByUid: actorUid,
      approvedByName: actor?.data?.name || 'الأب الكاهن',
      approvedAt: nowIso()
    };
    if (previous) {
      next.changeLog = [...(Array.isArray(draft.changeLog) ? draft.changeLog : []), {
        at: next.approvedAt, byUid: actorUid, byName: next.approvedByName, reason,
        fromVersion: Number(previous.version), toVersion: Number(next.version)
      }];
    }
    const write = persistApproval(next, actor, {
      requestId: String(options.requestId || '') || null,
      steps: [
        { field: 'status', before: draft.status, after: 'approved' },
        { field: 'approvalPath', before: draft.approvalPath || '', after: next.approvalPath || '' },
        { field: 'approvedByUid', before: draft.approvedByUid || '', after: actorUid }
      ]
    })
      .then(() => { upsertLocal(next); return notifyPublished(next); })
      .then(() => next);
    write.catch(() => {});
    return { record: next, write };
  }

  /* النشر: إشعار دارسي الكتاب في هذا الترم والخدام */
  function notifyPublished(record) {
    if (typeof DB === 'undefined' || typeof DB.addNotification !== 'function') return Promise.resolve([]);
    const students = (AppData.students || []).filter(s => s && !s.archived
      && String(s.studyBook || '') === String(record.studyBook || '')
      && String(s.status || '') !== 'متخرج');
    const servants = (AppData.servants || []).filter(s => s && !s.archived && s.uid);
    const targets = [
      ...students.map(s => ({ uid: s.uid, audience: 'student' })),
      ...servants.map(s => ({ uid: s.uid, audience: 'servant' }))
    ].filter(t => t.uid);
    const count = normalizeRows(record.rows).length;
    return Promise.all(targets.map(t => Promise.resolve(DB.addNotification({
      entityType: 'exam_schedule',
      sourceId: docId(record),
      recipientUid: t.uid,
      audience: t.audience,
      title: `جدول امتحانات ${record.studyBook || ''} — ${record.termLabel || ''}`.trim(),
      message: `نُشر الجدول المعتمد (${count} مادة)${resitRows(record).length ? ` مع قسم مستقل للامتحانات الإضافية (${resitRows(record).length})` : ''}.`,
      createdAt: new Date().toISOString(),
      readAt: null,
      status: 'unread'
    })).catch(() => null)));
  }

  /* للدارس: النسخة المعتمدة لترمه وكتابه فقط */
  function forStudent(student, termId) {
    if (!student) return null;
    const book = String(student.studyBook || student.class || '').trim();
    const term = String(termId || (typeof TermPerformance !== 'undefined' ? TermPerformance.currentTermId() : ''));
    if (!term) return null;
    const approved = all().filter(v => v.status === 'approved' && String(v.termId) === term);
    if (!approved.length) return null;
    /* الكتاب يُطابق بالمعرّف أو بالاسم: الجدول قد يحمل bookId والدارس يحمل اسم الكتاب */
    const match = approved.find(v => !book
      || String(v.bookId || '').trim() === book
      || String(v.studyBook || '').trim() === book);
    if (!match) return null;
    return approved
      .filter(v => String(v.bookId || '').trim() === String(match.bookId || '').trim() || String(v.studyBook || '').trim() === book)
      .sort((a, b) => Number(b.version) - Number(a.version))[0] || match;
  }

  return {
    all, versionsFor, approvedFor, draftFor, nextVersion, canBuild, canApprove,
    normalizeRows, normalizeDays, daysOf, flattenDays, groupedByDay, resitRows, saveDraft, approve, forStudent, docId
  };
})();
