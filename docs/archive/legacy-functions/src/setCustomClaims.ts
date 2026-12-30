// functions/src/setCustomClaims.ts

import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions';
admin.initializeApp();
const db = admin.firestore();

/**
 * Callable function to assign a role and set a custom claim.
 * Only admin service accounts may invoke.
 */
export const setCustomClaims = functions.https.onCall(async (data: { uid: string; role: string }, context) => {
  if (!context.auth?.token?.admin) {
    throw new functions.https.HttpsError('permission-denied', 'Only admins can assign roles');
  }
  const { uid, role } = data;
  const validRoles = ['dev', 'admin', 'servant', 'student'];
  if (!validRoles.includes(role)) {
    throw new functions.https.HttpsError('invalid-argument', 'Invalid role');
  }
  // Set custom claim for backward compatibility (optional)
  await admin.auth().setCustomUserClaims(uid, { [role]: true });
  // Ensure the roles array is updated (trigger will also sync)
  await db.collection('users').doc(uid).set({ roles: admin.firestore.FieldValue.arrayUnion(role) }, { merge: true });
  return { result: `Role ${role} added to ${uid}` };
});

