import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';
const confirmProject = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
const actorUid = process.env.FIREBASE_ACTOR_UID?.trim();
const scope = (process.env.DELETE_SCOPE || 'batch').trim(); // 'batch' | 'all'
const targetBatch = (process.env.TARGET_BATCH || '').trim();
const targetYear = (process.env.TARGET_TRAINING_YEAR || '').trim();

if (confirmProject !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm target project.`);
}
if (!actorUid) throw new Error('Set FIREBASE_ACTOR_UID to an active developer UID.');
if (scope === 'batch' && !targetBatch && !targetYear) {
  throw new Error('Set TARGET_BATCH or TARGET_TRAINING_YEAR when DELETE_SCOPE=batch.');
}

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);

const actorDoc = await db.doc(`users/${actorUid}`).get();
const actorData = actorDoc.exists ? actorDoc.data() : null;
if (!actorData || actorData.active !== true || !['dev', 'developer'].includes(String(actorData.role || '').toLowerCase())) {
  throw new Error('Only an active developer account may execute scoped student deletion.');
}

const studentsSnap = await db.collection('students').get();
const targets = studentsSnap.docs.filter(d => {
  if (scope === 'all') return true;
  const s = d.data() || {};
  const bMatch = !targetBatch || String(s.originalBatchYear || s.batchYear || s.classGroup || '') === targetBatch;
  const yMatch = !targetYear || String(s.trainingYear || s.academicYear || s.stage || '') === targetYear;
  return bMatch && yMatch;
});

const targetIds = new Set(targets.map(d => d.id));
const backupDir = path.resolve('backup-data');
fs.mkdirSync(backupDir, { recursive: true });
const backupPath = path.join(backupDir, `pre_delete_students_${Date.now()}.json`);
fs.writeFileSync(backupPath, JSON.stringify({
  metadata: { projectId: PROJECT_ID, scope, targetBatch, targetYear, count: targets.length, createdAt: new Date().toISOString() },
  students: targets.map(d => ({ id: d.id, data: d.data() }))
}, null, 2));

const parsedCheck = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
if (!Array.isArray(parsedCheck.students) || parsedCheck.students.length !== targets.length) {
  throw new Error('Pre-deletion backup verification failed; aborting deletion.');
}

let deletedStudents = 0;
let deletedAuth = 0;
for (const docSnap of targets) {
  const s = docSnap.data() || {};
  await docSnap.ref.delete();
  await db.doc(`graduates/${docSnap.id}`).delete().catch(() => {});
  if (s.uid) {
    await db.doc(`users/${s.uid}`).delete().catch(() => {});
    await auth.deleteUser(s.uid).then(() => { deletedAuth++; }).catch(() => {});
  }
  deletedStudents++;
}

for (const colName of ['attendance', 'evaluations', 'exams', 'visitation_notes']) {
  const snap = await db.collection(colName).get();
  for (const d of snap.docs) {
    if (targetIds.has(String(d.data()?.studentId || ''))) {
      await d.ref.delete();
    }
  }
}

await db.collection('sensitiveAuditLogs').add({
  operationType: scope === 'all' ? 'delete_all_students' : 'delete_students_scope',
  actorUid,
  actorName: actorData.name || 'Smart-DEV',
  actorRole: actorData.role || 'developer',
  scope: scope === 'all' ? 'all' : `${targetBatch}/${targetYear}`,
  beforeCount: targets.length,
  afterCount: 0,
  backupFileName: path.basename(backupPath),
  result: `deletedStudents=${deletedStudents}, deletedAuth=${deletedAuth}`,
  timestamp: FieldValue.serverTimestamp()
});

console.log(`Deleted ${deletedStudents} students (${deletedAuth} auth accounts). Backup saved to ${backupPath}.`);
