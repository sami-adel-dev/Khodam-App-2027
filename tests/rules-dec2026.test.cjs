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

function courseworkContext(settings = {}) {
    const context = vm.createContext({
        encodeURIComponent, decodeURIComponent,
        Helpers: { isTrainingGraduate: () => false },
        AppData: { settings: { academicYear: '2026 / 2027', currentTerm: 'الترم الأول', ...settings }, evaluations: [] }
    });
    vm.runInContext(constants, context);
    vm.runInContext(systemConfig, context);
    vm.runInContext(`${coursework}\nglobalThis.CourseworkEngine = CourseworkEngine;`, context);
    return context;
}

test('lesson preparation: five lessons each out of 10 make the full 20% item', () => {
    const context = courseworkContext();
    const engine = context.CourseworkEngine;
    const source = engine.types().find(item => item.key === 'servicePreparation');
    assert.equal(source.occurrences, 5);
    assert.equal(source.lessonMax, 10);
    assert.equal(source.max, 20);

    const full = [1, 2, 3, 4, 5].map(lesson => ({ studentId: 'S1', courseworkType: 'servicePreparation', lesson, score: 10, maxScore: 10 }));
    const fullScore = engine.scoreItem(full, 'S1', source, false);
    assert.equal(fullScore.raw, 50);
    assert.equal(fullScore.rawMax, 50);
    assert.equal(fullScore.percent, 100);
    assert.equal(fullScore.score, 20);
    assert.equal(fullScore.missingLessons.length, 0);

    const partial = [1, 2, 3].map(lesson => ({ studentId: 'S1', courseworkType: 'servicePreparation', lesson, score: 10, maxScore: 10 }));
    const partialScore = engine.scoreItem(partial, 'S1', source, false);
    assert.equal(partialScore.percent, 60);
    assert.equal(partialScore.score, 12);
    assert.equal(partialScore.missingLessons.join(','), '4,5');
});

test('lesson preparation: re-entering one lesson does not count it twice', () => {
    const context = courseworkContext();
    const engine = context.CourseworkEngine;
    const source = engine.types().find(item => item.key === 'servicePreparation');
    const rows = [
        { studentId: 'S1', courseworkType: 'servicePreparation', lesson: 1, score: 4, maxScore: 10, updatedAt: '2026-09-01T10:00:00.000Z' },
        { studentId: 'S1', courseworkType: 'servicePreparation', lesson: 1, score: 9, maxScore: 10, updatedAt: '2026-09-08T10:00:00.000Z' }
    ];
    const result = engine.scoreItem(rows, 'S1', source, false);
    assert.equal(result.raw, 9);
    assert.equal(result.lessons.length, 1);
});

test('memorisation bonus follows the recorded date and starts from the recitation month', () => {
    const context = courseworkContext({ termCatalog: [{ id: 'T1', startDate: '2026-07-01', endDate: '2026-12-31' }] });
    const engine = context.CourseworkEngine;
    const band = (date, termStart = '2026-07-01', termEnd = '2026-12-31') => {
        const rows = [{ studentId: 'S1', courseworkType: 'psalms', score: 18, maxScore: 20, updatedAt: `${date}T09:00:00.000Z` }];
        return engine.psalmsSchedule(rows, 'S1', { termStart, termEnd });
    };
    // ترم يوليو-ديسمبر: التسميع يبدأ أغسطس (الشهر الثاني من الترم)
    assert.equal(band('2026-08-20').percent, 6);
    assert.equal(band('2026-08-20').recitationMonth, 1);
    assert.equal(band('2026-08-20').deadline, '2026-08-31');
    assert.equal(band('2026-09-05').percent, 2);
    assert.equal(band('2026-10-05').percent, 0);
    assert.equal(band('2026-11-05').percent, -2);
    assert.equal(band('2026-12-05').percent, -10);
    assert.equal(band('2027-01-05').percent, -10);
    assert.equal(band('2027-01-05').afterLast, true);
    assert.equal(band('2027-01-05').afterTerm, true);
    // قبل بداية التسميع (يوليو) وقبل بداية الترم: أول شريحة، ولا عقوبة على تاريخ مبكر
    assert.equal(band('2026-07-15').percent, 6);
    assert.equal(band('2026-07-15').beforeStart, true);
    // ترم يناير-يونيو: التسميع يبدأ فبراير، ونفس الترتيب ينزلق مع الترم
    assert.equal(band('2027-02-10', '2027-01-01', '2027-06-30').percent, 6);
    assert.equal(band('2027-03-10', '2027-01-01', '2027-06-30').percent, 2);
    assert.equal(band('2027-04-10', '2027-01-01', '2027-06-30').percent, 0);
    assert.equal(band('2027-05-10', '2027-01-01', '2027-06-30').percent, -2);
    assert.equal(band('2027-06-10', '2027-01-01', '2027-06-30').percent, -10);
    assert.equal(band('2027-01-10', '2027-01-01', '2027-06-30').beforeStart, true);
    assert.equal(engine.psalmsSchedule([], 'S1', { termStart: '2026-07-01', termEnd: '2026-12-31' }), null);
});

