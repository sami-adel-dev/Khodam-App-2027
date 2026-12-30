/* حفظ الفصل كله من الشاشة عملية واحدة، لكن القواعد تسمح بعشر قراءات مستندات
   في الطلب الواحد وحارس النتيجة المعتمدة يقرأ مستندًا لكل دارس. فتُقسَّم
   الكتابة إلى دفعات، وهذا الاختبار يثبت أن كل صف وصل: لا صف يُفقد في التقسيم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/services/database.service.js'), 'utf8');

function boot() {
  const commits = [];
  const records = [];
  const context = vm.createContext({
    console, Date, Math, JSON, Array, Object, String, Number, Set, Map, Promise,
    db: { name: 'db' },
    collection: (_db, name) => ({ name }),
    doc: (_db, collectionName, id) => ({ path: `${collectionName}/${id}` }),
    serverTimestamp: () => ({ serverTimestamp: true }),
    AuthManager: { currentUid: 'teacher' },
    State: { currentUser: { data: { uid: 'teacher', name: 'خادم' } } },
    COLLECTIONS: { ATTENDANCE: 'attendance', EVALUATIONS: 'evaluations', EXAMS: 'exams', TERM_RESULT_STATUS: 'termResultStatus' },
    writeBatch: () => {
      const writes = [];
      const batch = {
        writes,
        set(ref, data) { writes.push({ op: 'set', path: ref.path, data }); },
        update(ref, data) { writes.push({ op: 'update', path: ref.path, data }); },
        commit: () => { commits.push(writes); return Promise.resolve(); }
      };
      return batch;
    },
    ChangeRecord: {
      appendTo: (batch, payload) => { records.push(payload); return { id: 'chg' }; }
    }
  });
  vm.runInContext(`${source}\nglobalThis.__DB = DB;`, context);
  return { DB: context.__DB, commits, records };
}

function classRecords(students = 40) {
  const list = [];
  for (let i = 0; i < students; i += 1) {
    for (const lecture of [1, 2]) {
      list.push({ studentId: `s${i}`, week: 5, lecture, status: 'present', type: 'attendance', termId: 'T1' });
    }
  }
  return list;
}

test('saving a whole class in one action writes every row, in batches small enough for the guard', async () => {
  const { DB, commits, records } = boot();
  const list = classRecords(40);
  await DB.saveAttendanceBulk(list, [{ area: 'attendance', steps: [{ field: 'x', before: 1, after: 2 }] }], { data: { uid: 'teacher' } });

  assert.ok(commits.length > 1, 'الكتابة قُسّمت إلى دفعات');
  assert.ok(commits.every(batch => batch.length <= 16), 'كل دفعة داخل السقف (٨ دارسين × محاضرتان)');

  const written = commits.flat().map(write => write.path);
  assert.equal(written.length, list.length, 'كل صف كُتب مرة واحدة');
  assert.equal(new Set(written).size, list.length, 'ولا صف مكرر');
  for (let i = 0; i < 40; i += 1) {
    assert.ok(written.includes(`attendance/s${i}_TT1_W5_attendance_L1`), `محاضرة ١ للدارس ${i}`);
    assert.ok(written.includes(`attendance/s${i}_TT1_W5_attendance_L2`), `محاضرة ٢ للدارس ${i}`);
  }
  assert.equal(records.length, 1, 'سجل التصحيح كُتب مرة واحدة لا مرة لكل دفعة');
});

test('the same student across many rows never splits into two batches', async () => {
  const { DB, commits } = boot();
  const list = [
    ...classRecords(3),
    { studentId: 's1', week: 6, lecture: 1, status: 'absent', type: 'attendance', termId: 'T1' }
  ];
  await DB.saveAttendanceBulk(list, [], null);
  const batches = commits.map(batch => batch.map(write => write.path));
  const count = batches.filter(batch => batch.some(p => p.startsWith('attendance/s1_'))).length;
  assert.equal(count, 1, 'صفوف الدارس الواحد في دفعة واحدة');
});

test('evaluations are chunked the same way, so a class of coursework grades still lands', async () => {
  const { DB, commits } = boot();
  const records = Array.from({ length: 40 }, (_, i) => ({ studentId: `s${i}`, subject: 'math', score: 8, termId: 'T1' }));
  await DB.saveEvaluationsBulk(records);
  assert.ok(commits.length > 1, 'التقييمات قُسّمت');
  assert.equal(commits.flat().length, 40, 'كل تقييم كُتب');
});

test('the result mirror is written through one call, so every status change can be read by the rules', async () => {
  const { DB } = boot();
  assert.equal(typeof DB.setTermResultStatus, 'function');
  const engine = fs.readFileSync(path.join(workspace, 'public/js/engines/result.engine.js'), 'utf8');
  assert.ok(engine.includes('DB.setTermResultStatus'), 'كتابة النتيجة تُحدّث المرآة');
  assert.ok(engine.includes("doc(db, 'termResultStatus'"), 'وإرجاع النتيجة يفتحها في الدفعة نفسها');
});
