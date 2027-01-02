/* ============================================================
   الوحدة ٣: السياسات والدرجات — ستة تابات.
   كل تاب يعرض: صفوف السياسات بقيمتها ونطاقها وتاريخ بدء تطبيقها وحالة اعتمادها،
   ثم نموذج القسم نفسه. النماذج هي نماذج V4 القائمة نفسها (نفس المعرّفات)،
   فالكاتب واحد: saveSystemPolicies / saveCourseworkWeights.
   لا يُنسخ نموذج ولا تُكتب قيمة مرتين.
   ============================================================ */
const SettingsPoliciesUnit = (() => {
  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const day = value => {
    if (!value) return '—';
    if (typeof DateFmt !== 'undefined' && typeof DateFmt.arabic === 'function') return DateFmt.arabic(value);
    return String(value).slice(0, 10);
  };
  const activeTerm = () => {
    const catalog = Array.isArray(settings().termCatalog) ? settings().termCatalog : [];
    const id = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
      ? AttendanceEngine.currentTermKey() : settings().activeTermId;
    return catalog.find(term => term && String(term.id) === String(id)) || null;
  };
  const termApproved = () => {
    const term = activeTerm();
    if (!term || typeof TermSettings === 'undefined') return false;
    try { return TermSettings.statusOf(term.id) === 'approved' || TermSettings.statusOf(term.id) === 'scheduled'; } catch { return false; }
  };

  const TABS = [
    { key: 'attendance', label: 'الحضور والغياب', icon: '📋', keys: ['attendancePoliciesByTerm', 'delayPolicy'] },
    { key: 'grades', label: 'الدرجات والتقييم', icon: '🎯', keys: ['gradingWeights', 'totalEvaluations', 'courseworkPsalmsStartTermMonth'] },
    { key: 'coursework', label: 'أعمال السنة', icon: '⚡', keys: ['courseworkTypes', 'courseworkBonus', 'courseworkPsalmsSchedule'] },
    { key: 'spiritual', label: 'النوتة الروحية', icon: '📔', keys: ['spiritualPolicy'] },
    { key: 'eligibility', label: 'الأهلية والنجاح', icon: '🎓', keys: ['successPolicy'] },
    { key: 'calculation', label: 'قواعد الحساب', icon: '🧮', keys: ['totalWeeks', 'totalLectures', 'lecturesPerWeek', 'excludedWeeks'] }
  ];
  const tabOf = key => TABS.find(tab => tab.key === String(key)) || TABS[0];

  /* قيمة مقروءة لأي سياسة: بالعربي، وبلا مفتاح تقني واحد على الشاشة.
     ما لا قيمة له لا يُعرض كشرطة: الصف يُشال من الجدول. */
  const num = value => (typeof ArCount !== 'undefined' && ArCount.number ? ArCount.number(value) : String(value));
  const pct = value => (Number.isFinite(Number(value)) ? `${num(Number(value))}٪` : '—');

  const FORMATTERS = {
    delayPolicy: value => {
      const delays = Number(value?.delaysPerAbsence);
      return Number.isFinite(delays) && delays > 0 ? `${num(delays)} تأخيرات = غياب محاضرة` : '';
    },
    attendancePoliciesByTerm: value => {
      const terms = Object.keys(value || {}).filter(key => value[key]);
      return terms.length ? `${num(terms.length)} ترم له سياسة مسجَّلة` : '';
    },
    successPolicy: value => {
      if (!value || typeof value !== 'object') return '';
      const parts = [
        ['دخول الامتحان', value.minExamEntryPercent],
        ['النجاح في المادة', value.minSubjectPass],
        ['شرط أعمال السنة', value.courseworkRequired]
      ].filter(([, v]) => Number.isFinite(Number(v))).map(([label, v]) => `${label} ${pct(v)}`);
      return parts.join(' · ');
    },
    spiritualPolicy: value => {
      if (!value || typeof value !== 'object') return '';
      const parts = [
        ['أيام الشهر', value.recordDays],
        ['الاعتراف في الترم', value.confessionTermMin],
        ['التناول في الترم', value.communionTermMin]
      ].filter(([, v]) => Number.isFinite(Number(v))).map(([label, v]) => `${label} ${num(v)}`);
      return parts.join(' · ');
    },
    gradingWeights: value => {
      if (!value || typeof value !== 'object') return '';
      const regular = value.regular && typeof value.regular === 'object' ? Object.keys(value.regular) : [];
      return regular.length ? `${num(regular.length)} وزنًا مسجَّلًا` : '';
    },
    excludedWeeks: value => {
      const list = Array.isArray(value) ? value.filter(Boolean) : [];
      return list.length ? `${num(list.length)} أسبوعًا مستثنى` : 'لا أسابيع مستثناة';
    },
    totalWeeks: value => (Number.isFinite(Number(value)) ? `${num(Number(value))} أسبوعًا` : ''),
    totalLectures: value => (Number.isFinite(Number(value)) ? `${num(Number(value))} محاضرة` : ''),
    lecturesPerWeek: value => (Number.isFinite(Number(value)) ? `${num(Number(value))} في الأسبوع` : ''),
    totalEvaluations: value => (Number.isFinite(Number(value)) ? `${num(Number(value))} تقييمًا` : '')
  };

  function displayValue(key) {
    let value = settings()[key];
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.policyValue === 'function') {
      const direct = SystemConfig.policyValue(key);
      if (direct !== undefined && direct !== null) value = direct;
    }
    if (FORMATTERS[key]) return FORMATTERS[key](value);
    if (value === undefined || value === null || value === '') return '';
    if (Array.isArray(value)) return value.length ? `${num(value.length)} بندًا` : '';
    if (typeof value === 'object') {
      const count = Object.values(value).filter(v => v !== null && v !== undefined && typeof v !== 'object').length;
      return count ? `${num(count)} بندًا` : '';
    }
    return String(value);
  }

  function policyRows(keys) {
    if (typeof SettingsRegistry === 'undefined') return '';
    const term = activeTerm();
    return keys.map(key => {
      const entry = typeof SettingsRegistry.get === 'function' ? SettingsRegistry.get(key) : null;
      if (!entry) return '';
      const scope = entry.scope === 'term' ? '<span class="chip gold">للترم</span>' : '<span class="chip navy">عام</span>';
      const starts = entry.scope === 'term' ? day(term?.startDate) : '—';
      /* حالة القيمة من النموذج الموحد: مفاتيح الترم تقرأ اعتماد إصداره، وغيرها
         يقول إنه يحتاج اعتمادًا أو لا يحتاجه. بلا النموذج رُجع البديل القديم. */
      let state;
      if (typeof ValueState !== 'undefined' && typeof UI !== 'undefined' && typeof UI.valueBadge === 'function') {
        const termState = entry.scope === 'term' && term ? ValueState.stateOfTerm(term.id) : null;
        const keyState = ValueState.stateOfKey(key, { termApproved: entry.scope === 'term' ? undefined : termApproved() });
        state = UI.valueBadge({ state: termState || keyState });
      } else {
        state = entry.approvalRequired
          ? (termApproved() ? '<span class="badge badge-success">معتمد</span>' : '<span class="badge badge-warning">بانتظار الاعتماد</span>')
          : '<span class="badge badge-info">لا يحتاج اعتمادًا</span>';
      }
      const shown = displayValue(key);
      if (!shown) return '';
      return `<tr>
        <td style="font-weight:600">${esc(entry.label || key)}</td>
        <td>${esc(shown)}</td>
        <td>${scope}</td>
        <td>${esc(starts)}</td>
        <td>${state}</td>
      </tr>`;
    }).join('');
  }

  /* لوائح السياسات: إصدارات الترم المعتمدة والمسودات — من السجل نفسه لا من نص ثابت */
  function registersCard() {
    if (typeof TermSettings === 'undefined') return '';
    const terms = (typeof TermSettings.catalog === 'function' ? TermSettings.catalog() : []).slice(0, 6);
    const rows = terms.map(term => {
      let versions = [];
      try { versions = TermSettings.versionsFor(term.id) || []; } catch { versions = []; }
      const approved = versions.filter(v => v && v.status === 'approved').length;
      const drafts = versions.filter(v => v && v.status === 'draft').length;
      return `<tr>
        <td style="font-weight:600">${esc(term.termLabel || term.id)}</td>
        <td>${esc(term.studyBook || '—')}</td>
        <td>${esc(ArCount.number(approved))}</td>
        <td>${esc(ArCount.number(drafts))}</td>
        <td>${esc(versions.length ? day((versions[versions.length - 1] || {}).approvedAt || (versions[versions.length - 1] || {}).createdAt) : '—')}</td>
      </tr>`;
    }).join('');
    return `<div class="card mb-2">
      <div class="card-title">لوائح السياسات</div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>الترم</th><th>الكتاب</th><th>إصدارات معتمدة</th><th>مسودات</th><th>آخر إصدار</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">لا ترمات مسجَّلة بعد.</td></tr>'}</tbody>
      </table></div>
      <div class="footnote mt-2">كل ترم يُحكم بالإصدار المعتمد له؛ تعديل اللائحة لا يعيد حساب ترم مضى.</div>
    </div>`;
  }

  /* ملخص أعمال السنة: قراءة من محرك الأعمال نفسه، والتعديل من تاب الدرجات */
  function courseworkSummary() {
    const types = (typeof CourseworkEngine !== 'undefined' && typeof CourseworkEngine.types === 'function') ? CourseworkEngine.types() : [];
    const bonus = (typeof CourseworkEngine !== 'undefined' && typeof CourseworkEngine.bonusItems === 'function') ? CourseworkEngine.bonusItems() : [];
    const rows = types.map(item => `<tr>
      <td style="font-weight:600">${esc(item.label || item.key || '—')}</td>
      <td>${esc(item.max ?? '—')}</td>
      <td>${item.active === false ? '<span class="chip gold">موقوف</span>' : '<span class="chip ok">مفعّل</span>'}</td>
    </tr>`).join('');
    const bonusTotal = bonus.reduce((sum, item) => sum + (item.active === false ? 0 : Number(item.max) || 0), 0);
    return `<div class="card mb-2">
      <div class="card-title">بنود أعمال السنة</div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>البند</th><th>الحد</th><th>الحالة</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="3">لا بنود معرَّفة.</td></tr>'}</tbody>
      </table></div>
      <button type="button" class="btn btn-outline btn-sm mt-2" onclick="SettingsCentre.openTab('grades')">تعديل البنود ←</button>
    </div>`;
  }

  const canSavePolicies = () => {
    try {
      if (typeof State === 'undefined' || typeof Helpers === 'undefined') return false;
      const user = State.currentUser;
      if (!user || (typeof Helpers.isDeveloper === 'function' && Helpers.isDeveloper(user))) return false;
      const data = user.data || user;
      return Helpers.isFatherPriest(data) || Helpers.isServiceManager(data);
    } catch (_) { return false; }
  };
  const saveButton = () => (canSavePolicies() ? `<div class="flex gap-1 mt-2">
    <button type="button" class="btn btn-primary btn-sm" onclick="saveSystemPolicies()">💾 حفظ السياسات واللوائح</button>
  </div>` : '');

  function renderPanel(tabKey = 'attendance', withRegisters = true) {
    const tab = tabOf(tabKey);
    let form = '';
    if (tab.key === 'attendance') {
      form = `${typeof renderAttendancePolicyCard === 'function' ? renderAttendancePolicyCard() : ''}
        ${typeof policiesDelayCard === 'function' ? policiesDelayCard().replace(/<button[^>]*saveSystemPolicies[^>]*>[^<]*<\/button>/, '') : ''}
        ${saveButton()}`;
    } else if (tab.key === 'grades') {
      form = `${typeof renderSystemCourseworkTab === 'function' ? renderSystemCourseworkTab() : ''}`;
    } else if (tab.key === 'coursework') {
      form = courseworkSummary();
    } else if (tab.key === 'spiritual') {
      form = `${typeof policiesSpiritualCard === 'function' ? policiesSpiritualCard() : ''}${saveButton()}`;
    } else if (tab.key === 'eligibility') {
      form = `${typeof policiesSuccessCard === 'function' ? policiesSuccessCard() : ''}${saveButton()}`;
    } else {
      form = `${registersCard()}`;
    }
    return `<div class="card mb-2">
        <div class="card-title">${esc(tab.label)} — القيم المعمول بها</div>
        <div class="gold-line"></div>
        <div class="table-wrap mt-2"><table>
          <thead><tr><th>السياسة</th><th>القيمة</th><th>النطاق</th><th>بدء التطبيق</th><th>الاعتماد</th></tr></thead>
          <tbody>${policyRows(tab.keys) || '<tr><td colspan="5">لا سياسات في هذا القسم.</td></tr>'}</tbody>
        </table></div>
      </div>
      ${form}
      ${withRegisters && tab.key !== 'calculation' ? registersCard() : ''}`;
  }

  function render(tabKey = 'attendance') {
    return `<div id="settingsPoliciesUnit">${renderPanel(tabKey)}</div>`;
  }

  /* تاب واحد يجمع أكتر من لوحة (الدرجات + الأهلية + قواعد الحساب) بمعرّف واحد */
  function renderMany(keys = []) {
    /* لوائح السياسات بتيجي من نموذج الدرجات القائم مرة واحدة، فما تتكررش هنا */
    return `<div id="settingsPoliciesUnit">${keys.map(key => renderPanel(key, false)).join('')}</div>`;
  }

  return { render, renderMany, TABS, tabOf };
})();
