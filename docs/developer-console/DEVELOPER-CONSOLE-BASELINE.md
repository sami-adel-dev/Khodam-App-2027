# تقرير خط الأساس — Smart-DEV Console (المرحلة 0)

**المشروع:** نظام خدمة إعداد الخدام — كنيسة السيدة العذراء ومار يوحنا الحبيب - فيصل  
**معرف مشروع Firebase:** `khodam-app-39d79`  
**المرجع:** `Smart-DEV-Console-Developer-Edition-2.0-Specification.md` (القسم 12 — المرحلة 0)  
**حالة التنفيذ:** فحص وتوثيق فقط — دون أي تعديل على قاعدة الإنتاج أو كود التشغيل.

---

## 1. جرد لوحة المطور الحالية وخدماتها

### 1.1 واجهة لوحة المطور (`public/js/modules/developer-panel.js`)
تعمل اللوحة حالياً كوحدة مستقلة محمية بـ `Helpers.isDeveloper(State.currentUser)` (في `public/js/utils/helpers.js`، تتحقق من `role`/`roles` بقيم `dev` أو `developer`)، وتضم 9 تبويبات في `DEVELOPER_SECTIONS`:

| الترتيب | المفتاح الحالي | العنوان الحالي | الوظيفة الحالية |
|---|---|---|---|
| 1 | `summary` | ملخص النظام | عرض `projectId`، عدد الآباء الكهنة، التفويضات الفعالة، الدارسين، الخدام، بيانات المطور الحالي، وآخر نسخة احتياطية في الجلسة (`State.lastBackupMeta`) |
| 2 | `priests` | إدارة الآباء الكهنة | عرض وإدارة حسابات الآباء الكهنة (`AppData.priests` + `AppData.admins` بدور `priest`) |
| 3 | `delegations` | تفويضات النسخ والاستعادة | عرض وإنشاء وتقييد تفويضات `backupDelegations` |
| 4 | `backup` | النسخ الاحتياطي | تشغيل النسخ الكامل والجزئي عبر `BackupRestore` |
| 5 | `restore` | استعادة واستكمال البيانات | استعادة JSON، وتنزيل واستيراد قالب Excel (17 عموداً) لاستكمال بيانات الدارسين |
| 6 | `delete_students` | حذف بيانات الدارسين | واجهة تنسيق نطاق الحذف مع توليد/توجيه لأداة CLI محلية |
| 7 | `delete_servants` | حذف بيانات الخدام | واجهة تنسيق نطاق الحذف/الأرشفة مع توليد/توجيه لأداة CLI محلية |
| 8 | `reset_system` | إعادة ضبط النظام | واجهة تحذير وتوجيه لسكربت إعادة الضبط المحلي |
| 9 | `audit` | سجل العمليات الحساسة | عرض سجلات `sensitiveAuditLogs` |

### 1.2 الوحدات والخدمات المساندة الموجودة فعلياً
- `public/js/modules/backup-restore.js`: النسخ الاحتياطي الكامل/الجزئي (JSON + SHA-256)، `validateBackupPayload`، `executeRestore` (`merge` / `replace`)، `getEffectiveBackupDelegation`، واستكمال الدارسين من Excel.
- `public/js/core/system-config.js`: الإعدادات المركزية (`SYSTEM_CONFIG_DEFAULTS`) ومخزن `AppData.settings` مع لقطات الترم التاريخية (`termSnapshots`).
- `public/js/ui/admin-dashboard.js`: تبويبات «إدارة النظام» (`renderSystemManagement`: `term`, `curriculum`, `coursework`, `policies`, `general`, `report_access`, `backup`).
- `public/js/engines/authorization.engine.js`: محرك إسقاط الصلاحيات والتكليفات (`authorizations`, `authorizationAssignments`, `authorizationRequests`, `finalApprovalDelegations`).
- `public/js/services/session.service.js`: تتبع الجلسات النشطة (`activeSessions`).
- `public/js/core/constants.js`: تعريف `COLLECTIONS`، `ACCESS_ACTIONS`، `ACCESS_RESOURCES`، `ROLE_PRESETS`، `SERVICE_DUTIES`.

### 1.3 أدوات الإدارة المحلية (`scripts/`)
- `scripts/bootstrap-firebase.mjs`
- `scripts/provision-accounts.mjs`
- `scripts/provision-managed-account.mjs`
- `scripts/reset-managed-password.mjs`
- `scripts/repair-servant-uids.mjs`
- `scripts/delete-students-scope.mjs`
- `scripts/delete-servants-scope.mjs`
- `scripts/reset-system.mjs`