test('memorisation bonus is added to the coursework total and can deduct', () => {
    const context = courseworkContext();
    const engine = context.CourseworkEngine;
    const term = { termStart: '2026-07-01', termEnd: '2026-12-31' };
    const base = [
        { studentId: 'S1', courseworkType: 'bibleCompetition', score: 20, maxScore: 20 },
        { studentId: 'S1', courseworkType: 'psalms', score: 20, maxScore: 20, updatedAt: '2026-08-10T09:00:00.000Z' }
    ];
    const early = engine.total(base, 'S1', term);
    assert.equal(early.schedule, 6);
    assert.equal(early.total, 46);

    const lateRows = [{ ...base[1], updatedAt: '2026-12-10T09:00:00.000Z' }];
    const late = engine.total([base[0], ...lateRows], 'S1', term);
    assert.equal(late.schedule, -10);
    assert.equal(late.total, 30);
});

function performanceContext(notes) {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const context = vm.createContext({
        encodeURIComponent, decodeURIComponent,
        Helpers: { isTrainingGraduate: () => false },
        AppData: {
            settings: {
                academicYear: '2026 / 2027', currentTerm: 'الترم الأول',
                termCatalog: [{ id: termId, studyBook: 'الكتاب الأول', termLabel: 'الترم الأول', academicYear: '2026 / 2027', startDate: '2026-08-01', endDate: '2026-12-31' }],
                totalWeeks: 20
            },
            attendance: [], evaluations: [], exams: [], visitationNotes: notes, students: []
        }
    });
    vm.runInContext(constants, context);
    vm.runInContext(systemConfig, context);
    vm.runInContext(coursework, context);
    vm.runInContext(`${attendance}\nglobalThis.AttendanceEngine = AttendanceEngine;`, context);
    vm.runInContext(`${performance}\nglobalThis.TermPerformance = TermPerformance;`, context);
    return { context, termId };
}

function note(studentId, date, termId) {
    return {
        studentId, termId, type: 'spiritualDaily', noteDate: date, reviewStatus: 'approved',
        items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true }
    };
}

test('spiritual note: each month is measured against the days-in-month denominator', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const notes = [];
    for (let day = 1; day <= 21; day++) notes.push(note('S1', `2026-08-${String(day).padStart(2, '0')}`, termId));
    for (let day = 1; day <= 21; day++) notes.push(note('S1', `2026-09-${String(day).padStart(2, '0')}`, termId));
    const { context } = performanceContext(notes);
    const result = context.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-11-15T12:00:00') });
    const gospel = result.spiritual.items.find(item => item.key === 'gospel');
    const august = gospel.monthly.find(row => row.month === '2026-08');
    const september = gospel.monthly.find(row => row.month === '2026-09');
    const october = gospel.monthly.find(row => row.month === '2026-10');
    assert.equal(august.done, 21);
    assert.equal(august.percent, 75); // ٢١ ÷ ٢٨ يومًا (أيام الشهر من الإعدادات)
    assert.equal(august.below, false);
    assert.equal(september.percent, 75);
    assert.equal(october.done, 0);
    assert.equal(october.below, true);
    assert.equal(october.closed, true);
    const shortfall = result.spiritual.monthlyMinimum;
    assert.equal(shortfall.days, 28);
    assert.equal(shortfall.minDays, 19); // ٦٥٪ × ٢٨
    // أكتوبر منتهٍ بلا تسجيل: نقصه مسمّى في شهره بخط ٦٥٪ (١٩ يومًا)، ولا ينتقل إلى نوفمبر
    assert.ok(shortfall.shortMonths.some(row => row.key === 'gospel' && row.months.some(entry => entry.month === '2026-10' && entry.missing === 19)));
    assert.equal(shortfall.allMet, false);
    // المطلوب الشهري ثابت: نوفمبر ٢١ لا ٤٢، ولا حقل ترحيل أصلًا
    const november = gospel.monthly.find(row => row.month === '2026-11');
    assert.equal('carryIn' in november, false);
    assert.equal('carryOut' in november, false);
    assert.equal(november.required, 28);
    assert.equal(november.fullRequired, 28);
});

