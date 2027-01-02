/* ============================================================
   UNIFIED APPROVAL CENTER SERVICE (المرحلة 4)
   ============================================================ */
const ApprovalCenter = (() => {
  const STATUSES = ['draft', 'submitted', 'returned', 'approved', 'rejected', 'cancelled'];
  const TERMINAL_STATUSES = new Set(['approved', 'rejected', 'cancelled']);

  function makeId(prefix = 'apr') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  /* الكتابة تُعيد وعدها: من يرفع طلباً يجب أن يعرف هل وصل أم لا.
     لا نُسقط الخطأ هنا؛ الإسقاط هو ما جعل الطلب يبدو مرسلاً وهو لم يُرسل. */
  function persistDocSafe(collectionName, docId, data) {
    try {
      if (typeof db !== 'undefined' && typeof doc === 'function' && typeof setDoc === 'function' && collectionName && docId) {
        return Promise.resolve(setDoc(doc(db, collectionName, String(docId)), data, { merge: true }));
      }
    } catch (error) {
      return Promise.reject(error);
    }
    return Promise.resolve(null);
  }

  /* رسالة صادقة لكل حالة: مرفوض من القواعد، أو تعذّر الوصول، أو غير معروف */
  function describeWriteError(error) {
    const code = String(error?.code || '').replace('firestore/', '');
    if (code === 'permission-denied') return 'لم يُرسل الطلب: صلاحياتك لا تسمح برفعه إلى مركز الاعتمادات.';
    if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'network-request-failed') {
      return 'تعذّر الوصول إلى الخادم. لم يُتأكد وصول الطلب.';
    }
    if (code === 'failed-precondition') return 'لم يُرسل الطلب: بياناته غير مقبولة من الخادم.';
    return 'لم يُرسل الطلب. تحقق من الاتصال وصلاحياتك ثم أعد المحاولة.';
  }

  /* وعود الكتابة لكل طلب، حتى تسأل الواجهة: هل وصل؟ */
  const writePromises = new Map();

  /* تطبيق القرار على الهدف. يعيد { applied, write } حيث write وعد الحفظ الفعلي
     الذي يُنتظر قبل إعلان القرار: قرار لم يصل لا يجوز أن يبدو منفذاً.
     يرمي خطأً إذا تعذّر التطبيق، فيبقى الطلب مفتوحاً. */
  function applyDecisionToTarget(request, decision, actor, reason, nowIso) {
    if (!request || typeof AppData === 'undefined') return { applied: false, write: null };
    const actorName = actor?.data?.name || 'الأب الكاهن';
    const snap = request.payloadSnapshot || {};
    const target = request.targetRef || {};
    const approved = decision === 'approved';

    /* طلب تصحيح سجل معتمد: القرار لا يكتب السجل، بل يفتحه. الأب الكاهن
       يصحّح بعدها من شاشته، فيبقى للتصحيح مسار واحد وسجل واحد. */
    if (request.operationType === 'correction_request') {
      if (!approved) return { applied: false, write: null, summary: 'طلب التصحيح مرفوض، ولم يتغير شيء' };
      const area = String(snap.area || target.area || '');
      const studentId = String(snap.studentId || target.studentId || '');
      const termId = String(snap.termId || target.termId || '');
      /* النوتة ليست مقفلة على الأب: تُصحَّح من شاشته بلا فتح، فالقرار يقرّ التصحيح فقط */
      if (area === 'spiritual_note') {
        return { applied: true, write: null, summary: 'النوتة تُصحَّح من شاشة الأب الكاهن مباشرة' };
      }
      if (!studentId || !termId) throw new Error('طلب التصحيح بلا دارس أو ترم محدد، فلا يمكن فتح السجل.');
      if (typeof ResultEngine === 'undefined' || typeof ResultEngine.reopenAfterCorrection !== 'function') {
        throw new Error('مسار إرجاع النتيجة غير متاح الآن، لم يُطبَّق القرار.');
      }
      const student = (AppData.students || []).find(item => String(item.id) === studentId);
      if (!student) throw new Error('الدارس غير موجود، لم يُطبَّق القرار.');
      const reason = `فتح سجل للتصحيح بطلب ${request.id}${snap.what ? `: ${snap.what}` : ''}`;
      const write = ResultEngine.reopenAfterCorrection(student, termId, actor?.data || actor, { reason });
      return { applied: true, write, summary: 'فُتح سجل الترم للتصحيح، ويرجع للاعتماد بعد التصحيح' };
    }

    if (request.operationType === 'graduation' || request.operationType === 'student_completion') {
      const studentId = String(snap.studentId || target.id || target.studentId || '');
      if (!approved) return { applied: false, write: null };
      if (!studentId) throw new Error('طلب التخرج بلا دارس محدد، فلا يمكن تطبيقه.');
      /* نفس مسار اعتماد التخرج القائم: يضبط حالة الدارس ويكتب سجل الخريج ويغلق الطلب */
      if (typeof Graduates === 'undefined' || typeof Graduates.approveGraduation !== 'function') {
        throw new Error('مسار اعتماد التخرج غير متاح الآن، لم يُطبَّق القرار.');
      }
      const result = Graduates.approveGraduation(studentId, actor, reason || '');
      const writes = [];
      if (typeof DB !== 'undefined' && DB) {
        if (result?.record && typeof DB.saveGraduate === 'function') {
          writes.push(Promise.resolve(DB.saveGraduate(result.record)));
        }
        if (result?.student && typeof DB.updateStudent === 'function') {
          writes.push(Promise.resolve(DB.updateStudent(result.student.id, {
            status: 'متخرج',
            isGraduate: true,
            completedBooks: result.student.completedBooks,
            graduationApprovedAt: result.student.graduationApprovedAt,
            graduationApprovedBy: result.student.graduationApprovedBy,
            graduationCycle: result.student.graduationCycle
          })));
        }
      }
      return { applied: true, write: writes.length ? Promise.all(writes) : null, summary: 'تم تحويل الدارس إلى خريج وحفظ سجل الخريج' };
    }

    if (request.operationType === 'exam_schedule') {
      if (!approved) return { applied: false, write: null };
      if (typeof ExamSchedule === 'undefined' || typeof ExamSchedule.approve !== 'function') {
        throw new Error('مسار جدول الامتحانات غير متاح الآن، لم يُطبَّق القرار.');
      }
      const termId = String(snap.termId || target.termId || '');
      const bookId = String(snap.bookId || target.bookId || '');
      const version = Number(snap.version || target.version || 0);
      if (!termId || !bookId || !version) throw new Error('طلب الجدول بلا ترم أو كتاب أو إصدار محدد.');
      const existing = ExamSchedule.versionsFor(termId, bookId).find(v => Number(v.version) === version);
      if (existing && existing.status === 'approved') return { applied: true, write: null, summary: 'الجدول معتمد بالفعل' };
      const result = ExamSchedule.approve(termId, bookId, actor, { version, reason, requestId: request.id });
      return { applied: true, write: result.write, summary: `اعتُمد جدول الامتحانات v${version} ونُشر على دارسي الكتاب` };
    }

    if (request.operationType === 'term_settings_midterm') {
      if (!approved) return { applied: false, write: null };
      if (typeof TermSettings === 'undefined' || typeof TermSettings.approve !== 'function') {
        throw new Error('مسار إعدادات الترم غير متاح الآن، لم يُطبَّق القرار.');
      }
      const termId = String(snap.termId || target.termId || '');
      const version = Number(snap.version || target.version || 0);
      if (!termId || !version) throw new Error('طلب تعديل الإعدادات بلا ترم أو إصدار محدد.');
      const existing = TermSettings.versionsFor(termId).find(v => Number(v.version) === version);
      if (existing && existing.status === 'approved') {
        return { applied: true, write: null, summary: 'الإصدار معتمد بالفعل' };
      }
      /* القرار محفوظ في مستنده قبل الأثر (reviewRequest)، فيُربط سجل التغيير بالطلب */
      const result = TermSettings.approve(termId, actor, { version, reason, requestId: request.id });
      return { applied: true, write: result.write, summary: `اعتُمد إصدار إعدادات الترم ${version} وسرى على دارسي الكتاب` };
    }

    if (request.operationType === 'spiritual_note_monthly' || target.collection === 'visitation_notes') {
      const noteIds = Array.isArray(snap.noteIds) ? snap.noteIds.map(String) : [];
      const notes = (AppData.visitationNotes || []).filter(n =>
        noteIds.length
          ? noteIds.includes(String(n.id))
          : (n.type === 'spiritualDaily' && String(n.studentId) === String(snap.studentId || target.studentId) && String(n.noteDate || '').startsWith(String(snap.month || target.month || '')))
      );
      if (!notes.length) throw new Error('لم يُعثر على سجلات النوتة المطلوبة، لم يُطبَّق القرار.');
      const nextReviewStatus = approved ? 'approved' : 'draft';
      /* الحالة قبل التغيير تُقرأ أولًا: بعد الختم لا يعرف السجل من أين جاء */
      const beforeStatus = new Map(notes.map(note => [String(note.id), note.reviewStatus || 'draft']));
      const writes = [];
      const undo = [];
      notes.forEach(note => {
        const prev = { reviewStatus: note.reviewStatus, reviewedBy: note.reviewedBy, reviewedAt: note.reviewedAt };
        undo.push(() => Object.assign(note, prev));
        note.reviewStatus = nextReviewStatus;
        note.reviewedBy = actorName;
        note.reviewedAt = nowIso;
        if (reason) note.reviewNote = reason;
        if (typeof DB !== 'undefined' && typeof DB.updateVisitationNote === 'function' && note.id) {
          writes.push(Promise.resolve(DB.updateVisitationNote(note.id, {
            reviewStatus: nextReviewStatus,
            reviewedBy: actorName,
            reviewedAt: nowIso,
            ...(reason ? { reviewNote: reason } : {})
          })));
        }
      });
      /* القرار المعتمد يترك سجل تغيير كالطريق المباشر: نفس الشكل، ونفس الخطوات،
         وrequestId يربطه بالطلب الذي قرره الأب الكاهن. */
      const recordWrite = approved && typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.write === 'function'
        ? () => ChangeRecord.write({
          area: 'spiritual_note_monthly',
          path: 'approved',
          approvalPath: request.approvalPath || 'two_stage',
          requestId: request.id,
          reason,
          target: {
            collection: 'students',
            docId: String(snap.studentId || target.studentId || ''),
            label: `${snap.studentName || snap.studentId || target.studentId || ''} — ${snap.month || target.month || ''}`
          },
          steps: notes.map(note => ({
            field: `visitation_notes/${note.id}.reviewStatus`,
            before: beforeStatus.get(String(note.id)) || 'draft',
            after: 'approved'
          }))
        }, actor)
        : null;
      const stamped = writes.length ? Promise.all(writes) : Promise.resolve(null);
      return {
        applied: true,
        write: recordWrite ? stamped.then(() => recordWrite()) : stamped,
        undo,
        summary: `تم تحديث ${notes.length} سجل نوتة`
      };
    }

    /* exam_result وcoursework_batch: لا شاشة تُنشئ هذين النوعين اليوم، والاختبارات
       (approval-lifecycle وPhase 2) تحمي أثرهما. يبقيان ولا يُوصَلان بشاشة: الدرجة
       تصل الحقل نفسه من شاشة النتائج عبر بوابتها (حساب ثم اعتماد، مع حارس يرفض
       نتيجة تغيّرت سجلاتها)، ففتح مسار ثانٍ من المركز يعطي الحقل طريقين يتناقضان
       في أول استخدام خاطئ. توحيد المسارين عمل يناير، لا ديسمبر. */
    if (request.operationType === 'exam_result' || target.collection === 'exams') {
      const examIds = Array.isArray(snap.examIds)
        ? snap.examIds.map(String)
        : [String(snap.examId || target.examId || '')].filter(Boolean);
      const nextResultStatus = approved ? 'approved' : decision === 'returned' ? 'correction_requested' : 'under_review';
      const changed = [];
      const undo = [];
      (AppData.exams || []).forEach(exam => {
        const prev = { resultStatus: exam.resultStatus, status: exam.status, reviewedBy: exam.reviewedBy, reviewedAt: exam.reviewedAt };
        undo.push(() => Object.assign(exam, prev));
        if (!examIds.includes(String(exam.id))) return;
        exam.resultStatus = nextResultStatus;
        if (approved) exam.status = 'معتمدة';
        exam.reviewedBy = actorName;
        exam.reviewedAt = nowIso;
        if (reason) exam.reviewNote = reason;
        changed.push(exam);
      });
      if (!changed.length) throw new Error('لم يُعثر على نتائج الامتحان المطلوبة، لم يُطبَّق القرار.');
      const write = (typeof DB !== 'undefined' && typeof DB.saveExamsBulk === 'function')
        ? Promise.resolve(DB.saveExamsBulk(changed))
        : null;
      return { applied: true, write, undo, summary: `تم تحديث ${changed.length} نتيجة` };
    }

    if (request.operationType === 'coursework_batch' || target.collection === 'evaluations') {
      const evalIds = Array.isArray(snap.evaluationIds)
        ? snap.evaluationIds.map(String)
        : [String(snap.evaluationId || target.evaluationId || '')].filter(Boolean);
      const nextEvalStatus = approved ? 'approved' : decision === 'returned' ? 'correction_requested' : 'under_review';
      const changed = [];
      const undo = [];
      (AppData.evaluations || []).forEach(ev => {
        const prev = { reviewStatus: ev.reviewStatus, reviewedBy: ev.reviewedBy, reviewedAt: ev.reviewedAt };
        undo.push(() => Object.assign(ev, prev));
        if (!evalIds.includes(String(ev.id))) return;
        ev.reviewStatus = nextEvalStatus;
        ev.reviewedBy = actorName;
        ev.reviewedAt = nowIso;
        if (reason) ev.reviewNote = reason;
        changed.push(ev);
      });
      if (!changed.length) throw new Error('لم يُعثر على تقييمات أعمال السنة المطلوبة، لم يُطبَّق القرار.');
      const write = (typeof DB !== 'undefined' && typeof DB.saveEvaluationsBulk === 'function')
        ? Promise.resolve(DB.saveEvaluationsBulk(changed))
        : null;
      return { applied: true, write, undo, summary: `تم تحديث ${changed.length} تقييم` };
    }

    /* exception_case: لا يوجد في النظام أي مسار يغيّر بيانات الدارس بناءً على هذا التصعيد؛
       أثره الحقيقي هو القرار المسجَّل نفسه (سطر التدقيق وإشعار مقدم الطلب) أدناه. */
    return { applied: false, write: null };
  }

  function getUserUid(user) {
    return user?.data?.uid || user?.uid || user?.data?.id || '';
  }

  function canonicalStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
    const keys = Object.keys(value).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
  }

  function computePayloadHash(payload) {
    const str = canonicalStringify(payload || {});
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a_${(hash >>> 0).toString(16)}`;
  }

  function canReviewRequest(actor, request) {
    if (!actor || actor.type === 'student' || !request) return false;
    const actorUid = getUserUid(actor);
    if (actorUid && request.requesterUid && String(actorUid) === String(request.requesterUid)) {
      return false; // لا يعتمد مقدم الطلب طلبه بنفسه
    }
    const data = actor.data || {};
    if (typeof Helpers !== 'undefined' && Helpers.isFatherPriest(data)) return true;
    if (typeof AuthorizationEngine !== 'undefined' && typeof AppData !== 'undefined') {
      const delegations = (AppData.backupDelegations || []).filter(d => String(d.uid || d.delegateUid) === String(actorUid));
      if (AuthorizationEngine.hasFinalApproval(delegations, request.scope || {})) return true;
    }
    return false;
  }

  function submitRequest(actor, input = {}) {
    if (!actor || actor.type === 'student') {
      throw new Error('غير مصرح للدارس بتقديم طلب اعتماد.');
    }
    const nowIso = new Date().toISOString();
    const snapshot = input.payloadSnapshot || {};
    const submittedHash = computePayloadHash(snapshot);
    const requesterUid = getUserUid(actor);
    /* منع التكرار: نفس المقدّم ونفس العملية ونفس الهدف ونفس المحتوى وطلب ما زال مفتوحاً
       ⇒ نعيد الطلب القائم بدل إنشاء طلب ثانٍ عند الضغط مرتين أو بعد إعادة التحميل. */
    const existing = (typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : []).find(r =>
      String(r.requesterUid) === String(requesterUid)
      && String(r.operationType) === String(input.operationType || 'general')
      && JSON.stringify(r.targetRef || null) === JSON.stringify(input.targetRef || null)
      && String(r.submittedHash) === String(submittedHash)
      && !TERMINAL_STATUSES.has(r.status)
    );
    if (existing) return existing;
    const request = {
      id: makeId('apr'),
      operationType: input.operationType || 'general',
      operationLabel: input.operationLabel || 'طلب اعتماد',
      requesterUid: getUserUid(actor),
      requesterName: actor?.data?.name || 'مسؤول',
      senderUnit: input.senderUnit || 'إدارة الخدمة',
      scope: input.scope || {},
      targetRef: input.targetRef || null,
      payloadSnapshot: JSON.parse(JSON.stringify(snapshot)),
      submittedHash,
      previousReviewNote: input.previousReviewNote || '',
      submittedAt: nowIso,
      status: 'submitted',
      finalDecision: null,
      decisionReason: '',
      decidedAt: null,
      decidedByUid: null
    };
    const historyEntry = {
      id: makeId('aph'),
      requestId: request.id,
      action: 'submitted',
      previousStatus: 'draft',
      nextStatus: 'submitted',
      actorUid: request.requesterUid,
      actorName: request.requesterName,
      reason: 'إرسال الطلب للاعتماد',
      createdAt: nowIso
    };
    if (typeof AppData !== 'undefined') {
      AppData.approvalRequests = [request, ...(AppData.approvalRequests || [])];
      AppData.approvalHistory = [historyEntry, ...(AppData.approvalHistory || [])];
    }
    /* الطلب أولاً، وسجل القرار بعده فقط: لا نكتب سطر تدقيق لطلب لم يصل.
       وإن رُفض الطلب أو تعذّر وصوله نتراجع عن الإضافتين المحليتين كي لا يظهر
       في الطابور طلب لم يُرسل. */
    const write = persistDocSafe('approvalRequests', request.id, request)
      .then(() => persistDocSafe('approvalHistory', historyEntry.id, historyEntry))
      .then(() => 'saved')
      .catch(error => {
        if (typeof AppData !== 'undefined') {
          AppData.approvalRequests = (AppData.approvalRequests || []).filter(r => r.id !== request.id);
          AppData.approvalHistory = (AppData.approvalHistory || []).filter(h => h.id !== historyEntry.id);
        }
        const failure = new Error(describeWriteError(error));
        failure.code = error?.code || 'approval-send-failed';
        failure.cause = error;
        throw failure;
      });
    write.catch(() => {});
    writePromises.set(request.id, write);
    return request;
  }

  /* نتيجة الإرسال: {state:'saved'} أو {state:'pending'} (محفوظ على الجهاز ولم يتأكد وصوله)،
     أو رفض بخطأ يحمل سبباً مفهوماً. لا يقلب الرفض إلى صمت أبداً. */
  function whenSaved(requestId, options = {}) {
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 6000;
    const write = writePromises.get(requestId);
    if (!write) return Promise.resolve({ state: 'saved' });
    /* رفض متأخر بعد إعلان «لم يتأكد وصوله»: لا يبقى صامتاً */
    const reportLateFailure = () => write.catch(error => {
      if (typeof showToast === 'function') showToast(error.message || 'تعذّر إرسال الطلب', 'error');
      if (typeof renderApp === 'function') renderApp();
    });
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      reportLateFailure();
      return Promise.resolve({ state: 'pending' });
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = typeof setTimeout === 'function'
        ? setTimeout(() => { if (!settled) { settled = true; reportLateFailure(); resolve({ state: 'pending' }); } }, timeoutMs)
        : null;
      write.then(
        () => { if (settled) return; settled = true; if (timer) clearTimeout(timer); resolve({ state: 'saved' }); },
        error => { if (settled) return; settled = true; if (timer) clearTimeout(timer); reject(error); }
      );
    });
  }

  /* حالات العرض الثلاث لرفع الطلب، حتى تتكلم كل شاشة بلغة واحدة */
  function sendOutcomeMessage(result) {
    if (!result || result.state === 'saved') return { type: 'success', text: '📤 تم إرسال الطلب إلى مركز اعتمادات الأب الكاهن' };
    return { type: 'warning', text: '📥 الطلب محفوظ على جهازك ولم يتأكد وصوله بعد. سيُرسل تلقائياً عند عودة الاتصال.' };
  }

  function reviewRequest({ requestId, actor, decision, reason = '', currentDataSnapshot = null }) {
    const validDecisions = ['approved', 'rejected', 'returned'];
    if (!validDecisions.includes(decision)) {
      throw new Error('قرار غير صالح.');
    }
    const requests = typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : [];
    const req = requests.find(r => r.id === requestId);
    if (!req) throw new Error('طلب الاعتماد غير موجود.');
    if (!canReviewRequest(actor, req)) {
      throw new Error('غير مصرح لك باعتماد أو رفض هذا الطلب.');
    }
    if (TERMINAL_STATUSES.has(req.status)) {
      throw new Error('تم البت في هذا الطلب مسبقاً ولا يمكن تنفيذ اعتماد مكرر.');
    }
    if ((decision === 'rejected' || decision === 'returned') && !String(reason || '').trim()) {
      throw new Error('يجب إدخال سبب واضح عند الرفض أو الإعادة للمراجعة.');
    }
    /* تغيير بعد بدء الترم لا يُعتمد بلا سبب مكتوب: إما في الطلب أو مع القرار */
    if (decision === 'approved' && isPostTermStartChange(req)
      && !String(reason || '').trim() && !changeReasonOf(req)) {
      throw new Error('تغيير بعد بدء الترم يتطلب سبب تغيير مكتوبًا قبل الاعتماد.');
    }
    if (decision === 'approved') {
      const conflict = findConflict(req);
      if (conflict) throw new Error(conflict.message);
    }
    if (decision === 'approved' && currentDataSnapshot !== null) {
      const currentHash = computePayloadHash(currentDataSnapshot);
      if (currentHash !== req.submittedHash) {
        throw new Error('تغيرت البيانات بعد إرسال الطلب؛ يلزم إعادة المراجعة قبل الاعتماد.');
      }
    }

    const nowIso = new Date().toISOString();
    const prevStatus = req.status;
    /* الأثر أولاً: إن تعذّر تطبيق القرار لا يُكتب قرار ولا يبدو منفذاً */
    const effect = applyDecisionToTarget(req, decision, actor, String(reason || '').trim(), nowIso);
    req.status = decision;
    req.finalDecision = decision;
    req.decisionReason = String(reason || '').trim();
    req.decidedAt = nowIso;
    req.decidedByUid = getUserUid(actor);

    const historyEntry = {
      id: makeId('aph'),
      requestId: req.id,
      action: decision,
      previousStatus: prevStatus,
      nextStatus: decision,
      actorUid: req.decidedByUid,
      actorName: actor?.data?.name || 'الأب الكاهن',
      reason: req.decisionReason,
      createdAt: nowIso
    };
    if (typeof AppData !== 'undefined') {
      AppData.approvalHistory = [historyEntry, ...(AppData.approvalHistory || [])];
      AppData.sensitiveAuditLogs = [{
        id: makeId('aud'),
        action: `approval_${decision}`,
        requestId: req.id,
        operationType: req.operationType,
        actorUid: req.decidedByUid,
        actorName: actor?.data?.name || 'الأب الكاهن',
        reason: req.decisionReason,
        createdAt: nowIso
      }, ...(AppData.sensitiveAuditLogs || [])];
      if (req.requesterUid) {
        const notif = {
          id: makeId('notif'),
          entityType: 'approval_request',
          sourceId: req.id,
          recipientUid: req.requesterUid,
          title: `تحديث طلب الاعتماد: ${req.operationLabel}`,
          message: `الحالة الجديدة: ${decision}${req.decisionReason ? ` — ${req.decisionReason}` : ''}`,
          createdAt: nowIso,
          readAt: null,
          status: 'unread'
        };
        /* يُحفظ قبل أن يظهر: لا إشعار على الشاشة بلا مستند */
        const push = (typeof DB !== 'undefined' && typeof DB.pushNotifications === 'function')
          ? DB.pushNotifications([notif]).catch(() => null)
          : Promise.resolve(null);
        push.catch(() => {});
      }
    }
    /* القرار يُحفظ قبل الأثر: سجل التغيير على مسار الاعتماد تشترط قاعدته أن
       الطلب مُبتّ فيه باسم هذا القارئ (decidedByUid == request.auth.uid)، فلا
       يمكن كتابته قبل حفظ القرار — وكان تأجيل حفظ القرار يُفشل السجل كله.
       وإن تعذّر الأثر بعدها يُعاد الطلب مفتوحًا في القاعدة ويُلغى أثره المحلي. */
    const write = persistDocSafe('approvalRequests', req.id, req)
      .then(() => (effect?.write ? Promise.resolve(effect.write) : null))
      .then(() => persistDocSafe('approvalHistory', historyEntry.id, historyEntry))
      .then(() => 'saved')
      .catch(error => {
        /* لم يصل القرار: يُعاد الطلب مفتوحاً في القاعدة وفي الذاكرة */
        req.status = prevStatus;
        req.finalDecision = null;
        req.decidedAt = null;
        req.decidedByUid = null;
        persistDocSafe('approvalRequests', req.id, req).catch(() => {});
        if (typeof AppData !== 'undefined') {
          AppData.approvalHistory = (AppData.approvalHistory || []).filter(h => h.id !== historyEntry.id);
        }
        if (Array.isArray(effect?.undo)) effect.undo.forEach(fn => { try { fn(); } catch (_) {} });
        const failure = new Error(describeWriteError(error).replace('لم يُرسل الطلب', 'لم يُحفظ القرار'));
        failure.code = error?.code || 'approval-decision-failed';
        failure.cause = error;
        throw failure;
      });
    write.catch(() => {});
    writePromises.set(req.id, write);
    return { request: req, historyEntry, effect };
  }

  function getPendingRequests() {
    const list = typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : [];
    return list.filter(r => r.status === 'submitted');
  }

  function handleUiDecision(requestId, decision) {
    const user = typeof State !== 'undefined' ? State.currentUser : null;
    let reason = '';
    if (decision === 'rejected' || decision === 'returned') {
      reason = typeof prompt === 'function' ? (prompt('أدخل سبب القرار / الملاحظات:') || '') : '';
      if (!reason.trim()) {
        if (typeof showToast === 'function') showToast('السبب إلزامي للرفض أو الإعادة للمراجعة', 'error');
        return;
      }
    }
    let result;
    try {
      result = reviewRequest({ requestId, actor: user, decision, reason });
    } catch (e) {
      if (typeof showToast === 'function') showToast(e.message, 'error');
      return;
    }
    if (typeof renderApp === 'function') renderApp();
    /* القرار لا يُعلن قبل تأكيد الحفظ: قرار لم يصل لا يجوز أن يبدو منفذاً */
    whenSaved(result.request.id).then(outcome => {
      if (typeof showToast !== 'function') return;
      if (outcome.state === 'saved') {
        showToast(result.effect?.summary ? `✅ ${result.effect.summary}` : '✅ تم تسجيل القرار وتحديث السجل');
      }
      else showToast('📥 تم تسجيل القرار على جهازك ولم يتأكد وصوله بعد. سيُرسل عند عودة الاتصال.', 'warning');
    }).catch(error => {
      if (typeof showToast === 'function') showToast(error.message || 'تعذّر حفظ القرار', 'error');
      if (typeof renderApp === 'function') renderApp();
    });
  }

  /* السحب: من أرسل الطلب يستعيده ما دام لم يُبتّ فيه. بلا هذا الطريق يبقى طلب أُرسل
     بالخطأ في طابور الأب الكاهن إلى الأبد. السحب لا يمحو أثرًا: يُكتب له سطر في سجل
     القرارات كما يُكتب للاعتماد والرفض، والحالة تصير cancelled — وهي حالة نهائية. */
  function canWithdrawRequest(actor, request) {
    if (!actor || !request) return false;
    if (String(actor.type || '') === 'student') return false;
    if (TERMINAL_STATUSES.has(String(request.status || ''))) return false;
    if (!['draft', 'submitted'].includes(String(request.status || ''))) return false;
    const uid = getUserUid(actor);
    return Boolean(uid) && String(request.requesterUid || '') === String(uid);
  }

  function withdrawRequest({ requestId, actor, reason = '' } = {}) {
    const requests = typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : [];
    const req = requests.find(r => r.id === requestId);
    if (!req) throw new Error('طلب الاعتماد غير موجود.');
    if (!canWithdrawRequest(actor, req)) {
      throw new Error('لا يمكن سحب هذا الطلب: إما أن القرار اتُّخذ فيه، أو أنك لست من أرسله.');
    }
    const nowIso = new Date().toISOString();
    const prev = {
      status: req.status, finalDecision: req.finalDecision, decisionReason: req.decisionReason,
      decidedAt: req.decidedAt, decidedByUid: req.decidedByUid
    };
    const historyEntry = {
      id: makeId('aph'),
      requestId: req.id,
      action: 'withdrawn',
      previousStatus: prev.status,
      nextStatus: 'cancelled',
      actorUid: getUserUid(actor),
      actorName: actor?.data?.name || 'مقدم الطلب',
      reason: String(reason || '').trim() || 'سحب الطلب قبل البت فيه',
      createdAt: nowIso
    };
    req.status = 'cancelled';
    req.finalDecision = 'cancelled';
    req.decisionReason = String(reason || '').trim();
    req.decidedAt = nowIso;
    req.decidedByUid = getUserUid(actor);
    if (typeof AppData !== 'undefined') {
      AppData.approvalHistory = [historyEntry, ...(AppData.approvalHistory || [])];
    }
    const write = persistDocSafe('approvalRequests', req.id, req)
      .then(() => persistDocSafe('approvalHistory', historyEntry.id, historyEntry))
      .then(() => 'saved')
      .catch(error => {
        /* لم يصل السحب: يعود الطلب كما كان ويُسقط سطر السجل، فلا يبدو مسحوبًا وهو في الطابور */
        Object.assign(req, prev);
        if (typeof AppData !== 'undefined') {
          AppData.approvalHistory = (AppData.approvalHistory || []).filter(h => h.id !== historyEntry.id);
        }
        const failure = new Error(describeWriteError(error).replace('لم يُرسل الطلب', 'لم يُسحب الطلب'));
        failure.code = error?.code || 'approval-withdraw-failed';
        failure.cause = error;
        throw failure;
      });
    write.catch(() => {});
    writePromises.set(req.id, write);
    return { request: req, historyEntry };
  }

  function handleUiWithdraw(requestId) {
    const user = typeof State !== 'undefined' ? State.currentUser : null;
    const reason = typeof prompt === 'function' ? (prompt('سبب سحب الطلب (اختياري):') || '') : '';
    let result;
    try {
      result = withdrawRequest({ requestId, actor: user, reason });
    } catch (e) {
      if (typeof showToast === 'function') showToast(e.message, 'error');
      return;
    }
    if (typeof renderApp === 'function') renderApp();
    whenSaved(result.request.id).then(outcome => {
      if (typeof showToast !== 'function') return;
      if (outcome.state === 'saved') showToast('↩️ تم سحب الطلب، وسُجّل في سجل القرارات');
      else showToast('📥 تم السحب على جهازك ولم يتأكد وصوله بعد. سيُرسل عند عودة الاتصال.', 'warning');
    }).catch(error => {
      if (typeof showToast === 'function') showToast(error.message || 'تعذّر سحب الطلب', 'error');
      if (typeof renderApp === 'function') renderApp();
    });
  }

  /* بحث مركز الاعتمادات: بالنوع وبما يسمّيه الطلب (دارس، مستند، ترم، كتاب، شهر) لا بالعنوان وحده */
  function searchRequests(requests, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return requests;
    const statusLabels = {
      draft: 'مسودة', submitted: 'بانتظار الاعتماد',
      returned: 'يحتاج تعديل', approved: 'تم الاعتماد', rejected: 'مرفوض', cancelled: 'ملغي'
    };
    const terms = q.split(/\s+/).filter(Boolean);
    return requests.filter(r => {
      const ref = r.targetRef || {};
      const haystack = [
        r.id, r.operationType, r.operationLabel, r.requesterName, r.requesterRoleLabel,
        statusLabels[r.status] || r.status, r.status,
        ref.studentId, ref.studentName, ref.termId, ref.termLabel, ref.bookId, ref.studyBook,
        ref.collection, ref.month, ref.docId, ref.version, r.reason, r.changeReason
      ].filter(value => value !== undefined && value !== null).join(' ').toLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  }

  /* ملخص المركز: الشاشة ورأسها يقرآن الطلبات نفسها، فلا يختلف رقم عن رقم. */
  function centerSummary() {
    const requests = typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : [];
    const monthKey = new Date().toISOString().slice(0, 7);
    return {
      total: requests.length,
      pending: requests.filter(r => r.status === 'submitted'),
      returned: requests.filter(r => r.status === 'returned'),
      approvedThisMonth: requests.filter(r => r.status === 'approved' && String(r.decidedAt || '').slice(0, 7) === monthKey)
    };
  }

  /* ---------------- الطبقة الثالثة: تصنيف الطلب وفروقه وأثره ---------------- */
  const TYPE_META = {
    term_settings_midterm: { label: 'إعدادات الترم', icon: '📅' },
    exam_schedule: { label: 'جداول الامتحانات', icon: '🗓️' },
    spiritual_note_monthly: { label: 'النوتة الروحية', icon: '📔' },
    graduation: { label: 'التخرج', icon: '🎓' },
    student_completion: { label: 'اعتماد النتيجة', icon: '📘' },
    correction_request: { label: 'طلب تصحيح', icon: '✏️' },
    exception_case: { label: 'حالة استثنائية', icon: '⚖️' },
    exam_result: { label: 'نتائج الامتحانات', icon: '📝' },
    coursework_batch: { label: 'أعمال السنة', icon: '⚡' },
    general: { label: 'طلب عام', icon: '📋' }
  };
  const REQUESTER_ROLE_LABELS = {
    priest: 'الأب الكاهن', dev: 'مطوّر', developer: 'مطوّر',
    service_manager: 'أمين الخدمة', assistant_service_manager: 'الأمين المساعد',
    servant: 'خادم', admin: 'إدارة'
  };
  const escHtml = value => (typeof Helpers !== 'undefined' && typeof Helpers.escapeHtml === 'function' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const dateLabelOf = value => (value && typeof DateFmt !== 'undefined' ? DateFmt.arabic(value) : '');
  const todayIso = () => new Date().toISOString().slice(0, 10);

  function typeMeta(request) {
    const key = String(request?.operationType || 'general');
    return { key, ...(TYPE_META[key] || TYPE_META.general) };
  }
  function roleLabelOf(request) {
    const raw = request?.requesterRoleLabel || request?.requesterRole || '';
    return REQUESTER_ROLE_LABELS[String(raw).toLowerCase()] || raw || request?.senderUnit || 'مقدّم الطلب';
  }
  function effectiveDateOf(request) {
    const snap = request?.payloadSnapshot || {};
    const target = request?.targetRef || {};
    const direct = snap.effectiveDate || snap.effectiveFrom || snap.applyFrom || snap.startDate || target.effectiveDate || request?.effectiveDate || '';
    if (direct) return String(direct).slice(0, 10);
    /* لجدول الامتحانات: أول يوم في الجدول هو تاريخ السريان */
    const days = Array.isArray(snap.days) ? snap.days : [];
    const dates = days.map(day => String(typeof day === 'string' ? day : (day?.date || '')).slice(0, 10)).filter(Boolean).sort();
    return dates[0] || '';
  }
  function changeReasonOf(request) {
    const snap = request?.payloadSnapshot || {};
    return String(snap.changeReason || snap.reason || request?.changeReason || request?.reason || '').trim();
  }
  /* تغيير بعد بدء الترم: إعدادات ترم بدأ أو إصدار لاحق على إصدار معتمد */
  function isPostTermStartChange(request) {
    const type = String(request?.operationType || '');
    const snap = request?.payloadSnapshot || {};
    const version = Number(snap.version || request?.targetRef?.version || 0);
    if (type === 'term_settings_midterm') return snap.midTermChange !== false || version > 1;
    if (type === 'exam_schedule') return Boolean(snap.midTermChange) || version > 1;
    return false;
  }
  function daysBetween(fromIso, toIso) {
    const a = Date.parse(`${String(fromIso || '').slice(0, 10)}T00:00:00Z`);
    const b = Date.parse(`${String(toIso || '').slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }
  function urgencyOf(request) {
    const today = todayIso();
    const effective = effectiveDateOf(request);
    if (effective) {
      const diff = daysBetween(today, effective);
      if (diff !== null) {
        if (diff < 0) return { key: 'urgent', label: 'عاجل', tone: 'bad', note: 'تاريخ السريان فات — يحتاج قرارًا الآن' };
        if (diff <= 3) return { key: 'urgent', label: 'عاجل', tone: 'bad', note: diff === 0 ? 'يسري اليوم' : `يسري خلال ${diff} يوم` };
        if (diff <= 7) return { key: 'soon', label: 'قريب', tone: 'warn', note: `يسري خلال ${diff} يوم` };
        return { key: 'normal', label: 'عادي', tone: '', note: `يسري في ${effective}` };
      }
    }
    const age = daysBetween(String(request?.submittedAt || '').slice(0, 10), today);
    if (age !== null && age >= 3) return { key: 'urgent', label: 'عاجل', tone: 'bad', note: `معلّق منذ ${age} يوم` };
    if (age !== null && age >= 1) return { key: 'soon', label: 'قريب', tone: 'warn', note: `معلّق منذ ${age} يوم` };
    return { key: 'normal', label: 'عادي', tone: '', note: 'أُرسل اليوم' };
  }
  function scopeOf(request) {
    const type = String(request?.operationType || '');
    const snap = request?.payloadSnapshot || {};
    const target = request?.targetRef || {};
    const version = Number(snap.version || target.version || 0);
    if (type === 'term_settings_midterm' || target.collection === 'termSettings') {
      return { kind: 'term', termId: String(snap.termId || target.termId || ''), bookId: '', version };
    }
    if (type === 'exam_schedule' || target.collection === 'examSchedules') {
      return { kind: 'exam', termId: String(snap.termId || target.termId || ''), bookId: String(snap.bookId || target.bookId || ''), version };
    }
    return null;
  }
  /* منع التناقض: لا يُعتمد طلب قديم إذا اعتُمد إصدار أحدث على النطاق نفسه،
     أو إذا وُجد طلب أحدث لنفس النطاق ما زال بانتظار القرار. */
  function findConflict(request) {
    const scope = scopeOf(request);
    if (!scope || !scope.termId) return null;
    let approvedNewer = null;
    try {
      if (scope.kind === 'term' && typeof TermSettings !== 'undefined' && typeof TermSettings.versionsFor === 'function') {
        approvedNewer = (TermSettings.versionsFor(scope.termId) || []).find(v =>
          Number(v.version) > scope.version && ['approved', 'change_pending', 'scheduled'].includes(String(v.status || '')));
      } else if (scope.kind === 'exam' && scope.bookId && typeof ExamSchedule !== 'undefined' && typeof ExamSchedule.versionsFor === 'function') {
        approvedNewer = (ExamSchedule.versionsFor(scope.termId, scope.bookId) || []).find(v =>
          Number(v.version) > scope.version && String(v.status || '') === 'approved');
      }
    } catch (_) { approvedNewer = null; }
    if (approvedNewer) {
      return {
        code: 'newer_approved', version: Number(approvedNewer.version || 0),
        message: `اعتُمد إصدار أحدث (v${approvedNewer.version}) على النطاق نفسه؛ هذا الطلب أصبح قديمًا ولا يُعتمد.`
      };
    }
    const list = typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : [];
    const newer = list.find(other => {
      if (!other || String(other.id) === String(request.id)) return false;
      if (String(other.status) !== 'submitted') return false;
      if (String(other.operationType) !== String(request.operationType)) return false;
      const s = scopeOf(other);
      if (!s || s.kind !== scope.kind || s.termId !== scope.termId || s.bookId !== scope.bookId) return false;
      if (s.version > scope.version) return true;
      return s.version === scope.version && String(other.submittedAt || '') > String(request.submittedAt || '');
    });
    if (newer) {
      const s = scopeOf(newer);
      return {
        code: 'newer_request', requestId: newer.id, version: s.version,
        message: `يوجد طلب أحدث (v${s.version}) على النطاق نفسه بانتظار القرار؛ بتّ في الأحدث أولًا.`
      };
    }
    return null;
  }
  const FIELD_LABELS = {
    attendancePercent: 'نسبة الحضور', examEntryPercent: 'نسبة دخول الامتحان', spiritualPercent: 'النوتة الروحية',
    yearWorksPercent: 'أعمال السنة', totalWeeks: 'عدد أسابيع الترم', activeTermId: 'الترم النشط',
    effectiveDate: 'تاريخ السريان', reason: 'السبب'
  };
  function labelForField(field) {
    return FIELD_LABELS[field] || String(field || 'القيمة');
  }
  function formatCell(value) {
    if (value === undefined || value === null || value === '') return '—';
    if (Array.isArray(value)) return value.map(v => (typeof v === 'object' ? formatCell(v) : String(v))).join('، ');
    if (typeof value === 'object') {
      try { const text = JSON.stringify(value); return text.length > 140 ? `${text.slice(0, 137)}…` : text; } catch (_) { return '—'; }
    }
    return String(value);
  }
  /* جدول «قبل ← بعد»: قبل = القيمة المعتمدة السارية، بعد = القيمة المقترحة غير المعتمدة */
  function diffRowsOf(request) {
    const snap = request?.payloadSnapshot || {};
    if (Array.isArray(snap.changes) && snap.changes.length) {
      return snap.changes.map(change => ({
        label: change.label || labelForField(change.field),
        before: change.from ?? change.before ?? '',
        after: change.to ?? change.after ?? ''
      }));
    }
    const rows = [];
    const add = (label, before, after) => { if (after !== undefined && after !== null && after !== '') rows.push({ label, before, after }); };
    const type = String(request?.operationType || '');
    if (type === 'exam_schedule') {
      if (Array.isArray(snap.days) && snap.days.length) {
        add('أيام الجدول', '—', snap.days.map(d => (typeof d === 'string' ? d : `${d.date || ''} ${d.label || d.subject || ''}`.trim())).join('، '));
      }
      const rowCount = Array.isArray(snap.rows) ? snap.rows.length : 0;
      if (rowCount) add('صفوف الجدول', '—', rowCount);
      if (snap.resits !== undefined) add('الإعادة', '—', snap.resits);
      add('الإصدار', '—', snap.version);
    } else if (type === 'spiritual_note_monthly') {
      add('الشهر', '—', snap.month || request?.targetRef?.month);
      add('عدد سجلات النوتة', '—', snap.count ?? (Array.isArray(snap.noteIds) ? snap.noteIds.length : ''));
      add('الدارس', '—', snap.studentName || snap.studentId || request?.targetRef?.studentId);
    } else if (type === 'graduation' || type === 'student_completion') {
      add('الدارس', '—', snap.studentName || snap.studentId || request?.targetRef?.studentId || request?.targetRef?.id);
      if (snap.cycle !== undefined) add('الدورة', '—', snap.cycle);
      if (Array.isArray(snap.books)) add('الكتب المكتملة', '—', snap.books.map(b => (typeof b === 'string' ? b : (b.name || b.bookName || b.id || ''))).join('، '));
      if (snap.resultStatus !== undefined) add('حالة النتيجة', '—', snap.resultStatus);
    } else if (type === 'correction_request') {
      add('المجال', '—', snap.area || request?.targetRef?.area);
      add('ما يُصحَّح', '—', snap.what || '—');
      add('الدارس', '—', snap.studentName || snap.studentId || request?.targetRef?.studentId);
    } else if (type === 'exception_case') {
      add('الدارس', '—', snap.name || snap.studentName || snap.studentId);
      add('نسبة الحضور', '—', snap.attendancePercent !== undefined && snap.attendancePercent !== '' ? `${snap.attendancePercent}%` : '');
      if (snap.eligible !== undefined) add('مؤهل للامتحان', '—', snap.eligible ? 'نعم' : 'لا');
    } else if (type === 'exam_result' || type === 'coursework_batch') {
      const ids = Array.isArray(snap.examIds) ? snap.examIds : (Array.isArray(snap.evaluationIds) ? snap.evaluationIds : (Array.isArray(snap.ids) ? snap.ids : []));
      add('عدد السجلات', '—', ids.length);
      if (snap.score !== undefined) add('الدرجة المقترحة', '—', snap.score);
    }
    if (!rows.length) add(request?.operationLabel || 'الطلب', '—', request?.operationLabel || request?.operationType || '');
    return rows;
  }
  /* الأثر المتوقع: من يتأثر بهذا القرار وكم */
  function impactOf(request) {
    const snap = request?.payloadSnapshot || {};
    const type = String(request?.operationType || '');
    const rows = [];
    const students = typeof AppData !== 'undefined' && Array.isArray(AppData.students)
      ? AppData.students.filter(s => s && !s.archived && !['inactive', 'ملغي', 'ملغى', 'محذوف'].includes(String(s.status || '')))
      : [];
    const termId = String(snap.termId || request?.targetRef?.termId || '');
    const studentsRow = () => {
      if (type !== 'term_settings_midterm' && type !== 'exam_schedule') return null;
      if (!students.length) return { label: 'الدارسون', value: 'غير متاح' };
      if (termId && typeof AppData !== 'undefined' && Array.isArray(AppData.studentTerms)) {
        const linked = AppData.studentTerms.filter(st => String(st?.termId || '') === termId);
        if (linked.length) return { label: 'الدارسون في الترم', value: linked.length };
      }
      return { label: 'الدارسون', value: students.length };
    };
    if (type === 'term_settings_midterm' || type === 'exam_schedule') {
      rows.push(studentsRow());
      const bookId = request?.targetRef?.bookId || snap.bookId;
      if (bookId) rows.push({ label: 'الكتاب', value: snap.studyBook || String(bookId) });
      rows.push({ label: 'نوع الأثر', value: type === 'exam_schedule' ? 'جدول امتحانات يُنشر على دارسي الكتاب' : 'إعدادات تسري على الدارسين والخدمة' });
    } else if (type === 'spiritual_note_monthly') {
      rows.push({ label: 'سجلات النوتة', value: snap.count ?? (Array.isArray(snap.noteIds) ? snap.noteIds.length : '—') });
      rows.push({ label: 'الشهر', value: snap.month || request?.targetRef?.month || '—' });
    } else if (type === 'graduation' || type === 'student_completion') {
      rows.push({ label: 'الدارس', value: snap.studentName || snap.studentId || request?.targetRef?.studentId || '—' });
      rows.push({ label: 'الأثر', value: type === 'graduation' ? 'يتحول الدارس إلى خريج ويُحفظ سجل الخريج' : 'تُعتمد النتيجة ويُقفل الترم على الدارس' });
    } else if (type === 'correction_request') {
      rows.push({ label: 'السجل', value: `${snap.studentName || snap.studentId || '—'} — ${snap.termId || request?.targetRef?.termId || '—'}` });
      rows.push({ label: 'الأثر', value: snap.area === 'spiritual_note' ? 'النوتة تُصحَّح من شاشة الأب الكاهن مباشرة' : 'يُفتح السجل للتصحيح ويعود للاعتماد بعد التعديل' });
    } else if (type === 'exception_case') {
      rows.push({ label: 'الدارس', value: snap.name || snap.studentName || snap.studentId || '—' });
      rows.push({ label: 'الأثر', value: 'قرار مسجَّل في سجل التدقيق وإشعار لمقدّم الطلب' });
    } else if (type === 'exam_result' || type === 'coursework_batch') {
      const ids = Array.isArray(snap.examIds) ? snap.examIds : (Array.isArray(snap.evaluationIds) ? snap.evaluationIds : (Array.isArray(snap.ids) ? snap.ids : []));
      rows.push({ label: 'السجلات المتأثرة', value: ids.length });
    }
    return rows.filter(Boolean);
  }

  /* حالة الطلب في حبّة واحدة: القرار المنتهي بلونه، والمنتظر بالذهبي. */
  const CENTER_STATUS_TONES = {
    draft: '', submitted: 'gold', returned: 'warn',
    approved: 'ok', rejected: 'bad', cancelled: ''
  };

  function renderCenterBody(user) {
    const requests = typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : [];
    const query = (typeof ApprovalCenter !== 'undefined' && ApprovalCenter.search) || '';
    const typeFilter = (typeof ApprovalCenter !== 'undefined' && ApprovalCenter.typeFilter) || 'all';
    const urgentOnly = Boolean(typeof ApprovalCenter !== 'undefined' && ApprovalCenter.urgentOnly);
    const searched = searchRequests(requests, query);
    const typed = typeFilter === 'all' ? searched : searched.filter(r => String(r.operationType || 'general') === typeFilter);
    const visible = urgentOnly ? typed.filter(r => urgencyOf(r).key === 'urgent') : typed;
    const summary = centerSummary();
    const statusLabels = {
      draft: 'مسودة', submitted: 'بانتظار الاعتماد',
      returned: 'يحتاج تعديل', approved: 'تم الاعتماد', rejected: 'مرفوض', cancelled: 'ملغي'
    };
    const statusIcons = { draft: '📝', submitted: '⏳', returned: '↩️', approved: '✅', rejected: '⛔', cancelled: '🚫' };
    /* التصنيف بالنوع: حبّات بعدّاد كل نوع حاضر في الطابور */
    const countByType = {};
    searched.forEach(r => { const key = String(r.operationType || 'general'); countByType[key] = (countByType[key] || 0) + 1; });
    const typeChips = [
      `<button type="button" class="chip approval-filter-chip ${typeFilter === 'all' ? 'on' : ''}" onclick="ApprovalCenter.setTypeFilter('all')">🗂️ الكل (${searched.length})</button>`,
      ...Object.keys(countByType).map(key => {
        const meta = TYPE_META[key] || TYPE_META.general;
        const safeKey = String(key).replace(/[^a-z0-9_]/gi, '');
        return `<button type="button" class="chip approval-filter-chip ${typeFilter === key ? 'on' : ''}" onclick="ApprovalCenter.setTypeFilter('${safeKey}')">${meta.icon} ${escHtml(meta.label)} (${countByType[key]})</button>`;
      })
    ].join('');
    const urgentCount = typed.filter(r => urgencyOf(r).key === 'urgent').length;
    const filterBar = `<div class="approval-filters" role="toolbar" aria-label="تصنيف الطلبات">
      <div class="approval-filter-group">${typeChips}</div>
      <button type="button" class="chip approval-filter-chip approval-urgent-chip ${urgentOnly ? 'on' : ''}" aria-pressed="${urgentOnly ? 'true' : 'false'}" onclick="ApprovalCenter.toggleUrgentOnly()">⏱ عاجل فقط (${urgentCount})</button>
    </div>`;

    const rows = visible.map(r => {
      /* قرار الطلب في القاعدة للأب الكاهن وحده (approvalRequests.update: isFatherPriestV2)،
         ولا يعتمد المقدّم طلبه. زر لقرار لا تسمح به القاعدة لا يُعرض. */
      const canAct = canReviewRequest(user, r) && !TERMINAL_STATUSES.has(r.status)
        && typeof Helpers !== 'undefined' && Helpers.isFatherPriest(user?.data || {});
      const canWithdraw = canWithdrawRequest(user, r);
      const meta = typeMeta(r);
      const urgency = urgencyOf(r);
      const diff = diffRowsOf(r);
      const impact = impactOf(r);
      const effective = effectiveDateOf(r);
      const changeReason = changeReasonOf(r);
      const conflict = canAct && String(r.status) === 'submitted' ? findConflict(r) : null;
      const urgencyTone = urgency.tone === 'bad' ? 'vs-bad' : (urgency.tone === 'warn' ? 'vs-warn' : 'vs-info');
      const view = r.targetRef?.collection === 'examSchedules'
        ? UI.iconAction({ name: 'view', label: 'عرض', onClick: `ExamScheduleUI.openView('${Helpers.escapeHtml(String(r.targetRef.termId || ''))}','${Helpers.escapeHtml(String(r.targetRef.bookId || ''))}')` })
        : (r.targetRef?.collection === 'termSettings'
          ? UI.iconAction({ name: 'view', label: 'عرض', onClick: `TermSettingsUI.openView('${Helpers.escapeHtml(String(r.targetRef.termId || ''))}', ${Number(r.targetRef.version || 0)})` })
          : '');
      /* كل طلب له إجراء في عموده: عرضٌ لما له شاشة تُفتح، و«⋯» لما لا شاشة له —
         خلية فارغة في صف بانتظار قرار تُقرأ كأن لا شيء يُعمل، وهذا غير صحيح. */
      const route = (() => {
        const type = String(r.operationType || '');
        if (type === 'student_completion') {
          return { label: 'فتح اعتماد النتائج', onClick: "State.setPage('dashboard');State.setTab('term_standing')" };
        }
        if (type === 'graduation') {
          return { label: 'فتح طلبات التخرج', onClick: "State.setDashTab('students_group_tab','graduates');State.setTab('students_group')" };
        }
        return null;
      })();
      const rowMore = view ? '' : `<details class="row-more"><summary aria-label="إجراءات الطلب">⋯</summary><div class="row-more-body">
          ${route ? `<button type="button" class="btn btn-ghost btn-sm" onclick="${route.onClick}">${route.label}</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" onclick="copyToClipboard('${Helpers.escapeHtml(r.id)}')">نسخ رقم الطلب</button>
        </div></details>`;
      /* من لا يملك القرار لا يرى زر قرار، ولا نصًّا يقول «للعرض فقط»: عمود الإجراءات يبقى
         للإجراء الذي يستطيع صاحبه فعله فعلًا. */
      const approveBtn = conflict
        ? `<button type="button" class="btn btn-sm btn-primary" disabled title="${escHtml(conflict.message)}">اعتماد</button>`
        : UI.iconAction({ name: 'approve', label: 'اعتماد', tone: 'ok', onClick: `ApprovalCenter.openDecision('${Helpers.escapeHtml(r.id)}','approved')` });
      const decisions = `${canAct
        ? `${approveBtn}
           ${UI.iconAction({ name: 'restore', label: 'طلب تعديل', onClick: `ApprovalCenter.openDecision('${Helpers.escapeHtml(r.id)}','returned')` })}
           ${UI.iconAction({ name: 'reject', label: 'رفض', tone: 'danger', onClick: `ApprovalCenter.openDecision('${Helpers.escapeHtml(r.id)}','rejected')` })}`
        : ''}${canWithdraw
        ? UI.iconAction({ name: 'restore', label: 'سحب الطلب', tone: 'danger', onClick: `ApprovalCenter.handleUiWithdraw('${Helpers.escapeHtml(r.id)}')` })
        : ''}`;
      /* الطلب ومقدمه وتاريخه في خلية واحدة: العمود الوحيد الذي يحتاج عرضًا،
         فلا تُضغط بقية الأعمدة على 1100. */
      const metaLine = [Helpers.escapeHtml(r.id), Helpers.escapeHtml(r.requesterName || '—'), dateLabelOf(r.submittedAt) || '—'];
      const tags = `<div class="approval-tags">
          <span class="approval-type">${meta.icon} ${escHtml(meta.label)}</span>
          <span class="value-badge ${urgencyTone}">⏱ ${escHtml(urgency.label)}${urgency.note ? ` — ${escHtml(urgency.note)}` : ''}</span>
          <span class="approval-requester">👤 ${escHtml(r.requesterName || '—')} · ${escHtml(roleLabelOf(r))}</span>
        </div>`;
      const diffCell = `<div class="sd-diff"><span class="diff-before">${escHtml(formatCell(diff[0]?.before))}</span> <span class="diff-arrow">←</span> <strong class="diff-after">${escHtml(formatCell(diff[0]?.after))}</strong></div>
        <details class="approval-diff-details">
          <summary>جدول الفروق والأثر (${diff.length})</summary>
          <table class="approval-diff-table">
            <thead><tr><th>البند</th><th>القيمة المعتمدة حاليًا</th><th>القيمة المقترحة (غير معتمدة)</th></tr></thead>
            <tbody>${diff.map(row => `<tr><td>${escHtml(row.label)}</td><td class="diff-before">${escHtml(formatCell(row.before))}</td><td class="diff-after">${escHtml(formatCell(row.after))}</td></tr>`).join('')}</tbody>
          </table>
          ${impact.length ? `<div class="approval-impact">${impact.map(row => `<span class="badge badge-info">${escHtml(row.label)}: ${escHtml(row.value)}</span>`).join(' ')}</div>` : ''}
          <div class="approval-effective-line">📅 تاريخ السريان: <strong>${escHtml(effective || 'غير محدد')}</strong></div>
          ${changeReason ? `<div class="approval-reason-line">📝 سبب التغيير: ${escHtml(changeReason)}</div>` : ''}
          ${conflict ? `<div class="approval-conflict" role="note">⛔ ${escHtml(conflict.message)}</div>` : ''}
        </details>`;
      return {
        cells: [
          `<div class="nm">${meta.icon} ${Helpers.escapeHtml(r.operationLabel || r.operationType || '—')}</div><div class="sm">${metaLine.filter(Boolean).join(' · ')}</div>${tags}`,
          diffCell,
          typeof UI !== 'undefined'
            ? UI.chip({ label: `${statusIcons[r.status] || ''} ${statusLabels[r.status] || r.status || '—'}`.trim(), tone: CENTER_STATUS_TONES[r.status] ?? '' })
            : Helpers.escapeHtml(statusLabels[r.status] || r.status || ''),
          `<div class="table-actions">${view}${rowMore}${decisions}</div>`
        ]
      };
    });

    const table = typeof UI !== 'undefined'
      ? UI.dataTable({
        columns: [
          { label: 'الطلب', width: 'auto' },
          { label: 'قبل ← بعد', width: '280px' },
          { label: 'الحالة', width: '150px' },
          { label: 'الإجراءات', width: '280px' }
        ],
        rows,
        empty: (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
          icon: '✅',
          title: (query || typeFilter !== 'all' || urgentOnly) ? 'لا نتائج مطابقة للتصفية' : 'لا توجد طلبات اعتماد حالياً',
          message: (query || typeFilter !== 'all' || urgentOnly) ? 'جرّب كلمة أخرى أو أزل التصفية: نوع الاعتماد، اسم دارس، أو الترم.' : 'ستظهر هنا طلبات اعتماد النتائج والتفويضات والعمليات الحساسة.'
        }) : `<div class="empty-state">${(query || typeFilter !== 'all' || urgentOnly) ? 'لا نتائج مطابقة' : 'لا توجد طلبات اعتماد'}</div>`)
      })
      : '';

    /* العنوان يتبع صلاحية القارئ: الأب الكاهن يقرّر، وأمين الخدمة يتابع فقط. */
    const viewerDecides = typeof Helpers !== 'undefined' && Helpers.isFatherPriest(user?.data || {});
    return `
      ${typeof UI !== 'undefined' ? UI.stats([
        { value: summary.pending.length, label: 'طلبات معلّقة' },
        { value: summary.returned.length, label: 'مُعاد للتصحيح' },
        { value: summary.approvedThisMonth.length, label: 'معتمد هذا الشهر' }
      ], 'style="align-items:stretch"') : ''}
      ${decisionQueue(user)}
      <div class="card">
        ${typeof UI !== 'undefined' ? UI.cardHead({
          title: viewerDecides ? 'ما ينتظر قرارك' : 'الطلبات المعلقة',
          note: `${summary.pending.length ? `${summary.pending.length} بانتظار القرار` : 'لا طلب معلّق'}${summary.returned.length ? ` · ${summary.returned.length} عاد للتصحيح` : ''}. كل طلب يعرض نوعه ومقدمه وأولويته وفروقه قبل القرار.`
        }) : '<div class="card-title">مركز الاعتمادات</div>'}
        <div class="gold-line"></div>
        <div class="reports-toolbar" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0">
          <div class="search-box filter-item" style="max-width:420px;min-width:260px">
            <input id="approvalSearch" type="search" value="${Helpers.escapeHtml(query)}" placeholder="النوع، الدارس، المستند، أو الترم" aria-label="بحث في الاعتمادات" oninput="ApprovalCenter.setSearch(this.value)">
          </div>
          ${query ? `<button type="button" class="btn btn-ghost btn-sm" onclick="ApprovalCenter.setSearch('')">مسح البحث</button>` : ''}
        </div>
        ${filterBar}
        ${table}
      </div>
    `;
  }

  function renderCenter(user) {
    return `
      <div id="approvalCenterBody">
      ${renderCenterBody(user)}
      </div>
      ${(typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.renderPanel === 'function') ? SettingsDraft.renderPanel(user) : ''}
    `;
  }

  /* طابور القرار للأب الكاهن: الطلبات المعلّقة مرتّبة بالأولوية، بفروقها وأثرها وتاريخ سريانها */
  function decisionQueue(user) {
    if (typeof Helpers === 'undefined' || !Helpers.isFatherPriest(user?.data || {})) return '';
    const pending = getPendingRequests().filter(r => canReviewRequest(user, r));
    if (!pending.length) return '';
    const order = { urgent: 0, soon: 1, normal: 2 };
    const sorted = pending.slice().sort((a, b) => {
      const ua = urgencyOf(a), ub = urgencyOf(b);
      if (order[ua.key] !== order[ub.key]) return order[ua.key] - order[ub.key];
      const ea = effectiveDateOf(a) || '9999-12-31', eb = effectiveDateOf(b) || '9999-12-31';
      if (ea !== eb) return ea < eb ? -1 : 1;
      return String(a.submittedAt || '') < String(b.submittedAt || '') ? -1 : 1;
    });
    return `<div class="card approval-queue" id="approvalDecisionQueue">
      <div class="card-title">⚖️ طابور قرارك — ${sorted.length} طلب بانتظار البتّ</div>
      <div class="gold-line"></div>
      <div class="approval-queue-list">${sorted.map(r => decisionCard(r)).join('')}</div>
    </div>`;
  }

  function decisionCard(r) {
    const meta = typeMeta(r);
    const urgency = urgencyOf(r);
    const diff = diffRowsOf(r);
    const impact = impactOf(r);
    const effective = effectiveDateOf(r);
    const changeReason = changeReasonOf(r);
    const conflict = findConflict(r);
    const needsReason = isPostTermStartChange(r) && !changeReason;
    const urgencyTone = urgency.tone === 'bad' ? 'vs-bad' : (urgency.tone === 'warn' ? 'vs-warn' : 'vs-info');
    const id = escHtml(r.id);
    return `<article class="approval-decision-card urgency-${urgency.key}" data-request="${id}">
      <header class="approval-decision-head">
        <div>
          <div class="nm">${meta.icon} ${escHtml(r.operationLabel || r.operationType || 'طلب اعتماد')}</div>
          <div class="sm">${id} · ${escHtml(r.requesterName || '—')} · ${escHtml(roleLabelOf(r))} · ${escHtml(dateLabelOf(r.submittedAt) || '—')}</div>
        </div>
        <div class="approval-tags">
          <span class="approval-type">${meta.icon} ${escHtml(meta.label)}</span>
          <span class="value-badge ${urgencyTone}">⏱ ${escHtml(urgency.label)}${urgency.note ? ` — ${escHtml(urgency.note)}` : ''}</span>
        </div>
      </header>
      <div class="approval-diff-wrap">
        <table class="approval-diff-table">
          <thead><tr><th>البند</th><th>القيمة المعتمدة حاليًا</th><th>القيمة المقترحة (غير معتمدة)</th></tr></thead>
          <tbody>${diff.map(row => `<tr><td>${escHtml(row.label)}</td><td class="diff-before">${escHtml(formatCell(row.before))}</td><td class="diff-after">${escHtml(formatCell(row.after))}</td></tr>`).join('')}</tbody>
        </table>
      </div>
      <div class="approval-decision-meta">
        ${impact.length ? `<div class="approval-impact">${impact.map(row => `<span class="badge badge-info">${escHtml(row.label)}: ${escHtml(row.value)}</span>`).join(' ')}</div>` : ''}
        <div class="approval-effective-line">📅 تاريخ السريان: <strong>${escHtml(effective || 'غير محدد')}</strong></div>
        ${changeReason ? `<div class="approval-reason-line">📝 سبب التغيير: ${escHtml(changeReason)}</div>` : ''}
        ${needsReason ? '<div class="approval-warning" role="note">⚠️ تغيير بعد بدء الترم: سبب التغيير إلزامي قبل الاعتماد.</div>' : ''}
        ${conflict ? `<div class="approval-conflict" role="note">⛔ ${escHtml(conflict.message)}</div>` : ''}
      </div>
      <div class="approval-decision-actions">
        ${conflict
          ? '<button type="button" class="btn btn-sm btn-primary" disabled>✅ اعتماد</button>'
          : `<button type="button" class="btn btn-sm btn-primary" onclick="ApprovalCenter.openDecision('${id}','approved')">✅ اعتماد</button>`}
        <button type="button" class="btn btn-sm btn-outline" onclick="ApprovalCenter.openDecision('${id}','returned')">✏️ طلب تعديل مع ملاحظة</button>
        <button type="button" class="btn btn-sm btn-outline approval-danger" onclick="ApprovalCenter.openDecision('${id}','rejected')">⛔ رفض مع سبب</button>
      </div>
    </article>`;
  }

  /* نافذة القرار: الفروق والأثر وتاريخ السريان والسبب أمام القارئ قبل الضغط */
  let _pendingDecision = null;
  const DECISION_TITLES = {
    approved: '✅ اعتماد الطلب',
    returned: '✏️ طلب تعديل مع ملاحظة',
    rejected: '⛔ رفض الطلب مع سبب'
  };
  function openDecision(requestId, decision) {
    const user = typeof State !== 'undefined' ? State.currentUser : null;
    const request = (typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : []).find(r => String(r.id) === String(requestId));
    if (!request) { if (typeof showToast === 'function') showToast('طلب الاعتماد غير موجود.', 'error'); return false; }
    if (!['approved', 'returned', 'rejected'].includes(decision)) {
      if (typeof showToast === 'function') showToast('قرار غير صالح.', 'error');
      return false;
    }
    if (!canReviewRequest(user, request)) {
      if (typeof showToast === 'function') showToast('غير مصرح لك باعتماد أو رفض هذا الطلب.', 'error');
      return false;
    }
    if (TERMINAL_STATUSES.has(request.status)) {
      if (typeof showToast === 'function') showToast('تم البت في هذا الطلب مسبقاً ولا يمكن تنفيذ اعتماد مكرر.', 'error');
      return false;
    }
    if (decision === 'approved') {
      const conflict = findConflict(request);
      if (conflict) { if (typeof showToast === 'function') showToast(conflict.message, 'error'); return false; }
    }
    if (typeof showModal !== 'function' || typeof document === 'undefined') {
      handleUiDecision(requestId, decision);
      return true;
    }
    _pendingDecision = { requestId: String(requestId), decision };
    const meta = typeMeta(request);
    const diff = diffRowsOf(request);
    const impact = impactOf(request);
    const effective = effectiveDateOf(request);
    const changeReason = changeReasonOf(request);
    const needsReason = decision === 'approved' && isPostTermStartChange(request) && !changeReason;
    const noteLabel = decision === 'rejected'
      ? 'سبب الرفض (إلزامي)'
      : (decision === 'returned'
        ? 'الملاحظة المطلوب تنفيذها قبل الاعتماد (إلزامية)'
        : (needsReason ? 'سبب التغيير بعد بدء الترم (إلزامي)' : 'ملاحظة الاعتماد (اختيارية)'));
    showModal(`<h3>${DECISION_TITLES[decision]}</h3>
      <div class="approval-modal-meta">
        <div class="nm">${meta.icon} ${escHtml(request.operationLabel || request.operationType || '')}</div>
        <div class="sm">${escHtml(request.id)} · ${escHtml(request.requesterName || '—')} · ${escHtml(roleLabelOf(request))}</div>
        <table class="approval-diff-table">
          <thead><tr><th>البند</th><th>القيمة المعتمدة حاليًا</th><th>القيمة المقترحة (غير معتمدة)</th></tr></thead>
          <tbody>${diff.map(row => `<tr><td>${escHtml(row.label)}</td><td class="diff-before">${escHtml(formatCell(row.before))}</td><td class="diff-after">${escHtml(formatCell(row.after))}</td></tr>`).join('')}</tbody>
        </table>
        ${impact.length ? `<div class="approval-impact">${impact.map(row => `<span class="badge badge-info">${escHtml(row.label)}: ${escHtml(row.value)}</span>`).join(' ')}</div>` : ''}
        <div class="approval-effective-line">📅 تاريخ السريان: <strong>${escHtml(effective || 'غير محدد')}</strong></div>
      </div>
      <div class="form-group mt-2"><label for="approvalDecisionNote">${noteLabel}</label>
        <textarea id="approvalDecisionNote" class="form-control" rows="3">${decision === 'approved' ? escHtml(changeReason) : ''}</textarea></div>
      <div class="modal-actions mt-2">
        <button type="button" class="btn ${decision === 'rejected' ? 'btn-danger' : 'btn-primary'}" onclick="ApprovalCenter.confirmDecision()">${decision === 'approved' ? 'تأكيد الاعتماد' : (decision === 'returned' ? 'إرسال ملاحظة التعديل' : 'تأكيد الرفض')}</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
    return true;
  }

  function confirmDecision() {
    const pending = _pendingDecision;
    _pendingDecision = null;
    if (!pending) return;
    const note = String((typeof document !== 'undefined' ? document.getElementById('approvalDecisionNote')?.value : '') || '').trim();
    const request = (typeof AppData !== 'undefined' ? (AppData.approvalRequests || []) : []).find(r => String(r.id) === String(pending.requestId));
    if (!request) return;
    if ((pending.decision === 'rejected' || pending.decision === 'returned') && !note) {
      if (typeof showToast === 'function') showToast('السبب / الملاحظة إلزامية لهذا القرار.', 'error');
      _pendingDecision = pending;
      return;
    }
    if (pending.decision === 'approved' && isPostTermStartChange(request) && !changeReasonOf(request) && !note) {
      if (typeof showToast === 'function') showToast('سبب التغيير إلزامي لأي تغيير بعد بدء الترم.', 'error');
      _pendingDecision = pending;
      return;
    }
    let result;
    try {
      result = reviewRequest({ requestId: pending.requestId, actor: typeof State !== 'undefined' ? State.currentUser : null, decision: pending.decision, reason: note });
    } catch (error) {
      if (typeof showToast === 'function') showToast(error?.message || 'تعذّر تسجيل القرار', 'error');
      return;
    }
    if (typeof closeModal === 'function') closeModal();
    if (typeof renderApp === 'function') renderApp();
    /* القرار لا يُعلن قبل تأكيد الحفظ: قرار لم يصل لا يجوز أن يبدو منفذاً */
    whenSaved(result.request.id).then(outcome => {
      if (typeof showToast !== 'function') return;
      if (outcome.state === 'saved') showToast(result.effect?.summary ? `✅ ${result.effect.summary}` : '✅ تم تسجيل القرار وتحديث السجل');
      else showToast('📥 تم تسجيل القرار على جهازك ولم يتأكد وصوله بعد. سيُرسل عند عودة الاتصال.', 'warning');
    }).catch(error => {
      if (typeof showToast === 'function') showToast(error.message || 'تعذّر حفظ القرار', 'error');
      if (typeof renderApp === 'function') renderApp();
    });
  }

  function refreshBody() {
    const host = typeof document !== 'undefined' ? document.getElementById('approvalCenterBody') : null;
    if (host && typeof ApprovalCenter.renderCenterBody === 'function') {
      host.innerHTML = ApprovalCenter.renderCenterBody(State.currentUser);
      return true;
    }
    if (typeof renderApp === 'function') renderApp();
    return false;
  }
  function setTypeFilter(value) {
    ApprovalCenter.typeFilter = String(value || 'all');
    return refreshBody();
  }
  function toggleUrgentOnly() {
    ApprovalCenter.urgentOnly = !ApprovalCenter.urgentOnly;
    return refreshBody();
  }

  /* البحث يعيد رسم المركز وحده: إعادة بناء اللوحة كلها تُقيّم نتيجة كل دارس */
  function setSearch(value) {
    ApprovalCenter.search = String(value || '');
    const host = typeof document !== 'undefined' ? document.getElementById('approvalCenterBody') : null;
    if (host && typeof ApprovalCenter.renderCenterBody === 'function') {
      host.innerHTML = ApprovalCenter.renderCenterBody(State.currentUser);
      const el = document.getElementById('approvalSearch');
      if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) {} }
      return true;
    }
    if (typeof renderApp === 'function') renderApp();
    return false;
  }

  return {
    STATUSES,
    computePayloadHash,
    canReviewRequest,
    submitRequest,
    whenSaved,
    sendOutcomeMessage,
    reviewRequest,
    getPendingRequests,
    handleUiDecision,
    canWithdrawRequest,
    withdrawRequest,
    handleUiWithdraw,
    centerSummary,
    renderCenter, renderCenterBody, searchRequests, setSearch,
    setTypeFilter, toggleUrgentOnly,
    typeMeta, roleLabelOf, effectiveDateOf, changeReasonOf, isPostTermStartChange,
    urgencyOf, findConflict, diffRowsOf, impactOf,
    openDecision, confirmDecision
  };
})();
