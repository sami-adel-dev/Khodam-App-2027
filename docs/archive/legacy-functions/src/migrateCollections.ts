/**
 * One‑time HTTPS callable that copies documents from legacy capitalised collections
 * to their lower‑case equivalents and deletes the originals.
 * Protected by IAM – only members with the "admin" custom claim may invoke.
 */
import * as admin from 'firebase-admin';
admin.initializeApp();
const db = admin.firestore();

const map: {[key:string]: string} = {
  DEV: 'dev',
  admins: 'admins', // already lower‑case
  servants: 'servants',
  students: 'students',
  authorizationAssignments: 'authorizationAssignments',
  finalApprovalDelegations: 'finalApprovalDelegations',
  principals: 'principals',
  terms: 'terms',
  attendance: 'attendance',
  coursework: 'coursework',
  evaluations: 'evaluations',
  spiritualNotebooks: 'spiritualNotebooks',
  auditLogs: 'auditLogs',
  settings: 'settings',
  systemMeta: 'systemMeta'
};

export const migrateCollections = async (req: any, res: any) => {
  // Verify admin custom claim
  if (!req.user?.customClaims?.admin) {
    res.status(403).send('Forbidden');
    return;
  }
  const batch = db.batch();
  for (const [oldName, newName] of Object.entries(map)) {
    const oldCol = db.collection(oldName);
    const snap = await oldCol.get();
    for (const doc of snap.docs) {
      const data = doc.data();
      const newDocRef = db.collection(newName).doc(doc.id);
      batch.set(newDocRef, data);
      batch.delete(doc.ref);
    }
  }
  await batch.commit();
  res.send('Migration completed');
};