---

## 2. خريطة الربط بين التبويبات الحالية والأقسام الـ 12 الجديدة

| # | القسم الجديد في Smart-DEV Console 2.0 | المقابل الحالي | التوجيه المعماري |
|---|---|---|---|
| 1 | **ملخص النظام** (`overview`) | `summary` | توسيع التبويب الحالي ليضم: الإصدار المحلي/المبني، حالة الخدمات منفصلة (`Auth / Firestore / Hosting / Cache`)، الجلسات النشطة، آخر نسخة وفحصها، التنبيهات المفتوحة، ونتائج الاختبارات المسجلة. |
| 2 | **الإعدادات التقنية** (`configuration`) | `SystemConfig` + `admin-dashboard.js` | ربط مباشر بـ `settings` و`SystemConfig` دون مخزن موازٍ، مع إضافة `Feature Flags` و`Maintenance Mode` و`Read-only Mode` وعرض القيمة الحالية والافتراضية ومصدرها وأثر التعديل. |
| 3 | **إدارة قاعدة البيانات** (`database`) | غير موجود كواجهة (موجود جرد في `constants.js` و`backup-restore.js`) | بناء مستعرض مجموعات (`COLLECTIONS` + `BACKUP_COLLECTIONS`) وعدد المستندات والحقول، ومدير الترحيلات (`Migration Manager`) في المرحلة 3. |
| 4 | **إدارة الحسابات** (`accounts`) | `priests` + `scripts/*` | دمج إدارة الآباء الكهنة ضمن قسم الحسابات مع بحث UID/بريد، جلسات نشطة، وسكربت محلي لجرد ومطابقة `Auth ↔ users`. |
| 5 | **الأمان والصلاحيات** (`security`) | `delegations` + `AuthorizationEngine` | دمج تفويضات النسخ، عرض الأدوار والصلاحيات (`ROLE_PRESETS`)، و`Permission Simulator` (شرح فقط) وفحص حماية المطور. |
| 6 | **النسخ الاحتياطي والاستعادة** (`backup_restore`) | `backup` + `restore` | توحيد `backup` و`restore` في مركز واحد مع ترقية التحقق من النسخة (`Backup Verification`) ومقارنة المجموعات. |
| 7 | **الصيانة والإصلاح** (`maintenance`) | غير موجود (جزئياً `repair-servant-uids.mjs`) | بناء `Diagnostics & Repair Advisor` بوضعي `Preview` ثم `Repair` وفق دورة الموافقة الإلزامية. |
| 8 | **مراقبة النظام** (`monitoring`) | جزئياً في `SessionTracker` + `ConnectionState` | تجميع أخطاء JS وFirebase الملتقطة فعلياً، فشل القراءة/الكتابة، الاتصال، الكاش، والجلسات المتاحة. |
| 9 | **الإصدارات والنشر** (`releases`) | غير موجود | توثيق الإصدار الموحد، حالة `sw.js` وPWA، نتائج `npm test` و`npm run test:rules`، و`Release Checklist`. |
| 10 | **إدارة العمليات الخطيرة** (`destructive`) | `delete_students` + `delete_servants` + `reset_system` | توحيد الـ 3 تبويبات في مركز واحد يفرض التحقق من النسخة الكاملة، المعاينة، عبارة التأكيد، وحماية `DAmrJtgAWnfFhDTMjonkm939Z0S2` ثم توليد أمر CLI محلي. |
| 11 | **سجل العمليات والتدقيق** (`audit`) | `audit` (`sensitiveAuditLogs`) | توسيع العرض لإظهار الفاعل، النطاق، المشروع، القيم القديمة/الجديدة، بصمة النسخة، وأخطاء التدقيق دون إخفاء. |
| 12 | **أدوات المطور والاختبارات** (`tools`) | غير موجود | فحص إعدادات المشروع وتوافق `projectId`، فحص الاستبعاد في `firebase.json`، تحكم `Feature Flags / Maintenance / Read-only`، وتقارير الجاهزية. |

---

## 3. جرد مجموعات Firestore ومصادر البيانات

