/* طابور القرارات، وخطوات الدارس، وقواعد التنبيه: ثلاث وحدات نقية تُختبر وحدها. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function load(rel, name) {
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${fs.readFileSync(path.join(root, rel), 'utf8')}\nglobalThis.${name} = ${name};`, sandbox);
  return sandbox[name];
}

const plain = value => JSON.parse(JSON.stringify(value));

// ── خطوات الدارس ─────────────────────────────────────────────────────────────
test('خطوات الدارس: الحضور والنوتة وأعمال السنة تُقرأ من نفس المحرّك', () => {
  const NextSteps = load('public/js/engines/next-steps.engine.js', 'NextSteps');
  const steps = NextSteps.fromResult({
    limits: { minExamEntryPercent: 75, spiritualRequired: 80, serviceRequired: 60 },
    sections: {
      attendance: { percent: 60 },
      spiritual: { shortItems: [{ label: 'الإنجيل', percent: 50 }], pendingMonths: ['2026-12'] },
      yearWork: { percent: 40 }
    }
  });
  assert.equal(steps.length, 3);
  const keys = plain(steps.map(step => step.key));
  assert.equal(keys.includes('attendance'), true);
  assert.equal(keys.includes('coursework'), true);
  assert.equal(keys.includes('spiritual-items'), true);
  /* الأكبر فجوة أولًا: النوتة ٣٠ نقطة، الحضور ١٥، الأعمال ٢٠ → النوتة ثم الأعمال ثم الحضور */
  assert.equal(steps[0].key, 'spiritual-items');
});

test('خطوات الدارس: لا خطوات حين تستوفي الشروط، والعنوان يقولها', () => {
  const NextSteps = load('public/js/engines/next-steps.engine.js', 'NextSteps');
  const steps = NextSteps.fromResult({
    limits: { minExamEntryPercent: 75, spiritualRequired: 80, serviceRequired: 60 },
    sections: { attendance: { percent: 90 }, spiritual: { shortItems: [], pendingMonths: [] }, yearWork: { percent: 80 } }
  });
  assert.equal(steps.length, 0);
  assert.match(NextSteps.headline(steps), /لا شيء ناقص/);
  assert.equal(NextSteps.headline([{}]), 'ناقصك خطوة واحدة');
  assert.equal(NextSteps.headline([{}, {}]), 'ناقصك خطوتان');
  assert.equal(NextSteps.headline([{}, {}, {}]), 'ناقصك 3 خطوات');
});

test('خطوات الدارس: الانقطاع المفتوح يظهر أولًا لأنه يوقف العدّاد', () => {
  const NextSteps = load('public/js/engines/next-steps.engine.js', 'NextSteps');
  const steps = NextSteps.fromResult({
    limits: { minExamEntryPercent: 75, spiritualRequired: 80, serviceRequired: 60 },
    sections: { attendance: { percent: 50 }, spiritual: {}, yearWork: {} }
  }, { onLeave: true });
  assert.equal(steps[0].key, 'leave');
  assert.ok(steps.length <= NextSteps.MAX);
});

// ── قواعد التنبيه ────────────────────────────────────────────────────────────
test('الدارس لا يُبلَّغ بحكم عليه قبل اعتماد المسؤول', () => {
  const Rules = load('public/js/services/notification-rules.service.js', 'NotificationRules');
  assert.equal(Rules.forStudent({ kind: 'absence' }).allowed, false);
  assert.equal(Rules.forStudent({ kind: 'absence', approved: true }).allowed, true);
  assert.equal(Rules.forStudent({ kind: 'listener' }).allowed, false);
});

test('الدارس يُبلَّغ بالفعل المطلوب منه', () => {
  const Rules = load('public/js/services/notification-rules.service.js', 'NotificationRules');
  assert.equal(Rules.forStudent({ kind: 'note' }).allowed, true);
  assert.equal(Rules.forStudent({ kind: 'coursework' }).allowed, true);
  assert.equal(Rules.forStudent({ kind: 'general', actionable: false }).allowed, false);
});

test('الخادم يُبلَّغ بالمخالفة والقرار، لا بكل حركة', () => {
  const Rules = load('public/js/services/notification-rules.service.js', 'NotificationRules');
  assert.equal(Rules.forStaff({ kind: 'absence' }).allowed, true);
  assert.equal(Rules.forStaff({ kind: 'absence', violation: false }).allowed, false);
  assert.equal(Rules.forStaff({ kind: 'decision' }).allowed, true);
  assert.equal(Rules.forStaff({ kind: 'general' }).allowed, false);
  assert.equal(Rules.allows({ kind: 'decision' }, 'staff').allowed, true);
  assert.equal(Rules.allows({ kind: 'absence' }, 'student').allowed, false);
});

// ── طابور القرارات ───────────────────────────────────────────────────────────
test('القرارات تُرتّب بالأولوية ثم بالقدم', () => {
  const Queue = load('public/js/ui/decision-queue.js', 'DecisionQueue');
  const now = Date.UTC(2026, 11, 29);
  const rows = Queue.rank([
    { title: 'عادي', priority: 1, waitingSince: '2026-12-20T00:00:00Z' },
    { title: 'عاجل', priority: 3, waitingSince: '2026-12-28T00:00:00Z' },
    { title: 'مهم قديم', priority: 2, waitingSince: '2026-12-01T00:00:00Z' },
    { title: 'مهم جديد', priority: 2, waitingSince: '2026-12-27T00:00:00Z' }
  ], now);
  assert.deepEqual(plain(rows.map(row => row.title)), ['عاجل', 'مهم قديم', 'مهم جديد', 'عادي']);
  assert.equal(rows[0].priorityLabel, 'عاجل');
});

test('سبب الانتظار يقول من مين ومن إمتى', () => {
  const Queue = load('public/js/ui/decision-queue.js', 'DecisionQueue');
  const now = Date.UTC(2026, 11, 29);
  assert.equal(Queue.waitReasonOf({ from: 'أمين الخدمة', waitingSince: '2026-12-26T00:00:00Z' }, now), 'منتظر من أمين الخدمة — من 3 يوم');
  assert.equal(Queue.waitReasonOf({ why: 'مرفوع من أمين الخدمة' }, now), 'مرفوع من أمين الخدمة');
  assert.equal(Queue.waitReasonOf({}, now), 'مستني قرارك');
});

test('القرار الذي يوقف ترمًا كاملًا أو يمس كثيرين يأخذ أعلى درجة', () => {
  const Queue = load('public/js/ui/decision-queue.js', 'DecisionQueue');
  assert.equal(Queue.priorityOf({ blocksTerm: true }), 3);
  assert.equal(Queue.priorityOf({ affected: 25 }), 3);
  assert.equal(Queue.priorityOf({ affected: 3 }), 2);
  assert.equal(Queue.priorityOf({}), 1);
});

test('القائمة: صف لكل قرار وبطاقة تُفتح من صفها', () => {
  const Queue = load('public/js/ui/decision-queue.js', 'DecisionQueue');
  const html = Queue.renderList([
    { title: 'قرار أول', priority: 3 },
    { title: 'قرار ثانٍ', priority: 1 }
  ], { openCard: 'openIt' });
  assert.equal((html.match(/افتح البطاقة/g) || []).length, 2);
  assert.equal(html.includes('openIt(0)'), true);
  assert.equal(html.includes('openIt(1)'), true);
});
