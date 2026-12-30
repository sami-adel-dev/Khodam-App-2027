import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from '../project-id.mjs';
/* يُعاد تصديره لمن يستورده من هنا */
export { PROJECT_ID };
export const PRIMARY_DEV_UID = 'DAmrJtgAWnfFhDTMjonkm939Z0S2';

function normEmail(v) {
  return String(v || '').trim().toLowerCase();
}

export function reconcileAuthAndFirestore({
  authUsers = [],
  usersDocs = [],
  roleCollections = {},
  primaryDevUid = PRIMARY_DEV_UID
} = {}) {
  const authByUid = new Map();
  const authEmailCount = new Map();
  for (const u of authUsers) {
    if (!u || !u.uid) continue;
    authByUid.set(u.uid, u);
    const em = normEmail(u.email);
    if (em) authEmailCount.set(em, (authEmailCount.get(em) || 0) + 1);
  }

  const usersByUid = new Map();
  const userEmailCount = new Map();
  for (const doc of usersDocs) {
    if (!doc || !doc.id) continue;
    const data = doc.data || doc;
    usersByUid.set(doc.id, data);
    const em = normEmail(data.email);
    if (em) userEmailCount.set(em, (userEmailCount.get(em) || 0) + 1);
  }

  const findRoleProfile = (role, profileId, uid) => {
    const r = String(role || '').toLowerCase();
    const lookup = (arr) => (Array.isArray(arr) ? arr : []).find(item => {
      const d = item.data || item;
      return (profileId && (item.id === profileId || d.id === profileId)) || (uid && (item.id === uid || d.uid === uid));
    });
    if (r === 'student') return lookup(roleCollections.students);
    if (r === 'graduate') return lookup(roleCollections.graduates) || lookup(roleCollections.students);
    if (r === 'servant') return lookup(roleCollections.servants);
    if (r === 'priest') return lookup(roleCollections.priest) || lookup(roleCollections.admins);
    if (['admin', 'service_manager', 'assistant_service_manager'].includes(r)) return lookup(roleCollections.admins);
    if (['dev', 'developer'].includes(r)) return lookup(roleCollections.dev) || lookup(roleCollections.DEV);
    return null;
  };

  const findings = [];
  const healthyAccounts = [];

  // 1. Check Auth -> Firestore
  for (const [uid, authUser] of authByUid.entries()) {
    const userDoc = usersByUid.get(uid);
    const isPrimaryDev = uid === primaryDevUid;
    if (!userDoc) {
      findings.push({
        code: 'AUTH_WITHOUT_USER_DOC',
        severity: isPrimaryDev ? 'critical' : 'high',
        uid,
        email: authUser.email || '',
        description: 'حساب موجود في Firebase Authentication بدون وثيقة مطابقة في users/{uid}.',
        impact: 'يتعذر تسجيل دخول المستخدم أو تحديد دوره وصلاحياته.',
        proposedFix: 'إنشاء وثيقة users/{uid} وربطها بالملف الشخصي المناسب بعد مراجعة البريد (لا يتم الحذف تلقائياً).',
        dryRunAction: `create_users_doc(${uid})`
      });
      continue;
    }

    const userActive = userDoc.active === true && userDoc.accountStatus === 'active' && userDoc.archived !== true;
    if (authUser.disabled && userActive) {
      findings.push({
        code: 'AUTH_DISABLED_FIRESTORE_ACTIVE',
        severity: isPrimaryDev ? 'critical' : 'medium',
        uid,
        email: authUser.email || '',
        description: 'الحساب معطّل في Firebase Auth بينما وثيقة users/{uid} نشطة.',
        impact: 'المستخدم يظهر نشطاً في التقارير/الإدارة لكنه ممنوع من الدخول.',
        proposedFix: 'مراجعة سبب التعطيل ومواءمة accountStatus في users/{uid} أو إعادة تفعيل Auth بقرار إداري.',
        dryRunAction: `sync_status(${uid}, disabled->suspended)`
      });
    } else if (!authUser.disabled && !userActive) {
      findings.push({
        code: 'AUTH_ENABLED_FIRESTORE_INACTIVE',
        severity: 'medium',
        uid,
        email: authUser.email || '',
        description: 'الحساب مفعّل في Firebase Auth بينما وثيقة users/{uid} معطلة أو مؤرشفة.',
        impact: 'المستخدم قد يحاول تسجيل الدخول فتظهر له رسالة رفض من قواعد النظام.',
        proposedFix: 'مراجعة حالة الأرشفة وتعطيل حساب Auth محلياً إذا كان الحساب موقوفاً نهائياً.',
        dryRunAction: `review_disable_auth(${uid})`
      });
    }

    if (normEmail(authUser.email) && normEmail(userDoc.email) && normEmail(authUser.email) !== normEmail(userDoc.email)) {
      findings.push({
        code: 'EMAIL_MISMATCH',
        severity: 'medium',
        uid,
        email: authUser.email || '',
        description: `اختلاف البريد بين Auth (${authUser.email}) وusers (${userDoc.email}).`,
        impact: 'قد يفشل البحث أو استعادة كلمة المرور أو مطابقة السجلات.',
        proposedFix: 'توحيد البريد الإلكتروني بين Auth وusers وملف الدور بعد التحقق من البريد الصحيح.',
        dryRunAction: `sync_email(${uid})`
      });
    }

    const role = String(userDoc.role || '').toLowerCase();
    const profileMatch = findRoleProfile(role, userDoc.profileId, uid);
    if (!profileMatch && !['dev', 'developer'].includes(role)) {
      findings.push({
        code: 'MISSING_ROLE_PROFILE',
        severity: 'high',
        uid,
        email: authUser.email || userDoc.email || '',
        description: `وثيقة users/{uid} تشير إلى الدور (${role || 'غير محدد'}) بدون ملف دور مطابق.`,
        impact: 'فقدان بيانات الدارس/خادم إعداد خدام أو تعطل صلاحيات الوصول.',
        proposedFix: 'ربط profileId بسجل الدور الصحيح أو إنشاء ملف الدور الناقص بعد المراجعة.',
        dryRunAction: `link_role_profile(${uid})`
      });
    } else if (profileMatch) {
      const pData = profileMatch.data || profileMatch;
      if (pData.uid && pData.uid !== uid) {
        findings.push({
          code: 'ROLE_PROFILE_UID_MISMATCH',
          severity: 'high',
          uid,
          email: authUser.email || '',
          description: `تعارض UID بين users (${uid}) وملف الدور (${pData.uid}).`,
          impact: 'فشل قواعد Firestore المعتمدة على تطابق uid.',
          proposedFix: 'تشغيل أداة مطابقة UID الآمنة (dry-run أولاً) لتصحيح الحقل.',
          dryRunAction: `repair_profile_uid(${profileMatch.id || pData.id}, ${uid})`
        });
      }
    }

    const hasAccountFinding = findings.some(f => f.uid === uid);
    if (!hasAccountFinding) {
      healthyAccounts.push({
        uid,
        email: authUser.email || userDoc.email || '',
        role: userDoc.role || '',
        active: userActive,
        isPrimaryDeveloper: isPrimaryDev
      });
    }
  }

  // 2. Check Firestore users -> Auth (orphan Firestore docs)
  for (const [uid, userDoc] of usersByUid.entries()) {
    if (!authByUid.has(uid)) {
      findings.push({
        code: 'USER_DOC_WITHOUT_AUTH',
        severity: uid === primaryDevUid ? 'critical' : 'high',
        uid,
        email: userDoc.email || '',
        description: 'وثيقة موجودة في users/{uid} بدون حساب مقابل في Firebase Authentication.',
        impact: 'حساب يتيم لا يمكن لصاحبه تسجيل الدخول.',
        proposedFix: 'إنشاء حساب Auth مرتبط أو أرشفة الوثيقة اليتيمة بعد موافقة المطور (لا حذف تلقائياً).',
        dryRunAction: `reconcile_orphan_user_doc(${uid})`
      });
    }
  }

  // 3. Check duplicate emails
  for (const [email, count] of authEmailCount.entries()) {
    if (count > 1) {
      findings.push({
        code: 'DUPLICATE_AUTH_EMAIL',
        severity: 'high',
        uid: '',
        email,
        description: `بريد إلكتروني مكرر في Firebase Auth (${count} حسابات).`,
        impact: 'تضارب تسجيل الدخول وربط الملفات.',
        proposedFix: 'مراجعة الحسابات المكررة يدوياً وتحديد الحساب المعتمد.',
        dryRunAction: `review_duplicate_email(${email})`
      });
    }
  }
  for (const [email, count] of userEmailCount.entries()) {
    if (count > 1) {
      findings.push({
        code: 'DUPLICATE_USERS_EMAIL',
        severity: 'medium',
        uid: '',
        email,
        description: `بريد إلكتروني مكرر في مجموعة users (${count} وثائق).`,
        impact: 'احتمال ازدواجية حسابات لنفس الشخص.',
        proposedFix: 'مراجعة الوثائق المكررة وتحديد الوثيقة المعتمدة دون دمج تلقائي.',
        dryRunAction: `review_duplicate_users_email(${email})`
      });
    }
  }

  // 4. Primary Developer Guard Verification
  const devAuth = authByUid.get(primaryDevUid);
  const devUser = usersByUid.get(primaryDevUid);
  const devProfile = findRoleProfile('developer', primaryDevUid, primaryDevUid);
  const primaryDeveloperProtected = Boolean(
    devAuth && !devAuth.disabled && devUser && ['dev', 'developer'].includes(String(devUser.role || '').toLowerCase()) && devProfile
  );
  if (!primaryDeveloperProtected) {
    findings.push({
      code: 'PRIMARY_DEVELOPER_PROTECTION_INCOMPLETE',
      severity: 'critical',
      uid: primaryDevUid,
      email: devAuth?.email || devUser?.email || '',
      description: 'حماية حساب المطور الأساسي غير مكتملة عبر Auth أو users أو dev/{uid}.',
      impact: 'خطر فقدان صلاحية المطور أو تعطّل الحماية في قواعد Firestore.',
      proposedFix: 'استكمال سجل الحماية عبر أداة bootstrap الموثوقة.',
      dryRunAction: `verify_primary_dev(${primaryDevUid})`
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    readOnly: true,
    primaryDeveloperUid: primaryDevUid,
    primaryDeveloperProtected,
    totals: {
      authUsers: authUsers.length,
      usersDocs: usersDocs.length,
      healthyAccounts: healthyAccounts.length,
      findings: findings.length
    },
    healthyAccounts,
    findings
  };
}

async function listAllAuthUsers(auth) {
  const all = [];
  let pageToken;
  do {
    const res = await auth.listUsers(1000, pageToken);
    for (const u of res.users) {
      all.push({
        uid: u.uid,
        email: u.email || '',
        disabled: Boolean(u.disabled),
        emailVerified: Boolean(u.emailVerified),
        creationTime: u.metadata?.creationTime || '',
        lastSignInTime: u.metadata?.lastSignInTime || ''
      });
    }
    pageToken = res.pageToken;
  } while (pageToken);
  return all;
}

async function runCli() {
  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const confirmProject = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
  if (!isEmulator && confirmProject !== PROJECT_ID) {
    throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to run read-only Auth/Firestore audit.`);
  }

  const app = initializeApp({
    ...(isEmulator ? {} : { credential: applicationDefault() }),
    projectId: PROJECT_ID
  });
  const auth = getAuth(app);
  const db = getFirestore(app);

  const authUsers = await listAllAuthUsers(auth);
  const readCol = async (name) => {
    const snap = await db.collection(name).get();
    return snap.docs.map(d => ({ id: d.id, data: d.data() }));
  };

  const [usersDocs, students, graduates, servants, priest, admins, dev, DEV] = await Promise.all([
    readCol('users'),
    readCol('students'),
    readCol('graduates'),
    readCol('servants'),
    readCol('priest'),
    readCol('admins'),
    readCol('dev'),
    readCol('DEV')
  ]);

  const report = reconcileAuthAndFirestore({
    authUsers,
    usersDocs,
    roleCollections: { students, graduates, servants, priest, admins, dev, DEV }
  });

  const outDir = path.resolve('backup-data');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `auth_firestore_audit_${Date.now()}.json`);
  fs.writeFileSync(outPath, JSON.stringify({ projectId: PROJECT_ID, ...report }, null, 2));

  console.log(`✅ Read-only Auth/Firestore audit completed for ${PROJECT_ID}`);
  console.log(`   Auth Users: ${report.totals.authUsers} | Firestore users: ${report.totals.usersDocs}`);
  console.log(`   Healthy: ${report.totals.healthyAccounts} | Findings: ${report.totals.findings}`);
  console.log(`   Primary Developer Protected: ${report.primaryDeveloperProtected}`);
  console.log(`   Report saved: ${outPath}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli().catch((err) => {
    console.error('❌ Audit failed:', err.message);
    process.exit(1);
  });
}
