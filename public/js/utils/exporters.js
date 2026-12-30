/* ============================================================
   EXPORT FUNCTIONS
   ============================================================ */
function _canExportData() {
  const u = State.currentUser;
  if (!u || u.type === 'student') {
    showToast('⚠️ غير مصرح بتصدير البيانات', 'error');
    return false;
  }
  if (u.type === 'admin' || Helpers.canPrintReports(u.data)) return true;
  showToast('⚠️ لا تملك صلاحية تصدير البيانات', 'error');
  return false;
}
function _safeCell(v) {
  return typeof Helpers?.safeSpreadsheetCell === 'function' ? Helpers.safeSpreadsheetCell(v) : v;
}
/* تصدير موحّد لملف واحد: يمنع الفشل الصامت إن لم تُحمَّل مكتبة Excel أو منع المتصفح التنزيل،
   ويذكر عدد الصفوف واسم الملف عند النجاح. */
function _writeSheet(sheetName, rows, filePrefix) {
  const list = Array.isArray(rows) ? rows : [];
  if (typeof XLSX === 'undefined') {
    /* المكتبة تُطلب الآن لا مع الصفحة: أول ضغطة تحمّلها ثم تنفّذ التصدير نفسه */
    if (typeof LazyLibs !== 'undefined') {
      LazyLibs.run('xlsx', () => _writeSheet(sheetName, rows, filePrefix),
        () => showToast('⚠️ تعذر تحميل مكتبة تصدير Excel — تحقق من الاتصال ثم حاول مرة أخرى', 'error'));
    } else {
      showToast('⚠️ تعذر تحميل مكتبة تصدير Excel — أعد تحميل الصفحة ثم حاول مرة أخرى', 'error');
    }
    return false;
  }
  const fileName = `${filePrefix}_${Date.now()}.xlsx`;
  try {
    const ws = XLSX.utils.json_to_sheet(list);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, fileName);
  } catch (e) {
    showToast(`❌ تعذر إنشاء ملف Excel (${list.length} صف)`, 'error');
    return false;
  }
  showToast(`✅ تم تصدير ${list.length} صف إلى ${fileName}`);
  return true;
}
function exportStudentsExcel() {
  if (!_canExportData()) return;
  const rows = AppData.students.map(s => ({
    'الكود': _safeCell(s.id), 'الاسم': _safeCell(s.name), 'النوع': _safeCell(s.gender), 'الميلاد': _safeCell(s.birthdate),
    'الكتاب': _safeCell(s.stage), 'الدفعة': _safeCell(s.classGroup), 'الرتبة': _safeCell(s.deaconRank || ''),
    'هاتف 1': _safeCell(s.phone1), 'هاتف 2': _safeCell(s.phone2 || ''), 'العنوان': _safeCell(s.address || ''),
    'الاستمارة': s.formReceived ? 'نعم' : 'لا', 'الدفع': s.formPaid ? 'نعم' : 'لا',
    'أضيف بواسطة': _safeCell(Helpers.getStudentAdder(s))
  }));
  _writeSheet('الدارسين', rows, 'students');
}
function exportServantsExcel() {
  if (!_canExportData()) return;
  const rows = AppData.servants.map(s => ({
    'الكود': _safeCell(s.code), 'الاسم': _safeCell(s.name), 'الهاتف': _safeCell(s.phone),
    'الدفعات': _safeCell(Helpers.getServantClassGroups(s).join(' • ')),
    'المواد': _safeCell(Helpers.getServantSubjects(s).map(x => Helpers.getSubjectLabel(x)).join(' • ')),
    'الأدوار': _safeCell(Helpers.getServantAdminRoles(s).map(r => Helpers.getServantAdminRoleLabel(r)).join(' • '))
  }));
  _writeSheet('الخدام', rows, 'servants');
}
function exportAllGradesExcel() {
  if (!_canExportData()) return;
  /* كل القيم من إعدادات الترم المحلولة، لا من الإعداد العام الحالي */
  const exportTermId = AttendanceEngine.currentTermKey();
  const exportTerm = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.settingsFor === 'function')
    ? SystemConfig.settingsFor(exportTermId) : null;
  const tw = Number(exportTerm?.totalWeeks) || 15;
  const te = Number(exportTerm?.totalEvaluations) || 10;
  const subjects = Helpers.getSubjects();
  /* درجة المادة = درجة الامتحان وحدها من ١٠٠: لا حضور ولا تقييمات في هذه الأعمدة،
     ولا مجموع موزون للمادة ولا مجموع كلي عبر المواد. المادة بلا درجة تبقى «بلا امتحان»
     ولا تُحسب صفرًا. */
  if (!exportTerm || !exportTerm.successPolicy) {
    throw new Error(`exporters: لا سياسة للترم ${exportTermId} — تعذّر تصدير الدرجات.`);
  }
  const minPass = Number(exportTerm.successPolicy.minSubjectPass) || 50;
  const rows = AppData.students.map(s => {
    const row = { 'الكود': _safeCell(s.id), 'الاسم': _safeCell(s.name), 'الدفعة': _safeCell(s.classGroup) };
    subjects.forEach(sub => {
      const g = GRADING_SYSTEM.calculateSubjectGrade(s.id, sub.value, tw, te, exportTermId);
      row[sub.label] = g.hasExam ? g.examPercent : 'بلا امتحان';
      row[`${sub.label} - الحالة`] = g.hasExam ? (g.examPercent >= minPass ? 'ناجح' : 'محمولة') : 'بلا امتحان';
    });
    return row;
  });
  _writeSheet('الدرجات', rows, 'grades');
}
function exportAttendanceExcel() {
  if (!_canExportData()) return;
  const tw = AppData.settings.totalWeeks || 15;
  const rows = AppData.students.map(s => {
    const row = { 'الكود': _safeCell(s.id), 'الاسم': _safeCell(s.name), 'الدفعة': _safeCell(s.classGroup) };
    const att = AppData.attendance.filter(a => a.studentId === s.id && a.type !== 'visitation');
    for (let w = 1; w <= tw; w++) {
      const r = att.find(a => a.week === w);
      row[`أ${w}`] = !r ? '' : (r.status === 'present' ? 'حاضر' : 'غائب');
    }
    row['الحضور'] = att.filter(a => a.status === 'present').length;
    return row;
  });
  _writeSheet('الحضور', rows, 'attendance');
}
function exportEvaluationsExcel() {
  if (!_canExportData()) return;
  const rows = AppData.evaluations.map(e => {
    const st = AppData.students.find(s => s.id === e.studentId);
    return { 'الدارس': _safeCell(st ? st.name : e.studentId), 'الدفعة': _safeCell(st?.classGroup || ''), 'المادة': _safeCell(Helpers.getSubjectLabel(e.subject)), 'الأسبوع': e.week, 'الدرجة': e.score };
  });
  _writeSheet('أعمال السنة', rows, 'evaluations');
}
function exportExamsExcel() {
  if (!_canExportData()) return;
  const rows = AppData.exams.map(e => {
    const st = AppData.students.find(s => s.id === e.studentId);
    return { 'الدارس': _safeCell(st ? st.name : e.studentId), 'الدفعة': _safeCell(st?.classGroup || ''), 'المادة': _safeCell(Helpers.getSubjectLabel(e.subject)), 'الدرجة': e.score };
  });
  _writeSheet('الامتحانات', rows, 'exams');
}
function exportTermRankingReports() {
  if (!_canExportData()) return;
  if (typeof XLSX === 'undefined') {
    if (typeof LazyLibs !== 'undefined') {
      LazyLibs.run('xlsx', () => exportTermRankingReports(),
        () => showToast('تعذر تحميل مكتبة تصدير Excel — تحقق من الاتصال ثم حاول مرة أخرى', 'error'));
    } else {
      showToast('تعذر تحميل مكتبة تصدير Excel', 'error');
    }
    return;
  }
  const termId = termPerformanceFilters().termId;
  const scope = RankingEngine.currentScope();
  const current = State.currentUser;
  const visible = AppData.students || [];
  const students = RankingEngine.eligibleStudents(current?.type === 'servant' ? filterStudentsByServantClasses(visible, current.data) : visible);
  const shown = termPerformanceFiltered(filterStudentsByClass(students));
  if (!shown.length) return showToast('لا يوجد دارسون للتصدير', 'warning');
  const ranks = RankingEngine.performanceRanks(students, termId, scope);
  const policy = SystemConfig.termPolicies(termId);
  const period = TermPerformance.period(termId);
  const spiritualItems = TermPerformance.spiritualItems(policy.spiritualPolicy);
  const workItems = [...policy.courseworkTypes.filter(x => x.active), ...policy.courseworkBonus.filter(x => x.active)];
  const subjects = policy.subjects?.length ? policy.subjects : (AppData.subjects || []);
  const workbook = XLSX.utils.book_new();
  const place = (map, id) => map?.get(String(id))?.rank ?? '';
  const write = (name, columns, cells) => {
    const fixed = ['الكود', 'الدارس', 'الدفعة', 'الكتاب', 'نطاق الترتيب'];
    const data = shown.map(student => {
      const base = [student.id, student.name, RankingEngine.scopeKey(student, 'batch'), RankingEngine.scopeKey(student, 'book'), RankingEngine.scopeLabel(scope)];
      return [...base, ...cells(student, ranks.performance.get(String(student.id)))].map(value => typeof value === 'number' ? value : _safeCell(value));
    });
    const sheet = XLSX.utils.aoa_to_sheet([[...fixed, ...columns.map(_safeCell)], ...data]);
    sheet['!cols'] = [...fixed, ...columns].map(col => ({ wch: Math.max(13, Math.min(36, String(col).length + 5)) }));
    XLSX.utils.book_append_sheet(workbook, sheet, name);
  };
  write('الحضور', ['من', 'إلى', 'الحضور الفعلي %', 'ترتيب الحضور الفعلي', 'نقاط الحضور %', 'ترتيب النقاط', 'تأخير'], (s, p) => [
    period.startDate, period.endDate, p.attendance.percentage, place(ranks.presence, s.id), p.attendanceScorePercent, place(ranks.attendance, s.id), p.attendance.late
  ]);
  write('النوتة الروحية', [...spiritualItems.flatMap(item => [item.label + ' %', 'ترتيب ' + item.label + ' (معتمد)']), 'إجمالي %', 'ترتيب الإجمالي'], (s, p) => [
    ...spiritualItems.flatMap(item => [p.spiritual.items.find(row => row.key === item.key)?.percent ?? '', place(ranks.spiritualItems[item.key], s.id)]),
    p.spiritual.overall, place(ranks.spiritual, s.id)
  ]);
  write('أعمال السنة', [...workItems.flatMap(item => [item.label, 'ترتيب ' + item.label + ' (معتمد)']), 'الإجمالي الخام', 'النسبة المعروضة %', 'ترتيب الإجمالي'], (s, p) => {
    const details = CourseworkEngine.breakdown(p.evaluations, s.id, { types: policy.courseworkTypes, bonusItems: policy.courseworkBonus });
    const items = [...details.core, ...details.bonus];
    return [...workItems.flatMap(item => [items.find(row => row.key === item.key)?.score ?? '', place(ranks.coursework.byType[item.key], s.id)]),
      p.coursework.total, p.courseworkPercent, place(ranks.coursework.total, s.id)];
  });
  write('الامتحانات', [...subjects.flatMap(item => [item.label + ' / ١٠٠', 'تقدير ' + item.label, 'حالة ' + item.label, 'ترتيب ' + item.label + ' (معتمد)']), 'متوسط الامتحانات', 'ترتيب الإجمالي وحالته'], s => [
    ...subjects.flatMap(item => {
      const book = s.studyBook || s.class;
      if (book && item.books?.length && !item.books.includes(book)) return ['', '', '', ''];
      const score = RankingEngine.examPercent(RankingEngine.examRecord(s.id, item.value, termId));
      const grade = RankingEngine.gradeLabel(score, policy.successPolicy);
      return [score ?? '', grade.passed ? grade.label : '', score === null ? 'بلا درجة' : grade.passed ? 'ناجح' : 'محمولة وتُعاد', RankingEngine.placeLabel(ranks.exams.bySubject[item.value]?.get(String(s.id)))];
    }), ranks.exams.averageOf(s) ?? '', RankingEngine.examPlace(ranks.exams, s)
  ]);
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(workbook, `khodam-term-reports-${Date.now()}.xlsx`);
  showToast('تم تصدير أربعة كشوف منفصلة');
}

