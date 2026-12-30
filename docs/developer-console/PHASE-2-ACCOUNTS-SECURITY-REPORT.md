# تقرير المرحلة الثانية — الحسابات والأمان (`PHASE-2-ACCOUNTS-SECURITY-REPORT.md`)

**المشروع:** نظام خدمة إعداد الخدام — كنيسة السيدة العذراء ومار يوحنا الحبيب - فيصل  
**معرف مشروع Firebase:** `khodam-app-39d79`  
**الإصدار الموحد:** `2.0.0` (`Smart-DEV Console 2.0`)  
**حالة التنفيذ:** قراءة وفحص فقط — دون أي تعديل على بيانات الإنتاج أو حساباته، ودون أي حذف أو تعطيل تلقائي.

---

## 1. جرد الحسابات ومطابقة Auth مع Firestore

- تم بناء أداة الفحص المحلية الموثوقة (وضع القراءة فقط بالكامل) في:
  `scripts/developer/audit-auth-firestore.mjs` (وتُشغّل عبر `FIREBASE_PROJECT_CONFIRM=khodam-app-39d79 npm run dev:audit-auth`).
- **آلية العمل:**
  1. تسرد الأداة جميع مستخدمي Firebase Authentication عبر Admin SDK (`auth.listUsers(1000)` مع `pageToken`).
  2. تقرأ مجموعات Firestore: `users`, `students`, `graduates`, `servants`, `priest`, `admins`, `dev`, `DEV`.
  3. تنفّذ دالة المطابقة النقية `reconcileAuthAndFirestore(...)` دون أي عمليات كتابة أو حذف.
  4. تحفظ التقرير محلياً في `backup-data/auth_firestore_audit_<timestamp>.json` (مستبعد من Hosting عبر `firebase.json`) دون تخزين أي كلمات مرور أو أسرار.
  5. يمكن للمطور استعراض ملف التقرير من تبويب **إدارة الحسابات (`accounts`)** في لوحة المطور دون وضع أي مفاتيح Admin SDK داخل `public/`.

---

## 2. الحسابات السليمة والمشكلات المكتشفة

> *ملاحظة:* التزاماً بشرط عدم الاتصال بقاعدة الإنتاج أو تعديلها أثناء الفحص، لم تُستخرج بيانات الإنتاج الحية في هذا التقرير؛ بل تم التحقق من منطق الجرد والمطابقة على بيانات اختبارية شاملة في `tests/developer/phase2-accounts-security.test.cjs`، بينما تشغيله على الإنتاج يتم محلياً عبر `npm run dev:audit-auth`.

**ما تصنّفه الأداة تلقائياً:**
- **الحسابات السليمة (`healthyAccounts`):** حساب Auth مفعّل + وثيقة `users/{uid}` نشطة ومطابقة في البريد والدور + ملف دور مطابق في `priest` / `admins` / `servants` / `students` / `graduates` / `dev` + حماية حساب المطور الأساسي `DAmrJtgAWnfFhDTMjonkm939Z0S2`.
- **المشكلات التي تكتشفها الأداة وتشرح أثرها:**
  - `AUTH_WITHOUT_USER_DOC`: حساب Auth بدون وثيقة `users/{uid}`.
  - `USER_DOC_WITHOUT_AUTH`: وثيقة `users/{uid}` بدون حساب Auth مقابل.
  - `AUTH_DISABLED_FIRESTORE_ACTIVE` / `AUTH_ENABLED_FIRESTORE_INACTIVE`: تعارض حالة التفعيل بين Auth وFirestore.
  - `EMAIL_MISMATCH`: اختلاف البريد بين Auth و`users/{uid}`.
  - `MISSING_ROLE_PROFILE` / `ROLE_PROFILE_UID_MISMATCH`: غياب ملف الدور أو تعارض `uid` داخله.
  - `DUPLICATE_AUTH_EMAIL` / `DUPLICATE_USERS_EMAIL`: تكرار البريد الإلكتروني.
  - `PRIMARY_DEVELOPER_PROTECTION_INCOMPLETE`: تنبيه حرج إذا نقص سجل حماية `DAmrJtgAWnfFhDTMjonkm939Z0S2`.

---

## 3. مصفوفة الصلاحيات حسب الأدوار (`ROLE_PRESETS`)

المصدر المرجعي في `public/js/core/constants.js`، وتُعرض مباشرة في تبويب **الأمان والصلاحيات (`security`)**:

| الدور | الصلاحيات الافتراضية |
|---|---|
| `priest` | `view`, `create`, `edit`, `archive`, `approve`, `export`, `manageUsers`, `manageSettings`, `managePermissions`, `viewAuditLog` |
| `service_manager` | `view`, `create`, `edit`, `approve`, `export`, `manageUsers`, `manageSettings`, `managePermissions`, `viewAuditLog` |
| `assistant_service_manager` | `view`, `create`, `edit`, `export`, `manageSettings` |
| `service_supervisor` | `view`, `create`, `edit`, `approve`, `export` |
| `main_control` | `view`, `create`, `edit`, `approve`, `export` |
| `attendance_supervisor` | `view`, `create`, `edit`, `export` |
| `spiritual_supervisor` | `view`, `create`, `edit`, `approve` |
| `curriculum_supervisor` | `view`, `create`, `edit`, `export` |
| `admin_control` | `view`, `create`, `edit`, `export` |
| `class_supervisor` / `subject_teacher` / `assistant` | `view`, `create`, `edit` |
| `monitor` / `servant` / `student` | `view` |

---

## 4. نتائج محاكاة الصلاحيات (`Permission Simulator`)

