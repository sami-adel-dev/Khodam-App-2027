/* ============================================================
   مركز التقارير — Reports Center
   محرك تقارير موحّد: أقسام رئيسية ← تقرير ← شريط فلاتر سياقي ← جدول
   كل تقرير يُبنى من بيانات النظام الحالية دون إعادة حساب الترمات السابقة.
   ============================================================ */

const REPORTS_SECTIONS = [
  { key: 'students', label: 'تقارير الدارسين', icon: '👨‍🎓', description: 'البيانات والحضور والتقييمات والنتائج' },
  { key: 'cases', label: 'مركز متابعة الحالات', icon: '🧭', description: 'تجميع الحالات التي تحتاج تدخلاً في مكان واحد' },
  { key: 'servants', label: 'تقارير الخدام', icon: '👨‍🏫', description: 'البيانات والتكليفات ومتابعة الخدمة' },
  { key: 'graduates', label: 'تقارير الخريجين', icon: '🎓', description: 'الدفعات والتخرج والاعتمادات' },
  { key: 'admin', label: 'التقارير الإدارية', icon: '📊', description: 'الإحصائيات والمقارنات والتدقيق' }
];

// مجموعات الوصول لصلاحيات التقارير التفصيلية (تُدار من الإعدادات)
const REPORT_ACCESS_GROUPS = [
  { key: 'leadership', label: 'قيادة الخدمة', roles: ['priest', 'service_manager', 'main_control', 'admin_control', 'service_supervisor', 'assistant_service_manager'] },
  { key: 'supervisors', label: 'المشرفون', roles: ['class_supervisor', 'curriculum_supervisor', 'attendance_supervisor', 'spiritual_supervisor', 'subject_teacher'] },
  { key: 'assistants', label: 'الأمناء المساعدون', roles: ['monitor'] }
];

const ReportsCenter = {
  section: 'students',
  report: { students: 'students_data', cases: 'cases_priority', servants: 'servants_data', graduates: 'graduates_batch', admin: 'overview' },
  filters: {},
  columns: {},
  showColumns: false,
  search: '',
  sort: { key: null, dir: 'asc' },
  last: null
};

/* ─── أدوات مشتركة ─────────────────────────────────────────── */
function reportsBookOf(s) { return s?.studyBook || s?.class || ''; }
function reportsBatchOf(s) { return String(s?.studyBatchYear || s?.batchYear || s?.classGroup || ''); }
function reportsFilterStudents(ctx) {
  return AppData.students.filter(s => {
    if (ctx.book && ctx.book !== 'all' && reportsBookOf(s) !== ctx.book) return false;
    if (ctx.batch && ctx.batch !== 'all' && reportsBatchOf(s) !== String(ctx.batch)) return false;
    if (ctx.academicYear && ctx.academicYear !== 'all') {
      const year = String(s.academicYear || s.trainingYear || '');
      if (year !== ctx.academicYear) return false;
    }
    return true;
  });
}
function reportsNoteApproval(records) {
  if (!records.length) return 'لا يوجد';
  return records.every(n => n.reviewStatus === 'approved') ? 'معتمد' : 'قيد الاعتماد';
}
/* حدود التقرير تُقرأ من سياسة الترم نفسها التي يحكم بها المحرك (بما فيها اللقطة المجمّدة)،
   وليس من الإعدادات الحية، حتى لا يخالف التقريرُ المحركَ بعد اعتماد الترم. */
function reportsSuccess(termId) {
  const policies = termId ? SystemConfig.termPolicies(termId) : null;
  return (policies && policies.successPolicy) ? policies.successPolicy : SystemConfig.successPolicy();
}
function reportsTermLabel(id) {
  const period = TermPerformance.catalog().find(p => p.id === id);
  return period ? [period.studyBook, period.termLabel, period.academicYear].filter(Boolean).join(' — ') : '—';
}
function reportsLogDate(log) {
  const value = log?.timestamp?.seconds ? new Date(log.timestamp.seconds * 1000) : (log?.timestamp || log?.createdAt);
  return value ? Helpers.formatDateTime(value) : '—';
}

/* ─── حالة واجهة التقارير ──────────────────────────────────── */
function reportsCurrentKey() {
  const defs = REPORTS_CATALOG[ReportsCenter.section] || [];
  const active = ReportsCenter.report[ReportsCenter.section];
  return (defs.find(d => d.key === active) || defs[0])?.key || ReportsCenter.section;
}
function reportsSetSection(key) { ReportsCenter.section = key; ReportsCenter.search = ''; ReportsCenter.sort = { key: null, dir: 'asc' }; refreshReportsCenter(); }
function reportsSetReport(key) { ReportsCenter.report[ReportsCenter.section] = key; ReportsCenter.search = ''; ReportsCenter.sort = { key: null, dir: 'asc' }; refreshReportsCenter(); }
function reportsSetFilter(name, value) {
  const rk = reportsCurrentKey();
  ReportsCenter.filters[rk] = { ...(ReportsCenter.filters[rk] || {}), [name]: value };
  ReportsCenter.search = '';
  refreshReportsCenter();
}

/* مركز التقارير يعيد رسم نفسه وحده: إعادة بناء اللوحة كلها تُقيّم نتيجة كل دارس
   وتكلّف ثوانٍ على الأعداد الكبيرة.
   الحاوية الثابتة #reportsCenterRoot تحيط بالشاشة كلها (الأقسام والتبويبات والجسم)،
   فهي التي تُستبدل. حين كان #reportsCenterBody وحده يُستبدل بمخرَج الشاشة كاملة،
   كان «افتح» يضع نسخة من المركز داخل جسمه ولا يتغيّر القسم المعروض. */
function refreshReportsCenter() {
  const root = document.getElementById('reportsCenterRoot');
  if (root) {
    root.outerHTML = renderReportsCenter();
    return true;
  }
  const host = document.getElementById('reportsCenterBody');
  if (host) {
    host.outerHTML = renderReportsCenter();
    return true;
  }
  if (typeof renderApp === 'function') { renderApp(); return true; }
  return false;
}
function reportsSetSearch(value) {
  ReportsCenter.search = value;
  refreshReportsCenter();
  const el = document.getElementById('reportsSearch');
  if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} }
}
function reportsSetSort(key) {
  if (!key) ReportsCenter.sort = { key: null, dir: 'asc' };
  else ReportsCenter.sort = { key, dir: (ReportsCenter.sort.key === key && ReportsCenter.sort.dir === 'asc') ? 'desc' : 'asc' };
  refreshReportsCenter();
}
function reportsToggleSortDir() { if (!ReportsCenter.sort.key) return; ReportsCenter.sort.dir = ReportsCenter.sort.dir === 'asc' ? 'desc' : 'asc'; refreshReportsCenter(); }

/* ─── منشئ التقارير المرن + القوالب المحفوظة ───────────────── */
function reportsTemplates() {
  return Array.isArray(AppData.settings?.reportTemplates) ? AppData.settings.reportTemplates : [];
}
function reportsAllColumnKeys() { return (ReportsCenter.last?.allColumns || []).map(c => c.key); }
function reportsVisibleColumns(reportKey, columns) {
  const saved = ReportsCenter.columns[reportKey];
  if (!Array.isArray(saved) || !saved.length) return columns;
  const filtered = columns.filter(c => saved.includes(c.key));
  return filtered.length ? filtered : columns;
}
function reportsToggleColumn(columnKey) {
  const rk = reportsCurrentKey();
  const allKeys = reportsAllColumnKeys();
  const current = (Array.isArray(ReportsCenter.columns[rk]) && ReportsCenter.columns[rk].length)
    ? [...ReportsCenter.columns[rk]] : [...allKeys];
  const idx = current.indexOf(columnKey);
  if (idx >= 0) current.splice(idx, 1); else current.push(columnKey);
  ReportsCenter.columns[rk] = current.length ? current : [columnKey];
  renderApp();
}
function reportsResetColumns() { delete ReportsCenter.columns[reportsCurrentKey()]; renderApp(); }
function reportsToggleColumnsPanel(open) { ReportsCenter.showColumns = open; }

