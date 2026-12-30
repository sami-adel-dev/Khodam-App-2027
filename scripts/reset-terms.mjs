#!/usr/bin/env node
/* ============================================================
   تصفير الترمات على مشروع الإعداد الحالي (الرقم من البيئة، لا من الكود).

   السكربت ده للأدمن اللي على جهازه: بيشتغل بصلاحياته (Application Default
   Credentials) مش من المتصفح، لأن التصفير عملية لا رجعة فيها ومحتاجة قراءة
   كل المستندات قبل الحذف.

   السلوك الافتراضي: قراءة فقط. بيعمل جرد كامل — كل مجموعة وعدد مستنداتها،
   وكل مستند فيه معرّف من معرّفي الترم، وقائمة اليتامى — وبعدين يقف.
   الحذف مش بيحصل غير بـ --apply ومع سلسلة تأكيد فيها اسم المشروع.

   الأوضاع:
     --apply --confirm=<project>:terms   حذف الترمين وإعداداتهما وكل سجل ترمي،
                                          والدارسون يفضلوا (وبنقول كل دارس هيفضل
                                          بإيه في academicTerms).
     --apply --confirm=<project>:full --wipe-students
                                          نفس الحاجة + حذف الدارسين وكل ما يتعلق
                                          بيهم. مسح الدارسين علم منفصل ما ينفعش
                                          يتجمع مع الوضع الافتراضي بالغلط.
     --delete-auth (مع الوضع full فقط)     حذف حسابات الدخول (Auth) للدارسين
                                          المحذوفين، وإلا إعادة الاستيراد بنفس
                                          الإيميلات هتترفض.

   اللي السكربت ما بيلمسوش أبدًا: settings.academicStructure.batches غير شيل
   معرّفي الترم منها، والحسابات والصلاحيات وحسابات الأب الكاهن والمطوّر.
   ============================================================ */
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';
import { DEFAULT_TERMS, buildPlan, referencesTerm } from './reset-terms-plan.mjs';

/* ---------- الجرد من Firestore ---------- */
const MAX_DOCS = Number(process.env.RESET_MAX_DOCS || 20000);

async function readAll(db) {
  const docs = [];
  const collections = await db.listCollections();
  for (const collection of collections) {
    const snapshot = await collection.get();
    snapshot.forEach(doc => {
      if (docs.length >= MAX_DOCS) return;
      docs.push({ path: doc.ref.path, collection: collection.id, id: doc.id, data: doc.data() || {} });
      /* مجموعات فرعية: تُقرأ بنفس الشكل */
    });
    /* المستندات اللي جواها مجموعات فرعية */
    for (const doc of snapshot.docs) {
      const sub = await doc.ref.listCollections();
      for (const child of sub) {
        const childSnapshot = await child.get();
        childSnapshot.forEach(item => {
          if (docs.length >= MAX_DOCS) return;
          docs.push({ path: item.ref.path, collection: `${collection.id}/${doc.id}/${child.id}`, id: item.id, data: item.data() || {} });
        });
      }
    }
  }
  return docs;
}

