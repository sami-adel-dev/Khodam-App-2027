const SYSTEM_REPORT_TITLES = {
  general: 'التقرير العام للطلاب والدفعات والكتب',
  studentFile: 'تقرير ملف الطالب والسجل الأكاديمي',
  attendance: 'تقرير الحضور والغياب',
  eligibility: 'تقرير أهلية الامتحانات',
  dailyNote: 'تقرير النوتة الروحية اليومية',
  monthlyNote: 'تقرير النوتة الشهرية لكل طالب',
  termNote: 'تقرير النوتة الفصلية والنسب الإجمالية',
  sacraments: 'تقرير الاعتراف والتناول',
  mass: 'تقرير حضور القداس والتسبحة',
  assignments: 'تقرير الواجبات والأبحاث وحالة التسليم',
  servicePreparation: 'تقرير تقييم وتحضير دروس الخدمة',
  coursework: 'تقرير أعمال السنة',
  biblicalCompetition: 'تقرير مسابقات الكتاب المقدس',
  curriculumCompetition: 'تقرير مسابقات كتاب المنهج',
  coptic: 'تقرير اللغة القبطية',
  morningPrayer: 'تقرير صلاة باكر',
  exams: 'تقرير الامتحانات والنتائج',
  failedRetried: 'تقرير المواد المحمولة وإعادة الدراسة',
  transfers: 'تقرير انتقالات الطلاب بين الدفعات والكتب',
  servants: 'تقرير الخدام والتكليفات والتقييمات',
  decisions: 'تقرير القرارات والاستثناءات',
  gradeChanges: 'تقرير تعديل الدرجات والصلاحيات والاعتمادات',
  imports: 'تقرير عمليات الاستيراد من Excel',
  sync: 'تقرير الأعطال والمزامنة والتغييرات'
};

function printSystemReport(reportType) {
  if (reportType === 'attendance') return printAttendanceReport('all');
  if (reportType === 'exams') return printClassGradesReport('all', 'all');
  const academicReports = {
    coursework: typeof buildCoursework === 'function' ? buildCoursework : null,
    termNote: typeof buildTermNote === 'function' ? buildTermNote : null,
    biblicalCompetition: typeof buildCompetition === 'function' ? buildCompetition : null,
    curriculumCompetition: typeof buildCompetition === 'function' ? buildCompetition : null,
    coptic: typeof buildCompetition === 'function' ? buildCompetition : null
  };
  const builder = academicReports[reportType];
  if (builder) {
    const competition = { biblicalCompetition: 'bibleCompetition', curriculumCompetition: 'curriculumCompetition', coptic: 'coptic' }[reportType];
    const report = builder({termId: AttendanceEngine.currentTermKey(), competition});
    const heading = report.columns.map(column => `<th>${Helpers.escapeHtml(column.label)}</th>`).join('');
    const rows = report.rows.map(row => `<tr>${report.columns.map(column => `<td>${Helpers.escapeHtml(row[column.key] ?? '—')}</td>`).join('')}</tr>`).join('');
    return openPrintWindow(`<div class="print-area"><div class="print-header"><h1>${SYSTEM_REPORT_TITLES[reportType]}</h1><p>${RankingEngine.reportScope()}</p></div><table><thead><tr>${heading}</tr></thead><tbody>${rows || `<tr><td colspan="${report.columns.length}">لا توجد بيانات</td></tr>`}</tbody></table></div>`, SYSTEM_REPORT_TITLES[reportType]);
  }
  if (reportType === 'monthlyNote') return printMonthlySpiritualNoteReport();
  if (reportType === 'dailyNote') {
    const records = AppData.visitationNotes.filter(n => n.type === 'spiritualDaily');
    const rows = records.sort((a, b) => String(b.noteDate || '').localeCompare(String(a.noteDate || ''))).map((record, index) => {
      const student = AppData.students.find(s => String(s.id) === String(record.studentId));
      const items = record.items || {};
      return `<tr><td>${index + 1}</td><td>${Helpers.escapeHtml(student?.name || record.studentName || '—')}</td><td>${Helpers.escapeHtml(record.noteDate || '—')}</td><td>${items.gospel ? '✓' : '—'}</td><td>${items.morningPrayer ? '✓' : '—'}</td><td>${items.eveningPrayer ? '✓' : '—'}</td><td>${items.nightPrayer ? '✓' : '—'}</td><td>${items.confession ? '✓' : '—'}</td><td>${items.communion ? '✓' : '—'}</td><td>${Helpers.escapeHtml(record.reviewStatus === 'approved' ? 'معتمد' : 'قيد الاعتماد')}</td></tr>`;
    }).join('');
    const body = records.length ? rows : `<tr><td colspan="10" style="text-align:center;padding:24px;color:#777">لا توجد بيانات نوتة مسجلة حتى الآن</td></tr>`;
    return openPrintWindow(`<div class="print-area"><div class="print-header"><h1>☩ ${AppData.settings.centerName} ☩</h1><p>${SYSTEM_REPORT_TITLES[reportType]}</p></div><table style="font-size:0.75rem"><thead><tr><th>#</th><th>الاسم</th><th>التاريخ</th><th>الإنجيل</th><th>باكر</th><th>غروب</th><th>نوم</th><th>اعتراف</th><th>تناول</th><th>الحالة</th></tr></thead><tbody>${body}</tbody></table></div>`, SYSTEM_REPORT_TITLES[reportType]);
  }
  if (reportType === 'general') return printClassList('all');
  if (reportType === 'studentFile') {
    const students = [...AppData.students].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
    if (!students.length) return showToast('لا توجد بيانات طلاب للطباعة', 'error');
    const rows = students.map((student, index) => `<tr><td>${index + 1}</td><td>${Helpers.escapeHtml(student.name || '')}</td><td><code>${Helpers.escapeHtml(student.id || '')}</code></td><td>${Helpers.escapeHtml(student.batchYear || student.batch || '—')}</td><td>${Helpers.escapeHtml(student.studyBook || student.classGroup || '—')}</td><td>${Helpers.escapeHtml(student.status || 'نشط')}</td></tr>`).join('');
    return openPrintWindow(`<div class="print-area"><div class="print-header"><h1>☩ ${AppData.settings.centerName} ☩</h1><p>${SYSTEM_REPORT_TITLES.studentFile}</p></div><table><thead><tr><th>#</th><th>الاسم</th><th>الكود</th><th>الدفعة</th><th>الكتاب</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table><div class="print-footer">تم الطباعة بواسطة: ${Helpers.escapeHtml(State.currentUser?.data?.name || '—')}</div></div>`, SYSTEM_REPORT_TITLES.studentFile);
  }

  const sourceMap = {
    exams: [AppData.exams || [], ['الدارس', 'النتيجة', 'الحالة']],
    eligibility: [AppData.attendance || [], ['الدارس', 'الأسبوع', 'الحالة']],
    sacraments: [AppData.visitationNotes.filter(n => n.type === 'spiritualDaily'), ['الدارس', 'التاريخ', 'الاعتراف', 'التناول']],
    mass: [AppData.attendance.filter(a => ['mass', 'vespers'].includes(a.category || a.type)), ['الدارس', 'التاريخ', 'النوع', 'الحالة']],
    assignments: [AppData.evaluations || [], ['الدارس', 'المادة', 'التقييم']],
    servicePreparation: [AppData.evaluations || [], ['الدارس', 'المادة', 'التقييم']],
    failedRetried: [AppData.exams || [], ['الدارس', 'الكتاب', 'النتيجة', 'الحالة']],
    transfers: [AppData.logs || [], ['التاريخ', 'الطالب', 'تفاصيل النقل']],
    servants: [AppData.servants || [], ['الاسم', 'الصلاحية', 'المجموعات']],
    decisions: [AppData.logs || [], ['التاريخ', 'الطالب', 'القرار']],
    gradeChanges: [AppData.logs || [], ['التاريخ', 'المستخدم', 'التعديل']],
    imports: [AppData.logs.filter(l => String(l.action || '').includes('استيراد')), ['التاريخ', 'المستخدم', 'تفاصيل الاستيراد']],
    sync: [AppData.logs.filter(l => /مزامن|sync|خطأ|offline/i.test(`${l.action || ''} ${l.details || ''}`)), ['التاريخ', 'الحالة', 'التفاصيل']]
  };
  const entry = sourceMap[reportType];
  const records = entry ? entry[0] : [];
  const headers = entry ? entry[1] : ['البيان', 'الحالة'];
  let rows = records.map((record, index) => {
    const student = AppData.students.find(s => String(s.id) === String(record.studentId));
    const values = reportRecordValues(reportType, record, student);
    return `<tr><td>${index + 1}</td>${values.map(value => `<td>${Helpers.escapeHtml(String(value ?? '—'))}</td>`).join('')}</tr>`;
  }).join('');
  if (!records.length) {
    rows = `<tr><td colspan="${headers.length + 1}" style="text-align:center;padding:24px;color:#777">لا توجد بيانات مسجلة لهذا التقرير حتى الآن</td></tr>`;
  }
  openPrintWindow(`<div class="print-area"><div class="print-header"><h1>☩ ${AppData.settings.centerName} ☩</h1><p>${SYSTEM_REPORT_TITLES[reportType]}</p></div><table><thead><tr><th>#</th>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><div class="print-footer">تم الطباعة بواسطة: ${Helpers.escapeHtml(State.currentUser?.data?.name || '—')} • ${new Date().toLocaleString('ar-EG')}</div></div>`, SYSTEM_REPORT_TITLES[reportType]);
}

