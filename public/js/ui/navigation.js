/* ============================================================
   SIDEBAR & MAIN RENDER
   ============================================================ */
/* مجموعتان في السايدبار كما اتُّفق في تصميم V4.0: شاشات العمل اليومي أعلى،
   ثم فراغ مقصود، ثم الحساب والإعدادات ومركز المساعدة في الأسفل.
   «إعدادات النظام» شاشة عمل (تُعدّل بيانات الخدمة) فتبقى مع المجموعة العليا. */
/* قسمان بفاصل واضح: شغل الدارسين والخدمة فوق، والإداريات تحت. الترتيب يُطبَّق
   بعد فلترة الصلاحيات، فلا يظهر بند لدور لا يملكه ولا يبقى قسم فارغ بفاصله. */
const SIDEBAR_BOTTOM_KEYS = ['reports', 'system', 'account', 'help'];
const SIDEBAR_BOTTOM_ORDER = ['reports', 'system', 'account', 'help'];
/* ترتيب قسم العمل: لوحة التحكم أولًا، ثم الدارسون، الخدام، الاعتمادات والمهام،
   القرارات والمواعيد. ما لا يقع في القائمة يبقى بعدها بترتيبه الأصلي. */
const SIDEBAR_MAIN_ORDER = [
  'home', 'overview', 'priest_overview', 'manager_overview',
  'students_group', 'attendance', 'servants_group', 'approvals_tasks',
  'decisions_log', 'important_dates', 'announcements', 'tasks'
];
/* ترتيب الأب الكاهن: الاعتمادات قبل تشغيل الدارسين. نفس البنود، بلا حذف صلاحية. */
const PRIEST_MAIN_ORDER = [
  'priest_home', 'approvals_tasks', 'priest_overview',
  'students_group', 'servants_group', 'decisions_log'
];
/* عناوين التجميع. البند الذي لا يُذكر يبقى تحت «المتابعة». */
const NAV_BANDS = [
  { label: 'الرئيسية', keys: ['home', 'overview', 'priest_home', 'priest_overview', 'manager_overview', 'tasks'] },
  { label: 'الدراسة والمتابعة', keys: ['students_group', 'attendance', 'academicFile', 'spiritualNote', 'servants_group'] },
  { label: 'التقييم والاعتماد', keys: ['coursework', 'exams', 'performance', 'approvals_tasks'] }
];
/* شاشة الحساب تسمى باسمها الصريح في السايدبار */
const SIDEBAR_LABELS = { account: 'الحساب والإعدادات' };
/* أول عنصر في كل دور هو لوحة التحكم نفسها، فيُسمى باسمها بدل «الرئيسية». */
const SIDEBAR_OVERVIEW_LABELS = {
  overview: 'لوحة التحكم',
  priest_overview: 'لوحة التحكم',
  manager_overview: 'لوحة التحكم',
  home: 'لوحة التحكم'
};

/* قائمة الدارس: تُستعمل في السايدبار وفي اسم الشاشة داخل الشريط العلوي. */
const STUDENT_NAV = [
  { key: 'overview', label: 'الرئيسية', icon: '🏠' },
  { key: 'tasks', label: 'المهام', icon: '✅' },
  { key: 'academicFile', label: 'الملف الأكاديمي', icon: '🗂️' },
  { key: 'attendance', label: 'الحضور', icon: '📋' },
  { key: 'spiritualNote', label: 'النوتة الروحية', icon: '📔' },
  { key: 'coursework', label: 'أعمال السنة', icon: '⚡' },
  { key: 'exams', label: 'الامتحانات', icon: '🎓' },
  { key: 'performance', label: 'ملف الأداء الشامل', icon: '📈' },
  { key: 'account', label: 'الحساب والإعدادات', icon: '🔑' },
  { key: 'help', label: 'مركز المساعدة', icon: '❓' }
];

/* أيقونات القائمة الجانبية SVG لا إيموجي: المربع الفارغ على جهاز بلا خط إيموجي
   عيب ظاهر. الخريطة مفتاحها الإيموجي المستخدم في تعريفات التنقل نفسها، فلا تُنسخ
   الأيقونة في كل شاشة. */