function reportsSaveTemplatePrompt() {
  if (typeof canEditSystemSettings === 'function' && !canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية حفظ القوالب', 'error'); return; }
  const rk = reportsCurrentKey();
  const def = (REPORTS_CATALOG[ReportsCenter.section] || []).find(d => d.key === rk) || {};
  showModal(`<h3 class="modal-title">💾 حفظ قالب تقرير</h3>
    <div class="form-group"><label>اسم القالب</label><input id="reportTemplateName" type="text" value="${Helpers.escapeHtml(def.label || '')} — قالب"></div>
    <div class="info-msg">يحفظ القالب: التقرير • الفلاتر • الأعمدة الظاهرة • الترتيب، ويمكن استدعاؤه لاحقاً من أي جلسة.</div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إلغاء</button><button class="btn btn-primary" onclick="reportsConfirmSaveTemplate()">💾 حفظ</button></div>`);
}
async function reportsConfirmSaveTemplate() {
  const name = (document.getElementById('reportTemplateName')?.value || '').trim();
  if (!name) { showToast('اكتب اسم القالب', 'error'); return; }
  const rk = reportsCurrentKey();
  const template = {
    id: `tpl_${Date.now()}`,
    name,
    section: ReportsCenter.section,
    report: rk,
    filters: { ...(ReportsCenter.filters[rk] || {}) },
    columns: Array.isArray(ReportsCenter.columns[rk]) && ReportsCenter.columns[rk].length ? [...ReportsCenter.columns[rk]] : reportsAllColumnKeys(),
    sort: { ...ReportsCenter.sort }
  };
  const templates = [...reportsTemplates(), template];
  try {
    showLoading('جارٍ حفظ القالب...');
    /* كتابة المفتاح وحده: لا تُعاد كتابة مستند الإعدادات كله من ذاكرة الواجهة */
    await SettingsStore.set('reportTemplates', templates, {
      expectedVersion: SettingsStore.currentVersion(AppData.settings),
      actor: State.currentUser?.data
    });
    await DB.addLog({ action: 'حفظ قالب تقرير', details: name });
    closeModal();
    showToast('✅ تم حفظ القالب');
    renderApp();
  } catch (e) { console.error(e); showToast('❌ فشل حفظ القالب', 'error'); }
  finally { hideLoading(); }
}
function reportsApplyTemplate(id) {
  const t = reportsTemplates().find(x => x.id === id);
  if (!t) return;
  if (!reportsAllowedSections().includes(t.section)) { showToast('⚠️ لا تملك صلاحية عرض هذا القالب', 'error'); return; }
  ReportsCenter.section = t.section;
  ReportsCenter.report[t.section] = t.report;
  ReportsCenter.filters[t.report] = { ...(t.filters || {}) };
  ReportsCenter.columns[t.report] = Array.isArray(t.columns) ? [...t.columns] : [];
  ReportsCenter.sort = t.sort ? { ...t.sort } : { key: null, dir: 'asc' };
  ReportsCenter.search = '';
  showToast(`✅ تم تطبيق القالب: ${t.name}`);
  renderApp();
}
async function reportsDeleteTemplate(id) {
  if (typeof canEditSystemSettings === 'function' && !canEditSystemSettings()) { showToast('⚠️ لا تملك صلاحية حذف القوالب', 'error'); return; }
  const t = reportsTemplates().find(x => x.id === id);
  if (!t) return;
  if (!confirm(`حذف القالب "${t.name}"؟`)) return;
  const templates = reportsTemplates().filter(x => x.id !== id);
  try {
    showLoading('جارٍ حذف القالب...');
    await SettingsStore.set('reportTemplates', templates, {
      expectedVersion: SettingsStore.currentVersion(AppData.settings),
      actor: State.currentUser?.data
    });
    AppData.settings = settings;
    await DB.addLog({ action: 'حذف قالب تقرير', details: t.name });
    showToast('✅ تم حذف القالب');
    renderApp();
  } catch (e) { console.error(e); showToast('❌ فشل حذف القالب', 'error'); }
  finally { hideLoading(); }
}

function reportsAllowedSections() {
  const u = State.currentUser;
  if (!u) return ['students'];
  if (u.type === 'admin') return ['students', 'cases', 'servants', 'graduates', 'admin'];
  const s = u.data || {};
  const list = ['students', 'cases'];
  if (Helpers.canManageServants(s) || Helpers.isSuperAdmin(s) || Helpers.canManageRoleAssignments(s)) list.splice(2, 0, 'servants');
  list.push('graduates');
  if (Helpers.isSuperAdmin(s)) list.push('admin');
  return list;
}

/* ─── الصلاحيات التفصيلية لكل تقرير ────────────────────────── */
function reportsAccessSettings() {
  const a = AppData.settings?.reportAccess;
  return (a && typeof a === 'object' && !Array.isArray(a)) ? a : {};
}
function reportsStaffProfile() {
  const u = State.currentUser;
  return (u && u.type === 'servant') ? (u.data || null) : null;
}
/* نوع الحساب يحدد الأقسام الظاهرة فقط، ولا يمنح تقريرًا. من يقرأ تقريرًا
   واحدًا تحدده مصفوفة reportAccess، وهي تحكم الجميع ومنهم الأب الكاهن. */
function reportsIsSuperAdmin() {
  const u = State.currentUser;
  if (!u) return false;
  if (u.type === 'admin') return true;
  return !!Helpers.isSuperAdmin(u.data || {});
}

/* أدوار القارئ من مصدر واحد: الدور الأساسي + أدوار المصفوفة، لأي نوع حساب */
function reportsRoleKeys() {
  const u = State.currentUser;
  if (!u) return [];
  const data = u.data || {};
  const base = String(data.role || u.role || '');
  let extra = [];
  try { extra = Helpers.getServantAdminRoles(data) || []; } catch (_) { extra = []; }
  return Array.from(new Set([base, ...(Array.isArray(extra) ? extra : [])].filter(Boolean)));
}

/* الحكم الوحيد: mayRead / mayExport / audited من نفس مصدر الرسم */
function reportsPermissionFor(def, sectionKey) {
  const key = String((def && def.key) || '');
  const section = sectionKey || ReportsCenter.section;
  const allow = reportsAccessSettings()[key];
  const roles = reportsRoleKeys();
  let mayRead;
  let source;
  if (Array.isArray(allow) && allow.length) {
    mayRead = REPORT_ACCESS_GROUPS
      .filter(group => allow.includes(group.key))
      .some(group => group.roles.some(role => roles.includes(role)));
    source = 'matrix';
  } else {
    mayRead = reportsAllowedSections().includes(section);
    source = 'section';
  }
  /* التصدير والطباعة للخدام وحدهم: الدارس يقرأ تقاريره ولا يخرجها من النظام */
  const u = State.currentUser;
  const staff = !!u && u.type !== 'student';
  return { mayRead, mayExport: mayRead && staff, audited: !!(def && def.sensitive), source, roles };
}

function reportsCanViewReport(reportKey, sectionKey) {
  return reportsPermissionFor({ key: reportKey }, sectionKey).mayRead;
}

/* حراس التصدير والطباعة: نفس دالة الصلاحية، لا فحص نوع الحساب */
function reportsExportAllowed() {
  const last = ReportsCenter.last;
  if (!last || !last.def) return false;
  return reportsPermissionFor(last.def, last.section || ReportsCenter.section).mayExport;
}
function reportsVisibleDefs(sectionKey) {
  return (REPORTS_CATALOG[sectionKey] || []).filter(d => reportsCanViewReport(d.key, sectionKey));
}
function reportsIsSensitive(def) { return !!(def && def.sensitive); }

/* ─── تدقيق تصدير التقارير الحساسة ─────────────────────────── */
function reportsAuditExport(kind, def, count) {
  if (!def || !reportsIsSensitive(def)) return;
  const rk = def.key;
  const filters = (ReportsCenter.filters[rk] || {});
  const detail = Object.keys(filters).length
    ? Object.entries(filters).map(([k, v]) => `${k}=${v}`).join('، ')
    : 'بدون فلاتر';
  try { DB.addLog({ action: 'تدقيق تصدير تقرير حساس', target: def.label, details: `${kind} • ${count} صف • ${detail}`, auditType: 'sensitive_export', report: rk }); } catch (e) {}
}

/* ─── سياق التقرير (الفلاتر) ───────────────────────────────── */
function reportsContext(def) {
  const f = ReportsCenter.filters[def.key] || {};
  return {
    report: def,
    termId: f.termId || TermPerformance.currentTermId(),
    book: f.book || 'all',
    batch: f.batch || 'all',
    academicYear: f.academicYear || 'all',
    month: f.month || new Date().toISOString().slice(0, 7),
    competition: f.competition || (CourseworkEngine.types()[0]?.key || ''),
    subject: f.subject || (AppData.subjects[0]?.value || ''),
    studentId: f.studentId || (AppData.students[0]?.id || '')
  };
}

/* ─── بُنى تقارير الدارسين ─────────────────────────────────── */
function reportsRegistrationSystem(s) {
  const raw = s?.registrationSystem || s?.isNew || s?.type || '';
  if (raw === 'جديد') return 'نظام جديد';
  if (raw === 'قديم') return 'نظام قديم';
  return raw || '—';
}

function buildStudentsData(ctx) {
  const list = reportsFilterStudents(ctx);
  const termId = ctx.termId || (typeof TermPerformance?.currentTermId === 'function' ? TermPerformance.currentTermId() : '');
  const period = typeof TermPerformance?.period === 'function' ? TermPerformance.period(termId) : {};
  const defaultTerm = period?.termLabel || AppData.settings?.currentTerm || '—';
  /* النوع غير المسجَّل لا يسقط من المجموع صامتًا: بطاقة ثالثة تُكتب عند وجوده فقط،
     فتبقى البطاقات تجمع إلى الإجمالي المكتوب فوقها. */
  const unspecifiedGender = list.filter(s => s.gender !== 'ذكر' && s.gender !== 'أنثى').length;
  /* البطاقات تتبع المرشِّح، والكلمة تقول أي مرشِّح: «إجمالي الدارسين» لا تعني رقمين */
  const scopeLabel = ctx.batch && ctx.batch !== 'all' ? `إجمالي دارسي دفعة ${ctx.batch}` : 'إجمالي الدارسين';
  return {
    summary: [
      { label: scopeLabel, value: list.length },
      { label: 'ذكور', value: list.filter(s => s.gender === 'ذكر').length },
      { label: 'إناث', value: list.filter(s => s.gender === 'أنثى').length },
      ...(unspecifiedGender ? [{ label: 'النوع غير مسجَّل', value: unspecifiedGender }] : [])
    ],
    columns: [
      { key: 'serial', label: 'م', isSerial: true },
      { key: 'id', label: 'كود الدارس' },
      { key: 'registrationSystem', label: 'نظام التسجيل' },
      { key: 'name', label: 'اسم الدارس بالكامل' },
      { key: 'gender', label: 'النوع' },
      { key: 'nationalId', label: 'الرقم القومي' },
      { key: 'birthdate', label: 'تاريخ الميلاد' },
      { key: 'phone1', label: 'رقم الهاتف' },
      { key: 'phone2', label: 'رقم الهاتف اضافي' },
      { key: 'email', label: 'البريد الإلكتروني' },
      { key: 'school', label: 'المدرسة / الوظيفة' },
      { key: 'priest', label: 'أب الاعتراف' },
      { key: 'term', label: 'الترم' },
      { key: 'batch', label: 'الدفعة' },
      { key: 'book', label: 'الكتاب' },
      { key: 'address', label: 'العنوان' },
      { key: 'deaconRank', label: 'رتبة الشماسية' }
    ],
    rows: list.map((s, idx) => ({
      serial: idx + 1,
      id: s.id || s.code || '—',
      registrationSystem: reportsRegistrationSystem(s),
      name: s.name || '—',
      gender: s.gender || '—',
      nationalId: s.nationalId || '—',
      birthdate: s.birthdate || '—',
      phone1: s.phone1 || s.phone || '—',
      phone2: s.phone2 || s.phone3 || '—',
      email: s.email || '—',
      school: s.school || s.job || '—',
      priest: s.priest || s.confessionFather || '—',
      term: s.currentTerm || s.term || s.termLabel || defaultTerm,
      batch: reportsBatchOf(s) || '—',
      book: reportsBookOf(s) || '—',
      address: s.address || '—',
      deaconRank: s.deaconRank || '—'
    }))
  };
}

function buildAttendance(ctx) {
  const ranks = RankingEngine.attendanceRanks(AppData.students, ctx.termId, RankingEngine.currentScope());
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    const p = ranks.performance.get(String(s.id));
    const a = p?.attendance || AttendanceEngine.calculate(AppData.attendance, s.id, ctx.termId);
    return {
      id: s.id, name: s.name, rank: RankingEngine.text(ranks.presence.get(String(s.id))), pointsRank: RankingEngine.text(ranks.attendance.get(String(s.id))), book: reportsBookOf(s) || '—',
      held: a.held, present: a.present, absent: a.absent, late: a.late,
      consecutive: a.consecutiveAbsentDays, interrupted: a.interruptedAbsences,
      percent: a.percentage, pointsPercent: p?.attendanceScorePercent ?? '—', eligible: a.eligible === 'مؤهل' ? 'مستوفى' : 'غير مستوفى'
    };
  });
  const avg = rows.length ? Math.round(rows.reduce((t, r) => t + Number(r.percent || 0), 0) / rows.length) : 0;
  return {
    summary: [
      { label: 'نطاق الترتيب', value: RankingEngine.reportScope() },
      { label: 'عدد الدارسين', value: rows.length },
      { label: 'متوسط نسبة الحضور', value: `${avg}%` },
      { label: 'غير مؤهلين', value: rows.filter(r => r.eligible === 'غير مستوفى').length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'held', label: 'المحاضرات' }, { key: 'present', label: 'حضور' }, { key: 'absent', label: 'غياب' },
      { key: 'late', label: 'تأخير' }, { key: 'consecutive', label: 'غياب متتالي' }, { key: 'interrupted', label: 'غياب متقطع' },
      { key: 'percent', label: 'الحضور الفعلي %' }, { key: 'pointsPercent', label: 'نقاط الحضور %' }, { key: 'eligible', label: 'الأهلية' },
      { key: 'rank', label: 'ترتيب الحضور الفعلي' }, { key: 'pointsRank', label: 'ترتيب نقاط الحضور' },
    ],
    rows
  };
}

function buildMonthlyNote(ctx) {
  /* المقام هو أيام الشهر من الإعدادات، والنسبة من مقياس النوتة نفسه لا قسمة ثانية. */
  /* سياسة الترم المطلوب نفسه: تقرير ترم سابق لا يُقاس بسياسة اليوم */
  const termPolicies = (typeof SystemConfig?.termPolicies === 'function') ? SystemConfig.termPolicies(ctx.termId) : null;
  const spiritualPolicy = termPolicies?.spiritualPolicy || SystemConfig.spiritualPolicy();
  const scale = typeof TermPerformance?.dailyScale === 'function'
    ? TermPerformance.dailyScale(spiritualPolicy)
    : { fullDays: Math.max(1, Number(spiritualPolicy.dailyFullDays) || 28), minDays: Math.max(1, Number(spiritualPolicy.recordDays) || 19), gate: Number(spiritualPolicy.fulfillmentPercent) || 65 };
  const required = scale.fullDays;
  const ranks = RankingEngine.monthlyNoteRanks(AppData.students, ctx.month, RankingEngine.currentScope(), spiritualPolicy);
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    const records = AppData.visitationNotes.filter(n => n.type === 'spiritualDaily' && !n.archived
      && String(n.studentId) === String(s.id) && String(n.noteDate || '').startsWith(ctx.month));
    const delivered = new Set(records.map(n => n.noteDate)).size;
    const missing = Math.max(0, required - delivered);
    return {
      id: s.id, name: s.name, rank: RankingEngine.text(ranks.days.get(String(s.id))), book: reportsBookOf(s) || '—',
      required, delivered, missing,
      percent: `${typeof TermPerformance?.dailyPercent === 'function' ? TermPerformance.dailyPercent(delivered, spiritualPolicy) : Math.min(100, Math.round(delivered / required * 100))}%`,
      approval: reportsNoteApproval(records)
    };
  });
  const totalDelivered = rows.reduce((t, r) => t + r.delivered, 0);
  const totalRequired = rows.length * required;
  return {
    summary: [
      { label: 'نطاق الترتيب', value: RankingEngine.reportScope() },
      { label: 'نسبة التسليم', value: `${totalRequired ? Math.round(totalDelivered / totalRequired * 100) : 0}%` },
      { label: 'إجمالي الدارسين', value: rows.length },
      { label: 'نواقص التسليم', value: rows.reduce((t, r) => t + r.missing, 0) }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'required', label: 'المطلوب' }, { key: 'delivered', label: 'المسلَّم' }, { key: 'missing', label: 'الناقص' },
      { key: 'percent', label: 'نسبة تسليم الأيام (على أيام الشهر)' }, { key: 'approval', label: 'حالة الاعتماد' },
      { key: 'rank', label: 'ترتيب عدد الأيام المسجلة' },
    ],
    rows
  };
}

function buildTermNote(ctx) {
  const termPolicies = typeof SystemConfig?.termPolicies === 'function'
    ? SystemConfig.termPolicies(ctx.termId)
    : { spiritualPolicy: SystemConfig.spiritualPolicy() };
  const termSpiritualPolicy = termPolicies.spiritualPolicy || SystemConfig.spiritualPolicy();
  const termScale = typeof TermPerformance?.dailyScale === 'function'
    ? TermPerformance.dailyScale(termSpiritualPolicy)
    : { fullDays: Math.max(1, Number(termSpiritualPolicy.dailyFullDays) || 28), minDays: Math.max(1, Number(termSpiritualPolicy.recordDays) || 19), gate: Number(termSpiritualPolicy.fulfillmentPercent) || 65 };
  const requiredPerMonth = termScale.fullDays;
  const period = termPolicies.termPeriod || TermPerformance.period(ctx.termId);
  const allTermNotes = AppData.visitationNotes.filter(n => n.type === 'spiritualDaily' && !n.archived
    && (n.termId === ctx.termId || (!n.termId && period?.startDate && period?.endDate
      && String(n.noteDate || '') >= period.startDate && String(n.noteDate || '') <= period.endDate)));
  const termMonths = typeof TermPerformance?.spiritualMonths === 'function'
    ? TermPerformance.spiritualMonths(period, allTermNotes)
    : [...new Set(allTermNotes.map(n => String(n.noteDate || '').slice(0, 7)).filter(Boolean))];
  const monthCount = Math.max(1, termMonths.length);
  const required = requiredPerMonth * monthCount;
  const ranks = RankingEngine.performanceRanks(AppData.students, ctx.termId, RankingEngine.currentScope());
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    const records = allTermNotes.filter(n => String(n.studentId) === String(s.id));
    const delivered = new Set(records.map(n => n.noteDate)).size;
    const percent = typeof TermPerformance?.dailyPercent === 'function'
      ? TermPerformance.dailyPercent(delivered, termSpiritualPolicy, monthCount)
      : Math.min(100, Math.round(delivered / required * 100));
    return {
      id: s.id, name: s.name, rank: RankingEngine.text(ranks.spiritual.get(String(s.id))), commitment: ranks.performance.get(String(s.id))?.spiritual.overall ?? '—', months: monthCount, required, delivered,
      missing: Math.max(0, required - delivered), percent: `${percent}%`, degree: percent, approval: reportsNoteApproval(records)
    };
  });
  return {
    summary: [
      { label: 'نطاق الترتيب', value: RankingEngine.reportScope() },
      { label: 'متوسط تسليم الأيام', value: `${rows.length ? Math.round(rows.reduce((t, r) => t + r.degree, 0) / rows.length) : 0}%` },
      { label: 'عدد الدارسين', value: rows.length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'months', label: 'الأشهر' },
      { key: 'required', label: 'المطلوب' }, { key: 'delivered', label: 'المسلَّم' }, { key: 'missing', label: 'الناقص' },
      { key: 'percent', label: 'نسبة تسليم الأيام' }, { key: 'approval', label: 'الاعتماد' },
      { key: 'commitment', label: 'نسبة النوتة للترم % (الحساب الحالي)' }, { key: 'rank', label: 'ترتيب نسبة النوتة للترم' },
    ],
    rows
  };
}

