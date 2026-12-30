/* ============================================================
   قواعد Firestore: الحالات التي لا تغطيها المجموعة الأساسية.
   كل اختبار هنا يقف على الحد الذي يفصل بين ما يجب أن يُسمح به
   وما يجب أن يُرفض: دارس يقرأ سجل دارس آخر، خادم يكتب خارج فصله،
   أمين خدمة يقرر طلبًا، مستمع يُعامل كدارس عادي، ونتيجة لم تُعتمد.
   ============================================================ */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} = require('@firebase/rules-unit-testing');
const {
  Timestamp,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch
} = require('firebase/firestore');

const projectId = 'demo-khodam-adversarial';
const rules = fs.readFileSync(path.join(__dirname, '../firebase/firestore.rules'), 'utf8');
const now = Date.now();
let testEnv;

function activeAssignment(grants, extra = {}) {
  return {
    assignmentId: 'test-assignment',
    uid: 'teacher',
    dutyKey: 'servant',
    active: true,
    validFrom: Timestamp.fromMillis(now - 60_000),
    validUntil: Timestamp.fromMillis(now + 60_000),
    grants,
    scope: { subjects: [], classGroups: [] },
    ...extra
  };
}

function permissionProjection(assignments) {
  const permissions = {};
  for (const assignment of assignments) {
    const subjects = assignment.scope.subjects || [];
    const classGroups = assignment.scope.classGroups || [];
    for (const [resource, actions] of Object.entries(assignment.grants)) {
      const allowedActions = Object.fromEntries(Object.entries(actions).filter(([, value]) => value === true));
      if (Object.keys(allowedActions).length === 0) continue;
      const row = {
        validFrom: assignment.validFrom,
        validUntil: assignment.validUntil,
        actions: allowedActions,
        subjects,
        classGroups
      };
      const resourcePermissions = permissions[resource] ||= { windows: [] };
      resourcePermissions.windows.push(row);
    }
  }
  return permissions;
}

/* المحاكي غير قائم؟ الملف يتخطى نفسه بسطر واضح بدل ما يرمي عشرات الاختبارات
   برسالة 500 UNKNOWN. تشغيله الصحيح: npm run test:rules (أو emulators:exec). */
const http = require('node:http');
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

/* الحارس مستقل جوه كل ملف: بيتشغّل لو الملف اتشغّل لوحده بـ`node --test` بلا
   runner وبلا npm script. منفذ مفتوح مش معناه محاكي Firestore — أي خدمة تانية
   على نفس المنفذ بتخلي الاختبارات تفشل بـ500 UNKNOWN — فالسؤال لمحاكي
   Firestore نفسه: الجذر بيرد «Ok»، وواجهة Firestore REST بترد JSON. */
function askEmulator(host, path, timeoutMs) {
  const [hostname, rawPort] = String(host).split(':');
  const port = Number(rawPort) || 8080;
  return new Promise(resolve => {
    /* agent:false وConnection:close — سوكيت محتجزر بيخلّي العملية تستنى بعد الاختبارات */
    const request = http.get({ host: hostname || '127.0.0.1', port, path, timeout: timeoutMs, agent: false, headers: { Connection: 'close' } }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { if (body.length < 2000) body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    });
    request.on('error', () => resolve(null));
    request.on('timeout', () => { request.destroy(); resolve(null); });
  });
}

async function emulatorReachable(host, timeoutMs = 2500) {
  const root = await askEmulator(host, '/', timeoutMs);
  if (root && root.status === 200 && /^ok\b/i.test(String(root.body).trim())) return true;
  /* محاكي بإصدار بيرد غير «Ok» على الجذر: نسأل واجهة Firestore REST نفسها */
  const rest = await askEmulator(host, `/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`, timeoutMs);
  if (!rest) return false;
  const body = String(rest.body || '').trim();
  const jsonShaped = body.startsWith('{') || body.startsWith('[');
  return jsonShaped && [200, 400, 403, 404].includes(rest.status);
}

