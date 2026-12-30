function canManageServantAccounts() {
  return ['dev', 'developer', 'admin', 'priest', 'service_manager'].includes(State.currentUser?.role)
    || Helpers.canManageServants(State.currentUser?.data);
}

/* إنشاء حساب خادم ليس من صلاحيات أدمن المنصة (قرار P1)؛ الإدارة التشغيلية تبقى كما هي. */
function canCreateServantAccount() {
  return State.currentUser?.role !== 'admin' && canManageServantAccounts();
}

function findStaffRecord(idOrUid) {
  const dir = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : AppData.servants;
  return dir.find(s => String(s.id) === String(idOrUid) || String(s.uid || '') === String(idOrUid)) || null;
}

function openServantFile(id) {
  const s = findStaffRecord(id);
  if (!s) return showToast('تعذّر العثور على بيانات الخادم', 'error');
  const esc = v => Helpers.escapeHtml(v === undefined || v === null || String(v).trim() === '' ? '—' : String(v));
  const roles = Helpers.getServantAdminRoles(s).map(r => Helpers.getServantAdminRoleLabel(r)).filter(Boolean);
  const subjects = Helpers.getServantSubjects(s).map(sub => Helpers.getSubjectLabel(sub)).filter(Boolean);
  const classes = Helpers.getServantClassGroups(s).filter(Boolean);
  const accountTypeLabel = (Helpers.getStaffAccountTypeOptions().find(o => o.value === Helpers.getStaffAccountType(s)) || {}).label || '—';
  const statusLabel = s.accountStatus === 'suspended' || (s.active === false && s.accountStatus !== 'pending')
    ? 'موقوف' : s.accountStatus === 'pending' ? 'بانتظار التفعيل' : 'نشط';
  const scopeLabel = s.accessScope?.mode === 'all' ? 'كل البيانات' : s.accessScope?.mode === 'selected' ? 'دفعات محددة' : 'المكلف به فقط';
  const actorRole = State.currentUser?.role;
  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(actorRole);
  const isProtected = Helpers.isFatherPriest(s) || s.collectionName === COLLECTIONS.PRIESTS || s.collectionName === COLLECTIONS.ADMINS;
  const canEditRow = canManageServantAccounts() && (!isProtected || isPriestActor);

  showModal(`
    <h3>👤 ملف الخادم: ${esc(s.name || s.email || s.id)}</h3>
    <div class="gold-line"></div>
    <table style="min-width:auto;box-shadow:none;">
      <tr><td><strong>الكود:</strong></td><td><code class="code-badge">${esc(s.code || s.id)}</code></td></tr>
      <tr><td><strong>نوع الحساب:</strong></td><td>${esc(accountTypeLabel)}</td></tr>
      <tr><td><strong>حالة الحساب:</strong></td><td>${esc(statusLabel)}</td></tr>
      <tr><td><strong>الهاتف:</strong></td><td>${esc(s.phone || s.phone1)}</td></tr>
      <tr><td><strong>البريد الإلكتروني:</strong></td><td>${esc(s.email)}</td></tr>
      <tr><td><strong>نطاق البيانات:</strong></td><td>${esc(scopeLabel)}</td></tr>
      <tr><td><strong>الدفعات:</strong></td><td>${esc(classes.length ? classes.join(' • ') : '—')}</td></tr>
      <tr><td><strong>المواد:</strong></td><td>${esc(subjects.length ? subjects.join('، ') : '—')}</td></tr>
      <tr><td><strong>الأدوار:</strong></td><td>${esc(roles.length ? roles.join('، ') : 'عرض فقط')}</td></tr>
      <tr><td><strong>المصادقة الثنائية:</strong></td><td>${s.mfaRequired ? 'مفروضة' : 'غير مفروضة'}</td></tr>
    </table>
    <div class="modal-actions mt-2">
      ${canEditRow ? `<button type="button" class="btn btn-gold" onclick="closeModal();openEditServantModal('${esc(s.id)}')">✏️ تعديل</button>` : ''}
      <button type="button" class="btn btn-outline" onclick="printServantCard('${esc(s.id)}')">🖨️ طباعة</button>
      <button type="button" class="btn btn-outline" onclick="closeModal()">إغلاق</button>
    </div>
  `);
}

function explainAuthError(error) {
  return Helpers.safeErrorMessage(error, 'حدث خطأ غير معروف أثناء إنشاء الحساب.');
}

