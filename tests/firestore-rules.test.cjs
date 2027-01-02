/* محاكي Firestore يُشغَّل مرة لكل تشغيل: `npm run test:rules` يفعل ذلك وحده عبر
   firebase emulators:exec. محاكٍ يُترك حيًّا ويُستخدم لمشروعين مختلفين يبدأ يرفض
   كل شيء برسالة «maximum of 1000 expressions to evaluate» — وهي ليست عيبًا في
   القواعد: نفس الملف على محاكٍ نظيف يمر كاملًا. أعِد تشغيل المحاكي قبل أن تصدّق
   الفشل. */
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
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
  updateDoc
} = require('firebase/firestore');

const projectId = 'demo-khodam-app';
const rules = fs.readFileSync(path.join(__dirname, '../firebase/firestore.rules'), 'utf8');
const now = Date.now();
let testEnv;

function activeAssignment(grants, extra = {}) {
  return {
    assignmentId: 'test-assignment',
    uid: 'teacher',
    dutyKey: 'service_manager',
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

function managedAccountBatch(db, { uid, role, profileId, email, profile = {}, permissions = {}, accountStatus = 'active', mismatchEmail = false }) {
  const batch = writeBatch(db);
  const isPriest = role === 'priest';
  const isManager = ['service_manager', 'assistant_service_manager'].includes(role);
  const isStudent = ['student', 'graduate'].includes(role);
  const profileCollection = isPriest ? 'priest' : isManager ? 'admins' : isStudent ? 'students' : 'servants';
  const targetProfileId = (isPriest || isManager) ? uid : profileId;
  const accountEmail = email || `${uid}@example.com`;
  const isActive = accountStatus === 'active';
  const accountProfile = {
    id: targetProfileId,
    uid,
    name: 'New Account',
    email: mismatchEmail ? `different-${accountEmail}` : accountEmail,
    role,
    active: isActive,
    accountStatus,
    ...(isPriest || isManager ? { accountType: role } : {}),
    ...profile
  };

  batch.set(doc(db, `users/${uid}`), {
    uid,
    name: 'New Account',
    email: accountEmail,
    profileId: targetProfileId,
    profileCollection,
    role,
    active: isActive,
    accountStatus
  });
  batch.set(doc(db, `${profileCollection}/${targetProfileId}`), accountProfile);
  if (role === 'graduate') {
    batch.set(doc(db, `graduates/${targetProfileId}`), {
      ...accountProfile,
      isGraduate: true,
      status: 'خريج'
    });
  }
  batch.set(doc(db, `authorizations/${uid}`), {
    uid,
    permissions,
    version: 1
  });
  return batch;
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
    await setDoc(doc(db, 'users/priest'), {
      uid: 'priest', active: true, accountStatus: 'active', role: 'priest', name: 'الأب الكاهن'
    });
    await setDoc(doc(db, 'priest/priest'), {
      role: 'priest', uid: 'priest', active: true, accountStatus: 'active', archived: false
    });
    await setDoc(doc(db, 'users/legacy-priest'), {
      active: true, accountStatus: 'active', name: 'Legacy Priest', role: 'priest'
    });
    await setDoc(doc(db, 'admins/legacy-priest'), {
      role: 'priest'
    });
    await setDoc(doc(db, 'admins/legacy-mgr'), {
      role: 'service_manager', active: true, accountStatus: 'active'
    });
    await setDoc(doc(db, 'users/legacy-mgr'), {
      uid: 'legacy-mgr', role: 'service_manager', active: true, accountStatus: 'active'
    });
    await setDoc(doc(db, 'servants/S-PROMOTE'), {
      id: 'S-PROMOTE', uid: 'teacher', name: 'Teacher Servant', role: 'servant', active: true, accountStatus: 'active'
    });

    await setDoc(doc(db, 'users/service-manager'), {
      uid: 'service-manager', active: true, accountStatus: 'active', role: 'service_manager', name: 'أمين الخدمة'
    });
    await setDoc(doc(db, 'admins/service-manager'), {
      uid: 'service-manager', role: 'service_manager', active: true, accountStatus: 'active', archived: false
    });

    await setDoc(doc(db, 'users/assistant-mgr'), {
      uid: 'assistant-mgr', active: true, accountStatus: 'active', role: 'assistant_service_manager'
    });
    await setDoc(doc(db, 'admins/assistant-mgr'), {
      uid: 'assistant-mgr', role: 'assistant_service_manager', active: true, accountStatus: 'active', archived: false
    });
    await setDoc(doc(db, 'authorizations/assistant-mgr'), {
      permissions: permissionProjection([
        activeAssignment({
          students: { view: true, create: true, edit: true }
        }, {
          uid: 'assistant-mgr',
          dutyKey: 'assistant_service_manager'
        })
      ])
    });

    /* أمين مساعد مقيّد بفصل واحد: نافذة students مقيّدة بـ classGroups، وهو ما تفحصه القواعد */
    await setDoc(doc(db, 'users/assistant-scoped'), {
      uid: 'assistant-scoped', active: true, accountStatus: 'active', role: 'assistant_service_manager'
    });
    await setDoc(doc(db, 'admins/assistant-scoped'), {
      uid: 'assistant-scoped', role: 'assistant_service_manager', active: true, accountStatus: 'active', archived: false
    });
    await setDoc(doc(db, 'authorizations/assistant-scoped'), {
      permissions: permissionProjection([
        activeAssignment({
          students: { view: true, create: true, edit: true }
        }, {
          uid: 'assistant-scoped',
          dutyKey: 'assistant_service_manager',
          scope: { subjects: [], classGroups: ['السنة الأولى'] }
        })
      ])
    });

    /* أمين مساعد بلا أي تفويض: لا students.create ولا students.edit،
       فيُرفض إنشاء الدارس والخريج خارج ما فُوّض به */
    await setDoc(doc(db, 'users/assistant-nogrant'), {
      uid: 'assistant-nogrant', active: true, accountStatus: 'active', role: 'assistant_service_manager'
    });
    await setDoc(doc(db, 'admins/assistant-nogrant'), {
      uid: 'assistant-nogrant', role: 'assistant_service_manager', active: true, accountStatus: 'active', archived: false
    });
    await setDoc(doc(db, 'authorizations/assistant-nogrant'), {
      permissions: {}
    });

    /* دارس نشط: لا يكتب سجلاً */
    await setDoc(doc(db, 'users/student-own'), {
      uid: 'student-own', active: true, accountStatus: 'active', role: 'student', name: 'دارس', studentId: 'S-PROMOTE'
    });

    /* حساب نشط بلا دور: لا يكتب سجلاً ولا إشعاراً لغيره */
    await setDoc(doc(db, 'users/roleless'), {
      uid: 'roleless', active: true, accountStatus: 'active', role: '', name: 'بلا دور'
    });

    /* أدمن المنصة: يفتح شاشات الإعدادات، فهل تكتب القواعد له؟ */
    await setDoc(doc(db, 'users/platform-admin'), {
      uid: 'platform-admin', active: true, accountStatus: 'active', role: 'admin'
    });
    await setDoc(doc(db, 'admins/platform-admin'), {
      uid: 'platform-admin', role: 'admin', active: true, accountStatus: 'active'
    });

    /* خادم مقيّد بفصل واحد: قراءة فقط داخل فصله */
    await setDoc(doc(db, 'users/servant-scoped'), {
      uid: 'servant-scoped', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/servant-scoped'), {
      permissions: permissionProjection([
        activeAssignment({
          students: { view: true }
        }, {
          uid: 'servant-scoped',
          dutyKey: 'servant',
          scope: { subjects: [], classGroups: ['السنة الأولى'] }
        })
      ])
    });

    await setDoc(doc(db, 'users/servant-readonly'), {
      uid: 'servant-readonly', active: true, accountStatus: 'active', role: 'servant', name: 'خادم'
    });
    await setDoc(doc(db, 'authorizations/servant-readonly'), {
      permissions: permissionProjection([
        activeAssignment({
          students: { view: true }
        }, {
          uid: 'servant-readonly',
          dutyKey: 'servant'
        })
      ])
    });

    await setDoc(doc(db, 'users/servant-creator'), {
      uid: 'servant-creator', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/servant-creator'), {
      permissions: permissionProjection([
        activeAssignment({
          students: { view: true, create: true }
        }, {
          uid: 'servant-creator',
          dutyKey: 'admin_control'
        })
      ])
    });

    await setDoc(doc(db, 'users/admin'), {
      uid: 'admin', active: true, accountStatus: 'active', role: 'admin'
    });
    await setDoc(doc(db, 'admins/admin'), { role: 'admin', uid: 'admin' });

    await setDoc(doc(db, 'users/developer'), {
      uid: 'developer', active: true, accountStatus: 'active', role: 'dev'
    });
    await setDoc(doc(db, 'DEV/developer'), { role: 'dev', uid: 'developer' });
    await setDoc(doc(db, 'users/developer-lower'), {
      uid: 'developer-lower', active: true, accountStatus: 'active', role: 'developer'
    });
    await setDoc(doc(db, 'dev/developer-lower'), { role: 'developer', uid: 'developer-lower' });
    await setDoc(doc(db, 'auditLogs/dev-log'), { action: 'test' });

    await setDoc(doc(db, 'users/teacher'), {
      uid: 'teacher', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'activeSessions/teacher-session'), {
      sessionId: 'teacher-session', uid: 'teacher', isActive: true, lastSeen: new Date(now).toISOString()
    });
    await setDoc(doc(db, 'activeSessions/priest-session'), {
      sessionId: 'priest-session', uid: 'priest', isActive: true, lastSeen: new Date(now).toISOString()
    });
    await setDoc(doc(db, 'authorizations/teacher'), {
      permissions: permissionProjection([
        activeAssignment({
          grades: { view: true, edit: true },
          spiritualNotes: { view: true, approve: true },
          students: { view: true }
        }, {
          dutyKey: 'subject_teacher',
          scope: { subjects: ['math'], classGroups: [] }
        })
      ])
    });
    await setDoc(doc(db, 'users/multi-assignment'), {
      uid: 'multi-assignment', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/multi-assignment'), {
      permissions: permissionProjection([
        activeAssignment({ students: { view: true } }, {
          uid: 'multi-assignment',
          assignmentId: 'unrelated-assignment'
        }),
        activeAssignment({
          grades: { view: true, edit: true }
        }, {
          uid: 'multi-assignment',
          assignmentId: 'second-assignment',
          dutyKey: 'subject_teacher',
          scope: { subjects: ['math'], classGroups: [] }
        })
      ])
    });

    await setDoc(doc(db, 'users/expired'), {
      uid: 'expired', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/expired'), {
      permissions: permissionProjection([
        activeAssignment({ students: { view: true } }, {
          uid: 'expired',
          validUntil: Timestamp.fromMillis(now - 1_000)
        })
      ])
    });

    await setDoc(doc(db, 'users/attendance-recorder'), {
      uid: 'attendance-recorder', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/attendance-recorder'), {
      permissions: permissionProjection([
        activeAssignment({ attendance: { edit: true } }, {
          uid: 'attendance-recorder',
          dutyKey: 'attendance_recorder',
          scope: { subjects: [], classGroups: ['السنة الأولى'] }
        })
      ])
    });

    await setDoc(doc(db, 'users/approver'), {
      uid: 'approver', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/approver'), {
      permissions: permissionProjection([
        activeAssignment({ spiritualNotes: { view: true, approve: true } }, {
          uid: 'approver',
          dutyKey: 'spiritual_note'
        })
      ])
    });
    await setDoc(doc(db, 'finalApprovalDelegations/approver'), {
      uid: 'approver',
      active: true,
      startDateTs: Timestamp.fromMillis(now - 60_000),
      endDateTs: Timestamp.fromMillis(now + 60_000),
      subjects: [],
      classGroups: []
    });

    await setDoc(doc(db, 'students/s1'), {
      uid: 'student-user', name: 'Student One', classGroup: 'السنة الأولى'
    });
    await setDoc(doc(db, 'students/s2'), {
      uid: 'student-user-2', name: 'Student Two', classGroup: 'السنة الثانية'
    });
    await setDoc(doc(db, 'exams/math-exam'), {
      studentId: 's1', subject: 'math', score: 10
    });
    await setDoc(doc(db, 'exams/science-exam'), {
      studentId: 's1', subject: 'science', score: 10
    });
    await setDoc(doc(db, 'visitation_notes/draft-note'), {
      studentId: 's1', reviewStatus: 'draft', type: 'spiritualDaily'
    });
    await setDoc(doc(db, 'visitation_notes/scope-note'), {
      studentId: 's1', reviewStatus: 'draft', type: 'spiritualDaily'
    });
    await setDoc(doc(db, 'visitation_notes/draft-approver'), {
      studentId: 's1', reviewStatus: 'draft', type: 'spiritualDaily'
    });
    await setDoc(doc(db, 'visitation_notes/approved-note'), {
      studentId: 's1', reviewStatus: 'approved', type: 'spiritualDaily'
    });
  });
});