المجموعات المعرّفة في `public/js/core/constants.js` (`COLLECTIONS`):
- **الهوية والصلاحيات:** `users`, `priest`, `servants`, `admins`, `dev`, `authorizations`, `authorizationAssignments`, `authorizationRequests`, `backupDelegations`, `activeSessions`
- **الدارسون والعملية التعليمية:** `students`, `graduates`, `attendance`, `servants_attendance`, `preparations`, `coursework`, `competitions`, `evaluations`, `exams`, `visitation_notes`, `spiritualDailyRecords`, `spiritualMonthlyNotes`
- **الهيكل والمناهج:** `books`, `subjects`, `academicYears`, `batches`, `terms`, `lectures`, `weeks`
- **الإعدادات والسجلات:** `settings`, `logs`, `auditLogs`, `sensitiveAuditLogs`

*ملاحظة خط الأساس:* يجب مقارنة `COLLECTIONS` (29 مجموعة في `constants.js`) مع `BACKUP_COLLECTIONS` (31 مجموعة في `backup-restore.js`) ومع مجموعات `reset-system.mjs` (`COLLECTIONS_TO_WIPE`: 26 مجموعة + `users`)؛ حيث توجد فروق مثل `preparations`, `coursework`, `competitions`, `finalApprovalDelegations`, `systemMeta`, `DEV` تحتاج توحيداً موثقاً في قوائم الجرد والنسخ.

---

## 4. مراجعة أدوات النسخ والاستعادة والحذف وحماية المطور

1. **النسخ الاحتياطي والاستعادة:** `backup-restore.js` يدعم النسخ الكامل والجزئي وحساب SHA-256، لكن يجب توضيح حالة المجموعات التي تعذر قراءتها، وفصل بيانات Firestore عن حسابات Firebase Auth، وإضافة تحقق أعمق في `scripts/reset-system.mjs` بدلاً من الاكتفاء بعدد المجموعات وقراءة JSON.
2. **الحذف وإعادة الضبط (`scripts/`):**
   - `scripts/reset-system.mjs` يتحقق قبل التنفيذ من: `FIREBASE_PROJECT_CONFIRM=khodam-app-39d79`، و`FIREBASE_DEV_UID` (مطابقة Auth + `users/{uid}` بدور `dev`/`developer` + وجود `dev/{uid}` أو `DEV/{uid}`)، و`RESET_CONFIRM=RESET-khodam-app-39d79`.
   - يستثني `reset-system.mjs` مستند المطور في `users/{devUid}` ولا يحذف حساب المطور من Auth، لكنه يمر على وثائق `users` فقط لحذف Auth ولا يجرد حسابات Auth اليتيمة المستقلة.
3. **قواعد الأمان (`firebase/firestore.rules`):** تمنع الحذف المباشر من المتصفح (`allow delete: if false`)، ويجب الحفاظ على هذا المبدأ بالكامل.

---

## 5. الفجوات والمخاطر المكتشفة في خط الأساس

| # | الفجوة / الخطر | الموضع الفعلي | الإجراء المطلوب |
|---|---|---|---|
| 1 | **تضارب أرقام الإصدارات** | `package.json` يحمل `"version": "1.4.0"`، بينما `public/sw.js` يحمل `khodam-servants-v1.4.1`، والوثيقة المرجعية تشير إلى `v1.5.2 DEV` | اعتماد مصدر موحد للإصدار وربطه بملخص النظام وبـ `sw.js` و`package.json` |
| 2 | **توجيه `.firebaserc`** | `default` و`staging` و`khodam-app` تشير جميعها إلى `khodam-app-39d79` | عدم استخدام `staging` كبيئة اختبار معزولة، واستخدام Firebase Emulator (`demo-khodam-app`) للاختبارات المحلية |
| 3 | **عدم اتساق قوائم المجموعات** | تفاوت طفيف بين `COLLECTIONS` و`BACKUP_COLLECTIONS` و`COLLECTIONS_TO_WIPE` في `reset-system.mjs` | توحيد جدول الجرد الرسمي للمجموعات في المراحل القادمة |
| 4 | **غياب الأوضاع التشغيلية المركزية** | لا يوجد حالياً `maintenanceMode` أو `readOnlyMode` أو `featureFlags` في `SystemConfig` أو `firestore.rules` | إضافتها في المرحلة 1 مع حماية المطور الأساسي ومنع تجاوزها من الواجهة فقط |
| 5 | **ضعف تحقق ما قبل الحذف الكامل** | `reset-system.mjs` يكتفي بوجود ملف JSON وعدد المجموعات | ترقية التحقق ليشمل SHA-256 وهيكلة المجموعات والتغطية في المرحلة 4 |
| 6 | **عزل ملفات النشر** | `firebase.json` يستبعد `scripts/**` و`tests/**` و`docs/**` و`backup-data/**` و`**/backup-*.json` | الاستمرار في التحقق من قائمة `ignore` قبل أي نشر Hosting |