function printInventory(plan) {
  const line = '─'.repeat(64);
  const head = title => { console.log(line); console.log(title); console.log(line); };
  head(`جرد قبل أي حذف — مشروع ${PROJECT_ID} — الوضع: ${plan.mode === 'full' ? 'full (مع مسح الدارسين)' : 'terms فقط'}`);
  console.log('الترمات المستهدفة:', plan.terms.join(' , '));
  console.log('الترم النشط دلوقتي:', plan.settingsPatch.before.activeTermId || '(فاضي)');
  console.log('ترمات التقويم:', plan.settingsPatch.before.termCatalog.join(' , ') || '(مفيش)');
  console.log('');

  /* ---------- المرحلة ١: الترمات ---------- */
  head('المرحلة ١ — الترمات');
  plan.stages.terms.forEach(item => {
    if (item.kind === 'term') console.log(`  يحذف الترم ${item.id}${item.studyBook ? ` (${item.studyBook})` : ''} من تقويم الترمات`);
    if (item.kind === 'activeTermId') console.log(`  يفرّغ settings.activeTermId (كان ${item.id})`);
    if (item.kind === 'batchStrip') console.log(`  الدفعة ${item.id}: يشيل المعرّف ${item.removes.join(', ')} ويسيب الدفعة نفسها`);
  });
  console.log('  بعد المرحلة: ترمات التقويم =', plan.settingsPatch.after.termCatalog.join(' , ') || '(فاضي)');
  console.log('');

  /* ---------- المرحلة ٢: إعدادات الترم وسياساته وسجلاته ---------- */
  head('المرحلة ٢ — إعدادات الترم وسياساته وسجلاته');
  const group = list => list.reduce((out, item) => { out[item.collection] = (out[item.collection] || 0) + 1; return out; }, {});
  const settingsGroup = group(plan.stages.termSettings);
  const recordsGroup = group(plan.stages.records);
  console.log('  إصدارات إعدادات الترم واعتماداتها:', Object.keys(settingsGroup).length ? Object.entries(settingsGroup).map(([k, v]) => `${k}: ${v}`).join(' · ') : '(مفيش)');
  console.log('  سجلات الترم (حضور، تقييمات، امتحانات، جداول، نوتة):', Object.keys(recordsGroup).length ? Object.entries(recordsGroup).map(([k, v]) => `${k}: ${v}`).join(' · ') : '(مفيش)');
  console.log('  ملاحظة: سياسات الترم نفسها محفوظة داخل مستند إعدادات الترم (termSettings)، فبتتشال معه.');
  console.log('');

  /* ---------- المرحلة ٣: الدارسون والاستيراد ---------- */
  head('المرحلة ٣ — الدارسون والاستيراد');
  console.log('  دارسون عندهم سطور على الترمين:', plan.students.filter(item => item.dropped.length).length, 'من', plan.students.length);
  plan.students.filter(item => item.dropped.length).slice(0, 15).forEach(item =>
    console.log(`   · ${item.name || item.id}: ${item.termsBefore} سطر → ${item.termsAfter} (يتشال: ${item.dropped.join(', ')}؛ يفضل: ${item.keptTermIds.join(', ') || 'مفيش'})`));
  if (plan.students.filter(item => item.dropped.length).length > 15) console.log('   … والباقي زياده');
  console.log('  كودات الدارسين الموجودة في القاعدة:', plan.importReadiness.existingStudentCodes);
  console.log('  حسابات الدخول للدارسين:', plan.importReadiness.accounts, plan.wipeStudents ? '(ستُحذف مع الوضع full)' : '(تبقى)');
  console.log('  الاستيراد بعد التصفير:', plan.importReadiness.collisionNote);
  console.log('');

  /* ---------- الحسابات ---------- */
  head('الحسابات — تُقرأ ولا تُلمس');
  console.log('  حسابات دارسين:', plan.auth.students.length, plan.auth.students.slice(0, 5).map(user => user.email || user.uid).join(', ') || '');
  console.log('  حسابات إدارية وخدّام (تبقى كما هي):', plan.auth.staff.length, plan.auth.staff.slice(0, 6).map(user => user.email || user.uid).join(', ') || '');
  if (plan.auth.unknown.length) console.log('  حسابات بلا مستند مطابق (تُعرض فقط):', plan.auth.unknown.length);
  console.log('');

  /* ---------- ما لا يُحذف ---------- */
  head('مستندات فيها معرّف ترم ولم تُصنَّف للحذف (مراجعة فقط)');
  if (!plan.reportOnly.length) console.log('  (مفيش)');
  plan.reportOnly.slice(0, 10).forEach(item => console.log(`  · ${item.path} (${item.how})`));
  if (plan.reportOnly.length > 10) console.log(`  … و${plan.reportOnly.length - 10} غيرهم`);
  console.log('');

  head('يتامى — مستندات بتشير لترم غير موجود في التقويم');
  if (!plan.orphans.length) console.log('  (مفيش)');
  plan.orphans.slice(0, 10).forEach(item => console.log(`  · ${item.path} → ${item.missingTermId}`));
  if (plan.orphans.length > 10) console.log(`  … و${plan.orphans.length - 10} غيرهم`);
  console.log('');
  console.log(line);
}

/* ---------- التنفيذ ---------- */
async function deletePaths(db, paths) {
  let removed = 0;
  for (let index = 0; index < paths.length; index += 400) {
    const chunk = paths.slice(index, index + 400);
    const batch = db.batch();
    chunk.forEach(path => batch.delete(db.doc(path)));
    await batch.commit();
    removed += chunk.length;
    console.log(`  حُذف ${removed}/${paths.length}`);
  }
  return removed;
}

