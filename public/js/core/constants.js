
const APP_VERSION = '5.0.0';
const APP_BUILD_LABEL = 'Smart-DEV Console 2.0';
const PRIMARY_DEVELOPER_UID = 'DAmrJtgAWnfFhDTMjonkm939Z0S2';

const COLLECTIONS = {
  USERS: 'users', PRIESTS: 'priest', STUDENTS: 'students', GRADUATES: 'graduates',
  GRADUATION_REQUESTS: 'graduationRequests',
  SERVANTS: 'servants', ADMINS: 'admins',
  ATTENDANCE: 'attendance', PREPARATIONS: 'preparations', COURSEWORK: 'coursework',
  COMPETITIONS: 'competitions', EVALUATIONS: 'evaluations', EXAMS: 'exams',
  SETTINGS: 'settings', VISITATION_NOTES: 'visitation_notes', LOGS: 'logs',
  SPIRITUAL_DAILY: 'spiritualDailyRecords', SPIRITUAL_MONTHLY: 'spiritualMonthlyNotes',
  BOOKS: 'books', SUBJECTS: 'subjects', ACADEMIC_YEARS: 'academicYears',
  BATCHES: 'batches', TERMS: 'terms', LECTURES: 'lectures', WEEKS: 'weeks',
  ACTIVE_SESSIONS: 'activeSessions', LOGS_AUDIT: 'auditLogs',
  SERVANTS_ATTENDANCE: 'servants_attendance', RANK_PUBLICATIONS: 'rankPublications',
  AUTHORIZATIONS: 'authorizations',
  AUTHORIZATION_ASSIGNMENTS: 'authorizationAssignments',
  AUTHORIZATION_REQUESTS: 'authorizationRequests',
  BACKUP_DELEGATIONS: 'backupDelegations',
  FINAL_APPROVAL_DELEGATIONS: 'finalApprovalDelegations',
  SENSITIVE_AUDIT_LOGS: 'sensitiveAuditLogs',
  ANNOUNCEMENTS: 'announcements',
  NOTIFICATIONS: 'notifications',
  TASKS: 'tasks',
  /* مرآة حالة نتيجة الترم: مستند لكل دارس/ترم، لتقرأه القواعد بلا قراءة ملف الدارس */
  TERM_RESULT_STATUS: 'termResultStatus',
  TASK_RECIPIENTS: 'taskRecipients',
  APPROVAL_REQUESTS: 'approvalRequests',
  APPROVAL_HISTORY: 'approvalHistory',
  TERM_SETTINGS: 'termSettings',
  EXAM_SCHEDULES: 'examSchedules',
  DEV: 'dev'
};

// صلاحيات الحسابات: متطابقة بين واجهة النظام وقواعد Firestore.
const ACCESS_ACTIONS = [
  { value: 'view', label: 'عرض' }, { value: 'create', label: 'إنشاء' },
  { value: 'edit', label: 'تعديل' }, { value: 'archive', label: 'أرشفة' },
  { value: 'approve', label: 'اعتماد' }, { value: 'export', label: 'تصدير' },
  { value: 'manageUsers', label: 'إدارة مستخدمين' }, { value: 'manageSettings', label: 'إدارة إعدادات' },
  { value: 'managePermissions', label: 'إدارة صلاحيات' }, { value: 'viewAuditLog', label: 'سجل التدقيق' }
];
const ACCESS_RESOURCES = [
  { value: 'students', label: 'الطلاب والملفات الأكاديمية' }, { value: 'servants', label: 'الخدام والمسؤولون' },
  { value: 'attendance', label: 'الحضور والغياب' }, { value: 'grades', label: 'الدرجات والامتحانات' },
  { value: 'spiritualNotes', label: 'النوتة الروحية' }, { value: 'curriculum', label: 'الكتب والمناهج والدفعات' },
  { value: 'reports', label: 'التقارير' }, { value: 'system', label: 'إعدادات النظام' }, { value: 'audit', label: 'سجل التدقيق' }
];
const ROLE_PRESETS = {
  priest: ['view','create','edit','archive','approve','export','manageUsers','manageSettings','managePermissions','viewAuditLog'],
  service_manager: ['view','create','edit','approve','export','manageUsers','manageSettings','managePermissions','viewAuditLog'],
  assistant_service_manager: ['view','create','edit','export','manageSettings'],
  service_supervisor: ['view','create','edit','approve','export'],
  main_control: ['view','create','edit','approve','export'],
  attendance_supervisor: ['view','create','edit','export'],
  spiritual_supervisor: ['view','create','edit','approve'],
  curriculum_supervisor: ['view','create','edit','export'],
  admin_control: ['view','create','edit','export'],
  class_supervisor: ['view','create','edit'], subject_teacher: ['view','create','edit'],
  assistant: ['view','create','edit'],
  monitor: ['view'], servant: ['view'], student: ['view']
};

