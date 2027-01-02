/* نموذج التسجيل والمحاولة (المرحلة 1 — تثبيت النموذج):
   التسجيل مفتاحه الفريد (الدارس، الترم) فلا يتكرر تسجيل دارس في ترم واحد (INV-02).
   الكتاب يُقرأ من التسجيل لا من الدفعة، والإعادة تفتح محاولة جديدة وتبقي القديمة
   كاملة بحالة «راسب». النموذج نقي بلا وصول لبيانات أو واجهة. */
const EnrollmentModel = (() => {
  const ENROLLMENT_EXISTS = 'ENROLLMENT_EXISTS';
  const ENROLLMENT_BOOK_MISSING = 'ENROLLMENT_BOOK_MISSING';
  const ENROLLMENT_INVALID = 'ENROLLMENT_INVALID';
  const FINAL_ATTEMPT_STATUSES = ['راسب', 'ناجح', 'منقول', 'ملغي'];

  const text = value => String(value == null ? '' : value).trim();

  function enrollmentId(studentId, termId) {
    return `${text(studentId)}__${text(termId)}`;
  }

  function enrollmentKey(studentId, termId) {
    return `${text(studentId)}|${text(termId)}`;
  }

  function termIdOf(value) {
    if (value && typeof value === 'object') return text(value.id || value.termId);
    return text(value);
  }

  function bookOf(row) {
    if (!row || typeof row !== 'object') return '';
    return text(row.bookCode || row.book || row.studyBook || row.studyBookCode);
  }

  function studentIdOf(student) {
    return text(student && (student.id || student.studentId || student.code));
  }

  function termRows(student) {
    return Array.isArray(student && student.academicTerms) ? student.academicTerms : [];
  }

  function copyEnrollment(row, fallbackStudentId) {
    if (!row || typeof row !== 'object') return null;
    const termId = text(row.termId || row.term);
    if (!termId) return null;
    const studentId = text(row.studentId || fallbackStudentId);
    return {
      ...row,
      id: text(row.id) || enrollmentId(studentId, termId),
      type: 'enrollment',
      studentId,
      termId,
      cohortId: text(row.cohortId || row.enrolmentBatch || row.batchYear),
      groupRef: text(row.groupRef || row.classGroup || row.batchYear),
      bookCode: bookOf(row),
      attemptNo: Math.max(1, Number(row.attemptNo) || 1),
      status: text(row.status || row.registrationStatus) || 'مسجل'
    };
  }

  function storedEnrollments(student) {
    const sid = studentIdOf(student);
    return (Array.isArray(student && student.enrollments) ? student.enrollments : [])
      .map(row => copyEnrollment(row, sid))
      .filter(Boolean);
  }

  function enrollmentFromTermRow(row, student, fallbackStudentId) {
    if (!row || typeof row !== 'object') return null;
    const termId = text(row.termId);
    if (!termId) return null;
    const studentId = text(row.studentId || fallbackStudentId);
    return {
      id: enrollmentId(studentId, termId),
      type: 'enrollment',
      studentId,
      termId,
      cohortId: text((student && (student.enrolmentBatch || student.originalBatchYear || student.batchYear)) || ''),
      groupRef: text((student && (student.classGroup || student.batchYear)) || ''),
      bookCode: bookOf(row),
      attemptNo: 1,
      status: text(row.registrationStatus || row.status) || 'دارس',
      createdAt: text(row.createdAt),
      termLabel: text(row.termLabel),
      settingsVersion: text(row.settingsVersion),
      settingsVersionId: text(row.settingsVersionId)
    };
  }

  /* التسجيلات المقروءة: المخزَّنة أولًا، وما في سجل الترمات ولم يُخزَّن تسجيلًا يُقرأ منه */
  function enrollmentsOf(student) {
    const sid = studentIdOf(student);
    const out = [];
    const seen = new Set();
    storedEnrollments(student).forEach(row => {
      if (seen.has(row.termId)) return;
      seen.add(row.termId);
      out.push(row);
    });
    termRows(student).forEach(row => {
      const termId = text(row && row.termId);
      if (!termId || seen.has(termId)) return;
      const enrollment = enrollmentFromTermRow(row, student, sid);
      if (!enrollment) return;
      seen.add(termId);
      out.push(enrollment);
    });
    return out;
  }

  /* قائمة التسجيلات المحفوظة شكلًا: تسجيل لكل ترم بلا تكرار */
  function enrollmentsFromTerms(student) {
    const sid = studentIdOf(student);
    const byTerm = new Map();
    storedEnrollments(student).forEach(row => {
      if (!byTerm.has(row.termId)) byTerm.set(row.termId, row);
    });
    termRows(student).forEach(row => {
      const enrollment = enrollmentFromTermRow(row, student, sid);
      if (!enrollment) return;
      const existing = byTerm.get(enrollment.termId);
      if (!existing) { byTerm.set(enrollment.termId, enrollment); return; }
      if (!existing.bookCode && enrollment.bookCode) {
        byTerm.set(enrollment.termId, { ...existing, bookCode: enrollment.bookCode });
      }
    });
    return [...byTerm.values()];
  }

  function firstDuplicateTerm(list) {
    const seen = new Set();
    for (const row of Array.isArray(list) ? list : []) {
      const termId = text(row && (row.termId || row.term));
      if (!termId) continue;
      if (seen.has(termId)) return termId;
      seen.add(termId);
    }
    return '';
  }

  function duplicateError(studentId, termId) {
    return {
      ok: false,
      code: ENROLLMENT_EXISTS,
      termId,
      message: `تسجيل الدارس ${text(studentId) || '—'} في الترم ${termId} مسجّل بالفعل — لا يتكرر التسجيل لنفس (الدارس، الترم) (${ENROLLMENT_EXISTS}).`
    };
  }

  /* فحص حالة الطالب بعد الدمج: لا تسجيلين لنفس (الدارس، الترم) */
  function checkStudent(student, patch = {}) {
    const final = { ...(student || {}), ...(patch || {}) };
    const sid = studentIdOf(final);
    const duplicate = firstDuplicateTerm(final.enrollments) || firstDuplicateTerm(final.academicTerms);
    if (duplicate) return duplicateError(sid, duplicate);
    return { ok: true, code: '', termId: '', message: '' };
  }

  function assertStudent(student, patch = {}) {
    const verdict = checkStudent(student, patch);
    if (!verdict.ok) {
      const error = new Error(verdict.message);
      error.code = verdict.code;
      error.termId = verdict.termId;
      throw error;
    }
    return true;
  }

  function assertUniqueList(list, field, studentId) {
    const duplicate = firstDuplicateTerm(list);
    if (!duplicate) return true;
    const verdict = duplicateError(studentId, duplicate);
    if (field) verdict.field = field;
    const error = new Error(verdict.message);
    error.code = verdict.code;
    error.termId = verdict.termId;
    error.field = field || '';
    throw error;
  }

  function hasEnrollment(student, termOrId) {
    const termId = termIdOf(termOrId);
    if (!termId) return false;
    return storedEnrollments(student).some(row => row.termId === termId)
      || termRows(student).some(row => text(row && row.termId) === termId);
  }

  /* كتاب الدارس في ترم: من تسجيله أولًا ثم من سجل ترمه؛ لا من دفعة ولا من ترم */
  function bookFor(student, termOrId) {
    const termId = termIdOf(termOrId);
    if (!termId) return '';
    const enrollment = storedEnrollments(student).find(row => row.termId === termId && row.bookCode);
    if (enrollment) return enrollment.bookCode;
    const row = termRows(student).find(item => text(item && item.termId) === termId && bookOf(item));
    return row ? bookOf(row) : '';
  }

  /* إنشاء تسجيل جديد: يرفض التكرار برمز ENROLLMENT_EXISTS قبل أي حساب */
  function createEnrollment(student, term, options = {}) {
    const sid = text(options.studentId || studentIdOf(student));
    const termObj = term && typeof term === 'object' ? term : {};
    const termId = termIdOf(term) || text(options.termId);
    if (!sid || !termId) {
      return { ok: false, code: ENROLLMENT_INVALID, termId, message: 'التسجيل يحتاج دارسًا وترمًا.' };
    }
    if (hasEnrollment(student, termId)) return duplicateError(sid, termId);
    const book = text(options.book || options.bookCode || bookOf(termObj) || bookOf(student));
    if (!book) {
      return { ok: false, code: ENROLLMENT_BOOK_MISSING, termId, message: `لا يوجد كتاب لتسجيل الدارس ${sid} في الترم ${termId}.` };
    }
    const createdAt = text(options.at) || new Date().toISOString();
    const enrollment = {
      id: enrollmentId(sid, termId),
      type: 'enrollment',
      studentId: sid,
      termId,
      cohortId: text(options.cohortId || (student && (student.enrolmentBatch || student.originalBatchYear || student.batchYear))),
      groupRef: text(options.groupRef || (student && (student.classGroup || student.batchYear))),
      bookCode: book,
      attemptNo: Math.max(1, Number(options.attemptNo) || 1),
      status: text(options.status) || 'نشط',
      createdAt
    };
    const termRow = {
      termId,
      settingsVersion: text(options.settingsVersion),
      settingsVersionId: text(options.settingsVersionId),
      settingsStatus: text(options.settingsStatus) || (options.settingsVersion ? 'published' : ''),
      termLabel: text(options.termLabel || termObj.termLabel || termObj.term),
      studyBook: book,
      registrationStatus: text(options.registrationStatus) || 'دارس',
      createdAt
    };
    return { ok: true, enrollment, termRow, code: '', termId, message: '' };
  }

  /* إضافة التسجيل إلى الدارس مع سطر ترمه: الكتابة معًا أو لا */
  function addEnrollment(student, term, options = {}) {
    const created = createEnrollment(student, term, options);
    if (!created.ok) return created;
    const enrollments = [...(Array.isArray(student && student.enrollments) ? student.enrollments : []), created.enrollment];
    const academicTerms = [...(Array.isArray(student && student.academicTerms) ? student.academicTerms : []), created.termRow];
    const verdict = checkStudent(student || {}, { enrollments, academicTerms });
    if (!verdict.ok) return verdict;
    return {
      ok: true,
      enrollment: created.enrollment,
      termRow: created.termRow,
      updates: { enrollments, academicTerms },
      student: { ...(student || {}), enrollments, academicTerms }
    };
  }

  /* تحديث كتاب التسجيل لترم معين (تغيير الكتاب من ملف الدارس) */
  function syncEnrollmentBook(student, termOrId, book, options = {}) {
    const termId = termIdOf(termOrId);
    const bookCode = text(book);
    if (!termId || !bookCode) {
      return { ok: false, code: ENROLLMENT_BOOK_MISSING, message: 'لا يوجد ترم أو كتاب لتحديث التسجيل.' };
    }
    const enrollments = enrollmentsFromTerms(student);
    const index = enrollments.findIndex(row => row.termId === termId);
    if (index >= 0) {
      enrollments[index] = { ...enrollments[index], bookCode };
    } else {
      const sid = studentIdOf(student);
      enrollments.push({
        id: enrollmentId(sid, termId),
        type: 'enrollment',
        studentId: sid,
        termId,
        cohortId: text(student && (student.enrolmentBatch || student.originalBatchYear || student.batchYear)),
        groupRef: text(student && (student.classGroup || student.batchYear)),
        bookCode,
        attemptNo: 1,
        status: text(options.status) || 'نشط',
        createdAt: text(options.at) || new Date().toISOString()
      });
    }
    const verdict = checkStudent(student || {}, { enrollments });
    if (!verdict.ok) return verdict;
    return { ok: true, enrollments, enrollment: enrollments.find(row => row.termId === termId) };
  }

  /* إعادة كتاب: القديم يُغلق «راسب» كاملًا بإصداره، والجديد محاولة بانتظار الدراسة */
  function repeatBook(student, options = {}) {
    const sid = text(options.studentId || studentIdOf(student));
    const attempts = Array.isArray(student && student.bookAttempts) ? student.bookAttempts.slice() : [];
    const termId = termIdOf(options.termId || options.term);
    const wantedBook = text(options.book || options.bookCode);
    const at = text(options.at) || new Date().toISOString();
    const reason = text(options.reason) || 'إعادة الكتاب';
    const decidedBy = text(options.decidedBy);

    let targetIndex = -1;
    if (options.attemptId) targetIndex = attempts.findIndex(row => text(row && row.id) === text(options.attemptId));
    if (targetIndex === -1) {
      for (let i = attempts.length - 1; i >= 0; i -= 1) {
        const row = attempts[i] || {};
        if (FINAL_ATTEMPT_STATUSES.includes(text(row.status))) continue;
        if (wantedBook && bookOf(row) && bookOf(row) !== wantedBook) continue;
        targetIndex = i;
        break;
      }
    }
    if (targetIndex === -1 && wantedBook) {
      for (let i = attempts.length - 1; i >= 0; i -= 1) {
        if (bookOf(attempts[i]) === wantedBook) { targetIndex = i; break; }
      }
    }

    const target = targetIndex >= 0 ? attempts[targetIndex] : null;
    const book = wantedBook || bookOf(target) || bookFor(student, termId) || bookOf(student);
    if (!book) {
      return { ok: false, code: ENROLLMENT_BOOK_MISSING, message: 'إعادة الكتاب تحتاج كتابًا معروفًا.' };
    }

    const sameBook = attempts.filter(row => bookOf(row) === book);
    const nextNumber = sameBook.reduce((max, row) => Math.max(max, Number(row && row.attemptNumber) || 0), 0) + 1;
    let closed = null;
    const nextAttempts = attempts.slice();
    if (target) {
      if (text(target.status) === 'راسب') {
        closed = target;
      } else {
        const oldVersion = Math.max(1, Number(target.version) || 1);
        const history = Array.isArray(target.versionHistory) ? target.versionHistory.slice() : [];
        history.push({ version: oldVersion, status: text(target.status), at: text(target.updatedAt || target.createdAt), by: text(target.decidedBy) });
        closed = {
          ...target,
          previousStatus: text(target.status),
          status: 'راسب',
          outcome: 'failed',
          resultStatus: 'failed',
          reason,
          decidedAt: at,
          decidedBy,
          closedAt: at,
          version: oldVersion + 1,
          versionHistory: history,
          updatedAt: at
        };
        nextAttempts[targetIndex] = closed;
      }
    }

    const opened = {
      id: text(options.newAttemptId) || `attempt:${sid}:${book}:${nextNumber}`,
      type: 'book-attempt',
      studentId: sid,
      enrollmentId: termId ? enrollmentId(sid, termId) : text(options.enrollmentId),
      termId,
      trainingYear: text(options.trainingYear || (student && (student.trainingYear || student.academicYear || student.stage)) || (target && target.trainingYear)),
      studyBook: book,
      bookCode: book,
      attemptNumber: nextNumber,
      status: 'جارية',
      outcome: '',
      reason,
      version: 1,
      previousAttemptId: target ? text(target.id) : '',
      createdAt: at,
      openedAt: at,
      openedBy: decidedBy
    };
    nextAttempts.push(opened);

    const enrollments = enrollmentsFromTerms(student).map(row => {
      if (!termId || row.termId !== termId) return row;
      return { ...row, bookCode: row.bookCode || book, attemptNo: nextNumber, status: 'نشط' };
    });
    return {
      ok: true,
      attempts: nextAttempts,
      enrollments,
      closed,
      opened,
      updates: { bookAttempts: nextAttempts, enrollments }
    };
  }

  /* دارس جديد: تسجيل ترمه الأول مع محاولة بإصدار أول */
  function bootstrapStudent(student, options = {}) {
    const enrollments = enrollmentsFromTerms(student);
    const termId = termIdOf(options.termId || (student && (student.enrolmentTermId || student.entryTermId)));
    const book = text(options.book || bookOf(student));
    if (termId && book && !enrollments.some(row => row.termId === termId)) {
      const created = createEnrollment({ ...(student || {}), enrollments: [], academicTerms: [] }, { id: termId, studyBook: book }, {
        ...options,
        book,
        at: options.at || (student && (student.enrollmentDate || student.createdAt))
      });
      if (created.ok) enrollments.push(created.enrollment);
    }
    const firstReferences = termId && enrollments.find(row => row.termId === termId);
    const bookAttempts = (Array.isArray(student && student.bookAttempts) ? student.bookAttempts : []).map(attempt => ({
      ...attempt,
      version: Math.max(1, Number(attempt && attempt.version) || 1),
      enrollmentRef: text(attempt && attempt.enrollmentRef) || (firstReferences ? firstReferences.id : (enrollments[0] ? enrollments[0].id : ''))
    }));
    return { enrollments, bookAttempts };
  }

  /* استعلام «دارس بلا كتاب»: بلا تسجيل بكتاب ولا كتاب مخزَّن */
  function studentsWithoutBook(students, options = {}) {
    const activeTermId = text(options.activeTermId);
    return (Array.isArray(students) ? students : []).filter(student => {
      if (!student || typeof student !== 'object') return false;
      if (student.archived === true) return false;
      if (['خريج', 'متخرج'].includes(text(student.status))) return false;
      if (activeTermId && bookFor(student, activeTermId)) return false;
      if (enrollmentsOf(student).some(row => row.bookCode)) return false;
      return !bookOf(student);
    });
  }

  /* ترحيل التسجيلات: كل ترم في سجل الدارس له تسجيل بكتابه، وبلا تكرار (INV-02) */
  function migrateStudents(students, options = {}) {
    const list = Array.isArray(students) ? students : [];
    const catalog = Array.isArray(options.catalog) ? options.catalog.filter(term => term && term.id) : [];
    const activeTermId = text(options.activeTermId);
    const termById = new Map(catalog.map(term => [text(term.id), term]));
    const resolveBook = (student, termId) => {
      if (typeof options.resolveBook === 'function') {
        const resolved = text(options.resolveBook(student, termId));
        if (resolved) return resolved;
      }
      return bookOf(termById.get(termId)) || '';
    };
    const report = { migrated: 0, enrollmentsCreated: 0, enrollmentsFilled: 0, termsDeduped: 0, withoutBook: 0 };
    const changedStudents = [];

    const migrated = list.map(student => {
      if (!student || typeof student !== 'object' || !student.id) return student;
      if (student.archived === true) return student;
      const sid = text(student.id);
      let changed = false;

      const terms = [];
      const seenTermIds = new Set();
      (Array.isArray(student.academicTerms) ? student.academicTerms : []).forEach(row => {
        const termId = text(row && row.termId);
        if (termId && seenTermIds.has(termId)) { report.termsDeduped += 1; changed = true; return; }
        if (termId) seenTermIds.add(termId);
        terms.push(row);
      });

      const enrollments = [];
      const seenEnrollmentTerms = new Set();
      (Array.isArray(student.enrollments) ? student.enrollments : []).forEach(row => {
        const normalized = copyEnrollment(row, sid);
        if (!normalized || seenEnrollmentTerms.has(normalized.termId)) { changed = true; return; }
        seenEnrollmentTerms.add(normalized.termId);
        enrollments.push(normalized);
      });

      const fillBook = enrollment => {
        if (!enrollment || enrollment.bookCode) return false;
        const termBook = resolveBook(student, enrollment.termId);
        const fallback = termBook || bookOf(student);
        if (!fallback) return false;
        enrollment.bookCode = fallback;
        report.enrollmentsFilled += 1;
        changed = true;
        return true;
      };

      terms.forEach(row => {
        const termId = text(row && row.termId);
        if (!termId) return;
        const existing = enrollments.find(item => item.termId === termId);
        if (!existing) {
          const created = enrollmentFromTermRow(row, student, sid);
          if (!created) return;
          if (!created.bookCode) {
            created.bookCode = resolveBook(student, termId) || bookOf(student);
          }
          enrollments.push(created);
          report.enrollmentsCreated += 1;
          changed = true;
        } else if (!existing.bookCode) {
          const rowBook = bookOf(row) || resolveBook(student, termId) || bookOf(student);
          if (rowBook) {
            existing.bookCode = rowBook;
            report.enrollmentsFilled += 1;
            changed = true;
          }
        }
      });

      if (activeTermId && !enrollments.some(row => row.termId === activeTermId)) {
        const activeBook = resolveBook(student, activeTermId) || bookOf(student);
        if (activeBook) {
          enrollments.push({
            id: enrollmentId(sid, activeTermId),
            type: 'enrollment',
            studentId: sid,
            termId: activeTermId,
            cohortId: text(student.enrolmentBatch || student.originalBatchYear || student.batchYear),
            groupRef: text(student.classGroup || student.batchYear),
            bookCode: activeBook,
            attemptNo: 1,
            status: text(student.status) || 'نشط',
            createdAt: text(student.enrollmentDate || student.createdAt)
          });
          report.enrollmentsCreated += 1;
          changed = true;
        }
      }

      if (!enrollments.length) {
        const fallbackTermId = activeTermId || text(student.enrolmentTermId) || text(catalog[0] && catalog[0].id);
        const book = bookOf(student) || resolveBook(student, fallbackTermId);
        if (fallbackTermId && book) {
          enrollments.push({
            id: enrollmentId(sid, fallbackTermId),
            type: 'enrollment',
            studentId: sid,
            termId: fallbackTermId,
            cohortId: text(student.enrolmentBatch || student.originalBatchYear || student.batchYear),
            groupRef: text(student.classGroup || student.batchYear),
            bookCode: book,
            attemptNo: 1,
            status: text(student.status) || 'نشط',
            createdAt: text(student.enrollmentDate || student.createdAt)
          });
          report.enrollmentsCreated += 1;
          changed = true;
        }
      }

      enrollments.forEach(enrollment => {
        if (enrollment.bookCode) return;
        if (!fillBook(enrollment)) {
          const fallbackTermId = enrollment.termId;
          const resolved = resolveBook(student, fallbackTermId);
          if (resolved) {
            enrollment.bookCode = resolved;
            report.enrollmentsFilled += 1;
            changed = true;
          }
        }
      });

      const storedBook = bookOf(student);
      const activeEnrollment = enrollments.find(row => row.termId === activeTermId && row.bookCode)
        || enrollments.find(row => row.bookCode);
      if (!storedBook && activeEnrollment) changed = true;
      if (!changed) return student;

      const next = {
        ...student,
        academicTerms: terms,
        enrollments
      };
      if (!storedBook && activeEnrollment) {
        next.studyBook = activeEnrollment.bookCode;
        if (!text(student.class)) next.class = activeEnrollment.bookCode;
      }
      report.migrated += 1;
      const updates = {};
      if (student.academicTerms !== next.academicTerms) updates.academicTerms = next.academicTerms;
      if (student.enrollments !== next.enrollments) updates.enrollments = next.enrollments;
      if (next.studyBook !== student.studyBook) updates.studyBook = next.studyBook;
      if (next.class !== student.class) updates.class = next.class;
      changedStudents.push({ id: sid, updates });
      return next;
    });

    report.withoutBook = studentsWithoutBook(migrated, { activeTermId }).length;
    return { ok: true, students: migrated, changedStudents, report };
  }

  return {
    ENROLLMENT_EXISTS,
    ENROLLMENT_BOOK_MISSING,
    ENROLLMENT_INVALID,
    enrollmentId,
    enrollmentKey,
    termIdOf,
    bookOf,
    enrollmentsOf,
    enrollmentsFromTerms,
    hasEnrollment,
    bookFor,
    checkStudent,
    assertStudent,
    assertUniqueList,
    createEnrollment,
    addEnrollment,
    syncEnrollmentBook,
    repeatBook,
    bootstrapStudent,
    studentsWithoutBook,
    migrateStudents
  };
})();