let emulatorReady = false;
const emulatorSkip = () => `محاكي Firestore غير متاح على ${EMULATOR_HOST} — شغّل npm run test:rules`;
/* كل اختبار هنا محتاج المحاكي: لو مش قايم يُعلَّم متخطّى لا فاشل */
const emuTest = (name, fn) => test(name, async t => {
  if (!emulatorReady) { t.skip(emulatorSkip()); return; }
  return fn(t);
});

test.before(async () => {
  emulatorReady = await emulatorReachable(EMULATOR_HOST);
  if (!emulatorReady) { console.log(`# SKIP ${emulatorSkip()}`); return; }
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules }
  });

  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = writeBatch(db);

    batch.set(doc(db, 'users/priest'), { uid: 'priest', active: true, accountStatus: 'active', role: 'priest', name: 'الأب الكاهن' });
    batch.set(doc(db, 'priest/priest'), { role: 'priest', uid: 'priest', active: true, accountStatus: 'active', archived: false });
    batch.set(doc(db, 'users/service-manager'), { uid: 'service-manager', active: true, accountStatus: 'active', role: 'service_manager', name: 'أمين الخدمة' });
    batch.set(doc(db, 'admins/service-manager'), { uid: 'service-manager', role: 'service_manager', active: true, accountStatus: 'active', archived: false });

    /* دارسان، لكل واحد حساب، وملفان في فصلين مختلفين */
    batch.set(doc(db, 'users/student-a'), { uid: 'student-a', active: true, accountStatus: 'active', role: 'student', profileId: 's1', name: 'دارس أ' });
    batch.set(doc(db, 'users/student-b'), { uid: 'student-b', active: true, accountStatus: 'active', role: 'student', profileId: 's2', name: 'دارس ب' });
    batch.set(doc(db, 'students/s1'), { id: 's1', uid: 'student-a', name: 'دارس أ', classGroup: 'السنة الأولى', status: 'نشط', email: 'a@example.com' });
    batch.set(doc(db, 'students/s2'), { id: 's2', uid: 'student-b', name: 'دارس ب', classGroup: 'السنة الثانية', status: 'نشط', email: 'b@example.com' });

    /* مستمع: خرج من الترم وبقي ملفه في الفصل الأول */
    batch.set(doc(db, 'students/s-listener'), {
      id: 's-listener', uid: '', name: 'مستمع', classGroup: 'السنة الأولى', status: 'مستمع',
      listenerReason: '7 غيابات متقطعة', listenerDate: '2026-12-01'
    });

    /* سجلات الدارسين في كل مجموعة يقرأها الدارس لنفسه */
    batch.set(doc(db, 'exams/e1'), { studentId: 's1', subject: 'math', score: 10, classGroup: 'السنة الأولى' });
    batch.set(doc(db, 'exams/e2'), { studentId: 's2', subject: 'math', score: 10, classGroup: 'السنة الثانية' });
    batch.set(doc(db, 'attendance/a1'), { studentId: 's1', type: 'attendance', classGroup: 'السنة الأولى', week: 1 });
    batch.set(doc(db, 'attendance/a2'), { studentId: 's2', type: 'attendance', classGroup: 'السنة الثانية', week: 1 });
    batch.set(doc(db, 'visitation_notes/n1'), { studentId: 's1', reviewStatus: 'draft', type: 'spiritualDaily' });
    batch.set(doc(db, 'visitation_notes/n2'), { studentId: 's2', reviewStatus: 'draft', type: 'spiritualDaily' });
    batch.set(doc(db, 'spiritualMonthlyNotes/m1'), { studentId: 's1', reviewStatus: 'draft', month: '2026-12' });
    batch.set(doc(db, 'spiritualMonthlyNotes/m2'), { studentId: 's2', reviewStatus: 'draft', month: '2026-12' });
    batch.set(doc(db, 'evaluations/ev1'), { studentId: 's1', classGroup: 'السنة الأولى', type: 'bible' });
    batch.set(doc(db, 'evaluations/ev2'), { studentId: 's2', classGroup: 'السنة الثانية', type: 'bible' });

    /* خادم مقيّد بالفصل الأول في كل ما يكتبه */
    batch.set(doc(db, 'users/teacher-first-year'), { uid: 'teacher-first-year', active: true, accountStatus: 'active', role: 'servant', name: 'خادم الفصل الأول' });
    batch.set(doc(db, 'authorizations/teacher-first-year'), {
      uid: 'teacher-first-year',
      version: 1,
      permissions: permissionProjection([
        activeAssignment({
          students: { view: true, edit: true },
          attendance: { view: true, create: true, edit: true },
          grades: { view: true, create: true, edit: true },
          spiritualNotes: { view: true, create: true, edit: true }
        }, {
          uid: 'teacher-first-year',
          dutyKey: 'class_supervisor',
          scope: { subjects: [], classGroups: ['السنة الأولى'] }
        })
      ])
    });

    /* جدول امتحانات مسودة لم يعتمده الأب الكاهن بعد */
    batch.set(doc(db, 'examSchedules/T1__b1_v1'), {
      termId: 'T1', bookId: 'b1', version: 1, status: 'draft',
      rows: [{ subject: 'bible', date: '2027-01-16' }], resits: [], days: [],
      submittedByUid: 'service-manager'
    });

    /* إصدار إعدادات ترم مسودة بتأثير مستقبلي */
    batch.set(doc(db, 'termSettings/T1__v1'), {
      termId: 'T1', version: 1, status: 'draft',
      effectiveFrom: Timestamp.fromMillis(now + 86_400_000),
      termStartTs: Timestamp.fromMillis(now + 172_800_000)
    });

    /* طلب اعتماد رفعه أمين الخدمة نفسه */
    batch.set(doc(db, 'approvalRequests/req-manager'), {
      requesterUid: 'service-manager', requesterName: 'أمين الخدمة', status: 'submitted',
      operationType: 'spiritual_note_monthly', submittedHash: 'hash-1', approvalPath: 'two_stage'
    });

    /* طلبان للسحب: واحد ما زال مفتوحًا، وواحد بتّ فيه الأب الكاهن */
    batch.set(doc(db, 'approvalRequests/req-withdraw'), {
      requesterUid: 'service-manager', requesterName: 'أمين الخدمة', status: 'submitted',
      operationType: 'graduation', submittedHash: 'hash-w', approvalPath: 'two_stage'
    });
    batch.set(doc(db, 'approvalRequests/req-approved'), {
      requesterUid: 'service-manager', requesterName: 'أمين الخدمة', status: 'approved',
      operationType: 'graduation', submittedHash: 'hash-a', approvalPath: 'two_stage',
      decidedByUid: 'priest', decidedAt: '2026-12-20T10:00:00.000Z'
    });

    /* نسخ معتمدة بجانب المسودات: الدارس يرى هذه وحدها */
    batch.set(doc(db, 'examSchedules/T1__b1_v2'), {
      termId: 'T1', bookId: 'b1', version: 2, status: 'approved',
      rows: [{ subject: 'bible', date: '2027-01-16' }], resits: [], days: [],
      submittedByUid: 'service-manager', approvedByUid: 'priest'
    });
    batch.set(doc(db, 'termSettings/T1__v2'), {
      termId: 'T1', version: 2, status: 'approved',
      effectiveFrom: Timestamp.fromMillis(now + 86_400_000),
      termStartTs: Timestamp.fromMillis(now + 172_800_000),
      approvedByUid: 'priest'
    });

    /* نوتة معتمدة: تصحيحها للأب الكاهن وحده */
    batch.set(doc(db, 'visitation_notes/approved-note'), {
      studentId: 's1', reviewStatus: 'approved', type: 'spiritualDaily', noteDate: '2026-12-03'
    });

    /* نتيجة معتمدة للدارس s1 في الترم T1، وسجلاتها الثلاثة: لا تُعدَّل بعد الاعتماد */
    batch.set(doc(db, 'termResultStatus/s1__T1'), { studentId: 's1', termId: 'T1', status: 'approved' });
    batch.set(doc(db, 'attendance/a1-approved'), { studentId: 's1', termId: 'T1', type: 'attendance', week: 2, status: 'present', classGroup: 'السنة الأولى' });
    batch.set(doc(db, 'exams/e1-approved'), { studentId: 's1', termId: 'T1', subject: 'math', score: 10, classGroup: 'السنة الأولى' });
    batch.set(doc(db, 'evaluations/ev1-approved'), { studentId: 's1', termId: 'T1', type: 'bible', score: 8, classGroup: 'السنة الأولى' });

    /* نتيجة معتمدة نهائيًا لدارس رابع: لا يفتحها إلا الأب الكاهن */
    batch.set(doc(db, 'termResultStatus/s4__T1'), { studentId: 's4', termId: 'T1', status: 'approved' });

    /* نتيجة معتمدة مبدئيًا (اعتماد الأمين): السجل مقفول كما في النهائي */
    batch.set(doc(db, 'termResultStatus/s3__T1'), { studentId: 's3', termId: 'T1', status: 'pending_approval' });
    batch.set(doc(db, 'attendance/a3-preliminary'), { studentId: 's3', termId: 'T1', type: 'attendance', week: 3, status: 'present', classGroup: 'السنة الأولى' });
    batch.set(doc(db, 'exams/e3-preliminary'), { studentId: 's3', termId: 'T1', subject: 'math', score: 10, classGroup: 'السنة الأولى' });
    batch.set(doc(db, 'evaluations/ev3-preliminary'), { studentId: 's3', termId: 'T1', type: 'bible', score: 8, classGroup: 'السنة الأولى' });

    /* حساب الأب الكاهن كما هو في الإنتاج: users فقط، بلا سجل priest/ أو admins/ */
    batch.set(doc(db, 'users/priest-norecord'), {
      uid: 'priest-norecord', active: true, accountStatus: 'active', role: 'priest', name: 'الأب الكاهن'
    });
    /* سجل تغيير واحد: من غيّر، ومتى، وما تحرّك */
    batch.set(doc(db, 'changeRecords/chg-1'), {
      at: Timestamp.fromMillis(now), actorUid: 'service-manager', actorName: 'أمين الخدمة',
      actorRole: 'service_manager', path: 'direct', area: 'attendance',
      target: { collection: 'attendance', docId: 's1', label: 'دارس أ — الأسبوع ٥' },
      steps: [{ field: 'W5.L1.status', before: 'غائب', after: 'حاضر' }], reason: ''
    });

    /* لقطة ترتيب منشورة لدارس آخر */
    batch.set(doc(db, 'students/s2/publishedRanks/T1'), { studentId: 's2', termId: 'T1', rank: 3 });

    await batch.commit();
  });
});

