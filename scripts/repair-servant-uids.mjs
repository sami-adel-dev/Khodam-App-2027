// repair-servant-uids.mjs
// يطابق كل خادم إعداد خدام في مجموعة servants بحساب Authentication عبر البريد الإلكتروني،
// ويصحح حقل uid إذا كان يحتوي على UID المسؤول الذي أنشأه بدلاً من UID خادم إعداد خدام.
// لا يحذف ولا يستبدل أي بيانات أخرى.

import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

import { PROJECT_ID } from './project-id.mjs';
if (process.env.FIREBASE_PROJECT_CONFIRM?.trim() !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm the target project.`);
}

const app = initializeApp({
  credential: applicationDefault(),
  projectId: PROJECT_ID
});
const db = getFirestore(app);
const auth = getAuth(app);

async function main() {
  const snap = await db.collection('servants').get();
  const servants = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  console.log(`\n📋 عدد الخدام في قاعدة البيانات: ${servants.length}\n`);

  const report = [];
  for (const s of servants) {
    const email = String(s.email || '').trim().toLowerCase();
    if (!email) {
      report.push({ id: s.id, name: s.name, email, status: 'SKIP', note: 'لا يوجد بريد إلكتروني' });
      continue;
    }
    let authUser;
    try {
      authUser = await auth.getUserByEmail(email);
    } catch {
      report.push({ id: s.id, name: s.name, email, status: 'MISSING_AUTH', note: 'لا يوجد حساب Authentication بهذا البريد' });
      continue;
    }
    const currentUid = String(s.uid || '');
    const correctUid = authUser.uid;
    if (currentUid === correctUid) {
      report.push({ id: s.id, name: s.name, email, status: 'OK', currentUid, correctUid });
      continue;
    }
    // تصحيح uid فقط
    await db.collection('servants').doc(s.id).update({ uid: correctUid, updatedAt: new Date().toISOString() });
    report.push({ id: s.id, name: s.name, email, status: 'FIXED', oldUid: currentUid, newUid: correctUid });
  }

  console.log('─── تقرير الإصلاح ───');
  for (const r of report) {
    const tag = r.status === 'OK' ? '✅' : r.status === 'FIXED' ? '🔧' : r.status === 'MISSING_AUTH' ? '⚠️' : '⏭️';
    console.log(`${tag} [${r.status}] ${r.name || r.id} <${r.email}>`);
    if (r.status === 'FIXED') console.log(`   ${r.oldUid || '(فارغ)'} → ${r.newUid}`);
    if (r.note) console.log(`   ${r.note}`);
  }
  const fixed = report.filter(r => r.status === 'FIXED').length;
  const ok = report.filter(r => r.status === 'OK').length;
  const missing = report.filter(r => r.status === 'MISSING_AUTH').length;
  console.log(`\n📊 الإجمالي: ${report.length} | صحيح: ${ok} | تم الإصلاح: ${fixed} | بدون حساب Auth: ${missing}`);
  process.exit(0);
}

main().catch(e => { console.error('❌ فشل الإصلاح:', e.message); process.exit(1); });