test.after(async () => {
  if (!testEnv) return;
  await testEnv?.cleanup();
});

emuTest('the bootstrapped priest can create student records but cannot hard-delete history', async () => {
  const db = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(getDoc(doc(db, 'students/s1')));
  await assertSucceeds(managedAccountBatch(db, {
    uid: 'student-three', role: 'student', profileId: 's3'
  }).commit());
  await assertFails(deleteDoc(doc(db, 'students/s1')));
});

emuTest('an unsuspended priest can save a student, and a suspended priest cannot', async () => {
  const priest = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(updateDoc(doc(priest, 'students/s1'), { name: 'Saved by the priest' }));

  await testEnv.withSecurityRulesDisabled(async context => {
    await managedAccountBatch(context.firestore(), {
      uid: 'priest-suspended', role: 'priest', profileId: 'priest-suspended', accountStatus: 'suspended'
    }).commit();
  });
  const suspended = testEnv.authenticatedContext('priest-suspended').firestore();
  await assertFails(updateDoc(doc(suspended, 'students/s1'), { name: 'Blocked update' }));
});

emuTest('time-bounded projections grant only while their window is active', async () => {
  const db = testEnv.authenticatedContext('expired').firestore();
  await assertFails(getDoc(doc(db, 'students/s1')));
});

emuTest('users can read only their own active session document', async () => {
  const db = testEnv.authenticatedContext('teacher').firestore();
  await assertSucceeds(getDoc(doc(db, 'activeSessions/teacher-session')));
  await assertFails(getDoc(doc(db, 'activeSessions/priest-session')));
});

emuTest('subject teachers are constrained to their assigned subject', async () => {
  const db = testEnv.authenticatedContext('teacher').firestore();
  await assertSucceeds(updateDoc(doc(db, 'exams/math-exam'), { score: 18 }));
  await assertFails(updateDoc(doc(db, 'exams/science-exam'), { score: 18 }));
});

emuTest('the second active assignment remains evaluable within Firestore rule limits', async () => {
  const db = testEnv.authenticatedContext('multi-assignment').firestore();
  await assertSucceeds(updateDoc(doc(db, 'exams/math-exam'), { score: 17 }));
});

emuTest('attendance recorder scope is enforced against the student class', async () => {
  const db = testEnv.authenticatedContext('attendance-recorder').firestore();
  await assertSucceeds(setDoc(doc(db, 'attendance/s1-week1'), {
    studentId: 's1', type: 'attendance', classGroup: 'السنة الأولى'
  }));
  await assertFails(setDoc(doc(db, 'attendance/s2-week1'), {
    studentId: 's2', type: 'attendance', classGroup: 'السنة الثانية'
  }));
});

emuTest('approval requires a final-approval delegation and approved notes stay locked', async () => {
  const db = testEnv.authenticatedContext('teacher').firestore();
  await assertFails(updateDoc(doc(db, 'visitation_notes/draft-note'), {
    reviewStatus: 'approved'
  }));
  await assertFails(updateDoc(doc(db, 'visitation_notes/approved-note'), {
    reviewStatus: 'approved', body: 'tampered'
  }));
  const approverDb = testEnv.authenticatedContext('approver').firestore();
  await assertSucceeds(updateDoc(doc(approverDb, 'visitation_notes/draft-approver'), {
    reviewStatus: 'approved'
  }));
});

emuTest('priest can update authorizations projection directly while unlinked leadership records remain rejected', async () => {
  const db = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(updateDoc(doc(db, 'authorizations/teacher'), { permissions: {} }));
  await assertFails(setDoc(doc(db, 'admins/other'), { uid: 'other', role: 'priest' }));
  await assertFails(setDoc(doc(db, 'priest/unlinked-priest'), { uid: 'unlinked-priest', role: 'priest' }));
});

emuTest('the developer has complete operational access but cannot hard-delete history', async () => {
  const db = testEnv.authenticatedContext('developer').firestore();
  /* كل كتابة إعدادات تحمل إصدارًا جديدًا، وإلا رُفضت البوابة */
  await assertSucceeds(setDoc(doc(db, 'settings/main'), { centerName: 'khodam', settingsVersion: '1.1' }));
  await assertSucceeds(getDoc(doc(db, 'auditLogs/dev-log')));
  await assertSucceeds(updateDoc(doc(db, 'exams/math-exam'), { score: 20 }));
  await assertSucceeds(managedAccountBatch(db, {
    uid: 'student-nine', role: 'student', profileId: 's9'
  }).commit());
  /* المطوّر يعمل كل شيء تشغيليًا، لكنه لا يعتمد نوتة: الاعتماد للأب أو مفوّضه */
  await assertFails(updateDoc(doc(db, 'visitation_notes/draft-note'), { reviewStatus: 'approved' }));
  await assertFails(deleteDoc(doc(db, 'students/s9')));
});

emuTest('users cannot promote their own account or delete account records', async () => {
  const db = testEnv.authenticatedContext('teacher').firestore();
  await assertFails(updateDoc(doc(db, 'users/teacher'), { accountStatus: 'active', role: 'priest' }));
  await assertFails(deleteDoc(doc(db, 'users/teacher')));
});

