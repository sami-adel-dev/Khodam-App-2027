const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/ui/reports-center.js'), 'utf8');

const REPORT_TEST_SUCCESS_POLICY = { attendanceRequired: 0, courseworkRequired: 0, minExamEntryPercent: 0, minSubjectPass: 0 };
const REPORT_TEST_SPIRITUAL_POLICY = { fulfillmentPercent: 0, recordDays: 21 };

function makeContext(settings = {}) {
  const context = vm.createContext({
    console,
    encodeURIComponent, decodeURIComponent, Date, setTimeout,
    AppData: {
      settings,
      students: [], subjects: [], servants: [], attendance: [],
      evaluations: [], exams: [], visitationNotes: [], logs: [], servantsAttendance: []
    },
    State: { currentUser: { type: 'admin', data: {} } },
    Helpers: {
      escapeHtml: v => String(v ?? ''),
      formatDateTime: () => '',
      isTrainingGraduate: () => false,
      getStudyBooks: () => [], getBatchYears: () => [], getSchoolYears: () => [],
      getTrainingYear: () => '', getSubjectLabel: v => v,
      getServantAdminRoles: (s) => { if (!s || !s.adminRole) return []; return Array.isArray(s.adminRole) ? s.adminRole : [s.adminRole]; },
      getServantAdminRoleLabel: v => v, getServantAdminRolesList: () => [],
      getServantSubjects: () => [], getServantClassGroups: () => [],
      canManageServants: () => false, isSuperAdmin: () => false, canManageRoleAssignments: () => false
    },
    CourseworkEngine: { types: () => [{ key: 'k', label: 'k', max: 20 }], total: () => ({ core: 0, bonus: 0, deductions: 0, total: 0 }) },
    TermPerformance: {
      currentTermId: () => 't',
      catalog: () => [{ id: 't', studyBook: 'b', termLabel: 'الترم الأول', academicYear: 'y', startDate: '', endDate: '' }],
      period: () => ({ id: 't', termLabel: 'الترم الأول', startDate: '', endDate: '' }), courseworkMax: () => 100,
      spiritualMonths: (period, termNotes) => [...new Set((termNotes || []).map(n => String(n.noteDate || '').slice(0, 7)).filter(Boolean))].sort(),
      dailyScale: policy => {
        const fullDays = Math.max(1, Number(policy?.dailyFullDays) || 28);
        const gate = Number(policy?.fulfillmentPercent) || 65;
        return { gate, fullDays, minDays: Math.max(1, Math.ceil(gate / 100 * fullDays)) };
      },
      dailyPercent: (done, policy, months = 1) => {
        const fullDays = Math.max(1, Number(policy?.dailyFullDays) || 28) * Math.max(1, months);
        return Math.min(100, Math.round(Math.max(0, Number(done) || 0) / fullDays * 1000) / 10);
      },
      calculate: () => ({ attendanceScorePercent: 0, courseworkPercent: 0, spiritualCommitment: 0, examPercent: 0, examMax: 0, eligible: false, finalStatus: { key: 'in_progress', label: '' } })
    },
    ResultEngine: {
      resultView: () => ({
        useSaved: false, status: 'not_created', saved: {}, source: 'live',
        view: {
          verdictLabel: 'غير مؤهل', verdictKey: 'denied',
          gates: { examEntry: false, service: false },
          limits: { minExamEntryPercent: 0, spiritualRequired: 0, serviceRequired: 0, minSubjectPass: 50 },
          sections: {
            attendance: { percent: 0, actualPercent: 0, passed: false },
            spiritual: { overall: 0, items: [], shortItems: [], pendingMonths: [], passed: false },
            yearWork: { percent: 0, total: 0, max: 100, passed: false, items: [] },
            exams: { subjects: [], entered: 0, missing: [], failed: [] }
          },
          reasons: []
        },
        live: {
          examMax: 0, examPercent: 0, attendancePercent: 0, courseworkPercent: 0, spiritualCommitment: 0,
          examEligibility: { eligible: false, blockedBy: [], attendance: { value: 0, required: 0, passed: false }, spiritual: { required: 0, passed: false, items: [], streakMonths: [], barred: false } },
          serviceEligibility: { eligible: false },
          verdict: { key: 'denied', label: 'غير مؤهل' },
          limits: { minExamEntryPercent: 0, spiritualRequired: 0, serviceRequired: 0, minSubjectPass: 50 },
          reasons: [], attendanceRecords: [], notes: []
        }
      }),
      limitsSummary: () => ''
    },
    AttendanceEngine: { calculate: () => ({}), currentTermKey: () => 't', termInfo: () => ({}) },
    RankingEngine: { currentScope: () => 'batch', performanceRanks: () => ({ spiritual: new Map(), performance: new Map() }), text: () => '—', reportScope: () => '' },
    SystemConfig: {
      successPolicy: () => REPORT_TEST_SUCCESS_POLICY,
      spiritualPolicy: () => REPORT_TEST_SPIRITUAL_POLICY,
      /* نفس شكل SystemConfig.termPolicies الحقيقي (core/system-config.js):
         التقارير تقرأ سياسة الترم منها لا من الإعدادات الحية. */
      termPolicies: () => ({
        frozen: false,
        totalWeeks: 15,
        totalLectures: 0,
        termPeriod: null,
        successPolicy: REPORT_TEST_SUCCESS_POLICY,
        spiritualPolicy: REPORT_TEST_SPIRITUAL_POLICY,
        delayPolicy: {},
        psalmsSchedule: [],
        gradingWeights: {},
        courseworkTypes: [],
        courseworkBonus: [],
        subjects: []
      })
    },
    DB: { setSettings: async () => {}, addLog: async () => {} },
    renderApp: () => {}, renderNestedTabs: () => '', showToast: () => {}, showModal: () => {},
    showLoading: () => {}, hideLoading: () => {}, confirm: () => true, openPrintWindow: () => {},
    RESULT_STATUSES: {}, XLSX: { utils: {}, writeFile: () => {} },
    Blob: class {}, URL: { createObjectURL: () => '', revokeObjectURL: () => '' },
    document: { createElement: () => ({}), getElementById: () => null }
  });
  vm.runInContext(`${source}\nglobalThis.__RC = { ReportsCenter, reportsVisibleColumns, reportsTemplates, reportsApplyTemplate, reportsToggleColumn, reportsAllowedSections, reportsCanViewReport, reportsVisibleDefs, reportsIsSensitive, reportsAuditExport, reportsPermissionFor, reportsExportAllowed, reportsPrint, reportsExportCSV, reportsRoleKeys, reportsCollectCases, buildStudentsData, buildTermNote, buildCasesPriority, buildSensitiveExports, renderReportWorkbench, reportsExportExcel, renderReportsCenter, refreshReportsCenter, reportsSetSection, REPORTS_CATALOG, REPORT_ACCESS_GROUPS };`, context);
  return context;
}

