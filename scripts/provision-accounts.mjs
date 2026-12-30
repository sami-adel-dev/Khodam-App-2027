import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';
if (process.env.FIREBASE_PROJECT_CONFIRM?.trim() !== PROJECT_ID) throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm the target project.`);

// Never add personal emails or UIDs here. Supply an array through the protected
// deployment environment: FIREBASE_ACCOUNTS_JSON='[{"profile":"developer","uid":"...","name":"..."}]'.
const ACCOUNTS = (() => {
  try {
    const rows = JSON.parse(process.env.FIREBASE_ACCOUNTS_JSON || '');
    if (!Array.isArray(rows) || !rows.length) throw new Error();
    return rows;
  } catch { throw new Error('FIREBASE_ACCOUNTS_JSON must be a non-empty JSON array.'); }
})();

const PROFILES = {
  admin: { role: 'admin', registry: 'admins', registryRole: 'admin', isDeveloper: false, permanentApproval: false },
  priest: { role: 'priest', registry: 'priest', registryRole: 'priest', isDeveloper: false, permanentApproval: true },
  service_manager: { role: 'service_manager', registry: 'admins', registryRole: 'service_manager', assignmentType: 'service_secretary', isDeveloper: false, permanentApproval: false },
  assistant_service_manager: { role: 'assistant_service_manager', registry: 'admins', registryRole: 'assistant_service_manager', assignmentType: 'assistant_secretary', isDeveloper: false, permanentApproval: false },
  dev: { role: 'dev', registry: 'DEV', registryRole: 'dev', isDeveloper: true, permanentApproval: false }
};

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);
const now = Timestamp.now();
const permanentUntil = Timestamp.fromDate(new Date('9999-12-31T23:59:59.999Z'));

async function resolve(account) {
  if (account.uid) return auth.getUser(account.uid);
  if (account.email) return auth.getUserByEmail(account.email);
  throw new Error('Each account needs uid or email.');
}

const plans = [];
for (const account of ACCOUNTS) {
  const profile = PROFILES[account.profile];
  if (!profile) throw new Error(`Unknown profile: ${account.profile}`);
  const authUser = await resolve(account);
  if (authUser.disabled) throw new Error(`Authentication account is disabled: ${authUser.uid}`);
  const uid = authUser.uid;
  const refs = [db.doc(`users/${uid}`), db.doc(`${profile.registry}/${uid}`), db.doc(`authorizations/${uid}`)];
  if (profile.permanentApproval) refs.push(db.doc(`finalApprovalDelegations/${uid}`));
  const existing = (await db.getAll(...refs)).filter(snapshot => snapshot.exists);
  if (existing.length) throw new Error(`Refusing to overwrite existing documents for ${uid}: ${existing.map(item => item.ref.path).join(', ')}`);
  plans.push({ account, profile, authUser, uid });
}

const adminPlans = plans.filter(plan => plan.profile.role === 'admin');
if (adminPlans.length > 1) throw new Error('Only one admin account may be provisioned at a time.');
if (adminPlans.length === 1) {
  const existingAdmins = await db.collection('admins').where('role', '==', 'admin').limit(1).get();
  if (!existingAdmins.empty) throw new Error('An admin account already exists; the singleton admin cannot be replaced by this script.');
}

for (const { account, profile, authUser, uid } of plans) {
  await db.runTransaction(async transaction => {
    transaction.create(db.doc(`users/${uid}`), {
      uid, name: account.name || authUser.displayName || authUser.email?.split('@')[0] || uid,
      email: authUser.email || '', phone: authUser.phoneNumber || '', profileId: uid, profileCollection: profile.registry,
      profileRefs: { [profile.registry]: uid }, accountStatus: 'active', active: true,
      role: profile.role, isDeveloper: profile.isDeveloper, createdAt: now, updatedAt: now
    });
    transaction.create(db.doc(`${profile.registry}/${uid}`), {
      uid, role: profile.registryRole, name: account.name || authUser.displayName || authUser.email?.split('@')[0] || uid,
      email: authUser.email || '', active: true, accountStatus: 'active', assignmentType: profile.assignmentType || (profile.role === 'priest' ? 'priest' : null),
      provisionedAt: now, provisionedBy: 'provision-accounts'
    });
    transaction.create(db.doc(`authorizations/${uid}`), { permissions: {}, version: 1, computedAt: now });
    if (profile.permanentApproval) transaction.create(db.doc(`finalApprovalDelegations/${uid}`), { uid, active: true, startDateTs: now, endDateTs: permanentUntil, scope: { subjects: [], classGroups: [] }, createdAt: now, updatedAt: now });
    transaction.create(db.collection('auditLogs').doc(), { action: 'account.provisioned', actorUid: 'provision-accounts', targetUid: uid, createdAt: now });
  });
  console.log(`Provisioned ${profile.registry}/${uid}`);
}