function buildCoursework(ctx) {
  const termPolicies = typeof SystemConfig?.termPolicies === 'function'
    ? SystemConfig.termPolicies(ctx.termId)
    : null;
  const courseworkTypes = termPolicies?.courseworkTypes || (typeof CourseworkEngine?.types === 'function' ? CourseworkEngine.types() : []);
  const courseworkBonus = termPolicies?.courseworkBonus || (typeof CourseworkEngine?.bonusItems === 'function' ? CourseworkEngine.bonusItems() : []);
  const max = TermPerformance.courseworkMax(courseworkTypes);
  const required = Number((termPolicies?.successPolicy || reportsSuccess()).courseworkRequired);
  const termEvaluations = AppData.evaluations.filter(e => !ctx.termId || !e.termId || e.termId === ctx.termId);
  const ranks = RankingEngine.courseworkRanks(ctx.termId, RankingEngine.currentScope());
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    const c = CourseworkEngine.total(termEvaluations, s.id, { types: courseworkTypes, bonusItems: courseworkBonus });
    const percent = max ? Math.round(Math.max(0, c.total) / max * 1000) / 10 : 0;
    return {
      id: s.id, name: s.name, rank: RankingEngine.text(ranks.total.get(String(s.id))), core: c.core, bonus: c.bonus, deductions: c.deductions,
      total: c.total, max, percent: `${percent}%`, eligible: percent >= required ? 'مستوفى' : 'غير مستوفى'
    };
  });
  return {
    summary: [
      { label: 'نطاق الترتيب', value: RankingEngine.reportScope() },
      { label: 'درجة أعمال السنة الكاملة', value: max },
      { label: 'عدد الدارسين', value: rows.length },
      { label: 'غير مستوفين', value: rows.filter(r => r.eligible === 'غير مستوفى').length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'core', label: 'الأساسي' },
      { key: 'bonus', label: 'البونص' }, { key: 'deductions', label: 'الخصومات' }, { key: 'total', label: 'الإجمالي' },
      { key: 'max', label: 'من' }, { key: 'percent', label: 'النسبة' }, { key: 'eligible', label: 'الحالة' },
      { key: 'rank', label: 'ترتيب الإجمالي الخام' },
    ],
    rows
  };
}

function buildCompetition(ctx) {
  const policy = SystemConfig.termPolicies(ctx.termId);
  const competitions = policy.courseworkTypes.filter(t => t.active !== false);
  const comp = competitions.find(c => c.key === ctx.competition) || competitions[0];
  if (!comp) return { columns: [{ key: 'empty', label: 'لا توجد مسابقات معرّفة' }], rows: [] };
  const rank = RankingEngine.courseworkRanks(ctx.termId, RankingEngine.currentScope()).byType[comp.key];
  const rows = reportsFilterStudents(ctx).map(student => {
    const entry = rank?.get(String(student.id));
    return { id: student.id, name: student.name, score: entry?.value ?? '—', max: comp.max, rank: RankingEngine.text(entry) };
  });
  return { summary: [{ label: 'المسابقة', value: comp.label }, { label: 'نطاق الترتيب', value: RankingEngine.reportScope() }],
    columns: [{ key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'score', label: 'الدرجة' },
      { key: 'max', label: 'من' }, { key: 'rank', label: 'ترتيب المسابقة' }], rows };
}

function buildSubjectExam(ctx) {
  const policy = SystemConfig.termPolicies(ctx.termId);
  const subjects = policy.subjects?.length ? policy.subjects : AppData.subjects;
  const subject = subjects.find(s => s.value === ctx.subject) || subjects[0];
  if (!subject) return { columns: [{ key: 'empty', label: 'لا توجد مواد معرّفة' }], rows: [] };
  const ranks = RankingEngine.examRanks(ctx.termId, RankingEngine.currentScope());
  const rows = reportsFilterStudents(ctx).filter(student => !subject.books?.length || subject.books.includes(reportsBookOf(student)) || RankingEngine.examRecord(student.id, subject.value, ctx.termId)).map(student => {
    const exam = RankingEngine.examRecord(student.id, subject.value, ctx.termId);
    const score = RankingEngine.examPercent(exam);
    const standing = ranks.standing(student);
    const official = standing.approved ? standing.rows.find(row => row.subject === subject.value) : null;
    const label = RankingEngine.gradeLabel(score, policy.successPolicy);
    return { id: student.id, name: student.name, score: official?.missing ? '٠ حسابيًا بعد الاعتماد (بلا درجة)' : (official?.score ?? score ?? '—'),
      rank: RankingEngine.subjectPlace(ranks, subject.value, student),
      totalRank: RankingEngine.examPlace(ranks, student),
      grade: label.passed ? label.label : '—', status: score === null ? 'بلا درجة' : label.passed ? 'ناجح' : 'محمولة وتُعاد' };
  });
  return { summary: [{ label: 'المادة', value: subject.label }, { label: 'نطاق الترتيب', value: RankingEngine.reportScope() }],
    columns: [{ key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'score', label: 'الدرجة / ١٠٠' },
      { key: 'grade', label: 'التقدير' }, { key: 'status', label: 'الحالة' }, { key: 'rank', label: 'ترتيب المادة (معتمد)' },
      { key: 'totalRank', label: 'ترتيب الإجمالي (حالته)' }], rows };
}

function buildTermResult(ctx) {
  const ranks = RankingEngine.performanceRanks(AppData.students, ctx.termId, RankingEngine.currentScope());
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    /* نفس مصدر الشاشة والطباعة: المعتمد يُقرأ من سجله المحفوظ، وغيره يُحسب حيًّا */
    const canonical = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const evaluation = canonical.live;
    const view = canonical.view;
    const savedStatus = canonical.status;
    const sections = view.sections || {};
    const att = sections.attendance || {};
    const yw = sections.yearWork || {};
    const spi = sections.spiritual || {};
    const examRows = Array.isArray(sections.exams?.subjects) && sections.exams.subjects.length
      ? sections.exams.subjects
      : (Array.isArray(canonical?.saved?.subjects) ? canonical.saved.subjects : []);
    /* الناجح والمُسجَّل رقمان مختلفان: مادة لها درجة قد تكون راسبة. يُسمّى العمودان
       بما يعدّانه، ويُعزل الزوج في عنصر ltr حتى لا يقلبه السطر العربي. */
    const passedSubjects = examRows.filter(row => row.status === 'passed').length;
    const recordedSubjects = examRows.filter(row => (row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'))) !== 'missing').length;
    const gates = view.gates || {};
    return {
      id: s.id, name: s.name, presenceRank: RankingEngine.text(ranks.attendance.get(String(s.id))), noteRank: RankingEngine.text(ranks.spiritual.get(String(s.id))), workRank: RankingEngine.text(ranks.coursework.total.get(String(s.id))), examRank: RankingEngine.examPlace(ranks.exams, s),
      attendance: `${att.percent}%`,
      coursework: `${yw.percent}%`,
      spiritual: `${spi.overall}%`,
      subjects: typeof Helpers.numPair === 'function'
        ? Helpers.numPair(passedSubjects, examRows.length)
        : `${passedSubjects} / ${examRows.length}`,
      recorded: typeof Helpers.numPair === 'function'
        ? Helpers.numPair(recordedSubjects, examRows.length)
        : `${recordedSubjects} / ${examRows.length}`,
      carried: `${examRows.filter(row => (row.status || (row.examEntered === false ? 'missing' : (row.passed ? 'passed' : 'failed'))) === 'failed').length}`,
      examEntry: gates.examEntry ? 'مؤهل' : 'غير مؤهل',
      service: gates.service ? 'مؤهل' : 'غير مؤهل',
      verdict: view.verdictLabel || '—',
      reasons: (view.reasons || []).join(' • ') || '—',
      status: TermPerformance.finalStatus(s, { resultStatus: savedStatus, examEntry: gates.examEntry, service: gates.service }).label
    };
  });
  return {
    summary: [
      { label: 'نطاق الترتيب', value: RankingEngine.reportScope() },
      { label: 'الترم المختار', value: reportsTermLabel(ctx.termId) },
      { label: 'عدد الدارسين', value: rows.length },
      { label: 'مؤهلون لدخول الامتحان', value: rows.filter(row => row.examEntry === 'مؤهل').length },
      { label: 'مؤهلون للخدمة', value: rows.filter(row => row.service === 'مؤهل').length },
      { label: 'حدود النجاح المستخدمة', value: ResultEngine.limitsSummary({ limits: ResultEngine.limits(ctx.termId) }) }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' },
      { key: 'attendance', label: 'الحضور' }, { key: 'coursework', label: 'أعمال السنة' },
      { key: 'spiritual', label: 'النوتة الروحية' }, { key: 'subjects', label: 'مواد ناجحة (من إجمالي المواد)', html: true },
      { key: 'recorded', label: 'مواد لها درجة (من إجمالي المواد)', html: true },
      { key: 'carried', label: 'مواد محمولة' },
      { key: 'examEntry', label: 'دخول الامتحان' }, { key: 'service', label: 'أهلية الخدمة' },
      { key: 'verdict', label: 'موقف الدارس' },
      { key: 'reasons', label: 'موقف الدارس الحالي بسبب' }, { key: 'status', label: 'الموقف النهائي' },
      { key: 'presenceRank', label: 'ترتيب نقاط الحضور' }, { key: 'noteRank', label: 'ترتيب النوتة الروحية' }, { key: 'workRank', label: 'ترتيب أعمال السنة' }, { key: 'examRank', label: 'ترتيب متوسط الامتحان' },
    ],
    rows
  };
}

function buildListeners(ctx) {
  const list = reportsFilterStudents(ctx).filter(s => s.status === 'مستمع'
    || (Array.isArray(s.academicTerms) && s.academicTerms.some(t => (t.registrationStatus || '') === 'مستمع')));
  const rows = list.map(s => {
    const a = AttendanceEngine.calculate(AppData.attendance, s.id, ctx.termId);
    return {
      id: s.id, name: s.name, book: reportsBookOf(s) || '—', batch: reportsBatchOf(s) || '—',
      status: s.status || '—', absent: a.absent, consecutive: a.consecutiveAbsentDays, interrupted: a.interruptedAbsences,
      reason: s.listenerReason || s.conversionReason || '—', date: s.conversionDate || s.listenerDate || '—'
    };
  });
  return {
    summary: [{ label: 'عدد المتحولين إلى مستمعين', value: rows.length }],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'batch', label: 'الدفعة' }, { key: 'status', label: 'الحالة' }, { key: 'absent', label: 'الغياب' },
      { key: 'consecutive', label: 'متتالي' }, { key: 'interrupted', label: 'متقطع' },
      { key: 'reason', label: 'السبب' }, { key: 'date', label: 'تاريخ القرار' }
    ],
    rows
  };
}

/* ─── تقارير الأقسام: كل قسم تقريره المستقل ────────────────────
   النوتة / أعمال السنة / درجات الامتحان: جدول صف لكل دارس، كل تقرير على حدة.
   لا كتلة جامعة للدارس، ولا جدول بعشرين عمودًا. */
const REPORTS_SPIRITUAL_ITEMS = [
  { key: 'gospel', label: 'إنجيل' },
  { key: 'morningPrayer', label: 'باكر' },
  { key: 'eveningPrayer', label: 'غروب' },
  { key: 'nightPrayer', label: 'نوم' },
  { key: 'confession', label: 'اعتراف' },
  { key: 'communion', label: 'تناول' }
];
function reportsSpiritualItemColumns() {
  return REPORTS_SPIRITUAL_ITEMS.map(item => ({ key: `note_${item.key}`, label: item.label, item: item.key }));
}
function buildSpiritualItemsReport(ctx) {
  const policies = SystemConfig.termPolicies(ctx.termId);
  const required = Number(policies.successPolicy?.spiritualRequired ?? 65);
  const rows = [];
  reportsFilterStudents(ctx).forEach(s => {
    const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const view = resolved.view;
    const spiritual = view.sections?.spiritual || {};
    const gate = resolved.useSaved ? (resolved.saved.examEligibility || resolved.live?.examEligibility || {}) : (resolved.live?.examEligibility || {});
    const items = spiritual.items || [];
    const byKey = new Map(items.map(item => [item.key, item]));
    const row = { id: s.id, name: s.name, book: reportsBookOf(s) || '—' };
    REPORTS_SPIRITUAL_ITEMS.forEach(item => {
      const hit = byKey.get(item.key);
      row[`note_${item.key}`] = hit ? `${hit.percent}%` : '—';
    });
    const shortItems = items.filter(item => (item.passed !== undefined ? !item.passed : Number(item.percent) < required));
    row.total = `${spiritual.overall ?? '—'}%`;
    row.lowest = shortItems.length ? shortItems.map(item => `${item.label} ${item.percent}%`).join('، ') : '—';
    row.state = gate.spiritual?.barred
      ? `ممنوع: عدم تقديم ${(gate.spiritual.streakMonths || []).length} أشهر`
      : (spiritual.passed ? 'مستوفى' : 'غير مستوفٍ');
    rows.push(row);
  });
  return {
    summary: [
      { label: 'الدارسون', value: rows.length },
      { label: 'مستوفون', value: rows.filter(row => row.state === 'مستوفى').length },
      { label: 'حد كل بند', value: `${required}%` },
      { label: 'الترم', value: reportsTermLabel(ctx.termId) }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      ...reportsSpiritualItemColumns(),
      { key: 'total', label: 'الإجمالي' }, { key: 'lowest', label: 'بنود تحت الحد' }, { key: 'state', label: 'الحكم' }
    ],
    rows
  };
}
function buildCourseworkItemsReport(ctx) {
  const policies = SystemConfig.termPolicies(ctx.termId);
  const coreTypes = (policies.courseworkTypes || []).filter(item => item && item.active !== false);
  const bonusTypes = (policies.courseworkBonus || []).filter(item => item && item.active !== false);
  const required = Number(policies.successPolicy?.courseworkRequired ?? 55);
  const rows = [];
  reportsFilterStudents(ctx).forEach(s => {
    const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const view = resolved.view;
    const work = view.sections?.yearWork || {};
    const byKey = new Map((work.items || []).map(item => [item.key, item]));
    const row = { id: s.id, name: s.name, book: reportsBookOf(s) || '—' };
    [...coreTypes, ...bonusTypes].forEach(item => {
      const hit = byKey.get(item.key);
      row[`work_${item.key}`] = hit ? `${hit.score} من ${hit.max} = ${hit.percent}%` : '—';
    });
    row.total = `${work.total ?? 0} من ${work.max ?? '—'}`;
    row.percent = `${work.percent ?? '—'}%`;
    row.state = view.gates?.service ? 'مستوفى' : `تحت ${required}%`;
    rows.push(row);
  });
  return {
    summary: [
      { label: 'الدارسون', value: rows.length },
      { label: 'أهل الخدمة', value: rows.filter(row => row.state === 'مستوفى').length },
      { label: 'حد أعمال السنة', value: `${required}%` },
      { label: 'الترم', value: reportsTermLabel(ctx.termId) }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      ...[...coreTypes, ...bonusTypes].map(item => ({ key: `work_${item.key}`, label: item.label || item.key })),
      { key: 'total', label: 'المجموع' }, { key: 'percent', label: 'النسبة' }, { key: 'state', label: 'الحالة' }
    ],
    rows
  };
}
function reportsSubjectColumns(ctx) {
  const onlyBook = ctx.book && ctx.book !== 'all' ? ctx.book : null;
  const seen = new Map();
  (AppData.subjects || []).forEach(subject => {
    if (!subject || !subject.value) return;
    if (onlyBook && Array.isArray(subject.books) && subject.books.length && !subject.books.includes(onlyBook)) return;
    if (!seen.has(subject.value)) seen.set(subject.value, subject);
  });
  return [...seen.values()].map(subject => ({ key: `subject_${subject.value}`, label: subject.label, subject: subject.value }));
}
function buildExamGradesReport(ctx) {
  const subjectColumns = reportsSubjectColumns(ctx);
  const rows = [];
  reportsFilterStudents(ctx).forEach(s => {
    const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const subjects = Array.isArray(resolved.view.sections?.exams?.subjects)
      ? resolved.view.sections.exams.subjects
      : [];
    const byValue = new Map(subjects.map(row => [row.subject, row]));
    const row = { id: s.id, name: s.name, book: reportsBookOf(s) || '—' };
    subjectColumns.forEach(column => {
      const hit = byValue.get(column.subject);
      row[column.key] = !hit ? '—' : (hit.examEntered ? `${hit.examPercent}%` : '—');
    });
    const entered = subjects.filter(item => item.examEntered).length;
    const missing = subjects.filter(item => !item.examEntered).map(item => item.label);
    row.recorded = `${entered} من ${subjects.length}`;
    row.missing = missing.length ? missing.join('، ') : '—';
    /* لا متوسط ولا ترتيب هنا: الدرجات المعتمدة وحدها هي ما يُنشر للدارس،
       والمتوسط المبدئي مكانه غير هذا التقرير. */
    row.state = entered === subjects.length && subjects.length > 0 ? 'كل المواد مسجلة' : 'مواد بلا درجة';
    rows.push(row);
  });
  return {
    summary: [
      { label: 'الدارسون', value: rows.length },
      { label: 'المواد في الكتالوج', value: subjectColumns.length },
      { label: 'الترم', value: reportsTermLabel(ctx.termId) }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      ...subjectColumns,
      { key: 'recorded', label: 'مواد لها درجة (من إجمالي المواد)' }, { key: 'state', label: 'الحالة' }, { key: 'missing', label: 'مواد بلا درجة' }
    ],
    rows
  };
}

