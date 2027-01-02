/* سجل الإعدادات: تعريف واحد لكل قيمة، وهو الطريق الوحيد للوصول إليها.
   key · type · default · scope · owner · editableBy · impact · approvalRequired · version · kind
   scope: global أو term. owner: الوحدة الوحيدة التي تكتب المفتاح.
   kind: policy (تحكم نتيجة) أو config (إعداد) أو computed (مشتقة) أو structure (هيكل). */
/* حدود البيانات (INV-07): الترم المكرر لا يدخل التقويم، والدفعة المشتقة تُحسب
   من التقويم ولا تُحفظ كسجل. نفس القاعدة عند القراءة (تنظيف) وعند الكتابة (رفض). */
const _termRowText = value => String(value ?? '').replace(/\s+/g, ' ').trim();
function _termRowIdentity(row) {
  const year = _termRowText(row && row.academicYear);
  const book = _termRowText(row && row.studyBook);
  const label = _termRowText(row && row.termLabel);
  return (year || book || label) ? `${year}|${book}|${label}` : '';
}
function validateTermCatalog(value) {
  if (!Array.isArray(value)) return { ok: false, message: 'termCatalog يجب أن يكون قائمة' };
  const ids = new Set();
  const identities = new Set();
  for (const row of value) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return { ok: false, message: 'دليل الترمات يحوي سطرًا غير صالح.' };
    const id = _termRowText(row.id);
    if (id && ids.has(id)) return { ok: false, message: `الترم مكرر في التقويم: ${row.termLabel || id} (${id})` };
    if (id) ids.add(id);
    const identity = _termRowIdentity(row);
    if (identity && identities.has(identity)) {
      return { ok: false, message: `هذا الكتاب وهذا الترم مسجّلان بالفعل في التقويم: ${_termRowText(row.termLabel)} — ${_termRowText(row.studyBook)}` };
    }
    if (identity) identities.add(identity);
  }
  return { ok: true };
}
function validateAcademicStructure(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, message: 'academicStructure يجب أن يكون كائناً' };
  if (!Array.isArray(value.batches)) return { ok: true };
  for (const batch of value.batches) {
    if (!batch || typeof batch !== 'object' || Array.isArray(batch)) return { ok: false, message: 'الدفعات في الهيكل الأكاديمي تحوي سطرًا غير صالح.' };
    if (batch.derived === true) return { ok: false, message: 'الدفعة المشتقة تُحسب من التقويم ولا تُحفظ كسجل (INV-07).' };
  }
  return { ok: true };
}
/* تنظيف بيانات قديمة عند القراءة: يُسقط الترم المكرر والدفعة المشتقة المحفوظة،
   ويُبقي أول سطر صالح. لا يكتب شيئًا على الخادم. */
function sanitizeSettings(settings) {
  const source = settings || {};
  const out = { ...source };
  const removed = { terms: 0, batches: 0 };
  if (Array.isArray(source.termCatalog)) {
    /* عند التكرار يبقى الأسبق تاريخًا (D-17: التاريخ هو المرجع) */
    const startOf = row => _termRowText(row && row.startDate) || '9999-12-31';
    const chosen = [];
    const byId = new Map();
    const byIdentity = new Map();
    source.termCatalog.forEach(row => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) { removed.terms += 1; return; }
      const id = _termRowText(row.id);
      const identity = _termRowIdentity(row);
      const slot = (id && byId.has(id)) ? byId.get(id)
        : (identity && byIdentity.has(identity)) ? byIdentity.get(identity) : -1;
      if (slot === -1) {
        const at = chosen.length;
        chosen.push(row);
        if (id) byId.set(id, at);
        if (identity) byIdentity.set(identity, at);
        return;
      }
      removed.terms += 1;
      const previous = chosen[slot];
      if (startOf(row) < startOf(previous)) {
        chosen[slot] = row;
        const oldId = _termRowText(previous.id);
        const oldIdentity = _termRowIdentity(previous);
        if (oldId && oldId !== id) byId.delete(oldId);
        if (oldIdentity && oldIdentity !== identity) byIdentity.delete(oldIdentity);
        if (id) byId.set(id, slot);
        if (identity) byIdentity.set(identity, slot);
      }
    });
    out.termCatalog = chosen;
  }
  const structure = source.academicStructure;
  if (structure && typeof structure === 'object' && Array.isArray(structure.batches)) {
    const batches = structure.batches.filter(batch => {
      if (batch && typeof batch === 'object' && !Array.isArray(batch) && batch.derived !== true) return true;
      removed.batches += 1;
      return false;
    });
    if (removed.batches) out.academicStructure = { ...structure, batches };
  }
  return { settings: out, removed };
}

