/* إعدادات الترم بإصدارات: مسودة لا تُطبَّق، اعتماد نهائي من الأب الكاهن،
   الإصدار المعتمد لا يُعدَّل، لا أثر رجعي، والقفل بعد بداية الترم افتراضي
   ومسار التغيير أثناء الترم مفتاح لا يُغيّر شكل البيانات. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

function boot({ records = [], students = [], servants = [], blocked = {} } = {}) {
  const writes = [];
  const notifications = [];
  const AppData = {
    termSettings: records.slice(),
    students, servants,
    settings: {
      termSettingsMidTermBlocked: blocked,
      termCatalog: [
        { id: 'T1', academicYear: '2026/2027', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: day(10), endDate: day(120) },
        { id: 'T2', academicYear: '2026/2027', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', startDate: day(200), endDate: day(300) }
      ]
    }
  };
  const Helpers = {
    isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest',
    isServiceManager: s => String(s?.role || '').toLowerCase() === 'service_manager'
  };
  const requestCalls = [];
  const DB = { addNotification: n => { notifications.push(n); return Promise.resolve({ id: `n${notifications.length}` }); }, setSettings: () => Promise.resolve() };
  const ApprovalCenter = { submitRequest: (actor, input) => { requestCalls.push(input); return { id: `apr-${requestCalls.length}`, ...input }; } };
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Promise, Map,
    setTimeout, clearTimeout,
    AppData, Helpers, DB, ApprovalCenter,
    COLLECTIONS: { TERM_SETTINGS: 'termSettings' },
    db: {}, doc: (db, col, id) => ({ col, id }),
    setDoc: (ref, data) => { writes.push({ col: ref.col, id: ref.id, data: JSON.parse(JSON.stringify(data)) }); return Promise.resolve(); },
    SystemConfig: {
      successPolicy: () => ({ minExamEntryPercent: 65, spiritualRequired: 65, courseworkRequired: 55 }),
      spiritualPolicy: () => ({ confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5 })
    }
  });
  vm.runInContext(read('public/js/services/term-settings.service.js') + '\n;globalThis.__ts = TermSettings;', context);
  return { TermSettings: context.__ts, AppData, writes, notifications, requestCalls };
}

const amin = { type: 'servant', data: { uid: 'amin-1', name: 'أمين الخدمة', role: 'service_manager' } };
const priest = { type: 'priest', data: { uid: 'priest-1', name: 'الأب الكاهن', role: 'priest' } };

const approvedRecord = (overrides = {}) => ({
  id: 'T1_v1', termId: 'T1', version: 1, status: 'approved', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول',
  startDate: day(10), termStartTs: new Date(Date.now() + 10 * 86400000).toISOString(),
  effectiveFrom: new Date(Date.now() + 10 * 86400000).toISOString(),
  attendancePercent: 65, absencePercent: 35, spiritualPercent: 65, examEntryPercent: 65, yearWorksPercent: 55,
  lessonsToPrepare: 5, confessionTermMin: 3, communionTermMin: 12, nonSubmissionMonths: 3, noteDeadlineDay: 5,
  submittedByUid: 'amin-1', approvedByUid: 'priest-1', approvedByName: 'الأب الكاهن', approvedAt: '2026-12-01',
  ...overrides
});

test('a draft version is saved with a future effect and applies to nobody', async () => {
  const { TermSettings, writes } = boot();
  const saved = TermSettings.saveDraft('T1', { attendancePercent: 70 }, amin);
  await saved.write;
  const stored = writes.find(w => w.col === 'termSettings');
  assert.ok(stored, 'الوثيقة كُتبت');
  assert.equal(stored.id, 'T1_v1');
  assert.equal(stored.data.status, 'draft');
  assert.equal(stored.data.version, 1);
  assert.ok(stored.data.effectiveFrom, 'للإصدار تاريخ سريان');
  assert.equal(TermSettings.currentVersion('T1'), null, 'المسودة لا تُطبَّق');
  assert.equal(TermSettings.statusOf('T1'), 'draft');
});

test('an effect date in the past is refused: no retroactive settings', () => {
  const { TermSettings } = boot();
  assert.throws(() => TermSettings.saveDraft('T1', { attendancePercent: 70 }, amin, { effectiveFrom: day(-3) }), /المستقبل/);
});

test('only the father priest approves, and an approved version cannot be edited', async () => {
  const { TermSettings } = boot();
  assert.throws(() => TermSettings.approve('T1', amin, {}), /الكاهن/);
  await TermSettings.saveDraft('T1', { attendancePercent: 70 }, amin).write;
  assert.throws(() => TermSettings.approve('T1', amin, {}), /الكاهن/);
  const approved = TermSettings.approve('T1', priest, {});
  await approved.write;
  assert.equal(approved.record.status, 'approved');
  assert.equal(TermSettings.versionsFor('T1')[0].status, 'approved', 'الإصدار معتمد');
  assert.equal(TermSettings.statusOf('T1'), 'scheduled', 'معتمد ويسري من بداية الترم');
  assert.throws(() => TermSettings.approve('T1', priest, { version: 1 }), /معتمد بالفعل/);
});

test('the father priest who wrote the draft approves it himself, and a recorded direct reason is still kept', async () => {
  /* الوصف الوظيفي V4: الأب الكاهن ينشئ ويعتمد بنفسه، ولا يُطلب منه تبرير قراره */
  const { TermSettings } = boot();
  await TermSettings.saveDraft('T1', { attendancePercent: 70 }, priest).write;
  const own = TermSettings.approve('T1', priest, {});
  await own.write;
  assert.equal(own.record.approvalPath, 'priest_self');
  assert.equal(own.record.approvedByUid, priest.data.uid);

  /* والمسار المباشر بسبب مكتوب يبقى متاحًا ومُسجَّلًا */
  const second = boot();
  await second.TermSettings.saveDraft('T1', { attendancePercent: 70 }, priest).write;
  const direct = second.TermSettings.approve('T1', priest, { directReason: 'اعتمدتها مباشرة لغياب أمين الخدمة' });
  await direct.write;
  assert.equal(direct.record.approvalPath, 'direct_final');
  assert.equal(direct.record.directApprovalReason, 'اعتمدتها مباشرة لغياب أمين الخدمة');
});

