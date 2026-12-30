import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';
const uid = process.env.FIREBASE_BOOTSTRAP_UID?.trim();
const confirmation = process.env.FIREBASE_BOOTSTRAP_CONFIRM?.trim();

if (!uid) {
  throw new Error('Set FIREBASE_BOOTSTRAP_UID to the existing Firebase Authentication UID.');
}
if (confirmation !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_BOOTSTRAP_CONFIRM=${PROJECT_ID} to confirm the target project.`);
}

const app = initializeApp({
  credential: applicationDefault(),
  projectId: PROJECT_ID
});
const auth = getAuth(app);
const db = getFirestore(app);

const authUser = await auth.getUser(uid);
if (authUser.disabled) throw new Error('The selected Authentication account is disabled.');
if (!authUser.email) throw new Error('The selected Authentication account must have an email address.');

const userRef = db.doc(`users/${uid}`);
const priestRef = db.doc(`priest/${uid}`);
const authorizationRef = db.doc(`authorizations/${uid}`);
const approvalRef = db.doc(`finalApprovalDelegations/${uid}`);
const now = Timestamp.now();
const permanentUntil = Timestamp.fromDate(new Date('9999-12-31T23:59:59.999Z'));

await db.runTransaction(async transaction => {
  const [user, priest, authorization, approval] = await Promise.all([
    transaction.get(userRef),
    transaction.get(priestRef),
    transaction.get(authorizationRef),
    transaction.get(approvalRef)
  ]);
  if (user.exists || priest.exists || authorization.exists || approval.exists) {
    throw new Error('Bootstrap stopped: one or more target documents already exist. Review them manually; this script never overwrites existing records.');
  }

  transaction.create(userRef, {
    uid,
    name: authUser.displayName || authUser.email.split('@')[0],
    email: authUser.email,
    phone: authUser.phoneNumber || '',
    profileId: uid,
    profileCollection: 'priest',
    accountStatus: 'active',
    active: true,
    role: 'priest',
    adminRole: ['priest'],
    permissions: {},
    createdAt: now,
    updatedAt: now
  });
  transaction.create(priestRef, {
    uid,
    role: 'priest',
    adminRole: ['priest'],
    name: authUser.displayName || authUser.email.split('@')[0],
    email: authUser.email,
    phone: authUser.phoneNumber || '',
    active: true,
    accountStatus: 'active',
    provisionedAt: now,
    provisionedBy: 'bootstrap-script'
  });
  transaction.create(authorizationRef, {
    permissions: {},
    version: 1,
    computedAt: now
  });
  transaction.create(approvalRef, {
    uid,
    active: true,
    startDateTs: now,
    endDateTs: permanentUntil,
    scope: { subjects: [], classGroups: [] },
    createdAt: now,
    updatedAt: now
  });
});

await auth.revokeRefreshTokens(uid);
console.log(`Bootstrapped father-priest access for ${authUser.email} (${uid}) in ${PROJECT_ID}.`);
console.log('The user must sign in again so Firebase issues a fresh ID token.');
