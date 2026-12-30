/* خطة تصفير الترمات: تُختبر بلا قاعدة بيانات — الجرد نفسه هو المدخل.
   الهدف: الترم والترم فقط يتشالوا في الوضع الافتراضي، والدارس يفضل،
   والدفعات ما تتلمسش غير شيل معرّف الترم، والحسابات برّه الخطة. */
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

/* الاستيراد الديناميكي لازم URL من نوع file://: على ويندوز المسار الخام
   (C:\...) يترمي بـERR_UNSUPPORTED_ESM_URL_SCHEME. */
const scriptUrl = pathToFileURL(path.resolve(__dirname, '..', 'scripts/reset-terms-plan.mjs')).href;
const TERMS = ['batch:1790399856575', 'legacy:2026/2027'];

const inventory = () => ({
  settings: {
    activeTermId: TERMS[1],
    termCatalog: [
      { id: TERMS[0], studyBook: 'الكتاب الثاني', termLabel: 'الترم الثاني', academicYear: '2026/2027' },
      { id: TERMS[1], studyBook: 'الكتاب الرابع', termLabel: 'الترم الثاني', academicYear: '2026/2027' },
      { id: 'old:2025/2026', studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', academicYear: '2025/2026' }
    ],
    academicStructure: {
      batches: [
        { id: 'batch_1', termIds: [TERMS[0], 'old:2025/2026'] },
        { id: 'batch_2', termIds: [TERMS[1]] }
      ]
    }
  },
  docs: [
    { path: `attendance/a1`, collection: 'attendance', id: 'a1', data: { studentId: 'S1', termId: TERMS[0], week: 1 } },
    { path: `attendance/a2`, collection: 'attendance', id: 'a2', data: { studentId: 'S2', termId: TERMS[1], week: 1 } },
    { path: `attendance/a3`, collection: 'attendance', id: 'a3', data: { studentId: 'S1', termId: 'old:2025/2026', week: 3 } },
    { path: `evaluations/e1`, collection: 'evaluations', id: 'e1', data: { studentId: 'S1', termId: TERMS[0], score: 5 } },
    { path: `exams/x1`, collection: 'exams', id: 'x1', data: { studentId: 'S2', termId: TERMS[1], score: 70 } },
    { path: `examSchedules/s1`, collection: 'examSchedules', id: 's1', data: { termId: TERMS[0], bookId: 'الكتاب الثاني' } },
    { path: `visitation_notes/n1`, collection: 'visitation_notes', id: 'n1', data: { studentId: 'S1', termId: TERMS[1], type: 'spiritualDaily' } },
    { path: `termSettings/${TERMS[0]}`, collection: 'termSettings', id: TERMS[0], data: { status: 'approved', version: 3 } },
    { path: `termSettings/${TERMS[1]}`, collection: 'termSettings', id: TERMS[1], data: { status: 'approved', version: 2 } },
    {
      path: 'students/S1', collection: 'students', id: 'S1', data: {
        name: 'دارس أول', uid: 'uid-1',
        academicTerms: [{ termId: TERMS[0], resultStatus: 'approved' }, { termId: 'old:2025/2026', resultStatus: 'approved' }]
      }
    },
    { path: 'students/S2', collection: 'students', id: 'S2', data: { name: 'دارس تاني', uid: 'uid-2', academicTerms: [{ termId: TERMS[1] }] } },
    { path: 'notifications/n9', collection: 'notifications', id: 'n9', data: { title: 'اعتماد', termId: TERMS[0] } },
    { path: 'users/u1', collection: 'users', id: 'u1', data: { name: 'أمين', role: 'service_manager' } },
    { path: 'priest/p1', collection: 'priest', id: 'p1', data: { name: 'الأب الكاهن' } },
    { path: 'attendance/a4', collection: 'attendance', id: 'a4', data: { studentId: 'S1', termId: 'ghost:2024/2025', week: 9 } }
  ]
});

test('terms-only: term records go, students stay with their rows recomputed', async () => {
  const { buildPlan } = await import(scriptUrl);
  const plan = buildPlan(inventory(), { terms: TERMS, mode: 'terms' });

  const deleted = plan.deleteDocs.map(item => item.path).sort();
  assert.deepEqual(deleted, [
    'attendance/a1', 'attendance/a2',
    `examSchedules/s1`, 'evaluations/e1', 'exams/x1',
    `termSettings/${TERMS[0]}`, `termSettings/${TERMS[1]}`, 'visitation_notes/n1'
  ].sort(), 'سجلات الترمين وإعداداتهما فقط');

  assert.ok(!deleted.includes('attendance/a3'), 'سجل ترم تاني ما يتلمسش');
  assert.ok(!deleted.includes('students/S1') && !deleted.includes('students/S2'), 'الدارسون يفضلوا في الوضع الافتراضي');
  assert.equal(plan.students.length, 2);
  const s1 = plan.students.find(item => item.id === 'S1');
  assert.equal(s1.termsBefore, 2);
  assert.equal(s1.termsAfter, 1, 'سطر الترم المحذوف يتشال من سجله');
  assert.deepEqual(s1.keptTermIds, ['old:2025/2026']);
  const s2 = plan.students.find(item => item.id === 'S2');
  assert.equal(s2.termsAfter, 0);

  assert.deepEqual(plan.settingsPatch.after.termCatalog, ['old:2025/2026'], 'التقويم يفضل بالترم التاني بس');
  assert.equal(plan.settingsPatch.after.activeTermId, '', 'الترم النشط كان واحد منهم، فيتفضى');
  assert.deepEqual(plan.settingsPatch.after.batchTerms, [
    { id: 'batch_1', termIds: ['old:2025/2026'] },
    { id: 'batch_2', termIds: [] }
  ], 'الدفعات تُشال منها المعرّفات فقط، والدفعة نفسها تفضل');

  assert.deepEqual(plan.reportOnly.map(item => item.path), ['notifications/n9'], 'الإشعارات تُعرض ولا تُحذف');
  assert.ok(!plan.deleteDocs.some(item => ['users', 'priest', 'admins', 'servants'].includes(item.collection)), 'الحسابات برّه الخطة');
  assert.deepEqual(plan.orphans.map(item => `${item.path}→${item.missingTermId}`), ['attendance/a4→ghost:2024/2025']);
});

test('full: students and everything hanging off them, with their auth uids listed', async () => {
  const { buildPlan } = await import(scriptUrl);
  const plan = buildPlan(inventory(), { terms: TERMS, mode: 'full', wipeStudents: true });
  const deleted = plan.deleteDocs.map(item => item.path);

  assert.ok(deleted.includes('students/S1') && deleted.includes('students/S2'), 'الدارسون يُحذفون في الوضع full');
  assert.ok(deleted.includes('attendance/a3'), 'وسجلاتهم على أي ترم تتشال معهم');
  assert.deepEqual(plan.authUids.sort(), ['uid-1', 'uid-2']);
  assert.ok(!deleted.some(item => item.startsWith('users/') || item.startsWith('priest/')), 'الحسابات الإدارية ما تتلمسش');
});

test('nothing is deleted without an explicit mode: the plan alone is a report', async () => {
  const { buildPlan } = await import(scriptUrl);
  const plan = buildPlan(inventory(), { terms: TERMS });
  assert.equal(plan.mode, 'terms');
  assert.equal(plan.wipeStudents, false, 'مسح الدارسين علم منفصل');
  assert.ok(plan.deleteDocs.length > 0, 'الخطة بتقول هيتشال إيه — والتنفيذ قرار تاني');
});