تم بناء المحاكي في `public/js/services/developer/developer-security.service.js` (`DeveloperSecurityService.simulatePermission`) وربطه بتبويب **الأمان والصلاحيات** في `developer-panel.js` مع إعادة استخدام `AuthorizationEngine`، مع التنبيه الدائم بأنه **أداة اختبار وشرح ومراجعة فقط وليس بديلاً عن Firestore Security Rules**.

**حالات السماح والمنع المختبرة فعلياً ومطابقتها مع قواعد Firestore على Emulator:**
1. **المطور (`developer`):**
   - `system / manageSettings` -> **ALLOW** (يطابق سماح `isDeveloperV2()` في `settings/main`).
   - `grades / approve` -> **DENY** (`developer_policy_boundary`: المطور لا يعتمد نتائج الدارسين).
2. **النسخ الاحتياطي (`backup`):**
   - `priest` بدون تفويض ساري في `backupDelegations` -> **DENY** (`backup_delegation_missing`).
   - `priest` بتفويض `active` و`canCreateFull: true` ضمن المدة -> **ALLOW** (`backup_delegation_active`)، متطابق مع اختبار قواعد Emulator الخاص بـ `backupDelegations`.
3. **التكليفات الزمنية والنطاق (`authorizationAssignments`):**
   - `attendance_supervisor` على `attendance / edit` ضمن فصله المسند (`السنة الأولى - A`) -> **ALLOW**.
   - نفس الخادم على فصل غير مسند (`السنة الثانية - B`) -> **DENY**، متطابق مع اختبار `attendance recorder scope is enforced against the student class` على Emulator.
4. **الدارس (`student`):**
   - عرض بيانات دارس آخر (`targetStudentUid != uid`) -> **DENY** (`student_cross_access_denied`).

---

## 5. مراجعة الجلسات والتفويضات (`Session & Delegation Audit`)

تتم عبر `DeveloperSecurityService.auditSessionsAndAuthorizations(...)` بوضع القراءة فقط:
- **`activeSessions`:** رصد الجلسات القديمة (`lastSeen` أقدم من 24 ساعة مع `isActive !== false`)، والجلسات ناقصة `uid`/`userRole`، وتعدد الجلسات النشطة لنفس `uid`.
- **`authorizationAssignments` و`backupDelegations`:** حصر السجلات النشطة مقابل المنتهية زمنياً التي ما زالت تحمل `status: 'active'`.
- **`sensitiveAuditLogs` و`logs`:** رصد العمليات الحساسة ومحاولات الوصول المرفوضة أو الفاشلة (`denied`, `failed`, `unauthorized`, `مرفوض`, `غير مصرح`).

---

## 6. قائمة الإصلاحات المقترحة (معاينة Dry-run فقط — دون تنفيذ)

1. **إغلاق الجلسات القديمة (`fix_stale_sessions`):**
   - **المشكلة:** وجود جلسات في `activeSessions` لم تُحدّث منذ أكثر من 24 ساعة وما زالت `isActive: true`.
   - **الأثر:** ظهور مستخدمين غير متصلين كمتصلين في شاشة المراقبة.
   - **خطة الإصلاح وDry-run:** تحديث `isActive: false` فقط للجلسات التي تجاوزت المهلة دون مساس بأي حساب (تعديل حالة غير مدمر بعد موافقة المطور).
2. **تحديث حالة التكليفات/التفويضات المنتهية (`fix_expired_delegations`):**
   - **المشكلة:** انتهاء المدة الزمنية لتكليف أو تفويض نسخ مع بقاء الحقل `status: 'active'`.
   - **الأثر:** قواعد السيرفر تحجب المنتهي تلقائياً، لكن تحديث الحالة يمنع التباس القوائم الإدارية.
   - **خطة الإصلاح وDry-run:** تحويل `status` إلى `expired` للسجلات المنتهية فقط (دون حذف).
3. **معالجة نتائج جرد `Auth ↔ Firestore`:**
   - **المشكلة:** أي حسابات يتيمة أو تعارض UID يظهر في مخرجات `npm run dev:audit-auth`.
   - **الأثر:** تعذر الدخول أو تضارب الصلاحيات.
   - **خطة الإصلاح وDry-run:** مراجعة التقرير المحلي، ثم تشغيل أداة المطابقة المحدودة النطاق لكل حالة بعد موافقة المطور الصريحة، دون أي حذف تلقائي.

---

## 7. نتائج الاختبارات الفعلية

| مجموعة الاختبار | الإجمالي | الناجح | الفاشل | المتجاوز |
|---|---:|---:|---:|---:|
| `npm test` (الاختبارات الوحدوية شاملة `phase2-accounts-security.test.cjs`) | 91 | 91 | 0 | 0 |
| `npm run test:rules` (اختبارات Firestore Rules على Emulator `demo-khodam-app`) | 21 | 21 | 0 | 0 |

- كما نجح فحص البناء النحوي (`node --check`) لجميع ملفات المرحلة 2.

---

## 8. قائمة الملفات المعدلة والمنشأة في المرحلة 2

- **ملفات مُنشأة:**
  - `scripts/developer/audit-auth-firestore.mjs`
  - `public/js/services/developer/developer-security.service.js`
  - `tests/developer/phase2-accounts-security.test.cjs`
  - `docs/developer-console/PHASE-2-ACCOUNTS-SECURITY-REPORT.md`
- **ملفات معدّلة:**
  - `package.json` (إضافة `dev:audit-auth` وربط `phase2-accounts-security.test.cjs` في `test`)
  - `public/js/loader.js` (تسجيل `developer-security.service.js`)
  - `public/js/modules/developer-panel.js` (دمج فحص الحسابات وربط تقرير جرد Auth المحلي في `accounts`، وإضافة `Permission Simulator` ومصفوفة الأدوار وتدقيق الجلسات والتفويضات في `security`)