test('report columns default to all and can be toggled off', () => {
  const ctx = makeContext();
  const rc = ctx.__RC;
  const columns = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }];
  assert.equal(rc.reportsVisibleColumns('students_data', columns).length, 3);

  rc.ReportsCenter.last = { allColumns: columns };
  rc.reportsToggleColumn('b');
  const visible = rc.reportsVisibleColumns('students_data', columns).map(c => c.key);
  assert.deepEqual([...visible], ['a', 'c']);
});

test('saved templates are read from settings and applied to the center state', () => {
  const template = {
    id: 'tpl_1', name: 'قالب الحضور', section: 'students', report: 'attendance',
    filters: { termId: 't', book: 'all' }, columns: ['id', 'name', 'percent'],
    sort: { key: 'percent', dir: 'desc' }
  };
  const ctx = makeContext({ reportTemplates: [template] });
  const rc = ctx.__RC;
  assert.equal(rc.reportsTemplates().length, 1);

  rc.reportsApplyTemplate('tpl_1');
  assert.equal(rc.ReportsCenter.section, 'students');
  assert.equal(rc.ReportsCenter.report.students, 'attendance');
  assert.equal(rc.ReportsCenter.filters.attendance.termId, 't');
  assert.deepEqual([...rc.ReportsCenter.columns.attendance], ['id', 'name', 'percent']);
  assert.equal(rc.ReportsCenter.sort.dir, 'desc');
});

