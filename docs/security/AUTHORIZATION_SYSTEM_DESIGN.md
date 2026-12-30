# وثيقة التصميم الشاملة — نظام التكليفات والصلاحيات الإدارية

**Time-Based Authorization System (TBAS) — Design and Implementation Status**

> **الحالة الحالية:** مواصفة مع تنفيذ محلي جزئي. أُنشئت محلياً قواعد Firestore والفهارس ومحرك التفويض واختبارات Emulator وBootstrap؛ لم يُنفذ Bootstrap على المشروع ولم تُنشر القواعد أو الفهارس.
> **المرجع:** مواصفة «نظام التكليفات والصلاحيات الإدارية» (البنود 1–23) + تقرير المرحلة A.
> **القرار المعتمد:** كيان التكليف = **Collection مستقلة** (`authorizationAssignments`).
> **مشروع Firebase الهدف:** `khodam-app` موجود بالفعل. لقطة Firebase Console التي أرسلها المستخدم تعرض `activeSessions` وسجلات قديمة، أحدها `uid: null` و`userRole: admin`. لذلك لا يُعامل المشروع كقاعدة فارغة، ولا تُرحّل أو تُحذف السجلات القديمة آلياً.

### مراجعة الحالة الفعلية (2026-11-27)

- إعدادات العميل و`.firebaserc` المحليان يشيران إلى `khodam-app`؛ قيم تطبيق الويب تحتاج مطابقة يدوية مع Firebase Console قبل النشر.
- مستند الجلسة الظاهر في اللقطة يعود إلى مخطط الدخول القديم: `uid` فارغ، والدور `admin`، والطوابع الزمنية نصوص ISO. لا يثبت هذا المستند هوية حساب Authentication ولا يجوز استخدام `userId` القديم بديلاً عن UID.
- مسار الدخول الحالي يستخدم Firebase Authentication ويتحقق من `users/{uid}`. جرى تعديل الجلسات الجديدة لتأخذ UID مباشرةً من `auth.currentUser`، كما لا تُستعاد الجلسة المحلية إلا بعد مطابقة UID وحالة الحساب ووثيقة الجلسة في Firestore.
- اختبارات المحرك والتطبيق الحالية: `npm test` (59/59). أحدث تشغيل Emulator أعطى 10/10 اختبارات ناجحة ولم يسجل تجاوزاً لميزانية التعبير، لكنه ما زال يسجل `evaluation error` لبعض عمليات الرفض؛ لذلك لا تُعد القواعد جاهزة للنشر.
- لا توجد حتى الآن Cloud Functions لمعالجة طلبات التفويض وإصدار التكليفات وبناء الإسقاط والتدقيق. لا تُفتح إدارة صلاحيات الخدام قبل تنفيذ هذا المسار الخادمي واختباره.

---

## 0) المبادئ الحاكمة (Non-Negotiable Rules)

1. **فصل حالة الحساب عن حالة التكليف:** `users.accountStatus` شيء، و`assignment.status` شيء آخر.
2. **فصل الدور الإداري عن الاعتماد النهائي:** دور إداري ≠ اعتماد نهائي (`finalApprovalDelegations` مستقل).
3. **فصل المطور عن الأب الكاهن:** المطور تقني فقط ولا يملك الاعتماد الكنسي النهائي.
4. **الإنفاذ لا يعتمد على العميل:** كل عملية حساسة تُفحص لحظياً في Firestore Rules (نافذة زمنية).
5. **لا حذف نهائي:** تعليق/إنهاء/أرشفة فقط، مع الاحتفاظ الكامل بالسجل التاريخي.

---

## 1) وثيقة المتطلبات الوظيفية النهائية

### 1.1 الأحرف الإدارية الأساسية (Administrative Roles)
| الصفة | النوع | مدة إلزامية | الاعتماد | من يعيّن |
|---|---|---|---|---|
| الأب الكاهن | administrative | لا (دائمة حتى التغيير) | اعتماد نهائي | المطوّر (Bootstrap) |
| أمين خدمة إعداد خدام | administrative | ✅ | مفوّض | الأب الكاهن |
| أمين مساعد | administrative | ✅ | مفوّض | الأب الكاهن |
| خادم إعداد خدام | base account | — | — | الأب/الأمين |

### 1.2 المسؤوليات التخصصية (Specialized Duties — إضافة لا رتبة)
| المسؤولية | `dutyKey` | النطاق (`scope`) | الصلاحيات |
|---|---|---|---|
| مسؤول الكنترول والامتحانات | `control_exams` | عام | `grades.edit/create`، `spiritualNotes.approve` (مبدئي) |
| مسؤول المسابقات وأعمال السنة | `competitions_coursework` | عام | `grades.edit/create` (مسابقات/أعمال سنة + بونص) |
| مسؤول النوته الروحية | `spiritual_note` | عام | `spiritualNotes.edit/approve` |
| مسؤول المادة | `subject_teacher` | `{ subjectId }` | `grades.edit` **على مادته فقط** |
| مسجل الغياب | `attendance_recorder` | `{ classGroups[] }` | `attendance.edit` فقط |

