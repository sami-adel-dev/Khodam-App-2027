/* node tests/followup-smoke.js from the project root. All records are synthetic. */
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const sandbox = { console, setTimeout, clearTimeout, showToast(){}, showLoading(){}, hideLoading(){} };
sandbox.window = sandbox;
vm.createContext(sandbox);
const sources = ['core/constants','core/system-config','utils/helpers','engines/attendance.engine','engines/coursework.engine','engines/ranking.engine','engines/grading.engine','engines/result.engine','modules/term-performance','services/workflows','utils/exporters','utils/print','ui/reports-center','ui/student-dashboard','content/help-content','ui/help-center'];
for (const item of sources) vm.runInContext(fs.readFileSync(`js/${item}.js`, 'utf8'), sandbox, {filename:item});
const fixture = `
const students = [ ['TEST-1','دارس تجريبي أول','2030','الكتاب الأول'], ['TEST-2','دارس تجريبي ثان','2030','الكتاب الأول'], ['TEST-3','دارس تجريبي ثالث','2030','الكتاب الأول'], ['TEST-4','دارس تجريبي رابع','2031','الكتاب الأول'] ].map(([id,name,batchYear,studyBook])=>({id,name,batchYear,studyBook,status:'نشط',phone1:'010-0000-0000'}));
const exam = (studentId,subject,score,termId='term-1') => ({id:studentId+'_'+subject,studentId,subject,score,termId,maxScore:100,examType:'final'});
const State = { currentUser:{type:'admin',role:'service_manager'},activeTab:{},studyBookFilter:'all',batchFilter:'all' };
const AppData = {
  students, subjects:[{value:'subject1',label:'المادة التجريبية',icon:'📚',books:['الكتاب الأول']},{value:'subject2',label:'مادة ثانية',icon:'📖',books:['الكتاب الأول']}],
  exams:[exam('TEST-1','subject1',85),exam('TEST-2','subject1',85),exam('TEST-3','subject1',49.9),exam('TEST-1','subject2',90),exam('TEST-2','subject2',70),exam('TEST-4','subject2',100),exam('TEST-3','subject2',0,'term-2')],
  attendance:[{studentId:'TEST-1',week:1,lecture:1,status:'present',questionsScore:25,termId:'term-1',type:'attendance'}], evaluations:[{studentId:'TEST-1',courseworkType:'bibleCompetition',score:10,maxScore:20,termId:'term-1'}],
  visitationNotes:[{studentId:'TEST-1',type:'spiritualDaily',noteDate:'2027-01-05',termId:'term-1',items:{gospel:true}}],
  settings:{centerName:'بيانات اختبار فقط',activeTermId:'term-1',termCatalog:[{id:'term-1',studyBook:'الكتاب الأول',startDate:'2027-01-05',endDate:'2027-06-30'}],successPolicy:{},totalWeeks:26}
};
const examRow = (subject,label,percent,status='passed') => ({subject,label,examPercent:percent,grade:percent,examEntered:percent!==null,status});
const approvedTerm = rows => ({termId:'term-1',resultStatus:'approved',approvedAt:'2027-07-01T10:00:00.000Z',studyBook:'الكتاب الأول',verdictKey:'qualified',verdictLabel:'مستوفٍ',sections:{attendance:{percent:90,actualPercent:80},spiritual:{overall:70,items:[{key:'gospel',percent:100}]},yearWork:{total:40,percent:80,items:[{key:'bibleCompetition',score:10}]},exams:{subjects:rows}}});
students[0].academicTerms=[approvedTerm([examRow('subject1','المادة التجريبية',85),examRow('subject2','مادة ثانية',90)])];
students[1].academicTerms=[approvedTerm([examRow('subject1','المادة التجريبية',85),examRow('subject2','مادة ثانية',70)])];
students[2].academicTerms=[approvedTerm([examRow('subject1','المادة التجريبية',49.9,'failed'),examRow('subject2','مادة ثانية',null,'missing')])];
`;
vm.runInContext(fixture,sandbox);
const run = str => vm.runInContext(str,sandbox);
assert.equal(run(`RankingEngine.matches(students[0], 'تجريبي TEST-1')`),true);
assert.equal(run(`RankingEngine.matches(students[0], '٠١٠٠٠٠٠٠٠٠٠')`),true);
assert.deepEqual(Array.from(run(`[49.9,50,64.9,65,75,85].map(n=>RankingEngine.gradeLabel(n).key)`)), ['carried','acceptable','acceptable','good','veryGood','excellent']);
assert.deepEqual(Array.from(run(`Array.from(RankingEngine.examRanks('term-1','batch').bySubject.subject1.values(), item=>item.rank)`)), [1,1,3]);
assert.equal(run(`RankingEngine.examRanks('term-1','book').average.has('TEST-4')`),false);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').provisional.get('TEST-4').total`),1);
assert.match(run(`RankingEngine.examPlace(RankingEngine.examRanks('term-1','batch'), students[3])`), /مبدئي قبل الاعتماد: 1 من 1/);
assert.match(run(`RankingEngine.examPlace(RankingEngine.examRanks('term-1','batch'), students[3])`), /المادة التجريبية/);
assert.match(run(`RankingEngine.examPlace(RankingEngine.examRanks('term-1','batch'), students[2])`), /مبدئي غير مكتمل: 1 من 1/);
assert.match(run(`RankingEngine.examPlace(RankingEngine.examRanks('term-1','batch'), students[2])`), /1 من 2 مادة/);
assert.match(run(`RankingEngine.examPlace(RankingEngine.examRanks('term-1','batch'), students[2])`), /مادة ثانية/);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').standing(students[2]).average`),49.9);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').standing(students[2]).complete`),false);
assert.deepEqual(Array.from(run(`RankingEngine.examRanks('term-1','batch').standing(students[2]).missing`)),['مادة ثانية']);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').average.has('TEST-3')`),false);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').incomplete.get('TEST-3').total`),1);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').standing(students[0]).complete`),true);
assert.equal(run(`RankingEngine.examRanks('term-1','batch').standing(students[3]).approved`),false);
assert.equal(run(`RankingEngine.performanceRanks(students,'term-1','book').spiritualItems.gospel.get('TEST-1').rank`),1);
assert.equal(run(`RankingEngine.performanceRanks(students,'term-1','book').attendance.has('TEST-4')`),false);
assert.equal(run(`ResultEngine.evaluate(students[2],'term-1').sections.exams.subjects[0].status`),'failed');
assert.deepEqual(Array.from(run(`(() => {
  const record = ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-1'),'under_review',{name:'اختبار'});
  const probe = { ...students[0], academicTerms:[record] };
  const before = ResultEngine.staleness(probe,'term-1').stale;
  const saved = AppData.exams.find(item => item.studentId === 'TEST-1' && item.subject === 'subject1');
  const old = saved.score; saved.score = 60;
  const after = ResultEngine.staleness(probe,'term-1').stale;
  saved.score = old;
  return [before, after];
})()`)), [false,true]);
assert.deepEqual(Array.from(run(`['priest','service_manager','assistant_service_manager','developer','admin','servant'].map(role=>canCorrectExamScores({type:'admin',role}))`)),[true,true,true,false,false,false]);
assert.equal(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).rows[2].status`), 'محمولة وتُعاد');
assert.equal(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).rows[1].rank`), 'معتمد: 1 من 3');
assert.equal(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).rows[3].rank`), '—');
assert.match(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).columns.find(column => column.key === 'rank').label`), /معتمد/);
assert.equal(run(`RankingEngine.subjectPlace(RankingEngine.examRanks('term-1','batch'), 'subject1', students[3])`), '—');
assert.equal(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).rows[0].score`), 85);
assert.match(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).rows[2].totalRank`), /مبدئي غير مكتمل/);
assert.match(run(`buildSubjectExam({termId:'term-1',subject:'subject1'}).rows[3].totalRank`), /مبدئي قبل الاعتماد/);
(() => {
  const plan = run(`RankingEngine.buildPublications(students,'term-1')`);
  assert.equal(plan.publications.length, 3);
  assert.equal(plan.meta.approved, 3);
  assert.equal(plan.meta.population, 4);
  assert.equal(JSON.stringify(plan.publications).includes('دارس تجريبي'), false);
  assert.deepEqual(Array.from(Object.keys(plan.publications[0])).sort(), ['approvedAt','batch','book','complete','missing','recorded','studentId','termId','total']);
  assert.deepEqual(Array.from(plan.publications, item => item.batch.rank), [1,2,1]);
  const thin = plan.publications.find(item => item.studentId === 'TEST-3');
  assert.equal(thin.complete,false);
  assert.deepEqual(Array.from(thin.missing), ['مادة ثانية']);
  assert.equal(thin.recorded,1);
  assert.equal(thin.total,2);
  assert.equal(plan.meta.complete,2);
})();
assert.equal(run(`buildMonthlyNote({month:'2027-01'}).rows[0].rank`), '1 من 1');
assert.equal(run(`buildMonthlyNote({month:'2027-01'}).rows[3].rank`), '—');
assert.match(run(`buildResultStatementHtml(students[0],'term-1',1,1)`), /موقف الدارس الحالي بسبب/);
assert.match(run(`buildResultStatementHtml(students[0],'term-1',1,1)`), /ترتيب حالي مستقل عن الاعتماد/);
const thinCard = run(`(() => {
  const record = { termId:'term-1', resultStatus:'approved', approvedAt:'2027-07-01T10:00:00.000Z', verdictKey:'qualified', verdictLabel:'مستوفٍ',
    sections:{ attendance:{percent:90,actualPercent:80}, spiritual:{overall:70,items:[]}, yearWork:{total:40,percent:80,items:[]}, exams:{subjects:[{subject:'subject1',label:'المادة التجريبية',examPercent:85,grade:85,examEntered:true,status:'passed'}]} },
    subjects:[{subject:'subject1',examPercent:85,examEntered:true,status:'passed'}] };
  const probe = { ...students[0], academicTerms:[record] };
  const previous = State.currentUser;
  State.currentUser = { type:'admin', role:'service_manager' };
  const html = renderTermResultCard(probe,'term-1');
  State.currentUser = previous;
  return html;
})()`);
assert.match(thinCard, /الموقف غير محفوظ في اللقطة/);
assert.match(thinCard, /غير محدد في اللقطة/);
assert.deepEqual(Array.from(run(`(() => { const p=TermPerformance.calculate(students[0],'term-1'); return [p.attendancePoints,p.attendanceMax,p.dayScores[0].total]; })()`)),[50,2600,50]);
assert.equal(run(`buildAttendance({termId:'term-1'}).rows[0].eligible`),'غير مستوفى');
assert.deepEqual(Array.from(run(`(() => {
 const record={studentId:'TEST-1',week:1,lecture:2,status:'present',questionsScore:25,termId:'term-1',type:'attendance'};
 AppData.attendance.push(record);
 const full=TermPerformance.calculate(students[0],'term-1');
 record.status='cancelled';
 const cancelled=TermPerformance.calculate(students[0],'term-1');
 AppData.attendance.pop();
 return [full.attendancePoints, full.attendanceMax, cancelled.attendancePoints, cancelled.attendanceMax, cancelled.attendance.held];
})()`)), [100,2600,50,2550,51]);
run(`
  globalThis.__spiritualProbe = counts => {
    const notes = [];
    const months = ['2027-01','2027-02','2027-03','2027-04','2027-05','2027-06'];
    counts.forEach((count, index) => {
      for (let i = 0; i < count; i++) notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: months[index] + '-' + String(i + 1).padStart(2, '0'), items:{ confession:true } });
    });
    return notes;
  };
  globalThis.__confessionPercent = counts => {
    const previous = AppData.visitationNotes;
    AppData.visitationNotes = __spiritualProbe(counts);
    const probe = { id:'TEST-9', name:'دارس تجريبي تاسع', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
    const value = TermPerformance.calculate(probe,'term-1').spiritual.items.find(item => item.key === 'confession').percent;
    AppData.visitationNotes = previous;
    return value;
  };
`);
assert.equal(run(`__confessionPercent([1,1,1,1,0,0])`), 65);
assert.equal(run(`__confessionPercent([1,1,1,1,1,0])`), 82.5);
assert.equal(run(`__confessionPercent([1,1,1,1,1,1])`), 100);
assert.equal(run(`__confessionPercent([1,1,1,0,0,0])`), 48.8);
assert.equal(run(`__confessionPercent([2,0,0,0,0,0])`), 32.5);
assert.equal(run(`__confessionPercent([0,0,0,0,0,0])`), 0);
assert.equal(run(`TermPerformance.termCountPercent(12,12,24)`), 65);
assert.equal(run(`TermPerformance.termCountPercent(18,12,24)`), 82.5);
assert.equal(run(`TermPerformance.termCountPercent(24,12,24)`), 100);
assert.equal(run(`TermPerformance.termCountPercent(30,12,24)`), 100);
assert.equal(run(`TermPerformance.termCountPercent(6,12,24)`), 32.5);
run(`
  globalThis.__dailyPercent = days => {
    const previous = AppData.visitationNotes;
    const months = ['2027-01','2027-02','2027-03','2027-04','2027-05','2027-06'];
    const notes = [];
    months.forEach(month => { for (let d = 1; d <= days; d++) notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(d).padStart(2, '0'), items:{ gospel:true } }); });
    AppData.visitationNotes = notes;
    const probe = { id:'TEST-9', name:'دارس تجريبي تاسع', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
    const value = TermPerformance.calculate(probe,'term-1').spiritual.items.find(item => item.key === 'gospel').percent;
    AppData.visitationNotes = previous;
    return value;
  };