test('monthly note item percentages are rounded to one decimal everywhere', () => {
    const { context } = performanceContext([]);
    const notes = [];
    for (let day = 1; day <= 13; day++) notes.push({
        studentId: 'S1', termId: encodeURIComponent('2026 / 2027::الترم الأول'), type: 'spiritualDaily',
        noteDate: `2026-08-${String(day).padStart(2, '0')}`, reviewStatus: 'approved',
        items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true }
    });
    const stats = context.TermPerformance.monthlyItemStats(notes, vm.runInContext('SystemConfig.spiritualPolicy()', context), '2026-08');
    stats.stats.forEach(item => {
        assert.equal(Number.isInteger(item.percent * 10), true, `${item.key} = ${item.percent}`);
        assert.equal(item.percent, Math.round(item.percent * 10) / 10);
    });
    // ١٣ يومًا من ٢٨ = ٤٦.٤٢٨٥... فتُقرب إلى ٤٦.٤ في كل الشاشات
    assert.equal(stats.stats.find(item => item.key === 'gospel').percent, 46.4);
});

test('daily note denominator follows the priest setting: 28 days, then 25', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const notes = [];
    for (let day = 1; day <= 20; day++) notes.push(note('S1', `2026-08-${String(day).padStart(2, '0')}`, termId));
    const { context } = performanceContext(notes);
    const readStats = () => {
        const policy = vm.runInContext('SystemConfig.spiritualPolicy()', context);
        return context.TermPerformance.monthlyItemStats(notes, policy, '2026-08').stats.find(item => item.key === 'gospel');
    };
    // الافتراضي: ٢٨ يومًا في الشهر، وحد ٦٥٪ = ١٩ يومًا
    const at28 = readStats();
    assert.equal(at28.required, 28);
    assert.equal(at28.percent, 71.4); // ٢٠ ÷ ٢٨
    assert.equal(at28.minDays, 19);
    // الأب الكاهن يضبط ٢٥ يومًا: المقام وحد ٦٥٪ يتحركان معه، ولا رقم ثانٍ مخزَّن
    vm.runInContext("AppData.settings.spiritualPolicy = { dailyFullDays: 25 }", context);
    const policy25 = vm.runInContext('SystemConfig.spiritualPolicy()', context);
    assert.equal(policy25.dailyFullDays, 25);
    assert.equal(policy25.recordDays, 17); // ٦٥٪ × ٢٥
    const at25 = readStats();
    assert.equal(at25.required, 25);
    assert.equal(at25.percent, 80); // ٢٠ ÷ ٢٥
    assert.equal(at25.minDays, 17);
    // رقم ٢١ المخزَّن من الشاشة القديمة لا يعود مقامًا ولا خطًّا
    vm.runInContext("AppData.settings.spiritualPolicy = { dailyFullDays: 28, recordDays: 21 }", context);
    const stored = vm.runInContext('SystemConfig.spiritualPolicy()', context);
    assert.equal(stored.dailyFullDays, 28);
    assert.equal(stored.recordDays, 19);
});

test('daily pass line: derived from the month days, overridable by the priest, percent unchanged', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const notes = [];
    for (let day = 1; day <= 11; day++) notes.push(note('S1', `2026-08-${String(day).padStart(2, '0')}`, termId));
    const { context } = performanceContext(notes);
    const read = () => {
        const policy = vm.runInContext('SystemConfig.spiritualPolicy()', context);
        return {
            policy,
            scale: context.TermPerformance.dailyScale(policy),
            stat: context.TermPerformance.monthlyItemStats(notes, policy, '2026-08').stats.find(item => item.key === 'gospel')
        };
    };
    // بلا تجاوز: الحد محسوب من أيام الشهر (٦٥٪ × ٢٨ = ١٩)
    const base = read();
    assert.equal(base.policy.dailyMinDaysOverride, null);
    assert.equal(base.scale.derivedMinDays, 19);
    assert.equal(base.scale.minDays, 19);
    assert.equal(base.scale.hasOverride, false);
    assert.equal(base.stat.percent, 39.3); // ١١ ÷ ٢٨، القسمة كما هي
    assert.equal(base.stat.minDays, 19);
    assert.equal(base.stat.below, true);

    // الأب الكاهن يكتب ٢١ بنفسه: الحد يصير ٢١، والنسبة لا تتغير
    vm.runInContext("AppData.settings.spiritualPolicy = { dailyFullDays: 28, dailyMinDaysOverride: 21 }", context);
    const over = read();
    assert.equal(over.policy.dailyMinDaysOverride, 21);
    assert.equal(over.policy.recordDays, 21);
    assert.equal(over.policy.dailyMinDaysDerived, 19);
    assert.equal(over.scale.hasOverride, true);
    assert.equal(over.stat.percent, 39.3);
    assert.equal(over.stat.minDays, 21);
    assert.equal(over.stat.passed, false);

    // التجاوز يثبت ولا يتبع أيام الشهر
    vm.runInContext("AppData.settings.spiritualPolicy = { dailyFullDays: 25, dailyMinDaysOverride: 21 }", context);
    const moved = read();
    assert.equal(moved.policy.recordDays, 21);
    assert.equal(moved.stat.percent, 44); // ١١ ÷ ٢٥
    assert.equal(moved.stat.minDays, 21);

    // مسح التجاوز: يرجع محسوبًا ويتبع الأيام من جديد
    vm.runInContext("AppData.settings.spiritualPolicy = { dailyFullDays: 25, dailyMinDaysOverride: null }", context);
    const cleared = read();
    assert.equal(cleared.policy.recordDays, 17);
    assert.equal(cleared.stat.minDays, 17);
});

