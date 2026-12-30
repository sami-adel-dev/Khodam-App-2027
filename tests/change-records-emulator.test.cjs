/* إثبات كتابة سجل التغيير على المحاكي، بالقواعد مفعّلة: قرار الأب الكاهن
   على طلب اعتماد نوتة شهرية يجب أن يترك مستندًا في changeRecords بالشكل
   الذي يقرأه الجدول — لا أن يُكتب في مجموعة أخرى ولا أن يُرفض بصمت. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {
  initializeTestEnvironment,
  assertSucceeds
} = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, collection, query, orderBy, limit, setDoc, updateDoc,
  writeBatch, serverTimestamp, Timestamp
} = require('firebase/firestore');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');
const projectId = 'demo-khodam-change-records';
let testEnv;

const now = Date.now();

/* المحاكي غير قائم؟ الملف يتخطى نفسه بسطر واضح بدل ما يرمي عشرات الاختبارات
   برسالة 500 UNKNOWN. تشغيله الصحيح: npm run test:rules (أو emulators:exec). */
const http = require('node:http');
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

/* الحارس مستقل جوه كل ملف: بيتشغّل لو الملف اتشغّل لوحده بـ`node --test` بلا
   runner وبلا npm script. منفذ مفتوح مش معناه محاكي Firestore — أي خدمة تانية
   على نفس المنفذ بتخلي الاختبارات تفشل بـ500 UNKNOWN — فالسؤال لمحاكي
   Firestore نفسه: الجذر بيرد «Ok»، وواجهة Firestore REST بترد JSON. */
function askEmulator(host, path, timeoutMs) {
  const [hostname, rawPort] = String(host).split(':');
  const port = Number(rawPort) || 8080;
  return new Promise(resolve => {
    /* agent:false وConnection:close — سوكيت محتجزر بيخلّي العملية تستنى بعد الاختبارات */
    const request = http.get({ host: hostname || '127.0.0.1', port, path, timeout: timeoutMs, agent: false, headers: { Connection: 'close' } }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { if (body.length < 2000) body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    });
    request.on('error', () => resolve(null));
    request.on('timeout', () => { request.destroy(); resolve(null); });
  });
}

async function emulatorReachable(host, timeoutMs = 2500) {
  const root = await askEmulator(host, '/', timeoutMs);
  if (root && root.status === 200 && /^ok\b/i.test(String(root.body).trim())) return true;
  /* محاكي بإصدار بيرد غير «Ok» على الجذر: نسأل واجهة Firestore REST نفسها */
  const rest = await askEmulator(host, `/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`, timeoutMs);
  if (!rest) return false;
  const body = String(rest.body || '').trim();
  const jsonShaped = body.startsWith('{') || body.startsWith('[');
  return jsonShaped && [200, 400, 403, 404].includes(rest.status);
}

let emulatorReady = false;
const emulatorSkip = () => `محاكي Firestore غير متاح على ${EMULATOR_HOST} — شغّل npm run test:rules`;
/* كل اختبار هنا محتاج المحاكي: لو مش قايم يُعلَّم متخطّى لا فاشل */
const emuTest = (name, fn) => test(name, async t => {
  if (!emulatorReady) { t.skip(emulatorSkip()); return; }
  return fn(t);
});

test.before(async () => {
  emulatorReady = await emulatorReachable(EMULATOR_HOST);
  if (!emulatorReady) { console.log(`# SKIP ${emulatorSkip()}`); return; }
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: read('firebase/firestore.rules') }
  });
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, 'users/priest'), { uid: 'priest', active: true, accountStatus: 'active', role: 'priest', name: 'الأب الكاهن' });
    batch.set(doc(db, 'priest/priest'), { role: 'priest', uid: 'priest', active: true, accountStatus: 'active', archived: false });
    batch.set(doc(db, 'users/service-manager'), { uid: 'service-manager', active: true, accountStatus: 'active', role: 'service_manager', name: 'أمين الخدمة' });
    batch.set(doc(db, 'admins/service-manager'), { uid: 'service-manager', role: 'service_manager', active: true, accountStatus: 'active', archived: false });
    batch.set(doc(db, 'students/s1'), { id: 's1', name: 'مينا', classGroup: 'السنة الأولى', status: 'نشط', email: 'a@example.com' });
    batch.set(doc(db, 'visitation_notes/n1'), { studentId: 's1', reviewStatus: 'draft', type: 'spiritualDaily', noteDate: '2026-12-03' });
    batch.set(doc(db, 'visitation_notes/n2'), { studentId: 's1', reviewStatus: 'draft', type: 'spiritualDaily', noteDate: '2026-12-04' });
    batch.set(doc(db, 'approvalRequests/req1'), {
      id: 'req1', operationType: 'spiritual_note_monthly', operationLabel: 'اعتماد النوتة الروحية',
      requesterUid: 'service-manager', requesterName: 'أمين الخدمة', status: 'submitted',
      approvalPath: 'two_stage', submittedHash: 'hash-1',
      payloadSnapshot: { studentId: 's1', studentName: 'مينا', month: '2026-12', noteIds: ['n1'] },
      targetRef: { collection: 'visitation_notes', studentId: 's1', month: '2026-12' }
    });
    await batch.commit();
  });
});

test.after(async () => { await testEnv?.cleanup(); });