test.after(async () => {
  if (!testEnv) return;
  await testEnv?.cleanup();
});

emuTest('a student reads his own records and none of another student records', async () => {
  const db = testEnv.authenticatedContext('student-a').firestore();

  await assertSucceeds(getDoc(doc(db, 'students/s1')));
  await assertSucceeds(getDoc(doc(db, 'exams/e1')));
  await assertSucceeds(getDoc(doc(db, 'attendance/a1')));
  await assertSucceeds(getDoc(doc(db, 'visitation_notes/n1')));
  await assertSucceeds(getDoc(doc(db, 'spiritualMonthlyNotes/m1')));

  await assertFails(getDoc(doc(db, 'students/s2')));
  await assertFails(getDoc(doc(db, 'exams/e2')));
  await assertFails(getDoc(doc(db, 'attendance/a2')));
  await assertFails(getDoc(doc(db, 'visitation_notes/n2')));
  await assertFails(getDoc(doc(db, 'spiritualMonthlyNotes/m2')));
  await assertFails(getDoc(doc(db, 'students/s2/publishedRanks/T1')));
});

emuTest('a servant scoped to one class cannot write another class grades, attendance or notes', async () => {
  const db = testEnv.authenticatedContext('teacher-first-year').firestore();

  /* داخل فصله: يكتب */
  await assertSucceeds(setDoc(doc(db, 'attendance/s1-week2'), {
    studentId: 's1', type: 'attendance', classGroup: 'السنة الأولى', week: 2
  }));
  await assertSucceeds(setDoc(doc(db, 'evaluations/ev-s1-bible'), {
    studentId: 's1', classGroup: 'السنة الأولى', type: 'bible', score: 10
  }));
  await assertSucceeds(setDoc(doc(db, 'exams/e1-bible'), {
    studentId: 's1', classGroup: 'السنة الأولى', subject: 'bible', score: 10
  }));

  /* خارج فصله: لا يكتب، ولا يعدّل سجلًا قائمًا */
  await assertFails(setDoc(doc(db, 'attendance/s2-week2'), {
    studentId: 's2', type: 'attendance', classGroup: 'السنة الثانية', week: 2
  }));
  await assertFails(setDoc(doc(db, 'evaluations/ev-s2-bible'), {
    studentId: 's2', classGroup: 'السنة الثانية', type: 'bible', score: 10
  }));
  await assertFails(setDoc(doc(db, 'exams/e2-bible'), {
    studentId: 's2', classGroup: 'السنة الثانية', subject: 'bible', score: 10
  }));
  await assertFails(updateDoc(doc(db, 'evaluations/ev2'), { score: 20 }));
  await assertFails(updateDoc(doc(db, 'attendance/a2'), { status: 'present' }));
  await assertFails(updateDoc(doc(db, 'students/s2'), { phone: '01000000000' }));
});

