/* شاشة السبت تفتح فاضية: لا «حاضر» افتراضي، وزر «الكل حاضر»، وملخص قبل التثبيت. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const constantsSource = read('public/js/core/constants.js');
const systemConfigSource = read('public/js/core/system-config.js');
const engineSource = read('public/js/engines/attendance.engine.js');
const workflowSource = read('public/js/services/workflows.js');

function harness() {
  const fields = new Map();
  const rows = new Map();
  const toasts = [];
  const confirms = [];
  const saved = [];
  const context = vm.createContext({
    console,
    AppData: { settings: { academicYear: '2026 / 2027', currentTerm: 'الترم الأول' }, attendance: [], students: [] },
    State: { currentUser: { role: 'dev', data: { name: 'Sami' } } },
    Helpers: {
      escapeHtml: value => String(value),
      isSuperAdmin: () => true,
      canEditAttendance: () => true,
      canEditAttendanceForStudent: () => true
    },
    document: {
      querySelector: selector => fields.get(selector) || null,
      querySelectorAll: selector => {
        if (selector.includes('select[name^="att_"]')) return Array.from(rows.values());
        return [];
      },
      getElementById: id => fields.get(`#${id}`) || null
    },
    showToast: (message, type) => toasts.push({ message, type }),
    confirm: message => { confirms.push(message); return false; },
    encodeURIComponent,
    decodeURIComponent
  });
  context.globalThis = context;
  vm.runInContext(constantsSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(`${engineSource}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  vm.runInContext(`${workflowSource}
globalThis.renderAttendanceLectureEditor = renderAttendanceLectureEditor;
globalThis.buildAttendanceRecordsForStudents = buildAttendanceRecordsForStudents;
globalThis.markAllPresentAttendance = markAllPresentAttendance;
globalThis.saveAttendanceBulk = saveAttendanceBulk;
globalThis.updateAttendanceLecturePreview = updateAttendanceLecturePreview;
globalThis.persistAttendanceRecords = records => { globalThis.__saved.push(...records); };
globalThis.__saved = [];`, context);
  return { context, fields, rows, toasts, confirms };
}

const student = { id: 'S1', name: 'جوسيانا روماني' };

test('الشاشة تفتح فاضية: صف بلا سجل لا يعلّم «حاضر»', () => {
  const { context } = harness();
  const markup = context.renderAttendanceLectureEditor(student, 1, null, true);
  assert.match(markup, /<option value="" selected>— لم يُسجَّل —<\/option>/);
  assert.equal(/value="present" selected/.test(markup), false);
});

test('صف محفوظ يعرض حالته المحفوظة بلا خيار فارغ', () => {
  const { context } = harness();
  const markup = context.renderAttendanceLectureEditor(student, 1, { lecture: 1, status: 'absent' }, true);
  assert.equal(markup.includes('لم يُسجَّل'), false);
  assert.match(markup, /value="absent" selected/);
});

test('«الكل حاضر» تعلّم المحاضرتين لكل صف مرئي وتترك الصفوف المقفولة', () => {
  const { context, rows, toasts } = harness();
  const first = { name: 'att_S1_lecture_1', value: '', disabled: false };
  const second = { name: 'att_S1_lecture_2', value: '', disabled: false };
  const locked = { name: 'att_S2_lecture_1', value: '', disabled: true };
  rows.set('a', first); rows.set('b', second); rows.set('c', locked);
  context.markAllPresentAttendance();
  assert.equal(first.value, 'present');
  assert.equal(second.value, 'present');
  assert.equal(locked.value, '');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].type, 'success');
});

test('الدارس اللي لسه فاضي مايتكتبلوش سجل، والملخص يقول كام حاضر من كام', async () => {
  const { context, fields, rows, confirms } = harness();
  const attendance = context.AttendanceEngine;
  const week = 1;
  context.AppData.students = [student, { id: 'S2', name: 'مريم' }];
  /* S1 حاضر في المحاضرتين، S2 لسه فاضي */
  const s1a = { name: 'att_S1_lecture_1', value: 'present', disabled: false };
  const s1b = { name: 'att_S1_lecture_2', value: 'present', disabled: false };
  const s2a = { name: 'att_S2_lecture_1', value: '', disabled: false };
  const s2b = { name: 'att_S2_lecture_2', value: '', disabled: false };
  rows.set('s1a', s1a); rows.set('s1b', s1b); rows.set('s2a', s2a); rows.set('s2b', s2b);
  fields.set('select[name="att_S1_lecture_1"]', s1a);
  fields.set('select[name="att_S1_lecture_2"]', s1b);
  fields.set('select[name="att_S2_lecture_1"]', s2a);
  fields.set('select[name="att_S2_lecture_2"]', s2b);
  /* وقت الوصول يُملأ لأن الحاضر لا يُحفظ بلا وقت في نسخة V5.0 */
  fields.set('input[name="att_S1_arrival_1"]', { value: '18:30' });
  fields.set('input[name="att_S1_arrival_2"]', { value: '19:30' });
  context.document.querySelectorAll = selector => {
    if (selector.includes('select[name^="att_"]')) return [s1a, s1b, s2a, s2b];
    return [];
  };
  const built = context.buildAttendanceRecordsForStudents(['S1', 'S2'], week);
  assert.equal(built.records.length, 2);
  assert.deepEqual(Array.from(new Set(built.records.map(record => record.studentId))), ['S1']);
  assert.deepEqual(Array.from(built.withoutRows), ['S2']);
  assert.equal(attendance.record !== undefined, true);

  await context.saveAttendanceBulk(week);
  assert.equal(confirms.length, 1);
  assert.match(confirms[0], /1 حاضر من 2/);
  assert.match(confirms[0], /1 لسه فاضي/);
});

test('بلا أي صف متسجل الحفظ يطلب «الكل حاضر» بدل كتابة صفوف فاضية', async () => {
  const { context, fields, rows, toasts, confirms } = harness();
  context.AppData.students = [student];
  const s1a = { name: 'att_S1_lecture_1', value: '', disabled: false };
  const s1b = { name: 'att_S1_lecture_2', value: '', disabled: false };
  rows.set('s1a', s1a); rows.set('s1b', s1b);
  fields.set('select[name="att_S1_lecture_1"]', s1a);
  fields.set('select[name="att_S1_lecture_2"]', s1b);
  context.document.querySelectorAll = selector => (selector.includes('select[name^="att_"]') ? [s1a, s1b] : []);
  await context.saveAttendanceBulk(1);
  assert.equal(confirms.length, 0);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].message, /الكل حاضر/);
});