function renderPermissionMatrixHtml(mode = 'add', initialPermissions = {}, isPriestActor = false) {
  return `
    <div class="table-wrap" style="margin-top:10px;">
      <table class="perm-matrix-table">
        <thead>
          <tr>
            <th>نطاق البيانات</th>
            ${ACCESS_ACTIONS.map(a => `<th style="text-align:center;font-size:0.75rem;">${a.label}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${ACCESS_RESOURCES.map(res => `
            <tr>
              <td><strong>${res.label}</strong></td>
              ${ACCESS_ACTIONS.map(act => {
                const checked = initialPermissions?.[res.value]?.[act.value] === true ? 'checked' : '';
                const disabled = (act.value === 'archive' && !isPriestActor) ? 'disabled title="الأرشفة متاحة للأب الكاهن فقط"' : '';
                return `<td style="text-align:center;">
                  <input type="checkbox" class="perm-matrix-cb" data-mode="${mode}" data-resource="${res.value}" data-action="${act.value}" ${checked} ${disabled}>
                </td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function readPermissionMatrix(mode = 'add') {
  const permissions = {};
  document.querySelectorAll(`.perm-matrix-cb[data-mode="${mode}"]`).forEach(cb => {
    if (!cb.checked) return;
    const res = cb.dataset.resource;
    const act = cb.dataset.action;
    if (!permissions[res]) permissions[res] = {};
    permissions[res][act] = true;
  });
  return permissions;
}

function applyRolePreset(roleKey, mode = 'add') {
  if (!roleKey) return;
  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data)
    || ['dev', 'developer', 'priest'].includes(State.currentUser?.role);
  const grants = AuthorizationEngine.grantsForRole(roleKey);
  document.querySelectorAll(`.perm-matrix-cb[data-mode="${mode}"]`).forEach(cb => {
    const res = cb.dataset.resource;
    const act = cb.dataset.action;
    if (act === 'archive' && !isPriestActor) {
      cb.checked = false;
      return;
    }
    cb.checked = grants?.[res]?.[act] === true;
  });
  const roleCheckbox = document.querySelector(`.${mode}-servant-role[value="${roleKey}"]`);
  if (roleCheckbox && !roleCheckbox.disabled) roleCheckbox.checked = true;
  const scopeSelect = document.getElementById(mode === 'add' ? 'addServantScopeMode' : 'editServantScopeMode');
  if (scopeSelect && ['priest', 'service_manager', 'assistant_service_manager', 'service_supervisor', 'main_control'].includes(roleKey)) {
    scopeSelect.value = 'all';
  }
}

function switchServantModalStep(mode, step) {
  document.querySelectorAll(`.servant-step-btn[data-mode="${mode}"]`).forEach(btn => {
    btn.classList.toggle('active', btn.dataset.step === step);
  });
  document.querySelectorAll(`.servant-modal-step[data-mode="${mode}"]`).forEach(sec => {
    sec.classList.toggle('hidden', sec.dataset.step !== step);
  });
}

function renderServantModalStepper(mode) {
  return `
    <div class="tabs nested-tabs servant-modal-stepper">
      <button type="button" class="servant-step-btn active" data-mode="${mode}" data-step="basic" onclick="switchServantModalStep('${mode}','basic')">1. البيانات الأساسية</button>
      <button type="button" class="servant-step-btn" data-mode="${mode}" data-step="scope" onclick="switchServantModalStep('${mode}','scope')">2. المواد والدفعات</button>
      <button type="button" class="servant-step-btn" data-mode="${mode}" data-step="perms" onclick="switchServantModalStep('${mode}','perms')">3. الأدوار والصلاحيات</button>
    </div>
  `;
}

function handleAccountTypeMatrixSync(accountType, mode = 'add') {
  if (!accountType) return;
  applyRolePreset(accountType, mode);
  const presetEl = document.getElementById(mode === 'add' ? 'addServantPreset' : 'editServantPreset');
  if (presetEl) presetEl.value = accountType;
}

async function openAddServantModal() {
  if (!canCreateServantAccount()) return showToast('ليس لديك صلاحية إدارة المستخدمين', 'error');
  showLoading('جارٍ توليد الكود...');
  try {
    const code = await DB.generateServantCode();
    hideLoading();
    const actorRole = State.currentUser?.role;
    const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(actorRole);
    const isServiceMgrActor = isPriestActor || Helpers.isServiceManager(State.currentUser?.data) || actorRole === 'service_manager';
    const rolesList = Helpers.getServantAdminRolesList();
    const defaultPerms = AuthorizationEngine.grantsForRole('servant');
    const classOptions = [...new Set([...Helpers.getTrainingYears(), ...Helpers.getBatchYears().map(String)])];

    showModal(`
      <h3>👨‍🏫 إضافة خادم إعداد خدام جديد</h3>
      <div class="code-display">
        <div class="code-label">كود خادم إعداد خدام (تلقائي)</div>
        <div class="code-value" id="newServantCodeDisplay">${code}</div>
        <div class="code-actions">
          <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.15);color:white;" onclick="copyToClipboard('${code}')">📋 نسخ</button>
          <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.15);color:white;" onclick="regenerateServantCode()">🔄 تغيير</button>
        </div>
      </div>
      <input type="hidden" id="addServantCode" value="${code}">

      ${renderServantModalStepper('add')}

      <div class="servant-modal-step" data-mode="add" data-step="basic">
        <div class="form-section">
          <div class="section-header">👤 البيانات الأساسية</div>
          <div class="form-group"><label>اسم الخادم *</label><input type="text" id="addServantName" placeholder="الاسم الكامل"></div>
          <div class="form-grid">
            <div class="form-group"><label>الهاتف *</label><input type="tel" id="addServantPhone" placeholder="01xxxxxxxxx"></div>
            <div class="form-group"><label>البريد الإلكتروني / معرف الدخول *</label><input type="email" id="addServantEmail" placeholder="name@example.com" autocomplete="email"></div>
          </div>
          <div class="info-msg" style="font-size:0.82rem;">سيصل للمستخدم رابط تفعيل/استعادة آمن. لا يتم حفظ كلمة مرور ثابتة أو عرضها للمسؤول.</div>
          <div class="form-grid">
            <div class="form-group">
              <label>نوع الحساب</label>
              <select id="addServantAccountType" onchange="handleAccountTypeMatrixSync(this.value, 'add')">
                <option value="servant">خادم إعداد خدام</option>
                ${isServiceMgrActor ? `<option value="assistant_service_manager">أمين مساعد خدمة إعداد خدام${!isPriestActor ? ' (يرسل لاعتماد الأب الكاهن)' : ''}</option>` : ''}
                ${isPriestActor ? '<option value="service_manager">أمين خدمة إعداد خدام</option><option value="priest">آباء الكنيسة</option>' : ''}
              </select>
            </div>
            <div class="form-group">
              <label>حالة الحساب</label>
              <select id="addServantStatus">
                <option value="active">نشط</option>
                <option value="pending">بانتظار التفعيل</option>
                <option value="suspended">موقوف</option>
              </select>
            </div>
          </div>
          <div class="checkbox-group">
            <input type="checkbox" id="addServantMfa">
            <label for="addServantMfa">فرض المصادقة متعددة العوامل MFA</label>
          </div>
        </div>
      </div>

      <div class="servant-modal-step hidden" data-mode="add" data-step="scope">
        <div class="form-section">
          <div class="section-header">📚 المواد التي يدرسها</div>
          <div class="subjects-grid">
            ${Helpers.getSubjects().map(sub => `
              <label class="subject-checkbox">
                <input type="checkbox" class="add-servant-subject" value="${Helpers.escapeHtml(sub.value)}">
                <span>${sub.icon} ${Helpers.escapeHtml(sub.label)}</span>
              </label>
            `).join('')}
          </div>
        </div>
        <div class="form-section">
          <div class="section-header">🏫 الدفعات ونطاق البيانات</div>
          <div class="form-group">
            <label>نطاق البيانات</label>
            <select id="addServantScopeMode">
              <option value="assigned">المكلف به فقط</option>
              <option value="selected">دفعات محددة</option>
              <option value="all">كل البيانات</option>
            </select>
          </div>
          <div class="form-group">
            <label>الدفعات المسؤولة</label>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <button type="button" id="add_all_class_btn" class="class-checkbox-btn" onclick="toggleAllClassesBtn(this)">الكل</button>
              ${classOptions.map(c => `<button type="button" class="class-checkbox-btn" data-value="${Helpers.escapeHtml(c)}" onclick="toggleClassBtn(this)">${Helpers.escapeHtml(c)}</button>`).join('')}
            </div>
          </div>${bookScopeBlock('add-servant', [])}
        </div>
      </div>

      <div class="servant-modal-step hidden" data-mode="add" data-step="perms">
        <div class="form-section">
          <div class="section-header">⚙️ الأدوار الإدارية</div>
          <div class="roles-selection-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;">
            ${rolesList.map(r => {
              const leadershipRestricted = ['priest', 'service_manager'].includes(r.value) && !isPriestActor;
              const assistantRestricted = r.value === 'assistant_service_manager' && !isServiceMgrActor;
              const disabled = (leadershipRestricted || assistantRestricted) ? 'disabled' : '';
              return `
                <label class="subject-checkbox" style="align-items:flex-start;flex-direction:column;gap:3px;padding:8px;border-right:3px solid ${r.color};${disabled ? 'opacity:0.55;' : ''}">
                  <span style="display:flex;align-items:center;gap:6px;font-weight:700;">
                    <input type="checkbox" class="add-servant-role" value="${r.value}" ${disabled}>
                    <span>${r.label}</span>
                  </span>
                  <small class="text-muted" style="font-size:0.74rem;">${r.description}</small>
                </label>
              `;
            }).join('')}
          </div>
        </div>

        <div class="form-section">
          <div class="section-header">🔐 الصلاحيات</div>
          <div class="form-group">
            <label>نسخة صلاحيات جاهزة</label>
            <select id="addServantPreset" onchange="applyRolePreset(this.value, 'add')">
              <option value="">اختر دورًا لتعبئة الصلاحيات تلقائياً</option>
              ${rolesList.filter(r => r.value !== 'student' && (!['priest', 'service_manager'].includes(r.value) || isPriestActor)).map(r =>
                `<option value="${r.value}">${r.label}</option>`).join('')}
            </select>
          </div>
          <details class="settings-details-box mt-2">
            <summary>🔐 تخصيص مصفوفة الصلاحيات التفصيلية (متقدم)</summary>
            <div class="info-msg mt-2" style="font-size:0.8rem;">حدد العمليات المسموح بها لكل نوع بيانات. يتم التحقق منها مرة أخرى في الخادم.</div>
            ${renderPermissionMatrixHtml('add', defaultPerms, isPriestActor)}
          </details>
        </div>
      </div>

      <div class="modal-actions" style="position:sticky;bottom:0;background:white;padding-top:14px;border-top:2px solid var(--gray-light);">
        <button type="button" class="btn btn-gold" onclick="saveNewServant()" style="flex:1;">💾 حفظ الحساب</button>
        <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `, 'lg');
  } catch (e) { hideLoading(); showToast('❌ فشل توليد الكود', 'error'); }
}

async function regenerateServantCode() {
  try {
    const code = await DB.generateServantCode();
    document.getElementById('addServantCode').value = code;
    document.getElementById('newServantCodeDisplay').textContent = code;
  } catch (error) {
    showToast('تعذر توليد كود جديد', 'error');
  }
}

function toggleAllClassesBtn(el) {
  el.classList.toggle('checked');
  document.querySelectorAll('#add_all_class_btn ~ .class-checkbox-btn').forEach(btn => btn.classList.remove('checked'));
}
function toggleClassBtn(el) {
  el.classList.toggle('checked');
  document.getElementById('add_all_class_btn')?.classList.remove('checked');
}

async function saveNewServant() {
  if (!canCreateServantAccount()) return showToast('ليس لديك صلاحية إدارة المستخدمين', 'error');
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveNewServant', 2000).allowed) {
    return showToast('⏳ انتظر لحظة قبل إعادة الإرسال', 'warning');
  }
  const name = document.getElementById('addServantName').value.trim();
  const code = document.getElementById('addServantCode').value.trim().toUpperCase();
  const phone = document.getElementById('addServantPhone').value.trim();
  const email = document.getElementById('addServantEmail').value.trim().toLowerCase();
  const selectedType = document.getElementById('addServantAccountType').value || 'servant';
  const accountStatus = document.getElementById('addServantStatus')?.value || 'active';
  const mfaRequired = Boolean(document.getElementById('addServantMfa')?.checked);
  const scopeMode = document.getElementById('addServantScopeMode')?.value || 'assigned';
  const subjects = Array.from(document.querySelectorAll('.add-servant-subject:checked')).map(cb => cb.value);
  const adminRole = Array.from(document.querySelectorAll('.add-servant-role:checked')).map(cb => cb.value);
  const allClassesSelected = document.getElementById('add_all_class_btn')?.classList.contains('checked');
  const selectedClasses = Array.from(document.querySelectorAll('#add_all_class_btn ~ .class-checkbox-btn.checked'))
    .map(btn => btn.dataset.value || btn.textContent.trim());
  const effectiveScopeMode = allClassesSelected ? 'all' : scopeMode;
  const selectedBooks = Array.from(document.querySelectorAll('.add-servant-book-scope:checked')).map(cb => cb.value);

  if (!name || !phone || !email || !email.includes('@')) {
    showToast('أكمل الاسم والهاتف والبريد الإلكتروني الصحيح', 'error');
    return;
  }
  const staffList = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : AppData.servants;
  if (staffList.some(s => String(s.email || '').toLowerCase() === email)) {
    showToast('هذا البريد مستخدم لحساب مسجل بالفعل', 'error');
    return;
  }
  if (!CodeGenerator.isValidServantCode(code)) return showToast('كود الخادم غير صالح', 'error');

  const actorRole = State.currentUser?.role;
  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(actorRole);
  const isServiceMgrActor = isPriestActor || Helpers.isServiceManager(State.currentUser?.data) || actorRole === 'service_manager';

  if (['priest', 'service_manager'].includes(selectedType) && !isPriestActor) {
    return showToast('إضافة حساب الأب الكاهن أو أمين خدمة إعداد خدام متاحة للأب الكاهن فقط', 'error');
  }
  if (selectedType === 'assistant_service_manager' && !isServiceMgrActor) {
    return showToast('إضافة أمين مساعد خدمة إعداد خدام متاحة للأب الكاهن أو باقتراح من أمين خدمة إعداد خدام', 'error');
  }

  let permissions = readPermissionMatrix('add');
  if (!Object.keys(permissions).length) {
    permissions = AuthorizationEngine.grantsForRole(selectedType === 'assistant_service_manager' && !isPriestActor ? 'servant' : selectedType);
  }
  if (!isPriestActor) {
    Object.values(permissions).forEach(res => { if (res && res.archive) delete res.archive; });
  }

  // إذا كان المُنشئ أمين خدمة ويطلب "أمين مساعد خدمة إعداد خدام"، يُنشأ كخادم إعداد خدام وتُرفع موافقة للأب الكاهن
  const needsPriestApproval = selectedType === 'assistant_service_manager' && !isPriestActor;
  const provisionAccountType = needsPriestApproval ? 'servant' : selectedType;
  const normalizedAdminRole = needsPriestApproval
    ? adminRole.filter(r => r !== 'assistant_service_manager' && r !== 'service_manager' && r !== 'priest')
    : [...new Set([
        ...(['priest', 'service_manager', 'assistant_service_manager'].includes(selectedType) ? [selectedType] : []),
        ...adminRole.filter(r => isPriestActor || !['priest', 'service_manager', 'assistant_service_manager'].includes(r))
      ])];

  try {
    const allCodes = await DB.getAllCodes();
    if (allCodes.has(code)) { showToast('❌ الكود مستخدم', 'error'); return; }
    const profile = {
      id: `SRV${code}`,
      name,
      code,
      phone,
      email,
      accountType: provisionAccountType,
      role: provisionAccountType,
      accountStatus,
      active: accountStatus === 'active',
      mfaRequired,
      accessScope: {
        mode: effectiveScopeMode,
        classes: effectiveScopeMode === 'all' ? [] : selectedClasses,
        subjects,
        books: selectedBooks
      },
      classGroup: effectiveScopeMode === 'all' ? 'الكل' : selectedClasses,
      subjectSpecialty: subjects,
      adminRole: normalizedAdminRole,
      permissions
    };
    showLoading('جارٍ حفظ الحساب...');
    const created = await AccountProvisioning.createAccount({
      accountType: provisionAccountType,
      name,
      email,
      profileId: profile.id,
      profile,
      accountStatus,
      sendActivationLink: true
    });
    profile.uid = created.uid;
    profile.id = created.profileId || profile.id;
    profile.collectionName = created.collection;

    if (created.collection === COLLECTIONS.PRIESTS) {
      AppData.priests = [...(AppData.priests || []).filter(p => p.uid !== created.uid), profile];
    } else if (created.collection === COLLECTIONS.ADMINS) {
      AppData.admins = [...(AppData.admins || []).filter(a => a.uid !== created.uid), profile];
    } else {
      AppData.servants = [...(AppData.servants || []).filter(s => s.id !== profile.id), profile];
      DB._cacheSet(DB.KEYS.SERVANTS, AppData.servants);
    }

    if (needsPriestApproval) {
      await DB.createAuthorizationRequest({
        category: 'administrative',
        proposalType: 'assistant_service_manager',
        duty: 'assistant_head',
        dutyLabel: '🤝 أمين مساعد خدمة إعداد خدام',
        targetUid: created.uid,
        targetProfileId: profile.id,
        targetName: name,
        targetEmail: email,
        requestedRole: 'assistant_service_manager',
        requestedPermissions: permissions,
        requestedByUid: AuthManager.currentUid,
        requestedByName: State.currentUser?.data?.name || 'أمين خدمة إعداد خدام'
      });
    }

    DB.addLog({
      action: needsPriestApproval ? 'اقتراح ترقية أمين مساعد خدمة إعداد خدام' : 'إضافة حساب خادم إعداد خدام',
      target: name,
      details: `النوع: ${selectedType} - الكود: ${code} - بواسطة: ${State.currentUser?.data?.name || ''}`
    }).catch(error => console.warn('تعذر حفظ سجل التدقيق:', error));
    closeModal();
    hideLoading();
    renderApp();
    showCreatedAccountNotice(
      needsPriestApproval ? 'تم حفظ خادم إعداد خدام وإرسال اقتراح أمين مساعد خدمة إعداد خدام للأب الكاهن' : 'تمت إضافة الحساب',
      email,
      code,
      {
        activationLinkSent: created.activationLinkSent,
        pendingNote: needsPriestApproval
          ? 'سيظل الحساب بصلاحية خادم إعداد خدام حتى يعتمد الأب الكاهن ترقيته إلى أمين مساعد خدمة إعداد خدام.'
          : accountStatus === 'pending'
            ? 'الحساب بانتظار التفعيل حتى تأكيد كلمة المرور وتفعيل الحالة.'
            : ''
      }
    );
  } catch (e) {
    console.error('إنشاء حساب الخادم:', e);
    showToast(`❌ ${explainAuthError(e)}`, 'error');
  }
  finally { hideLoading(); }
}

function openEditServantModal(id) {
  if (!canManageServantAccounts()) return showToast('ليس لديك صلاحية إدارة المستخدمين', 'error');
  const s = findStaffRecord(id);
  if (!s) return;
  const actorRole = State.currentUser?.role;
  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(actorRole);
  const isServiceMgrActor = isPriestActor || Helpers.isServiceManager(State.currentUser?.data) || actorRole === 'service_manager';
  if ((Helpers.isFatherPriest(s) || s.collectionName === COLLECTIONS.PRIESTS || s.collectionName === COLLECTIONS.ADMINS) && !isPriestActor) {
    return showToast('تعديل بيانات الآباء أو القيادة متاح للأب الكاهن فقط', 'error');
  }

  const subjects = Helpers.getServantSubjects(s);
  const roles = Helpers.getServantAdminRoles(s);
  const classes = Helpers.getServantClassGroups(s).map(String);
  const scopeMode = s.accessScope?.mode || (classes.includes('الكل') ? 'all' : 'assigned');
  const classOptions = [...new Set([...Helpers.getTrainingYears(), ...Helpers.getBatchYears().map(String)])];
  const currentPerms = (s.permissions && Object.keys(s.permissions).length)
    ? s.permissions
    : AuthorizationEngine.grantsForRole(s.role || roles[0] || 'servant');
  const rolesList = Helpers.getServantAdminRolesList();

  showModal(`
    <h3>✏️ تعديل الحساب والصلاحيات</h3>
    <div class="info-msg">
      <strong>الكود:</strong> <code>${Helpers.escapeHtml(s.code || s.id)}</code> •
      <strong>الفئة:</strong> ${s.collectionName === COLLECTIONS.PRIESTS ? 'آباء الكنيسة' : s.collectionName === COLLECTIONS.ADMINS ? 'الإدارة العليا' : 'خدام إعداد الخدام'}
    </div>
    ${renderServantModalStepper('edit')}

    <div class="servant-modal-step" data-mode="edit" data-step="basic">
      <div class="form-section">
        <div class="section-header">👤 البيانات الأساسية</div>
        <div class="form-group"><label>الاسم</label><input type="text" id="editServantName" value="${Helpers.escapeHtml(s.name || '')}"></div>
        <div class="form-grid">
          <div class="form-group"><label>الهاتف</label><input type="tel" id="editServantPhone" value="${Helpers.escapeHtml(s.phone || '')}"></div>
          <div class="form-group"><label>البريد الإلكتروني</label><input type="email" id="editServantEmail" value="${Helpers.escapeHtml(s.email || '')}"></div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>حالة الحساب</label>
            <select id="editServantStatus">
              <option value="active" ${(s.accountStatus === 'active' || (s.active === true && !s.accountStatus)) ? 'selected' : ''}>نشط</option>
              <option value="pending" ${s.accountStatus === 'pending' ? 'selected' : ''}>بانتظار التفعيل</option>
              <option value="suspended" ${(s.accountStatus === 'suspended' || s.active === false) && s.accountStatus !== 'pending' ? 'selected' : ''}>موقوف</option>
            </select>
          </div>
          <div class="checkbox-group" style="align-self:end;">
            <input type="checkbox" id="editServantMfa" ${s.mfaRequired ? 'checked' : ''}>
            <label for="editServantMfa">فرض المصادقة متعددة العوامل MFA</label>
          </div>
        </div>
      </div>
    </div>

    <div class="servant-modal-step hidden" data-mode="edit" data-step="scope">
      <div class="form-section">
        <div class="section-header">📚 المواد التي يدرسها</div>
        <div class="subjects-grid">
          ${Helpers.getSubjects().map(sub => `
            <label class="subject-checkbox">
              <input type="checkbox" class="edit-servant-subject" value="${Helpers.escapeHtml(sub.value)}" ${subjects.includes(sub.value) ? 'checked' : ''}>
              <span>${sub.icon} ${Helpers.escapeHtml(sub.label)}</span>
            </label>
          `).join('')}
        </div>
      </div>
      <div class="form-section">
        <div class="section-header">🏫 الدفعات ونطاق البيانات</div>
        <div class="form-group">
          <label>نطاق البيانات</label>
          <select id="editServantScopeMode">
            <option value="assigned" ${scopeMode === 'assigned' ? 'selected' : ''}>المكلف به فقط</option>
            <option value="selected" ${scopeMode === 'selected' ? 'selected' : ''}>دفعات محددة</option>
            <option value="all" ${scopeMode === 'all' ? 'selected' : ''}>كل البيانات</option>
          </select>
        </div>
        <div class="form-group">
          <label>الدفعات المسؤولة</label>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" id="edit_all_class_btn" class="class-checkbox-btn ${scopeMode === 'all' ? 'checked' : ''}" onclick="toggleEditAllClassesBtn(this)">الكل</button>
            ${classOptions.map(c => `<button type="button" class="class-checkbox-btn ${classes.includes(c) ? 'checked' : ''}" data-value="${Helpers.escapeHtml(c)}" onclick="toggleEditClassBtn(this)">${Helpers.escapeHtml(c)}</button>`).join('')}
          </div>
        </div>${bookScopeBlock('edit-servant', s?.accessScope?.books || [])}
      </div>
    </div>

    <div class="servant-modal-step hidden" data-mode="edit" data-step="perms">
      <div class="form-section">
        <div class="section-header">⚙️ الأدوار الإدارية</div>
        <div class="roles-selection-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;">
          ${rolesList.map(r => {
            const leadershipRestricted = ['priest', 'service_manager', 'assistant_service_manager'].includes(r.value) && !isPriestActor;
            const disabled = leadershipRestricted ? 'disabled' : '';
            return `
              <label class="subject-checkbox" style="align-items:flex-start;flex-direction:column;gap:3px;padding:8px;border-right:3px solid ${r.color};${disabled ? 'opacity:0.55;' : ''}">
                <span style="display:flex;align-items:center;gap:6px;font-weight:700;">
                  <input type="checkbox" class="edit-servant-role" value="${r.value}" ${roles.includes(r.value) ? 'checked' : ''} ${disabled}>
                  <span>${r.label}</span>
                </span>
                <small class="text-muted" style="font-size:0.74rem;">${r.description}</small>
              </label>
            `;
          }).join('')}
        </div>
      </div>

      <div class="form-section">
        <div class="section-header">🔐 الصلاحيات</div>
        <div class="form-group">
          <label>تعبئة سريعة من دور</label>
          <select id="editServantPreset" onchange="applyRolePreset(this.value, 'edit')">
            <option value="">اختر دورًا لتعبئة الصلاحيات تلقائياً</option>
            ${rolesList.filter(r => r.value !== 'student' && (!['priest', 'service_manager'].includes(r.value) || isPriestActor)).map(r =>
              `<option value="${r.value}">${r.label}</option>`).join('')}
          </select>
        </div>
        <details class="settings-details-box mt-2">
          <summary>🔐 تخصيص مصفوفة الصلاحيات التفصيلية (متقدم)</summary>
          ${renderPermissionMatrixHtml('edit', currentPerms, isPriestActor)}
        </details>
      </div>
    </div>

    <div class="modal-actions" style="position:sticky;bottom:0;background:white;padding-top:14px;border-top:2px solid var(--gray-light);">
      <button type="button" class="btn btn-gold" onclick="updateServantData('${s.id}')" style="flex:1;">💾 حفظ التعديلات</button>
      ${s.email ? `<button type="button" class="btn btn-outline" onclick="sendServantResetLink('${Helpers.escapeHtml(s.email)}')">📧 رابط تعيين كلمة المرور</button>` : ''}
      ${isServiceMgrActor ? `<button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>` : '<button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>'}
    </div>
  `, 'lg');
}

function toggleEditAllClassesBtn(el) {
  el.classList.toggle('checked');
  document.querySelectorAll('#edit_all_class_btn ~ .class-checkbox-btn').forEach(btn => btn.classList.remove('checked'));
}
function toggleEditClassBtn(el) {
  el.classList.toggle('checked');
  document.getElementById('edit_all_class_btn')?.classList.remove('checked');
}

async function updateServantData(id) {
  const existing = findStaffRecord(id);
  if (!existing) return;
  if (!canManageServantAccounts()) return showToast('ليس لديك صلاحية إدارة المستخدمين', 'error');

  const actorRole = State.currentUser?.role;
  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(actorRole);
  if ((Helpers.isFatherPriest(existing) || existing.collectionName === COLLECTIONS.PRIESTS || existing.collectionName === COLLECTIONS.ADMINS) && !isPriestActor) {
    return showToast('تعديل بيانات الآباء أو الإدارة العليا متاح للأب الكاهن فقط', 'error');
  }

  const name = document.getElementById('editServantName').value.trim();
  const phone = document.getElementById('editServantPhone').value.trim();
  const email = document.getElementById('editServantEmail').value.trim().toLowerCase();
  const accountStatus = document.getElementById('editServantStatus').value;
  const mfaRequired = Boolean(document.getElementById('editServantMfa')?.checked);
  const subjects = Array.from(document.querySelectorAll('.edit-servant-subject:checked')).map(cb => cb.value);
  const selectedRoles = Array.from(document.querySelectorAll('.edit-servant-role:checked')).map(cb => cb.value);
  const adminRole = selectedRoles.filter(r => isPriestActor || !['priest', 'service_manager', 'assistant_service_manager'].includes(r));
  const scopeModeSelect = document.getElementById('editServantScopeMode')?.value || 'assigned';
  const allBtnChecked = document.getElementById('edit_all_class_btn')?.classList.contains('checked');
  const selectedClasses = Array.from(document.querySelectorAll('#edit_all_class_btn ~ .class-checkbox-btn.checked'))
    .map(btn => btn.dataset.value || btn.textContent.trim());
  const effectiveScopeMode = allBtnChecked ? 'all' : scopeModeSelect;
  const selectedBooks = Array.from(document.querySelectorAll('.edit-servant-book-scope:checked')).map(cb => cb.value);
  const accessScope = {
    mode: effectiveScopeMode,
    classes: effectiveScopeMode === 'all' ? [] : selectedClasses,
    subjects,
    books: selectedBooks
  };
  let permissions = readPermissionMatrix('edit');
  if (!isPriestActor) {
    Object.values(permissions).forEach(res => { if (res && res.archive) delete res.archive; });
  }

  if (!name || !email || !email.includes('@')) return showToast('أكمل الاسم والبريد الإلكتروني الصحيح', 'error');

  const updates = {
    name,
    phone,
    email,
    accountStatus,
    active: accountStatus === 'active',
    mfaRequired,
    subjectSpecialty: subjects,
    adminRole,
    accessScope,
    classGroup: effectiveScopeMode === 'all' ? 'الكل' : selectedClasses,
    permissions
  };

  try {
    showLoading('جارٍ الحفظ...');
    const targetCollection = existing.collectionName || COLLECTIONS.SERVANTS;
    const targetUid = existing.uid || (targetCollection !== COLLECTIONS.SERVANTS ? existing.id : '');
    const batch = writeBatch(db);
    batch.set(doc(db, targetCollection, existing.id), { ...updates, updatedAt: serverTimestamp() }, { merge: true });

    if (targetUid) {
      batch.set(doc(db, COLLECTIONS.USERS, targetUid), {
        name,
        email,
        phone,
        active: updates.active,
        accountStatus,
        mfaRequired,
        adminRole,
        accessScope,
        permissions,
        updatedAt: serverTimestamp()
      }, { merge: true });

      /* المصفوفة تُحفظ داخل مدى تكليفات الخادم، لا إلى ما لا نهاية */
      const span = AuthorizationEngine.assignmentSpan(Helpers.getRoleAssignmentHistory(existing));
      const proj = AuthorizationEngine.buildProjectionFromMatrix(
        updates.active ? permissions : {},
        {
          subjects,
          classGroups: effectiveScopeMode === 'all' ? [] : selectedClasses,
          books: selectedBooks
        },
        span ? span.validFrom : new Date(),
        span ? span.validUntil : null
      );
      batch.set(doc(db, COLLECTIONS.AUTHORIZATIONS, targetUid), {
        uid: targetUid,
        role: existing.role || 'servant',
        permissions: proj.permissions,
        computedAt: serverTimestamp(),
        version: proj.version || 2,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
    await batch.commit();

    Object.assign(existing, updates);
    await DB.addLog({ action: 'تعديل بيانات وصلاحيات حساب', target: name, details: `حالة الحساب: ${accountStatus}` });
    hideLoading();
    closeModal();
    showToast('✅ تم حفظ التعديلات والصلاحيات');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ فشل الحفظ: ' + Helpers.firestoreWriteError(e, { role: State.currentUser?.role, fallback: Helpers.safeErrorMessage(e, 'خطأ غير معروف') }), 'error');
  }
}

async function deleteServantConfirm(id) {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return showToast('الأرشفة والاسترجاع متاحة للأب الكاهن فقط', 'error');
  }
  const target = findStaffRecord(id);
  if (!target) return;
  if (target.uid && target.uid === AuthManager.currentUid) {
    return showToast('لا يمكنك أرشفة حسابك الشخصي أثناء تسجيل الدخول به', 'error');
  }
  if (!confirm(`أرشفة حساب (${target.name})؟\nلا يتم الحذف النهائي من واجهة النظام؛ سيتم تعطيل الدخول وإخفاء الحساب ويمكن استرجاعه من «المؤرشفون» بواسطة الأب الكاهن فقط.`)) return;
  try {
    showLoading('جارٍ الأرشفة...');
    const targetCollection = target.collectionName || COLLECTIONS.SERVANTS;
    await DB.archiveManagedAccount({
      collectionName: targetCollection,
      docId: target.id,
      uid: target.uid || ''
    });
    await DB.addLog({ action: 'أرشفة حساب', target: target.name || id, details: `المجموعة: ${targetCollection} - بواسطة الأب الكاهن` });
    if (targetCollection === COLLECTIONS.PRIESTS) AppData.priests = (AppData.priests || []).filter(s => s.id !== target.id);
    else if (targetCollection === COLLECTIONS.ADMINS) AppData.admins = (AppData.admins || []).filter(s => s.id !== target.id);
    else AppData.servants = (AppData.servants || []).filter(s => s.id !== target.id);
    hideLoading();
    showToast('🗂️ تمت الأرشفة بنجاح ويمكن استرجاعه من «المؤرشفون»');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ فشلت الأرشفة: ' + Helpers.safeErrorMessage(e, 'خطأ غير معروف'), 'error');
  }
}

async function getArchivedServants() {
  try {
    const [srvSnap, admSnap, priSnap] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.SERVANTS)),
      getDocs(collection(db, COLLECTIONS.ADMINS)),
      getDocs(collection(db, COLLECTIONS.PRIESTS))
    ]);
    const list = [
      ...srvSnap.docs.map(d => ({ id: d.id, collectionName: COLLECTIONS.SERVANTS, ...d.data() })),
      ...admSnap.docs.map(d => ({ id: d.id, collectionName: COLLECTIONS.ADMINS, ...d.data() })),
      ...priSnap.docs.map(d => ({ id: d.id, collectionName: COLLECTIONS.PRIESTS, ...d.data() }))
    ];
    return list.filter(s => s.archived === true);
  } catch (e) { return []; }
}