/* ─── الأهلية: مصدر واحد للحكم ────────────────────────────────
   كل تقارير الأهلية تقرأ من ResultEngine.resultView (المصدر الموحد للشاشة
   والتقرير والطباعة)، وهو يقرأ المعتمد من سجله والحي من محرك الاحتساب واحد.
   لا تُحسب أي بوابة هنا مرة أخرى، حتى لا يختلف تقرير عن محرك أو شاشة. */
function reportsEligibilityOf(student, termId) {
  const resolved = ResultEngine.resultView(student, termId, { withLive: true });
  const view = resolved.view;
  const evaluation = resolved.live;
  const saved = resolved.useSaved ? resolved.saved : null;
  const att = view.sections?.attendance || {};
  const spi = view.sections?.spiritual || {};
  const work = view.sections?.yearWork || {};
  const exam = (saved && saved.examEligibility) || evaluation.examEligibility || { eligible: view.gates?.examEntry, blockedBy: [], attendance: {}, spiritual: { items: [] } };
  const service = (saved && saved.serviceEligibility) || evaluation.serviceEligibility || { eligible: view.gates?.service, value: work.percent, required: view.limits?.serviceRequired };
  const lowest = exam.spiritual?.lowestItem || null;
  const merged = {
    ...evaluation,
    attendancePercent: att.percent ?? evaluation.attendancePercent,
    courseworkPercent: work.percent ?? evaluation.courseworkPercent,
    spiritualCommitment: spi.overall ?? evaluation.spiritualCommitment,
    limits: view.limits,
    verdict: { key: view.verdictKey, label: view.verdictLabel }
  };
  return {
    evaluation: merged,
    examEntry: Boolean(view.gates?.examEntry),
    service: Boolean(view.gates?.service),
    attendanceValue: exam.attendance?.value ?? att.percent ?? evaluation.attendancePercent,
    attendanceRequired: exam.attendance?.required ?? view.limits?.minExamEntryPercent,
    spiritualValue: spi.overall ?? evaluation.spiritualCommitment,
    spiritualRequired: exam.spiritual?.required ?? view.limits?.spiritualRequired,
    lowestItem: lowest,
    barred: Boolean(exam.spiritual?.barred),
    blockedBy: exam.blockedBy || [],
    reasons: (view.reasons || []).join(' • ')
  };
}
function reportsExamEligibilityRows(ctx, onlyBlocked = false) {
  const rows = [];
  reportsFilterStudents(ctx).forEach(s => {
    const e = reportsEligibilityOf(s, ctx.termId);
    if (onlyBlocked && e.examEntry) return;
    rows.push({
      id: s.id, name: s.name, book: reportsBookOf(s) || '—',
      attendance: `${e.attendanceValue}%`, attendanceRequired: `${e.attendanceRequired}%`,
      lowestItem: e.lowestItem ? `${e.lowestItem.label} ${e.lowestItem.percent}%` : '—',
      spiritualRequired: `${e.spiritualRequired}%`,
      examEntry: e.examEntry ? 'يدخل الامتحان' : 'ممنوع',
      reason: e.examEntry ? '—' : (e.reasons || 'غير مستوفٍ')
    });
  });
  return rows;
}
function buildExamEligibility(ctx) {
  const rows = reportsExamEligibilityRows(ctx, false);
  return {
    summary: [
      { label: 'الدارسون', value: rows.length },
      { label: 'يدخلون الامتحان', value: rows.filter(r => r.examEntry === 'يدخل الامتحان').length },
      { label: 'الترم', value: reportsTermLabel(ctx.termId) }
    ],
    columns: [
      { key: 'id', label: 'الكود', printLabel: 'الكود', width: '12%' },
      { key: 'name', label: 'الاسم', printLabel: 'الاسم', width: '16%' },
      { key: 'book', label: 'الكتاب', printLabel: 'الكتاب', width: '8%' },
      { key: 'attendance', label: 'نقاط الحضور', printLabel: 'الحضور', width: '7%' },
      { key: 'attendanceRequired', label: 'حد الحضور', printLabel: 'حد الحضور', width: '8%' },
      { key: 'lowestItem', label: 'أقل بند في النوتة', printLabel: 'أقل بند في النوتة', width: '9%' },
      { key: 'spiritualRequired', label: 'حد النوتة', printLabel: 'حد النوتة', width: '8%' },
      { key: 'examEntry', label: 'دخول الامتحان', printLabel: 'الحكم', width: '9%' },
      { key: 'reason', label: 'سبب المنع', printLabel: 'سبب المنع', width: '16%' }
    ],
    rows
  };
}
function buildNotEligible(ctx) {
  const rows = reportsExamEligibilityRows(ctx, true);
  return {
    summary: [{ label: 'غير المستوفين لشروط الامتحان', value: rows.length }, { label: 'الترم', value: reportsTermLabel(ctx.termId) }],
    columns: [
      { key: 'id', label: 'الكود', printLabel: 'الكود', width: '12%' },
      { key: 'name', label: 'الاسم', printLabel: 'الاسم', width: '16%' },
      { key: 'book', label: 'الكتاب', printLabel: 'الكتاب', width: '8%' },
      { key: 'attendance', label: 'نقاط الحضور', printLabel: 'الحضور', width: '7%' },
      { key: 'attendanceRequired', label: 'حد الحضور', printLabel: 'حد الحضور', width: '8%' },
      { key: 'lowestItem', label: 'أقل بند في النوتة', printLabel: 'أقل بند في النوتة', width: '9%' },
      { key: 'spiritualRequired', label: 'حد النوتة', printLabel: 'حد النوتة', width: '8%' },
      { key: 'examEntry', label: 'دخول الامتحان', printLabel: 'الحكم', width: '9%' },
      { key: 'reason', label: 'سبب المنع', printLabel: 'سبب المنع', width: '16%' }
    ],
    rows
  };
}
/* التقرير الشامل: كل النسب + الحكمان جنب بعض (دخول الامتحان / أهلية الخدمة). */
function buildEligibilityFull(ctx) {
  const rows = [];
  reportsFilterStudents(ctx).forEach(s => {
    const e = reportsEligibilityOf(s, ctx.termId);
    rows.push({
      id: s.id, name: s.name, book: reportsBookOf(s) || '—',
      attendance: `${e.attendanceValue}%`,
      spiritual: `${e.spiritualValue}%`,
      coursework: `${e.evaluation.courseworkPercent}%`,
      lowestItem: e.lowestItem ? `${e.lowestItem.label} ${e.lowestItem.percent}%` : '—',
      examEntry: e.examEntry ? 'يدخل الامتحان' : 'ممنوع',
      service: e.service ? 'أهل الخدمة' : 'غير أهل للخدمة',
      verdict: e.evaluation.verdict?.label || '—',
      reason: [e.examEntry ? '' : e.reasons, e.service ? '' : `أعمال السنة ${e.evaluation.courseworkPercent}% أقل من ${e.evaluation.limits?.serviceRequired}%`].filter(Boolean).join(' • ') || '—'
    });
  });
  return {
    summary: [
      { label: 'الدارسون', value: rows.length },
      { label: 'يدخلون الامتحان', value: rows.filter(r => r.examEntry === 'يدخل الامتحان').length },
      { label: 'أهل الخدمة', value: rows.filter(r => r.service === 'أهل الخدمة').length },
      { label: 'الترم', value: reportsTermLabel(ctx.termId) }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'attendance', label: 'نقاط الحضور' }, { key: 'spiritual', label: 'النوتة الروحية' },
      { key: 'coursework', label: 'أعمال السنة' }, { key: 'lowestItem', label: 'أقل بند في النوتة' },
      { key: 'examEntry', label: 'دخول الامتحان' }, { key: 'service', label: 'أهلية الخدمة' },
      { key: 'verdict', label: 'الموقف' }, { key: 'reason', label: 'سبب المنع' }
    ],
    rows
  };
}

function buildStudentFile(ctx) {
  const student = AppData.students.find(s => String(s.id) === String(ctx.studentId));
  if (!student) return { columns: [{ key: 'empty', label: 'اختر دارساً' }], rows: [], summary: [{ label: 'تنبيه', value: 'اختر دارساً لعرض التقرير' }] };
  const canonical = ResultEngine.resultView(student, ctx.termId, { withLive: true });
  const r = canonical.live;
  const savedRecord = canonical.saved || null;
  const displayed = canonical.view;
  const sections = displayed.sections || {};
  const attView = sections.attendance || {};
  const spiView = sections.spiritual || {};
  const workView = sections.yearWork || {};
  const gatesView = displayed.gates || {};
  const statusView = TermPerformance.finalStatus(student, {
    resultStatus: canonical.status,
    examEntry: Boolean(gatesView.examEntry),
    service: Boolean(gatesView.service)
  });
  const examSubjects = Array.isArray(sections.exams?.subjects) ? sections.exams.subjects : [];
  const policyUsed = savedRecord?.policyUsed || null;
  const setBy = policyUsed?.setBy || r.policyUsed?.setBy || { name: r.policy?.capturedBy || '', roleLabel: r.policy?.capturedByRoleLabel || '' };
  const setByLine = setBy.name ? `${setBy.name}${setBy.roleLabel ? ` (${setBy.roleLabel})` : ''}` : '—';
  const approverLine = savedRecord?.approvedBy
    ? `${savedRecord.approvedBy}${savedRecord.approvedByRoleLabel ? ` (${savedRecord.approvedByRoleLabel})` : ''}`
    : 'لم تُعتمد';
  const rows = AppData.exams.filter(e => String(e.studentId) === String(student.id)
    && (!e.termId || e.termId === ctx.termId)).map(e => ({
    subject: Helpers.getSubjectLabel(e.subject), score: e.score ?? '—', max: e.maxScore ?? '—',
    percent: (e.maxScore ? `${Math.round((Number(e.score) || 0) / Number(e.maxScore) * 100)}%` : '—'),
    status: e.status || 'مسجل'
  }));
  return {
    summary: [
      { label: 'الحضور', value: `${attView.percent}%` },
      { label: 'النوتة الروحية', value: `${spiView.overall}%` },
      { label: 'أعمال السنة', value: `${workView.percent}%` },
      { label: 'الامتحانات', value: r.examMax ? `${r.examPercent}%` : '—' },
      { label: 'دخول الامتحان', value: gatesView.examEntry ? 'يدخل الامتحان' : 'ممنوع' },
      { label: 'أهلية الخدمة', value: gatesView.service ? 'أهل الخدمة' : 'غير أهل للخدمة' },
      { label: 'الموقف النهائي', value: statusView.label },
      { label: 'الحدود المطبقة', value: (typeof ResultEngine !== 'undefined' && ResultEngine.policySummary(policyUsed)) || '—' },
      { label: 'ضبط سياسة الترم', value: setByLine },
      { label: 'الاعتماد', value: approverLine }
    ],
    columns: [
      { key: 'subject', label: 'المادة' }, { key: 'score', label: 'الدرجة' },
      { key: 'max', label: 'من' }, { key: 'percent', label: 'النسبة' }, { key: 'status', label: 'الحالة' }
    ],
    rows
  };
}

function buildPathFollowup(ctx) {
  const required = Helpers.getStudyBooks();
  const currentYear = new Date().getFullYear();
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    const completed = Array.isArray(s.completedBooks) ? s.completedBooks : [];
    const remaining = required.filter(b => !completed.includes(b));
    const batchYear = Number(reportsBatchOf(s));
    const behind = batchYear && batchYear < currentYear && remaining.length > 0;
    return {
      id: s.id, name: s.name, batch: reportsBatchOf(s) || '—',
      completed: `${completed.filter(b => required.includes(b)).length}/${required.length}`,
      remaining: remaining.join('، ') || '—', status: s.status || '—',
      path: behind ? 'متأخر عن الدفعة' : 'في مساره'
    };
  });
  return {
    summary: [
      { label: 'عدد الدارسين', value: rows.length },
      { label: 'متأخرون عن الدفعة', value: rows.filter(r => r.path === 'متأخر عن الدفعة').length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'batch', label: 'الدفعة' },
      { key: 'completed', label: 'الكتب المكتملة' }, { key: 'remaining', label: 'المتبقي' },
      { key: 'status', label: 'الحالة' }, { key: 'path', label: 'المسار' }
    ],
    rows
  };
}

