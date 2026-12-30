import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { randomInt } from 'node:crypto';

import { PROJECT_ID } from './project-id.mjs';
const ACCOUNT_TYPES = new Set(['student', 'graduate', 'servant', 'leadership']);
const LEADERSHIP_ROLES = new Set(['priest', 'service_manager']);
const ASSIGNMENT_TYPES = new Set(['service_secretary', 'assistant_secretary']);
const CLASS_SCOPED_ROLES = new Set([
  'service_supervisor', 'class_supervisor', 'attendance_supervisor',
  'spiritual_supervisor', 'main_control', 'admin_control', 'monitor'
]);
const SUBJECT_SCOPED_ROLES = new Set(['curriculum_supervisor', 'subject_teacher']);
const ROLE_GRANTS = {
  service_supervisor: { students: ['view'], attendance: ['view'], grades: ['view'], spiritualNotes: ['view'] },
  class_supervisor: { students: ['view'], attendance: ['view', 'create', 'edit'], grades: ['view'] },
  attendance_supervisor: { students: ['view'], attendance: ['view', 'create', 'edit'], spiritualNotes: ['view'] },
  spiritual_supervisor: { students: ['view'], spiritualNotes: ['view', 'create', 'edit', 'approve'] },
  curriculum_supervisor: { curriculum: ['view', 'edit'], reports: ['view', 'export'] },
  main_control: { students: ['view'], attendance: ['view'], grades: ['view', 'create', 'edit'], reports: ['view', 'export'] },
  subject_teacher: { grades: ['view', 'create', 'edit'] },
  admin_control: { attendance: ['view'], grades: ['view'] },
  monitor: { students: ['view'], attendance: ['view'], grades: ['view'] }
};

if (process.env.FIREBASE_PROJECT_CONFIRM?.trim() !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm the target Firebase project.`);
}

let input;
try {
  input = JSON.parse(process.env.FIREBASE_MANAGED_ACCOUNT_JSON || '');
} catch {
  throw new Error('FIREBASE_MANAGED_ACCOUNT_JSON must be one JSON object.');
}

function requiredString(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing ${field}.`);
  return value.trim();
}

function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, clean(item)]));
  }
  return value;
}

function generateInitialCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

const actorUid = requiredString(process.env.FIREBASE_ACTOR_UID, 'FIREBASE_ACTOR_UID');
const action = input.action || 'createAccount';
if (!['createAccount', 'updateAccount', 'assignRole', 'revokeRole', 'archiveAccount'].includes(action)) throw new Error('Unsupported action.');

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);

const [actorUser, actorPriest, actorAdmin, actorDev] = await db.getAll(
  db.doc(`users/${actorUid}`), db.doc(`priest/${actorUid}`), db.doc(`admins/${actorUid}`), db.doc(`DEV/${actorUid}`)
);
if (!actorUser.exists || actorUser.data().active !== true || actorUser.data().accountStatus !== 'active') {
  throw new Error('The actor must have an active users/{uid} document.');
}

const now = Timestamp.now();
const actorRole = actorAdmin.exists ? actorAdmin.data().role : (actorPriest.exists ? 'priest' : '');
const actorAssignment = actorAdmin.exists ? actorAdmin.data().assignmentType : '';
const actorIsDev = actorDev.exists && ['dev', 'developer'].includes(actorDev.data().role)
  && ['dev', 'developer'].includes(actorUser.data().role);
const isPriest = actorUser.data().role === 'priest' && (
  (actorPriest.exists && actorPriest.data().active !== false && actorPriest.data().accountStatus !== 'archived')
  || (actorAdmin.exists && actorAdmin.data().role === 'priest')
);
const isServiceManager = actorRole === 'service_manager' && actorUser.data().role === 'service_manager'
  && ASSIGNMENT_TYPES.has(actorAssignment) && actorAdmin.data().active === true
  && actorAdmin.data().accountStatus === 'active';
