/* ترحيل حقل الكتاب إلى السجلات القائمة: الحضور وأعمال السنة والامتحانات والنوتة.
   الكتاب يُقرأ من دليل الترمات (settings.termCatalog) لا من رقم مكتوب، فالسجل
   يأخذ كتاب ترمه. القواعد تقرأ هذا الحقل لتُثبت استعلام الخادم، والاستعلام لا
   يطلب سجلًا بلا كتاب، فالسجلات القديمة تحتاج هذا الترحيل مرة واحدة.

   التشغيل افتراضيًا «قراءة فقط» ويطبع ما سيتغير. الكتابة تحتاج APPLY=1.
   لا يُشغَّل من داخل التطبيق ولا من المتصفح: يحتاج بيانات اعتماد المشرف. */
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from './project-id.mjs';

const confirmProject = process.env.FIREBASE_PROJECT_CONFIRM?.trim();
const actorUid = process.env.FIREBASE_ACTOR_UID?.trim();
const apply = process.env.APPLY === '1';
const collections = ['attendance', 'evaluations', 'exams', 'visitation_notes'];

if (confirmProject !== PROJECT_ID) {
  throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID} to confirm target project.`);
}
/* القراءة فقط لا تحتاج حسابًا: صاحب المشروع يقرأ. الكتابة تحتاج مطوّرًا نشطًا،
   ويُبحث عنه تلقائيًا إن لم يُذكر، فلا يبقى في الأمر ما يُملأ باليد. */

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const db = getFirestore(app);

async function resolveActor() {
  if (actorUid) {
    const snap = await db.doc(`users/${actorUid}`).get();
    const data = snap.exists ? snap.data() : null;
    if (!data || data.active !== true || !['dev', 'developer'].includes(String(data.role || '').toLowerCase())) {
      throw new Error('الحساب المذكور في FIREBASE_ACTOR_UID ليس مطوّرًا نشطًا.');
    }
    return { uid: actorUid, name: data.name || '' };
  }
  const users = await db.collection('users').get();
  const found = users.docs.find(entry => {
    const data = entry.data() || {};
    return data.active === true && ['dev', 'developer'].includes(String(data.role || '').toLowerCase());
  });
  if (!found) throw new Error('لا يوجد حساب مطوّر نشط في users: الكتابة تحتاج مطوّرًا.');
  return { uid: found.id, name: (found.data() || {}).name || '' };
}

if (apply) {
  const actor = await resolveActor();
  console.log(`الكتابة باسم المطوّر: ${actor.name || '(بلا اسم)'} — ${actor.uid}`);
}

const settingsSnap = await db.doc('settings/main').get();
const catalog = settingsSnap.exists && Array.isArray(settingsSnap.data().termCatalog) ? settingsSnap.data().termCatalog : [];
const bookByTerm = new Map();
catalog.forEach(term => {
  if (term && term.id && term.studyBook) bookByTerm.set(String(term.id), String(term.studyBook));
});
if (!bookByTerm.size) {
  throw new Error('settings/main.termCatalog لا يحمل studyBook لأي ترم: راجع دليل الترمات قبل الترحيل.');
}
console.log(`ترمات معروفة بكتابها: ${bookByTerm.size}`);

let planned = 0;
let unknownTerm = 0;
let alreadyHas = 0;

for (const name of collections) {
  const snap = await db.collection(name).get();
  let pending = [];
  snap.docs.forEach(entry => {
    const data = entry.data() || {};
    if (data.book) { alreadyHas += 1; return; }
    const book = bookByTerm.get(String(data.termId || ''));
    if (!book) { unknownTerm += 1; return; }
    pending.push({ ref: entry.ref, book });
  });
  planned += pending.length;
  console.log(`${name}: ${snap.size} مستندًا، يحتاج ترحيلًا ${pending.length}`);
  if (!apply || !pending.length) continue;
  for (let index = 0; index < pending.length; index += 400) {
    const batch = db.batch();
    pending.slice(index, index + 400).forEach(item => batch.set(item.ref, { book: item.book }, { merge: true }));
    await batch.commit();
  }
  console.log(`${name}: كُتب ${pending.length}`);
}

console.log(`الإجمالي: ${planned} سجلًا يحتاج كتابًا، ${alreadyHas} يحمله بالفعل، ${unknownTerm} بلا ترم معروف في الدليل.`);
if (!apply) console.log('قراءة فقط. أعد التشغيل بـ APPLY=1 لكتابة الحقل.');
if (unknownTerm) console.log('السجلات بلا ترم معروف تبقى كما هي: القاعدة تقبلها، والاستعلام المقيّد لا يطلبها.');