async function openArchivedServantsModal() {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return showToast('عرض المؤرشفين واسترجاعهم متاح للأب الكاهن فقط', 'error');
  }
  showLoading('جارٍ تحميل المؤرشفات...');
  const archived = await getArchivedServants();
  hideLoading();
  showModal(`
    <h3>🗂️ الحسابات المؤرشفة (${archived.length})</h3>
    <div class="info-msg">الحسابات المؤرشفة لا يمكنها تسجيل الدخول. يمكن للأب الكاهن فقط استرجاعها وإعادة تفعيلها.</div>
    ${archived.length === 0 ? '<div class="empty-state">لا توجد حسابات مؤرشفة</div>' : `
      <div class="table-wrap">
        <table>
          <thead><tr><th>الكود</th><th>الاسم</th><th>النوع</th><th>البريد</th><th>تاريخ الأرشفة</th><th>إجراءات</th></tr></thead>
          <tbody>
            ${archived.map(s => `
              <tr>
                <td><code class="code-badge">${Helpers.escapeHtml(s.code || s.id)}</code></td>
                <td>${Helpers.escapeHtml(s.name || '—')}</td>
                <td>${s.collectionName === COLLECTIONS.PRIESTS ? 'آباء الكنيسة' : s.collectionName === COLLECTIONS.ADMINS ? 'إدارة عليا' : 'خادم إعداد خدام'}</td>
                <td>${Helpers.escapeHtml(s.email || '—')}</td>
                <td>${s.archivedAt ? new Date(s.archivedAt.seconds ? s.archivedAt.seconds * 1000 : s.archivedAt).toLocaleString('ar-EG') : '—'}</td>
                <td>${UI.iconAction({ name: 'restore', label: 'استرجاع', tone: 'ok', onClick: `restoreServantConfirm('${s.id}','${s.collectionName}')` })}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
    </div>
  `, 'lg');
}

async function restoreServantConfirm(id, collectionName = COLLECTIONS.SERVANTS) {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return showToast('الاسترجاع متاح للأب الكاهن فقط', 'error');
  }
  if (!confirm('استرجاع الحساب من الأرشيف؟ سيتم إعادة تفعيل الحساب والسماح له بتسجيل الدخول.')) return;
  try {
    showLoading('جارٍ الاسترجاع...');
    await DB.restoreManagedAccount({ collectionName, docId: id });
    await DB.addLog({ action: 'استرجاع حساب من الأرشيف', target: id, details: `المجموعة: ${collectionName}` });
    hideLoading();
    closeModal();
    showToast('✅ تم استرجاع الحساب وإعادة تفعيله');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ فشل الاسترجاع: ' + Helpers.safeErrorMessage(e, 'خطأ غير معروف'), 'error');
  }
}

