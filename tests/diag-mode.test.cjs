/* وضع التشخيص ‎?diag=1: يكتب كل وثيقة على حدة ويسمّي الفاشلة بمسارها ورمزها.
   بلا الوسم لا يتغير أي سلوك — كل الشروط مقيّدة بـdiagOn(). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');
const service = read('public/js/services/term-settings.service.js');

test('the diagnostic is gated on the query flag and changes nothing without it', () => {
  assert.ok(service.includes("new URLSearchParams(location.search).get('diag') === '1'"), 'الوسم هو المفتاح');
  const persist = service.slice(service.indexOf('function persist(record)'), service.indexOf('function persistApproval'));
  assert.ok(persist.includes('if (diagOn())'), 'حفظ النسخة');
  assert.ok(persist.indexOf('if (diagOn())') < persist.indexOf('return Promise.resolve(write());'), 'والمسار العادي كما هو');
  const approval = service.slice(service.indexOf('function persistApproval'), service.indexOf('function upsertLocal'));
  assert.ok(approval.includes('if (diagOn())'), 'الاعتماد');
  assert.ok(approval.includes('batch.commit()'), 'والدفعة الواحدة كما هي بلا وسم');
});

test('each write is reported alone: path, error code, message, and the identity the rules compare', () => {
  ['termSettings', 'changeRecords', 'settings', 'notifications', 'logs', 'approvalRequests'].forEach(label => {
    assert.ok(service.includes(`'${label}'`), `خطوة ${label} مبلَّغة`);
  });
  assert.ok(service.includes('authUid'), 'معرّف المستخدم كما تراه القاعدة');
  assert.ok(service.includes('stateUid'), 'وكما يراه التطبيق');
  assert.ok(service.includes('approvedByUid='), 'وقيمة approvedByUid المرسلة');
  assert.ok(service.includes('error?.code'), 'ورمح الخطأ');
  assert.ok(service.includes("typeof showToast === 'function'"), 'والبلاغ على الشاشة لا في الطرفية وحدها');
});

test('the diagnostic prints types, key hygiene, the rule flags, and the server state', () => {
  assert.ok(service.includes('isFirestoreTimestamp'), 'نوع الطابع الزمني لا قيمته');
  assert.ok(service.includes('versionIsInteger'), 'version is int');
  assert.ok(service.includes('effectiveFromIsTimestampLike'), 'effectiveFrom is timestamp');
  assert.ok(service.includes('effectiveFromInFuture') && service.includes('termStartTsInFuture'), 'الشرطان الزمنيان');
  assert.ok(service.includes('directApprovalReasonLength'), 'طول سبب الاعتماد');
  assert.ok(service.includes('undefinedKeys') && service.includes('nanKeys'), 'مفاتيح undefined وNaN');
  assert.ok(service.includes('getDocFromServer'), 'حال الوثيقة على الخادم لا في الذاكرة');
  assert.ok(service.includes('localDraftVersion'), 'ونسخة المسودة المحلية للمقارنة');
  assert.ok(service.includes('willAffect='), 'وهل settingsVersion متغيّر فعلًا');
  const guard = service.slice(service.indexOf('async function diagInspectTerm'), service.indexOf('function persist(record)'));
  assert.ok(guard.includes('diagSay('), 'البلاغ على الشاشة أيضًا');
});

test('the draft can be edited in place: the rules carry a draft-to-draft branch that does not touch approval', () => {
  const rules = read('firebase/firestore.rules');
  const fn = rules.slice(rules.indexOf('function termSettingsUpdateAllowedV2'), rules.indexOf('match /termSettings/{versionId}'));
  assert.ok(fn.includes('let draftEdit ='), 'مسار تعديل المسودة');
  assert.ok(fn.includes("resource.data.status == 'draft'\n        && request.resource.data.status == 'draft'"), 'المسودة تبقى مسودة');
  assert.ok(fn.includes('(isPriest || isManager)'), 'المحرّر: الأب الكاهن أو أمين خدمة بتكليفه');
  assert.ok(fn.includes('request.resource.data.submittedByUid == request.auth.uid'), 'الكاتب هو المحرّر');
  assert.ok(fn.includes('request.resource.data.termStartTs == resource.data.termStartTs'), 'ولا تتغيّر بداية الترم');
  assert.ok(fn.includes('&& (draftEdit || ('), 'مسار الاعتماد كما هو حرفيًا');
  assert.ok(fn.includes('&& isPriest\n        && request.resource.data.approvedByUid == request.auth.uid'), 'شروط الاعتماد لم تُوَسَّع');
});

test('saving over an approved version creates the next one instead', () => {
  assert.ok(service.includes('function persistGuarded(record)'), 'حفظ محروس');
  assert.ok(service.includes('getDocFromServer(doc(db, COLLECTIONS.TERM_SETTINGS, target))'), 'يقرأ حال الوثيقة من الخادم');
  assert.ok(service.includes("record.version = Number(record.version) + 1;"), 'ويُرقّي النسخة');
  assert.ok(service.includes('const write = persistGuarded(next)'), 'saveDraft يستعمله');
  assert.ok(service.includes('approvedByUid = \'\''), 'وتُصفَّر حقول الاعتماد');
});

test('the diagnostic also reads the server document and the developer account', () => {
  assert.ok(service.includes('diagInspectDev'), 'فحص حساب المطوّر');
  assert.ok(service.includes("read('dev')") && service.includes("read('DEV')"), 'dev وDEV');
  assert.ok(service.includes('submittedByUid'), 'وهوية كاتب الوثيقة على الخادم');
});

test('the settings version is never computed in the client, and the change record demands a server stamp', () => {
  const service2 = read('public/js/services/term-settings.service.js');
  assert.ok(service2.includes('delete nextSettings.settingsVersion;'), 'الإصدار يضبطه الحفظ من الخادم');
  assert.ok(!service2.includes('parseFloat(base.settingsVersion)'), 'ولا جمع عشري يقفز خطوة');
  const record = read('public/js/services/change-record.service.js');
  assert.ok(record.includes("if (!stamp) throw new Error('سجل التغيير بلا ختم وقت الخادم"), 'الختم إلزامي بخطأ صريح');
  assert.ok(service2.includes('isServerTimestamp'), 'والتشخيص يقول هل الختم من الخادم');
  assert.ok(service2.includes('diagInspectRecord'), 'ويطبع السجل كما بُني');
});
