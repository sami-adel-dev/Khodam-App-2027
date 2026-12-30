/* سجل التغيير: شاشة تقرأ ما كتبته المسارات، بلا نسخة ثانية من البيانات. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');
const source = read('public/js/modules/change-log.js');

function boot() {
  const context = vm.createContext({
    console, Date, Math, JSON, String, Number, Array, Object,
    Helpers: { escapeHtml: v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) },
    document: { getElementById: () => null, querySelectorAll: () => [] }
  });
  vm.runInContext(`${source}\nglobalThis.__CL = ChangeLog;`, context);
  return context.__CL;
}

const record = {
  id: 'chg_1',
  at: new Date('2026-12-20T09:30:00Z'),
  actorName: 'القس برثولماوس', actorRole: 'priest', actorUid: 'priest',
  path: 'direct', area: 'spiritual_note',
  target: { collection: 'visitation_notes', docId: 'n1', label: 'مينا — 2026-12-20' },
  reason: null,
  steps: [
    { field: 'items.morningPrayer', before: false, after: true },
    { field: 'text', before: 'أسبوع هادئ', after: 'أسبوع هادئ — حضر القداس' }
  ]
};

test('the screen reads the change record collection itself, newest first', () => {
  assert.ok(source.includes("collection(db, 'changeRecords')"), 'يقرأ المجموعة التي تكتبها المسارات');
  assert.ok(source.includes("orderBy('at', 'desc')"), 'الأحدث أولًا');
  assert.ok(source.includes('limit(cap)'), 'بسقف واضح');
});

/* المرشّح لا يُطبَّق على صفحة مقروءة: التاريخ والمجال يذهبان إلى الخادم،
   والبحث بالاسم داخل ما قرأه الاستعلام، والسقف يُعلن على الشاشة. */