emuTest('a student cannot write his own grades, attendance or spiritual record', async () => {
  const db = testEnv.authenticatedContext('student-a').firestore();

  await assertFails(setDoc(doc(db, 'exams/e1-bible'), {
    studentId: 's1', subject: 'bible', score: 30, classGroup: 'السنة الأولى'
  }));
  await assertFails(updateDoc(doc(db, 'exams/e1'), { score: 30 }));
  await assertFails(setDoc(doc(db, 'attendance/s1-week9'), {
    studentId: 's1', type: 'attendance', classGroup: 'السنة الأولى', week: 9
  }));
  /* النوتة اليومية: يكتبها لنفسه مسودة فقط، وبلا اعتماد */
  await assertFails(setDoc(doc(db, 'visitation_notes/self-approved'), {
    studentId: 's1', type: 'spiritualDaily', reviewStatus: 'approved', noteDateTs: Timestamp.now()
  }));
  /* ولا يرقّي حسابه */
  await assertFails(updateDoc(doc(db, 'users/student-a'), { role: 'service_manager' }));
});

emuTest('the requester withdraws his own open request, nobody else can, and a withdrawn request is closed', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  /* غيره لا يسحبه — لا دارس ولا الأب الكاهن نفسه */
  await assertFails(updateDoc(doc(studentDb, 'approvalRequests/req-withdraw'), { status: 'cancelled' }));
  await assertFails(updateDoc(doc(priestDb, 'approvalRequests/req-withdraw'), { status: 'cancelled' }));

  /* صاحبه يسحبه، ويبقى الطلب في مكانه بحالته النهائية */
  await assertSucceeds(updateDoc(doc(managerDb, 'approvalRequests/req-withdraw'), {
    status: 'cancelled', decidedAt: '2026-12-22T10:00:00.000Z', decidedByUid: 'service-manager'
  }));

  /* مسحوب = مغلق: لا اعتماد بعده */
  await assertFails(updateDoc(doc(priestDb, 'approvalRequests/req-withdraw'), {
    status: 'approved', decidedByUid: 'priest'
  }));

  /* وطلب بتّ فيه الأب الكاهن لا يُسحب */
  await assertFails(updateDoc(doc(managerDb, 'approvalRequests/req-approved'), { status: 'cancelled' }));
});