### 1.3 قيود إلزامية
- مدة كل صفة إدارية وكل مسؤولية تخصصية **إلزامية** (تاريخ بداية ونهاية).
- لا يُعتمد طلب تعيين أمين/أمين مساعد إلا بقرار الأب الكاهن، ولا يعتمد المقدّم طلبه بنفسه.
- انتهاء التكليف لا يتطلب تدخلاً يدوياً (الصلاحيات تسقط زمنياً في القواعد).
- الحساب يبقى نشطاً بعد انتهاء التكليف ويتحول لخادم عادي دون فقدان بيانات.

---

## 2) مخطط قاعدة البيانات والعلاقات

### 2.1 `users/{uid}` — الحساب (Account Only)
| الحقل | النوع | ملاحظة |
|---|---|---|
| `name, email, phone` | string | بيانات أساسية |
| `profileId` | string | ربط بـ `servants.id` |
| **`accountStatus`** | enum | `pending` \| `active` \| `suspended` \| `archived` (**حالة الحساب فقط**) |
| `active` | bool | مشتق: `accountStatus === 'active'` |
| `isDeveloper` | bool | **يُكتب فقط عبر Admin SDK** — الواجهة لا تعدّله |
| `accessScope` | map | نطاق القراءة العام |
| `updatedAt` | timestamp | |

> **حذف الحقل `permissions` المنسوخ** من `users` (مصدر التعارض A2) — الصلاحيات تُشتَق من `authorizations/{uid}`.

### 2.2 `servants/{servantId}` — الملف الشخصي للخادم
| الحقل | النوع | ملاحظة |
|---|---|---|
| `id, code, name, phone, email, uid` | — | تعريف |
| `subjectSpecialty[]` | array | تخصص المواد (بيان وصفّي) |
| `roleAssignments` | array | **لا يُستخدم في القاعدة الجديدة** — يظهر فقط عند مسار الترحيل الاحتياطي (9.ب) |
| `archived, archivedAt` | — | أرشفة |

### 2.3 `authorizationAssignments/{assignmentId}` — كيان التكليف المستقل ⭐
| الحقل | النوع | الوصف |
|---|---|---|
| `assignmentId` | string | = docId |
| `uid` | string | صاحب التكليف (مرجع لـ `users`) |
| `servantId` | string | مرجع لـ `servants` |
| `category` | enum | `administrative` \| `specialized` |
| `dutyKey` | enum | `father_priest`\|`service_manager`\|`assistant`\|`control_exams`\|`competitions_coursework`\|`spiritual_note`\|`subject_teacher`\|`attendance_recorder` |
| `dutyLabel` | string | للعرض |
| `grants` | map | `{resource: {action: true}}` المصرّح بها |
| `scope` | map | `{ subjects:[], classGroups:[] }` (للنطاق المحدود) |
| `startDateTs` | timestamp | بداية السريان |
| `endDateTs` | timestamp | نهاية السريان (إلزامية للأمناء/المسؤوليات) |
| `status` | enum | `scheduled` \| `active` \| `expired` \| `revoked` |
| `decidedBy` / `decidedByUid` | string | من أصدر التكليف (للأمناء: **الأب الكاهن إلزامي**) |
| `renewedFrom` | string | id تكليف سابق عند التجديد (سجل جديد) |
| `endReason` | string | سبب الإنهاء/الإلغاء |
| `createdAt / endedAt / endedBy` | — | تدقيق |

### 2.4 `authorizations/{uid}` — **إسقاط التفويض الزمني** (Projection — يُكتب خادمياً فقط)
> موجود لتُمكّن القواعد من الإنفاذ اللحظي دون استعلام Collections.
| الحقل | النوع | الوصف |
|---|---|---|
| `permissions` | map | `{ resource: { windows: [{ validFrom, validUntil, actions, subjects[], classGroups[] }] } }`؛ صف نافذة واحد كحد أقصى لكل مورد |
| `computedAt` | timestamp | وقت آخر إسقاط |
| `version` | number | رقم الإسقاط |

- يحمل كل صف نافذة `validFrom/validUntil` وقائمة الأفعال والنطاق؛ القواعد ترفض تلقائياً خارج النافذة حتى لو تأخرت المهمة المجدولة.
- حد الإسقاط الحالي أربعة تكليفات نشطة أو مجدولة لكل مستخدم، وبحد أقصى نافذة واحدة لكل مورد. تُدمج الأفعال عندما تتطابق المدة والنطاق؛ ويرفض المحرك اختلاف المدة أو النطاق داخل المورد نفسه بـ`too_many_resource_windows`.
- **محمي:** لا كتابة من العميل (`allow write: if false`).

