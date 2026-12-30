import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';
const confirmProject = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
const actorUid = process.env.FIREBASE_ACTOR_UID?.trim();

if (confirmProject !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm target project.`);
}
if (!actorUid) throw new Error('Set FIREBASE_ACTOR_UID to an active developer UID.');

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);

const actorDoc = await db.doc(`users/${actorUid}`).get();
const actorData = actorDoc.exists ? actorDoc.data() : null;
if (!actorData || actorData.active !== true || !['dev', 'developer'].includes(String(actorData.role || '').toLowerCase())) {
  throw new Error('Only an active developer account may execute servant deletion.');
}

const servantsSnap = await db.collection('servants').get();
const backupDir = path.resolve('backup-data');
fs.mkdirSync(backupDir, { recursive: true });
const backupPath = path.join(backupDir, `pre_delete_servants_${Date.now()}.json`);
fs.writeFileSync(backupPath, JSON.stringify({
  metadata: { projectId: PROJECT_ID, count: servantsSnap.docs.length, createdAt: new Date().toISOString() },
  servants: servantsSnap.docs.map(d => ({ id: d.id, data: d.data() }))
}, null, 2));

const verified = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
if (!Array.isArray(verified.servants) || verified.servants.length !== servantsSnap.docs.length) {
  throw new Error('Pre-deletion backup verification failed; aborting.');
}

let deleted = 0;
for (const docSnap of servantsSnap.docs) {
  const s = docSnap.data() || {};
  await docSnap.ref.delete();
  if (s.uid && s.uid !== actorUid) {
    await db.doc(`users/${s.uid}`).delete().catch(() => {});
    await db.doc(`authorizations/${s.uid}`).delete().catch(() => {});
    await auth.deleteUser(s.uid).catch(() => {});
  }
  deleted++;
}

await db.collection('sensitiveAuditLogs').add({
  operationType: 'delete_servants',
  actorUid,
  actorName: actorData.name || 'Smart-DEV',
  actorRole: actorData.role || 'developer',
  scope: 'servants',
  beforeCount: servantsSnap.docs.length,
  afterCount: 0,
  backupFileName: path.basename(backupPath),
  result: `deleted=${deleted}`,
  timestamp: FieldValue.serverTimestamp()
});

console.log(`Deleted ${deleted} servants. Backup saved to ${backupPath}.`);