test('a started term refuses a plain save and takes the change only as a request with a reason', async () => {
  const started = [approvedRecord({
    startDate: day(-30),
    termStartTs: new Date(Date.now() - 30 * 86400000).toISOString(),
    effectiveFrom: new Date(Date.now() - 30 * 86400000).toISOString()
  })];
  const env = boot({ records: started });
  const { TermSettings } = env;
  assert.equal(TermSettings.isLocked('T1'), true);
  assert.throws(() => TermSettings.saveDraft('T1', { attendancePercent: 80 }, amin), /سبب/);
  const next = TermSettings.saveDraft('T1', { attendancePercent: 80 }, amin, { reason: 'تعديل نسبة الحضور بعد مراجعة الكنترول' });
  await next.write;
  assert.equal(next.record.version, 2);
  assert.equal(next.record.midTermChange, true);
  assert.equal(next.record.changeReason, 'تعديل نسبة الحضور بعد مراجعة الكنترول');
  assert.equal(TermSettings.statusOf('T1'), 'change_pending', 'الحالة تقول: نافذة وتعديل ينتظر الاعتماد');
  assert.equal(TermSettings.currentVersion('T1').version, 1, 'لا يُطبَّق قبل الاعتماد');
  assert.ok(env.requestCalls.some(r => r.operationType === 'term_settings_midterm'), 'الطلب يصل إلى طابور الأب الكاهن');
  assert.equal(next.record.midTermChange, true);
});

test('a mid-term change takes effect at the browser local tomorrow, never at today', async () => {
  /* طلب تغيير بعد منتصف الليل كان يُحسب غدًا في تقويم UTC، فيقع تاريخه على اليوم
     نفسه في تقويم المتصفح ويُرفض بحجة أنه بأثر رجعي. الغد يعني الغد في تقويم القارئ. */
  const started = [approvedRecord({
    startDate: day(-30),
    termStartTs: new Date(Date.now() - 30 * 86400000).toISOString(),
    effectiveFrom: new Date(Date.now() - 30 * 86400000).toISOString()
  })];
  const env = boot({ records: started });
  const next = env.TermSettings.saveDraft('T1', { attendancePercent: 80 }, amin, { reason: 'تعديل نسبة الحضور بعد مراجعة الكنترول' });
  const eff = typeof next.record.effectiveFrom?.toMillis === 'function' ? next.record.effectiveFrom.toMillis() : Number(next.record.effectiveFrom);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  assert.equal(eff, tomorrow.getTime(), 'السريان يبدأ غدًا في تقويم المتصفح');
  assert.ok(eff > Date.now(), 'وليس بأثر رجعي');
});