function reportRecordValues(type, record, student) {
  const name = student?.name || record.studentName || record.name || '—';
  if (type === 'exams') return [name, record.score ?? record.result ?? record.grade ?? '—', record.status || 'مسجل'];
  if (type === 'eligibility') return [name, record.week ?? '—', record.status || '—'];
  if (type === 'sacraments') return [name, record.noteDate || '—', record.items?.confession ? 'نعم' : 'لا', record.items?.communion ? 'نعم' : 'لا'];
  if (type === 'mass') return [name, record.date || record.noteDate || '—', record.category || record.type || '—', record.status || '—'];
  if (type === 'assignments' || type === 'servicePreparation') return [name, record.subject || record.subjectName || '—', record.score ?? record.value ?? '—'];
  if (type === 'failedRetried') return [name, record.studyBook || record.book || '—', record.score ?? record.result ?? '—', record.status || record.result || '—'];
  if (type === 'servants') return [record.name || name, record.role || record.permissions || '—', Array.isArray(record.classGroups) ? record.classGroups.join('، ') : '—'];
  return [record.createdAt || record.date || record.timestamp || '—', record.userName || record.studentName || record.name || name, record.details || record.description || record.action || record.decision || '—'];
}

function printAllReports() {
  const studentsCount = AppData.students.length;
  const rows = Object.entries(SYSTEM_REPORT_TITLES).map(([type, title], index) => `<tr><td>${index + 1}</td><td>${Helpers.escapeHtml(title)}</td><td>${type === 'general' ? studentsCount : 'متاح للطباعة'}</td></tr>`).join('');
  openPrintWindow(`<div class="print-area"><div class="print-header"><h1>☩ ${AppData.settings.centerName} ☩</h1><p>الكشاف العام للتقارير المعتمدة</p></div><table><thead><tr><th>#</th><th>التقرير</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table></div>`, 'الكشاف العام للتقارير');
}

/* ورقة الدفعة تطبع ما على الشاشة: نفس مرشِّح الجدول (filterStudentsByClass) ونفس الدفعة
   التي يطبعها عموده — دفعة الدراسة. السنة التدريبية محور ثالث، فلا تقرر من يُطبع. */
function printClassList() {
  const batch = State.batchFilter && State.batchFilter !== 'all' ? String(State.batchFilter) : '';
  const book = State.studyBookFilter && State.studyBookFilter !== 'all' ? String(State.studyBookFilter) : '';
  const students = filterStudentsByClass(AppData.students).slice().sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  if (students.length === 0) { showToast('لا يوجد دارسين في هذا الاختيار', 'error'); return; }
  const rows = students.map((s, i) => `
    <tr><td>${i + 1}</td><td>${s.name}</td><td>${s.id}</td>
    <td>${s.gender || '—'}</td><td>${Helpers.studyBatch(s) || '—'}</td><td>${Helpers.getTrainingYear(s) || '—'}</td><td>${s.studyBook || s.class || '—'}</td>
    <td>${s.phone1 || '—'}</td></tr>
  `).join('');
  /* العنوان يقول المرشِّح المطبَّق فعلًا؛ و«كل الدارسين» لا تُكتب إلا حين لا مرشِّح */
  const title = [book, batch ? `دفعة ${batch}` : ''].filter(Boolean).join(' · ') || 'كل الدارسين — بلا مرشِّح';
  openPrintWindow(`
    <div class="print-area">
      <div class="print-header"><h1>☩ ${AppData.settings.centerName} ☩</h1><p>قائمة دارسي ${title}</p></div>
      <div class="print-meta">
        <span><strong>إجمالي:</strong> ${students.length}</span>
        <span><strong>ذكور:</strong> ${students.filter(s => s.gender === 'ذكر').length}</span>
        <span><strong>إناث:</strong> ${students.filter(s => s.gender === 'أنثى').length}</span>
      </div>
      <table><colgroup><col style="width:5%"><col style="width:22%"><col style="width:10%"><col style="width:7%"><col style="width:9%"><col style="width:11%"><col style="width:15%"><col style="width:21%"></colgroup><thead><tr><th>#</th><th>الاسم</th><th>الكود</th><th>النوع</th><th>الدفعة</th><th>السنة التدريبية</th><th>الكتاب</th><th>الهاتف</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="print-footer">تم الطباعة بواسطة: ${State.currentUser?.data?.name || '—'} • ${new Date().toLocaleString('ar-EG')}</div>
    </div>
  `, `قائمة_${title}`);
}

function printAttendanceReport(classGroup) {
  const students = AppData.students.filter(s => classGroup === 'all' || classGroup === 'الكل' || Helpers.getTrainingYear(s) === classGroup).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  if (students.length === 0) { showToast('لا يوجد دارسين', 'error'); return; }
  const termId = AttendanceEngine.currentTermKey();
  const ranks = RankingEngine.attendanceRanks(AppData.students, termId, RankingEngine.currentScope());
  const tw = AppData.settings.totalWeeks || 15;
  const weeks = Array.from({length: tw}, (_, i) => i + 1);
  const headerCols = weeks.map(w => {
    const wd = Helpers.getWeekWithDate(w);
    return `<th style="font-size:0.65rem;padding:4px 2px;"><div><span style="font-weight:700;">أ${w}</span><br><span style="opacity:0.7;font-size:0.55rem;">${wd.dateShort}</span></div></th>`;
  }).join('');
  const rows = students.map((s, i) => {
    const att = AppData.attendance.filter(a => a.studentId === s.id && a.type !== 'visitation' && (!a.termId || a.termId === termId));
    const cells = weeks.map(w => {
      const r = att.find(a => a.week === w);
      if (!r) return '<td style="text-align:center;color:#ccc;">—</td>';
      return r.status === 'present' ? '<td style="text-align:center;color:#2e7d32;font-weight:bold;">✓</td>' : '<td style="text-align:center;color:#c62828;font-weight:bold;">✗</td>';
    }).join('');
    const summary = AttendanceEngine.calculate(AppData.attendance, s.id);
    const present = summary.present;
    const held = summary.held || tw;
    const pct = summary.percentage;
    return `<tr><td>${i + 1}</td><td>${s.name}</td>${cells}<td>${present}/${held}</td><td>${pct}%</td><td>${RankingEngine.text(ranks.presence.get(String(s.id)))}</td><td>${RankingEngine.text(ranks.attendance.get(String(s.id)))}</td></tr>`;
  }).join('');
  const title = classGroup === 'all' || classGroup === 'الكل' ? 'كل المسارات التدريبية' : classGroup;
  openPrintWindow(`<div class="print-area"><div class="print-header"><h1>☩ كشف الحضور - ${title} ☩</h1><p>${RankingEngine.reportScope()}</p></div><table style="font-size:0.7rem;"><thead><tr><th>#</th><th>الاسم</th>${headerCols}<th>الحضور</th><th>%</th><th>ترتيب الحضور</th><th>ترتيب النقاط</th></tr></thead><tbody>${rows}</tbody></table><div class="print-footer">تم الطباعة بواسطة: ${State.currentUser?.data?.name || '—'}</div></div>`, `حضور_${title}`);
}

