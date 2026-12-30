import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { randomInt } from 'node:crypto';

import { PROJECT_ID } from './project-id.mjs';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateDefaultCode(prefix) {
  const letter = () => LETTERS[randomInt(LETTERS.length)];
  const digits = () => String(randomInt(10, 100));
  return `${prefix}${letter()}${digits()}${letter()}${letter()}${digits()}`;
}
const CONFIRMED_PROJECT = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
const ACTOR_UID = process.env.FIREBASE_ACTOR_UID?.trim();
const TARGET_UID = process.env.FIREBASE_TARGET_UID?.trim();

function requireValue(value, name) {
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

if (CONFIRMED_PROJECT !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm the target project.`);
}
requireValue(ACTOR_UID, 'FIREBASE_ACTOR_UID');
requireValue(TARGET_UID, 'FIREBASE_TARGET_UID');
if (ACTOR_UID === TARGET_UID) throw new Error('Use the self-service password change for your own account.');

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);
const [actorUserSnap, actorPriestSnap, actorAdminSnap, actorDevSnap] = await db.getAll(
  db.doc(`users/${ACTOR_UID}`),
  db.doc(`priest/${ACTOR_UID}`),
  db.doc(`admins/${ACTOR_UID}`),
  db.doc(`DEV/${ACTOR_UID}`)
);

if (!actorUserSnap.exists || actorUserSnap.data().active !== true
  || actorUserSnap.data().accountStatus !== 'active') {
  throw new Error('The administrator must have an active users/{uid} record.');
}

const actorUser = actorUserSnap.data();
const actorPriest = actorPriestSnap.exists ? actorPriestSnap.data() : {};
const actorAdmin = actorAdminSnap.exists ? actorAdminSnap.data() : {};
const actorDev = actorDevSnap.exists ? actorDevSnap.data() : {};
const isPriest = actorUser.role === 'priest' && (
  (actorPriestSnap.exists && actorPriest.active !== false && actorPriest.accountStatus !== 'archived')
  || actorAdmin.role === 'priest'
);
const isPlatformAdmin = actorUser.role === 'admin' && actorAdmin.role === 'admin';
const isDeveloper = ['dev', 'developer'].includes(actorUser.role)
  && ['dev', 'developer'].includes(actorDev.role);
if (!(isPriest || isPlatformAdmin || isDeveloper)) {
  throw new Error('Only an active administrator, father priest, or developer may reset passwords.');
}

const targetUserSnap = await db.doc(`users/${TARGET_UID}`).get();
if (!targetUserSnap.exists) throw new Error('The target users/{uid} record was not found.');
const targetUser = targetUserSnap.data();
if (targetUser.active !== true || targetUser.accountStatus === 'archived') {
  throw new Error('Archived or inactive accounts cannot be reset.');
}

const targetRole = targetUser.role;
if (targetRole === 'priest' && !isPriest && !isDeveloper) {
  throw new Error('Only the father priest or developer may reset a priest account.');
}

let profileRef;
if (targetRole === 'graduate' && targetUser.profileCollection === 'graduates') {
  profileRef = db.doc(`graduates/${targetUser.profileId}`);
} else if (['student', 'graduate'].includes(targetRole)) {
  profileRef = db.doc(`students/${targetUser.profileId}`);
} else if (targetRole === 'servant') {
  profileRef = db.doc(`servants/${targetUser.profileId}`);
} else if (['service_manager', 'assistant_service_manager', 'admin'].includes(targetRole)) {
  profileRef = targetUser.profileCollection === 'servants' && targetUser.profileId !== TARGET_UID
    ? db.doc(`servants/${targetUser.profileId}`)
    : db.doc(`admins/${TARGET_UID}`);
} else if (targetRole === 'priest') {
  profileRef = targetUser.profileCollection === 'admins'
    ? db.doc(`admins/${TARGET_UID}`)
    : (targetUser.profileCollection === 'servants' && targetUser.profileId !== TARGET_UID
      ? db.doc(`servants/${targetUser.profileId}`)
      : db.doc(`priest/${TARGET_UID}`));
} else {
  throw new Error(`Unsupported account role: ${targetRole}.`);
}
const profileIsAdminRecord = ['admin', 'priest', 'service_manager', 'assistant_service_manager'].includes(targetRole)
  && (profileRef.path === `admins/${TARGET_UID}` || profileRef.path === `priest/${TARGET_UID}`);

const [profileSnap, authUser] = await Promise.all([
  profileRef.get(),
  auth.getUser(TARGET_UID)
]);
if (!profileSnap.exists || profileSnap.data().uid !== TARGET_UID) {
  throw new Error('The target profile does not match the Firebase Auth UID.');
}
if ((targetUser.email || '').toLowerCase() !== (authUser.email || '').toLowerCase()) {
  throw new Error('The target email in Firebase Auth and Firestore does not match.');
}

const profile = profileSnap.data();
const studentAccount = ['student', 'graduate'].includes(targetRole);
const defaultCode = String(profile.code || (studentAccount ? profile.id : '') || targetUser.code || '')
  .trim().toUpperCase() || generateDefaultCode(studentAccount ? 'S' : 'A');
if (!/^[SA][A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$/.test(defaultCode)) {
  throw new Error('The target account has no valid default code. No password was changed.');
}

if (!profile.code && !studentAccount || (studentAccount && profile.code !== defaultCode)) {
  await profileRef.update({ code: defaultCode, updatedAt: FieldValue.serverTimestamp() });
  if (profileIsAdminRecord) {
    await db.doc(`users/${TARGET_UID}`).update({ code: defaultCode, updatedAt: FieldValue.serverTimestamp() });
  }
}
await auth.updateUser(TARGET_UID, { password: defaultCode });
try {
  await db.collection('auditLogs').add({
    action: 'account.password.reset_to_default_code',
    actorUid: ACTOR_UID,
    targetUid: TARGET_UID,
    metadata: { targetRole },
    createdAt: FieldValue.serverTimestamp()
  });
} catch (error) {
  console.warn('Password reset succeeded, but the audit record could not be saved:', error.message);
}

console.log(JSON.stringify({
  action: 'account.password.reset_to_default_code',
  projectId: PROJECT_ID,
  targetUid: TARGET_UID,
  targetRole,
  updated: true
}, null, 2));
