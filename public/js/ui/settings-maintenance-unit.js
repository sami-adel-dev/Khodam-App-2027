/* ============================================================
   الوحدة ٦: الإدارة والصيانة.
   كل أداة هنا تعمل فعلاً، وتقول ما تلمسه وهل يمكن التراجع عنه ومن يملكها.
   أدوات المطور التقنية مفصولة عن صلاحية الأب الكاهن الإدارية:
   سلطة الأب الكاهن على القرار الكنسي والأكاديمي لا تعني دخولًا تقنيًا.
   ============================================================ */
const SettingsMaintenance = (() => {
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const can = (fn, fallback = false) => {
    try { return typeof fn === 'function' ? Boolean(fn()) : fallback; } catch { return fallback; }
  };
  const isDeveloper = () => (typeof Helpers !== 'undefined' && typeof Helpers.isDeveloper === 'function') ? Helpers.isDeveloper(State.currentUser) : false;
  const isPriest = () => (typeof Helpers !== 'undefined' && typeof Helpers.isFatherPriest === 'function') ? Helpers.isFatherPriest(State.currentUser?.data) : false;

  function render() {
    /* الأدوات التقنية للمطوّر أو من فُوّض صراحةً، لا لسلطة الأب الإدارية */
    if (!isDeveloper()) {
      return `<div class="info-msg">أدوات الصيانة التقنية للمطوّر أو من فُوّض بها صراحةً. سلطة القرار الإداري لا تفتحها.</div>`;
    }
    const backup = typeof BackupRestore !== 'undefined' ? BackupRestore : null;
    const canBackup = backup ? can(() => backup.canBackup()) : false;
    const canRestore = backup ? can(() => backup.canRestoreMerge()) : false;
    const canPartial = backup ? can(() => backup.canBackupPartial()) : false;
    const sessions = Array.isArray(AppData?.activeSessions) ? AppData.activeSessions : [];
    const live = sessions.filter(row => typeof SessionTracker !== 'undefined' && SessionTracker.isSessionActive(row)).length;
    const logs = Array.isArray(AppData?.logs) ? AppData.logs.length : 0;
    const maintenance = (() => { try { return SystemConfig.runtimeControls().maintenanceMode?.enabled === true; } catch { return false; } })();
    const readOnly = (() => { try { return SystemConfig.runtimeControls().readOnlyMode?.enabled === true; } catch { return false; } })();

    return `<div id="settingsMaintenanceUnit">
      <div class="card mb-2">
        <div class="card-title">🛡️ الإدارة والصيانة <span class="badge badge-gold">الوحدة ٦</span></div>
        <div class="gold-line"></div>
        <div class="text-muted">كل أداة هنا تقول ما تلمسه، وهل يمكن التراجع عنه، ومن يملكها. لا أداة تُنفّذ عملية لا رجعة فيها بضغطة واحدة.</div>
        <div class="settings-stats mt-2">
          <div class="settings-stat"><span class="num">${live}</span><span class="lbl">${ArCount.noun(live, 'session')} متصلة الآن</span></div>
          <div class="settings-stat"><span class="num">${logs}</span><span class="lbl">${ArCount.noun(logs, 'record')} في سجل العمليات</span></div>
          <div class="settings-stat"><span class="num">${maintenance ? 'مفعّل' : 'متوقف'}</span><span class="lbl">وضع الصيانة</span></div>
          <div class="settings-stat"><span class="num">${readOnly ? 'مفعّل' : 'متوقف'}</span><span class="lbl">وضع القراءة فقط</span></div>
        </div>
      </div>

      <div class="card mb-2">
        <div class="card-title">الأدوات</div>
        <div class="gold-line"></div>
        <div class="table-wrap"><table>
          <thead><tr><th>الأداة</th><th>ما تلمسه</th><th>هل يمكن التراجع</th><th>من يملكها</th><th>الفتح</th></tr></thead>
          <tbody>
            <tr>
              <td style="font-weight:600">نسخة احتياطية كاملة</td>
              <td>تقرأ كل المجموعات وتكتبها ملفًا على جهازك</td>
              <td><span class="badge badge-success">قراءة فقط — لا تغيّر شيئًا</span></td>
              <td>${canBackup ? '<span class="badge badge-success">يملكها حسابك</span>' : '<span class="badge badge-info">الأب الكاهن وأمين الخدمة والمطور</span>'}</td>
              <td>${UI.iconAction({ name: 'open_link', label: 'فتح', onClick: `SettingsCentre.openTab('backup')` })}</td>
            </tr>
            <tr>
              <td style="font-weight:600">نسخة جزئية</td>
              <td>مجموعة واحدة بعينها، لا كل البيانات</td>
              <td><span class="badge badge-success">قراءة فقط</span></td>
              <td>${canPartial ? '<span class="badge badge-success">يملكها حسابك</span>' : '<span class="badge badge-info">ليست لحسابك</span>'}</td>
              <td>${UI.iconAction({ name: 'open_link', label: 'فتح', onClick: `SettingsCentre.openTab('backup')` })}</td>
            </tr>
            <tr>
              <td style="font-weight:600">استعادة نسخة</td>
              <td>تكتب على البيانات الحالية من ملف</td>
              <td><span class="badge badge-danger">لا تُلغى — خُذ نسخة قبلها</span></td>
              <td>${canRestore ? '<span class="badge badge-success">يملكها حسابك</span>' : '<span class="badge badge-info">الأب الكاهن والمطور</span>'}</td>
              <td>${UI.iconAction({ name: 'open_link', label: 'فتح', onClick: `SettingsCentre.openTab('backup')` })}</td>
            </tr>
            <tr>
              <td style="font-weight:600">المتصلون الآن</td>
              <td>جلسات مفتوحة؛ إخراج جلسة يقطع دخولها</td>
              <td><span class="badge badge-warning">قابل للعودة بالدخول مرة أخرى</span></td>
              <td><span class="badge badge-info">أمين الخدمة والمطور</span></td>
              <td>${UI.iconAction({ name: 'open_link', label: 'فتح', onClick: `SettingsCentre.openTab('sessions')` })}</td>
            </tr>
            <tr>
              <td style="font-weight:600">التفويضات وسجل العمليات</td>
              <td>سجل قراءة: من فعل ماذا ومتى</td>
              <td><span class="badge badge-success">قراءة فقط</span></td>
              <td>${isPriest() ? '<span class="badge badge-success">يملكها حسابك</span>' : '<span class="badge badge-info">الأب الكاهن وأمين الخدمة</span>'}</td>
              <td>${UI.iconAction({ name: 'open_link', label: 'فتح', onClick: `SettingsCentre.openTab('delegations_audit')` })}</td>
            </tr>
          </tbody>
        </table></div>
      </div>

      <div class="card mb-2">
        <div class="card-title">🔒 فصل تقني: ما لا تدخله سلطة الأب الكاهن الإدارية</div>
        <div class="gold-line"></div>
        <div class="text-muted">الأب الكاهن يملك كل قرار إداري وأكاديمي وروحي، لكن الأدوات التقنية التي تغيّر تشغيل النظام تبقى للمطور: لوحة المطور، أوضاع التشغيل (الصيانة والقراءة فقط)، وفحص سلامة البيانات. سلطته على القرار ليست دخولًا تقنيًا.</div>
        <div class="table-wrap mt-2"><table><tbody>
          <tr><td style="font-weight:600">لوحة المطور</td><td>ترحيلات، تشخيص، إصلاح بيانات</td><td><span class="badge ${isDeveloper() ? 'badge-success' : 'badge-info'}">${isDeveloper() ? 'حسابك مطور' : 'للمطور وحده'}</span></td></tr>
          <tr><td style="font-weight:600">أوضاع التشغيل</td><td>الصيانة والقراءة فقط وأعلام المزايا</td><td><span class="badge badge-info">تُكتب من مفتاح runtimeControls للمطور</span></td></tr>
          <tr><td style="font-weight:600">فحص سلامة البيانات</td><td>إعدادات بلا قراء، مفاتيح مكررة، لقطات ناقصة — يفتح الفحص الفعلي في لوحة المطور</td><td><button type="button" class="btn btn-outline btn-sm" onclick="State.setTab('developer')">فتح الفحص</button></td></tr>
        </tbody></table></div>
      </div>
    </div>`;
  }

  return { render };
})();
