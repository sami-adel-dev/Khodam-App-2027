# تقرير المرحلة الثالثة — قاعدة البيانات والترحيلات والتشخيص الذكي (`PHASE-3-DATABASE-MIGRATIONS-DIAGNOSTICS-REPORT.md`)

**المشروع:** نظام خدمة إعداد الخدام — كنيسة السيدة العذراء ومار يوحنا الحبيب - فيصل  
**معرف مشروع Firebase:** `khodam-app-39d79`  
**الإصدار الموحد:** `2.0.0` (`Smart-DEV Console 2.0`)  
**حالة التنفيذ:** فحص وبناء وأدوات `dry-run` محلية فقط — دون أي تعديل على بيانات الإنتاج أو قواعده، ودون أي نشر أو حذف/دمج تلقائي.

---

## 1. جرد قاعدة البيانات (`Database Inventory`)

تم بناء خدمة الجرد غير التعديلية في `public/js/services/developer/developer-diagnostics.service.js` (`DeveloperDiagnosticsService.buildCollectionInventory`) وربطها بتبويب **إدارة قاعدة البيانات (`database`)** في `public/js/modules/developer-panel.js`:
- **المجموعات المغطاة:** دمج القوائم من `COLLECTIONS` (`constants.js`) و`BACKUP_COLLECTIONS` (`backup-restore.js`) (أكثر من 30 مجموعة، مع رصد المجموعات التي لا تشملها `BACKUP_COLLECTIONS` مثل `preparations`, `coursework`, `competitions`, `dev`).
- **ما يُعرض لكل مجموعة:** عدد المستندات المحمّلة بالجلسة، عدد السجلات المؤرشفة، الحقول المستنتجة وأنواعها (`string`, `number`, `boolean`, `array`, `object`)، وحالة التغطية في النسخ الاحتياطي.
- **حماية البيانات التاريخية:** جميع الجرود للعرض فقط ولا تغيّر أي وثيقة أو معنى حقل منذ 2017.

---

## 2. مشكلات سلامة البيانات المكتشفة (عبر الفحوص الآلية)

يدعم `DeveloperDiagnosticsService.runDiagnosticsScan` الفحوص الآلية التالية (بوضع القراءة فقط):
1. **تكرار مفاتيح العمل (`DUPLICATE_STUDENT_CODE`, `DUPLICATE_STUDENT_EMAIL`):** رصد تكرار كود الدارس أو بريده دون أي دمج تلقائي.
2. **نقص الحقول الأساسية (`MISSING_STUDENT_REQUIRED_FIELDS`):** رصد غياب الاسم أو الكود.
3. **العلاقات اليتيمة (`ORPHAN_ATTENDANCE_RECORDS`, `ORPHAN_EVALUATIONS_RECORDS`, `ORPHAN_EXAMS_RECORDS`, `ORPHAN_VISITATION_NOTES_RECORDS`):** رصد السجلات الأكاديمية التي تشير إلى `studentId` غير موجود في `students` أو `graduates`.
4. **ربط الخدام والملفات (`SERVANTS_MISSING_UID`, `ARCHIVED_PROFILE_STILL_ACTIVE`):** رصد خادم بلا `uid` أو ملف مؤرشف ما زال `active: true`.
5. **اتساق الإعدادات (`SETTINGS_OUT_OF_RANGE`):** رصد نسب نجاح خارج `0..100` أو `delaysPerAbsence <= 0` في `SystemConfig` دون إنشاء نظام إعدادات موازٍ.
6. **فجوة تغطية النسخ الاحتياطي (`BACKUP_COLLECTION_COVERAGE_GAP`):** رصد المجموعات غير المدرجة في `BACKUP_COLLECTIONS`.
7. **التكليفات المنتهية (`EXPIRED_ACTIVE_ASSIGNMENTS`):** رصد التكليفات التي انتهت مدتها وما زالت بحالة `active`.

---

## 3. خطة الترحيلات (`Migration Manager`)