test('spiritual note: the term percent stays cumulative so months can compensate', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const notes = [];
    for (let day = 1; day <= 28; day++) notes.push(note('S1', `2026-08-${String(day).padStart(2, '0')}`, termId));
    for (let day = 1; day <= 28; day++) notes.push(note('S1', `2026-09-${String(day).padStart(2, '0')}`, termId));
    for (let day = 1; day <= 21; day++) notes.push(note('S1', `2026-10-${String(day).padStart(2, '0')}`, termId));
    for (let day = 1; day <= 21; day++) notes.push(note('S1', `2026-11-${String(day).padStart(2, '0')}`, termId));
    for (let day = 1; day <= 21; day++) notes.push(note('S1', `2026-12-${String(day).padStart(2, '0')}`, termId));
    const { context } = performanceContext(notes);
    const result = context.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') });
    const gospel = result.spiritual.items.find(item => item.key === 'gospel');
    // المقام = ٥ شهور × ٢٨ يومًا = ١٤٠، والمسجَّل ١١٩ يومًا مع سقف ٢٨ لكل شهر
    assert.equal(gospel.required, 140);
    assert.equal(gospel.done, 119);
    assert.equal(gospel.percent, 85); // ١١٩ ÷ ١٤٠
    assert.ok(gospel.percent > 65, `expected above 65, got ${gospel.percent}`);
    assert.equal(result.spiritual.monthlyMinimum.dailyAllMet, true);
});

test('spiritual note: confession and communion are monthly with a fixed requirement and a cumulative gate', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const notes = [];
    const add = (date, items) => notes.push({
        studentId: 'S1', termId, type: 'spiritualDaily', noteDate: date, reviewStatus: 'approved',
        items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true, ...items }
    });
    // أغسطس: اعتراف واحد وتناول واحد (التناول ناقص واحدًا)
    for (let day = 1; day <= 21; day++) add(`2026-08-${String(day).padStart(2, '0')}`, day === 5 ? { confession: true } : {});
    add('2026-08-05', { communion: true });
    // سبتمبر: اعتراف واحد، وتناول اثنان
    for (let day = 1; day <= 21; day++) add(`2026-09-${String(day).padStart(2, '0')}`, day === 5 ? { confession: true } : {});
    add('2026-09-06', { communion: true });
    add('2026-09-13', { communion: true });
    const { context } = performanceContext(notes);
    const result = context.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-10-15T12:00:00') });
    const confession = result.spiritual.items.find(item => item.key === 'confession');
    const communion = result.spiritual.items.find(item => item.key === 'communion');
    // أغسطس مستوفٍ للاعتراف (١ من ١)، وسبتمبر مطلوبه ١ لأن أغسطس لم ينقص
    const augConf = confession.monthly.find(row => row.month === '2026-08');
    const sepConf = confession.monthly.find(row => row.month === '2026-09');
    assert.equal(augConf.required, 1);
    assert.equal(augConf.percent, 100);
    assert.equal(sepConf.required, 1);
    // التناول: أغسطس ١ من ٢ ناقص، وسبتمبر مطلوبه ٢ لا ٣ — نقص أغسطس لا يُضاف إليه
    const augComm = communion.monthly.find(row => row.month === '2026-08');
    const sepComm = communion.monthly.find(row => row.month === '2026-09');
    const octComm = communion.monthly.find(row => row.month === '2026-10');
    assert.equal(augComm.required, 2);
    assert.equal(augComm.done, 1);
    assert.equal(augComm.percent, 32.5);
    assert.equal('carryIn' in sepComm, false);
    assert.equal(sepComm.required, 2);
    assert.equal(sepComm.done, 2);
    assert.equal(sepComm.percent, 65);
    assert.equal('carryIn' in octComm, false);
    assert.equal(octComm.required, 2);
    // الحكم تراكمي: شهر ناقص وحده لا يُسقط الأهلية، والحد التراكمي هو الحاكم
    assert.equal(communion.required, 12);
    assert.equal(communion.fullCount, 24);
    assert.equal(confession.required, 3);
    assert.equal(confession.fullCount, 6);
    // الشهور الناقصة تُسمّى في شهرها بوحدة «مرة»، ولا شيء ينتقل إلى الشهر التالي
    const minimum = result.spiritual.monthlyMinimum;
    assert.ok(minimum.lateMonths.some(row => row.month === '2026-08' && row.short.some(item => item.key === 'communion' && item.missing === 1 && item.unit === 'مرة')));
    assert.ok(minimum.shortMonths.some(row => row.key === 'communion' && row.months.some(entry => entry.month === '2026-08' && entry.missing === 1)));
    assert.ok(!minimum.shortMonths.some(row => row.key === 'communion' && row.months.some(entry => entry.month === '2026-09')));
    assert.equal(minimum.allMet, false);
});