function printClassGradesReport(classGroup, subjectFilter = 'all') {
  const population = AppData.students || [];
  const students = RankingEngine.eligibleStudents(population).filter(s => classGroup === 'all' || classGroup === 'الكل' || Helpers.getTrainingYear(s) === classGroup);
  if (!students.length) return showToast('لا يوجد دارسون', 'error');
  const termId = AttendanceEngine.currentTermKey();
  const ranks = RankingEngine.examRanks(termId, RankingEngine.currentScope(), population);
  const policy = SystemConfig.termPolicies(termId).successPolicy;
  const subjects = Helpers.getSubjects().filter(s => subjectFilter === 'all' || s.value === subjectFilter);
  const esc = Helpers.escapeHtml;
  const blocks = subjects.map(subject => {
    const rows = students.filter(s => !subject.books?.length || subject.books.includes(s.studyBook || s.class) || RankingEngine.examRecord(s.id, subject.value, termId)).map(s => {
      const score = RankingEngine.examPercent(RankingEngine.examRecord(s.id, subject.value, termId));
      const grade = RankingEngine.gradeLabel(score, policy);
      return `<tr><td>${esc(s.name)}</td><td>${esc(s.id)}</td><td>${score ?? '—'}</td><td>${grade.passed ? esc(grade.label) : '—'}</td><td>${score === null ? 'بلا درجة' : grade.passed ? 'ناجح' : 'محمولة وتُعاد'}</td><td>${esc(RankingEngine.subjectPlace(ranks, subject.value, s))}</td><td>${esc(RankingEngine.examPlace(ranks, s))}</td></tr>`;
    }).join('');
    return `<h3>${esc(subject.label)}</h3><table><thead><tr><th>الدارس</th><th>الكود</th><th>الدرجة / ١٠٠</th><th>التقدير</th><th>الحالة</th><th>ترتيب المادة (معتمد)</th><th>ترتيب الإجمالي (حالته)</th></tr></thead><tbody>${rows || '<tr><td colspan="7">لا يوجد دارسون</td></tr>'}</tbody></table>`;
  }).join('');
  openPrintWindow(`<div class="print-area"><div class="print-header"><h1>كشف درجات الامتحانات</h1><p>${RankingEngine.reportScope()}</p></div>${blocks}</div>`, 'كشف_الامتحانات');
}

function printAllVisitationReports() {
  printMonthlySpiritualNoteReport();
}

function printClassNotesReport(classGroup) {
  printMonthlySpiritualNoteReport(classGroup);
}

/* عدد عربي سليم: ١ مرة واحدة، ٢ مرتان، ٣ مرات، ١١ مرة. */
function arabicCount(count, unit) {
  const n = Math.max(0, Number(count) || 0);
  if (!unit) return String(n);
  if (n === 1) return `${unit} واحدة`.replace('مرة واحدة', 'مرة واحدة');
  if (n === 2) return unit === 'مرة' ? 'مرتان' : `${unit} اثنتان`;
  if (n >= 3 && n <= 10) return `${n} ${unit === 'مرة' ? 'مرات' : unit}`;
  return `${n} ${unit}`;
}

/* الترم الذي يحتوي شهراً: من تقويم الترمات. ولا يُخمَّن: إن لم يحتوِ أي ترم الشهر
   يُستخدم الترم الجاري مع تحذير ظاهر، لا بصمت. */
function termForMonth(month) {
  const key = String(month || '').slice(0, 7);
  const catalog = (typeof AppData !== 'undefined' && Array.isArray(AppData.settings?.termCatalog)) ? AppData.settings.termCatalog : [];
  const containing = catalog.find(term => {
    const start = String(term.startDate || '').slice(0, 7);
    const end = String(term.endDate || '').slice(0, 7);
    if (!start || !end) return false;
    return key >= start && key <= end;
  });
  if (containing) return String(containing.id);
  const current = (typeof AttendanceEngine !== 'undefined') ? AttendanceEngine.currentTermKey() : '';
  console.warn(`[print] لا ترم في التقويم يحتوي الشهر ${key}؛ استُخدم الترم الجاري ${current} لطباعة النوتة.`);
  return current;
}

/* سطر واحد يشرح مقياس النسب المطبوع، مشتقًّا من نفس أرقام الإعدادات لا مكتوبًا بيد. */
function spiritualScaleNote(policy, termId) {
  if (typeof TermPerformance === 'undefined' || typeof TermPerformance.spiritualItems !== 'function') return '';
  /* بوابة الترم المطبوع نفسه، لا بوابة اليوم */
  const resolvedTerm = termId || (typeof AttendanceEngine !== 'undefined' ? AttendanceEngine.currentTermKey() : '');
  const termPolicy = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.termPolicies === 'function')
    ? SystemConfig.termPolicies(resolvedTerm)
    : null;
  /* لا بديل عام: سياسة ترم مفقودة عيب بيانات يجب أن يظهر لا أن يُغطى بسياسة اليوم */
  if (!termPolicy || !termPolicy.successPolicy) {
    throw new Error(`print: لا سياسة للترم ${resolvedTerm} — تعذّر استخراج حد النوتة المطبوع.`);
  }
  const required = Number(termPolicy.successPolicy.spiritualRequired) || 65;
  const scale = typeof TermPerformance.dailyScale === 'function'
    ? TermPerformance.dailyScale(policy)
    : { fullDays: Math.max(1, Number(policy.dailyFullDays) || 28), minDays: Math.max(1, Number(policy.recordDays) || 19), gate: required };
  const items = TermPerformance.spiritualItems(policy);
  const parts = [scale.hasOverride
    ? `البنود اليومية من ${scale.fullDays} يومًا = 100%، وحدّك ${scale.minDays} يومًا (تجاوز يدوي، والمحسوب ${scale.derivedMinDays})`
    : `البنود اليومية من ${scale.fullDays} يومًا = 100%، والحد الأدنى ${scale.gate}% = ${scale.minDays} يومًا`];
  items.filter(item => item.kind === 'monthly').forEach(item => {
    const full = Math.max(item.perMonth, Number(item.fullPerMonth) || item.perMonth);
    const atMin = Math.round(TermPerformance.termCountPercent(item.perMonth, item.perMonth, full, required) * 10) / 10;
    parts.push(`${item.label} ${arabicCount(item.perMonth, item.unit)} = ${atMin}%${full > item.perMonth ? ` و${arabicCount(full, item.unit)} = 100%` : ''}`);
  });
  return parts.join(' • ');
}

