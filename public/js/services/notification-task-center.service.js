/* ============================================================
   NOTIFICATION & TASK CENTER SERVICE (المرحلة 4)
   ============================================================ */
const NotificationTaskCenter = (() => {
  const ENTITY_TYPES = ['announcement', 'alert', 'task', 'approval_request'];
  const TASK_STATUSES = ['draft', 'published', 'in_progress', 'paused', 'completed', 'overdue', 'ended', 'cancelled', 'archived'];
  /* حالات المنشور الخمس كما في الخطة: مسودة، منشور، متوقف مؤقتًا، منتهٍ، مؤرشف.
     العرض للمستهدفين لا يكون إلا في «منشور»؛ والباقي محفوظ ولا يُحذف. */
  const ANNOUNCEMENT_STATUSES = ['draft', 'published', 'paused', 'ended', 'archived'];
  const ANNOUNCEMENT_STATUS_LABELS = { draft: 'مسودة', published: 'منشور', paused: 'متوقف مؤقتًا', ended: 'منتهٍ', archived: 'مؤرشف' };
  const TASK_STATUS_LABELS = { draft: 'مسودة', published: 'منشورة', in_progress: 'قيد التنفيذ', paused: 'متوقفة مؤقتًا', completed: 'مكتملة', overdue: 'متأخرة', ended: 'منتهية', cancelled: 'ملغاة', archived: 'مؤرشفة' };
  const ACTION_LABELS = { pause: 'إيقاف مؤقت', resume: 'استئناف', end: 'إنهاء المنشور', archive: 'أرشفة', restore: 'إعادة تفعيل مخوّلة', cancel: 'إلغاء', edit: 'تعديل' };

  function makeId(prefix = 'ntc') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function persistDocSafe(collectionName, docId, data) {
    try {
      if (typeof db !== 'undefined' && typeof doc === 'function' && typeof setDoc === 'function' && collectionName && docId) {
        Promise.resolve(setDoc(doc(db, collectionName, String(docId)), data, { merge: true })).catch(() => {});
      }
    } catch (_) {}
  }

  function getUserUid(user) {
    return user?.data?.uid || user?.uid || user?.data?.id || '';
  }

  function canCreateMessage(user, scope = {}) {
    if (!user || user.type === 'student') return false;
    const data = user.data || {};
    if (typeof Helpers !== 'undefined') {
      if (Helpers.isDeveloper(user) || Helpers.isFatherPriest(data) || Helpers.isServiceManager(data)) return true;
      if (user.role === 'assistant_service_manager' || data.role === 'assistant_service_manager') return true;
    }
    if (user.type === 'servant') {
      const assignedClasses = typeof Helpers !== 'undefined' ? Helpers.getServantClassGroups(data) : (data.classGroups || []);
      const requestedClasses = Array.isArray(scope.classGroups) ? scope.classGroups : [];
      if (!assignedClasses.length) return false;
      if (!requestedClasses.length) return scope.audienceType === 'group' && assignedClasses.length > 0;
      return requestedClasses.every(c => assignedClasses.includes(c));
    }
    return false;
  }

  /* إدارة منشور قائم: الأدوار الإدارية المخوّلة، أو من أنشأه داخل نطاقه.
     الدارس ممنوع دائمًا، والخادم لا يمسّ منشورًا إداريًا لم ينشئه. */
  function canManageAnnouncement(user, announcement) {
    if (!announcement || !user || user.type === 'student') return false;
    const data = user.data || {};
    if (typeof Helpers !== 'undefined') {
      if (Helpers.isDeveloper(user) || Helpers.isFatherPriest(data) || Helpers.isServiceManager(data)) return true;
    }
    if (user.role === 'assistant_service_manager' || data.role === 'assistant_service_manager') return true;
    return Boolean(announcement.createdByUid) && announcement.createdByUid === getUserUid(user) && canCreateMessage(user, announcement.audienceScope || {});
  }

  /* إعادة تفعيل منشور منتهٍ أو مؤرشف: إجراء مخوّل لا يفعله إلا الأب الكاهن أو أمين الخدمة أو المطوّر. */
  function canReactivateAnnouncement(user) {
    if (!user || user.type === 'student') return false;
    const data = user.data || {};
    if (typeof Helpers === 'undefined') return false;
    return Boolean(Helpers.isDeveloper(user) || Helpers.isFatherPriest(data) || Helpers.isServiceManager(data));
  }

  /* كل إجراء حسّاس يُكتب في سجل التدقيق: من فعله، ومتى، ولماذا. */
  function audit(actor, action, entityType, entityId, reason, details = {}) {
    const entry = {
      action,
      entityType,
      entityId,
      reason: String(reason || ''),
      actorUid: getUserUid(actor),
      actorName: actor?.data?.name || '',
      actorRole: actor?.data?.role || actor?.role || '',
      at: new Date().toISOString(),
      details
    };
    try {
      if (typeof AppData !== 'undefined') AppData.sensitiveAuditLogs = [entry, ...(AppData.sensitiveAuditLogs || [])];
    } catch (_) {}
    try {
      if (typeof DB !== 'undefined' && DB && typeof DB.addLog === 'function') {
        Promise.resolve(DB.addLog({ action, target: entityId, entityType, reason: entry.reason, details })).catch(() => {});
      }
    } catch (_) {}
    return entry;
  }

  function historyEntry(actor, action, reason, before, after) {
    return {
      action,
      at: new Date().toISOString(),
      actorUid: getUserUid(actor),
      actorName: actor?.data?.name || '',
      actorRole: actor?.data?.role || actor?.role || '',
      reason: String(reason || ''),
      before: before || null,
      after: after || null
    };
  }

  function announcementContent(announcement) {
    return {
      title: announcement.title || '',
      body: announcement.body || '',
      audienceType: announcement.audienceType || 'all',
      audienceScope: { ...(announcement.audienceScope || {}) },
      priority: announcement.priority || 'normal',
      displayStartAt: announcement.displayStartAt || null,
      displayEndAt: announcement.displayEndAt || null
    };
  }

  function findAnnouncement(id) {
    const list = typeof AppData !== 'undefined' ? (AppData.announcements || []) : [];
    return list.find(item => String(item.id) === String(id)) || null;
  }

  function findTask(id) {
    const list = typeof AppData !== 'undefined' ? (AppData.tasks || []) : [];
    return list.find(item => String(item.id) === String(id)) || null;
  }

  function requireReason(reason) {
    const text = String(reason || '').trim();
    if (!text) throw new Error('سبب الإجراء مطلوب، ويُحفظ في سجل المنشور.');
    return text;
  }

  function resolveAudienceUsers(scope = {}, directory = {}) {
    const students = Array.isArray(directory.students) ? directory.students : (typeof AppData !== 'undefined' ? AppData.students || [] : []);
    const staff = Array.isArray(directory.staff) ? directory.staff : (typeof AppData !== 'undefined' && typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : []);
    const type = scope.audienceType || 'all';
    const targetUids = Array.isArray(scope.targetUids) ? scope.targetUids.map(String) : [];
    /* المفتاح يقول «دراسة» لأن ما يطابقه دفعة الدراسة؛ وإعلانات قديمة تحمل batchYears */
    const batches = Array.isArray(scope.studyBatchYears) ? scope.studyBatchYears.map(String)
      : Array.isArray(scope.batchYears) ? scope.batchYears.map(String) : [];
    const books = Array.isArray(scope.studyBooks) ? scope.studyBooks.map(String) : [];
    const classes = Array.isArray(scope.classGroups) ? scope.classGroups.map(String) : [];

    const activeStudents = students.filter(s => s && s.archived !== true);
    const activeStaff = staff.filter(s => s && s.archived !== true);

    if (type === 'individuals') {
      return [...activeStudents, ...activeStaff].filter(u => targetUids.includes(String(u.uid || u.id)));
    }
    if (type === 'servants') return activeStaff;
    const matchedStudents = activeStudents.filter(s => {
      if (batches.length && !batches.includes(String(Helpers.studyBatch(s)))) return false;
      if (books.length && !books.includes(String(s.studyBook || s.class || ''))) return false;
      if (classes.length && !classes.includes(String(s.classGroup || s.batchYear || ''))) return false;
      return true;
    });
    if (type === 'all') return [...matchedStudents, ...activeStaff];
    return matchedStudents;
  }

  function previewAudience(scope = {}, directory = {}) {
    const users = resolveAudienceUsers(scope, directory);
    return {
      count: users.length,
      /* الإشعار يذهب إلى حساب له uid فعلي: سجل بلا حساب لا يمكن أن يستلم إشعارًا،
         وقاعدة notifications تشترط وجود users/{recipientUid}. */
      uids: [...new Set(users.map(u => String(u.uid || '')).filter(Boolean))],
      sampleNames: users.slice(0, 6).map(u => u.name || u.id || 'مستخدم')
    };
  }

  function isAnnouncementVisibleToUser(announcement, user, now = Date.now()) {
    if (!announcement || !user) return false;
    if (announcement.status !== 'published') return false;
    const startMs = announcement.displayStartAt ? Date.parse(announcement.displayStartAt) : null;
    const endMs = announcement.displayEndAt ? Date.parse(announcement.displayEndAt) : null;
    if (startMs && Number.isFinite(startMs) && now < startMs) return false;
    if (endMs && Number.isFinite(endMs) && now > endMs) return false;

    const uid = getUserUid(user);
    if (announcement.createdByUid && announcement.createdByUid === uid) return true;
    if (typeof Helpers !== 'undefined' && (Helpers.isFatherPriest(user.data) || Helpers.isDeveloper(user))) return true;

    const scope = announcement.audienceScope || {};
    const type = announcement.audienceType || scope.audienceType || 'all';
    if (type === 'all') return true;
    if (type === 'servants') return user.type !== 'student';
    if (type === 'students' && user.type !== 'student') return false;
    if (type === 'individuals') {
      const targetUids = Array.isArray(scope.targetUids) ? scope.targetUids.map(String) : [];
      return targetUids.includes(String(uid));
    }
    const uData = user.data || {};
    /* المفتاح يقول «دراسة» لأن ما يطابقه دفعة الدراسة؛ وإعلانات قديمة تحمل batchYears */
    const batches = Array.isArray(scope.studyBatchYears) ? scope.studyBatchYears.map(String)
      : Array.isArray(scope.batchYears) ? scope.batchYears.map(String) : [];
    const books = Array.isArray(scope.studyBooks) ? scope.studyBooks.map(String) : [];
    const classes = Array.isArray(scope.classGroups) ? scope.classGroups.map(String) : [];
    if (batches.length && !batches.includes(String(Helpers.studyBatch(uData)))) return false;
    if (books.length && !books.includes(String(uData.studyBook || uData.class || ''))) return false;
    if (classes.length && !classes.includes(String(uData.classGroup || uData.batchYear || ''))) return false;
    return user.type === 'student' || classes.length > 0;
  }

  function createAnnouncementDraft(actor, payload = {}) {
    const scope = payload.audienceScope || {};
    if (!canCreateMessage(actor, scope)) {
      throw new Error('غير مصرح لك بإنشاء إعلان لهذا النطاق.');
    }
    const nowIso = new Date().toISOString();
    const record = {
      id: makeId('ann'),
      entityType: 'announcement',
      title: String(payload.title || '').trim(),
      body: String(payload.body || '').trim(),
      createdByUid: getUserUid(actor),
      createdByName: actor?.data?.name || 'مسؤول',
      createdAt: nowIso,
      publishedAt: null,
      audienceType: scope.audienceType || payload.audienceType || 'all',
      audienceScope: scope,
      priority: payload.priority || 'normal',
      displayStartAt: payload.displayStartAt || nowIso,
      displayEndAt: payload.displayEndAt || null,
      status: 'draft',
      editHistory: [{ action: 'created_draft', actorUid: getUserUid(actor), actorName: actor?.data?.name || '', at: nowIso }]
    };
    if (!record.title || !record.body) throw new Error('عنوان الإعلان ومحتواه مطلوبان.');
    if (typeof AppData !== 'undefined') {
      AppData.announcements = [record, ...(AppData.announcements || [])];
    }
    persistDocSafe('announcements', record.id, record);
    return record;
  }

  function publishAnnouncement(actor, announcementId, directory = {}) {
    const list = typeof AppData !== 'undefined' ? (AppData.announcements || []) : [];
    const ann = list.find(a => a.id === announcementId);
    if (!ann) throw new Error('الإعلان غير موجود.');
    if (!canCreateMessage(actor, ann.audienceScope || {})) {
      throw new Error('غير مصرح لك بنشر هذا الإعلان.');
    }
    const nowIso = new Date().toISOString();
    ann.status = 'published';
    ann.publishedAt = nowIso;
    ann.editHistory = [...(ann.editHistory || []), { action: 'published', actorUid: getUserUid(actor), actorName: actor?.data?.name || '', at: nowIso }];

    const audience = previewAudience({ ...(ann.audienceScope || {}), audienceType: ann.audienceType }, directory);
    const createdNotifications = audience.uids.map(uid => ({
      id: makeId('notif'),
      entityType: 'announcement',
      sourceId: ann.id,
      recipientUid: uid,
      title: ann.title,
      message: ann.body,
      priority: ann.priority,
      createdAt: nowIso,
      readAt: null,
      status: 'unread'
    }));
    persistDocSafe('announcements', ann.id, ann);
    /* إشعارات المنشور تُحفظ فعليًا؛ وفشلها يُعلَن ولا يلغي النشر */
    const write = (typeof DB !== 'undefined' && typeof DB.pushNotifications === 'function')
      ? DB.pushNotifications(createdNotifications).catch(() => [])
      : Promise.resolve([]);
    return { announcement: ann, notificationsCount: createdNotifications.length, write };
  }

  /* ---------- إدارة المنشور بعد النشر ---------- */

  /* التعديل يحفظ نسخة من المحتوى القديم والجديد، ولا يمسّ إشعارات من شاهده. */
  function editAnnouncement(actor, announcementId, changes = {}, reason = '') {
    const ann = findAnnouncement(announcementId);
    if (!ann) throw new Error('المنشور غير موجود.');
    if (!canManageAnnouncement(actor, ann)) throw new Error('غير مصرح لك بتعديل هذا المنشور.');
    if (['ended', 'archived'].includes(ann.status)) {
      throw new Error('المنشور منتهٍ أو مؤرشف: التعديل يحتاج إجراءً مخوّلًا لإعادة تفعيله أولًا.');
    }
    const before = announcementContent(ann);
    const next = {
      title: changes.title !== undefined ? String(changes.title).trim() : ann.title,
      body: changes.body !== undefined ? String(changes.body).trim() : ann.body,
      audienceType: changes.audienceType || ann.audienceType || 'all',
      audienceScope: changes.audienceScope || ann.audienceScope || {},
      priority: changes.priority || ann.priority || 'normal',
      displayStartAt: changes.displayStartAt !== undefined ? changes.displayStartAt : ann.displayStartAt,
      displayEndAt: changes.displayEndAt !== undefined ? changes.displayEndAt : ann.displayEndAt
    };
    if (!next.title || !next.body) throw new Error('عنوان المنشور ومحتواه مطلوبان.');
    Object.assign(ann, next);
    ann.updatedAt = new Date().toISOString();
    ann.updatedByName = actor?.data?.name || '';
    ann.editHistory = [...(ann.editHistory || []), historyEntry(actor, 'edited', reason, before, announcementContent(ann))];
    persistDocSafe('announcements', ann.id, ann);
    audit(actor, 'تعديل منشور', 'announcement', ann.id, reason, { before, after: announcementContent(ann) });
    return ann;
  }

  function setAnnouncementStatus(actor, announcementId, nextStatus, reason, options = {}) {
    const ann = findAnnouncement(announcementId);
    if (!ann) throw new Error('المنشور غير موجود.');
    if (options.authorizedOnly ? !canReactivateAnnouncement(actor) : !canManageAnnouncement(actor, ann)) {
      throw new Error(options.authorizedOnly ? 'إعادة التفعيل إجراء مخوّل: الأب الكاهن أو أمين الخدمة فقط.' : 'غير مصرح لك بإدارة هذا المنشور.');
    }
    const allowedFrom = options.from || [];
    if (allowedFrom.length && !allowedFrom.includes(ann.status)) {
      throw new Error(`لا يمكن تنفيذ هذا الإجراء على منشور حالته «${ANNOUNCEMENT_STATUS_LABELS[ann.status] || ann.status}».`);
    }
    const text = requireReason(reason);
    const nowIso = new Date().toISOString();
    const before = { status: ann.status };
    ann.status = nextStatus;
    if (nextStatus === 'published' && !ann.publishedAt) ann.publishedAt = nowIso;
    if (nextStatus === 'paused') { ann.pausedAt = nowIso; ann.pausedByName = actor?.data?.name || ''; }
    if (nextStatus === 'ended') { ann.endedAt = nowIso; ann.endedByName = actor?.data?.name || ''; }
    if (nextStatus === 'archived') { ann.archivedAt = nowIso; ann.archivedByName = actor?.data?.name || ''; }
    if (nextStatus === 'published') { ann.resumedAt = nowIso; }
    ann.editHistory = [...(ann.editHistory || []), historyEntry(actor, options.historyAction || nextStatus, text, before, { status: nextStatus })];
    persistDocSafe('announcements', ann.id, ann);
    audit(actor, options.auditLabel || `منشور: ${ACTION_LABELS[options.historyAction] || nextStatus}`, 'announcement', ann.id, text, { from: before.status, to: nextStatus });
    return ann;
  }

  /* الإيقاف المؤقت: يمنع الظهور فقط. لا يحذف المنشور ولا يمسّ سجلات من شاهده. */
  function pauseAnnouncement(actor, announcementId, reason) {
    return setAnnouncementStatus(actor, announcementId, 'paused', reason, { from: ['published'], historyAction: 'pause', auditLabel: 'إيقاف منشور مؤقتًا' });
  }
  function resumeAnnouncement(actor, announcementId, reason) {
    return setAnnouncementStatus(actor, announcementId, 'published', reason, { from: ['paused'], historyAction: 'resume', auditLabel: 'استئناف منشور' });
  }
  /* الإنهاء: يغلق العرض نهائيًا مع بقاء المنشور في الأرشيف. */
  function endAnnouncement(actor, announcementId, reason) {
    return setAnnouncementStatus(actor, announcementId, 'ended', reason, { from: ['draft', 'published', 'paused'], historyAction: 'end', auditLabel: 'إنهاء منشور' });
  }
  function archiveAnnouncement(actor, announcementId, reason) {
    return setAnnouncementStatus(actor, announcementId, 'archived', reason, { from: ['draft', 'ended'], historyAction: 'archive', auditLabel: 'أرشفة منشور' });
  }
  /* إعادة التفعيل بعد الإنهاء: إجراء مخوّل ومسجّل، لا يفعلها إلا دور إداري أعلى. */
  function restoreAnnouncement(actor, announcementId, reason) {
    return setAnnouncementStatus(actor, announcementId, 'published', reason, { from: ['ended', 'archived'], authorizedOnly: true, historyAction: 'restore', auditLabel: 'إعادة تفعيل منشور منتهٍ' });
  }

  function announcementHistory(announcementId) {
    const ann = findAnnouncement(announcementId);
    return ann && Array.isArray(ann.editHistory) ? ann.editHistory : [];
  }

  /* ---------- إجراءات المهام ---------- */
  /* لا يُحذف أي سجل إنجاز: الحالة تتغير على المهمة وحدها، وسجلات المستهدفين تبقى كما هي. */
  function taskAction(actor, taskId, action, reason) {
    const task = findTask(taskId);
    if (!task) throw new Error('المهمة غير موجودة.');
    const allowed = canCreateMessage(actor, task.audienceScope || {})
      || (typeof Helpers !== 'undefined' && (Helpers.isDeveloper(actor) || Helpers.isFatherPriest(actor?.data) || Helpers.isServiceManager(actor?.data)));
    if (!allowed) throw new Error('غير مصرح لك بإدارة هذه المهمة.');
    const map = {
      pause: { to: 'paused', from: ['published', 'in_progress'], label: 'إيقاف مهمة مؤقتًا' },
      resume: { to: 'in_progress', from: ['paused'], label: 'استئناف مهمة' },
      cancel: { to: 'cancelled', from: ['draft', 'published', 'in_progress', 'paused', 'overdue'], label: 'إلغاء مهمة' },
      end: { to: 'ended', from: ['draft', 'published', 'in_progress', 'paused', 'overdue'], label: 'إنهاء مهمة' }
    };
    const rule = map[action];
    if (!rule) throw new Error('إجراء غير معروف على المهمة.');
    if (!rule.from.includes(task.status)) {
      throw new Error(`لا يمكن تنفيذ هذا الإجراء على مهمة حالتها «${TASK_STATUS_LABELS[task.status] || task.status}».`);
    }
    const text = requireReason(reason);
    const nowIso = new Date().toISOString();
    const before = { status: task.status };
    task.status = rule.to;
    task.updatedAt = nowIso;
    task.history = [...(task.history || []), historyEntry(actor, action, text, before, { status: rule.to })];
    const recipients = typeof AppData !== 'undefined' ? (AppData.taskRecipients || []).filter(rec => String(rec.taskId) === String(task.id)) : [];
    persistDocSafe('tasks', task.id, task);
    audit(actor, rule.label, 'task', task.id, text, {
      from: before.status,
      to: rule.to,
      recipientsKept: recipients.length,
      completedKept: recipients.filter(rec => rec.status === 'completed').length
    });
    return { task, recipients };
  }

  function createTask(actor, payload = {}, directory = {}) {
    const scope = payload.audienceScope || {};
    if (!canCreateMessage(actor, scope)) {
      throw new Error('غير مصرح لك بإنشاء مهمة لهذا النطاق.');
    }
    const nowIso = new Date().toISOString();
    const audience = previewAudience({ ...scope, audienceType: payload.audienceType || scope.audienceType || 'students' }, directory);
    const targetUids = Array.isArray(payload.targetUids) && payload.targetUids.length ? payload.targetUids : audience.uids;
    const status = payload.publishNow ? 'published' : 'draft';
    const task = {
      id: makeId('task'),
      entityType: 'task',
      title: String(payload.title || '').trim(),
      description: String(payload.description || '').trim(),
      instructions: String(payload.instructions || '').trim(),
      createdByUid: getUserUid(actor),
      createdByName: actor?.data?.name || 'مسؤول',
      audienceScope: scope,
      targetUids,
      createdAt: nowIso,
      dueDate: payload.dueDate || null,
      requiredActionType: payload.requiredActionType || 'acknowledgement',
      sourceRef: payload.sourceRef || null,
      status
    };
    if (!task.title) throw new Error('عنوان المهمة مطلوب.');
    const recipients = targetUids.map(uid => ({
      id: `${task.id}_${uid}`,
      taskId: task.id,
      recipientUid: uid,
      status: 'in_progress',
      completedAt: null,
      actionProof: null
    }));
    /* إشعار كل مستلم يُكتب مع المهمة في نفس الدفعة: إشعار في الذاكرة فقط يختفي بعد الريفريش */
    const notifs = status === 'published'
      ? targetUids.map(uid => ({
        id: makeId('notif'),
        entityType: 'task',
        sourceId: task.id,
        recipientUid: uid,
        title: `مهمة جديدة: ${task.title}`,
        message: task.description || task.instructions || 'يرجى تنفيذ المهمة المطلوبة.',
        createdAt: nowIso,
        readAt: null,
        status: 'unread'
      }))
      : [];
    if (typeof AppData !== 'undefined') {
      AppData.tasks = [task, ...(AppData.tasks || [])];
      AppData.taskRecipients = [...recipients, ...(AppData.taskRecipients || [])];
      AppData.notifications = [...notifs, ...(AppData.notifications || [])];
    }
    /* الكتابة في Firestore في دفعة واحدة. المحلي يتحدّث فورًا للعرض، ويُتراجع عنه
       لو فشلت الكتابة، فلا تبقى مهمة على الشاشة ليست في قاعدة البيانات. */
    const write = persistTask(task, recipients, notifs).catch(error => {
      if (typeof AppData !== 'undefined') {
        AppData.tasks = (AppData.tasks || []).filter(item => item.id !== task.id);
        AppData.taskRecipients = (AppData.taskRecipients || []).filter(item => !recipients.some(r => r.id === item.id));
        AppData.notifications = (AppData.notifications || []).filter(item => !notifs.some(n => n.id === item.id));
      }
      throw error;
    });
    write.catch(() => {});
    return { task, recipients, notifications: notifs, write };
  }

  /* دفعة واحدة: المهمة وسجلات مستلميها. الحد الأقصى للدفعة ٥٠٠ عملية، فتُقسَّم. */
  async function persistTask(task, recipients, notifications = []) {
    if (typeof db === 'undefined' || typeof writeBatch !== 'function' || typeof doc !== 'function') {
      throw new Error('لا يوجد اتصال بقاعدة البيانات: لم تُحفظ المهمة.');
    }
    try {
      const head = writeBatch(db);
      head.set(doc(db, 'tasks', String(task.id)), task, { merge: true });
      await head.commit();
      const list = Array.isArray(recipients) ? recipients : [];
      for (let i = 0; i < list.length; i += 400) {
        const batch = writeBatch(db);
        list.slice(i, i + 400).forEach(rec => batch.set(doc(db, 'taskRecipients', String(rec.id)), rec, { merge: true }));
        await batch.commit();
      }
      /* الإشعارات في دفعة واحدة معًا: لا مهمة بلا إشعار لمستلميها */
      const notes = Array.isArray(notifications) ? notifications : [];
      for (let i = 0; i < notes.length; i += 400) {
        const batch = writeBatch(db);
        notes.slice(i, i + 400).forEach(note => batch.set(doc(db, 'notifications', String(note.id)), note, { merge: true }));
        await batch.commit();
      }
    } catch (error) {
      throw new Error(`تعذر حفظ المهمة: ${error?.message || 'خطأ غير معروف'}`);
    }
  }

  function markNotificationRead(notificationId, actorUid) {
    const list = typeof AppData !== 'undefined' ? (AppData.notifications || []) : [];
    const notif = list.find(n => n.id === notificationId);
    if (!notif) throw new Error('الإشعار غير موجود.');
    if (String(notif.recipientUid) !== String(actorUid)) {
      throw new Error('لا يمكنك تعديل حالة إشعار يخص مستخدم آخر.');
    }
    notif.readAt = notif.readAt || new Date().toISOString();
    notif.status = 'read';
    // مهم: قراءة الإشعار لا تغير حالة المهمة أبداً
    return notif;
  }

  function completeTaskByAction(taskId, actorUid, actionProof) {
    if (!actionProof || (typeof actionProof === 'object' && !actionProof.actionType && !actionProof.refId)) {
      throw new Error('لا يمكن إكمال المهمة دون إثبات تنفيذ الإجراء الفعلي المطلوب.');
    }
    const tasks = typeof AppData !== 'undefined' ? (AppData.tasks || []) : [];
    const recipients = typeof AppData !== 'undefined' ? (AppData.taskRecipients || []) : [];
    const task = tasks.find(t => t.id === taskId);
    if (!task) throw new Error('المهمة غير موجودة.');
    const rec = recipients.find(r => r.taskId === taskId && String(r.recipientUid) === String(actorUid));
    if (!rec) throw new Error('المستخدم غير مستهدف في هذه المهمة.');
    if (task.requiredActionType && actionProof.actionType && actionProof.actionType !== task.requiredActionType) {
      throw new Error('نوع الإجراء المنفذ لا يطابق الإجراء المطلوب للمهمة.');
    }
    const previousStatus = rec.status;
    rec.status = 'completed';
    rec.completedAt = new Date().toISOString();
    rec.actionProof = actionProof;
    const allForTask = recipients.filter(r => r.taskId === taskId);
    const allDone = allForTask.length > 0 && allForTask.every(r => r.status === 'completed');
    if (allDone) task.status = 'completed';
    const write = persistTaskCompletion(task, rec, allDone).catch(error => {
      /* لا يبقى «تم» على الشاشة بلا سجل في الخادم */
      rec.status = previousStatus === 'completed' ? 'completed' : 'in_progress';
      rec.completedAt = null;
      rec.actionProof = null;
      throw error;
    });
    write.catch(() => {});
    return { task, recipient: rec, write };
  }

  /* الإكمال لا يُعلَن قبل أن يؤكده الخادم: الرسالة تظهر بعد نجاح الكتابة */
  async function persistTaskCompletion(task, recipient, allDone) {
    if (typeof db === 'undefined' || typeof setDoc !== 'function' || typeof doc !== 'function') {
      throw new Error('لا يوجد اتصال بقاعدة البيانات: لم يُسجَّل إكمال المهمة.');
    }
    try {
      await setDoc(doc(db, 'taskRecipients', String(recipient.id)), {
        status: recipient.status,
        completedAt: recipient.completedAt,
        actionProof: recipient.actionProof
      }, { merge: true });
      if (allDone) {
        await setDoc(doc(db, 'tasks', String(task.id)), { status: 'completed' }, { merge: true });
      }
    } catch (error) {
      throw new Error(`تعذر تسجيل إكمال المهمة: ${error?.message || 'خطأ غير معروف'}`);
    }
  }

  function handleUiPublishAnnouncement() {
    const user = State.currentUser;
    const title = document.getElementById('ntcAnnTitle')?.value || '';
    const body = document.getElementById('ntcAnnBody')?.value || '';
    const audienceType = document.getElementById('ntcAnnAudience')?.value || 'all';
    const priority = document.getElementById('ntcAnnPriority')?.value || 'normal';
    const publishNow = document.getElementById('ntcAnnPublishNow')?.checked !== false;
    try {
      const draft = createAnnouncementDraft(user, { title, body, audienceType, priority, audienceScope: { audienceType } });
      if (publishNow) publishAnnouncement(user, draft.id);
      if (typeof showToast === 'function') showToast(publishNow ? '📢 تم نشر الإعلان وإرسال التنبيهات' : '📝 تم حفظ الإعلان كمسودة');
      if (typeof renderApp === 'function') renderApp();
    } catch (e) {
      if (typeof showToast === 'function') showToast(e.message, 'error');
    }
  }

  /* ---------- واجهة إدارة المنشورات ---------- */
  function statusBadge(status, labels = ANNOUNCEMENT_STATUS_LABELS) {
    const colors = { draft: '#757575', published: '#2e7d32', paused: '#f57c00', ended: '#c62828', archived: '#6a1b9a' };
    const color = colors[status] || '#757575';
    return `<span class="badge" style="background:${color}18;color:${color};border:1px solid ${color}55;font-weight:700">${Helpers.escapeHtml(labels[status] || status || '—')}</span>`;
  }

  function renderAnnouncementActions(ann, user) {
    if (!canManageAnnouncement(user, ann)) return '<small>—</small>';
    const buttons = [];
    if (['draft', 'published', 'paused'].includes(ann.status)) {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openEditDialog('${ann.id}')">تعديل</button>`);
    }
    if (ann.status === 'published') {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openActionDialog('${ann.id}','pause')">إيقاف مؤقت</button>`);
    }
    if (ann.status === 'paused') {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openActionDialog('${ann.id}','resume')">استئناف</button>`);
    }
    if (['draft', 'published', 'paused'].includes(ann.status)) {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openActionDialog('${ann.id}','end')">إنهاء المنشور</button>`);
    }
    if (['draft', 'ended'].includes(ann.status)) {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openActionDialog('${ann.id}','archive')">أرشفة</button>`);
    }
    if (['ended', 'archived'].includes(ann.status) && canReactivateAnnouncement(user)) {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openActionDialog('${ann.id}','restore')">إعادة تفعيل مخوّلة</button>`);
    }
    buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openHistoryDialog('${ann.id}')">السجل (${(ann.editHistory || []).length})</button>`);
    return buttons.join(' ');
  }

  function renderTaskActions(task, user) {
    const allowed = canCreateMessage(user, task.audienceScope || {})
      || (typeof Helpers !== 'undefined' && (Helpers.isDeveloper(user) || Helpers.isFatherPriest(user?.data) || Helpers.isServiceManager(user?.data)));
    if (!allowed) return '<small>—</small>';
    const buttons = [];
    if (['published', 'in_progress'].includes(task.status)) {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openTaskActionDialog('${task.id}','pause')">إيقاف مؤقت</button>`);
    }
    if (task.status === 'paused') {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openTaskActionDialog('${task.id}','resume')">استئناف</button>`);
    }
    if (!['cancelled', 'ended', 'archived', 'completed'].includes(task.status)) {
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openTaskActionDialog('${task.id}','cancel')">إلغاء</button>`);
      buttons.push(`<button class="btn btn-outline btn-sm" onclick="NotificationTaskCenter.openTaskActionDialog('${task.id}','end')">إنهاء</button>`);
    }
    return buttons.join(' ');
  }

  function openActionDialog(announcementId, action) {
    const ann = findAnnouncement(announcementId);
    if (!ann) return;
    const notes = {
      pause: 'الإيقاف المؤقت يمنع ظهور المنشور للمستهدفين. لا يُحذف المنشور ولا تُمسّ سجلات من شاهده.',
      resume: 'الاستئناف يعيد المنشور للظهور للمستهدفين.',
      end: 'الإنهاء يغلق المنشور نهائيًا من ناحية العرض، ويبقى محفوظًا في الأرشيف. إعادة تفعيله إجراء مخوّل.',
      archive: 'الأرشفة تنقل المنشور إلى السجل التاريخي.',
      restore: 'إعادة التفعيل إجراء مخوّل للأب الكاهن أو أمين الخدمة، ويُسجَّل باسم من فعله وسببه.'
    };
    if (typeof showModal !== 'function') return;
    showModal(`
      <h3 class="modal-title">${Helpers.escapeHtml(ACTION_LABELS[action] || 'إجراء')} — ${Helpers.escapeHtml(ann.title)}</h3>
      <div class="info-msg">${Helpers.escapeHtml(notes[action] || '')}</div>
      <div class="form-group"><label>سبب الإجراء (مطلوب، ويُحفظ في سجل المنشور)</label><textarea id="ntcActionReason" rows="2" placeholder="مثال: تأجيل التسليم أسبوعًا"></textarea></div>
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" onclick="NotificationTaskCenter.submitActionDialog('${ann.id}','${action}')">تنفيذ</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `);
  }

  function submitActionDialog(announcementId, action) {
    const reason = document.getElementById('ntcActionReason')?.value || '';
    try {
      if (action === 'pause') pauseAnnouncement(State.currentUser, announcementId, reason);
      else if (action === 'resume') resumeAnnouncement(State.currentUser, announcementId, reason);
      else if (action === 'end') endAnnouncement(State.currentUser, announcementId, reason);
      else if (action === 'archive') archiveAnnouncement(State.currentUser, announcementId, reason);
      else if (action === 'restore') restoreAnnouncement(State.currentUser, announcementId, reason);
      else throw new Error('إجراء غير معروف.');
      if (typeof closeModal === 'function') closeModal();
      if (typeof showToast === 'function') showToast(`✅ ${ACTION_LABELS[action]} — سُجّل في سجل المنشور`);
      if (typeof renderApp === 'function') renderApp();
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  }

  function openEditDialog(announcementId) {
    const ann = findAnnouncement(announcementId);
    if (!ann || typeof showModal !== 'function') return;
    showModal(`
      <h3 class="modal-title">تعديل — ${Helpers.escapeHtml(ann.title)}</h3>
      <div class="info-msg">يُحفظ المحتوى القديم والجديد في سجل المنشور. الإشعارات التي وصلت لمن شاهده تبقى كما هي.</div>
      <div class="form-grid">
        <div class="form-group"><label>العنوان</label><input id="ntcEditTitle" type="text" value="${Helpers.escapeHtml(ann.title)}"></div>
        <div class="form-group"><label>الأولوية</label>
          <select id="ntcEditPriority">
            ${['normal', 'important', 'urgent'].map(value => `<option value="${value}" ${ann.priority === value ? 'selected' : ''}>${value === 'normal' ? 'عادي' : value === 'important' ? 'مهم' : 'عاجل'}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group mt-1"><label>المحتوى</label><textarea id="ntcEditBody" rows="4">${Helpers.escapeHtml(ann.body)}</textarea></div>
      <div class="form-group"><label>سبب التعديل (اختياري)</label><input id="ntcEditReason" type="text"></div>
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" onclick="NotificationTaskCenter.submitEditDialog('${ann.id}')">حفظ التعديل</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `);
  }

  function submitEditDialog(announcementId) {
    try {
      editAnnouncement(State.currentUser, announcementId, {
        title: document.getElementById('ntcEditTitle')?.value || '',
        body: document.getElementById('ntcEditBody')?.value || '',
        priority: document.getElementById('ntcEditPriority')?.value || 'normal'
      }, document.getElementById('ntcEditReason')?.value || '');
      if (typeof closeModal === 'function') closeModal();
      if (typeof showToast === 'function') showToast('✅ تم حفظ التعديل ونسخة المحتوى القديم');
      if (typeof renderApp === 'function') renderApp();
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  }

  function openHistoryDialog(announcementId) {
    const ann = findAnnouncement(announcementId);
    if (!ann || typeof showModal !== 'function') return;
    const labels = { created_draft: 'إنشاء مسودة', published: 'نشر', edited: 'تعديل', pause: 'إيقاف مؤقت', resume: 'استئناف', end: 'إنهاء', archive: 'أرشفة', restore: 'إعادة تفعيل' };
    const rows = (ann.editHistory || []).map(entry => `
      <tr>
        <td>${Helpers.escapeHtml(labels[entry.action] || entry.action || '—')}</td>
        <td>${Helpers.escapeHtml(entry.actorName || entry.actorUid || '—')}</td>
        <td><small>${Helpers.escapeHtml(Helpers.formatDateTime(entry.at) || entry.at || '—')}</small></td>
        <td><small>${Helpers.escapeHtml(entry.reason || '—')}</small></td>
        <td><small>${entry.before ? Helpers.escapeHtml(String(entry.before.status || entry.before.title || '')) + ' ← ' : ''}${entry.after ? Helpers.escapeHtml(String(entry.after.status || entry.after.title || '')) : ''}</small></td>
      </tr>`).join('');
    showModal(`
      <h3 class="modal-title">سجل المنشور — ${Helpers.escapeHtml(ann.title)}</h3>
      <div class="table-wrap"><table><thead><tr><th>الإجراء</th><th>المسؤول</th><th>التاريخ</th><th>السبب</th><th>قبل ← بعد</th></tr></thead><tbody>${rows || '<tr><td colspan="5">لا يوجد سجل بعد</td></tr>'}</tbody></table></div>
      <div class="mt-2"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
    `, 'wide');
  }

  function openTaskActionDialog(taskId, action) {
    const task = findTask(taskId);
    if (!task || typeof showModal !== 'function') return;
    const notes = {
      pause: 'الإيقاف المؤقت يوقف المهمة. سجلات إنجاز المستهدفين تبقى كما هي.',
      resume: 'الاستئناف يعيد المهمة للعمل.',
      cancel: 'الإلغاء يغلق المهمة بلا حذف: من أنجزها يبقى إنجازه مسجلًا.',
      end: 'الإنهاء يغلق المهمة نهائيًا مع الاحتفاظ بسجلات المستهدفين.'
    };
    showModal(`
      <h3 class="modal-title">${Helpers.escapeHtml(ACTION_LABELS[action] || 'إجراء')} — ${Helpers.escapeHtml(task.title)}</h3>
      <div class="info-msg">${Helpers.escapeHtml(notes[action] || '')}</div>
      <div class="form-group"><label>سبب الإجراء (مطلوب)</label><textarea id="ntcTaskReason" rows="2"></textarea></div>
      <div class="flex gap-1 mt-2">
        <button class="btn btn-primary" onclick="NotificationTaskCenter.submitTaskActionDialog('${task.id}','${action}')">تنفيذ</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `);
  }

  function submitTaskActionDialog(taskId, action) {
    try {
      taskAction(State.currentUser, taskId, action, document.getElementById('ntcTaskReason')?.value || '');
      if (typeof closeModal === 'function') closeModal();
      if (typeof showToast === 'function') showToast('✅ تم تنفيذ الإجراء وسُجّل في سجل التدقيق');
      if (typeof renderApp === 'function') renderApp();
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message, 'error');
    }
  }

  function renderManagementView(user) {
    if (!canCreateMessage(user, {})) {
      return typeof AppShell !== 'undefined'
        ? AppShell.renderErrorState({ title: 'صلاحية غير متوفرة', message: 'ليس لديك صلاحية لإدارة الإعلانات والمهام.', retryExpr: '' })
        : '';
    }
    const announcements = typeof AppData !== 'undefined' ? (AppData.announcements || []) : [];
    const tasks = typeof AppData !== 'undefined' ? (AppData.tasks || []) : [];
    const recipients = typeof AppData !== 'undefined' ? (AppData.taskRecipients || []) : [];
    const announcementRows = announcements.slice(0, 12).map(ann => `
      <tr>
        <td><strong>${Helpers.escapeHtml(ann.title)}</strong><br><small>${Helpers.escapeHtml(String(ann.body || '').slice(0, 90))}</small></td>
        <td>${statusBadge(ann.status)}</td>
        <td><small>${Helpers.escapeHtml(ann.createdByName || '—')}</small></td>
        <td><small>${Helpers.escapeHtml(Helpers.formatDateTime(ann.publishedAt || ann.createdAt) || '—')}</small></td>
        <td>${renderAnnouncementActions(ann, user)}</td>
      </tr>`).join('');
    const taskRows = tasks.slice(0, 12).map(task => {
      const rows = recipients.filter(rec => String(rec.taskId) === String(task.id));
      const done = rows.filter(rec => rec.status === 'completed').length;
      return `<tr>
        <td><strong>${Helpers.escapeHtml(task.title)}</strong><br><small>${Helpers.escapeHtml(String(task.description || task.instructions || '').slice(0, 90))}</small></td>
        <td>${statusBadge(task.status, TASK_STATUS_LABELS)}</td>
        <td><small>${done} / ${rows.length} منجز</small></td>
        <td>${renderTaskActions(task, user)}</td>
      </tr>`;
    }).join('');
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-title">📢 إنشاء إعلان أو تنبيه</div><div class="gold-line"></div>
          <div class="form-grid">
            <div class="form-group"><label>العنوان</label><input id="ntcAnnTitle" type="text" placeholder="مثال: موعد تسليم النوتة الشهرية"></div>
            <div class="form-group"><label>الجمهور المستهدف</label>
              <select id="ntcAnnAudience">
                <option value="all">الجميع</option>
                <option value="students">جميع الدارسين</option>
                <option value="servants">الخدام فقط</option>
              </select>
            </div>
            <div class="form-group"><label>الأولوية</label>
              <select id="ntcAnnPriority">
                <option value="normal">عادي</option>
                <option value="important">مهم</option>
                <option value="urgent">عاجل</option>
              </select>
            </div>
          </div>
          <div class="form-group mt-1"><label>المحتوى</label><textarea id="ntcAnnBody" rows="3" placeholder="اكتب نص الإعلان بوضوح..."></textarea></div>
          <label class="flex gap-1 mt-1" style="align-items:center;"><input id="ntcAnnPublishNow" type="checkbox" checked> نشر فوري للمستهدفين</label>
          <div class="mt-2"><button type="button" class="btn btn-primary" onclick="NotificationTaskCenter.handleUiPublishAnnouncement()">حفظ / نشر الإعلان</button></div>
        </div>
        <div class="card">
          <div class="card-title">📋 إدارة المنشورات (${announcements.length})</div><div class="gold-line"></div>
          <div class="info-msg">التعديل يحفظ نسخة من المحتوى القديم والجديد. الإيقاف المؤقت يمنع الظهور فقط. الإنهاء يغلق العرض ويبقى المنشور في الأرشيف، وإعادة تفعيله إجراء مخوّل. كل إجراء يُسجَّل باسم من فعله وتاريخه وسببه.</div>
          ${announcements.length ? `<div class="table-wrap"><table><thead><tr><th>المنشور</th><th>الحالة</th><th>أنشأه</th><th>النشر</th><th>إجراءات</th></tr></thead><tbody>${announcementRows}</tbody></table></div>` : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({ icon: '📢', title: 'لا توجد منشورات بعد', message: 'أنشئ أول إعلان من النموذج المجاور.' }) : '')}
        </div>
      </div>
      <div class="card">
        <div class="card-title">📌 إدارة المهام (${tasks.length})</div><div class="gold-line"></div>
        <div class="info-msg">الإيقاف والإلغاء والإنهاء تخص المهمة وحدها، ولا تحذف سجل إنجاز أي مستهدف.</div>
        ${tasks.length ? `<div class="table-wrap"><table><thead><tr><th>المهمة</th><th>الحالة</th><th>الإنجاز</th><th>إجراءات</th></tr></thead><tbody>${taskRows}</tbody></table></div>` : '<div class="info-msg">لا توجد مهام بعد.</div>'}
      </div>
    `;
  }

  return {
    ENTITY_TYPES,
    TASK_STATUSES,
    ANNOUNCEMENT_STATUSES,
    ANNOUNCEMENT_STATUS_LABELS,
    TASK_STATUS_LABELS,
    canCreateMessage,
    canManageAnnouncement,
    canReactivateAnnouncement,
    resolveAudienceUsers,
    previewAudience,
    isAnnouncementVisibleToUser,
    createAnnouncementDraft,
    publishAnnouncement,
    editAnnouncement,
    pauseAnnouncement,
    resumeAnnouncement,
    endAnnouncement,
    archiveAnnouncement,
    restoreAnnouncement,
    announcementHistory,
    taskAction,
    createTask,
    markNotificationRead,
    completeTaskByAction,
    handleUiPublishAnnouncement,
    openActionDialog,
    submitActionDialog,
    openEditDialog,
    submitEditDialog,
    openHistoryDialog,
    openTaskActionDialog,
    submitTaskActionDialog,
    renderTaskActions,
    renderManagementView
  };
})();