تم تنفيذ طبقتين متكاملتين للترحيلات:
- **واجهة المعاينة (`public/js/services/developer/developer-migrations.service.js`):**
  - `MIG-2026-001` (`1.4.x / legacy -> 2.0.0`): إضافة `archived: false` و`schemaVersion: '2.0.0'` اختيارياً لـ `students` و`servants` دون المساس بالبيانات التاريخية منذ 2017.
  - `MIG-2026-002` (`1.4.x / 1.5.2 -> 2.0.0`): تهيئة `runtimeControls` الافتراضية داخل `settings/main` دون المساس بـ `termSnapshots` أو السياسات الأكاديمية.
  - تعرض الواجهة معاينة `dry-run` (عدد المستندات، عدد الدفعات، عينة التغييرات قبل/بعد، وخطة Rollback) وتنتج أمر CLI المحلي.
- **أداة التنفيذ المحلية الموثوقة (`scripts/developer/run-migration.mjs`):**
  - وضع `--dry-run` هو الافتراضي دائماً.
  - التنفيذ الفعلي يتطلب `--execute` و`MIGRATION_CONFIRM=MIGRATE-khodam-app-39d79` ومسار نسخة احتياطية صالحة `--backup <path.json>`.
  - يدعم الترحيل على دفعات (`--batch-size`) ونقاط الاستكمال (`--start-after <collection/docId>`) ويسجّل النتيجة في `sensitiveAuditLogs`.

---

## 4. نتائج التشخيص والإصلاحات المقترحة (`Diagnostic & Repair Advisor`)

في تبويب **الصيانة والإصلاح (`maintenance`)**:
- يعرض كل فحص: رقم المشكلة (`F-001`..)، درجة الخطورة (`critical`, `high`, `medium`, `low`)، المجموعة، عدد السجلات، السبب المحتمل، الأثر، خطة الإصلاح، قابلية التراجع (`reversible`)، ومعاينة **قبل / بعد (`beforeSample` → `afterSample`)**.
- **دورة الموافقة الإلزامية:** يختار المطور المشكلات المطلوبة لإعداد **خطة إصلاح (`buildRepairPlan`)** تكون بحالة `awaiting_explicit_approval` و`dryRunOnly: true`، وتُولّد أمر أداة الإصلاح المحلية `scripts/developer/execute-repair.mjs` (التي تعمل بوضع `dry-run` افتراضياً ولا تحذف أو تدمج أي وثيقة تلقائياً).

---

## 5. نتائج الاختبارات الفعلية

| مجموعة الاختبار | الإجمالي | الناجح | الفاشل | المتجاوز |
|---|---:|---:|---:|---:|
| `npm test` (شاملة `tests/developer/phase3-database-migrations-diagnostics.test.cjs`) | 96 | 96 | 0 | 0 |
| `tests/firestore-rules.test.cjs` على Firestore Emulator (`demo-khodam-app`) | 21 | 21 | 0 | 0 |

### نقاط لم تُختبر فعلياً في هذه المرحلة (موثقة بشفافية)
- تشغيل `scripts/developer/run-migration.mjs --execute` و`scripts/developer/execute-repair.mjs --execute` على مشروع الإنتاج الحي (`khodam-app-39d79`): لم يُنفّذ التزاماً بشرط عدم تعديل بيانات الإنتاج.

---

## 6. قائمة الملفات المعدلة والمنشأة في المرحلة 3

- **ملفات مُنشأة:**
  - `public/js/services/developer/developer-diagnostics.service.js`
  - `public/js/services/developer/developer-migrations.service.js`
  - `scripts/developer/run-migration.mjs`
  - `scripts/developer/execute-repair.mjs`
  - `tests/developer/phase3-database-migrations-diagnostics.test.cjs`
  - `docs/developer-console/PHASE-3-DATABASE-MIGRATIONS-DIAGNOSTICS-REPORT.md`
- **ملفات معدّلة:**
  - `public/js/loader.js` (تسجيل `developer-diagnostics.service.js` و`developer-migrations.service.js`)
  - `public/js/modules/developer-panel.js` (بناء تبويبي `database` و`maintenance` بالكامل)
  - `package.json` (إضافة `phase3-database-migrations-diagnostics.test.cjs` إلى `npm test`)