/* ─── بُنى تقارير الخدام ───────────────────────────────────── */
function buildServantsData() {
  const rows = AppData.servants.map(s => ({
    code: s.code || s.id || '—', name: s.name || '—', phone: s.phone || '—', email: s.email || '—',
    roles: Helpers.getServantAdminRoles(s).map(r => Helpers.getServantAdminRoleLabel(r)).join(' • ') || '—',
    subjects: Helpers.getServantSubjects(s).map(x => Helpers.getSubjectLabel(x)).join(' • ') || '—',
    classes: Helpers.getServantClassGroups(s).join('، ') || '—',
    status: s.accountStatus || s.status || 'نشط'
  }));
  return {
    summary: [
      { label: 'إجمالي الخدام', value: rows.length },
      { label: 'قياديون', value: AppData.servants.filter(s => Helpers.getServantAdminRolesList().some(r => r.group === 'leadership' && Helpers.getServantAdminRoles(s).includes(r.value))).length }
    ],
    columns: [
      { key: 'code', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'phone', label: 'الهاتف' },
      { key: 'email', label: 'البريد' }, { key: 'roles', label: 'الأدوار' }, { key: 'subjects', label: 'المواد' },
      { key: 'classes', label: 'الدفعات' }, { key: 'status', label: 'الحالة' }
    ],
    rows
  };
}

function buildServantsAttendance(ctx) {
  const records = AppData.servantsAttendance || [];
  const rows = AppData.servants.map(sv => {
    const key = sv.id || sv.code;
    const recs = records.filter(r => String(r.servantId) === String(key) && (!r.termId || r.termId === ctx.termId));
    const present = recs.filter(r => r.status === 'present').length;
    const late = recs.filter(r => r.status === 'late').length;
    const absent = recs.filter(r => r.status === 'absent').length;
    const total = recs.length;
    return {
      code: sv.code || sv.id || '—', name: sv.name || '—', total, present, late, absent,
      percent: total ? `${Math.round(present / total * 100)}%` : '—'
    };
  });
  return {
    summary: [{ label: 'عدد الخدام', value: rows.length }, { label: 'الترم', value: reportsTermLabel(ctx.termId) }],
    columns: [
      { key: 'code', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'total', label: 'الرصد' },
      { key: 'present', label: 'حضور' }, { key: 'late', label: 'تأخير' }, { key: 'absent', label: 'غياب' },
      { key: 'percent', label: 'النسبة' }
    ],
    rows
  };
}

function buildServantsRoles() {
  const roles = Helpers.getServantAdminRolesList();
  const rows = roles.map(role => {
    const holders = AppData.servants.filter(s => Helpers.getServantAdminRoles(s).includes(role.value));
    return {
      role: role.label,
      group: role.group === 'leadership' ? 'قيادي' : role.group === 'operational' ? 'تشغيلي' : 'مساند',
      count: holders.length, holders: holders.map(h => h.name).join('، ') || '—',
      status: holders.length ? 'مغطى' : 'شاغر'
    };
  });
  return {
    summary: [
      { label: 'إجمالي الأدوار', value: roles.length },
      { label: 'أدوار شاغرة', value: rows.filter(r => r.status === 'شاغر').length }
    ],
    columns: [
      { key: 'role', label: 'الدور' }, { key: 'group', label: 'التصنيف' }, { key: 'count', label: 'عدد القائمين' },
      { key: 'holders', label: 'القائمون بالدور' }, { key: 'status', label: 'الحالة' }
    ],
    rows
  };
}

function buildServantsFollowup() {
  const rows = AppData.servants.map(sv => {
    const classes = Helpers.getServantClassGroups(sv);
    const students = AppData.students.filter(s => classes.includes('الكل')
      || classes.map(String).includes(String(s.classGroup || s.batchYear || '')));
    const notes = AppData.visitationNotes.filter(n => students.some(s => String(s.id) === String(n.studentId))).length;
    return {
      code: sv.code || sv.id || '—', name: sv.name || '—',
      classes: classes.join('، ') || '—', students: students.length, notes
    };
  });
  return {
    summary: [{ label: 'عدد الخدام', value: rows.length }],
    columns: [
      { key: 'code', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'classes', label: 'الدفعات المسندة' },
      { key: 'students', label: 'عدد الدارسين' }, { key: 'notes', label: 'ملاحظات النوتة المسجلة' }
    ],
    rows
  };
}

/* ─── بُنى تقارير الخريجين ─────────────────────────────────── */
function buildGraduatesBatch(ctx) {
  const batch = ctx.batch && ctx.batch !== 'all' ? String(ctx.batch) : '';
  const required = Helpers.getStudyBooks();
  const rows = AppData.students.filter(s => {
    const isGrad = s.status === 'خريج' || s.status === 'متخرج' || Helpers.isTrainingGraduate(s);
    return isGrad && (!batch || reportsBatchOf(s) === batch);
  }).map(s => {
    const completed = Array.isArray(s.completedBooks) ? s.completedBooks : [];
    return {
      id: s.id, name: s.name, batch: reportsBatchOf(s) || '—',
      books: `${completed.filter(b => required.includes(b)).length}/${required.length}`,
      grade: s.finalGrade || s.estimatedGrade || '—',
      date: s.graduationDate || '—', certificate: s.certificateNo || '—', status: s.status || 'خريج'
    };
  });
  return {
    summary: [
      { label: 'عدد الخريجين', value: rows.length },
      { label: 'الدفعة', value: batch || 'كل الدفعات' }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'batch', label: 'الدفعة' },
      { key: 'books', label: 'الكتب المجتازة' }, { key: 'grade', label: 'التقدير' },
      { key: 'date', label: 'تاريخ التخرج' }, { key: 'certificate', label: 'رقم الشهادة' }, { key: 'status', label: 'الحالة' }
    ],
    rows
  };
}

function buildGraduationCandidates(ctx) {
  const required = Helpers.getStudyBooks();
  const success = reportsSuccess(ctx.termId);
  const rows = AppData.students.filter(s => {
    const completed = Array.isArray(s.completedBooks) ? s.completedBooks : [];
    const allBooks = required.every(b => completed.includes(b));
    const isGrad = s.status === 'خريج' || s.status === 'متخرج';
    return allBooks && !isGrad;
  }).map(s => {
    const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const gate = resolved.useSaved ? (resolved.saved.examEligibility || resolved.live?.examEligibility || {}) : (resolved.live?.examEligibility || {});
    const reqBooks = 'مستوفى';
    const reqAttendance = gate.attendance?.passed ? 'مستوفى' : 'ناقص';
    const reqCoursework = resolved.view.gates?.service ? 'مستوفى' : 'ناقص';
    const reqSpiritual = gate.spiritual?.passed ? 'مستوفى' : 'ناقص';
    const complete = [reqAttendance, reqCoursework, reqSpiritual].every(v => v === 'مستوفى');
    return {
      id: s.id, name: s.name, batch: reportsBatchOf(s) || '—', books: reqBooks,
      attendance: reqAttendance, coursework: reqCoursework, spiritual: reqSpiritual,
      ready: complete ? 'جاهز للاعتماد' : 'بانتظار استكمال', approval: s.graduationApproval || 'قيد المراجعة'
    };
  });
  return {
    summary: [
      { label: 'المؤهلون بانتظار الاعتماد', value: rows.length },
      { label: 'جاهزون للاعتماد', value: rows.filter(r => r.ready === 'جاهز للاعتماد').length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'batch', label: 'الدفعة' },
      { key: 'books', label: 'الكتب' }, { key: 'attendance', label: 'الحضور' }, { key: 'coursework', label: 'أعمال السنة' },
      { key: 'spiritual', label: 'النوتة' }, { key: 'ready', label: 'الجاهزية' }, { key: 'approval', label: 'الاعتماد' }
    ],
    rows
  };
}

function buildGraduationStats() {
  const grads = AppData.students.filter(s => s.status === 'خريج' || s.status === 'متخرج' || Helpers.isTrainingGraduate(s));
  const byBatch = {};
  grads.forEach(s => { const b = reportsBatchOf(s) || 'غير محددة'; byBatch[b] = (byBatch[b] || 0) + 1; });
  const rows = Object.keys(byBatch).sort().map(b => ({ batch: `دفعة ${b}`, count: byBatch[b] }));
  return {
    summary: [
      { label: 'إجمالي الخريجين', value: grads.length },
      { label: 'عدد الدفعات', value: rows.length },
      { label: 'إجمالي الدارسين', value: AppData.students.length }
    ],
    columns: [{ key: 'batch', label: 'الدفعة' }, { key: 'count', label: 'عدد الخريجين' }],
    rows
  };
}

/* ─── بُنى التقارير الإدارية ───────────────────────────────── */
function buildOverview() {
  const books = Helpers.getStudyBooks();
  const rows = books.map(book => {
    const list = AppData.students.filter(s => reportsBookOf(s) === book);
    return {
      book, students: list.length,
      graduates: list.filter(s => s.status === 'خريج' || s.status === 'متخرج' || Helpers.isTrainingGraduate(s)).length,
      listeners: list.filter(s => s.status === 'مستمع').length
    };
  });
  return {
    summary: [
      { label: 'الدارسين', value: AppData.students.length },
      { label: 'الخدام', value: AppData.servants.length },
      { label: 'الخريجين', value: AppData.students.filter(s => s.status === 'خريج' || s.status === 'متخرج' || Helpers.isTrainingGraduate(s)).length },
      { label: 'سجلات الحضور', value: AppData.attendance.length }
    ],
    columns: [
      { key: 'book', label: 'الكتاب' }, { key: 'students', label: 'الدارسون' },
      { key: 'graduates', label: 'الخريجون' }, { key: 'listeners', label: 'المستمعون' }
    ],
    rows
  };
}

function buildStruggling(ctx) {
  const success = reportsSuccess(ctx.termId);
  const list = reportsFilterStudents(ctx);
  const rows = [];
  list.forEach(s => {
    const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const view = resolved.view;
    const gate = resolved.useSaved ? (resolved.saved.examEligibility || resolved.live?.examEligibility || {}) : (resolved.live?.examEligibility || {});
    const att = view.sections?.attendance || {};
    const work = view.sections?.yearWork || {};
    const spiritual = view.sections?.spiritual || {};
    const weak = [];
    if (!gate.attendance?.passed) weak.push('حضور');
    if (!view.gates?.service) weak.push('أعمال السنة');
    if (!gate.spiritual?.passed) weak.push('النوتة الروحية');
    if (!resolved.live?.examMax && Number(att.percent) >= Number(success.minExamEntryPercent)) weak.push('لم يدخل الامتحان');
    if (weak.length) rows.push({
      id: s.id, name: s.name, book: reportsBookOf(s) || '—',
      attendance: `${att.percent ?? '—'}%`, coursework: `${work.percent ?? '—'}%`,
      spiritual: `${spiritual.overall ?? '—'}%`, weak: weak.join(' • ')
    });
  });
  return {
    summary: [{ label: 'الدارسون المتعثرون', value: rows.length }, { label: 'الترم', value: reportsTermLabel(ctx.termId) }],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'attendance', label: 'الحضور' }, { key: 'coursework', label: 'أعمال السنة' },
      { key: 'spiritual', label: 'النوتة' }, { key: 'weak', label: 'نقاط الضعف' }
    ],
    rows
  };
}

function buildPassFail(ctx) {
  const books = ctx.book && ctx.book !== 'all' ? [ctx.book] : Helpers.getStudyBooks();
  const rows = books.map(book => {
    const list = AppData.students.filter(s => reportsBookOf(s) === book && s.status !== 'خريج');
    let passed = 0, incomplete = 0, pending = 0;
    list.forEach(s => {
      const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
      const key = TermPerformance.finalStatus(s, {
        resultStatus: resolved.status,
        examEntry: Boolean(resolved.view.gates?.examEntry),
        service: Boolean(resolved.view.gates?.service)
      }).key;
      if (key === 'passed') passed++;
      else if (key === 'incomplete') incomplete++;
      else pending++;
    });
    return {
      book, total: list.length, passed, incomplete, pending,
      rate: list.length ? `${Math.round(passed / list.length * 100)}%` : '—'
    };
  });
  return {
    summary: [{ label: 'الترم', value: reportsTermLabel(ctx.termId) }],
    columns: [
      { key: 'book', label: 'الكتاب' }, { key: 'total', label: 'الدارسون' }, { key: 'passed', label: 'ناجح' },
      { key: 'incomplete', label: 'مستكمل' }, { key: 'pending', label: 'قيد الإنجاز' }, { key: 'rate', label: 'نسبة النجاح' }
    ],
    rows
  };
}

function buildAtRisk(ctx) {
  const list = reportsFilterStudents(ctx);
  const rows = [];
  list.forEach(s => {
    const a = AttendanceEngine.calculate(AppData.attendance, s.id, ctx.termId);
    if (a.needsWarning || a.remainingConsecutive <= 1 || a.remainingInterrupted <= 1) {
      rows.push({
        id: s.id, name: s.name, book: reportsBookOf(s) || '—',
        consecutive: a.consecutiveAbsentDays, interrupted: a.interruptedAbsences,
        remainingConsecutive: a.remainingConsecutive, remainingInterrupted: a.remainingInterrupted,
        percent: `${a.percentage}%`, note: a.warning || 'قريب من الحد'
      });
    }
  });
  return {
    summary: [{ label: 'معرضون للتحويل لمستمعين', value: rows.length }],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'consecutive', label: 'غياب متتالي' }, { key: 'interrupted', label: 'غياب متقطع' },
      { key: 'remainingConsecutive', label: 'المتبقي متتالي' }, { key: 'remainingInterrupted', label: 'المتبقي متقطع' },
      { key: 'percent', label: 'النسبة' }, { key: 'note', label: 'التنبيه' }
    ],
    rows
  };
}

function buildDecisions() {
  const rows = [];
  AppData.students.forEach(s => {
    (Array.isArray(s.academicTerms) ? s.academicTerms : []).forEach(t => {
      if (['correction_requested', 'pending_approval', 'under_review'].includes(t.resultStatus)) {
        rows.push({
          id: s.id, name: s.name, term: t.termId || '—',
          status: RESULT_STATUSES[t.resultStatus] || t.resultStatus, note: t.note || t.decision || '—'
        });
      }
    });
  });
  return {
    summary: [{ label: 'قرارات واستثناءات معلقة', value: rows.length }],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'term', label: 'الترم' },
      { key: 'status', label: 'الحالة' }, { key: 'note', label: 'ملاحظة' }
    ],
    rows
  };
}