test('a template for a section outside the user privileges is not applied', () => {
  const template = { id: 'tpl_x', name: 'قالب إداري', section: 'admin', report: 'audit', filters: {}, columns: ['date'], sort: { key: null, dir: 'asc' } };
  const ctx = makeContext({ reportTemplates: [template] });
  ctx.State.currentUser = { type: 'servant', data: {} };
  const rc = ctx.__RC;
  assert.deepEqual([...rc.reportsAllowedSections()], ['students', 'cases', 'graduates']);

  rc.reportsApplyTemplate('tpl_x');
  assert.notEqual(rc.ReportsCenter.section, 'admin');
});

test('cases center aggregates actionable cases and sorts by priority', () => {
  const ctx = makeContext();
  ctx.AppData.students.push({ id: 'S1', name: 'أحمد', studyBook: 'الكتاب', originalBatchYear: 2020 });
  const rc = ctx.__RC;
  const cases = rc.reportsCollectCases({ termId: 't', book: 'all', batch: 'all' });
  assert.ok(cases.length >= 1);
  assert.ok(cases.some(c => c.category === 'متعثر'));

  const built = rc.buildCasesPriority({ termId: 't', book: 'all', batch: 'all' });
  assert.ok(built.columns.some(c => c.key === 'category'));
  assert.equal(built.rows[0].name, 'أحمد');
  assert.equal(built.summary[0].label, 'إجمالي الحالات');
});

test('detailed report permissions gate visibility by role group', () => {
  const ctx = makeContext({ reportAccess: { students_data: ['leadership'] } });
  const rc = ctx.__RC;

  ctx.State.currentUser = { type: 'servant', data: { adminRole: 'monitor' } };
  assert.equal(rc.reportsCanViewReport('students_data', 'students'), false);

  ctx.State.currentUser = { type: 'servant', data: { adminRole: 'service_manager' } };
  assert.equal(rc.reportsCanViewReport('students_data', 'students'), true);

  // report without explicit configuration falls back to section access
  ctx.State.currentUser = { type: 'servant', data: { adminRole: 'monitor' } };
  assert.equal(rc.reportsCanViewReport('attendance', 'students'), true);
});

test('one permission function: mayRead/mayExport/audited from the same matrix', () => {
  const ctx = makeContext({ reportAccess: { students_data: ['leadership'], servants_data: ['supervisors'] } });
  const rc = ctx.__RC;

  /* الأب الكاهن: نوع حسابه admin، لكن المصفوفة تحكمه كغيره */
  ctx.State.currentUser = { type: 'admin', data: { role: 'priest' } };
  assert.deepEqual([...rc.reportsRoleKeys()], ['priest']);
  let perm = rc.reportsPermissionFor({ key: 'students_data' }, 'students');
  assert.equal(perm.mayRead, true, 'القيادة تضم الأب الكاهن');
  assert.equal(perm.mayExport, true);
  assert.equal(perm.source, 'matrix');
  assert.equal(perm.audited, false);

  /* تقرير محصور على المشرفين لا يصل الأب الكاهن مهما كان نوع حسابه */
  perm = rc.reportsPermissionFor({ key: 'servants_data' }, 'servants');
  assert.equal(perm.mayRead, false);
  assert.equal(perm.mayExport, false);

  /* تقرير بلا تحديد يتبع قسمه: الأب الكاهن يرى الأقسام الإدارية */
  perm = rc.reportsPermissionFor({ key: 'overview' }, 'admin');
  assert.equal(perm.mayRead, true);
  assert.equal(perm.source, 'section');

  /* الخادم العادي: نفس الدالة، قسم غير متاح */
  ctx.State.currentUser = { type: 'servant', data: { adminRole: 'monitor' } };
  assert.equal(rc.reportsPermissionFor({ key: 'overview' }, 'admin').mayRead, false);
});

test('a student reads but never exports or prints', () => {
  const ctx = makeContext();
  const rc = ctx.__RC;
  ctx.State.currentUser = { type: 'student', data: {} };
  const perm = rc.reportsPermissionFor({ key: 'students_data' }, 'students');
  assert.equal(perm.mayRead, true, 'الدارس يرى قسمه');
  assert.equal(perm.mayExport, false, 'ولا يصدّر منه شيئًا');

  const toasts = [];
  ctx.showToast = (message, kind) => { toasts.push({ message, kind }); };
  rc.ReportsCenter.section = 'students';
  rc.ReportsCenter.last = { def: { key: 'students_data', label: 'بيانات الدارسين' }, section: 'students', columns: [{ key: 'name', label: 'الاسم' }], rows: [{ name: 'أ' }], displayRows: [{ name: 'أ' }], summary: [], allColumns: [] };
  rc.reportsExportCSV();
  rc.reportsPrint();
  assert.equal(toasts.length, 2);
  assert.equal(rc.reportsExportAllowed(), false);
});