emuTest('the service secretary cannot decide a request, and the priest decides it', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  /* الأمين صاحب الطلب: لا يعتمده، ولا ينقله إلى مراجعة */
  await assertFails(updateDoc(doc(managerDb, 'approvalRequests/req-manager'), {
    status: 'approved', decidedByUid: 'service-manager'
  }));
  await assertFails(updateDoc(doc(managerDb, 'approvalRequests/req-manager'), {
    status: 'under_review', decidedByUid: 'service-manager'
  }));
  /* ولا يفتح طلبًا باسم غيره */
  await assertFails(setDoc(doc(managerDb, 'approvalRequests/req-forged'), {
    requesterUid: 'priest', status: 'submitted', submittedHash: 'hash-2'
  }));

  /* الأب الكاهن: يعتمد بمسار مرحلتين، ويُسجَّل من قرر */
  await assertSucceeds(updateDoc(doc(priestDb, 'approvalRequests/req-manager'), {
    status: 'approved', decidedByUid: 'priest'
  }));
});

emuTest('a student reads the approved exam schedule and the approved term settings, never a draft', async () => {
  /* كان الكشف قائمًا على الواجهة وحدها: القاعدة تسمح لكل حساب نشط بقراءة المسودة.
     صار الاستعلام في التطبيق مقيّدًا بالمعتمد، والقاعدة تسمح للدارس بالمعتمد وحده. */
  const db = testEnv.authenticatedContext('student-a').firestore();
  await assertFails(getDoc(doc(db, 'examSchedules/T1__b1_v1')));
  await assertSucceeds(getDoc(doc(db, 'examSchedules/T1__b1_v2')));
  await assertFails(getDoc(doc(db, 'termSettings/T1__v1')));
  await assertSucceeds(getDoc(doc(db, 'termSettings/T1__v2')));

  /* غير الدارس يرى المسودة كما كان: المسار الإداري لم يُمسّ */
  const staff = testEnv.authenticatedContext('teacher-first-year').firestore();
  await assertSucceeds(getDoc(doc(staff, 'examSchedules/T1__b1_v1')));
  await assertSucceeds(getDoc(doc(staff, 'termSettings/T1__v1')));
});