function buildAudit() {
  const logs = (AppData.logs || []).slice()
    .sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
  const rows = [];
  /* سطر تغيير قيمة يتفكّك إلى سطر لكل قيمة: قبلها وبعدها ومن غيّرها بدوره.
     غيره يُطبع كسطر واحد كما هو. */
  logs.forEach(log => {
    const user = log.actorName || log.user || log.userName || '—';
    const role = log.actorRoleLabel || log.actorRole || '—';
    const changes = Array.isArray(log.changes) ? log.changes : [];
    if (changes.length) {
      changes.forEach(item => rows.push({
        date: reportsLogDate(log), user, role,
        action: log.action || 'تغيير قيمة',
        field: item.label || item.path || '—',
        from: String(item.from === undefined || item.from === '' ? '—' : item.from),
        to: String(item.to === undefined || item.to === '' ? '—' : item.to),
        details: [log.scope, log.termId ? reportsTermLabel(log.termId) : ''].filter(Boolean).join(' • ') || '—'
      }));
      return;
    }
    rows.push({
      date: reportsLogDate(log), user, role,
      action: log.action || '—', field: '—', from: '—', to: '—',
      details: log.details || '—'
    });
  });
  return {
    summary: [
      { label: 'عدد السجلات', value: rows.length },
      { label: 'تغييرات قيم مسجّلة', value: rows.filter(row => row.field !== '—').length }
    ],
    columns: [
      { key: 'date', label: 'التاريخ' }, { key: 'user', label: 'بواسطة' }, { key: 'role', label: 'الدور' },
      { key: 'action', label: 'الإجراء' }, { key: 'field', label: 'القيمة' },
      { key: 'from', label: 'قبل' }, { key: 'to', label: 'بعد' }, { key: 'details', label: 'النطاق' }
    ],
    rows
  };
}

function buildDataCompleteness(ctx) {
  const list = reportsFilterStudents(ctx);
  const rows = list.map(s => {
    const missing = [];
    if (!s.phone1) missing.push('الهاتف');
    if (!s.birthdate) missing.push('الميلاد');
    if (!reportsBookOf(s)) missing.push('الكتاب');
    if (!reportsBatchOf(s)) missing.push('الدفعة');
    return {
      id: s.id, name: s.name, book: reportsBookOf(s) || '—', batch: reportsBatchOf(s) || '—',
      missing: missing.join('، ') || 'مكتمل', complete: missing.length ? 'ناقص' : 'مكتمل'
    };
  });
  return {
    summary: [
      { label: 'عدد الدارسين', value: rows.length },
      { label: 'بيانات ناقصة', value: rows.filter(r => r.complete === 'ناقص').length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'batch', label: 'الدفعة' }, { key: 'missing', label: 'الحقول الناقصة' }, { key: 'complete', label: 'الاكتمال' }
    ],
    rows
  };
}

/* ─── مركز متابعة الحالات ──────────────────────────────────── */
function reportsCaseWeight(priority) { return priority === 'عالية' ? 0 : priority === 'متوسطة' ? 1 : 2; }
function reportsCollectCases(ctx) {
  const success = reportsSuccess(ctx.termId);
  const spiritualMin = Number(success.spiritualRequired !== undefined ? success.spiritualRequired : 65);
  const examEntryRequired = Number(success.minExamEntryPercent);
  const list = reportsFilterStudents(ctx);
  const cases = [];
  list.forEach(s => {
    const resolved = ResultEngine.resultView(s, ctx.termId, { withLive: true });
    const view = resolved.view;
    const gate = resolved.useSaved ? (resolved.saved.examEligibility || resolved.live?.examEligibility || {}) : (resolved.live?.examEligibility || {});
    const att = view.sections?.attendance || {};
    const a = AttendanceEngine.calculate(AppData.attendance, s.id, ctx.termId);
    const base = { id: s.id, name: s.name, book: reportsBookOf(s) || '—' };

    const notEligible = [];
    if (!gate.eligible) {
      if (!gate.attendance?.passed) notEligible.push(`نقاط الحضور ${att.percent}% أقل من ${examEntryRequired}%`);
      if (!gate.spiritual?.passed) {
        const short = (gate.spiritual?.items || []).filter(item => !item.passed);
        notEligible.push(short.length
          ? `النوتة: ${short.map(item => (item.passLine ? `${item.label} ${item.percent}% (${item.done}/${item.passLine})` : `${item.label} ${item.percent}%`)).join('، ')} تحت الحد`
          : `النوتة الروحية ممنوعة: ${(gate.spiritual?.streakMonths || []).join('، ') || 'ثلاثة أشهر بلا تقديم'}`);
      }
    }
    if (notEligible.length) {
      cases.push({ ...base, category: 'غير مؤهل', priority: 'عالية', reason: notEligible.join(' • '), action: 'متابعة سبب عدم الأهلية قبل الامتحان' });
    } else if (!gate.attendance?.passed) {
      cases.push({ ...base, category: 'غير مؤهل', priority: 'عالية', reason: `الحضور ${att.percent}% أقل من حد دخول الامتحان ${examEntryRequired}%`, action: 'استكمال متطلبات دخول الامتحان' });
    }

    const weak = [];
    if (!gate.attendance?.passed) weak.push('الحضور');
    if (!view.gates?.service) weak.push('أعمال السنة');
    if (!gate.spiritual?.passed) weak.push('النوتة الروحية');
    if (!resolved.live?.examMax && Number(att.percent) >= examEntryRequired) weak.push('لم يدخل الامتحان');
    if (weak.length) cases.push({ ...base, category: 'متعثر', priority: 'عالية', reason: weak.join(' • '), action: 'خطة متابعة فردية' });

    if (a.needsWarning || a.remainingConsecutive <= 1 || a.remainingInterrupted <= 1) {
      cases.push({ ...base, category: 'معرض للتحويل', priority: 'متوسطة', reason: `متتالي ${a.consecutiveAbsentDays} / متقطع ${a.interruptedAbsences} — ${a.warning || 'قريب من الحد'}`, action: 'تنبيه الأسرة وتوثيق المتابعة' });
    }

    (Array.isArray(s.academicTerms) ? s.academicTerms : []).forEach(t => {
      if (['correction_requested', 'pending_approval', 'under_review'].includes(t.resultStatus)) {
        cases.push({ ...base, category: 'قرار معلق', priority: 'متوسطة', reason: RESULT_STATUSES[t.resultStatus] || t.resultStatus, action: 'حسم القرار والاعتماد' });
      }
    });
  });
  return cases.sort((x, y) => reportsCaseWeight(x.priority) - reportsCaseWeight(y.priority));
}

function buildCasesPriority(ctx) {
  const cases = reportsCollectCases(ctx);
  const rows = cases.map(c => ({ ...c, open: `<button class="btn btn-outline btn-sm" onclick="openStudentFile('${Helpers.escapeHtml(c.id)}')">📁 ملف الدارس</button>` }));
  return {
    summary: [
      { label: 'إجمالي الحالات', value: rows.length },
      { label: 'غير مؤهلين', value: rows.filter(r => r.category === 'غير مؤهل').length },
      { label: 'متعثرون', value: rows.filter(r => r.category === 'متعثر').length },
      { label: 'معرضون للتحويل', value: rows.filter(r => r.category === 'معرض للتحويل').length },
      { label: 'قرارات معلقة', value: rows.filter(r => r.category === 'قرار معلق').length }
    ],
    columns: [
      { key: 'id', label: 'الكود' }, { key: 'name', label: 'الاسم' }, { key: 'book', label: 'الكتاب' },
      { key: 'category', label: 'الفئة' }, { key: 'priority', label: 'الأولوية' },
      { key: 'reason', label: 'السبب' }, { key: 'action', label: 'الإجراء المقترح' },
      { key: 'open', label: 'فتح', html: true }
    ],
    rows
  };
}

function buildCasesOverview(ctx) {
  const cases = reportsCollectCases(ctx);
  const cats = ['غير مؤهل', 'متعثر', 'معرض للتحويل', 'قرار معلق'];
  const books = [...new Set(cases.map(c => c.book))].sort();
  const rows = books.map(book => {
    const ofBook = cases.filter(c => c.book === book);
    const row = { book, total: ofBook.length };
    cats.forEach(cat => { row[cat] = ofBook.filter(c => c.category === cat).length; });
    return row;
  });
  return {
    summary: [
      { label: 'إجمالي الحالات', value: cases.length },
      { label: 'الكتب المتأثرة', value: books.length },
      ...cats.map(cat => ({ label: cat, value: cases.filter(c => c.category === cat).length }))
    ],
    columns: [{ key: 'book', label: 'الكتاب' }, { key: 'total', label: 'الإجمالي' }, ...cats.map(cat => ({ key: cat, label: cat }))],
    rows
  };
}

function buildCasesByCategory() {
  const cases = reportsCollectCases({ termId: TermPerformance.currentTermId(), book: 'all', batch: 'all' });
  const rows = ['غير مؤهل', 'متعثر', 'معرض للتحويل', 'قرار معلق'].map(cat => {
    const ofCat = cases.filter(c => c.category === cat);
    return {
      category: cat, count: ofCat.length,
      high: ofCat.filter(c => c.priority === 'عالية').length,
      sample: ofCat.slice(0, 5).map(c => c.name).join('، ') || '—',
      action: ofCat[0]?.action || '—'
    };
  });
  return {
    summary: [{ label: 'عدد الحالات', value: cases.length }, { label: 'فئات نشطة', value: rows.filter(r => r.count).length }],
    columns: [
      { key: 'category', label: 'الفئة' }, { key: 'count', label: 'العدد' },
      { key: 'high', label: 'أولوية عالية' }, { key: 'sample', label: 'أمثلة' }, { key: 'action', label: 'الإجراء المقترح' }
    ],
    rows
  };
}

function buildSensitiveExports() {
  const rows = (AppData.logs || []).filter(l => l.auditType === 'sensitive_export')
    .sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0))
    .map(log => ({
      date: reportsLogDate(log), user: log.user || log.userName || '—',
      report: log.target || '—', details: log.details || '—'
    }));
  return {
    summary: [{ label: 'عمليات التصدير الحساسة', value: rows.length }],
    columns: [
      { key: 'date', label: 'التاريخ' }, { key: 'user', label: 'المستخدم' },
      { key: 'report', label: 'التقرير' }, { key: 'details', label: 'التفاصيل' }
    ],
    rows
  };
}

