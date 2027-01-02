/* ============ Student Dashboard ============ */
/* سقوف أعمال السنة كما هي مضبوطة في البنود، وبديل آمن إن لم يكن المحرك محمَّلًا. */
function courseworkCaps() {
  return (typeof CourseworkEngine !== 'undefined' && typeof CourseworkEngine.maxima === 'function')
    ? CourseworkEngine.maxima()
    : { core: 100, bonus: 20, total: 120 };
}
function renderStudentDashboard() {
  const u = State.currentUser;
  if (!u || u.type !== 'student') return '';
  const s = u.data;
  const displayName = Helpers.escapeHtml(String(s.name || 'الدارس'));
  const t = State.getTab() || 'overview';
  const purposes = {
    overview: ['لوحة التحكم', 'موقفك في الترم الحالي. النتيجة غير المعتمدة ليست نتيجة نهائية.'],
    tasks: ['المهام', 'ما هو مطلوب منك. المهمة لا تُعلَّم منتهية قبل تأكيد الحفظ.'],
    academicFile: ['الملف الأكاديمي', 'تسجيلك، والدفعة، والكتاب، والترم، وسجل المحاولات.'],
    attendance: ['الحضور', 'حضورك وغيابك وتأخيرك. سجل الحضور المعتمد لا يُعدَّل من حسابك.'],
    spiritualNote: ['النوتة الروحية', 'تسجيل اليوم وأمس فقط. النسب المحسوبة لا تُكتب يدويًا.'],
    coursework: ['أعمال السنة', 'مسابقاتك ودرجات أعمالك كما سُجّلت، من غير تعديل للنسب.'],
    exams: ['الامتحانات', 'جدولك ودرجاتك. ما لم يُعتمد لا يُعرض كنتيجة نهائية.'],
    performance: ['ملف الأداء الشامل', 'قراءة من محرك النتيجة. الصفحة لا تعيد الحساب.'],
    account: ['الحساب', 'بيانات دخولك.'],
    help: ['المساعدة', 'شرح الشاشات الخاصة بالدارس.']
  };
  const [title, subtitle] = purposes[t] || purposes.overview;
  /* الرئيسية ترسم رأسها عبر homeScreen، فرأس ثانٍ يكرر العنوان. */
  const head = (t === 'overview' || t === 'home' || typeof AppShell === 'undefined')
    ? ''
    : AppShell.renderPageHeader({ title, subtitle });
  return `
    ${head}
    <div class="tab-content">${renderStudentTab(t, s)}</div>
  `;
}
function renderStudentTab(t, s) {
  switch (t) {
    case 'overview':
    case 'home': return renderStudentOverview(s);
    case 'academicFile':
    case 'profile':
    case 'academicRecord': return renderStudentAcademicFile(s);
    case 'coursework':
    case 'grades': return renderStudentGradesFull(s);
    case 'attendance': return renderStudentAttendance(s);
    case 'performance': return renderStudentTermPerformance(s);
    case 'spiritualNote': return renderStudentSpiritualNote(s);
    case 'exams': return renderStudentExams(s);
    case 'tasks': return renderStudentTasks(s);
    case 'account': return renderAccountPage();
    case 'help': return typeof renderHelpCenter === 'function' ? renderHelpCenter() : '';
    default: return renderStudentOverview(s);
  }

  /* مهام الدارس: مهامه هو وحدها، بحالتها وموعدها، ولا «تم» قبل تأكيد الخادم */
  function studentTaskRows(s) {
    const uid = String(s.uid || s.id || '');
    const tasks = (Array.isArray(AppData.tasks) ? AppData.tasks : []).filter(task => task
      && !['archived', 'cancelled', 'ended', 'draft', 'paused'].includes(String(task.status || ''))
      && (Array.isArray(task.targetUids) ? task.targetUids.map(String).includes(uid) : true));
    const records = Array.isArray(AppData.taskRecipients) ? AppData.taskRecipients : [];
    return tasks.map(task => {
      const rec = records.find(item => String(item.taskId) === String(task.id) && String(item.recipientUid) === uid) || null;
      return { task, rec, done: rec ? rec.status === 'completed' : task.status === 'completed' };
    });
  }

  function renderStudentTasks(s) {
    const rows = studentTaskRows(s);
    const open = rows.filter(row => !row.done).length;
    const body = rows.length
      ? rows.map(({ task, rec, done }) => `
        <div class="card mb-2" data-task="${Helpers.escapeHtml(task.id)}">
          <div class="flex-between">
            <div class="card-title">${Helpers.escapeHtml(task.title || 'مهمة')}</div>
            <span class="badge ${done ? 'badge-success' : 'badge-warning'}">${done ? 'تمت' : 'مطلوبة منك'}</span>
          </div>
          <div class="gold-line"></div>
          <div class="text-muted">${Helpers.escapeHtml(task.description || task.instructions || '')}</div>
          <div class="mt-2 flex-between">
            <small class="text-muted">${task.dueDate ? `الموعد: ${Helpers.escapeHtml(String(task.dueDate).slice(0, 10))}` : 'بلا موعد محدد'}${done && rec?.completedAt ? ` • أُنجزت ${Helpers.escapeHtml(String(rec.completedAt).slice(0, 10))}` : ''}</small>
            ${done ? '' : `<button class="btn btn-gold btn-sm" onclick="studentCompleteTask('${Helpers.escapeHtml(task.id)}')">✅ تم التنفيذ</button>`}
          </div>
        </div>`).join('')
      : '<div class="card"><div class="empty-state">لا مهام مطلوبة منك الآن.</div></div>';
    return `<div class="card mb-2">
        <div class="flex-between"><div class="card-title">✅ المهام</div><span class="chip ${open ? 'ok' : 'navy'}">${open ? `${open} مفتوحة` : 'لا شيء مفتوح'}</span></div>
        <div class="gold-line"></div>
        <div class="text-muted">كل مهمة مرتبطة بإجراء تنفّذه فعلًا. الزر لا يقول «تم» إلا بعد ما يصل التسجيل للخادم.</div>
      </div>${body}`;
  }

  function renderStudentSpiritualNote(s) {
    const month = State.activeTab['student_note_month'] || new Date().toISOString().slice(0, 7);
    const rules = typeof SpiritualNoteEngine !== 'undefined' ? SpiritualNoteEngine : null;
    const notes = AppData.visitationNotes.filter(n =>
      n.type === 'spiritualDaily' &&
      String(n.studentId) === String(s.id) &&
      String(n.noteDate || '').startsWith(month) &&
      (!rules || rules.countsInPoints(n))
    ).sort((a, b) => String(b.noteDate).localeCompare(String(a.noteDate)));
    const labels = { gospel: 'الإنجيل', morningPrayer: 'باكر', eveningPrayer: 'الغروب', nightPrayer: 'النوم', communion: 'التناول', confession: 'الاعتراف' };
    const summary = rules ? rules.monthSummary(AppData.visitationNotes, s.id, month) : { days: 0, approvedDays: 0, records: notes.length };
    const commitment = rules ? rules.termCommitment(s) : 0;
    const windowLabel = rules ? `اليوم ${rules.window().today} • أمس ${rules.window().yesterday}` : '';
    return `
      <div class="card">
        <div class="flex-between mb-2"><div class="card-title">📔 النوتة الروحية</div><button class="btn btn-gold btn-sm" onclick="openStudentSpiritualNoteModal('${s.id}')">+ تسجيل اليوم</button></div>
        <div class="gold-line"></div>
        <div class="stats-grid">
          <div class="stat-card"><div class="num">${summary.days}</div><div class="lbl">أيام مسجلة هذا الشهر</div></div>
          <div class="stat-card"><div class="num">${summary.approvedDays}</div><div class="lbl">أيام معتمدة</div></div>
          <div class="stat-card"><div class="num">${commitment}%</div><div class="lbl">التزام الترم</div></div>
        </div>
        <div class="info-msg">تسجّل نوتتك لليوم أو أمس فقط (${Helpers.escapeHtml(windowLabel)}). ${typeof helpLink === 'function' ? helpLink('student-note') : ''}</div>
        ${(() => {
          if ((typeof ResultEngine === 'undefined' || typeof ResultEngine.resultView !== 'function') || typeof renderSpiritualMonthlyTable !== 'function') return '';
          try {
            const resolved = ResultEngine.resultView(s, TermPerformance.currentTermId(), { withLive: true });
            const monthly = resolved.view.sections?.spiritual?.monthly || null;
            return monthly ? `<div class="section-header mt-2">نسبة كل شهر في الترم</div>${renderSpiritualMonthlyTable(monthly)}` : '';
          } catch (error) { return ''; }
        })()}
        <div class="form-group" style="max-width:220px"><label>الشهر</label><input type="month" value="${month}" onchange="State.activeTab['student_note_month']=this.value;renderApp()"></div>
        <div class="table-wrap">
          <table><thead><tr><th>التاريخ</th>${Object.values(labels).map(v => `<th>${v}</th>`).join('')}<th>الحالة</th></tr></thead>
          <tbody>${notes.length ? notes.map(n => `<tr><td>${Helpers.escapeHtml(n.noteDate)}</td>${Object.keys(labels).map(k => `<td>${n.items?.[k] ? '✅' : '—'}</td>`).join('')}<td><span class="badge ${n.reviewStatus === 'approved' ? 'badge-success' : 'badge-info'}">${n.reviewStatus === 'approved' ? 'معتمدة' : 'بانتظار الاعتماد'}</span></td></tr>`).join('') : `<tr><td colspan="8"><div class="empty-state">لا توجد نوتة مسجلة لهذا الشهر</div></td></tr>`}</tbody></table>
        </div>
      </div>
    `;
  }
}
/* الملف الأكاديمي: البيانات الشخصية والسجل الأكاديمي في شاشة واحدة بتبويبين. */
function renderStudentAcademicFile(s) {
  const section = State.activeTab['student_academic_section'] || 'profile';
  const tab = (key, icon, label) => `<button type="button" class="${section === key ? 'active' : ''}" onclick="State.activeTab['student_academic_section']='${key}';renderApp()">${icon} ${label}</button>`;
  return `
    <div class="tabs nested-tabs">
      ${tab('profile', '👤', 'البيانات الشخصية')}
      ${tab('record', '🗂️', 'السجل الأكاديمي')}
    </div>
    ${section === 'record' ? renderStudentAcademicRecord(s) : renderStudentProfile(s)}
  `;
}