`);
assert.equal(run(`__dailyPercent(21)`), 65);
assert.equal(run(`__dailyPercent(28)`), 100);
assert.equal(run(`__dailyPercent(25)`), 85);
assert.equal(run(`__dailyPercent(14)`), 43.3);
assert.equal(run(`__dailyPercent(0)`), 0);
run(`
  globalThis.__spiritualProbe = (confessionByMonth, communionByMonth) => {
    const months = ['2027-01','2027-02','2027-03','2027-04','2027-05','2027-06'];
    const previous = AppData.visitationNotes;
    const notes = [];
    const push = (month, day, items) => notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(day).padStart(2, '0'), items });
    months.forEach(month => { for (let d = 1; d <= 28; d++) push(month, d, { gospel:true, morningPrayer:true, eveningPrayer:true, nightPrayer:true }); });
    Object.keys(confessionByMonth || {}).forEach(month => { for (let i = 1; i <= confessionByMonth[month]; i++) push(month, i, { confession:true }); });
    Object.keys(communionByMonth || {}).forEach(month => { for (let i = 1; i <= communionByMonth[month]; i++) push(month, i, { communion:true }); });
    AppData.visitationNotes = notes;
    AppData.spiritualMonthMarks = [];
    const probe = { id:'TEST-9', name:'دارس تجريبي تاسع', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
    const result = TermPerformance.calculate(probe, 'term-1');
    const evaluated = ResultEngine.evaluate(probe, 'term-1');
    AppData.visitationNotes = previous;
    AppData.spiritualMonthMarks = [];
    const pick = key => result.spiritual.items.find(item => item.key === key);
    return {
      overall: result.spiritual.overall,
      confession: pick('confession').percent,
      communion: pick('communion').percent,
      spiritualPassed: result.spiritual.passed,
      allItemsPassed: result.spiritual.allItemsPassed,
      shortKeys: result.spiritual.shortItems.map(item => item.key),
      examEntry: evaluated.gates.examEntry,
      catchUp: result.spiritual.catchUpMonths.length
    };
  };
`);
// (١) التعويض داخل البند الواحد عبر الشهور: صفر في يناير، مرة في فبراير، ثلاث في مارس = ٤ في الترم = ٦٥٪
const catchUpItem = run(`__spiritualProbe({'2027-02':1,'2027-03':3},{'2027-01':4,'2027-02':4,'2027-03':4})`);
assert.equal(catchUpItem.confession, 65);
assert.equal(catchUpItem.allItemsPassed, true);
assert.equal(catchUpItem.spiritualPassed, true);
// (٢) متوسط عام فوق ٦٥٪ مع بند تحت الحد: لا يُعوَّض ولا يدخل الامتحان
const averageTrap = run(`__spiritualProbe({'2027-01':1,'2027-02':1},{'2027-01':6,'2027-02':6})`);
assert.ok(averageTrap.overall >= 65);
assert.equal(averageTrap.confession, 32.5);
assert.equal(averageTrap.communion, 65);
assert.deepEqual(Array.from(averageTrap.shortKeys), ['confession']);
assert.equal(averageTrap.allItemsPassed, false);
assert.equal(averageTrap.spiritualPassed, false);
assert.match(run(`renderTermResultCard({id:'TEST-9',name:'دارس تجريبي تاسع',batchYear:'2030',studyBook:'الكتاب الأول',status:'نشط'},'term-1')`), /بنود تحت 65٪/);
// (٣) ثلاث أشهر متتالية بعدم تقديم مؤكد = منع، والفراغ يقطع السلسلة
const months2027 = `['2027-01','2027-02','2027-03','2027-04','2027-05','2027-06']`;
const barThree = run(`TermPerformance.nonSubmissionBar(${months2027},[{month:'2027-01',status:'not_submitted'},{month:'2027-02',status:'not_submitted'},{month:'2027-03',status:'not_submitted'}],'2027-06-15')`);
assert.equal(barThree.streak, 3);
assert.equal(barThree.barred, true);
const barGap = run(`TermPerformance.nonSubmissionBar(${months2027},[{month:'2027-01',status:'not_submitted'},{month:'2027-02',status:'not_submitted'},{month:'2027-04',status:'not_submitted'},{month:'2027-05',status:'not_submitted'}],'2027-06-15')`);
assert.equal(barGap.streak, 2);
assert.equal(barGap.barred, false);
assert.deepEqual(Array.from(barGap.unrecorded), ['2027-03']);
// (٤) الشهور غير المسجلة والشهور المستقبلية لا تُحسب عدم تقديم
const barEmpty = run(`TermPerformance.nonSubmissionBar(${months2027},[],'2027-06-15')`);
assert.equal(barEmpty.streak, 0);
assert.equal(barEmpty.barred, false);
assert.equal(barEmpty.unrecorded.length, 5);
assert.equal(barEmpty.confirmed.length, 0);
const barFuture = run(`TermPerformance.nonSubmissionBar(['2027-07','2027-08','2027-09','2027-10'],[{month:'2027-07',status:'not_submitted'},{month:'2027-08',status:'not_submitted'},{month:'2027-09',status:'not_submitted'}],'2027-06-15')`);
assert.equal(barFuture.months.length, 0);
assert.equal(barFuture.barred, false);
// (٥) الفرق بين الشهر غير المسجل (مبدئي) والشهر المفقود المؤكد (صفر بقرار)
run(`
  globalThis.__provisionalNotes = () => {
    const notes = [];
    const push = (month, day, items) => notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(day).padStart(2, '0'), items });
    ['2027-01','2027-02','2027-03'].forEach(month => { for (let d = 1; d <= 28; d++) push(month, d, { gospel:true, morningPrayer:true, eveningPrayer:true, nightPrayer:true }); });
    for (let i = 1; i <= 4; i++) push('2027-01', i, { confession:true });
    for (let i = 1; i <= 12; i++) push('2027-01', i, { communion:true });
    return notes;
  };
