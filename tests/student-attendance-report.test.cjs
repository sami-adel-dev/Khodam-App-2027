const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const constantsSource = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const systemConfigSource = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const engineSource = fs.readFileSync(path.join(workspace, 'public/js/engines/attendance.engine.js'), 'utf8');
const studentDashboardSource = fs.readFileSync(path.join(workspace, 'public/js/ui/student-dashboard.js'), 'utf8');

test('student attendance report renders both lectures and the daily total from saved attendance', () => {
  const termId = encodeURIComponent('2025 / 2026::الترم الأول');
  const context = vm.createContext({
    encodeURIComponent,
    decodeURIComponent,
    AppData: {
      settings: { academicYear: '2025 / 2026', currentTerm: 'الترم الأول', totalWeeks: 1, eligibilityPercent: 65 },
      attendance: [
        { studentId: 'S1', termId, week: 1, lecture: 1, type: 'attendance', status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:45', questionsScore: 20, policySnapshot: { lecture1: { attendanceScore: 25, questionsScore: 25 }, delaySliceMinutes: 15, delayDeductionPercent: 25 } },
        { studentId: 'S1', termId, week: 1, lecture: 2, type: 'attendance', status: 'present', scheduledStartTime: '19:30', actualArrivalTime: '19:30', questionsScore: 23, policySnapshot: { lecture2: { attendanceScore: 25, questionsScore: 25 } } }
      ]
    },
    Helpers: { getWeekWithDate: week => ({ week, date: '7 يونيو 2026' }), escapeHtml: value => String(value) },
    /* الشاشة الحقيقية تقرأ سطر الرأس من UI.attendanceNumbers؛ بلا هذا البديل كان الرأس
       يسقط إلى «لم تُسجَّل محاضرات بعد» فوق جدول فيه محاضرات، فيبدو الخطأ حقيقيًا في كل تشغيل. */
    UI: {
      attendanceNumbers: () => ({
        state: 'running', termState: { started: true, alertGate: false },
        held: 2, attended: 2, absences: 0, planned: 2, remaining: 0,
        percentage: 86.75, threshold: 65, bestPossible: 100,
        line1: 'حضر 2 من 2 محاضرة انعقدت', line2: 'نسبتك 86.75% من الترم', alert: false
      }),
      button: options => `<button>${(options && options.label) || ''}</button>`,
      cardHead: options => `<div class="card-head"><h2>${(options && options.title) || ''}</h2><p>${(options && options.note) || ''}</p></div>`,
      homeScreen: () => '', renderForStudent: () => '', stats: () => '', termContext: () => ''
    },
    GRADING_SYSTEM: {},
    State: {}
  });
  vm.runInContext(constantsSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(`${engineSource}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  vm.runInContext(`${studentDashboardSource}\nglobalThis.renderStudentAttendance = renderStudentAttendance;`, context);

  const report = context.renderStudentAttendance({ id: 'S1' });
  assert.match(report, /رصيد الحضور: 18\.75 \/ 25/);
  assert.match(report, /الأسئلة: 20 \/ 25/);
  assert.match(report, /الإجمالي: 38\.75 \/ 50/);
  assert.match(report, /الإجمالي: 48 \/ 50/);
  assert.match(report, /86\.75 من 100/);
  /* الرأس يحكي نفس ما يحكيه الجدول: محاضرتان في الاثنين، لا «لم تُسجَّل محاضرات بعد» */
  assert.match(report, /2 من 2 محاضرة/);
  assert.ok(!report.includes('لم تُسجَّل محاضرات بعد'), 'الرأس لا يناقض الجدول');
  assert.match(report, /نسبة الحضور/);
  assert.match(report, /نسبة الغياب/);
});