const SIDEBAR_ICON_PATHS = {
  '🏠': '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M10 21v-6h4v6"/>',
  '👨‍🎓': '<path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z"/><path d="M7 11v5c0 1.7 2.2 3 5 3s5-1.3 5-3v-5"/>',
  '👨‍🏫': '<circle cx="12" cy="7" r="3.2"/><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/><path d="M17 4h4v5"/>',
  '👨‍💼': '<circle cx="12" cy="7" r="3.2"/><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/><path d="M9 14h6"/>',
  '👥': '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M17 11a3 3 0 1 0 0-6"/><path d="M21 20c0-2.6-1.6-4.8-4-5.6"/>',
  '✅': '<path d="M20 6 9.5 17 4 11.5"/>',
  '⚖️': '<path d="M12 4v16"/><path d="M6 20h12"/><path d="M4 9h6l-3 5-3-5Z"/><path d="M14 9h6l-3 5-3-5Z"/><path d="M12 4 4 9M12 4l8 5"/>',
  '⚙️': '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
  '⚠️': '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
  '⚡': '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
  '⛪': '<path d="M12 2v5M9.5 4.5h5"/><path d="M4 21V11l8-4 8 4v10"/><path d="M10 21v-5h4v5"/>',
  '✉️': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  '❓': '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7"/><path d="M12 17h.01"/>',
  '🎓': '<path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z"/><path d="M6 11v4.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V11"/>',
  '💾': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v5h8V4"/><path d="M7 20v-6h10v6"/>',
  '📅': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  '📇': '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c0-1.7 1.3-2.5 3-2.5s3 .8 3 2.5"/><path d="M15 10h3M15 14h3"/>',
  '📈': '<path d="M4 19V5"/><path d="M4 19h16"/><path d="m7 15 4-5 3 3 5-6"/>',
  '📊': '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  '📋': '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 11h6M9 15h4"/>',
  '📌': '<path d="M12 21v-6"/><path d="M8 3h8l-1.5 6 3.5 3H6l3.5-3L8 3Z"/>',
  '📔': '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 3v18"/><path d="M12 8h5M12 12h5"/>',
  '📚': '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2V5Z"/><path d="M8 3v18"/>',
  '📜': '<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  '📝': '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14 6 4 4"/>',
  '📢': '<path d="M4 10v4l12 6V4L4 10Z"/><path d="M16 8a4 4 0 0 1 0 8"/><path d="M7 14v5"/>',
  '📥': '<path d="M12 3v10"/><path d="m8 9 4 4 4-4"/><path d="M4 17v3h16v-3"/>',
  '📨': '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="m3 8 9 6 9-6"/><path d="M3 3h6"/>',
  '🔄': '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
  '🔐': '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v2"/>',
  '🔑': '<circle cx="8" cy="8" r="4"/><path d="m11 11 9 9"/><path d="m16 16 2-2 2 2-2 2"/>',
  '🖨️': '<path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 16h10v5H7z"/>',
  '🗂️': '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  '🛠️': '<path d="m14 4 6 6-3 3-6-6 3-3Z"/><path d="m11 7-7 7v3h3l7-7"/>',
  '🛡️': '<path d="M12 3 5 6v6c0 4 3 7.5 7 9 4-1.5 7-5 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  '🧭': '<circle cx="12" cy="12" r="9"/><path d="m15 9-2 5-5 2 2-5 5-2Z"/>',
  '🧾': '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
  '☩': '<path d="M12 3v18M6 9h12"/>',
  '↩': '<path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 0 12"/>',
  '➕': '<path d="M12 5v14M5 12h14"/>',
  '＋': '<path d="M12 5v14M5 12h14"/>',
  '🎉': '<path d="M4 20 9 9l6 6-11 5Z"/><path d="M15 4v3M20 9h-3M18 4l-2 2"/>',
  '👁️': '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6"/>',
  '🌟': '<path d="m12 3 2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.4l6-.8L12 3Z"/>',
  '🎯': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  '🔒': '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  '🔓': '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2.6"/>',
  '❌': '<path d="m6 6 12 12M18 6 6 18"/>',
  '✗': '<path d="m6 6 12 12M18 6 6 18"/>',
  '✖': '<path d="m6 6 12 12M18 6 6 18"/>',
  '✔️': '<path d="M20 6 9.5 17 4 11.5"/>',
  '✓': '<path d="M20 6 9.5 17 4 11.5"/>',
  '➕': '<path d="M12 5v14M5 12h14"/>',
  '➖': '<path d="M5 12h14"/>',
  '📤': '<path d="M12 14V4"/><path d="m8 8 4-4 4 4"/><path d="M4 14v6h16v-6"/>',
  '📥': '<path d="M12 3v10"/><path d="m8 9 4 4 4-4"/><path d="M4 17v3h16v-3"/>',
  '⬇️': '<path d="M12 4v14"/><path d="m7 13 5 5 5-5"/>',
  '⬆️': '<path d="M12 20V6"/><path d="m7 11 5-5 5 5"/>',
  '↔': '<path d="M4 12h16"/><path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  '→': '<path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>',
  '←': '<path d="M20 12H4"/><path d="m10 6-6 6 6 6"/>',
  '⇒': '<path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>',
  '↩️': '<path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 0 12"/>',
  '↺': '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v5h5"/>',
  '📄': '<path d="M7 3h7l4 4v14H7V3Z"/><path d="M14 3v4h4"/>',
  '📑': '<path d="M7 3h7l4 4v14H7V3Z"/><path d="M14 3v4h4"/><path d="M10 12h6M10 16h6"/>',
  '📰': '<path d="M5 5h11l3 3v11H5V5Z"/><path d="M8 9h6M8 13h8M8 17h8"/>',
  '✏️': '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14 6 4 4"/>',
  '✍️': '<path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14 6 4 4"/>',
  '👤': '<circle cx="12" cy="8" r="3.5"/><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/>',
  '👦': '<circle cx="12" cy="8" r="3.5"/><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/>',
  '👧': '<circle cx="12" cy="8" r="3.5"/><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/>',
  '🧑‍🏫': '<circle cx="12" cy="7" r="3.2"/><path d="M5 21c0-3.9 3.1-7 7-7s7 3.1 7 7"/><path d="M17 4h4v5"/>',
  '🔍': '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.6-3.6"/>',
  '🔎': '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.6-3.6"/>',
  '🚫': '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  '⛔': '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  '🔔': '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  '📘': '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2V5Z"/><path d="M8 3v18"/>',
  '📕': '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2V5Z"/><path d="M8 3v18"/>',
  '📖': '<path d="M12 6c-2-1.5-4.5-2-8-2v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2Z"/><path d="M12 6v14"/>',
  '🗓️': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  '🏆': '<path d="M8 4h8v4a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3"/><path d="M12 12v4M9 20h6"/>',
  '🏅': '<circle cx="12" cy="14" r="5"/><path d="M9 4l3 5 3-5"/>',
  '📁': '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  '📂': '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M3 11h18"/>',
  '🖥️': '<rect x="3" y="5" width="18" height="11" rx="2"/><path d="M9 20h6M12 16v4"/>',
  '💻': '<rect x="3" y="5" width="18" height="11" rx="2"/><path d="M2 19h20"/>',
  '📱': '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  '🚨': '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
  '📦': '<path d="m3 8 9-4 9 4-9 4-9-4Z"/><path d="M3 8v8l9 4 9-4V8"/><path d="M12 12v8"/>',
  '🏫': '<path d="M4 21V9l8-4 8 4v12"/><path d="M9 21v-6h6v6"/>',
  '🏷️': '<path d="M3 12 12 3h7v7l-9 9-7-7Z"/><circle cx="15.5" cy="7.5" r="1"/>',
  '🙏': '<path d="M12 3v9"/><path d="M7 21c0-4.5 2-7 5-9 3 2 5 4.5 5 9"/>',
  '🔗': '<path d="M9 15 15 9"/><path d="M7 12 5 14a3 3 0 0 0 4 4l2-2"/><path d="M17 12l2-2a3 3 0 0 0-4-4l-2 2"/>',
  '🗑️': '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 14h10l1-14"/>',
  '🗄️': '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16"/><path d="M10 8h4M10 16h4"/>',
  '🩺': '<path d="M12 6v12M6 12h12"/>',
  '🧪': '<path d="M9 3h6"/><path d="M10 3v6L5 19h14L14 9V3"/>',
  '🔬': '<circle cx="11" cy="9" r="4"/><path d="m14 12 5 7"/><path d="M4 20h9"/>',
  '📧': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  '📞': '<path d="M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>',
  '🚪': '<path d="M4 21V4h11v17"/><path d="M15 21h5"/><circle cx="12" cy="12" r=".9"/>',
  '📭': '<rect x="3" y="8" width="18" height="11" rx="2"/><path d="M3 12h18"/><path d="m8 5 4 3 4-3"/>',
  '📉': '<path d="M4 5v14h16"/><path d="m7 9 4 5 3-3 5 6"/>',
  '💡': '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3 11v4h6v-4a6 6 0 0 0-3-11Z"/>',
  '🕓': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  '🎨': '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9.5" cy="15" r="1"/>',
  '🎭': '<path d="M4 5h7v6a3.5 3.5 0 0 1-7 0V5Z"/><path d="M13 8h7v6a3.5 3.5 0 0 1-7 0V8Z"/>',
  '🏥': '<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M12 10v6M9 13h6"/>',
  '📎': '<path d="M8 12 14 6a3 3 0 0 1 4 4l-7 7a4 4 0 0 1-6-6l7-7"/>',
  '📷': '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 7l2-3h4l2 3"/>',
  '🧮': '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16"/><circle cx="8" cy="6" r=".8"/><circle cx="12" cy="6" r=".8"/><circle cx="16" cy="6" r=".8"/><circle cx="8" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/>',
  '📍': '<path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  '🚩': '<path d="M5 3v18"/><path d="M5 4h11l-2 4 2 4H5"/>',
  '🏁': '<path d="M5 3v18"/><path d="M5 4h11l-2 4 2 4H5"/>',
  '☰': '<path d="M4 7h16M4 12h16M4 17h16"/>',
  '🟢': '<circle cx="12" cy="12" r="6"/>',
  '🟡': '<circle cx="12" cy="12" r="6"/>',
  '🔴': '<circle cx="12" cy="12" r="6"/>',
  '⚫': '<circle cx="12" cy="12" r="6"/>',
  '⬜': '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  '✝️': '<path d="M12 3v18M6 9h12"/>',
  '🌱': '<path d="M12 21v-7"/><path d="M12 14c-4 0-6-2-6-5 3 0 6 1 6 5Z"/><path d="M12 14c4 0 6-2 6-5-3 0-6 1-6 5Z"/>',
  '🧠': '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0 0 6 3 3 0 0 0 3 3h1V4H9Z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 0 6 3 3 0 0 1-3 3h-1V4h1Z"/>',
  '🕊️': '<path d="M4 14c4 0 6-2 8-5 2 2 5 3 8 2-1 5-5 8-10 8H4v-5Z"/>',
  '🕊': '<path d="M4 14c4 0 6-2 8-5 2 2 5 3 8 2-1 5-5 8-10 8H4v-5Z"/>'
};