test('service eligibility requires exam entry as a precondition', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const { context } = performanceContext([]);
    const types = vm.runInContext('CourseworkEngine.types().filter(item => item.active).map(item => item.key)', context);
    const fullCoursework = [];
    types.forEach(key => {
        if (key === 'servicePreparation') {
            for (let lesson = 1; lesson <= 5; lesson++) fullCoursework.push({ studentId: 'S1', termId, courseworkType: key, lesson, score: 10, maxScore: 10 });
        } else {
            fullCoursework.push({ studentId: 'S1', termId, courseworkType: key, score: 20, maxScore: 20 });
        }
    });

    // حضور صفر وأعمال سنة كاملة: لا أهلية خدمة بلا دخول الامتحان
    context.AppData.evaluations = fullCoursework;
    const blocked = context.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') });

    assert.equal(blocked.examEntry, false);
    assert.equal(blocked.service, false);
    assert.equal(blocked.serviceEligibility.courseworkPassed, true);
    assert.equal(blocked.serviceEligibility.blockedByExamEntry, true);

    // حضور ونوتة مستوفيان وأعمال سنة صفر: يدخل الامتحان ولا أهلية خدمة — الفصل الوحيد المسموح
    const notes = [];
    ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].forEach(month => {
        for (let day = 1; day <= 21; day++) notes.push(note('S1', `${month}-${String(day).padStart(2, '0')}`, termId));
    });
    ['2026-08-05', '2026-09-05', '2026-10-05'].forEach(date => notes.push({
        studentId: 'S1', termId, type: 'spiritualDaily', noteDate: date, reviewStatus: 'approved',
        items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true, confession: true }
    }));
    [['08', 3], ['08', 10], ['08', 17], ['09', 3], ['09', 10], ['09', 17], ['10', 3], ['10', 10], ['10', 17], ['11', 3], ['11', 10], ['11', 17]]
        .forEach(([month, day]) => notes.push({
            studentId: 'S1', termId, type: 'spiritualDaily', noteDate: `2026-${month}-${String(day).padStart(2, '0')}`, reviewStatus: 'approved',
            items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true, communion: true }
        }));
    context.AppData.visitationNotes = notes;
    context.AppData.evaluations = [];
    const attendanceRecords = [];
    for (let week = 1; week <= 13; week++) {
        attendanceRecords.push({ studentId: 'S1', termId, week, lecture: 1, type: 'attendance', status: 'present', questionsScore: 25 });
        attendanceRecords.push({ studentId: 'S1', termId, week, lecture: 2, type: 'attendance', status: 'present', questionsScore: 25 });
    }
    context.AppData.attendance = attendanceRecords;
    const split = context.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') });
    assert.equal(split.examEntry, true);
    assert.equal(split.service, false);
    assert.equal(split.serviceEligibility.courseworkPassed, false);
    assert.equal(split.serviceEligibility.blockedByExamEntry, false);
});