emuTest('the platform admin is operationally privileged but cannot create academic, service or leadership accounts', async () => {
  const db = testEnv.authenticatedContext('admin').firestore();
  /* قرار P1: أدمن المنصة ليس ضمن تسلسل إنشاء الحسابات — لا دارس ولا خادم ولا خريج.
     (كان الاختبار يسمح له بإنشاء دارس؛ صار توقّعه الرفض وفق القرار الوظيفي المعتمد.) */
  await assertFails(managedAccountBatch(db, {
    uid: 'admin-student', role: 'student', profileId: 'admin-created'
  }).commit());
  await assertFails(managedAccountBatch(db, {
    uid: 'admin-servant', role: 'servant', profileId: 'admin-servant'
  }).commit());
  await assertFails(managedAccountBatch(db, {
    uid: 'admin-graduate', role: 'graduate', profileId: 'admin-graduate'
  }).commit());
  /* ولا حساب قيادي (أمين خدمة/مساعد) ولا أب كاهن */
  await assertFails(managedAccountBatch(db, {
    uid: 'admin-manager', role: 'service_manager', profileId: 'admin-manager'
  }).commit());
  await assertFails(setDoc(doc(db, 'users/priest-candidate'), {
    name: 'Candidate', role: 'priest', active: true, accountStatus: 'active'
  }));
  await assertFails(setDoc(doc(db, 'admins/priest-candidate'), {
    uid: 'priest-candidate', role: 'priest', active: true, accountStatus: 'active'
  }));

  /* ويبقى مشغّلًا: القراءة والكتابة التشغيلية غير المرتبطة بإنشاء الحسابات */
  await assertSucceeds(getDoc(doc(db, 'users/teacher')));
  await assertSucceeds(getDoc(doc(db, 'students/s1')));
  await assertSucceeds(setDoc(doc(db, 'termResultStatus/admin-op-1'), {
    studentId: 's1', termId: 'T-admin-op', status: 'under_review'
  }));
});

emuTest('account creation requires matching Auth profile records in one write batch', async () => {
  const db = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(managedAccountBatch(db, {
    uid: 'servant-created', role: 'servant', profileId: 'new-servant'
  }).commit());
  await assertFails(setDoc(doc(db, 'users/orphan-user'), {
    uid: 'orphan-user', name: 'Orphan', email: 'orphan@example.com',
    profileId: 'missing-profile', role: 'student', active: true, accountStatus: 'active'
  }));
  await assertFails(managedAccountBatch(db, {
    uid: 'mismatched-user', role: 'student', profileId: 'mismatched-profile',
    mismatchEmail: true
  }).commit());
});

emuTest('priest can atomically create multiple priest, service_manager, and assistant_service_manager accounts', async () => {
  const db = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(managedAccountBatch(db, {
    uid: 'second-priest', role: 'priest', profileId: 'second-priest', accountStatus: 'pending'
  }).commit());
  await assertSucceeds(managedAccountBatch(db, {
    uid: 'new-manager', role: 'service_manager', profileId: 'new-manager'
  }).commit());
  await assertSucceeds(managedAccountBatch(db, {
    uid: 'new-assistant', role: 'assistant_service_manager', profileId: 'new-assistant'
  }).commit());
  await assertFails(setDoc(doc(db, 'admins/unlinked-manager'), {
    uid: 'unlinked-manager', role: 'service_manager', active: true,
    accountStatus: 'active', assignmentType: 'service_secretary'
  }));
});

emuTest('a scoped assistant writes students and graduates only inside his class scope', async () => {
  const scoped = testEnv.authenticatedContext('assistant-scoped').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  /* الطالب: القواعد تفحص نافذة students.edit على فصل السجل قبل وبعد التعديل */
  await assertSucceeds(updateDoc(doc(scoped, 'students/s1'), { school: 'داخل النطاق' }));
  await assertFails(updateDoc(doc(scoped, 'students/s2'), { school: 'خارج النطاق' }));

  /* الخريج داخل النطاق: يُنشأ ويُحدَّث */
  await assertSucceeds(setDoc(doc(scoped, 'graduates/grad-in'), {
    id: 'grad-in', uid: 'grad-in-user', name: 'خريج أولى', email: 'grad-in@example.com',
    classGroup: 'السنة الأولى', batchYear: 'السنة الأولى'
  }));
  await assertSucceeds(updateDoc(doc(scoped, 'graduates/grad-in'), { name: 'خريج أولى معدل' }));

  /* الخريج خارج النطاق: لا إنشاء ولا تعديل. المستند يُجهَّز بحساب الأب الكاهن. */
  await assertSucceeds(setDoc(doc(priestDb, 'graduates/grad-out'), {
    id: 'grad-out', uid: 'grad-out-user', name: 'خريج ثانية', email: 'grad-out@example.com',
    classGroup: 'السنة الثانية', batchYear: 'السنة الثانية'
  }));
  await assertFails(updateDoc(doc(scoped, 'graduates/grad-out'), { name: 'تعديل خارج النطاق' }));
  await assertFails(setDoc(doc(scoped, 'graduates/grad-new-out'), {
    id: 'grad-new-out', uid: 'grad-new-out-user', name: 'خريج جديد', email: 'grad-new-out@example.com',
    classGroup: 'السنة الثانية', batchYear: 'السنة الثانية'
  }));
});

/* ─── P0: ارتداد نطاق الأمين المساعد عند إنشاء الدارسين ─────────────
   أُزيل السماح العام (isAssistantV2) من canCreateStudentV2، فصار الأمين
   المساعد يعتمد تفويض students.create المقيّد بالفصل وحده. */
emuTest('P0: a scoped assistant creates a student only inside his class scope', async () => {
  const scoped = testEnv.authenticatedContext('assistant-scoped').firestore();

  /* داخل نطاق فصله: نجاح */
  await assertSucceeds(managedAccountBatch(scoped, {
    uid: 'p0-asst-in', role: 'student', profileId: 'p0-asst-in',
    profile: { classGroup: 'السنة الأولى' }
  }).commit());

  /* خارج نطاق فصله (بلا فصل): رفض */
  await assertFails(managedAccountBatch(scoped, {
    uid: 'p0-asst-noclass', role: 'student', profileId: 'p0-asst-noclass'
  }).commit());

  /* في فصل آخر: رفض */
  await assertFails(managedAccountBatch(scoped, {
    uid: 'p0-asst-other', role: 'student', profileId: 'p0-asst-other',
    profile: { classGroup: 'السنة الثانية' }
  }).commit());
});

emuTest('P0: an assistant with no students delegation cannot create a student or a graduate', async () => {
  const nogrant = testEnv.authenticatedContext('assistant-nogrant').firestore();

  /* بلا أي تفويض: لا دارس */
  await assertFails(managedAccountBatch(nogrant, {
    uid: 'p0-nogrant-student', role: 'student', profileId: 'p0-nogrant-student',
    profile: { classGroup: 'السنة الأولى' }
  }).commit());
  /* ولا خريج */
  await assertFails(setDoc(doc(nogrant, 'graduates/p0-nogrant-grad'), {
    id: 'p0-nogrant-grad', uid: 'p0-nogrant-grad-user', name: 'خريج', email: 'p0-nogrant-grad@example.com',
    classGroup: 'السنة الأولى', batchYear: 'السنة الأولى'
  }));
});

emuTest('P0: the assistant creates a servant per the approved delegation but never a leadership or developer account', async () => {
  const assistantDb = testEnv.authenticatedContext('assistant-mgr').firestore();
  const scoped = testEnv.authenticatedContext('assistant-scoped').firestore();

  /* خادم: وفق التفويض المعتمد للأمين المساعد */
  await assertSucceeds(managedAccountBatch(assistantDb, {
    uid: 'p0-asst-servant', role: 'servant', profileId: 'p0-asst-servant'
  }).commit());

  /* حساب قيادي (أمين خدمة/مساعد): رفض */
  await assertFails(managedAccountBatch(scoped, {
    uid: 'p0-asst-manager', role: 'service_manager', profileId: 'p0-asst-manager'
  }).commit());
  await assertFails(managedAccountBatch(scoped, {
    uid: 'p0-asst-assistant', role: 'assistant_service_manager', profileId: 'p0-asst-assistant'
  }).commit());
  /* حساب مطوّر: رفض */
  await assertFails(managedAccountBatch(scoped, {
    uid: 'p0-asst-dev', role: 'dev', profileId: 'p0-asst-dev'
  }).commit());
  await assertFails(managedAccountBatch(scoped, {
    uid: 'p0-asst-developer', role: 'developer', profileId: 'p0-asst-developer'
  }).commit());
});