function printMonthlySpiritualNoteReport(batchFilter = 'all') {
  const month = State.activeTab['notes_month'] || new Date().toISOString().slice(0, 7);
  const itemLabels = {
    gospel: 'قراءة الإنجيل', morningPrayer: 'صلاة باكر', eveningPrayer: 'صلاة الغروب',
    nightPrayer: 'صلاة النوم', communion: 'التناول', confession: 'الاعتراف'
  };
  /* سياسة الترم الذي يحتوي الشهر المطبوع، لا سياسة اليوم */
  const noteTermId = termForMonth(month);
  const noteTermSettings = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function')
    ? SystemConfig.settingsFor(noteTermId) : null;
  if (!noteTermSettings || !noteTermSettings.spiritualPolicy) {
    throw new Error(`print: لا سياسة نوتة للترم ${noteTermId} — تعذّر طباعة نوتة الشهر.`);
  }
  const spiritualPolicy = noteTermSettings.spiritualPolicy;
  /* المقام واحد في الشاشة والورقة: أيام الشهر من الإعدادات. */
  const recordDays = Math.max(1, Number(spiritualPolicy.dailyFullDays) || 28);
  /* النسب من محرك النوتة نفسه لا من قسمة مباشرة، فورقة الطباعة تطابق الشاشة
     في الشهر نفسه، والاعتراف والتناول بحدّهما الشهري. */
  const engineStats = notes => (typeof TermPerformance !== 'undefined' && typeof TermPerformance.monthlyItemStats === 'function')
    ? TermPerformance.monthlyItemStats(notes, spiritualPolicy, month).stats
    : [];
  const ranks = RankingEngine.monthlyNoteRanks(AppData.students, month, RankingEngine.currentScope(), spiritualPolicy);
  const students = AppData.students.filter(s => batchFilter === 'all' || String(s.batchYear || s.classGroup) === String(batchFilter));
  /* حالة الشهر: لا يُطبع حكم على شهر لم يُغلق، ويُطبع معه موعد إغلاقه. */
  const reminders = Array.isArray(AppData.visitationNotes) ? AppData.visitationNotes : [];
  const printDate = iso => {
    const parts = String(iso || '').split('-');
    return parts.length === 3 ? `<span dir="ltr">${parts[2]}/${parts[1]}/${parts[0]}</span>` : '—';
  };
  const monthStatusOf = studentId => {
    if (typeof TermPerformance === 'undefined' || typeof TermPerformance.noteDeadline !== 'function') return { open: true, deadline: '' };
    const info = TermPerformance.noteDeadline(month, { policy: spiritualPolicy, reminders, studentId });
    const open = typeof TermPerformance.monthEntryOpen === 'function'
      ? TermPerformance.monthEntryOpen(month, { policy: spiritualPolicy, reminders, studentId })
      : true;
    return { open, deadline: info.deadline };
  };
  const monthDefault = monthStatusOf('');
  if (!students.length) { showToast('لا يوجد دارسون لهذه الدفعة', 'error'); return; }
  const rows = students.map((student, index) => {
    const records = AppData.visitationNotes.filter(n =>
      n.type === 'spiritualDaily' && !n.archived && String(n.studentId) === String(student.id) && String(n.noteDate || '').startsWith(month)
    );
    const recordedDays = [...new Set(records.map(n => n.noteDate))].length;
    const stats = engineStats(records);
    const cells = Object.keys(itemLabels).map(key => {
      const item = stats.find(stat => stat.key === key);
      const done = item ? item.done : new Set(records.filter(n => n.items?.[key] === true).map(n => n.noteDate)).size;
      const req = item ? item.required : recordDays;
      const percent = item ? item.percent : Math.min(100, Math.round(done / req * 100));
      return `<td><strong>${percent}%</strong><br><small>${done}/${req}<br>ترتيب العدد: ${RankingEngine.text(ranks.byItem[key]?.get(String(student.id)))}</small></td>`;
    }).join('');
    const approved = records.length > 0 && records.every(n => n.reviewStatus === 'approved');
    const status = monthStatusOf(student.id);
    const statusCell = status.open
      ? `جارٍ<br><small>لم يُغلق بعد — حتى ${printDate(status.deadline)}</small>`
      : `مغلق<br><small>الموعد كان ${printDate(status.deadline)}</small>`;
    return `<tr><td>${index + 1}</td><td>${Helpers.escapeHtml(student.name)}<br><code>${Helpers.escapeHtml(student.id)}</code></td><td>${recordedDays}<br><small>${RankingEngine.text(ranks.days.get(String(student.id)))}</small></td>${cells}<td>${approved ? 'معتمد' : 'قيد الاعتماد'}</td><td>${statusCell}</td></tr>`;
  }).join('');
  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long' });
  const batchLabel = batchFilter === 'all' ? 'جميع الدفعات' : `دفعة ${batchFilter}`;
  openPrintWindow(`
    <div class="print-area">
      <div class="print-header"><h1>☩ كشف النوتة الروحية الشهري ☩</h1><p>${AppData.settings.centerName}</p><p>${monthLabel} - ${batchLabel}</p><p>${monthDefault.open ? `حالة الشهر: جارٍ — لم يُغلق بعد، وآخر موعد لتسجيله ${printDate(monthDefault.deadline)}` : `حالة الشهر: مغلق — كان موعده ${printDate(monthDefault.deadline)}`}</p><p>${RankingEngine.reportScope()}. ترتيب تشغيلي حسب عدد التكرارات وأيام التسجيل.</p></div>
      <table style="font-size:0.72rem;"><thead><tr><th>#</th><th>الاسم والرمز</th><th>أيام مسجلة</th>${Object.values(itemLabels).map(label => `<th>${label}</th>`).join('')}<th>اعتماد الشهر</th><th>حالة الشهر</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="print-footer">النسب على مقياس النوتة نفسه: ${Helpers.escapeHtml(spiritualScaleNote(spiritualPolicy, AttendanceEngine.currentTermKey()))}<br>محسوبة آليًا من السجلات اليومية. تم الطباعة بواسطة: ${Helpers.escapeHtml(State.currentUser?.data?.name || '—')}</div>
    </div>
  `, `نوتة_شهرية_${month}_${batchFilter}`);
}

/* كود الخادم على الكارت: معرّف المستند (uid) ليس كودًا، فلا يُطبع مكانه.
   الخادم بلا كود يُقال عنه «لم يُسجَّل» بدل رقم لا معنى له على ورقة. */
function servantCardCode(servant) {
  const code = String(servant?.code || '').trim();
  return code || 'لم يُسجَّل';
}

function printServantCard(servantId) {
  const dir = typeof AppData.getStaffDirectory === 'function' ? AppData.getStaffDirectory() : (AppData.servants || []);
  const s = dir.find(x => String(x.id) === String(servantId) || String(x.uid || '') === String(servantId));
  if (!s) return;
  const esc = v => Helpers.escapeHtml(v === undefined || v === null || String(v).trim() === '' ? '—' : String(v));
  const roles = Helpers.getServantAdminRoles(s).map(r => Helpers.getServantAdminRoleLabel(r)).filter(Boolean);
  const subjects = Helpers.getServantSubjects(s).map(sub => Helpers.getSubjectLabel(sub)).filter(Boolean);
  const classes = Helpers.getServantClassGroups(s).filter(Boolean);
  const accountTypeLabel = (Helpers.getStaffAccountTypeOptions().find(o => o.value === Helpers.getStaffAccountType(s)) || {}).label || '—';
  const statusLabel = s.accountStatus === 'suspended' || (s.active === false && s.accountStatus !== 'pending')
    ? 'موقوف' : s.accountStatus === 'pending' ? 'بانتظار التفعيل' : 'نشط';
  openPrintWindow(`
    <div class="print-area">
      <div class="print-header"><h1>☩ ${esc(AppData.settings?.centerName)} ☩</h1><p>${esc(AppData.settings?.slogan || '')}</p></div>
      <div style="text-align:center;padding:20px;border:3px double #0B1F3A;border-radius:12px;max-width:450px;margin:20px auto;">
        <div style="font-size:30px;color:#C9A227;">☩</div>
        <h3 style="color:#0B1F3A;margin:10px 0;">${esc(s.name || s.email || s.id)}</h3>
        <code style="background:#f0f0f0;padding:4px 10px;border-radius:6px;font-weight:bold;">${esc(servantCardCode(s))}</code>
        <div style="margin-top:14px;text-align:right;font-size:13px;">
          <p><strong>نوع الحساب:</strong> ${esc(accountTypeLabel)}</p>
          <p><strong>حالة الحساب:</strong> ${esc(statusLabel)}</p>
          <p><strong>الهاتف:</strong> ${esc(s.phone || s.phone1)}</p>
          <p><strong>البريد الإلكتروني:</strong> ${esc(s.email)}</p>
          <p><strong>الدفعات:</strong> ${esc(classes.length ? classes.join(' • ') : '—')}</p>
          <p><strong>المواد:</strong> ${esc(subjects.length ? subjects.join('، ') : '—')}</p>
          <p><strong>الأدوار:</strong> ${esc(roles.length ? roles.join('، ') : 'عرض فقط')}</p>
        </div>
      </div>
    </div>
  `, `بطاقة_خادم_${s.name || s.id}`);
}

function printStudentCard(studentId) {
  const s = AppData.students.find(x => x.id === studentId);
  /* الخريج يُطبع ببيان تخرجه لا بكارت الدارس */
  if (typeof Graduates !== 'undefined' && Graduates.isGraduate(s)) { Graduates.printFile(s.id); return; }
  if (!s) return;
  openPrintWindow(`
    <div class="print-area">
      <div class="print-header"><h1>☩ ${AppData.settings.centerName} ☩</h1><p>${AppData.settings.slogan || ''}</p></div>
      <div style="text-align:center;padding:20px;border:3px double #0B1F3A;border-radius:12px;max-width:450px;margin:20px auto;">
        <div style="font-size:30px;color:#C9A227;">☩</div>
        <h3 style="color:#0B1F3A;margin:10px 0;">${s.name}</h3>
        <code style="background:#f0f0f0;padding:4px 10px;border-radius:6px;font-weight:bold;">${s.id}</code>
        <div style="margin-top:14px;text-align:right;font-size:13px;">
          <p><strong>الكتاب:</strong> ${s.stage}</p>
          <p><strong>الدفعة:</strong> ${s.classGroup}</p>
          <p><strong>النوع:</strong> ${s.gender}</p>
          <p><strong>الهاتف:</strong> ${s.phone1 || '—'}</p>
          <p><strong>الرتبة:</strong> ${s.deaconRank || '—'}</p>
          <p><strong>الكنيسة:</strong> ${s.church || '—'}</p>
          <p><strong>أضيف بواسطة:</strong> ${Helpers.getStudentAdder(s)}</p>
        </div>
      </div>
    </div>
  `, `بطاقة_${s.name}`);
}

/* كل ترمات الدارس: سجلاته المحفوظة + ترمات التقويم التي فيها بيانات.
   لا يُسقط ترمًا رسب فيه ولا ترمًا قديمًا غير موسوم. */