function bootAsPriest() {
  const db = testEnv.authenticatedContext('priest').firestore();
  const AppData = {
    students: [{ id: 's1', name: 'مينا', classGroup: 'السنة الأولى' }],
    visitationNotes: [{ id: 'n1', studentId: 's1', type: 'spiritualDaily', noteDate: '2026-12-03', reviewStatus: 'draft' }],
    approvalRequests: [{
      id: 'req1', operationType: 'spiritual_note_monthly', operationLabel: 'اعتماد النوتة الروحية',
      requesterUid: 'service-manager', requesterName: 'أمين الخدمة', status: 'submitted',
      approvalPath: 'two_stage', submittedHash: 'hash-1',
      payloadSnapshot: { studentId: 's1', studentName: 'مينا', month: '2026-12', noteIds: ['n1'] },
      targetRef: { collection: 'visitation_notes', studentId: 's1', month: '2026-12' }
    }],
    approvalHistory: [], notifications: [], sensitiveAuditLogs: []
  };
  const DB = {
    updateVisitationNote: (id, updates) => updateDoc(doc(db, 'visitation_notes', id), updates)
  };
  /* تُقيَّم الخدمات في عالم العقدة نفسه (لا vm): كائنات vm لا يقبلها SDK */
  Object.assign(globalThis, {
    db, doc, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp,
    collection, getDoc, getDocs, query, orderBy, limit,
    AppData, DB,
    Helpers: {
      escapeHtml: v => String(v ?? ''),
      isFatherPriest: s => String(s?.role || '').toLowerCase() === 'priest'
    },
    AuthorizationEngine: { hasFinalApproval: () => false }
  });
  const loaded = new Function(`
    ${read('public/js/services/change-record.service.js')}
    ${read('public/js/services/approval-center.service.js')}
    return { ChangeRecord, ApprovalCenter };
  `)();
  return { ApprovalCenter: loaded.ApprovalCenter, AppData, db };
}

const priest = { type: 'priest', data: { uid: 'priest', name: 'الأب الكاهن', role: 'priest' } };

emuTest('approving a monthly note request leaves a change record with who, when, what and why', async () => {
  const { ApprovalCenter, db } = bootAsPriest();
  ApprovalCenter.reviewRequest({ requestId: 'req1', actor: priest, decision: 'approved', reason: 'الشهر مكتمل' });
  await ApprovalCenter.whenSaved('req1');

  /* يُقرأ بسياق مرفوع الصلاحية: لا يعتمد على قاعدة القراءة */
  let records = [];
  await testEnv.withSecurityRulesDisabled(async context => {
    const adminDb = context.firestore();
    const snap = await getDocs(query(collection(adminDb, 'changeRecords'), orderBy('at', 'desc'), limit(10)));
    records = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  });

  const mine = records.filter(item => item.requestId === 'req1');
  assert.equal(mine.length, 1, 'سجل واحد لهذا الطلب، لا أكثر');
  const record = mine[0];
  assert.equal(record.actorUid, 'priest', 'من غيّر');
  assert.equal(record.actorName, 'الأب الكاهن', 'باسمه');
  assert.equal(record.actorRole, 'priest', 'ودوره');
  assert.ok(record.at, 'ومتى');
  assert.equal(record.area, 'spiritual_note_monthly', 'المجال');
  assert.equal(record.path, 'approved', 'المسار: بعد اعتماد طلب');
  assert.equal(record.requestId, 'req1', 'مربوط بالطلب');
  assert.equal(record.target.docId, 's1', 'الهدف');
  assert.ok(Array.isArray(record.steps) && record.steps.length === 1, 'خطوة واحدة للنت');
  assert.equal(record.steps[0].before, 'draft');
  assert.equal(record.steps[0].after, 'approved');
  assert.equal(record.reason, 'الشهر مكتمل', 'والسبب');

  /* والنت نفسها تغيّرت في القاعدة */
  let note = null;
  await testEnv.withSecurityRulesDisabled(async context => {
    const snap = await getDoc(doc(context.firestore(), 'visitation_notes/n1'));
    note = snap.data();
  });
  assert.equal(note.reviewStatus, 'approved');
});

emuTest('the record is written under the deployed rules, not only in memory', async () => {
  let records = 0;
  await testEnv.withSecurityRulesDisabled(async context => {
    const snap = await getDocs(collection(context.firestore(), 'changeRecords'));
    records = snap.size;
  });
  assert.ok(records >= 1, 'المجموعة تحتوي مستندًا حقيقيًا بعد القرار');
});

/* الطريق المباشر: الأب الكاهن يصحّح نوتة بلا طلب. الأثر والسجل في دفعة واحدة
   بالقواعد المفعّلة — إن رُفض السجل رُفض التصحيح، فلا تصحيح بلا سجل. */
emuTest('a direct priest correction writes its record in the same batch as the effect', async () => {
  const db = testEnv.authenticatedContext('priest').firestore();
  const batch = writeBatch(db);
  batch.update(doc(db, 'visitation_notes/n2'), { reviewStatus: 'approved', reviewedBy: 'الأب الكاهن' });
  const loaded = new Function(`
    ${read('public/js/services/change-record.service.js')}
    return { ChangeRecord };
  `)();
  Object.assign(globalThis, { db, doc, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp });
  const built = loaded.ChangeRecord.appendTo(batch, {
    area: 'spiritual_note_daily',
    path: 'direct',
    reason: 'تصحيح مباشر',
    target: { collection: 'visitation_notes', docId: 'n2', label: 'مينا — نوتة' },
    steps: [{ field: 'reviewStatus', before: 'draft', after: 'approved' }]
  }, { type: 'priest', data: { uid: 'priest', name: 'الأب الكاهن', role: 'priest' } });
  await assertSucceeds(batch.commit());

  let docData = null;
  await testEnv.withSecurityRulesDisabled(async context => {
    const snap = await getDoc(doc(context.firestore(), 'changeRecords', built.id));
    docData = snap.data();
  });
  assert.ok(docData, 'السجل وصل مع الأثر في الدفعة نفسها');
  assert.equal(docData.actorUid, 'priest');
  assert.equal(docData.path, 'direct');
  assert.equal(docData.requestId, null);
});