emuTest('the priest corrects an approved spiritual note and nobody else can', async () => {
  /* القفل `reviewStatus != 'approved'` كان يمنع الجميع، ومنهم الأب الكاهن، فكانت
     نوتة اعتمدت بالخطأ لا تُصلح أبدًا. صار الباب مفتوحًا له وحده. */
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(updateDoc(doc(priestDb, 'visitation_notes/approved-note'), {
    reviewStatus: 'approved', confession: false, previousReviewStatus: 'approved'
  }));

  const teacherDb = testEnv.authenticatedContext('teacher-first-year').firestore();
  await assertFails(updateDoc(doc(teacherDb, 'visitation_notes/approved-note'), {
    reviewStatus: 'approved', confession: false
  }));

  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  await assertFails(updateDoc(doc(managerDb, 'visitation_notes/approved-note'), {
    reviewStatus: 'approved', confession: false
  }));
});


/* ─── حارس السجل المعتمد ───────────────────────────────────────
   النتيجة المعتمدة ليست رقمًا حرًّا: لا تُعدَّل سجلاتها من خارج النظام،
   ولا من داخل التطبيق قبل فتح النتيجة. الطريق: افتح، ثم عدّل. */
emuTest('records of an approved result are refused even to a grant holder, and even to the priest', async () => {
  const teacherDb = testEnv.authenticatedContext('teacher-first-year').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  await assertFails(updateDoc(doc(teacherDb, 'attendance/a1-approved'), { status: 'absent' }));
  await assertFails(updateDoc(doc(teacherDb, 'exams/e1-approved'), { score: 4 }));
  await assertFails(updateDoc(doc(teacherDb, 'evaluations/ev1-approved'), { score: 1 }));

  /* الأب الكاهن نفسه لا يكتب على سجل معتمد: يفتح النتيجة أولًا */
  await assertFails(updateDoc(doc(priestDb, 'exams/e1-approved'), { score: 6 }));
  await assertFails(updateDoc(doc(priestDb, 'attendance/a1-approved'), { status: 'absent' }));
});