### 2.5 `finalApprovalDelegations/{id}` — الاعتماد النهائي (مفصول)
`{ uid, servantId, scope, grantedByUid, grantedByName, startDateTs, endDateTs, active, createdAt, endedAt, endReason }`
- لا يُمنح إلا من **الأب الكاهن**.
- الاعتماد النهائي **لازم** لكل عملية `approve` نهائية، بغض النظر عن الدور الإداري.

### 2.6 `authorizationRequests/{id}` — طلبات التعيين/التجديد/الإنهاء
`{ id, type: 'appoint'|'renew'|'end', category, dutyKey, targetUid, targetServantId, payload:{startDateTs,endDateTs,scope,grants}, requestedByUid, requestedByName, status:'pending'|'approved'|'rejected', decidedByUid, decidedByName, decidedAt, rejectionReason, createdAt }`

### 2.7 `admin/{uid}` و`DEV/{uid}` — سجل القيادة والمطور (بديل `principals`)
- `admin/{uid}` — الأب الكاهن ومسؤولو الخدمة (أمين خدمة إعداد الخدام، الأمين المساعد، باقي الآباء الكهنة):
  `{ uid, role: 'father_priest' | 'service_manager' | 'assistant', name, email, scope, accountStatus, provisionedAt, provisionedBy }`.
- `DEV/{uid}` — حساب المطور فقط: `{ uid, role: 'developer', name, email, accountStatus, provisionedAt, provisionedBy }`.
- يُنشأ المستندان **فقط** عبر Admin SDK / Bootstrap، ولا يُكتبان من العميل (`allow write: if false`).
- أي حساب يظهر في `admin` أو`DEV` يحصل على `users/{uid}` النشط أيضاً؛ لا تكفي عضوية `admin` وحدها للصلاحيات الكهنوتية، فالصلاحيات الفعلية تأتي من التكليفات والتفويض.
- المطور لا يحصل على **الاعتماد النهائي**؛ الاعتماد النهائي محصور بـ `finalApprovalDelegations` الممنوح من الأب الكاهن.

### 2.8 `auditLogs/{id}` — سجل التدقيق (موجود)
تسجيل موحّد لكل: تعيين، تجديد، إنهاء، انتهاء تلقائي، رفض/اعتماد طلب، تعديل تفويض اعتماد.

### 2.9 العلاقات
```
users (1) ──< authorizationAssignments (N)   [ملكية تكليفات]
users (1) ──1 authorizations/{uid}           [إسقاط مشتق]
servants (1) ──< authorizationAssignments (N)
authorizationRequests ──> (تنشئ) ──> authorizationAssignments
finalApprovalDelegations ──> users
admin / DEV ──> users
```

### 2.10 الفهارس المطلوبة (Firestore Composite Indexes)
| Collection | الحقول |
|---|---|
| `authorizationAssignments` | `status ASC, endDateTs ASC` (تكليفات قاربت على الانتهاء) |
| `authorizationAssignments` | `uid ASC, status ASC, endDateTs ASC` (تكليفات خادم) |
| `authorizationAssignments` | `dutyKey ASC, status ASC, endDateTs ASC` (مكلفون بمسؤولية) |
| `authorizationRequests` | `status ASC, createdAt DESC` (طلبات معلّقة) |
| `authorizationRequests` | `targetUid ASC, status ASC` |
| `finalApprovalDelegations` | `uid ASC, active ASC, endDateTs ASC` |
| `auditLogs` | `action ASC, createdAt DESC` |

---

## 3) مصفوفة الأدوار والصلاحيات (RBAC)

مفاتيح الموارد = `ACCESS_RESOURCES`، الأفعال = `ACCESS_ACTIONS` (من `constants.js`).

| المورد \\ الفعل | Father\_priest | Service\_manager | Assistant | Control\_exams | Competitions | Spiritual | Subject\_teacher | Attendance\_rec | Servant |
|---|---|---|---|---|---|---|---|---|---|
| students | كل الأفعال | view/edit/export | view | view/edit | view | view | view | view | view |
| servants | manageUsers | view/edit | view | view | view | view | view | view | view |
| attendance | edit | edit | view | view | view | view | view | **edit (نطاق)** | view |
| grades | edit/approve | edit/approve | view | **edit/create** | **edit/create** | view | **edit (مادته)** | view | view |
| spiritualNotes | approve | approve | view | **approve (مبدئي)** | view | **edit/approve** | view | view | view |
| curriculum | edit | edit | view | view | view | view | view | view | view |
| reports | export | export | view | view/export | view/export | view/export | view | view | view |
| system | manageSettings/Permissions | view | — | — | — | — | — | — | — |
| audit | viewAuditLog | view | — | — | — | — | — | — | — |

### قواعد محورية
- **الاعتماد النهائي** (approve نهائي على grades/spiritualNotes) لا يُمنح بالمصفوفة، بل بـ `finalApprovalDelegations` السارية فقط.
- **مسؤول المادة** لا يرى ولا يعدّل إلا صفوف درجات مادته ضمن `scope.subjects`.
- **مسجل الغياب** يحصل على `attendance.edit` فقط، دون أي فعل آخر.
- **الخادم العادي** = `view` فقط على كل الموارد، وممنوع `approve` و`edit` و`create`.

