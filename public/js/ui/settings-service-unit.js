/* ============================================================
   الوحدة ٥: بيانات الخدمة.
   ما يُكتب هنا هو بيانات الخدمة وحدها (اسم الخدمة والمركز والشعار والهيكل الأكاديمي).
   أي قيمة تعيش في إعدادات الترم أو السياسات تُعرض للقراءة فقط مع رابط إلى مكانها،
   فلا يُنشأ حقل عام ثانٍ لنفس القيمة.
   الكتابة تمر من SettingsStore بمفتاح واحد لكل قسم.
   ============================================================ */
const SettingsService = (() => {
  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const toast = (message, type) => { if (typeof showToast === 'function') showToast(message, type || 'info'); };
  const canEdit = () => (typeof canEditSystemSettings === 'function' ? canEditSystemSettings() : false);

  const serviceInfo = () => ({ ...(settings().serviceInfo || {}) });
  const cssVar = name => {
    try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
    catch { return ''; }
  };

  function currentTerm() {
    const catalog = Array.isArray(settings().termCatalog) ? settings().termCatalog : [];
    const id = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function') ? AttendanceEngine.currentTermKey() : settings().activeTermId;
    return catalog.find(term => String(term.id) === String(id)) || null;
  }

  /* صف قراءة فقط: القيمة الحقيقية، ومصدرها، ورابط إلى الوحدة التي تُكتب فيها. */
  function readonlyRow(label, value, source, unitId) {
    return `<tr>
      <td style="font-weight:600">${esc(label)}</td>
      <td>${esc(value === '' || value === undefined || value === null ? '—' : value)}</td>
      <td><small class="text-muted">${esc(source)}</small></td>
      <td style="width:1%">${UI.iconAction({ name: 'open_link', label: 'فتح', onClick: `SettingsCentre.openUnit('${unitId}')` })}</td>
    </tr>`;
  }

  const TABS = [
    { key: 'general', label: 'بيانات الخدمة', icon: '🏛️' },
    { key: 'church', label: 'بيانات الكنيسة', icon: '⛪' },
    { key: 'identity', label: 'الهوية البصرية', icon: '🎨' },
    { key: 'contact', label: 'بيانات التواصل', icon: '📞' },
    { key: 'display', label: 'إعدادات العرض العامة', icon: '🖥️' }
  ];

  function field(id, label, value, edit, type = 'text') {
    return `<div class="form-group"><label>${esc(label)}</label>
      <input type="${type}" id="${id}" value="${esc(value || '')}" ${edit ? '' : 'disabled'}></div>`;
  }

  /* تبويب بيانات الخدمة: الاسم والمركز والشعار النصي */
  function tabGeneral(info, edit) {
    return `<div class="card mb-2">
      <div class="card-title">🏛️ بيانات الخدمة</div>
      <div class="gold-line"></div>
      <div class="form-grid mt-2">
        ${field('svcServiceName', 'اسم الخدمة', info.serviceName, edit)}
        ${field('svcCenterName', 'اسم المركز', info.centerName, edit)}
        ${field('svcSlogan', 'الشعار النصي', info.slogan, edit)}
      </div>
      ${edit ? '<button class="btn btn-primary mt-2" onclick="SettingsService.saveServiceInfo()">💾 حفظ بيانات الخدمة</button>' : '<div class="info-msg mt-2">عرض فقط — لا تملك صلاحية تعديل الإعدادات.</div>'}
    </div>`;
  }

  /* تبويب الكنيسة: اسم الكنيسة والجهة المسؤولة */
  function tabChurch(info, edit) {
    return `<div class="card mb-2">
      <div class="card-title">⛪ بيانات الكنيسة</div>
      <div class="gold-line"></div>
      <div class="form-grid mt-2">
        ${field('svcChurchName', 'اسم الكنيسة', info.churchName, edit)}
        ${field('svcDiocese', 'الإيبارشية', info.diocese, edit)}
        ${field('svcResponsible', 'الجهة المسؤولة', info.responsibleBody, edit)}
      </div>
      ${edit ? '<button class="btn btn-primary mt-2" onclick="SettingsService.saveServiceInfo()">💾 حفظ بيانات الكنيسة</button>' : ''}
    </div>`;
  }

  /* تبويب الهوية البصرية: الشعار المصور والنص التعريفي */
  function tabIdentity(info, edit) {
    return `<div class="card mb-2">
      <div class="card-title">🎨 الهوية البصرية</div>
      <div class="gold-line"></div>
      <div class="form-grid mt-2">
        ${field('svcLogoUrl', 'رابط الشعار المصور', info.logoUrl, edit)}
        ${field('svcIntroText', 'النص التعريفي', info.introText, edit)}
      </div>
      ${info.logoUrl ? `<div class="mt-2"><img src="${esc(info.logoUrl)}" alt="شعار الخدمة" style="max-height:80px"></div>` : ''}
      ${edit ? '<button class="btn btn-primary mt-2" onclick="SettingsService.saveServiceInfo()">💾 حفظ الهوية البصرية</button>' : ''}
    </div>`;
  }

  /* تبويب التواصل */
  function tabContact(info, edit) {
    return `<div class="card mb-2">
      <div class="card-title">📞 بيانات التواصل</div>
      <div class="gold-line"></div>
      <div class="form-grid mt-2">
        ${field('svcPhone', 'الهاتف', info.phone, edit)}
        ${field('svcEmail', 'البريد الإلكتروني', info.email, edit, 'email')}
        ${field('svcAddress', 'العنوان', info.address, edit)}
      </div>
      ${edit ? '<button class="btn btn-primary mt-2" onclick="SettingsService.saveServiceInfo()">💾 حفظ بيانات التواصل</button>' : ''}
    </div>`;
  }

  /* تبويب العرض: لغة الواجهة والاتجاه والمنطقة الزمنية — تُقرأ من الجهاز لا تُكتب */
  function tabDisplay(edit) {
    const timezone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '—'; } catch { return '—'; } })();
    const language = (typeof document !== 'undefined' && document.documentElement.lang) || 'ar';
    const direction = (typeof document !== 'undefined' && document.documentElement.dir) || 'rtl';
    return `<div class="card mb-2">
      <div class="card-title">🖥️ إعدادات العرض العامة</div>
      <div class="gold-line"></div>
      <div class="kv mt-2">
        <div class="k">اللغة</div><div class="v">${esc(language)}</div>
        <div class="k">الاتجاه</div><div class="v">${esc(direction)}</div>
        <div class="k">المنطقة الزمنية</div><div class="v">${esc(timezone)}</div>
        <div class="k">ترويسة التقارير</div><div class="v">${esc((serviceInfo().churchName || serviceInfo().centerName || '—'))}</div>
      </div>
    </div>`;
  }

  function render(tabKey = 'general') {
    const info = serviceInfo();
    const edit = canEdit();
    /* كل تاب له شاشته؛ بيانات الخدمة والهيكل يظهران في تابيهما */
    if (tabKey === 'church') return tabChurch(info, edit);
    if (tabKey === 'identity') return tabIdentity(info, edit);
    if (tabKey === 'contact') return tabContact(info, edit);
    if (tabKey === 'display') return tabDisplay(edit);
    const term = currentTerm();
    const success = (typeof SystemConfig !== 'undefined') ? SystemConfig.successPolicy() : {};
    const spiritual = (typeof SystemConfig !== 'undefined') ? SystemConfig.spiritualPolicy() : {};
    const weights = (typeof SystemConfig !== 'undefined') ? SystemConfig.gradingWeights() : { regular: {} };
    const lookups = (typeof SystemConfig !== 'undefined') ? SystemConfig.lookup('statuses') : { active: [] };
    const templates = Array.isArray(settings().reportTemplates) ? settings().reportTemplates : [];
    const timezone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '—'; } catch { return '—'; } })();
    const language = (typeof document !== 'undefined' && document.documentElement.lang) || 'ar';
    const direction = (typeof document !== 'undefined' && document.documentElement.dir) || 'rtl';

    return tabGeneral(info, edit) + `<div id="settingsServiceUnit">

<details class="unit-more"><summary>الهوية البصرية وإعدادات التشغيل</summary>
      <div class="card mb-2">
        <div class="card-title">🎨 الهوية البصرية</div>
        <div class="gold-line"></div>
        <div class="text-muted">الألوان والشعار محكومة في ملف التنسيق لا في قاعدة البيانات، فتُعرض هنا كما هي فعلاً. تغييرها يحتاج تعديلًا مقصودًا في الكود، لا حقلًا صامتًا.</div>
        <div class="identity-swatches mt-2">
          ${[['--navy', 'الكحلي'], ['--gold', 'الذهبي'], ['--wine', 'النبيتي'], ['--cream', 'العاجي']].map(([token, label]) => {
            const value = cssVar(token) || '—';
            return `<div class="swatch"><span class="swatch-chip" style="background:${esc(value)}"></span><span class="swatch-label">${esc(label)}<small>${esc(value)}</small></span></div>`;
          }).join('')}
        </div>
        <div class="table-wrap mt-2"><table><tbody>
          <tr><td style="font-weight:600">الشعار</td><td>☩ داخل مربع كحلي، وهو أيضًا أيقونة التطبيق على الهاتف</td><td><small class="text-muted">ثابت في التصميم</small></td></tr>
          <tr><td style="font-weight:600">ترويسة التقارير</td><td>اسم المركز + اسم الكنيسة + الشعار</td><td><small class="text-muted">ثابت في التصميم</small></td></tr>
          <tr><td style="font-weight:600">الوضع الفاتح والداكن</td><td>الوضع الفاتح فقط (لا وضع داكن)</td><td><small class="text-muted">ثابت في التصميم</small></td></tr>
        </tbody></table></div>
      </div>

      <div class="card mb-2">
        <div class="card-title">⚙️ إعدادات التشغيل</div>
        <div class="gold-line"></div>
        <div class="text-muted">هذه القيم مثبّتة في الكود اليوم، لا مخزّنة في قاعدة البيانات. عرضها هنا يمنع إنشاء حقل ثانٍ لها بلا مصدر حقيقي.</div>
        <div class="table-wrap mt-2"><table><tbody>
          <tr><td style="font-weight:600">اللغة</td><td>${esc(language)} — العربية</td><td><small class="text-muted">ثابت في التصميم</small></td></tr>
          <tr><td style="font-weight:600">اتجاه الواجهة</td><td>${esc(direction)} — من اليمين لليسار</td><td><small class="text-muted">ثابت في التصميم</small></td></tr>
          <tr><td style="font-weight:600">المنطقة الزمنية</td><td>${esc(timezone)}</td><td><small class="text-muted">جهاز المستخدم</small></td></tr>
          <tr><td style="font-weight:600">تنسيق التاريخ</td><td>يوم/شهر/سنة ومعه الشهر بالعربية (5 يناير 2027)</td><td><small class="text-muted">ثابت في التصميم</small></td></tr>
        </tbody></table></div>
      </div>

</details>
      <div class="card mb-2">
        <div class="card-title">🖨️ إعدادات التقارير</div>
        <div class="gold-line"></div>
        <div class="settings-stats">
          <div class="settings-stat">${ArCount.stat(templates.length, 'template', 'saved')}</div>
          <div class="settings-stat">${ArCount.stat(Array.isArray(AppData?.subjects) ? AppData.subjects.length : 0, 'subject', 'plain')}</div>
        </div>
        <div class="flex gap-1 mt-2" style="flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" onclick="SettingsCentre.openTab('report_access')">🔐 صلاحيات عرض التقارير</button>
        </div>
      </div>

<details class="unit-more"><summary>الهيكل الأكاديمي — الكتب والسنوات والمراحل</summary>
      <div class="card mb-2">
        <div class="card-title">🎓 الهيكل الأكاديمي</div>
        <div class="gold-line"></div>
        <div class="notice-item notice-warn">
          <div class="notice-title">الكتب والمراحل مكتوبة في مكانين</div>
          <div class="notice-text">الكتب والسنوات والمراحل وحروف الفصول موجودة هنا وفي القوائم المنسدلة معًا، والقائمة هي التي تغلب عند تعيين دارس. تُحرَّر من هنا للقراءة ومن الوحدة ٤ للتعديل.</div>
        </div>
        ${renderStructureEditor(edit)}
      </div>
</details>
    </div>`;
  }

  function renderStructureEditor(edit) {
    const structure = (typeof SystemConfig !== 'undefined') ? SystemConfig.structure() : {};
    const lines = list => (Array.isArray(list) ? list.join('\n') : '');
    const disabled = edit ? '' : 'disabled';
    return `
      <div class="form-grid mt-2">
        <div class="form-group"><label>الكتب الدراسية</label><textarea id="svcStudyBooks" rows="4" ${disabled}>${esc(lines(structure.studyBooks))}</textarea></div>
        <div class="form-group"><label>السنوات التدريبية</label><textarea id="svcTrainingYears" rows="4" ${disabled}>${esc(lines(structure.trainingYears))}</textarea></div>
        <div class="form-group"><label>المراحل</label><textarea id="svcStages" rows="4" ${disabled}>${esc(lines(structure.stages))}</textarea></div>
        <div class="form-group"><label>السنوات الدراسية</label><textarea id="svcSchoolYears" rows="4" ${disabled}>${esc(lines(structure.schoolYears))}</textarea></div>
        <div class="form-group"><label>حروف الفصول</label><textarea id="svcClassLetters" rows="3" ${disabled}>${esc(lines(structure.classLetters))}</textarea></div>
        <div class="form-group"><label>سنة بداية الدفعات</label><input type="number" id="svcBatchStartYear" value="${Number(structure.batchStartYear) || 2017}" min="2000" max="2100" ${disabled}></div>
      </div>
      ${edit ? '<button class="btn btn-primary mt-2" onclick="SettingsService.saveStructure()">💾 حفظ الهيكل الأكاديمي</button>' : ''}
    `;
  }

  const readLines = id => String(document.getElementById(id)?.value || '').split('\n').map(line => line.trim()).filter(Boolean);

  /* مسار الحفظ الوحيد: الأب الكاهن يكتب ويعتمد مباشرة، وأمين الخدمة يرسل مسودة
     تصل إلى الأب الكاهن للاعتماد. لا كتابة نافذة من غير اعتماد. */
  async function persist(key, value, reason) {
    if (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.submit === 'function') {
      const result = await SettingsDraft.submit({ key, value, reason });
      return result.mode;
    }
    await SettingsStore.set(key, value, { expectedVersion: SettingsStore.currentVersion(settings()) });
    return 'direct';
  }

  async function saveServiceInfo() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const before = settings();
    const current = serviceInfo();
    /* الحقل غير الموجود في الشاشة يبقى كما هو: كل تاب يحفظ حقوله ولا يمسّ حقول غيره */
    const read = (id, previous) => {
      const node = document.getElementById(id);
      return node ? String(node.value || '').trim() : (previous || '');
    };
    const next = {
      ...current,
      serviceName: read('svcServiceName', current.serviceName),
      centerName: read('svcCenterName', current.centerName),
      slogan: read('svcSlogan', current.slogan),
      churchName: read('svcChurchName', current.churchName),
      diocese: read('svcDiocese', current.diocese),
      responsibleBody: read('svcResponsible', current.responsibleBody),
      logoUrl: read('svcLogoUrl', current.logoUrl),
      introText: read('svcIntroText', current.introText),
      phone: read('svcPhone', current.phone),
      email: read('svcEmail', current.email),
      address: read('svcAddress', current.address)
    };
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ الحفظ...');
      const mode = await persist('serviceInfo', next, 'تعديل بيانات الخدمة');
      if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
        Promise.resolve(DB.addLog({ action: mode === 'draft' ? 'طلب تعديل بيانات الخدمة' : 'تعديل بيانات الخدمة', details: next.serviceName || next.centerName || '' })).catch(() => {});
      }
      toast(mode === 'draft' ? '✅ أُرسل تعديل بيانات الخدمة إلى الأب الكاهن للاعتماد' : '✅ حُفظت بيانات الخدمة');
      if (mode === 'direct' && typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ فشل الحفظ', 'error');
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  async function saveStructure() {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const before = settings();
    const current = { ...(before.academicStructure || {}) };
    const studyBooks = readLines('svcStudyBooks');
    const trainingYears = readLines('svcTrainingYears');
    if (!studyBooks.length) return toast('أضف كتابًا دراسيًا واحدًا على الأقل', 'error');
    if (!trainingYears.length) return toast('أضف سنة تدريبية واحدة على الأقل', 'error');
    const next = {
      ...current,
      studyBooks,
      trainingYears,
      stages: readLines('svcStages'),
      schoolYears: readLines('svcSchoolYears'),
      classLetters: readLines('svcClassLetters'),
      batchStartYear: parseInt(document.getElementById('svcBatchStartYear')?.value, 10) || 2017
    };
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ الحفظ...');
      const mode = await persist('academicStructure', next, 'تعديل الهيكل الأكاديمي');
      if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
        Promise.resolve(DB.addLog({ action: mode === 'draft' ? 'طلب تعديل الهيكل الأكاديمي' : 'تعديل الهيكل الأكاديمي', details: `${studyBooks.length} كتاب — ${trainingYears.length} سنة` })).catch(() => {});
      }
      toast(mode === 'draft' ? '✅ أُرسل تعديل الهيكل الأكاديمي إلى الأب الكاهن للاعتماد' : '✅ حُفظ الهيكل الأكاديمي');
      if (mode === 'direct' && typeof renderApp === 'function') renderApp();
    } catch (error) {
      toast(error?.message || '❌ فشل الحفظ', 'error');
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  return { render, saveServiceInfo, saveStructure, TABS };
})();
