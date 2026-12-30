import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { randomInt } from 'node:crypto';

initializeApp();
const auth = getAuth();
const db = getFirestore();

// Assistant secretary is an assignment type of service_manager, not a base role.
const ACCOUNT_TYPES = new Set(['student', 'graduate', 'servant', 'leadership']);
const LEADERSHIP_ROLES = new Set(['priest', 'service_manager']);
const SERVICE_ASSIGNMENT_TYPES = new Set(['service_secretary', 'assistant_secretary']);
const SCHEMA_COLLECTIONS = [
  'users', 'DEV', 'admins', 'servants', 'students',
  'roleDefinitions', 'authorizationAssignments', 'authorizations',
  'finalApprovalDelegations', 'authorizationAudit',
  'academicYears', 'terms', 'termSettings', 'termPolicies', 'termSnapshots',
  'cohorts', 'books', 'subjects', 'classGroups', 'studentEnrollments',
  'curriculumAssignments', 'attendanceSessions', 'attendanceRecords',
  'attendanceEvents', 'absenceExcuses', 'visitationNotes', 'evaluations',
  'evaluationComponents', 'exams', 'examSessions', 'examResults',
  'gradeApprovals', 'gradeAppeals', 'spiritualNotebooks', 'auditLogs',
  'activeSessions', 'settings', 'systemMeta', 'systemCounters'
];

function requiredString(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new HttpsError('invalid-argument', `Missing ${field}.`);
  return value.trim();
}

function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, clean(item)])
  );
  return value;
}

function generateAccountCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

async function actorAccess(uid) {
  const [user, dev, admin, authorization] = await Promise.all([
    db.doc(`users/${uid}`).get(), db.doc(`DEV/${uid}`).get(), db.doc(`admins/${uid}`).get(),
    db.doc(`authorizations/${uid}`).get()
  ]);
  if (!user.exists || user.data().active !== true || user.data().accountStatus !== 'active') {
    throw new HttpsError('permission-denied', 'Inactive account.');
  }
  const isDeveloper = dev.exists && ['dev', 'developer'].includes(dev.data().role);
  const adminRole = admin.exists ? admin.data().role : '';
  const assignmentType = admin.exists ? admin.data().assignmentType : '';
  const now = Timestamp.now();
  const accountWindows = authorization.exists
    ? authorization.data()?.permissions?.accountManagement?.windows || []
    : [];
  const accountActions = new Set(accountWindows
    .filter(window => window?.validFrom?.toMillis?.() <= now.toMillis()
      && window?.validUntil?.toMillis?.() >= now.toMillis())
    .flatMap(window => Object.entries(window.actions || {})
      .filter(([, allowed]) => allowed === true)
      .map(([action]) => action)));
  return {
    isDeveloper,
    isPlatformAdmin: adminRole === 'admin',
    isFatherPriest: adminRole === 'priest',
    isServiceManager: adminRole === 'service_manager' && assignmentType === 'service_secretary',
    isAssistant: adminRole === 'service_manager' && assignmentType === 'assistant_secretary',
    isServant: adminRole === '' && user.data().role === 'servant',
    accountActions
  };
}

function mayCreate(access, accountType) {
  // حساب DEV والأب الكاهن الأول ينشآن يدوياً في مرحلة التأسيس، لا من واجهة التطبيق.
  if (access.isDeveloper || access.isFatherPriest) return true;
  if (access.isPlatformAdmin) return ['student', 'graduate', 'servant'].includes(accountType);
  if (access.isServiceManager) {
    return ['student', 'graduate', 'servant'].includes(accountType);
  }
  if (access.isAssistant) {
    return ['student', 'graduate'].includes(accountType)
      || (accountType === 'servant' && access.accountActions.has('createServant'));
  }
  if (access.isServant) return ['student', 'graduate'].includes(accountType) && access.accountActions.has('createStudent');
  return false;
}

async function writeAudit(batch, actorUid, action, targetUid, metadata = {}) {
  const ref = db.collection('auditLogs').doc();
  batch.create(ref, clean({ action, actorUid, targetUid, metadata, createdAt: FieldValue.serverTimestamp() }));
}