test('a mid-term change is never refused outright: it goes as a request the priest decides', async () => {
  const started = [approvedRecord({
    startDate: day(-30),
    termStartTs: new Date(Date.now() - 30 * 86400000).toISOString(),
    effectiveFrom: new Date(Date.now() - 30 * 86400000).toISOString()
  })];
  const env = boot({ records: started });
  assert.throws(() => env.TermSettings.saveDraft('T1', { attendancePercent: 80 }, amin, {}), /يحتاج سبباً مكتوباً/);
  const saved = env.TermSettings.saveDraft('T1', { attendancePercent: 80 }, amin, { reason: 'ظرف الخدمة' });
  await saved.write;
  assert.equal(saved.record.midTermChange, true, 'الطلب معلَّم أنه تعديل وسط الترم');
  assert.equal(saved.record.status, 'draft', 'ولا يُطبَّق قبل الاعتماد');
  assert.equal(saved.record.changeReason, 'ظرف الخدمة');
  assert.equal(env.TermSettings.midTermBlocked, undefined, 'لا منع مطلق بعد اليوم: المفتاح أُزيل');
});

test('a percentage change notifies the book students and the servants with old and new', async () => {
  const { TermSettings, notifications } = boot({
    records: [approvedRecord()],
    students: [
      { id: 'S1', name: 'دارس أول', uid: 'u-s1', studyBook: 'الكتاب الأول', status: 'دارس حالي' },
      { id: 'S2', name: 'دارس كتاب آخر', uid: 'u-s2', studyBook: 'الكتاب الثاني', status: 'دارس حالي' }
    ],
    servants: [{ id: 'SRV1', name: 'خادم', uid: 'u-srv1' }]
  });
  await TermSettings.saveDraft('T1', { attendancePercent: 75 }, amin).write;
  const result = TermSettings.approve('T1', priest, {});
  await result.write;
  /* الحضور والغياب زوج واحد: تغيير الحضور يغيّر الغياب معه */
  assert.equal(result.changes.length, 2);
  const attendance = result.changes.find(c => c.field === 'attendancePercent');
  const absence = result.changes.find(c => c.field === 'absencePercent');
  assert.equal(attendance.from, 65);
  assert.equal(attendance.to, 75);
  assert.equal(absence.from, 35);
  assert.equal(absence.to, 25);
  assert.deepEqual(notifications.map(n => n.recipientUid).sort(), ['u-s1', 'u-srv1']);
  assert.ok(notifications[0].message.includes('65') && notifications[0].message.includes('75'));
});

test('a new student gets the approved versions of his book only', () => {
  const { TermSettings } = boot({
    records: [
      approvedRecord(),
      { id: 'T2_v1', termId: 'T2', version: 1, status: 'draft', studyBook: 'الكتاب الأول', effectiveFrom: new Date(Date.now() + 200 * 86400000).toISOString(), termStartTs: new Date(Date.now() + 200 * 86400000).toISOString() }
    ]
  });
  const terms = TermSettings.scaffoldTermsFor({ studyBook: 'الكتاب الأول' });
  assert.equal(terms.length, 1, 'المعتمد فقط');
  assert.equal(terms[0].termId, 'T1');
  assert.equal(terms[0].settingsVersionId, 'T1_v1');
  assert.equal(TermSettings.scaffoldTermsFor({ studyBook: 'الكتاب الثالث' }).length, 0);
});

test('the effective policy comes from the approved version and can be pinned to a result', () => {
  const config = read('public/js/core/system-config.js');
  assert.ok(config.includes('termSettingsOverlay'), 'السياسة تقرأ وثيقة الترم');
  assert.ok(config.includes('TermSettings.versionFor'), 'الإصدار يُحدَّد، ويُثبَّت في النتيجة');
  const engine = read('public/js/engines/result.engine.js');
  assert.ok(engine.includes('termSettingsVersionId'), 'النتيجة تسجّل إصدار الإعدادات');
  const service = read('public/js/services/term-settings.service.js');
  assert.ok(!service.includes('midTermBlocked'), 'لا منع مطلق: المسار طلب اعتماد');
  assert.ok(!service.includes('termSettingsMidTermBlocked'));
});