test('audited comes from the report definition, not from the account type', () => {
  const ctx = makeContext();
  const rc = ctx.__RC;
  ctx.State.currentUser = { type: 'admin', data: { role: 'priest' } };
  const sensitive = rc.reportsPermissionFor({ key: 'term_result', sensitive: true }, 'students');
  assert.equal(sensitive.audited, true);
  assert.equal(rc.reportsPermissionFor({ key: 'students_data' }, 'students').audited, false);
});

test('export, CSV and print all consult the permission function and block with a toast', () => {
  const ctx = makeContext({ reportAccess: { servants_data: ['supervisors'] } });
  const toasts = [];
  ctx.showToast = (message, kind) => { toasts.push({ message, kind }); };
  ctx.XLSX = { utils: { aoa_to_sheet: () => ({}), book_new: () => ({}), book_append_sheet: () => {}, writeFile: () => { throw new Error('must not write'); } } };
  ctx.Blob = class { constructor() {} };
  ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
  ctx.document = { createElement: () => ({ click: () => { throw new Error('must not download'); } }) };
  const rc = ctx.__RC;
  ctx.State.currentUser = { type: 'admin', data: { role: 'priest' } };

  const def = { key: 'servants_data', label: 'بيانات الخدام', sensitive: true };
  rc.ReportsCenter.section = 'servants';
  rc.ReportsCenter.last = { def, section: 'servants', columns: [{ key: 'name', label: 'الاسم' }], rows: [{ name: 'أ' }], displayRows: [{ name: 'أ' }], summary: [], allColumns: [] };

  assert.equal(rc.reportsExportAllowed(), false);
  rc.reportsExportExcel();
  rc.reportsExportCSV();
  rc.reportsPrint();
  assert.equal(toasts.length, 3);
  assert.ok(toasts.every(t => t.kind === 'error' && t.message.includes('غير مصرح')));

  /* نفس التقرير لمن يملكه: الحارس يمرّ */
  ctx.State.currentUser = { type: 'servant', data: { adminRole: 'class_supervisor' } };
  assert.equal(rc.reportsExportAllowed(), true);
});

test('guards no longer branch on the account type', () => {
  const source = fs.readFileSync(path.join(workspace, 'public/js/ui/reports-center.js'), 'utf8');
  assert.equal(source.includes("State.currentUser?.type === 'student'"), false, 'لا فحص نوع الحساب في الحراس');
  const exportCalls = source.match(/if \(!reportsExportAllowed\(\)\)/g) || [];
  assert.equal(exportCalls.length, 3, 'Excel وCSV والطباعة ينادون نفس الحارس');
});

test('a report outside the reader privileges renders a clear denial, never its rows', () => {
  const ctx = makeContext({ reportAccess: { term_result: ['supervisors'] } });
  const rc = ctx.__RC;
  ctx.State.currentUser = { type: 'admin', data: { role: 'priest' } };
  const def = { key: 'term_result', label: 'النتيجة المجمعة للترم', icon: '📊', build: () => { throw new Error('must not build'); } };

  const html = rc.renderReportWorkbench(def, { defer: false });
  assert.ok(html.includes('غير مصرح بعرض هذا التقرير'));
  assert.equal(html.includes('<table'), false);
  assert.equal(rc.ReportsCenter.last, null);

  /* ونفس الحكم حين يأتي الطلب من مسار التأجيل (الفتح العادي) */
  const deferred = rc.renderReportWorkbench(def, { defer: true });
  assert.ok(deferred.includes('غير مصرح بعرض هذا التقرير'));
});

test('sensitive exports are audited and non-sensitive reports are not', () => {
  const ctx = makeContext();
  const logs = [];
  ctx.DB.addLog = entry => { logs.push(entry); return Promise.resolve(); };
  const rc = ctx.__RC;
  rc.ReportsCenter.filters.term_result = { termId: 't' };

  rc.reportsAuditExport('Excel', { key: 'term_result', label: 'النتيجة المجمعة', sensitive: true }, 12);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].auditType, 'sensitive_export');
  assert.ok(logs[0].details.includes('Excel'));

  rc.reportsAuditExport('CSV', { key: 'overview', label: 'عام' }, 3);
  assert.equal(logs.length, 1);
});