test('note deadline: day of the next month from settings, and an exceptional deadline wins', () => {
    const { context, termId } = performanceContext([]);
    const perf = context.TermPerformance;
    const policy = vm.runInContext('SystemConfig.settingsFor("' + termId + '").spiritualPolicy', context);
    const base = perf.noteDeadline('2026-10', { policy });
    assert.equal(base.deadline, '2026-11-05');
    assert.equal(base.source, 'default');
    assert.equal(perf.noteDeadline('2026-12', { policy }).deadline, '2027-01-05');

    const reminders = [{ type: 'spiritualReminder', studentId: 'S1', month: '2026-10', deadline: '2026-10-25' }];
    const override = perf.noteDeadline('2026-10', { policy, studentId: 'S1', reminders });
    assert.equal(override.deadline, '2026-10-25');
    assert.equal(override.source, 'override');
    assert.equal(override.defaultDeadline, '2026-11-05');

    // تذكير دارس آخر أو شهر آخر لا يغيّر الموعد
    assert.equal(perf.noteDeadline('2026-10', { policy, studentId: 'S2', reminders }).deadline, '2026-11-05');
    assert.equal(perf.noteDeadline('2026-11', { policy, studentId: 'S1', reminders }).deadline, '2026-12-05');
});

test('non-submission opens only after the deadline passes', () => {
    const { context, termId } = performanceContext([]);
    const perf = context.TermPerformance;
    const reminders = [{ type: 'spiritualReminder', studentId: 'S1', month: '2026-10', deadline: '2026-10-25' }];
    const policy = vm.runInContext('SystemConfig.settingsFor("' + termId + '").spiritualPolicy', context);
    const openWith = today => perf.nonSubmissionOpen('2026-10', { policy, studentId: 'S1', reminders, today: new Date(today) }).open;
    assert.equal(openWith('2026-10-25T12:00:00'), false);
    assert.equal(openWith('2026-10-26T00:30:00'), true);

    const openDefault = today => perf.nonSubmissionOpen('2026-10', { policy, studentId: 'S1', reminders: [], today: new Date(today) }).open;
    assert.equal(openDefault('2026-11-05T23:00:00'), false);
    assert.equal(openDefault('2026-11-06T00:05:00'), true);
});

test('dates read as day/month/year with an Arabic form beside them, and months in Arabic', () => {
    const context = vm.createContext({ console });
    vm.runInContext(`${fs.readFileSync(path.join(workspace, 'public/js/utils/date-format.js'), 'utf8')}\nglobalThis.DateFmt = DateFmt;`, context);
    const fmt = context.DateFmt;
    assert.equal(fmt.dmy('2027-01-05'), '05/01/2027');
    assert.equal(fmt.arabic('2027-01-05'), '5 يناير 2027');
    assert.ok(fmt.both('2027-01-05').startsWith('05/01/2027'));
    assert.ok(fmt.both('2027-01-05').includes('يناير'));
    assert.equal(fmt.monthLabel('2026-12'), 'ديسمبر ٢٠٢٦');
    // الكتابة المقروءة تُفهم يوم/شهر/سنة لا شهر/يوم
    assert.equal(fmt.parseDmy('05/01/2027'), '2027-01-05');
    assert.equal(fmt.parseDmy('1/5/2027'), '2027-05-01');
    assert.equal(fmt.parseDmy('32/01/2027'), '');
    assert.equal(fmt.parseDmy('05/13/2027'), '');
});

test('every date field goes through the one shared calendar, with no native exception', () => {
    const context = vm.createContext({ console });
    vm.runInContext(`${fs.readFileSync(path.join(workspace, 'public/js/utils/date-format.js'), 'utf8')}\nglobalThis.DateFmt = DateFmt;`, context);
    const fmt = context.DateFmt;

    // كل حقل تاريخ يُرقّى إلى منتقي التاريخ المشترك، ولا حقل يبقى على تقويم المتصفح
    const calls = [];
    const runner = Object.create(fmt);
    runner.upgradeDateInput = input => calls.push(['upgrade', input.id]);
    runner.upgradeMonthInput = input => calls.push(['month', input.id]);
    const inputs = [
        { id: 'spiritualNoteDate' },
        { id: 'someOtherDate' }
    ];
    runner.upgradeAll({
        querySelectorAll: selector => (selector.includes('month') ? [{ id: 'notes_month' }] : inputs)
    });
    assert.deepEqual(calls, [['month', 'notes_month'], ['upgrade', 'spiritualNoteDate'], ['upgrade', 'someOtherDate']]);

    const dashboard = fs.readFileSync(path.join(workspace, 'public/js/ui/admin-dashboard.js'), 'utf8');
    assert.match(dashboard, /<input type="date" id="spiritualNoteDate"/);
    assert.match(dashboard, /<input type="date" id="reminderDeadline"/);
    assert.doesNotMatch(dashboard, /data-native-date/);
});