function exportPDF() {
  if (!_canExportData()) return;
  if (!(window.jspdf && window.jspdf.jsPDF)) {
    /* نفس المبدأ: مكتبة PDF تُطلب عند الطباعة فقط */
    if (typeof LazyLibs !== 'undefined') {
      showToast('جارٍ تجهيز ملف PDF...', 'info');
      LazyLibs.run('jspdf', () => exportPDF(),
        () => showToast('⚠️ تعذر تحميل مكتبة PDF — تحقق من الاتصال ثم حاول مرة أخرى', 'error'));
    } else {
      showToast('⚠️ تعذر تحميل مكتبة PDF', 'error');
    }
    return;
  }
  showToast('جاري إنشاء PDF...', 'info');
  setTimeout(() => {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('نظام خدمة إعداد الخدام - تقرير', 105, 20, { align: 'center' });
    let y = 40;
    AppData.students.slice(0, 40).forEach((s, i) => {
      if (y > 280) { doc.addPage(); y = 20; }
      doc.text(`${i + 1}. ${s.id} - ${s.name} - ${s.classGroup}`, 10, y);
      y += 7;
    });
    doc.save('report.pdf');
    showToast('✅ تم');
  }, 500);
}

/* ============================================================
   PRINT FUNCTIONS
   ============================================================ */
