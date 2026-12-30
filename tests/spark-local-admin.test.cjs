const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const servantUi = read('public/js/modules/servants.js');
const studentUi = read('public/js/modules/students.js');
const database = read('public/js/services/database.service.js');
const rules = read('firebase/firestore.rules');
const constants = read('public/js/core/constants.js');
const helpers = read('public/js/utils/helpers.js');
const accountProvisioning = read('public/js/services/account-provisioning.service.js');
const passwordResetTool = read('scripts/reset-managed-password.mjs');

test('account screens create Auth, profile, and authorizations directly from the UI without local JSON payloads', () => {
  const studentSave = studentUi.match(/async function saveNewStudent\(\)[\s\S]*?\r?\n}\r?\n\r?\nfunction findStudentOrGraduate/)?.[0] || '';
  const servantSave = servantUi.match(/async function saveNewServant\(\)[\s\S]*?\r?\n}\r?\n\r?\nfunction openEditServantModal/)?.[0] || '';
  assert.match(studentSave, /AccountProvisioning\.createAccount\(\{[\s\S]*accountType: 'student'/);
  assert.match(servantSave, /AccountProvisioning\.createAccount\(\{/);
  assert.match(servantSave, /subjectSpecialty/);
  assert.match(servantSave, /adminRole/);
  assert.match(servantSave, /accessScope/);
  assert.match(servantSave, /permissions/);
  assert.doesNotMatch(studentSave, /showLocalAdminPayload/);
  assert.doesNotMatch(servantSave, /showLocalAdminPayload/);

  assert.match(accountProvisioning, /createUserWithEmailAndPassword\(\s*accountRegistrationAuth,\s*normalizedEmail,\s*defaultCode/);
  assert.match(accountProvisioning, /runTransaction\(db/);
  assert.match(accountProvisioning, /transaction\.set\(userRef/);
  assert.match(accountProvisioning, /transaction\.set\(profileRef/);
  assert.match(accountProvisioning, /transaction\.set\(authProjectionRef/);
  assert.match(accountProvisioning, /COLLECTIONS\.PRIESTS/);
  assert.match(accountProvisioning, /COLLECTIONS\.ADMINS/);
  assert.match(accountProvisioning, /COLLECTIONS\.GRADUATES/);
  assert.match(studentUi, /showCreatedAccountNotice/);
  assert.match(servantUi, /showCreatedAccountNotice/);
  assert.match(accountProvisioning, /كلمة المرور الأولية/);
});

test('add servant modal supports priest, service_manager, assistant_service_manager, servant, MFA, and permission matrix', () => {
  assert.match(servantUi, /id="addServantAccountType"/);
  assert.match(servantUi, /id="addServantStatus"/);
  assert.match(servantUi, /id="addServantMfa"/);
  assert.match(servantUi, /id="addServantScopeMode"/);
  assert.match(servantUi, /id="addServantPreset"/);
  assert.match(servantUi, /renderPermissionMatrixHtml\(/);
  assert.match(servantUi, /createAuthorizationRequest\(/);
  assert.match(servantUi, /approveAssistantProposal/);
  assert.match(constants, /PRIESTS:\s*'priest'/);
  assert.match(constants, /GRADUATES:\s*'graduates'/);
  assert.match(constants, /ACCESS_ACTIONS/);
  assert.match(constants, /ACCESS_RESOURCES/);
  assert.match(constants, /ROLE_PRESETS/);
});

test('email password reset is available to staff roles, never in the student login flow', () => {
  const home = read('public/js/ui/home.js');
  const workflows = read('public/js/services/workflows.js');
  assert.doesNotMatch(home.match(/function renderStudentLoginForm\(\)[\s\S]*?\n}/)?.[0] || '', /sendLoginPasswordReset|نسيت كلمة المرور/);
  assert.match(home, /sendLoginPasswordReset\('servant'\)/);
  assert.match(home, /sendLoginPasswordReset\('admin'\)/);
  assert.match(workflows, /if \(role === 'student'\)[\s\S]*?استعادة كلمة المرور بالبريد غير متاحة للدارس/);
  assert.match(workflows, /await sendPasswordResetEmail\(auth, email\)/);
  assert.match(workflows, /async function changeStudentPassword\(\)[\s\S]*?updateCurrentPassword/);
});

test('reset-to-code runs only through a locally authorized Admin SDK tool', () => {
  assert.match(passwordResetTool, /FIREBASE_PROJECT_CONFIRM/);
  assert.match(passwordResetTool, /FIREBASE_ACTOR_UID/);
  assert.match(passwordResetTool, /FIREBASE_TARGET_UID/);
  assert.match(passwordResetTool, /applicationDefault\(\)/);
  assert.match(passwordResetTool, /auth\.updateUser\(TARGET_UID, \{ password: defaultCode \}\)/);
  assert.match(passwordResetTool, /Only an active administrator, father priest, or developer/);
  assert.doesNotMatch(passwordResetTool, /isServiceManager/);
  assert.doesNotMatch(passwordResetTool, /console\.log\([\s\S]*defaultCode/);
  assert.match(read('public/js/utils/local-admin.js'), /FIREBASE_TARGET_UID = '\$\{targetUid\}'/);
  assert.match(read('package.json'), /account:reset-password/);
});

test('role assignments save directly from the UI with optional end dates and route assistant proposals to priest approval', () => {
  const assignModal = servantUi.match(/function openAssignDutyModal[\s\S]*?\r?\n}\r?\n\r?\nasync function saveServantRoleAssignment/)?.[0] || '';
  const saveAssignment = servantUi.match(/async function saveServantRoleAssignment[\s\S]*?\r?\n}\r?\n\r?\nasync function endServantRoleAssignment/)?.[0] || '';
  assert.match(assignModal, /تاريخ نهاية التكليف \(اختياري\)/);
  assert.match(assignModal, /<optgroup label=/);
  assert.doesNotMatch(saveAssignment, /showLocalAdminPayload/);
  assert.match(saveAssignment, /COLLECTIONS\.AUTHORIZATION_ASSIGNMENTS/);
  assert.match(saveAssignment, /COLLECTIONS\.AUTHORIZATIONS/);
  assert.match(saveAssignment, /DB\.createAuthorizationRequest\(/);
  assert.match(database, /COLLECTIONS\.AUTHORIZATION_REQUESTS/);
  assert.match(rules, /match \/authorizationAssignments\/\{assignmentId\}[\s\S]*?allow create, update:/);
  assert.match(rules, /match \/authorizations\/\{uid\}[\s\S]*?allow create:/);
  assert.match(rules, /match \/authorizationRequests\/\{requestId\}[\s\S]*?allow update:/);
});

test('archiving and restoring accounts are restricted to the father priest and never hard-delete records', () => {
  const deleteStudentBlock = studentUi.match(/async function deleteStudentConfirm\(id\)[\s\S]*?\n}/)?.[0] || '';
  const deleteServantBlock = servantUi.match(/async function deleteServantConfirm\(id[\s\S]*?\n}/)?.[0] || '';
  assert.match(helpers, /canArchiveOrRestore/);
  assert.match(deleteStudentBlock, /Helpers\.canArchiveOrRestore/);
  assert.match(deleteStudentBlock, /await DB\.deleteStudent\(id\)/);
  assert.doesNotMatch(deleteStudentBlock, /showLocalAdminPayload|deleteDoc/);
  assert.match(deleteServantBlock, /Helpers\.canArchiveOrRestore/);
  assert.match(deleteServantBlock, /await DB\.archiveManagedAccount\(/);
  assert.doesNotMatch(deleteServantBlock, /showLocalAdminPayload|deleteDoc/);
  const deleteStudentDb = database.match(/async deleteStudent\(id\)[\s\S]*?\n  \},/)?.[0] || '';
  const deleteServantDb = database.match(/async deleteServant\(id\)[\s\S]*?\n  \},/)?.[0] || '';
  assert.match(deleteStudentDb, /accountStatus: 'archived', active: false/);
  assert.match(deleteStudentDb, /COLLECTIONS\.USERS/);
  assert.match(deleteServantDb, /accountStatus: 'archived', active: false/);
  assert.match(deleteServantDb, /COLLECTIONS\.USERS/);
  assert.match(database, /async restoreStudent\(id\)/);
  assert.match(database, /async restoreServant\(id/);
});

test('account status and permission updates write directly to Firestore across priest, admins, servants, users, and authorizations', () => {
  const updateBlock = servantUi.match(/async function updateServantData\(id\)[\s\S]*?\r?\n}\r?\n\r?\nasync function deleteServantConfirm/)?.[0] || '';
  assert.doesNotMatch(updateBlock, /showLocalAdminPayload/);
  assert.match(updateBlock, /COLLECTIONS\.AUTHORIZATIONS/);
  assert.match(updateBlock, /COLLECTIONS\.USERS/);
  assert.match(updateBlock, /accountStatus/);
});

test('notes archive instead of delete and bulk deletion/reset stay disabled', () => {
  const noteArchive = database.match(/async archiveVisitationNote\(id\)[\s\S]*?\n  \},/)[0];
  assert.match(noteArchive, /archived: true/);
  assert.doesNotMatch(noteArchive, /deleteDoc|batch\.delete/);
  assert.match(database, /async clearCollection\(collectionName\)[\s\S]*?throw new Error/);
  assert.doesNotMatch(read('public/js/modules/admin.js'), /DB\.deleteAll/);
  assert.doesNotMatch(read('public/js/ui/admin-dashboard.js'), /id="del_(students|servants|attendance|evaluations|exams|notes|logs)"/);
  assert.match(read('public/js/ui/admin-dashboard.js'), /الحذف الجماعي وإعادة الضبط غير متاحين/);
});