const isPlatformAdmin = actorRole === 'admin' && actorUser.data().role === 'admin';
if (action === 'createAccount') {
  const accountType = requiredString(input.accountType, 'accountType');
  const name = requiredString(input.name, 'name');
  const email = requiredString(input.email, 'email').toLowerCase();
  const profileId = requiredString(input.profileId, 'profileId');
  if (!ACCOUNT_TYPES.has(accountType)) throw new Error('Unsupported accountType.');
  const leadershipRole = input.leadershipRole || '';
  const assignmentType = input.assignmentType || '';
  if (accountType === 'leadership' && !LEADERSHIP_ROLES.has(leadershipRole)) throw new Error('A valid leadershipRole is required.');
  if (accountType !== 'leadership' && (leadershipRole || assignmentType)) throw new Error('Leadership data is not valid for this account type.');
  if (leadershipRole === 'service_manager' && !ASSIGNMENT_TYPES.has(assignmentType)) throw new Error('A valid assignmentType is required.');
  if (leadershipRole === 'priest' && assignmentType) throw new Error('Priest accounts do not use an assignmentType.');
  const permittedType = accountType !== 'leadership';
  if (!(actorIsDev || isPriest
      || (actorRole === 'admin' && actorUser.data().role === 'admin' && permittedType)
      || (isServiceManager && permittedType))) {
    throw new Error('The selected actor is not authorized to create this account type.');
  }

  const profileCollection = ['student', 'graduate'].includes(accountType) ? 'students' : 'servants';
  if (input.profileCollection && input.profileCollection !== profileCollection) throw new Error('Invalid profile collection.');
  const status = ['pending', 'suspended'].includes(input.accountStatus) ? input.accountStatus : 'active';
  const initialPassword = ['student', 'graduate', 'servant'].includes(accountType) ? generateInitialCode() : null;
  let createdAuthUser;
  try {
    createdAuthUser = await auth.createUser({
      email,
      displayName: name,
      disabled: status !== 'active',
      ...(initialPassword ? { password: initialPassword } : {})
    });
    const uid = createdAuthUser.uid;
    const userRef = db.doc(`users/${uid}`);
    const profileRef = db.doc(`${profileCollection}/${profileId}`);
    const adminRef = db.doc(`admins/${uid}`);
    const existing = await db.getAll(userRef, profileRef, adminRef);
    if (existing.some(item => item.exists)) throw new Error('An account or profile with this identifier already exists.');
    const activationLink = accountType === 'leadership' ? await auth.generatePasswordResetLink(email) : null;
    const batch = db.batch();
    batch.create(userRef, clean({
      uid, name, email, profileId, profileRefs: { [accountType]: profileId },
      role: accountType === 'leadership' ? leadershipRole : accountType,
      active: status === 'active', accountStatus: status,
      createdAt: now, updatedAt: now
    }));
    batch.create(profileRef, clean({
      ...(input.profile || {}), id: profileId, uid, name, email,
      active: status === 'active', accountStatus: status, createdAt: now, updatedAt: now
    }));
    if (accountType === 'leadership') {
      batch.create(adminRef, clean({
        uid, name, email, role: leadershipRole, servantProfileId: profileId,
        active: status === 'active', accountStatus: status,
        assignmentType: leadershipRole === 'service_manager' ? assignmentType : null,
        assignmentStartAt: input.assignmentStartAt || now,
        assignmentEndAt: input.assignmentEndAt || null,
        delegatedPermissions: input.delegatedPermissions || [], createdAt: now, updatedAt: now
      }));
    }
    batch.create(db.doc(`authorizations/${uid}`), { permissions: {}, version: 1, computedAt: now });
    batch.create(db.collection('auditLogs').doc(), {
      action: 'account.provisioned', actorUid, targetUid: uid,
      metadata: { accountType, profileId, leadershipRole: leadershipRole || null },
      createdAt: FieldValue.serverTimestamp()
    });
    await batch.commit();

    console.log(JSON.stringify({ uid, profileId, accountType, initialPassword, activationLink }, null, 2));
  } catch (error) {
    if (createdAuthUser) await auth.deleteUser(createdAuthUser.uid).catch(() => {});
    throw error;
  }
} else if (action === 'updateAccount') {
  if (!(actorIsDev || isPriest || isPlatformAdmin || isServiceManager)) {
    throw new Error('Only an authorized administrator may update managed accounts.');
  }
  const uid = requiredString(input.uid, 'uid');
  const profileId = requiredString(input.profileId, 'profileId');
  const accountType = requiredString(input.accountType, 'accountType');
  if (!['student', 'graduate', 'servant', 'leadership'].includes(accountType)) throw new Error('Unsupported account type.');
  const profileCollection = ['student', 'graduate'].includes(accountType) ? 'students' : 'servants';
  const [targetUserSnap, profileSnap] = await db.getAll(db.doc(`users/${uid}`), db.doc(`${profileCollection}/${profileId}`));
  if (!targetUserSnap.exists || targetUserSnap.data().profileId !== profileId
      || !profileSnap.exists || profileSnap.data().uid !== uid) {
    throw new Error('The target user and profile do not match.');
  }
  const allowedRoles = ['student', 'graduate'].includes(accountType) ? ['student', 'graduate']
      : accountType === 'servant' ? ['servant'] : ['service_manager'];
  if (!allowedRoles.includes(targetUserSnap.data().role)) throw new Error('The target account type cannot be changed through this action.');
  if (targetUserSnap.data().accountStatus === 'archived') throw new Error('Archived accounts cannot be reactivated through the update action.');
  const email = input.email == null ? targetUserSnap.data().email : requiredString(input.email, 'email').toLowerCase();
  if (email !== targetUserSnap.data().email) {
    if (!email.includes('@')) throw new Error('Invalid email address.');
    const existingEmail = await auth.getUserByEmail(email).catch(error => {
      if (error.code === 'auth/user-not-found') return null;
      throw error;
    });
    if (existingEmail && existingEmail.uid !== uid) throw new Error('That email is already used by another Auth account.');
  }
  if (input.accountStatus != null && !['active', 'pending', 'suspended'].includes(input.accountStatus)) {
    throw new Error('Unsupported account status.');
  }
  const accountStatus = input.accountStatus || targetUserSnap.data().accountStatus;
  const name = input.name == null ? targetUserSnap.data().name : requiredString(input.name, 'name');
  const phone = input.phone == null ? targetUserSnap.data().phone || '' : String(input.phone).trim();
  const nowTimestamp = Timestamp.now();
  const batch = db.batch();
  batch.update(db.doc(`users/${uid}`), {
    name, email, phone, active: accountStatus === 'active', accountStatus, updatedAt: nowTimestamp
  });
  batch.update(db.doc(`${profileCollection}/${profileId}`), {
    name, email, phone, active: accountStatus === 'active', accountStatus, updatedAt: nowTimestamp
  });
  if (accountType === 'leadership') {
    const adminRef = db.doc(`admins/${uid}`);
    const adminSnap = await adminRef.get();
    if (!adminSnap.exists || adminSnap.data().role !== 'service_manager') {
      throw new Error('Leadership account record is missing or protected.');
    }
    batch.update(adminRef, { active: accountStatus === 'active', accountStatus, updatedAt: nowTimestamp });
  }
  await batch.commit();
  await auth.updateUser(uid, {
    displayName: name, email, disabled: accountStatus !== 'active'
  });
  console.log(JSON.stringify({ action, accountType, uid, profileId, accountStatus, email }, null, 2));
} else if (action === 'archiveAccount') {
  if (!(actorIsDev || isPriest || isPlatformAdmin || isServiceManager)) {
    throw new Error('Only an authorized administrator may archive managed accounts.');
  }
  const uid = requiredString(input.uid, 'uid');
  const profileId = requiredString(input.profileId, 'profileId');
  const accountType = requiredString(input.accountType, 'accountType');
  if (!['student', 'graduate', 'servant', 'leadership'].includes(accountType)) throw new Error('Unsupported account type.');
  const profileCollection = ['student', 'graduate'].includes(accountType) ? 'students' : 'servants';
  const [targetUserSnap, profileSnap] = await db.getAll(db.doc(`users/${uid}`), db.doc(`${profileCollection}/${profileId}`));
  if (!targetUserSnap.exists || targetUserSnap.data().profileId !== profileId) throw new Error('The target user and profile do not match.');
  if (!profileSnap.exists || profileSnap.data().uid !== uid) throw new Error('The target profile UID does not match.');
  if (uid === actorUid || targetUserSnap.data().role === 'priest') throw new Error('Self-archiving and archiving the father priest are not allowed.');
  const allowedRoles = ['student', 'graduate'].includes(accountType) ? ['student', 'graduate']
      : accountType === 'servant' ? ['servant'] : ['service_manager'];
  if (!allowedRoles.includes(targetUserSnap.data().role)) throw new Error('The target account type cannot be archived here.');

  const nowTimestamp = Timestamp.now();
  const batch = db.batch();
  batch.update(db.doc(`users/${uid}`), { active: false, accountStatus: 'archived', updatedAt: nowTimestamp });
  const profileUpdates = ['student', 'graduate'].includes(accountType)
    ? { archived: true, archivedAt: nowTimestamp, updatedAt: nowTimestamp }
    : {
      archived: true, archivedAt: nowTimestamp, accountStatus: 'archived', active: false, updatedAt: nowTimestamp,
      adminRole: [], subjectSpecialty: [], accessScope: { mode: 'assigned', classes: [], subjects: [] },
      roleAssignments: (Array.isArray(profileSnap.data().roleAssignments) ? profileSnap.data().roleAssignments : []).map(row => ({
        ...row, active: false, endDate: row.endDate || new Date().toISOString().slice(0, 10), endedAt: new Date().toISOString()
      }))
    };
  batch.update(db.doc(`${profileCollection}/${profileId}`), profileUpdates);

  if (['servant', 'leadership'].includes(accountType)) {
    const assignmentSnapshots = await db.collection('authorizationAssignments').where('uid', '==', uid).get();
    const activeAssignments = assignmentSnapshots.docs.filter(docSnap => docSnap.data().active !== false
      && !['revoked', 'expired', 'suspended'].includes(docSnap.data().status));
    if (activeAssignments.length > 450) throw new Error('Too many assignment records to archive safely in one operation.');
    activeAssignments.forEach(docSnap => batch.update(docSnap.ref, {
      active: false, status: 'revoked', endDateTs: nowTimestamp, updatedAt: nowTimestamp
    }));
    batch.set(db.doc(`authorizations/${uid}`), { permissions: {}, version: 1, computedAt: nowTimestamp });
  }
  if (accountType === 'leadership') {
    const adminRef = db.doc(`admins/${uid}`);
    const adminSnap = await adminRef.get();
    if (!adminSnap.exists || adminSnap.data().role !== 'service_manager') {
      throw new Error('Leadership account record is missing or protected.');
    }
    batch.update(adminRef, { active: false, accountStatus: 'archived', updatedAt: nowTimestamp });
  }
  batch.create(db.collection('auditLogs').doc(), {
    action: 'account.archived', actorUid, targetUid: uid,
    metadata: { accountType, profileId }, createdAt: FieldValue.serverTimestamp()
  });
  await batch.commit();
  await auth.updateUser(uid, { disabled: true });
  console.log(JSON.stringify({ action, accountType, uid, profileId, authDisabled: true }, null, 2));
} else {
  if (!(actorIsDev || isPriest || isServiceManager)) throw new Error('Only an active priest, service manager, or developer may update assignments.');
  const uid = requiredString(input.uid, 'uid');
  const profileId = requiredString(input.profileId, 'profileId');
  const assignmentId = requiredString(input.assignmentId, 'assignmentId');
  if (!/^[A-Za-z0-9_-]{8,120}$/.test(assignmentId)) throw new Error('Invalid assignmentId.');
  if (uid === actorUid) throw new Error('Self-assignment is not allowed.');
  const [targetUserSnap, profileSnap] = await db.getAll(db.doc(`users/${uid}`), db.doc(`servants/${profileId}`));
  if (!targetUserSnap.exists || targetUserSnap.data().role !== 'servant'
      || targetUserSnap.data().active !== true || targetUserSnap.data().accountStatus !== 'active') {
    throw new Error('Target must be an active servant account.');
  }
  if (!profileSnap.exists || profileSnap.data().uid !== uid) throw new Error('The servant profile does not match the target UID.');

  const assignmentRef = db.doc(`authorizationAssignments/${assignmentId}`);
  const assignmentSnap = await assignmentRef.get();
  if (action === 'assignRole') {
    const dutyKey = requiredString(input.dutyKey, 'dutyKey');
    const grantsByResource = ROLE_GRANTS[dutyKey];
    if (!grantsByResource) throw new Error('This duty cannot be assigned through the scoped role tool.');
    const startDate = requiredString(input.startDate, 'startDate');
    const endDate = requiredString(input.endDate, 'endDate');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new Error('Dates must use YYYY-MM-DD.');
    }
    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T23:59:59.999Z`);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())
        || start.toISOString().slice(0, 10) !== startDate || end.toISOString().slice(0, 10) !== endDate.slice(0, 10)
        || end < start) throw new Error('Invalid assignment date range.');
    const scope = input.scope || {};
    const classGroups = [...new Set((Array.isArray(scope.classGroups) ? scope.classGroups : []).map(String))];
    const subjects = [...new Set((Array.isArray(scope.subjects) ? scope.subjects : []).map(String))];
    if (CLASS_SCOPED_ROLES.has(dutyKey) && (!classGroups.length || subjects.length)) {
      throw new Error('This duty requires class scopes only.');
    }
    if (SUBJECT_SCOPED_ROLES.has(dutyKey) && (!subjects.length || classGroups.length)) {
      throw new Error('This duty requires subject scopes only.');
    }
    if (!classGroups.length && !subjects.length) throw new Error('At least one class or subject scope is required.');
    if (assignmentSnap.exists) throw new Error('Assignment ID already exists.');

    const existingAssignments = await db.collection('authorizationAssignments').where('uid', '==', uid).get();
    const nowDate = new Date();
    const rows = existingAssignments.docs.map(docSnap => docSnap.data()).filter(row =>
      row.active !== false && !['revoked', 'expired', 'suspended'].includes(row.status)
      && (!row.endDateTs?.toDate || row.endDateTs.toDate() >= nowDate)
    );
    if (rows.length >= 4) throw new Error('A maximum of four active assignments is supported by Firestore rules.');
    const assignment = {
      assignmentId, uid, profileId, dutyKey, duty: input.duty || dutyKey,
      dutyLabel: input.dutyLabel || dutyKey, group: input.group || '',
      startDate, endDate, startDateTs: Timestamp.fromDate(start), endDateTs: Timestamp.fromDate(end),
      scope: { classGroups, subjects }, grants: Object.fromEntries(Object.entries(grantsByResource).map(
        ([resource, actions]) => [resource, Object.fromEntries(actions.map(actionName => [actionName, true]))]
      )),
      active: true, status: start > nowDate ? 'scheduled' : 'active',
      decidedByUid: actorUid, decidedByName: input.actorName || actorUser.data().name || '',
      createdAt: now, updatedAt: now
    };
    rows.push(assignment);
    const permissions = projectPermissions(rows);
    const assignedRoles = [...new Set(rows.map(row => row.dutyKey).filter(Boolean))];
    const assignedSubjects = [...new Set(rows.flatMap(row => row.scope?.subjects || []))];
    const assignedClasses = [...new Set(rows.flatMap(row => row.scope?.classGroups || []))];
    const roleAssignments = [...(Array.isArray(profileSnap.data().roleAssignments) ? profileSnap.data().roleAssignments : []), {
      id: assignmentId, duty: assignment.duty, dutyLabel: assignment.dutyLabel,
      group: assignment.group, role: dutyKey, startDate, endDate, active: true,
      decidedByName: assignment.decidedByName, decidedByUid: actorUid, createdAt: now.toISOString()
    }];
    const batch = db.batch();
    batch.create(assignmentRef, assignment);
    batch.set(db.doc(`authorizations/${uid}`), { permissions, version: 1, computedAt: now });
    batch.update(db.doc(`servants/${profileId}`), {
      roleAssignments, adminRole: assignedRoles, subjectSpecialty: assignedSubjects,
      accessScope: { mode: 'selected', classes: assignedClasses, subjects: assignedSubjects },
      classGroup: assignedClasses.length === 1 ? assignedClasses[0] : '',
      updatedAt: now
    });
    batch.create(db.collection('auditLogs').doc(), {
      action: 'authorization.assignment.created', actorUid, targetUid: uid,
      metadata: { assignmentId, dutyKey, startDate, endDate, scope: assignment.scope },
      createdAt: FieldValue.serverTimestamp()
    });
    await batch.commit();
    console.log(JSON.stringify({ action, uid, assignmentId, permissions }, null, 2));
  } else {
    if (!assignmentSnap.exists || assignmentSnap.data().uid !== uid || assignmentSnap.data().profileId !== profileId) {
      throw new Error('Assignment does not exist or does not match the target.');
    }
    const existingAssignments = await db.collection('authorizationAssignments').where('uid', '==', uid).get();
    const nowDate = new Date();
    const nowTimestamp = Timestamp.fromDate(nowDate);
    const rows = existingAssignments.docs.map(docSnap => docSnap.id === assignmentId
      ? { ...docSnap.data(), active: false, status: 'revoked', endDateTs: nowTimestamp }
      : docSnap.data()).filter(row =>
      row.active !== false && !['revoked', 'expired', 'suspended'].includes(row.status)
      && (!row.endDateTs?.toDate || row.endDateTs.toDate() >= nowDate)
    );
    const permissions = projectPermissions(rows);
    const profile = profileSnap.data();
    const roleAssignments = (Array.isArray(profile.roleAssignments) ? profile.roleAssignments : []).map(row =>
      row.id === assignmentId ? { ...row, active: false, endDate: row.endDate || nowDate.toISOString().slice(0, 10), endedAt: nowDate.toISOString() } : row
    );
    const assignedRoles = [...new Set(rows.map(row => row.dutyKey).filter(Boolean))];
    const assignedSubjects = [...new Set(rows.flatMap(row => row.scope?.subjects || []))];
    const assignedClasses = [...new Set(rows.flatMap(row => row.scope?.classGroups || []))];
    const batch = db.batch();
    batch.update(assignmentRef, { active: false, status: 'revoked', endDateTs: nowTimestamp, updatedAt: nowTimestamp });
    batch.set(db.doc(`authorizations/${uid}`), { permissions, version: 1, computedAt: nowTimestamp });
    batch.update(db.doc(`servants/${profileId}`), {
      roleAssignments, adminRole: assignedRoles, subjectSpecialty: assignedSubjects,
      accessScope: { mode: assignedClasses.length || assignedSubjects.length ? 'selected' : 'assigned', classes: assignedClasses, subjects: assignedSubjects },
      classGroup: assignedClasses.length === 1 ? assignedClasses[0] : '',
      updatedAt: nowTimestamp
    });
    batch.create(db.collection('auditLogs').doc(), {
      action: 'authorization.assignment.revoked', actorUid, targetUid: uid,
      metadata: { assignmentId }, createdAt: FieldValue.serverTimestamp()
    });
    await batch.commit();
    console.log(JSON.stringify({ action, uid, assignmentId, permissions }, null, 2));
  }
}

function projectPermissions(assignments) {
  if (assignments.length > 4) throw new Error('A maximum of four active assignments is supported by Firestore rules.');
  const permissions = {};
  const windowKeys = {};
  for (const assignment of assignments) {
    const start = assignment.startDateTs?.toDate ? assignment.startDateTs.toDate() : new Date(assignment.startDateTs);
    const end = assignment.endDateTs?.toDate ? assignment.endDateTs.toDate() : new Date(assignment.endDateTs);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) continue;
    for (const [resource, actions] of Object.entries(assignment.grants || {})) {
      const key = JSON.stringify([start.getTime(), end.getTime(), [...(assignment.scope?.subjects || [])].sort(), [...(assignment.scope?.classGroups || [])].sort()]);
      if (windowKeys[resource] && windowKeys[resource] !== key) {
        throw new Error(`Assignments produce multiple permission windows for ${resource}; use matching dates and scopes.`);
      }
      windowKeys[resource] = key;
      permissions[resource] ||= { windows: [{ validFrom: Timestamp.fromDate(start), validUntil: Timestamp.fromDate(end), actions: {}, subjects: assignment.scope?.subjects || [], classGroups: assignment.scope?.classGroups || [] }] };
      for (const [actionName, allowed] of Object.entries(actions || {})) {
        if (allowed === true) permissions[resource].windows[0].actions[actionName] = true;
      }
    }
  }
  return permissions;
}
