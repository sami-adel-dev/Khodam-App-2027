const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const constantsSource = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const systemConfigSource = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const engineSource = fs.readFileSync(path.join(workspace, 'public/js/engines/attendance.engine.js'), 'utf8');

function createAttendanceEngine(settings) {
  const context = vm.createContext({
    AppData: { settings },
    encodeURIComponent,
    decodeURIComponent
  });
  vm.runInContext(constantsSource, context);
  vm.runInContext(systemConfigSource, context);
  vm.runInContext(`${engineSource}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  return context.AttendanceEngine;
}

test('attendance policies have independent keys for each academic year and term', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  const firstTerm = engine.currentTermKey();
  const secondTerm = encodeURIComponent('2025 / 2026::الترم الثاني');
  const nextYear = encodeURIComponent('2026 / 2027::الترم الأول');

  assert.notEqual(firstTerm, secondTerm);
  assert.notEqual(firstTerm, nextYear);
});

test('a saved term policy overrides the legacy policy only for its own term', () => {
  const firstTerm = encodeURIComponent('2025 / 2026::الترم الأول');
  const secondTerm = encodeURIComponent('2025 / 2026::الترم الثاني');
  const engine = createAttendanceEngine({
    academicYear: '2025 / 2026',
    currentTerm: 'الترم الأول',
    attendancePolicy: { eligibilityPercent: 70 },
    attendancePoliciesByTerm: {
      [firstTerm]: { eligibilityPercent: 60 },
      [secondTerm]: { eligibilityPercent: 80 }
    }
  });

  assert.equal(engine.policy(firstTerm).eligibilityPercent, 60);
  assert.equal(engine.policy(secondTerm).eligibilityPercent, 80);
  assert.equal(engine.policy(encodeURIComponent('2026 / 2027::الترم الأول')).eligibilityPercent, 70);
});

test('partial attendance uses the policy snapshot stored with each attendance record', () => {
  const engine = createAttendanceEngine({
    academicYear: '2025 / 2026',
    currentTerm: 'الترم الأول',
    attendancePoliciesByTerm: {
      [encodeURIComponent('2025 / 2026::الترم الأول')]: { partialAttendancePercent: 90 }
    }
  });
  const result = engine.calculate([
    { studentId: 's1', week: 1, lecture: 1, status: 'partial', type: 'attendance', policySnapshot: { partialAttendancePercent: 20 } },
    { studentId: 's1', week: 1, lecture: 2, status: 'absent', type: 'attendance' }
  ], 's1');

  assert.equal(result.percentage, 10);
});

test('legacy partial attendance keeps the existing 50 percent credit', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  const result = engine.calculate([
    { studentId: 's1', week: 1, lecture: 1, status: 'partial', type: 'attendance' },
    { studentId: 's1', week: 1, lecture: 2, status: 'absent', type: 'attendance' }
  ], 's1');

  assert.equal(result.percentage, 25);
});

test('time boundaries follow the selected term policy', () => {
  const termKey = encodeURIComponent('2025 / 2026::الترم الأول');
  const settings = {
    academicYear: '2025 / 2026',
    currentTerm: 'الترم الأول',
    attendancePoliciesByTerm: {
      [termKey]: {
        compareBoundary: 'after',
        lecture1: { quarterAfter: '18:30', absenceAt: '19:00' }
      }
    }
  };
  const engine = createAttendanceEngine(settings);

  assert.equal(engine.getStatusByArrival('18:30', 1), 'late');
  assert.equal(engine.getStatusByArrival('19:00', 1), 'absent');
  settings.attendancePoliciesByTerm[termKey] = {
    compareBoundary: 'at',
    lecture1: { quarterAfter: '18:30', absenceAt: '19:00' }
  };
  assert.equal(engine.getStatusByArrival('18:30', 1), 'present');
  assert.equal(engine.getStatusByArrival('19:00', 1), 'late');
});

test('changing the active term changes arrival classification without rewriting saved term policies', () => {
  const firstTerm = encodeURIComponent('2025 / 2026::الترم الأول');
  const secondTerm = encodeURIComponent('2025 / 2026::الترم الثاني');
  const settings = {
    academicYear: '2025 / 2026',
    currentTerm: 'الترم الأول',
    attendancePoliciesByTerm: {
      [firstTerm]: { compareBoundary: 'after', lecture1: { quarterAfter: '18:30', absenceAt: '19:00' } },
      [secondTerm]: { compareBoundary: 'after', lecture1: { quarterAfter: '18:45', absenceAt: '19:15' } }
    }
  };
  const engine = createAttendanceEngine(settings);

  assert.equal(engine.getStatusByArrival('18:40', 1), 'late');
  settings.currentTerm = 'الترم الثاني';
  assert.equal(engine.getStatusByArrival('18:40', 1), 'present');
  assert.equal(engine.getStatusByArrival('19:10', 1), 'late');
});

test('delay minutes are measured from the per-lecture scheduled start and never go below zero', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });

  assert.equal(engine.delayMinutes('18:31', '18:30'), 1);
  assert.equal(engine.delayMinutes('18:45', '18:30'), 15);
  assert.equal(engine.delayMinutes('18:29', '18:30'), 0);
  assert.equal(engine.delayMinutes('', '18:30'), null);
});

test('the attendance grid prefers the selected term record and falls back to legacy records', () => {
  const termKey = encodeURIComponent('2025 / 2026::الترم الأول');
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  const records = [
    { studentId: 's1', week: 1, lecture: 1, status: 'absent' },
    { studentId: 's1', week: 1, lecture: 1, termId: termKey, status: 'present' }
  ];

  assert.equal(engine.record(records, 's1', 1, 1).status, 'present');
  assert.equal(engine.record(records.slice(0, 1), 's1', 1, 1).status, 'absent');
});

test('each lecture combines its attendance balance and questions score out of 50', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  const late = engine.lectureScore({
    status: 'late',
    scheduledStartTime: '18:30',
    actualArrivalTime: '18:45',
    questionsScore: 20
  });
  const present = engine.lectureScore({ status: 'present', questionsScore: 23 });

  assert.equal(late.delayMinutes, 15);
  assert.equal(late.attendanceScore, 18.75);
  assert.equal(late.questionsScore, 20);
  assert.equal(late.lectureTotal, 38.75);
  assert.equal(present.lectureTotal, 48);
  const day = engine.dailyScore(
    { status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:45', questionsScore: 20 },
    { status: 'present', questionsScore: 23 }
  );
  assert.equal(day.total, 86.75);
  assert.equal(day.max, 100);
});

test('a late arrival deducts one fixed quarter of the lecture attendance credit, whatever the minute', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  // من ٦:٣٠ إلى ٦:٥٩ = ربع واحد ثابت (٦.٢٥ من ٢٥)، ومن ٧:٠٠ = غياب كامل
  const expected = new Map([[1, 18.75], [14, 18.75], [15, 18.75], [16, 18.75], [29, 18.75], [30, 18.75], [44, 18.75], [59, 18.75]]);
  for (const [minutes, attendanceScore] of expected) {
    const absoluteMinutes = 18 * 60 + 30 + minutes;
    const arrival = `${String(Math.floor(absoluteMinutes / 60)).padStart(2, '0')}:${String(absoluteMinutes % 60).padStart(2, '0')}`;
    const score = engine.lectureScore({ lecture: 1, status: 'late', scheduledStartTime: '18:30', actualArrivalTime: arrival });
    assert.equal(score.attendanceScore, attendanceScore, `${minutes} minutes`);
  }
  const present = engine.lectureScore({ lecture: 1, status: 'present', scheduledStartTime: '18:30', actualArrivalTime: '18:30' });
  assert.equal(present.attendanceScore, 25);
  const absent = engine.lectureScore({ lecture: 1, status: 'absent' });
  assert.equal(absent.attendanceScore, 0);
  // أربعة أرباع = رصيد محاضرة كامل، وهو نفس ما يعطيه الغياب
  assert.equal((25 - 18.75) * 4, 25 - absent.attendanceScore);
});

test('each lecture has independent term weights while the daily maximum follows the policy', () => {
  const termKey = encodeURIComponent('2025 / 2026::الترم الأول');
  const engine = createAttendanceEngine({
    academicYear: '2025 / 2026', currentTerm: 'الترم الأول',
    attendancePoliciesByTerm: {
      [termKey]: {
        lecture1: { attendanceScore: 30, questionsScore: 20, quarterAfter: '18:30', absenceAt: '19:00' },
        lecture2: { attendanceScore: 20, questionsScore: 30, quarterAfter: '19:30', absenceAt: '20:00' },
        delayDeductionPercent: 20
      }
    }
  });
  const first = engine.lectureScore({ lecture: 1, status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:41', questionsScore: 20 });
  const second = engine.lectureScore({ lecture: 2, status: 'present', questionsScore: 30 });
  const day = engine.dailyScore(
    { status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:41', questionsScore: 20 },
    { status: 'present', questionsScore: 30 }
  );

  assert.equal(first.attendanceMax, 30);
  assert.equal(first.attendanceScore, 24);
  assert.equal(first.lectureTotal, 44);
  assert.equal(second.attendanceMax, 20);
  assert.equal(second.lectureTotal, 50);
  assert.equal(day.total, 94);
  assert.equal(day.max, 100);
});

test('daily score maximum is the sum of lecture weights and is not fixed at 100', () => {
  const termKey = encodeURIComponent('2025 / 2026::الترم الأول');
  const engine = createAttendanceEngine({
    academicYear: '2025 / 2026', currentTerm: 'الترم الأول',
    attendancePoliciesByTerm: {
      [termKey]: {
        dailyTotalWeight: 80,
        lecture1: { attendanceScore: 20, questionsScore: 20 },
        lecture2: { attendanceScore: 20, questionsScore: 20 }
      }
    }
  });
  const day = engine.dailyScore({ status: 'present', questionsScore: 20 }, { status: 'present', questionsScore: 20 });
  assert.equal(day.total, 80);
  assert.equal(day.max, 80);
});

test('a historical policy snapshot preserves approved scores after a term policy changes', () => {
  const termKey = encodeURIComponent('2025 / 2026::الترم الأول');
  const settings = {
    academicYear: '2025 / 2026', currentTerm: 'الترم الأول',
    attendancePoliciesByTerm: { [termKey]: { lecture1: { attendanceScore: 10, questionsScore: 40 } } }
  };
  const engine = createAttendanceEngine(settings);
  const approved = {
    lecture: 1, status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:45', questionsScore: 20,
    policySnapshot: { lecture1: { attendanceScore: 25, questionsScore: 25 }, delaySliceMinutes: 15, delayDeductionPercent: 25 }
  };
  assert.equal(engine.lectureScore(approved).lectureTotal, 38.75);
  settings.attendancePoliciesByTerm[termKey].lecture1 = { attendanceScore: 40, questionsScore: 10 };
  assert.equal(engine.lectureScore(approved).lectureTotal, 38.75);
});

test('a lecture absence or cancellation does not modify the other lecture or double-count the day', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  const absentFirst = engine.dailyScore({ status: 'absent', questionsScore: 0 }, { status: 'present', questionsScore: 23 });
  const cancelledFirst = engine.dailyScore({ status: 'cancelled', questionsScore: 0 }, { status: 'present', questionsScore: 23 });
  assert.equal(absentFirst.total, 48);
  assert.equal(cancelledFirst.total, 48);
  assert.equal(absentFirst.max, 100);
});

test('attendance percentage divides attended lectures by total term lectures held (20/26 = 76.9%)', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول', totalLectures: 26 });
  const records = [];
  for (let w = 1; w <= 10; w++) {
    records.push({ studentId: 's1', week: w, lecture: 1, status: 'present', type: 'attendance' });
    records.push({ studentId: 's1', week: w, lecture: 2, status: 'present', type: 'attendance' });
  }
  const result = engine.calculate(records, 's1');
  assert.equal(result.held, 26);
  assert.equal(result.present, 20);
  assert.equal(result.percentage, 76.9);

  // Also works when totalLectures is derived from held sessions across other students without totalLectures setting
  const inferredEngine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول' });
  const multiStudentRecords = [...records];
  for (let w = 11; w <= 13; w++) {
    multiStudentRecords.push({ studentId: 's2', week: w, lecture: 1, status: 'present', type: 'attendance' });
    multiStudentRecords.push({ studentId: 's2', week: w, lecture: 2, status: 'present', type: 'attendance' });
  }
  const inferred = inferredEngine.calculate(multiStudentRecords, 's1');
  assert.equal(inferred.held, 26);
  assert.equal(inferred.present, 20);
  assert.equal(inferred.percentage, 76.9);
});

test('cancelled lectures reduce configured term lecture denominator', () => {
  const engine = createAttendanceEngine({ academicYear: '2025 / 2026', currentTerm: 'الترم الأول', totalWeeks: 14 }); // 28 configured
  const records = [
    { studentId: 's1', week: 14, lecture: 1, status: 'cancelled', type: 'attendance' },
    { studentId: 's1', week: 14, lecture: 2, status: 'cancelled', type: 'attendance' }
  ];
  for (let w = 1; w <= 10; w++) {
    records.push({ studentId: 's1', week: w, lecture: 1, status: 'present', type: 'attendance' });
    records.push({ studentId: 's1', week: w, lecture: 2, status: 'present', type: 'attendance' });
  }
  const result = engine.calculate(records, 's1');
  assert.equal(result.held, 26);
  assert.equal(result.percentage, 76.9);
});