// Firestore has no empty collections. This immutable registry is the first-run
// record of every collection in the approved schema; collections appear once
// their first real document is written.
export const initializeSystem = onCall({ region: 'us-central1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in is required.');
  const access = await actorAccess(request.auth.uid);
  if (!access.isDeveloper) throw new HttpsError('permission-denied', 'Developer access is required.');
  const schemaRef = db.doc('systemMeta/schema');
  const current = await schemaRef.get();
  if (current.exists) throw new HttpsError('already-exists', 'System is already initialized.');
  const schemaVersion = typeof request.data?.schemaVersion === 'string' ? request.data.schemaVersion : '2.0.0';
  const batch = db.batch();
  batch.create(schemaRef, { schemaVersion, status: 'initialized', collections: SCHEMA_COLLECTIONS, initializedByUid: request.auth.uid, initializedAt: FieldValue.serverTimestamp() });
  await writeAudit(batch, request.auth.uid, 'system.initialized', request.auth.uid, { schemaVersion, collections: SCHEMA_COLLECTIONS });
  await batch.commit();
  return { schemaVersion, collections: SCHEMA_COLLECTIONS };
});

export const createManagedAccount = onCall({ region: 'us-central1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in is required.');
  const input = clean(request.data || {});
  const accountType = requiredString(input.accountType, 'accountType');
  if (!ACCOUNT_TYPES.has(accountType)) throw new HttpsError('invalid-argument', 'Unsupported account type.');
  const name = requiredString(input.name, 'name');
  const email = requiredString(input.email, 'email').toLowerCase();
  const profileId = requiredString(input.profileId, 'profileId');
  const leadershipRole = input.leadershipRole || input.adminRole || '';
  const assignmentType = input.assignmentType || input.leadershipRecord?.assignmentType || '';
  if (accountType === 'leadership' && !LEADERSHIP_ROLES.has(leadershipRole)) throw new HttpsError('invalid-argument', 'Unsupported leadership role.');
  if (accountType !== 'leadership' && (leadershipRole || assignmentType)) throw new HttpsError('invalid-argument', 'Leadership data is not valid for this account.');
  if (leadershipRole === 'service_manager' && !SERVICE_ASSIGNMENT_TYPES.has(assignmentType)) throw new HttpsError('invalid-argument', 'A valid service assignment type is required.');
  if (leadershipRole === 'priest' && assignmentType) throw new HttpsError('invalid-argument', 'Priest accounts do not use a service assignment type.');

  const access = await actorAccess(request.auth.uid);
  if (!mayCreate(access, accountType)) throw new HttpsError('permission-denied', 'You cannot create this account type.');

  let createdAuthUser = null;
  try {
    const initialPassword = ['student', 'graduate', 'servant'].includes(accountType)
      ? generateAccountCode()
      : null;
    createdAuthUser = await auth.createUser({
      email,
      displayName: name,
      disabled: false,
      ...(initialPassword ? { password: initialPassword } : {})
    });
    const uid = createdAuthUser.uid;
    const userRef = db.doc(`users/${uid}`);
    const profileCollection = ['student', 'graduate'].includes(accountType) ? 'students' : 'servants';
    const profileRef = db.doc(`${profileCollection}/${profileId}`);
    const adminRef = db.doc(`admins/${uid}`);
    const [existingProfile, existingUser, existingAdmin] = await db.getAll(profileRef, userRef, adminRef);
    if (existingProfile.exists || existingUser.exists || existingAdmin.exists) {
      throw new HttpsError('already-exists', 'Account or profile already exists.');
    }

    const now = Timestamp.now();
    const status = input.accountStatus === 'pending' ? 'pending' : 'active';
    const batch = db.batch();
    const userRole = accountType === 'leadership' ? leadershipRole : accountType;
    batch.create(userRef, clean({
      uid, name, email, active: status === 'active', accountStatus: status,
      role: userRole, profileId, profileRefs: { [accountType]: profileId },
      createdAt: now, updatedAt: now
    }));
    batch.create(profileRef, clean({ ...input.profile, id: profileId, uid, name, email, accountStatus: status,
      active: status === 'active', createdAt: now, updatedAt: now }));
    if (accountType === 'leadership') {
      batch.create(adminRef, clean({
        uid, name, email, role: leadershipRole, servantProfileId: profileId,
        active: status === 'active', accountStatus: status,
        assignmentType: leadershipRole === 'service_manager' ? assignmentType : null,
        assignmentStartAt: input.assignmentStartAt || input.leadershipRecord?.assignmentStartAt || now,
        assignmentEndAt: input.assignmentEndAt || input.leadershipRecord?.assignmentEndAt || null,
        delegatedPermissions: input.delegatedPermissions || input.leadershipRecord?.delegatedPermissions || [],
        createdAt: now, updatedAt: now
      }));
    }
    batch.create(db.doc(`authorizations/${uid}`), { permissions: {}, version: 1, computedAt: now });
    await writeAudit(batch, request.auth.uid, 'account.created', uid, { accountType, profileId, leadershipRole: leadershipRole || null, assignmentType: assignmentType || null });
    await batch.commit();
    // كلمة المرور لا تسجل في Firestore أو السجلات. يعاد الرمز مرة واحدة فقط
    // لمنشئ الحساب، أما الإدارة فتستخدم رابطاً بريدياً آمناً لتعيين كلمة المرور.
    const activationLink = accountType === 'leadership' ? await auth.generatePasswordResetLink(email) : null;
    return clean({ uid, profileId, accountType, activationLink, initialPassword });
  } catch (error) {
    if (createdAuthUser) await auth.deleteUser(createdAuthUser.uid).catch(() => {});
    if (error instanceof HttpsError) throw error;
    if (error.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Email is already in use.');
    console.error('createManagedAccount failed', error);
    throw new HttpsError('internal', 'Unable to create the account.');
  }
});

