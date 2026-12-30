/* ============================================================
   مركز الإعدادات — الهيكل (V4.1).
   صفحة واحدة: ستة كروت أقسام، وداخل كل قسم تابات أفقية.
   الشاشات القديمة (admin.js / admin-dashboard.js) تبقى fallback للمحرك،
   ولا تُستدعى من هنا إلا إن كان تابها الجديد غير محمّل.
   القاعدة: عنوان قصير + «؟» تفتح مركز المساعدة، ولا شرح طويل داخل الشاشة.
   ============================================================ */
const SettingsCentre = (() => {
  const CENTRE_TAB = '__centre__';
  const ADVANCED_TAB = '__advanced__';

  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const toast = (message, type) => { if (typeof showToast === 'function') showToast(message, type || 'info'); };
  const when = value => {
    if (!value) return '—';
    if (typeof Helpers !== 'undefined' && typeof Helpers.formatDateTime === 'function') return Helpers.formatDateTime(value);
    return String(value).slice(0, 10);
  };
  const user = () => (typeof State !== 'undefined' ? State.currentUser : null);
  const role = () => String(user()?.data?.role || user()?.role || '');
  const isPriest = () => role() === 'priest' || role() === 'dev' || role() === 'developer';
  function isDeveloper() {
    try {
      if (typeof State === 'undefined' || typeof Helpers === 'undefined' || typeof Helpers.isDeveloper !== 'function') return false;
      return Boolean(Helpers.isDeveloper(State.currentUser));
    }
    catch { return false; }
  }
  const canSee = unit => !unit?.technical || isDeveloper();
  const catalog = () => (Array.isArray(settings().termCatalog) ? settings().termCatalog.filter(term => term && term.id) : []);
  const termId = () => (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
    ? String(AttendanceEngine.currentTermKey() || '') : String(settings().activeTermId || '');
  /* مصدر واحد للترم الجاري: كروت الأقسام وبطاقة الدفعة والشريط كلهم يقرأوا من هنا،
     فما ينفعش شاشة تقول «لم تُسجَّل» وأخرى تقول «الترم الجاري: الترم الأول». */
  function currentTerm() {
    const id = termId();
    if (!id) return null;
    return catalog().find(term => String(term.id) === String(id)) || null;
  }
  function termPhase(term) {
    if (!term) return { code: 'missing', label: 'لم تُسجَّل' };
    const start = term.startDate ? Date.parse(`${String(term.startDate).slice(0, 10)}T00:00:00`) : null;
    const end = term.endDate ? Date.parse(`${String(term.endDate).slice(0, 10)}T23:59:59`) : null;
    const now = Date.now();
    if (Number.isFinite(end) && now > end) return { code: 'past', label: 'منتهٍ' };
    if (Number.isFinite(start) && now >= start) return { code: 'running', label: 'جارٍ' };
    if (Number.isFinite(start)) return { code: 'upcoming', label: 'قادم' };
    return { code: 'nodates', label: 'بلا تواريخ' };
  }
  function termStatus() {
    const term = currentTerm();
    const phase = termPhase(term);
    if (!term) return phase;
    let approval = '';
    try {
      if (typeof TermSettings !== 'undefined' && typeof TermSettings.statusOf === 'function' && TermSettings.statusOf(term.id) !== 'approved') {
        approval = 'إعداداته غير معتمدة';
      }
    } catch { approval = ''; }
    return { code: phase.code, label: `${term.termLabel || term.id} · ${phase.label}`, short: phase.label, approval };
  }
  function lookupStats() {
    const lists = (typeof SettingsRegistry !== 'undefined' && typeof SettingsRegistry.lookupKeys === 'function') ? SettingsRegistry.lookupKeys() : [];
    const keys = lists.length ? lists : ['statuses', 'books', 'batchYears', 'schoolYears', 'genders', 'deaconRanks'];
    return keys.reduce((out, key) => {
      let live = { active: [], retired: [] };
      try { live = (typeof SystemConfig !== 'undefined' && SystemConfig.lookup) ? SystemConfig.lookup(key) : live; } catch (_) { live = { active: [], retired: [] }; }
      out.lists += 1;
      out.active += (live.active || []).length;
      out.retired += (live.retired || []).length;
      return out;
    }, { lists: 0, active: 0, retired: 0 });
  }
  const maintenanceMode = () => {
    try { return Boolean(SystemConfig.runtimeControls().maintenanceMode?.enabled); } catch { return false; }
  };
  const updatedAt = () => settings().settingsUpdatedAt || settings().settingsMeta?.updatedAt || '';
  const countFilled = obj => Object.values(obj || {}).filter(value => String(value || '').trim()).length;

  /* ---------------- حالة القسم ولونها، وآخر تعديل عليه ----------------
     الحالة تُحسب من البيانات: جاهز، مسودة، يحتاج تنبيه، يحتاج نسخة.
     «آخر تعديل» يُقرأ من سجل العمليات نفسه، وإن لم يكن في السجل شيء يُقال ذلك،
     فلا تاريخ يُكتب على الشاشة بلا مصدر. */
  /* أيقونة محروسة: الرسم من خريطة القائمة، ولو لم تكن محمّلة يبقى الرمز */
  const unitIcon = icon => (typeof navIconHtml === 'function' ? navIconHtml(icon) : `<span aria-hidden="true">${icon}</span>`);
  const shortDate = value => {
    if (!value) return '—';
    if (typeof DateFmt !== 'undefined' && typeof DateFmt.arabic === 'function') return DateFmt.arabic(value);
    return String(value).slice(0, 10);
  };
  const logStamp = log => {
    const at = log?.timestamp;
    if (!at) return 0;
    if (typeof at === 'string') return Date.parse(at) || 0;
    if (typeof at.seconds === 'number') return at.seconds * 1000;
    return 0;
  };
  const UNIT_LOG_WORDS = {
    academic: /ترم|ترمات|دفع|جدول|امتحان/,
    curriculum: /ماد|منهج|كتاب|مكتبة/,
    policies: /سياس|درج|حضور|نوتة|أعمال سنة|تقييم/,
    lists: /قائم|قيم|خيار|صفة/,
    service: /خدمة|كنيسة|شعار|تواصل|عرض|صلاحيات التقارير/,
    maintenance: /نسخ|استعاد|استيراد|تصدير|صيانة/
  };
  function unitLastChange(unitId) {
    const logs = (typeof AppData !== 'undefined' && Array.isArray(AppData.logs)) ? AppData.logs : [];
    const pattern = UNIT_LOG_WORDS[unitId];
    if (!pattern || !logs.length) return '';
    const hit = logs
      .filter(log => log && pattern.test(`${log.action || ''} ${log.details || ''}`))
      .sort((a, b) => logStamp(b) - logStamp(a))[0];
    const at = logStamp(hit);
    return at ? new Date(at).toISOString() : '';
  }
  function lastBackupAt() {
    const logs = (typeof AppData !== 'undefined' && Array.isArray(AppData.logs)) ? AppData.logs : [];
    const hit = logs
      .filter(log => log && /نسخ|استعاد/.test(`${log.action || ''} ${log.details || ''}`))
      .sort((a, b) => logStamp(b) - logStamp(a))[0];
    const at = logStamp(hit);
    return at ? new Date(at).toISOString() : '';
  }
  const upcomingTerm = () => {
    const list = catalog();
    const now = Date.now();
    return list
      .map(term => ({ term, start: Date.parse(`${String(term.startDate || '').slice(0, 10)}T00:00:00`) }))
      .filter(item => Number.isFinite(item.start) && item.start > now)
      .sort((a, b) => a.start - b.start)[0]?.term || null;
  };
  const parallelTerms = () => {
    try {
      return (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.parallelTerms === 'function')
        ? AttendanceEngine.parallelTerms() : [];
    } catch (error) { return []; }
  };
  const academicChecks = term => {
    if (!term || typeof SettingsAcademic === 'undefined' || typeof SettingsAcademic.reviewChecks !== 'function') return [];
    try { return SettingsAcademic.reviewChecks(term) || []; } catch { return []; }
  };
  const termWeeks = term => {
    if (!term || typeof SettingsAcademic === 'undefined' || typeof SettingsAcademic.weeksOf !== 'function') return 0;
    try { return SettingsAcademic.weeksOf(term) || 0; } catch { return 0; }
  };
  const lecturesPerWeek = () => Number(settings().lecturesPerWeek) || (typeof TermSettings !== 'undefined' && TermSettings.LECTURES_PER_WEEK_DEFAULT) || 2;
  const termSubjects = term => {
    if (!term || typeof TermSettings === 'undefined' || typeof TermSettings.curriculumOf !== 'function') return [];
    try { return TermSettings.curriculumOf(term.id) || []; } catch { return []; }
  };
  const policyValues = termId => {
    const attendance = (settings().attendancePoliciesByTerm || {})[termId] || settings().attendancePolicy || {};
    const spiritual = settings().spiritualPolicy || {};
    const delay = settings().delayPolicy || {};
    return {
      minPercent: Number(attendance.minPercent ?? attendance.eligibilityPercent ?? 0),
      partial: Number(attendance.partialAttendancePercent ?? 0),
      delays: Number(delay.delaysPerAbsence ?? 0),
      confession: Number(spiritual.confessionTermMin ?? 0)
    };
  };
  const snapshotOf = termId => Boolean((settings().termSnapshots || {})[termId]);

  /* الوحدات الست: كل وحدة تعرف تاباتها وحالتها من البيانات لا من نص ثابت */
  const UNITS = [
    {
      id: 'academic', num: 1, icon: '📅', title: 'الإدارة الأكاديمية',
      desc: 'الدفعات والترمات والجداول',
      writer: 'أمين الخدمة',
      tabs: [
        { key: 'term', label: 'إعدادات الترم', icon: '📅' },
        { key: 'schedule', label: 'جداول الامتحانات', icon: '🗓️' }
      ],
      state() {
        const status = termStatus();
        const terms = catalog();
        const focus = currentTerm() || upcomingTerm();
        const checks = academicChecks(focus);
        const missing = checks.filter(item => !item.ok).length;
        const approved = status.code === 'approved';
        return {
          count: terms.length,
          countText: ArCount.label(terms.length, 'term'),
          status: status.short || status.label,
          tone: approved ? 'ok' : 'warn',
          statusKind: approved ? 'ready' : 'draft',
          facts: focus ? [
            `${focus.termLabel || focus.id}: ${shortDate(focus.startDate)} – ${shortDate(focus.endDate)}`,
            `${ArCount.number(termWeeks(focus))} أسبوعًا · ${ArCount.number(lecturesPerWeek())} محاضرات في الأسبوع · ${focus.studyBook || 'بلا كتاب'}`,
            /* ترمات متوازية: كل كتاب بترمه، فالبطاقة تقولهم كلهم بدل واحد */
            ...(parallelTerms().length > 1
              ? [`ترمات متوازية: ${parallelTerms().map(term => `${term.studyBook || 'بلا كتاب'} (${term.termLabel || term.id})`).join(' · ')}`]
              : [])
          ] : ['لا ترم في التقويم'],
          gap: missing ? `${ArCount.label(missing, 'field')} ناقصة قبل الاعتماد` : '',
          lastModifiedAt: unitLastChange('academic')
        };
      }
    },
    {
      id: 'curriculum', num: 2, icon: '📚', title: 'المناهج والمواد',
      desc: 'الكتب والمقررات الدراسية',
      writer: 'أمين الخدمة',
      tabs: [
        { key: 'books', label: 'الكتب الدراسية', icon: '📘' },
        { key: 'curriculum', label: 'المواد الدراسية', icon: '📚' },
        { key: 'curricula', label: 'مناهج الترمات', icon: '🗂️' }
      ],
      state() {
        const subjects = Array.isArray(AppData?.subjects) ? AppData.subjects.filter(s => s && s.retired !== true) : [];
        const focus = currentTerm() || upcomingTerm();
        const inTerm = termSubjects(focus);
        return {
          count: subjects.length,
          countText: ArCount.label(subjects.length, 'subject'),
          status: subjects.length ? 'مكتملة' : 'لم تُعرَّف',
          tone: subjects.length ? 'ok' : 'warn',
          statusKind: subjects.length ? 'ready' : 'attention',
          facts: [
            focus ? `منهج ${focus.termLabel || focus.id}: ${ArCount.label(inTerm.length, 'subject')}` : 'لا ترم في التقويم',
            `المكتبة: ${ArCount.label(subjects.length, 'subject')}`,
            focus?.studyBook ? `الكتاب: ${focus.studyBook}` : 'بلا كتاب مقرر'
          ],
          gap: subjects.length && focus && !inTerm.length ? 'منهج الترم لم يُحدد' : '',
          lastModifiedAt: unitLastChange('curriculum')
        };
      }
    },
    {
      id: 'policies', num: 3, icon: '📜', title: 'السياسات والدرجات',
      desc: 'لائحة التقييم وقواعد النجاح',
      writer: 'الأب الكاهن',
      tabs: [
        { key: 'attendance', label: 'الحضور والغياب', icon: '📋' },
        { key: 'grades', label: 'الدرجات والتقييم', icon: '🎯' },
        { key: 'coursework', label: 'أعمال السنة', icon: '⚡' },
        { key: 'spiritual', label: 'النوتة الروحية', icon: '📔' }
      ],
      state() {
        const status = termStatus();
        const term = currentTerm();
        const values = policyValues(term?.id || termId());
        const approved = status.code === 'approved';
        return {
          count: 4,
          countText: `${ArCount.number(4)} أقسام`,
          status: status.short || status.label,
          tone: approved ? 'ok' : 'warn',
          statusKind: approved ? 'ready' : 'attention',
          facts: [
            `الاعتراف ${ArCount.number(values.confession)} · أهلية الحضور ${ArCount.number(values.minPercent)}٪`,
            `الحضور الجزئي ${ArCount.number(values.partial)}٪ · التأخير: ${ArCount.number(values.delays)} تأخيرات = غياب`,
            term ? (snapshotOf(term.id) ? `لقطة ${term.termLabel || 'الترم'} محفوظة` : 'لا لقطة سياسات محفوظة') : 'لا ترم في التقويم'
          ],
          gap: approved ? '' : 'السياسات غير معتمدة للترم',
          lastModifiedAt: unitLastChange('policies')
        };
      }
    },
    {
      id: 'lists', num: 4, icon: '🧾', title: 'القوائم والبيانات',
      desc: 'القيم المرجعية والنماذج',
      writer: 'أمين الخدمة',
      tabs: [{ key: 'lookups', label: 'القوائم والبيانات', icon: '🧾' }],
      state() {
        const stats = lookupStats();
        return {
          count: stats.active,
          countText: `${ArCount.label(stats.active, 'option')} في ${ArCount.label(stats.lists, 'list')}`,
          status: stats.active ? 'مضبوطة' : 'لم تُعرَّف',
          tone: stats.active ? 'ok' : 'warn',
          statusKind: stats.active ? 'ready' : 'attention',
          facts: [
            `${ArCount.label(stats.lists, 'list')} · ${ArCount.label(stats.active, 'option')}`,
            'الكتب والمواد وحالات القيد والصفات',
            stats.retired ? `${ArCount.label(stats.retired, 'option')} موقوفة` : 'لا قيم موقوفة'
          ],
          gap: stats.retired ? `${ArCount.label(stats.retired, 'option')} موقوفة` : '',
          lastModifiedAt: unitLastChange('lists')
        };
      }
    },
    {
      id: 'service', num: 5, icon: '🏛️', title: 'بيانات الخدمة والكنيسة',
      desc: 'هوية الخدمة وبيانات الكنيسة',
      writer: 'أمين الخدمة — واعتماد الأب الكاهن',
      tabs: [
        { key: 'general', label: 'بيانات الخدمة', icon: '🏛️' },
        { key: 'church', label: 'بيانات الكنيسة', icon: '⛪' },
        { key: 'identity', label: 'الهوية البصرية', icon: '🎨' },
        { key: 'contact', label: 'بيانات التواصل', icon: '📞' },
        { key: 'display', label: 'إعدادات العرض', icon: '🖥️' },
        { key: 'report_access', label: 'صلاحيات التقارير', icon: '🔐' }
      ],
      state() {
        const info = settings().serviceInfo || {};
        const filled = countFilled({ serviceName: info.serviceName, centerName: info.centerName, slogan: info.slogan });
        const display = settings().displaySettings || {};
        return {
          count: filled,
          countText: `${ArCount.ratio(filled, 3, 'field')} مكتملة`,
          status: filled === 3 ? 'مكتملة' : 'ناقصة',
          tone: filled === 3 ? 'ok' : 'warn',
          statusKind: filled === 3 ? 'ready' : 'attention',
          facts: [
            `اسم الخدمة: ${info.serviceName || 'لم يُكتب'}`,
            `اللغة والاتجاه: ${display.language || 'العربية'} · ${display.timezone || 'توقيت الجهاز'}`,
            `الشعار: ${info.slogan || 'لم يُكتب'}`
          ],
          gap: filled === 3 ? '' : `${ArCount.label(3 - filled, 'field')} ناقصة`,
          lastModifiedAt: unitLastChange('service')
        };
      }
    },
    {
      id: 'maintenance', num: 6, icon: '🛡️', title: 'النسخ الاحتياطي والاستعادة',
      desc: 'التصدير والاستيراد والاستعادة',
      writer: 'الأب الكاهن',
      tabs: [{ key: 'backup', label: 'النسخ الاحتياطي والاستعادة', icon: '🛡️' }],
      door: { label: 'لوحة المطور', open: () => { if (typeof State !== 'undefined') State.setTab('developer_panel'); } },
      state() {
        const backupAt = lastBackupAt();
        const ageDays = backupAt ? Math.floor((Date.now() - Date.parse(backupAt)) / 86400000) : null;
        const fresh = ageDays !== null && ageDays <= 7;
        return {
          count: 0,
          countText: 'أدواتها هنا',
          status: maintenanceMode() ? 'وضع الصيانة مفعّل' : 'طبيعي',
          tone: fresh ? 'ok' : 'warn',
          statusKind: fresh ? 'ready' : 'backup',
          facts: [
            backupAt ? `آخر نسخة كاملة: ${shortDate(backupAt)}` : 'لا نسخة مسجَّلة على هذا الجهاز',
            backupAt ? `منذ ${ArCount.number(ageDays)} يومًا` : 'النسخة الأولى لم تُؤخذ بعد',
            maintenanceMode() ? 'وضع الصيانة مفعّل' : 'لا وضع صيانة'
          ],
          gap: fresh ? '' : 'نسخة احتياطية حديثة مطلوبة',
          lastModifiedAt: unitLastChange('maintenance')
        };
      }
    }
  ];

  const visibleUnits = () => UNITS.filter(canSee);
  const unitByTab = key => visibleUnits().find(unit => unit.tabs.some(tab => tab.key === key)) || null;
  const unitById = id => visibleUnits().find(unit => String(unit.id) === String(id)) || null;
  const unitOfTabKey = key => UNITS.find(unit => unit.tabs.some(tab => tab.key === key)) || null;

  /* ---------------- القراءة من البيانات للرأس والملخصات ---------------- */
  function notices() {
    const out = [];
    const status = termStatus();
    if (status.code !== 'approved' && status.code !== 'scheduled') {
      out.push({ tone: 'danger', unit: 'academic', title: 'سياسات الترم الحالي غير معتمدة', text: status.label });
    }
    const stats = lookupStats();
    if (stats.retired) out.push({ tone: 'warn', unit: 'lists', title: 'قيم موقوفة في القوائم', text: `${stats.retired} قيمة موقوفة` });
    if (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.pendingFor === 'function') {
      const pending = SettingsDraft.pendingFor(user()).length;
      if (pending) out.push({ tone: 'info', unit: 'policies', title: 'تعديلات إعدادات بانتظار قرار', text: `${pending} طلبًا` });
    }
    return out;
  }

  function recentLogs() {
    const logs = (typeof AppData !== 'undefined' && Array.isArray(AppData.logs)) ? AppData.logs : [];
    return logs.slice(-6).reverse();
  }

  function lastApproval() {
    const drafts = (typeof AppData !== 'undefined' && Array.isArray(AppData.settingsDrafts)) ? AppData.settingsDrafts : [];
    const approved = drafts.filter(item => item && item.status === 'approved').sort((a, b) => String(b.decidedAt || '').localeCompare(String(a.decidedAt || '')))[0];
    return approved ? { label: approved.label || approved.key, by: approved.decidedBy || '—', at: approved.decidedAt || '' } : null;
  }

  const lastChange = () => ({ at: updatedAt() });

  /* ---------------- رأس الشاشة ---------------- */
  function screenHead() {
    if (isPriest()) return null;
    const active = (typeof State !== 'undefined') ? State.getDashTab('system_tab', CENTRE_TAB) : CENTRE_TAB;
    const unit = active && active !== CENTRE_TAB && active !== ADVANCED_TAB ? unitOfTabKey(active) : null;
    if (unit) {
      return { title: unit.title, subtitle: `${unit.desc} · ${unit.writer || ''}`.trim(), actionsHtml: '' };
    }
    const info = settings().serviceInfo || {};
    const term = currentTerm();
    const batch = (typeof AcademicBatches !== 'undefined' && typeof AcademicBatches.ofTerm === 'function' && term)
      ? AcademicBatches.ofTerm(term.id) : null;
    const meta = [info.serviceName || 'خدمة إعداد الخدام', batch?.name || term?.academicYear || ''].filter(Boolean).join(' · ');
    return {
      title: 'مركز الإعدادات',
      subtitle: meta || `${visibleUnits().length} أقسام · كل قيمة في مكان واحد`,
      actionsHtml: ''
    };
  }

  /* ---------------- السطح: كروت الأقسام الستة ----------------
     كل كرت يقول حالته بلون، وحقائق القسم في سطرين، وما ينقصه، وآخر تعديل
     عليه من سجل العمليات، وباب الدخول. البطاقة نفسها باب. */
  function safeState(unit) {
    try { return unit.state() || {}; }
    catch { return { count: 0, countText: '—', status: 'غير متاح', tone: 'muted', statusKind: 'attention', facts: [] }; }
  }

  const STATUS_META = {
    ready: { label: 'جاهز', chip: 'ok' },
    draft: { label: 'مسودة', chip: 'gold' },
    attention: { label: 'يحتاج تنبيه', chip: 'bad' },
    backup: { label: 'يحتاج نسخة', chip: 'warn' }
  };

  function renderUnitCard(unit) {
    const state = safeState(unit);
    const kind = STATUS_META[state.statusKind] ? state.statusKind : (state.tone === 'ok' ? 'ready' : 'draft');
    const meta = STATUS_META[kind];
    const facts = (state.facts || []).filter(Boolean);
    const when = state.lastModifiedAt ? `آخر تعديل ${shortDate(state.lastModifiedAt)}` : 'لا تغيير مسجَّل';
    return `<div class="card unit-card-v2 unit-${kind}" onclick="SettingsCentre.openUnit('${unit.id}')">
      <div class="unit-top">
        <div class="card-title unit-card-title">${unitIcon(unit.icon)} ${esc(unit.title)}</div>
        <div class="num-badge">${unit.num}</div>
        <span class="chip ${meta.chip}">${meta.label}</span>
      </div>
      <div class="unit-lines">
        ${facts.map(line => `<div class="line"><span class="sub-note">${esc(line)}</span></div>`).join('')}
      </div>
      ${state.gap ? `<div class="unit-gap">${esc(state.gap)}</div>` : ''}
      <div class="unit-card-foot">
        <span class="unit-when">${esc(when)}</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();SettingsCentre.openUnit('${unit.id}')">افتح القسم ←</button>
        ${unit.door && typeof isDeveloper === 'function' && isDeveloper()
          ? `<button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();SettingsCentre.openUnit('${unit.id}')">افتح ${esc(unit.door.label)} ←</button>`
          : ''}
      </div>
    </div>`;
  }

  function proposeCard() {
    if (typeof SettingsDraft === 'undefined' || typeof SettingsDraft.renderPanel !== 'function') return '';
    const pending = typeof SettingsDraft.pendingFor === 'function' ? SettingsDraft.pendingFor(user()).length : 0;
    return `<div class="card mb-2">
      <div class="card-title">تعديلات بانتظار قرار</div>
      <div class="gold-line"></div>
      <div class="mt-2"><span class="chip ${pending ? 'ok' : 'navy'}">${pending ? `${pending} طلب` : 'لا طلبات'}</span></div>
      <div class="mt-2">${SettingsDraft.renderPanel(user())}</div>
    </div>`;
  }

  /* عدد الأقسام التي تحتاج انتباهًا: الصيغة تتبع العدد، فلا «قسمان تحتاج» */
  function sectionAttentionLabel(count) {
    const n = Math.max(0, Math.trunc(Number(count) || 0));
    if (!n) return 'كل الأقسام جاهزة';
    if (n === 1) return 'قسم واحد يحتاج انتباه';
    if (n === 2) return 'قسمان يحتاجان انتباه';
    if (n <= 10) return `${ArCount.number(n)} أقسام تحتاج انتباه`;
    return `${ArCount.number(n)} قسمًا تحتاج انتباه`;
  }

  /* شريط الحالة: عدد الأقسام التي تحتاج انتباهًا، وموضع الترم — قبل الكروت */
  function statusStrip() {
    const units = visibleUnits();
    const attention = units.filter(unit => {
      const state = safeState(unit);
      return state.statusKind && state.statusKind !== 'ready';
    });
    const status = termStatus();
    return `<div class="settings-status-strip">
      <span class="chip ${attention.length ? 'warn' : 'ok'}">${sectionAttentionLabel(attention.length)}</span>
      <span class="chip ${status.code === 'approved' ? 'ok' : 'gold'}">${esc(status.label)}</span>
      <span class="spacer"></span>
      <div class="settings-search-wrap settings-toolbar-search">
        <input type="search" id="settingsQuickSearch" class="settings-search-input" data-no-dirty="1" placeholder="ابحث عن إعداد…" oninput="SettingsCentre.filterSearch(this.value)">
        <div id="settingsQuickResults" class="settings-search-results hidden"></div>
      </div>
    </div>`;
  }

  /* شريط تنبيه واحد: أهم ما يمنع بدء التشغيل، ومعه باب استكماله */
  function alertBand() {
    const list = notices();
    if (!list.length) return '';
    const first = list[0];
    const rest = list.length - 1;
    return `<div class="v5-alert">
      <div class="v5-alert-body">
        <div class="t">${esc(first.title)}</div>
        <div class="d">${esc(first.text)}${rest ? ` · و${rest === 1 ? 'تنبيه آخر' : `${ArCount.number(rest)} تنبيهات أخرى`} في الأقسام المعلَّمة` : ''}</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick="SettingsCentre.openUnit('${first.unit}')">استكمل</button>
    </div>`;
  }

  function changesCard() {
    const changes = recentLogs();
    const approval = lastApproval();
    const rows = changes.map(log => `<div class="line">
      <span>${esc(log.action || '—')}</span>
      <b>${esc(log.user || '—')} · ${esc(shortDate(log.timestamp))}</b>
    </div>`).join('');
    return `<div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${unitIcon('🕓')} آخر التغييرات على الإعدادات</div>
          <div class="card-note">${approval ? `آخر اعتماد: ${esc(approval.label)} — ${esc(approval.by)} · ${esc(shortDate(approval.at))}` : 'لا اعتماد مسجَّل بعد'}</div>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="SettingsCentre.openChangesLog()">كل التغييرات ←</button>
      </div>
      <div class="gold-line"></div>
      ${rows ? `<div class="lines">${rows}</div>` : '<div class="info-msg">لا تعديلات مسجَّلة.</div>'}
    </div>`;
  }

  /* السطح المتقدم: كل الأقسام */
  function renderAdvanced() {
    const units = visibleUnits();
    return `
      ${statusStrip()}
      ${alertBand()}
      <div class="grid3 settings-units-grid">
        ${units.map(unit => renderUnitCard(unit)).join('')}
      </div>
      <div class="mt-2">${changesCard()}</div>
      ${proposeCard()}`;
  }

  /* سجل التغيير الكامل في مركز التقارير، وإن لم يكن للدور باب إليه يُقال ذلك */
  function openChangesLog() {
    if (typeof State === 'undefined') return;
    if (typeof ChangeLog === 'undefined') { toast('سجل التغيير غير محمَّل', 'error'); return; }
    State.setDashTab('reports_tab', 'change_log');
    State.setTab('reports');
  }

  /* سطح الأب الكاهن: قراراته أولًا، ثم الأقسام */
  function decisions() {
    const out = [];
    if (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.pendingFor === 'function') {
      SettingsDraft.pendingFor(user()).slice(0, 5).forEach(item => {
        out.push({
          title: item.label || item.key,
          why: item.proposedBy || '—',
          detail: typeof item.value === 'object' ? 'قيمة مقترحة' : String(item.value),
          action: `SettingsDraft.approve('${item.id}')`,
          actionLabel: 'اعتماد'
        });
      });
    }
    if (typeof ApprovalCenter !== 'undefined' && typeof ApprovalCenter.getPendingRequests === 'function') {
      ApprovalCenter.getPendingRequests().slice(0, 5).forEach(request => {
        out.push({
          title: request.operationLabel || 'طلب اعتماد',
          why: request.requesterName || '—',
          detail: request.senderUnit || '',
          action: `State.setTab('approvals')`,
          actionLabel: 'مراجعة'
        });
      });
    }
    return out;
  }

  function renderPriestSurface() {
    const list = decisions();
    const body = list.length
      ? list.map(item => `<div class="notice-item notice-info">
          <div class="notice-title">${esc(item.title)}</div>
          <div class="notice-text">${esc(item.why)} — ${esc(item.detail)}</div>
          <button type="button" class="btn btn-primary btn-sm" onclick="${item.action}">${esc(item.actionLabel)}</button>
        </div>`).join('')
      : '<div class="info-msg">لا قرارات مطلوبة الآن.</div>';
    return `
      <div class="card mb-2">
        <div class="card-title">⚖️ ما يحتاج قرارك ${typeof helpLink === 'function' ? helpLink('staff-settings') : ''}</div>
        <div class="gold-line"></div>
        <div class="mt-2">${body}</div>
      </div>
      ${statusStrip()}
      <div class="grid3 settings-units-grid">
        ${visibleUnits().map(unit => renderUnitCard(unit)).join('')}
      </div>
      <div class="mt-2">${changesCard()}</div>`;
  }

  /* ---------------- الوحدة: تاباتها ومحتواها ---------------- */
  function renderTabBody(key) {
    if (key === 'term') {
      if (typeof SettingsAcademic !== 'undefined') return SettingsAcademic.render();
    }
    if (key === 'schedule' && typeof ExamScheduleUI !== 'undefined') return ExamScheduleUI.renderPanel();
    if (['books', 'curriculum', 'curricula'].includes(key) && typeof SettingsCurriculum !== 'undefined') return SettingsCurriculum.render(key);
    if (key === 'grades' && typeof SettingsPoliciesUnit !== 'undefined') {
      /* الأهلية وقواعد الحساب محتواهم كامل جوه «الدرجات»، مش تابين مستقلين */
      return SettingsPoliciesUnit.renderMany(['grades', 'eligibility', 'calculation']);
    }
    if (['attendance', 'coursework', 'spiritual'].includes(key) && typeof SettingsPoliciesUnit !== 'undefined') return SettingsPoliciesUnit.render(key);
    if (key === 'lookups' && typeof SettingsLists !== 'undefined') return SettingsLists.render();
    if (['general', 'church', 'identity', 'contact', 'display'].includes(key) && typeof SettingsService !== 'undefined') return SettingsService.render(key);
    if (key === 'backup' && typeof SettingsBackupUnit !== 'undefined') {
      /* تاب واحد فيه النسخ الكامل والجزئي والسجل والاستعادة والاستيراد والتصدير */
      return ['backup', 'log', 'restore', 'import', 'export'].map(panel => SettingsBackupUnit.render(panel)).join('');
    }
    if (key === 'report_access' && typeof renderSystemTabBody === 'function') return renderSystemTabBody(key);
    /* الشاشة القديمة تبقى fallback حين لا يكون تاب الوحدة الجديد محمّلًا */
    if (typeof renderSystemTabBody === 'function') return renderSystemTabBody(key);
    return '';
  }

  function renderUnitShell(unit, activeTab) {
    const tab = unit.tabs.find(item => item.key === activeTab) || unit.tabs[0];
    const tabs = unit.tabs.length > 1
      ? `<div class="tabs nested-tabs">${unit.tabs.map(item => `<button class="${item.key === tab.key ? 'active' : ''}" onclick="SettingsCentre.openTab('${item.key}')">${item.icon || ''} ${esc(item.label)}</button>`).join('')}</div>`
      : '';
    return `
      <div class="settings-breadcrumb">
        <button type="button" class="link-btn" onclick="SettingsCentre.back()">← مركز الإعدادات</button>
        <span class="sep">/</span>
        <span class="badge badge-gold">${unit.num}</span>
        <strong>${esc(unit.title)}</strong>
        ${unit.writer ? `<span class="badge badge-info">✍️ ${esc(unit.writer)}</span>` : ''}
      </div>
      ${tabs}
      <div class="settings-search-wrap mb-2">
        <input type="search" id="settingsQuickSearch" class="settings-search-input" data-no-dirty="1" placeholder="ابحث عن إعداد آخر…" oninput="SettingsCentre.filterSearch(this.value)">
        <div id="settingsQuickResults" class="settings-search-results hidden"></div>
      </div>
      <div class="tab-content" id="systemTabBody" oninput="SettingsCentre.onBodyInput(event)" onchange="SettingsCentre.onBodyInput(event)">${renderTabBody(tab.key)}</div>
      <div id="settingsDirtyBar" class="settings-dirty-bar ${_dirty ? '' : 'hidden'}">
        <span>⚠️ تعديلات غير محفوظة — احفظ من داخل القسم قبل المغادرة.</span>
        <button type="button" class="btn btn-sm btn-outline" onclick="SettingsCentre.discardChanges()">↺ تراجع</button>
      </div>`;
  }

  function render() {
    const active = (typeof State !== 'undefined') ? State.getDashTab('system_tab', CENTRE_TAB) : CENTRE_TAB;
    const wrap = html => `<div id="settingsCentreRoot" class="settings-centre-root">${html}</div>`;
    let unit = null;
    let html;
    if (!active || active === CENTRE_TAB) html = isPriest() ? renderPriestSurface() : renderAdvanced();
    else if (active === ADVANCED_TAB) html = renderAdvanced();
    else {
      unit = unitOfTabKey(active);
      html = unit ? renderUnitShell(unit, active) : renderAdvanced();
    }
    setTimeout(() => {
      const host = document.getElementById('settingsCentreRoot');
      if (!host) return;
      /* الشرح الطويل يُشال من شاشات الأقسام، و«؟» تتحط على كل عنوان في كل شاشة */
      if (unit) stripLongProse(host);
      decorateSectionHelp(host, unit ? active : 'staff-settings');
    }, 0);
    return wrap(html);
  }

  /* ---------------- «؟» على كل عنوان، ومسح الشرح الطويل ---------------- */
  const SECTION_TOPICS = {
    term: 'settings-term', schedule: 'settings-schedule', books: 'staff-settings', curriculum: 'staff-settings',
    curricula: 'settings-term', attendance: 'settings-policies', grades: 'settings-policies', coursework: 'staff-settings',
    spiritual: 'settings-policies', lookups: 'staff-settings',
    general: 'staff-settings', church: 'staff-settings', identity: 'staff-settings', contact: 'staff-settings',
    display: 'staff-settings', report_access: 'staff-settings', backup: 'staff-settings'
  };

  function decorateSectionHelp(root, topicId) {
    if (!root || typeof helpLink !== 'function') return;
    const topic = topicId && SECTION_TOPICS[topicId] ? SECTION_TOPICS[topicId] : 'staff-settings';
    root.querySelectorAll('h2, h3, .section-header, .card-title, .notices-head').forEach(heading => {
      if (heading.querySelector('.help-link')) return;
      if (heading.closest('.settings-breadcrumb')) return;
      heading.insertAdjacentHTML('beforeend', ' ' + helpLink(topic));
    });
  }

  function stripLongProse(root) {
    if (!root) return;
    const PROSE = 'p, .info-msg, .text-muted, .settings-note, .settings-desc, blockquote';
    const KEEP = /^(⚠️|⛔|تنبيه|تحذير|لا يمكن|ممنوع)/;
    root.querySelectorAll(PROSE).forEach(node => {
      if (node.querySelector('input, select, textarea, table, form, button:not(.help-link)')) return;
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || KEEP.test(text)) return;
      if (text.length > 45) node.remove();
    });
    root.querySelectorAll('div').forEach(node => {
      if (node.children.length) return;
      if (node.closest('table, .table-wrap, .settings-breadcrumb, .stat-card, .badge')) return;
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || KEEP.test(text)) return;
      if (text.length > 60) node.remove();
    });
  }

  /* ---------------- البحث: نتائجه هي التابات نفسها ---------------- */
  const SEARCH_WORDS = {
    term: { desc: 'الترم والدفعات والأسابيع', keywords: 'ترم ترمات دفعة اسابيع محاضرات تاريخ' },
    schedule: { desc: 'جدول امتحانات كل ترم وكتاب', keywords: 'جدول امتحان امتحانات مواد مدة تخلفات' },
    books: { desc: 'الكتب الدراسية ودوراتها', keywords: 'كتاب كتب دورة مقرر' },
    curriculum: { desc: 'المواد وأسئلتها وأوزانها', keywords: 'مادة مواد منهج اسئلة مسابقة' },
    curricula: { desc: 'منهج كل ترم ومواده', keywords: 'منهج مناهج ترم استبعاد مكتبة' },
    attendance: { desc: 'نسب الحضور والغياب والتأخير', keywords: 'حضور غياب تاخير نسبة' },
    grades: { desc: 'أوزان الدرجات والتقييمات والأهلية وقواعد الحساب', keywords: 'درجات وزن تقييم مجموع اهلية نجاح تقدير استكمال حساب اسابيع محاضرات لاصدار' },
    coursework: { desc: 'بنود أعمال السنة والبونص', keywords: 'اعمال سنة بونص مزامير' },
    spiritual: { desc: 'النوتة الروحية والاعتراف والتناول', keywords: 'نوتة روحية اعتراف تناول' },

    lookups: { desc: 'القوائم المنسدلة وقيمها', keywords: 'قائمة قوائم خيارات' },
    general: { desc: 'اسم الخدمة والمركز والشعار', keywords: 'خدمة مركز شعار' },
    church: { desc: 'اسم الكنيسة والإيبارشية', keywords: 'كنيسة ايبارشية' },
    identity: { desc: 'الشعار المصور والنص التعريفي', keywords: 'شعار هوية صورة' },
    contact: { desc: 'الهاتف والبريد والعنوان', keywords: 'هاتف بريد عنوان' },
    display: { desc: 'اللغة والاتجاه والمنطقة الزمنية', keywords: 'عرض لغة اتجاه' },
    report_access: { desc: 'من يطبع التقارير ويطلع عليها', keywords: 'تقارير صلاحية طباعة' },
    backup: { desc: 'نسخة كاملة أو جزئية وسجلها والاستعادة والاستيراد والتصدير', keywords: 'نسخ احتياطي استعادة سجل تصدير اكسل pdf استيراد نموذج دارسين' }
  };

  function searchIndex() {
    return visibleUnits().flatMap(unit => unit.tabs.map(tab => {
      const words = SEARCH_WORDS[tab.key] || {};
      return {
        unit: unit.id,
        tab: tab.key,
        title: tab.label,
        unitTitle: unit.title,
        hay: [tab.label, unit.title, unit.desc, words.desc || '', words.keywords || ''].join(' ')
      };
    }));
  }

  function filterSearch(value) {
    const host = document.getElementById('settingsQuickResults');
    if (!host) return;
    const query = String(value || '').trim();
    if (query.length < 2) { host.classList.add('hidden'); host.innerHTML = ''; return; }
    const hits = searchIndex().filter(item => item.hay.includes(query)).slice(0, 8);
    host.innerHTML = hits.length
      ? hits.map(item => `<button type="button" class="settings-search-item" onclick="SettingsCentre.openUnitAt('${item.unit}','${item.tab}')">
          <strong>${esc(item.title)}</strong><small>${esc(item.unitTitle)}</small></button>`).join('')
      : '<div class="settings-search-empty">لا نتيجة</div>';
    host.classList.remove('hidden');
  }

  /* ---------------- التنقل ---------------- */
  function openUnitAt(id, tabKey) {
    const unit = unitById(id) || UNITS.find(item => String(item.id) === String(id));
    if (!unit) return;
    if (!confirmLeaveIfDirty()) return;
    openTab(unit.tabs.some(tab => tab.key === tabKey) ? tabKey : unit.tabs[0].key);
  }

  function openTab(key) {
    if (typeof State === 'undefined') return;
    if (!confirmLeaveIfDirty()) return;
    clearDirty();
    State.setDashTab('system_tab', key);
    if (typeof renderApp === 'function') renderApp();
  }

  function openUnit(id) {
    const unit = unitById(id) || UNITS.find(item => String(item.id) === String(id));
    if (!unit) return;
    if (unit.door && !unit.tabs.length) { unit.door.open(); return; }
    openTab(unit.tabs[0].key);
  }

  function openAdvanced() { openTab(ADVANCED_TAB); }
  function back() { openTab(CENTRE_TAB); }

  /* ---------------- حالة التعديل غير المحفوظ ---------------- */
  let _dirty = false;
  let _pendingImpactConfirm = null;

  function markDirty() {
    _dirty = true;
    const bar = document.getElementById('settingsDirtyBar');
    if (bar) bar.classList.remove('hidden');
  }
  function clearDirty() {
    _dirty = false;
    const bar = document.getElementById('settingsDirtyBar');
    if (bar) bar.classList.add('hidden');
  }
  function discardChanges() {
    clearDirty();
    if (typeof renderApp === 'function') renderApp();
  }
  function confirmLeaveIfDirty() {
    if (!_dirty) return true;
    if (typeof confirm === 'function' && !confirm('لديك تعديلات غير محفوظة. تترك القسم؟')) return false;
    clearDirty();
    return true;
  }
  function onBodyInput() { markDirty(); }

  /* ---------------- معاينة تأثير التعديل قبل الحفظ (تستدعيها الشاشة القديمة) ---------------- */
  function confirmImpact({ title = 'معاينة تأثير التعديل', items = [], affected = [], requiresApproval = false, onConfirm } = {}) {
    if (typeof showModal !== 'function') { if (typeof onConfirm === 'function') onConfirm(); return; }
    _pendingImpactConfirm = typeof onConfirm === 'function' ? onConfirm : null;
    const rows = items.length
      ? `<div class="table-wrap mt-2"><table><thead><tr><th>الإعداد</th><th>الحالي</th><th>الجديد</th></tr></thead><tbody>
          ${items.map(it => `<tr><td style="font-weight:600">${esc(it.label)}</td><td>${esc(it.from)}</td><td><strong>${esc(it.to)}</strong></td></tr>`).join('')}
        </tbody></table></div>`
      : '<div class="info-msg mt-2">لا فروقات عن القيم المحفوظة.</div>';
    const impact = affected.length
      ? `<div class="mt-2"><strong>ما يتأثر:</strong> ${affected.map(a => `<span class="badge badge-info">${esc(a)}</span>`).join(' ')}</div>`
      : '';
    const approval = requiresApproval
      ? '<div class="notice-item notice-warn mt-2"><div class="notice-title">مسار الاعتماد</div><div class="notice-text">هذا الإعداد يمسّ نتيجة دارس، ولا يُطبَّق قبل اعتماد الأب الكاهن.</div></div>'
      : '';
    showModal(`<h3>${esc(title)}</h3>${rows}${impact}${approval}
      <div class="modal-actions mt-2">
        <button type="button" class="btn btn-gold" onclick="SettingsCentre.runConfirmedImpact()">تأكيد الحفظ</button>
        <button type="button" class="btn btn-outline" onclick="SettingsCentre.cancelImpact()">إلغاء</button>
      </div>`);
  }

  function runConfirmedImpact() {
    const fn = _pendingImpactConfirm;
    _pendingImpactConfirm = null;
    if (typeof closeModal === 'function') closeModal();
    if (typeof fn === 'function') fn();
  }

  function cancelImpact() {
    _pendingImpactConfirm = null;
    if (typeof closeModal === 'function') closeModal();
  }

  return {
    CENTRE_TAB, render, renderLanding: renderAdvanced, renderAdvanced, renderPriestSurface, screenHead,
    renderTabBody, renderUnitShell, openUnit, openUnitAt, openTab, back, openAdvanced,
    filterSearch, searchIndex, notices, recentLogs, lastApproval, lastChange, termStatus, currentTerm, termPhase, decisions,
    openChangesLog, unitLastChange,
    onBodyInput, markDirty, clearDirty, discardChanges,
    confirmImpact, runConfirmedImpact, cancelImpact,
    units: () => UNITS.slice(), unitById, unitByTab
  };
})();