test('the rules keep exactly two transitions on the request and immutable approved versions', () => {
  const rules = read('firebase/firestore.rules');
  const requests = rules.slice(rules.indexOf('match /approvalRequests/'), rules.indexOf('match /approvalHistory/'));
  assert.ok(requests.includes("resource.data.status == 'submitted'"), 'القرار من حالة مُرسلة وحدها');
  assert.ok(requests.includes('resource.data.requesterUid != request.auth.uid'));
  assert.ok(requests.includes('decidedByUid == request.auth.uid'));
  /* الشروط صارت في دوال مساعدة قبل بلوك المطابقة، فالاختبار يقرأ القاعدة كلها من بدايتها */
  const terms = rules.slice(rules.indexOf('// ─── termSettings'), rules.indexOf('// ─── default: رفض أي مجموعة غير معرّفة'));
  assert.ok(terms.includes("resource.data.status == 'draft'"), 'لا تعديل إلا لمسودة');
  assert.ok(terms.includes("request.resource.data.status == 'approved'"), 'التعديل الوحيد: الاعتماد');
  assert.ok(terms.includes('request.time < request.resource.data.effectiveFrom'), 'لا إنشاء بتأثير رجعي');
  assert.ok(terms.includes('midTermSettingsBlockedV2('), 'إيقاف التعديل أثناء الترم لكل ترم في القواعد');
  assert.ok(terms.includes("midTermChange', false) == true"), 'الطلب أثناء الترم موسوم');
  assert.ok(terms.includes("request.resource.data.termStartTs == resource.data.termStartTs"), 'بداية الترم لا تُزحزح');
});

test('the termSettings rule helpers stay inside the ten-variable limit the rules compiler enforces', () => {
  const rules = read('firebase/firestore.rules');
  ['termSettingsCreateAllowedV2', 'termSettingsUpdateAllowedV2'].forEach(name => {
    const start = rules.indexOf(`function ${name}()`);
    assert.ok(start > 0, `الدالة ${name} غير موجودة`);
    const body = rules.slice(start, rules.indexOf('\n    }', start));
    const lets = (body.match(/\blet /g) || []).length;
    assert.ok(lets <= 10, `${name}: ${lets} متغيرًا، والحد عشرة — القاعدة لا تُصرَّف وتُرفض كل كتابة`);
    assert.ok(!body.includes('canWriteUnderRuntimeModeV2()'), `${name} تعيد تقييم فحص التشغيل الثقيل داخل نفس الطلب`);
  });
});

test('a locked term explains itself in the row instead of losing its button', () => {
  const ui = read('public/js/modules/term-settings.js');
  assert.ok(ui.includes('مقفلة: بدأ الترم'), 'الصف يقول إن الترم بدأ');
  assert.ok(ui.includes('طلب تعديل'), 'الصف يعطي مسار الطلب بدل زر محذوف');
  assert.ok(ui.includes('التعديل يمر بطلب اعتماد'), 'الصف يشرح كيف يمر التعديل');
  assert.ok(!ui.includes('إيقاف تعديل أثناء الترم'), 'لا منع مطلق بعد قرار الأب: الطلب هو المسار');
  assert.ok(ui.includes('تعديل أثناء الترم'), 'بطاقة الكاهن تميّز طلب التعديل عن المسودة العادية');
  assert.ok(ui.includes('السبب: '), 'البطاقة تعرض سبب الطلب');
  const service = read('public/js/services/term-settings.service.js');
  assert.ok(service.includes('يحتاج سبباً مكتوباً'), 'الحفظ نفسه يرفض ويقول السبب لو حاول من شاشة قديمة');
});