emuTest('graduates reads follow the class scope for the assistant and the servant, and historical records stay outside it', async () => {
  const scoped = testEnv.authenticatedContext('assistant-scoped').firestore();
  const servant = testEnv.authenticatedContext('servant-scoped').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  await assertSucceeds(setDoc(doc(scoped, 'graduates/grad-in'), {
    id: 'grad-in', uid: 'grad-in-user', name: 'خريج أولى', email: 'grad-in@example.com',
    classGroup: 'السنة الأولى', batchYear: 'السنة الأولى'
  }));
  await assertSucceeds(setDoc(doc(priestDb, 'graduates/grad-out'), {
    id: 'grad-out', uid: 'grad-out-user', name: 'خريج ثانية', email: 'grad-out@example.com',
    classGroup: 'السنة الثانية', batchYear: 'السنة الثانية'
  }));
  /* خريج قديم بلا فصل ولا دفعة: لا يدخل في نطاق أحد تلقائياً */
  await assertSucceeds(setDoc(doc(priestDb, 'graduates/grad-historic'), {
    id: 'grad-historic', uid: 'grad-historic-user', name: 'خريج قديم', email: 'hist@example.com'
  }));

  await assertSucceeds(getDoc(doc(scoped, 'graduates/grad-in')));
  await assertFails(getDoc(doc(scoped, 'graduates/grad-out')));
  await assertFails(getDoc(doc(scoped, 'graduates/grad-historic')));

  await assertSucceeds(getDoc(doc(servant, 'graduates/grad-in')));
  await assertFails(getDoc(doc(servant, 'graduates/grad-out')));
  await assertFails(getDoc(doc(servant, 'graduates/grad-historic')));
});

emuTest('note approval is refused for the service manager and accepted for the priest and a live delegate', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  await assertFails(updateDoc(doc(managerDb, 'visitation_notes/scope-note'), { reviewStatus: 'approved' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'visitation_notes/scope-note'), { reviewStatus: 'approved' }));
  /* بعد الاعتماد لا رجوع إلى مسودة، لا للكاهن ولا لغيره */
  await assertFails(updateDoc(doc(priestDb, 'visitation_notes/scope-note'), { reviewStatus: 'draft' }));
});

emuTest('the developer and the platform admin cannot approve a note or a final result, and an expired delegate cannot either', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'spiritualMonthlyNotes/month-dev'), { studentId: 's1', reviewStatus: 'draft' });
    await setDoc(doc(db, 'spiritualMonthlyNotes/month-admin'), { studentId: 's1', reviewStatus: 'draft' });
    await setDoc(doc(db, 'spiritualMonthlyNotes/month-expired'), { studentId: 's1', reviewStatus: 'draft' });
    await setDoc(doc(db, 'spiritualMonthlyNotes/month-priest'), { studentId: 's1', reviewStatus: 'draft' });
    await setDoc(doc(db, 'termResultStatus/s1__T1'), { studentId: 's1', termId: 'T1', status: 'pending_approval' });
    await setDoc(doc(db, 'users/expired-approver'), {
      uid: 'expired-approver', active: true, accountStatus: 'active', role: 'servant'
    });
    await setDoc(doc(db, 'authorizations/expired-approver'), {
      permissions: permissionProjection([
        activeAssignment({ spiritualNotes: { view: true, approve: true } }, {
          uid: 'expired-approver', dutyKey: 'spiritual_note'
        })
      ])
    });
    await setDoc(doc(db, 'finalApprovalDelegations/expired-approver'), {
      uid: 'expired-approver', active: true,
      startDateTs: Timestamp.fromMillis(now - 120_000),
      endDateTs: Timestamp.fromMillis(now - 60_000),
      subjects: [], classGroups: []
    });
  });

  const devDb = testEnv.authenticatedContext('developer').firestore();
  const adminDb = testEnv.authenticatedContext('platform-admin').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const expiredDb = testEnv.authenticatedContext('expired-approver').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  /* المطوّر وأدمن المنصة: صلاحية تشغيلية، لا اعتماد */
  await assertFails(updateDoc(doc(devDb, 'spiritualMonthlyNotes/month-dev'), { reviewStatus: 'approved' }));
  await assertFails(updateDoc(doc(devDb, 'termResultStatus/s1__T1'), { status: 'approved' }));
  await assertFails(updateDoc(doc(adminDb, 'spiritualMonthlyNotes/month-admin'), { reviewStatus: 'approved' }));
  /* المطوّر يظل قادرًا على العمل التشغيلي: حالة غير معتمدة */
  await assertSucceeds(updateDoc(doc(devDb, 'termResultStatus/s1__T1'), { status: 'under_review' }));
  /* تفويض منتهٍ لا يعتمد */
  await assertFails(updateDoc(doc(expiredDb, 'spiritualMonthlyNotes/month-expired'), { reviewStatus: 'approved' }));
  /* الأب الكاهن يعتمد النوتة */
  await assertSucceeds(updateDoc(doc(priestDb, 'spiritualMonthlyNotes/month-priest'), { reviewStatus: 'approved' }));
  /* آلة الحالات: لا اعتماد نهائي مباشر من NOT_REVIEWED */
  await assertFails(updateDoc(doc(priestDb, 'termResultStatus/s1__T1'), { status: 'approved' }));
  /* أمين الخدمة يرفعها للمراجعة المبدئية ثم الأب يعتمدها نهائيًا */
  await assertSucceeds(updateDoc(doc(managerDb, 'termResultStatus/s1__T1'), { status: 'pending_approval' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'termResultStatus/s1__T1'), { status: 'approved' }));
  /* لا اعتماد ثانٍ ولا عودة بعد الاعتماد */
  await assertFails(updateDoc(doc(priestDb, 'termResultStatus/s1__T1'), { status: 'pending_approval' }));
  await assertFails(updateDoc(doc(managerDb, 'termResultStatus/s1__T1'), { status: 'under_review' }));
});

emuTest('term settings: a draft from the service manager, approval by the priest only, and no edits after the start', async () => {
  const aminDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const future = Timestamp.fromMillis(Date.now() + 10 * 86400000);
  const draft = {
    termId: 'T1', version: 1, status: 'draft', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول',
    startDate: '2099-01-01', termStartTs: future, effectiveFrom: future,
    attendancePercent: 65, examEntryPercent: 65, spiritualPercent: 65, yearWorksPercent: 55,
    submittedByUid: 'service-manager', submittedByName: 'أمين الخدمة', submittedAt: new Date().toISOString()
  };
  /* الخادم لا ينشئ إعدادات ترم */
  await assertFails(setDoc(doc(servantDb, 'termSettings/T1_v1'), { ...draft, submittedByUid: 'servant-readonly' }));
  /* أمين الخدمة ينشئ مسودة بتأثير مستقبلي */
  await assertSucceeds(setDoc(doc(aminDb, 'termSettings/T1_v1'), draft));
  /* أمين الخدمة لا يعتمد */
  await assertFails(updateDoc(doc(aminDb, 'termSettings/T1_v1'), {
    status: 'approved', approvedByUid: 'service-manager', approvedAt: new Date().toISOString()
  }));
  /* الأب الكاهن يعتمد الإصدار */
  await assertSucceeds(updateDoc(doc(priestDb, 'termSettings/T1_v1'), {
    status: 'approved', approvedByUid: 'priest', approvedByName: 'الأب الكاهن',
    approvedAt: new Date().toISOString(), approvalPath: 'two_stage'
  }));
  /* الإصدار المعتمد لا يُعدَّل بعد ذلك */
  await assertFails(updateDoc(doc(priestDb, 'termSettings/T1_v1'), { attendancePercent: 80 }));
});

emuTest('term settings: no version with a past effect, and no new version after the start while the switch is closed', async () => {
  const aminDb = testEnv.authenticatedContext('service-manager').firestore();
  const past = Timestamp.fromMillis(Date.now() - 10 * 86400000);
  const base = {
    termId: 'T2', version: 1, status: 'draft', studyBook: 'الكتاب الأول', termLabel: 'الترم الثاني',
    startDate: '2026-01-01', submittedByUid: 'service-manager'
  };
  /* سريان بأثر رجعي مرفوض */
  await assertFails(setDoc(doc(aminDb, 'termSettings/T2_v1'), { ...base, termStartTs: past, effectiveFrom: past }));
  /* ترم بدأ بالفعل: لا إصدار جديد والمفتاح مغلق */
  await assertFails(setDoc(doc(aminDb, 'termSettings/T2_v2'), {
    ...base, version: 2, termStartTs: past, effectiveFrom: Timestamp.fromMillis(Date.now() + 86400000)
  }));
});