---

## 4) مخطط حالات التكليف والطلبات

### 4.1 حالة التكليف (`authorizationAssignments.status`)
```
                 start>now
     [create] ─────────────▶ scheduled
                 start<=now
     [create] ─────────────▶ active
     scheduled ──(now>=start)──▶ active      (تُحسب في القواعد بالإسقاط)
     active    ──(now>end)────▶ expired      (تلقائي زمنيًا)
     any       ──(إلغاء يدوي)─▶ revoked      (سحب فوري للصلاحيات)
     expired/revoked ──(تجديد)─▶ جديد (renewedFrom)
```
- `expired` و`revoked` **لا يُحذفان** — يبقيان للسجل.
- **التداخل المتعارض ممنوع**: لا يمكن أن يكون للمستخدم تكليفان `active` بنفس `dutyKey` وذات نطاق متقاطع.

### 4.2 حالة الطلب (`authorizationRequests.status`)
```
[pending] ──يعتمد الأب الكاهن (≠ مقدّم الطلب)──▶ [approved] ──▶ ينشئ assignment
[pending] ──يرفض────▶ [rejected] (مع سبب)
```

### 4.3 حالة الحساب (`users.accountStatus`) — مستقلة تماماً
```
pending ─▶ active ─▶ suspended ─▶ active
              │            │
              └────▶ archived ◀────┘  (لا حذف)
```
> مثال مسموح: `accountStatus = active` + `assignment.status = expired` (خادم عادي نشط).

---

## 5) محرك التفويض (Authorization Engine)

### 5.1 طبقات الإنفاذ (Defense in Depth)
1. **العميل (UI):** إظهار/إخفاء فقط — لا يُعتمد عليه للأمان.
2. **الإسقاط الخادمي** `authorizations/{uid}`: يحمل `grants + نافذة زمنية` لكل تكليف.
3. **Firestore Rules:** تفحص `authorizations/{uid}` **وتقارن `request.time` بالنافذة** — إنفاذ لحظي مستقل عن أي جدولة.

### 5.2 خوارزمية حساب الصلاحيات (Effective Permissions)
```
effectivePermissions(uid, now):
  rows = query authorizationAssignments
           where uid==uid and status in [scheduled, active]
           and startDateTs<=now and endDateTs>=now
  validate rows.length <= 4
  for each resource:
    merge grants only when scope and validity window are identical
    reject a second distinct scope/window for the same resource
  return { resource: { windows: [...] } }
```
- تُنفَّذ خادمياً وتُخزَّن في `authorizations/{uid}.permissions`.

### 5.3 منع التصعيد الذاتي
- تكليف دور إداري (`service_manager`/`assistant`) → `decidedByUid` يجب أن يكون **الأب الكاهن**.
- لا يستطيع أي مستخدم منح نفسه تكليفاً أعلى منه.
- تعديل `grants`/`scope` مقيّد بقواعد (لا كتابة مباشرة من العميل).

---

## 6) قواعد Firestore الحالية وملاحظات التصميم

التنفيذ المحلي الفعلي موجود في `public/firestore.rules`، وتغطيه `tests/firestore-rules.test.cjs`. يفرض الإنفاذ الزمني عبر `request.time`، ويقصر قراءة/كتابة `activeSessions` على UID الموثق والجلسات المملوكة له أو الأدوار المخولة. الإسقاط الحالي يقبل **أربعة تكليفات كحد أقصى**، بشرط ألا ينتج أكثر من نافذة زمنية/نطاق واحدة للمورد نفسه. نتائج Emulator الحالية 10/10، لكن بعض حالات الرفض تسجل `evaluation error` وتحتاج إغلاقاً قبل النشر.

**تنبيه:** لا تستخدم مقتطفات القواعد القديمة الواردة في نسخ سابقة من هذا التصميم. ملف القواعد الوحيد المعتمد للمراجعة هو `public/firestore.rules`، وصيغة الإسقاط الفعلية هي `authorizations/{uid}.permissions[resource].windows`.

### قواعد محورية
- `authorizationAssignments`: قراءة المكلّف أو الأب الكاهن أو صاحب منحة `manageUsers`؛ لا كتابة من العميل.
- `authorizations/{uid}`: قراءة المالك فقط؛ لا كتابة من العميل.
- `admin/{uid}`: القراءة للمالك أو الأب الكاهن؛ لا كتابة من العميل (`allow write: if false`).
- `DEV/{uid}`: القراءة للمالك فقط؛ لا كتابة من العميل (`allow write: if false`).
- `finalApprovalDelegations`: الإنشاء/التحديث للأب الكاهن فقط؛ لا حذف.
- `authorizationRequests`: الإنشاء للمستخدم النشط مع `requestedByUid == uid()`؛ التعديل والاعتماد خادميان فقط حالياً.
- `users`: تعديل الحقول الحساسة متاح للأب الكاهن وفق قائمة مفاتيح مسموحة؛ لا حذف.