test('weeks count the service day occurrences, not the day span divided by seven', () => {
  const { TermSettings } = boot();
  /* مثاله: ٩ يناير → ٢٦ يونيو، يوم الخدمة السبت = ٢٥ سبتاً */
  assert.equal(TermSettings.weeksBetween('2027-01-09', '2027-06-26', 'السبت'), 25);
  /* بداية في وسط الأسبوع لا تُنتج كسراً ولا زيادة */
  assert.equal(TermSettings.weeksBetween('2027-01-11', '2027-01-17', 'السبت'), 1, 'اثنان وأحد عشر إلى سبعة عشر: سبت واحد');
  assert.equal(TermSettings.weeksBetween('2027-01-11', '2027-01-15', 'السبت'), 0, 'اثنان وأحد عشر إلى خمسة عشر: بلا سبت');
  /* القسمة القديمة تعطي أسبوعين لهذه المدة وفيها سبت واحد */
  const days = Math.round((Date.UTC(2027, 0, 17) - Date.UTC(2027, 0, 10)) / 86400000);
  assert.equal(Math.ceil((days + 1) / 7), 2, 'القسمة القديمة');
  assert.equal(TermSettings.weeksBetween('2027-01-10', '2027-01-17', 'السبت'), 1, 'العدّ الصحيح');
  assert.equal(TermSettings.weeksBetween('2027-01-10', '2027-01-18', 'الأحد'), 2, 'يوم خدمة آخر يحسب بنفس القاعدة');
});

test('an approval record never carries an undefined value, which Firestore rejects without a message', () => {
  const { TermSettings } = boot();
  /* الإصدار السابق بلا هذا الحقل: الفرق كان يضع undefined في السجل فيفشل الاعتماد بلا سبب ظاهر */
  const previous = { attendancePercent: 65, absencePercent: 35 };
  const next = { attendancePercent: 70, absencePercent: 30, spiritualPercent: 70 };
  const changes = TermSettings.percentageChanges(previous, next);
  const spiritual = changes.find(change => change.field === 'spiritualPercent');
  assert.ok(spiritual, 'الفرق في حقل جديد يجب أن يظهر');
  assert.equal(spiritual.from, null, 'القيمة الغائبة تُكتب null لا undefined');
  changes.forEach(change => {
    Object.entries(change).forEach(([key, value]) => {
      assert.notEqual(value, undefined, `الحقل ${key} في سجل الفروق لا يكون undefined`);
    });
  });
});

test('the father priest may write a draft and approve it himself; the amin may not', async () => {
  const priest = { type: 'admin', data: { uid: 'pr-1', name: 'الأب الكاهن', role: 'priest' } };
  /* الأب: ينشئ ويعتمد بنفسه */
  const first = boot();
  await first.TermSettings.saveDraft('T1', { attendancePercent: 70 }, priest).write;
  const own = first.TermSettings.approve('T1', priest);
  assert.equal(own.record.approvalPath, 'priest_self', 'مسار الاعتماد الذاتي يُسجَّل صريحًا');
  assert.equal(own.record.approvedByUid, 'pr-1');
  await own.write;

  /* الأمين: ينشئ ولا يعتمد ما كتبه */
  const second = boot();
  await second.TermSettings.saveDraft('T1', { attendancePercent: 70 }, amin).write;
  assert.throws(() => second.TermSettings.approve('T1', amin), /للأب الكاهن وحده/);

  /* الأمين ينشئ والأب يعتمد */
  const third = boot();
  await third.TermSettings.saveDraft('T1', { attendancePercent: 70 }, amin).write;
  const twoStage = third.TermSettings.approve('T1', priest);
  assert.equal(twoStage.record.approvalPath, 'two_stage');
  assert.equal(twoStage.record.approvedByUid, 'pr-1');
  await twoStage.write;
});