emuTest('term settings: a started term takes a mid-term request, and the priest can forbid it for that term', async () => {
  const aminDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const started = Timestamp.fromMillis(Date.now() - 5 * 86400000);
  const future = Timestamp.fromMillis(Date.now() + 2 * 86400000);
  /* الترم بدأ: إصدار بلا وسم تعديل مرفوض */
  await assertFails(setDoc(doc(aminDb, 'termSettings/T4_v1'), {
    termId: 'T4', version: 1, status: 'draft', studyBook: 'الكتاب الرابع', termLabel: 'الترم الرابع',
    startDate: '2026-01-01', termStartTs: started, effectiveFrom: future, submittedByUid: 'service-manager'
  }));
  /* وسم تعديل أثناء الترم: مقبول افتراضياً */
  await assertSucceeds(setDoc(doc(aminDb, 'termSettings/T4_v2'), {
    termId: 'T4', version: 2, status: 'draft', studyBook: 'الكتاب الرابع', termLabel: 'الترم الرابع',
    startDate: '2026-01-01', termStartTs: started, effectiveFrom: future, midTermChange: true,
    changeReason: 'مراجعة الكنترول', submittedByUid: 'service-manager'
  }));
  /* الأب الكاهن يعتمد بسبب مكتوب */
  await assertSucceeds(updateDoc(doc(priestDb, 'termSettings/T4_v2'), {
    status: 'approved', approvedByUid: 'priest', approvalPath: 'two_stage',
    approvalReason: 'موافق بعد مراجعة الكنترول', effectiveFrom: future
  }));

  /* الأب الكاهن يوقف تعديل هذا الترم أثناء سيره */
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'settings/main'), { termSettingsMidTermBlocked: { T4: true } }, { merge: true });
  });
  await assertFails(setDoc(doc(aminDb, 'termSettings/T4_v3'), {
    termId: 'T4', version: 3, status: 'draft', studyBook: 'الكتاب الرابع', termLabel: 'الترم الرابع',
    startDate: '2026-01-01', termStartTs: started, effectiveFrom: future, midTermChange: true,
    changeReason: 'محاولة أخرى', submittedByUid: 'service-manager'
  }));
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'settings/main'), { termSettingsMidTermBlocked: {} }, { merge: true });
  });
});

emuTest('term settings: the priest who wrote the draft needs a recorded reason to approve it', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const future = Timestamp.fromMillis(Date.now() + 20 * 86400000);
  await assertSucceeds(setDoc(doc(priestDb, 'termSettings/T3_v1'), {
    termId: 'T3', version: 1, status: 'draft', studyBook: 'الكتاب الثالث', termLabel: 'الترم الثالث',
    startDate: '2099-03-01', termStartTs: future, effectiveFrom: future,
    submittedByUid: 'priest', submittedByName: 'الأب الكاهن'
  }));
  await assertFails(updateDoc(doc(priestDb, 'termSettings/T3_v1'), {
    status: 'approved', approvedByUid: 'priest', approvalPath: 'two_stage'
  }));
  await assertSucceeds(updateDoc(doc(priestDb, 'termSettings/T3_v1'), {
    status: 'approved', approvedByUid: 'priest', approvalPath: 'direct_final',
    directApprovalReason: 'اعتمدتها مباشرة لغياب أمين الخدمة'
  }));
});

emuTest('settings: every role that opens the settings screens can actually write them', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const adminDb = testEnv.authenticatedContext('platform-admin').firestore();
  await assertSucceeds(setDoc(doc(adminDb, 'settings/main'), { settingsVersion: 1.0, centerName: 'د' }, { merge: true }));
  await assertSucceeds(setDoc(doc(priestDb, 'settings/main'), { settingsVersion: 1.1, centerName: 'أ' }, { merge: true }));
  await assertSucceeds(setDoc(doc(managerDb, 'settings/main'), { settingsVersion: 1.2, centerName: 'ب' }, { merge: true }));
  await assertFails(setDoc(doc(servantDb, 'settings/main'), { settingsVersion: 1.3, centerName: 'ج' }, { merge: true }));
});

emuTest('audit log: a staff account writes its own entry, and nobody can forge a decision', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const rolelessDb = testEnv.authenticatedContext('roleless').firestore();
  const studentDb = testEnv.authenticatedContext('student-own').firestore();
  /* التطبيق يكتب serverTimestamp(): القاعدة تقارنه بـ request.time */
  const stamp = () => serverTimestamp();

  /* المسارات المشروعة: الخادم يسجل عمله، والأمين يسجل اعتماداً */
  await assertSucceeds(setDoc(doc(servantDb, 'logs/L-servant'), {
    action: 'حفظ درجة امتحان', details: 'دارس: 12', userId: 'servant-readonly', user: 'خادم', timestamp: stamp()
  }));
  await assertSucceeds(setDoc(doc(managerDb, 'logs/L-manager'), {
    action: 'اعتماد نتيجة الترم', details: 'الترم الأول', userId: 'service-manager', user: 'أمين الخدمة', timestamp: stamp()
  }));

  /* لا يكتب سجلاً باسم غيره */
  await assertFails(setDoc(doc(servantDb, 'logs/L-forged-owner'), {
    action: 'حفظ درجة امتحان', userId: 'priest', user: 'الأب الكاهن', timestamp: stamp()
  }));
  /* ولا ينسب لنفسه اسماً غير اسمه */
  await assertFails(setDoc(doc(servantDb, 'logs/L-forged-name'), {
    action: 'حفظ درجة امتحان', userId: 'servant-readonly', user: 'الأب الكاهن', timestamp: stamp()
  }));
  /* ولا يكتب قراراً أو اعتماداً لا يملكه */
  await assertFails(setDoc(doc(servantDb, 'logs/L-forged-decision'), {
    action: 'اعتماد نتيجة الترم', userId: 'servant-readonly', user: 'خادم', timestamp: stamp()
  }));
  /* ولا يزوّر وقتاً */
  await assertFails(setDoc(doc(priestDb, 'logs/L-forged-time'), {
    action: 'تعديل إعدادات', userId: 'priest', user: 'الأب الكاهن', timestamp: Timestamp.fromMillis(0)
  }));
  /* ولا حساب بلا دور يكتب سجلاً */
  await assertFails(setDoc(doc(rolelessDb, 'logs/L-roleless'), {
    action: 'حفظ درجة امتحان', userId: 'roleless', user: 'بلا دور', timestamp: stamp()
  }));
  /* والدارس لا يكتب سجلاً */
  await assertFails(setDoc(doc(studentDb, 'logs/L-student'), {
    action: 'حفظ درجة امتحان', userId: 'student-own', user: 'دارس', timestamp: stamp()
  }));
  /* وسجل مكتوب لا يُعدَّل ولا يُحذف، ولو من كاتبه */
  await assertFails(updateDoc(doc(servantDb, 'logs/L-servant'), { action: 'تعديل السجل' }));
  await assertFails(deleteDoc(doc(priestDb, 'logs/L-servant')));
});

emuTest('graduation requests: the amin raises, only the priest decides, and nothing is deleted', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();

  await assertSucceeds(setDoc(doc(managerDb, 'graduationRequests/G1'), {
    studentId: 'S-PROMOTE', studentName: 'دارس', status: 'pending',
    requestedByUid: 'service-manager', requestedByName: 'أمين الخدمة', cycle: 'A', books: []
  }));
  /* خادم لا يرفع طلب تخرج، ولا حساب بلا دور */
  await assertFails(setDoc(doc(servantDb, 'graduationRequests/G2'), {
    studentId: 'S-PROMOTE', status: 'pending', requestedByUid: 'servant-readonly'
  }));
  /* ولا يُرفع طلب باسم غيره */
  await assertFails(setDoc(doc(managerDb, 'graduationRequests/G3'), {
    studentId: 'S-PROMOTE', status: 'pending', requestedByUid: 'priest'
  }));
  /* ولا يُرفع بحالة معتمدة من البداية */
  await assertFails(setDoc(doc(managerDb, 'graduationRequests/G4'), {
    studentId: 'S-PROMOTE', status: 'approved', requestedByUid: 'service-manager'
  }));
  /* الأمين لا يعتمد طلبه */
  await assertFails(updateDoc(doc(managerDb, 'graduationRequests/G1'), { status: 'approved' }));
  /* الأب الكاهن يعتمد */
  await assertSucceeds(updateDoc(doc(priestDb, 'graduationRequests/G1'), { status: 'approved', decidedByName: 'الأب الكاهن' }));
  /* والطلب لا يُحذف */
  await assertFails(deleteDoc(doc(priestDb, 'graduationRequests/G1')));
});