/* مفاتيح تُضاف بالكود لأن الشكل نفسه قد يُكتب في المصدر بشكل مختلف:
   🏛 (U+1F3DB) مبنى/متحف، يُستخدم أيقونة مادة «تاريخ الكنيسة». */
SIDEBAR_ICON_PATHS['\u{1F3DB}\uFE0F'] = '<path d="M4 21h16"/><path d="M6 21V10l6-4 6 4v11"/><path d="M9 21v-6h6v6"/>';
SIDEBAR_ICON_PATHS['\u{1F3DB}'] = SIDEBAR_ICON_PATHS['\u{1F3DB}\uFE0F'];

/* أيقونة SVG واحدة لكل بند: تُستعمل في القائمة الجانبية بدل الإيموجي. */
function navIconSvg(emoji) {
  const key = String(emoji || '').replace(/\uFE0F/g, '');
  const lookup = name => SIDEBAR_ICON_PATHS[name] || SIDEBAR_ICON_PATHS[`${name}\uFE0F`];
  const body = lookup(emoji) || lookup(key) || '<circle cx="12" cy="12" r="8"/>';
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* أيقونة عامة: إيموجي معروف يتحول SVG، ونص آخر يبقى كما هو. */
function navIconHtml(icon) {
  const value = String(icon || '');
  if (!value) return '';
  if (value.includes('<')) return value;
  const plain = value.replace(/\uFE0F/g, '');
  const known = typeof SIDEBAR_ICON_PATHS !== 'undefined'
    && (SIDEBAR_ICON_PATHS[value] || SIDEBAR_ICON_PATHS[plain]);
  return known ? navIconSvg(value) : `<span aria-hidden="true">${value}</span>`;
}

/* مسح الإيموجي من أي نص مرسوم وتحويله إلى SVG: جهاز بلا خط إيموجي يرسم مربعًا
   فارغًا، والمربع الفارغ عيب ظاهر. الخريطة نفسها هي مصدر المسارات، وما ليس فيها
   يبقى كما هو (لا نخترع شكلًا لا معنى له). */
function sweepEmojiIcons(root) {
  if (!root || typeof document === 'undefined') return 0;
  /* الشكل نفسه يأتي أحيانًا بمُحدِّد تنويع (U+FE0F) وأحيانًا بلا، فالمفاتيح تُجرَّد
     من المُحدِّد وتُضاف بصورتيها. */
  const keys = [...new Set(Object.keys(SIDEBAR_ICON_PATHS).flatMap(k => [k, k.replace(/\uFE0F/g, '')]))]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!keys.length) return 0;
  const pattern = new RegExp(keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const skip = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION', 'SELECT', 'CODE', 'PRE']);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !pattern.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
      pattern.lastIndex = 0;
      const parent = node.parentElement;
      if (!parent || skip.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest && parent.closest('.ico-inline, .icon svg, svg, .brand')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const targets = [];
  while (walker.nextNode()) targets.push(walker.currentNode);
  targets.forEach(node => {
    const text = node.nodeValue;
    const frag = document.createDocumentFragment();
    let last = 0;
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > last) frag.appendChild(document.createTextNode(text.slice(last, match.index)));
      const span = document.createElement('span');
      span.className = 'ico-inline';
      span.innerHTML = navIconSvg(match[0]);
      frag.appendChild(span);
      last = match.index + match[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  });
  return targets.length;
}

/* مراقب خفيف: أي جزء يُرسم بعد إعادة الرسم (بيانات تأتي متأخرة) يمر عليه المسح.
   المسح نفسه يعدّل الشجرة، فالتعديل يُقيَّد بمهلة قصيرة ويتوقف وحده حين لا يبقى
   إيموجي في الخريطة. */
let _emojiObserver = null;
function watchEmojiIcons() {
  if (_emojiObserver || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  let timer = null;
  let sweeping = false;
  _emojiObserver = new MutationObserver(() => {
    if (sweeping || timer) return;
    timer = setTimeout(() => {
      timer = null;
      sweeping = true;
      try { sweepEmojiIcons(document.body); } finally { sweeping = false; }
    }, 150);
  });
  try { _emojiObserver.observe(document.body, { childList: true, subtree: true }); } catch (_) { _emojiObserver = null; }
}

/* شريط واحد لكل الأدوار: العنصر الأول في القائمة هو المستوى الأول، واللوحة ترسم ما تحته. */
function renderRoleSidebar(nav, activeTab, title = 'لوحة التحكم') {
  const items = Array.isArray(nav) ? nav : [];
  const defaultKey = items[0]?.key || '';
  const openGroup = (typeof State !== 'undefined' && State.openNavGroup) || '';
  /* البنود الفرعية هي شرايط الشاشة نفسها (subTabs)، فالقائمة تفتح ما تفتحه الشريطة
     ولا تُنشئ تنقلًا ثانيًا يختلف عنها. */
  /* كل تبويبات المجموعة تُعرض بنودًا في القائمة: التبويب الذي له شرايط يظهر بندًا
     لكل شريطة، والتبويب الذي لا شرايط له يظهر بندًا واحدًا. فلا يضيع مدخل بعد
     إزالة الشرايط من داخل الشاشة. */
  const subsOf = item => {
    const tabs = Array.isArray(item.tabs) ? item.tabs : [];
    const subs = [];
    tabs.forEach(tab => {
      const children = Array.isArray(tab.subTabs) ? tab.subTabs : [];
      if (children.length) {
        children.forEach(sub => subs.push({ key: sub.key, label: sub.label, icon: sub.icon, tab: tab.key, sub: sub.key }));
      } else {
        subs.push({ key: tab.key, label: tab.label, icon: tab.icon, tab: tab.key, sub: '' });
      }
    });
    return { tab: tabs[0]?.key || '', subs };
  };
  const labelOf = item => SIDEBAR_OVERVIEW_LABELS[item.key] || SIDEBAR_LABELS[item.key] || item.label;
  const row = item => {
    const { tab, subs } = subsOf(item);
    const isActive = activeTab === item.key || (!activeTab && item.key === defaultKey);
    if (!subs.length) {
      return `<button type="button" class="nav-item ${isActive ? 'active' : ''}" data-page="dashboard" data-tab="${item.key}"><span class="icon">${navIconSvg(item.icon)}</span> ${labelOf(item)}</button>`;
    }
    const open = openGroup === item.key;
    const activeTabKey = typeof State !== 'undefined' && State.getDashTab ? State.getDashTab(`${item.key}_tab`, tab) : tab;
    const currentSub = typeof State !== 'undefined' && State.getDashTab ? State.getDashTab(`${item.key}_${activeTabKey}_sub`, subs[0].key) : subs[0].key;
    /* التبويب الذي له شرايط يُعلَّم نشطًا بمفتاح شريطته الفرعية، والذي لا شرايط له
       يُعلَّم بمفتاح التبويب نفسه، وإلا بقي بند واحد فقط هو الذي يُضاء دائمًا. */
    const isSubActive = sub => (sub.sub
      ? (activeTabKey === sub.tab && currentSub === sub.sub)
      : (activeTabKey === sub.key));
    return `<button type="button" class="nav-item nav-parent ${open ? 'open' : ''} ${isActive ? 'active' : ''}" data-page="dashboard" data-tab="${item.key}" data-group="${item.key}" onclick="toggleNavGroup('${item.key}')"><span class="icon">${navIconSvg(item.icon)}</span> ${labelOf(item)} <span class="nav-chevron" aria-hidden="true">${open ? '▾' : '▸'}</span></button>
      ${open ? `<div class="nav-sub">${subs.map(sub => `<button type="button" class="nav-subitem ${isSubActive(sub) ? 'active' : ''}" data-group="${item.key}" data-sub="${sub.key}" onclick="openNavSub('${item.key}','${sub.tab}','${sub.sub}')"><span class="icon">${navIconSvg(sub.icon)}</span> ${sub.label}</button>`).join('')}</div>` : ''}`;
  };
  const rank = (list, key) => {
    const index = list.indexOf(key);
    return index === -1 ? list.length : index;
  };
  const user = typeof State !== 'undefined' ? State.currentUser : null;
  const priestOrder = user && user.type === 'admin'
    && typeof Helpers !== 'undefined'
    && !Helpers.isDeveloper(user)
    && Helpers.isFatherPriest(user.data);
  const mainOrder = priestOrder ? PRIEST_MAIN_ORDER : SIDEBAR_MAIN_ORDER;
  const main = items
    .filter(item => !SIDEBAR_BOTTOM_KEYS.includes(item.key))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(mainOrder, a.item.key) - rank(mainOrder, b.item.key) || a.index - b.index)
    .map(entry => entry.item);
  const bottom = items
    .filter(item => SIDEBAR_BOTTOM_KEYS.includes(item.key))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(SIDEBAR_BOTTOM_ORDER, a.item.key) - rank(SIDEBAR_BOTTOM_ORDER, b.item.key) || a.index - b.index)
    .map(entry => entry.item);
  const bandOf = key => {
    const hit = NAV_BANDS.find(band => band.keys.includes(key));
    return hit ? hit.label : 'المتابعة';
  };
  const bands = [];
  main.forEach(item => {
    const label = bandOf(item.key);
    const last = bands[bands.length - 1];
    if (last && last.label === label) last.items.push(item);
    else bands.push({ label, items: [item] });
  });
  const bandHtml = bands.map(band => `
    <div class="nav-band">
      <div class="nav-band-label">${band.label}</div>
      ${band.items.map(row).join('')}
    </div>`).join('');
  return `${main.length ? `<div class="nav-section nav-section-main">${bandHtml}</div>` : ''}
    ${bottom.length ? `<div class="nav-section nav-section-bottom"><div class="nav-band-label">التقارير والحساب</div>${bottom.map(row).join('')}</div>` : ''}`;
}

/* مسار الشاشة المفتوحة من نفس قائمة الدور، بلا أسماء تخالف السايدبار. */
function navBreadcrumbHtml() {
  if (typeof State === 'undefined' || State.currentPage !== 'dashboard' || !State.currentUser) return '';
  const nav = currentRoleNav();
  if (!nav.length) return '';
  const group = nav.find(item => item.key === State.getTab()) || nav[0];
  if (!group) return '';
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value || ''));
  const labelOf = item => SIDEBAR_OVERVIEW_LABELS[item.key] || SIDEBAR_LABELS[item.key] || item.label;
  const parts = [labelOf(group)];
  const tabs = Array.isArray(group.tabs) ? group.tabs : [];
  const tabKey = tabs.length ? State.getDashTab(`${group.key}_tab`, tabs[0].key) : '';
  const tab = tabs.find(item => item.key === tabKey);
  if (tab && tabs.length > 1) parts.push(tab.label);
  const subs = Array.isArray(tab?.subTabs) ? tab.subTabs : [];
  const subKey = subs.length ? State.getDashTab(`${group.key}_${tabKey}_sub`, subs[0].key) : '';
  const sub = subs.find(item => item.key === subKey);
  if (sub) parts.push(sub.label);
  if (parts.length < 2) return '';
  return `<nav class="breadcrumbs" aria-label="مسار التنقل">${parts.map((part, index) => (
    index === parts.length - 1
      ? `<span aria-current="page">${esc(part)}</span>`
      : `<span>${esc(part)}</span>`
  )).join('<span class="bc-sep" aria-hidden="true">‹</span>')}</nav>`;
}

