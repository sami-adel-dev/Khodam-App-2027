import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';
admin.initializeApp();
const db = admin.firestore();

// List of role collections that should sync to the user's roles array
const roleCollections = ['dev', 'admins', 'servants', 'students'];

export const onRoleDocWrite = functions.firestore
  .document('{role}/{uid}')
  .onWrite(async (change, context) => {
    const { role, uid } = context.params;
    if (!roleCollections.includes(role)) return null; // ignore other collections
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const currentRoles: string[] = userSnap.data()?.roles || [];
    if (!change.after.exists) {
      // Document deleted – remove role from array
      const updated = currentRoles.filter(r => r !== role);
      return userRef.update({ roles: updated });
    } else {
      // Document created/updated – ensure role present
      if (!currentRoles.includes(role)) {
        const updated = [...currentRoles, role];
        return userRef.update({ roles: updated });
      }
    }
    return null;
  });

