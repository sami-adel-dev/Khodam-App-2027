const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const constantsSource = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const systemConfigSource = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const engineSource = fs.readFileSync(path.join(workspace, 'public/js/engines/attendance.engine.js'), 'utf8');
const workflowSource = fs.readFileSync(path.join(workspace, 'public/js/services/workflows.js'), 'utf8');

function createUiContext() {
  const fields = new Map();
  const context = vm.createContext({
    AppData: { settings: { academicYear: '2025 / 2026', currentTerm: 'الترم الأول' }, attendance: [], students: [] },
    State: { currentUser: null },
    Helpers: { escapeHtml: value => String(value) },
    ATTENDANCE_STATUSES: undefined,
    encodeURIComponent,
    decodeURIComponent,
    document: {
      querySelector: selector => fields.get(selector) || null,
      querySelectorAll: () => [],
      getElementById: id => fields.get(`#${id}`) || null
    }
  });
  vm.runInContext(constantsSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(`${engineSource}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  vm.runInContext(`${workflowSource}\nglobalThis.renderAttendanceLectureEditor = renderAttendanceLectureEditor; globalThis.updateAttendanceLecturePreview = updateAttendanceLecturePreview;`, context);
  return { context, fields };
}

test('the attendance editor displays the same late score calculated by the engine', () => {
  const { context } = createUiContext();
  const markup = context.renderAttendanceLectureEditor(
    { id: 'S1', name: 'جوسيانا روماني' },
    1,
    { lecture: 1, status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:45', questionsScore: 20 },
    true
  );

  assert.match(markup, /التأخير: <strong id="att_S1_delay_1">15<\/strong>/);
  assert.match(markup, /رصيد الحضور: <strong id="att_S1_balance_1">18\.75<\/strong> \/ 25/);
  assert.match(markup, /إجمالي المحاضرة: <span id="att_S1_lecture_total_1">38\.75<\/span> \/ 50/);
});

test('editing one lecture preview changes only its own total and the shared daily total', () => {
  const { context, fields } = createUiContext();
  const add = (key, value = '') => fields.set(key, { value, textContent: '' });
  add('select[name="att_S1_lecture_1"]', 'late');
  add('input[name="att_S1_arrival_1"]', '18:45');
  add('#att_S1_questions_1', '20');
  add('select[name="att_S1_lecture_2"]', 'present');
  add('input[name="att_S1_arrival_2"]', '19:30');
  add('#att_S1_questions_2', '23');
  for (const id of ['att_S1_delay_1', 'att_S1_balance_1', 'att_S1_lecture_total_1', 'att_S1_delay_2', 'att_S1_balance_2', 'att_S1_lecture_total_2', 'att_S1_day_total']) add(`#${id}`);

  context.updateAttendanceLecturePreview('S1', 1);

  assert.equal(fields.get('#att_S1_lecture_total_1').textContent, '38.75');
  assert.equal(fields.get('#att_S1_lecture_total_2').textContent, '');
  assert.equal(fields.get('#att_S1_day_total').textContent, '86.75');
});