emuTest('notifications and announcements: only the role that owns them reaches another screen', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const rolelessDb = testEnv.authenticatedContext('roleless').firestore();

  await assertSucceeds(setDoc(doc(priestDb, 'notifications/N-priest'), {
    recipientUid: 'servant-readonly', title: 'تنبيه', message: 'نص', status: 'unread', createdAt: new Date().toISOString()
  }));
  await assertSucceeds(setDoc(doc(managerDb, 'notifications/N-manager'), {
    recipientUid: 'priest', title: 'طلب اعتماد', message: 'نص', status: 'unread', createdAt: new Date().toISOString()
  }));

  /* خادم بلا دور إداري لا يرسل إشعاراً لأحد */
  await assertFails(setDoc(doc(servantDb, 'notifications/N-servant'), {
    recipientUid: 'priest', title: 'تنبيه', message: 'نص', status: 'unread', createdAt: new Date().toISOString()
  }));
  await assertFails(setDoc(doc(rolelessDb, 'notifications/N-roleless'), {
    recipientUid: 'priest', title: 'تنبيه', message: 'نص', status: 'unread', createdAt: new Date().toISOString()
  }));
  /* ولا إلى حساب غير موجود */
  await assertFails(setDoc(doc(priestDb, 'notifications/N-ghost'), {
    recipientUid: 'nobody-here', title: 'تنبيه', message: 'نص', status: 'unread', createdAt: new Date().toISOString()
  }));

  /* الإعلانات والمهام: للدور الذي يملكها وحده */
  await assertSucceeds(setDoc(doc(managerDb, 'announcements/A-manager'), {
    createdByUid: 'service-manager', status: 'published', audienceType: 'all', title: 'إعلان'
  }));
  await assertFails(setDoc(doc(servantDb, 'announcements/A-servant'), {
    createdByUid: 'servant-readonly', status: 'published', audienceType: 'all', title: 'إعلان'
  }));
  await assertFails(setDoc(doc(rolelessDb, 'announcements/A-roleless'), {
    createdByUid: 'roleless', status: 'published', audienceType: 'all', title: 'إعلان'
  }));
  await assertSucceeds(setDoc(doc(managerDb, 'tasks/T-manager'), {
    createdByUid: 'service-manager', status: 'published', title: 'مهمة', targetUids: ['servant-readonly']
  }));
  await assertFails(setDoc(doc(servantDb, 'tasks/T-servant'), {
    createdByUid: 'servant-readonly', status: 'published', title: 'مهمة', targetUids: ['priest']
  }));
  await assertFails(setDoc(doc(rolelessDb, 'taskRecipients/R-roleless'), {
    recipientUid: 'priest', status: 'unread'
  }));
  await assertSucceeds(setDoc(doc(managerDb, 'taskRecipients/R-manager'), {
    recipientUid: 'servant-readonly', status: 'unread'
  }));
});

emuTest('exam schedules: the amin builds a draft, only the priest approves, and an approved version is frozen', async () => {
  const aminDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const draft = {
    termId: 'T1', bookId: 'الكتاب الأول', version: 1, status: 'draft', studyBook: 'الكتاب الأول',
    rows: [{ subject: 'bible', date: '2027-01-16', time: '09:00', note: '' }],
    resits: [], submittedByUid: 'service-manager', submittedByName: 'أمين الخدمة'
  };
  await assertFails(setDoc(doc(servantDb, 'examSchedules/T1__b1_v1'), { ...draft, submittedByUid: 'servant-readonly' }));
  await assertSucceeds(setDoc(doc(aminDb, 'examSchedules/T1__b1_v1'), draft));
  await assertFails(updateDoc(doc(aminDb, 'examSchedules/T1__b1_v1'), { status: 'approved', approvedByUid: 'service-manager' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'examSchedules/T1__b1_v1'), { status: 'approved', approvedByUid: 'priest', approvedByName: 'الأب الكاهن', approvalReason: '' }));
  /* بعد الاعتماد: لا تعديل للمواد ولا للجدول */
  await assertFails(updateDoc(doc(priestDb, 'examSchedules/T1__b1_v1'), { rows: [] }));
});

emuTest('exam schedules: a change after approval needs a written reason', async () => {
  const aminDb = testEnv.authenticatedContext('service-manager').firestore();
  const base = {
    termId: 'T2', bookId: 'الكتاب الثاني', version: 2, status: 'draft', studyBook: 'الكتاب الثاني',
    rows: [], resits: [], submittedByUid: 'service-manager'
  };
  await assertFails(setDoc(doc(aminDb, 'examSchedules/T2__b2_v2'), { ...base, midTermChange: true }));
  await assertSucceeds(setDoc(doc(aminDb, 'examSchedules/T2__b2_v2'), { ...base, midTermChange: true, changeReason: 'تعديل موعد' }));
});

emuTest('an approval request raised by the assistant lands in the priest queue', async () => {
  const assistantDb = testEnv.authenticatedContext('assistant-mgr').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();

  await assertSucceeds(setDoc(doc(assistantDb, 'approvalRequests/req-notes-1'), {
    requesterUid: 'assistant-mgr', requesterName: 'أمين مساعد', status: 'submitted',
    operationType: 'spiritual_note_monthly', operationLabel: 'اعتماد النوتة الشهرية',
    submittedHash: 'hash-1', createdAt: Timestamp.now()
  }));
  await assertSucceeds(getDoc(doc(priestDb, 'approvalRequests/req-notes-1')));
  await assertSucceeds(getDoc(doc(managerDb, 'approvalRequests/req-notes-1')));
  await assertFails(getDoc(doc(servantDb, 'approvalRequests/req-notes-1')));
});

emuTest('only father priest can archive or restore accounts while service manager and assistant cannot', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const assistantDb = testEnv.authenticatedContext('assistant-mgr').firestore();

  // Service manager and assistant can edit ordinary fields, NOT archive
  await assertSucceeds(updateDoc(doc(managerDb, 'students/s1'), { school: 'Updated School' }));
  await assertSucceeds(updateDoc(doc(managerDb, 'users/teacher'), { phone: '01200000000' }));
  await assertSucceeds(updateDoc(doc(assistantDb, 'students/s1'), { school: 'Assistant Edit' }));
  await assertFails(updateDoc(doc(managerDb, 'students/s1'), { archived: true }));
  await assertFails(updateDoc(doc(assistantDb, 'students/s1'), { archived: true }));

  // Service manager cannot create priest or service_manager accounts or assign leadership roles
  await assertFails(managedAccountBatch(managerDb, {
    uid: 'forged-priest', role: 'priest', profileId: 'forged-priest'
  }).commit());
  await assertFails(setDoc(doc(managerDb, 'authorizationAssignments/bad-assign'), {
    uid: 'teacher', dutyKey: 'assistant_service_manager', active: true
  }));

  // Priest archives and restores student, and approves pending request from service manager
  await assertSucceeds(updateDoc(doc(priestDb, 'students/s1'), { archived: true }));
  await assertSucceeds(updateDoc(doc(priestDb, 'students/s1'), { archived: false }));

  await assertSucceeds(setDoc(doc(managerDb, 'authorizationRequests/req-assist-1'), {
    requestedByUid: 'service-manager',
    targetUid: 'teacher',
    category: 'administrative',
    status: 'pending'
  }));
  await assertFails(updateDoc(doc(managerDb, 'authorizationRequests/req-assist-1'), { status: 'approved' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'authorizationRequests/req-assist-1'), { status: 'approved' }));

  // Self-approval by requester is forbidden even for priest
  await assertSucceeds(setDoc(doc(priestDb, 'authorizationRequests/req-priest-self'), {
    requestedByUid: 'priest',
    targetUid: 'teacher',
    category: 'administrative',
    status: 'pending'
  }));
  await assertFails(updateDoc(doc(priestDb, 'authorizationRequests/req-priest-self'), { status: 'approved' }));
});

emuTest('default servants are view-only while granted servants can create students without editing or archiving', async () => {
  const readOnlyDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const creatorDb = testEnv.authenticatedContext('servant-creator').firestore();

  await assertSucceeds(getDoc(doc(readOnlyDb, 'students/s1')));
  await assertFails(updateDoc(doc(readOnlyDb, 'students/s1'), { school: 'Tamper' }));
  await assertFails(managedAccountBatch(readOnlyDb, {
    uid: 'unauthorized-student', role: 'student', profileId: 's-unauth'
  }).commit());

  await assertSucceeds(managedAccountBatch(creatorDb, {
    uid: 'granted-student', role: 'student', profileId: 's-granted'
  }).commit());
  await assertFails(updateDoc(doc(creatorDb, 'students/s1'), { school: 'Forbidden Edit' }));
  await assertFails(updateDoc(doc(creatorDb, 'students/s1'), { archived: true }));
});

emuTest('a priest cannot promote an existing ordinary account without a matching protected leadership record', async () => {
  const db = testEnv.authenticatedContext('priest').firestore();
  await assertFails(updateDoc(doc(db, 'users/teacher'), { role: 'admin' }));
  await assertFails(updateDoc(doc(db, 'users/teacher'), { role: 'service_manager' }));
});

emuTest('a signed-in user may create only their own pending authorization request', async () => {
  const db = testEnv.authenticatedContext('teacher').firestore();
  await assertSucceeds(setDoc(doc(db, 'authorizationRequests/request-own'), {
    requestedByUid: 'teacher',
    targetUid: 'another-user',
    category: 'specialized',
    status: 'pending'
  }));
  await assertFails(setDoc(doc(db, 'authorizationRequests/request-forged'), {
    requestedByUid: 'priest',
    targetUid: 'another-user',
    category: 'administrative',
    status: 'pending'
  }));
});