function currentRoleNav() {
  const user = typeof State !== 'undefined' ? State.currentUser : null;
  if (!user) return [];
  if (user.type === 'student') return STUDENT_NAV;
  if (user.type === 'servant') return typeof buildServantNav === 'function' ? buildServantNav(user.data) : [];
  if (user.type !== 'admin') return [];
  const uData = user.data;
  const isDev = Helpers.isDeveloper(user);
  const isPriest = !isDev && Helpers.isFatherPriest(uData);
  const isManager = !isDev && !isPriest && (Helpers.isServiceManager(uData) || user.role === 'assistant_service_manager' || uData?.role === 'assistant_service_manager');
  const managerNav = typeof serviceManagerVisibleNav === 'function' ? serviceManagerVisibleNav(uData) : SERVICE_MANAGER_NAV;
  const navDef = isPriest ? PRIEST_NAV : (isManager ? managerNav : ADMIN_NAV);
  return withControlWorkFirst(navDef.filter(item => {
    if (item.key === 'developer_panel') return isDev;
    if (isPriest || isManager) return true;
    if (item.key === 'system') return isDev || Helpers.canManageSystem(uData);
    if (item.key === 'reports') return Helpers.canPrintReports(uData);
    if (item.key === 'servants_group') return Helpers.canManageServants(uData) || Helpers.canManageRoleAssignments(uData) || Helpers.canRecordServantAttendance(uData);
    return true;
  }), user);
}