> **مفتاح الحماية (بند 2):** القواعد تقرأ **النافذة الزمنية** بنفسها من الإسقاط، فلا تعتمد على أي وظيفة مجدولة لإنهاء الصلاحية.

### حالة النشر والاختبار

- القواعد في المستودع محلية فقط ولم تُنشر إلى `khodam-app`.
- اختبارات Emulator تغطي الصلاحيات الزمنية والنطاق ومنع الحذف وملكية الجلسة؛ أحدث تشغيل 10/10 ولم يسجل تجاوز حد 1000 تعبير.
- بعض الطلبات المرفوضة ما زالت تسجل `evaluation error`. الرفض مغلق، لكن يلزم تشخيصه وإزالة أخطاء التقييم قبل اعتماد القواعد للإنتاج.
- الكتابة إلى `authorizations`, `authorizationAssignments`, `admin`, `DEV`, و`auditLogs` خادمية فقط؛ يلزم تنفيذ الخدمة في القسم 7 قبل منح صلاحيات تشغيلية.

---

## 7) خدمة التفويض الخادمية (غير منفذة بعد)

الدوال التالية ما زالت متطلبات تنفيذ وليست متاحة في المشروع حالياً. هذا هو العائق الوظيفي الأهم بعد تهيئة الأب الكاهن: القواعد تمنع العميل من تعديل التكليفات والإسقاط والطلبات المعتمدة، ولا توجد خدمة بديلة تنفذ هذه العمليات.

| الدالة | النوع | الوظيفة |
|---|---|---|
| `onAssignmentWrite` | Firestore `onWrite(authorizationAssignments/{id})` | إعادة حساب `authorizations/{uid}` فوراً + `auditLogs`. |
| `onApprovalDelegationWrite` | `onWrite` | تحديث إسقاط الاعتماد النهائي. |
| `onRequestApprove` | Firestore trigger على `authorizationRequests` | عند `approved` → إنشاء `authorizationAssignment` + تدقيق. |
| `recomputeAuthorizations` | Callable (admin) | إعادة بناء الإسقاط يدوياً عند الحاجة. |
| `expireAssignmentsJob` | Scheduled (يومي) | **تنظيف فقط**: تحويل `status: active→expired` وتحديث الإسقاط. *(ليس مسؤولاً عن الأمان)* |
| `bootstrapDeveloper` | Admin SDK (خارج الوظائف) | تسجيل `DEV/{uid}` للمطور — لا زر في الواجهة. |

- عند التفعيل مستقبلاً: تُضاف `"functions"` في `firebase.json`.
- **كل** عملية حساسة تتحقق أيضاً في القواعد → حتى لو فشلت/تأخرت الوظائف، الأمان قائم.

---

## 8) واجهات المستخدم (UI Contracts — تصميم)

### 8.1 شاشة إضافة خادم (4 مراحل)
1. **البيانات الشخصية:** الاسم، الهاتف، البريد (معرف الدخول)، الكود التلقائي.
2. **نوع الحساب:** الأب الكاهن / أمين خدمة / أمين مساعد / خادم.
3. **الحالة والمواد:** `accountStatus` (نشط/معلق/بانتظار التفعيل) + المواد (اختياري).
4. **التكليفات والصلاحيات:** المسؤولية الإدارية + النطاق + `startDateTs` + `endDateTs` + `grants` + **مُصدر التكليف**.
   - خيار «توليد طلب» بدل الإنشاء المباشر عند عدم امتلاك صلاحية التعيين.

### 8.2 كروت الأدوار المستقلة (بديل الكروت الحالية)
- كارت لكل مسؤولية (الأب الكاهن، أمين الخدمة، الأمين المساعد، الكنترول، المسابقات، النوته، المواد، الغياب) يعرض: **العدد + الحالة**.
- قسم **متابعة التكليفات**: «قاربت على الانتهاء» + «منتهية».
- فتح الكارت → قائمة المكلفين + التواريخ + الحالة + أزرار (تجديد/إنهاء) حسب الصلاحية.

### 8.3 الصلاحيات في الواجهة
- `can(user, resource, action)` تقرأ الإسقاط للعرض فقط؛ الإنفاذ الحقيقي في القواعد.

---

## 9) خطة التهيئة للمشروع القائم + التعامل مع البيانات القديمة

> **الوضع الحالي:** المشروع الهدف `khodam-app` قائم وفيه بيانات `activeSessions` على الأقل. لا تبدأ تهيئة تفترض خلو قاعدة البيانات، ولا تنقل سجلات الجلسات القديمة تلقائياً. يظل أي ترحيل أوسع متوقفاً على جرد البيانات والنسخ الاحتياطي وموافقة المستخدم.