function academicTermList(student) {
  const catalog = (typeof TermPerformance !== 'undefined') ? TermPerformance.catalog() : [];
  const saved = (Array.isArray(student?.academicTerms) ? student.academicTerms : []).filter(item => item && item.termId);
  const map = new Map();
  catalog.forEach(period => {
    map.set(String(period.id), {
      id: String(period.id),
      studyBook: period.studyBook || '',
      termLabel: period.termLabel || '',
      academicYear: period.academicYear || '',
      startDate: period.startDate || '',
      endDate: period.endDate || ''
    });
  });
  saved.forEach(record => {
    const key = String(record.termId);
    const base = map.get(key) || {};
    map.set(key, {
      id: key,
      studyBook: record.studyBook || base.studyBook || '',
      termLabel: record.term || base.termLabel || '',
      academicYear: record.academicYear || base.academicYear || '',
      startDate: record.termStart || base.startDate || '',
      endDate: record.termEnd || base.endDate || ''
    });
  });
  return [...map.values()].sort((a, b) => String(a.startDate || a.id).localeCompare(String(b.startDate || b.id)));
}

/* الأقسام الأربعة في الطباعة: الحضور، النوتة الروحية (٦ بنود)، أعمال السنة، الامتحانات.
   كل قسم بنسبته وحدوده، وحالتا الأهلية (دخول الامتحان / أهلية الخدمة) فوقها. */
function resultSectionsPrintHtml(sections, limits, fmt, options = {}) {
  const esc = value => Helpers.escapeHtml(value === null || value === undefined ? '' : String(value));
  const att = sections.attendance || {};
  const spi = sections.spiritual || {};
  const yw = sections.yearWork || {};
  const ex = sections.exams || {};
  const gates = options.gates || {};
  const spiritualRows = (spi.items || []).map(item => `<tr>
      <td>${esc(item.label || item.key)}</td>
      <td>${item.kind === 'monthly' ? `${fmt(item.perMonth)} مرة شهريًا` : 'يوميًا'}</td>
      <td>${Helpers.fraction(item.done, item.required)}</td>
      <td>${fmt(item.percent)}%</td>
      <td>${item.passed ? 'مستوفٍ' : 'أقل من الحد'}</td>
    </tr>`).join('');
  const yearWorkRows = (yw.items || []).map(item => `<tr>
      <td>${esc(item.label || item.key)}</td>
      <td>${item.isBonus ? 'بونص' : 'مسابقة'}</td>
      <td>${Helpers.fraction(item.score, item.max)}</td>
      <td>${fmt(item.percent)}%</td>
    </tr>`).join('');
  const examRows = (ex.subjects || []).map(row => {
    const grade = (row.grade === undefined || row.grade === null) ? row.examPercent : row.grade;
    const statusKey = row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'));
    return `<tr>
      <td>${esc(row.label || (row.subject && Helpers.getSubjectLabel(row.subject, row.subjectLabel || '') !== '—' ? Helpers.getSubjectLabel(row.subject, row.subjectLabel || '') : row.subject))}${row.carried ? ' <small>(محمولة)</small>' : ''}</td>
      <td>${grade === null || grade === undefined ? '—' : fmt(grade)}</td>
      <td>${statusKey === 'passed' ? esc(row.gradeLabel || RankingEngine.gradeLabel(grade, { minSubjectPass: limits.minSubjectPass }).label) : '—'}</td>
      <td>${statusKey === 'passed' ? 'ناجح' : (statusKey === 'failed' ? 'محمولة — تُعاد' : 'بلا امتحان')}</td>
    </tr>`;
  }).join('');
  const carriedLine = (ex.carriedIn || []).length
    ? `<div class="print-meta"><span><strong>مواد محمولة على هذا الترم:</strong> ${esc((ex.carriedIn || []).map(item => item.label || item.subject).join('، '))}</span></div>`
    : '';
  return `<div style="margin-top:8px">
      <div class="print-meta" style="font-size:11pt;">
        <span><strong>مؤهل لدخول الامتحان:</strong> ${gates.examEntry ? 'نعم' : 'لا'}</span>
        <span><strong>مؤهل للخدمة:</strong> ${gates.service ? 'نعم' : 'لا'}</span>
        <span><strong>الحدود:</strong> ${esc(ResultEngine.limitsSummary({ limits }))}</span>
      </div>
      <h4 style="margin:8px 0 4px">١) الحضور</h4>
      <div class="print-meta">
        <span>نسبة الحضور المعتمدة: <strong>${fmt(att.percent)}%</strong></span>
        <span>الحضور الفعلي: ${fmt(att.actualPercent)}%</span>
        <span>شرط دخول الامتحان: ${fmt(limits.minExamEntryPercent)}%</span>
        <span>النقاط: ${Helpers.fraction(att.points, att.max)}</span>
        <span>حاضر ${fmt(att.present)} • غائب ${fmt(att.absent)} • تأخير ${fmt(att.late)}</span>
      </div>
      <h4 style="margin:8px 0 4px">٢) النوتة الروحية — كل بند من ١٠٠ والحد ${fmt(limits.spiritualRequired)}%</h4>
      <div class="print-meta"><span>الإجمالي: <strong>${fmt(spi.overall)}%</strong></span><span>شهور محسوبة: ${fmt(spi.months)}</span></div>
      <table><thead><tr><th>البند</th><th>المطلوب</th><th>المُنفَّذ / المطلوب</th><th>النسبة</th><th>الحالة</th></tr></thead><tbody>${spiritualRows || '<tr><td colspan="5">لا توجد بنود</td></tr>'}</tbody></table>
      <h4 style="margin:8px 0 4px">٣) أعمال السنة — المسابقات الخمس + البونص (شرط أهلية الخدمة ${fmt(limits.serviceRequired)}%)</h4>
      <div class="print-meta"><span>النسبة المعروضة: <strong>${fmt(yw.percent)}%</strong></span><span>المجموع الخام: ${Helpers.fraction(yw.total, yw.max)}</span><span>البونص: ${fmt(yw.bonus)}</span><span>الخصومات: ${fmt(yw.deductions)}</span></div>
      <table><thead><tr><th>البند</th><th>النوع</th><th>الدرجة</th><th>النسبة</th></tr></thead><tbody>${yearWorkRows || '<tr><td colspan="4">لا توجد بنود</td></tr>'}</tbody></table>
      <h4 style="margin:8px 0 4px">٤) الامتحانات — درجة المادة = درجة الامتحان من ١٠٠ (حد النجاح ${fmt(limits.minSubjectPass)}%)</h4>
      ${carriedLine}
      <table><thead><tr><th>المادة</th><th>درجة الامتحان</th><th>التقدير</th><th>الحالة</th></tr></thead><tbody>${examRows || '<tr><td colspan="4">لا توجد مواد</td></tr>'}</tbody></table>
      ${options.graduation ? `<div class="print-meta"><span><strong>التخرج:</strong> ${fmt(options.graduation.passedBooks)} من ${fmt(options.graduation.totalBooks)} كتب مجتازة${options.graduation.graduated ? ' — مستوفٍ لشروط التخرج' : ''}</span></div>` : ''}
    </div>`;
}