/* الكنترول يبقى على نفس البنود والصلاحيات، وتُقدَّم شاشات الدرجات في القائمة فقط.
   النسخة جديدة حتى لا يتغير ترتيب ADMIN_NAV لباقي الأدوار. */
function withControlWorkFirst(nav, user) {
  const data = user?.data || null;
  if (!Array.isArray(nav) || !user || typeof Helpers === 'undefined') return nav;
  if (Helpers.isDeveloper(user) || Helpers.isFatherPriest(data) || Helpers.isServiceManager(data)) return nav;
  const role = String(user.role || data?.role || '');
  const control = Helpers.isMainControl(data) || Helpers.isAdminControl(data) || role === 'main_control' || role === 'admin_control';
  if (!control) return nav;
  const order = ['exams', 'term_performance', 'term_standing', 'coursework', 'attendance', 'spiritual', 'students_data'];
  const rank = key => {
    const index = order.indexOf(key);
    return index === -1 ? order.length : index;
  };
  return nav.map(item => {
    if (!Array.isArray(item.tabs)) return item;
    return {
      ...item,
      tabs: item.tabs.map(tab => (
        Array.isArray(tab.subTabs)
          ? { ...tab, subTabs: [...tab.subTabs].sort((a, b) => rank(a.key) - rank(b.key)) }
          : tab
      ))
    };
  });
}

/* مجموعة واحدة مفتوحة في القائمة: فتح «الخدام» يقفل «الدارسون». */
function toggleNavGroup(key) {
  if (typeof State === 'undefined') return;
  /* State.setTab قد يرسم جسم التبويب وحده (لوحة الكاهن والأمين)، فلا يُعاد بناء
     السايدبار معه. نرسمه هنا صريحًا حتى تفتح المجموعة الجديدة وتُقفل السابقة. */
  if (State.openNavGroup === key) {
    State.openNavGroup = '';
    if (typeof buildSidebar === 'function') buildSidebar();
    return;
  }
  State.openNavGroup = key;
  State.setTab(key);
  if (typeof buildSidebar === 'function') buildSidebar();
}

/* بند فرعي: نفس مسار الشريطة داخل الشاشة، فلا تنقلان إلى مكانين مختلفين. */
function openNavSub(group, tab, sub) {
  if (typeof State === 'undefined') return;
  State.openNavGroup = group;
  if (State.setDashTab) {
    State.setDashTab(`${group}_tab`, tab);
    if (sub) State.setDashTab(`${group}_${tab}_sub`, sub);
  }
  State.setTab(group);
  if (typeof buildSidebar === 'function') buildSidebar();
}

