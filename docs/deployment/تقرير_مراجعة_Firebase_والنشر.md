# تقرير مراجعة Firebase والربط بقاعدة البيانات

**تاريخ المراجعة:** 27 نوفمبر 2026  
**النسخة المرجعية:** `Khodam_system-v1.4.0 N-Structur.zip`  
**المشروع الظاهر في الصور:** `khodam-app`

> **نسخة تاريخية متقادمة:** هذه التوصيات تخص نسخة ومخططاً أقدم وتدعو إلى مشروع/خطة نشر لا يطابقان قرار Firebase Spark الحالي. لا تنفذ أي أمر أو إعادة ضبط أو حذف مذكور هنا؛ المرجع الحالي هو `مراجعة_مطابقة_المشروع_2026-12-01.md` و`FIREBASE_SETUP.md`.

## النتيجة التنفيذية

لا يجوز نسخ إعدادات النسخة القديمة أو نشر النسخة الحالية كما هي إلى الإنتاج الآن. السبب ليس في Firebase Hosting، بل في وجود **ثلاث هويات مشاريع مختلفة**، وفي أن نموذج البيانات المطلوب أصبح نموذجاً جديداً من الصفر.

بعد مراجعة المتطلبات المرفقة، هذا المشروع **ليس ترحيلاً لقاعدة قديمة**: قاعدة البيانات الجديدة ستكون المرجع الرسمي، ولا يوجد سبب تقني للإبقاء على مجموعة `admin` القديمة أو بناء جسر توافق لها. الاسم المعتمد للإدارة هو `admins` بالجمع. المسار الأكثر أماناً هو إنشاء مشروع Firebase إنتاج جديد، ثم ربطه بالتطبيق بعد اجتياز الاختبارات. إن كان لا بد من الاستمرار في `khodam-app`، فذلك يتطلب عملية إعادة ضبط مدمّرة وموافقة صريحة منفصلة قبل حذف أي بيانات أو مستخدمين.

## تصحيح حاكم بعد المتطلبات الجديدة

النص المرفق يلغي افتراض المحافظة على البيانات الحالية. وعليه:

- لا ننفذ ترحيلاً من `admin` إلى `admins`، ولا نسمح للكود الجديد بقراءة `admin`.
- لا تُعد المستندات الموجودة في صور Console، ومنها `DEV` والحسابات الحالية، جزءاً من قاعدة النظام الجديدة إلا إذا أُعيدت إضافتها عبر عملية تهيئة رسمية.
- لا يوجد مفهوم "إنشاء Collections فارغة" في Firestore؛ تُنشأ المجموعة عند كتابة أول مستند. مصدر الحقيقة هو `systemMeta/schema` وإصدار المخطط، لا ظهور مجموعة فارغة في Console.
- يجب أن يكون لكل مستخدم مستند `users/{uid}` واحد، ويمكن أن يرتبط بنفس UID بملف أو أكثر في `DEV` و`admins` و`servants` و`students` عند الحاجة، من دون تكرار كلمة مرور أو هوية دخول.
- الصلاحيات لا تُؤخذ من واجهة المستخدم ولا من حقل ثابت في ملف المستخدم وحده؛ تُحل من `roleDefinitions` و`authorizationAssignments`، مع النطاق وتاريخ البداية والنهاية، وتُسجل العمليات الحساسة في `authorizationAudit` و`auditLogs`.

### مخطط البداية المعتمد

| المجال | Collections الأساسية |
|---|---|
| الهوية والحسابات | `users`, `DEV`, `admins`, `servants`, `students` |
| التفويض والرقابة | `roleDefinitions`, `authorizationAssignments`, `authorizations`, `finalApprovalDelegations`, `authorizationAudit`, `auditLogs` |
| الدراسة | `academicYears`, `terms`, `cohorts`, `books`, `subjects`, `classGroups`, `studentEnrollments`, `curriculumAssignments` |
| الحضور والمتابعة | `attendanceSessions`, `attendanceRecords`, `attendanceEvents`, `absenceExcuses`, `visitationNotes` |
| التقييمات | `evaluations`, `evaluationComponents`, `exams`, `examSessions`, `examResults`, `gradeApprovals`, `gradeAppeals` |
| الروحي والإعدادات | `spiritualNotebooks`, `settings`, `systemMeta` |

