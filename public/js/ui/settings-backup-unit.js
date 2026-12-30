/* ============================================================
   الوحدة ٦: النسخ الاحتياطي والاستعادة — خمسة تابات.
   المنطق كله في BackupRestore كما هو؛ التابات تعرض مداخل الوظائف نفسها
   (نفس الدوال بنفس الأذونات)، وتاب «النسخ الاحتياطي» يحمل الشاشة القائمة كما هي.
   لا نسخة ثانية من منطق النسخ ولا من فحص الصلاحيات.
   ============================================================ */
const SettingsBackupUnit = (() => {
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const can = (name, fallback = false) => (typeof BackupRestore !== 'undefined' && typeof BackupRestore[name] === 'function')
    ? Boolean(BackupRestore[name]()) : fallback;

  const TABS = [
    { key: 'backup', label: 'النسخ الاحتياطي', icon: '💾' },
    { key: 'log', label: 'سجل النسخ', icon: '🧾' },
    { key: 'restore', label: 'الاستعادة', icon: '📥' },
    { key: 'export', label: 'التصدير', icon: '📤' },
    { key: 'import', label: 'استيراد الدارسين', icon: '📑' }
  ];

  /* سجل النسخ: من سجل التدقيق نفسه، لا سجل ثانٍ يُكتب بيده */
  function backupLog() {
    const logs = (typeof AppData !== 'undefined' && Array.isArray(AppData.logs)) ? AppData.logs : [];
    const rows = logs
      .filter(log => /نسخ|استعادة|backup/i.test(`${log.action || ''} ${log.details || ''}`))
      .slice(0, 30)
      .map(log => `<tr>
        <td>${esc(log.action || '—')}</td>
        <td>${esc(String(log.details || '').slice(0, 90))}</td>
        <td>${esc(log.user || '—')}</td>
        <td>${esc(typeof Helpers !== 'undefined' && Helpers.formatDateTime ? Helpers.formatDateTime(log.timestamp) : String(log.timestamp || '').slice(0, 10))}</td>
      </tr>`).join('');
    return `<div class="card mb-2">
      <div class="card-title">سجل النسخ والاستعادة</div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>العملية</th><th>التفاصيل</th><th>المنفّذ</th><th>التاريخ</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">لا عمليات نسخ مسجَّلة بعد.</td></tr>'}</tbody>
      </table></div>
    </div>`;
  }

  function restoreTab() {
    const allowed = can('canRestoreMerge');
    return `<div class="card mb-2">
      <div class="card-title">الاستعادة</div>
      <div class="gold-line"></div>
      <div class="kv mt-2">
        <div class="k">الصلاحية</div><div class="v">${allowed ? 'مسموحة لحسابك' : 'للأب الكاهن ومطوّر النظام'}</div>
        <div class="k">قبل التنفيذ</div><div class="v">معاينة + نسخة أمان + تأكيد النطاق</div>
      </div>
      <div class="flex gap-1 mt-2">
        ${allowed ? '<button class="btn btn-primary" onclick="BackupRestore.openRestoreBackupDialog()">📥 استعادة نسخة احتياطية من الجهاز</button>' : ''}
        <button class="btn btn-outline" onclick="SettingsBackupUnit.openTab('backup')">نسخة احتياطية أولًا ←</button>
      </div>
    </div>`;
  }

  function exportTab() {
    const allowed = can('canBackup', false) || can('canBackupPartial', false);
    return `<div class="card mb-2">
      <div class="card-title">تصدير البيانات</div>
      <div class="gold-line"></div>
      <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
        <button class="btn btn-gold" onclick="exportStudentsExcel()">📊 الدارسين</button>
        <button class="btn btn-gold" onclick="exportAllGradesExcel()">📊 الدرجات الكاملة</button>
        <button class="btn btn-gold" onclick="exportServantsExcel()">📊 الخدام</button>
        <button class="btn btn-gold" onclick="exportAttendanceExcel()">📊 الحضور</button>
        <button class="btn btn-gold" onclick="exportEvaluationsExcel()">📊 أعمال السنة</button>
        <button class="btn btn-gold" onclick="exportExamsExcel()">📊 الامتحانات</button>
        <button class="btn btn-print" onclick="exportPDF()">📄 PDF</button>
      </div>
    </div>`;
  }

  function importTab() {
    const allowed = can('canImportStudentsExcel');
    if (!allowed) {
      return '<div class="card mb-2"><div class="card-title">استيراد الدارسين</div><div class="gold-line"></div><div class="info-msg mt-2">استيراد بيانات الدارسين للأب الكاهن وحده.</div></div>';
    }
    return `<div class="card mb-2">
      <div class="card-title">استيراد بيانات الدارسين من Excel</div>
      <div class="gold-line"></div>
      <div class="flex gap-1 mt-2" style="flex-wrap:wrap;">
        <button class="btn btn-outline" onclick="BackupRestore.downloadStudentsTemplate(false)">📥 تنزيل النموذج الفارغ</button>
        <button class="btn btn-gold" onclick="BackupRestore.downloadStudentsTemplate(true)">📊 النموذج بالبيانات الحالية</button>
        <button class="btn btn-primary" onclick="BackupRestore.openImportStudentsExcelDialog()">📤 استيراد من Excel</button>
      </div>
      <div class="footnote mt-2">بيانات الدارسين فقط وفق النموذج الموحد، بمعاينة وفحص تكرار قبل الكتابة.</div>
    </div>`;
  }

  function render(tabKey = 'backup') {
    if (tabKey === 'log') return backupLog();
    if (tabKey === 'restore') return restoreTab();
    if (tabKey === 'export') return exportTab();
    if (tabKey === 'import') return importTab();
    /* تاب النسخ: الشاشة القائمة نفسها بكل أقسامها وأذوناتها */
    return `<div id="settingsBackupFull">${typeof renderSystemBackupTab === 'function' ? renderSystemBackupTab() : ''}</div>`;
  }

  function openTab(key) {
    if (typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.openTab === 'function') SettingsCentre.openTab(key);
  }

  return { render, TABS, openTab };
})();