function buildSidebar() {
  const nav = document.getElementById('sideNav');
  const sidebar = document.getElementById('sidebar');
  const user = State.currentUser;
  if (!user) { sidebar.classList.add('hidden'); return; }
  sidebar.classList.remove('hidden');
  /* نفس القائمة التي يُبنى منها مسار الشاشة، حتى لا يختلف السايدبار عن المسار. */
  const html = renderRoleSidebar(currentRoleNav(), State.getTab());
  nav.innerHTML = html;
  nav.querySelectorAll('.nav-item').forEach(el => {
    if (el.classList.contains('nav-parent')) return; /* للوالد معالجه الخاص (فتح/قفل) */
    el.onclick = () => {
      if (el.dataset.tab) {
        if (el.dataset.sub) State.activeTab[`${State.currentPage}__${el.dataset.tab}_tab`] = el.dataset.sub;
        State.activeTab[State.currentPage] = el.dataset.tab;
      }
      State.setPage(el.dataset.page);
      if (window.innerWidth <= 1024) {
        State.sidebarOpen = false;
        document.getElementById('sidebar').classList.remove('open');
      }
    };
  });
}

function buildMobileBottomNav() {
  const bar = document.getElementById('mobileBottomNav');
  if (!bar) return;
  const user = State.currentUser;
  const showBar = Boolean(user && State.currentPage === 'dashboard');
  if (!showBar) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    document.body.classList.remove('has-mobile-nav');
    return;
  }
  const activeTab = State.getTab();
  const activeSub = State.getDashTab('students_group_active_students_sub', '');
  let items = [];
  if (user.type === 'student') {
    const openTasksCount = (Array.isArray(AppData?.tasks) ? AppData.tasks : []).filter(t => t && t.status === 'published').length;
    items = [
      { tab: 'overview', icon: '🏠', label: 'لوحة التحكم', active: !activeTab || activeTab === 'overview' || activeTab === 'home', badge: openTasksCount },
      { tab: 'attendance', icon: '📋', label: 'الحضور', active: activeTab === 'attendance' },
      { tab: 'coursework', icon: '📝', label: 'أعمال السنة', active: activeTab === 'coursework' || activeTab === 'grades' },
      { tab: 'spiritualNote', icon: '📔', label: 'النوتة الروحية', active: activeTab === 'spiritualNote' }
    ];
  } else if (user.type === 'servant') {
    const s = user.data || {};
    const canAtt = Helpers.canEditAttendance(s) || Helpers.hasMatrixPermission(s, 'attendance', 'view');
    const canSpirit = Helpers.canAddVisitationNotes(s) || Helpers.hasMatrixPermission(s, 'spiritualNotes', 'view');
    const canRep = Helpers.canPrintReports(s);
    items = [
      { tab: 'students_group', dashTab: 'active_students', sub: 'students_data', icon: '👥', label: 'الدارسون', active: (!activeTab || activeTab === 'students_group') && (!activeSub || activeSub === 'students_data') }
    ];
    if (canAtt) items.push({ tab: 'students_group', dashTab: 'active_students', sub: 'attendance', icon: '📋', label: 'الحضور', active: activeTab === 'students_group' && activeSub === 'attendance' });
    if (canSpirit) items.push({ tab: 'students_group', dashTab: 'active_students', sub: 'spiritual', icon: '📔', label: 'النوتة الروحية', active: activeTab === 'students_group' && activeSub === 'spiritual' });
    if (canRep) items.push({ tab: 'reports', icon: '🖨️', label: 'التقارير', active: activeTab === 'reports' });
    if (items.length < 4) items.push({ tab: 'account', icon: '🔑', label: 'حسابي', active: activeTab === 'account' });
  } else if (user.type === 'admin') {
    const isDev = Helpers.isDeveloper(user);
    const isPriest = !isDev && Helpers.isFatherPriest(user.data);
    const isManager = !isDev && !isPriest && (Helpers.isServiceManager(user.data) || user.role === 'assistant_service_manager' || user.data?.role === 'assistant_service_manager');
    if (isPriest) {
      const pendingApprovals = typeof ApprovalCenter !== 'undefined'
        ? ApprovalCenter.getPendingRequests().length
        : (AppData?.authorizationRequests || []).filter(r => ['pending', 'submitted', 'under_review'].includes(r.status)).length;
      items = [
        { tab: 'priest_overview', icon: '⛪', label: 'الملخص', active: !activeTab || activeTab === 'priest_overview' },
        { tab: 'approvals', icon: '✅', label: 'الاعتمادات', active: activeTab === 'approvals', badge: pendingApprovals },
        { tab: 'exceptions', icon: '⚠️', label: 'الحالات', active: activeTab === 'exceptions' },
        { tab: 'decisions_log', icon: '📜', label: 'التقارير', active: activeTab === 'decisions_log' }
      ];
    } else if (isManager) {
      const openTasksCount = (Array.isArray(AppData?.tasks) ? AppData.tasks : []).filter(t => !['completed', 'cancelled', 'archived'].includes(t.status)).length;
      items = [
        { tab: 'manager_overview', icon: '📊', label: 'الملخص', active: !activeTab || activeTab === 'manager_overview' },
        { tab: 'students_group', icon: '👨‍🎓', label: 'الدارسون', active: activeTab === 'students_group' },
        { tab: 'cases_tasks', icon: '📌', label: 'الحالات', active: activeTab === 'cases_tasks', badge: openTasksCount },
        { tab: 're_enrollment', icon: '🔄', label: 'إعادة القيد', active: activeTab === 're_enrollment' }
      ];
    } else {
      const uData = user.data || {};
      items = [
        { tab: 'students_group', icon: '📊', label: 'التحكم', active: !activeTab || activeTab === 'students_group' }
      ];
      if (Helpers.canPrintReports(uData) || isDev || user.role === 'admin') {
        items.push({ tab: 'reports', icon: '🖨️', label: 'التقارير', active: activeTab === 'reports' });
      }
      if (Helpers.canManageSystem(uData) || isDev || user.role === 'admin') {
        items.push({ tab: 'system', icon: '⚙️', label: 'النظام', active: activeTab === 'system' });
      }
      if (isDev) {
        items.push({ tab: 'developer_panel', icon: '🛠️', label: 'المطور', active: activeTab === 'developer_panel' });
      }
    }
  }
  bar.innerHTML = `
    ${items.slice(0, 4).map(item => `
      <button type="button" class="mobile-nav-btn ${item.active ? 'active' : ''}"
        data-tab="${item.tab}" ${item.dashTab ? `data-dash="${item.dashTab}"` : ''} ${item.sub ? `data-sub="${item.sub}"` : ''}>
        <span class="mobile-nav-icon">${item.icon}${item.badge > 0 ? `<span class="mobile-nav-badge">${item.badge > 99 ? '99+' : item.badge}</span>` : ''}</span>
        <span class="mobile-nav-label">${item.label}</span>
      </button>
    `).join('')}
    <button type="button" class="mobile-nav-btn" onclick="toggleSidebar()">
      <span class="mobile-nav-icon">☰</span>
      <span class="mobile-nav-label">المزيد</span>
    </button>
  `;
  bar.querySelectorAll('button[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.dash) State.activeTab[`${State.currentPage}__${btn.dataset.tab}_tab`] = btn.dataset.dash;
      if (btn.dataset.sub && btn.dataset.dash) State.activeTab[`${State.currentPage}__${btn.dataset.tab}_${btn.dataset.dash}_sub`] = btn.dataset.sub;
      State.setTab(btn.dataset.tab);
      State.sidebarOpen = false;
      document.getElementById('sidebar')?.classList.remove('open');
    });
  });
  bar.classList.remove('hidden');
  document.body.classList.add('has-mobile-nav');
}