### 9.أ — تهيئة المشروع القائم (المسار المعتمد بعد الجرد)
| الخطوة | الإجراء |
|---|---|
| P1 | التحقق من خدمات Firestore و Auth و Hosting وإعداداتها في `khodam-app`؛ لا تنشئ مشروعاً مكرراً. |
| P2 | نشر قواعد Firestore المنقحة على المشروع القائم بعد نجاح Emulator وأخذ نسخة احتياطية. |
| P3 | نشر الفهارس المركّبة (القسم 2.10). |
| P4 | Bootstrap لحساب الأب الكاهن عبر Admin SDK فقط (`admin/{uid}` + `users/{uid}`)؛ إضافة `DEV/{uid}` للمطور إجراء منفصل عند الحاجة. |
| P5 | Seed للإعدادات: `settings/main` (الأترام، الكتب، المواد، الأوزان، السياسات) بقيم نظيفة. |
| P6 | Seed للبيانات الأساسية: المواد، الكتب، سنوات الدفعات، الأترام. |
| P7 | إنشاء الحسابات الابتدائية (الأب الكاهن + الخدام) عبر مسار التكليف الجديد (لا `roleAssignments`). |
| P8 | توليد `authorizations/{uid}` إسقاط ابتدائي لكل حساب. |
| P9 | مطابقة `config.js` + `.firebaserc` مع المشروع القائم `khodam-app`؛ لا تنشئ مشروعاً مكرراً. |
| P10 | اختبارات Emulator (القسم 10) على قاعدة الاختبار قبل أي نشر إنتاجي. |

### 9.ب — نقل البيانات من المشروع القديم (خيار احتياطي — غير مطلوب افتراضاً)
| الخطوة | الإجراء |
|---|---|
| M1 | أخذ **نسخة احتياطية** كاملة (تصدير) من المشروع القديم قبل أي نقل. |
| M2 | قراءة `servants[].roleAssignments[]` القديمة (إن وُجدت). |
| M3 | تحويل كل عنصر → مستند `authorizationAssignments` (map: `duty→dutyKey`, `role→grants`, `startDate→startDateTs`, `endDate→endDateTs`, `active→status`). |
| M4 | العناصر بلا `endDate` → `endDateTs = null` مع وسم `legacyOpen: true` (تُستكمل لاحقاً). |
| M5 | بناء `authorizations/{uid}` إسقاط ابتدائي لكل خادم منقول. |
| M6 | نقل/إعادة إنشاء حسابات Auth (لا يمكن نقل كلمات المرور — تُستخدم روابط إعادة التعيين). |
| M7 | نقل انتقائي للبيانات الأساسية (دارسين/خدام/حضور) عبر سكربت Admin SDK. |
| M8 | **ترحيل تجريبي** على Emulator أولاً، ثم مراجعة قبل النشر. |
| M9 | التحقق من التطابق، ثم إيقاف المشروع القديم (بلا حذف فوري). |

- **قابلية الرجوع:** يبقى المشروع القديم كما هو حتى اجتياز Gate G، ولا تُحذف أي بيانات منه.

### 9.ج — سجل إغلاق الخطوات

| الخطوة | الحالة | الملاحظة / المطلوب |
|---|---|---|
| P1 | جزئي | مشروع `khodam-app` وFirestore موجودان. تأكيد إعدادات Auth وHosting ومطابقة `authDomain`, `storageBucket`, `appId` من Console ما زال مطلوباً. |
| P2 | محلي فقط | القواعد لم تُنشر. أحدث Emulator أعطى 10/10، لكنه سجل أخطاء تقييم لبعض الرفضيات؛ أصلحها قبل النشر. |
| P3 | محلي فقط | `firestore.indexes.json` مرتبط في `firebase.json`، لكن الفهارس لم تُنشر. |
| P4 | ينتظر UID | سكربت Bootstrap جاهز ويوقف نفسه إذا كانت مستندات UID موجودة. لا تشغّله قبل تحديد UID حساب الأب الكاهن ومراجعة المستندات الحالية. |
| P5–P6 | لم ينفذا | لا توجد موافقة/مصادر معتمدة لتهيئة إعدادات الترم والمواد والكتب والسنوات. لا تُنشأ قيم افتراضية تخمينية. |
| P7–P8 | محجوبان | يلزم ربط ملفات المستخدمين/الخدام بحسابات Authentication وتنفيذ Cloud Functions أو Admin SDK لإصدار التكليفات وبناء الإسقاط. |
| P9 | محلياً مكتمل | `config.js` و`.firebaserc` يشيران إلى `khodam-app`؛ القيم التفصيلية تحتاج مطابقة Console. |
| P10 | جزئي | `npm test` يمر 59/59 وEmulator 10/10؛ ما زالت أخطاء التقييم في بعض الرفضيات تمنع اعتماد النشر، كما أن بقية سيناريوهات التصميم ليست كلها اختبارات منفذة. |

#### معالجة `activeSessions` القديمة

