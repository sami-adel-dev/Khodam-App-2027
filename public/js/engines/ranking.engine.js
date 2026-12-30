/* الترتيب والتقدير والبحث.
   - الترتيب: تنافسي (المتعادلان يشتركان في نفس المركز والتالي يقفز)، داخل الدفعة أو داخل الكتاب.
   - التقدير: من حدود في السياسات (successPolicy). الحد الأدنى للنجاح = minSubjectPass.
   - البحث: يطابق الاسم أو الكود أو الهاتف أو البريد، ويتجاهل اختلاف الهمزات والتاء المربوطة والتشكيل والأرقام العربية. */
const RankingEngine = {
  /* ---------- البحث ---------- */
  normalize(text) {
    return String(text === null || text === undefined ? '' : text)
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\s+/g, ' ')
      .trim();
  },
  searchText(student) {
    return this.normalize([student?.name, student?.id, student?.phone1, student?.phone2, student?.phone, student?.parentPhone, student?.email, student?.studyBook, student?.class, student?.classGroup, student?.batchYear, student?.originalBatchYear].filter(Boolean).join(' ')) + ' ' + [student?.phone1, student?.phone2, student?.phone, student?.parentPhone].map(value => this.normalize(value).replace(/[^0-9]/g, '')).join(' ');
  },
  matches(student, query) {
    const tokens = this.normalize(query).split(' ').filter(Boolean);
    if (!tokens.length) return true;
    const haystack = this.searchText(student);
    const phoneTokens = [student?.phone1, student?.phone2, student?.phone, student?.parentPhone].map(value => this.normalize(value).replace(/[^0-9]/g, ''));
    const phoneQuery = this.normalize(query).replace(/[+().\-\s]/g, '');
    return tokens.every(token => haystack.includes(token)) || (/^[0-9]{3,}$/.test(phoneQuery) && phoneTokens.some(phone => phone.includes(phoneQuery)));
  },
  /* بحث بيانات الخدام: الاسم والكود والهاتف والبريد والفصول والأدوار والمواد والحالة. */
  staffSearchText(staff) {
    const roles = typeof Helpers !== 'undefined' && Array.isArray(Helpers.getServantAdminRoles(staff))
      ? Helpers.getServantAdminRoles(staff).map(role => Helpers.getServantAdminRoleLabel(role)).join(' ')
      : '';
    const subjects = typeof Helpers !== 'undefined' && Array.isArray(Helpers.getServantSubjects(staff))
      ? Helpers.getServantSubjects(staff).map(subject => Helpers.getSubjectLabel(subject)).join(' ')
      : '';
    const classes = Array.isArray(staff?.classGroups) ? staff.classGroups.join(' ') : (staff?.classGroup || '');
    const suspended = staff?.accountStatus === 'suspended' || (staff?.active === false && staff?.accountStatus !== 'pending');
    const status = suspended ? 'معلق' : (staff?.accountStatus === 'pending' ? 'بانتظار التفعيل' : 'نشط');
    return this.normalize([staff?.name, staff?.code, staff?.id, staff?.phone, staff?.phone1, staff?.email, classes, roles, subjects, status]
      .filter(value => value && value !== '—').join(' '))
      + ' ' + [staff?.phone, staff?.phone1, staff?.phone2].map(value => this.normalize(value).replace(/[^0-9]/g, '')).join(' ');
  },
  matchesText(haystack, query) {
    const tokens = this.normalize(query).split(' ').filter(Boolean);
    if (!tokens.length) return true;
    const text = String(haystack || '');
    const phoneQuery = this.normalize(query).replace(/[+().\-\s]/g, '');
    return tokens.every(token => text.includes(token)) || (/^[0-9]{3,}$/.test(phoneQuery) && text.includes(phoneQuery));
  },

  /* ---------- التقدير ---------- */
  bands(policy = {}) {
    const num = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback);
    const pass = num(policy.minSubjectPass, 50);
    return {
      pass,
      good: Math.max(pass, num(policy.gradeGood, 65)),
      veryGood: Math.max(pass, num(policy.gradeVeryGood, 75)),
      excellent: Math.max(pass, num(policy.gradeExcellent, 85))
    };
  },
  gradeLabel(grade, policy = {}) {
    if (grade === null || grade === undefined || Number.isNaN(Number(grade))) return { key: 'none', label: '—', passed: null, color: '#757575' };
    const value = Number(grade);
    const band = this.bands(policy);
    if (value < band.pass) return { key: 'carried', label: 'محمولة وتُعاد', passed: false, color: '#c62828' };
    if (value >= band.excellent) return { key: 'excellent', label: 'ممتاز', passed: true, color: '#2e7d32' };
    if (value >= band.veryGood) return { key: 'veryGood', label: 'جيد جدًا', passed: true, color: '#1976d2' };
    if (value >= band.good) return { key: 'good', label: 'جيد', passed: true, color: '#f9a825' };
    return { key: 'acceptable', label: 'مقبول', passed: true, color: '#e65100' };
  },

  /* ---------- الترتيب ---------- */
  scopeKey(student, scope) {
    if (scope === 'book') return String(student?.studyBook || student?.class || '—');
    return String(student?.studyBatchYear || student?.batchYear || student?.classGroup || '—');
  },
  scopeLabel(scope) { return scope === 'book' ? 'الكتاب' : 'الدفعة'; },
  currentScope() {
    const scope = (typeof State !== 'undefined' && State.activeTab) ? State.activeTab.rank_scope : '';
    return scope === 'book' ? 'book' : 'batch';
  },
  eligibleStudents(students = AppData.students || []) {
    return students.filter(student => student && !student.archived && !['خريج', 'متخرج'].includes(String(student.status || '')));
  },
  /* values: Map(studentId -> number|null). يرجع Map(studentId -> {rank,total,value,group}) */
  rankBy(students, scope, valueOf) {
    const groups = new Map();
    students.forEach(student => {
      const value = valueOf(student);
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return;
      const key = this.scopeKey(student, scope);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ id: String(student.id), value: Number(value) });
    });
    const out = new Map();
    groups.forEach((list, key) => {
      list.sort((a, b) => b.value - a.value);
      list.forEach((item, index) => {
        const rank = index > 0 && Math.abs(list[index - 1].value - item.value) < 1e-9 ? out.get(list[index - 1].id).rank : index + 1;
        out.set(item.id, { rank, total: list.length, value: item.value, group: key });
      });
    });
    return out;
  },
  indexByStudent(records, termId) {
    const map = new Map();
    (records || []).forEach(record => {
      if (record.termId && record.termId !== termId) return;
      const key = String(record.studentId);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(record);
    });
    return map;
  },
  /* ترتيب المسابقات: لكل بند (courseworkType) ولمجموع أعمال السنة */
  courseworkRanks(termId, scope, population) {
    const students = this.eligibleStudents(population);
    const totals = new Map();
    const perType = {};
    const approved = students.filter(student => this.approvedRecord(student, termId));
    approved.forEach(student => {
      const saved = this.approvedRecord(student, termId)?.sections?.yearWork;
      if (!saved) return;
      const id = String(student.id);
      totals.set(id, saved.total);
      (saved.items || []).forEach(item => {
        (perType[item.key] ||= new Map()).set(id, item.score);
      });
    });
    const result = { total: this.rankBy(approved, scope, s => totals.get(String(s.id))), byType: {} };
    Object.keys(perType).forEach(key => { result.byType[key] = this.rankBy(approved, scope, s => perType[key].get(String(s.id))); });
    return result;
  },
  examRecord(studentId, subject, termId, records = AppData.exams || []) {
    const matches = records.filter(e => String(e.studentId) === String(studentId)
      && String(e.subject) === String(subject) && (e.examType || 'final') === 'final');
    return matches.find(e => e.termId === termId) || matches.find(e => !e.termId) || null;
  },
  examPercent(record) {
    if (!record || record.score === null || record.score === undefined || record.score === '') return null;
    const percent = Number(record.score) / (Number(record.maxScore) || 100) * 100;
    return Number.isFinite(percent) ? Math.round(percent * 10) / 10 : null;
  },
  approvedRecord(student, termId) {
    const record = TermPerformance.resultEntry(student, termId);
    return record.resultStatus === 'approved' ? record : null;
  },
  /* امتحان لم يُؤدَّ يبقى «بلا درجة»: لا يُحسب صفرًا ولا يُحمَّل.
     متوسطه إذن غير مكتمل، ومركزه مبدئي حتى تُسجَّل الدرجة. */
  examStanding(student, termId, indexed = null) {
    const approved = this.approvedRecord(student, termId);
    const policy = SystemConfig.termPolicies(termId);
    const book = approved?.studyBook || student.studyBook || student.class;
    const configured = policy.subjects?.length ? policy.subjects : AppData.subjects || [];
    const carried = ResultEngine.openCarried(student);
    const saved = approved?.sections?.exams?.subjects || approved?.subjects || [];
    const rows = approved ? saved.map(row => {
      const missing = row.status === 'missing' || row.examEntered === false || (row.examPercent == null && row.grade == null);
      return { subject: row.subject, label: row.label || row.subject, missing, score: missing ? null : Number(row.examPercent ?? row.grade) };
    }) : configured.filter(row => row && ((row.countInTotal !== false && (!book || !row.books?.length || row.books.includes(book))) || carried.some(item => item.subject === row.value))).map(row => {
      const score = this.examPercent(this.examRecord(student.id, row.value, termId, indexed || undefined));
      return { subject: row.value, label: row.label || row.value, missing: score === null, score };
    });
    const scored = rows.filter(row => !row.missing && Number.isFinite(row.score));
    return {
      approved: Boolean(approved),
      rows,
      missing: rows.filter(row => row.missing).map(row => row.label),
      recorded: scored.length,
      total: rows.length,
      complete: Boolean(approved) && rows.length > 0 && scored.length === rows.length,
      average: scored.length ? Math.round(scored.reduce((sum, row) => sum + row.score, 0) / scored.length * 10) / 10 : null
    };
  },
  examRanks(termId, scope, population) {
    const students = this.eligibleStudents(population);
    const byStudent = this.indexByStudent(AppData.exams, termId);
    const details = new Map(students.map(student => [String(student.id), this.examStanding(student, termId, byStudent.get(String(student.id)) || [])]));
    const standing = student => details.get(String(student.id)) || { approved:false, rows:[], missing:[], recorded:0, total:0, complete:false, average:null };
    const complete = students.filter(student => { const info = standing(student); return info.approved && info.complete; });
    const incomplete = students.filter(student => { const info = standing(student); return info.approved && !info.complete; });
    const draft = students.filter(student => !standing(student).approved);
    const approved = students.filter(student => standing(student).approved);
    const bySubject = Object.create(null);
    const subjects = new Set([...details.values()].flatMap(record => record.rows.map(row => row.subject)));
    subjects.forEach(subject => {
      bySubject[subject] = this.rankBy(approved, scope, student => {
        const row = standing(student).rows.find(item => item.subject === subject);
        return row && !row.missing ? row.score : null;
      });
    });
    return {
      average: this.rankBy(complete, scope, s => standing(s).average),
      incomplete: this.rankBy(incomplete, scope, s => standing(s).average),
      provisional: this.rankBy(draft, scope, s => standing(s).average),
      bySubject, standing,
      averageOf: s => standing(s).average
    };
  },
  examPlace(ranks, student) {
    const info = ranks.standing(student);
    const count = info.total ? ` (${info.recorded} من ${info.total} مادة)` : '';
    const missing = info.missing.length ? ` • مواد بلا درجة: ${info.missing.join('، ')}` : '';
    if (info.approved && info.complete) {
      const place = ranks.average.get(String(student.id));
      return place ? `معتمد: ${this.text(place)}` : '—';
    }
    if (info.approved) {
      const place = ranks.incomplete.get(String(student.id));
      return (place ? `مبدئي غير مكتمل: ${this.text(place)}` : '—') + count + missing;
    }
    const place = ranks.provisional.get(String(student.id));
    return (place ? `مبدئي قبل الاعتماد: ${this.text(place)}` : '—') + count + missing;
  },
  /* ترتيب المادة أيضًا من اللقطات المعتمدة فقط، ويُكتب بحالته صراحة. */
  subjectPlace(ranks, subject, student) {
    const info = ranks.bySubject?.[subject]?.get(String(student.id));
    return info ? `معتمد: ${this.text(info)}` : '—';
  },
  placeLabel(info) { return info ? `معتمد: ${this.text(info)}` : ''; },
  performanceRanks(students, termId, scope) {
    const population = this.eligibleStudents(students);
    const performance = new Map(population.map(student => [String(student.id), TermPerformance.calculate(student, termId)]));
    const rank = valueOf => this.rankBy(population, scope, student => {
      const approved = this.approvedRecord(student, termId);
      return approved ? valueOf(approved.sections || {}) : null;
    });
    return {
      performance,
      attendance: rank(p => p.attendance?.percent),
      presence: rank(p => p.attendance?.actualPercent),
      spiritual: rank(p => p.spiritual?.overall),
      spiritualItems: Object.fromEntries(TermPerformance.spiritualItems(SystemConfig.termPolicies(termId).spiritualPolicy)
        .map(item => [item.key, rank(p => p.spiritual?.items?.find(row => row.key === item.key)?.percent)])),
      coursework: this.courseworkRanks(termId, scope, population),
      exams: this.examRanks(termId, scope, population)
    };
  },
  attendanceRanks(students, termId, scope) {
    const population = this.eligibleStudents(students);
    const performance = new Map(population.map(student => [String(student.id), TermPerformance.calculate(student, termId)]));
    const rank = valueOf => this.rankBy(population, scope, student => {
      const saved = this.approvedRecord(student, termId)?.sections?.attendance;
      return saved ? valueOf(saved) : null;
    });
    return { presence: rank(result => result.actualPercent), attendance: rank(result => result.percent), performance };
  },
  academicRankLines(student, termId, cached = null) {
    if (State.currentUser?.type === 'student') return [];
    const scope = this.currentScope();
    let ranks = cached?.get(termId);
    if (!ranks) {
      ranks = this.performanceRanks(AppData.students || [], termId, scope);
      if (cached) cached.set(termId, ranks);
    }
    const id = String(student.id);
    return [ ['نقاط الحضور', ranks.attendance], ['النوتة الروحية', ranks.spiritual],
      ['إجمالي أعمال السنة', ranks.coursework.total] ]
      .map(([label, map]) => `${label}: ${this.text(map.get(id))}`).concat(`متوسط الامتحانات: ${this.examPlace(ranks.exams, student)}`);
  },
  monthlyNoteRanks(students, month, scope, spiritualPolicy) {
    const population = this.eligibleStudents(students);
    const entries = new Map();
    (AppData.visitationNotes || []).forEach(note => {
      if (note.type !== 'spiritualDaily' || note.archived || !String(note.noteDate || '').startsWith(month)) return;
      const id = String(note.studentId);
      if (!entries.has(id)) entries.set(id, new Map());
      const byDay = entries.get(id);
      byDay.set(note.noteDate, { ...byDay.get(note.noteDate), ...(note.items || {}) });
    });
    /* السياسة تُمرَّر من الشاشة؛ وإن غابت تُحل من سياسة التشغيل نفسها،
       فلا يصل إلى المحرك كائن فاضي ولا يفترض هو ترمًا من عنده. */
    const policy = spiritualPolicy || (typeof SystemConfig !== 'undefined' && typeof SystemConfig.spiritualPolicy === 'function'
      ? SystemConfig.spiritualPolicy() : null);
    const items = TermPerformance.spiritualItems(policy);
    return {
      days: this.rankBy(population, scope, s => entries.get(String(s.id))?.size),
      byItem: Object.fromEntries(items.map(item => [item.key, this.rankBy(population, scope, s => {
        const days = entries.get(String(s.id));
        return days ? [...days.values()].filter(value => value[item.key] === true).length : null;
      })]))
    };
  },
  canPublish(user = State.currentUser) {
    return user?.type === 'admin' && ['priest','service_manager'].includes(user.role || user.data?.role);
  },
  buildPublications(students, termId) {
    const population = this.eligibleStudents(students);
    const approved = population.filter(student => this.approvedRecord(student, termId));
    const scopes = ['batch','book'];
    const ranks = Object.fromEntries(scopes.map(scope => [scope, this.examRanks(termId, scope, approved)]));
    const publications = [];
    approved.forEach(student => {
      const id = String(student.id);
      const info = ranks.batch.standing(student);
      const own = Object.fromEntries(scopes.map(scope => {
        const row = (info.complete ? ranks[scope].average : ranks[scope].incomplete).get(id);
        return [scope, row ? { rank: row.rank, total: row.total } : null];
      }));
      const approvedAt = this.approvedRecord(student, termId)?.approvedAt;
      if (approvedAt && (own.batch || own.book)) publications.push({ studentId: id, termId, approvedAt,
        complete: info.complete, missing: info.missing.slice(0, 12), recorded: info.recorded, total: info.total, ...own });
    });
    const meta = { termId, population: population.length, approved: approved.length,
      complete: approved.filter(student => ranks.batch.standing(student).complete).length,
      scopes: Object.fromEntries(scopes.map(scope => [scope, {
        groups: new Set(approved.map(student => this.scopeKey(student, scope))).size,
        ranked: ranks[scope].average.size,
        incomplete: ranks[scope].incomplete.size
      }])) };
    return { publications, meta };
  },
  text(info) { return info ? `${info.rank} من ${info.total}` : '—'; },
  reportScope() { return `المراكز المعتمدة على ${this.scopeLabel(this.currentScope())} ضمن السجلات المتاحة؛ المبدئي منفصل عنها`; },
  badge(info) {
    if (!info) return '<span title="لا ترتيب: لا توجد بيانات كافية">—</span>';
    return `<strong>${info.rank}</strong> <small>من ${info.total}</small>`;
  },
  scopeSwitcher() {
    const scope = this.currentScope();
    return `<div class="form-group"><label>الترتيب على</label><select onchange="State.activeTab['rank_scope']=this.value;renderApp()"><option value="batch" ${scope === 'batch' ? 'selected' : ''}>الدفعة</option><option value="book" ${scope === 'book' ? 'selected' : ''}>الكتاب</option></select></div>`;
  }
};