`);
const futureProbe = run(`(() => {
  const previous = AppData.visitationNotes;
  AppData.visitationNotes = __provisionalNotes();
  AppData.spiritualMonthMarks = [];
  const probe = { id:'TEST-9', name:'دارس تجريبي تاسع', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
  const spiritual = TermPerformance.calculate(probe, 'term-1').spiritual;
  AppData.visitationNotes = previous;
  return { provisional: spiritual.provisional, pending: spiritual.pendingMonths.length, confirmed: spiritual.confirmedMissing.length, itemProvisional: spiritual.items[0].provisional };
})()`);
// كل شهور الترم مستقبلية بالنسبة لتاريخ اليوم: كلها مبدئية ولا شيء «مفقود»
assert.equal(futureProbe.provisional, true);
assert.equal(futureProbe.pending, 6);
assert.equal(futureProbe.confirmed, 0);
assert.equal(futureProbe.itemProvisional, true);
const midTerm = run(`(() => {
  const marks = [{ month:'2027-04', status:'not_submitted' }, { month:'2027-05', status:'not_submitted' }];
  const b = TermPerformance.spiritualBreakdown(__provisionalNotes(), SystemConfig.spiritualPolicy(), { period: TermPerformance.period('term-1'), required: 65, marks, today: '2027-06-15' });
  return { pending: b.pendingMonths, unrecorded: b.unrecordedClosed, confirmed: b.confirmedMissing, streak: b.nonSubmission.streak, provisional: b.provisional, short: b.shortItems.map(i => i.key) };
})()`);
// منتصف الترم: ٤ و٥ مفقودان مؤكدًا، ٦ ما زال مفتوحًا، ولا شيء «غير مسجل» بعد التسجيل
assert.deepEqual(Array.from(midTerm.confirmed), ['2027-04','2027-05']);
assert.deepEqual(Array.from(midTerm.pending), ['2027-06']);
assert.deepEqual(Array.from(midTerm.unrecorded), []);
assert.equal(midTerm.streak, 2);
assert.equal(midTerm.provisional, true);
// (٦) حارس الاعتماد: لا اعتماد ونتيجة النوتة مبدئية، ولا يتغير شرط الثلاثة أشهر
const approvalGuardExpr = `(async () => {
  const previous = AppData.visitationNotes;
  const previousAttendance = AppData.attendance;
  AppData.attendance = [];
  for (let week = 1; week <= 26; week++) { AppData.attendance.push({ studentId:'TEST-9', week, lecture:1, status:'present', questionsScore:25, termId:'term-1', type:'attendance' }); AppData.attendance.push({ studentId:'TEST-9', week, lecture:2, status:'present', questionsScore:25, termId:'term-1', type:'attendance' }); }
  const previousWriteAcademic = ResultEngine.writeAcademicTerm;
  const previousWriteCarried = ResultEngine.writeCarried;
  ResultEngine.writeAcademicTerm = async (target, record) => { target.academicTerms = [record]; return record; };
  ResultEngine.writeCarried = async (target, list) => { target.carriedSubjects = list; return list; };
  const probe = { id:'TEST-9', name:'دارس تجريبي تاسع', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط', academicTerms:[] };
  const save = () => {
    probe.academicTerms = [ResultEngine.buildRecord(ResultEngine.evaluate(probe, 'term-1', { today: '2027-07-05' }), 'under_review', { name:'اختبار' })];
    return probe.academicTerms[0];
  };
  const attempt = async () => {
    try { await ResultEngine.markApproved(probe, 'term-1', { name:'اختبار' }, {}); return 'approved'; }
    catch (error) { return String(error.message || error); }
  };
  // أ) قبل نهاية الترم: شهور مستقبلية = مبدئية = اعتماد ممنوع
  AppData.visitationNotes = __provisionalNotes();
  AppData.spiritualMonthMarks = [];
  const earlyRecord = save();
  const earlyProvisional = earlyRecord.sections.spiritual.provisional;
  const earlyResult = await attempt();
  // ب) بعد نهاية الترم: كل شهر مسجل = اعتماد مسموح
  const fullNotes = __provisionalNotes();
  ['2027-04','2027-05','2027-06'].forEach(month => { for (let d = 1; d <= 28; d++) fullNotes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(d).padStart(2, '0'), items:{ gospel:true, morningPrayer:true, eveningPrayer:true, nightPrayer:true } }); });
  for (let i = 1; i <= 12; i++) { fullNotes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: '2027-04-' + String(i).padStart(2,'0'), items:{ confession:true } }); }
  AppData.visitationNotes = fullNotes;
  probe.academicTerms = [];
  const fullRecord = save();
  const fullProvisional = fullRecord.sections.spiritual.provisional;
  const fullResult = await attempt();
  // ج) شهر واحد غير مسجل بعد نهاية الترم = مبدئية = اعتماد ممنوع
  AppData.visitationNotes = fullNotes.filter(note => !String(note.noteDate).startsWith('2027-05'));
  probe.academicTerms = [];
  const gapRecord = save();
  const gapProvisional = gapRecord.sections.spiritual.provisional;
  const gapResult = await attempt();
  // د) شهر مفقود مؤكد لا يجعل النوتة مبدئية، وشرط الثلاثة أشهر يعمل
  AppData.visitationNotes = fullNotes.filter(note => !String(note.noteDate).startsWith('2027-03') && !String(note.noteDate).startsWith('2027-04') && !String(note.noteDate).startsWith('2027-05'));
  AppData.spiritualMonthMarks = [{ studentId:'TEST-9', termId:'term-1', month:'2027-03', status:'not_submitted' },{ studentId:'TEST-9', termId:'term-1', month:'2027-04', status:'not_submitted' },{ studentId:'TEST-9', termId:'term-1', month:'2027-05', status:'not_submitted' }];
  probe.academicTerms = [];
  const barRecord = save();
  AppData.visitationNotes = previous;
  AppData.spiritualMonthMarks = [];
  ResultEngine.writeAcademicTerm = previousWriteAcademic;
  ResultEngine.writeCarried = previousWriteCarried;
  AppData.attendance = previousAttendance;
  return {
    earlyVerdict: earlyRecord.verdictKey,
    fullVerdict: fullRecord.verdictKey,
    gapVerdict: gapRecord.verdictKey,
    barVerdict: barRecord.verdictKey,
    earlyProvisional, earlyResult,
    fullProvisional, fullResult,
    gapProvisional, gapResult,
    barProvisional: barRecord.sections.spiritual.provisional,
    barStreak: barRecord.sections.spiritual.nonSubmission.streak,
    barPassed: barRecord.sections.spiritual.passed
  };
})()`;
const guardPromise = run(`(${approvalGuardExpr})`);
guardPromise.then(guard => {
  assert.equal(guard.earlyProvisional, true);
  assert.equal(guard.earlyVerdict, 'pending');
  assert.match(guard.earlyResult, /لا يمكن اعتماد النتيجة: الحكم موقوف على النوتة الروحية/);
  assert.equal(guard.gapVerdict, 'pending');
  assert.equal(guard.barVerdict, 'denied');
  assert.equal(guard.fullProvisional, false);
  assert.equal(guard.fullResult, 'approved');
  assert.equal(guard.gapProvisional, true);
  assert.match(guard.gapResult, /شهر بلا تسجيل/);
  assert.equal(guard.barProvisional, false);
  assert.equal(guard.barStreak, 3);
  assert.equal(guard.barPassed, false);
  console.log('Approval guard: provisional blocks approval, complete term approves, confirmed-missing keeps the 3-month bar.');
}).catch(error => { console.error(error); process.exit(1); });
const earlyCard = run(`renderTermResultCard({id:'TEST-9',name:'دارس تجريبي تاسع',batchYear:'2030',studyBook:'الكتاب الأول',status:'نشط'},'term-1')`);
assert.match(earlyCard, /نسب البنود <strong>مبدئية<\/strong>/);
assert.match(earlyCard, /\(مبدئي\)/);
assert.match(earlyCard, /حالة البنود \(الأهلية\)/);
// علامة عدم التقديم المؤكدة تمنع الدخول حتى مع بنود مستوفاة
run(`AppData.spiritualMonthMarks = [{studentId:'TEST-9',termId:'term-1',month:'2027-01',status:'not_submitted'},{studentId:'TEST-9',termId:'term-1',month:'2027-02',status:'not_submitted'},{studentId:'TEST-9',termId:'term-1',month:'2027-03',status:'not_submitted'}]`);
run(`globalThis.__todayBackup = Date;`);
const barInResult = run(`(() => {
  const probe = { id:'TEST-9', name:'دارس تجريبي تاسع', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
  const breakdown = TermPerformance.spiritualBreakdown([], SystemConfig.spiritualPolicy(), { period: TermPerformance.period('term-1'), required: 65, marks: AppData.spiritualMonthMarks, today: '2027-06-15' });
  return { streak: breakdown.nonSubmission.streak, barred: breakdown.nonSubmission.barred, passed: breakdown.passed };
})()`);
assert.equal(barInResult.streak, 3);
assert.equal(barInResult.barred, true);
assert.equal(barInResult.passed, false);
run(`AppData.spiritualMonthMarks = []`);
// (٧) المراجعة الشهرية: نسب البند داخل الشهر بنفس مقياس الترم، والتذكير لا يحمل تفصيلًا
const monthly = run(`(() => {
  const make = (month, days, confession, communion) => {
    const notes = [];
    for (let d = 1; d <= days; d++) notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(d).padStart(2,'0'), items:{ gospel:true } });
    for (let i = 1; i <= confession; i++) notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(i).padStart(2,'0'), items:{ confession:true } });
    for (let i = 1; i <= communion; i++) notes.push({ type:'spiritualDaily', studentId:'TEST-9', noteDate: month + '-' + String(i).padStart(2,'0'), items:{ communion:true } });
    return notes;
  };
  const pick = (stats, key) => stats.stats.find(item => item.key === key).percent;
  const twentyOne = TermPerformance.monthlyItemStats(make('2027-02', 21, 1, 2), SystemConfig.spiritualPolicy(), '2027-02');
  const twentyEight = TermPerformance.monthlyItemStats(make('2027-03', 28, 1, 4), SystemConfig.spiritualPolicy(), '2027-03');
  const none = TermPerformance.monthlyItemStats([], SystemConfig.spiritualPolicy(), '2027-04');
  return {
    day21: pick(twentyOne, 'gospel'), conf21: pick(twentyOne, 'confession'), comm21: pick(twentyOne, 'communion'),
    day28: pick(twentyEight, 'gospel'), comm28: pick(twentyEight, 'communion'),
    noneDays: none.days, noneBelow: none.below.length
  };
})()`);
assert.equal(monthly.day21, 65);
assert.equal(monthly.conf21, 100);
assert.equal(monthly.comm21, 65);
assert.equal(monthly.day28, 100);
assert.equal(monthly.comm28, 100);
assert.equal(monthly.noneDays, 0);
const reminder = run(`TermPerformance.spiritualReminder('TEST-9','2027-03','confession')`);
assert.equal(reminder.type, 'spiritual_followup');
assert.equal(reminder.sent, false);
assert.deepEqual(Array.from(reminder.recipients), ['TEST-9']);
assert.ok(!reminder.notification.body.includes('الاعتراف'));
assert.ok(!reminder.notification.title.includes('الاعتراف'));
assert.ok(!/[0-9]/.test(reminder.notification.body));
assert.equal(reminder.learnerDetail.label, 'الاعتراف');
const genericReminder = run(`TermPerformance.spiritualReminder('TEST-9','2027-03',null)`);
assert.equal(genericReminder.learnerDetail, null);
// شهر بلا تسجيل لا يصبح «عدم تقديم مؤكد» من نفسه
const emptyMonth = run(`(() => {
  const b = TermPerformance.spiritualBreakdown([], SystemConfig.spiritualPolicy(), { period: TermPerformance.period('term-1'), required: 65, marks: [], today: '2027-07-05' });
  return { confirmed: b.confirmedMissing, barred: b.nonSubmission.barred, provisional: b.provisional };
})()`);
assert.deepEqual(Array.from(emptyMonth.confirmed), []);
assert.equal(emptyMonth.barred, false);
assert.equal(emptyMonth.provisional, true);
// (٨) شاشات الدارس: المادة باسمها لا باسم الكتاب، والدرجة والدرجة الكلية والتقدير والمركز والتاريخ
const learnerExams = run(`(() => {
  const s = { id:'TEST-5', name:'دارس تجريبي خامس', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
  const previous = AppData.exams;
  AppData.exams = [
    { id:'e1', studentId:'TEST-5', subject:'subject1', studyBook:'الكتاب الأول', score:78, maxScore:100, termId:'term-1', date:'2027-03-11' },
    { id:'e2', studentId:'TEST-5', subject:'subject2', studyBook:'الكتاب الأول', score:40, maxScore:100, termId:'term-1', date:'2027-03-14' },
    { id:'e3', studentId:'TEST-5', subject:'subject1', studyBook:'الكتاب الأول', score:45, maxScore:50, termId:'term-1' },
    { id:'e4', studentId:'TEST-5', subject:'subject2', studyBook:'الكتاب الأول', score:99, maxScore:100, termId:'term-1', resultStatus:'under_review' }
  ];
  const examsTab = renderStudentExams(s);
  const record = renderStudentAcademicRecord(s);
  const grades = renderStudentGradesFull(s);
  AppData.exams = previous;
  return { examsTab, record, grades };
})()`);
assert.match(learnerExams.examsTab, /المادة التجريبية/);
assert.match(learnerExams.examsTab, /مادة ثانية/);
assert.match(learnerExams.examsTab, /الكتاب الأول/);
assert.doesNotMatch(learnerExams.examsTab, /<th>الدرجة الكلية<\/th>/);
assert.match(learnerExams.examsTab, /<strong>45<\/strong> \/ 50 <small class="grade-total">← 90 \/ 100<\/small>/);
assert.match(learnerExams.examsTab, /التقدير/);
assert.doesNotMatch(learnerExams.examsTab, /<th>المركز<\/th>/);
assert.doesNotMatch(learnerExams.record, /<th>المركز<\/th>/);
// الكتاب قبل المادة في رأس الجدول
assert.ok(learnerExams.examsTab.indexOf('<th>الكتاب</th>') < learnerExams.examsTab.indexOf('<th>المادة</th>'));
assert.ok(learnerExams.record.indexOf('<th>الكتاب</th>') < learnerExams.record.indexOf('<th>المادة</th>'));
// درجة غير معتمدة لا تظهر للدارس في أي من الشاشتين
assert.ok(!learnerExams.examsTab.includes('99'));
assert.ok(!learnerExams.record.includes('99'));
assert.match(learnerExams.examsTab, /<strong>78<\/strong> \/ 100/);
// الحد الأقصى ١٠٠: لا تتكرر المعيارية بجوار الخام
assert.doesNotMatch(learnerExams.examsTab, /<strong>78<\/strong> \/ 100 <small class="grade-total">/);
assert.match(learnerExams.examsTab, /<strong>45<\/strong> \/ 50/);
assert.match(learnerExams.examsTab, /90 \/ 100/);
assert.match(learnerExams.record, /المادة التجريبية/);
assert.match(learnerExams.record, /الكتاب الأول/);
assert.match(learnerExams.grades, /مادة ثانية/);
// التاريخ من تاريخ الامتحان فقط، وبدون تاريخ يظهر «—» لا تاريخ الاعتماد
const examDates = run(`(() => {
  const dated = studentExamRow({ subject:'subject1', studyBook:'الكتاب الأول', score:78, maxScore:100, date:'2027-03-11', updatedAt:'2027-07-01T10:00:00.000Z' });
  const undated = studentExamRow({ subject:'subject2', studyBook:'الكتاب الأول', score:40, maxScore:100, updatedAt:'2027-07-01T10:00:00.000Z' });
  const unknown = studentExamRow({ subject:'subject_unknown', studyBook:'الكتاب الأول', score:50, maxScore:100 });
  return { dated, undated, unknown };
})()`);
assert.ok(!examDates.undated.includes('يوليو'));
assert.match(examDates.undated, /data-label="التاريخ">—/);
assert.match(examDates.unknown, /subject_unknown/);
assert.match(examDates.unknown, /subject_unknown/);
const termCard = `renderTermResultCard(students[0],'term-1')`;
assert.match(run(termCard), /متوسط البنود الستة/);
assert.match(run(termCard), /حالة البنود \(الأهلية\)/);
assert.match(run(termCard), /شهور لها تسجيل/);
assert.match(run(termCard), /شهور لها تسجيل: \d+ من \d+/);
assert.match(run(termCard), /مبدئي/);
assert.equal(run(`TermPerformance.calculate(students[0],'term-1').spiritual.recordedMonths !== undefined`), true);
run(`AppData.visitationNotes = [{ type:'spiritualDaily', studentId:'TEST-9', noteDate:'2027-01-05', items:{ gospel:true, confession:true, communion:true, bible:true, praise:true, service:true } }]`);
const noDataCard = `renderTermResultCard({id:'TEST-9',name:'دارس تجريبي تاسع',batchYear:'2030',studyBook:'الكتاب الأول',status:'نشط'},'term-1')`;
assert.match(run(noDataCard), /شهور لها تسجيل: 1 من 6/);
assert.match(run(noDataCard), /شهور لها تسجيل/);
const card = `renderExamScoresCard({subject:'subject1',students,population:students,canEnter:true,canCorrect:canCorrectExamScores(State.currentUser),subjectKey:'testSubject'})`;
assert.match(run(card),/حفظ التعديل/);
run(`State.currentUser={type:'servant',role:'servant',data:{permissions:{grades:{create:true}}}}`);
assert.doesNotMatch(run(card),/حفظ التعديل/);
assert.match(run(card),/محفوظة/);
const writes=[];
sandbox.DB = { saveExamsBulk:async(records,id)=>writes.push({records,id}), examDocumentId:r=>`${r.studentId}_${r.subject}`, setSettings:async()=>{}, addLog:async()=>{}, updateStudent:async()=>{} };
sandbox.document = { getElementById:()=>({dataset:{subject:'subject1'},querySelectorAll:()=>[{dataset:{student:'TEST-1'},value:'77',validity:{valid:true},disabled:false}]}) };
sandbox.renderApp=()=>{};
sandbox.showToast=()=>{}; sandbox.showLoading=()=>{}; sandbox.hideLoading=()=>{};
(async()=>{
 await run(`saveExamForStudent('subject1','TEST-1')`);
 assert.equal(writes.length,0);
 await run(`State.currentUser={type:'admin',role:'assistant_service_manager'}; saveExamForStudent('subject1','TEST-1')`);
 assert.equal(writes[0].id,'TEST-1_subject1');
 assert.equal(writes[0].records[0].score,77);
 const sheets=[];
 sandbox.XLSX={utils:{book_new:()=>({}),aoa_to_sheet:rows=>({rows}),book_append_sheet:(book,sheet,name)=>sheets.push({sheet,name})},writeFile(){}};
 run(`exportTermRankingReports()`);
 assert.deepEqual(sheets.map(item=>item.name),['الحضور','النوتة الروحية','أعمال السنة','الامتحانات']);
 assert.equal(sheets[3].sheet.rows[1][5],77);
 assert.equal(sheets[3].sheet.rows[3][7],'محمولة وتُعاد');
 // المركز المنشور: عرض لقطة الدارس نفسه فقط، ورفض لقطة دارس آخر
 const rankCalls=[];
 sandbox.DB.getOwnPublishedRank = async (studentId, termId) => {
  rankCalls.push({ studentId, termId });
  return { studentId:'TEST-1', termId:'term-1', approvedAt:'2027-07-01T10:00:00.000Z', complete:true, missing:[], recorded:2, total:2, batch:{rank:1,total:2}, book:{rank:1,total:2}, approvedCount:3,
    publishedAt:{ toDate:()=>({ toLocaleString:()=> '١٠‎/٧‎/٢٠٢٧، ٧:٤٥ م' }) } };
 };
 run(`State.currentUser={type:'student',id:'TEST-1',data:{id:'TEST-1',name:'دارس تجريبي أول'}}`);
 const rankTarget={ isConnected:true, textContent:'' };
 sandbox.document={ getElementById:id => id === 'ownPublishedRank' ? rankTarget : null };
 await run(`loadOwnApprovedExamRank('term-1')`);
 assert.equal(rankCalls[0].studentId,'TEST-1');
 assert.match(rankTarget.textContent,/على الدفعة: 1 من 2/);
 assert.match(rankTarget.textContent,/على الكتاب: 1 من 2/);
 assert.match(rankTarget.textContent,/عدد النتائج المعتمدة وقت النشر: 3/);
 assert.match(rankTarget.textContent,/قد يتغير المركز/);
 assert.doesNotMatch(rankTarget.textContent,/دارس تجريبي/);
 assert.doesNotMatch(rankTarget.textContent,/مبدئي/);
 sandbox.DB.getOwnPublishedRank = async () => ({ studentId:'TEST-1', termId:'term-1', approvedAt:'2027-07-01T10:00:00.000Z', complete:false, missing:['مادة ثانية'], recorded:1, total:2, batch:{rank:1,total:1}, book:{rank:1,total:1}, approvedCount:3,
   publishedAt:{ toDate:()=>({ toLocaleString:()=> '١٠‎/٧‎/٢٠٢٧' }) } });
 rankTarget.textContent='';
 await run(`loadOwnApprovedExamRank('term-1')`);
 assert.match(rankTarget.textContent,/مبدئي غير مكتمل/);
 assert.match(rankTarget.textContent,/مواد بلا درجة: مادة ثانية/);
 assert.match(rankTarget.textContent,/1 من 2 مادة/);
 sandbox.DB.getOwnPublishedRank = async () => ({ studentId:'TEST-2', termId:'term-1', approvedAt:'2027-07-01T10:00:00.000Z', batch:{rank:2,total:3} });
 rankTarget.textContent='';
 await run(`loadOwnApprovedExamRank('term-1')`);
 assert.match(rankTarget.textContent,/لا يخص هذا الحساب/);
 assert.doesNotMatch(rankTarget.textContent,/2 من 3/);
 sandbox.DB.getOwnPublishedRank = async () => null;
 rankTarget.textContent='';
 await run(`loadOwnApprovedExamRank('term-1')`);
 assert.match(rankTarget.textContent,/لم يُنشر/);

 // ===== حدود الأهلية: بند راسب مع متوسط ناجح، ٦٥٪ بالضبط، ثلاثة أشهر مؤكدة =====
 // ترم منتهٍ في الماضي (٢٠٢٦) حتى تُحسب كل شهوره منتهية بلا اعتماد على تاريخ التشغيل.
 run(`
 AppData.settings.termCatalog.push({ id:'term-past', studyBook:'الكتاب الأول', startDate:'2026-01-05', endDate:'2026-06-30' });
 window.eligStudent = { id:'TEST-ELIG', name:'دارس أهلية تجريبي', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط' };
 AppData.students.push(window.eligStudent);
 window.eligAttendance = () => {
   AppData.attendance = (AppData.attendance || []).filter(r => r.studentId !== 'TEST-ELIG');
   // ٣٤ محاضرة: ٣٣ كاملة (٥٠ نقطة) وواحدة بـ٤٠ = ١٦٩٠ من ٢٦٠٠ = ٦٥٪ بالضبط
   for (let i = 1; i <= 34; i++) AppData.attendance.push({ studentId:'TEST-ELIG', week:Math.ceil(i / 2), lecture:(i % 2) || 2, status:'present', questionsScore: i === 34 ? 15 : 25, termId:'term-past', type:'attendance' });
 };
 window.eligNotes = (confessionDates) => {
   const months = ['2026-01','2026-02','2026-03','2026-04','2026-05','2026-06'];
   const dates = new Set(confessionDates || []);
   AppData.visitationNotes = (AppData.visitationNotes || []).filter(n => n.studentId !== 'TEST-ELIG');
   months.forEach(month => { for (let day = 1; day <= 28; day++) {
     const noteDate = month + '-' + String(day).padStart(2, '0');
     AppData.visitationNotes.push({ studentId:'TEST-ELIG', type:'spiritualDaily', noteDate, termId:'term-past',
       items:{ gospel:true, morningPrayer:true, eveningPrayer:true, nightPrayer:true, communion:true, confession:dates.has(noteDate) } });
   } });
 };
 window.eligRun = (marks) => {
   AppData.spiritualMonthMarks = marks || [];
   const result = TermPerformance.calculate(window.eligStudent, 'term-past');
   const evaluation = ResultEngine.evaluate(window.eligStudent, 'term-past');
   return {
     attendance: result.attendanceScorePercent, attendancePassed: result.examEligibility.attendance.passed,
     exam: result.examEligibility.eligible, blocked: result.examEligibility.blockedBy,
     lowest: result.examEligibility.spiritual.lowestItem, overall: result.spiritualCommitment,
     spiritualPassed: result.examEligibility.spiritual.passed, barred: result.examEligibility.spiritual.barred,
     streak: result.examEligibility.spiritual.streakMonths, provisional: result.examEligibility.spiritual.provisional,
     service: result.serviceEligibility.eligible, coursework: result.courseworkPercent,
     gateExam: evaluation.gates.examEntry, gateService: evaluation.gates.service,
     evaluationExam: evaluation.examEligibility.eligible, verdict: evaluation.verdict.key
   };
 };
 eligAttendance();
 `);
 // (أ) بند راسب مع متوسط ناجح: الاعتراف صفر والمتوسط ٨٣٫٣ — المتوسط لا يُنجّي البند
 run(`eligNotes([])`);
 const failingItem = run(`eligRun([])`);
 assert.equal(failingItem.attendance, 65);
 assert.equal(failingItem.overall, 83.3);
 assert.equal(failingItem.provisional, false);
 assert.equal(failingItem.spiritualPassed, false);
 assert.equal(failingItem.exam, false);
 assert.equal([...failingItem.blocked].join(','), 'spiritual_item');
 assert.equal(failingItem.lowest.key, 'confession');
 assert.equal(failingItem.lowest.percent, 0);
 assert.equal(failingItem.gateExam, false);
 assert.equal(failingItem.verdict, 'denied');
 // (ب) ٦٥٪ بالضبط: أربعة اعترافات = ٦٥٪ بالضبط، ونقاط الحضور ٦٥٪ بالضبط — يمر ولا يُمنع
 run(`eligNotes(['2026-01-05','2026-02-05','2026-03-05','2026-04-05'])`);
 const exactGate = run(`eligRun([])`);
 assert.equal(exactGate.attendance, 65);
 assert.equal(exactGate.attendancePassed, true);
 assert.equal(exactGate.lowest.key, 'confession');
 assert.equal(exactGate.lowest.percent, 65);
 assert.equal(exactGate.spiritualPassed, true);
 assert.equal(exactGate.exam, true);
 assert.equal(exactGate.blocked.length, 0);
 assert.equal(exactGate.gateExam, true);
 assert.equal(exactGate.evaluationExam, true);
 assert.equal(exactGate.provisional, false);
 // أعمال السنة ليست شرطًا لدخول الامتحان: بلا أعمال سنة يبقى الدخول قائمًا وتُمنع الخدمة وحدها
 assert.equal(exactGate.coursework, 0);
 assert.equal(exactGate.service, false);
 assert.equal(exactGate.gateService, false);
 assert.equal(exactGate.verdict, 'exam_only');
 // (ج) ثلاثة أشهر مؤكدة عدم التقديم = منع، وشهران + شهر غير مسجل لا يمنع
 const threeMonths = run(`eligRun([{studentId:'TEST-ELIG',month:'2026-01',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-02',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-03',status:'not_submitted',termId:'term-past'}])`);
 assert.equal(threeMonths.barred, true);
 assert.equal([...threeMonths.streak].length, 3);
 assert.equal(threeMonths.exam, false);
 assert.equal([...threeMonths.blocked].join(','), 'spiritual_bar');
 assert.equal(threeMonths.gateExam, false);
 const twoMonths = run(`eligRun([{studentId:'TEST-ELIG',month:'2026-01',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-02',status:'not_submitted',termId:'term-past'}])`);
 assert.equal(twoMonths.barred, false);
 assert.equal(twoMonths.exam, true);
 // مفتاح واحد لكل بوابة: الأسماء القديمة مشتقة من المصدر الواحد
 assert.equal(run(`SystemConfig.successPolicy().attendanceRequired === SystemConfig.successPolicy().minExamEntryPercent`), true);
 assert.equal(run(`SystemConfig.spiritualPolicy().fulfillmentPercent === SystemConfig.successPolicy().spiritualRequired`), true);
 assert.equal(run(`SystemConfig.termPolicies('term-1').spiritualPolicy.fulfillmentPercent === SystemConfig.termPolicies('term-1').successPolicy.spiritualRequired`), true);
 // تقارير الأهلية تقرأ من الحكم الموحّد: تقرير الامتحان يعرض الحضور والنوتة فقط، والشامل يعرض الحكمين
 const examReport = run(`buildExamEligibility({ termId:'term-past' })`);
 const examKeys = Array.from(examReport.columns, column => column.key).join(',');
 assert.equal(examKeys, 'id,name,book,attendance,attendanceRequired,lowestItem,spiritualRequired,examEntry,reason');
 assert.equal(examKeys.includes('coursework'), false);
 const fullReport = run(`buildEligibilityFull({ termId:'term-past' })`);
 const fullKeys = Array.from(fullReport.columns, column => column.key).join(',');
 assert.equal(fullKeys.includes('examEntry'), true);
 assert.equal(fullKeys.includes('service'), true);
 assert.equal(fullKeys.includes('coursework'), true);
 const exactRow = Array.from(examReport.rows).find(row => row.id === 'TEST-ELIG');
 assert.equal(exactRow.examEntry, 'يدخل الامتحان');
 assert.equal(exactRow.lowestItem, 'الاعتراف 65%');
 run(`eligRun([{studentId:'TEST-ELIG',month:'2026-01',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-02',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-03',status:'not_submitted',termId:'term-past'}])`);
 const blockedReport = run(`buildNotEligible({ termId:'term-past' })`);
 const blockedRow = Array.from(blockedReport.rows).find(row => row.id === 'TEST-ELIG');
 assert.ok(blockedRow);
 assert.equal(blockedRow.examEntry, 'ممنوع');
 assert.ok(blockedRow.reason && blockedRow.reason !== '—');
 assert.equal(Array.from(blockedReport.rows).filter(row => row.examEntry === 'ممنوع').length, blockedReport.rows.length);
 // تقارير الأقسام منفصلة: النوتة بستة بنودها، أعمال السنة ببنودها، ودرجات المواد
 run(`eligNotes(['2026-01-05','2026-02-05','2026-03-05','2026-04-05'])`);
 run(`eligRun([])`);
 const noteReport = run(`buildSpiritualItemsReport({ termId:'term-past' })`);
 assert.equal(Array.from(noteReport.columns, column => column.key).join(','), 'id,name,book,note_gospel,note_morningPrayer,note_eveningPrayer,note_nightPrayer,note_confession,note_communion,total,lowest,state');
 const noteRow = Array.from(noteReport.rows).find(row => row.id === 'TEST-ELIG');
 assert.equal(noteRow.note_confession, '65%');
 assert.equal(noteRow.note_gospel, '100%');
 assert.equal(noteRow.total, '94.2%');
 assert.equal(noteRow.lowest, '—');
 assert.equal(noteRow.state, 'مستوفى');
 run(`eligNotes([])`);
 const noteRowFailing = Array.from(run(`buildSpiritualItemsReport({ termId:'term-past' }).rows`)).find(row => row.id === 'TEST-ELIG');
 assert.equal(noteRowFailing.note_confession, '0%');
 assert.match(String(noteRowFailing.lowest), /الاعتراف 0%/);
 assert.equal(noteRowFailing.state, 'غير مستوفٍ');
 run(`eligRun([{studentId:'TEST-ELIG',month:'2026-01',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-02',status:'not_submitted',termId:'term-past'},{studentId:'TEST-ELIG',month:'2026-03',status:'not_submitted',termId:'term-past'}])`);
 const noteRowBarred = Array.from(run(`buildSpiritualItemsReport({ termId:'term-past' }).rows`)).find(row => row.id === 'TEST-ELIG');
 assert.match(String(noteRowBarred.state), /ممنوع: عدم تقديم 3 أشهر/);
 const workReport = run(`buildCourseworkItemsReport({ termId:'term-past' })`);
 const workKeys = Array.from(workReport.columns, column => column.key);
 assert.equal(workKeys.slice(0, 3).join(','), 'id,name,book');
 assert.equal(workKeys.slice(-3).join(','), 'total,percent,state');
 assert.equal(workKeys.length, 3 + run(`CourseworkEngine.types().length + CourseworkEngine.bonusItems().length`) + 3);
 const workRow = Array.from(workReport.rows).find(row => row.id === 'TEST-ELIG');
 assert.equal(workRow.percent, '0%');
 assert.match(String(workRow.state), /تحت 55%/);
 assert.match(String(workRow.total), /^0 من /);
 const firstWorkKey = `work_${run(`CourseworkEngine.types()[0].key`)}`;
 assert.match(String(workRow[firstWorkKey]), /^0 من \d+ = 0%$/);
 run(`AppData.evaluations.push({ studentId:'TEST-ELIG', courseworkType: CourseworkEngine.types()[0].key, score:20, maxScore:20, termId:'term-past' })`);
 const workRowScored = Array.from(run(`buildCourseworkItemsReport({ termId:'term-past' }).rows`)).find(row => row.id === 'TEST-ELIG');
 assert.match(String(workRowScored[firstWorkKey]), /20 من 20 = 100%/);
 assert.notEqual(workRowScored.percent, '0%');
 const examGrades = run(`buildExamGradesReport({ termId:'term-1' })`);
 const examGradeKeys = Array.from(examGrades.columns, column => column.key);
 assert.equal(examGradeKeys.slice(0, 3).join(','), 'id,name,book');
 assert.equal(examGradeKeys.slice(3, 5).join(','), 'subject_subject1,subject_subject2');
 assert.equal(examGradeKeys.slice(-3).join(','), 'recorded,state,missing');
 const gradeRow = Array.from(examGrades.rows).find(row => row.id === 'TEST-1');
 const savedScore = run(`AppData.exams.find(item => item.studentId === 'TEST-1' && item.subject === 'subject1' && item.termId === 'term-1').score`);
 assert.equal(gradeRow.subject_subject1, `${savedScore}%`);
 assert.equal(gradeRow.recorded, '2 من 2');
 assert.equal(gradeRow.state, 'كل المواد مسجلة');
 const gradeRowEmpty = Array.from(examGrades.rows).find(row => row.id === 'TEST-ELIG');
 assert.equal(gradeRowEmpty.subject_subject1, '—');
 assert.equal(gradeRowEmpty.recorded, '0 من 2');
 assert.match(String(gradeRowEmpty.missing), /المادة التجريبية/);
 assert.equal(String(JSON.stringify(examGrades)).includes('المتوسط'), false);
 // تقرير الأهلية بقي جدولًا (لا كتلة)، والتقرير الشامل بقي ملخصًا بالحكمين
 assert.equal(examReport.blocks, undefined);
 assert.equal(fullReport.blocks, undefined);
 assert.equal(Array.isArray(fullReport.rows), true);
 // سجل الاحتساب يحمل قيم السياسة نفسها، لا اسم ترم ولا حكمًا فقط
 run(`AppData.settings = { ...AppData.settings, termSnapshots: {}, termSnapshotHistory: {} }`);
 const recordSnapshot = run(`ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-1'),'under_review',{name:'اختبار'})`);
 assert.equal(recordSnapshot.limits.minExamEntryPercent, 65);
 assert.equal(recordSnapshot.policyUsed.successPolicy.minExamEntryPercent, 65);
 assert.equal(recordSnapshot.policyUsed.successPolicy.spiritualRequired, 65);
 assert.equal(recordSnapshot.policyUsed.spiritualPolicy.confessionTermMin, 4);
 assert.equal(recordSnapshot.policyUsed.spiritualPolicy.communionTermMin, 12);
 assert.equal(recordSnapshot.policyUsed.spiritualPolicy.recordDays, 21);
 assert.equal(Array.from(recordSnapshot.policyUsed.courseworkTypes).length > 0, true);
 assert.equal(recordSnapshot.policyUsed.frozen, false);
 assert.equal(recordSnapshot.policyUsed.termId, 'term-1');
 // تغيير الإعدادات بعد الاحتساب لا يغيّر القيم المحفوظة في السجل
 run(`AppData.settings.successPolicy = { minExamEntryPercent: 80, spiritualRequired: 75 }`);
 const recordAfterChange = run(`ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-1'),'under_review',{name:'اختبار'})`);
 assert.equal(recordAfterChange.limits.minExamEntryPercent, 80);
 assert.equal(recordAfterChange.policyUsed.successPolicy.minExamEntryPercent, 80);
 assert.equal(recordSnapshot.limits.minExamEntryPercent, 65);
 assert.equal(recordSnapshot.policyUsed.successPolicy.spiritualRequired, 65);
 run(`AppData.settings.successPolicy = {}`);
 // الترم المجمّد: السجل يحمل اللقطة نفسها معلّمة
 run(`AppData.settings.termSnapshots = { 'term-frozen': { capturedAt:'2026-01-01T00:00:00.000Z', successPolicy:{ minExamEntryPercent:80, spiritualRequired:70, courseworkRequired:60 }, spiritualPolicy:{ confessionTermMin:5 }, delayPolicy:{}, termPeriod:{ id:'term-frozen', startDate:'2026-01-05', endDate:'2026-06-30' } } }`);
 const frozenRecord = run(`ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-frozen'),'under_review',{name:'اختبار'})`);
 assert.equal(frozenRecord.policyUsed.frozen, true);
 assert.equal(frozenRecord.policyUsed.successPolicy.minExamEntryPercent, 80);
 assert.equal(frozenRecord.policyUsed.spiritualPolicy.confessionTermMin, 5);
 assert.equal(frozenRecord.policyUsed.spiritualPolicy.fulfillmentPercent, 70);
 run(`AppData.settings.termSnapshots = {}`);
 // سياسة الترم المجمّدة تحكم التقرير، لا الإعدادات الحية
 run(`AppData.settings.termSnapshots = { 'term-frozen': { capturedAt:'2026-01-01T00:00:00.000Z', successPolicy:{ minExamEntryPercent:80, spiritualRequired:70, courseworkRequired:60 }, spiritualPolicy:{}, delayPolicy:{}, termPeriod:{ id:'term-frozen', startDate:'2026-01-05', endDate:'2026-06-30' } } }`);
 assert.equal(run(`reportsSuccess('term-frozen').minExamEntryPercent`), 80);
 assert.equal(run(`reportsSuccess('term-frozen').attendanceRequired`), 80);
 assert.equal(run(`reportsSuccess('term-past').minExamEntryPercent`), 65);
 assert.equal(run(`SystemConfig.termPolicies('term-frozen').spiritualPolicy.fulfillmentPercent`), 70);
 assert.equal(run(`SystemConfig.termPolicies('term-frozen').frozen`), true);
 assert.equal(run(`SystemConfig.termPolicies('term-past').frozen`), false);
 run(`AppData.settings.termSnapshots = {}`);
 // لقطة سياسة الترم: تُحفظ مع الحفظ، وتُثبَّت لحظة الاعتماد، ولا تُغيّر بأثر رجعي
 run(`AppData.settings = { ...AppData.settings, termSnapshots: {}, termSnapshotHistory: {} }`);
 run(`window.DB = {
   updateStudent: async (id, patch) => { const i = AppData.students.findIndex(item => String(item.id) === String(id)); if (i !== -1) AppData.students[i] = { ...AppData.students[i], ...patch }; },
   addLog: async () => {},
   setSettings: async (next) => { AppData.settings = next; }
 };`);
 run(`AppData.settings.termCatalog.push({ id:'term-new', studyBook:'الكتاب الأول', startDate:'2026-07-05', endDate:'2026-12-20' })`);
 const savedSnapshot = run(`(() => {
   const next = SystemConfig.snapshotInto({ ...AppData.settings, activeTermId:'term-new', settingsVersion:'2.0', successPolicy:{ minExamEntryPercent:70, spiritualRequired:60 }, spiritualPolicy:{ recordDays:25 } });
   AppData.settings = next;
   const snap = next.termSnapshots['term-new'];
   return { captured:Boolean(snap), minExam:snap && snap.successPolicy.minExamEntryPercent, noteGate:snap && snap.successPolicy.spiritualRequired,
     recordDays:snap && snap.spiritualPolicy.recordDays, source:snap && snap.source,
     attendanceAlias:snap && snap.successPolicy.attendanceRequired, noteAlias:snap && snap.spiritualPolicy.fulfillmentPercent };
 })()`);
 assert.equal(savedSnapshot.captured, true);
 assert.equal(savedSnapshot.minExam, 70);
 assert.equal(savedSnapshot.noteGate, 60);
 assert.equal(savedSnapshot.recordDays, 25);
 assert.equal(savedSnapshot.source, 'settings-save');
 assert.equal(savedSnapshot.attendanceAlias, 70);
 assert.equal(savedSnapshot.noteAlias, 60);
 assert.equal(run(`SystemConfig.termPolicies('term-new').frozen`), true);
 run(`AppData.settings = { ...AppData.settings, successPolicy: {}, spiritualPolicy: {} }`);
 // ترم فيه نتيجة معتمدة لا تُمس لقطته بالحفظ (منع الأثر الرجعي)
 run(`AppData.settings.termCatalog.push({ id:'term-locked', studyBook:'الكتاب الأول', startDate:'2026-01-05', endDate:'2026-06-30' })`);
 const protectedSnapshot = run(`(() => {
   const student = { id:'TEST-LOCK', name:'دارس مقفول', batchYear:'2030', studyBook:'الكتاب الأول', status:'نشط',
     academicTerms:[{ termId:'term-locked', resultStatus:'approved', approvedAt:'2026-07-01T00:00:00.000Z' }] };
   AppData.students.push(student);
   const locked = SystemConfig.termHasApprovedResults('term-locked');
   const next = SystemConfig.snapshotInto({ ...AppData.settings, activeTermId:'term-locked', successPolicy:{ minExamEntryPercent:90 } });
   AppData.students = AppData.students.filter(item => item.id !== 'TEST-LOCK');
   return { locked, captured: Boolean(next.termSnapshots && next.termSnapshots['term-locked']) };
 })()`);
 assert.equal(protectedSnapshot.locked, true);
 assert.equal(protectedSnapshot.captured, false);
 // الاعتماد يثبّت اللقطة من القيم التي حُكم بها فعلًا
 await run(`ResultEngine.apply(AppData.students.find(item => item.id === 'TEST-ELIG'), 'term-past', { status:'under_review', actor:{ name:'اختبار' } })`);
 await run(`ResultEngine.markApproved(AppData.students.find(item => item.id === 'TEST-ELIG'), 'term-past', { name:'اختبار' })`);
 assert.equal(run(`Boolean(SystemConfig.termSnapshot('term-past'))`), true);
 assert.equal(run(`SystemConfig.termSnapshot('term-past').successPolicy.minExamEntryPercent`), 65);
 assert.equal(run(`SystemConfig.termSnapshot('term-past').spiritualPolicy.confessionTermMin`), 4);
 assert.equal(run(`SystemConfig.termSnapshot('term-past').spiritualPolicy.communionTermMin`), 12);
 assert.equal(run(`SystemConfig.termSnapshot('term-past').source`), 'approval');
 assert.equal(run(`SystemConfig.termPolicies('term-past').frozen`), true);
 assert.equal(run(`SystemConfig.termHasApprovedResults('term-past')`), true);
 // تغيير النسب بعد الاعتماد: الترم المعتمد والمثبّت يبقيان على قيمهما
 run(`AppData.settings = { ...AppData.settings, successPolicy: { minExamEntryPercent: 80, spiritualRequired: 70 } }`);
 assert.equal(run(`SystemConfig.termPolicies('term-past').successPolicy.minExamEntryPercent`), 65);
 assert.equal(run(`SystemConfig.termPolicies('term-new').successPolicy.minExamEntryPercent`), 70);
 assert.equal(run(`SystemConfig.termPolicies('term-1').successPolicy.minExamEntryPercent`), 80);
 assert.equal(run(`SystemConfig.termPolicies('term-1').frozen`), false);
 // تغيّر النسب بعد الاحتساب يجعل السجل «متقادمًا» فلا يُعتمد كما هو
 const staleByPolicy = run(`(() => {
   const saved = ResultEngine.buildRecord(ResultEngine.evaluate(students[0], 'term-1'), 'under_review', { name:'اختبار' });
   const student = { ...students[0], academicTerms:[saved] };
   const live = ResultEngine.evaluate(student, 'term-1');
   return { changed: ResultEngine.policyChanged(saved, live), stale: ResultEngine.staleness(student, 'term-1').stale };
 })()`);
 assert.equal(staleByPolicy.changed, false);
 run(`AppData.settings = { ...AppData.settings, successPolicy: { minExamEntryPercent: 60, spiritualRequired: 70 } }`);
 const staleAfter = run(`(() => {
   const saved = ResultEngine.buildRecord(ResultEngine.evaluate(students[0], 'term-1'), 'under_review', { name:'اختبار' });
   const student = { ...students[0], academicTerms:[saved] };
   const live = ResultEngine.evaluate(student, 'term-1');
   return { changed: ResultEngine.policyChanged(saved, live) };
 })()`);
 assert.equal(staleAfter.changed, false);
 run(`AppData.settings = { ...AppData.settings, successPolicy: {} }`);
 // تنظيف بيانات البروفة
 run(`AppData.students = AppData.students.filter(item => item.id !== 'TEST-ELIG'); AppData.attendance = AppData.attendance.filter(item => item.studentId !== 'TEST-ELIG'); AppData.visitationNotes = AppData.visitationNotes.filter(item => item.studentId !== 'TEST-ELIG'); AppData.spiritualMonthMarks = [];`);
 console.log('Passed: eligibility boundaries (failing item with passing average, exact 65%, three confirmed months), single gate key, unified eligibility in reports.');
 console.log('Passed: search, exact grade boundaries, ranks/ties, missing exams, role guard, authorized correction, four-sheet data, own published rank only.');
/* ─── من نفّذ: الاسم والدور والحساب لحظة الفعل، وتظهر في السجل المطبوع ─── */
{
  const rec = run(`ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-1'),'approved',{uid:'u-priest-1',name:'الأب كيرلس',role:'priest'})`);
  assert.equal(rec.computedBy, 'الأب كيرلس');
  assert.equal(rec.computedById, 'u-priest-1');
  assert.equal(rec.computedByRole, 'priest');
  assert.equal(rec.computedByRoleLabel, 'الأب الكاهن');
  assert.equal(rec.approvedBy, 'الأب كيرلس');
  assert.equal(rec.approvedById, 'u-priest-1');
  assert.equal(rec.approvedByRoleLabel, 'الأب الكاهن');

  const snap = run(`(() => {
    AppData.settings = SystemConfig.snapshotInto({ ...AppData.settings, activeTermId: 'term-2', termCatalog: [...(AppData.settings.termCatalog || []), { id: 'term-2', studyBook: 'الكتاب الأول' }] }, { uid: 'u-sm-9', name: 'أمين الخدمة مينا', role: 'service_manager' });
    return { snapshot: AppData.settings.termSnapshots['term-2'], meta: AppData.settings.settingsMeta };
  })()`);
  assert.equal(snap.snapshot.capturedBy, 'أمين الخدمة مينا');
  assert.equal(snap.snapshot.capturedById, 'u-sm-9');
  assert.equal(snap.snapshot.capturedByRole, 'service_manager');
  assert.match(snap.snapshot.capturedByRoleLabel, /أمين خدمة/);
  assert.equal(snap.meta.updatedById, 'u-sm-9');

  const rec2 = run(`ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-2'),'under_review',{uid:'u-x',name:'محتسب اختبار',role:'service_manager'})`);
  assert.equal(rec2.policyUsed.frozen, true);
  assert.equal(rec2.policyUsed.setBy.name, 'أمين الخدمة مينا');
  assert.equal(rec2.policyUsed.setBy.uid, 'u-sm-9');

  const summary = run(`ResultEngine.policySummary({ successPolicy:{minExamEntryPercent:65,spiritualRequired:65,courseworkRequired:55,minSubjectPass:50}, spiritualPolicy:{recordDays:21,confessionTermMin:4,confessionTermFull:6,communionTermMin:12,communionTermFull:24} })`);
  assert.match(summary, /الحضور 65%/);
  assert.match(summary, /اعتراف 4\/6/);
  assert.match(summary, /تناول 12\/24/);

  const diff = run(`SystemConfig.settingsDiff({ successPolicy: { minExamEntryPercent: 65 }, spiritualPolicy: { recordDays: 21 } }, { successPolicy: { minExamEntryPercent: 70 }, spiritualPolicy: { recordDays: 21 } })`);
  assert.equal(diff.length, 1);
  assert.equal(diff[0].path, 'successPolicy.minExamEntryPercent');
  assert.equal(diff[0].from, 65);
  assert.equal(diff[0].to, 70);

  const logged = [];
  const previousDb = sandbox.DB;
  sandbox.DB = { addLog: async log => { logged.push(log); } };
  run(`State.currentUser={type:'admin',role:'priest',data:{uid:'u-p',name:'الأب كيرلس'}}`);
  await run(`SystemConfig.logSettingChanges({ successPolicy: { minExamEntryPercent: 65 } }, { successPolicy: { minExamEntryPercent: 70 } }, 'السياسات واللوائح')`);
  sandbox.DB = previousDb;
  const entry = logged[0];
  assert.equal(entry.auditType, 'policy_change');
  assert.equal(entry.actorName, 'الأب كيرلس');
  assert.equal(entry.actorUid, 'u-p');
  assert.equal(entry.actorRoleLabel, 'الأب الكاهن');
  assert.equal(entry.changesCount, 1);
  assert.equal(entry.changes[0].label, 'حد الحضور لدخول الامتحان (%)');
  assert.equal(entry.changes[0].from, '65');
  assert.equal(entry.changes[0].to, '70');

  const auditRows = run(`(() => {
    AppData.logs = [{ action: 'تغيير قيم — السياسات واللوائح', auditType: 'policy_change', scope: 'السياسات واللوائح', termId: 'term-2', actorName: 'الأب كيرلس', actorRoleLabel: 'الأب الكاهن', timestamp: { seconds: 1 }, changes: [{ path: 'successPolicy.minExamEntryPercent', label: 'حد الحضور لدخول الامتحان (%)', from: '65', to: '70' }] }];
    return buildAudit();
  })()`);
  assert.equal(auditRows.rows.length, 1);
  assert.equal(auditRows.rows[0].user, 'الأب كيرلس');
  assert.equal(auditRows.rows[0].role, 'الأب الكاهن');
  assert.equal(auditRows.rows[0].from, '65');
  assert.equal(auditRows.rows[0].to, '70');

  const printed = run(`(() => {
    const record = ResultEngine.buildRecord(ResultEngine.evaluate(students[0],'term-1'),'approved',{uid:'u-priest-1',name:'الأب كيرلس',role:'priest'});
    const probe = { ...students[0], academicTerms: [record] };
    return { statement: buildResultStatementHtml(probe, 'term-1', 1, 1), file: buildStudentAcademicFileHtml(probe, 1, 1) };
  })()`);
  assert.match(printed.statement, /الأب كيرلس/);
  assert.match(printed.statement, /ضبطها/);
  assert.match(printed.statement, /الأب الكاهن/);
  assert.match(printed.file, /الأب كيرلس/);
}

{
  /* مركز المساعدة: الشرح في مكان واحد، والأرقام تُقرأ من الإعدادات لا تُكتب نصًّا. */
  const studentUser = { type:'student', role:'student', data:{ uid:'u-st', name:'دارس تجريبي' } };
  const servantUser = { type:'servant', role:'servant', data:{ uid:'u-sv', name:'خادم تجريبي', permissions:{} } };
  const servantWide = { type:'servant', role:'servant', data:{ uid:'u-sv2', name:'خادم بصلاحيات', permissions:{ system:{edit:true}, audit:{viewAuditLog:true} } } };
  const priestUser = { type:'admin', role:'priest', data:{ uid:'u-p', name:'الأب كيرلس', role:'priest' } };
  const managerUser = { type:'admin', role:'service_manager', data:{ uid:'u-sm', name:'أمين الخدمة مينا', role:'service_manager' } };

  const ids = user => run(`HelpContent.visible(${JSON.stringify(user)}).map(t=>t.id)`);
  const studentIds = ids(studentUser), servantIds = ids(servantUser), priestIds = ids(priestUser), managerIds = ids(managerUser);

  assert.ok(studentIds.length >= 6);
  assert.ok(studentIds.every(id => id.startsWith('student-') || id === 'tabs-student'));
  assert.ok(!studentIds.some(id => id.startsWith('staff-') || id === 'tabs-servant'));
  assert.ok(servantIds.every(id => !['staff-settings','staff-audit','tabs-priest','tabs-manager','tabs-admin'].includes(id)));
  assert.ok(ids(servantWide).every(id => !['staff-settings','staff-audit'].includes(id)), 'الإعدادات والسجل بالأدوار لا بالصلاحيات');
  assert.ok(priestIds.includes('staff-settings') && priestIds.includes('staff-audit') && priestIds.includes('tabs-priest'));
  assert.ok(managerIds.includes('staff-settings') && managerIds.includes('tabs-manager'));

  const closed = run(`(() => {
    const user = ${JSON.stringify(servantUser)};
    const topic = HelpContent.topic('staff-settings');
    let shown = null;
    showModal = html => { shown = html; };
    HelpCenter._user = null;
    State.currentUser = user;
    HelpCenter.open('staff-settings');
    return shown;
  })()`);
  assert.equal(closed, null, 'خادم لا يفتح موضوع إعدادات النظام حتى بالاستدعاء المباشر');

  /* الأرقام تُقرأ لحظة العرض: تغيير حد من الإعدادات يغيّر نص الشرح نفسه. */
  const beforeText = run(`HelpContent.topic('student-coursework').body()`);
  const originalPolicy = run(`JSON.stringify(AppData.settings.successPolicy || {})`);
  run(`AppData.settings.successPolicy = Object.assign({}, AppData.settings.successPolicy || {}, { courseworkRequired: 47 });`);
  const afterText = run(`HelpContent.topic('student-coursework').body()`);
  run(`AppData.settings.successPolicy = ${originalPolicy};`);
  assert.notEqual(beforeText, afterText);
  assert.match(afterText, /47/);
  assert.ok(!/55%/.test(afterText));

  const link = run(`helpLink('staff-spiritual')`);
  assert.match(link, /openHelpTopic\('staff-spiritual'\)/);
  assert.match(link, /help-link/);
  const overview = run(`renderTermPerformanceOverview(students)`);
  assert.match(overview, /help-link/);

  /* مدخل المساعدة لازم يكون في القائمة الجانبية لكل دور، لا في شريط تبويبات اللوحة فقط. */
  const navSrc = fs.readFileSync('js/ui/navigation.js', 'utf8');
  assert.equal((navSrc.match(/navItem\('help'/g) || []).length, 3, 'مدخل مساعدة في قوائم الإدارة والكاهن وأمين الخدمة');
  assert.equal((navSrc.match(/sNav\('help'/g) || []).length, 1, 'ومدخل واحد في قائمة الدارس');

  /* الشاشات للدارس تحمل الحكم والرقم فقط؛ جمل شرح القاعدة تبقى في مركز المساعدة. */
  const studentSrc = ['js/ui/student-dashboard.js','js/modules/term-performance.js','js/modules/students.js'].map(f => fs.readFileSync(f, 'utf8')).join('\n');
  ['للعرض فقط ولا يدخل', 'لا يعوّضها ارتفاع بند', 'لا يثبت عدم التقديم', 'لا يُرسل أي إشعار', 'حسب الحدود المحفوظة'].forEach(phrase => {
    assert.ok(!studentSrc.includes(phrase), 'شرح بقي في شاشة الدارس: ' + phrase);
  });

  /* وشاشات الإدارة كذلك: خرج الشرح وبقي الحكم والرقم والتحذير التشغيلي. */
  const staffSrc = ['js/ui/admin-dashboard.js','js/ui/reports-center.js','js/modules/term-performance.js','js/modules/students.js'].map(f => fs.readFileSync(f, 'utf8')).join('\n');
  ['البحث يعيد رسم الجدول', 'غياب التسجيل لا يثبت عدم التقديم', 'المراجعة الشهرية واعتمادها منفصلان', 'تقويم الكتب والترمات هو مصدر التواريخ', 'تثبيت نسخة من المناهج والأوزان', 'حسب قواعد Firestore', 'المعاينة تقرأ فقط ولا تكتب', 'وتحديد دخولها في المجموع والمسابقات', 'أوزان العرض فقط', 'التأخير تراكمي', 'لأن قواعد Firestore تمنع', 'اختر القسم ثم التقرير', 'يجمّع السجل الحضور', 'الاعتماد هو الذي ينشر النتيجة للدارس', 'عند إكمال الكتب الأربعة ينتقل الدارس'].forEach(phrase => {
    assert.ok(!staffSrc.includes(phrase), 'شرح بقي في شاشة الإدارة: ' + phrase);
  });
}

 if (process.argv.includes('--preview')) {
  run(`State.currentUser={type:'admin',role:'service_manager'}; window.DB={};`);
  let printed = '';
  sandbox.window.open = () => ({document:{write: html => { printed = html; }, close(){}}});
  sandbox.document.querySelectorAll = () => [];
  run(`openPrintWindow(buildResultStatementHtml(students[0],'term-1',1,1),'معاينة الطباعة ببيانات اختبار')`);
  fs.writeFileSync('/tmp/khodam-v9-print.html', printed.replace(/<script>[\s\S]*?<\/script>/, ''));
  const code = sources.map(item=>fs.readFileSync(`js/${item}.js`,'utf8')).join('\n');
  const css = `body{font-family:Arial,sans-serif;background:#eff3f9;color:#192e4a;margin:0;padding:28px}main{max-width:1510px;margin:auto}.card{background:white;border-radius:12px;padding:18px;margin-bottom:22px;border:1px solid #dae1ea}.card-title{font-size:22px;font-weight:bold}.flex-between,.filters-bar{display:flex;align-items:center;gap:14px;justify-content:space-between;flex-wrap:wrap}.filters-bar{justify-content:flex-start;margin:12px 0}label{display:block;font-weight:bold;margin-bottom:4px}input,select,button{font:inherit;border:1px solid #bbc6d3;border-radius:6px;padding:7px}input[type=number]{width:60px;text-align:center}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap}th,td{padding:11px;border-bottom:1px solid #e1e8f0;text-align:right}th{background:#ecf1f8}.gold-line{border-bottom:2px solid #bb901b;margin:8px 0}.info-msg{background:#eff6ff;padding:9px;border-radius:6px;margin:8px 0}.btn-success,.badge-success{background:#d6f5e4;color:#085737}.badge-danger{background:#ffe2e2;color:#8c2222}.badge-warning{background:#fff0cf;color:#624706}.badge{display:inline-block;border-radius:6px;padding:6px}.hidden{display:none!important}.stats-grid{display:flex;gap:12px;flex-wrap:wrap}.stat-card{padding:9px;background:#f4f7fb}.empty-state{padding:9px}`;
  fs.writeFileSync('/tmp/khodam-preview.html', `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>بيانات اختبار فقط</title><style>${css}</style><main><h1>معاينة محلية | بيانات اختبار فقط</h1><div id="capture"></div><div id="summary"></div></main><script>${code}\n${fixture}\nfunction renderApp(){document.querySelector('#capture').innerHTML=${card};document.querySelector('#summary').innerHTML=location.hash === '#print' ? buildResultStatementHtml(students[0],'term-1',1,1) : renderTermPerformanceOverview(students);} renderApp(); if (location.hash === '#selftest') { const exam = document.querySelector('#examsSearch'); const pending = document.querySelector('[data-student=TEST-4]'); pending.value = '72'; exam.value = 'TEST-3'; exam.dispatchEvent(new Event('input')); const live = document.querySelector('#examScoresCount').textContent === '1' && pending.value === '72'; const input = document.querySelector('#termPerfSearch'); input.focus(); input.value = 'TEST-2'; input.setSelectionRange(2,2); input.dispatchEvent(new Event('input')); setTimeout(()=>{ const replacement = document.querySelector('#termPerfSearch'); const rows = document.querySelectorAll('#summary tbody tr'); document.body.dataset.tests = live && document.activeElement === replacement && replacement.selectionStart===2 && rows.length===1 && rows[0].textContent.includes('TEST-2') ? 'pass' : 'fail'; },400); }</script></html>`);
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