/* اسم تبويب من الشريط القديم (approvals، exceptions، decisions_log، cases_tasks)
   يُترجم إلى موضعه في الشريط الجديد: المجموعة والتبويب والتبويب الفرعي.
   الشاشات تنادي State.setTab بهذه الأسماء، وبلا ترجمة كان التبديل يقع على الرئيسية
   بلا أثر: الزر يبدو ميتًا ولا رسالة خطأ. */
function resolveNavTarget(nav, key) {
  if (!key) return null;
  const groups = Array.isArray(nav) ? nav : [];
  const group = groups.find(item => item.key === key);
  if (group) return { group: group.key, tab: null, sub: null };
  for (const item of groups) {
    for (const tab of (item.tabs || [])) {
      if (tab.key === key) return { group: item.key, tab: tab.key, sub: null };
      for (const sub of (tab.subTabs || [])) {
        if (sub.key === key) return { group: item.key, tab: tab.key, sub: sub.key };
      }
    }
  }
  return null;
}

/* يثبّت الموضع المترجَم في حالة اللوحة، فتظهر الحبّة النشطة والشاشة الصحيحة معًا. */
function applyNavTarget(target) {
  if (!target || !target.group || typeof State === 'undefined') return;
  State.activeTab[State.currentPage] = target.group;
  if (target.tab) State.activeTab[`${State.currentPage}__${target.group}_tab`] = target.tab;
  if (target.sub && target.tab) State.activeTab[`${State.currentPage}__${target.group}_${target.tab}_sub`] = target.sub;
}

/* قراءة فشلت ≠ لا بيانات: يُقال ذلك صراحةً فوق الشاشة، فالصفر والفارغ هنا ليسا حكمًا.
   الدالة واحدة، فيقول كل دور الكلمة نفسها. */
function dataLoadBannerHtml() {
  /* فشل القراءة يُعلَن حتى لو ظنّ التطبيق أنه غير متصل: رفض القراءة ليس دليلًا
     على انقطاع الشبكة، وكان شرط isOnline يمحو الشريط فيبقى الصفر بلا تفسير. */
  const failed = (typeof ConnectionState !== 'undefined' && ConnectionState.readFailed);
  const limited = (typeof AppData !== 'undefined' && Array.isArray(AppData.limitedParts)) ? AppData.limitedParts : [];
  if (!failed && !limited.length) return '';
  /* الأجزاء بالاسم: «تعذر التحميل» جملة لا تقول أي شاشة تعتمد على الكاش.
     ما لم يُمنح للدور أصلًا يُقال بلفظه، لا كأنه فشل شبكة. */
  const failedParts = (typeof AppData !== 'undefined' && Array.isArray(AppData.failedParts)) ? AppData.failedParts : [];
  const failedLine = failed
    ? `<strong>⚠️ تعذر تحميل البيانات من الخادم${failedParts.length ? ` (${failedParts.join('، ')})` : ''}.</strong> ما تراه الآن من آخر نسخة محفوظة على هذا الجهاز؛ والشاشة الفارغة أو الأصفار معناها أن القراءة فشلت، لا أن البيانات غير موجودة. تحقق من الاتصال ومن أي مانع يمنع الوصول إلى قاعدة البيانات.`
    : '';
  const limitedLine = limited.length
    ? `${failed ? ' ' : '<strong>⚠️ '}نطاق دورك لا يشمل: ${limited.join('، ')}${failed ? '' : '.'}</strong>${failed ? '' : ' ما يظهر منها فارغًا أو صفرًا سببه أن الصلاحية لم تُمنح، لا أن البيانات غير موجودة.'}`
    : '';
  return `<div class="data-alert mb-2" role="status">
    <div class="data-alert-body">${failedLine}${failedLine && limitedLine ? '<br>' : ''}${limitedLine}</div>
    <button type="button" class="btn btn-outline btn-sm" onclick="location.reload()">إعادة المحاولة</button>
  </div>`;
}