emuTest('legacy priest in admins can read collections, archive legacy manager, and atomically promote servant to priest', async () => {
  const legacyPriestDb = testEnv.authenticatedContext('legacy-priest').firestore();
  await assertSucceeds(getDoc(doc(legacyPriestDb, 'priest/legacy-priest')));
  await assertSucceeds(getDoc(doc(legacyPriestDb, 'authorizations/legacy-mgr')));
  await assertSucceeds(getDoc(doc(legacyPriestDb, 'graduates/nonexistent')));

  const archiveBatch = writeBatch(legacyPriestDb);
  archiveBatch.update(doc(legacyPriestDb, 'admins/legacy-mgr'), {
    archived: true, accountStatus: 'archived', active: false
  });
  archiveBatch.update(doc(legacyPriestDb, 'users/legacy-mgr'), {
    active: false, accountStatus: 'archived'
  });
  await assertSucceeds(archiveBatch.commit());

  const promoteBatch = writeBatch(legacyPriestDb);
  promoteBatch.update(doc(legacyPriestDb, 'servants/S-PROMOTE'), {
    adminRole: ['priest'], role: 'priest'
  });
  promoteBatch.set(doc(legacyPriestDb, 'priest/teacher'), {
    uid: 'teacher', id: 'teacher', role: 'priest', name: 'Teacher Priest', active: true, accountStatus: 'active', archived: false
  }, { merge: true });
  promoteBatch.update(doc(legacyPriestDb, 'users/teacher'), {
    role: 'priest', profileId: 'teacher', profileCollection: 'priest', adminRole: ['priest']
  });
  promoteBatch.set(doc(legacyPriestDb, 'authorizationAssignments/promote-assign-1'), {
    assignmentId: 'promote-assign-1', uid: 'teacher', dutyKey: 'priest', active: true, status: 'active'
  });
  promoteBatch.set(doc(legacyPriestDb, 'authorizations/teacher'), {
    uid: 'teacher', permissions: {}, version: 2
  }, { merge: true });
  await assertSucceeds(promoteBatch.commit());
});

emuTest('priest can restore settings and update student profiles while readonly servant is blocked', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const readonlyDb = testEnv.authenticatedContext('servant-readonly').firestore();

  await assertSucceeds(setDoc(doc(priestDb, 'settings/main'), { totalLectures: 26, settingsVersion: '1.2' }, { merge: true }));
  await assertFails(setDoc(doc(readonlyDb, 'settings/main'), { totalLectures: 26, settingsVersion: '1.3' }, { merge: true }));

  await assertSucceeds(updateDoc(doc(priestDb, 'students/s1'), { phone1: '01012345678' }));
  await assertFails(updateDoc(doc(readonlyDb, 'students/s1'), { phone1: '01012345678' }));
});

emuTest('only developer manages backupDelegations and sensitiveAuditLogs remain immutable', async () => {
  const devLowerDb = testEnv.authenticatedContext('developer-lower').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const mgrDb = testEnv.authenticatedContext('service-manager').firestore();

  await assertSucceeds(getDoc(doc(devLowerDb, 'dev/developer-lower')));
  await assertSucceeds(setDoc(doc(devLowerDb, 'backupDelegations/del-priest'), {
    uid: 'priest', status: 'active', canCreateFull: true
  }));
  await assertSucceeds(getDoc(doc(priestDb, 'backupDelegations/del-priest')));
  await assertFails(setDoc(doc(priestDb, 'backupDelegations/del-self'), {
    uid: 'priest', status: 'active', canCreateFull: true
  }));
  await assertFails(setDoc(doc(mgrDb, 'backupDelegations/del-self'), {
    uid: 'service-manager', status: 'active', canCreateFull: true
  }));
  await assertFails(deleteDoc(doc(devLowerDb, 'backupDelegations/del-priest')));

  await assertSucceeds(setDoc(doc(devLowerDb, 'sensitiveAuditLogs/audit-1'), {
    actorUid: 'developer-lower', operationType: 'full_backup', timestamp: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(devLowerDb, 'sensitiveAuditLogs/audit-1'), { operationType: 'tampered' }));
  await assertFails(deleteDoc(doc(devLowerDb, 'sensitiveAuditLogs/audit-1')));
});

emuTest('runtimeControls in settings/main are developer-only and readOnlyMode blocks non-developer writes while preserving reads', async () => {
  const devDb = testEnv.authenticatedContext('developer').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const mgrDb = testEnv.authenticatedContext('service-manager').firestore();

  await assertFails(setDoc(doc(priestDb, 'settings/main'), {
    runtimeControls: { readOnlyMode: { enabled: true } }
  }, { merge: true }));
  await assertFails(setDoc(doc(mgrDb, 'settings/main'), {
    runtimeControls: { maintenanceMode: { enabled: true } }
  }, { merge: true }));

  await assertSucceeds(setDoc(doc(devDb, 'settings/main'), {
    settingsVersion: '1.4',
    runtimeControls: {
      readOnlyMode: { enabled: true, message: 'وضع القراءة فقط للاختبار' },
      maintenanceMode: { enabled: false }
    }
  }, { merge: true }));

  await assertSucceeds(getDoc(doc(priestDb, 'students/s1')));
  await assertFails(updateDoc(doc(priestDb, 'students/s1'), { phone1: '01099999999' }));
  await assertFails(setDoc(doc(priestDb, 'settings/main'), { totalLectures: 30 }, { merge: true }));

  await assertSucceeds(updateDoc(doc(devDb, 'students/s1'), { phone1: '01099999999' }));
  await assertSucceeds(setDoc(doc(devDb, 'settings/main'), {
    runtimeControls: { readOnlyMode: { enabled: false }, maintenanceMode: { enabled: false } }
  }, { merge: true }));

  await assertSucceeds(updateDoc(doc(priestDb, 'students/s1'), { phone1: '01088888888' }));
});

emuTest('a published rank is readable by its own student and writable by the publisher only', async () => {
  /* لقطة الترتيب تعيش في مجموعة فرعية تحت ملف الدارس، وقواعد Firestore لا تُورَّث لها:
     بلا كتلة صريحة كان القراءة والكتابة ممنوعتين على الجميع، ومنهم الدارس والأب الكاهن. */
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'students/s9'), { id: 's9', uid: 'student-nine', name: 'Student Nine' });
    await setDoc(doc(db, 'users/student-nine'), {
      uid: 'student-nine', active: true, accountStatus: 'active', role: 'student', profileId: 's9'
    });
    await setDoc(doc(db, 'students/s9/publishedRanks/2027-01'), { studentId: 's9', termId: '2027-01', batch: 2 });
    await setDoc(doc(db, 'rankPublications/2027-01'), { termId: '2027-01', approved: 4 });
  });

  const student = testEnv.authenticatedContext('student-nine').firestore();
  await assertSucceeds(getDoc(doc(student, 'students/s9/publishedRanks/2027-01')));
  await assertFails(getDoc(doc(student, 'students/s1/publishedRanks/2027-01')));
  await assertFails(getDoc(doc(student, 'rankPublications/2027-01')));
  await assertFails(setDoc(doc(student, 'students/s9/publishedRanks/2027-02'), { studentId: 's9', termId: '2027-02' }));

  const priest = testEnv.authenticatedContext('priest').firestore();
  await assertSucceeds(setDoc(doc(priest, 'students/s9/publishedRanks/2027-02'), { studentId: 's9', termId: '2027-02', batch: 1 }));
  await assertSucceeds(getDoc(doc(priest, 'rankPublications/2027-01')));
  await assertSucceeds(setDoc(doc(priest, 'rankPublications/2027-02'), { termId: '2027-02', approved: 1 }));

  /* خادم له صلاحية حضور ومقيّد بفصل واحد: لا ينشر ترتيبًا */
  const recorder = testEnv.authenticatedContext('attendance-recorder').firestore();
  await assertFails(setDoc(doc(recorder, 'students/s9/publishedRanks/2027-03'), { studentId: 's9', termId: '2027-03' }));
});

/* ═══════════════════════════════════════════════════════════════════════
   P1 #4 — نموذج الصلاحيات النهائي (إنشاء الحسابات، تغيير الأدوار، الاعتماد،
   الأرشفة، وحماية حساب المطوّر). اختبارات مستهدفة لكل بند من البنود الثلاثة عشر.
   ═══════════════════════════════════════════════════════════════════════ */

emuTest('P1#4-1: the developer creates the father priest account successfully', async () => {
  const devDb = testEnv.authenticatedContext('developer').firestore();
  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-dev-priest', role: 'priest', profileId: 'p1-dev-priest'
  }).commit());
});

emuTest('P1#4-2: the developer creates a service manager account successfully', async () => {
  const devDb = testEnv.authenticatedContext('developer').firestore();
  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-dev-manager', role: 'service_manager', profileId: 'p1-dev-manager'
  }).commit());
});

emuTest('P1#4-3: the developer and the father priest create accounts per the approved model', async () => {
  const devDb = testEnv.authenticatedContext('developer').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-dev-assistant', role: 'assistant_service_manager', profileId: 'p1-dev-assistant'
  }).commit());
  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-dev-servant', role: 'servant', profileId: 'p1-dev-servant'
  }).commit());
  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-dev-student', role: 'student', profileId: 'p1-dev-student'
  }).commit());

  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-pr-priest', role: 'priest', profileId: 'p1-pr-priest'
  }).commit());
  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-pr-manager', role: 'service_manager', profileId: 'p1-pr-manager'
  }).commit());
  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-pr-assistant', role: 'assistant_service_manager', profileId: 'p1-pr-assistant'
  }).commit());
  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-pr-servant', role: 'servant', profileId: 'p1-pr-servant'
  }).commit());
  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-pr-student', role: 'student', profileId: 'p1-pr-student'
  }).commit());
});

