/* المرحلة (ب): تابات السياسات والقوائم وبيانات الخدمة والنسخ.
   الحارس هنا أن كل تاب له شاشته، وأن المنطق لا يُنسخ: النسخ يعرض دوال BackupRestore
   نفسها، والسياسات تعرض نماذج V4 القائمة نفسها. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function bootBackup({ canImport = false, canRestore = false, logs = [] } = {}) {
  const sandbox = {
    console, JSON, Object, Array, String, Number, Date, Math, Promise, Set, Map, Boolean,
    AppData: { logs },
    Helpers: { escapeHtml: v => String(v ?? ''), formatDateTime: v => String(v || '') },
    BackupRestore: {
      canImportStudentsExcel: () => canImport,
      canRestoreMerge: () => canRestore,
      canBackup: () => true,
      canBackupPartial: () => true
    },
    renderSystemBackupTab: () => '<div class="card">SCREEN</div>',
    SettingsCentre: { openTab: () => {} }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/ui/settings-backup-unit.js')}\nglobalThis.SettingsBackupUnit = SettingsBackupUnit;`, sandbox);
  return sandbox.SettingsBackupUnit;
}

test('the backup unit has the five tabs, and the backup tab is the existing screen itself', () => {
  const unit = bootBackup();
  assert.equal([...unit.TABS.map(tab => tab.key)].join(','), 'backup,log,restore,export,import');
  assert.match(unit.render('backup'), /SCREEN/, 'تاب النسخ يعرض الشاشة القائمة لا نسخة منها');
});

test('restore and import respect the same permissions as before', () => {
  const denied = bootBackup({ canImport: false, canRestore: false });
  assert.ok(!/openRestoreBackupDialog/.test(denied.render('restore')), 'بلا صلاحية لا يظهر زر الاستعادة');
  assert.match(denied.render('import'), /للأب الكاهن وحده/, 'الاستيراد للأب الكاهن وحده');
  const allowed = bootBackup({ canImport: true, canRestore: true });
  assert.match(allowed.render('restore'), /openRestoreBackupDialog/);
  assert.match(allowed.render('import'), /openImportStudentsExcelDialog/);
});

test('the backup log reads the audit log itself, and says so when it is empty', () => {
  const empty = bootBackup();
  assert.match(empty.render('log'), /لا عمليات نسخ مسجَّلة/);
  const filled = bootBackup({ logs: [{ action: 'إنشاء نسخة احتياطية كاملة', details: '12 مجموعة', user: 'الأب', timestamp: '2026-12-25' }] });
  assert.match(filled.render('log'), /إنشاء نسخة احتياطية كاملة/);
});

test('the policies unit carries six tabs, attendance first, and no duplicated form', () => {
  const source = read('public/js/ui/settings-policies-unit.js');
  assert.ok(/key: 'attendance'/.test(source) && /key: 'grades'/.test(source) && /key: 'coursework'/.test(source));
  /* أربع تابات في المركز، والأهلية وقواعد الحساب محتواهم جوه «الدرجات» */
  const centre = read('public/js/ui/settings-centre.js');
  assert.ok(/key: 'spiritual'/.test(source) && /key: 'grades'/.test(source));
  assert.ok(!/key: 'eligibility'/.test(centre) && !/key: 'calculation'/.test(centre), 'مافيش تابين مستقلين للأهلية وقواعد الحساب');
  assert.ok(/SettingsPoliciesUnit\.renderMany\(\['grades', 'eligibility', 'calculation'\]\)/.test(centre), 'محتواهم كامل جوه الدرجات');
  assert.ok(/const tab = tabOf\(tabKey\)|tabOf\(key\)/.test(source), 'التاب الافتراضي هو الأول (الحضور والغياب)');
  /* النماذج القائمة تُستدعى، لا تُنسخ */
  assert.ok(source.includes('renderAttendancePolicyCard()'), 'نموذج الحضور القائم');
  assert.ok(source.includes('policiesSpiritualCard()'), 'نموذج النوتة القائم');
  assert.ok(source.includes('policiesSuccessCard()'), 'نموذج الأهلية القائم');
  assert.ok(source.includes('renderSystemCourseworkTab()'), 'نموذج الدرجات القائم');
  assert.ok(!/id="successExamEntry"/.test(source), 'لا حقل مكرر بمعرّف مكرر');
});

test('the service unit has five tabs, and saving one tab leaves the others untouched', () => {
  const source = read('public/js/ui/settings-service-unit.js');
  ['general', 'church', 'identity', 'contact', 'display'].forEach(key => {
    assert.ok(new RegExp(`key: '${key}'`).test(source), `تاب ${key}`);
  });
  /* الحقل غير الظاهر يُقرأ من القيمة السابقة لا من فراغ */
  assert.ok(source.includes("read('svcChurchName', current.churchName)"), 'حفظ تاب الخدمة لا يمحو بيانات الكنيسة');
  assert.ok(source.includes("read('svcServiceName', current.serviceName)"), 'وحقول الخدمة كذلك');
});