async function applyPlan(db, plan) {
  if (plan.deleteDocs.length) {
    console.log('حذف السجلات…');
    await deletePaths(db, plan.deleteDocs.map(item => item.path));
  }
  console.log('تحديث settings/main…');
  await db.doc('settings/main').set({
    termCatalog: plan.settingsPatch.termCatalog,
    academicStructure: plan.settingsPatch.academicStructure,
    activeTermId: plan.settingsPatch.activeTermId
  }, { merge: true });
}

async function main() {
  const argv = process.argv.slice(2);
  const flag = name => argv.includes(`--${name}`);
  const value = name => {
    const found = argv.find(item => item.startsWith(`--${name}=`));
    return found ? found.slice(name.length + 3) : '';
  };

  /* لا رقم مشروع في الكود: السكربت يقرأه من البيئة، والتأكيد يفرض كتابته صريحًا */
  const confirmProject = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
  if (confirmProject !== PROJECT_ID) throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID}.`);

  const terms = value('terms') ? value('terms').split(',').map(item => item.trim()).filter(Boolean) : DEFAULT_TERMS;
  const apply = flag('apply');
  const wipeStudents = flag('wipe-students');
  const deleteAuth = flag('delete-auth');
  const confirm = value('confirm');
  const mode = wipeStudents ? 'full' : 'terms';

  if (apply) {
    const expected = `${PROJECT_ID}:${mode}`;
    if (confirm !== expected) throw new Error(`للتأكيد اكتب --confirm=${expected} (وضع ${mode}).`);
  }
  if (wipeStudents && !apply) throw new Error('--wipe-students يُستخدم مع --apply و--confirm فقط.');
  if (deleteAuth && !wipeStudents) throw new Error('--delete-auth يُستخدم مع --wipe-students فقط.');

  const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore(app);

  console.log('قراءة الجرد…');
  const settingsSnap = await db.doc('settings/main').get();
  const settings = settingsSnap.exists ? settingsSnap.data() : {};
  const docs = await readAll(db);
  console.log(`قُرئ ${docs.length} مستند.`);

  const auth = getAuth(app);
  const authUsers = [];
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    page.users.forEach(user => authUsers.push({ uid: user.uid, email: user.email || '', disabled: Boolean(user.disabled) }));
    pageToken = page.pageToken;
  } while (pageToken);
  console.log(`قُرئ ${authUsers.length} حساب دخول.`);

  const plan = buildPlan({ settings, docs }, { terms, mode, wipeStudents, authUsers });
  printInventory(plan);

  if (!apply) {
    console.log('وضع القراءة فقط — مفيش أي حذف. للتنفيذ:');
    console.log(`  npm run reset:terms -- --apply --confirm=${PROJECT_ID}:${mode}${wipeStudents ? ' --wipe-students' : ''}`);
    return;
  }

  await applyPlan(db, plan);

  if (deleteAuth && plan.authUids.length) {
    console.log('حذف حسابات الدخول للدارسين…');
    for (const uid of plan.authUids) {
      try { await auth.deleteUser(uid); } catch (error) { console.log(`  تعذّر حذف ${uid}: ${error.code || error.message}`); }
    }
  }

  /* ملخص بعد التنفيذ: يُقرأ من القاعدة مرة أخرى، لا من الذاكرة */
  const afterSettings = (await db.doc('settings/main').get()).data() || {};
  const afterDocs = await readAll(db);
  const remaining = {};
  afterDocs.forEach(doc => {
    if (referencesTerm(doc, plan.terms).hit) remaining[doc.collection] = (remaining[doc.collection] || 0) + 1;
  });
  console.log('─'.repeat(64));
  console.log('بعد التنفيذ:');
  console.log('  ترمات التقويم:', (afterSettings.termCatalog || []).map(term => term.id).join(' , ') || '(فاضي)');
  console.log('  الترم النشط:', afterSettings.activeTermId || '(فاضي)');
  console.log('  مستندات لسه بتشير للترمين:', Object.keys(remaining).length ? JSON.stringify(remaining) : 'ولا واحد');
  console.log('  عدد المستندات الكلي:', afterDocs.length, `(كان ${docs.length})`);
  console.log('─'.repeat(64));
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('فشل:', error?.message || error);
    process.exit(1);
  });
}