emuTest('P1#4-4: the service manager files an assistant request that the father priest alone approves', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  /* أمين الخدمة لا ينشئ حساب أمين مساعد مباشرةً (دور قيادي)، بل يرفع طلبًا */
  await assertFails(managedAccountBatch(managerDb, {
    uid: 'p1-mgr-forged-assistant', role: 'assistant_service_manager', profileId: 'p1-mgr-forged-assistant'
  }).commit());
  await assertSucceeds(setDoc(doc(managerDb, 'authorizationRequests/p1-req-assistant'), {
    requestedByUid: 'service-manager', targetUid: 'teacher',
    category: 'administrative', status: 'pending'
  }));
  /* الطلب لا يصبح معتمدًا بأمين الخدمة نفسه */
  await assertFails(updateDoc(doc(managerDb, 'authorizationRequests/p1-req-assistant'), { status: 'approved' }));
  /* الأب الكاهن وحده يعتمده */
  await assertSucceeds(updateDoc(doc(priestDb, 'authorizationRequests/p1-req-assistant'), { status: 'approved' }));
});

emuTest('P1#4-5: the assistant service manager creates a servant and a student', async () => {
  const assistantDb = testEnv.authenticatedContext('assistant-mgr').firestore();
  await assertSucceeds(managedAccountBatch(assistantDb, {
    uid: 'p1-asst-servant', role: 'servant', profileId: 'p1-asst-servant'
  }).commit());
  await assertSucceeds(managedAccountBatch(assistantDb, {
    uid: 'p1-asst-student', role: 'student', profileId: 'p1-asst-student'
  }).commit());
});

emuTest('P1#4-6: the servant and the student cannot create any account', async () => {
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();
  const studentDb = testEnv.authenticatedContext('student-own').firestore();
  await assertFails(managedAccountBatch(servantDb, {
    uid: 'p1-srv-made-student', role: 'student', profileId: 'p1-srv-made-student'
  }).commit());
  await assertFails(managedAccountBatch(servantDb, {
    uid: 'p1-srv-made-servant', role: 'servant', profileId: 'p1-srv-made-servant'
  }).commit());
  await assertFails(managedAccountBatch(studentDb, {
    uid: 'p1-stu-made-student', role: 'student', profileId: 'p1-stu-made-student'
  }).commit());
});

emuTest('P1#4-7: the developer and the father priest change the base role of an ordinary account', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const devDb = testEnv.authenticatedContext('developer').firestore();

  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-role-shift-p', role: 'servant', profileId: 'p1-role-shift-p'
  }).commit());
  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-role-shift-d', role: 'servant', profileId: 'p1-role-shift-d'
  }).commit());

  await assertSucceeds(updateDoc(doc(priestDb, 'users/p1-role-shift-p'), { role: 'student' }));
  await assertSucceeds(updateDoc(doc(devDb, 'users/p1-role-shift-d'), { role: 'student' }));
});

emuTest('P1#4-8: the service manager and the assistant cannot change base roles', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const assistantDb = testEnv.authenticatedContext('assistant-mgr').firestore();
  await assertFails(updateDoc(doc(managerDb, 'users/teacher'), { role: 'student' }));
  await assertFails(updateDoc(doc(assistantDb, 'users/teacher'), { role: 'student' }));
});

emuTest('P1#4-9: the developer and the father priest archive and restore other accounts', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const devDb = testEnv.authenticatedContext('developer').firestore();

  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-arch-p', role: 'servant', profileId: 'p1-arch-p'
  }).commit());
  await assertSucceeds(managedAccountBatch(devDb, {
    uid: 'p1-arch-d', role: 'servant', profileId: 'p1-arch-d'
  }).commit());

  /* الأب الكاهن: أرشفة ثم استعادة */
  await assertSucceeds(updateDoc(doc(priestDb, 'users/p1-arch-p'), { active: false, accountStatus: 'archived' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'servants/p1-arch-p'), { archived: true, active: false, accountStatus: 'archived' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'users/p1-arch-p'), { active: true, accountStatus: 'active' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'servants/p1-arch-p'), { archived: false, active: true, accountStatus: 'active' }));

  /* المطوّر: أرشفة ثم استعادة */
  await assertSucceeds(updateDoc(doc(devDb, 'users/p1-arch-d'), { active: false, accountStatus: 'archived' }));
  await assertSucceeds(updateDoc(doc(devDb, 'servants/p1-arch-d'), { archived: true, active: false, accountStatus: 'archived' }));
  await assertSucceeds(updateDoc(doc(devDb, 'users/p1-arch-d'), { active: true, accountStatus: 'active' }));
  await assertSucceeds(updateDoc(doc(devDb, 'servants/p1-arch-d'), { archived: false, active: true, accountStatus: 'active' }));
});

emuTest('P1#4-10: the remaining roles cannot archive or restore', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const assistantDb = testEnv.authenticatedContext('assistant-mgr').firestore();
  const servantDb = testEnv.authenticatedContext('servant-readonly').firestore();

  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-arch-guard', role: 'servant', profileId: 'p1-arch-guard'
  }).commit());

  await assertFails(updateDoc(doc(managerDb, 'users/p1-arch-guard'), { active: false, accountStatus: 'archived' }));
  await assertFails(updateDoc(doc(managerDb, 'servants/p1-arch-guard'), { archived: true }));
  await assertFails(updateDoc(doc(assistantDb, 'users/p1-arch-guard'), { active: false, accountStatus: 'archived' }));
  await assertFails(updateDoc(doc(assistantDb, 'servants/p1-arch-guard'), { archived: true }));
  await assertFails(updateDoc(doc(servantDb, 'users/p1-arch-guard'), { active: false, accountStatus: 'archived' }));
  await assertFails(updateDoc(doc(servantDb, 'servants/p1-arch-guard'), { archived: true }));
});

emuTest('P1#4-11: no role may delete, disable, archive or re-role the primary developer account', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const otherDevDb = testEnv.authenticatedContext('developer-lower').firestore();

  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'authorizations/developer'), {
      uid: 'developer', permissions: {}, version: 1
    });
  });

  /* لا تغيير دور ولا ترقية ولا تعطيل ولا أرشفة */
  await assertFails(updateDoc(doc(priestDb, 'users/developer'), { role: 'servant' }));
  await assertFails(updateDoc(doc(priestDb, 'users/developer'), { role: 'student' }));
  await assertFails(updateDoc(doc(priestDb, 'users/developer'), { active: false, accountStatus: 'archived' }));
  await assertFails(updateDoc(doc(priestDb, 'users/developer'), { accountStatus: 'suspended', active: false }));
  /* لا محو لصلاحياته الأساسية */
  await assertFails(updateDoc(doc(priestDb, 'users/developer'), { permissions: {} }));
  await assertFails(updateDoc(doc(priestDb, 'authorizations/developer'), { permissions: { students: { windows: [] } } }));
  /* لا حذف */
  await assertFails(deleteDoc(doc(priestDb, 'users/developer')));
  /* ولا مطوّر آخر يعبث بالأساسي */
  await assertFails(updateDoc(doc(otherDevDb, 'users/developer'), { role: 'servant' }));
});

emuTest('P1#4-12: no additional developer account may be created or promoted', async () => {
  const priestDb = testEnv.authenticatedContext('priest').firestore();
  const devDb = testEnv.authenticatedContext('developer').firestore();

  await assertFails(managedAccountBatch(priestDb, {
    uid: 'p1-forged-dev-p', role: 'dev', profileId: 'p1-forged-dev-p'
  }).commit());
  await assertFails(managedAccountBatch(devDb, {
    uid: 'p1-forged-dev-d', role: 'dev', profileId: 'p1-forged-dev-d'
  }).commit());
  await assertFails(managedAccountBatch(devDb, {
    uid: 'p1-forged-dev-d2', role: 'developer', profileId: 'p1-forged-dev-d2'
  }).commit());

  /* ترقية حساب عادي إلى مطوّر ممنوعة */
  await assertSucceeds(managedAccountBatch(priestDb, {
    uid: 'p1-promote-dev', role: 'servant', profileId: 'p1-promote-dev'
  }).commit());
  await assertFails(updateDoc(doc(priestDb, 'users/p1-promote-dev'), { role: 'dev' }));
  await assertFails(updateDoc(doc(priestDb, 'users/p1-promote-dev'), { role: 'developer' }));
});

emuTest('P1#4-13: the developer cannot approve the assistant creation request in place of the father priest', async () => {
  const managerDb = testEnv.authenticatedContext('service-manager').firestore();
  const devDb = testEnv.authenticatedContext('developer').firestore();
  const priestDb = testEnv.authenticatedContext('priest').firestore();

  await assertSucceeds(setDoc(doc(managerDb, 'authorizationRequests/p1-req-dev-approve'), {
    requestedByUid: 'service-manager', targetUid: 'teacher',
    category: 'administrative', status: 'pending'
  }));
  await assertFails(updateDoc(doc(devDb, 'authorizationRequests/p1-req-dev-approve'), { status: 'approved' }));
  await assertSucceeds(updateDoc(doc(priestDb, 'authorizationRequests/p1-req-dev-approve'), { status: 'approved' }));
});
