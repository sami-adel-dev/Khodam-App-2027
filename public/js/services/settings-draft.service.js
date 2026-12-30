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
  const PROPOSER_ROLES = ['assistant_service_manager', 'service_manager', 'priest', 'dev'];

  /* معرّف الحساب: كائن المستخدم في التطبيق لا يحمل uid دائمًا، والقواعد تقارن
     به، فنقرأه من كل مكان ممكن بدل أن يُرفض الطلب بلا سبب ظاهر. */
  const uidOf = user => String(
    user?.uid || user?.data?.uid || user?.id || user?.data?.id
    || (typeof auth !== 'undefined' && auth && auth.currentUser ? auth.currentUser.uid : '')
    || ''
  );
  const roleOf = user => String(user?.role || user?.data?.role || '');
  const isPriest = user => roleOf(user) === 'priest' || roleOf(user) === 'dev';
  const isManager = user => roleOf(user) === 'service_manager';
  const isAssistant = user => roleOf(user) === 'assistant_service_manager';

  /* المسار: اقتراح المساعد يحتاج تحويلًا من أمين الخدمة، واقتراح الأمين يذهب
     للأب الكاهن مباشرة، واقتراح الأب الكاهن ينتظر قراره هو. */
  function route(proposerRole) {
    return String(proposerRole) === 'assistant_service_manager' ? STATUS.pendingManager : STATUS.pendingPriest;
  }

  const canPropose = user => PROPOSER_ROLES.includes(roleOf(user));
  const canForward = user => isManager(user) || isPriest(user);
  const canDecide = user => isPriest(user);

  const drafts = () => (typeof AppData !== 'undefined' && Array.isArray(AppData.settingsDrafts) ? AppData.settingsDrafts : []);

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
  function renderPanel(user) {
    const items = pendingFor(user);
    const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
    const rows = items.map(item => {
      const actions = [];
      if (item.status === STATUS.pendingManager && canForward(user)) {
        actions.push(`<button type="button" class="btn btn-sm btn-primary" onclick="SettingsDraft.forward('${esc(item.id)}')">حوّل للأب الكاهن</button>`);
      }
      if (item.status === STATUS.pendingPriest && canDecide(user)) {
        actions.push(`<button type="button" class="btn btn-sm btn-primary" onclick="SettingsDraft.approve('${esc(item.id)}')">اعتماد</button>`);
        actions.push(`<button type="button" class="btn btn-sm btn-outline" onclick="SettingsDraft.reject('${esc(item.id)}')">رفض</button>`);
      }
      /* اسم الإعداد بالعربية وحده: المفتاح التقني يبقى في السجل، لا على الشاشة */
      return `<tr>
        <td>${esc(item.label || item.key)}</td>
        <td>${esc(typeof item.value === 'object' ? JSON.stringify(item.value) : String(item.value))}</td>
        <td>${esc(item.proposedBy || '—')}<br><small class="text-muted">${esc(roleLabel(item.proposedByRole))}</small></td>
        <td>${esc(STATUS_LABELS[item.status] || item.status)}</td>
        <td>${actions.join(' ') || '—'}</td>
      </tr>`;
    }).join('');
    const body = items.length
      ? `<div class="table-wrap"><table class="table-responsive-cards"><thead><tr><th>الإعداد</th><th>القيمة المقترحة</th><th>اقترحه</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : '<div class="empty-state">لا طلبات تعديل إعدادات.</div>';
    return `<div class="card mb-2" id="settingsDraftPanel">
      <div class="card-title">🛡️ تعديلات الإعدادات بانتظار قرار</div>
      <div class="gold-line"></div>
      ${body}
    </div>`;
  }

  /* طلب تعديل من أي شاشة إعدادات: اختيار المفتاح، القيمة المقترحة، والسبب.
     لا يحفظ القيمة — ينشئ طلبًا فقط. */
  function openProposeModal(presetKey = '') {
    const user = (typeof State !== 'undefined') ? State.currentUser : null;
    if (!canPropose(user)) { if (typeof showToast === 'function') showToast('لا تملك صلاحية اقتراح تعديل الإعدادات.', 'error'); return false; }
    if (typeof showModal !== 'function' || typeof SettingsRegistry === 'undefined') return false;
    const keys = SettingsRegistry.keys().filter(key => {
      const entry = SettingsRegistry.get(key);
      return entry && !(Array.isArray(entry.editableBy) && entry.editableBy.includes('system'));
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
    if (entry && typeof SettingsRegistry.canEdit === 'function' && !SettingsRegistry.canEdit(key, user)) {
      throw new Error(`لا تملك صلاحية تعديل «${entry.label || key}».`);
    }
    if (canDecide(user)) {
      if (typeof DB === 'undefined' || typeof DB.setSettingsConfirmed !== 'function') throw new Error('مخزن الإعدادات غير متاح.');
      await DB.setSettingsConfirmed({ [key]: value });
      return { mode: 'direct' };
    }
    if (!canPropose(user)) throw new Error('لا تملك صلاحية تعديل الإعدادات.');
    const draft = await propose({ key, value, reason });
    return { mode: 'draft', draft };
  }

  return {
    approvalRecipients, studentsPool, servantsPool, termRunning, affectsOf, COLLECTION, STATUS, STATUS_LABELS, route, canPropose, canForward, canDecide, pendingFor, propose, forward, approve, reject, submit, renderPanel, openProposeModal, submitProposal };
})();