كلمات المرور تبقى حصراً في Firebase Authentication. الواجهة تستدعي وظائف خادمية موثوقة لإنشاء الحسابات، تغيير الصلاحيات، وتسجيل العمليات؛ ولا تكتب مباشرة إلى ملفات الحسابات أو التكليفات أو الدرجات النهائية.

## الأدلة التي تمّت مراجعتها

| المصدر | ما ظهر منه | الأثر |
|---|---|---|
| النسخة القديمة: `firebase.json` | Hosting وFirestore وStorage فقط؛ لا Functions ولا فهارس | ليست إعدادات كاملة للمعمارية الجديدة |
| النسخة القديمة: `.firebaserc` | المشروع الافتراضي `khodam-27-v2` | لا يطابق المشروع في الواجهة |
| النسخة القديمة: `public/js/core/config.js` | `projectId: khodam-2027` | الواجهة كانت ستتصل بمشروع ثانٍ مختلف |
| الصور المرفقة | Console يعرض `khodam-app` وHosting فعّال وAuthentication فعّال | هذا هو مشروع الإنتاج الذي يجب توحيده |
| صورة Firestore | المجموعات الحالية: `DEV`, `activeSessions`, `admin`, `authorizations`, `finalApprovalDelegations`, `logs`, `servants`, `students`, `users` | الاسم الفعلي للإدارة هو `admin` بالمفرد |
| الصورة الخاصة بـ DEV | يوجد مستند مطور فعلي في `DEV/{uid}` بدور `developer` | يجب عدم إنشاء DEV بديل أو تغيير UID يدوياً |
| النسخة الحالية | القواعد والوظائف الجديدة تستخدم `admins` بالجمع | لا تتوافق مباشرة مع قاعدة الإنتاج المعروضة |

## سبب المشكلة الحالية