السجل الظاهر في Console وفيه `uid: null` و`userRole: admin` هو سجل من مخطط قديم. لا يمكن استنتاج UID Authentication منه، ولا يجوز تحويل `userId` أو `userCode` إلى UID. اتركه محفوظاً كسجل تاريخي؛ بعد تفعيل القواعد الجديدة لن يستطيع المستخدم العادي قراءته أو تحديثه كأنه جلسة مملوكة له. تبدأ الجلسات الجديدة بـ UID من Firebase Authentication، وتُنشأ مستندات الهوية النشطة منفصلة عبر Bootstrap.

### 9.د — تهيئة الحسابات الرسمية (`provision-accounts.mjs`)

هيكل المجموعات المعتمد: `users` (أساس الدخول، Document ID = UID)، `admin` (الأب الكاهن ومسؤولو الخدمة)، `DEV` (المطور)، `students`، `servants` (بالحروف الصغيرة كما في الكود الحالي).

| الحساب | المجموعة (سجل القيادة) | `users/{uid}` | الصلاحية |
|---|---|---|---|
| الأب الكاهن | `admin` (`role: father_priest`) | نعم | اعتماد نهائي وإشراف |
| المطور | `DEV` (`role: developer`) | نعم | إدارة تقنية (إعدادات/تدقيق/مستخدمون) — بلا اعتماد نهائي |
| أمين خدمة إعداد الخدام | `admin` (`role: service_manager`) | نعم | إدارة الخدمة وفق التكليف |
| الأمين المساعد | `admin` (`role: assistant`) | نعم | صلاحيات الأمين المساعد |
| باقي الآباء الكهنة | `admin` (`role: father_priest`) | نعم | صلاحيات كهنوتية حسب التفويض |

> عضوية `admin` وحدها لا تمنح صلاحيات كهنوتية؛ الصلاحيات الفعلية تُحدد من نظام التكليفات والتفويض. والمطور لا يحصل على الاعتماد النهائي.

**خطوات السكربت (`npm run provision:accounts`):**
1. التأكد من وجود الحساب في Firebase Authentication (بـ UID أو البريد).
2. مطابقة UID مع البريد المسجل في Authentication.
3. إنشاء `users/{uid}` وربطه بالحساب.
4. إنشاء المستند المقابل داخل `admin` أو`DEV`.
5. إضافة بيانات الدور وحالة الحساب ونطاق الصلاحيات.
6. الإنشاء **دون حذف أو استبدال** لأي مستند قائم.
7. تسجيل نتيجة كل عملية في تقرير تنفيذ.
8. **إيقاف العملية عند وجود تعارض** بدل تعديل بيانات الحساب تلقائياً.

- المرحلة 1 (فحص تعارض) تُنفَّذ قبل أي كتابة؛ أي مستند UID موجود مسبقاً في `users` أو`admin` أو`DEV` أو`authorizations` يوقف السكربت بالكامل ولا يُكتب شيء.
- المرحلة 2 تكتب كل حساب داخل `runTransaction` مع إعادة التحقق من عدم وجود المستند.
- يتطلب `FIREBASE_PROJECT_CONFIRM=khodam-app` وApplication Default Credentials؛ لا يعدّل Authentication ولا كلمات المرور.

---

## 10) خطة اختبارات Emulator

| # | السيناريو | المتوقع |
|---|---|---|
| E1 | خادم عادي يحاول `grades.edit` | ❌ رفض |
| E2 | مسؤول مادة يعدّل مادة أخرى | ❌ رفض |
| E3 | مسؤول مادة يعدّل مادته ضمن النطاق | ✅ نجاح |
| E4 | مسجل غياب يحاول تعديل درجات | ❌ رفض |
| E5 | تكليف ساري (now داخل النافذة) | ✅ يُنفّذ |
| E6 | نفس التكليف بعد `endDateTs` | ❌ رفض تلقائي (حتى دون تشغيل Job) |
| E7 | تكليف `scheduled` (start في المستقبل) | ❌ رفض الآن |
| E8 | تجديد تكليف → تكليف جديد مرتبط بـ `renewedFrom` | ✅ مع بقاء القديم |
| E9 | لا يستطيع العميل اعتماد طلبه أو تعديل حالته | ❌ رفض؛ مغطى جزئياً بمنع تحديث الطلب |
| E10 | خدمة خادمية تعتمد طلب الأب الكاهن وتنشئ التكليف | ✅ مطلوب؛ الخدمة والاختبار غير منفذين |
| E11 | إلغاء تكليف → سحب فوري للصلاحيات | ✅ فور الإلغاء |
| E12 | تعديل `authorizations/{uid}` من العميل | ❌ رفض |
| E13 | محاولة تعديل `isDeveloper`/`admin`/`DEV` | ❌ رفض |
| E14 | `approve` دون تفويض اعتماد ساري | ❌ رفض |
| E15 | `approve` مع تفويض اعتماد ساري | ✅ نجاح |
| E16 | إنهاء تكليف أمين → الحساب يبقى `active` كخادم عادي | ✅ بلا فقدان بيانات |
| E17 | تداخل تكليفين متعارضين لنفس المسؤولية | ❌ رفض |
| E18 | لا حذف لأي تكليف/حساب (أرشفة فقط) | ✅ |