function renderStudentAcademicRecord(s) {
  const attendance = AttendanceEngine.calculate(AppData.attendance, s.id);
  const registrations = Array.isArray(s.academicRegistrations) && s.academicRegistrations.length ? s.academicRegistrations : [{
    id: `legacy-registration-${s.id}`, type: 'registration', studentId: s.id,
    trainingYear: s.trainingYear || s.academicYear || s.stage, studyBook: s.studyBook || s.class,
    batchYear: s.batchYear || s.classGroup, status: s.status || 'نشط', createdAt: s.enrollmentDate || s.createdAt
  }];
  const attempts = [...(Array.isArray(s.bookAttempts) ? s.bookAttempts : []), ...(Array.isArray(s.academicAttempts) ? s.academicAttempts : [])];
  const history = Array.isArray(s.academicRecords) ? s.academicRecords : [];
  /* الدارس لا يرى إلا النتائج المعتمدة: نفس شرط بقية شاشات الدارس. */
  const exams = AppData.exams.filter(exam => String(exam.studentId) === String(s.id) && isApprovedStudentEvaluation(exam));
  /* لا حكم على ما لم يحدث: امتحان بعد اليوم ليس نتيجة، وسجل بلا اسم مادة ليس نتيجة تُقرأ. */
  const todayIso = new Date().toISOString().slice(0, 10);
  const dateOf = exam => String(exam.date || exam.examDate || '').slice(0, 10);
  const subjectOf = exam => {
    const registryLabel = exam.subject ? Helpers.getSubjectLabel(exam.subject, exam.subjectLabel || '') : '—';
    return exam.subjectLabel || (registryLabel && registryLabel !== '—' ? registryLabel : (exam.subject || '—'));
  };
  const futureExams = exams.filter(exam => dateOf(exam) && dateOf(exam) > todayIso);
  const namedExams = exams.filter(exam => !futureExams.includes(exam)).filter(exam => {
    const name = String(subjectOf(exam) || '').trim();
    return name && name !== '—';
  });
  const namelessCount = exams.length - futureExams.length - namedExams.length;
  const statusLabel = { enrollment: 'التحاق', graduation: 'تخرج', 'academic-update': 'تحديث أكاديمي', 'book-attempt': 'محاولة كتاب' };
  const eventRows = [...history, ...registrations.map(row => ({ ...row, type: 'enrollment' })), ...attempts.map(row => ({ ...row, type: 'book-attempt' }))]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  /* رأس الملف + حكمان في سطرين، ثم التفصيل. لا أرقام حسابية مكشوفة في الشاشة. */
  const approvedPercentages = namedExams.map(exam => {
    const raw = Number(exam.score);
    const max = Number(exam.maxScore) || 100;
    return Number.isFinite(raw) && raw >= 0 ? Math.round((raw / max) * 1000) / 10 : null;
  }).filter(value => value !== null);
  const average = approvedPercentages.length
    ? Math.round((approvedPercentages.reduce((sum, value) => sum + value, 0) / approvedPercentages.length) * 10) / 10
    : null;
  const gradeLabel = average === null ? '—' : (typeof RankingEngine !== 'undefined' && typeof RankingEngine.gradeLabel === 'function'
    ? RankingEngine.gradeLabel(average, {}).label
    : '—');
  const courseworkTotal = CourseworkEngine.total(AppData.evaluations.filter(isApprovedStudentEvaluation), s.id);
  const courseworkCap = courseworkCaps().total || 0;
  const courseworkPercent = courseworkCap ? Math.round((courseworkTotal.total / courseworkCap) * 1000) / 10 : 0;
  const serviceThreshold = 55;
  const head = `<div class="page-head">
      <div><h1>ملفي الأكاديمي</h1>
        <div class="sub">${Helpers.escapeHtml(s.name || '')} · ${Helpers.escapeHtml(s.studyBook || s.class || '—')} · دفعة ${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}</div></div>
      <div class="acts">${typeof UI !== 'undefined' ? UI.button({ label: 'اطبع النتيجة', icon: '🖨️', onClick: 'window.print()' }) : ''}</div>
    </div>`;
  /* نتيجة الترم: الدرجة بجانب التقدير كما تُطبع في الشهادة، والمواد المحمولة تحتها.
     المركز لا يُعرض هنا: التطبيق لا ينشر مركز الدارس، وهذا قراره لا قرار الشاشة. */
  const termInfo = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.termInfo === 'function')
    ? AttendanceEngine.termInfo(AttendanceEngine.currentTermKey()) : {};
  const termLabel = [termInfo.term, termInfo.academicYear].filter(Boolean).join(' — ');
  const subjectPassMark = 50;
  const percentOf = exam => {
    const raw = exam.score === undefined || exam.score === null ? null : Number(exam.score);
    const max = Number(exam.maxScore) || 100;
    return raw === null || !Number.isFinite(raw) ? null : Math.round(raw / max * 1000) / 10;
  };
  const subjectRows = namedExams.map(exam => {
    const raw = exam.score === undefined || exam.score === null ? null : Number(exam.score);
    const max = Number(exam.maxScore) || 100;
    const percent = percentOf(exam);
    const grade = percent === null ? '—' : RankingEngine.gradeLabel(percent, { minSubjectPass: subjectPassMark }).label;
    const examDate = exam.date || exam.examDate;
    return `<tr>
      <td data-label="المادة">${Helpers.escapeHtml(subjectOf(exam))}${examDate ? `<div class="sm">${Helpers.escapeHtml(Helpers.formatDate(examDate))}</div>` : ''}</td>
      <td data-label="الدرجة">${raw === null ? '—' : Helpers.fraction(raw, max, { strong: true })}</td>
      <td data-label="التقدير">${Helpers.escapeHtml(grade)}</td>
    </tr>`;
  }).join('');
  const carriedSubjects = namedExams.filter(exam => {
    const percent = percentOf(exam);
    return percent !== null && percent < subjectPassMark;
  }).map(subjectOf);
  const termCard = `<div class="card">
      ${typeof UI !== 'undefined' ? UI.cardHead({ title: `نتيجة ${termLabel || 'الترم الحالي'}`, note: 'الدرجة بجانب التقدير كما تُطبع في الشهادة، والمواد المتخلفة تظهر تحتها مباشرة.' }) : ''}
      <div class="gold-line"></div>
      ${namedExams.length ? `<div class="table-wrap"><table><thead><tr><th>المادة</th><th>الدرجة</th><th>التقدير</th></tr></thead><tbody>${subjectRows}</tbody></table></div>` : '<div class="empty">لا نتائج معتمدة بعد لهذا الترم.</div>'}
      ${namedExams.length ? `<div class="footnote">${carriedSubjects.length ? `محمولة تُعاد: ${Helpers.escapeHtml(carriedSubjects.join(' • '))}` : 'لا مواد محمولة في هذا الترم.'}${futureExams.length ? ` · ${futureExams.length} امتحان لم يُعقد بعد فلا نتيجة له.` : ''}${namelessCount ? ` · ${namelessCount} سجل بلا اسم مادة لا يُعرض.` : ''}</div>` : ''}
    </div>`;
  /* ترتيب الدارس: قاعدة سامي — يراه الدارس بعد اعتماد نتيجة الترم وحده.
     الرقم من محرك الترتيب نفسه (examPlace)، فلا ترتيب محسوب هنا. */
  const currentTermId = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
    ? AttendanceEngine.currentTermKey() : '';
  const termApproved = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.resultStatus === 'function')
    ? TermPerformance.resultStatus(s, currentTermId) === 'approved' : false;
  const rankLine = (termApproved && typeof RankingEngine !== 'undefined' && typeof RankingEngine.performanceRanks === 'function')
    ? (() => {
      try {
        const ranks = RankingEngine.performanceRanks(AppData.students || [], currentTermId, RankingEngine.currentScope());
        const text = RankingEngine.examPlace(ranks.exams, s);
        return text && text !== '—' ? text : '';
      } catch (err) { return ''; }
    })()
    : '';
  /* «ناقصك ٣ خطوات» بدل نسبة مجرّدة: الخطوات من نفس محرّك الأهلية والقواعد
     القائمة، والنسبة تبقى معلومة ثانوية تحت شريط التقدم. */
  const stepTermId = (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.currentTermKey === 'function')
    ? AttendanceEngine.currentTermKey() : '';
  const stepResult = (() => {
    try {
      if (typeof ResultEngine === 'undefined' || typeof ResultEngine.resultView !== 'function') return null;
      const resolved = ResultEngine.resultView(s, stepTermId, { withLive: true });
      return { sections: resolved.view.sections, limits: resolved.view.limits };
    } catch (error) { return null; }
  })();
  const nextSteps = (typeof NextSteps !== 'undefined' && stepResult)
    ? NextSteps.fromResult(stepResult, {
      onLeave: (typeof StudentLeave !== 'undefined' && StudentLeave.openPeriod(s)) ? true : false
    })
    : [];
  const stepTarget = target => {
    const map = { attendance: 'attendance', 'spiritual-items': 'spiritualNote', 'spiritual-months': 'spiritualNote', coursework: 'coursework', leave: 'academicFile' };
    return map[target] || 'performance';
  };
  const stepsCard = `<div class="card">
      ${typeof UI !== 'undefined' ? UI.cardHead({ title: (typeof NextSteps !== 'undefined' ? NextSteps.headline(nextSteps) : 'خطواتك'), note: 'كل خطوة بابها الذي يوصلها.' }) : ''}
      <div class="gold-line"></div>
      ${nextSteps.length
        ? `<div class="steps-list">${nextSteps.map(step => `<div class="step-row" style="display:flex;gap:8px;align-items:flex-start;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)">
            <div><strong>${Helpers.escapeHtml(step.label)}</strong><div class="footnote">${Helpers.escapeHtml(step.detail)}</div></div>
            <button type="button" class="btn btn-outline btn-sm" onclick="State.setTab('${stepTarget(step.key)}')">${Helpers.escapeHtml(step.action.label)}</button>
          </div>`).join('')}</div>`
        : '<div class="footnote">كل شروط ترمك مستوفاة — لا خطوة مطلوبة منك الآن.</div>'}
      <div style="margin-top:10px">
        <div style="height:6px;background:var(--line);border-radius:4px;overflow:hidden"><div style="height:100%;width:${Math.max(0, Math.min(100, Number(commitment) || 0))}%;background:var(--gold)"></div></div>
        <div class="sub-note">التزام الترم ${commitment}% — معلومة ثانوية، والأهم ما فوقها.</div>
      </div>
    </div>`;

  const verdict = `<div class="verdict">
      <div class="v-card"><div class="h">المجموع</div><div class="b">${average === null ? 'لا نتائج معتمدة بعد' : `${average} من 100 · ${Helpers.escapeHtml(gradeLabel)}`}</div>
        <div class="sub-note">محسوب من ${approvedPercentages.length} نتيجة معتمدة فقط</div></div>
      ${rankLine
        ? `<div class="v-card"><div class="h">ترتيبك</div><div class="b">${Helpers.escapeHtml(rankLine)}</div>
        <div class="sub-note">رسمي بعد اعتماد نتيجة الترم</div></div>`
        : `<div class="v-card"><div class="h">الكتاب</div><div class="b">${Helpers.escapeHtml(s.studyBook || s.class || '—')}</div>
        <div class="sub-note">دفعة ${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')} · ${Helpers.escapeHtml(s.trainingYear || s.academicYear || '—')} · ${termApproved ? 'الترتيب غير متاح بعد' : 'ترتيبك يظهر بعد اعتماد نتيجة الترم'}</div></div>`}
    </div>`;
  const twoLines = `<div class="card plain">
      ${typeof UI !== 'undefined' ? UI.cardHead({ title: 'سطران فقط', note: 'بلا تفصيل ولا أرقام هنا: التفصيل في تاب الأداء.' }) : ''}
      <div class="gold-line"></div>
      <div class="grid2">
        <div><div class="sub-note">دخول الامتحان</div><div class="big" style="color:${attendance.eligible === 'مؤهل' ? 'var(--ok)' : 'var(--bad)'}">${Helpers.escapeHtml(attendance.eligible)}</div></div>
        <div><div class="sub-note">أهلية الخدمة</div><div class="big" style="color:${courseworkPercent >= serviceThreshold ? 'var(--ok)' : 'var(--bad)'}">${courseworkPercent >= serviceThreshold ? 'مستوفية' : 'غير مستوفية'}</div>
          <div class="sub-note">أعمال السنة ${courseworkTotal.total} من ${courseworkCap}</div></div>
      </div>
    </div>`;
  return `${head}
    ${stepsCard}
    ${verdict}
    ${termCard}
    <details class="help-inline">
      <summary>تفصيل حساب الحضور</summary>
      <div class="footnote">نسبة الحضور: ${attendance.percentage}% • التأخير: ${attendance.late} • الغياب الجزئي: ${attendance.partial} • الغياب بعذر: ${attendance.excused} • الغياب المتقطع: ${attendance.interruptedAbsences} • الغياب المتتالي: ${attendance.consecutive} • المتبقي قبل حد الغياب المتقطع: ${attendance.remainingInterrupted}</div>
    </details>
    ${attendance.warning ? `<div class="info-msg" style="border-right-color:var(--danger)">⚠️ ${attendance.warning}</div>` : ''}
    ${twoLines}
    <div class="card">
    ${typeof UI !== 'undefined' ? UI.cardHead({ title: 'السجل الأكاديمي الكامل', note: 'التسجيلات ومحاولات الكتب عبر السنين، كما سُجّلت وقتها.' }) : ''}
    <div class="gold-line"></div>
    <h4>التسجيلات ومحاولات الكتب</h4>
    <div class="table-wrap"><table class="table-responsive-cards"><thead><tr><th>النوع</th><th>السنة</th><th>الكتاب</th><th>الدفعة</th><th>الحالة</th><th>التاريخ</th></tr></thead><tbody>
      ${eventRows.length ? eventRows.map(row => `<tr><td data-label="النوع">${statusLabel[row.type] || row.label || 'سجل'}</td><td data-label="السنة">${Helpers.escapeHtml(row.trainingYear || row.academicYear || '—')}</td><td data-label="الكتاب">${Helpers.escapeHtml(row.studyBook || row.book || '—')}</td><td data-label="الدفعة">${Helpers.escapeHtml(row.batchYear || row.originalBatchYear || '—')}</td><td data-label="الحالة">${Helpers.escapeHtml(row.status || '—')}</td><td data-label="التاريخ">${Helpers.escapeHtml(row.createdAt ? Helpers.formatDate(row.createdAt) : '—')}</td></tr>`).join('') : '<tr><td colspan="6">لا توجد تسجيلات تاريخية</td></tr>'}
    </tbody></table></div>
    <div class="info-msg">مركز المادة غير منشور ${typeof helpLink === 'function' ? helpLink('student-record') : ''}</div>
  </div>`;
}
/* صف نتيجة امتحان للدارس: المادة والكتاب منفصلان، والدرجة الخام والدرجة من ١٠٠ منفصلتان،
   والتقدير من نفس نظام التقديرات. المركز لا يُعرض إلا من لقطة منشورة (وإلا «—»)،
   والتاريخ هو تاريخ الامتحان المسجل فقط — لا يُستبدل بتاريخ الاعتماد أو التحديث. */
function studentExamRow(exam, options = {}) {
  const minPass = Number(options.minPass) || 50;
  const rawScore = exam.score === undefined || exam.score === null ? null : Number(exam.score);
  const maxScore = Number(exam.maxScore) || 100;
  const percent = rawScore === null || !Number.isFinite(rawScore) ? null : Math.round(rawScore / maxScore * 1000) / 10;
  const registryLabel = exam.subject ? Helpers.getSubjectLabel(exam.subject, exam.subjectLabel || '') : '—';
  const subject = exam.subjectLabel || (registryLabel && registryLabel !== '—' ? registryLabel : (exam.subject || '—'));
  const book = exam.studyBook || exam.book || '—';
  const gradeLabel = percent === null ? '—' : RankingEngine.gradeLabel(percent, { minSubjectPass: minPass }).label;
  const resultLabel = percent === null ? 'بلا امتحان' : (percent >= minPass ? 'ناجح' : 'محمولة — تُعاد');
  const resultClass = percent === null ? 'badge-warning' : (percent >= minPass ? 'badge-success' : 'badge-danger');
  const blockedStates = ['not_created', 'under_review', 'pending_approval', 'correction_requested', 'draft'];
  const approved = !blockedStates.includes(exam.resultStatus) && !blockedStates.includes(exam.reviewStatus);
  const rank = options.rank || null;
  const date = exam.date || exam.examDate;
  return `<tr>
      <td data-label="الكتاب">${Helpers.escapeHtml(book)}</td>
      <td data-label="المادة">${Helpers.escapeHtml(subject)}</td>
      <td data-label="الدرجة">${Helpers.fraction(rawScore, maxScore, { strong: true })}${percent === null || percent === rawScore ? '' : ` <small class="grade-total">← ${Helpers.fraction(percent, 100)}</small>`}</td>
      <td data-label="النتيجة"><span class="badge ${resultClass}">${resultLabel}</span>${approved ? '' : ' <span class="badge badge-warning" title="لم تُعتمد بعد">غير معتمدة</span>'}</td>
      <td data-label="التقدير">${Helpers.escapeHtml(gradeLabel)}</td>
      ${options.withRank === false ? '' : `<td data-label="المركز">${rank ? `<strong>${Helpers.escapeHtml(rank.rank)}</strong> <small>من ${Helpers.escapeHtml(rank.total)}</small>` : '<span title="مركز المادة لا يُنشر في لقطة الاعتماد الحالية">غير منشور</span>'}</td>`}
      <td data-label="التاريخ">${Helpers.escapeHtml(date ? Helpers.formatDate(date) : '—')}</td>
    </tr>`;
}
function isApprovedStudentEvaluation(record) {
  if (!record) return false;
  const blocked = ['not_created', 'under_review', 'pending_approval', 'correction_requested', 'draft'];
  return !blocked.includes(record.reviewStatus) && !blocked.includes(record.resultStatus);
}

function renderStudentProfile(s) {
  const courseworkRecords = AppData.evaluations.filter(record =>
    String(record.studentId) === String(s.id) &&
    isApprovedStudentEvaluation(record) &&
    (record.subject === 'coursework' || record.courseworkType || record.isBonus || record.isDeduction)
  );
  const courseworkTotal = CourseworkEngine.total(AppData.evaluations.filter(isApprovedStudentEvaluation), s.id);
  const exams = AppData.exams.filter(record =>
    String(record.studentId) === String(s.id) &&
    isApprovedStudentEvaluation(record)
  );
  const attendanceSummary = AttendanceEngine.calculate(AppData.attendance, s.id);
  const attendancePercent = attendanceSummary.percentage;
  return `
    <div class="stats-grid">
      <div class="stat-card"><div class="icon">📝</div><div class="num">${courseworkTotal.total} / ${courseworkCaps().total}</div><div class="lbl">إجمالي أعمال السنة</div></div>
      <div class="stat-card"><div class="icon">📋</div><div class="num">${attendancePercent}%</div><div class="lbl">نسبة الحضور</div></div>
      <div class="stat-card"><div class="icon">🎓</div><div class="num">${exams.length}</div><div class="lbl">امتحانات مسجلة</div></div>
      <div class="stat-card"><div class="icon">🔄</div><div class="num">${courseworkRecords.length}</div><div class="lbl">آخر التقييمات المسجلة</div></div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-title">👤 البيانات الشخصية</div><div class="gold-line"></div>
        <table style="min-width:auto;box-shadow:none;">
          <tr><td><strong>الاسم:</strong></td><td>${Helpers.escapeHtml(s.name)}</td></tr>
          <tr><td><strong>الكود:</strong></td><td><code class="code-badge">${Helpers.escapeHtml(s.id)}</code></td></tr>
          <tr><td><strong>النوع:</strong></td><td>${Helpers.escapeHtml(s.gender || '—')}</td></tr>
          <tr><td><strong>الميلاد:</strong></td><td>${Helpers.formatDate(s.birthdate)}</td></tr>
        </table>
      </div>
      <div class="card"><div class="card-title">📚 البيانات الدراسية</div><div class="gold-line"></div>
        <table style="min-width:auto;box-shadow:none;">
          <tr><td><strong>السنة الدراسية:</strong></td><td>${Helpers.escapeHtml(s.schoolYear || s.stage || '—')}</td></tr>
          <tr><td><strong>إعداد الخدام:</strong></td><td>${Helpers.escapeHtml(s.trainingYear || s.academicYear || '—')}</td></tr>
          <tr><td><strong>الكتاب:</strong></td><td>${Helpers.escapeHtml(s.studyBook || s.class || '—')}</td></tr>
          <tr><td><strong>الدفعة:</strong></td><td>${Helpers.escapeHtml(s.batchYear || s.classGroup || '—')}</td></tr>
          <tr><td><strong>الرتبة:</strong></td><td>${Helpers.escapeHtml(s.deaconRank || '—')}</td></tr>
        </table>
      </div>
    </div>
    <div class="card mt-2">
      <div class="flex-between"><div class="card-title">📌 آخر تقييماتي</div><button class="btn btn-outline btn-sm" onclick="State.setTab('grades');renderApp()">عرض جميع الدرجات</button></div>
      <div class="gold-line"></div>
      ${courseworkRecords.length ? `
        <div class="table-wrap"><table><thead><tr><th>التقييم</th><th>الدرجة</th><th>من</th><th>ملاحظات المسؤول</th><th>آخر تحديث</th></tr></thead><tbody>
          ${courseworkRecords.slice().sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))).slice(0, 6).map(record => {
            const core = CourseworkEngine.types().find(item => item.key === record.courseworkType);
            const bonus = CourseworkEngine.bonusItems().find(item => item.key === record.courseworkType);
            const label = record.isDeduction ? 'خصم من البونص' : (bonus?.label || core?.label || record.componentLabel || record.courseworkType || 'تقييم أعمال السنة');
            return `<tr><td>${Helpers.escapeHtml(label)}</td><td><strong>${Helpers.escapeHtml(record.score ?? '—')}</strong></td><td>${Helpers.escapeHtml(record.maxScore ?? 20)}</td><td>${Helpers.escapeHtml(record.note || '—')}</td><td>${Helpers.escapeHtml(Helpers.formatDate(record.updatedAt || record.createdAt))}</td></tr>`;
          }).join('')}
        </tbody></table></div>
      ` : '<div class="empty-state">سيظهر هنا كل تقييم جديد فور اعتماده وتسجيله من المسؤول</div>'}
    </div>
  `;
}
function renderStudentGradesFull(s) {
  const subjects = Helpers.getSubjects();
  const tw = AppData.settings.totalWeeks || 15;
  const te = AppData.settings.totalEvaluations || 10;
  const coursework = AppData.evaluations.filter(e =>
    String(e.studentId) === String(s.id) &&
    isApprovedStudentEvaluation(e) &&
    (e.subject === 'coursework' || e.courseworkType || e.isBonus || e.isDeduction)
  );
  const courseworkTotal = CourseworkEngine.total(AppData.evaluations.filter(isApprovedStudentEvaluation), s.id);
  /* بند دروس التحضير: المطلوب في الترم ووزن الدرس والدرجة المحققة — من الترم الحالي وحده. */
  const lessonTermId = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.currentTermId === 'function') ? TermPerformance.currentTermId() : '';
  /* البند كما يقرأه الترم نفسه: عدد دروس الترم من سياسة الترم، لا من الإعداد الافتراضي. */
  const lessonTypes = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.termPolicies === 'function')
    ? (SystemConfig.termPolicies(lessonTermId).courseworkTypes || [])
    : CourseworkEngine.types();
  const lessonType = (typeof CourseworkEngine.isLessonType === 'function') ? lessonTypes.find(item => CourseworkEngine.isLessonType(item)) : null;
  const lessonRecords = lessonType
    ? AppData.evaluations.filter(record => String(record.studentId) === String(s.id) && record.courseworkType === lessonType.key && isApprovedStudentEvaluation(record) && (!lessonTermId || String(record.termId || '') === String(lessonTermId)))
    : [];
  const lessonScore = lessonType ? CourseworkEngine.scoreItem(lessonRecords, s.id, lessonType, false) : null;
  const studentExams = AppData.exams.filter(exam =>
    String(exam.studentId) === String(s.id) && isApprovedStudentEvaluation(exam)
  );
  return `
    <div class="card">
      <div class="flex-between"><div class="card-title">📊 درجاتي التفصيلية</div><span class="badge badge-success">● متابعة تلقائية للتحديثات الجديدة</span></div>
      <div class="gold-line"></div>
      <div class="card" style="border-right-color:#C9A227;">
        <div class="card-title">📚 أعمال السنة</div>
        <div class="gold-line"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <span class="badge badge-info">أساس أعمال السنة: ${courseworkTotal.core} / 100</span>
          <span class="badge badge-warning">البونص: ${courseworkTotal.bonus} / ${courseworkCaps().bonus}</span>
          <span class="badge badge-danger">الخصم: ${courseworkTotal.deductions}</span>
          <span class="badge badge-success" style="font-size:1rem;">الإجمالي: ${courseworkTotal.total} / ${courseworkCaps().total}</span>
        </div>
        ${lessonType && lessonScore ? `<div class="info-msg"><strong>${Helpers.escapeHtml(lessonType.label)}:</strong> المطلوب ${lessonScore.occurrences} دروس في الترم • وزن كل درس ${lessonScore.lessonWeight}% • المسجَّل ${lessonScore.lessons.filter(lesson => lesson.counted !== false).length} من ${lessonScore.occurrences}${lessonScore.missingLessons.length ? ` • المتبقي: ${lessonScore.missingLessons.map(lesson => `الدرس ${lesson}`).join('، ')}` : ' — مكتمل'} • الدرجة المحققة <strong>${Helpers.fraction(lessonScore.score, lessonScore.max)}</strong></div>` : ''}
        ${coursework.length ? `
          <div class="table-wrap">
            <table><thead><tr><th>النوع</th><th>الأسبوع / الدرس</th><th>الدرجة</th><th>من</th><th>الملاحظات</th></tr></thead>
            <tbody>${coursework.slice().sort((a, b) => (b.week || 0) - (a.week || 0)).map(record => {
              const core = CourseworkEngine.types().find(item => item.key === record.courseworkType);
              const bonus = CourseworkEngine.bonusItems().find(item => item.key === record.courseworkType);
              const label = record.isDeduction ? 'خصم أعمال السنة' : (bonus?.label || core?.label || record.componentLabel || record.courseworkType || 'تقييم أعمال السنة');
              return `<tr><td>${Helpers.escapeHtml(label)}</td><td>${record.lesson ? `الدرس ${Helpers.escapeHtml(record.lesson)}` : Helpers.escapeHtml(record.week || '—')}</td><td><strong>${record.score ?? '—'}</strong></td><td>${record.maxScore ?? (record.isDeduction ? 20 : (bonus?.max || core?.max || 20))}</td><td>${Helpers.escapeHtml(record.note || '—')}</td></tr>`;
            }).join('')}</tbody></table>
          </div>` : '<div class="empty-state">لا توجد درجات أعمال سنة مسجلة حتى الآن</div>'}
      </div>
          <div class="card">
            <div class="card-title">🎓 الامتحانات والنتائج</div>
            <div class="gold-line"></div>
            ${studentExams.length ? `
              <div class="table-wrap"><table><thead><tr><th>الكتاب</th><th>المادة</th><th>الدرجة</th><th>النتيجة</th><th>التقدير</th><th>التاريخ</th></tr></thead><tbody>
                ${studentExams.slice().sort((a, b) => String(b.date || b.examDate || '').localeCompare(String(a.date || a.examDate || ''))).map(exam => studentExamRow(exam, { withRank: false })).join('')}
              </tbody></table></div>
            ` : '<div class="empty-state">لا توجد نتائج امتحانات مسجلة حتى الآن</div>'}
          </div>
      <div class="info-msg">الحضور والتقييمات للتفصيل فقط ${typeof helpLink === 'function' ? helpLink('student-coursework') : ''}</div>
      ${subjects.map(sub => {
        const grade = GRADING_SYSTEM.calculateSubjectGrade(s.id, sub.value, tw, te, AttendanceEngine.currentTermKey());
        const letter = GRADING_SYSTEM.getGradeLetter(grade.total);
        return `
          <div class="card" style="border-right-color:${letter.color};">
            <div class="flex-between mb-2">
              <h3>${sub.icon} ${Helpers.escapeHtml(sub.label)}</h3>
              <div>
                <span class="badge" style="background:${letter.color};color:white;font-size:1rem;padding:6px 14px;">${grade.hasExam ? `${grade.total} / 100` : 'بلا درجة'}</span>
                <span class="badge" style="background:${letter.color};color:white;">${letter.label}</span>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <span class="badge badge-success">🎓 الامتحان: ${grade.hasExam ? `${grade.examScore} / ${grade.examMax}` : 'لم تُسجَّل درجة'}</span>
              <span class="badge badge-info" title="للعرض فقط، لا تدخل في درجة المادة">📋 الحضور: ${grade.attendancePresent} / ${grade.attendanceTotal}</span>
              <span class="badge badge-warning" title="للعرض فقط، لا تدخل في درجة المادة">📝 التقييمات: ${grade.evalCount} تقييم</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
function renderStudentAttendance(s, options = {}) {
  /* داخل ملف الدارس: بلا رأس خاص، وبضمير الغائب — الشاشة تتكلم عن الدارس لا عنه أمام نفسه. */
  const inFile = Boolean(options.inFile);
  const tw = AppData.settings.totalWeeks || 15;
  const currentTerm = AttendanceEngine.currentTermKey();
  const att = AppData.attendance.filter(a => a.studentId === s.id && a.type !== 'visitation' && (!a.termId || a.termId === currentTerm));
  const summary = AttendanceEngine.calculate(AppData.attendance, s.id, currentTerm);
  const present = summary.present;
  const pct = summary.percentage;
  const policy = AttendanceEngine.policy();
  const requiredPercent = policy.eligibilityPercent;
  const absencePercent = summary.held ? Math.round((100 - pct) * 10) / 10 : 0;
  const remainingToEligibility = Math.max(0, Math.round((requiredPercent - pct) * 10) / 10);
  const scoreText = value => Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const lectureCell = (record, lecture) => {
    if (!record) return '<span class="badge badge-warning">⏳ لم تسجل</span>';
    if (record.status === 'cancelled') return '<span class="badge">🚫 ملغاة</span>';
    const score = AttendanceEngine.lectureScore({ ...record, lecture });
    const status = AttendanceEngine.statusLabel(record.status);
    const arrival = record.actualArrivalTime || '—';
    const delay = score.delayMinutes ? `${scoreText(score.delayMinutes)} د` : '0 د';
    return `<div style="display:grid;gap:4px;min-width:175px">
      <strong>${Helpers.escapeHtml(status)}</strong>
      <small>الحضور: ${Helpers.escapeHtml(arrival)} · التأخير: ${delay}</small>
      <small>رصيد الحضور: ${scoreText(score.attendanceScore)} / ${scoreText(score.attendanceMax)}</small>
      <small>الأسئلة: ${scoreText(score.questionsScore)} / ${scoreText(score.questionsMax)}</small>
      <strong>الإجمالي: ${scoreText(score.lectureTotal)} / ${scoreText(score.attendanceMax + score.questionsMax)}</strong>
    </div>`;
  };
  const dayCell = (first, second) => {
    const recorded = [[first, 1], [second, 2]].filter(([record]) => record && record.status !== 'cancelled');
    if (!recorded.length) return first || second ? '<span class="badge">🚫 المحاضرات ملغاة</span>' : '<span class="badge badge-warning">⏳ لم يسجل اليوم</span>';
    const scores = recorded.map(([record, lecture]) => AttendanceEngine.lectureScore({ ...record, lecture }));
    const total = scores.reduce((sum, score) => sum + score.lectureTotal, 0);
    const max = scores.reduce((sum, score) => sum + score.attendanceMax + score.questionsMax, 0);
    const dayPercent = max ? Math.round(total / max * 1000) / 10 : 0;
    /* نقاط اليوم لا نسبة مئوية: النسبة في هذه الشاشة للحضور، ونسبة النقاط رقم آخر
       يقرأ كأنه يخالف النسبة العليا. الرقم يبقى مجموع ما كسبته المحاضرتان من مجموعه. */
    return `<strong>${scoreText(total)} من ${scoreText(max)}</strong>`;
  };
  /* الرقمان اللذان يراهما الدارس: ما حضره مما انعقد، ونسبته من الترم.
     قبل بداية الترم لا أرقام ولا تنبيهات. */
  const display = (typeof UI !== 'undefined' && typeof UI.attendanceNumbers === 'function')
    ? UI.attendanceNumbers(s.id)
    : null;
  /* قبل بداية الترم أو قبل أول محاضرة: تبقى البطاقات بأربع خانات رمادية
     وسطر شرح تحتها، فلا تظهر بطاقة فارغة ولا «0 من 0» بجانب نسبة. */
  const displayHtml = '';
  const attHead = inFile ? '' : `<div class="page-head">
      <div><h1>حضورك</h1><div class="sub">${display && display.held
        ? `${display.attended} من ${display.held} محاضرة · ${display.percentage}% من الترم · الحد ${display.threshold}%`
        : 'لم تُسجَّل محاضرات بعد'}</div></div>
      <div class="acts">${typeof UI !== 'undefined' ? UI.button({ label: 'ملف الأداء الشامل', icon: '📈', onClick: `State.setTab('performance')` }) : ''}</div>
    </div>`;
  const emptyNote = !display ? ''
    : display.state === 'notStarted' ? 'لم يبدأ تسجيل الحضور بعد، فتظهر أرقامك مع أول محاضرة.'
      : display.state === 'noLectures' ? 'لم تُسجَّل محاضرات هذا الترم بعد، فتظهر نسبتك مع أول محاضرة.'
        : '';
  const attStats = (typeof UI !== 'undefined')
    ? `${UI.stats([
      { value: display && display.held ? `${display.percentage}%` : '—', label: inFile ? 'نسبة حضوره من الترم' : 'نسبة حضورك من الترم' },
      { value: display && display.held ? display.attended : '—', label: display && display.held ? (inFile ? `محاضرة حضرها من ${display.held} منعقدة (من ${display.planned} في الترم)` : `محاضرة حضرتها من ${display.held} منعقدة (من ${display.planned} في الترم)`) : (inFile ? 'محاضرة حضرها من المنعقدة (ومن الترم)' : 'محاضرة حضرتها من المنعقدة (ومن الترم)') },
      { value: display && display.held ? summary.late : '—', label: 'تأخير' },
      { value: display && display.held ? summary.eligible : '—', label: 'دخول الامتحان' }
    ])}${emptyNote ? `<div class="footnote">${emptyNote}</div>` : ''}`
    : '';

  /* داخل الملف: الأرقام من نفس محرك الحضور الذي يقرأه سجل الحضور أدناه، فلا يقول الكارت شيئًا
     ويقول الجدول شيئًا آخر. وبلا سجلات يبقى «—» مع تسمية السبب. */
  const fileHasRecords = Boolean((summary.held || 0) > 0 || (summary.present || 0) > 0 || (summary.absent || 0) > 0 || att.length);
  const fileStats = (typeof UI !== 'undefined')
    ? UI.stats([
      { value: fileHasRecords ? `${summary.percentage}%` : '—', label: fileHasRecords ? 'نسبة حضوره من الترم' : 'نسبة الحضور — لم تُسجَّل بعد' },
      { value: fileHasRecords ? summary.present : '—', label: fileHasRecords ? `محاضرة حضرها من ${summary.held} منعقدة` : 'محاضرة حضرها من المنعقدة' },
      { value: fileHasRecords ? summary.absent : '—', label: fileHasRecords ? 'غياب' : 'غياب — لم يُسجَّل بعد' },
      { value: fileHasRecords ? summary.eligible : '—', label: fileHasRecords ? 'دخول الامتحان' : 'دخول الامتحان — لا حكم بعد' }
    ])
    : '';

  return `
    ${attHead}
    ${displayHtml}
    ${inFile ? fileStats : attStats}
    <details class="help-inline">
      <summary>${inFile ? 'كيف تُحسب نسبته؟' : 'كيف تُحسب نسبتي؟'}</summary>
      <div class="footnote">نسبة الحضور: ${pct}% • نسبة الغياب: ${absencePercent}% • التأخير: ${summary.late} • الغياب الجزئي: ${summary.partial} • الغياب المتقطع: ${summary.interruptedAbsences} • الغياب المتتالي: ${summary.consecutive} • المتبقي للأهلية: ${remainingToEligibility}% • حد الأهلية: ${requiredPercent}% • الأهلية: <strong>${summary.eligible}</strong></div>
    </details>
    ${summary.warning ? `<div class="info-msg" style="border-right-color:var(--danger)">⚠️ ${summary.warning}</div>` : ''}
    <div class="card">
      ${typeof UI !== 'undefined' ? UI.cardHead({
        title: 'سجل الحضور',
        note: display && display.held
          ? `النسبة على المحاضرات المنعقدة حتى الآن: ${display.held} من ${display.planned}. الغياب المتتالي يُنبّهك قبل ما يوصلك حد.`
          : 'لم تُسجَّل محاضرات بعد، فيظهر السجل مع أول محاضرة.'
      }) : ''}
      <div class="gold-line"></div>
      <div class="table-wrap">
        <table><thead><tr><th>الأسبوع</th><th>التاريخ</th><th>المحاضرة الأولى</th><th>المحاضرة الثانية</th><th>نقاط اليوم (من 100)</th></tr></thead>
        <tbody>
          ${Array.from({length: tw}, (_, i) => {
            const w = Helpers.getWeekWithDate(i + 1);
            const termStartIso = typeof Helpers.termStartDate === 'function' ? Helpers.termStartDate() : '';
            const weekDate = termStartIso ? new Date(new Date(termStartIso).getTime() + i * 7 * 86400000) : null;
            const first = AttendanceEngine.record(att, s.id, i + 1, 1);
            const second = AttendanceEngine.record(att, s.id, i + 1, 2);
            /* أسبوع لم يأتِ بعد ليس حضورًا: لا حالة ولا نقاط، ولو كان في السجل سطر. */
            if (weekDate && weekDate.getTime() > Date.now()) {
              return `<tr><td>الأسبوع ${w.week}</td><td>${w.date}</td><td colspan="2"><span class="badge">⏳ لم تنعقد بعد</span></td><td>—</td></tr>`;
            }
            return `<tr><td>الأسبوع ${w.week}</td><td>${w.date}</td><td>${lectureCell(first, 1)}</td><td>${lectureCell(second, 2)}</td><td>${dayCell(first, second)}</td></tr>`;
          }).join('')}
        </tbody></table>
      </div>
    </div>
  `;
}


function renderStudentOverview(s) {
  const attendance = AttendanceEngine.calculate(AppData.attendance, s.id, AttendanceEngine.currentTermKey());
  const courseworkTotal = CourseworkEngine.total((AppData.evaluations || []).filter(isApprovedStudentEvaluation), s.id);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const monthNotes = (AppData.visitationNotes || []).filter(n =>
    n.type === 'spiritualDaily' && String(n.studentId) === String(s.id) && String(n.noteDate || '').startsWith(currentMonth)
  );
  const approvedMonthNotes = monthNotes.filter(n => n.reviewStatus === 'approved').length;
  const approvedExams = (AppData.exams || []).filter(e =>
    String(e.studentId) === String(s.id) &&
    !['not_created', 'under_review', 'pending_approval', 'correction_requested', 'draft'].includes(e.resultStatus)
  );
  const studentTasks = (Array.isArray(AppData.tasks) ? AppData.tasks : []).filter(t =>
    t && !['archived', 'cancelled', 'ended', 'paused'].includes(t.status) &&
    (Array.isArray(t.targetUids) ? t.targetUids.map(String).includes(String(s.uid || s.id)) : true)
  ).map(task => {
    /* حالة الدارس في المهمة تعيش في سجل المستلم، لا في المهمة نفسها */
    const rec = (AppData.taskRecipients || []).find(item => String(item.taskId) === String(task.id)
      && String(item.recipientUid) === String(s.uid || s.id));
    return rec ? { ...task, myStatus: rec.status } : task;
  }).slice(0, 5);
  /* الإعلان يظهر لصاحبه فقط: النطاق (كتاب/دفعة/مجموعة/أفراد) يُفحص قبل العرض */
  const studentAnnouncements = (Array.isArray(AppData.announcements) ? AppData.announcements : []).filter(a =>
    a && (typeof NotificationTaskCenter !== 'undefined' && typeof NotificationTaskCenter.isAnnouncementVisibleToUser === 'function'
      ? NotificationTaskCenter.isAnnouncementVisibleToUser(a, State.currentUser)
      : a.status === 'published')
  ).slice(0, 4);

  /* جدول الامتحانات المنشور للدارس: عدده وأقرب موعد لم يأتِ بعد */
  const scheduleVersions = (typeof ExamSchedule !== 'undefined' && typeof ExamSchedule.forStudent === 'function')
    ? (ExamSchedule.forStudent(s) || []) : [];
  const scheduleRows = (Array.isArray(scheduleVersions) ? scheduleVersions : [])
    .reduce((rows, version) => rows.concat(typeof ExamSchedule.normalizeRows === 'function' ? ExamSchedule.normalizeRows(version.rows) : []), []);
  const today = new Date().toISOString().slice(0, 10);
  const nextExam = scheduleRows.find(row => row.date >= today) || null;
  const tasksOpen = studentTasks.filter(task => !['completed', 'done'].includes(task.myStatus || task.status)).length;

  /* الرئيسية: «اللي عليك» أولًا ثم أرقامك، بنفس مكوّنات الشاشات المرسومة. */
  const homeHtml = (typeof UI !== 'undefined' && typeof UI.homeScreen === 'function')
    ? (() => {
        const ctx = UI.termContext();
        const todayLabel = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const weekText = ctx.week ? `الأسبوع ${ctx.week}${ctx.totalWeeks ? ` من ${ctx.totalWeeks}` : ''}` : '';
        const meta = [todayLabel, weekText, ctx.termLabel, `${s.name || ''} · ${s.studyBook || s.class || ''} · دفعة ${Helpers.studyBatch(s) || '—'}`]
          .filter(Boolean).join(' · ');
        const tasks = [{
          icon: '📔',
          title: 'نوتتك هذا الشهر',
          detail: monthNotes.length
            ? `${monthNotes.length} يوم مسجّل${approvedMonthNotes ? `، منها ${approvedMonthNotes} معتمدة` : ''}. سجّل ما تبقّى من الشهر.`
            : 'لم تسجّل نوتة هذا الشهر بعد.',
          chip: { label: `${monthNotes.length}`, tone: approvedMonthNotes === monthNotes.length && monthNotes.length ? 'ok' : 'warn' },
          action: { label: 'سجّل النوتة', variant: 'primary', onClick: `openStudentSpiritualNoteModal('${Helpers.escapeHtml(s.id)}')` }
        }];
        if (nextExam) tasks.push({
          icon: '🎓',
          title: `امتحان ${Helpers.getSubjectLabel(nextExam.subject) || nextExam.book || ''}`.trim(),
          detail: `${Helpers.formatDate(nextExam.date)}${nextExam.time ? ` · ${nextExam.time}` : ''}${nextExam.hall ? ` · ${nextExam.hall}` : ''}`,
          chip: { label: 'قادم', tone: 'navy' },
          action: { label: 'تفاصيل الامتحان', onClick: `State.setTab('exams')` }
        });
        if (tasksOpen > 0) tasks.push({
          icon: '🗒️',
          title: tasksOpen === 1 ? 'مهمة واحدة مطلوبة منك' : `${tasksOpen} مهام مطلوبة منك`,
          detail: 'مهام أسندها إليك خادمك أو أمين الخدمة.',
          chip: { label: `${tasksOpen}`, tone: 'warn' },
          action: { label: 'افتح المهام', onClick: `State.setTab('tasks')` }
        });
        if (approvedExams.length) tasks.push({
          icon: '✅',
          title: 'نتائج امتحانات معتمدة',
          detail: 'ظهرت نتيجتك بعد اعتمادها، وتدخل في حساب أداء الترم.',
          chip: { label: `${approvedExams.length}`, tone: 'ok' },
          action: { label: 'افتح الامتحانات', onClick: `State.setTab('exams')` }
        });
        /* الباقي صف ثانٍ لا يُحذف: المهام والجدول والنتائج وتقرير الأداء */
        const extras = typeof moreIndicators === 'function' ? moreIndicators([
          indicatorCard({ num: tasksOpen, lbl: 'مهام مطلوبة منك', onClick: "State.setTab('tasks')" }),
          indicatorCard({ num: scheduleRows.length, lbl: 'جدول الامتحانات', title: nextExam ? `أقرب موعد: ${Helpers.formatDate(nextExam.date)}` : '', onClick: "State.setTab('exams')" }),
          indicatorCard({ num: approvedExams.length, lbl: 'نتائج امتحانات معتمدة', onClick: "State.setTab('exams')" }),
          indicatorCard({ num: `${attendance.percentage}%`, lbl: 'تقرير أدائي', onClick: "State.setTab('performance')" })
        ]) : '';
        return UI.homeScreen({
          title: 'الرئيسية',
          meta,
          actions: [
            UI.button({ label: 'سجّل النوتة', icon: '📔', variant: 'primary', size: 'lg', onClick: `openStudentSpiritualNoteModal('${Helpers.escapeHtml(s.id)}')` }),
            UI.button({ label: 'ملفي الأكاديمي', icon: '🗂️', onClick: `State.setTab('academicFile')` })
          ],
          tasksTitle: 'اللي عليك النهاردة',
          tasksNote: tasks.length ? 'ما عليك اليوم، وما بعده.' : 'لا شيء مطلوب منك الآن.',
          tasks,
          statsItems: [
            { value: `${attendance.percentage}%`, label: `نسبة الحضور (${attendance.present}/${attendance.held})` },
            { value: monthNotes.length, label: `النوتة الروحية هذا الشهر (${approvedMonthNotes} معتمدة)` },
            { value: `${courseworkTotal.total} / ${courseworkCaps().total}`, label: 'أعمال السنة' },
            { value: attendance.eligible, label: 'الأهلية للامتحان' }
          ],
          extras
        });
      })()
    : '';

  return `
    ${homeHtml}
    ${homeHtml ? '' : (typeof AppShell !== 'undefined' ? AppShell.renderPageHeader({
      title: '🏠 الرئيسية — الموقف الدراسي',
      subtitle: `${s.trainingYear || s.academicYear || 'إعداد الخدام'} • ${s.studyBook || s.class || '—'} • ${AppData.settings?.currentTerm || 'الترم الحالي'}`,
      badgeHtml: `<span class="badge ${attendance.eligible === 'مؤهل' ? 'badge-success' : 'badge-danger'}">${Helpers.escapeHtml(attendance.eligible)}</span>`
    }) : '')}
    ${attendance.warning ? `<div class="info-msg mb-2" style="border-right-color:var(--danger)">⚠️ ${Helpers.escapeHtml(attendance.warning)}</div>` : ''}
    <div class="grid-2">
      <div class="card">
        <div class="card-title">✅ مهامي المطلوبة</div>
        <div class="gold-line"></div>
        ${studentTasks.length ? studentTasks.map(task => `
          <div class="notif-item ${task.myStatus === 'completed' ? 'read' : 'unread'}">
            <div class="notif-item-title">${Helpers.escapeHtml(task.title || 'مهمة')}</div>
            <div class="notif-item-msg">${Helpers.escapeHtml(task.description || '')}</div>
            ${task.dueDate ? `<small class="text-muted">الاستحقاق: ${Helpers.escapeHtml(Helpers.formatDate(task.dueDate))}</small>` : ''}
          </div>
        `).join('') : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
          icon: '🎉',
          title: 'لا توجد مهام معلقة',
          message: 'كل مهامك الحالية مكتملة أو لم تُسند مهام جديدة بعد.'
        }) : '<div class="empty-state">لا توجد مهام معلقة</div>')}
      </div>
      <div class="card">
        <div class="card-title">📢 التنبيهات والإعلانات</div>
        <div class="gold-line"></div>
        ${studentAnnouncements.length ? studentAnnouncements.map(ann => `
          <div class="notif-item unread">
            <div class="notif-item-title">${Helpers.escapeHtml(ann.title || 'إعلان')}</div>
            <div class="notif-item-msg">${Helpers.escapeHtml(ann.body || ann.content || '')}</div>
          </div>
        `).join('') : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
          icon: '🔔',
          title: 'لا توجد إعلانات جديدة',
          message: 'ستظهر هنا الإعلانات والتنبيهات الموجهة لدفعتك أو كتابك.'
        }) : '<div class="empty-state">لا توجد إعلانات جديدة</div>')}
      </div>
    </div>
  `;
}

function renderStudentExams(s) {
  const allExams = (AppData.exams || []).filter(exam => String(exam.studentId) === String(s.id));
  const approvedExams = allExams.filter(exam =>
    !['not_created', 'under_review', 'pending_approval', 'correction_requested', 'draft'].includes(exam.resultStatus)
  );
  const headerHtml = typeof AppShell !== 'undefined' ? AppShell.renderPageHeader({
    title: '🎓 الامتحانات — المواعيد والنتائج المعتمدة',
    subtitle: 'يظهر هنا جدول ترمك وكتابك بعد اعتماده من الأب الكاهن، والنتائج المعتمدة فقط.'
  }) : '';
  /* الجدول من النسخة المعتمدة لترم الدارس وكتابه، لا من قائمة عامة */
  const scheduleHtml = (typeof ExamScheduleUI !== 'undefined')
    ? ExamScheduleUI.renderForStudent(s, typeof TermPerformance !== 'undefined' ? TermPerformance.currentTermId() : '')
    : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({ icon: '🗓️', title: 'لم يُنشر جدول امتحانات بعد', message: 'يظهر هنا جدول ترمك وكتابك بعد اعتماده.' }) : '');

  return `
    ${headerHtml}
    <div class="card">
      <div class="card-title">📅 مواعيد الامتحانات</div>
      <div class="gold-line"></div>
      ${scheduleHtml}
    </div>
    <div class="card">
      <div class="card-title">🏅 نتائجي المعتمدة</div>
      <div class="gold-line"></div>
      ${approvedExams.length ? `
        <div class="table-wrap"><table class="table-responsive-cards">
          <thead><tr><th>الكتاب</th><th>المادة</th><th>الدرجة</th><th>النتيجة</th><th>التقدير</th><th>التاريخ</th></tr></thead>
          <tbody>
            ${approvedExams.slice().sort((a, b) => String(b.date || b.examDate || '').localeCompare(String(a.date || a.examDate || ''))).map(exam => studentExamRow(exam, { withRank: false })).join('')}
          </tbody>
        </table></div>
      ` : (typeof AppShell !== 'undefined' ? AppShell.renderEmptyState({
        icon: '🎓',
        title: 'لا توجد نتائج معتمدة حتى الآن',
        message: 'تُعرض النتائج هنا فور اعتمادها رسمياً.'
      }) : '<div class="empty-state">لا توجد نتائج معتمدة حتى الآن</div>')}
    </div>
  `;
}

/* إكمال مهمة من شاشة الدارس: لا رسالة نجاح قبل تأكيد الكتابة على الخادم */
async function studentCompleteTask(taskId) {
  if (typeof NotificationTaskCenter === 'undefined' || typeof NotificationTaskCenter.completeTaskByAction !== 'function') return;
  const user = State.currentUser;
  const uid = String(user?.data?.uid || user?.uid || '');
  const task = (AppData.tasks || []).find(item => String(item.id) === String(taskId));
  if (!task || !uid) return;
  try {
    const result = NotificationTaskCenter.completeTaskByAction(task.id, uid, {
      actionType: task.requiredActionType || 'acknowledgement',
      refId: task.id,
      at: new Date().toISOString()
    });
    if (result && result.write) await result.write;
    if (typeof showToast === 'function') showToast('✅ تم تسجيل تنفيذ المهمة');
    if (typeof renderApp === 'function') renderApp();
  } catch (error) {
    if (typeof showToast === 'function') showToast(error?.message || 'تعذر تسجيل تنفيذ المهمة', 'error');
  }
}