function renderApp() {
  const app = document.getElementById('appContainer');
  const navLogin = document.getElementById('navLoginBtn');
  const navDash = document.getElementById('navDashBtn');
  const navLogoutTop = document.getElementById('navLogoutTop');
  const user = State.currentUser;
  /* حساب داخل لا يُعرض عليه فورم الدخول: كان الهيدر يقول مسجَّل والجسم يعرض الفورم،
     ولا طريق للخروج إلا تسجيل خروج ودخول. الشاشتان تُقرأان من حالة واحدة. */
  if (user && State.currentPage === 'login') State.currentPage = 'dashboard';
  if (navDash) navDash.classList.toggle('hidden', !user);
  if (navLogoutTop) navLogoutTop.classList.toggle('hidden', !user);
  if (user) {
    navLogin.classList.add('hidden');
    if (typeof AppShell !== 'undefined') {
      const currentTab = State.getTab();
      if (currentTab && !AppShell.canAccessTab(user, currentTab)) {
        delete State.activeTab[State.currentPage];
      }
    }
  } else {
    navLogin.classList.remove('hidden');
  }
  if (typeof AppShell !== 'undefined') AppShell.renderHeaderUserTools(user);
  buildSidebar();
  buildMobileBottomNav();
  document.querySelectorAll('#mainNav button[data-page]').forEach(b => b.classList.remove('active'));
  const active = document.querySelector(`#mainNav button[data-page="${State.currentPage}"]`);
  if (active) active.classList.add('active');
  switch (State.currentPage) {
    case 'home': app.innerHTML = renderHome(); document.getElementById('sidebar').classList.add('hidden'); break;
    case 'login':
      app.innerHTML = renderLogin();
      document.getElementById('sidebar').classList.add('hidden');
      document.querySelectorAll('#loginTabs button').forEach(btn => btn.addEventListener('click', function() { switchLoginTab(this.dataset.role); }));
      break;
    case 'dashboard':
      if (!user) { State.setPage('login'); return; }
      if (typeof SystemConfig !== 'undefined' && SystemConfig.isMaintenanceMode() && !Helpers.isDeveloper(user)) {
        const msg = Helpers.escapeHtml(SystemConfig.runtimeControls().maintenanceMode?.message || 'النظام في وضع الصيانة حالياً، يرجى المحاولة لاحقاً.');
        app.innerHTML = `<div class="card" style="max-width:640px;margin:2rem auto;text-align:center"><div class="card-title">🛠️ النظام تحت الصيانة</div><div class="gold-line"></div><div class="warn-msg">${msg}</div><p class="text-muted mt-2">الوصول التشغيلي متوقف مؤقتاً لحين انتهاء أعمال الصيانة من قِبل مطور النظام.</p></div>`;
        break;
      }
      const dataLoadBanner = dataLoadBannerHtml();
      const readOnlyBanner = (typeof SystemConfig !== 'undefined' && SystemConfig.isReadOnlyMode())
        ? `<div class="warn-msg mb-2">🔒 <strong>وضع القراءة فقط مفعّل:</strong> ${Helpers.escapeHtml(SystemConfig.runtimeControls().readOnlyMode?.message || 'لا يمكن حفظ تعديلات جديدة حالياً.')}${Helpers.isDeveloper(user) ? ' (معفي بصلاحية المطور)' : ''}</div>`
        : '';
      try {
        if (user.type === 'student') {
          app.innerHTML = readOnlyBanner + dataLoadBanner + renderStudentDashboard();
          document.querySelectorAll('#studentTabs button').forEach(btn => btn.addEventListener('click', function() { State.setTab(this.dataset.tab); }));
        } else if (user.type === 'servant') {
          app.innerHTML = readOnlyBanner + dataLoadBanner + renderServantDashboard();
        } else if (user.type === 'admin') {
          const isDev = Helpers.isDeveloper(user);
          if (!isDev && Helpers.isFatherPriest(user.data) && typeof renderPriestDashboard === 'function') {
            app.innerHTML = readOnlyBanner + dataLoadBanner + renderPriestDashboard();
          } else if (!isDev && (Helpers.isServiceManager(user.data) || user.role === 'assistant_service_manager' || user.data?.role === 'assistant_service_manager') && typeof renderServiceManagerDashboard === 'function') {
            app.innerHTML = readOnlyBanner + dataLoadBanner + renderServiceManagerDashboard();
          } else {
            app.innerHTML = readOnlyBanner + dataLoadBanner + renderAdminDashboard();
          }
        }
      } catch (renderErr) {
        console.error('Dashboard render error:', renderErr);
        app.innerHTML = typeof AppShell !== 'undefined'
          ? AppShell.renderErrorState({ title: 'تعذّر عرض لوحة التحكم', message: 'تعذّر تحميل اللوحة الآن. أعد المحاولة، وإن تكرر الأمر أبلغ مسؤول النظام.', detail: renderErr?.message || String(renderErr) })
          : `<div class="warn-msg">${Helpers.escapeHtml(renderErr?.message || 'حدث خطأ')}</div>`;
      }
      break;
    default: app.innerHTML = renderHome();
  }
  /* كارت الترحيب أول عنصر في محتوى الشاشة بعد الدخول (لا شريط فوق التخطيط). */
  if (user && State.currentPage === 'dashboard' && typeof AppShell !== 'undefined'
    && typeof AppShell.renderWelcomeCard === 'function' && !document.getElementById('welcomeCard')) {
    app.insertAdjacentHTML('afterbegin', AppShell.renderWelcomeCard(user));
    if (typeof AppShell.renderHeaderGreeting === 'function') AppShell.renderHeaderGreeting(user);
  }
  /* أي إيموجي في نص مرسوم يتحول SVG بعد الرسم: لا مربع فارغ على جهاز بلا خط إيموجي.
     بعض الشاشات تُكمل رسمها بعد إعادة الرسم (بيانات أو أجزاء مؤجلة)، فالمسح يُعاد
     مرة ثانية بعد لحظة قصيرة. */
  if (typeof sweepEmojiIcons === 'function') {
    sweepEmojiIcons(document.body);
    watchEmojiIcons();
  }
  document.querySelectorAll('#mainNav button[data-page]').forEach(btn => {
    btn.addEventListener('click', function() { State.setPage(this.dataset.page); });
  });
  labelTablesForPhone();
}

/* على الهاتف يتحول كل جدول إلى كروت: اسم العمود يصير تسمية الخلية،
   فلا يبقى جدول بعرض ٦٠٠ داخل سكرول أفقي ولا عمود مقصوص. */
function labelTablesForPhone() {
  /* التسميات والعرض مسؤولية وحدة واحدة (utils/phone-tables.js) تعمل على 768 وأقل،
     عند الرسم وعند كل تغيير في الشاشة وعند تغيير العرض، فلا يبقى جدول بلا تسمية. */
  if (typeof window !== 'undefined' && window.PhoneTables) { window.PhoneTables.label(document); return; }
  if (typeof window === 'undefined' || window.innerWidth > 768) return;
  document.querySelectorAll('.table-wrap table').forEach(table => {
    table.classList.add('table-responsive-cards');
    const heads = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim());
    if (!heads.length) return;
    [...table.querySelectorAll('tbody tr')].forEach(row => {
      [...row.children].forEach((cell, index) => {
        if (!cell.dataset.label && heads[index]) cell.dataset.label = heads[index];
      });
    });
  });
}