---

## 11) مطابقة شروط الاكتمال (بند 20) وحل تعارضات المرحلة A

| الشرط | كيف يُنفَّذ في التصميم | تعارض A المُعالَج |
|---|---|---|
| الأب الكاهن يعيّن أمين/مساعد | `authorizationRequests approved by father_priest` | A7 |
| الأمين يقدّم طلباً ولا يعتمده | تحديث الطلبات محجوب من العميل؛ خدمة الاعتماد الخادمية يجب أن تتحقق من اختلاف المعتمد عن مقدّم الطلب | A7 |
| مدة إلزامية للصفات | `endDateTs` إلزامي | A1 |
| المسؤوليات التخصصية محددة زمنياً | نفس الكيان بنوع `specialized` | A8 |
| الصلاحيات تعمل خلال المدة فقط | فحص `request.time` في القواعد | A1 |
| انتهاء بلا تدخل يدوي | سقوط زمني في القواعد + Job تنظيف | A1, A10 |
| الحساب يبقى نشطاً | فصل `accountStatus` عن `status` | A4 |
| التحول لخادم عادي بلا فقدان | لا حذف + إسقاط جديد | A4 |
| التجديد/الإنهاء المبكر | `renewedFrom` + `revoked` | A6 |
| لا تلاعب من المتصفح | كتابة الإسقاط/التكليفات خادمية فقط | A2, A3 |
| الاعتماد النهائي مستقل | `finalApprovalDelegations` | A5 |
| مسؤول المادة محصور | `scope.subjects` | A8 |
| مسجل الغياب بلا صلاحيات زائدة | `grants` مفرد | A8 |
| كل العمليات في Audit | `auditLogs` + triggers | A11 |
| لا حذف للحسابات/التكليفات | أرشفة/إنهاء فقط | A6 |
| اختبارات Emulator تنجح | قسم 10 | — |
| المطور منفصل | `DEV/{uid}` + Admin SDK فقط | A9 |
| مراجعة أمن إنشاء الحساب | توحيد مسار الإنشاء | A11 |

---

## 12) المخاطر والقرارات المفتوحة

- **ميزانية التعبير:** الاختبار الأخير لم يسجل تجاوز حد 1000 تعبير، لكنه سجل `evaluation error` في بعض الرفضيات؛ يجب تشخيصها وإضافة تحقق يمنع أخطاء التقييم قبل النشر.
- **حد الإسقاط:** أربعة تكليفات لكل مستخدم، ونافذة واحدة لكل مورد. أي تعديل لهذا الحد أو توسعة تعدد النوافذ يتطلب اختبار ميزانية Emulator من جديد.
- **خدمة التفويض:** لا توجد وظائف خادمية تنشئ التكليفات أو تعيد بناء الإسقاط أو تكتب `auditLogs`؛ إدارة الصلاحيات غير مكتملة.
- **قراءة الاستعلامات:** Firestore Rules لا تصفي نتائج الاستعلام؛ يجب أن تكون استعلامات الأدوار المحدودة ضيقة بما يطابق النطاق.
- **مسار إنشاء الحساب عبر `studentRegistrationAuth`:** يحتاج مراجعة أمنية مستقلة، والتأكد من أن حساب الإنشاء الثانوي لا يصبح مصدراً لهوية المستخدم الحالي.
- **البيانات القديمة:** سجلات `activeSessions` ذات UID الفارغ تبقى بيانات تاريخية غير موثقة؛ لا تربطها بحساب جديد آلياً ولا تحذفها دون جرد ونسخة احتياطية وموافقة.
- **تواريخ قديمة بلا نهاية:** تُوسم `legacyOpen` وتُستكمل يدوياً بعد موافقة الأب الكاهن.

---

## 13) الخطوات المتبقية

1. تشخيص أخطاء تقييم القواعد التي تظهر في بعض الرفضيات وإغلاقها، ثم إعادة اختبارات Emulator دون تجاوز ميزانية أو أخطاء تقييم.
2. تنفيذ Cloud Functions/Admin SDK لمعالجة الطلبات، إنشاء التكليفات، بناء الإسقاط وكتابة سجل التدقيق، مع اختبارات وحدات وEmulator.
3. مطابقة مخطط `users` و`servants` الحالي وتعيين UID حقيقي لكل حساب يراد تفعيله؛ لا تستخدم سجلات الجلسات القديمة لإثبات الهوية.
4. جرد البيانات الموجودة وأخذ نسخة احتياطية قبل أي Seed أو تنظيف أو ترحيل.
5. بعد إغلاق ما سبق، الحصول على UID الأب الكاهن وتأكيده، تنفيذ Bootstrap، ثم نشر القواعد والفهارس بموافقة صريحة ومراجعة النتيجة في Firebase Console.

**لا Deploy ولا Migration ولا حذف لبيانات الإنتاج في هذه المرحلة.**