/* ─── كتالوج التقارير ──────────────────────────────────────── */
const REPORTS_CATALOG = {
  students: [
    { key: 'students_data', label: 'تقرير بيانات الدارسين', icon: '📇', description: 'سجل شامل ببيانات الدارسين الكاملة والتسجيل والبيانات الكنسية والاتصال.', filters: ['academicYear', 'book', 'batch'], build: buildStudentsData },
    { key: 'attendance', label: 'الحضور والغياب والتأخير', icon: '📋', description: 'المحاضرات والحضور والغياب المتتالي والمتقطع ونسبة الحضور.', filters: ['term', 'book', 'batch'], build: buildAttendance },
    { key: 'monthly_note', label: 'النوتة الروحية الشهرية', icon: '📅', description: 'قياس الالتزام مقابل حدود سياسة النوتة لشهر محدد.', filters: ['book', 'batch', 'month'], build: buildMonthlyNote },
    { key: 'term_note', label: 'النوتة الروحية المجمعة للترم', icon: '📔', description: 'تجميع أشهر الترم وحساب النسبة والدرجة الإجمالية.', filters: ['term', 'book', 'batch'], build: buildTermNote },
    { key: 'coursework', label: 'أعمال السنة للترم', icon: '⚡', description: 'درجات البنود الأساسية والبونص والخصومات حسب أوزان الترم.', filters: ['term', 'book', 'batch'], build: buildCoursework },
    { key: 'competition', label: 'تقرير مسابقة منفردة', icon: '🏆', description: 'درجات المشاركين في مسابقة محددة ونسبتهم.', filters: ['term', 'book', 'batch', 'competition'], build: buildCompetition },
    { key: 'subject_exam', label: 'تقرير مادة في الامتحانات', icon: '✍️', description: 'درجات مادة محددة وحالة النجاح أو الاستكمال.', filters: ['term', 'book', 'subject'], build: buildSubjectExam, sensitive: true },
    { key: 'term_result', label: 'النتيجة المجمعة للترم', icon: '📊', description: 'جدول موحد يجمع الحضور والنوتة وأعمال السنة والامتحان والموقف النهائي.', filters: ['term', 'book', 'batch'], build: buildTermResult, sensitive: true },
    { key: 'listeners', label: 'الدارسون المتحولون إلى مستمعين', icon: '👂', description: 'من حُوّل إلى مستمع مع السبب والتاريخ.', filters: ['book', 'batch'], build: buildListeners, sensitive: true },
    { key: 'spiritual_items', label: 'تقرير النوتة الروحية (الستة بنود)', icon: '📔', description: 'كل بند من بنود النوتة الستة بنسبته، والإجمالي، والبنود تحت الحد، وحكم النوتة.', filters: ['term', 'book', 'batch'], build: buildSpiritualItemsReport, sensitive: true },
    { key: 'coursework_items', label: 'تقرير أعمال السنة (البنود)', icon: '📝', description: 'كل بند من بنود أعمال السنة بدرجته ونسبته، والمجموع والنسبة وحالة الاستيفاء.', filters: ['term', 'book', 'batch'], build: buildCourseworkItemsReport, sensitive: true },
    { key: 'exam_grades', label: 'تقرير درجات الامتحان (المواد)', icon: '📚', description: 'درجة كل مادة في الكتاب من الامتحان، والمواد المسجلة والمنقوصة.', filters: ['term', 'book', 'batch'], build: buildExamGradesReport, sensitive: true },
    { key: 'exam_eligibility', label: 'أهلية الامتحان (الحضور والنوتة)', icon: '🎫', description: 'حكم دخول الامتحان لكل دارس: نقاط الحضور وأقل بند في النوتة والحدود وسبب المنع.', filters: ['term', 'book', 'batch'], build: buildExamEligibility, sensitive: true, printOrientation: 'landscape' },
    { key: 'eligibility_full', label: 'الأهلية الشاملة: الامتحان والخدمة', icon: '🧾', description: 'كل النسب مع الحكمين جنب بعض: دخول الامتحان وأهلية الخدمة.', filters: ['term', 'book', 'batch'], build: buildEligibilityFull, sensitive: true, printOrientation: 'landscape' },
    { key: 'not_eligible', label: 'غير المستوفين لشروط الامتحان', icon: '🚫', description: 'من مُنع من دخول الامتحان مع سبب المنع، من نفس حكم الأهلية الموحّد.', filters: ['term', 'book', 'batch'], build: buildNotEligible, sensitive: true },
    { key: 'student_file', label: 'التقرير الشامل للدارس', icon: '📁', description: 'ملف متكامل لدارس محدد: بياناته وحضوره ونتائجه.', filters: ['term', 'student'], build: buildStudentFile, actions: reportsStudentFileActions, sensitive: true },
    { key: 'path_followup', label: 'متابعة المسار الدراسي', icon: '🧭', description: 'الكتب المكتملة والمتبقية والتأخر عن الدفعة.', filters: ['book', 'batch'], build: buildPathFollowup }
  ],
  cases: [
    { key: 'cases_priority', label: 'الحالات حسب الأولوية', icon: '🚨', description: 'قائمة موحّدة بكل الحالات التي تحتاج تدخلاً مرتبة حسب الأولوية مع الإجراء المقترح.', filters: ['term', 'book', 'batch'], build: buildCasesPriority, sensitive: true },
    { key: 'cases_overview', label: 'لوحة الحالات حسب الكتاب', icon: '📊', description: 'توزيع الحالات على الكتب والفئات لرؤية البؤر الأكثر احتياجاً للمتابعة.', filters: ['term'], build: buildCasesOverview, sensitive: true },
    { key: 'cases_by_category', label: 'ملخص الحالات بالفئة', icon: '🧾', description: 'ملخص بأعداد كل فئة وأمثلة وإجراء مقترح لكل فئة.', filters: [], build: buildCasesByCategory, sensitive: true }
  ],
  servants: [
    { key: 'servants_data', label: 'بيانات الخدام', icon: '📇', description: 'البيانات الأساسية والأدوار والمواد والدفعات المسندة.', filters: [], build: buildServantsData, sensitive: true },
    { key: 'servants_attendance', label: 'حضور الخدام والتأخير', icon: '📋', description: 'حضور وغياب وتأخير الخدام خلال الترم.', filters: ['term'], build: buildServantsAttendance, sensitive: true },
    { key: 'servants_roles', label: 'توزيع الأدوار والمسؤوليات', icon: '🧭', description: 'كل دور ومن يشغله واكتشاف الأدوار الشاغرة.', filters: [], build: buildServantsRoles },
    { key: 'servants_followup', label: 'متابعة خدمة الدارسين', icon: '🤝', description: 'عدد الدارسين والملاحظات المرتبطة بكل خادم إعداد خدام.', filters: [], build: buildServantsFollowup }
  ],
  graduates: [
    { key: 'graduates_batch', label: 'بيانات دفعة التخرج', icon: '🎓', description: 'قائمة خريجي دفعة محددة وبياناتهم.', filters: ['batch'], build: buildGraduatesBatch, sensitive: true },
    { key: 'graduation_candidates', label: 'المؤهلون بانتظار الاعتماد', icon: '⏳', description: 'من استوفى الشروط ولم يُعتمد تخرجه نهائياً.', filters: ['term', 'batch'], build: buildGraduationCandidates, sensitive: true },
    { key: 'graduation_stats', label: 'إحصائيات التخرج', icon: '📈', description: 'أعداد الخريجين وتوزيعهم على الدفعات.', filters: [], build: buildGraduationStats }
  ],
  admin: [
    { key: 'overview', label: 'لوحة الإحصائيات العامة', icon: '📊', description: 'أعداد الدارسين والخدام والخريجين وتوزيعهم على الكتب.', filters: [], build: buildOverview },
    { key: 'struggling', label: 'الدارسون المتعثرون', icon: '🔎', description: 'من يحتاج متابعة عاجلة حسب المعايير.', filters: ['term', 'book', 'batch'], build: buildStruggling, sensitive: true },
    { key: 'pass_fail', label: 'نسب النجاح والرسوب', icon: '📉', description: 'مقارنة النتائج بين الكتب.', filters: ['term', 'book'], build: buildPassFail },
    { key: 'at_risk', label: 'المعرضون للتحويل لمستمعين', icon: '⚠️', description: 'من اقترب من حدود الغياب للتدخل المبكر.', filters: ['term', 'book', 'batch'], build: buildAtRisk, sensitive: true },
    { key: 'decisions', label: 'القرارات والاستثناءات', icon: '⚖️', description: 'القرارات والاعتمادات المعلقة.', filters: [], build: buildDecisions, sensitive: true },
    { key: 'audit', label: 'سجل التدقيق', icon: '🧾', description: 'سجل التعديلات والاعتمادات والأحداث.', filters: [], build: buildAudit, sensitive: true },
    { key: 'sensitive_exports', label: 'تدقيق تصدير التقارير الحساسة', icon: '🔐', description: 'سجل عمليات تصدير وطباعة التقارير الحساسة (المستخدم والتقرير والفلاتر).', filters: [], build: buildSensitiveExports },
    { key: 'data_completeness', label: 'اكتمال البيانات', icon: '✔️', description: 'اكتشاف بيانات الدارسين الناقصة.', filters: ['book', 'batch'], build: buildDataCompleteness }
  ]
};

function reportsStudentFileActions(ctx) {
  const s = AppData.students.find(x => String(x.id) === String(ctx.studentId));
  if (!s) return '';
  return `<div class="flex gap-1" style="margin-bottom:10px"><button class="btn btn-outline btn-sm" onclick="openStudentFile('${s.id}')">📁 فتح الملف الكامل</button> <button class="btn btn-gold btn-sm" onclick="printStudentAcademicFile('${s.id}')">🖨️ طباعة السجل الأكاديمي</button></div>`;
}

/* ─── عرض مركز التقارير ────────────────────────────────────── */
function renderReportsCenter() {
  const allowed = reportsAllowedSections();
  if (!allowed.includes(ReportsCenter.section)) ReportsCenter.section = allowed[0];
  const section = ReportsCenter.section;
  const sectionMeta = REPORTS_SECTIONS.find(s => s.key === section);
  const defs = reportsVisibleDefs(section);
  if (!defs.length) return `<div class="reports-center" id="reportsCenterRoot"><div class="empty-state">لا توجد تقارير متاحة لك في هذا القسم</div></div>`;
  /* تقرير مطلوب صريحًا لكنه خارج صلاحية القارئ: يُقال ذلك صريحًا،
     ولا يُستبدل بتقرير آخر بصمت حتى لا يظن القارئ أنه يرى ما طلبه. */
  let def = defs.find(d => d.key === ReportsCenter.report[section]);
  if (!def) {
    const wanted = (REPORTS_CATALOG[section] || []).find(d => d.key === ReportsCenter.report[section]);
    def = wanted || defs[0];
    if (!wanted) ReportsCenter.report[section] = def.key;
  }
  /* أقسام التقارير في جدول واحد: ما في كل قسم وعدده، والفتح من سطره. */
  const sectionRows = REPORTS_SECTIONS.filter(item => allowed.includes(item.key)).map(item => {
    const count = reportsVisibleDefs(item.key).length;
    return {
      cells: [
        `<div class="nm">${Helpers.escapeHtml(item.label)}</div><div class="sm">${Helpers.escapeHtml(item.description || '')}</div>`,
        typeof UI !== 'undefined'
          ? UI.chip({ label: (typeof ArCount !== 'undefined' ? ArCount.label(count, 'report') : String(count)), tone: 'navy' })
          : `${count}`,
        typeof UI !== 'undefined'
          ? UI.button({ label: item.key === section ? 'مفتوح' : 'افتح', onClick: `reportsSetSection('${item.key}')` })
          : ''
      ]
    };
  });
  const totalReports = sectionRows.length ? REPORTS_SECTIONS.filter(item => allowed.includes(item.key))
    .reduce((sum, item) => sum + reportsVisibleDefs(item.key).length, 0) : 0;
  const sectionsCard = typeof UI !== 'undefined' ? `<div class="card">
    ${UI.cardHead({
      title: 'أقسام التقارير',
      note: `${typeof ArCount !== 'undefined' ? ArCount.label(totalReports, 'report') : totalReports} في ${typeof ArCount !== 'undefined' ? ArCount.label(allowed.length, 'section') : allowed.length}. الطباعة والتصدير من داخل التقرير نفسه، وكل تصدير أو طباعة يُسجَّل في سجل التدقيق.`,
      actions: UI.button({ label: 'طباعة الكشاف العام', onClick: 'printAllReports()' })
    })}
    <div class="gold-line"></div>
    ${UI.dataTable({
      columns: [
        { label: 'القسم', width: 'auto' },
        { label: 'ما فيه', width: '160px' },
        { label: '', width: '110px' }
      ],
      rows: sectionRows
    })}
  </div>` : '';

  return `<div class="reports-center" id="reportsCenterRoot">
    ${sectionsCard}
    <div class="card mb-2">
      ${typeof UI !== 'undefined' ? UI.cardHead({
        title: `${Helpers.escapeHtml(sectionMeta ? sectionMeta.label : 'التقارير')}`,
        note: 'التقارير تعتمد على البيانات المعتمدة دون إعادة حساب الترمات السابقة. اختيار التقرير من الأسفل، والطباعة والتصدير من داخله.'
      }) : '<div class="card-title">التقارير</div>'}
      <div class="gold-line"></div>
      ${renderNestedTabs(defs, def.key, key => `reportsSetReport('${key}')`, 'sub-tabs reports-tabs')}
    </div>
    <div class="tab-content" id="reportsCenterBody">
      ${renderReportWorkbench(def, { defer: true })}
    </div>
  </div>`;
}

/* الهيكل يُرسم فوراً، وبناء التقرير يجري بعد أول رسم:
   الفتح لا ينتظر حساب كل الأرقام، والجداول تُملأ عند جهوزها. */
function renderReportWorkbench(def, options = {}) {
  /* defer: الواجهة ترسم الهيكل وتؤجل البناء؛ وبلا defer يُبنى التقرير فوراً
     (للطباعة والتصدير والاختبارات). */
  if (!reportsPermissionFor(def, ReportsCenter.section).mayRead) return reportsDeniedCard(def);
  if (options.defer) {
    ReportsCenter.pendingBuild = { key: def.key, section: ReportsCenter.section };
    setTimeout(() => { try { reportsBuildPending(); } catch (_) {} }, 0);
    return `<div id="reportWorkbench">${reportsWorkbenchShell(def)}</div>`;
  }
  return reportsBuildWorkbench(def);
}

function reportsBuildPending() {
  const host = document.getElementById('reportWorkbench');
  const pending = ReportsCenter.pendingBuild;
  if (!host || !pending) return false;
  const defs = reportsVisibleDefs(pending.section);
  const def = defs.find(d => d.key === pending.key);
  if (!def) {
    /* رابط مباشر لتقرير خارج صلاحية القارئ: يُقال له ذلك صريحًا بدل شاشة فارغة */
    const known = (REPORTS_CATALOG[pending.section] || []).find(d => d.key === pending.key);
    if (!known) return false;
    host.innerHTML = reportsDeniedCard(known);
    return true;
  }
  host.innerHTML = reportsBuildWorkbench(def);
  return true;
}

function reportsWorkbenchShell(def) {
  return `<div class="card">
    <div class="card-title">${def.icon} ${Helpers.escapeHtml(def.label)}</div>
    <div class="gold-line"></div>
    ${def.description ? `<p class="text-muted" style="margin:6px 0 10px">${Helpers.escapeHtml(def.description)}</p>` : ''}
    <div class="info-msg">⏳ جارٍ تجهيز التقرير…</div>
  </div>`;
}

function reportsDeniedCard(def) {
  ReportsCenter.last = null;
  return `<div class="card">
    <div class="card-title">${def.icon || ''} ${Helpers.escapeHtml(def.label)}</div>
    <div class="gold-line"></div>
    <div class="info-msg mt-2">غير مصرح بعرض هذا التقرير لحسابك. الصلاحية تُمنح من «صلاحيات التقارير» في الإعدادات.</div>
  </div>`;
}