// مهام خدمة إعداد الخدام القابلة للإسناد في «توزيع أدوار الخدمة»
const SERVICE_DUTIES = [
  { value: 'leadership_priest', label: '⛪ رعاية الأب الكاهن', group: 'leadership', role: 'priest' },
  { value: 'service_head', label: '👨‍💼 أمين خدمة إعداد خدام', group: 'leadership', role: 'service_manager' },
  { value: 'assistant_head', label: '🤝 أمين مساعد خدمة إعداد خدام', group: 'leadership', role: 'assistant_service_manager' },
  { value: 'service_officer', label: '🧭 مسؤول خدمة', group: 'leadership', role: 'service_supervisor' },
  { value: 'family_supervisor', label: '👨‍🏫 مسؤول أسرة/دفعة', group: 'operational', role: 'class_supervisor' },
  { value: 'attendance_visitation', label: '📋 مسؤول الحضور والافتقاد', group: 'operational', role: 'attendance_supervisor' },
  { value: 'spiritual_note', label: '📔 مسؤول النوتة الروحية', group: 'operational', role: 'spiritual_supervisor' },
  { value: 'competitions_curriculum', label: '🏆 مسؤول المسابقات والمنهج', group: 'operational', role: 'curriculum_supervisor' },
  { value: 'control_exams', label: '🎛️ مسؤول الكنترول والامتحانات', group: 'operational', role: 'main_control' },
  { value: 'subject_teacher', label: '📚 مسؤول مادة', group: 'support', role: 'subject_teacher' },
  { value: 'admin_control', label: '⚙️ خادم إداري كنترول', group: 'support', role: 'admin_control' },
  { value: 'monitor', label: '👁️ مراقب', group: 'support', role: 'monitor' }
];

const STAGES_DEFAULT = ['السنة الأولى', 'السنة الثانية'];
const SCHOOL_YEARS = ['الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي', 'شباب', 'خريجين', 'أولياء أمور'];
const STUDY_BOOKS = ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'];
// حالات القيد الأكاديمي. تبقى القيم القديمة مدعومة عند قراءة السجلات السابقة.
const STUDENT_STATUSES = ['متقدم', 'في انتظار المقابلة', 'مقبول', 'دارس حالي', 'مستمر', 'مؤجل', 'مستمع', 'منقطع', 'عائد للدراسة', 'معيد', 'راسب', 'مستكمل لمتطلبات البرنامج', 'متخرج', 'منسحب', 'غير نشط', 'نشط', 'ناجح', 'عائد', 'مستكمل', 'خريج'];
const RESULT_STATUSES = {
  not_created: 'لم تُنشأ النتيجة',
  under_review: 'تحت المراجعة',
  pending_approval: 'تحت الاعتماد',
  approved: 'معتمدة',
  correction_requested: 'بها طلب تصحيح',
  rejected: 'مرفوضة'
};
/* دورات الكتب: هذه بذرة أولى فقط. المصدر الحقيقي إعدادات النظام
   (academicStructure.bookCycles): الأب الكاهن يضيف دورة ويسمّيها ويرتّب كتبها من الشاشة.
   لا تُكتب أي دورة في الكود بعد ذلك. */