test('confession: the cumulative gate is whatever the settings say, three by default', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const build = dates => {
        const notes = [];
        for (let day = 1; day <= 21; day++) notes.push(note('S1', `2026-08-${String(day).padStart(2, '0')}`, termId));
        dates.forEach(date => notes.push({
            studentId: 'S1', termId, type: 'spiritualDaily', noteDate: date, reviewStatus: 'approved',
            items: { gospel: true, morningPrayer: true, eveningPrayer: true, nightPrayer: true, confession: true }
        }));
        return performanceContext(notes).context;
    };
    const three = build(['2026-08-05', '2026-09-05', '2026-10-05']);
    const confessionMin = vm.runInContext('SystemConfig.spiritualPolicy().confessionTermMin', three);
    assert.equal(confessionMin, 3);
    const passed = three.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') })
        .spiritual.items.find(item => item.key === 'confession');
    assert.equal(passed.done, 3);
    assert.equal(passed.percent, 65);
    assert.equal(passed.passed, true);

    // الرقم يختاره الأب الكاهن: اثنتان لا تكفيان افتراضيًا، وأربع تُمرّر بنسبة أعلى
    const two = build(['2026-08-05', '2026-09-05']);
    const short = two.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') })
        .spiritual.items.find(item => item.key === 'confession');
    assert.equal(short.done, 2);
    assert.equal(short.passed, false);
    assert.ok(short.percent < 65, `expected under 65, got ${short.percent}`);

    const four = build(['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05']);
    const more = four.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') })
        .spiritual.items.find(item => item.key === 'confession');
    assert.equal(more.done, 4);
    assert.ok(more.percent > 65, `expected above 65, got ${more.percent}`);
});

test('missed notes: the consecutive-month threshold comes from the policy and defaults to three', () => {
    const months = ['2026-08', '2026-09', '2026-10', '2026-11'];
    const two = [{ month: '2026-08', status: 'not_submitted' }, { month: '2026-09', status: 'not_submitted' }];
    const { context, termId } = performanceContext([]);
    const perf = context.TermPerformance;
    const policy = vm.runInContext('SystemConfig.settingsFor("' + termId + '").spiritualPolicy', context);
    assert.equal(perf.nonSubmissionBar(months, two, new Date('2026-12-15T12:00:00'), 3, policy).barred, false);
    assert.equal(perf.nonSubmissionBar(months, two, new Date('2026-12-15T12:00:00'), 2, policy).barred, true);
    const three = [...two, { month: '2026-10', status: 'not_submitted' }];
    const result = perf.nonSubmissionBar(months, three, new Date('2026-12-15T12:00:00'), 3, policy);
    assert.equal(result.barred, true);
    assert.equal(result.threshold, 3);
    // شهر بلا علامة يقطع السلسلة ولا يُحسب عدم تقديم
    const gap = [{ month: '2026-08', status: 'not_submitted' }, { month: '2026-09', status: 'not_submitted' }, { month: '2026-11', status: 'not_submitted' }];
    assert.equal(perf.nonSubmissionBar(months, gap, new Date('2026-12-15T12:00:00'), 3, policy).barred, false);
});

test('missed notes: marks saved as visitation records are read by the term engine', () => {
    const termId = encodeURIComponent('2026 / 2027::الترم الأول');
    const { context } = performanceContext([
        { studentId: 'S1', termId, type: 'spiritualMonthMark', month: '2026-08', status: 'not_submitted', reviewStatus: 'draft' },
        { studentId: 'S1', termId, type: 'spiritualMonthMark', month: '2026-09', status: 'not_submitted', reviewStatus: 'draft' },
        { studentId: 'S1', termId, type: 'spiritualMonthMark', month: '2026-10', status: 'submitted', reviewStatus: 'draft' }
    ]);
    const marks = context.TermPerformance.monthMarks('S1', termId);
    assert.equal(marks.length, 3);
    assert.equal(marks.find(mark => mark.month === '2026-08').status, 'not_submitted');
    const result = context.TermPerformance.calculate({ id: 'S1' }, termId, { today: new Date('2026-12-15T12:00:00') });
    const bar = result.spiritual.nonSubmission;
    assert.equal(bar.confirmed.join(','), '2026-08,2026-09');
    assert.equal(bar.barred, false);
});