---

## 6. خطة التنفيذ التفصيلية للمرحلة 1 (ملف-بملف)

الهدف من **المرحلة 1**: إعادة تنظيم تنقل لوحة المطور إلى الهيكل الجديد (مع الحفاظ على جميع الوظائف الحالية دون كسر)، وبناء **ملخص النظام المطور**، وربط **الإعدادات التقنية بـ `SystemConfig`**، وتفعيل **`Feature Flags` و`Maintenance Mode` و`Read-only Mode`** بشكل آمن في التطبيق وقواعد Firestore.

1. **`public/js/core/system-config.js`**
   - إضافة قسم افتراضي `runtimeControls` داخل `SYSTEM_CONFIG_DEFAULTS`:
     - `maintenanceMode`: `{ enabled: false, message: 'النظام تحت الصيانة حالياً، يرجى المحاولة لاحقاً.', updatedAt: null, updatedBy: null }`
     - `readOnlyMode`: `{ enabled: false, message: 'النظام في وضع القراءة فقط حالياً.', updatedAt: null, updatedBy: null }`
     - `featureFlags`: `{ enableReportsExport: true, enableExcelImport: true, enableBackupDelegation: true, enableSelfRegistration: true }`
   - إضافة دوال قراءة موحدة في `SystemConfig`: `runtimeControls()`, `isMaintenanceMode()`, `isReadOnlyMode()`, `featureFlag(key)`.

2. **`firebase/firestore.rules` + `tests/firestore-rules.test.cjs`**
   - دعم تطبيق `readOnlyMode` / `maintenanceMode` من مستند الإعدادات (مع استثناء المطور الأساسي `isDeveloper()` دائماً حتى لا يُقفل النظام على المطور، واستثناء تسجيل `activeSessions` / `sensitiveAuditLogs` عند الحاجة).
   - كتابة اختبارات Emulator في `tests/firestore-rules.test.cjs` للتحقق من: منع غير المطور من تعديل `runtimeControls`، ومنع الكتابة العادية أثناء `readOnlyMode` مع السماح للمطور.

3. **`public/js/app.js` / `public/js/ui/navigation.js` / `public/js/services/database.service.js`**
   - عرض شريط/شاشة تنبيه واضحة عند تفعيل `Maintenance Mode` (لغير المطور) أو `Read-only Mode` (مع تعطيل عمليات الحفظ من الواجهة قبل وصولها لـ Firestore).

4. **`public/js/services/developer/developer-health.service.js`** *(جديد — خفيف وread-only)*
   - فحص حالة الاتصال بـ Authentication وFirestore وService Worker / Cache بشكل منفصل مع طابع زمني لآخر فحص (`lastCheckedAt`).
   - قراءة آخر نسخة احتياطية (`State.lastBackupMeta` / سجل النسخ) والتنبيهات المفتوحة (مثل تفعيل وضع الصيانة أو القراءة فقط أو غياب نسخة احتياطية حديثة).

5. **`public/js/modules/developer-panel.js`**
   - تحديث شريط التنقل ليعتمد الهيكل الجديد المنظم (الأقسام الـ 12، مع دمج `delete_students` + `delete_servants` + `reset_system` في قسم «إدارة العمليات الخطيرة»، ودمج `backup` + `restore` في قسم «النسخ الاحتياطي والاستعادة»، والإشارة بوضوح إلى الأقسام التي ستُستكمل في المراحل 2–5 دون حشو وهمي).
   - ترقية تبويب **ملخص النظام (`summary` / `overview`)**: عرض اسم النظام والكنيسة، `projectId` الفعلي، الإصدار، حالة كل خدمة منفصلة مع وقت الفحص، الإحصاءات الفعلية، آخر نسخة احتياطية، والتنبيهات.
   - إضافة تبويب **الإعدادات التقنية (`configuration`)**: عرض قيم `SystemConfig` الحالية والافتراضية ومصدرها، وضوابط `Feature Flags` و`Maintenance Mode` و`Read-only Mode` مع معاينة الأثر وتسجيل القيمة القديمة والجديدة في `sensitiveAuditLogs`.

6. **الاختبارات والتحقق بعد المرحلة 1**
   - إضافة اختبارات وحدة في `tests/developer/phase1-console.test.cjs` وتغطية قواعد Firestore عبر `npm run test:rules` و`npm test`.
   - عدم إجراء أي تغيير على قاعدة الإنتاج أو النشر قبل مراجعة النتائج على Emulator.