1. **اختلاف المشاريع:** النسخة القديمة ربطت النشر بمشروع `khodam-27-v2`، والواجهة بمشروع `khodam-2027`، بينما قاعدة البيانات والحسابات والصور كلها تخص `khodam-app`.
2. **اختلاف أسماء المجموعات:** قاعدة الإنتاج في الصورة تستخدم `admin`، أما التصميم الجديد يستخدم `admins`. Firestore حساس لحالة الأحرف والاسم، وهما مجموعتان مختلفتان تماماً.
3. **خطر نشر القواعد:** أي أمر `firebase deploy --only firestore:rules` يستبدل قواعد Console بالكامل بالقواعد الموجودة محلياً؛ لا توجد خاصية تراجع لقواعد Firestore عبر Firebase Hosting. [مرجع Firebase الرسمي](https://firebase.google.com/docs/rules/manage-deploy)
4. **فرق المعمارية:** النسخة القديمة تسمح بإنشاء حسابات وملفات مباشرة من المتصفح. هذا سبب ضعف أمني؛ النسخة الجديدة الصحيحة تنقل إنشاء الحسابات والتكليفات إلى Cloud Functions.
5. **خطة Firebase الظاهرة:** الصورة تشير إلى Spark. نشر Cloud Functions يتطلب التحويل إلى Blaze، حتى مع وجود حصة مجانية شهرية؛ يجب ضبط ميزانية وتنبيه قبل ذلك. [توثيق Firebase الرسمي](https://firebase.google.com/docs/functions/get-started)

## القرار المعتمد

- **الخيار الموصى به للإنتاج:** مشروع Firebase جديد مستقل، يختاره مالك النظام ويصبح مشروع الإنتاج الوحيد. هذا يحافظ على `khodam-app` الحالي كمرجع قابل للمراجعة، ويمنع اختلاط Collections أو حسابات Authentication القديمة بالنظام الجديد.
- **لا نستعيد** إعدادات المشروعين القديمين `khodam-27-v2` أو `khodam-2027`.
- **الاسم المعتمد:** `admins` بالجمع؛ ولا يوجد دعم تشغيلي للمجموعة القديمة `admin`.
- **DEV الجديد:** ينشأ للمطور المعتمد أثناء التهيئة الخادمية، ولا يُضمّن UID أو بريد أو كلمة مرور في JavaScript.
- **لا تحفظ** كلمات المرور في Firestore أو الكود أو ملفات النسخ الاحتياطي.
- **بديل مشروط فقط:** يمكن استخدام `khodam-app` نفسه بعد نسخ احتياطي ثم مسح Firestore وAuthentication والملفات المنشورة. هذا إجراء غير قابل للتراجع عملياً، ولذلك لا يبدأ إلا بعد موافقة صريحة تحدد نطاق الحذف.

## خطة الحل الآمنة

### المرحلة 0: اختيار بيئة جديدة وتسجيلها

1. أنشئ مشروع Firebase إنتاج جديد، وسجّل Project ID المعتمد في ملف `.firebaserc` وملف إعداد تطبيق الويب فقط.
2. أضف تطبيق Web داخل المشروع نفسه، ثم ضع بيانات Firebase العامة الخاصة به في `public/js/core/config.js`؛ ظهور `apiKey` في إعداد الويب طبيعي، لكنه ليس مفتاح Admin ولا يمنح صلاحيات خادمية.
3. فعّل Email/Password في Firebase Authentication، وفعّل App Check للويب قبل الإطلاق الفعلي.
4. حوّل المشروع إلى Blaze واضبط Budget alert وحد إنفاق قبل نشر Functions.

**نقطة توقف:** لا يجوز استعمال اسم `khodam-app` كهدف نشر إلا إذا قرر مالك النظام صراحة أنه هو المشروع الجديد أو أنه تمت إعادة ضبطه بالكامل.

### المرحلة 1: النسخ الاحتياطي والجرد المرجعي

1. من Firebase Console للمشروع الحالي، صدّر Firestore واحتفظ بنسخة مؤرخة خارج مجلد المشروع، للرجوع والمراجعة فقط وليس للترحيل.
2. صدّر قائمة مستخدمي Authentication (البريد وUID والحالة فقط؛ لا يمكن تصدير كلمات المرور).
3. احصر مستندات `admin` و`DEV` و`users` وراجع التطابق بين `users/{uid}` وFirebase Authentication.
4. ألغِ أي مفتاح Service Account ظهر سابقاً أو تم حفظه داخل المشروع، ثم أنشئ مفتاحاً جديداً فقط عند الحاجة في بيئة خادمية.

**نقطة توقف:** لا تنسخ مستندات أو UID من القاعدة القديمة تلقائياً إلى القاعدة الجديدة. أي حساب مطلوب في النظام الجديد ينشأ أو يستعاد عبر إجراءات تهيئة موثقة فقط.

### المرحلة 2: توحيد الإعداد المحلي

في جذر المشروع الحالي يجب أن يكون `.firebaserc` هكذا:

```json
{
  "projects": { "default": "PROJECT_ID_NEW" }
}
```

ويبقى `public/js/core/config.js` بقيم تطبيق الويب المسجّل داخل **نفس** المشروع الجديد فقط. لا تستخدم قيم `khodam-2027` أو `khodam-app` القديمة.

تحقق قبل أي نشر:

```powershell
firebase login:list
firebase use
firebase projects:list
firebase apps:list WEB --project PROJECT_ID_NEW
```

### المرحلة 3: إعداد Functions بأمان

الوظائف الخادمية مطلوبة لإنشاء حسابات الدارسين والخدام والإدارة، وإسناد الصلاحيات، وكتابة `auditLogs`.

1. تأكد أن `functions/package.json` يستخدم runtime Node 20.
3. شغّل الاختبارات محلياً أولاً:

```powershell
npm --prefix functions install
npm test
npm run test:rules
```

4. انشر الوظائف وحدها أولاً:

```powershell
firebase deploy --only functions --project PROJECT_ID_NEW
firebase functions:list --project PROJECT_ID_NEW
```

Cloud Functions تحتاج Blaze للنشر، لكن لديها حصة استخدام مجانية شهرية؛ ضبط الميزانية إلزامي تشغيلياً. [توثيق Firebase الرسمي](https://firebase.google.com/docs/functions/faq-and-troubleshooting)

### المرحلة 4: تهيئة الهوية والصلاحيات والمخطط

1. مرّر حسابات DEV والكاهن عبر متغير بيئة محمي، لا داخل JavaScript أو ملف منشور.
2. شغّل سكربت التهيئة مرة واحدة فقط بعد التحقق من UID:

```powershell
$env:FIREBASE_PROJECT_CONFIRM = "PROJECT_ID_NEW"
$env:FIREBASE_ACCOUNTS_JSON = '[{"profile":"developer","uid":"UID_DEV","name":"مطور النظام"},{"profile":"father_priest","uid":"UID_PRIEST","name":"الأب الكاهن"}]'
npm run provision:accounts
```

3. راجع في Console: `users`, `DEV`, `admins`, `roleDefinitions`, و`authorizationAssignments`، ثم اختبر الدخول بالحسابين.
4. استدعِ `initializeSystem` بحساب DEV بعد نجاح الوظائف لتسجيل `systemMeta/schema`، وتعامل معه كعملية idempotent تمنع التهيئة المزدوجة.
5. أنشئ الأب الكاهن الأول عبر الوظيفة الخادمية، ثم أنشئ بقية الحسابات والتكليفات من داخل النظام بحسب السلطة المعتمدة.

### المرحلة 5: القواعد والفهارس ثم المعاينة

بعد نجاح اختبار الدخول، انشر القواعد فقط:

```powershell
firebase deploy --only firestore:rules,firestore:indexes --project PROJECT_ID_NEW
```

ثم افحص بالترتيب:

- الدارس يرى ملفه وحضوره ودرجاته فقط.
- الدارس يسجل النقطة الروحية لليوم أو أمس فقط.
- الخادم لا يرى إلا نطاق تكليفه.
- أمين الخدمة لا ينشئ حساب كاهن أو مطور.
- DEV لا يعتمد نتائج أو قرارات كنسية.
- الكاهن يستطيع الإدارة بعد النشر.

### المرحلة 6: Hosting عبر قناة معاينة

لا تنشر الواجهة مباشرة على القناة الحية. استخدم قناة معاينة أولاً:

```powershell
firebase hosting:channel:deploy database-v2-review --project PROJECT_ID_NEW
```

اختبر الرابط الناتج، ثم انشر الواجهة الحية فقط بعد الموافقة:

```powershell
firebase deploy --only hosting --project PROJECT_ID_NEW
```

يدعم Firebase Hosting قنوات المعاينة والرجوع لإصدار Hosting سابق، لكن لا يوجد تراجع مماثل لقواعد Firestore؛ لذلك يكون نشر القواعد في مرحلة مستقلة. [توثيق Firebase الرسمي](https://firebase.google.com/docs/hosting)

## ترتيب النشر النهائي

```text
اختيار مشروع Firebase جديد
        ↓
تسجيل إعداد الويب وApp Check وBlaze
        ↓
Functions فقط
        ↓
تهيئة schema ثم DEV والكاهن الأول واختبار الدخول
        ↓
Rules + Indexes
        ↓
Hosting preview
        ↓
Hosting production
```

## ما لا يُنفّذ الآن

- لا `firebase deploy` الشامل.
- لا تشغيل جسر `admin` إلى `admins`؛ القاعدة الجديدة لا تعتمد المجموعة القديمة.
- لا حذف `admin` أو `DEV` أو `users` أو Authentication users من المشروع الحالي قبل موافقة صريحة على إعادة الضبط ونطاقها.
- لا استخدام إعدادات `khodam-2027` أو `khodam-27-v2` أو إعدادات الويب القديمة في المشروع الجديد.
- لا تخزين مفاتيح Admin SDK أو كلمات المرور داخل المشروع.

## الخلاصة

النسخة القديمة مفيدة لفهم الواجهة وHosting، لكنها ليست مرجعاً صالحاً للإنتاج لأنها مرتبطة بمشروعين لا يطابقان البيئة الظاهرة في الصور، وتعتمد أسلوب إنشاء حسابات غير آمن من المتصفح. الحل هو إطلاق بيئة Firebase جديدة نظيفة بمخطط V2، واستخدام `admins` فقط، وجعل Authentication للهوية وCloud Functions للعمليات الحساسة وFirestore Rules للحماية. تظل البيئة الحالية مرجعاً للرجوع فقط إلى أن تعتمد البيئة الجديدة وتُختبر بالكامل.
