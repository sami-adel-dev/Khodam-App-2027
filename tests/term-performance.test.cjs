const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const constants = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const systemConfig = fs.readFileSync(path.join(workspace, 'public/js/core/system-config.js'), 'utf8');
const attendance = fs.readFileSync(path.join(workspace, 'public/js/engines/attendance.engine.js'), 'utf8');
const coursework = fs.readFileSync(path.join(workspace, 'public/js/engines/coursework.engine.js'), 'utf8');
const performance = fs.readFileSync(path.join(workspace, 'public/js/modules/term-performance.js'), 'utf8');

test('term performance isolates records by term and combines two lecture day points', () => {
  const termOne = encodeURIComponent('2025 / 2026::الترم الأول');
  const termTwo = encodeURIComponent('2025 / 2026::الترم الثاني');
  const context = vm.createContext({
    encodeURIComponent, decodeURIComponent,
    Helpers: { isTrainingGraduate: () => false },
    AppData: {
      settings: { academicYear: '2025 / 2026', currentTerm: 'الترم الأول' },
      attendance: [
        { studentId: 'S1', termId: termOne, week: 1, lecture: 1, type: 'attendance', status: 'late', scheduledStartTime: '18:30', actualArrivalTime: '18:45', questionsScore: 20 },
        { studentId: 'S1', termId: termOne, week: 1, lecture: 2, type: 'attendance', status: 'present', questionsScore: 23 },
        { studentId: 'S1', termId: termTwo, week: 1, lecture: 1, type: 'attendance', status: 'absent', questionsScore: 0 }
      ],
      evaluations: [
        { studentId: 'S1', termId: termOne, courseworkType: 'bibleCompetition', score: 20, maxScore: 20 },
        { studentId: 'S1', termId: termTwo, courseworkType: 'bibleCompetition', score: 0, maxScore: 20 }
      ],
      exams: [{ studentId: 'S1', termId: termOne, score: 40, maxScore: 50 }]
    }
  });
  vm.runInContext(constants, context);
  vm.runInContext(systemConfig, context);
  vm.runInContext(coursework, context);
  vm.runInContext(`${attendance}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  vm.runInContext(`${performance}\nglobalThis.TermPerformance = TermPerformance;`, context);

  const result = context.TermPerformance.calculate({ id: 'S1' });
  assert.equal(result.attendanceRecords.length, 2);
  assert.equal(result.attendancePoints, 86.75);
  assert.equal(result.attendanceMax, 100);
  assert.equal(result.attendanceScorePercent, 86.8);
  assert.equal(result.examPercent, 80);
});

test('a frozen term snapshot protects historical results from later setting changes', () => {
  const termId = encodeURIComponent('2025 / 2026::الترم الأول');
  const context = vm.createContext({
    encodeURIComponent, decodeURIComponent,
    Helpers: { isTrainingGraduate: () => false },
    AppData: {
      settings: {
        academicYear: '2025 / 2026', currentTerm: 'الترم الأول',
        termSnapshots: {
          [termId]: {
            capturedAt: '2026-01-01T00:00:00.000Z', settingsVersion: '1.2', label: 'لقطة الترم الأول',
            subjects: [],
            courseworkTypes: [{ key: 'bibleCompetition', label: 'مسابقة الكتاب', max: 30, active: true }],
            courseworkBonus: [],
            successPolicy: { minExamEntryPercent: 50 },
            spiritualPolicy: { recordDays: 21, fulfillmentPercent: 60 },
            delayPolicy: { delaysPerAbsence: 2 }
          }
        }
      },
      attendance: [],
      evaluations: [{ studentId: 'S1', termId, courseworkType: 'bibleCompetition', score: 20, maxScore: 20 }],
      exams: []
    }
  });
  vm.runInContext(constants, context);
  vm.runInContext(`${systemConfig}\nglobalThis.SystemConfig = SystemConfig;`, context);
  vm.runInContext(coursework, context);
  vm.runInContext(`${attendance}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  vm.runInContext(`${performance}\nglobalThis.TermPerformance = TermPerformance;`, context);

  const frozen = context.SystemConfig.termPolicies(termId);
  assert.equal(frozen.frozen, true);
  assert.equal(frozen.successPolicy.minExamEntryPercent, 50);
  assert.equal(frozen.delayPolicy.delaysPerAbsence, 2);

  const result = context.TermPerformance.calculate({ id: 'S1' }, termId);
  assert.equal(result.frozen, true);
  assert.equal(result.courseworkMax, 30);
  assert.equal(result.coursework.total, 20);

  assert.equal(context.SystemConfig.termPolicies('unknown-term').frozen, false);
});

test('student Firestore reads are enabled only for records owned by the signed-in student', () => {
  const rules = fs.readFileSync(path.join(workspace, 'firebase/firestore.rules'), 'utf8');
  assert.match(rules, /match \/attendance\/\{recordId\}[\s\S]*ownStudentRecordV2\(resource\.data\)/);
  assert.match(rules, /match \/evaluations\/\{recordId\}[\s\S]*ownStudentRecordV2\(resource\.data\)/);
  assert.match(rules, /match \/exams\/\{recordId\}[\s\S]*ownStudentRecordV2\(resource\.data\)/);
});

test('spiritual commitment uses total term period required days and respects frozen snapshots', () => {
  const termId = encodeURIComponent('2026 / 2027::الكتاب الأول::الترم الأول');
  const frozenTermId = encodeURIComponent('2025 / 2026::الكتاب الأول::الترم الأول');
  const notes = [];
  for (let d = 1; d <= 21; d++) {
    notes.push({
      studentId: 'S1',
      termId,
      type: 'spiritualDaily',
      noteDate: `2026-11-${String(d).padStart(2, '0')}`,
      items: { gospel: true, morningPrayer: true, eveningPrayer: true }
    });
    notes.push({
      studentId: 'S1',
      termId: frozenTermId,
      type: 'spiritualDaily',
      noteDate: `2025-11-${String(d).padStart(2, '0')}`,
      items: { gospel: true, morningPrayer: true, eveningPrayer: true }
    });
  }
  const attendanceRecords = [];
  for (let w = 1; w <= 10; w++) {
    attendanceRecords.push({ studentId: 'S1', termId, week: w, lecture: 1, type: 'attendance', status: 'present', questionsScore: 25 });
    attendanceRecords.push({ studentId: 'S1', termId, week: w, lecture: 2, type: 'attendance', status: 'present', questionsScore: 25 });
  }
  const context = vm.createContext({
    encodeURIComponent, decodeURIComponent,
    Helpers: { isTrainingGraduate: () => false },
    AppData: {
      settings: {
        activeTermId: termId,
        totalWeeks: 13,
        totalLectures: 26,
        spiritualPolicy: { recordDays: 21 },
        termCatalog: [
          { id: termId, studyBook: 'الكتاب الأول', academicYear: '2026 / 2027', termLabel: 'الترم الأول', startDate: '2026-09-01', endDate: '2026-12-31' },
          { id: frozenTermId, studyBook: 'الكتاب الأول', academicYear: '2025 / 2026', termLabel: 'الترم الأول', startDate: '2025-09-01', endDate: '2025-12-31' }
        ],
        termSnapshots: {
          [frozenTermId]: {
            capturedAt: '2026-01-01T00:00:00.000Z',
            settingsVersion: '1.5',
            label: 'لقطة الترم الأول',
            totalWeeks: 10,
            totalLectures: 20,
            termPeriod: { id: frozenTermId, startDate: '2025-10-01', endDate: '2025-11-30' },
            subjects: [],
            courseworkTypes: [{ key: 'bibleCompetition', label: 'مسابقة', max: 100, active: true }],
            courseworkBonus: [],
            successPolicy: {},
            spiritualPolicy: { recordDays: 21 },
            delayPolicy: { delaysPerAbsence: 4 }
          }
        }
      },
      attendance: attendanceRecords,
      evaluations: [],
      exams: [],
      visitationNotes: notes
    }
  });
  vm.runInContext(constants, context);
  vm.runInContext(`${systemConfig}\nglobalThis.SystemConfig = SystemConfig;`, context);
  vm.runInContext(coursework, context);
  vm.runInContext(`${attendance}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
  vm.runInContext(`${performance}\nglobalThis.TermPerformance = TermPerformance;`, context);

  const current = context.TermPerformance.calculate({ id: 'S1' }, termId);
  assert.equal(current.attendance.held, 26);
  assert.equal(current.attendance.percentage, 76.9);
  assert.equal(current.attendanceScorePercent, 76.9);
  const gospelCurrent = current.spiritual.items.find(item => item.key === 'gospel');
  assert.equal(gospelCurrent.required, 112); // المقام = فترة الترم كاملة: ٤ شهور × ٢٨ يومًا
  assert.equal(gospelCurrent.done, 21);
  assert.equal(gospelCurrent.percent, 18.8); // ٢١ ÷ ١١٢
  assert.equal(current.spiritualCommitment, 9.4); // متوسط الستة: (18.8 × 3) / 6

  // Historical frozen snapshot keeps its own 2-month period even though current settings have 4 months & 26 lectures
  const historical = context.TermPerformance.calculate({ id: 'S1' }, frozenTermId);
  assert.equal(historical.frozen, true);
  const gospelFrozen = historical.spiritual.items.find(item => item.key === 'gospel');
  assert.equal(gospelFrozen.required, 56); // اللقطة المجمّدة: شهران × ٢٨
  assert.equal(gospelFrozen.percent, 37.5); // ٢١ ÷ ٥٦
  assert.equal(historical.spiritualCommitment, 18.8); // (37.5 × 3) / 6
  // تغيير أيام الشهر أو كتابة حد يدوي الآن لا يحرّك ترمًا معتمدًا: لقطته تحمل أيامها وحدها
  context.AppData.settings.spiritualPolicy = { dailyFullDays: 25, dailyMinDaysOverride: 21 };
  const frozenAfter = context.TermPerformance.calculate({ id: 'S1' }, frozenTermId).spiritual.items.find(item => item.key === 'gospel');
  assert.equal(frozenAfter.required, 56);
  assert.equal(frozenAfter.percent, 37.5);
  // والترم الحالي يتبع الإعداد الحيّ: ٢٥ يومًا في الشهر × ٤ شهور، والحد اليدوي ٢١ × ٤
  const liveAfter = context.TermPerformance.calculate({ id: 'S1' }, termId).spiritual.items.find(item => item.key === 'gospel');
  assert.equal(liveAfter.required, 100);
  assert.equal(liveAfter.percent, 21); // ٢١ ÷ ١٠٠
  assert.equal(liveAfter.passLine, 84);
  assert.equal(liveAfter.passed, false);
});

/* شارة «تحت المراجعة» بلا سبب تبدو كخلل لا كتصحيح: من أرجها ولماذا على الشاشة. */
test('a reopened term result says who reopened it, when and why, beside the status', () => {
  const source = fs.readFileSync(path.join(workspace, 'public/js/modules/term-performance.js'), 'utf8');
  assert.ok(source.includes('const reopenNote'), 'سطر الإرجاع موجود');
  const start = source.indexOf('const reopenNote');
  const body = source.slice(start, source.indexOf('const sourceNote', start));
  assert.ok(body.includes('saved.reopenedBy'), 'من أرج');
  assert.ok(body.includes('saved.reopenedAt'), 'ومتى');
  assert.ok(body.includes('saved.reopenReason'), 'ولماذا');
  assert.ok(body.includes('saved.previousApproval'), 'والاعتماد السابق يبقى مقروءًا');
  assert.ok(source.includes('${reopenNote}'), 'ويظهر في بطاقة النتيجة');
  const cardStart = source.lastIndexOf('${sourceNote}', source.indexOf('${reopenNote}'));
  assert.ok(cardStart > 0 && cardStart < source.indexOf('${reopenNote}'), 'السطر في البطاقة نفسها مع سطر المصدر');
});
