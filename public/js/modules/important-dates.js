/* مواعيد هامة: تقويم للأب الكاهن يقرأ مواعيد الامتحانات من الجدول المعتمد نفسه،
   وتواريخ بداية الترم ونهايته من تقويم الترمات. لا نسخة ثانية من التواريخ. */
const ImportantDates = (() => {
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(String(value ?? '')) : String(value ?? ''));

  function termCatalog() {
    const list = (typeof AppData !== 'undefined' && Array.isArray(AppData.settings?.termCatalog)) ? AppData.settings.termCatalog : [];
    return list.filter(item => item && item.id);
  }

  function termLabel(term) {
    return [term.studyBook, term.termLabel || term.term, term.academicYear].filter(Boolean).join(' — ') || String(term.id || '');
  }

  /* كل يوم امتحان معتمد: التاريخ ومواده وأوقاتها. الجدول المسودة لا يظهر هنا. */
  function examDays(termId = '') {
    const versions = (typeof ExamSchedule !== 'undefined' && Array.isArray(ExamSchedule.all?.())) ? ExamSchedule.all() : [];
    const approved = versions.filter(version => version.status === 'approved'
      && (!termId || String(version.termId) === String(termId)));
    const byDate = new Map();
    approved.forEach(version => {
      const days = typeof ExamSchedule.daysOf === 'function' ? ExamSchedule.daysOf(version) : [];
      days.forEach(day => {
        const key = `${day.date}|${version.termId}|${version.bookId}`;
        const sittings = (day.sittings || []).map(sitting => ({
          subject: sitting.subjectLabel || sitting.subject,
          time: sitting.time || ''
        }));
        const existing = byDate.get(key);
        byDate.set(key, {
          date: day.date,
          termId: version.termId,
          bookId: version.studyBook || version.bookId,
          termLabel: version.termLabel || '',
          sittings: existing ? [...existing.sittings, ...sittings] : sittings
        });
      });
    });
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  function termDates() {
    return termCatalog()
      .flatMap(term => [
        term.startDate ? { date: String(term.startDate).slice(0, 10), label: `بداية الترم — ${termLabel(term)}`, detail: termLabel(term), kind: 'start', termId: term.id } : null,
        term.endDate ? { date: String(term.endDate).slice(0, 10), label: `نهاية الترم — ${termLabel(term)}`, detail: termLabel(term), kind: 'end', termId: term.id } : null
      ])
      .filter(Boolean)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function monthLabel(date) {
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return date;
    try {
      return parsed.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
    } catch (_) { return date.slice(0, 7); }
  }

  function weekday(date) {
    const parsed = new Date(`${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return '';
    try { return parsed.toLocaleDateString('ar-EG', { weekday: 'long' }); } catch (_) { return ''; }
  }

  function render() {
    const exams = examDays();
    const terms = termDates();
    const items = [
      ...terms.map(term => ({
        date: term.date,
        kind: term.kind,
        title: term.kind === 'start' ? 'بداية الترم' : 'نهاية الترم',
        audience: 'الجميع',
        lines: term.detail ? [term.detail] : []
      })),
      ...exams.map(day => ({
        date: day.date,
        kind: 'exam',
        title: `امتحانات ${day.bookId || ''}${day.termLabel ? ` — ${day.termLabel}` : ''}`.trim(),
        audience: day.bookId || 'الدارسون',
        lines: day.sittings.map(sitting => `${sitting.subject}${sitting.time ? ` — ${sitting.time}` : ''}`)
      }))
    ].sort((a, b) => a.date.localeCompare(b.date));

    if (!items.length) {
      return typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
        icon: '📅', title: 'لا مواعيد معتمدة بعد',
        message: 'تظهر هنا مواعيد الامتحانات بعد اعتماد جدولها، وبداية الترم ونهايته من تقويم الترمات.'
      }) : '<div class="empty-state">لا مواعيد بعد</div>';
    }

    /* التاريخ بصيغة مقروءة (5 يناير 2027) بأرقام لاتينية، واليوم تحته. */
    const dateText = value => (typeof DateFmt !== 'undefined' ? DateFmt.arabic(value) : String(value || ''));
    const rows = items.map(item => ({
      cells: [
        `<div class="nm">${esc(item.title)}</div>${item.lines.length ? `<div class="sm">${esc(item.lines.join(' · '))}</div>` : ''}`,
        `<div>${esc(dateText(item.date))}</div><div class="sm">${esc(weekday(item.date))}</div>`,
        typeof UI !== 'undefined' ? UI.chip({ label: item.audience, tone: 'navy' }) : esc(item.audience)
      ]
    }));

    return `<div class="card">
      ${typeof UI !== 'undefined' ? UI.cardHead({
        title: 'مواعيد هامة',
        note: 'المواعيد من الجدول المعتمد نفسه وتقويم الترمات، فلا تختلف عن الجدول الذي يراه الدارسون. المواعيد غير المعتمدة لا تظهر.'
      }) : '<div class="card-title">مواعيد هامة</div>'}
      <div class="gold-line"></div>
      ${typeof UI !== 'undefined' ? UI.dataTable({
        columns: [
          { label: 'الموعد', width: 'auto' },
          { label: 'التاريخ', width: '200px' },
          { label: 'لمن', width: '180px' }
        ],
        rows
      }) : ''}
    </div>`;
  }

  return { render, examDays, termDates };
})();