const SETTINGS_REGISTRY = [
  { key: 'settingsVersion', label: 'إصدار الإعدادات', type: 'string', default: '1.0', scope: 'global', owner: 'settings-store', editableBy: ['system'], impact: ['سجل التدقيق'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'settingsUpdatedAt', label: 'تاريخ آخر تحديث', type: 'string', default: '', scope: 'global', owner: 'settings-store', editableBy: ['system'], impact: ['مركز الإعدادات'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'centerName', label: 'اسم المركز / الخدمة', type: 'string', default: 'نظام خدمة إعداد الخدام', scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['الترويسة', 'التقارير المطبوعة'], affects: [], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'slogan', label: 'شعار الخدمة', type: 'string', default: '', scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['الترويسة', 'التقارير المطبوعة'], affects: [], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'termStart', label: 'بداية الترم (عام)', type: 'date', default: '', scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['تقويم الترم'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'termEnd', label: 'نهاية الترم (عام)', type: 'date', default: '', scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['تقويم الترم'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'totalWeeks', label: 'إجمالي الأسابيع', type: 'number', default: 15, scope: 'term', owner: 'services/term-settings.service.js:saveDraft', editableBy: ['priest', 'service_manager'], impact: ['الحضور', 'أعمال السنة', 'تقويم الترم'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy', min: 1, max: 60 },
  { key: 'currentWeek', label: 'الأسبوع الحالي', type: 'number', default: 1, scope: 'global', owner: 'workflows.js:changeWeek', editableBy: ['priest', 'service_manager'], impact: ['الحضور', 'النوتة الروحية', 'لوحة التحكم'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: false, version: '1.0', kind: 'config', min: 1, max: 60 },
  { key: 'totalLectures', label: 'إجمالي المحاضرات', type: 'number', default: 0, scope: 'term', owner: 'services/term-settings.service.js:saveDraft', editableBy: ['priest', 'service_manager'], impact: ['حساب نسبة الحضور'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy', min: 0, max: 600 },
  { key: 'totalEvaluations', label: 'إجمالي التقييمات', type: 'number', default: 10, scope: 'term', owner: 'admin.js:saveCourseworkWeights', editableBy: ['priest', 'service_manager'], impact: ['أعمال السنة', 'ملف الأداء الشامل'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy', min: 0, max: 200 },
  { key: 'activeTermId', label: 'الترم النشط', type: 'string', default: '', scope: 'global', owner: 'services/settings-draft.service.js:approve', editableBy: ['priest', 'service_manager'], impact: ['كافة الشاشات التشغيلية', 'التقارير'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'termCatalog', label: 'دليل الترمات', type: 'array', default: [], scope: 'global', owner: 'services/settings-draft.service.js:approve', editableBy: ['priest', 'service_manager'], impact: ['الترم والجدول', 'أرشيف النتائج'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'structure', validation: validateTermCatalog },
  /* محاضرات الأسبوع: إعداد لكل ترم، وافتراضيه درسان. الأسابيع المستثناة تواريخ
     أيام خدمة لا تُحتسب، فتُخصم من الأسابيع ومن الأسبوع الحالي. */
  { key: 'lecturesPerWeek', label: 'المحاضرات في الأسبوع', type: 'number', default: 2, scope: 'term', owner: 'services/term-settings.service.js:normalizeValues', editableBy: ['priest', 'service_manager'], impact: ['إجمالي المحاضرات', 'نسبة الحضور'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy', min: 1, max: 7 },
  { key: 'curriculum', label: 'منهج الترم', type: 'array', default: [], scope: 'term', owner: 'services/term-settings.service.js:curriculumOf', editableBy: ['priest', 'service_manager'], impact: ['الامتحانات', 'النتائج', 'مناهج الترمات'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'excludedWeeks', label: 'أسابيع مستثناة', type: 'array', default: [], scope: 'term', owner: 'services/term-settings.service.js:normalizeValues', editableBy: ['priest', 'service_manager'], impact: ['عدد الأسابيع', 'الأسبوع الحالي'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'subjects', label: 'المواد الدراسية', type: 'array', default: [], scope: 'term', owner: 'settings-curriculum-unit.js:save', editableBy: ['priest', 'service_manager'], impact: ['المناهج', 'الامتحانات', 'الدرجات'], affects: ['students', 'servants'], approvalRequired: true, version: '1.0', kind: 'structure' },
  { key: 'lookups', label: 'القوائم المرجعية', type: 'object', default: {}, scope: 'global', owner: 'settings-lists-unit.js:saveLookupList', editableBy: ['priest', 'service_manager'], impact: ['النماذج المنسدلة', 'تسجيل الدارسين'], affects: ['servants'], approvalRequired: true, version: '1.0', kind: 'structure' },
  { key: 'successPolicy', label: 'سياسة النجاح والأهلية', type: 'object', default: {}, scope: 'term', owner: 'admin.js:saveSystemPolicies', editableBy: ['priest'], impact: ['دخول الامتحان', 'النتيجة النهائية', 'التقارير'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'spiritualPolicy', label: 'سياسة النوتة الروحية', type: 'object', default: {}, scope: 'term', owner: 'admin.js:saveSystemPolicies', editableBy: ['priest'], impact: ['النوتة الروحية', 'ملف الأداء الشامل'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'delayPolicy', label: 'سياسة التأخير', type: 'object', default: {}, scope: 'term', owner: 'admin.js:saveSystemPolicies', editableBy: ['priest'], impact: ['احتساب الغياب', 'الحضور'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'gradingWeights', label: 'أوزان الدرجات', type: 'object', default: {}, scope: 'term', owner: 'admin.js:saveCourseworkWeights', editableBy: ['priest'], impact: ['المجموع النهائي', 'الترتيب', 'التقارير'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'courseworkTypes', label: 'أنواع أعمال السنة', type: 'array', default: [], scope: 'term', owner: 'admin.js:saveCourseworkWeights', editableBy: ['priest', 'service_manager'], impact: ['رصد أعمال السنة'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'courseworkBonus', label: 'بنود البونص', type: 'array', default: [], scope: 'term', owner: 'admin.js:saveCourseworkWeights', editableBy: ['priest', 'service_manager'], impact: ['أعمال السنة'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'courseworkPsalmsSchedule', label: 'جدول تسميع المزامير', type: 'array', default: [], scope: 'term', owner: 'admin.js:saveCourseworkWeights', editableBy: ['priest', 'service_manager'], impact: ['أعمال السنة', 'متابعة الدارس'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'courseworkLessonPolicy', label: 'سياسة تحضير الدروس', type: 'object', default: {}, scope: 'global', owner: 'admin.js:saveCourseworkLessonPolicy', editableBy: ['priest', 'service_manager'], impact: ['أعمال السنة', 'التحضير'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: false, version: '1.0', kind: 'policy' },
  { key: 'attendancePoliciesByTerm', label: 'سياسات الحضور لكل ترم', type: 'object', default: {}, scope: 'term', owner: 'admin.js:saveAttendancePolicy', editableBy: ['priest', 'service_manager'], impact: ['تسجيل الحضور', 'نسبة الحضور', 'دخول الامتحان'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'attendancePolicyHistoryByTerm', label: 'سجل إصدارات سياسة الحضور', type: 'object', default: {}, scope: 'global', owner: 'admin.js:saveAttendancePolicy', editableBy: ['system'], impact: ['التدقيق والمراجعة'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'attendancePolicy', label: 'سياسة الحضور (إرث سابق)', type: 'object', default: {}, scope: 'global', owner: 'admin.js:saveAttendancePolicy', editableBy: ['system'], impact: ['الترمات السابقة فقط'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'termSnapshots', label: 'لقطات الترمات المجمدة', type: 'object', default: {}, scope: 'global', owner: 'settings-store', editableBy: ['system'], impact: ['نتائج الترمات السابقة'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'termSnapshotHistory', label: 'سجل لقطات الترمات', type: 'object', default: {}, scope: 'global', owner: 'settings-store', editableBy: ['system'], impact: ['التدقيق والمراجعة'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'termClosures', label: 'سجل إغلاق الترمات', type: 'object', default: {}, scope: 'global', owner: 'settings-store', editableBy: ['system'], impact: ['إغلاق الترمات', 'التدقيق والمراجعة'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'reportTemplates', label: 'قوالب التقارير', type: 'array', default: [], scope: 'global', owner: 'reports-center.js:reportsConfirmSaveTemplate', editableBy: ['priest', 'service_manager'], impact: ['مركز التقارير'], affects: ['servants'], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'runtimeControls', label: 'ضوابط التشغيل والصيانة', type: 'object', default: {}, scope: 'global', owner: 'developer-panel.js', editableBy: ['developer'], impact: ['تشغيل النظام العام', 'وضع الصيانة'], affects: ['servants'], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'serviceInfo', label: 'بيانات الخدمة والكنيسة', type: 'object', default: {}, scope: 'global', owner: 'settings-service-unit.js:saveServiceInfo', editableBy: ['priest', 'service_manager'], impact: ['الترويسة', 'التقارير المطبوعة', 'يوم الخدمة'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'config' },
  { key: 'academicStructure', label: 'الهيكل الأكاديمي', type: 'object', default: {}, scope: 'global', owner: 'settings-service-unit.js:saveStructure', editableBy: ['priest', 'service_manager'], impact: ['الدفعات والمجموعات', 'الدارسون'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'structure', validation: validateAcademicStructure },
  /* مفتاحان قديمان ما زالا مكتوبين في الإعدادات المحفوظة: يُعرَّفان صراحةً بدل أن
     تمرّا مجهولين على بوابة الكتابة. */
  /* إعدادات كانت تُكتب وتُقرأ بلا تعريف: تُسجَّل الآن، فالبوابة تعرف نوعها ومن يعدّلها. */
  /* بيانات من حفظ الإعدادات: يكتبها المخزن نفسه مع كل حفظ (system). */
  { key: 'settingsMeta', label: 'بيانات آخر حفظ للإعدادات', type: 'object', default: {}, scope: 'global', owner: 'settings-store', editableBy: ['system'], impact: ['سجل التدقيق'], affects: [], approvalRequired: false, version: '1.0', kind: 'computed' },
  { key: 'reportAccess', label: 'صلاحيات عرض التقارير وطبعها', type: 'object', default: {}, scope: 'global', owner: 'ui/admin-dashboard.js:saveReportAccess', editableBy: ['priest', 'service_manager'], impact: ['مركز التقارير', 'الطباعة'], affects: ['servants'], approvalRequired: true, version: '1.0', kind: 'policy' },
  { key: 'courseworkPsalmsStartTermMonth', label: 'شهر بداية تسميع المزامير', type: 'number', default: 1, scope: 'term', owner: 'admin.js:saveCourseworkWeights', editableBy: ['priest', 'service_manager'], impact: ['بونص تسميع المزامير'], affects: ['students', 'servants'], studentSignal: true, approvalRequired: true, version: '1.0', kind: 'policy', min: 1, max: 12 },
  { key: 'academicYear', label: 'العام الدراسي', type: 'string', default: '', scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['الترويسة', 'تقويم الترم'], affects: [], approvalRequired: false, version: '1.0', kind: 'legacy' },
  { key: 'currentTerm', label: 'اسم الترم الحالي', type: 'string', default: '', scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['الترويسة'], affects: [], approvalRequired: false, version: '1.0', kind: 'legacy' },
  { key: 'studentStatuses', label: 'حالات قيد الدارسين', type: 'array', default: [], scope: 'global', owner: 'admin.js:saveGeneralSettings', editableBy: ['priest', 'service_manager'], impact: ['بيانات الدارسين', 'القوائم'], affects: ['students', 'servants'], approvalRequired: false, version: '1.0', kind: 'structure' }
];

const SettingsRegistry = (() => {
  const byKey = new Map(SETTINGS_REGISTRY.map(entry => [entry.key, entry]));

  function get(key) { return byKey.get(String(key)) || null; }
  function keys() { return SETTINGS_REGISTRY.map(entry => entry.key); }
  function entries() { return SETTINGS_REGISTRY.slice(); }
  function defaults() {
    return SETTINGS_REGISTRY.reduce((out, entry) => {
      out[entry.key] = (typeof structuredClone === 'function') ? structuredClone(entry.default) : JSON.parse(JSON.stringify(entry.default));
      return out;
    }, {});
  }
  function termScopedKeys() { return SETTINGS_REGISTRY.filter(entry => entry.scope === 'term').map(entry => entry.key); }

  /* «مين بيتأثر»: الدارسين أو الخدام أو الاتنين أو محدش — عليها تقوم إشعارات الاعتماد */
  function affectsOf(key) {
    const entry = get(key);
    return Array.isArray(entry && entry.affects) ? entry.affects.slice() : [];
  }

  /* إشعار الدارسين لا يطلع لكل تغيير: فقط ما يغيّر نتيجة أو حضورًا أو أهلية */
  function studentSignalFor(key) {
    const entry = get(key);
    return Boolean(entry && entry.studentSignal === true);
  }

  const PROTECTED_POLICY_KEYS = ['successPolicy', 'spiritualPolicy', 'delayPolicy', 'gradingWeights'];
  const TECHNICAL_KEYS = ['runtimeControls', 'settingsVersion', 'settingsUpdatedAt', 'systemMeta',
    'systemDiagnostics', 'diagnostics', 'backupStatus', 'lastBackup', 'lastBackupAt', 'backupMeta'];
  const isProtectedPolicy = key => PROTECTED_POLICY_KEYS.includes(String(key || ''));
  const isTechnicalKey = key => TECHNICAL_KEYS.includes(String(key || ''));
  function roleOf(user) {
    return String(user?.data?.role || user?.role || '').toLowerCase();
  }
  function dataOf(user) { return (user && user.data) || user || {}; }
  function isDev(user) {
    if (!user) return false;
    try {
      if (typeof Helpers !== 'undefined' && typeof Helpers.isDeveloper === 'function' && Helpers.isDeveloper(user)) return true;
    } catch (_) {}
    const role = roleOf(user);
    return role === 'dev' || role === 'developer';
  }
  function isPriest(user) {
    if (!user || isDev(user)) return false;
    const role = roleOf(user);
    if (role === 'priest') return true;
    return typeof Helpers !== 'undefined' && typeof Helpers.isFatherPriest === 'function' && Helpers.isFatherPriest(dataOf(user));
  }
  function isManager(user) {
    if (!user || isDev(user) || isPriest(user)) return false;
    return roleOf(user) === 'service_manager';
  }
  function assistantDelegated(user) {
    if (roleOf(user) !== 'assistant_service_manager') return false;
    const data = dataOf(user);
    const assignments = Array.isArray(data.authorizationAssignments) ? data.authorizationAssignments
      : (Array.isArray(data.assignments) ? data.assignments : []);
    return assignments.some(a => a && a.active !== false
      && a.dutyKey === 'assistant_service_manager'
      && a.grants?.system?.manageSettings === true);
  }
  function isAssistant(user) { return !isDev(user) && roleOf(user) === 'assistant_service_manager'; }

  /* D2: الكتابة المباشرة على الإعدادات:
     - المطوّر: تقني فقط ضمن قائمة سماح
     - الكاهن: وفق السجل
     - أمين الخدمة: وفق السجل، ولا يكتب السياسات المحمية مباشرة
     - الأمين المساعد: بالتفويض فقط (مسودة لا كتابة مباشرة)
     - أدمن المنصة القديم: ممنوع */
  function canEdit(key, user) {
    const entry = get(key);
    if (!entry) return false;
    const allowed = Array.isArray(entry.editableBy) ? entry.editableBy : [];
    if (allowed.includes('system')) return false;
    if (!user) return false;
    if (isDev(user)) return isTechnicalKey(key) && allowed.includes('developer');
    if (isPriest(user)) return allowed.includes('priest');
    if (isManager(user)) return allowed.includes('service_manager') && !isProtectedPolicy(key);
    if (isAssistant(user)) return false;
    return false;
  }

  /* مسار المسودة/طلب الاعتماد: أمين الخدمة والأمين المساعد المفوض والكاهن */
  function canProposeKey(key, user) {
    const entry = get(key);
    if (!entry) return false;
    const allowed = Array.isArray(entry.editableBy) ? entry.editableBy : [];
    if (allowed.includes('system')) return false;
    if (!user || isDev(user)) return false;
    const role = roleOf(user);
    if (role === 'admin' || role === 'platform_admin' || role === 'platformadmin') return false;
    if (isTechnicalKey(key)) return false;
    if (isPriest(user)) return allowed.includes('priest') || isProtectedPolicy(key) || allowed.includes('service_manager');
    if (isManager(user)) return allowed.includes('service_manager') || isProtectedPolicy(key);
    if (isAssistant(user)) return assistantDelegated(user) && (allowed.includes('service_manager') || isProtectedPolicy(key));
    return false;
  }

  function previewImpact(patch, currentSettings) {
    const base = currentSettings || {};
    const changes = [];
    const affected = new Set();
    let requiresApproval = false;
    Object.keys(patch || {}).forEach(key => {
      const entry = get(key);
      if (!entry) return;
      if (JSON.stringify(base[key]) === JSON.stringify(patch[key])) return;
      const impacts = Array.isArray(entry.impact) ? entry.impact : [];
      impacts.forEach(item => affected.add(item));
      if (entry.approvalRequired) requiresApproval = true;
      changes.push({
        key,
        label: entry.label || key,
        scope: entry.scope,
        impact: impacts,
        approvalRequired: Boolean(entry.approvalRequired),
        editableBy: entry.editableBy || []
      });
    });
    return { changes, affectedAreas: [...affected], requiresApproval };
  }

  function validate(key, value) {
    const entry = get(key);
    if (!entry) return { ok: false, message: `مفتاح إعدادات غير معرّف في السجل: ${key}` };
    const type = entry.type;
    if (type === 'number') {
      if (!Number.isFinite(Number(value))) return { ok: false, message: `${entry.key} يجب أن يكون رقماً` };
      const num = Number(value);
      if (entry.min !== undefined && num < entry.min) return { ok: false, message: `${entry.key} أقل من الحد (${entry.min})` };
      if (entry.max !== undefined && num > entry.max) return { ok: false, message: `${entry.key} أكبر من الحد (${entry.max})` };
    } else if (type === 'array') {
      if (!Array.isArray(value)) return { ok: false, message: `${entry.key} يجب أن يكون قائمة` };
    } else if (type === 'object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, message: `${entry.key} يجب أن يكون كائناً` };
    } else if (type === 'string') {
      if (typeof value !== 'string') return { ok: false, message: `${entry.key} يجب أن يكون نصاً` };
    } else if (type === 'date') {
      if (value !== '' && Number.isNaN(Date.parse(String(value)))) return { ok: false, message: `${entry.key} تاريخ غير صالح` };
    }
    if (typeof entry.validation === 'function') return entry.validation(value);
    return { ok: true };
  }

  /* تطبيع: يملأ الافتراضي من السجل، ولا يُسقط أي مفتاح غير معرّف (يحفظه كما هو) */
  function normalize(settings) {
    const base = defaults();
    const out = { ...(settings || {}) };
    SETTINGS_REGISTRY.forEach(entry => {
      const has = Object.prototype.hasOwnProperty.call(out, entry.key) && out[entry.key] !== undefined && out[entry.key] !== null;
      if (!has) { out[entry.key] = base[entry.key]; return; }
      if (entry.type === 'number') out[entry.key] = Number(out[entry.key]);
      if (entry.type === 'array' && !Array.isArray(out[entry.key])) out[entry.key] = [];
      if (entry.type === 'object' && (!out[entry.key] || typeof out[entry.key] !== 'object' || Array.isArray(out[entry.key]))) out[entry.key] = {};
    });
    return out;
  }

  return { get, keys, entries, defaults, normalize, validate, validateTermCatalog, validateAcademicStructure, sanitize: sanitizeSettings, canEdit, canProposeKey, isProtectedPolicy, isTechnicalKey, PROTECTED_POLICY_KEYS, TECHNICAL_KEYS, affectsOf, studentSignalFor, previewImpact, termScopedKeys, all: SETTINGS_REGISTRY };
})();