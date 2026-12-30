/* ============================================================
   لوحة مطور النظام — Smart-DEV Developer Panel
   تظهر وتعمل لحساب المطور الأساسي فقط، ولا تتيح اعتماد نتائج الدارسين.
   ============================================================ */

const DEVELOPER_SECTIONS = [
  { key: 'overview', label: 'ملخص النظام', icon: '🖥️' },
  { key: 'configuration', label: 'الإعدادات التقنية', icon: '⚙️' },
  { key: 'database', label: 'إدارة قاعدة البيانات', icon: '🗄️' },
  { key: 'accounts', label: 'إدارة الحسابات', icon: '⛪' },
  { key: 'security', label: 'الأمان والصلاحيات', icon: '🔐' },
  { key: 'backup_restore', label: 'النسخ والاستعادة', icon: '💾' },
  { key: 'maintenance', label: 'الصيانة والإصلاح', icon: '🩺' },
  { key: 'monitoring', label: 'مراقبة النظام', icon: '📡' },
  { key: 'releases', label: 'الإصدارات والنشر', icon: '🚀' },
  { key: 'destructive', label: 'العمليات الخطيرة', icon: '⚠️' },
  { key: 'audit', label: 'سجل العمليات والتدقيق', icon: '🧾' },
  { key: 'tools', label: 'أدوات المطور', icon: '🧪' }
];

const DEVELOPER_LEGACY_TAB_MAP = {
  summary: 'overview',
  priests: 'accounts',
  delegations: 'security',
  backup: 'backup_restore',
  restore: 'backup_restore',
  delete_students: 'destructive',
  delete_servants: 'destructive',
  reset_system: 'destructive'
};