function buildStudentAcademicFileHtml(student, index, total, rankCache = new Map()) {
  if (!student || typeof ResultEngine === 'undefined') return '';
  const fmt = value => (value === null || value === undefined || Number.isNaN(Number(value)))
    ? '—'
    : Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const evaluations = (AppData.evaluations || []).filter(record => String(record.studentId) === String(student.id));
  const terms = academicTermList(student);
  /* الترم المُعاد: يُقال في رأس الترم الذي يعيده، من السجل المعتمد لا من التخمين */
  const repeatLinks = (typeof Helpers !== 'undefined' && typeof Helpers.repeatTermLinks === 'function')
    ? Helpers.repeatTermLinks(terms.map(period => {
      const entry = (Array.isArray(student.academicTerms) ? student.academicTerms : [])
        .find(item => item && String(item.termId) === String(period.id)) || null;
      return { termId: period.id, termLabel: period.termLabel, academicYear: period.academicYear, book: period.studyBook, resultStatus: String(entry?.resultStatus || ''), entry };
    }))
    : new Map();
  const summaryRows = [];
  const sections = [];
  terms.forEach(period => {
    const saved = TermPerformance.resultEntry(student, period.id);
    const status = saved.resultStatus || 'not_created';
    const live = ResultEngine.evaluate(student, period.id);
    const useSaved = status === 'approved' && Array.isArray(saved.subjects) && saved.subjects.length > 0;
    const hasData = useSaved || live.rows.some(row => row.hasData) || live.courseworkTotal > 0 || live.spiritualCommitment > 0;
    if (!hasData && status === 'not_created') return;
    const limits = (useSaved && saved.limits) ? saved.limits : live.limits;
    const view = useSaved ? {
      verdictLabel: saved.verdictLabel || live.verdict.label,
      verdictKey: saved.verdictKey || live.verdict.key,
      gates: saved.gates || live.gates,
      graduation: saved.graduation || live.graduation,
      sections: saved.sections || live.sections,
      reasons: Array.isArray(saved.reasons) && saved.reasons.length ? saved.reasons : live.reasons
    } : {
      verdictLabel: live.verdict.label,
      verdictKey: live.verdict.key,
      gates: live.gates,
      graduation: live.graduation,
      sections: live.sections,
      reasons: live.reasons
    };
    const label = [period.studyBook, period.termLabel, period.academicYear].filter(Boolean).join(' — ') || period.id;
    summaryRows.push(`<tr>
        <td>${Helpers.escapeHtml(label)}</td>
        <td>${Helpers.escapeHtml([period.startDate, period.endDate].filter(Boolean).join(' ← ') || '—')}</td>
        <td>${Helpers.escapeHtml(RESULT_STATUSES[status] || 'لم تُنشأ')}</td>
        <td><strong>${Helpers.escapeHtml(view.verdictLabel)}</strong></td>
        <td>${Helpers.fraction((view.sections.exams || {}).entered, ((view.sections.exams || {}).subjects || []).length)}</td>
        <td>${Helpers.escapeHtml(saved.approvedAt ? (Helpers.formatDateTime(saved.approvedAt) || '—') : '—')}</td>
      </tr>`);
    const ranks = RankingEngine.academicRankLines(student, period.id, rankCache);
    sections.push(`
      <div style="margin-top:14px">
        <h3 style="margin:0 0 6px">${Helpers.escapeHtml(label)}</h3>
        ${repeatLinks.get(String(period.id)) ? `<div class="print-meta"><span><strong>إعادة للترم:</strong> ${Helpers.escapeHtml([repeatLinks.get(String(period.id)).termLabel || repeatLinks.get(String(period.id)).termId, repeatLinks.get(String(period.id)).academicYear].filter(Boolean).join(' — '))}</span></div>` : ''}
        <div class="print-meta">
          <span><strong>المدة:</strong> ${Helpers.escapeHtml(period.startDate || '—')} إلى ${Helpers.escapeHtml(period.endDate || '—')}</span>
          <span><strong>حالة النتيجة:</strong> ${Helpers.escapeHtml(RESULT_STATUSES[status] || 'لم تُنشأ')}</span>
          <span><strong>موقف الدارس:</strong> ${Helpers.escapeHtml(view.verdictLabel)}</span>
        </div>
        ${ranks.length ? `<div class="print-meta"><span><strong>ترتيب حالي مستقل عن الاعتماد:</strong> ${RankingEngine.reportScope()}<br>${ranks.join(' • ')}</span></div>` : ''}
        ${resultSectionsPrintHtml(view.sections || {}, limits, fmt, { gates: view.gates, graduation: view.graduation })}
        ${view.reasons.length ? `<div class="print-meta"><span><strong>موقف الدارس الحالي بسبب:</strong> ${Helpers.escapeHtml(view.reasons.join(' • '))}</span></div>` : ''}
        <div class="print-meta">
          <span><strong>المصدر:</strong> ${useSaved ? 'النتيجة المعتمدة المحفوظة' : 'حساب حالي من السجلات المسجّلة'}</span>
          <span><strong>الاحتساب:</strong> ${Helpers.escapeHtml(saved.computedBy || '—')}${saved.computedByRoleLabel ? ` (${Helpers.escapeHtml(saved.computedByRoleLabel)})` : ''} — ${Helpers.escapeHtml(Helpers.formatDateTime(saved.computedAt) || '—')}</span>
          <span><strong>الاعتماد:</strong> ${Helpers.escapeHtml(saved.approvedBy || '—')}${saved.approvedByRoleLabel ? ` (${Helpers.escapeHtml(saved.approvedByRoleLabel)})` : ''} — ${Helpers.escapeHtml(Helpers.formatDateTime(saved.approvedAt) || '—')}</span>
        </div>
        ${policyUsedPrintHtml(saved.policyUsed)}
      </div>`);
  });
  const coursework = CourseworkEngine.total(evaluations, student.id);
  const courseworkRecords = evaluations.filter(record => record.subject === 'coursework' || record.courseworkType || record.isBonus || record.isDeduction);
  const approvedTerms = terms.filter(period => (TermPerformance.resultEntry(student, period.id).resultStatus || '') === 'approved').length;
  return `<div class="print-area">
      <div class="print-header">
        <h1>☩ ${Helpers.escapeHtml(AppData.settings.centerName)} ☩</h1>
        <p>السجل الأكاديمي الشامل${total > 1 ? ` — ${index} من ${total}` : ''}</p>
      </div>
      <div class="print-meta">
        <span><strong>الاسم:</strong> ${Helpers.escapeHtml(student.name || '—')}</span>
        <span><strong>الكود:</strong> ${Helpers.escapeHtml(student.id || '—')}</span>
        <span><strong>الدفعة:</strong> ${Helpers.escapeHtml(student.batchYear || student.classGroup || '—')}</span>
        <span><strong>القيد:</strong> ${Helpers.escapeHtml(student.status || '—')}</span>
      </div>
      <div class="print-meta">
        <span><strong>عدد الترمات في الملف:</strong> ${summaryRows.length}</span>
        <span><strong>الترمات المعتمدة:</strong> ${approvedTerms}</span>
        <span><strong>الكتاب الدراسي:</strong> ${Helpers.escapeHtml(student.studyBook || '—')}</span>
      </div>
      <h3 style="margin:14px 0 6px">ملخص الترمات</h3>
      <table><thead><tr><th>الترم</th><th>المدة</th><th>حالة النتيجة</th><th>موقف الدارس</th><th>مواد لها درجة</th><th>تاريخ الاعتماد</th></tr></thead><tbody>${summaryRows.join('') || '<tr><td colspan="6">لا توجد ترمات مسجّلة</td></tr>'}</tbody></table>
      <div style="break-before:page;page-break-before:always"></div>
      ${sections.join('') || '<div class="print-meta"><span>لا توجد سجلات أكاديمية مسجّلة لهذا الدارس حتى الآن.</span></div>'}
      <div style="break-inside:avoid;page-break-inside:avoid">
        <h3 style="margin-top:16px">تفصيل أعمال السنة (كل الترمات)</h3>
        <div class="print-meta"><span>أساس أعمال السنة: ${coursework.core} / 100</span><span>البونص: ${coursework.bonus} / 20</span><span>الخصم: ${coursework.deductions}</span><span><strong>الإجمالي: ${coursework.total} / 120</strong></span></div>
        <table><thead><tr><th>البند</th><th>الدرجة</th><th>من</th><th>الملاحظات</th></tr></thead><tbody>
          ${courseworkRecords.length ? courseworkRecords.map(record => {
            const core = CourseworkEngine.types().find(item => item.key === record.courseworkType);
            const bonus = CourseworkEngine.bonusItems().find(item => item.key === record.courseworkType);
            const label = record.isDeduction ? 'خصم من البونص' : (bonus?.label || core?.label || record.componentLabel || record.courseworkType || 'تقييم');
            return `<tr><td>${Helpers.escapeHtml(label)}</td><td>${Helpers.escapeHtml(record.score ?? '—')}</td><td>${Helpers.escapeHtml(record.maxScore ?? 20)}</td><td>${Helpers.escapeHtml(record.note || '—')}</td></tr>`;
          }).join('') : '<tr><td colspan="4">لا توجد تقييمات مسجلة</td></tr>'}
        </tbody></table>
      </div>
      <div class="print-footer">النتائج محسوبة من السجلات المسجّلة وحدود النجاح المحفوظة في السياسات، والمعتمد منها مقروء من ملف الدارس. تمت الطباعة بواسطة: ${Helpers.escapeHtml(State.currentUser?.data?.name || '—')} • ${new Date().toLocaleString('ar-EG')}</div>
    </div>`;
}

function printStudentAcademicFile(id) {
  const student = AppData.students.find(s => String(s.id) === String(id));
  if (typeof Graduates !== 'undefined' && Graduates.isGraduate(student)) { Graduates.printFile(student.id); return; }
  if (!student) return showToast('لم يتم العثور على الطالب', 'error');
  const html = buildStudentAcademicFileHtml(student, 1, 1);
  if (!html) return showToast('تعذر تجهيز السجل الأكاديمي', 'error');
  openPrintWindow(html, `ملف_${student.name}`);
}