async function sendServantResetLink(email) {
  if (!canManageServantAccounts()) return showToast('ليس لديك صلاحية إدارة حسابات الخدام', 'error');
  const target = findStaffRecordByEmail(email);
  if (!target?.email) return showToast('لا يوجد بريد إلكتروني لحساب مسجل', 'error');
  try { await sendPasswordResetEmail(auth, email); showToast('✅ تم إرسال رابط آمن لتعيين كلمة المرور'); }
  catch (e) { showToast('تعذر إرسال الرابط', 'error'); }
}

function findStaffRecordByEmail(email) {
  const normalized = String(email || '').toLowerCase();
  const dir = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : AppData.servants;
  return dir.find(s => String(s.email || '').toLowerCase() === normalized) || null;
}

function resetServantPasswordToCode(id) {
  const servant = findStaffRecord(id);
  if (!servant?.email) return showToast('لا يوجد بريد مرتبط بالحساب', 'error');
  return sendServantResetLink(servant.email);
}

/* ============================================================
   🧭 توزيع أدوار الخدمة والصلاحيات (Roles & Responsibilities)
   ============================================================ */
const SERVICE_DUTY_GROUPS = [
  { key: 'leadership', label: 'الأدوار القيادية' },
  { key: 'operational', label: 'المسؤوليات التشغيلية' },
  { key: 'support', label: 'أدوار مساندة' }
];