const DeveloperPanel = {
  _requireDev() {
    if (!Helpers.isDeveloper(State.currentUser)) {
      showToast('⚠️ هذه العملية متاحة لمطور النظام فقط', 'error');
      return false;
    }
    return true;
  },

  _normalizeTab(tabKey) {
    return DEVELOPER_LEGACY_TAB_MAP[tabKey] || tabKey || 'overview';
  },

  render() {
    if (!this._requireDev()) {
      return '<div class="card"><div class="empty-state">⛔ غير مصرح بدخول لوحة مطور النظام</div></div>';
    }
    /* أي تغيير في مشروع Firebase يُسجَّل في التدقيق مرة واحدة عند فتح اللوحة */
    if (!this._projectNoteQueued) {
      this._projectNoteQueued = true;
      setTimeout(() => { this.noteProjectChange().catch(() => {}); }, 0);
    }
    const active = this._normalizeTab(State.getDashTab('developer_tab', 'overview'));
    const version = typeof APP_VERSION !== 'undefined' ? APP_VERSION : '2.0.0';
    const buildLabel = typeof APP_BUILD_LABEL !== 'undefined' ? APP_BUILD_LABEL : 'Smart-DEV Console 2.0';
    return `
      <div class="card mb-2">
        <div class="flex" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div class="card-title" style="margin:0">🛠️ ${Helpers.escapeHtml(buildLabel)}</div>
          <span class="badge badge-info">الإصدار الموحد: v${Helpers.escapeHtml(version)}</span>
        </div>
        <div class="gold-line"></div>
        <div class="info-msg">مركز التحكم التقني المستقل للمطور الأساسي: الإعدادات التقنية، حالة الخدمات، إدارة الحسابات الكنسية، تفويضات النسخ، العمليات الحساسة، وسجل التدقيق. لا يملك المطور صلاحية اعتماد نتائج الدارسين أو القرارات الكنسية.</div>
      </div>
      ${renderNestedTabs(DEVELOPER_SECTIONS, active, key => `State.setDashTab('developer_tab','${key}')`, 'sub-tabs')}
      <div class="tab-content">${this._renderTab(active)}</div>
    `;
  },

  /* قاعدة هذا الجهاز: الحالي والسابق، والرجوع والمسح. الرجوع هنا وفي شاشة
     الدخول معًا: لو الإعداد الجديد بايظ، شاشة الدخول هي الطريق الوحيد. */
  _renderDatabaseSwitchCard() {
    let stored = null;
    try {
      stored = (typeof FirebaseConfigStore !== 'undefined' && typeof FirebaseConfigStore.read === 'function')
        ? FirebaseConfigStore.read() : null;
    } catch (_) { stored = null; }
    const current = String(stored?.config?.projectId || (typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId) || '—');
    const previous = stored?.previous?.projectId ? String(stored.previous.projectId) : 'الإعداد المدمج مع الإصدار';
    const savedAt = stored?.savedAt ? new Date(stored.savedAt).toLocaleString('ar-EG') : '';
    return `
      <div class="card mb-2">
        <div class="card-title">🧭 قاعدة بيانات هذا الجهاز</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>البند</th><th>القيمة</th></tr></thead>
            <tbody>
              <tr><td>المشروع الحالي</td><td><code>${Helpers.escapeHtml(current)}</code></td></tr>
              <tr><td>مصدر الإعداد</td><td>${Helpers.escapeHtml(stored ? 'محفوظ على هذا الجهاز' : 'مدمج مع الإصدار')}${savedAt ? ` — ${Helpers.escapeHtml(savedAt)}` : ''}</td></tr>
              <tr><td>الرجوع إلى</td><td>${Helpers.escapeHtml(previous)}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap">
          ${stored ? `<button class="btn btn-outline" onclick="restorePreviousDatabase()">↩️ الرجوع إلى ${Helpers.escapeHtml(previous)}</button>
          <button class="btn btn-outline" onclick="DeveloperPanel.clearStoredFirebaseProject()">🧹 مسح إعداد الجهاز (الرجوع للمدمج)</button>`
            : '<div class="info-msg" style="margin:0">هذا الجهاز على الإعداد المدمج مع الإصدار، ولا يوجد إعداد محفوظ للرجوع منه.</div>'}
        </div>
        <div class="gold-line" style="margin:14px 0 10px"></div>
        <div class="flex gap-1" style="flex-wrap:wrap;align-items:flex-end">
          <button class="btn btn-outline" onclick="DeveloperPanel.exportFirebaseConfigFile()">⬇️ تصدير إعداد هذا الجهاز لملف</button>
          <div class="form-group" style="margin:0">
            <label>استيراد إعداد من ملف</label>
            <input type="file" id="devImportConfigFile" accept="application/json,.json" onchange="DeveloperPanel.importFirebaseConfigFile(this)">
          </div>
        </div>
        <div id="devImportResult" class="info-msg mt-1">الملف يحمل إعداد الويب فقط (apiKey وauthDomain وprojectId وappId): ليست مفاتيح سرية، وهي مدمجة في كل صفحة يفتحها المستخدم. الحماية في قواعد Firestore والمصادقة. الاستيراد لا يبدّل شيئًا بنفسه: يملأ الحقول ويفحص الجهوزية، والتبديل يبقى بتأكيدك وكلمة مرورك.</div>
      </div>
    `;
  },

  /* تصدير إعداد هذا الجهاز: ملف JSON صغير، بلا أسرار، ليتقرأ على جهاز آخر */
  exportFirebaseConfigFile() {
    if (!this._requireDev()) return null;
    if (typeof FirebaseConfigStore === 'undefined' || typeof FirebaseConfigStore.exportPayload !== 'function') return null;
    const payload = FirebaseConfigStore.exportPayload({ exportedBy: State.currentUser?.data?.name || '' });
    const projectId = String((typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId) || 'project');
    try {
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `khodam-firebase-config-${projectId}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('✅ تم تصدير إعداد الجهاز');
    } catch (_) {
      showToast('⚠️ تعذر تصدير الملف', 'error');
    }
    return payload;
  },

  /* استيراد: يقرأ الملف، يتحقق من نوعه وحقوله، يملأ الحقول، ثم يفحص الجهوزية.
     لا يحفظ ولا يبدّل: الحفظ يبقى بمسار التأكيد وكلمة المرور. */
  async importFirebaseConfigFile(input) {
    if (!this._requireDev()) return null;
    const box = document.getElementById('devImportResult');
    const file = input && input.files ? input.files[0] : null;
    if (!file) return null;
    if (typeof FirebaseConfigStore === 'undefined' || typeof FirebaseConfigStore.parseImport !== 'function') {
      if (box) box.textContent = '⚠️ خدمة الإعداد غير محمّلة';
      return null;
    }
    const text = await file.text();
    const parsed = FirebaseConfigStore.parseImport(text);
    if (!parsed.ok) {
      if (box) box.textContent = `⛔ ${parsed.error}`;
      return null;
    }
    const fields = {
      devProbeProjectId: parsed.config.projectId,
      devProbeApiKey: parsed.config.apiKey,
      devProbeAuthDomain: parsed.config.authDomain,
      devProbeAppId: parsed.config.appId,
      devProbeStorageBucket: parsed.config.storageBucket || '',
      devProbeMessagingSenderId: parsed.config.messagingSenderId || ''
    };
    Object.entries(fields).forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (el) el.value = String(value || '');
    });
    if (box) {
      box.textContent = `✅ قُرئ الملف: المشروع ${parsed.meta.projectId}${parsed.meta.exportedAt ? ` — صُدّر في ${new Date(parsed.meta.exportedAt).toLocaleString('ar-EG')}` : ''}. جارٍ فحص الجهوزية...`;
    }
    const readiness = await this.checkReadiness();
    if (box && readiness) {
      box.textContent = `${readiness.ok ? '✅' : '⛔'} الملف مقروء والمشروع ${parsed.meta.projectId}: ${readiness.ok ? 'الفحص لا يمنع الحفظ. اكتب معرّف المشروع مرتين ثم احفظ بكلمة مرورك.' : 'الفحص يمنع الحفظ حتى يُصلح ما فوق.'}`;
    }
    return parsed;
  },

  clearStoredFirebaseProject() {
    if (!this._requireDev()) return null;
    if (typeof FirebaseConfigStore === 'undefined') return null;
    const stored = FirebaseConfigStore.read();
    if (!stored) return showToast('لا يوجد إعداد محفوظ على هذا الجهاز', 'warning');
    if (typeof confirm === 'function' && !confirm(`مسح إعداد الجهاز والرجوع إلى المشروع المدمج مع الإصدار (${String((typeof firebaseBundledConfig !== 'undefined' && firebaseBundledConfig?.projectId) || '')})؟`)) return null;
    try {
      DB.addLog({
        action: 'مسح إعداد قاعدة الجهاز',
        auditType: 'firebase_project_clear',
        target: String(stored.config?.projectId || ''),
        details: `مسح إعداد الجهاز والرجوع للمدمج — كان ${String(stored.config?.projectId || '')}`
      });
    } catch (_) {}
    FirebaseConfigStore.clear();
    showToast('✅ جارٍ الرجوع للمدمج وإعادة التحميل...');
    setTimeout(() => { if (typeof location !== 'undefined') location.reload(); }, 600);
    return true;
  },

  /* الإعداد المكتوب في الحقول، بلا حفظ */
  _probeConfigFromForm() {
    const value = id => String(document.getElementById(id)?.value || '').trim();
    return {
      projectId: value('devProbeProjectId'),
      apiKey: value('devProbeApiKey'),
      authDomain: value('devProbeAuthDomain'),
      appId: value('devProbeAppId'),
      storageBucket: value('devProbeStorageBucket'),
      messagingSenderId: value('devProbeMessagingSenderId')
    };
  },

  async probeFirebaseProject() {
    if (!this._requireDev()) return null;
    const box = document.getElementById('devProbeResult');
    const config = this._probeConfigFromForm();
    if (typeof FirebaseProbe === 'undefined') {
      if (box) box.textContent = '⚠️ خدمة الاختبار غير محمّلة';
      return null;
    }
    const missing = ['projectId', 'apiKey', 'authDomain', 'appId'].filter(field => !config[field]);
    if (missing.length) {
      if (box) box.textContent = `⚠️ الحقول المطلوبة ناقصة: ${missing.join('، ')}`;
      return null;
    }
    if (box) box.textContent = '⏳ جارٍ الاختبار على نسخة منفصلة...';
    const result = await FirebaseProbe.test(config);
    const tone = result.level === 'ready' ? '✅' : (result.level === 'empty' ? '⚠️' : '⛔');
    if (box) {
      box.textContent = `${tone} ${result.message} (المشروع: ${result.projectId} • ${Math.round((result.durationMs || 0) / 100) / 10} ثانية)`;
    }
    return result;
  },

  async checkReadiness() {
    if (!this._requireDev()) return null;
    const box = document.getElementById('devReadinessBox');
    const config = this._probeConfigFromForm();
    const missing = ['projectId', 'apiKey', 'authDomain', 'appId'].filter(field => !config[field]);
    if (missing.length) {
      if (box) box.textContent = `⚠️ الحقول المطلوبة ناقصة: ${missing.join('، ')}`;
      return null;
    }
    if (typeof FirebaseReadiness === 'undefined') {
      if (box) box.textContent = '⚠️ خدمة الفحص غير محمّلة';
      return null;
    }
    if (box) box.textContent = '⏳ جارٍ فحص الجهوزية...';
    const readiness = await FirebaseReadiness.check(config);
    this._lastReadiness = readiness;
    if (box) {
      const rows = readiness.items.map(item => {
        const mark = item.status === 'ok' ? '✅' : (item.status === 'warn' ? '⚠️' : (item.status === 'fail' ? '⛔' : '❔'));
        return `<tr><td>${mark} ${Helpers.escapeHtml(item.label)}</td><td>${Helpers.escapeHtml(item.detail)}</td></tr>`;
      }).join('');
      box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>البند</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="info-msg mt-1">${readiness.ok ? 'الفحص لا يمنع الحفظ.' : 'الفحص يمنع الحفظ حتى يُصلح ما فوق.'} العناصر المعلَّمة ❔ لا يمكن التحقق منها قبل الدخول على المشروع الجديد.</div>`;
    }
    return readiness;
  },

  /* الحفظ: بوابة الجهوزية + تأكيد مكتوب + سجل تدقيق في القاعدة الحالية قبل
     التبديل، ثم إعادة تحميل. لا يمسّ القاعدة الحالية بأي كتابة غير السجل. */
  async saveFirebaseProject() {
    if (!this._requireDev()) return null;
    const box = document.getElementById('devProbeResult');
    const config = this._probeConfigFromForm();
    if (typeof FirebaseReadiness === 'undefined' || typeof FirebaseConfigStore === 'undefined') {
      if (box) box.textContent = '⚠️ خدمات الإعداد غير محمّلة';
      return null;
    }
    const readiness = this._lastReadiness && this._lastReadiness.probe && String(this._lastReadiness.probe.projectId || '') === config.projectId
      ? this._lastReadiness
      : await FirebaseReadiness.check(config);
    const gate = FirebaseReadiness.saveGate({
      readiness,
      projectId: config.projectId,
      confirm1: document.getElementById('devProbeConfirm1')?.value || '',
      confirm2: document.getElementById('devProbeConfirm2')?.value || ''
    });
    if (!gate.ok) {
      if (box) box.textContent = `⛔ ${gate.reason}`;
      return null;
    }
    const previous = (typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId) || '';
    if (String(previous) === String(config.projectId)) {
      if (box) box.textContent = '⚠️ هذا هو المشروع الحالي نفسه: لا يوجد ما يُبدَّل';
      return null;
    }
    /* إعادة التحقق قبل التبديل: جهاز مفتوح ومتساب لا يكفي فيه الدور ولا
       التأكيد المكتوب. كلمة المرور الحالية تُطلب في نافذة، والتبديل لا يقع
       قبل نجاحها. */
    this._pendingSwitch = { config, readiness, previous };
    if (typeof showModal === 'function') {
      showModal(`
        <h3 style="margin-top:0">🔐 تأكيد بكلمة المرور قبل تبديل القاعدة</h3>
        <div class="gold-line"></div>
        <div class="info-msg">التبديل من <code>${Helpers.escapeHtml(String(previous))}</code> إلى <code>${Helpers.escapeHtml(String(config.projectId))}</code> على هذا الجهاز وحده، وبعد إعادة التحميل يعمل النظام على المشروع الجديد.</div>
        <div class="form-group"><label>كلمة مرور حسابك الحالية *</label><input type="password" id="devSwitchPassword" autocomplete="current-password" placeholder="كلمة المرور"></div>
        <div class="error-msg" id="devSwitchPasswordError" style="display:none;"></div>
        <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إلغاء</button><button class="btn btn-gold" onclick="DeveloperPanel.confirmSwitchWithPassword()">🔐 تأكيد التبديل</button></div>
      `);
    }
    return null;
  },

  /* بعد نجاح إعادة التحقق: سجل في القاعدة الحالية، ثم حفظ إعداد الجهاز، ثم
     إعادة تحميل. لا كتابة على القاعدة الحالية غير السجل. */
  async confirmSwitchWithPassword() {
    if (!this._requireDev()) return null;
    const pending = this._pendingSwitch;
    if (!pending) return showToast('لا يوجد تبديل معلّق', 'warning');
    const password = String(document.getElementById('devSwitchPassword')?.value || '');
    const errorBox = document.getElementById('devSwitchPasswordError');
    const fail = message => {
      if (errorBox) { errorBox.textContent = message; errorBox.style.display = 'block'; }
      return null;
    };
    if (!password) return fail('أدخل كلمة المرور الحالية');
    const user = (typeof auth !== 'undefined') ? auth.currentUser : null;
    if (!user || !user.email) return fail('لا توجد جلسة دخول نشطة: أعد تسجيل الدخول ثم حاول');
    if (typeof reauthenticateWithCredential !== 'function' || typeof EmailAuthProvider === 'undefined') {
      return fail('إعادة التحقق غير متاحة على هذا الجهاز');
    }
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    } catch (error) {
      const code = String(error?.code || '');
      if (code.includes('wrong-password') || code.includes('invalid-credential')) return fail('كلمة المرور غير صحيحة');
      if (code.includes('too-many-requests')) return fail('محاولات كثيرة: انتظر قليلًا ثم حاول');
      return fail(error?.message || 'تعذر التحقق من كلمة المرور');
    }
    if (typeof closeModal === 'function') closeModal();
    this._pendingSwitch = null;
    return this._applySwitch(pending);
  },

  async _applySwitch(pending) {
    const box = document.getElementById('devProbeResult');
    const { config, readiness, previous } = pending;
    /* السجل يُكتب في القاعدة الحالية قبل التبديل: بعده لا نصل إليها */
    try {
      await DB.addLog({
        action: 'تبديل مشروع Firebase',
        auditType: 'firebase_project_switch',
        target: config.projectId,
        details: `من ${previous} إلى ${config.projectId} — جهاز هذا المطور — ${readiness.items.map(i => `${i.label}: ${i.status}`).join('، ')}`
      });
    } catch (_) {}
    try {
      FirebaseConfigStore.save(config, { savedBy: State.currentUser?.data?.name || '' });
    } catch (error) {
      if (box) box.textContent = `⛔ ${error.message || 'تعذر حفظ الإعداد'}`;
      return null;
    }
    if (box) box.textContent = '✅ حُفظ الإعداد. جارٍ إعادة التحميل على المشروع الجديد...';
    setTimeout(() => { if (typeof location !== 'undefined') location.reload(); }, 900);
    return { saved: true, projectId: config.projectId };
  },

  /* مقارنة مشروع Firebase بآخر مشروع شوهد على هذا الجهاز: ترجع قيد التدقيق
     أو null. دالة نقية حتى تُختبر بلا قاعدة ولا متصفح. */
  projectChangeEntry(previousProjectId, currentProjectId, version = '') {
    const previous = String(previousProjectId || '').trim();
    const current = String(currentProjectId || '').trim();
    if (!current || !previous || previous === current) return null;
    return {
      action: 'تغيير مشروع Firebase',
      auditType: 'firebase_project_change',
      target: current,
      details: `من ${previous} إلى ${current}${version ? ` — الإصدار v${version}` : ''}`
    };
  },

  /* يُكتب مرة واحدة عند تغيّر المشروع، فيعرف من يراجع السجل أن النظام اشتغل
     على قاعدة مختلفة ومتى */
  async noteProjectChange() {
    const current = (typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId) || '';
    if (!current) return null;
    const KEY = 'khodam.firebaseProject.last';
    let previous = '';
    try { previous = localStorage.getItem(KEY) || ''; } catch (_) { previous = ''; }
    if (previous === current) return null;
    try { localStorage.setItem(KEY, current); } catch (_) {}
    const entry = this.projectChangeEntry(previous, current, typeof APP_VERSION !== 'undefined' ? APP_VERSION : '');
    if (!entry) return null;
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      try { await DB.addLog(entry); } catch (_) {}
    }
    if (typeof showToast === 'function') showToast(`⚠️ النظام شغال على مشروع Firebase: ${current}`, 'warning');
    return entry;
  },

  _renderTab(key) {
    switch (key) {
      case 'configuration': return this._renderConfiguration();
      case 'database': return this._renderDatabase();
      case 'accounts': return this._renderAccounts();
      case 'security': return this._renderSecurity();
      case 'backup_restore': return this._renderBackupRestore();
      case 'maintenance': return this._renderMaintenance();
      case 'monitoring': return this._renderPhasePlaceholder('مراقبة النظام (System Monitoring)', 'المرحلة 5', 'سيتم في هذه المرحلة تجميع أخطاء JavaScript وFirebase الملتقطة فعلياً، فشل القراءة والكتابة، وحالة المزامنة والكاش.');
      case 'releases': return this._renderPhasePlaceholder('الإصدارات والنشر (Release Management)', 'المرحلة 5', 'سيتم في هذه المرحلة عرض سجل الإصدارات، حالة Service Worker وPWA، وقائمة تحقق النشر الآمن.');
      case 'destructive': return this._renderDestructive();
      case 'audit': return this._renderAudit();
      case 'tools': return this._renderPhasePlaceholder('أدوات المطور والاختبارات', 'المرحلة 5', 'سيتم في هذه المرحلة عرض نتائج الاختبارات المحلية وفحص ملفات Hosting والتوافق.');
      case 'overview':
      case 'summary':
      default: return this._renderSummary();
    }
  },

  _renderPhasePlaceholder(title, phaseLabel, description) {
    return `
      <div class="card">
        <div class="card-title">${Helpers.escapeHtml(title)} <span class="badge badge-warning">${Helpers.escapeHtml(phaseLabel)}</span></div>
        <div class="gold-line"></div>
        <div class="info-msg">${Helpers.escapeHtml(description)}</div>
      </div>
    `;
  },

  _renderSummary() {
    const u = State.currentUser;
    const projectId = Helpers.firebaseProjectId();
    const version = typeof APP_VERSION !== 'undefined' ? APP_VERSION : '2.0.0';
    const svc = typeof SystemConfig !== 'undefined' ? SystemConfig.service() : {};
    const rc = typeof SystemConfig !== 'undefined' ? SystemConfig.runtimeControls() : {};
    const priests = [
      ...(AppData.priests || []),
      ...(AppData.admins || []).filter(a => a.role === 'priest' && !(AppData.priests || []).some(p => p.uid === a.uid))
    ];
    const activeDelegations = (AppData.backupDelegations || []).filter(d => d.status === 'active').length;
    const activeSessions = (AppData.activeSessions || []).filter(s => s && s.status !== 'offline').length;
    const lastBackup = State.lastBackupMeta;
    const checkedAt = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const isOnline = typeof ConnectionState !== 'undefined' ? Boolean(ConnectionState.isOnline) : true;
    const alerts = typeof DeveloperHealthService !== 'undefined'
      ? DeveloperHealthService.collectAlerts({
        runtime: rc,
        lastBackup,
        currentUserUid: u?.data?.uid || '',
        services: { firestore: { status: isOnline ? 'reachable' : 'offline' } }
      })
      : [];

    setTimeout(() => this._hydrateOverviewAsync(), 0);

    return `
      <div class="card mb-2">
        <div class="card-title">🖥️ ملخص النظام وحالة الخدمات</div>
        <div class="gold-line"></div>
        <div class="info-msg mb-2">
          <strong>النظام:</strong> ${Helpers.escapeHtml(svc.centerName || 'نظام خدمة إعداد الخدام')} •
          <strong>Project ID:</strong> <code>${Helpers.escapeHtml(projectId)}</code> •
          <strong>الإصدار:</strong> <code>v${Helpers.escapeHtml(version)}</code> •
          <strong>آخر فحص:</strong> <span id="devOverviewCheckedAt">${Helpers.escapeHtml(checkedAt)}</span>
        </div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${(AppData.students || []).length}</div><div class="lbl">الدارسون</div></div>
          <div class="stat-card"><div class="num">${(AppData.servants || []).length}</div><div class="lbl">الخدام</div></div>
          <div class="stat-card"><div class="num">${priests.length}</div><div class="lbl">الآباء الكهنة</div></div>
          <div class="stat-card"><div class="num">${activeSessions}</div><div class="lbl">الجلسات المتاحة</div></div>
          <div class="stat-card"><div class="num">${activeDelegations}</div><div class="lbl">تفويضات النسخ</div></div>
        </div>
        <div class="table-wrap mt-2">
          <table>
            <thead><tr><th>الخدمة / المكون</th><th>الحالة الفعلية</th><th>وقت الفحص</th></tr></thead>
            <tbody>
              <tr><td>Firebase Authentication</td><td>${u?.data?.uid ? '<span class="badge badge-success">جلسة مصادقة نشطة</span>' : '<span class="badge badge-warning">غير مسجل</span>'}</td><td>${Helpers.escapeHtml(checkedAt)}</td></tr>
              <tr><td>Cloud Firestore</td><td>${isOnline ? '<span class="badge badge-info">متاح شبكياً (تخضع العمليات للقواعد)</span>' : '<span class="badge badge-danger">غير متصل / كاش محلي</span>'}</td><td>${Helpers.escapeHtml(checkedAt)}</td></tr>
              <tr><td>Firebase Hosting / Origin</td><td>${typeof location !== 'undefined' ? Helpers.escapeHtml(location.host || 'بيئة محلية') : 'محلي'}</td><td>${Helpers.escapeHtml(checkedAt)}</td></tr>
              <tr><td>Service Worker / Cache</td><td id="devSwStatusCell"><span class="badge badge-info">جاري الفحص...</span></td><td>${Helpers.escapeHtml(checkedAt)}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="info-msg mt-2">
          <strong>حساب المطور المحمي:</strong> ${Helpers.escapeHtml(u?.data?.name || 'Smart-DEV')} •
          <code>${Helpers.escapeHtml(u?.data?.uid || '')}</code> •
          <strong>البريد:</strong> ${Helpers.escapeHtml(u?.data?.email || '—')} •
          <strong>آخر نسخة احتياطية بالجلسة:</strong> ${lastBackup ? `${lastBackup.status === 'complete' ? 'مكتملة' : 'جزئية'} (${lastBackup.totalDocuments} مستند)` : 'لم تُنشأ بعد'}
        </div>
      </div>
      <div class="card">
        <div class="card-title">🚨 التنبيهات المفتوحة (${alerts.length})</div>
        <div class="gold-line"></div>
        ${alerts.length ? alerts.map(a => `
          <div class="${a.severity === 'high' ? 'warn-msg' : 'info-msg'} mb-1">
            <strong>[${a.severity === 'high' ? 'عالية' : 'متوسطة'}] ${Helpers.escapeHtml(a.title)}:</strong> ${Helpers.escapeHtml(a.detail)}
          </div>
        `).join('') : '<div class="success-msg">✅ لا توجد تنبيهات تشغيلية مفتوحة حالياً.</div>'}
      </div>
    `;
  },

  async _hydrateOverviewAsync() {
    if (typeof DeveloperHealthService === 'undefined') return;
    const cell = document.getElementById('devSwStatusCell');
    if (!cell) return;
    const snap = await DeveloperHealthService.collectOverviewSnapshot();
    const sw = snap.services?.cache;
    if (cell && sw) {
      const cls = sw.status === 'active' ? 'badge-success' : 'badge-warning';
      cell.innerHTML = `<span class="badge ${cls}">${Helpers.escapeHtml(sw.label)}</span>`;
    }
    const timeEl = document.getElementById('devOverviewCheckedAt');
    if (timeEl && snap.checkedAt) timeEl.textContent = snap.checkedAt;
  },

  _renderConfiguration() {
    const entries = typeof SystemConfig !== 'undefined' && typeof SystemConfig.inspectSettingEntries === 'function'
      ? SystemConfig.inspectSettingEntries()
      : [];
    const rc = typeof SystemConfig !== 'undefined' ? SystemConfig.runtimeControls() : { maintenanceMode: {}, readOnlyMode: {}, featureFlags: {} };
    const flags = rc.featureFlags || {};
    const cfg = (typeof firebaseConfig !== 'undefined' && firebaseConfig) || {};
    return `
      <div class="card mb-2">
        <div class="card-title">🗄️ مشروع Firebase المتصل</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>البند</th><th>القيمة</th></tr></thead>
            <tbody>
              <tr><td>مشروع Firebase (Project ID)</td><td><code>${Helpers.escapeHtml(cfg.projectId || '—')}</code></td></tr>
              <tr><td>دومين المصادقة</td><td><code>${Helpers.escapeHtml(cfg.authDomain || '—')}</code></td></tr>
              <tr><td>مخزن الملفات</td><td><code>${Helpers.escapeHtml(cfg.storageBucket || '—')}</code></td></tr>
              <tr><td>مصدر الإعداد</td><td>${Helpers.escapeHtml(typeof firebaseConfigSource !== 'undefined' ? firebaseConfigSource : 'مدمج مع الإصدار')}</td></tr>
              <tr><td>الإصدار</td><td><code>v${Helpers.escapeHtml(typeof APP_VERSION !== 'undefined' ? APP_VERSION : '')}</code></td></tr>
            </tbody>
          </table>
        </div>
      </div>
      ${this._renderDatabaseSwitchCard()}
      <div class="card mb-2">
        <div class="card-title">🔌 اختبار مشروع Firebase آخر قبل الحفظ</div>
        <div class="gold-line"></div>
        <div class="form-grid">
          <div class="form-group"><label>Project ID *</label><input id="devProbeProjectId" value="${Helpers.escapeHtml(cfg.projectId || '')}" placeholder="my-church-app"></div>
          <div class="form-group"><label>apiKey *</label><input id="devProbeApiKey" value="${Helpers.escapeHtml(cfg.apiKey || '')}"></div>
          <div class="form-group"><label>authDomain *</label><input id="devProbeAuthDomain" value="${Helpers.escapeHtml(cfg.authDomain || '')}" placeholder="my-church-app.firebaseapp.com"></div>
          <div class="form-group"><label>appId *</label><input id="devProbeAppId" value="${Helpers.escapeHtml(cfg.appId || '')}" placeholder="1:123:web:abc"></div>
          <div class="form-group"><label>storageBucket</label><input id="devProbeStorageBucket" value="${Helpers.escapeHtml(cfg.storageBucket || '')}"></div>
          <div class="form-group"><label>messagingSenderId</label><input id="devProbeMessagingSenderId" value="${Helpers.escapeHtml(cfg.messagingSenderId || '')}"></div>
        </div>
        <div id="devProbeResult" class="info-msg mt-1">لم يُختبر بعد. الاختبار يقرأ settings/main من المشروع المكتوب في نسخة منفصلة، ولا يمسّ القاعدة الحالية.</div>
        <div id="devReadinessBox" class="mt-1"></div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap">
          <button class="btn btn-primary" onclick="DeveloperPanel.probeFirebaseProject()">🔌 اختبر الاتصال</button>
          <button class="btn btn-outline" onclick="DeveloperPanel.checkReadiness()">🧭 فحص الجهوزية</button>
        </div>
        <div class="form-grid mt-2">
          <div class="form-group"><label>اكتب معرّف المشروع الجديد للتأكيد *</label><input id="devProbeConfirm1" placeholder="نفس Project ID أعلاه"></div>
          <div class="form-group"><label>اكتبه مرة ثانية *</label><input id="devProbeConfirm2" placeholder="نفس Project ID أعلاه"></div>
        </div>
        <div class="info-msg">الحفظ يغيّر قاعدة هذا الجهاز وحده، ويحتاج إعادة تحميل. يُكتب سجل تدقيق في القاعدة الحالية قبل التبديل، ويبقى الإعداد السابق محفوظًا للرجوع.</div>
        <button class="btn btn-gold mt-2" onclick="DeveloperPanel.saveFirebaseProject()">💾 حفظ وتبديل قاعدة هذا الجهاز</button>
      </div>
      <div class="card mb-2">
        <div class="card-title">⚙️ أوضاع التشغيل المركزية وأعلام المزايا (Runtime Controls)</div>
        <div class="gold-line"></div>
        <div class="info-msg mb-2">يُحفظ هذا القسم داخل <code>settings/main</code> (حقل <code>runtimeControls</code>) ولا يُسمح بتعديله في قواعد Firestore إلا للمطور الأساسي، مع استثناء المطور من الإغلاق حتى لا يُقفل النظام عليه.</div>
        <div class="form-row">
          <div class="form-group">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
              <input type="checkbox" id="devMaintEnabled" ${rc.maintenanceMode?.enabled ? 'checked' : ''} onchange="DeveloperPanel.previewRuntimeImpact()">
              <span>🛠️ تفعيل وضع الصيانة (Maintenance Mode)</span>
            </label>
            <input id="devMaintMessage" value="${Helpers.escapeHtml(rc.maintenanceMode?.message || '')}" placeholder="رسالة الصيانة للمستخدمين" oninput="DeveloperPanel.previewRuntimeImpact()">
          </div>
          <div class="form-group">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
              <input type="checkbox" id="devReadOnlyEnabled" ${rc.readOnlyMode?.enabled ? 'checked' : ''} onchange="DeveloperPanel.previewRuntimeImpact()">
              <span>🔒 تفعيل وضع القراءة فقط (Read-only Mode)</span>
            </label>
            <input id="devReadOnlyMessage" value="${Helpers.escapeHtml(rc.readOnlyMode?.message || '')}" placeholder="رسالة القراءة فقط" oninput="DeveloperPanel.previewRuntimeImpact()">
          </div>
        </div>
        <div class="form-group mt-1">
          <label>🚩 Feature Flags</label>
          <div class="flex gap-1" style="flex-wrap:wrap">
            <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="flagReportsExport" ${flags.enableReportsExport !== false ? 'checked' : ''}> تصدير التقارير</label>
            <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="flagExcelImport" ${flags.enableExcelImport !== false ? 'checked' : ''}> استيراد Excel</label>
            <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="flagBackupDelegation" ${flags.enableBackupDelegation !== false ? 'checked' : ''}> تفويض النسخ الاحتياطي</label>
            <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="flagStudentSelfView" ${flags.enableStudentSelfView !== false ? 'checked' : ''}> بوابة الدارس</label>
          </div>
        </div>
        <div class="form-group mt-1">
          <label>سبب التعديل (يُسجّل في سجل التدقيق) *</label>
          <input id="devRuntimeReason" placeholder="مثال: تفعيل وضع القراءة فقط أثناء المراجعة التقنية">
        </div>
        <div id="devRuntimeImpactPreview" class="info-msg mt-1"></div>
        <button class="btn btn-primary mt-2" onclick="DeveloperPanel.saveRuntimeControls()">💾 حفظ أوضاع التشغيل وتسجيل التدقيق</button>
      </div>
      <div class="card">
        <div class="card-title">📋 فحص قيم الإعدادات المركزية (SystemConfig)</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المفتاح</th><th>الوصف</th><th>القيمة الحالية</th><th>القيمة الافتراضية</th><th>المصدر</th></tr></thead>
            <tbody>
              ${entries.map(e => `
                <tr>
                  <td><code>${Helpers.escapeHtml(e.key)}</code></td>
                  <td>${Helpers.escapeHtml(e.label)}</td>
                  <td><strong>${Helpers.escapeHtml(String(e.currentValue))}</strong></td>
                  <td>${Helpers.escapeHtml(String(e.defaultValue))}</td>
                  <td><span class="badge ${e.source.startsWith('Firestore') ? 'badge-success' : 'badge-info'}">${Helpers.escapeHtml(e.source)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  previewRuntimeImpact() {
    const box = document.getElementById('devRuntimeImpactPreview');
    if (!box) return;
    const maint = document.getElementById('devMaintEnabled')?.checked;
    const ro = document.getElementById('devReadOnlyEnabled')?.checked;
    const effects = [];
    if (maint) effects.push('سيتم حجب لوحات الدارسين والخدام والإدارة برسالة الصيانة مع استمرار دخول المطور.');
    if (ro) effects.push('سيتم منع عمليات الكتابة في التطبيق وقواعد Firestore لغير المطور مع بقاء القراءة متاحة.');
    if (!maint && !ro) effects.push('الوضع التشغيلي الطبيعي: القراءة والكتابة متاحتان حسب صلاحيات كل مستخدم.');
    box.innerHTML = `<strong>أثر التعديل المتوقع:</strong> ${Helpers.escapeHtml(effects.join(' '))}`;
  },

  async saveRuntimeControls() {
    if (!this._requireDev()) return;
    const reason = (document.getElementById('devRuntimeReason')?.value || '').trim();
    if (!reason) { showToast('⚠️ يرجى كتابة سبب التعديل لتسجيله في سجل التدقيق', 'error'); return; }
    const oldControls = SystemConfig.runtimeControls();
    const nextControls = {
      maintenanceMode: {
        enabled: Boolean(document.getElementById('devMaintEnabled')?.checked),
        message: (document.getElementById('devMaintMessage')?.value || '').trim() || oldControls.maintenanceMode.message,
        updatedAt: new Date().toISOString(),
        updatedBy: State.currentUser?.data?.uid || ''
      },
      readOnlyMode: {
        enabled: Boolean(document.getElementById('devReadOnlyEnabled')?.checked),
        message: (document.getElementById('devReadOnlyMessage')?.value || '').trim() || oldControls.readOnlyMode.message,
        updatedAt: new Date().toISOString(),
        updatedBy: State.currentUser?.data?.uid || ''
      },
      featureFlags: {
        enableReportsExport: Boolean(document.getElementById('flagReportsExport')?.checked),
        enableExcelImport: Boolean(document.getElementById('flagExcelImport')?.checked),
        enableBackupDelegation: Boolean(document.getElementById('flagBackupDelegation')?.checked),
        enableStudentSelfView: Boolean(document.getElementById('flagStudentSelfView')?.checked)
      }
    };
    try {
      await DB.setSettingsConfirmed({ runtimeControls: nextControls });
      AppData.settings = { ...(AppData.settings || {}), runtimeControls: nextControls };
      const auditResult = await DB.addSensitiveAuditLog({
        operationType: 'update_runtime_controls',
        scope: 'settings/main.runtimeControls',
        reason,
        oldValue: JSON.stringify(oldControls),
        newValue: JSON.stringify(nextControls),
        result: 'success'
      });
      if (!auditResult?.ok) {
        showToast(`⚠️ تم حفظ الإعدادات لكن تعذّر كتابة سجل التدقيق: ${auditResult?.error || ''}`, 'error');
      } else {
        showToast('✅ تم حفظ أوضاع التشغيل وتسجيلها في سجل التدقيق', 'success');
      }
      renderApp();
    } catch (e) {
      showToast(`❌ تعذّر حفظ أوضاع التشغيل: ${e.message}`, 'error');
    }
  },

  _getDiagnosticsDataSource() {
    return {
      students: AppData.students || [],
      graduates: AppData.graduates || [],
      servants: AppData.servants || [],
      priests: AppData.priests || [],
      admins: AppData.admins || [],
      users: AppData.users || [],
      attendance: AppData.attendance || [],
      servantsAttendance: AppData.servantsAttendance || [],
      evaluations: AppData.evaluations || [],
      exams: AppData.exams || [],
      visitationNotes: AppData.visitationNotes || [],
      settings: AppData.settings || {},
      logs: AppData.logs || [],
      sensitiveAuditLogs: AppData.sensitiveAuditLogs || [],
      authorizationAssignments: AppData.authorizationAssignments || [],
      backupDelegations: AppData.backupDelegations || [],
      books: AppData.books || [],
      subjects: AppData.subjects || [],
      batches: AppData.batches || [],
      terms: AppData.terms || [],
      activeSessions: AppData.activeSessions || []
    };
  },

  _renderDatabase() {
    const ds = this._getDiagnosticsDataSource();
    const inv = typeof DeveloperDiagnosticsService !== 'undefined'
      ? DeveloperDiagnosticsService.buildCollectionInventory({ dataSource: ds })
      : { totalCollections: 0, uncoveredInBackup: [], collections: [] };
    const migrations = typeof DeveloperMigrationsService !== 'undefined'
      ? DeveloperMigrationsService.listMigrations()
      : [];
    const preview = State.lastMigrationPreview;

    return `
      <div class="card mb-2">
        <div class="card-title">🗄️ جرد مجموعات Firestore (${inv.totalCollections})</div>
        <div class="gold-line"></div>
        ${inv.uncoveredInBackup.length ? `<div class="warn-msg mb-2">⚠️ مجموعات غير مدرجة في BACKUP_COLLECTIONS: <code>${Helpers.escapeHtml(inv.uncoveredInBackup.join('، '))}</code></div>` : '<div class="success-msg mb-2">✅ جميع المجموعات المعرّفة مغطاة في تعريف النسخ الاحتياطي.</div>'}
        <div class="table-wrap">
          <table>
            <thead><tr><th>المجموعة</th><th>العدد بالجلسة</th><th>المؤرشف</th><th>الحقول المستنتجة</th><th>النسخ الاحتياطي</th></tr></thead>
            <tbody>
              ${inv.collections.map(c => `
                <tr>
                  <td><code>${Helpers.escapeHtml(c.name)}</code></td>
                  <td>${c.loadedInSession ? c.count : '<span class="text-muted">غير محمّل بالجلسة</span>'}</td>
                  <td>${c.loadedInSession ? c.archivedCount : '—'}</td>
                  <td><small>${Helpers.escapeHtml(c.fields.map(f => `${f.field}(${f.types.join('|')})`).join('، ') || '—')}</small></td>
                  <td>${c.coveredInBackup ? '<span class="badge badge-success">مغطاة</span>' : '<span class="badge badge-warning">غير مدرجة</span>'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">🔄 مدير ترحيل قاعدة البيانات (Migration Manager — Dry-run أولاً)</div>
        <div class="gold-line"></div>
        <div class="info-msg mb-2">كل ترحيل يبدأ بمعاينة <code>dry-run</code>، ولا يُنفّذ على قاعدة البيانات إلا محلياً على دفعات مع نسخة احتياطية مسبقة وخطة Rollback.</div>
        <div class="form-row">
          <div class="form-group">
            <label>اختر الترحيل الموثق</label>
            <select id="devMigrationSelect">
              ${migrations.map(m => `<option value="${Helpers.escapeHtml(m.migrationId)}">${Helpers.escapeHtml(m.migrationId)} — ${Helpers.escapeHtml(m.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="display:flex;align-items:flex-end;">
            <button class="btn btn-primary" onclick="DeveloperPanel.runMigrationDryRun()">🔍 معاينة Dry-Run</button>
          </div>
        </div>
        ${preview && preview.ok ? `
          <div class="info-msg mt-2">
            <strong>معاينة ${Helpers.escapeHtml(preview.migrationId)}</strong> (${Helpers.escapeHtml(preview.fromVersion)} → ${Helpers.escapeHtml(preview.toVersion)})<br>
            <span>السجلات المتأثرة: <strong>${preview.totalAffected}</strong> في ${preview.totalBatches} دفعة (حجم الدفعة: ${preview.batchSize})</span><br>
            <span>خطة التراجع (Rollback): ${Helpers.escapeHtml(preview.rollbackPlan)}</span>
          </div>
          ${preview.sampleChanges.length ? `
            <div class="table-wrap mt-1">
              <table>
                <thead><tr><th>المجموعة</th><th>المعرّف</th><th>قبل</th><th>بعد</th></tr></thead>
                <tbody>
                  ${preview.sampleChanges.map(ch => `
                    <tr>
                      <td><code>${Helpers.escapeHtml(ch.collection)}</code></td>
                      <td><code>${Helpers.escapeHtml(ch.id)}</code></td>
                      <td><small><code>${Helpers.escapeHtml(JSON.stringify(ch.before))}</code></small></td>
                      <td><small><code>${Helpers.escapeHtml(JSON.stringify(ch.after))}</code></small></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : '<div class="success-msg mt-1">✅ جميع المستندات المحمّلة متوافقة بالفعل مع هذا الترحيل.</div>'}
          <pre style="direction:ltr;text-align:left;background:#111;color:#eee;padding:10px;border-radius:8px;margin-top:10px;overflow:auto;">${Helpers.escapeHtml(preview.cliCommand)}</pre>
        ` : ''}
      </div>
    `;
  },

  runMigrationDryRun() {
    if (!this._requireDev() || typeof DeveloperMigrationsService === 'undefined') return;
    const id = document.getElementById('devMigrationSelect')?.value || 'MIG-2026-001';
    State.lastMigrationPreview = DeveloperMigrationsService.previewMigrationDryRun(id, this._getDiagnosticsDataSource());
    showToast(`🔍 تم إعداد معاينة ${id} (Dry-Run)`, 'success');
    renderApp();
  },

  _renderMaintenance() {
    const scan = State.lastDiagnosticsScan;
    const plan = State.lastRepairPlan;
    return `
      <div class="card mb-2">
        <div class="card-title">🩺 التشخيص الذكي ومستشار الإصلاح (Diagnostic & Repair Advisor)</div>
        <div class="gold-line"></div>
        <div class="warn-msg mb-2">لا يتم أي تعديل تلقائي أو حذف أو دمج تلقائي: يمر كل إصلاح بالفحص دون كتابة، المعاينة قبل/بعد، ثم موافقة المطور الصريحة والتنفيذ المحلي الموثوق.</div>
        <button class="btn btn-primary" onclick="DeveloperPanel.runDiagnosticsScan()">🔬 تشغيل فحص السلامة الآن (بدون كتابة)</button>
        ${scan ? `
          <div class="stats-grid mt-2">
            <div class="stat-card"><div class="num">${scan.findingsCount}</div><div class="lbl">إجمالي المشكلات</div></div>
            <div class="stat-card"><div class="num">${scan.severitySummary.critical + scan.severitySummary.high}</div><div class="lbl">حرجة / عالية</div></div>
            <div class="stat-card"><div class="num">${scan.severitySummary.medium}</div><div class="lbl">متوسطة</div></div>
            <div class="stat-card"><div class="num">${scan.severitySummary.low}</div><div class="lbl">منخفضة</div></div>
          </div>
          ${scan.findings.length ? `
            <div class="mt-2">
              ${scan.findings.map(f => `
                <div class="card mb-1" style="border-right:4px solid ${f.severity === 'high' || f.severity === 'critical' ? 'var(--danger)' : 'var(--warning)'}">
                  <div class="flex" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                      <input type="checkbox" class="diag-finding-check" value="${Helpers.escapeHtml(f.id)}">
                      <strong>${Helpers.escapeHtml(f.id)} — ${Helpers.escapeHtml(f.description)}</strong>
                    </label>
                    <span class="badge ${f.severity === 'high' || f.severity === 'critical' ? 'badge-danger' : 'badge-warning'}">${Helpers.escapeHtml(f.severity)} • ${f.affectedCount} سجل</span>
                  </div>
                  <div class="mt-1"><small><strong>المجموعة:</strong> <code>${Helpers.escapeHtml(f.collection)}</code> • <strong>السبب المحتمل:</strong> ${Helpers.escapeHtml(f.probableCause)} • <strong>الأثر:</strong> ${Helpers.escapeHtml(f.impact)}</small></div>
                  <div class="mt-1"><small><strong>خطة الإصلاح المقترحة:</strong> ${Helpers.escapeHtml(f.suggestedRepair)}</small></div>
                  <div class="mt-1"><small><strong>قبل:</strong> <code>${Helpers.escapeHtml(JSON.stringify(f.beforeSample))}</code> → <strong>بعد:</strong> <code>${Helpers.escapeHtml(JSON.stringify(f.afterSample))}</code></small></div>
                </div>
              `).join('')}
              <button class="btn btn-warning mt-1" onclick="DeveloperPanel.prepareRepairPlan()">📋 إعداد خطة إصلاح بالمعاينة (تتطلب موافقة صريحة)</button>
            </div>
          ` : '<div class="success-msg mt-2">✅ لم تُكتشف مشكلات سلامة في البيانات المحمّلة بالجلسة.</div>'}
        ` : ''}
      </div>
      ${plan && plan.findingIds?.length ? `
        <div class="card">
          <div class="card-title">📝 خطة الإصلاح المقترحة (${Helpers.escapeHtml(plan.planId)})</div>
          <div class="gold-line"></div>
          <div class="info-msg mb-2">
            <strong>الحالة:</strong> بانتظار موافقة المطور الصريحة •
            <strong>السجلات المستهدفة:</strong> ${plan.totalAffectedRecords} •
            <strong>نسخة احتياطية مطلوبة:</strong> ${plan.requiresBackup ? 'نعم' : 'اختيارية'}
          </div>
          <pre style="direction:ltr;text-align:left;background:#111;color:#eee;padding:10px;border-radius:8px;overflow:auto;">${Helpers.escapeHtml(plan.cliCommand)}</pre>
        </div>
      ` : ''}
    `;
  },

  runDiagnosticsScan() {
    if (!this._requireDev() || typeof DeveloperDiagnosticsService === 'undefined') return;
    State.lastDiagnosticsScan = DeveloperDiagnosticsService.runDiagnosticsScan({
      dataSource: this._getDiagnosticsDataSource(),
      settings: AppData.settings || {}
    });
    State.lastRepairPlan = null;
    showToast(`🔬 اكتمل الفحص: ${State.lastDiagnosticsScan.findingsCount} ملاحظة`, 'success');
    renderApp();
  },

  prepareRepairPlan() {
    if (!this._requireDev() || typeof DeveloperDiagnosticsService === 'undefined') return;
    const checks = [...document.querySelectorAll('.diag-finding-check:checked')].map(el => el.value);
    if (!checks.length) { showToast('⚠️ اختر مشكلة واحدة على الأقل لإعداد خطة الإصلاح', 'error'); return; }
    State.lastRepairPlan = DeveloperDiagnosticsService.buildRepairPlan(
      State.lastDiagnosticsScan,
      checks,
      State.currentUser?.data?.uid || ''
    );
    showToast('📋 تم إعداد خطة الإصلاح بالمعاينة (دون تنفيذ)', 'success');
    renderApp();
  },

  _renderAccounts() {
    const profileAudit = typeof DeveloperSecurityService !== 'undefined'
      ? DeveloperSecurityService.auditLoadedProfiles()
      : { counts: { priests: 0, admins: 0, servants: 0, students: 0 }, issues: [] };
    const auditCmd = `FIREBASE_PROJECT_ID=${Helpers.firebaseProjectId()} FIREBASE_PROJECT_CONFIRM=${Helpers.firebaseProjectId()} npm run dev:audit-auth`;
    const loadedReport = State.lastAuthAuditReport;
    return `
      ${this._renderPriests()}
      <div class="card mt-2">
        <div class="card-title">🔍 جرد ومطابقة الحسابات (Auth ↔ Firestore) — وضع القراءة فقط</div>
        <div class="gold-line"></div>
        <div class="info-msg mb-2">
          لا يمكن لمتصفح العميل سرد جميع حسابات Firebase Authentication على خطة Spark؛ لذا يتم الجرد الكامل محلياً بأداة Admin SDK موثوقة دون أي تعديل أو حذف تلقائي، مع حماية المطور الأساسي (<code>${Helpers.escapeHtml(typeof PRIMARY_DEVELOPER_UID !== 'undefined' ? PRIMARY_DEVELOPER_UID : 'DAmrJtgAWnfFhDTMjonkm939Z0S2')}</code>).
        </div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${profileAudit.counts.priests}</div><div class="lbl">ملفات الآباء</div></div>
          <div class="stat-card"><div class="num">${profileAudit.counts.admins}</div><div class="lbl">ملفات الإدارة</div></div>
          <div class="stat-card"><div class="num">${profileAudit.counts.servants}</div><div class="lbl">ملفات الخدام</div></div>
          <div class="stat-card"><div class="num">${profileAudit.counts.students}</div><div class="lbl">ملفات الدارسين</div></div>
          <div class="stat-card"><div class="num">${profileAudit.issues.length}</div><div class="lbl">مشكلات مكتشفة محلياً</div></div>
        </div>
        ${profileAudit.issues.length ? `
          <div class="table-wrap mt-2">
            <table>
              <thead><tr><th>الخطورة</th><th>المجموعة</th><th>المعرّف</th><th>الوصف</th></tr></thead>
              <tbody>
                ${profileAudit.issues.map(i => `
                  <tr>
                    <td><span class="badge ${i.severity === 'high' ? 'badge-danger' : 'badge-warning'}">${Helpers.escapeHtml(i.severity)}</span></td>
                    <td><code>${Helpers.escapeHtml(i.collection)}</code></td>
                    <td><code>${Helpers.escapeHtml(i.id)}</code></td>
                    <td>${Helpers.escapeHtml(i.message)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="success-msg mt-2">✅ لا توجد تعارضات ظاهرة في ملفات الأدوار المحمّلة بالجلسة.</div>'}
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap;align-items:center;">
          <button class="btn btn-outline" onclick="copyToClipboard('${Helpers.escapeHtml(auditCmd)}')">📋 نسخ أمر جرد Auth المحلي</button>
          <label class="btn btn-info" style="cursor:pointer;margin:0">
            📂 استعراض ملف تقرير الجرد (JSON)
            <input type="file" accept=".json" style="display:none" onchange="DeveloperPanel.loadAuthAuditReportFile(this.files[0])">
          </label>
        </div>
        <pre style="direction:ltr;text-align:left;background:#111;color:#eee;padding:10px;border-radius:8px;margin-top:10px;overflow:auto;">${Helpers.escapeHtml(auditCmd)}</pre>
        ${loadedReport ? `
          <div class="info-msg mt-2">
            <strong>آخر تقرير جرد محمّل:</strong> Auth: ${loadedReport.totals?.authUsers || 0} • users: ${loadedReport.totals?.usersDocs || 0} • سليمة: ${loadedReport.totals?.healthyAccounts || 0} • مشكلات: ${loadedReport.totals?.findings || 0} • حماية المطور: ${loadedReport.primaryDeveloperProtected ? '✅ مكتملة' : '❌ تحتاج مراجعة'}
          </div>
        ` : ''}
      </div>
    `;
  },

  async loadAuthAuditReportFile(file) {
    if (!file || !this._requireDev()) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !parsed.totals || !Array.isArray(parsed.findings)) {
        showToast('⚠️ ملف التقرير غير مطابق لصيغة audit-auth-firestore', 'error');
        return;
      }
      State.lastAuthAuditReport = parsed;
      showToast(`✅ تم تحميل التقرير (${parsed.totals.findings} مشكلة مكتشفة)`, 'success');
      renderApp();
    } catch (e) {
      showToast(`❌ تعذّر قراءة ملف التقرير: ${e.message}`, 'error');
    }
  },

  _renderSecurity() {
    const roles = typeof DeveloperSecurityService !== 'undefined' ? DeveloperSecurityService.getRoleMatrixRows() : [];
    const sessionAudit = typeof DeveloperSecurityService !== 'undefined'
      ? DeveloperSecurityService.auditSessionsAndAuthorizations({
        activeSessions: AppData.activeSessions || [],
        assignments: AppData.authorizationAssignments || [],
        backupDelegations: AppData.backupDelegations || [],
        sensitiveAuditLogs: AppData.sensitiveAuditLogs || [],
        logs: AppData.logs || []
      })
      : { summary: {}, staleSessions: [], duplicateSessionUids: [], expiredActiveAssignments: [], expiredActiveBackupDelegations: [], securityIncidents: [], proposedFixes: [] };
    const resources = [
      ...((typeof ACCESS_RESOURCES !== 'undefined' ? ACCESS_RESOURCES : [])),
      { value: 'backup', label: 'النسخ الاحتياطي والاستعادة' }
    ];
    const actions = typeof ACCESS_ACTIONS !== 'undefined' ? ACCESS_ACTIONS : [];
    return `
      ${this._renderDelegations()}
      <div class="card mt-2">
        <div class="card-title">🧪 محاكي الصلاحيات (Permission Simulator)</div>
        <div class="gold-line"></div>
        <div class="warn-msg mb-2">${Helpers.escapeHtml(typeof DeveloperSecurityService !== 'undefined' ? DeveloperSecurityService.DISCLAIMER : '')}</div>
        <div class="form-row">
          <div class="form-group">
            <label>الدور</label>
            <select id="simRole">
              <option value="developer">developer (مطور النظام)</option>
              <option value="priest">priest (الأب الكاهن)</option>
              <option value="service_manager">service_manager (أمين خدمة إعداد خدام)</option>
              <option value="assistant_service_manager">assistant_service_manager (أمين مساعد خدمة إعداد خدام)</option>
              <option value="class_supervisor">class_supervisor (مسؤول دفعة)</option>
              <option value="attendance_supervisor">attendance_supervisor (مسؤول حضور)</option>
              <option value="subject_teacher">subject_teacher (مسؤول مادة)</option>
              <option value="servant">servant (خادم إعداد خدام)</option>
              <option value="student">student (دارس)</option>
            </select>
          </div>
          <div class="form-group">
            <label>المورد</label>
            <select id="simResource">
              ${resources.map(r => `<option value="${Helpers.escapeHtml(r.value)}">${Helpers.escapeHtml(r.label)} (${Helpers.escapeHtml(r.value)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>الإجراء</label>
            <select id="simAction">
              ${actions.map(a => `<option value="${Helpers.escapeHtml(a.value)}">${Helpers.escapeHtml(a.label)} (${Helpers.escapeHtml(a.value)})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>UID (اختياري لمطابقة التكليفات)</label><input id="simUid" placeholder="اختياري"></div>
          <div class="form-group"><label>نطاق الدفعة (اختياري)</label><input id="simClassGroup" placeholder="مثال: السنة الأولى - A"></div>
          <div class="form-group"><label>نطاق المادة (اختياري)</label><input id="simSubject" placeholder="مثال: bible"></div>
        </div>
        <button class="btn btn-primary" onclick="DeveloperPanel.runPermissionSimulation()">▶️ تشغيل المحاكاة</button>
        <div id="simResultBox" class="mt-2"></div>
      </div>

      <div class="card mt-2">
        <div class="card-title">🕵️ تدقيق الجلسات والتفويضات والمحاولات المرفوضة</div>
        <div class="gold-line"></div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${sessionAudit.summary.totalSessions || 0}</div><div class="lbl">إجمالي الجلسات</div></div>
          <div class="stat-card"><div class="num">${sessionAudit.summary.staleSessionsCount || 0}</div><div class="lbl">جلسات قديمة/ناقصة</div></div>
          <div class="stat-card"><div class="num">${sessionAudit.summary.expiredActiveAssignmentsCount || 0}</div><div class="lbl">تكليفات منتهية بحالة active</div></div>
          <div class="stat-card"><div class="num">${sessionAudit.summary.expiredActiveBackupDelegationsCount || 0}</div><div class="lbl">تفويضات نسخ منتهية</div></div>
          <div class="stat-card"><div class="num">${sessionAudit.summary.securityIncidentsCount || 0}</div><div class="lbl">محاولات مرفوضة/أخطاء</div></div>
        </div>
        ${(sessionAudit.proposedFixes || []).length ? `
          <div class="mt-2">
            <strong>إصلاحات مقترحة (للمعاينة فقط — دون تنفيذ تلقائي):</strong>
            ${sessionAudit.proposedFixes.map(f => `
              <div class="info-msg mt-1">
                <strong>${Helpers.escapeHtml(f.issue)}</strong><br>
                <span>الأثر: ${Helpers.escapeHtml(f.impact)}</span><br>
                <span>خطة Dry-run: ${Helpers.escapeHtml(f.dryRun)}</span>
              </div>
            `).join('')}
          </div>
        ` : '<div class="success-msg mt-2">✅ لا توجد جلسات قديمة أو تفويضات منتهية عالقة.</div>'}
      </div>

      <div class="card mt-2">
        <div class="card-title">📊 مصفوفة الصلاحيات حسب الأدوار (${roles.length})</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الدور</th><th>العدد</th><th>الصلاحيات المسموحة افتراضياً</th></tr></thead>
            <tbody>
              ${roles.map(r => `
                <tr>
                  <td><code>${Helpers.escapeHtml(r.role)}</code></td>
                  <td>${r.count}</td>
                  <td>${Helpers.escapeHtml(r.actions.join('، '))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  runPermissionSimulation() {
    if (!this._requireDev() || typeof DeveloperSecurityService === 'undefined') return;
    const role = document.getElementById('simRole')?.value || 'servant';
    const resource = document.getElementById('simResource')?.value || 'students';
    const action = document.getElementById('simAction')?.value || 'view';
    const uid = (document.getElementById('simUid')?.value || '').trim();
    const classGroup = (document.getElementById('simClassGroup')?.value || '').trim();
    const subject = (document.getElementById('simSubject')?.value || '').trim();

    const res = DeveloperSecurityService.simulatePermission({
      role,
      uid,
      resource,
      action,
      scope: { classGroup, subject },
      assignments: AppData.authorizationAssignments || [],
      finalApprovalDelegations: AppData.finalApprovalDelegations || [],
      backupDelegations: AppData.backupDelegations || []
    });
    const box = document.getElementById('simResultBox');
    if (box) {
      box.innerHTML = `
        <div class="${res.allowed ? 'success-msg' : 'warn-msg'}">
          <strong>النتيجة: ${res.allowed ? '✅ مسموح (ALLOW)' : '⛔ ممنوع (DENY)'}</strong><br>
          <span>القاعدة المطابقة: <code>${Helpers.escapeHtml(res.matchedBy)}</code></span><br>
          <span>التفسير: ${Helpers.escapeHtml(res.reason)}</span>
        </div>
      `;
    }
  },

  _renderBackupRestore() {
    return `${this._renderBackup()}<div class="mt-2">${this._renderRestore()}</div>`;
  },

  _renderDestructive() {
    return `${this._renderDeleteStudents()}<div class="mt-2">${this._renderDeleteServants()}</div><div class="mt-2">${this._renderResetSystem()}</div>`;
  },

  _renderPriests() {
    const priests = [
      ...(AppData.priests || []),
      ...(AppData.admins || []).filter(a => a.role === 'priest' && !(AppData.priests || []).some(p => p.uid === a.uid))
    ];
    return `
      <div class="card">
        <div class="flex-between mb-2">
          <div class="card-title">⛪ إدارة حسابات الآباء الكهنة (${priests.length})</div>
          <button class="btn btn-gold btn-sm" onclick="DeveloperPanel.openCreatePriestModal()">+ إضافة أب كاهن</button>
        </div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              ${priests.length ? priests.map(p => `
                <tr>
                  <td><strong>${Helpers.escapeHtml(p.name || '—')}</strong></td>
                  <td>${Helpers.escapeHtml(p.email || '—')}</td>
                  <td>${Helpers.escapeHtml(p.phone || '—')}</td>
                  <td><span class="badge ${p.active !== false && p.accountStatus !== 'archived' ? 'badge-success' : 'badge-danger'}">${p.active !== false && p.accountStatus !== 'archived' ? 'فعال' : 'معطل/مؤرشف'}</span></td>
                  <td>
                    ${p.active !== false && p.accountStatus !== 'archived'
                      ? `<button class="btn btn-outline btn-sm" onclick="DeveloperPanel.togglePriestStatus('${Helpers.escapeHtml(p.id || p.uid)}', true)">تعطيل/أرشفة</button>`
                      : `<button class="btn btn-success btn-sm" onclick="DeveloperPanel.togglePriestStatus('${Helpers.escapeHtml(p.id || p.uid)}', false)">إعادة تفعيل</button>`}
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="5"><div class="empty-state">لا توجد حسابات آباء كهنة مسجلة</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openCreatePriestModal() {
    if (!this._requireDev()) return;
    showModal(`
      <h3>⛪ إضافة حساب أب كاهن جديد</h3>
      <div class="info-msg">يُنشئ هذا النموذج حساب Firebase Authentication ويربطه بـ <code>users/{uid}</code> و<code>priest/{uid}</code> و<code>authorizations/{uid}</code> بشكل آمن.</div>
      <div class="form-group"><label>الاسم الكامل *</label><input type="text" id="devPriestName" placeholder="أبونا ..."></div>
      <div class="form-group"><label>البريد الإلكتروني *</label><input type="email" id="devPriestEmail" placeholder="priest@example.com"></div>
      <div class="form-group"><label>رقم الهاتف</label><input type="tel" id="devPriestPhone" placeholder="01xxxxxxxxx"></div>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-gold" onclick="DeveloperPanel.createPriestAccount()">💾 إنشاء الحساب</button>
      </div>
    `);
  },

  async createPriestAccount() {
    if (!this._requireDev()) return;
    const name = (document.getElementById('devPriestName')?.value || '').trim();
    const email = (document.getElementById('devPriestEmail')?.value || '').trim().toLowerCase();
    const phone = (document.getElementById('devPriestPhone')?.value || '').trim();
    if (!name || !email.includes('@')) {
      showToast('⚠️ أدخل الاسم والبريد الإلكتروني الصحيح', 'error');
      return;
    }
    try {
      showLoading('جارٍ إنشاء حساب الأب الكاهن...');
      const code = await DB.generateServantCode();
      const created = await AccountProvisioning.createAccount({
        accountType: 'leadership',
        leadershipRole: 'priest',
        name,
        email,
        profileId: code,
        profile: { code, phone, mfaRequired: false }
      });
      await DB.addSensitiveAuditLog({
        operationType: 'create_priest_account',
        scope: created.uid,
        result: 'success'
      });
      await AppData.loadAll();
      closeModal();
      showCreatedAccountNotice('تم إنشاء حساب الأب الكاهن', email, code);
      renderApp();
    } catch (e) {
      showToast('❌ ' + Helpers.firestoreWriteError(e, { role: State.currentUser?.role, fallback: Helpers.safeErrorMessage(e, 'فشل إنشاء الحساب') }), 'error');
    } finally {
      hideLoading();
    }
  },

  async togglePriestStatus(docId, archive) {
    if (!this._requireDev()) return;
    try {
      showLoading('جارٍ تحديث حالة الحساب...');
      if (archive) {
        await DB.archiveManagedAccount({ collectionName: COLLECTIONS.PRIESTS, docId });
      } else {
        await DB.restoreManagedAccount({ collectionName: COLLECTIONS.PRIESTS, docId });
      }
      await DB.addSensitiveAuditLog({
        operationType: archive ? 'archive_priest' : 'restore_priest',
        scope: docId,
        result: 'success'
      });
      await AppData.loadAll();
      showToast(archive ? '✅ تم تعطيل/أرشفة الحساب' : '✅ تم إعادة تفعيل الحساب');
      renderApp();
    } catch (e) {
      showToast('❌ ' + Helpers.firestoreWriteError(e, { role: State.currentUser?.role, fallback: Helpers.safeErrorMessage(e, 'فشل التحديث') }), 'error');
    } finally {
      hideLoading();
    }
  },

  _renderDelegations() {
    const delegations = AppData.backupDelegations || [];
    const staffCandidates = [
      ...(AppData.priests || []).map(p => ({ uid: p.uid || p.id, name: p.name, role: 'priest' })),
      ...(AppData.admins || []).map(a => ({ uid: a.uid || a.id, name: a.name, role: a.role || 'service_manager' }))
    ].filter(c => c.uid);
    const today = new Date().toISOString().slice(0, 10);
    const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

    return `
      <div class="card mb-2">
        <div class="card-title">🔐 منح تفويض نسخ احتياطي / استعادة</div>
        <div class="gold-line"></div>
        <div class="info-msg">صلاحية إنشاء النسخ لا تعني صلاحية استعادتها، وصلاحية الاستعادة لا تعني حذف بيانات النظام.</div>
        <div class="form-grid">
          <div class="form-group"><label>المستخدم المستفيد</label>
            <select id="bdelTarget">${staffCandidates.map(c => `<option value="${Helpers.escapeHtml(c.uid)}" data-name="${Helpers.escapeHtml(c.name || '')}" data-role="${Helpers.escapeHtml(c.role)}">${Helpers.escapeHtml(c.name || c.uid)} (${Helpers.escapeHtml(c.role)})</option>`).join('')}</select>
          </div>
          <div class="form-group"><label>النطاق</label>
            <select id="bdelScope"><option value="all">النظام بالكامل</option><option value="studentsOnly">بيانات الدارسين فقط</option><option value="batch">دفعة محددة</option></select>
          </div>
          <div class="form-group"><label>من تاريخ</label><input type="date" id="bdelFrom" value="${today}"></div>
          <div class="form-group"><label>إلى تاريخ</label><input type="date" id="bdelUntil" value="${nextMonth}"></div>
        </div>
        <div class="flex gap-1" style="flex-wrap:wrap;margin:10px 0;">
          <label><input type="checkbox" id="bdelCreateFull" checked> إنشاء نسخة كاملة</label>
          <label><input type="checkbox" id="bdelCreatePartial" checked> إنشاء نسخة جزئية</label>
          <label><input type="checkbox" id="bdelDownload" checked> تنزيل النسخة</label>
          <label><input type="checkbox" id="bdelRestoreFull"> استعادة نسخة كاملة</label>
          <label><input type="checkbox" id="bdelRestorePartial" checked> استعادة جزئية</label>
          <label><input type="checkbox" id="bdelRestoreStudents" checked> استعادة/استكمال بيانات الدارسين</label>
        </div>
        <button class="btn btn-gold" onclick="DeveloperPanel.saveDelegation()">💾 حفظ ومنح التفويض</button>
      </div>
      <div class="card">
        <div class="card-title">📋 التفويضات المسجلة (${delegations.length})</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المستفيد</th><th>الدور</th><th>النطاق</th><th>الصلاحيات</th><th>الفترة</th><th>الحالة</th><th>إجراء</th></tr></thead>
            <tbody>
              ${delegations.length ? delegations.map(d => {
                const flags = [
                  d.canCreateFull && 'نسخة كاملة',
                  d.canCreatePartial && 'نسخة جزئية',
                  d.canDownload && 'تنزيل',
                  d.canRestoreFull && 'استعادة كاملة',
                  d.canRestorePartial && 'استعادة جزئية',
                  d.canRestoreStudentsOnly && 'استكمال الدارسين'
                ].filter(Boolean).join(' • ');
                return `<tr>
                  <td>${Helpers.escapeHtml(d.targetName || d.uid)}</td>
                  <td>${Helpers.escapeHtml(d.targetRole || '—')}</td>
                  <td>${Helpers.escapeHtml(d.scope || 'all')}</td>
                  <td><small>${Helpers.escapeHtml(flags || '—')}</small></td>
                  <td><small>${Helpers.escapeHtml(d.validFrom || '—')} ← ${Helpers.escapeHtml(d.validUntil || '—')}</small></td>
                  <td><span class="badge ${d.status === 'active' ? 'badge-success' : 'badge-danger'}">${d.status === 'active' ? 'فعال' : (d.status === 'suspended' ? 'موقوف' : 'منتهٍ')}</span></td>
                  <td>
                    ${d.status === 'active'
                      ? `<button class="btn btn-outline btn-sm" onclick="DeveloperPanel.setDelegationStatus('${Helpers.escapeHtml(d.id)}','suspended')">إيقاف</button>`
                      : `<button class="btn btn-success btn-sm" onclick="DeveloperPanel.setDelegationStatus('${Helpers.escapeHtml(d.id)}','active')">تفعيل</button>`}
                  </td>
                </tr>`;
              }).join('') : '<tr><td colspan="7"><div class="empty-state">لا توجد تفويضات مسجلة</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  async saveDelegation() {
    if (!this._requireDev()) return;
    const sel = document.getElementById('bdelTarget');
    const uid = sel?.value;
    if (!uid) return showToast('اختر المستخدم المستفيد', 'error');
    const opt = sel.selectedOptions[0];
    const validFrom = document.getElementById('bdelFrom')?.value || '';
    const validUntil = document.getElementById('bdelUntil')?.value || '';
    if (!validFrom || !validUntil || validFrom > validUntil) {
      return showToast('تحقق من تواريخ التفويض', 'error');
    }
    const payload = {
      uid,
      targetName: opt?.dataset?.name || uid,
      targetRole: opt?.dataset?.role || '',
      scope: document.getElementById('bdelScope')?.value || 'all',
      validFrom,
      validUntil,
      status: 'active',
      canCreateFull: !!document.getElementById('bdelCreateFull')?.checked,
      canCreatePartial: !!document.getElementById('bdelCreatePartial')?.checked,
      canDownload: !!document.getElementById('bdelDownload')?.checked,
      canRestoreFull: !!document.getElementById('bdelRestoreFull')?.checked,
      canRestorePartial: !!document.getElementById('bdelRestorePartial')?.checked,
      canRestoreStudentsOnly: !!document.getElementById('bdelRestoreStudents')?.checked,
      grantedByUid: State.currentUser?.data?.uid || ''
    };
    try {
      showLoading('جارٍ حفظ التفويض...');
      await DB.saveBackupDelegation(payload);
      await DB.addSensitiveAuditLog({
        operationType: 'grant_backup_delegation',
        scope: `${payload.targetName} (${payload.scope})`,
        result: 'success'
      });
      await AppData.loadAll();
      showToast('✅ تم منح تفويض النسخ الاحتياطي والاستعادة');
      renderApp();
    } catch (e) {
      showToast('❌ ' + Helpers.safeErrorMessage(e, 'تعذر حفظ التفويض'), 'error');
    } finally {
      hideLoading();
    }
  },

  async setDelegationStatus(id, status) {
    if (!this._requireDev()) return;
    try {
      showLoading('جارٍ تحديث التفويض...');
      await DB.saveBackupDelegation({ id, status });
      await DB.addSensitiveAuditLog({
        operationType: status === 'active' ? 'activate_backup_delegation' : 'suspend_backup_delegation',
        scope: id,
        result: 'success'
      });
      await AppData.loadAll();
      showToast('✅ تم تحديث حالة التفويض');
      renderApp();
    } catch (e) {
      showToast('❌ ' + Helpers.safeErrorMessage(e, 'تعذر التحديث'), 'error');
    } finally {
      hideLoading();
    }
  },

  _renderBackup() {
    return `
      <div class="card mb-2">
        <div class="card-title">💾 النسخ الاحتياطي الكامل والجزئي</div>
        <div class="gold-line"></div>
        <div class="flex gap-1 mb-2" style="flex-wrap:wrap;">
          <button class="btn btn-success" onclick="BackupRestore.exportFullBackup()">💾 إنشاء وتنزيل نسخة احتياطية كاملة</button>
        </div>
        <hr>
        <h4>📦 إنشاء نسخة احتياطية جزئية</h4>
        <div class="form-grid">
          <div class="form-group"><label>السنة التدريبية</label>
            <select id="devPartYear"><option value="all">الكل</option>${Helpers.getTrainingYears().map(y => `<option value="${Helpers.escapeHtml(y)}">${Helpers.escapeHtml(y)}</option>`).join('')}</select>
          </div>
          <div class="form-group"><label>الدفعة</label>
            <select id="devPartBatch"><option value="all">الكل</option>${Helpers.getBatchYears().map(y => `<option value="${y}">${y}</option>`).join('')}</select>
          </div>
        </div>
        <div class="flex gap-1" style="flex-wrap:wrap;margin:10px 0;">
          <label><input type="checkbox" class="dev-part-type" value="students" checked> بيانات الدارسين</label>
          <label><input type="checkbox" class="dev-part-type" value="attendance" checked> الحضور والغياب</label>
          <label><input type="checkbox" class="dev-part-type" value="evaluations" checked> أعمال السنة</label>
          <label><input type="checkbox" class="dev-part-type" value="visitation_notes" checked> النوتة الروحية</label>
          <label><input type="checkbox" class="dev-part-type" value="exams" checked> الامتحانات والدرجات</label>
          <label><input type="checkbox" class="dev-part-type" value="servants"> بيانات الخدام</label>
        </div>
        <button class="btn btn-primary" onclick="DeveloperPanel.runPartialBackup()">📦 تنزيل النسخة الجزئية</button>
      </div>
    `;
  },

  runPartialBackup() {
    const trainingYear = document.getElementById('devPartYear')?.value || 'all';
    const batchYear = document.getElementById('devPartBatch')?.value || 'all';
    const dataTypes = Array.from(document.querySelectorAll('.dev-part-type:checked')).map(el => el.value);
    return BackupRestore.exportPartialBackup({ trainingYear, batchYear, dataTypes });
  },

  _renderRestore() {
    return `
      <div class="card">
        <div class="card-title">📥 استعادة النسخ الاحتياطية واستكمال بيانات الدارسين</div>
        <div class="gold-line"></div>
        <div class="info-msg">يتحقق النظام من سلامة الملف وإصداره ومشروعه قبل أي كتابة، ويحافظ على النتائج التاريخية المعتمدة.</div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
          <button class="btn btn-primary" onclick="BackupRestore.openRestoreBackupDialog()">📥 استعادة نسخة احتياطية (JSON)</button>
          <button class="btn btn-outline" onclick="BackupRestore.downloadStudentsTemplate(false)">📥 تنزيل نموذج الدارسين Excel</button>
          <button class="btn btn-gold" onclick="BackupRestore.openImportStudentsExcelDialog()">📤 استيراد/استكمال الدارسين من Excel</button>
        </div>
      </div>
    `;
  },

  _renderDeleteStudents() {
    const batch = State.activeTab.dev_del_batch || 'all';
    const matched = (AppData.students || []).filter(s => batch === 'all' || String(s.originalBatchYear || s.batchYear || s.classGroup || '') === String(batch));
    const hasBackup = BackupRestore.hasRecentCompleteBackup();
    const cmd = batch === 'all'
      ? `FIREBASE_PROJECT_ID=${Helpers.firebaseProjectId()} FIREBASE_PROJECT_CONFIRM=${Helpers.firebaseProjectId()} FIREBASE_ACTOR_UID=${State.currentUser?.data?.uid || '<DEV_UID>'} DELETE_SCOPE=all node scripts/delete-students-scope.mjs`
      : `FIREBASE_PROJECT_ID=${Helpers.firebaseProjectId()} FIREBASE_PROJECT_CONFIRM=${Helpers.firebaseProjectId()} FIREBASE_ACTOR_UID=${State.currentUser?.data?.uid || '<DEV_UID>'} DELETE_SCOPE=batch TARGET_BATCH=${batch} node scripts/delete-students-scope.mjs`;
    return `
      <div class="card">
        <div class="card-title">🧹 حذف بيانات الدارسين (وفق النطاق وبعد النسخ الاحتياطي)</div>
        <div class="gold-line"></div>
        <div class="info-msg" style="border-right-color:var(--danger)">لضمان أمان خطة Spark وقواعد Firestore (حظر الحذف النهائي من المتصفح)، يُنفذ الحذف الفعلي عبر الأداة الإدارية الموثوقة بعد أخذ نسخة احتياطية والتحقق منها.</div>
        <div class="form-group" style="max-width:260px;"><label>النطاق المستهدف</label>
          <select onchange="State.activeTab.dev_del_batch=this.value;renderApp()"><option value="all" ${batch === 'all' ? 'selected' : ''}>جميع الدارسين</option>${Helpers.getBatchYears().map(y => `<option value="${y}" ${String(batch) === String(y) ? 'selected' : ''}>دفعة ${y}</option>`).join('')}</select>
        </div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${matched.length}</div><div class="lbl">الدارسون المتأثرون</div></div>
          <div class="stat-card"><div class="num">${hasBackup ? '✅ جاهزة' : '❌ مطلوبة'}</div><div class="lbl">النسخة الاحتياطية</div></div>
        </div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
          <button class="btn btn-success" onclick="BackupRestore.exportFullBackup()">1. إنشاء والتحقق من النسخة الاحتياطية</button>
          <button class="btn btn-outline" ${hasBackup ? '' : 'disabled'} onclick="copyToClipboard('${Helpers.escapeHtml(cmd)}')">2. نسخ أمر الحذف الموثوق</button>
        </div>
        ${hasBackup ? `<pre style="direction:ltr;text-align:left;background:#111;color:#eee;padding:10px;border-radius:8px;margin-top:10px;overflow:auto;">${Helpers.escapeHtml(cmd)}</pre>` : ''}
      </div>
    `;
  },

  _renderDeleteServants() {
    const hasBackup = BackupRestore.hasRecentCompleteBackup();
    const cmd = `FIREBASE_PROJECT_ID=${Helpers.firebaseProjectId()} FIREBASE_PROJECT_CONFIRM=${Helpers.firebaseProjectId()} FIREBASE_ACTOR_UID=${State.currentUser?.data?.uid || '<DEV_UID>'} node scripts/delete-servants-scope.mjs`;
    return `
      <div class="card">
        <div class="card-title">👥 إدارة حذف وأرشفة بيانات الخدام</div>
        <div class="gold-line"></div>
        <div class="info-msg">الأصل هو إنهاء التكليف أو أرشفة خادم إعداد خدام حفاظاً على سجلات الحضور والاعتمادات التاريخية. للحذف الفعلي عبر Admin SDK، يلزم أولاً إنشاء نسخة احتياطية كاملة.</div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${(AppData.servants || []).length}</div><div class="lbl">إجمالي الخدام</div></div>
          <div class="stat-card"><div class="num">${hasBackup ? '✅ جاهزة' : '❌ مطلوبة'}</div><div class="lbl">النسخة الاحتياطية</div></div>
        </div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
          <button class="btn btn-success" onclick="BackupRestore.exportFullBackup()">1. إنشاء نسخة احتياطية كاملة</button>
          <button class="btn btn-outline" ${hasBackup ? '' : 'disabled'} onclick="copyToClipboard('${Helpers.escapeHtml(cmd)}')">2. نسخ أمر حذف الخدام الموثوق</button>
        </div>
        ${hasBackup ? `<pre style="direction:ltr;text-align:left;background:#111;color:#eee;padding:10px;border-radius:8px;margin-top:10px;overflow:auto;">${Helpers.escapeHtml(cmd)}</pre>` : ''}
      </div>
    `;
  },

  _renderResetSystem() {
    const hasBackup = BackupRestore.hasRecentCompleteBackup();
    const devUid = State.currentUser?.data?.uid || '<DEV_UID>';
    const cmd = `FIREBASE_PROJECT_ID=${Helpers.firebaseProjectId()} FIREBASE_PROJECT_CONFIRM=${Helpers.firebaseProjectId()} FIREBASE_DEV_UID=${devUid} RESET_CONFIRM=RESET-${Helpers.firebaseProjectId()} node scripts/reset-system.mjs`;
    return `
      <div class="card">
        <div class="card-title">⚠️ إعادة ضبط النظام بالكامل (للمطور الأساسي فقط)</div>
        <div class="gold-line"></div>
        <div class="info-msg" style="border-right-color:var(--danger)">
          <strong>تحذير شديد الخطورة:</strong> تشمل إعادة الضبط حذف جميع حسابات وبيانات الدارسين والخدام والكهنة والحضور والتقييمات والنوتة والإعدادات،
          <strong>مع الحفاظ الإلزامي على حساب المطور الأساسي (${Helpers.escapeHtml(devUid)}) في Firebase Auth وFirestore</strong> وإعادة تهيئة الإعدادات الأولية.
        </div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${(AppData.students || []).length}</div><div class="lbl">دارسون سيُحذفون</div></div>
          <div class="stat-card"><div class="num">${(AppData.servants || []).length}</div><div class="lbl">خدام سيُحذفون</div></div>
          <div class="stat-card"><div class="num">${(AppData.priests || []).length}</div><div class="lbl">كهنة سيُحذفون</div></div>
          <div class="stat-card"><div class="num">${hasBackup ? '✅ مكتملة' : '❌ مطلوبة'}</div><div class="lbl">نسخة ما قبل الضبط</div></div>
        </div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
          <button class="btn btn-success" onclick="BackupRestore.exportFullBackup()">1. إنشاء نسخة احتياطية شاملة أولاً</button>
          <button class="btn btn-danger" ${hasBackup ? '' : 'disabled'} onclick="copyToClipboard('${Helpers.escapeHtml(cmd)}')">2. نسخ أمر إعادة الضبط الموثوق</button>
        </div>
        ${hasBackup ? `<pre style="direction:ltr;text-align:left;background:#111;color:#eee;padding:10px;border-radius:8px;margin-top:10px;overflow:auto;">${Helpers.escapeHtml(cmd)}</pre>` : ''}
      </div>
    `;
  },

  _renderAudit() {
    const sensitive = AppData.sensitiveAuditLogs || [];
    const regular = AppData.logs || [];
    const merged = [
      ...sensitive.map(l => ({ ...l, source: 'حساس' })),
      ...regular.map(l => ({ operationType: l.action, actorName: l.user, scope: l.target || '—', result: l.details || '—', timestamp: l.timestamp, source: 'نظام' }))
    ].sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)).slice(0, 100);
    return `
      <div class="card">
        <div class="card-title">🧾 سجل العمليات الحساسة والتدقيق (${merged.length})</div>
        <div class="gold-line"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المصدر</th><th>العملية</th><th>المنفذ</th><th>النطاق</th><th>النتيجة / التفاصيل</th><th>التاريخ</th></tr></thead>
            <tbody>
              ${merged.length ? merged.map(l => `
                <tr>
                  <td><span class="badge ${l.source === 'حساس' ? 'badge-danger' : 'badge-info'}">${l.source}</span></td>
                  <td>${Helpers.escapeHtml(l.operationType || '—')}</td>
                  <td>${Helpers.escapeHtml(l.actorName || '—')}</td>
                  <td>${Helpers.escapeHtml(l.scope || '—')}</td>
                  <td>${Helpers.escapeHtml(l.result || '—')}</td>
                  <td>${Helpers.escapeHtml(l.timestamp?.seconds ? Helpers.formatDateTime(new Date(l.timestamp.seconds * 1000)) : '—')}</td>
                </tr>
              `).join('') : '<tr><td colspan="6"><div class="empty-state">لا توجد سجلات بعد</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }
};
