const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const constants = read('public/js/core/constants.js');
const helpers = read('public/js/utils/helpers.js');
const databaseSource = read('public/js/services/database.service.js');
const stateSource = read('public/js/core/state.js');
const rules = read('firebase/firestore.rules');
const configSource = read('public/js/core/config.js');
const appSource = read('public/js/app.js');
const workflowSource = read('public/js/services/workflows.js');
const sessionSource = read('public/js/services/session.service.js');
const firebaserc = JSON.parse(read('.firebaserc'));

function loadHelpers() {
  const context = vm.createContext({
    SystemConfig: { trainingYears: () => ['السنة الأولى', 'السنة الثانية'] }
  });
  vm.runInContext(`${helpers}\nglobalThis.Helpers = Helpers;`, context);
  return context.Helpers;
}

/* Gate 0.7 — توحيد مشروع Firebase */
test('Gate 0.7: مشروع Firebase موحّد بين config.js و .firebaserc', () => {
  const projectId = configSource.match(/projectId:\s*"([^"]+)"/)[1];
  assert.equal(firebaserc.projects.default, projectId);
  assert.match(configSource, new RegExp(`authDomain:\\s*"${projectId}\\.firebaseapp\\.com"`));
  assert.match(configSource, new RegExp(`storageBucket:\\s*"${projectId}\\.firebasestorage\\.app"`));
  assert.match(read('firebase.json'), /"indexes":\s*"firebase\/firestore\.indexes\.json"/);
});

test('Firebase sessions are bound to the authenticated UID and active account', () => {
  assert.match(workflowSource, /AuthManager\.currentUid = credential\.user\.uid/);
  assert.match(sessionSource, /const uid = auth\.currentUser\?\.uid/);
  assert.match(sessionSource, /uid,\s*userType: user\.type/);
  assert.match(appSource, /cachedSession\.data\?\.uid === AuthManager\.currentUid/);
  assert.match(appSource, /profile\.accountStatus === 'active'/);
  assert.match(appSource, /savedSession\.data\(\)\.uid === AuthManager\.currentUid/);
});

/* Gate 0.1 — ربط مجموعات Firestore */
test('Gate 0.1: مجموعة أعمال السنة مرتبطة بالاسم الصحيح evaluations', () => {
  const context = vm.createContext({});
  vm.runInContext(`${constants}\nglobalThis.COLLECTIONS = COLLECTIONS;`, context);
  assert.equal(context.COLLECTIONS.EVALUATIONS, 'evaluations');
  assert.match(rules, /match \/evaluations\/\{recordId\}/);
});