function serviceDutyGroupLabel(group) {
  return SERVICE_DUTY_GROUPS.find(item => item.key === group)?.label || group;
}

function todayIso() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function canManageRoleAssignmentsDirectly() {
  const role = State.currentUser?.role;
  if (['dev', 'developer', 'priest'].includes(role)) return true;
  if (Helpers.isFatherPriest(State.currentUser?.data)) return true;
  return Helpers.canManageRoleAssignments(State.currentUser?.data);
}

function servantAssignmentRows(servant, canManage) {
  const history = Helpers.getRoleAssignmentHistory(servant);
  if (!history.length) return '<tr><td colspan="8" class="text-muted">لا توجد تكليفات مسجلة بعد</td></tr>';
  return history.map(a => {
    const duty = Helpers.getServiceDuty(a.duty);
    const active = a.active !== false;
    return `<tr>
      <td>${Helpers.escapeHtml(duty?.label || a.dutyLabel || a.duty || '—')}</td>
      <td>${Helpers.escapeHtml(a.group ? serviceDutyGroupLabel(a.group) : '—')}</td>
      <td>${Helpers.escapeHtml(a.role ? Helpers.getServantAdminRoleLabel(a.role) : '—')}</td>
      <td>${Helpers.escapeHtml(a.startDate || '—')}</td>
      <td>${Helpers.escapeHtml(a.endDate || (active ? 'مستمر' : '—'))}</td>
      <td>${active ? '<span class="badge badge-success">مفعّل</span>' : '<span class="badge badge-info">منتهٍ</span>'}</td>
      <td>${Helpers.escapeHtml(a.decidedByName || '—')}</td>
      <td>${canManage && active ? `<button class="btn btn-outline btn-sm" onclick="endServantRoleAssignment('${servant.id}','${a.id}')">⏹️ إنهاء</button>` : ''}</td>
    </tr>`;
  }).join('');
}

