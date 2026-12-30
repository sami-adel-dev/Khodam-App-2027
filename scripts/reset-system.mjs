import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';
const confirmProject = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
const devUid = process.env.FIREBASE_DEV_UID?.trim();
const resetConfirm = process.env.RESET_CONFIRM?.trim();

if (confirmProject !== PROJECT_ID) throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID}.`);
if (!devUid) throw new Error('Set FIREBASE_DEV_UID to the primary developer UID.');
if (resetConfirm !== `RESET-${PROJECT_ID}`) throw new Error(`Set RESET_CONFIRM=RESET-${PROJECT_ID}.`);

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);

// 1. Verify primary Developer account in Auth + Firestore
const devAuth = await auth.getUser(devUid);
if (devAuth.disabled) throw new Error('Primary developer Auth account is disabled.');
const devUserSnap = await db.doc(`users/${devUid}`).get();
const devUser = devUserSnap.exists ? devUserSnap.data() : null;
if (!devUser || !['dev', 'developer'].includes(String(devUser.role || '').toLowerCase())) {
  throw new Error('Target FIREBASE_DEV_UID is not a valid developer account.');
}
const devProfileLower = await db.doc(`dev/${devUid}`).get();
const devProfileUpper = await db.doc(`DEV/${devUid}`).get();
if (!devProfileLower.exists && !devProfileUpper.exists) {
  throw new Error('Developer protection record (dev/{uid} or DEV/{uid}) is missing.');
}

// 2. Full Pre-Reset Backup & Verification
const COLLECTIONS_TO_WIPE = [
  'students', 'graduates', 'servants', 'priest', 'admins',
  'attendance', 'servants_attendance', 'evaluations', 'exams', 'visitation_notes',
  'authorizations', 'authorizationAssignments', 'authorizationRequests',
  'backupDelegations', 'finalApprovalDelegations',
  'books', 'subjects', 'academicYears', 'batches', 'terms', 'lectures', 'weeks',
  'activeSessions', 'spiritualDailyRecords', 'spiritualMonthlyNotes', 'settings'
];

const backupPayload = {
  metadata: { projectId: PROJECT_ID, type: 'pre_reset_full', devUid, createdAt: new Date().toISOString() },
  collections: {}
};
const deletedCounts = {};

for (const col of [...COLLECTIONS_TO_WIPE, 'users']) {
  const snap = await db.collection(col).get();
  backupPayload.collections[col] = snap.docs.map(d => ({ id: d.id, data: d.data() }));
}

const backupDir = path.resolve('backup-data');
fs.mkdirSync(backupDir, { recursive: true });
const backupPath = path.join(backupDir, `pre_system_reset_${Date.now()}.json`);
fs.writeFileSync(backupPath, JSON.stringify(backupPayload, null, 2));

const verified = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
if (!verified.collections || Object.keys(verified.collections).length < COLLECTIONS_TO_WIPE.length) {
  throw new Error('Pre-reset backup verification failed; aborting reset.');
}

// 3. Wipe operational collections (preserving Developer Auth + dev/{uid} + users/{devUid})
for (const col of COLLECTIONS_TO_WIPE) {
  const snap = await db.collection(col).get();
  let count = 0;
  for (const d of snap.docs) {
    await d.ref.delete();
    count++;
  }
  deletedCounts[col] = count;
}

const usersSnap = await db.collection('users').get();
let usersDeleted = 0;
for (const d of usersSnap.docs) {
  if (d.id === devUid) continue; // PROTECT DEVELOPER
  await d.ref.delete();
  await auth.deleteUser(d.id).catch(() => {});
  usersDeleted++;
}
deletedCounts.users = usersDeleted;

// 4. Re-initialize default settings
await db.doc('settings/main').set({
  centerName: 'نظام خدمة إعداد الخدام - كنيسة السيدة العذراء ومار يوحنا الحبيب - فيصل',
  academicYear: '2026 / 2027',
  currentTerm: 'الترم الأول',
  totalWeeks: 15,
  currentWeek: 1,
  totalEvaluations: 10,
  resetAt: FieldValue.serverTimestamp(),
  resetBy: devUid
});

// 5. Verify Developer account remains intact & active
const verifyAuth = await auth.getUser(devUid);
const verifyUser = await db.doc(`users/${devUid}`).get();
const developerPreserved = !verifyAuth.disabled && verifyUser.exists && verifyUser.data()?.active === true;
if (!developerPreserved) {
  throw new Error('CRITICAL: Developer account verification failed after reset!');
}

// 6. Write immutable audit record in sensitiveAuditLogs (outside wiped data)
await db.collection('sensitiveAuditLogs').add({
  operationType: 'full_system_reset',
  actorUid: devUid,
  actorName: devUser.name || 'Smart-DEV',
  actorRole: devUser.role || 'developer',
  projectId: PROJECT_ID,
  deletedCounts,
  backupFileName: path.basename(backupPath),
  developerPreserved: true,
  result: 'success',
  timestamp: FieldValue.serverTimestamp()
});

console.log(`System reset complete. Developer (${devUid}) preserved. Backup: ${backupPath}`);