/* Gate 0.2 — توافق الصلاحيات مع قواعد Firestore */
test('Gate 0.2: القواعد تستخدم التكليف الزمني وإسقاط الصلاحيات', () => {
  assert.match(rules, /function isFatherPriestV2\(\)/);
  assert.match(rules, /function scopedPermissionMatchesV2\(/);
  assert.match(rules, /request\.time >= window\.validFrom/);
  assert.match(rules, /function permissionWindowMatchesV2\(/);
  assert.match(rules, /function hasGrantV2\(/);
  assert.match(rules, /data\.get\('permissions', \{\}\)/);
  const H = loadHelpers();
  assert.equal(H.isSuperAdmin({ adminRole: 'service_manager' }), true);
  assert.equal(H.isSuperAdmin({ adminRole: 'priest' }), true);
  assert.equal(H.isSuperAdmin({ adminRole: 'monitor' }), false);
});

/* Gate 0.3 — قراءة البيانات حسب النطاق */
test('Gate 0.3: فلترة الدارسين حسب نطاق الخادم (الفصول المسندة)', () => {
  const H = loadHelpers();
  const students = [
    { id: 'S1', classGroup: 'السنة الأولى' },
    { id: 'S2', classGroup: 'السنة الثانية' },
    { id: 'S3', batchYear: 'السنة الثانية' }
  ];
  // مسؤول أعلى يرى الجميع
  assert.equal(H.filterStudentsByScope({ adminRole: 'service_manager' }, students).length, 3);
  // خادم مكلّف بالكل يرى الجميع
  assert.equal(H.filterStudentsByScope({ adminRole: 'class_supervisor', classGroup: 'الكل' }, students).length, 3);
  // خادم مكلّف بفصل واحد يرى فصله فقط
  const scoped = H.filterStudentsByScope({ adminRole: 'class_supervisor', classGroup: 'السنة الأولى' }, students);
  assert.deepEqual(scoped.map(s => s.id), ['S1']);
  assert.match(rules, /classScopeMatchesV2/);
});

/* Gate 0.4 — منع تعديل النوتة المعتمدة */
test('Gate 0.4: النوتة المعتمدة مقفلة وغير قابلة للتعديل', () => {
  const H = loadHelpers();
  assert.equal(H.isSpiritualNoteLocked({ reviewStatus: 'approved' }), true);
  assert.equal(H.isSpiritualNoteLocked({ reviewStatus: 'draft' }), false);
  assert.equal(H.isSpiritualNoteLocked(null), false);
  assert.match(read('public/js/ui/admin-dashboard.js'), /Helpers\.isSpiritualNoteLocked\(existing\)/);
});

/* Gate 0.5 — تسجيل الخروج والكاش */
test('Gate 0.5: تسجيل الخروج ينهي جلسة Firebase ويمسح الكاش المحلي', () => {
  assert.match(stateSource, /async logout\(\)[\s\S]*?signOut\(auth\)/);
  assert.match(stateSource, /async logout\(\)[\s\S]*?DB\.clearCache\(\)/);
  assert.match(databaseSource, /clearCache\(\)[\s\S]*?localStorage\.removeItem/);
});

/* Gate 0.6 — منع الحذف النهائي */
test('Gate 0.6: حذف الدارس/الخادم يتحول إلى أرشفة دون deleteDoc', () => {
  const studentBlock = databaseSource.match(/async deleteStudent\(id\)[\s\S]*?\n  \},/)[0];
  const servantBlock = databaseSource.match(/async deleteServant\(id\)[\s\S]*?\n  \},/)[0];
  assert.doesNotMatch(studentBlock, /deleteDoc/);
  assert.doesNotMatch(servantBlock, /deleteDoc/);
  assert.match(studentBlock, /archived: true/);
  assert.match(servantBlock, /archived: true/);
  // السجلات المؤرشفة تُستبعد من القراءة
  assert.match(databaseSource, /\.filter\(s => s\.archived !== true\)/);
});

/* Gate 0.6 (قواعد) — السماح بالأرشفة للأب الكاهن فقط دون صلاحية الحذف النهائي */
test('Gate 0.6: القواعد تقصر الأرشفة والاسترجاع على الأب الكاهن وتمنع الحذف النهائي', () => {
  assert.match(rules, /function isArchiveOrRestoreMutationV2\(nextData, prevData\)/);
  assert.match(rules, /match \/students\/\{studentId\}[\s\S]*?isArchiveOrRestoreMutationV2\(request\.resource\.data, resource\.data\)\s*\?\s*\(isPriestV2\(\) \|\| isDeveloperV2\(\)\)/);
  assert.match(rules, /match \/graduates\/\{graduateId\}[\s\S]*?isArchiveOrRestoreMutationV2\(request\.resource\.data, resource\.data\)\s*\?\s*\(isPriestV2\(\) \|\| isDeveloperV2\(\)\)/);
  assert.match(rules, /match \/servants\/\{servantId\}[\s\S]*?isArchiveOrRestoreMutationV2\(request\.resource\.data, resource\.data\)\s*\?\s*\(isPriestV2\(\) \|\| isDeveloperV2\(\)\)/);
  assert.doesNotMatch(rules, /allow delete:\s*if\s+(?!false\b)[^;]+;/);

  const H = loadHelpers();
  assert.equal(H.canArchiveOrRestore({ adminRole: 'priest' }), true);
  assert.equal(H.canArchiveOrRestore({ adminRole: 'service_manager' }), false);
  assert.equal(H.canArchiveOrRestore({ adminRole: 'assistant_service_manager' }), false);
  assert.equal(H.canArchiveOrRestore({ adminRole: 'servant' }), false);
});
