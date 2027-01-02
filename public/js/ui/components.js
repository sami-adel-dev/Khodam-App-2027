/* ============================================================
   V4.0 — المكوّنات المشتركة
   كل شاشة تُبنى من هذه المكوّنات، فلا تتكرر الأنماط في كل ملف:
   رأس الصفحة، المؤشرات، شريط الأدوات، الحبّات، التحكم المقسّم،
   الجدول، وتذييل العدد. الملف عرضٌ فقط: لا يقرأ ولا يكتب بيانات.
   ============================================================ */
const UI = (() => {
  const esc = value => (typeof Helpers !== 'undefined'
    ? Helpers.escapeHtml(String(value ?? ''))
    : String(value ?? ''));

  /* زر واحد في لغة V4.0: الأساسي نبيتي وواحد في الشاشة، والباقي ثانوي أو خفيف. */
  function button({ label, icon = '', variant = 'ghost', size = 'sm', onClick = '', title = '', disabled = false }) {
    const cls = ['btn', `btn-${variant}`, size === 'lg' ? 'btn-lg' : size === 'md' ? '' : 'btn-sm'].filter(Boolean).join(' ');
    const attrs = [
      `type="button"`,
      `class="${cls}"`,
      onClick ? `onclick="${onClick}"` : '',
      title ? `title="${esc(title)}"` : '',
      disabled ? 'disabled' : ''
    ].filter(Boolean).join(' ');
    const iconHtml = icon ? (typeof navIconHtml === 'function' ? navIconHtml(icon) : `<span aria-hidden="true">${icon}</span>`) : '';
    return `<button ${attrs}>${iconHtml ? `<span class="btn-ico">${iconHtml}</span>` : ''}${esc(label)}</button>`;
  }

  /* أيقونة إجراء في صف الجدول: رسم واحد وحجم واحد لكل الصفوف، والاسم في
     title وaria-label فلا يضيع على قارئ الشاشة. الفعل نفسه هو الذي كان نصًّا. */
  const ACTION_PATHS = {
    open: '<path d="M4 5.5h6.2l1.8 2.2H20V19H4z"/>',
    view: '<path d="M2.5 12S6.2 6.6 12 6.6 21.5 12 21.5 12 17.8 17.4 12 17.4 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
    delete: '<path d="M5 7h14"/><path d="M9.5 7V5h5v2"/><path d="M7 7l1 12h8l1-12"/><path d="M10.5 10.5v5.5"/><path d="M13.5 10.5v5.5"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="7" rx="2"/><path d="M7 16h10v4H7z"/>',
    archive: '<rect x="4" y="4.5" width="16" height="4" rx="1"/><path d="M6 8.5V19h12V8.5"/><path d="M10 12.5h4"/>',
    restore: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4 4.5v4h4"/>',
    approve: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    review: '<circle cx="10.5" cy="10.5" r="6"/><path d="M20 20l-4-4"/><path d="M8 10.5l1.8 1.8 3.2-3.3"/>',
    reject: '<path d="M6.5 6.5l11 11"/><path d="M17.5 6.5l-11 11"/>',
    add: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    history: '<path d="M5 5h14v14H5z"/><path d="M9 9h6"/><path d="M9 12.5h6"/><path d="M9 16h3"/>',
    up: '<path d="M12 19V5"/><path d="M6.5 10.5L12 5l5.5 5.5"/>',
    down: '<path d="M12 5v14"/><path d="M6.5 13.5L12 19l5.5-5.5"/>',
    key: '<circle cx="8.5" cy="12" r="3.4"/><path d="M12 12h8"/><path d="M17 12v3"/>',
    download: '<path d="M12 4v10.5"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4.5v4h-4"/>',
    open_link: '<path d="M13 5h6v6"/><path d="M19 5l-8 8"/><path d="M11 5H5v14h14v-6"/>'
  };
  /* حجم اللمس 44px، والرسم 18px داخله، فالصف يبقى مقروءًا والهدف سهل. */
  function iconAction({ name = 'open', label, onClick = '', tone = '', disabled = false }) {
    const body = ACTION_PATHS[name] || ACTION_PATHS.open;
    const attrs = [
      'type="button"',
      `class="btn-icon${tone ? ` ${tone}` : ''}"`,
      onClick ? `onclick="${onClick}"` : '',
      `title="${esc(label)}"`,
      `aria-label="${esc(label)}"`,
      disabled ? 'disabled' : ''
    ].filter(Boolean).join(' ');
    return `<button ${attrs}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg></button>`;
  }

  /* أربع بطاقات أرقام: الرقم كبير والتسمية تحته، كما في الشاشات المرسومة. */
  function stats(items = [], attrs = '') {
    const cells = items.filter(Boolean).map(item =>
      `<div class="stat"><div class="n">${esc(item.value)}</div><div class="l">${esc(item.label)}</div></div>`).join('');
    return cells ? `<div class="stats"${attrs ? ` ${attrs}` : ''}>${cells}</div>` : '';
  }

  /* حبّة حالة أو تصنيف. تُبنى span للعرض، وbutton إذا كان لها فعل. */
  function chip({ label, tone = '', active = false, onClick = '', title = '' }) {
    const cls = ['chip', tone, active ? 'on' : ''].filter(Boolean).join(' ');
    if (!onClick) return `<span class="${cls}">${esc(label)}</span>`;
    return `<button type="button" class="${cls}" onclick="${onClick}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  }

  /* حالة الدارس: النص من مصدره في Helpers، واللون من ألوان الحالات في التصميم. */
  const STATUS_TONES = {
    'نشط': 'ok',
    'ناجح': 'navy',
    'راسب': 'bad',
    'مؤجل': 'warn',
    'منقطع': '',
    'عائد': 'navy',
    'مستكمل': 'navy',
    'خريج': 'gold',
    'مستمع': 'warn'
  };
  function statusChip(status) {
    const meta = typeof Helpers !== 'undefined' && typeof Helpers.getStudentStatusMeta === 'function'
      ? Helpers.getStudentStatusMeta(status)
      : [null, status || 'نشط', null];
    return chip({ label: meta[1], tone: STATUS_TONES[status] ?? '' });
  }

  /* حالة قيمة إعداد (التحسين 03): النص والأيقونة تحملان المعنى، واللون مساند فقط.
     المصدر والحالة وصفان مستقلان يُعرضان معًا، وتوصيفهما من ValueState لا من الشاشة.
     الشارة role=img باسم كامل: فقارئ الشاشة يسمع «الحالة: …» مرة واحدة، لا رمزًا وجهًا. */
  function valueBadge({ source, state, title = '' }) {
    const badge = state
      ? `<span class="value-badge vs-${esc(state.tone || 'muted')}" role="img" aria-label="الحالة: ${esc(state.label)}${state.hint ? ` — ${esc(state.hint)}` : ''}"${title ? ` title="${esc(title)}"` : ''}><span aria-hidden="true">${esc(state.icon || '')} ${esc(state.label)}</span></span>`
      : '';
    const src = source
      ? `<span class="value-src" role="img" aria-label="المصدر: ${esc(source.label)}${source.hint ? ` — ${esc(source.hint)}` : ''}"><span aria-hidden="true">${esc(source.icon || '')} ${esc(source.label)}</span></span>`
      : '';
    return [src, badge].filter(Boolean).join(' ');
  }

  /* شارة حالة ترم من النموذج الموحد. إن لم يكن النموذج محمّلًا (سياق اختبار معزول)
     رُجع البديل كما هو، فلا تصنع الشاشة مصدرًا ثانيًا لنص الحالة. */
  function termStateBadge(termId, fallback = '') {
    const state = (typeof ValueState !== 'undefined' && typeof ValueState.stateOfTerm === 'function')
      ? ValueState.stateOfTerm(termId) : null;
    return state ? valueBadge({ state }) : fallback;
  }

  /* حقل قراءة فقط لقيمة محسوبة أو موروثة: القيمة ظاهرة، وسبب الحساب معها،
     ولا يُبنى منه حقل إدخال في أي شاشة. */
  function valueField({ label, value, source, state, reason = '', attrs = '' }) {
    return `<div class="value-field"${attrs ? ` ${attrs}` : ''}>
      <span class="vf-label">${esc(label)}</span>
      <span class="vf-value">${esc(value)}</span>
      ${valueBadge({ source, state })}
      ${reason ? `<small class="vf-reason">${esc(reason)}</small>` : ''}
    </div>`;
  }

  /* مفتاح حالات القيم: مطويّ افتراضيًا حتى لا يزدحم الرأس، وحالاته وترتيبها من ValueState */
  function valueLegend(codes) {
    const vs = typeof ValueState !== 'undefined' ? ValueState : null;
    if (!vs) return '';
    const wanted = Array.isArray(codes) && codes.length ? codes : vs.LEGEND_STATES;
    const items = wanted.map(code => vs.STATES[code]).filter(Boolean).map(state =>
      `<span class="value-badge vs-${esc(state.tone)}" role="img" aria-label="الحالة: ${esc(state.label)} — ${esc(state.hint)}"><span aria-hidden="true">${esc(state.icon)} ${esc(state.label)}</span></span>`).join('');
    return items ? `<details class="value-legend-box"><summary>مفتاح حالات القيم</summary><div class="value-legend">${items}</div></details>` : '';
  }

  /* شريط أدوات: البحث في حبّة بيضاء، ثم المرشّحات، والباقي يمين الشريط. */
  function toolbar({ search = '', filters = '', trailing = '' }) {
    const filtersHtml = filters ? `<div class="toolbar-filters">${filters}</div>` : '';
    const parts = [search, '<div class="spacer"></div>', filtersHtml, trailing].filter(Boolean).join('');
    return `<div class="toolbar">${parts}</div>`;
  }

  function searchField({ id, value = '', placeholder = 'الاسم أو الكود أو التليفون', oninput = '', label = 'بحث' }) {
    return `<label class="search" for="${id}">
      <svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="${id}" type="search" value="${esc(value)}" placeholder="${esc(placeholder)}" aria-label="${esc(label)}"${oninput ? ` oninput="${oninput}"` : ''}>
    </label>`;
  }

  /* مرشّحات على شكل حبّات: واحدة نشطة في كل مرة. */
  function filterChips({ items = [], active = '', onSelect = key => '' }) {
    return items.filter(Boolean).map(item =>
      chip({ label: item.label, active: item.key === active, onClick: onSelect(item.key) })).join('');
  }

  /* التحكم المقسّم: حاوية واحدة دائرية، والخيار النشط حبّة بيضاء بداخلها. */
  function segmented({ items = [], active = '', onSelect = key => '', size = 'md', className = '' }) {
    const list = items.filter(Boolean);
    if (!list.length) return '';
    const cls = ['seg', size === 'sm' ? 'seg-sm' : '', className].filter(Boolean).join(' ');
    const cells = list.map(item => {
      const on = item.key === active ? ' on' : '';
      return `<button type="button" class="${on.trim()}" onclick="${onSelect(item.key)}">${item.icon ? `<span aria-hidden="true">${item.icon}</span>` : ''}${esc(item.label)}</button>`;
    }).join('');
    return `<div class="${cls}">${cells}</div>`;
  }

  /* رأس الكرت: العنوان وملاحظته، والإجراءات في الطرف الآخر. */
  function cardHead({ title = '', note = '', actions = '' }) {
    return `<div class="card-head">
      <div><div class="card-title">${title}</div>${note ? `<div class="card-note">${esc(note)}</div>` : ''}</div>
      ${actions ? `<div>${actions}</div>` : ''}
    </div>`;
  }



  /* حالة الترم بالنسبة للحضور: قبل البداية، أو جارٍ، أو خارج المتناول.
     عرض فقط: الأرقام تأتي من AttendanceEngine كما هي، ولا يُحسب هنا أي نسبة جديدة. */
  function attendanceTermState() {
    const settings = (typeof AppData !== 'undefined' && AppData.settings) || {};
    const totalWeeks = Number(settings.totalWeeks) || 15;
    if (typeof AttendanceEngine === 'undefined' || typeof AttendanceEngine.termInfo !== 'function') return { started: true, known: false, totalWeeks, alertGate: false };
    const info = AttendanceEngine.termInfo(AttendanceEngine.currentTermKey());
    if (!info.startDate) return { started: true, known: false, totalWeeks, alertGate: false };
    const today = new Date().toISOString().slice(0, 10);
    if (today < info.startDate) return { started: false, known: true, startDate: info.startDate, totalWeeks, alertGate: false };
    const days = Math.floor((new Date(`${today}T00:00:00`) - new Date(`${info.startDate}T00:00:00`)) / 86400000);
    const week = Math.min(totalWeeks, Math.max(1, Math.floor(days / 7) + 1));
    return { started: true, known: true, week, totalWeeks, alertGate: week >= Math.ceil(totalWeeks * 0.65) };
  }

  /* الرقمان اللذان يراهما الدارس: ما حضره مما انعقد، ونسبته من الترم. */
  function attendanceNumbers(studentId) {
    const termState = attendanceTermState();
    if (!termState.started) {
      return { state: 'notStarted', termState, line1: '', line2: '', alert: false };
    }
    const termKey = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function') ? AttendanceEngine.currentTermKey() : '';
    const records = ((typeof AppData !== 'undefined' && AppData.attendance) || []).filter(record => record
      && String(record.studentId) === String(studentId)
      && record.type !== 'visitation'
      && (!record.termId || String(record.termId) === String(termKey))
      && record.status !== 'cancelled');
    const held = records.length;
    const attended = records.filter(record => record.status === 'present' || record.status === 'late').length;
    const absences = records.filter(record => record.status === 'absent').length;
    const summary = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.calculate === 'function')
      ? AttendanceEngine.calculate(AppData.attendance, studentId, termKey)
      : { percentage: 0, held: 0, present: 0 };
    /* لا محاضرات مسجَّلة بعد: لا يُعرض «0 من 0» بجانب نسبة. */
    if (!held) {
      return { state: 'noLectures', termState, held: 0, attended: 0, absences: 0, planned: Number(summary.held) || 0, remaining: 0, percentage: 0, threshold: 65, bestPossible: 0, line1: '', line2: '', alert: false };
    }
    const planned = Number(summary.held) || 0;
    const percentage = Number(summary.percentage) || 0;
    const threshold = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.policy === 'function')
      ? Number(AttendanceEngine.policy().eligibilityPercent) || 65
      : 65;
    const remaining = Math.max(0, planned - held);
    const bestPossible = planned ? Math.round(((attended + remaining) / planned) * 1000) / 10 : 0;
    const outOfReach = planned > 0 && bestPossible < threshold;
    return {
      state: outOfReach ? 'outOfReach' : 'running',
      termState,
      held,
      attended,
      absences,
      planned,
      remaining,
      percentage,
      threshold,
      bestPossible,
      line1: `حضر ${attended} من ${held} محاضرة انعقدت`,
      line2: `نسبتك ${percentage}% من الترم`,
      alert: outOfReach || termState.alertGate
    };
  }

  /* أسماء قصيرة داخل شريط التبويبات: الاسم الكامل يبقى في القائمة الجانبية. */
  const SHORT_TAB_LABELS = {
    active_students: 'الدارسون',
    re_enrollment: 'إعادة القيد',
    students_data: 'بيانات',
    attendance: 'الحضور',
    coursework: 'أعمال السنة',
    spiritual: 'النوتة الروحية',
    exams: 'الامتحانات',
    term_standing: 'أداء الترم',
    term_performance: 'قياس الأداء',
    graduates: 'الخريجون'
  };
  const shortTabLabel = tab => SHORT_TAB_LABELS[tab && tab.key] || (tab ? tab.label : '');

  /* بلوك «سطر لكل رقم»: توزيع أو ملخص، بنفس شكل بطاقات الشاشات. */
  function linesCard({ title = '', note = '', rows = [], footnote = '' }) {
    const list = (rows || []).filter(Boolean);
    return `<div class="card">${cardHead({ title, note })}<div class="gold-line"></div>
      <div class="lines">${list.map(row => `<div class="line"><span>${esc(row.label)}</span><b>${esc(row.value)}</b></div>`).join('')}</div>
      ${footnote ? `<div class="footnote">${esc(footnote)}</div>` : ''}
    </div>`;
  }

  /* بلوك ثلاث خانات: شيب قصير وسطر شرح تحته. */
  function noteGridCard({ title = '', note = '', items = [] }) {
    const list = (items || []).filter(Boolean);
    if (!list.length) return '';
    return `<div class="card plain">${cardHead({ title, note })}<div class="gold-line"></div>
      <div class="grid3">${list.map(item => `<div>${chip({ label: item.chip, tone: item.tone || 'navy' })}${item.note ? `<div class="footnote">${esc(item.note)}</div>` : ''}</div>`).join('')}</div>
    </div>`;
  }

  /* جدول واحد لكل الشاشات: أعمدة بعرض محدد، وكل خلية تحمل اسم عمودها
     لتظهر التسمية على الهاتف حيث يختفي رأس الجدول. */
  function dataTable({ id = '', columns = [], rows = [], emptyText = 'لا توجد بيانات', empty = '', attrs = '' }) {
    if (!rows.length) return empty || `<div class="empty">${esc(emptyText)}</div>`;
    const head = columns.map(column => {
      const width = column.width ? ` style="width:${column.width}"` : '';
      return `<th${width}>${column.html ? column.html : esc(column.label)}</th>`;
    }).join('');
    const body = rows.map(row => {
      const cells = row.cells.map((cell, index) =>
        `<td data-label="${esc(columns[index]?.label || '')}">${cell}</td>`).join('');
      return `<tr${row.attrs ? ` ${row.attrs}` : ''}>${cells}</tr>`;
    }).join('');
    return `<div class="table-wrap"><table${id ? ` id="${id}"` : ''}${attrs ? ` ${attrs}` : ''}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  /* تذييل العدد: «عرض 1–10 من 84». المحتوى HTML لأنه يحمل عدّادًا يتحدث مع البحث. */
  function pager({ start = 1, total = 0, html = '', note = '' }) {
    const shown = html || `عرض ${total ? start : 0}–${total} من ${total}`;
    return `<div class="pager"><span>${shown}</span>${note ? `<span>${esc(note)}</span>` : '<span></span>'}</div>`;
  }

  /* سياق الترم: أين نحن اليوم منه، ليقرأه رأس كل شاشة رئيسية. */
  function termContext() {
    const settings = (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
    const term = typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.termInfo === 'function'
      ? AttendanceEngine.termInfo(AttendanceEngine.currentTermKey())
      : {};
    const start = term?.startDate || settings.termStart || '';
    const totalWeeks = Number(settings.totalWeeks) || 0;
    let week = 0;
    let notStarted = false;
    const startDate = start ? new Date(`${start}T00:00:00`) : null;
    if (startDate && !Number.isNaN(startDate.getTime())) {
      const days = Math.floor((Date.now() - startDate.getTime()) / 86400000);
      notStarted = days < 0;
      week = days < 0 ? 0 : Math.floor(days / 7) + 1;
      if (totalWeeks && week > totalWeeks) week = totalWeeks;
    }
    return {
      week,
      totalWeeks,
      notStarted,
      termLabel: [term?.term, term?.academicYear].filter(Boolean).join(' · ') || settings.currentTerm || ''
    };
  }

  /* سطر مهمة: أيقونة، عنوان، تفصيل، حبّة حالة، وإجراء واحد في الطرف. */
  function taskRow({ icon = '•', title = '', detail = '', chip: chipSpec = null, action = null }) {
    const chipHtml = chipSpec ? chip({ label: chipSpec.label, tone: chipSpec.tone || '' }) : '';
    const actionHtml = action ? button({ label: action.label, variant: action.variant || 'ghost', onClick: action.onClick, size: 'sm' }) : '';
    return `<div class="row">
      <div class="dot">${icon}</div>
      <div><div class="t">${esc(title)}</div>${detail ? `<div class="d">${esc(detail)}</div>` : ''}</div>
      <div class="a">${chipHtml}${actionHtml}</div>
    </div>`;
  }

  /* الشاشة الرئيسية لكل دور: مهمة اليوم أولًا، ثم الأرقام، ثم ما تحتها. */
  function homeScreen({ title = '', meta = '', actions = '', tasksTitle = 'مهامك', tasksNote = '', tasks = [], statsItems = [], extras = '' }) {
    const actionsHtml = Array.isArray(actions) ? actions.join(' ') : actions;
    const rows = (tasks || []).filter(Boolean);
    const tasksCard = rows.length ? `<div class="card">
      ${cardHead({ title: tasksTitle, note: tasksNote })}
      <div class="gold-line"></div>
      <div class="rows">${rows.map(taskRow).join('')}</div>
    </div>` : '';
    /* أرقام الرأس تعيش في الشريط الكحلي الثاني وحده (AppShell.renderHeaderGreeting)،
       فلا تُكرَّر فوق الشاشة. */
    return `<div class="page-head">
      <div><h1>${esc(title)}</h1><div class="sub">${esc(meta)}</div></div>
      ${actionsHtml ? `<div class="acts">${actionsHtml}</div>` : ''}
    </div>
    ${tasksCard}
    ${stats(statsItems)}
    ${extras || ''}`;
  }

  /* رؤوس الشاشات التي أُعيد بناؤها: عنوان ووصف وأزرار في لغة V4.0.
     الشاشة التي لا مدخل لها هنا تُعيد null فتبقى على رأسها الحالي حتى يأتي دورها. */
  /* رؤوس شاشات الخدام: دليل الخدام وتوزيع الأدوار. حضور الخدام يرسم رأسه معه. */
  function servantsScreenHead({ tab = '', user = null } = {}) {
    if (tab !== 'directory' && tab !== 'roles') return null;
    const actor = user || (typeof State !== 'undefined' ? State.currentUser : null);
    const actorData = actor?.data;
    const actorRole = actor?.role;
    const isPriestActor = typeof Helpers !== 'undefined' && (Helpers.isFatherPriest(actorData) || ['dev', 'developer', 'priest'].includes(actorRole));
    const staff = typeof AppData !== 'undefined' && typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : [];
    const countOf = (value, key, state) => (typeof ArCount !== 'undefined' ? ArCount.count(value, key, state) : String(value));
    const labelOf = (value, key) => (typeof ArCount !== 'undefined' ? ArCount.label(value, key) : String(value));
    const actions = [];
    if (tab === 'directory') {
      const canCreate = typeof Helpers !== 'undefined' && (Helpers.canManageServants(actorData) || ['dev', 'developer', 'priest', 'service_manager'].includes(actorRole));
      const activeAssignments = staff.reduce((sum, servant) => sum + (typeof Helpers !== 'undefined' ? Helpers.getActiveRoleAssignments(servant).length : 0), 0);
      if (canCreate) actions.push(button({ label: 'إضافة خادم', icon: '＋', variant: 'primary', size: 'lg', onClick: 'openAddServantModal()' }));
      if (isPriestActor) actions.push(button({ label: 'المؤرشفون', icon: '🗂️', variant: 'ghost', onClick: 'openArchivedServantsModal()' }));
      return {
        title: 'بيانات الخدام',
        subtitle: `${countOf(staff.length, 'servant')} · ${countOf(activeAssignments, 'duty', 'assigned')}`,
        actionsHtml: actions.join(' ')
      };
    }
    const duties = typeof Helpers !== 'undefined' ? Helpers.getServiceDuties() : [];
    const canManage = typeof Helpers !== 'undefined' && (isPriestActor || Helpers.canManageRoleAssignments(actorData));
    if (canManage) actions.push(button({ label: 'عيّن مسؤولًا', icon: '＋', variant: 'primary', size: 'lg', onClick: `openDutyAssigneePicker('')` }));
    const activeAssignments = staff.flatMap(servant => (typeof Helpers !== 'undefined' ? Helpers.getActiveRoleAssignments(servant) : []));
    const assigned = duties.filter(duty => activeAssignments.some(a => a.duty === duty.value)
      || staff.some(servant => typeof Helpers !== 'undefined' && Helpers.getServantAdminRoles(servant).includes(duty.role))).length;
    const unassigned = duties.length - assigned;
    const parts = [countOf(duties.length, 'duty'), countOf(assigned, 'duty', 'assigned')];
    if (unassigned > 0) parts.push(countOf(unassigned, 'duty', 'unassigned'));
    return {
      title: 'توزيع أدوار الخدمة',
      subtitle: parts.join(' · '),
      actionsHtml: actions.join(' ')
    };
  }

  function screenHead({ group = '', tab = '', sub = '', students = [], user = null } = {}) {
    if (group === 'servants_group') return servantsScreenHead({ tab, user });
    /* مركز المساعدة: عنوانه وملخصه من عدّاد المواضيع نفسه */
    if (group === 'help') {
      const visible = (typeof HelpCenter !== 'undefined' && typeof HelpCenter.topics === 'function') ? HelpCenter.topics().length : 0;
      const total = (typeof HelpContent !== 'undefined' && Array.isArray(HelpContent.topics)) ? HelpContent.topics.length : visible;
      return {
        title: 'مركز المساعدة',
        subtitle: [`${typeof ArCount !== 'undefined' ? ArCount.count(total, 'topic') : total} في المركز`, `مرشّحة لدورك: ${typeof ArCount !== 'undefined' ? ArCount.number(visible) : visible}`].join(' · '),
        actionsHtml: ''
      };
    }
    /* إعدادات النظام: رأس الصفحة من مركز الإعدادات نفسه، فلا رقم في الرأس يخالف رقمًا في بطاقاته. */
    if (group === 'system' && typeof SettingsCentre !== 'undefined' && typeof SettingsCentre.screenHead === 'function') {
      return SettingsCentre.screenHead();
    }
    const countOf = (value, key, state) => (typeof ArCount !== 'undefined' ? ArCount.count(value, key, state) : String(value));
    const labelOf = (value, key) => (typeof ArCount !== 'undefined' ? ArCount.label(value, key) : String(value));
    /* الخريجون: رأس الشاشة من عدّاد الخريجين نفسه، فيطابق ما في بطاقات المؤشرات. */
    if (group === 'students_group' && typeof State !== 'undefined' && State.studentsStatusFilter === 'graduates'
      && typeof graduatesSummary === 'function') {
      const summary = graduatesSummary(students || []);
      return {
        title: 'الخريجون',
        subtitle: [
          `${countOf(summary.all.length, 'graduate')} في ${countOf(summary.batches.length, 'batch')}`,
          summary.pending.length ? countOf(summary.pending.length, 'request', 'graduation') : 'بلا طلبات معلّقة'
        ].join(' · '),
        actionsHtml: ''
      };
    }
    /* إعادة الدارسين: رأسها يعرف عدد من ينتظر قرار استمرار، فلا رأس ثانٍ فوقها. */
    /* الأداء الأكاديمي والروحي: شاشة مستقلة برأسها، لا رأس الدارسين العام. */
    if (group === 'students_group' && tab === 'performance_oversight') {
      return {
        title: 'الأداء الأكاديمي والروحي',
        subtitle: 'النوتة الروحية المعتمدة وأداء الترم في شاشة واحدة',
        actionsHtml: ''
      };
    }
    if (group === 'students_group' && tab === 're_enrollment' && typeof reEnrollmentSummary === 'function') {
      const summary = reEnrollmentSummary(students || []);
      return {
        title: 'إعادة الدارسين',
        subtitle: `${typeof ArCount !== 'undefined' ? ArCount.label(summary.list.length, 'student') : summary.list.length} بحاجة إلى قرار استمرار`,
        actionsHtml: ''
      };
    }
    /* الحالات والمهام والمواعيد: الرأس من عدّادات الجسم نفسه، فلا يختلف رقم عن رقم. */
    if (group === 'approvals_tasks') {
      if ((tab === 'cases_tasks' || sub === 'cases_tasks') && typeof casesTasksSummary === 'function') {
        const summary = casesTasksSummary(students || []);
        return {
          title: 'الحالات والمهام',
          subtitle: [
            countOf(summary.openTasks.length, 'duty'),
            `${labelOf(summary.delayed.length, 'student')} دون نسبة الأهلية`,
            `${labelOf(summary.pendingNotes.length, 'note')} بانتظار الاعتماد`
          ].join(' · '),
          actionsHtml: ''
        };
      }
      if (tab === 'approvals' && typeof ApprovalCenter !== 'undefined' && typeof ApprovalCenter.centerSummary === 'function') {
        const summary = ApprovalCenter.centerSummary();
        return {
          title: 'مركز الاعتمادات',
          subtitle: [
            countOf(summary.pending.length, 'request', 'pending'),
            `اعتُمد هذا الشهر: ${labelOf(summary.approvedThisMonth.length, 'request')}`
          ].join(' · '),
          actionsHtml: ''
        };
      }
      /* «مواعيد هامة» و«الحالات والمهام» تعيشان كبندين فرعيين تحت تبويب الاعتمادات
         في بعض الأدوار، فالمفتاح يأتي في sub لا في tab. */
      if (tab === 'important_dates' || sub === 'important_dates') {
        return {
          title: 'المواعيد والإعلانات',
          subtitle: 'المواعيد من الجدول المعتمد وتقويم الترمات · الإعلانات والمهام من مركزها',
          actionsHtml: ''
        };
      }
      return null;
    }
    /* نوتة الشهر: رأس الاعتماد، والملخص من عدد الدارسين والفصول وإغلاق الشهر. */
    if (group === 'students_group' && tab === 'active_students' && sub === 'spiritual') {
      const month = (typeof State !== 'undefined' && State.activeTab && State.activeTab['notes_month'])
        ? State.activeTab['notes_month'] : new Date().toISOString().slice(0, 7);
      const active = (students || []).filter(s => s && s.archived !== true && String(s.status || '') !== 'خريج');
      const classCount = new Set(active.map(s => Helpers.studyBatch(s)).filter(Boolean)).size;
      const monthLabel = typeof DateFmt !== 'undefined' ? DateFmt.monthLabel(month) : month;
      const deadline = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.noteDeadline === 'function')
        ? TermPerformance.noteDeadline(month, { policy: (typeof termSpiritualPolicy === 'function' ? termSpiritualPolicy() : {}), reminders: (typeof AppData !== 'undefined' ? AppData.visitationNotes : []) })
        : null;
      return {
        title: `نوتة ${monthLabel} — الاعتماد`,
        subtitle: [
          `${classCount} ${classCount === 1 ? 'دفعة' : classCount === 2 ? 'دفعتان' : 'دفعات'}`,
          `${labelOf(active.length, 'student')}`,
          deadline && deadline.deadline ? `الشهر يُقفل ${typeof DateFmt !== 'undefined' ? DateFmt.arabic(deadline.deadline) : deadline.deadline}` : ''
        ].filter(Boolean).join(' · '),
        actionsHtml: ''
      };
    }
    /* اعتماد النتائج: الرأس يحمل زر الاعتماد الوحيد، لا زر ثانٍ في شريط الأدوات. */
    if (group === 'students_group' && tab === 'active_students' && sub === 'term_performance') {
      const termInfo = typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.termInfo === 'function'
        ? AttendanceEngine.termInfo(AttendanceEngine.currentTermKey())
        : null;
      const termLabel = [termInfo?.term, termInfo?.academicYear].filter(Boolean).join(' · ');
      const actor = user || (typeof State !== 'undefined' ? State.currentUser : null);
      const canApprove = typeof ResultEngine !== 'undefined' && typeof ResultEngine.canApprove === 'function'
        && ResultEngine.canApprove(actor);
      return {
        title: 'اعتماد النتائج',
        subtitle: ['الموقف العام لكل دارس من محرك النتيجة', termLabel].filter(Boolean).join(' · '),
        actionsHtml: canApprove
          ? button({ label: 'اعتماد النتائج', icon: '✅', variant: 'primary', size: 'lg', onClick: 'bulkApproveTermResults()', title: 'يعتمد النتيجة المحتسبة كما هي بدون إعادة حساب' })
          : ''
      };
    }
    /* نظرة عامة للأب الكاهن: عنوانها وملخصها من نفس أرقام الجسم. */
    if (group === 'priest_overview') {
      const termInfo = typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.termInfo === 'function'
        ? AttendanceEngine.termInfo(AttendanceEngine.currentTermKey())
        : null;
      const termLabel = [termInfo?.term, termInfo?.academicYear].filter(Boolean).join(' · ');
      return {
        title: 'نظرة عامة',
        subtitle: ['أرقام الخدمة وتوزيعاتها', termLabel].filter(Boolean).join(' · '),
        actionsHtml: button({ label: 'مركز التقارير', icon: '🖨️', variant: 'ghost', onClick: `State.setTab('reports')` })
      };
    }
    /* النتائج والحالات الاستثنائية: شاشة الأب الكاهن وحدها. */
    if (group === 'students_group' && tab === 'exceptions'
      && typeof Helpers !== 'undefined' && Helpers.isFatherPriest && Helpers.isFatherPriest(user?.data)) {
      return {
        title: 'النتائج والحالات الاستثنائية',
        subtitle: 'كل حالة سببها مكتوب بجانبها · القرار يُسجَّل باسم من اتخذه وتاريخه',
        actionsHtml: ''
      };
    }
    /* مركز التقارير: الأقسام المتاحة لمن يفتحه، وعدد ما فيها. */
    if (group === 'reports') {
      const allowedSections = typeof reportsAllowedSections === 'function' ? reportsAllowedSections() : [];
      const reportCount = allowedSections.reduce((sum, key) => sum + (typeof reportsVisibleDefs === 'function' ? reportsVisibleDefs(key).length : 0), 0);
      return {
        title: 'مركز التقارير',
        subtitle: [
          labelOf(reportCount, 'report'),
          `في ${labelOf(allowedSections.length, 'section')}`
        ].join(' · '),
        actionsHtml: ''
      };
    }
    if (group !== 'students_group') return null;
    /* الشاشات التي أُعيد بناؤها تُعلن رأسها بنفسها؛ رأس الدارسين للقائمة وحدها. */
    if (sub && sub !== 'students_data') return null;
    const actor = user || (typeof State !== 'undefined' ? State.currentUser : null);
    const actorData = actor?.data;
    const actorRole = actor?.role;
    const isAdminActor = ['dev', 'developer', 'priest', 'service_manager'].includes(actorRole);
    const canCreate = typeof Helpers !== 'undefined' && (Helpers.canCreateStudents(actorData) || isAdminActor);

    const active = (students || []).filter(s => s && s.archived !== true && s.status !== 'خريج');
    const classCount = new Set(active.map(s => String(s.classGroup || s.batchYear || '')).filter(Boolean)).size;
    const termInfo = typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.termInfo === 'function'
      ? AttendanceEngine.termInfo(AttendanceEngine.currentTermKey())
      : null;
    const termLabel = [termInfo?.term, termInfo?.academicYear].filter(Boolean).join(' · ');

    const parts = [];
    parts.push(typeof ArCount !== 'undefined' ? ArCount.count(active.length, 'student') : `${active.length} دارس`);
    if (classCount) parts.push(typeof ArCount !== 'undefined' ? ArCount.count(classCount, 'batch') : `${classCount} دفعة`);
    if (termLabel) parts.push(termLabel);

    const actions = [];
    if (canCreate) {
      actions.push(button({ label: 'إضافة دارس', icon: '＋', variant: 'primary', size: 'lg', onClick: 'openAddStudentModal()' }));
    }
    if (typeof BackupRestore !== 'undefined' && typeof BackupRestore.canImportStudentsExcel === 'function' && BackupRestore.canImportStudentsExcel()) {
      actions.push(button({ label: 'استيراد', icon: '📥', variant: 'ghost', onClick: 'BackupRestore.openImportStudentsExcelDialog()' }));
    }

    return {
      title: 'الدارسون الحاليون',
      subtitle: parts.join(' · '),
      actionsHtml: actions.join(' ')
    };
  }

  return {
    button,
    iconAction,
    stats,
    chip,
    statusChip,
    valueBadge,
    termStateBadge,
    valueField,
    valueLegend,
    toolbar,
    searchField,
    filterChips,
    segmented,
    cardHead,
    shortTabLabel,
    attendanceTermState,
    attendanceNumbers,
    linesCard,
    noteGridCard,
    dataTable,
    pager,
    screenHead,
    termContext,
    taskRow,
    homeScreen
  };
})();