export const assignAuthorization = onCall({ region: 'us-central1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in is required.');
  const input = clean(request.data || {});
  const uid = requiredString(input.uid, 'uid');
  const dutyKey = requiredString(input.dutyKey, 'dutyKey');
  const startsAt = Timestamp.fromDate(new Date(requiredString(input.startDate, 'startDate')));
  const endsAt = Timestamp.fromDate(new Date(requiredString(input.endDate, 'endDate')));
  if (endsAt.toMillis() < startsAt.toMillis()) throw new HttpsError('invalid-argument', 'End date must follow start date.');
  const access = await actorAccess(request.auth.uid);
  if (!access.isFatherPriest && !(access.isServiceManager && !['priest', 'service_manager', 'assistant_service_manager'].includes(dutyKey))) {
    throw new HttpsError('permission-denied', 'You cannot assign this duty.');
  }
  const currentAssignments = await db.collection('authorizationAssignments').where('uid', '==', uid).get();
  const liveAssignments = currentAssignments.docs.map(doc => ({ id: doc.id, ...doc.data() }))
    .filter(item => item.active !== false && ['active', 'scheduled'].includes(item.status));
  if (liveAssignments.length >= 4) throw new HttpsError('failed-precondition', 'Maximum active assignments reached.');
  const candidateScope = input.scope || { subjects: [], classGroups: [] };
  const candidateGrants = input.grants || {};
  for (const item of liveAssignments) {
    const sameDuty = item.dutyKey === dutyKey;
    const overlapsInTime = item.startDateTs.toMillis() <= endsAt.toMillis() && startsAt.toMillis() <= item.endDateTs.toMillis();
    const sameScope = JSON.stringify(item.scope || {}) === JSON.stringify(candidateScope);
    if (sameDuty && overlapsInTime && sameScope) throw new HttpsError('already-exists', 'A matching active assignment already exists.');
  }
  const assignment = db.collection('authorizationAssignments').doc();
  const batch = db.batch();
  batch.create(assignment, clean({ uid, dutyKey, grants: candidateGrants, scope: candidateScope,
    startDateTs: startsAt, endDateTs: endsAt, status: startsAt.toMillis() > Date.now() ? 'scheduled' : 'active', active: true,
    createdByUid: request.auth.uid, createdAt: FieldValue.serverTimestamp() }));
  const nextAssignments = [...liveAssignments, { grants: candidateGrants, scope: candidateScope, startDateTs: startsAt, endDateTs: endsAt, status: 'active', active: true }];
  const permissions = {};
  for (const item of nextAssignments) {
    for (const [resource, actions] of Object.entries(item.grants || {})) {
      const window = { validFrom: item.startDateTs, validUntil: item.endDateTs, actions, subjects: item.scope?.subjects || [], classGroups: item.scope?.classGroups || [] };
      const current = permissions[resource]?.windows?.[0];
      if (current && (current.validFrom.toMillis() !== window.validFrom.toMillis() || current.validUntil.toMillis() !== window.validUntil.toMillis() || JSON.stringify(current.subjects) !== JSON.stringify(window.subjects) || JSON.stringify(current.classGroups) !== JSON.stringify(window.classGroups))) {
        throw new HttpsError('failed-precondition', `Only one active permission window is supported for ${resource}.`);
      }
      permissions[resource] = { windows: [{ ...(current || window), actions: { ...(current?.actions || {}), ...actions } }] };
    }
  }
  batch.set(db.doc(`authorizations/${uid}`), { permissions, version: 1, computedAt: FieldValue.serverTimestamp() }, { merge: true });
  await writeAudit(batch, request.auth.uid, 'authorization.assigned', uid, { assignmentId: assignment.id, dutyKey });
  await batch.commit();
  return { assignmentId: assignment.id };
});