const BOOK_CYCLES_DEFAULT = [
  { id: 'A', name: 'الدورة (أ)', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'] },
  { id: 'B', name: 'الدورة (ب)', books: ['الكتاب الثالث', 'الكتاب الرابع', 'الكتاب الأول', 'الكتاب الثاني'] }
];
/* مواضع الدورة وأشهرها: ١ و٣ يوليو ← ديسمبر، و٢ و٤ يناير ← يونيو. */
const CYCLE_POSITION_SEASONS = { 1: 'يوليو ← ديسمبر', 2: 'يناير ← يونيو', 3: 'يوليو ← ديسمبر', 4: 'يناير ← يونيو' };
/* اسم الموضع كما يُقرأ في الجدول: السنة والترم لا رقم الموضع. الأرقام تبقى
   مفاتيح في البيانات (ترتيب كتب الدورة، والكتب المسموحة لكل موضع)، وهذا للعرض فقط. */
const CYCLE_POSITION_LABELS = { 1: 'السنة الأولى الترم الأول', 2: 'السنة الأولى الترم الثاني', 3: 'السنة الثانية الترم الأول', 4: 'السنة الثانية الترم الثاني' };
/* الترم الأول والثالث (يوليو ← ديسمبر) كتاب ١ أو ٣، والثاني والرابع (يناير ← يونيو) كتاب ٢ أو ٤. */
const TERM_ALLOWED_BOOKS = {
  1: ['الكتاب الأول', 'الكتاب الثالث'],
  2: ['الكتاب الثاني', 'الكتاب الرابع'],
  3: ['الكتاب الأول', 'الكتاب الثالث'],
  4: ['الكتاب الثاني', 'الكتاب الرابع']
};
/* للتوافق: كتب السنة الدراسية = اتحاد ما يسمح به ترماها */
const TRAINING_BOOKS = {
  'السنة الأولى': ['الكتاب الأول', 'الكتاب الثالث'],
  'السنة الثانية': ['الكتاب الثاني', 'الكتاب الرابع']
};
const TRAINING_YEARS_DEFAULT = ['السنة الأولى', 'السنة الثانية'];
/* الكتب التي أُتمّت قبل تشغيل النظام: حالة «معتمدة سابقاً» بمصدرها ومن سجّلها وتاريخه،
   لا سجل فارغ ولا ترمات ولا أرقام مُختلقة. */
const PRIOR_APPROVAL = {
  state: 'معتمدة سابقاً',
  short: 'معتمد سابقاً',
  source: 'سجل سابق قبل تشغيل النظام',
  lineNote: 'دون تفاصيل'
};
const CLASS_LETTERS = ['A','B'];
/* سجل القوائم المنسدلة: كل قائمة تُغذّي حقلًا في النماذج، وتُحرَّر من شاشة واحدة في الإعدادات.
   defaults هي البذرة الأولى فقط؛ بعد أول حفظ تصير القائمة في settings.lookups. */
const LOOKUP_LISTS = [
  { key: 'schoolYears', label: 'السنة الدراسية', where: 'نموذج الدارس (إضافة وتعديل) — الصف الدراسي', defaults: [...SCHOOL_YEARS] },
  { key: 'batchYears', label: 'دفعة التسجيل', where: 'نموذج الدارس، وإعادة الدراسة', defaults: [] },
  { key: 'trainingYears', label: 'السنة الدراسية في إعداد الخدام', where: 'نموذج الدارس', defaults: [...TRAINING_YEARS_DEFAULT] },
  { key: 'books', label: 'الكتاب الدراسي في إعداد الخدام', where: 'نموذج الدارس، إعدادات الترم، دورات الكتب، المنهج', defaults: [...STUDY_BOOKS] },
  { key: 'genders', label: 'النوع', where: 'نموذج الدارس', defaults: ['ذكر', 'أنثى'] },
  { key: 'deaconRanks', label: 'رتبة الشماسية', where: 'نموذج الدارس', defaults: ['أبصالطس', 'أغنسطس', 'لم يتم الرسامة', 'غير مطلوب'] },
  { key: 'deaconLadder', label: 'أسبقياته (الرتب السابقة)', where: 'نموذج الدارس', defaults: ['أبصالطس', 'أغنسطس', 'قارئ', 'شماس'] },
  { key: 'statuses', label: 'حالة الدارس', where: 'نموذج الدارس، التقارير، فلاتر الشاشات', defaults: [...STUDENT_STATUSES] },
  { key: 'statusReasons', label: 'سبب انتقال الحالة', where: 'تعديل بيانات الدارس', defaults: ['انتقال بين المراحل', 'تأجيل الدراسة', 'انقطاع', 'عودة للدراسة', 'إعادة كتاب', 'استكمال متطلبات', 'تخرج', 'انسحاب', 'أخرى'] },
  { key: 'graduationNames', label: 'أصناف التخرج', where: 'نموذج الدارس، نموذج الخريج', defaults: ['خريج نيروز', 'خريج ختام', 'خريج دفعة'] },
  { key: 'graduationStatuses', label: 'حالة التخرج', where: 'نموذج الخريج وملفه', defaults: ['مؤكد', 'قيد المراجعة'] },
  { key: 'registrationSystems', label: 'نظام التسجيل', where: 'نموذج الدارس', defaults: ['جديد', 'قديم'] },
  { key: 'retryTerms', label: 'الترم (إعادة الدراسة)', where: 'تعديل بيانات الدارس', defaults: ['الترم الأول', 'الترم الثاني'] },
  { key: 'classLetters', label: 'حرف الفصل', where: 'إدارة الفصول', defaults: [...CLASS_LETTERS] },
  { key: 'serviceDays', label: 'يوم الخدمة', where: 'إعدادات الترم', defaults: ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'] }
];
const CURRICULUM_SUBJECTS_DEFAULT = [
  { id: 'ritual-theology', value: 'ritual-theology', label: 'اللاهوت الطقسي', icon: '⛪', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'doctrinal-theology', value: 'doctrinal-theology', label: 'اللاهوت العقيدي', icon: '✝️', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'church-history', value: 'church-history', label: 'تاريخ الكنيسة', icon: '🏛️', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'human-development', value: 'human-development', label: 'التنمية البشرية', icon: '🌱', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'psychology', value: 'psychology', label: 'علم النفس', icon: '🧠', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'bible', value: 'bible', label: 'الكتاب المقدس', icon: '📖', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'pastoral-theology', value: 'pastoral-theology', label: 'اللاهوت الرعوي', icon: '🕊️', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'comparative-theology', value: 'comparative-theology', label: 'اللاهوت المقارن', icon: '⚖️', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 },
  { id: 'coptic-language', value: 'coptic-language', label: 'اللغة القبطية', icon: '🪶', books: ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'], countInTotal: true, competition: true, examQuestions: 30 }
];

const ATTENDANCE_STATUSES = ['present', 'late', 'absent', 'partial', 'excused', 'cancelled'];
const ATTENDANCE_POLICY_DEFAULT = {
  eligibilityPercent: 65,
  warningInterrupted: 7,
  warningConsecutive: 4,
  partialAttendancePercent: 50,
  lectureAttendanceScore: 25,
  lectureQuestionsScore: 25,
  delaySliceMinutes: 15,
  delayDeductionPercent: 25,
  attendanceWeight: 50,
  questionsWeight: 50,
  dailyTotalWeight: 100,
  lecture1: { quarterAfter: '18:30', absenceAt: '19:00', attendanceScore: 25, questionsScore: 25 },
  lecture2: { quarterAfter: '19:30', absenceAt: '20:00', attendanceScore: 25, questionsScore: 25 },
  compareBoundary: 'after' // strict boundary belongs to the later period
};

function createAcademicRecordId(prefix = 'record') {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${random}`;
}

const COURSEWORK_TYPES_DEFAULT = [
  { key: 'bibleCompetition', label: 'مسابقة الكتاب المقدس', icon: '📖', max: 20, active: true },
  { key: 'curriculumCompetition', label: 'مسابقة المنهج الدراسي', icon: '📚', max: 20, active: true, books: [...STUDY_BOOKS] },
  { key: 'servicePreparation', label: 'تحضير دروس الخدمة', icon: '🎓', max: 20, active: true, occurrences: 5, lessonMax: 10, interval: 'خمسة دروس في الترم، ودرجة الدرس من ١٠' },
  { key: 'psalms', label: 'مسابقة تسميع المزامير', icon: '🎶', max: 20, active: true },
  { key: 'coptic', label: 'مسابقة اللغة القبطية', icon: '🔤', max: 20, active: true }
];

const COURSEWORK_BONUS_DEFAULT = [
  { key: 'memorization', label: 'بونص التسميع في المعاد', max: 5, active: true },
  { key: 'vespers', label: 'بونص حضور التسبيحة', max: 5, active: true },
  { key: 'service', label: 'بونص الخدمة أثناء الخدمة', max: 5, active: true },
  { key: 'matthewPiece', label: 'بونص تسميع قطعة متى ٥: ١–١٦', max: 5, active: true },
  { key: 'other', label: 'بنود إضافية', max: 5, active: true }
];

/* جدول بونص تسميع مسابقة المزامير — يُحسب من تاريخ تسجيل التسميع لا يدويًا،
   ويُضاف إلى قيمة المسابقة نفسها (٢٠٪ من أعمال السنة).
   التسميع لا يبدأ مع الترم: يبدأ من الشهر الثاني من الترم (أغسطس في ترم يوليو-ديسمبر،
   وفبراير في ترم يناير-يونيو)، ومنه خمس شرائح: الشهر الأول +٦٪، الثاني +٢٪، الثالث بلا بونص،
   الرابع -٢٪، الخامس وما بعده -١٠٪. لذلك يتبع الجدول أي ترم مهما تغيّر تقويمه.
   يمكن تعديله من الإعدادات (settings.courseworkPsalmsSchedule). */
const PSALMS_BONUS_START_TERM_MONTH = 2;
const PSALMS_BONUS_SCHEDULE_DEFAULT = [
  { throughRecitationMonth: 1, percent: 6, label: 'الشهر الأول من التسميع' },
  { throughRecitationMonth: 2, percent: 2, label: 'الشهر الثاني من التسميع' },
  { throughRecitationMonth: 3, percent: 0, label: 'الشهر الثالث من التسميع' },
  { throughRecitationMonth: 4, percent: -2, label: 'الشهر الرابع من التسميع' },
  { throughRecitationMonth: 5, percent: -10, label: 'الشهر الخامس من التسميع وما بعده' }
];
