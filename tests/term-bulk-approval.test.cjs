/* الاعتماد الجماعي لنتائج الترم: نفس بوابة الاعتماد الفردي، ومن ترفضه البوابة
   يُتخطى ويُسمّى بسببه — لا يُعتمد صامتًا ولا يوقف الدفعة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/modules/term-performance.js'), 'utf8');

function boot(options = {}) {
  const sandbox = {
    console, Date, Math, JSON, Set, Map, Number, String, Array, Object, Promise, RegExp, isNaN, parseFloat, parseInt,
    State: { currentUser: options.user || { type: 'admin', data: { uid: 'u1', name: 'الأب', role: 'priest' } } },
    AppData: { students: options.students || [], settings: {} }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'term-performance' });
  vm.runInContext(`globalThis.ResultEngine = ${JSON.stringify({}).length ? '' : ''}
    globalThis.__staleness = ${JSON.stringify(options.staleness || {})};
    globalThis.ResultEngine = {
      canApprove: () => true,
      isFinalApprover: () => ${options.finalApprover === false ? 'false' : 'true'},
      staleness: (student) => __staleness[String(student.id)] || { hasRecord: false }
    };
    globalThis.termApprovalCheck = termApprovalCheck;
  `, sandbox);
  return sandbox;
}
const check = (ctx, studentId) => JSON.parse(vm.runInContext(
  `JSON.stringify(termApprovalCheck({ id: ${JSON.stringify(studentId)} }, 'T2'))`, ctx));

const base = { resultStatus: 'under_review', verdictKey: 'passed', sections: { spiritual: { pendingMonths: [] }, exams: { subjects: [] } } };

test('a computed unreviewed record is approvable preliminarily and carries the failed subjects', () => {
  const ctx = boot({
    finalApprover: false,
    staleness: {
      S1: { hasRecord: true, stale: false, saved: { ...base, sections: { spiritual: { pendingMonths: [] }, exams: { subjects: [
        { subject: 'bible', status: 'passed' }, { subject: 'coptic', status: 'failed' }
      ] } } } }
    }
  });
  const result = check(ctx, 'S1');
  assert.equal(result.ok, true);
  assert.equal(result.finalStage, false);
  assert.equal(result.resultState, 'NOT_REVIEWED');
  assert.deepEqual(result.carried, ['coptic'], 'المواد تحت الحد تُحمَّل كما في الاعتماد الفردي');
});

test('the final approver cannot approve an unreviewed result through the bulk gate', () => {
  const ctx = boot({
    staleness: { S1: { hasRecord: true, stale: false, saved: { ...base } } }
  });
  const result = check(ctx, 'S1');
  assert.equal(result.ok, false);
  assert.match(result.reason, /NOT_REVIEWED/);
});

test('every gate the individual path refuses also refuses bulk', () => {
  const ctx = boot({
    finalApprover: false,
    staleness: {
      NO_RECORD: { hasRecord: false },
      DONE: { hasRecord: true, stale: false, saved: { ...base, resultStatus: 'approved' } },
      PRELIM: { hasRecord: true, stale: false, saved: { ...base, resultStatus: 'pending_approval' } },
      STALE: { hasRecord: true, stale: true, saved: { ...base } },
      MONTHS: { hasRecord: true, stale: false, saved: { ...base, verdictKey: 'pending', sections: { spiritual: { pendingMonths: ['يناير', 'فبراير'] }, exams: { subjects: [] } } } }
    }
  });
  assert.match(check(ctx, 'NO_RECORD').reason, /لا توجد نتيجة/);
  assert.match(check(ctx, 'DONE').reason, /معتمدة بالفعل/);
  assert.match(check(ctx, 'PRELIM').reason, /تنتظر الأب الكاهن/);
  assert.match(check(ctx, 'STALE').reason, /أعد الاحتساب/);
  assert.match(check(ctx, 'MONTHS').reason, /2 شهر بلا تسجيل/);
  ['NO_RECORD', 'DONE', 'PRELIM', 'STALE', 'MONTHS'].forEach(id => assert.equal(check(ctx, id).ok, false, id));
});

test('the final approver may approve a preliminary record', () => {
  const ctx = boot({
    staleness: { P: { hasRecord: true, stale: false, saved: { ...base, resultStatus: 'pending_approval' } } }
  });
  assert.equal(check(ctx, 'P').ok, true);
});

test('bulk confirm re-checks every student and reports what it skipped', () => {
  assert.ok(source.includes('async function confirmBulkApproveTermResults()'), 'مسار التأكيد موجود');
  assert.ok(source.includes('const check = termApprovalCheck(student, plan.termId, user);'), 'فحص ثانٍ قبل كل كتابة');
  assert.ok(source.includes("skipped.push({ name: item.name, reason: check.reason });"), 'المتخطى يُسجَّل بسببه');
  assert.ok(source.includes('State.bulkApprovalPlan'), 'خطة معلنة قبل التأكيد');
  assert.ok(source.includes('${approved.length}') && source.includes('${skipped.length}'), 'ملخص بالنهايات الثلاثة');
});

test('the roster row offers an approve action only when the gate accepts', () => {
  assert.ok(source.includes("const rowApproval = canApproveRows ? termApprovalCheck(student, selected, currentUserForRows()) : { ok: false };"));
  assert.ok(source.includes('${rowApproval.ok ? UI.iconAction({ name: \'approve\''));
  assert.ok(source.includes("onClick: `approveStudentTermResult("), 'الزر الفردي يفتح نفس مسار الاعتماد الفردي');
});