test('sensitive exports audit report lists only sensitive export logs', () => {
  const ctx = makeContext();
  ctx.AppData.logs.push(
    { action: 'تدقيق تصدير تقرير حساس', auditType: 'sensitive_export', target: 'النتيجة المجمعة', details: 'Excel • 5 صف', timestamp: { seconds: 20 } },
    { action: 'تعديل بيانات', auditType: 'other', target: 'دارس', details: 'اعتيادي', timestamp: { seconds: 30 } }
  );
  const rc = ctx.__RC;
  const built = rc.buildSensitiveExports();
  assert.equal(built.rows.length, 1);
  assert.equal(built.rows[0].report, 'النتيجة المجمعة');
});

test('students data report renders and exports all 17 columns in exact order', () => {
  const ctx = makeContext({ currentTerm: 'الترم الأول' });
  ctx.AppData.students.push({
    id: 'ST101',
    isNew: 'جديد',
    name: 'أبانوب مسعود ميلاد',
    gender: 'ذكر',
    nationalId: '29901011234567',
    birthdate: '1999-01-01',
    phone1: '01038224781',
    phone2: '01220001111',
    email: 'abanoub@example.com',
    school: 'كلية الهندسة',
    priest: 'أبونا برثولماوس',
    studyBook: 'الكتاب الأول',
    batchYear: '2026',
    address: 'فيصل - الجيزة',
    deaconRank: 'أبصالطس'
  });
  let capturedAoa = null;
  let capturedBookName = null;
  ctx.XLSX = {
    utils: {
      aoa_to_sheet: aoa => { capturedAoa = aoa; return { aoa }; },
      book_new: () => ({}),
      book_append_sheet: (_wb, _ws, name) => { capturedBookName = name; }
    },
    writeFile: () => {}
  };
  const rc = ctx.__RC;
  const def = rc.REPORTS_CATALOG.students.find(d => d.key === 'students_data');
  assert.equal(def.label, 'تقرير بيانات الدارسين');

  const html = rc.renderReportWorkbench(def);
  const expectedHeaders = [
    'م', 'كود الدارس', 'نظام التسجيل', 'اسم الدارس بالكامل', 'النوع',
    'الرقم القومي', 'تاريخ الميلاد', 'رقم الهاتف', 'رقم الهاتف اضافي',
    'البريد الإلكتروني', 'المدرسة / الوظيفة', 'أب الاعتراف', 'الترم',
    /* العمود يحمل دفعة الدراسة، فالاسم يقول «الدفعة» مثل عمود جدول الدارسين */
    'الدفعة', 'الكتاب', 'العنوان', 'رتبة الشماسية'
  ];
  assert.deepEqual([...rc.ReportsCenter.last.columns.map(c => c.label)], expectedHeaders);
  assert.equal((html.match(/<th>#<\/th>/g) || []).length, 0);
  assert.equal((html.match(/<th>م<\/th>/g) || []).length, 1);

  /* الهوية تجيب من دوال الطباعة نفسها؛ في الاختبار نزرعها صريحة */
  ctx.printIdentityNames = () => ({ serviceName: 'نظام خدمة إعداد الخدام', churchName: 'كنيسة السيدة العذراء ومار يوحنا الحبيب — فيصل' });
  ctx.printStampInfo = () => ({ name: 'سامي عادل', label: 'القس', when: '28 ديسمبر 2026، 8:20 م' });
  rc.reportsExportExcel();
  assert.equal(capturedBookName, 'تقرير');
  /* هوية الورقة فوق الجدول: الخدمة، الكنيسة، اسم التقرير، ثم سطر الطبع، ثم سطر فاضي */
  assert.deepEqual([...capturedAoa[0]], ['نظام خدمة إعداد الخدام']);
  assert.deepEqual([...capturedAoa[1]], ['كنيسة السيدة العذراء ومار يوحنا الحبيب — فيصل']);
  assert.deepEqual([...capturedAoa[2]], [def.label]);
  assert.ok(String(capturedAoa[3][0]).startsWith('طُبع: '));
  assert.equal(String(capturedAoa[3][1]), 'بواسطة: سامي عادل — القس');
  assert.deepEqual([...capturedAoa[4]], []);
  assert.deepEqual([...capturedAoa[5]], expectedHeaders);
  assert.deepEqual([...capturedAoa[6]], [
    1, 'ST101', 'نظام جديد', 'أبانوب مسعود ميلاد', 'ذكر',
    '29901011234567', '1999-01-01', '01038224781', '01220001111',
    'abanoub@example.com', 'كلية الهندسة', 'أبونا برثولماوس', 'الترم الأول',
    '2026', 'الكتاب الأول', 'فيصل - الجيزة', 'أبصالطس'
  ]);
});

test('term spiritual note report uses full term period denominator instead of submitted months only', () => {
  const ctx = makeContext();
  ctx.TermPerformance.period = () => ({ id: 't', startDate: '2026-09-01', endDate: '2026-12-31' });
  ctx.TermPerformance.spiritualMonths = () => ['2026-09', '2026-10', '2026-11', '2026-12'];
  ctx.AppData.students.push({ id: 'S1', name: 'دارس 1' }, { id: 'S2', name: 'دارس 2' });
  for (let d = 1; d <= 21; d++) {
    ctx.AppData.visitationNotes.push({
      type: 'spiritualDaily', studentId: 'S1', termId: 't',
      noteDate: `2026-11-${String(d).padStart(2, '0')}`,
      items: { gospel: true, morningPrayer: true, eveningPrayer: true }
    });
  }
  const rc = ctx.__RC;
  const built = rc.buildTermNote({ termId: 't', book: 'all', batch: 'all' });
  const s1 = built.rows.find(r => r.id === 'S1');
  const s2 = built.rows.find(r => r.id === 'S2');
  assert.equal(s1.months, 4);
  assert.equal(s1.required, 112); // ٤ شهور × ٢٨ يومًا
  assert.equal(s1.delivered, 21);
  assert.equal(s1.percent, '18.8%'); // ٢١ ÷ ١١٢
  assert.equal(s2.delivered, 0);
  assert.equal(s2.percent, '0%');
});

test('a section click redraws the whole centre, so the table and the tabs move with the body', () => {
  const ctx = makeContext();
  ctx.UI = {
    button: ({ label, onClick }) => `<button type="button" onclick="${onClick}">${label}</button>`,
    chip: ({ label }) => `<span class="chip">${label}</span>`,
    cardHead: ({ title, note, actions }) => `<div class="ch"><h2>${title}</h2><p>${note}</p>${actions || ''}</div>`,
    dataTable: ({ rows }) => `<table>${rows.map(r => `<tr>${r.cells.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`
  };
  ctx.ArCount = { label: (n, unit) => `${n} ${unit}` };
  ctx.renderNestedTabs = (items, active, fn, cls) => `<div class="${cls}">${items.map(i => `<button type="button" onclick="${fn(i.key)}">${i.label}</button>`).join('')}</div>`;
  const rc = ctx.__RC;

  const html = rc.renderReportsCenter();
  assert.ok(html.trim().startsWith('<div class="reports-center" id="reportsCenterRoot">'), 'حاوية ثابتة تحيط بالشاشة كلها');
  assert.ok(html.trim().endsWith('</div>'), 'ومغلقة');
  const sectionsAt = html.indexOf('أقسام التقارير');
  const bodyAt = html.indexOf('id="reportsCenterBody"');
  assert.ok(sectionsAt > 0 && bodyAt > sectionsAt, 'جدول الأقسام والتبويبات والجسم كلها داخل الحاوية نفسها');

  let replaced = null;
  ctx.document = { getElementById: id => (id === 'reportsCenterRoot' ? { set outerHTML(v) { replaced = v; } } : null) };
  rc.reportsSetSection('servants');
  assert.equal(rc.ReportsCenter.section, 'servants');
  assert.ok(replaced, 'النقر يعيد رسم الشاشة');
  assert.ok(replaced.includes('id="reportsCenterRoot"'), 'ويستبدل الحاوية الثابتة لا جسم التقرير وحده');
  assert.ok(replaced.includes('تقارير الخدام'), 'والقسم الجديد ظاهر في جدول الأقسام');
});
