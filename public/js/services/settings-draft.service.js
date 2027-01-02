/* ============================================================
   طابور اعتماد تغييرات الإعدادات.
   الأمين المساعد (أو الأمين) يقترح قيمة، وأمين الخدمة يحوّلها، والأب الكاهن يعتمد.
   القيمة لا تُكتب إلا عند الاعتماد، والكتابة تمر من بوابة الإعدادات باسم المعتمِد.
   من غير إصدارات ولا تواريخ سريان.
   ============================================================ */
const SettingsDraft = (() => {
  const COLLECTION = 'settingsDrafts';
  const STATUS = {
    pendingManager: 'pending_manager',   /* بانتظار تحويل أمين الخدمة */
    pendingPriest: 'pending_priest',     /* بانتظار قرار الأب الكاهن */
    approved: 'approved',
    rejected: 'rejected'
  };
  const STATUS_LABELS = {
    pending_manager: 'بانتظار تحويل أمين الخدمة',
    pending_priest: 'بانتظار اعتماد الأب الكاهن',
    approved: 'معتمد',
    rejected: 'مرفوض'
  };
  const PROPOSER_ROLES = ['assistant_service_manager', 'service_manager', 'priest'];

  /* معرّف الحساب: كائن المستخدم في التطبيق لا يحمل uid دائمًا، والقواعد تقارن
     به، فنقرأه من كل مكان ممكن بدل أن يُرفض الطلب بلا سبب ظاهر. */
  const uidOf = user => String(
    user?.uid || user?.data?.uid || user?.id || user?.data?.id
    || (typeof auth !== 'undefined' && auth && auth.currentUser ? auth.currentUser.uid : '')
    || ''
  );
  const roleOf = user => String(user?.role || user?.data?.role || '');
  const isPriest = user => roleOf(user) === 'priest';
  const isManager = user => roleOf(user) === 'service_manager';
  const isAssistant = user => roleOf(user) === 'assistant_service_manager';

  /* المسار: اقتراح المساعد يحتاج تحويلًا من أمين الخدمة، واقتراح الأمين يذهب
     للأب الكاهن مباشرة، واقتراح الأب الكاهن ينتظر قراره هو. */
  function route(proposerRole) {
    return String(proposerRole) === 'assistant_service_manager' ? STATUS.pendingManager : STATUS.pendingPriest;
  }

  const isDev = user => ['dev', 'developer'].includes(roleOf(user));
  const canPropose = user => !isDev(user) && PROPOSER_ROLES.includes(roleOf(user))
    && (roleOf(user) !== 'assistant_service_manager' || (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.canProposeKey === 'function'
      ? SettingsRegistry.canProposeKey('centerName', user) || SettingsRegistry.canProposeKey('successPolicy', user)
      : false));
  const canForward = user => !isDev(user) && (isManager(user) || isPriest(user));
  const canDecide = user => !isDev(user) && isPriest(user);

  const drafts = () => (typeof AppData !== 'undefined' && Array.isArray(AppData.settingsDrafts) ? AppData.settingsDrafts : []);

  /* اقتراح أحدث على المفتاح نفسه: لا يُعتمد القديم قبل البت في الأحدث */
  function newerSibling(draft) {
    if (!draft) return null;
    return drafts().find(item => item
      && String(item.id) !== String(draft.id)
      && String(item.key) === String(draft.key)
      && [STATUS.pendingManager, STATUS.pendingPriest].includes(item.status)
      && String(item.proposedAt || '') > String(draft.proposedAt || '')) || null;
  }
  const conflictOf = draft => {
    const newer = newerSibling(draft);
    return newer ? { code: 'newer_request', requestId: newer.id, message: 'يوجد اقتراح أحدث لنفس الإعداد لم يُبتّ فيه بعد — بتّ في الأحدث أولًا.' } : null;
  };
  function formatValue(value) {
    if (value === undefined || value === null || value === '') return '—';
    if (typeof value === 'object') {
      try { return JSON.stringify(value).slice(0, 160); } catch (_) { return '—'; }
    }
    return String(value).slice(0, 160);
  }
  function studentCountFor(draft) {
    const list = (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [];
    const book = String(draft?.scope || '').trim();
    const inactive = ['منسحب', 'غير نشط', 'متخرج', 'خريج'];
    return list.filter(s => s && !s.archived && !inactive.includes(String(s.status || '')) && (!book || String(s.studyBook || '') === book)).length;
  }
  function impactOf(draft) {
    const affects = affectsOf(draft?.key);
    const out = [];
    if (affects.includes('students')) out.push({ label: 'الدارسون المتأثرون', value: `${studentCountFor(draft)} دارس` });
    if (affects.includes('servants')) out.push({ label: 'الخدام', value: 'كل الخدام' });
    const others = affects.filter(item => !['students', 'servants'].includes(item));
    if (others.length) out.push({ label: 'الأثر', value: others.join('، ') });
    if (!out.length) out.push({ label: 'الأثر', value: 'إعداد تشغيلي أو شكلي' });
    return out;
  }
  function describeDraft(draft) {
    const key = draft?.key || '';
    const entry = (typeof SettingsRegistry !== 'undefined' && SettingsRegistry.get) ? SettingsRegistry.get(key) : null;
    const before = (typeof AppData !== 'undefined' && AppData && AppData.settings) ? AppData.settings[key] : undefined;
    const type = entry?.scope === 'term' ? 'إعداد ترم' : (entry?.kind === 'structure' ? 'بنية أو قوائم' : 'إعداد عام');
    return {
      key,
      label: draft?.label || (entry && entry.label) || key,
      type,
      before,
      after: draft?.value,
      reason: draft?.reason || '',
      status: draft?.status,
      statusLabel: STATUS_LABELS[draft?.status] || draft?.status || '',
      impact: impactOf(draft),
      conflict: conflictOf(draft)
    };
  }

  /* الطلبات التي تخص هذا المستخدم الآن: الأمين يرى ما يحتاج تحويلًا، والأب الكاهن
     يرى ما وصل إليه، وصاحب الاقتراح يرى اقتراحه في كل حالاته. */
  function pendingFor(user) {
    const role = roleOf(user);
    return drafts().filter(item => {
      if (!item) return false;
      if (item.status === STATUS.approved || item.status === STATUS.rejected) return false;
      if (item.status === STATUS.pendingManager) return isManager(user) || isPriest(user) || item.proposedById === user?.uid;
      if (item.status === STATUS.pendingPriest) return isPriest(user) || item.proposedById === user?.uid;
      return false;
    });
  }

  /* ---------------- الإشعارات ----------------
     نفس آلية النظام: مستند في مجموعة notifications لكل مستلم، مع جرس الإشعارات. */
  function staffPool() {
    const app = (typeof AppData !== 'undefined') ? AppData : {};
    return [...(app.priests || []), ...(app.admins || []), ...(app.servants || [])];
  }
  function roleOfRecord(record) {
    return String(record?.role || record?.adminRole || record?.data?.role || '');
  }
  function recipientsFor(roles) {
    const wanted = Array.isArray(roles) ? roles.map(String) : [String(roles)];
    const uids = staffPool()
      .filter(record => record && record.uid && wanted.includes(roleOfRecord(record)))
      .map(record => String(record.uid));
    return [...new Set(uids)];
  }
  /* «مين بيتأثر» تقرأ من السجل، والإشعار يتبع الأثر لا الدور. */
  function affectsOf(key) {
    return (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.affectsOf === 'function')
      ? SettingsRegistry.affectsOf(key) : [];
  }
  function studentsAffected(key) {
    return affectsOf(key).includes('students')
      && typeof SettingsRegistry !== 'undefined'
      && typeof SettingsRegistry.studentSignalFor === 'function'
      && SettingsRegistry.studentSignalFor(key);
  }
  /* الترم بدأ فعلاً؟ قبل بدايته لا إشعار للدارسين: مفيش نتيجة ولا حضور ليتغيّر. */
  function termRunning() {
    if (typeof TermSettings === 'undefined' || typeof AppData === 'undefined') return false;
    const id = String((AppData.settings || {}).activeTermId || '');
    if (!id) return false;
    if (typeof TermSettings.isLocked === 'function' && TermSettings.isLocked(id)) return true;
    const term = typeof TermSettings.catalog === 'function' ? TermSettings.catalog().find(t => String(t.id) === id) : null;
    return Boolean(term && typeof TermSettings.termStarted === 'function' && TermSettings.termStarted(term));
  }
  /* كل الخدام، لا المسؤولين عن الكتاب وحده */
  function servantsPool() {
    return ((typeof AppData !== 'undefined' && AppData.servants) || []).map(record => String(record?.uid || '')).filter(Boolean);
  }
  /* دارسو الترم النشط؛ ولو الطلب محدد بكتاب، دارسو الكتاب ده وحده */
  function studentsPool(draft) {
    const list = ((typeof AppData !== 'undefined' && AppData.students) || []);
    const book = String(draft?.scope || '').trim();
    const inactive = ['منسحب', 'غير نشط', 'متخرج', 'خريج'];
    return list
      .filter(record => record && record.uid && !inactive.includes(String(record.status || '')))
      .filter(record => !book || String(record.studyBook || '') === book)
      .map(record => String(record.uid));
  }
  /* مستقبلو إشعار الاعتماد: صاحب الطلب دايمًا، ثم الجهة المتأثرة */
  function approvalRecipients(draft) {
    const targets = [String(draft?.proposedById || '')];
    if (affectsOf(draft?.key).includes('servants')) targets.push(...servantsPool());
    if (studentsAffected(draft?.key) && termRunning()) targets.push(...studentsPool(draft));
    return [...new Set(targets.filter(Boolean))];
  }
  /* الدور على الشاشة بالعربية: الكود التقني (assistant_service_manager) للسجل فقط */
  function roleLabel(role) {
    const code = String(role || '');
    if (!code) return '';
    if (typeof Helpers !== 'undefined' && typeof Helpers.getRoleDisplay === 'function') {
      const display = Helpers.getRoleDisplay({ role: code, adminRole: code });
      if (display && display.label) return display.label;
    }
    return code;
  }
  function notify(uids, { title, message, sourceId }) {
    const list = [...new Set((uids || []).filter(Boolean).map(String))];
    if (!list.length) return 0;
    const nowIso = new Date().toISOString();
    const created = list.map(uid => ({
      id: makeId('notif'),
      entityType: 'settingsDraft',
      sourceId: String(sourceId || ''),
      recipientUid: uid,
      title: String(title || ''),
      message: String(message || ''),
      priority: 'important',
      createdAt: nowIso,
      readAt: null,
      status: 'unread'
    }));
    /* الإشعار يُحفظ في Firestore عبر بوابة واحدة؛ وفشله لا يلغي الطلب، لكنه يُعلَن */
    const write = (typeof DB !== 'undefined' && typeof DB.pushNotifications === 'function')
      ? DB.pushNotifications(created).catch(error => {
        if (typeof showToast === 'function') showToast(error?.message || 'تعذّر إرسال الإشعار', 'error');
        return [];
      })
      : Promise.resolve([]);
    return write;
    return created.length;
  }

  function makeId() {
    return `sd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  async function persist(id, data) {
    if (typeof db === 'undefined' || typeof doc !== 'function' || typeof setDoc !== 'function') {
      throw new Error('لا يوجد اتصال بقاعدة البيانات.');
    }
    await setDoc(doc(db, COLLECTION, String(id)), data, { merge: true });
    return data;
  }

  /* اقتراح قيمة: يُفحص المفتاح في السجل (تعريف ونوع) قبل إنشاء الطلب، ولا تُكتب
     القيمة في الإعدادات هنا إطلاقًا. */
  async function propose({ key, value, reason = '' } = {}) {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canPropose(user)) throw new Error('لا تملك صلاحية اقتراح تعديل الإعدادات.');
    if (typeof SettingsRegistry === 'undefined' || !SettingsRegistry.get(key)) {
      throw new Error(`مفتاح إعدادات غير معرّف في السجل: ${key}`);
    }
    if (typeof SettingsRegistry.canProposeKey === 'function' && !SettingsRegistry.canProposeKey(key, user)) {
      throw new Error(`لا تملك صلاحية اقتراح تعديل «${SettingsRegistry.get(key).label || key}».`);
    }
    const check = SettingsRegistry.validate(key, value);
    if (check && check.ok === false) throw new Error(check.message || 'قيمة غير صالحة.');
    const entry = SettingsRegistry.get(key);
    const id = makeId();
    const data = {
      id, key,
      label: entry.label || key,
      scope: entry.scope || 'global',
      value,
      reason: String(reason || '').slice(0, 400),
      status: route(roleOf(user)),
      proposedBy: String(user?.data?.name || roleOf(user)),
      proposedById: uidOf(user),
      proposedByRole: roleOf(user),
      proposedAt: new Date().toISOString(),
      forwardedBy: '', forwardedById: '', forwardedAt: '',
      decidedBy: '', decidedById: '', decidedAt: '', decisionNote: ''
    };
    await persist(id, data);
    if (typeof AppData !== 'undefined') AppData.settingsDrafts = [...drafts().filter(item => item.id !== id), data];
    /* المسودة تصل أمين الخدمة والأب الكاهن فورًا */
    notify(recipientsFor(['service_manager', 'priest']), {
      title: 'طلب تعديل إعداد بانتظار المراجعة',
      message: `${data.proposedBy}: ${data.label} ← ${typeof value === 'object' ? JSON.stringify(value) : value}`,
      sourceId: id
    });
    return data;
  }

  async function forward(id) {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canForward(user)) throw new Error('تحويل الطلب لأمين الخدمة أو الأب الكاهن وحده.');
    const draft = drafts().find(item => String(item.id) === String(id));
    if (!draft) throw new Error('الطلب غير موجود.');
    if (draft.status !== STATUS.pendingManager) throw new Error('هذا الطلب ليس بانتظار التحويل.');
    const data = { status: STATUS.pendingPriest, forwardedBy: String(user?.data?.name || roleOf(user)), forwardedById: uidOf(user), forwardedAt: new Date().toISOString() };
    await persist(id, data);
    Object.assign(draft, data);
    notify(recipientsFor(['priest']), {
      title: 'طلب تعديل إعداد محوّل إليك',
      message: `${draft.proposedBy} — ${draft.label}`,
      sourceId: id
    });
    return draft;
  }

  /* الاعتماد: الكتابة الوحيدة للقيمة. تمر من بوابة الإعدادات باسم المعتمِد، والسجل
     يذكر من اقترحها ومن اعتمدها. */
  async function approve(id, note = '') {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canDecide(user)) throw new Error('اعتماد تغيير الإعدادات للأب الكاهن وحده.');
    const draft = drafts().find(item => String(item.id) === String(id));
    if (!draft) throw new Error('الطلب غير موجود.');
    if (draft.status !== STATUS.pendingPriest) throw new Error('لا يُعتمد طلب لم يصل إلى الأب الكاهن بعد.');
    const newer = newerSibling(draft);
    if (newer) throw new Error('يوجد اقتراح أحدث لنفس الإعداد لم يُبتّ فيه بعد؛ راجع الأحدث قبل اعتماد القديم.');
    const patch = {};
    patch[draft.key] = draft.value;
    if (typeof DB === 'undefined' || typeof DB.setSettingsConfirmed !== 'function') throw new Error('مخزن الإعدادات غير متاح.');
    const previousValue = (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings[draft.key] : undefined;
    await DB.setSettingsConfirmed(patch);
    const data = { status: STATUS.approved, decidedBy: String(user?.data?.name || roleOf(user)), decidedById: uidOf(user), decidedAt: new Date().toISOString(), decisionNote: String(note || '').slice(0, 400) };
    try {
      await persist(id, data);
    } catch (persistError) {
      /* القيمة اتكتبت والطلب لسه مفتوح: نرجّع القيمة القديمة بدل حالة نص-معتمدة */
      if (previousValue !== undefined && typeof SettingsStore !== 'undefined' && typeof SettingsStore.set === 'function') {
        try { await SettingsStore.set(draft.key, previousValue, { user }); } catch (_) {}
      }
      throw new Error(`تعذّر تحديث حالة طلب الاعتماد (${persistError?.message || 'خطأ غير متوقع'})، وأُرجعت القيمة السابقة.`);
    }
    Object.assign(draft, data);
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      await DB.addLog({ action: `اعتماد تغيير إعداد: ${draft.label || draft.key}`, details: `اعتُمد بواسطة ${data.decidedBy} — اقترحه ${draft.proposedBy || '—'} (${draft.proposedByRole || '—'})` });
    }
    /* صاحب الطلب يعرف دايمًا، ومعاه من يمسّه الإعداد: الخدام أو الدارسون */
    notify(approvalRecipients(draft), {
      title: 'اعتُمد تعديل إعداد',
      message: `${draft.label}: ${typeof draft.value === 'object' ? JSON.stringify(draft.value) : draft.value} — اعتمده ${data.decidedBy}`,
      sourceId: id
    });
    return draft;
  }

  async function reject(id, note = '') {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canDecide(user)) throw new Error('رفض تغيير الإعدادات للأب الكاهن وحده.');
    const draft = drafts().find(item => String(item.id) === String(id));
    if (!draft) throw new Error('الطلب غير موجود.');
    if (draft.status !== STATUS.pendingPriest) throw new Error('لا يُرفض طلب لم يصل إلى الأب الكاهن بعد.');
    const data = { status: STATUS.rejected, decidedBy: String(user?.data?.name || roleOf(user)), decidedById: uidOf(user), decidedAt: new Date().toISOString(), decisionNote: String(note || '').slice(0, 400) };
    await persist(id, data);
    Object.assign(draft, data);
    /* الرفض يبلّغ صاحب المسودة، والقيمة تبقى كما هي */
    notify([draft.proposedById], {
      title: 'رُفض طلب تعديل إعداد',
      message: `${draft.label}${note ? ` — ${String(note).slice(0, 120)}` : ''}`,
      sourceId: id
    });
    return draft;
  }

  /* ---------------- الواجهة ---------------- */
  function statusBadge(status) {
    const state = (typeof ValueState !== 'undefined' && typeof ValueState.stateOfSettingsDraft === 'function')
      ? ValueState.stateOfSettingsDraft(status) : null;
    if (state && typeof UI !== 'undefined' && typeof UI.valueBadge === 'function') return UI.valueBadge({ state });
    const label = STATUS_LABELS[status] || status || '';
    return `<span class="chip gold">${typeof Helpers !== 'undefined' ? Helpers.escapeHtml(label) : label}</span>`;
  }
  function renderPanel(user) {
    const items = pendingFor(user);
    const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
    const rows = items.map(item => {
      const info = describeDraft(item);
      const actions = [];
      if (item.status === STATUS.pendingManager && canForward(user)) {
        actions.push(`<button type="button" class="btn btn-sm btn-primary" onclick="SettingsDraft.handleForward('${esc(item.id)}')">حوّل للأب الكاهن</button>`);
      }
      if (item.status === STATUS.pendingPriest && canDecide(user)) {
        if (info.conflict) {
          actions.push(`<span class="approval-conflict" role="note">⛔ ${esc(info.conflict.message)}</span>`);
        } else {
          actions.push(`<button type="button" class="btn btn-sm btn-primary" onclick="SettingsDraft.handleDecision('${esc(item.id)}','approved')">✅ اعتماد</button>`);
        }
        actions.push(`<button type="button" class="btn btn-sm btn-outline approval-danger" onclick="SettingsDraft.handleDecision('${esc(item.id)}','rejected')">⛔ رفض مع سبب</button>`);
      }
      const impact = (info.impact || []).map(row => `${esc(row.label)}: ${esc(row.value)}`).join(' · ');
      /* اسم الإعداد بالعربية وحده: المفتاح التقني يبقى في السجل، لا على الشاشة */
      return `<tr>
        <td>
          <div class="nm">${esc(item.label || item.key)}</div>
          <small class="text-muted">${esc(info.type || '')}</small>
        </td>
        <td>
          <div class="sd-diff"><span class="diff-before">${esc(formatValue(info.before))}</span> <span class="diff-arrow">←</span> <strong class="diff-after">${esc(formatValue(info.after))}</strong></div>
        </td>
        <td>${esc(info.reason || '—')}</td>
        <td><small>${impact}</small></td>
        <td>${esc(item.proposedBy || '—')}<br><small class="text-muted">${esc(roleLabel(item.proposedByRole))}</small></td>
        <td>${statusBadge(item.status)}</td>
        <td><div class="table-actions">${actions.join(' ') || '—'}</div></td>
      </tr>`;
    }).join('');
    const body = items.length
      ? `<div class="table-wrap"><table class="table-responsive-cards approval-table"><thead><tr><th>الإعداد</th><th>قبل ← بعد</th><th>السبب</th><th>الأثر</th><th>اقترحه</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : '<div class="empty-state">✅ لا طلبات تعديل إعدادات معلّقة.</div>';
    return `<div class="card mb-2" id="settingsDraftPanel">
      <div class="card-title">🛡️ تعديلات الإعدادات بانتظار قرار</div>
      <div class="gold-line"></div>
      ${body}
    </div>`;
  }

  /* قرار من نافذة واحدة: الفروقات والأثر ظاهرة قبل التأكيد، والرفض لا يمر بلا سبب */
  let _pendingDecision = null;
  function handleForward(id) {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canForward(user)) { if (typeof showToast === 'function') showToast('تحويل الطلب لأمين الخدمة أو الأب الكاهن وحده.', 'error'); return; }
    Promise.resolve(forward(id))
      .then(() => {
        if (typeof showToast === 'function') showToast('↪️ تم تحويل الطلب إلى الأب الكاهن');
        if (typeof renderApp === 'function') renderApp();
      })
      .catch(error => { if (typeof showToast === 'function') showToast(error?.message || 'تعذّر تحويل الطلب', 'error'); });
  }
  async function applyDecision(id, decision, note) {
    try {
      if (decision === 'approved') await approve(id, note);
      else await reject(id, note);
      if (typeof closeModal === 'function') closeModal();
      if (typeof showToast === 'function') showToast(decision === 'approved' ? '✅ اعتُمد تعديل الإعداد' : '⛔ رُفض طلب تعديل الإعداد');
      if (typeof renderApp === 'function') renderApp();
    } catch (error) {
      if (typeof showToast === 'function') showToast(error?.message || 'تعذّر تسجيل القرار', 'error');
    }
  }
  function confirmDecision() {
    const pending = _pendingDecision;
    _pendingDecision = null;
    if (!pending) return;
    const note = String(document.getElementById('sdDecisionNote')?.value || '').trim();
    if (pending.decision === 'rejected' && !note) {
      if (typeof showToast === 'function') showToast('سبب الرفض إلزامي', 'error');
      _pendingDecision = pending;
      return;
    }
    applyDecision(pending.id, pending.decision, note);
  }
  function handleDecision(id, decision) {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canDecide(user)) { if (typeof showToast === 'function') showToast('اعتماد تغيير الإعدادات للأب الكاهن وحده.', 'error'); return; }
    const draft = drafts().find(item => String(item.id) === String(id));
    if (!draft) { if (typeof showToast === 'function') showToast('الطلب غير موجود.', 'error'); return; }
    if (decision === 'approved' && newerSibling(draft)) {
      if (typeof showToast === 'function') showToast('يوجد اقتراح أحدث لنفس الإعداد لم يُبتّ فيه بعد؛ راجع الأحدث قبل اعتماد القديم.', 'error');
      return;
    }
    if (typeof showModal !== 'function' || typeof document === 'undefined') {
      const note = (typeof prompt === 'function' ? (prompt(decision === 'rejected' ? 'سبب الرفض (إلزامي):' : 'ملاحظة الاعتماد (اختيارية):') || '') : '');
      if (decision === 'rejected' && !String(note).trim()) {
        if (typeof showToast === 'function') showToast('سبب الرفض إلزامي', 'error');
        return;
      }
      applyDecision(id, decision, note);
      return;
    }
    _pendingDecision = { id, decision };
    const info = describeDraft(draft);
    const impact = (info.impact || []).map(row => `<span class="badge badge-info">${Helpers.escapeHtml(row.label)}: ${Helpers.escapeHtml(row.value)}</span>`).join(' ');
    showModal(`<h3>${decision === 'approved' ? '✅ اعتماد تعديل الإعداد' : '⛔ رفض تعديل الإعداد مع سبب'}</h3>
      <div class="approval-modal-meta">
        <div><strong>${Helpers.escapeHtml(info.label)}</strong> <small class="text-muted">(${Helpers.escapeHtml(info.type)})</small></div>
        <div class="sd-diff mt-1"><span class="diff-before">${Helpers.escapeHtml(formatValue(info.before))}</span> <span class="diff-arrow">←</span> <strong class="diff-after">${Helpers.escapeHtml(formatValue(info.after))}</strong></div>
        ${info.reason ? `<div class="mt-1"><small>سبب الاقتراح: ${Helpers.escapeHtml(info.reason)}</small></div>` : ''}
        <div class="mt-1">${impact}</div>
        <div class="mt-1"><small>مقترح من: ${Helpers.escapeHtml(draft.proposedBy || '—')} (${Helpers.escapeHtml(roleLabel(draft.proposedByRole))})</small></div>
      </div>
      <div class="form-group mt-2"><label>${decision === 'rejected' ? 'سبب الرفض (إلزامي)' : 'ملاحظة الاعتماد (اختيارية)'}</label>
        <textarea id="sdDecisionNote" class="form-control" rows="3" placeholder="${decision === 'rejected' ? 'اكتب سببًا واضحًا لصاحب الاقتراح' : 'ملاحظة تُسجَّل مع القرار'}"></textarea></div>
      <div class="modal-actions mt-2">
        <button type="button" class="btn ${decision === 'approved' ? 'btn-primary' : 'btn-danger'}" onclick="SettingsDraft.confirmDecision()">${decision === 'approved' ? 'تأكيد الاعتماد' : 'تأكيد الرفض'}</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>`);
  }

  /* طلب تعديل من أي شاشة إعدادات: اختيار المفتاح، القيمة المقترحة، والسبب.
     لا يحفظ القيمة — ينشئ طلبًا فقط. */
  function openProposeModal(presetKey = '') {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canPropose(user)) { if (typeof showToast === 'function') showToast('لا تملك صلاحية اقتراح تعديل الإعدادات.', 'error'); return false; }
    if (typeof showModal !== 'function' || typeof SettingsRegistry === 'undefined') return false;
    const keys = SettingsRegistry.keys().filter(key => {
      const entry = SettingsRegistry.get(key);
      return entry && !(Array.isArray(entry.editableBy) && entry.editableBy.includes('system'))
        && (typeof SettingsRegistry.canProposeKey !== 'function' || SettingsRegistry.canProposeKey(key, user));
    });
    const options = keys.map(key => {
      const entry = SettingsRegistry.get(key);
      return `<option value="${Helpers.escapeHtml(key)}" ${key === presetKey ? 'selected' : ''}>${Helpers.escapeHtml(entry.label || key)}</option>`;
    }).join('');
    showModal(`
      <h3>طلب تعديل إعداد</h3>
      <div class="form-group"><label>الإعداد</label><select id="sdKey" class="form-control">${options}</select></div>
      <div class="form-group"><label>القيمة المقترحة</label><input id="sdValue" class="form-control" placeholder="القيمة الجديدة"></div>
      <div class="form-group"><label>سبب التعديل</label><input id="sdReason" class="form-control" placeholder="اختياري"></div>
      <div class="flex-between mt-2">
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
        <button type="button" class="btn btn-primary" onclick="SettingsDraft.submitProposal()">إرسال للاعتماد</button>
      </div>
    `);
    return true;
  }

  async function submitProposal() {
    const key = document.getElementById('sdKey')?.value || '';
    const raw = document.getElementById('sdValue')?.value ?? '';
    const reason = document.getElementById('sdReason')?.value || '';
    const entry = (typeof SettingsRegistry !== 'undefined') ? SettingsRegistry.get(key) : null;
    let value = raw;
    if (entry && entry.type === 'number') value = Number(raw);
    else if (entry && (entry.type === 'object' || entry.type === 'array')) {
      try { value = JSON.parse(raw); } catch (_) { if (typeof showToast === 'function') showToast('القيمة تحتاج صيغة JSON صحيحة.', 'error'); return; }
    } else if (entry && typeof entry.type === 'string' && entry.type === 'boolean') value = raw === 'true';
    try {
      await propose({ key, value, reason });
      if (typeof closeModal === 'function') closeModal();
      if (typeof showToast === 'function') showToast('✅ أُرسل طلب التعديل للاعتماد');
      if (typeof renderApp === 'function') renderApp();
    } catch (e) {
      if (typeof showToast === 'function') showToast(e.message || 'لم يُرسل الطلب', 'error');
    }
  }

  /* الحفظ الموحّد لكل إعداد يمر باعتماد: الأب الكاهن (والمطوّر) يكتب مباشرةً،
     وغيره يقترح مسودةً تصل إلى الأب الكاهن للاعتماد. مسار واحد لا اثنان:
     أمين الخدمة لا يكتب بيانات الخدمة ولا القوائم نافذةً، بل يرسلها للاعتماد. */
  async function submit({ key, value, reason = '' } = {}) {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!user) throw new Error('لا مستخدم حالي.');
    /* السجل يحكم من يعدّل المفتاح: يُفحص قبل المسارين، فلا يمر مفتاح محجوز على الكاهن */
    const entry = (typeof SettingsRegistry !== 'undefined') ? SettingsRegistry.get(key) : null;
    if (!entry) throw new Error(`مفتاح إعدادات غير معرّف في السجل: ${key}`);
    if (canDecide(user) && SettingsRegistry.canEdit(key, user)) {
      if (typeof DB === 'undefined' || typeof DB.setSettingsConfirmed !== 'function') throw new Error('مخزن الإعدادات غير متاح.');
      await DB.setSettingsConfirmed({ [key]: value });
      return { mode: 'direct' };
    }
    if (!canPropose(user) || (typeof SettingsRegistry.canProposeKey === 'function' && !SettingsRegistry.canProposeKey(key, user))) {
      throw new Error(`لا تملك صلاحية تعديل «${entry.label || key}».`);
    }
    const draft = await propose({ key, value, reason });
    return { mode: 'draft', draft };
  }

  return {
    approvalRecipients, studentsPool, servantsPool, termRunning, affectsOf, COLLECTION, STATUS, STATUS_LABELS, route, canPropose, canForward, canDecide, pendingFor, newerSibling, conflictOf, describeDraft, impactOf, handleForward, handleDecision, confirmDecision, propose, forward, approve, reject, submit, renderPanel, openProposeModal, submitProposal };
})();