function bootWithServer(behaviour = {}) {
  const queries = [];
  const docs = behaviour.docs || [];
  const state = { attempts: 0, renders: 0 };
  const context = vm.createContext({
    console, Date, Math, JSON, String, Number, Array, Object,
    Helpers: { escapeHtml: v => String(v ?? '') },
    document: { getElementById: () => null, querySelectorAll: () => [] },
    db: { name: 'db' },
    collection: (_db, name) => ({ name }),
    where: (field, op, value) => ({ kind: 'where', field, op, value }),
    orderBy: (field, dir) => ({ kind: 'orderBy', field, dir }),
    limit: value => ({ kind: 'limit', value }),
    query: (base, ...parts) => ({ base, parts }),
    setTimeout, clearTimeout,
    renderApp: () => { state.renders += 1; },
    getDocs: async q => {
      queries.push(q);
      state.attempts += 1;
      if (behaviour.failWith) throw Object.assign(new Error('boom'), { code: behaviour.failWith });
      return { docs: docs.map(d => ({ id: d.id, data: () => d })) };
    }
  });
  vm.runInContext(`${source}\nglobalThis.__CL = ChangeLog;`, context);
  return { CL: context.__CL, queries, state };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

test('a filter goes to the server with its own bounds and a wider cap', async () => {
  const { CL, queries } = bootWithServer();
  await CL.load({ from: '2026-12-01', to: '2026-12-31', area: 'exam_grade' }, { force: true });
  const sent = queries.at(-1);
  const fields = sent.parts.map(part => `${part.kind}:${part.field || ''}`);
  assert.ok(fields.includes('where:at'), 'حد التاريخ يذهب للخادم');
  assert.ok(fields.includes('where:area'), 'المجال يذهب للخادم');
  const cap = sent.parts.find(part => part.kind === 'limit');
  assert.equal(cap.value, CL.FILTERED_LIMIT, 'سقف أعلى مع المرشّح');
  assert.equal(CL.store.queried.area, 'exam_grade', 'الشاشة تعرف بما استعلمت');
});

test('without a filter it reads the newest page and says so', async () => {
  const { CL, queries } = bootWithServer();
  await CL.load({}, { force: true });
  const sent = queries.at(-1);
  assert.equal(sent.parts.filter(part => part.kind === 'where').length, 0, 'بلا حدود');
  assert.equal(sent.parts.find(part => part.kind === 'limit').value, CL.LIMIT);
  CL.store.loaded = true;
  const html = CL.render();
  assert.ok(html.includes(`أحدث ${CL.LIMIT} تغيير`), 'الشاشة تقول إنها أحدث صفحة');
  assert.ok(html.includes('اقرأ أكثر'), 'وفيها طريق لقراءة أكثر');
});

test('hitting the cap is announced, not hidden', async () => {
  const { CL } = bootWithServer();
  CL.store.records = [record];
  CL.store.loaded = true;
  CL.store.capped = true;
  CL.store.cap = 500;
  const html = CL.render();
  assert.ok(html.includes('سقف القراءة'), 'السقف يُعلن');
  assert.ok(html.includes('ضيّق المدى'), 'ومعه ما يفعله القارئ');
});

test('a record is shown with who, when, area, path and before beside after', () => {
  const CL = boot();
  CL.store.records = [record];
  CL.store.loaded = true;
  const html = CL.render();
  assert.ok(html.includes('القس برثولماوس'), 'من غيّر');
  assert.ok(html.includes('النوتة الروحية'), 'المجال باسمه العربي');
  assert.ok(html.includes('مباشر'), 'المسار');
  assert.ok(html.includes('مينا — 2026-12-20'), 'الهدف');
  assert.ok(html.includes('items.morningPrayer'), 'الحقل الذي تحرّك');
  assert.ok(html.includes('أسبوع هادئ'), 'القيمة السابقة ظاهرة');
  assert.ok(html.includes('حضر القداس'), 'القيمة الجديدة ظاهرة');
  assert.ok(html.includes('✗') && html.includes('✓'), 'الصح والغلط بعلامة لا بكلمة');
});

test('filters narrow by target, area and date without reloading', () => {
  const CL = boot();
  const other = { ...record, id: 'chg_2', area: 'exam_grade', at: new Date('2026-11-02T10:00:00Z'), target: { docId: 'e1', label: 'مريم — الجبر' } };
  assert.equal(CL.matchesFilters(record, {}), true);
  assert.equal(CL.matchesFilters(record, { student: 'مينا' }), true);
  assert.equal(CL.matchesFilters(record, { student: 'مريم' }), false);
  assert.equal(CL.matchesFilters(other, { student: 'مريم' }), true);
  assert.equal(CL.matchesFilters(record, { area: 'exam_grade' }), false);
  assert.equal(CL.matchesFilters(other, { area: 'exam_grade' }), true);
  assert.equal(CL.matchesFilters(record, { from: '2026-12-01' }), true);
  assert.equal(CL.matchesFilters(other, { from: '2026-12-01' }), false);
  assert.equal(CL.matchesFilters(record, { to: '2026-12-01' }), false);
});

test('dates from Firestore, Date and text all read the same way', () => {
  const CL = boot();
  const stamp = { toDate: () => new Date('2026-12-20T09:30:00Z') };
  assert.equal(CL.dayKey(stamp), CL.dayKey(new Date('2026-12-20T09:30:00Z')));
  assert.equal(CL.dayKey('2026-12-20T09:30:00Z'), CL.dayKey(new Date('2026-12-20T09:30:00Z')));
  assert.equal(CL.dayKey(null), '');
  assert.equal(CL.formatAt(null), '—');
  assert.notEqual(CL.formatAt(stamp), '—');
});

test('a long step list says how many it did not itemise', () => {
  const CL = boot();
  const html = CL.stepsHtml([{ field: '—', notItemised: 12 }]);
  assert.ok(html.includes('12'), 'العدد المتبقي مذكور');
  assert.ok(html.includes('بلا تفصيل'), 'ويُقال إنه بلا تفصيل');
});

test('the priest reaches the screen from his reports, and the centre from its system tabs', () => {
  const priest = read('public/js/ui/priest-dashboard.js');
  const admin = read('public/js/ui/admin-dashboard.js');
  const loader = read('public/js/loader.js');
  const app = read('public/js/app.js');
  assert.ok(priest.includes("key: 'change_log'"), 'تبويب عند الأب');
  assert.ok(priest.includes('ChangeLog.render()'), 'الأب يرى الشاشة');
  assert.ok(admin.includes("case 'change_log': return typeof ChangeLog"), 'تبويب في إدارة النظام');
  assert.ok(loader.includes("./modules/change-log.js"), 'الوحدة محمّلة');
  assert.ok(app.includes('ChangeLog,'), 'الشاشة متاحة من الواجهة');
});

test('reading the record is limited to the priest, the service manager and the platform operators', () => {
  const rules = read('firebase/firestore.rules');
  const start = rules.indexOf('match /changeRecords/');
  assert.ok(start > 0, 'المجموعة محكومة بقواعد');
  const block = rules.slice(start, rules.indexOf('match /', start + 20));
  assert.ok(block.includes('allow read: if logReaderV2()'), 'القراءة بقارئ السجل المخصص');

  const helperStart = rules.indexOf('function logReaderV2()');
  assert.ok(helperStart > 0, 'قارئ السجل معرَّف');
  const helper = rules.slice(helperStart, rules.indexOf('\n    }', helperStart));
  assert.ok(helper.includes('activeUserV2()'), 'حساب نشط');
  assert.ok(helper.includes("['priest', 'service_manager', 'dev', 'developer', 'admin']"),
    'الأدوار المسموح لها وحدها');
  assert.ok(!helper.includes('isFatherPriestAdminV2'), 'لا يشترط سجلًا ثانيًا قد لا يوجد');
});


/* ─── لا حلقة إعادة تحميل ───────────────────────────────────────
   التحميل كان يُستدعى من داخل الرسم، فإن فشل الطلب أعاد الرسم فطلب مرة
   أخرى… بلا نهاية، فتتجمّد الصفحة. محاولة واحدة، ثم خطأ وزر إعادة. */
test('a failed read is attempted once, says so, and never re-triggers itself', async () => {
  const { CL, state } = bootWithServer({ failWith: 'permission-denied' });
  CL.render();
  await tick();
  assert.equal(state.attempts, 1, 'محاولة واحدة');
  assert.equal(CL.store.failed, true, 'الحالة فاشلة لا معلّقة');
  const html = CL.render();
  assert.ok(html.includes('قراءة السجل متاحة للأب الكاهن'), 'الرسالة تشرح');
  assert.ok(html.includes('ChangeLog.reload()'), 'وفيها زر إعادة');
  for (let i = 0; i < 5; i += 1) { CL.render(); await tick(); }
  assert.equal(state.attempts, 1, 'الرسم التالي لا يعيد الطلب');
  assert.ok(state.renders <= 2, 'ولا يعيد رسم اللوحة في حلقة');
});

test('retrying is explicit: only the retry button asks again', async () => {
  const { CL, state } = bootWithServer({ failWith: 'unavailable' });
  CL.render();
  await tick();
  assert.equal(state.attempts, 1);
  CL.store.failed = false;
  await CL.reload();
  await tick();
  assert.equal(state.attempts, 2, 'الضغط على إعادة المحاولة يطلب مرة أخرى');
});

test('a slow read is cut off and explained instead of hanging the screen', async () => {
  const { CL } = bootWithServer({ failWith: 'slow' });
  await CL.load({}, { force: true });
  assert.equal(CL.store.failed, true);
  assert.ok(CL.render().includes('تأخّر تحميل السجل'), 'يقول إن التحميل تأخر');
});

test('a good read renders the attribution columns with real values', async () => {
  const { CL, state } = bootWithServer({ docs: [record] });
  CL.render();
  await tick();
  assert.equal(CL.store.loaded, true);
  assert.equal(state.renders, 1, 'رسم واحد بعد التحميل');
  const html = CL.render();
  assert.ok(html.includes('القس برثولماوس'), 'من غيّر');
  assert.ok(html.includes('priest'), 'ودوره');
  assert.ok(html.includes('النوتة الروحية'), 'والمجال');
  assert.ok(html.includes('أسبوع هادئ'), 'والقيمة السابقة');
});