test('the reminder record has its own rule branch for the roles he named, and the note grant keeps writing notes only', () => {
    const rules = fs.readFileSync(path.join(workspace, 'firebase/firestore.rules'), 'utf8');
    // الفرع الجديد: نوع التذكير وحده، بنطاق أمين مساعد خدمة إعداد خدام
    assert.match(rules, /function isSpiritualReminderSenderV2\(data\)\s*\{[\s\S]{0,300}data\.get\('type', ''\) == 'spiritualReminder'/);
    assert.match(rules, /isOperatorOrManagerV2\(\)\s*[\s\S]{0,160}isAssistantManagerV2\(\) && canViewStudentV2\(data\.get\('studentId', ''\)\)/);
    // المشغّلون لم يُوسَّعوا: القائمة الخمسة كما هي
    assert.match(rules, /function isOperatorOrManagerV2\(\)\s*\{\s*return hasOperatorRoleV2\(\['priest', 'dev', 'developer', 'admin', 'service_manager'\]\);/);
    // تفويض كتابة النوتة لا يُنشئ تذكيرًا، والفرع الجديد هو الذي يُنشئه
    assert.match(rules, /hasGrantV2\('spiritualNotes', 'create', request\.resource\.data\)\s*&&\s*request\.resource\.data\.get\('type', ''\) != 'spiritualReminder'\)\s*\|\|\s*isSpiritualReminderSenderV2\(request\.resource\.data\);/);
});

test('the reminder writes its record and its notification in one batch, and logs only after it succeeds', () => {
    const db = fs.readFileSync(path.join(workspace, 'public/js/services/database.service.js'), 'utf8');
    assert.match(db, /async sendSpiritualReminder\(\{ note, notification \}\)/);
    const method = db.slice(db.indexOf('async sendSpiritualReminder('), db.indexOf('async updateVisitationNote('));
    assert.match(method, /writeBatch\(db\)/);
    assert.ok(method.indexOf('batch.set(noteRef') < method.indexOf('batch.commit()'), 'the record is part of the batch');
    assert.ok(method.indexOf('COLLECTIONS.NOTIFICATIONS') < method.indexOf('batch.commit()'), 'the notification is part of the same batch');
    assert.match(method, /COLLECTIONS\.NOTIFICATIONS, notificationId/, 'the notification takes its own id');

    const dashboard = fs.readFileSync(path.join(workspace, 'public/js/ui/admin-dashboard.js'), 'utf8');
    const send = dashboard.slice(dashboard.indexOf('async function sendSpiritualReminder('));
    assert.ok(send.indexOf('DB.sendSpiritualReminder') > -1, 'the send goes through the batch');
    assert.equal(send.indexOf('DB.addNotification'), -1, 'no notification written on its own');
    assert.ok(send.indexOf('DB.sendSpiritualReminder') < send.indexOf('DB.addLog'), 'the audit line follows the saved record');
});

test('the four service roles carry one exact name across the app', () => {
    const banned = ['أمين خدمة مساعد', 'أمين مساعد إعداد الخدام', 'أمين مساعد إعداد خدام', 'أمين خدمة إعداد الخدام'];
    const files = [];
    for (const dir of ['public/js', 'firebase']) {
        const walk = folder => {
            for (const entry of fs.readdirSync(path.join(workspace, folder), { withFileTypes: true })) {
                const rel = `${folder}/${entry.name}`;
                if (entry.isDirectory()) walk(rel);
                else if (/\.(js|html|rules)$/.test(entry.name)) files.push(rel);
            }
        };
        walk(dir);
    }
    for (const file of files) {
        const text = fs.readFileSync(path.join(workspace, file), 'utf8');
        for (const bad of banned) assert.equal(text.includes(bad), false, `${file}: still says ${bad}`);
    }
    const shell = fs.readFileSync(path.join(workspace, 'public/js/ui/app-shell.js'), 'utf8');
    assert.match(shell, /label: 'خادم إعداد خدام'/);
    assert.match(shell, /label: 'أمين خدمة إعداد خدام'/);
    assert.match(shell, /label: 'أمين مساعد خدمة إعداد خدام'/);
    assert.match(shell, /label: 'الأب الكاهن'/);
});

test('the permission window check reads every stored window, up to four', () => {
    const rules = fs.readFileSync(path.join(workspace, 'firebase/firestore.rules'), 'utf8');
    // كل تكليف له نافذته، فالنافذة الأولى وحدها لا تكفي
    for (const index of [0, 1, 2, 3]) {
        assert.ok(rules.includes(`permissionWindowMatchesV2(resourcePermissions[${index}], actionNames, data)`), `window ${index} is checked`);
    }
    assert.equal(rules.includes('resourcePermissions[4]'), false, 'no fifth window is read');
    assert.match(rules, /function scopedPermissionMatchesV2\(resourcePermissions, actionNames, data\)\s*\{\s*return resourcePermissions is list/);
});