test('the current week counts the service days that actually came, not seven-day blocks', () => {
  const { TermSettings } = boot();
  /* الأسبوع يُحسب من تواريخ الخدمة: سبت ٩ يناير ٢٠٢٧ هو الأسبوع ١ */
  const term = { startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت' };
  const at = iso => Date.parse(`${iso}T12:00:00`);
  assert.equal(TermSettings.weekStateFor(term, at('2027-01-08')).label, 'لم يبدأ', 'قبل البداية بيوم');
  assert.equal(TermSettings.weekStateFor(term, at('2027-01-09')).week, 1, 'يوم الخدمة الأول');
  assert.equal(TermSettings.weekStateFor(term, at('2027-01-16')).week, 2);
  /* الأربعاء بعد السبت الثاني: محاضرتان انعقدتا، فالموضع ٢ لا ٣ */
  assert.equal(TermSettings.weekStateFor(term, at('2027-01-20')).week, 2, 'مرور الأيام ليس محاضرة');
  assert.equal(TermSettings.weekStateFor(term, at('2027-01-23')).week, 3);
  assert.equal(TermSettings.weekStateFor(term, at('2027-07-01')).label, 'انتهى');
  /* الأسبوع المستثنى يُخصم: ١٦ يناير إجازة فالثاني يصبح الأول */
  const withHoliday = { ...term, excludedWeeks: ['2027-01-16'] };
  assert.equal(TermSettings.weekStateFor(withHoliday, at('2027-01-20')).week, 1);
  assert.equal(TermSettings.weekStateFor(withHoliday, at('2027-01-23')).week, 2);
  assert.equal(TermSettings.weeksBetween(term.startDate, term.endDate, 'السبت', ['2027-01-16']), 24, 'الإجازة تُخصم من الإجمالي');
});

test('lectures are weeks times the per-week setting, and the pair attendance/absence always sums to 100', () => {
  const { TermSettings } = boot();
  assert.equal(TermSettings.lecturesFor(25), 50, 'الافتراضي درسان');
  assert.equal(TermSettings.lecturesFor(25, 3), 75, 'محاضرات الأسبوع إعداد لا ثابت');
  assert.equal(TermSettings.lecturesFor(0), 0);
  assert.equal(TermSettings.lecturesPerWeekOf({}), 2);
  assert.equal(TermSettings.lecturesPerWeekOf({ lecturesPerWeek: 4 }), 4);
  assert.equal(TermSettings.lecturesPerWeekOf({ lecturesPerWeek: 99 }), 7, 'بحد أقصى سبع');
  const withThree = TermSettings.normalizeValues({ startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', lecturesPerWeek: 3 });
  assert.equal(withThree.lecturesPerWeek, 3);
  assert.equal(withThree.lectures, 75);
  const holiday = TermSettings.normalizeValues({ startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', excludedWeeks: ['2027-01-16', '2027-03-01'] });
  assert.equal(holiday.weeks, 24, 'المستثنى يوم خدمة داخل الترم');
  assert.equal([...holiday.excludedWeeks].join(','), '2027-01-16', 'تاريخ ليس يوم خدمة لا يُقبل');
  assert.deepEqual({ ...TermSettings.mirrorPair({ attendancePercent: 65 }) }, { attendancePercent: 65, absencePercent: 35 });
  assert.deepEqual({ ...TermSettings.mirrorPair({ absencePercent: 20 }) }, { attendancePercent: 80, absencePercent: 20 });
  const normalized = TermSettings.normalizeValues({ startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت', attendancePercent: 70 });
  assert.equal(normalized.weeks, 25);
  assert.equal(normalized.lectures, 50);
  assert.equal(normalized.absencePercent, 30);
  assert.equal(normalized.attendancePercent + normalized.absencePercent, 100);
});

test('a saved draft is stored with computed weeks and lectures, and a typed pair is corrected', async () => {
  const { TermSettings, writes } = boot();
  const saved = TermSettings.saveDraft('T1', {
    startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت',
    weeks: 15, lectures: 30, attendancePercent: 65, absencePercent: 40
  }, amin);
  await saved.write;
  const stored = writes.find(w => w.col === 'termSettings').data;
  assert.equal(stored.weeks, 25, 'الأسابيع المحفوظة محسوبة لا مكتوبة');
  assert.equal(stored.lectures, 50);
  assert.equal(stored.absencePercent, 35, 'الغياب صُحّح ليكمل المئة');
  assert.equal(stored.serviceDay, 'السبت');
});

test('an old draft is recomputed when it opens, and an approved version is never rewritten', () => {
  const { TermSettings } = boot({
    records: [
      approvedRecord({ weeks: 15, lectures: 30 }),
      { id: 'T2_v1', termId: 'T2', version: 1, status: 'draft', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني',
        startDate: '2027-01-09', endDate: '2027-06-26', termStartTs: new Date(Date.now() + 30 * 86400000).toISOString(),
        effectiveFrom: new Date(Date.now() + 30 * 86400000).toISOString(), weeks: 15, lectures: 30,
        attendancePercent: 65, absencePercent: 40, serviceDay: 'السبت' }
    ]
  });
  const term2 = { id: 'T2', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني', startDate: '2027-01-09', endDate: '2027-06-26' };
  const draftValues = TermSettings.valuesForEditor('T2', term2);
  assert.equal(draftValues.weeks, 25, 'المسودة القديمة تُعاد حسابها عند الفتح');
  assert.equal(draftValues.lectures, 50);
  assert.equal(draftValues.absencePercent, 35);
  const term1 = { id: 'T1', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', startDate: '2027-01-09', endDate: '2027-06-26' };
  const approved = TermSettings.valuesForEditor('T1', term1);
  assert.equal(approved.weeks, 15, 'المعتمد لا يُعاد كتابته');
  assert.equal(approved.lectures, 30);
});

test('the term form computes in place: read-only weeks, service day, and the mirror in both directions', () => {
  const ui = read('public/js/modules/term-settings.js');
  assert.ok(ui.includes('id="tsWeeks"') && ui.includes('readonly'), 'الأسابيع للعرض فقط');
  assert.ok(ui.includes('id="tsLectures"') && ui.includes('readonly'), 'المحاضرات للعرض فقط');
  assert.ok(ui.includes('id="tsServiceDay"'), 'يوم الخدمة قائمة داخل النموذج');
  assert.ok(ui.includes("mirrorFrom('attendance')") && ui.includes("mirrorFrom('absence')"), 'المرآة في الاتجاهين');
  assert.ok(ui.includes('let mirroring = false'), 'حارس يمنع الحلقة بين الحقلين');
  const admin = read('public/js/modules/admin.js');
  assert.ok(admin.includes('TermSettings.weeksBetween'), 'شاشة الترم القديمة تستخدم نفس الدالة فلا تختلفان');
});

test('the term curriculum is the library by default, and the approved version wins when it exists', () => {
  const { TermSettings, AppData } = boot();
  AppData.subjects = [
    { value: 's1', label: 'اللاهوت الطقسي' },
    { value: 's2', label: 'اللاهوت العقيدي' },
    { value: 's3', label: 'اللاهوت الرعوي' },
    { value: 's4', label: 'اللاهوت المقارن', retired: true }
  ];
  /* ترم بلا منهج مسجَّل: كل المواد النشطة، والموقوفة لا تدخل (توافق خلفي بلا ترحيل) */
  assert.equal([...TermSettings.curriculumOf('T1')].join(','), 's1,s2,s3');
  /* ترم له إصدار معتمد بمنهج: منهجه هو، والرعوي مستبعد منه وحده */
  AppData.termSettings.push({
    ...approvedRecord(), id: 'T1_v1', termId: 'T1', version: 1, status: 'approved',
    curriculum: ['s1', 's2', 's4']
  });
  assert.equal([...TermSettings.curriculumOf('T1')].join(','), 's1,s2,s4');
  /* والترم الآخر لا يتأثر: منهجه ما زال المكتبة */
  assert.equal([...TermSettings.curriculumOf('T2')].join(','), 's1,s2,s3');
});

test('a curriculum value is normalised once, deduplicated, and stays out of the other fields', () => {
  const { TermSettings } = boot();
  const values = TermSettings.normalizeValues({
    startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت',
    curriculum: ['s1', 's2', 's1', '']
  });
  assert.equal([...values.curriculum].join(','), 's1,s2');
  assert.equal(values.weeks, 25, 'المنهج لا يمسّ حساب الأسابيع');
  const without = TermSettings.normalizeValues({ startDate: '2027-01-09', endDate: '2027-06-26', serviceDay: 'السبت' });
  assert.equal(without.curriculum, undefined, 'بلا منهج: لا يُكتب حقل وهمي');
});

test('enrolment scaffolds the enrolment term only, not every term of the book', () => {
  const { TermSettings } = boot({
    records: [
      approvedRecord(),
      { ...approvedRecord(), id: 'T2_v1', termId: 'T2', version: 1, status: 'approved', termLabel: 'الترم الثاني', studyBook: 'الكتاب الأول' }
    ]
  });
  const all = TermSettings.scaffoldTermsFor({ studyBook: 'الكتاب الأول' });
  assert.equal(all.length, 2, 'بلا تحديد: كل ترمات الكتاب المعتمدة');
  const one = TermSettings.scaffoldTermsFor({ studyBook: 'الكتاب الأول' }, { onlyTermId: 'T2' });
  assert.equal(one.length, 1, 'الالتحاق يسجّل ترمه وحده');
  assert.equal(one[0].termId, 'T2');
  assert.equal(one[0].registrationStatus, 'دارس');
  assert.equal(TermSettings.scaffoldTermsFor({ studyBook: 'الكتاب الأول' }, { onlyTermId: 'T9' }).length, 0, 'ترم غير معتمد لا يُسجَّل');
});