function openAssignDutyModal(servantId) {
  const servant = findStaffRecord(servantId);
  if (!servant) return;
  if (!canManageRoleAssignmentsDirectly()) return showToast('توزيع أدوار الخدمة متاح للأب الكاهن وأمين خدمة إعداد خدام المخول فقط', 'error');

  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(State.currentUser?.role);
  const duties = Helpers.getServiceDuties().filter(duty => {
    if (isPriestActor) return true;
    // أمين خدمة إعداد خدام يوزع الأدوار التشغيلية والمساندة ومسؤول الخدمة، ويرشح أمين مساعد خدمة إعداد خدام لموافقة الأب الكاهن
    return !['priest', 'service_manager'].includes(duty.role);
  });

  showModal(`
    <h3>🧭 تكليف خدمة جديد</h3>
    <div class="info-msg">خادم إعداد خدام: <strong>${Helpers.escapeHtml(servant.name)}</strong> — سيرتبط التكليف تلقائياً بصلاحيات الدور المطابق.</div>
    <div class="form-group"><label>المهمة / الدور</label>
      <select id="assignDuty">
        ${SERVICE_DUTY_GROUPS.map(group => {
          const groupDuties = duties.filter(d => d.group === group.key);
          if (!groupDuties.length) return '';
          return `<optgroup label="${group.label}">
            ${groupDuties.map(d => {
              const suffix = (d.role === 'assistant_service_manager' && !isPriestActor) ? ' (يُرسل لاعتماد الأب الكاهن)' : '';
              return `<option value="${d.value}">${d.label}${suffix}</option>`;
            }).join('')}
          </optgroup>`;
        }).join('')}
      </select>
    </div>
    <div class="form-grid">
      <div class="form-group"><label>تاريخ بداية التكليف *</label><input type="date" id="assignStart" value="${todayIso()}"></div>
      <div class="form-group"><label>تاريخ نهاية التكليف (اختياري)</label><input type="date" id="assignEnd"></div>
    </div>
    <div class="form-section">
      <div class="section-header">🎯 نطاق التكليف (اختياري)</div>
      <div class="info-msg" style="font-size:0.82rem;">اتركه فارغاً لتطبيق الصلاحية على كل الدفعات أو حدد الدفعات/المواد المطلوبة لهذا التكليف.</div>
      <strong>الدفعات</strong>
      <div class="subjects-grid">${[...new Set([...Helpers.getTrainingYears(), ...Helpers.getBatchYears().map(String)])].map(value => `<label class="subject-checkbox"><input type="checkbox" class="assign-class-scope" value="${Helpers.escapeHtml(String(value))}"><span>${Helpers.escapeHtml(String(value))}</span></label>`).join('')}</div>
      <strong>المواد</strong>
      <div class="subjects-grid">${Helpers.getSubjects().map(subject => `<label class="subject-checkbox"><input type="checkbox" class="assign-subject-scope" value="${Helpers.escapeHtml(subject.value)}"><span>${subject.icon} ${Helpers.escapeHtml(subject.label)}</span></label>`).join('')}</div>
      ${termBookOptions().length ? `<strong>كتب الترم الحالي</strong>
      <div class="subjects-grid">${termBookOptions().map(book => `<label class="subject-checkbox"><input type="checkbox" class="assign-book-scope" value="${Helpers.escapeHtml(book)}"><span>${Helpers.escapeHtml(book)}</span></label>`).join('')}</div>
      <div class="info-msg" style="font-size:0.78rem;">كتاب واحد يقصر النطاق على طلبته، والكتابان معًا أو لا شيء يشملان الكل.</div>` : ''}
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-gold" onclick="saveServantRoleAssignment('${servant.id}')">💾 حفظ التكليف</button>
      <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

/* تعيين مسؤول مهمة من شاشة التوزيع: تختار الخادم أولًا، ثم يكمل التكليف في نافذته المعتادة
   (نفس الحفظ والصلاحيات ونفس اعتماد الأب الكاهن)، فلا مسار كتابة ثانٍ للأدوار. */
/* كتب الترم الحالي وحدها: الترم الأول يقبل الأول والثالث، والثاني الثاني والرابع.
   القائمة تُحسب وقت العرض، فلا يبقى رقم كتاب ثابتًا طول السنة. */
function termBookOptions() {
  try {
    if (typeof Helpers === 'undefined' || typeof Helpers.booksForStudentForm !== 'function') return [];
    const period = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.period === 'function')
      ? TermPerformance.period() : null;
    const form = Helpers.booksForStudentForm({}, period);
    const list = Array.isArray(form?.allowed) && form.allowed.length
      ? form.allowed
      : (Array.isArray(form?.options) ? form.options : []);
    return [...new Set(list.map(String).filter(Boolean))];
  } catch (e) { return []; }
}

function bookScopeBlock(idPrefix, selected = []) {
  const books = termBookOptions();
  if (!books.length) return '';
  const chosen = new Set((Array.isArray(selected) ? selected : []).map(String));
  /* رقم الترم يُعرض مع القائمة: لو ظهر الترم غلط، السبب يُرى من الشاشة لا يُخمَّن */
  const termNumber = (typeof Helpers !== 'undefined' && typeof Helpers.termNumber === 'function' && typeof TermPerformance !== 'undefined')
    ? Helpers.termNumber(TermPerformance.period()) : 0;
  const termLabel = termNumber ? ` — الترم ${['', 'الأول', 'الثاني', 'الثالث', 'الرابع'][termNumber] || termNumber}` : '';
  return `
          <div class="form-group">
            <label>كتب الترم الحالي${termLabel}</label>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${books.map(book => `<label class="subject-checkbox"><input type="checkbox" class="${idPrefix}-book-scope" value="${Helpers.escapeHtml(book)}" ${chosen.has(String(book)) ? 'checked' : ''}><span>${Helpers.escapeHtml(book)}</span></label>`).join('')}
            </div>
            <small>اتركها فارغة أو حدد الكتابين معًا ليشمل النطاق كل الكتب. الكتاب الواحد يقصر النطاق على طلبة هذا الكتاب.</small>
          </div>`;
}

function openDutyAssigneePicker(dutyValue) {
  if (!canManageRoleAssignmentsDirectly()) return showToast('توزيع أدوار الخدمة متاح للأب الكاهن وأمين خدمة إعداد خدام المخول فقط', 'error');
  const duty = Helpers.getServiceDuty(dutyValue);
  const staff = (typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : AppData.servants)
    .filter(s => s.accountStatus !== 'suspended' && s.active !== false);
  if (!staff.length) return showToast('لا يوجد خدام متاحون للتكليف', 'error');
  showModal(`
    <h3>🧭 ${duty ? Helpers.escapeHtml(duty.label) : 'تعيين مسؤول مهمة'}</h3>
    <div class="gold-line"></div>
    <div class="info-msg">اختر الخادم، ثم أكمل تاريخ التكليف ونطاقه في النافذة التالية.</div>
    <div class="form-group"><label>الخادم</label>
      <select id="dutyAssigneeServant">
        ${staff.map(s => `<option value="${Helpers.escapeHtml(s.id)}">${Helpers.escapeHtml(s.name || s.email || s.code || s.id)}</option>`).join('')}
      </select>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-gold" onclick="continueDutyAssignment('${Helpers.escapeHtml(dutyValue || '')}')">متابعة</button>
      <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

function continueDutyAssignment(dutyValue) {
  const servantId = document.getElementById('dutyAssigneeServant')?.value;
  if (!servantId) return showToast('اختر خادمًا', 'error');
  openAssignDutyModal(servantId);
  const select = document.getElementById('assignDuty');
  if (select && dutyValue) select.value = dutyValue;
}

function mergeRolePermissions(existingPerms = {}, dutyRole) {
  const next = JSON.parse(JSON.stringify(existingPerms || {}));
  const dutyGrants = AuthorizationEngine.grantsForRole(dutyRole);
  Object.entries(dutyGrants).forEach(([res, acts]) => {
    if (!next[res]) next[res] = {};
    Object.entries(acts || {}).forEach(([act, val]) => {
      if (val === true) next[res][act] = true;
    });
  });
  return next;
}

function recomputePermissionsFromAssignments(assignments = [], baseRole = 'servant') {
  /* التكليف المنتهي بتاريخه لا يمنح صلاحية، ولو بقي في المصفوفة بحالة نشطة */
  const active = assignments.filter(a => a && (typeof Helpers !== 'undefined' && typeof Helpers.isRoleAssignmentLive === 'function'
    ? Helpers.isRoleAssignmentLive(a)
    : a.active !== false));
  if (!active.length) return AuthorizationEngine.grantsForRole(baseRole);
  let perms = {};
  active.forEach(a => {
    perms = mergeRolePermissions(perms, a.role || baseRole);
  });
  return perms;
}

/* مصدر الصلاحيات هو الدور الذي اختاره الكاهن من كتالوج التكليفات: AuthorizationEngine.withDutyGrants
   يستكمل grants من grantsForRole، وهي نفس الدالة التي تُكتب بها grants في مستند التكليف.
   التكليف المحفوظ قبل إصلاح الإسقاط يُستكمل هنا فيُكتب مصحّحاً مع الحفظ التالي. */
function withDutyGrants(assignment) {
  if (typeof AuthorizationEngine === 'undefined' || typeof AuthorizationEngine.withDutyGrants !== 'function') return assignment;
  return AuthorizationEngine.withDutyGrants(assignment);
}

async function saveServantRoleAssignment(servantId) {
  if (!canManageRoleAssignmentsDirectly()) return showToast('توزيع أدوار الخدمة متاح للأب الكاهن وأمين خدمة إعداد خدام المخول فقط', 'error');
  const servant = findStaffRecord(servantId);
  if (!servant) return;
  const duty = Helpers.getServiceDuty(document.getElementById('assignDuty')?.value);
  if (!duty) return showToast('اختر مهمة صحيحة', 'error');

  const isPriestActor = Helpers.isFatherPriest(State.currentUser?.data) || ['dev', 'developer', 'priest'].includes(State.currentUser?.role);
  if (['priest', 'service_manager'].includes(duty.role) && !isPriestActor) {
    return showToast('هذا الدور القيادي يتطلب اعتماد الأب الكاهن', 'error');
  }

  const startDate = document.getElementById('assignStart')?.value || todayIso();
  const endDate = document.getElementById('assignEnd')?.value || '';
  if (!startDate) return showToast('حدد تاريخ بداية التكليف', 'error');
  if (endDate && endDate < startDate) return showToast('تاريخ نهاية التكليف يجب ألا يسبق تاريخ البداية', 'error');

  const classGroups = Array.from(document.querySelectorAll('.assign-class-scope:checked')).map(input => input.value);
  const subjects = Array.from(document.querySelectorAll('.assign-subject-scope:checked')).map(input => input.value);
  const books = Array.from(document.querySelectorAll('.assign-book-scope:checked')).map(input => input.value);
  const targetUid = servant.uid || (servant.collectionName !== COLLECTIONS.SERVANTS ? servant.id : '');
  const actorName = State.currentUser?.data?.name || State.currentUser?.email || 'مسؤول';

  // أمين خدمة إعداد خدام يرشّح أمين مساعد خدمة إعداد خدام، ويجب موافقة الأب الكاهن
  if (duty.role === 'assistant_service_manager' && !isPriestActor) {
    try {
      showLoading('جارٍ إرسال الاقتراح للأب الكاهن...');
      await DB.createAuthorizationRequest({
        category: 'administrative',
        proposalType: 'assistant_service_manager',
        duty: duty.value,
        dutyLabel: duty.label,
        targetUid,
        targetProfileId: servant.id,
        targetCollection: servant.collectionName || COLLECTIONS.SERVANTS,
        targetName: servant.name,
        targetEmail: servant.email || '',
        requestedRole: 'assistant_service_manager',
        startDate,
        endDate: endDate || null,
        scope: { classGroups, subjects, books },
        requestedPermissions: AuthorizationEngine.grantsForRole('assistant_service_manager'),
        requestedByUid: AuthManager.currentUid,
        requestedByName: actorName
      });
      await DB.addLog({ action: 'اقتراح ترقية أمين مساعد خدمة إعداد خدام', target: servant.name, details: `بانتظار اعتماد الأب الكاهن` });
      hideLoading();
      closeModal();
      showToast('📨 تم إرسال ترشيح أمين مساعد خدمة إعداد خدام للأب الكاهن للاعتماد');
      renderApp();
    } catch (e) {
      hideLoading();
      showToast('❌ ' + Helpers.safeErrorMessage(e, 'تعذر إرسال الطلب'), 'error');
    }
    return;
  }

  try {
    showLoading('جارٍ حفظ التكليف والصلاحيات...');
    const assignmentId = `role_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const assignment = {
      id: assignmentId,
      duty: duty.value,
      dutyLabel: duty.label,
      group: duty.group,
      role: duty.role,
      startDate,
      endDate: endDate || null,
      scope: { classGroups, subjects, books },
      /* grants الدور من كتالوج التكليفات: هي ما يقرأه projectForRules ويُسقط نوافذ القواعد */
      grants: typeof AuthorizationEngine !== 'undefined' && typeof AuthorizationEngine.grantsForRole === 'function'
        ? AuthorizationEngine.grantsForRole(duty.role)
        : {},
      active: true,
      decidedByUid: AuthManager.currentUid || '',
      decidedByName: actorName,
      createdAt: nowIso
    };

    /* التكليفات القديمة تُستكمل بـ grants دورها هنا، فتُحفظ مصحّحة مع هذا الحفظ */
    const nextAssignments = [...Helpers.getRoleAssignmentHistory(servant).map(withDutyGrants), assignment];
    const nextAdminRoles = [...new Set([...Helpers.getServantAdminRoles(servant), duty.role])];
    const nextSubjects = subjects.length ? [...new Set([...Helpers.getServantSubjects(servant), ...subjects])] : Helpers.getServantSubjects(servant);
    const nextPerms = mergeRolePermissions(servant.permissions, duty.role);
    const nextScope = {
      mode: classGroups.length ? 'selected' : (servant.accessScope?.mode || 'all'),
      classes: classGroups.length ? classGroups : (Array.isArray(servant.accessScope?.classes) ? servant.accessScope.classes : []),
      subjects: nextSubjects
    };

    const startTs = new Date(`${startDate}T00:00:00`);
    const endTs = endDate ? new Date(`${endDate}T23:59:59`) : null;
    /* نافذة لكل تكليف بتاريخه: صلاحية التكليف القديم لا تُمدَّد إلى مدى التكليف الجديد */
    const baseRole = servant.collectionName === COLLECTIONS.PRIESTS
      ? 'priest'
      : servant.collectionName === COLLECTIONS.ADMINS
        ? (servant.role || 'assistant_service_manager')
        : 'servant';
    const proj = AuthorizationEngine.projectForRules(nextAssignments, { baseRole });
    if (!proj.ok) {
      hideLoading();
      return showToast('التكليفات النشطة أكثر من الحد الذي تقرأه قواعد الحماية (4). أنهِ تكليفًا قديمًا أولًا.', 'error');
    }

    const targetCollection = servant.collectionName || COLLECTIONS.SERVANTS;
    const profileUpdate = {
      roleAssignments: nextAssignments,
      adminRole: nextAdminRoles,
      subjectSpecialty: nextSubjects,
      accessScope: nextScope,
      permissions: nextPerms
    };

    const batch = writeBatch(db);
    batch.update(doc(db, targetCollection, servant.id), { ...profileUpdate, updatedAt: serverTimestamp() });

    // إذا قام الأب الكاهن بترقية خادم إعداد خدام إلى دور قيادي في admins أو priest
    if (isPriestActor && targetUid && ['priest', 'service_manager', 'assistant_service_manager'].includes(duty.role)) {
      const destCollection = duty.role === 'priest' ? COLLECTIONS.PRIESTS : COLLECTIONS.ADMINS;
      const leaderDoc = {
        uid: targetUid,
        id: targetUid,
        code: servant.code || servant.id,
        servantProfileId: servant.id,
        name: servant.name || servant.email || servant.id,
        email: servant.email || '',
        phone: servant.phone || '',
        role: duty.role,
        accountType: duty.role,
        adminRole: nextAdminRoles,
        roleAssignments: nextAssignments,
        accessScope: nextScope,
        subjectSpecialty: nextSubjects,
        permissions: nextPerms,
        active: true,
        accountStatus: 'active',
        archived: false,
        updatedAt: serverTimestamp()
      };
      if (duty.role !== 'priest') {
        leaderDoc.assignmentType = duty.role === 'assistant_service_manager' ? 'assistant_secretary' : 'service_secretary';
      }
      batch.set(doc(db, destCollection, targetUid), leaderDoc, { merge: true });
    }

    if (targetUid) {
      const userPatch = {
        adminRole: nextAdminRoles,
        accessScope: nextScope,
        permissions: nextPerms,
        updatedAt: serverTimestamp()
      };
      if (isPriestActor && ['priest', 'service_manager', 'assistant_service_manager'].includes(duty.role)) {
        userPatch.role = duty.role;
        userPatch.profileId = targetUid;
        userPatch.profileCollection = duty.role === 'priest' ? COLLECTIONS.PRIESTS : COLLECTIONS.ADMINS;
      }
      batch.update(doc(db, COLLECTIONS.USERS, targetUid), userPatch);
      batch.set(doc(db, COLLECTIONS.AUTHORIZATION_ASSIGNMENTS, assignmentId), {
        ...assignment,
        assignmentId,
        uid: targetUid,
        dutyKey: duty.role,
        grants: AuthorizationEngine.grantsForRole(duty.role),
        startDateTs: startTs,
        endDateTs: endTs,
        status: 'active',
        updatedAt: serverTimestamp()
      });
      /* كتابة كاملة بلا merge: merge يُبقي نوافذ مورد لم يعد في الإسقاط الجديد */
      batch.set(doc(db, COLLECTIONS.AUTHORIZATIONS, targetUid), {
        uid: targetUid,
        permissions: proj.permissions,
        computedAt: serverTimestamp(),
        version: proj.version || 2,
        updatedAt: serverTimestamp()
      });
    }
    await batch.commit();

    Object.assign(servant, profileUpdate);
    await DB.addLog({ action: 'تكليف خدمة جديد', target: servant.name, details: `${duty.label} (${startDate} -> ${endDate || 'مستمر'})` });
    hideLoading();
    closeModal();
    showToast('✅ تم حفظ التكليف وتحديث الصلاحيات');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ ' + Helpers.safeErrorMessage(e, 'فشل حفظ التكليف'), 'error');
  }
}

async function endServantRoleAssignment(servantId, assignmentId) {
  if (!canManageRoleAssignmentsDirectly()) return showToast('توزيع أدوار الخدمة متاح للأب الكاهن وأمين خدمة إعداد خدام المخول فقط', 'error');
  const servant = findStaffRecord(servantId);
  if (!servant) return;
  if (!confirm('إنهاء هذا التكليف الآن؟')) return;

  try {
    showLoading('جارٍ إنهاء التكليف...');
    const today = todayIso();
    const nextAssignments = Helpers.getRoleAssignmentHistory(servant).map(a => {
      if (a.id !== assignmentId) return a;
      /* الإنهاء اليدوي يسري فوراً: نهاية التكليف تصبح اليوم لا تاريخ نهايته الأصلي */
      const originalEnd = a.endDate ? String(a.endDate) : '';
      return { ...a, active: false, status: 'revoked', endDate: originalEnd && originalEnd < today ? originalEnd : today };
    });
    const activeAssignments = nextAssignments.filter(a => Helpers.isRoleAssignmentLive(a));
    const remainingRoles = [...new Set(activeAssignments.map(a => a.role).filter(Boolean))];
    const leadershipRoles = ['priest', 'service_manager', 'assistant_service_manager'];
    const leadershipLeft = remainingRoles.some(role => leadershipRoles.includes(role));
    const baseRole = servant.collectionName === COLLECTIONS.PRIESTS
      ? 'priest'
      : servant.collectionName === COLLECTIONS.ADMINS
        ? (servant.role || 'assistant_service_manager')
        : 'servant';
    /* بلا تكليف قيادي حيّ يعود الأساس خادماً: لا نُبقي دوراً مكتوباً يمنح صلاحية */
    const effectiveBaseRole = leadershipLeft ? baseRole : 'servant';
    const nextPerms = recomputePermissionsFromAssignments(activeAssignments, effectiveBaseRole);
    const targetCollection = servant.collectionName || COLLECTIONS.SERVANTS;
    const profileUpdate = {
      roleAssignments: nextAssignments,
      adminRole: remainingRoles,
      permissions: nextPerms
    };
    const demoteRecord = !leadershipLeft && leadershipRoles.includes(baseRole)
      && (Helpers.isFatherPriest(State.currentUser?.data) || Helpers.isDeveloper(State.currentUser));
    if (demoteRecord) {
      profileUpdate.role = 'servant';
      profileUpdate.assignmentType = '';
    }
    const batch = writeBatch(db);
    batch.update(doc(db, targetCollection, servant.id), { ...profileUpdate, updatedAt: serverTimestamp() });

    const targetUid = servant.uid || (targetCollection !== COLLECTIONS.SERVANTS ? servant.id : '');
    if (targetUid) {
      const userPatch = {
        adminRole: profileUpdate.adminRole,
        permissions: nextPerms,
        updatedAt: serverTimestamp()
      };
      if (demoteRecord) {
        /* إعادة الحساب إلى دوره الأصلي: خادم في السجلات وفي صلاحيات القواعد */
        userPatch.role = 'servant';
        userPatch.profileId = servant.servantProfileId || servant.id;
        userPatch.profileCollection = COLLECTIONS.SERVANTS;
      }
      batch.update(doc(db, COLLECTIONS.USERS, targetUid), userPatch);
      batch.set(doc(db, COLLECTIONS.AUTHORIZATION_ASSIGNMENTS, assignmentId), {
        active: false, status: 'revoked', endDate: today, updatedAt: serverTimestamp()
      }, { merge: true });
      /* إنهاء تكليف واحد يُسقط نافذته وحده، وتبقى نوافذ التكليفات الأخرى كما هي */
      const proj = AuthorizationEngine.projectForRules(nextAssignments.map(withDutyGrants), { baseRole: effectiveBaseRole });
      if (!proj.ok) {
        hideLoading();
        return showToast('التكليفات النشطة أكثر من الحد الذي تقرأه قواعد الحماية (4).', 'error');
      }
      /* كتابة كاملة بلا merge: merge يُبقي نوافذ مورد لم يعد في الإسقاط الجديد */
      batch.set(doc(db, COLLECTIONS.AUTHORIZATIONS, targetUid), {
        uid: targetUid, permissions: proj.permissions, computedAt: serverTimestamp(), version: proj.version || 3, updatedAt: serverTimestamp()
      });
    }
    await batch.commit();
    Object.assign(servant, profileUpdate);
    await DB.addLog({ action: 'إنهاء تكليف خدمة', target: servant.name, details: `معرف التكليف: ${assignmentId}` });
    hideLoading();
    closeModal();
    showToast('✅ تم إنهاء التكليف وتحديث الصلاحيات');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ ' + Helpers.safeErrorMessage(e, 'فشل إنهاء التكليف'), 'error');
  }
}

async function approveAssistantProposal(requestId) {
  if (!Helpers.isFatherPriest(State.currentUser?.data)) {
    return showToast('اعتماد أمين مساعد خدمة إعداد خدام متاح للأب الكاهن فقط', 'error');
  }
  const req = (AppData.authorizationRequests || []).find(r => r.id === requestId);
  if (!req || req.status !== 'pending') return;
  if (!confirm(`اعتماد ترقية (${req.targetName}) كأمين مساعد خدمة إعداد خدام؟`)) return;
  try {
    showLoading('جارٍ اعتماد أمين مساعد خدمة إعداد خدام...');
    const targetUid = req.targetUid;
    const servant = findStaffRecord(req.targetProfileId || targetUid) || { name: req.targetName, email: req.targetEmail };
    const perms = req.requestedPermissions && Object.keys(req.requestedPermissions).length
      ? req.requestedPermissions
      : AuthorizationEngine.grantsForRole('assistant_service_manager');
    const nowIso = new Date().toISOString();
    const assignmentId = `role_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const assignment = {
      id: assignmentId,
      duty: 'assistant_head',
      dutyLabel: '🤝 أمين مساعد خدمة إعداد خدام',
      group: 'leadership',
      role: 'assistant_service_manager',
      startDate: req.startDate || todayIso(),
      endDate: req.endDate || null,
      scope: req.scope || { classGroups: [], subjects: [] },
      active: true,
      decidedByUid: AuthManager.currentUid || '',
      decidedByName: State.currentUser?.data?.name || 'الأب الكاهن',
      createdAt: nowIso
    };
    const nextAssignments = [...Helpers.getRoleAssignmentHistory(servant), assignment];
    const nextAdminRoles = [...new Set([...Helpers.getServantAdminRoles(servant), 'assistant_service_manager'])];
    const nextScope = servant.accessScope || { mode: 'all', classes: [], subjects: [] };

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.ADMINS, targetUid), {
      uid: targetUid,
      id: targetUid,
      code: servant.code || req.targetProfileId || '',
      servantProfileId: req.targetProfileId || targetUid,
      name: servant.name || req.targetName,
      email: servant.email || req.targetEmail || '',
      phone: servant.phone || '',
      role: 'assistant_service_manager',
      accountType: 'assistant_service_manager',
      assignmentType: 'assistant_secretary',
      adminRole: nextAdminRoles,
      roleAssignments: nextAssignments,
      accessScope: nextScope,
      permissions: perms,
      active: true,
      accountStatus: 'active',
      archived: false,
      assignmentStartAt: serverTimestamp(),
      assignmentEndAt: null,
      updatedAt: serverTimestamp()
    }, { merge: true });

    batch.update(doc(db, COLLECTIONS.USERS, targetUid), {
      role: 'assistant_service_manager',
      profileId: targetUid,
      profileCollection: COLLECTIONS.ADMINS,
      adminRole: nextAdminRoles,
      permissions: perms,
      accessScope: nextScope,
      active: true,
      accountStatus: 'active',
      updatedAt: serverTimestamp()
    });

    if (req.targetProfileId && req.targetProfileId !== targetUid) {
      batch.update(doc(db, COLLECTIONS.SERVANTS, req.targetProfileId), {
        roleAssignments: nextAssignments,
        adminRole: nextAdminRoles,
        permissions: perms,
        updatedAt: serverTimestamp()
      });
    }

    const approvalBaseRole = servant.collectionName === COLLECTIONS.PRIESTS
      ? 'priest'
      : servant.collectionName === COLLECTIONS.ADMINS
        ? (servant.role || 'assistant_service_manager')
        : 'servant';
    const proj = AuthorizationEngine.projectForRules(nextAssignments.map(withDutyGrants), { baseRole: approvalBaseRole });
    if (!proj.ok) {
      hideLoading();
      return showToast('التكليفات النشطة أكثر من الحد الذي تقرأه قواعد الحماية (4).', 'error');
    }
    batch.set(doc(db, COLLECTIONS.AUTHORIZATIONS, targetUid), {
      uid: targetUid, permissions: proj.permissions, computedAt: serverTimestamp(), version: 2, updatedAt: serverTimestamp()
    });

    batch.update(doc(db, COLLECTIONS.AUTHORIZATION_REQUESTS, requestId), {
      status: 'approved',
      decidedByUid: AuthManager.currentUid || '',
      decidedByName: State.currentUser?.data?.name || 'الأب الكاهن',
      decidedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await batch.commit();
    await DB.addLog({ action: 'اعتماد أمين مساعد خدمة إعداد خدام', target: req.targetName, details: 'بموافقة الأب الكاهن' });
    hideLoading();
    showToast(`✅ تم اعتماد ${req.targetName} كأمين مساعد خدمة إعداد خدام`);
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ ' + Helpers.safeErrorMessage(e, 'تعذر الاعتماد'), 'error');
  }
}

async function rejectAssistantProposal(requestId) {
  if (!Helpers.isFatherPriest(State.currentUser?.data)) {
    return showToast('رفض الطلب متاح للأب الكاهن فقط', 'error');
  }
  const req = (AppData.authorizationRequests || []).find(r => r.id === requestId);
  if (!req || req.status !== 'pending') return;
  try {
    showLoading('جارٍ رفض الطلب...');
    await updateDoc(doc(db, COLLECTIONS.AUTHORIZATION_REQUESTS, requestId), {
      status: 'rejected',
      decidedByUid: AuthManager.currentUid || '',
      decidedByName: State.currentUser?.data?.name || 'الأب الكاهن',
      decidedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await DB.addLog({ action: 'رفض ترشيح أمين مساعد خدمة إعداد خدام', target: req.targetName, details: 'بواسطة الأب الكاهن' });
    hideLoading();
    showToast('تم رفض طلب الترشيح');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ تعذر رفض الطلب', 'error');
  }
}

function openServantRoleHistoryModal(servantId) {
  const servant = findStaffRecord(servantId);
  if (!servant) return;
  const canManage = canManageRoleAssignmentsDirectly();
  showModal(`
    <h3>🧭 تكليفات ${Helpers.escapeHtml(servant.name)}</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>المهمة</th><th>المجموعة</th><th>الدور المرتبط</th><th>البداية</th><th>النهاية</th><th>الحالة</th><th>صاحب القرار</th><th></th></tr></thead>
      <tbody>${servantAssignmentRows(servant, canManage)}</tbody>
    </table></div>
    <div class="modal-actions">
      ${canManage ? `<button class="btn btn-gold" onclick="openAssignDutyModal('${servant.id}')">➕ تكليف جديد</button>` : ''}
      <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
    </div>
  `, 'lg');
}