emuTest('after the term result is reopened the same writes pass: open first, then correct', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const teacherDb = testEnv.authenticatedContext('teacher-first-year').firestore();

  await assertSucceeds(setDoc(doc(priestDb, 'termResultStatus/s1__T1'), {
    studentId: 's1', termId: 'T1', status: 'under_review'
  }, { merge: true }));

  await assertSucceeds(updateDoc(doc(priestDb, 'exams/e1-approved'), { score: 6 }));
  await assertSucceeds(updateDoc(doc(teacherDb, 'attendance/a1-approved'), { status: 'absent' }));
});

emuTest('nobody but the priest can reopen a result, so the guard cannot be unlocked by its own subject', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const teacherDb = testEnv.authenticatedContext('teacher-first-year').firestore();

  /* ولا يفتح نتيجة معتمدة نهائيًا ليعدّلها: الفتح للأب الكاهن وحده */
  await assertFails(setDoc(doc(managerDb, 'termResultStatus/s4__T1'), { studentId: 's4', termId: 'T1', status: 'under_review' }, { merge: true }));
  /* لكنه يحسب ويرفع اعتماده المبدئي على نتيجة غير معتمدة */
  await assertSucceeds(setDoc(doc(managerDb, 'termResultStatus/s5__T1'), { studentId: 's5', termId: 'T1', status: 'under_review' }, { merge: true }));
  await assertFails(setDoc(doc(teacherDb, 'termResultStatus/s6__T1'), { studentId: 's6', termId: 'T1', status: 'under_review' }, { merge: true }));
  /* ولا يُحذف المستند ليُفقد القفل */
  await assertFails(setDoc(doc(managerDb, 'termResultStatus/s1__T1'), { studentId: 's1', termId: 'T1', status: 'approved' }, { merge: true }));
});


emuTest('a result approved only preliminarily locks its records just the same', async () => {
  const teacherDb = testEnv.authenticatedContext('teacher-first-year').firestore();
  await assertFails(updateDoc(doc(teacherDb, 'attendance/a3-preliminary'), { status: 'absent' }));
  await assertFails(updateDoc(doc(teacherDb, 'exams/e3-preliminary'), { score: 4 }));
  await assertFails(updateDoc(doc(teacherDb, 'evaluations/ev3-preliminary'), { score: 1 }));
});

emuTest('the amin may write the preliminary status to the mirror, never the final one', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  await assertSucceeds(setDoc(doc(managerDb, 'termResultStatus/s3__T1'), {
    studentId: 's3', termId: 'T1', status: 'pending_approval'
  }, { merge: true }));
  await assertFails(setDoc(doc(managerDb, 'termResultStatus/s3__T1'), {
    studentId: 's3', termId: 'T1', status: 'approved'
  }, { merge: true }));
});


/* ─── قراءة سجل التغيير ──────────────────────────────────────────
   السجل مقروء للأب الكاهن وأمين الخدمة فقط، وبالشكل الذي يمثّل به
   التطبيق حسابهما: الدور على users/{uid}، لا سجل ثانٍ قد لا يوجد. */
emuTest('the priest reads the change log even when his account has no priest record beside users', async () => {
  const priestDb = testEnv.authenticatedContext('priest-norecord').firestore();
  await assertSucceeds(getDoc(doc(priestDb, 'changeRecords/chg-1')));
});

emuTest('the service manager reads the change log, and nobody else does', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const teacherDb = testEnv.authenticatedContext('teacher-first-year').firestore();
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  await assertSucceeds(getDoc(doc(managerDb, 'changeRecords/chg-1')));
  await assertSucceeds(getDoc(doc(priestDb, 'changeRecords/chg-1')));
  await assertFails(getDoc(doc(teacherDb, 'changeRecords/chg-1')));
  await assertFails(getDoc(doc(studentDb, 'changeRecords/chg-1')));
});