function reportsBuildWorkbench(def) {
  const permission = reportsPermissionFor(def, ReportsCenter.section);
  if (!permission.mayRead) return reportsDeniedCard(def);
  const ctx = reportsContext(def);
  let built;
  try { built = def.build(ctx) || {}; }
  catch (e) {
    const safeErr = typeof Helpers?.safeErrorMessage === 'function' ? Helpers.safeErrorMessage(e, 'تعذر بناء التقرير') : 'تعذر بناء التقرير';
    built = { columns: [{ key: 'err', label: 'خطأ' }], rows: [], summary: [{ label: 'تعذر بناء التقرير', value: safeErr }] };
  }
  const allColumns = built.columns || [];
  const columns = reportsVisibleColumns(def.key, allColumns);
  const allRows = built.rows || [];
  const summary = built.summary || [];
  let rows = allRows;
  const q = String(ReportsCenter.search || '').trim().toLowerCase();
  if (q) rows = rows.filter(r => columns.some(c => !c.isSerial && String(r[c.key] ?? '').toLowerCase().includes(q)));
  if (ReportsCenter.sort.key) rows = reportsSortRows(rows, ReportsCenter.sort);
  ReportsCenter.last = { def, section: ReportsCenter.section, columns, rows: allRows, displayRows: rows, summary, allColumns };
  const hasSerial = columns.some(c => c.isSerial);
  const actions = def.actions ? def.actions(ctx) : '';
  const sortLabel = ReportsCenter.sort.dir === 'asc' ? '⬆️' : '⬇️';
  return `
    <div class="card">
      <div class="card-title">${def.icon} ${Helpers.escapeHtml(def.label)}</div>
      <div class="gold-line"></div>
      ${(def.description || permission.audited) ? `<p class="text-muted" style="margin:6px 0 10px">${Helpers.escapeHtml(def.description || '')}${permission.audited ? `${def.description ? ' ' : ''}كل عملية تصدير أو طباعة لهذا التقرير تُسجَّل في سجل التدقيق.` : ''}</p>` : ''}
      ${actions}
      ${reportsFilterBar(def, ctx)}
      ${summary.some(item => item.label === 'نطاق الترتيب') ? RankingEngine.scopeSwitcher() : ''}
      ${reportsTemplatesBar()}
      ${summary.length ? `<div class="stats-grid">${summary.map(s => `<div class="stat-card"><div class="num" style="font-size:16px">${Helpers.escapeHtml(String(s.value))}</div><div class="lbl">${Helpers.escapeHtml(s.label)}</div></div>`).join('')}</div>` : ''}
      ${reportsColumnChooser(allColumns, columns)}
      <div class="reports-toolbar" style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:12px 0">
        <div class="search-box filter-item" style="flex:1;min-width:180px"><label>بحث داخل النتائج</label><input id="reportsSearch" type="search" value="${Helpers.escapeHtml(ReportsCenter.search)}" placeholder="اكتب للبحث..." oninput="reportsSetSearch(this.value)"></div>
        <div class="form-group"><label>ترتيب حسب</label><select onchange="reportsSetSort(this.value)"><option value="">الافتراضي</option>${columns.filter(c => !c.isSerial && !c.html).map(c => `<option value="${c.key}" ${ReportsCenter.sort.key === c.key ? 'selected' : ''}>${Helpers.escapeHtml(c.label)}</option>`).join('')}</select></div>
        <div class="form-group"><label>الاتجاه</label><button class="btn btn-outline btn-sm" onclick="reportsToggleSortDir()" ${ReportsCenter.sort.key ? '' : 'disabled'}>${sortLabel}</button></div>
        <div class="flex gap-1">
          <button class="btn btn-outline btn-sm" onclick="reportsExportExcel()">📊 Excel</button>
          <button class="btn btn-outline btn-sm" onclick="reportsExportCSV()">📄 CSV</button>
          <button class="btn btn-gold btn-sm" onclick="reportsPrint()">🖨️ طباعة / PDF</button>
        </div>
      </div>
      <div class="table-wrap"><table class="table-responsive-cards">
        <thead><tr>${hasSerial ? '' : '<th>#</th>'}${columns.map(c => `<th>${Helpers.escapeHtml(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${rows.length
          ? rows.map((r, i) => `<tr>${hasSerial ? '' : `<td data-label="#">${i + 1}</td>`}${columns.map(c => `<td data-label="${Helpers.escapeHtml(c.label)}">${c.isSerial ? (i + 1) : (c.html ? (r[c.key] ?? '') : Helpers.escapeHtml(String(r[c.key] ?? '—')))}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${columns.length + (hasSerial ? 0 : 1)}" style="text-align:center;padding:20px;color:#777">لا توجد بيانات مطابقة</td></tr>`}</tbody>
      </table></div>
      <p class="text-muted" style="margin-top:8px">عدد النتائج: ${rows.length}${q ? ` من ${allRows.length}` : ''}</p>
    </div>
  `;
}

function reportsTemplatesBar() {
  const templates = reportsTemplates();
  const allowed = reportsAllowedSections();
  const canEdit = typeof canEditSystemSettings === 'function' && canEditSystemSettings();
  const chips = templates.filter(t => allowed.includes(t.section)).map(t => `
    <span class="badge badge-info" style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px">
      <button type="button" style="border:none;background:none;cursor:pointer;color:inherit;font:inherit" onclick="reportsApplyTemplate('${t.id}')" title="تطبيق القالب">📄 ${Helpers.escapeHtml(t.name)}</button>
      ${canEdit ? `<button type="button" style="border:none;background:none;cursor:pointer;color:inherit;font:inherit;font-weight:700" onclick="reportsDeleteTemplate('${t.id}')" title="حذف القالب">×</button>` : ''}
    </span>`).join('');
  return `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0">
    <span class="text-muted">📁 القوالب المحفوظة:</span>
    ${chips || '<span class="text-muted">لا توجد قوالب بعد</span>'}
    ${canEdit ? `<button class="btn btn-outline btn-sm" onclick="reportsSaveTemplatePrompt()">💾 حفظ التكوين الحالي كقالب</button>` : ''}
  </div>`;
}

function reportsColumnChooser(allColumns, visible) {
  if (!allColumns.length) return '';
  const visibleKeys = visible.map(c => c.key);
  return `<details style="margin:8px 0" ${ReportsCenter.showColumns ? 'open' : ''} ontoggle="reportsToggleColumnsPanel(this.open)">
    <summary class="btn btn-outline btn-sm" style="display:inline-block;cursor:pointer">🧩 الأعمدة الظاهرة (${visibleKeys.length}/${allColumns.length})</summary>
    <div style="display:flex;flex-wrap:wrap;gap:12px;padding:12px;border:1px solid var(--border-color);border-radius:10px;margin-top:8px">
      ${allColumns.map(c => `<label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" ${visibleKeys.includes(c.key) ? 'checked' : ''} onchange="reportsToggleColumn('${c.key}')"> ${Helpers.escapeHtml(c.label)}</label>`).join('')}
      <button type="button" class="btn btn-outline btn-sm" onclick="reportsResetColumns()">↺ إظهار كل الأعمدة</button>
    </div>
  </details>`;
}

function reportsFilterBar(def, ctx) {
  const filters = def.filters || [];
  if (!filters.length) return '';
  const cell = (label, control) => `<div class="form-group"><label>${label}</label>${control}</div>`;
  const sel = (name, options, current) => `<select onchange="reportsSetFilter('${name}', this.value)">${options.map(([v, l]) => `<option value="${Helpers.escapeHtml(v)}" ${String(current) === String(v) ? 'selected' : ''}>${Helpers.escapeHtml(l)}</option>`).join('')}</select>`;
  const widgets = filters.map(name => {
    switch (name) {
      case 'academicYear': return cell('العام الدراسي', sel('academicYear', [['all', 'كل الأعوام'], ...Helpers.getSchoolYears().map(y => [y, y])], ctx.academicYear));
      case 'book': return cell('الكتاب', sel('book', [['all', 'كل الكتب'], ...Helpers.getStudyBooks().map(b => [b, b])], ctx.book));
      case 'batch': return cell('الدفعة', sel('batch', [['all', 'كل الدفعات'], ...Helpers.getBatchYears().map(y => [String(y), `دفعة ${y}`])], ctx.batch));
      case 'term': return cell('الترم والكتاب', sel('termId', TermPerformance.catalog().map(p => [p.id, [p.studyBook, p.termLabel, p.academicYear].filter(Boolean).join(' — ')]), ctx.termId));
      case 'month': return cell('الشهر', `<input type="month" value="${Helpers.escapeHtml(ctx.month)}" onchange="reportsSetFilter('month', this.value)">`);
      case 'competition': return cell('المسابقة', sel('competition', CourseworkEngine.types().map(t => [t.key, t.label]), ctx.competition));
      case 'subject': return cell('المادة', sel('subject', AppData.subjects.map(s => [s.value, `${s.icon} ${s.label}`]), ctx.subject));
      case 'student': return cell('الدارس', sel('studentId', AppData.students.map(s => [s.id, `${s.name} (${s.id})`]), ctx.studentId));
      default: return '';
    }
  }).join('');
  return `<div class="filters-bar">${widgets}</div>`;
}

function reportsSortRows(rows, sort) {
  const dir = sort.dir === 'desc' ? -1 : 1;
  const num = v => { const n = parseFloat(String(v).replace(/[^\d.-]/g, '')); return Number.isNaN(n) ? null : n; };
  return [...rows].sort((a, b) => {
    const av = a[sort.key], bv = b[sort.key];
    const an = num(av), bn = num(bv);
    if (an !== null && bn !== null) return (an - bn) * dir;
    return String(av ?? '').localeCompare(String(bv ?? ''), 'ar') * dir;
  });
}

/* ─── التصدير والطباعة ─────────────────────────────────────── */
function reportsExportExcel() {
  if (!reportsExportAllowed()) { showToast('⚠️ غير مصرح بتصدير هذا التقرير', 'error'); return; }
  if (typeof XLSX === 'undefined') {
    if (typeof LazyLibs !== 'undefined') {
      LazyLibs.run('xlsx', () => reportsExportExcel(),
        () => showToast('⚠️ تعذر تحميل مكتبة Excel — تحقق من الاتصال ثم حاول مرة أخرى', 'error'));
    } else {
      showToast('⚠️ تعذر تحميل مكتبة Excel', 'error');
    }
    return;
  }
  const last = ReportsCenter.last;
  const sourceRows = Array.isArray(last?.displayRows) ? last.displayRows : (last?.rows || []);
  if (!last || !sourceRows.length) { showToast('لا توجد بيانات للتصدير', 'error'); return; }
  const safeCell = v => typeof Helpers?.safeSpreadsheetCell === 'function' ? Helpers.safeSpreadsheetCell(v) : v;
  const exportCols = (last.columns || []).filter(c => !c.html);
  const headers = exportCols.map(c => c.label);
  /* نفس هوية الورقة المطبوعة في الملف: الخدمة والكنيسة والتقرير والحساب الطابع،
     فما يخرج Excel يقول نفس اللي يقوله الورق. */
  const stamp = (typeof printStampInfo === 'function') ? printStampInfo() : { name: '', label: '', when: '' };
  const names = (typeof printIdentityNames === 'function') ? printIdentityNames() : { serviceName: '', churchName: '' };
  const identityRows = [
    [names.serviceName],
    [names.churchName],
    [String(last.def?.label || '')],
    [`طُبع: ${stamp.when}`, `بواسطة: ${stamp.name}${stamp.label ? ` — ${stamp.label}` : ''}`],
    []
  ];
  const aoa = [
    ...identityRows,
    headers,
    ...sourceRows.map((r, i) => exportCols.map(c => safeCell(c.isSerial ? (i + 1) : (r[c.key] ?? ''))))
  ];
  let ws;
  if (typeof XLSX.utils?.aoa_to_sheet === 'function') {
    ws = XLSX.utils.aoa_to_sheet(aoa);
  } else {
    const rows = sourceRows.map((r, i) => {
      const o = {};
      exportCols.forEach(c => { o[c.label] = safeCell(c.isSerial ? (i + 1) : (r[c.key] ?? '')); });
      return o;
    });
    ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  }
  if (ws && typeof ws === 'object') ws['!views'] = [{ rightToLeft: true }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'تقرير');
  XLSX.writeFile(wb, `report_${Date.now()}.xlsx`);
  reportsAuditExport('Excel', last.def, sourceRows.length);
  showToast('✅ تم تصدير Excel');
}

function reportsExportCSV() {
  if (!reportsExportAllowed()) { showToast('⚠️ غير مصرح بتصدير هذا التقرير', 'error'); return; }
  const last = ReportsCenter.last;
  const sourceRows = Array.isArray(last?.displayRows) ? last.displayRows : (last?.rows || []);
  if (!last || !sourceRows.length) { showToast('لا توجد بيانات للتصدير', 'error'); return; }
  const safeCell = v => typeof Helpers?.safeSpreadsheetCell === 'function' ? Helpers.safeSpreadsheetCell(v) : v;
  const esc = v => `"${String(safeCell(v) ?? '').replace(/"/g, '""')}"`;
  const exportCols = (last.columns || []).filter(c => !c.html);
  const stamp = (typeof printStampInfo === 'function') ? printStampInfo() : { name: '', label: '', when: '' };
  const names = (typeof printIdentityNames === 'function') ? printIdentityNames() : { serviceName: '', churchName: '' };
  const identity = [
    esc(names.serviceName),
    esc(names.churchName),
    esc(String(last.def?.label || '')),
    [esc(`طُبع: ${stamp.when}`), esc(`بواسطة: ${stamp.name}${stamp.label ? ` — ${stamp.label}` : ''}`)].join(','),
    ''
  ].join('\n');
  const header = exportCols.map(c => esc(c.label)).join(',');
  const body = sourceRows.map((r, i) => exportCols.map(c => esc(c.isSerial ? (i + 1) : (r[c.key] ?? ''))).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + identity + '\n' + header + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `report_${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  reportsAuditExport('CSV', last.def, sourceRows.length);
  showToast('✅ تم تصدير CSV');
}

/* خلية الطباعة: العمود المعلَّم html:true قيمته HTML جاهز (زر «فتح» أو كسر «س / ص»)،
   فيُطبع كما هو بدل أن يظهر الوسم نصًا على الورق. غيره يُهرَّب كالمعتاد. */
function printCellText(column, value) {
  const text = String(value ?? '—');
  if (column && column.html) return text;
  return (typeof Helpers !== 'undefined' && Helpers.escapeHtml) ? Helpers.escapeHtml(text) : text;
}

function reportsPrint() {
  const last = ReportsCenter.last;
  if (!last) return;
  if (!reportsExportAllowed()) { showToast('⚠️ غير مصرح بطباعة هذا التقرير', 'error'); return; }
  const sourceRows = Array.isArray(last.displayRows) ? last.displayRows : (last.rows || []);
  const hasSerial = last.columns.some(c => c.isSerial);
  /* عرض الأعمدة على الورق: الأعمدة الرقمية ضيقة والاسم والسبب واسعان، وإلا أخذ كل
     عمود سُدس الورقة فانكسر الكود على ثلاثة أسطر وامتلأ الكشف بصفوف طويلة. */
  const cols = last.columns.some(c => c.width)
    ? `<colgroup>${hasSerial ? '' : '<col style="width:5%">'}${last.columns.map(c => `<col style="width:${Helpers.escapeHtml(String(c.width || '10%'))}">`).join('')}</colgroup>`
    : '';
  const head = `${hasSerial ? '' : '<th>#</th>'}${last.columns.map(c => `<th>${Helpers.escapeHtml(c.printLabel || c.label)}</th>`).join('')}`;
  const body = sourceRows.length
    ? sourceRows.map((r, i) => `<tr>${hasSerial ? '' : `<td>${i + 1}</td>`}${last.columns.map(c => `<td>${c.isSerial ? (i + 1) : printCellText(c, r[c.key])}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${last.columns.length + (hasSerial ? 0 : 1)}" style="text-align:center;padding:24px;color:#777">لا توجد بيانات</td></tr>`;
  const meta = (last.summary || []).map(s => `<span><strong>${Helpers.escapeHtml(s.label)}:</strong> ${Helpers.escapeHtml(String(s.value))}</span>`).join('');
  /* ورقة أعرض لأهلية الامتحان: تسعة أعمدة في الوضع الرأسي تُكسر العناوين والصفوف.
     الورقة وحدها تُقلب، وبقية الأوراق على حالها. */
  openPrintWindow(`<div class="print-area"><div class="print-header"><h1>☩ ${Helpers.escapeHtml(AppData.settings.centerName)} ☩</h1><p>${Helpers.escapeHtml(last.def.label)}</p></div>${meta ? `<div class="print-meta">${meta}</div>` : ''}<table>${cols}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table><div class="print-footer">تمت الطباعة بواسطة: ${Helpers.escapeHtml(State.currentUser?.data?.name || '—')} • ${new Date().toLocaleString('ar-EG')}</div></div>`, last.def.label, { orientation: last.def.printOrientation });
  reportsAuditExport('طباعة', last.def, sourceRows.length);
}