function printStudentsAcademicFiles(students) {
  const list = Array.isArray(students) ? students : [];
  if (!list.length) return showToast('لا يوجد دارسون للطباعة', 'error');
  if (typeof ResultEngine === 'undefined') return showToast('محرك النتيجة غير متاح', 'error');
  const rankCache = new Map();
  const pages = list.map((student, index) => {
    const html = buildStudentAcademicFileHtml(student, index + 1, list.length, rankCache);
    if (!html) return '';
    const pageBreak = index < list.length - 1 ? ' style="break-after:page;page-break-after:always;"' : '';
    return html.replace('<div class="print-area">', `<div class="print-area"${pageBreak}>`);
  }).filter(Boolean).join('');
  if (!pages) return showToast('تعذر تجهيز السجلات', 'error');
  openPrintWindow(pages, `السجل_الأكاديمي_${list.length}_دارس`);
}

/* سطر سياسة الترم كما حُكم بها فعلًا، مع من ضبطها: يُقرأ من السجل المحفوظ لا من الإعدادات الحالية،
   فالطبع بعد سنين يقول اسم من كان ومن أي دور. */
function policyUsedPrintHtml(policyUsed) {
  if (!policyUsed) return '';
  const setBy = policyUsed.setBy || {};
  const who = [setBy.name, setBy.roleLabel ? `(${setBy.roleLabel})` : ''].filter(Boolean).join(' ');
  const when = setBy.at ? Helpers.formatDateTime(setBy.at) : '';
  const state = policyUsed.frozen ? 'سياسة الترم المجمّدة' : 'سياسة الترم الجارية';
  const values = (typeof ResultEngine !== 'undefined' && typeof ResultEngine.policySummary === 'function')
    ? ResultEngine.policySummary(policyUsed)
    : '';
  return `<div class="print-meta"><span><strong>${state} (إصدار ${Helpers.escapeHtml(policyUsed.settingsVersion || '—')}):</strong> ${Helpers.escapeHtml(values || '—')}${who ? ` — ضبطها: ${Helpers.escapeHtml(who)}${when ? ` في ${Helpers.escapeHtml(when)}` : ''}` : ''}</span></div>`;
}

function buildResultStatementHtml(student, termId, index, total, rankCache = new Map()) {
  if (!student || typeof ResultEngine === 'undefined') return '';
  const term = termId || TermPerformance.currentTermId();
  const ranks = RankingEngine.academicRankLines(student, term, rankCache);
  const live = ResultEngine.evaluate(student, term);
  const saved = TermPerformance.resultEntry(student, term);
  const status = saved.resultStatus || 'not_created';
  const useSaved = status === 'approved' && Array.isArray(saved.subjects) && saved.subjects.length > 0;
  const period = live.period || {};
  const limits = (useSaved && saved.limits) ? saved.limits : live.limits;
  const view = useSaved ? {
    verdictLabel: saved.verdictLabel || live.verdict.label,
    gates: saved.gates || live.gates,
    graduation: saved.graduation || live.graduation,
    sections: saved.sections || live.sections,
    reasons: Array.isArray(saved.reasons) && saved.reasons.length ? saved.reasons : live.reasons
  } : {
    verdictLabel: live.verdict.label,
    gates: live.gates,
    graduation: live.graduation,
    sections: live.sections,
    reasons: live.reasons
  };
  const fmt = value => (value === null || value === undefined || Number.isNaN(Number(value)))
    ? '—'
    : Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
  return `<div class="print-area">
      <div class="print-header">
        <h1>☩ ${Helpers.escapeHtml(AppData.settings.centerName)} ☩</h1>
        <p>بيان نتيجة الترم${total > 1 ? ` — ${index} من ${total}` : ''}</p>
        <p>${Helpers.escapeHtml([period.studyBook, period.termLabel || period.term, period.academicYear].filter(Boolean).join(' — ') || term)}</p>
      </div>
      <div class="print-meta">
        <span><strong>الاسم:</strong> ${Helpers.escapeHtml(student.name || '—')}</span>
        <span><strong>الكود:</strong> ${Helpers.escapeHtml(student.id || '—')}</span>
        <span><strong>الدفعة:</strong> ${Helpers.escapeHtml(student.batchYear || student.classGroup || '—')}</span>
      </div>
      <div class="print-meta">
        <span><strong>المدة:</strong> ${Helpers.escapeHtml(period.startDate || '—')} إلى ${Helpers.escapeHtml(period.endDate || '—')}</span>
        <span><strong>حالة النتيجة:</strong> ${Helpers.escapeHtml(RESULT_STATUSES[status] || 'لم تُنشأ')}</span>
      </div>
      <div class="print-meta" style="margin-top:8px;font-size:12pt;">
        <span><strong>موقف الدارس: ${Helpers.escapeHtml(view.verdictLabel)}</strong></span>
      </div>
      ${ranks.length ? `<div class="print-meta"><span><strong>ترتيب حالي مستقل عن الاعتماد:</strong> ${RankingEngine.reportScope()}<br>${ranks.join(' • ')}</span></div>` : ''}
      ${resultSectionsPrintHtml(view.sections || {}, limits, fmt, { gates: view.gates, graduation: view.graduation })}
      ${view.reasons.length ? `<div class="print-meta"><span><strong>موقف الدارس الحالي بسبب:</strong> ${Helpers.escapeHtml(view.reasons.join(' • '))}</span></div>` : ''}
      <div class="print-meta"><span><strong>حدود النجاح المستخدمة:</strong> ${Helpers.escapeHtml(ResultEngine.limitsSummary({ limits }))}</span></div>
      ${useSaved ? '<div class="print-meta"><span><strong>المصدر:</strong> النتيجة المعتمدة المحفوظة في ملف الدارس</span></div>' : ''}
      <div class="print-meta"><span><strong>الاحتساب:</strong> ${Helpers.escapeHtml(saved.computedBy || '—')}${saved.computedByRoleLabel ? ` (${Helpers.escapeHtml(saved.computedByRoleLabel)})` : ''} — ${Helpers.escapeHtml(Helpers.formatDateTime(saved.computedAt) || '—')}</span><span><strong>الاعتماد:</strong> ${Helpers.escapeHtml(saved.approvedBy || '—')}${saved.approvedByRoleLabel ? ` (${Helpers.escapeHtml(saved.approvedByRoleLabel)})` : ''} — ${Helpers.escapeHtml(Helpers.formatDateTime(saved.approvedAt) || '—')}</span></div>
      ${policyUsedPrintHtml(saved.policyUsed)}
      <div class="print-footer">هذا البيان محسوب من السجلات المسجّلة في النظام، ولا يُعتد به إلا بعد اعتماد النتيجة. تمت الطباعة بواسطة: ${Helpers.escapeHtml(State.currentUser?.data?.name || '—')} • ${new Date().toLocaleString('ar-EG')}</div>
    </div>`;
}

function printStudentResultStatement(id, termId) {
  const student = AppData.students.find(s => String(s.id) === String(id));
  if (!student) return showToast('لم يتم العثور على الطالب', 'error');
  if (typeof ResultEngine === 'undefined') return showToast('محرك النتيجة غير متاح', 'error');
  const html = buildResultStatementHtml(student, termId, 1, 1);
  if (!html) return showToast('تعذر تجهيز البيان', 'error');
  openPrintWindow(html, `بيان_نتيجة_${student.name}`);
}

function printResultStatements(students, termId) {
  const list = Array.isArray(students) ? students : [];
  if (!list.length) return showToast('لا يوجد دارسون للطباعة', 'error');
  if (typeof ResultEngine === 'undefined') return showToast('محرك النتيجة غير متاح', 'error');
  const rankCache = new Map();
  const pages = list.map((student, index) => {
    const html = buildResultStatementHtml(student, termId, index + 1, list.length, rankCache);
    if (!html) return '';
    const pageBreak = index < list.length - 1 ? ' style="break-after:page;page-break-after:always;"' : '';
    return html.replace('<div class="print-area">', `<div class="print-area"${pageBreak}>`);
  }).filter(Boolean).join('');
  if (!pages) return showToast('تعذر تجهيز البيانات', 'error');
  openPrintWindow(pages, `بيانات_نتائج_${list.length}_دارس`);
}

/* ---------- هوية الورقة ----------
   كل ورقة تخرج من الخدمة تقول: اسم الخدمة، والكنيسة، واسم التقرير، ومن طبعها
   ومن أي حساب ومتى. الاسم والكنيسة من إعدادات الخدمة، والنص الافتراضي هو
   نفسه المعمول به اليوم، فمافيش تغيير في الشكل لحد ما الأب الكاهن يعدّلهم. */
const PRINT_ROLE_LABELS = {
  priest: 'القس', service_manager: 'أمين الخدمة', assistant_service_manager: 'الأمين المساعد',
  servant: 'خادم', student: 'دارس', graduate: 'خريج', dev: 'مطوّر', developer: 'مطوّر',
  admin: 'مسؤول', admin_control: 'الكنترول', monitor: 'مراقب'
};