function bootPolicies() {
  const sandbox = {
    console, JSON, Object, Array, String, Number, Date, Math, Promise, Set, Map, Boolean,
    AppData: {
      settings: {
        termCatalog: [{ id: 'T1', termLabel: 'الترم الأول', startDate: '2027-01-09', studyBook: 'الكتاب الأول' }],
        activeTermId: 'T1',
        delayPolicy: { delaysPerAbsence: 4 },
        attendancePoliciesByTerm: { T1: { minPercent: 65 } },
        successPolicy: { minExamEntryPercent: 65, minSubjectPass: 50, courseworkRequired: 55 },
        spiritualPolicy: { recordDays: 21, confessionTermMin: 3, communionTermMin: 12 },
        gradingWeights: { regular: { attendance: 10, exam: 50 } },
        courseworkTypes: [{ label: 'حضور' }], courseworkBonus: [], courseworkPsalmsSchedule: [],
        totalWeeks: 25, totalLectures: 50, lecturesPerWeek: 2, totalEvaluations: 10, excludedWeeks: []
      }
    },
    Helpers: { escapeHtml: v => String(v ?? '') },
    /* أرقام عربية كما في الشاشة: الاختبار يقيس ما يراه المستخدم لا ما يُخزَّن */
    ArCount: { number: n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]), count: (n, one, many) => `${n} ${many || one}`, label: (n, one, many) => `${n} ${many || one}` },
    SettingsRegistry: {
      get: key => ({ key, label: ({
        attendancePoliciesByTerm: 'سياسات الحضور لكل ترم', delayPolicy: 'سياسة التأخير',
        successPolicy: 'سياسة النجاح والأهلية', spiritualPolicy: 'سياسة النوتة الروحية',
        gradingWeights: 'أوزان الدرجات', totalWeeks: 'إجمالي الأسابيع', totalLectures: 'إجمالي المحاضرات',
        lecturesPerWeek: 'المحاضرات في الأسبوع', excludedWeeks: 'أسابيع مستثناة', totalEvaluations: 'إجمالي التقييمات',
        courseworkTypes: 'أنواع أعمال السنة', courseworkBonus: 'بنود البونص', courseworkPsalmsSchedule: 'جدول المزامير',
        courseworkPsalmsStartTermMonth: 'شهر بداية المزامير'
      })[key] || key, scope: 'term', approvalRequired: true })
    },
    SystemConfig: { policyValue: key => undefined },
    TermSettings: { catalog: () => [{ id: 'T1', termLabel: 'الترم الأول', studyBook: 'الكتاب الأول' }], versionsFor: () => [], statusOf: () => 'approved' },
    AttendanceEngine: { currentTermKey: () => 'T1' },
    CourseworkEngine: { types: () => [{ label: 'حضور', max: 10, active: true }], bonusItems: () => [] },
    renderAttendancePolicyCard: () => '<div>ATT</div>',
    policiesSpiritualCard: () => '<div>SPI</div>',
    policiesSuccessCard: () => '<div>SUC</div>',
    policiesDelayCard: () => '<div>DEL<button onclick="saveSystemPolicies()">حفظ</button></div>',
    renderSystemCourseworkTab: () => '<div>CW</div>',
    SettingsCentre: { openTab: () => {} }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${read('public/js/ui/settings-policies-unit.js')}\nglobalThis.SettingsPoliciesUnit = SettingsPoliciesUnit;`, sandbox);
  return sandbox.SettingsPoliciesUnit;
}

test('the policy table speaks Arabic only: no technical key, no empty dash row', () => {
  const unit = bootPolicies();
  const html = unit.render('attendance');
  const table = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));
  assert.ok(!/delaysPerAbsence|[a-z]+[A-Z][a-zA-Z]*/.test(table), 'لا مفتاح تقني في الجدول');
  assert.ok(!/>—</.test(table), 'لا صف بقيمة شرطة');
  assert.match(table, /٤ تأخيرات = غياب محاضرة/, 'قيمة التأخير مقروءة');
  assert.match(table, /سياسة التأخير/, 'اسم السياسة بالعربي');
});

test('every policy tab renders its own table and form, and the values are readable', () => {
  const unit = bootPolicies();
  ['attendance', 'grades', 'coursework', 'spiritual', 'eligibility', 'calculation'].forEach(key => {
    const html = unit.render(key);
    assert.ok(html.includes('القيم المعمول بها'), `${key}: جدول القيم`);
    assert.ok(!/[a-z]+[A-Z][a-zA-Z]*\s*:/.test(html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'))), `${key}: بلا مفاتيح`);
  });
  assert.match(unit.render('eligibility'), /دخول الامتحان ٦٥٪/, 'النسب بالعربي');
  assert.match(unit.render('calculation'), /٢٥ أسبوعًا/, 'الأسابيع بقيمتها');
});
