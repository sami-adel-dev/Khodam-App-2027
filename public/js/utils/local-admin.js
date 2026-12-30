function showLocalAdminPayload(payload, title = 'تنفيذ محلي مطلوب') {
  const json = JSON.stringify(payload, null, 2);
  const actorUid = AuthManager.currentUid || State.currentUser?.data?.uid || '';
  const command = [
    `$env:FIREBASE_PROJECT_CONFIRM = '${Helpers.firebaseProjectId()}'`,
    `$env:FIREBASE_ACTOR_UID = '${actorUid}'`,
    "$env:FIREBASE_MANAGED_ACCOUNT_JSON = Get-Content -Raw '.\\managed-account.json'",
    'npm run provision:managed-account'
  ].join('\n');
  const safeJson = Helpers.escapeHtml(json);
  const safeCommand = Helpers.escapeHtml(command);

  showModal(`
    <h3>🛡️ ${Helpers.escapeHtml(title)}</h3>
    <div class="info-msg">خطة Spark لا تتيح إنشاء الحسابات أو تحديث الصلاحيات الحساسة من المتصفح. نزّل ملف البيانات إلى مجلد المشروع على جهاز الإدارة، ثم شغّل الأمر محليًا. لا تضع مفاتيح Admin SDK داخل الموقع.</div>
    <div class="form-group"><label>بيانات التنفيذ (JSON)</label><textarea id="localAdminPayload" rows="12" readonly style="direction:ltr;text-align:left;font-family:monospace">${safeJson}</textarea></div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="downloadLocalAdminPayload()">⬇️ تنزيل managed-account.json</button>
      <button class="btn btn-outline" onclick="copyLocalAdminCommand()">📋 نسخ أمر PowerShell</button>
      <button class="btn btn-gold" onclick="closeModal()">تم</button>
    </div>
    <details class="mt-2"><summary>عرض الأمر</summary><pre id="localAdminCommand" style="direction:ltr;text-align:left;white-space:pre-wrap">${safeCommand}</pre></details>
  `, 'lg');
  globalThis.pendingLocalAdminPayload = json;
}

function downloadLocalAdminPayload() {
  if (!globalThis.pendingLocalAdminPayload) return;
  const blob = new Blob([globalThis.pendingLocalAdminPayload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'managed-account.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('تم تنزيل ملف بيانات التنفيذ');
}

async function copyLocalAdminCommand() {
  const command = document.getElementById('localAdminCommand')?.textContent || '';
  try {
    await navigator.clipboard.writeText(command);
    showToast('تم نسخ أمر PowerShell');
  } catch {
    showToast('تعذر النسخ التلقائي؛ انسخ الأمر الظاهر أسفل البيانات', 'error');
  }
}

function showLocalPasswordResetCommand(targetUid) {
  const actorUid = AuthManager.currentUid || State.currentUser?.data?.uid || '';
  if (!targetUid || !actorUid) return showToast('تعذر تحديد الحساب المطلوب', 'error');
  const command = [
    `$env:FIREBASE_PROJECT_CONFIRM = '${Helpers.firebaseProjectId()}'`,
    `$env:FIREBASE_ACTOR_UID = '${actorUid}'`,
    `$env:FIREBASE_TARGET_UID = '${targetUid}'`,
    'npm run account:reset-password'
  ].join('\n');

  showModal(`
    <h3>إعادة كلمة المرور للكود الافتراضي</h3>
    <div class="info-msg">لأن المشروع على خطة Spark، يحتاج هذا الإجراء إلى Admin SDK على جهاز الإدارة. انسخ الأمر وشغّله في مجلد المشروع؛ لن تظهر كلمة المرور أو أي مفتاح سري في الموقع.</div>
    <pre id="localPasswordResetCommand" style="direction:ltr;text-align:left;white-space:pre-wrap;user-select:all">${Helpers.escapeHtml(command)}</pre>
    <div class="modal-actions">
      <button class="btn btn-gold" onclick="copyLocalPasswordResetCommand()">📋 نسخ الأمر</button>
      <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
    </div>
  `);
}

async function copyLocalPasswordResetCommand() {
  const command = document.getElementById('localPasswordResetCommand')?.textContent || '';
  try {
    await navigator.clipboard.writeText(command);
    showToast('تم نسخ أمر إعادة الضبط');
  } catch {
    showToast('انسخ الأمر الظاهر في النافذة', 'error');
  }
}
