# نظام خدمة إعداد الخدام — نشر مجاني على Firebase Spark

## مشروع Firebase المعتمد

استخدم **Project ID** فقط في أوامر Firebase:

```text
khodam-app-39d79
```

اسم المشروع الظاهر في Firebase Console هو **Khodam-App**؛ وهو اسم عرض وليس Project ID مختلفاً. يطابق `projectId` في `js/core/config.js` والقيم الموجودة في `.firebaserc`.

## ما الذي يُنشر مجاناً

هذا المشروع مصمم للنشر على Firebase Spark دون Cloud Functions:

- Firebase Hosting للواجهة.
- Firebase Authentication لتسجيل الدخول.
- Cloud Firestore وقواعده وفهارسه للبيانات والصلاحيات.

لا تنفذ `firebase deploy --only functions` ولا تستخدم `firebase deploy` الشامل.

## أول نشر آمن

من جذر المشروع:

```powershell
npm.cmd test
npm.cmd run test:rules
firebase deploy --only firestore:rules,firestore:indexes --project khodam-app-39d79
firebase hosting:channel:deploy review --project khodam-app-39d79
```

بعد اختبار رابط المعاينة:

```powershell
firebase deploy --only hosting --project khodam-app-39d79
```

## إنشاء الحسابات بدون Cloud Functions

إنشاء الدارس أو الخادم أو الحساب القيادي يتم مباشرةً من شاشة الإضافة: يولّد النظام كوداً، وينشئ مستخدم Firebase Authentication بالبريد كمعرّف دخول والكود ككلمة المرور الأولية، ثم يكتب ملف `users/{uid}` والملف المرتبط به في Firestore. يستخدم الإنشاء تطبيق Auth ثانوياً بذاكرة مؤقتة حتى تبقى جلسة المسؤول الأساسية كما هي.

تُحفظ سجلات Firestore في معاملة واحدة، لكن Auth وFirestore لا يشتركان في معاملة ذرية. عند فشل حفظ الملف تحاول الواجهة حذف مستخدم Auth الجديد. كلمة المرور لا تحفظ كحقل في Firestore؛ الكود هو المعرّف الافتراضي للحساب، ويظهر للمسؤول بعد نجاح الحفظ لتسليمه للمستخدم بأمان.

يمكن للمستخدم تغيير كلمة مروره من النظام. رابط الاستعادة بالبريد متاح للخادم والمسؤول والأدوار الإدارية فقط، ومخفي عن الدارس.

إعادة كلمة مرور حساب آخر إلى كوده الافتراضي تتطلب Admin SDK محلياً، وتقتصر على المسؤول والأب الكاهن والمطوّر المخول:

```powershell
gcloud auth application-default login
$env:FIREBASE_PROJECT_CONFIRM = 'khodam-app-39d79'
$env:FIREBASE_ACTOR_UID = 'UID_OF_AUTHORIZED_ADMIN'
$env:FIREBASE_TARGET_UID = 'UID_OF_TARGET_ACCOUNT'
npm run account:reset-password
```

تظل التكليفات وتحديث/أرشفة الحسابات إجراءات Admin SDK محلية؛ قواعد Firestore تمنع كتابة `authorizations` و`authorizationAssignments` من المتصفح. لا يطبع أمر إعادة الضبط كلمة المرور. شغّل `npm test` و`npm run test:rules` محلياً قبل أي نشر، ولا تستخدم النشر الشامل أو تنشر Cloud Functions على Spark.