function printIdentityNames() {
  const settings = (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const info = (settings.serviceInfo && typeof settings.serviceInfo === 'object') ? settings.serviceInfo : {};
  return {
    serviceName: String(info.serviceName || 'نظام خدمة إعداد الخدام').trim(),
    churchName: String(info.churchName || settings.centerName || 'كنيسة السيدة العذراء ومار يوحنا الحبيب — فيصل').trim()
  };
}

/* الحساب الطابع: الاسم والدور كما هما في هذه اللحظة، والوقت بتوقيت الجهاز */
function printStampInfo() {
  const user = (typeof State !== 'undefined' && State.currentUser) ? State.currentUser : {};
  const data = user.data || {};
  const role = String(data.role || user.role || '');
  const mapped = PRINT_ROLE_LABELS[role]
    || ((typeof SystemConfig !== 'undefined' && typeof SystemConfig.roleLabel === 'function') ? SystemConfig.roleLabel(role) : role);
  let when = '';
  try { when = new Date().toLocaleString('ar-EG', { dateStyle: 'long', timeStyle: 'short' }); }
  catch (error) { when = new Date().toLocaleString('ar-EG'); }
  return {
    name: String(data.name || data.fullName || data.displayName || data.email || 'حساب غير معروف'),
    label: String(mapped || '').trim(),
    when
  };
}

function printHeaderHtml(title, options = {}) {
  const { serviceName, churchName } = printIdentityNames();
  const stamp = printStampInfo();
  const page = options.pageLabel ? `<span class="pi-page">${Helpers.escapeHtml(options.pageLabel)}</span>` : '';
  return `<div class="print-identity">
    <div class="pi-service">☩ ${Helpers.escapeHtml(serviceName)} ☩</div>
    <div class="pi-church">${Helpers.escapeHtml(churchName)}</div>
    <div class="pi-title">${Helpers.escapeHtml(String(title || ''))}</div>
    <div class="pi-stamp"><span>طُبع: ${Helpers.escapeHtml(stamp.when)}</span><span>بواسطة: ${Helpers.escapeHtml(stamp.name)}${stamp.label ? ` — ${Helpers.escapeHtml(stamp.label)}` : ''}</span>${page}</div>
  </div>`;
}

function cleanPrintBodyHtml(html) {
  return String(html || '').replace(/<div class="print-header">([\s\S]*?)<\/div>/g, (block, inner) => {
    const withoutChurch = String(inner).replace(/<h1>\s*☩[^<]*☩\s*<\/h1>/g, '');
    /* نص حقيقي ولا لأ: الشرطة الفاضية والمسافات مش عنوان */
    const text = withoutChurch.replace(/<[^>]*>/g, '').replace(/[—–\-\s]/g, '');
    /* صندوق العنوان اللي فضل فاضي بعد شيل سطر الكنيسة يتشال هو كمان:
       مايفضلش شريط فاضي ولا شرطة «—» بين الهوية والورقة. */
    if (!text) return '';
    return `<div class="print-header">${withoutChurch}</div>`;
  });
}

function openPrintWindow(html, title, options = {}) {
  const win = window.open('', '_blank');
  if (!win) { showToast('❌ يرجى السماح بالنوافذ', 'error'); return; }
  const embeddedStyles = Array.from(document.querySelectorAll('style'))
    .map(style => style.innerHTML)
    .join('\n');
  const printStyles = `
    /* هوية الورقة تُطبع مرة في رأس كل صفحة: الرأس داخل جدول غلاف، ورأس الجدول
       في المتصفح يتكرر تلقائيًا أعلى كل صفحة، فلا يحتاج المستخدم يشغّل رأس
       الصفحة من إعدادات الطابعة ولا تختفي الهوية من الصفحات التالية. */
    @page { size: A4 portrait; margin: 12mm 10mm 12mm; }
    .print-shell { width: 100% !important; table-layout: fixed !important; border-collapse: collapse !important; }
    .print-shell > thead > tr > td, .print-shell > tbody > tr > td { border: 0 !important; padding: 0 !important; background: transparent !important; vertical-align: top; }
    .print-shell > thead { display: table-header-group !important; }
    .print-shell > tbody > tr { break-inside: auto !important; page-break-inside: auto !important; }
    .print-runhead { display: block; margin: 0 0 6mm; padding-bottom: 4px; text-align: center; border-bottom: 2px solid #c9a227; }
    .print-identity .pi-service { font-size: 14pt; font-weight: 800; color: #0b1f3a; line-height: 1.35; }
    .print-identity .pi-church { font-size: 11pt; font-weight: 700; color: #333; margin-top: 2px; }
    .print-identity .pi-title { font-size: 12pt; font-weight: 800; color: #7a1f2b; margin-top: 4px; }
    .print-identity .pi-stamp { display: flex; justify-content: center; gap: 14px; flex-wrap: wrap; margin-top: 4px; font-size: 8.5pt; color: #555; }
    html, body { direction: rtl; background: #fff !important; color: #111; }
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .print-area { width: 100%; margin: 0; padding: 0; }
    .print-header { min-height: 92px; margin-bottom: 14px; padding: 12px 16px 10px; border: 0; border-bottom: 3px solid #c9a227; text-align: center; }
    .print-header h1 { margin: 0 0 4px; font-size: 18pt; line-height: 1.35; color: #0b1f3a; }
    .print-header p { margin: 0; font-size: 12pt; font-weight: 700; color: #333; }
    .print-meta { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; padding: 8px 10px; background: #f7f3e8 !important; border: 1px solid #c9a227; border-radius: 5px; font-size: 10pt; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; direction: rtl; font-size: 9pt; }
    thead { display: table-header-group; }
    table th { background: #0b1f3a !important; color: #fff !important; border: 1px solid #0b1f3a; padding: 6px 4px; text-align: center; font-size: 8pt; }
    table td { border: 1px solid #b9b9b9; padding: 6px 5px; text-align: right; font-size: 9pt; }
    tbody tr:nth-child(even) td { background: #f8f8f8 !important; }
    tbody tr { break-inside: avoid; }
    .print-footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #c9a227; text-align: center; color: #555; font-size: 8pt; }
    /* الورقة لا تتبع عرض النافذة: الجدول يبقى جدولًا بأعمدته على الهاتف كما على المكتب،
       لأن النافذة تُفتح بعرض الجهاز. القواعد المتجاوبة في أنماط التطبيق تُلغى هنا صراحةً. */
    html, body { min-width: 760px; }
    .print-area { width: 186mm; max-width: none; }
    table { display: table !important; table-layout: fixed !important; width: 100% !important; }
    thead { display: table-header-group !important; }
    tbody { display: table-row-group !important; }
    tr { display: table-row !important; }
    th, td { display: table-cell !important; white-space: normal !important; overflow-wrap: break-word; vertical-align: top; }
    td::before, th::before, td::after, th::after { content: none !important; display: none !important; }
    .table-wrap { overflow: visible !important; }
    @media print {
      body { margin: 0; }
      button, input, select, textarea, nav, header, footer, .btn, .sidebar, .tabs { display: none !important; }
    }
  `;
  /* ورقة أفقية لمن يطلبها التقرير وحده: بقية الأوراق رأسية كما هي */
  const orientationStyles = options.orientation === 'landscape'
    ? `@page { size: A4 landscape; margin: 12mm 10mm 10mm; } html, body { min-width: 900px; } .print-area { width: 277mm; }`
    : '';
  /* سطر الكنيسة القديم داخل التقارير يتشال: الهوية فوق كل صفحة تقوله بالفعل،
     وتكراره في متن كل ورقة كان هيخلي الورقة تقول نفس السطر مرتين. */
  const bodyHtml = cleanPrintBodyHtml(html);
  /* صندوق العنوان القديم بيتظبط بعد شيل سطر الكنيسة: لو فضل فاضي بيتشال خالص
     (مايفضلش شريط فاضي ولا شرطة)، ولو فضل فيه عنوان التقرير بيتحول لسطر رفيع
     من غير إطار ولا ارتفاع محجوز، عشان مايتكررش الخط الذهبي اللي في الهوية. */
  const runHead = `<div class="print-runhead">${printHeaderHtml(title, options)}</div>`;
  /* الغلاف: رأس الجدول يحمل الهوية، والمتن كله خلية واحدة تحته */
  const shell = `<table class="print-shell"><thead><tr><td>${runHead}</td></tr></thead><tbody><tr><td>${bodyHtml}</td></tr></tbody></table>`;
  win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${Helpers.escapeHtml(title)}</title><style>${embeddedStyles}\n${printStyles}\n${orientationStyles}</style></head><body>${shell}<script>window.onload=function(){setTimeout(()=>window.print(),400);}<\/script></body></html>`);
  win.document.close();
}

