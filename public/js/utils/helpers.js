const Helpers = {
  formatDate(d) { if (!d) return '—'; try { const dt = d.toDate ? d.toDate() : new Date(d); return dt.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }); } catch { return '—'; } },
  /* الوقت يُعرض بتوقيت القاهرة دائمًا، لا بتوقيت جهاز من يفتح الشاشة */
  formatDateTime(d) {
    if (!d) return '—';
    try {
      const dt = d.toDate ? d.toDate() : new Date(d);
      return dt.toLocaleString('ar-EG', {
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo'
      });
    } catch { return '—'; }
  },
  formatTimeAgo(d) {
    if (!d) return '—';
    try {
      const dt = new Date(d);
      const diff = Math.floor((Date.now() - dt.getTime()) / 1000);
      if (diff < 60) return 'منذ لحظات';
      if (diff < 3600) return `منذ ${Math.floor(diff / 60)} دقيقة`;
      if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} ساعة`;
      return `منذ ${Math.floor(diff / 86400)} يوم`;
    } catch { return '—'; }
  },
  percentage(p, t) { return t === 0 ? 0 : Math.round((p / t) * 100); },
  /* رقم/رقم داخل سطر عربي: المتصفح يقلب ترتيبهما لأن «/» محايد، فتُعزل الأرقام
     في عنصر ltr حتى تُقرأ كما كُتبت (المسجَّل أولًا ثم المطلوب). */
  numPair(done, total, suffix = '') {
    const one = value => (value === null || value === undefined || Number.isNaN(Number(value)))
      ? '—' : Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
    return `<span class="fraction" dir="ltr" style="white-space:nowrap;unicode-bidi:isolate;display:inline-block">${one(done)} / ${one(total)}</span>${suffix ? ` ${suffix}` : ''}`;
  },
  /* كسر «س / ص» كوحدة واحدة: لا يُكسر بين الرقمين مهما ضاق العمود، في الجدول أو في الطبع.
     النمط مكتوب هنا مرة واحدة حتى لا يعود الكسر في خلية أخرى. */
  fraction(value, total, options = {}) {
    const one = v => (v === null || v === undefined || Number.isNaN(Number(v)))
      ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 });
    const head = options.strong ? `<strong>${one(value)}</strong>` : one(value);
    return `<span class="fraction" dir="ltr" style="white-space:nowrap;unicode-bidi:isolate;display:inline-block">${head} / ${one(total)}</span>`;
  },
  getStages() { return SystemConfig.stages(); },
  getStudyBooks() { return SystemConfig.books(); },
  getSchoolYears() { return SystemConfig.schoolYears(); },
  getTrainingYears() { return SystemConfig.trainingYears(); },
  getBooksForTrainingYear(year) { return SystemConfig.trainingBooks()[year] || SystemConfig.books(); },
  /* ---------- قاعدة دورة الكتب ---------- */
  /* الدورات من الإعدادات: يضيفها ويعدّل ترتيب كتبها الأب الكاهن دون كود. */
  bookCycles() { return SystemConfig.bookCycles(); },
  cycleById(id) {
    const list = this.bookCycles();
    return list.find(cycle => String(cycle.id) === String(id)) || list[0] || null;
  },
  cycleOrder(id) {
    const cycle = this.cycleById(id);
    return cycle && Array.isArray(cycle.books) ? cycle.books.slice() : [];
  },
  cycleName(id) { const cycle = this.cycleById(id); return cycle ? (cycle.name || cycle.id) : String(id || ''); },
  cycleLabel(cycle) {
    if (!cycle) return '';
    return `${cycle.name || cycle.id}: ${(cycle.books || []).join(' ← ')}`;
  },
  termSeasonLabel(position) {
    const key = Math.min(Math.max(Number(position) || 1, 1), 4);
    return (typeof CYCLE_POSITION_SEASONS !== 'undefined' && CYCLE_POSITION_SEASONS[key]) || '';
  },
  /* اسم الموضع للعرض: السنة والترم. المفتاح الرقمي يبقى كما هو في البيانات. */
  cyclePositionLabel(position) {
    const key = Math.min(Math.max(Number(position) || 1, 1), 4);
    return (typeof CYCLE_POSITION_LABELS !== 'undefined' && CYCLE_POSITION_LABELS[key]) || `الموضع ${key}`;
  },
  /* الدورة تُخزَّن على الدارس وتُستنتج من دفعته إن لم تُحدَّد (توزيع على الدورات الموجودة). */
  /* سجل الدفعة المحفوظ في academicStructure.batches: هو مصدر دورتها.
     كانت الدورة تُحسب من رقم السنة (سنة % عدد الدورات)، فدفعة تبدأ بالكتاب
     الثالث لا يمكن تسجيلها عليها إلا بالحساب الصدفة. */
  batchRecordFor(batchYear) {
    const key = String(batchYear || '').trim();
    if (!key) return null;
    const structure = (typeof AppData !== 'undefined' && AppData.settings?.academicStructure) || {};
    const batches = Array.isArray(structure.batches) ? structure.batches : [];
    const digits = key.replace(/\D/g, '');
    return batches.find(batch => {
      const name = String(batch?.name || '').trim();
      const year = String(batch?.academicYear || '').trim();
      if (name && name === key) return true;
      if (year && year === key) return true;
      const batchDigits = String(year || name).replace(/\D/g, '');
      return Boolean(digits) && Boolean(batchDigits) && batchDigits === digits;
    }) || null;
  },
  bookCycleForBatch(batchYear) {
    const cycles = this.bookCycles();
    if (!cycles.length) return '';
    /* دورة الدفعة من سجلها المحفوظ إن كان لها دورة محددة، وإلا الحساب من السنة */
    const stored = String(this.batchRecordFor(batchYear)?.cycleId || '');
    if (stored && cycles.some(cycle => String(cycle.id) === stored)) return stored;
    const year = parseInt(String(batchYear || '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(year)) return cycles[0].id;
    return cycles[Math.abs(year) % cycles.length].id;
  },
  /* تطابق كتاب التسجيل مع دورة الدفعة: المخالفة مسموحة فقط حين يختار المستخدم
     الدورة صريحًا — قرار مقصود لا سهو. */
  cycleBookMismatch({ book, batchYear, cycleChoice, termNumber } = {}) {
    const manual = Boolean(String(cycleChoice || '').trim());
    const cycle = manual ? String(cycleChoice) : this.bookCycleForBatch(batchYear);
    const term = Math.min(Math.max(Number(termNumber) || 1, 1), 4);
    const expected = this.expectedBook(cycle, term);
    const chosen = String(book || '');
    return { manual, cycle, term, expected, chosen, ok: manual || !expected || chosen === expected };
  },
  bookCycleOf(student) {
    const stored = String(student?.bookCycle || '');
    if (stored && this.bookCycles().some(cycle => String(cycle.id) === stored)) return stored;
    return this.bookCycleForBatch(student?.originalBatchYear || student?.batchYear || student?.classGroup);
  },
  /* دارس ثُبّت على دورته القديمة وقت تعديلها: ترتيبه المحفوظ هو المرجع */
  cycleBooksForStudent(student) {
    const pinned = Array.isArray(student?.pinnedCycleBooks) ? student.pinnedCycleBooks : [];
    if (pinned.length) return pinned.slice();
    return this.cycleOrder(this.bookCycleOf(student || {}));
  },

  /* ---------- كتاب الدارس من دورته الشخصية (نموذج V5.0) ----------
     الكتاب صفة الدارس لا صفة الترم: للدارس دورة تبدأ من كتابه الأول،
     وموضعه فيها يتقدم بعدد الترمات التي نجح فيها. فمن رسب في ترم يعيد
     كتابه نفسه في سنة تالية، ومن نجح يتقدم وحده، ولا يلزم أن يكون
     كل من في القاعة على كتاب واحد. */
  /* موضع كتاب البداية داخل دورة الدارس: ١ = أول كتاب في الدورة */
  entryPositionOf(student) {
    const s = student || {};
    const order = this.cycleBooksForStudent(s);
    const entry = String(s.entryBook || '');
    const index = entry ? order.indexOf(entry) : -1;
    if (index >= 0) return index + 1;
    const stored = Number(s.entryPosition);
    return Number.isFinite(stored) && stored >= 1 && stored <= order.length ? stored : 1;
  },
  /* الدورة كما يمرّ بها الدارس: تبدأ من كتابه الأول.
     داخل على الكتاب الثاني: ٢ ← ٣ ← ٤ ← ١ */
  cycleFromEntry(student) {
    const order = this.cycleBooksForStudent(student || {});
    if (!order.length) return [];
    const start = this.entryPositionOf(student) - 1;
    return order.slice(start).concat(order.slice(0, start));
  },
  /* الترم ناجح: حالات المواد في السجل المعتمد هي الحكم، والأعلام الصريحة تليها */
  termPassed(record) {
    if (!record || typeof record !== 'object') return false;
    const subjects = (Array.isArray(record?.sections?.exams?.subjects) && record.sections.exams.subjects.length)
      ? record.sections.exams.subjects
      : (Array.isArray(record.subjects) ? record.subjects : []);
    if (subjects.length) {
      return subjects.every(row => {
        const status = String(row?.status || (row?.examEntered === false ? 'missing' : (row?.passed ? 'passed' : 'failed')));
        return status === 'passed';
      });
    }
    if (record.passed === true || record.outcome === 'passed') return true;
    return String(record.result || record.grade || '') === 'ناجح';
  },
  /* عدد الترمات التي نجح فيها: الترم الواحد يُحسب مرة واحدة مهما تكرّر سطره */
  passedTermCount(student) {
    const terms = Array.isArray(student?.academicTerms) ? student.academicTerms : [];
    const seen = new Set();
    let count = 0;
    terms.forEach((record, index) => {
      if (!record || String(record.resultStatus || '') !== 'approved') return;
      if (!this.termPassed(record)) return;
      const key = String(record.termId || '') || `row-${index}`;
      if (seen.has(key)) return;
      seen.add(key);
      count += 1;
    });
    return count;
  },
  /* موضع الدارس في دورته: واحد زائد ما نجح فيه */
  currentPosition(student) { return this.passedTermCount(student) + 1; },
  /* ---------- الكتب المجتازة سابقًا ----------
     دارس قديم رسب في كتب فبقي معنا: التقويم لا يعرف ذلك، وسجل ترماته عندنا لم
     يبدأ بعد. فيُقال له صراحةً أي كتب اجتاز، ومنها يبدأ موضعه. */
  /* أسماء الكتب الأربعة بالترتيب — مرجع واحد للقراءة والكتابة */
  bookByOrdinal(number) {
    const key = Number(number);
    return (key >= 1 && key <= 4) ? (this.getStudyBooks()[key - 1] || `الكتاب ${key}`) : '';
  },
  ordinalOfBook(book) {
    const name = String(book || '').trim();
    if (!name) return 0;
    const index = this.getStudyBooks().indexOf(name);
    return index >= 0 ? index + 1 : 0;
  },
  /* «1,2» أو «الأول، الثاني» أو أسماء الكتب: قائمة أرقام. الخطأ يُقال لا يُخمَّن. */
  parsePassedBooksList(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return { books: [], numbers: [], error: '' };
    const parts = raw.split(/[,،;؛\/]+|\s+و\s+/).map(part => part.trim()).filter(Boolean);
    const numbers = [];
    const words = { 'الأول': 1, 'الاول': 1, 'أول': 1, 'اول': 1, 'الثاني': 2, 'ثاني': 2, 'الثالث': 3, 'ثالث': 3, 'الرابع': 4, 'رابع': 4 };
    for (const part of parts) {
      const latin = part.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
      let number = 0;
      if (/^[1-4]$/.test(latin)) number = Number(latin);
      else if (words[part]) number = words[part];
      else if (this.ordinalOfBook(part)) number = this.ordinalOfBook(part);
      else if (this.ordinalOfBook(`الكتاب ${part}`)) number = this.ordinalOfBook(`الكتاب ${part}`);
      if (!number) return { books: [], numbers: [], error: `«${part}» ليس كتابًا من ١ إلى ٤` };
      if (numbers.includes(number)) return { books: [], numbers: [], error: `الكتاب ${number} مكرر في القائمة` };
      numbers.push(number);
    }
    numbers.sort((a, b) => a - b);
    return { books: numbers.map(number => this.bookByOrdinal(number)), numbers, error: '' };
  },
  /* القائمة كما تُكتب في الملف وفي الحقل: أرقامًا */
  passedBooksText(student) {
    const numbers = this.priorPassedBookList(student).map(book => this.ordinalOfBook(book)).filter(Boolean).sort((a, b) => a - b);
    return numbers.join(', ');
  },
  /* الكتب المجتازة كما في السجل: أسماء، بلا تكرار، وبترتيب الدورة */
  priorPassedBookList(student) {
    const rows = Array.isArray(student?.priorApprovedBooks) ? student.priorApprovedBooks : [];
    const order = this.cycleBooksForStudent(student || {});
    const seen = new Set();
    rows.forEach(row => {
      const book = String(row && typeof row === 'object' ? (row.book || '') : row || '').trim();
      if (!book || seen.has(book)) return;
      seen.add(book);
    });
    /* ترتيب الدورة إن كانت معروفة، وإلا ترتيب الكتب الأربعة */
    const names = [...seen];
    const cycle = order.length ? order : this.getStudyBooks();
    return cycle.filter(book => seen.has(book)).concat(names.filter(book => !cycle.includes(book)));
  },
  /* ---------- الموضع المتوقع من ثلاثية الدخول ----------
     دارس جديد بلا سجل معتمد لا يعرف النظام موضعه من نتائجه، فيحسبه من
     (سنة الدخول، ترم الدخول، كتاب البداية) وعدد الترمات التي مرّت. وأول ما
     يُعتمد له ترم — ناجحًا أو راسبًا — يصير السجل هو الحكم، والتوقع يخرج. */
  /* سجل ترم معتمد: أي ترم بتّ فيه، لا الناجح وحده */
  hasApprovedTermRecord(student) {
    const terms = Array.isArray(student?.academicTerms) ? student.academicTerms : [];
    return terms.some(record => record && String(record.resultStatus || '') === 'approved');
  },
  /* ترتيب الترم على خط الزمن: سنة بداية العام الدراسي × ٢، والترم الثاني بعده بواحد.
     التسمية وحدها لا تكفي: «الترم الأول» يتكرر كل سنة. */
  termOrdinal(term) {
    const explicit = String(term?.academicYear || '').replace(/\D/g, '').slice(0, 4);
    let year = Number(explicit);
    if (!Number.isFinite(year) || !year) {
      /* بلا «السنة الدراسية»: تُستنتج من التاريخ، ويناير ينتمي إلى العام الذي بدأ في يوليو قبله */
      const start = String(term?.startDate || '');
      const startYear = Number(start.slice(0, 4));
      const startMonth = Number(start.slice(5, 7));
      if (!Number.isFinite(startYear) || !startYear || !Number.isFinite(startMonth) || !startMonth) return null;
      year = startMonth >= 7 ? startYear : startYear - 1;
    }
    const number = this.termNumber(term);
    return year * 2 + (number % 2 === 0 ? 1 : 0);
  },
  /* ترم الدخول: ١ أو ٢. الحقل المخزَّن هو enrolmentSeason، وentryTerm قرينه الرقمي. */
  entryTermOf(student) {
    const explicit = Number(student?.entryTerm);
    if (explicit === 1 || explicit === 2) return explicit;
    const season = String(student?.enrolmentSeason || '');
    if (season === 'second') return 2;
    if (season === 'first') return 1;
    return 1;
  },
  /* ترتيب ترم الدخول من سنة الدخول وترمه */
  entryOrdinalOf(student) {
    const yearText = String(student?.originalBatchYear || student?.enrolmentBatch || student?.batchYear || student?.classGroup || '')
      .replace(/\D/g, '').slice(0, 4);
    const year = Number(yearText);
    if (!Number.isFinite(year) || !year) return null;
    return year * 2 + (this.entryTermOf(student) === 2 ? 1 : 0);
  },
  /* الكتاب المتوقع اليوم: دورة الدارس تبدأ من كتابه الأول، وكل ترم يقدّم كتابًا.
     بلوغ نهاية الدورة يعني «أكمل الكتب»، لا رجوعًا إلى أولها. */
  expectedBookFromEntry(student, term) {
    const order = this.cycleFromEntry(student || {});
    const now = this.termOrdinal(term);
    const entry = this.entryOrdinalOf(student);
    if (!order.length || now === null || entry === null) return { ok: false, book: '', elapsed: 0, completed: false };
    const elapsed = Math.max(0, now - entry);
    if (elapsed >= order.length) return { ok: true, book: '', elapsed, completed: true };
    return { ok: true, book: order[elapsed] || '', elapsed, completed: false };
  },
  /* الكتاب الحالي: المثبّت بقرار أولًا، ثم سجل الدارس إن كان له سجل معتمد،
     وإلا الموضع المتوقع من ثلاثية الدخول. وما لا دورة له يُقرأ من ترمه. */
  currentBookFor(student, term) {
    const s = student || {};
    if (s.pinnedBook) return String(s.pinnedBook);
    /* الكتاب يُقرأ من التسجيل لا من الدفعة: تسجيل الدارس في الترم هو المرجع */
    const enrollmentBook = (typeof EnrollmentModel !== 'undefined' && typeof EnrollmentModel.bookFor === 'function')
      ? EnrollmentModel.bookFor(s, term) : '';
    if (enrollmentBook) return enrollmentBook;
    /* دارس لم يُسجَّل كتاب بدايته بعد: يُقرأ كتابه المخزَّن كما هو، ولا يُحسب
       له كتاب من دورة لم تُثبَّت، فلا يتغيّر ما يراه قبل مراجعة بياناته. */
    const storedBook = String(s.studyBook || s.class || '');
    if (!s.entryBook && !Number(s.entryPosition)) return storedBook || String(term?.studyBook || '');
    const order = this.cycleFromEntry(s);
    if (!order.length) return String(s.studyBook || s.class || term?.studyBook || '');
    if (!this.hasApprovedTermRecord(s)) {
      /* الكتب المجتازة تسبق التقويم: هي شهادة الدارس على ما مضى */
      const passedBooks = this.priorPassedBookList(s).filter(book => order.includes(book));
      if (passedBooks.length) {
        if (passedBooks.length >= order.length) return '';
        return order[passedBooks.length] || '';
      }
      const expected = this.expectedBookFromEntry(s, term);
      /* بلا تواريخ كافية للتوقع نرجع إلى المخزَّن، فلا تفرغ الشاشة */
      if (expected.ok) return expected.book;
    }
    const position = this.currentPosition(s);
    return order[(position - 1) % order.length] || '';
  },
  /* كل ما يُعرض بجانب الكتاب: موضعه، وما نجح فيه، وهل يوافق كتاب الترم */
  currentBookState(student, term) {
    const s = student || {};
    const order = this.cycleFromEntry(s);
    const passed = this.passedTermCount(s);
    const hasRecord = this.hasApprovedTermRecord(s);
    const passedBooks = hasRecord ? [] : this.priorPassedBookList(s).filter(book => order.includes(book));
    const expected = (hasRecord || passedBooks.length) ? { ok: false, completed: false, elapsed: 0 } : this.expectedBookFromEntry(s, term);
    const completed = Boolean((expected.ok && expected.completed) || (order.length && passedBooks.length >= order.length));
    /* الموضع يتبع المصدر نفسه: السجل، فما اجتازه الدارس، فما مضى من ترمات منذ الدخول */
    const position = hasRecord
      ? this.currentPosition(s)
      : (passedBooks.length && order.length
        ? Math.min(passedBooks.length + 1, order.length)
        : ((expected.ok && order.length) ? Math.min(expected.elapsed + 1, order.length) : this.currentPosition(s)));
    const book = this.currentBookFor(s, term);
    const number = this.termNumber(term);
    const allowed = this.allowedBooksForTerm(number);
    return {
      book, position, passed, entryBook: String(s.entryBook || ''),
      cycle: order, termNumber: number, allowed,
      pinned: Boolean(s.pinnedBook),
      completed,
      priorPassedBooks: passedBooks,
      /* ما يُعرض للقارئ: الكتاب، أو «أكمل الكتب» بلا رجوع إلى أول الدورة */
      label: completed ? 'أكمل الكتب' : book,
      source: s.pinnedBook ? 'pinned' : (hasRecord ? 'record' : (passedBooks.length ? 'prior' : (expected.ok ? 'expected' : 'stored'))),
      allowedHere: completed || !book || !allowed.length || allowed.includes(book) || this.isRepeatBookCase(s)
    };
  },
  /* ---------- ترمات الدارس وحده ----------
     الملف يُفتح على دارس بعينه، فقائمة الترمات اللي تخصه هو: الترم اللي كتابه
     هو الكتاب المتوقع له في وقته (من كتاب بدايته + ترم دخوله)، وأي ترم عليه
     سجل فعلي — لأن تاريخه ما يصحّش يبقى غير متاح لو غيّر كتابه أو رسب.
     بلا ترم مطابق (دارس جديد بلا تواريخ دخول) نرجع للترم النشط، فالشاشة
     ما تفضلش فاضية. */
  recordedTermIdsOf(student) {
    const id = String(student?.id || '');
    const out = new Set();
    if (!id) return out;
    (Array.isArray(student?.academicTerms) ? student.academicTerms : []).forEach(row => {
      if (row && row.termId) out.add(String(row.termId));
    });
    ['attendance', 'exams', 'evaluations', 'visitationNotes'].forEach(key => {
      const rows = (typeof AppData !== 'undefined' && Array.isArray(AppData[key])) ? AppData[key] : [];
      rows.forEach(row => {
        if (!row || !row.termId) return;
        if (String(row.studentId || '') !== id) return;
        out.add(String(row.termId));
      });
    });
    return out;
  },
  termsForStudent(student, catalog) {
    const terms = (Array.isArray(catalog) ? catalog : []).filter(term => term && term.id);
    if (!student || !terms.length) return terms;
    const recorded = this.recordedTermIdsOf(student);
    /* الترتيب مقصود: ترماته المسجَّلة أولًا، ثم الترم اللي كتابه المتوقع له،
       ثم الترم النشط كاحتياط. والتكرار يُشال بالمعرّف: نفس الترم ممكن يجي من
       المصدرين معًا، أو يكون سطرين متطابقين في التقويم — والاختيار واحد. */
    const picked = [];
    const seen = new Set();
    const add = term => {
      const id = String(term?.id || '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      picked.push(term);
    };
    terms.forEach(term => { if (recorded.has(String(term.id))) add(term); });
    terms.forEach(term => {
      if (recorded.has(String(term.id))) return;
      /* الكتاب المتوقع في وقته: دورة الدارس من كتاب بدايته + ما مضى من ترمات */
      const expected = this.expectedBookFromEntry(student, term);
      const book = (expected && expected.ok) ? expected.book : (this.currentBookState(student, term).book || '');
      if (book && String(term.studyBook || '') === String(book)) add(term);
    });
    if (picked.length) return picked;
    const active = (typeof TermPerformance !== 'undefined' && typeof TermPerformance.currentTermId === 'function')
      ? String(TermPerformance.currentTermId() || '') : '';
    const fallback = terms.find(term => String(term.id) === active);
    return fallback ? [fallback] : terms;
  },
  /* فصل الترم: يوليو ← ديسمبر أول، يناير ← يونيو ثانٍ */
  seasonOfTerm(term) { return this.termNumber(term) % 2 === 1 ? 'first' : 'second'; },
  seasonLabel(season) { return String(season) === 'second' ? 'يناير ← يونيو' : 'يوليو ← ديسمبر'; },
  /* كتاب البداية المقترح لمن يدخل في هذا الترم: أول كتاب يُدرَّس فيه */
  entryBookForTerm(term) {
    const allowed = this.allowedBooksForTerm(this.termNumber(term));
    return allowed[0] || this.getStudyBooks()[0] || '';
  },
  /* ترمات الدارس التي حضرها فعلًا: سطر في سجله، أو سجل فيه (حضور/تقييم/امتحان/نوتة).
     مرتّبة بالتاريخ، ولكل سطر الكتاب الذي درسه هو لا الكتاب المحسوب اليوم. */
  studiedTermsOf(student, options = {}) {
    const s = student || {};
    const catalog = Array.isArray(options.catalog) ? options.catalog.filter(term => term && term.id) : [];
    const byId = new Map(catalog.map(term => [String(term.id), term]));
    const rows = new Map();
    const rowFor = termId => {
      const key = String(termId || '');
      if (!key) return null;
      if (!rows.has(key)) {
        const term = byId.get(key) || null;
        rows.set(key, {
          termId: key, term, termLabel: String(term?.termLabel || term?.term || ''),
          startDate: String(term?.startDate || ''), endDate: String(term?.endDate || ''),
          book: '', bookSource: '', resultStatus: '', registrationStatus: '', records: 0, entry: null
        });
      }
      return rows.get(key);
    };
    (Array.isArray(s.academicTerms) ? s.academicTerms : []).forEach(entry => {
      if (!entry || !entry.termId) return;
      const row = rowFor(entry.termId);
      if (!row) return;
      row.entry = entry;
      row.resultStatus = String(entry.resultStatus || '');
      row.registrationStatus = String(entry.registrationStatus || '');
      if (entry.studyBook) { row.book = String(entry.studyBook); row.bookSource = 'record'; }
      if (!row.termLabel) row.termLabel = String(entry.termLabel || entry.term || '');
    });
    const records = options.records || {};
    Object.keys(records).forEach(kind => {
      (Array.isArray(records[kind]) ? records[kind] : []).forEach(record => {
        const row = rowFor(record && record.termId);
        if (row) row.records += 1;
      });
    });
    rows.forEach(row => {
      if (!row.book && row.term && row.term.studyBook) { row.book = String(row.term.studyBook); row.bookSource = 'term'; }
      if (!row.termLabel) row.termLabel = row.termId;
    });
    const time = value => {
      const at = Date.parse(`${String(value || '').slice(0, 10)}T00:00:00`);
      return Number.isFinite(at) ? at : Number.MAX_SAFE_INTEGER;
    };
    return [...rows.values()].sort((a, b) => time(a.startDate) - time(b.startDate) || String(a.termId).localeCompare(String(b.termId)));
  },
  /* الترم المُعاد: دارس رسب في كتابه فرجع إلى الكتاب نفسه في ترم تالٍ.
     الرابط يُقال فقط عندما يكون الترم السابق محسومًا بالرسوب — نتيجة معتمدة
     غير ناجحة — فلا ندّعي إعادة على ترم لم تُعتمد نتيجته بعد.
     المدخل: صفوف studiedTermsOf (termId، termLabel، book، resultStatus، entry).
     الخارج: خريطة من ترم الدارس الحالي إلى صف الترم الذي يعيده. */
  repeatTermLinks(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const latestFailed = new Map();
    const links = new Map();
    list.forEach(row => {
      const book = String(row?.book || '').trim();
      if (!row || !book) return;
      const prior = latestFailed.get(book);
      if (prior) links.set(String(row.termId || ''), prior);
      const decided = String(row.resultStatus || '') === 'approved';
      if (decided && !this.termPassed(row.entry || row)) latestFailed.set(book, row);
    });
    return links;
  },
  /* فحص دورة قبل حفظها: أربعة كتب، بلا تكرار، وكل موضع يقبل كتابه في ترمه */
  validateCycleBooks(books) {
    const list = Array.isArray(books) ? books : [];
    const errors = [];
    if (list.length !== 4) errors.push({ position: 0, book: '', reason: 'الدورة تحتاج أربعة كتب بترتيبها' });
    const seen = new Set();
    list.forEach((book, index) => {
      const position = index + 1;
      if (!book) { errors.push({ position, book: '', reason: `الموضع ${position}: لم يُختر له كتاب` }); return; }
      if (seen.has(book)) errors.push({ position, book, reason: `الموضع ${position}: ${book} مكرر داخل الدورة` });
      seen.add(book);
      const allowed = this.allowedBooksForTerm(position);
      if (!allowed.includes(book)) {
        errors.push({ position, book, reason: `الموضع ${position} (${this.termSeasonLabel(position)}): ${book} غير مسموح — المسموح ${allowed.join(' أو ')}` });
      }
    });
    return { ok: errors.length === 0, errors };
  },
  /* أثر تعديل دورة: من له نتيجة معتمدة في كتاب تغيّر موضعه */
  cycleEditImpact(cycleId, newBooks, students) {
    const before = this.cycleOrder(cycleId);
    const after = Array.isArray(newBooks) ? newBooks : [];
    const affected = [];
    (Array.isArray(students) ? students : []).forEach(student => {
      if (String(this.bookCycleOf(student)) !== String(cycleId)) return;
      if (Array.isArray(student?.pinnedCycleBooks) && student.pinnedCycleBooks.length) return;
      const approved = (Array.isArray(student?.academicTerms) ? student.academicTerms : [])
        .filter(term => term && term.resultStatus === 'approved')
        .map(term => String(term.studyBook || ''));
      const moved = approved.filter(book => book && before.indexOf(book) !== after.indexOf(book));
      if (moved.length) affected.push({ id: student.id, name: student.name || student.id, books: moved });
    });
    return { affected, count: affected.length };
  },
  /* رقم الترم من اسمه، وإلا من تاريخ بدايته (يوليو ← ديسمبر = ترم أول، يناير ← يونيو = ترم ثانٍ) */
  termNumber(period) {
    const label = String(period?.termLabel || period?.term || '');
    const map = [['الرابع', 4], ['الثالث', 3], ['الثاني', 2], ['الأول', 1]];
    const hit = map.find(([word]) => label.includes(word));
    if (hit) return hit[1];
    const start = period?.startDate ? this.safeTermDate(`${period.startDate}T00:00:00`) : null;
    if (!start || Number.isNaN(start.getTime())) return 1;
    const month = start.getMonth() + 1;
    return month >= 7 ? 1 : 2;
  },
  /* الكتاب المتوقع: الدورة + رقم الترم */
  expectedBook(cycle, termNumber) {
    const order = this.cycleOrder(cycle);
    const index = Math.min(Math.max(Number(termNumber) || 1, 1), 4) - 1;
    return order[index] || '';
  },
  /* الكتاب المتوقع لدارس بعينه: الكتاب المثبّت إن وُجد، وإلا من دورته */
  expectedBookForStudent(student, termNumber) {
    if (student?.pinnedBook) return student.pinnedBook;
    const order = this.cycleBooksForStudent(student || {});
    const index = Math.min(Math.max(Number(termNumber) || 1, 1), 4) - 1;
    return order[index] || '';
  },
  allowedBooksForTerm(termNumber) {
    const key = Math.min(Math.max(Number(termNumber) || 1, 1), 4);
    const listed = (typeof TERM_ALLOWED_BOOKS !== 'undefined' && TERM_ALLOWED_BOOKS[key]) || null;
    if (listed) return listed;
    /* لا قائمة صريحة: الزوج يُشتق من ترتيب كتب الدورة بالزوجية لا بالكامل —
       الفردي (١،٣) والزوجي (٢،٤). إرجاع كل الكتب هنا كان يفتح للمستخدم كتابًا
       لا يُدرَّس في ترمه، وهو ما ظهر في نطاق الخادم. */
    const books = SystemConfig.books();
    const pair = key % 2 === 1 ? [books[0], books[2]] : [books[1], books[3]];
    return pair.filter(Boolean);
  },
  /* تاريخ الترم كما يُكتب في الإعدادات: ٢٤:٠٠ ليست ساعة صالحة في ISO،
     وكانت تُقرأ تاريخًا فاسدًا فيطير حساب الترم. تُحوَّل إلى منتصف ليل اليوم التالي. */
  safeTermDate(value) {
    const text = String(value || '').trim();
    if (!text) return null;
    if (!/T24:00/i.test(text)) {
      const plain = new Date(text);
      return Number.isNaN(plain.getTime()) ? null : plain;
    }
    const day = new Date(text.replace(/T24:00.*$/i, 'T00:00:00'));
    if (Number.isNaN(day.getTime())) return null;
    day.setDate(day.getDate() + 1);
    return day;
  },
  /* إعادة كتاب رسب فيه أو لم يدخله: يُسمح له بكتابه القديم في غير ترمه */
  isRepeatBookCase(student) {
    if (!student) return false;
    if (student.repeatBook === true || student.repeatBookName) return true;
    if (['راسب', 'مستكمل', 'معيد', 'عائد للدراسة', 'مستكمل لمتطلبات البرنامج'].includes(String(student.status || ''))) return true;
    const carried = Array.isArray(student.carriedBooks) ? student.carriedBooks : [];
    return carried.length > 0;
  },
  /* الكتب المتاحة في النموذج: كتابا الترم، ويُضاف كتاب الإعادة إن كان الدارس في حالة إعادة */
  booksForStudentForm(student, period) {
    const termNumber = this.termNumber(period);
    const allowed = this.allowedBooksForTerm(termNumber);
    const expected = this.expectedBook(this.bookCycleOf(student || {}), termNumber);
    const current = student?.studyBook || student?.class || '';
    /* كتاب الدارس المخزَّن يظهر دائمًا كقيمة حالية، حتى لو كان خارج كتب الترم،
       فلا يتغير سجله بمجرد فتح النموذج وحفظه */
    const kept = current && !allowed.includes(current) ? current : '';
    const options = kept ? [...allowed, kept] : allowed.slice();
    return {
      termNumber, allowed, options, kept, expected,
      repeat: this.isRepeatBookCase(student), cycle: this.bookCycleOf(student || {})
    };
  },
  /* فحص كتاب مُختار ضد الترم: يُرفض غير المسموح إلا في حالة الإعادة */
  checkBookForTerm(book, termNumber, student, period) {
    const allowed = this.allowedBooksForTerm(termNumber);
    if (!book || allowed.includes(book)) return { ok: true };
    if (this.isRepeatBookCase(student)) return { ok: true, repeat: true };
    const label = String(period?.termLabel || period?.term || '').trim();
    const termName = label ? `الترم ${termNumber} (${label})` : `الترم ${termNumber}`;
    return { ok: false, message: `${termName} لا يقبل ${book}: المسموح ${allowed.join(' أو ')}. اختر كتابًا من كتب الترم، أو سجّل الدارس في حالة إعادة إن كان يعيد كتابًا سابقًا.` };
  },
  /* ---------- كتب السنة السابقة: حالة معتمدة سابقاً ---------- */
  /* السنة الأولى في الدورة = أول كتابين منها؛ ومن يدخل في السنة الثانية تُسجَّل سنته الأولى معتمدة سابقاً. */
  yearOneBooksForCycle(cycle) {
    return this.cycleOrder(cycle).slice(0, 2);
  },
  priorApprovedBooks(student) {
    const list = Array.isArray(student?.priorApprovedBooks) ? student.priorApprovedBooks : [];
    return list.filter(row => row && row.book).map(row => ({
      book: row.book,
      state: row.state || ((typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.state) || 'معتمدة سابقاً'),
      source: row.source || ((typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.source) || ''),
      recordedBy: row.recordedBy || '',
      recordedAt: row.recordedAt || '',
      details: row.details || null
    }));
  },
  isPriorApprovedBook(student, book) {
    return this.priorApprovedBooks(student).some(row => String(row.book) === String(book));
  },
  isSecondYearEntry(entryYear) { return String(entryYear || '').includes('الثانية'); },
  /* بناء كتب السنة الأولى عند إدخال دارس في السنة الثانية: مصدر ومن سجّل ومتى، بلا أي ترمات */
  priorBooksForEntry(studentLike, actor, now) {
    if (!this.isSecondYearEntry(studentLike?.entryYear)) return [];
    const cycle = this.bookCycleOf(studentLike || {});
    const recordedBy = actor?.data?.name || actor?.name || '';
    return this.yearOneBooksForCycle(cycle).map(book => ({
      book,
      state: (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.state) || 'معتمدة سابقاً',
      source: (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.source) || '',
      recordedBy,
      recordedAt: now || new Date().toISOString(),
      details: null
    }));
  },
  /* سطر الملف الأكاديمي: «الكتاب الأول والثاني — معتمد سابقاً، دون تفاصيل» */
  priorBooksLine(student) {
    const rows = this.priorApprovedBooks(student).filter(row => !row.details);
    if (!rows.length) return '';
    const names = rows.map((row, index) => (index === 0 ? row.book : String(row.book).replace(/^الكتاب\s+/, ''))).join(' و');
    const short = (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.short) || 'معتمد سابقاً';
    const note = (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.lineNote) || 'دون تفاصيل';
    return `${names} — ${short}، ${note}`;
  },
  getTrainingYear(student) { return student?.trainingYear || student?.academicYear || student?.stage || ''; },
  getTrainingTrackLabel(student) {
    const year = student?.trainingYear || student?.academicYear || student?.stage || '';
    const book = student?.studyBook || student?.class || '';
    return year && book ? `${year} - ${book}` : (book || year || '—');
  },
  isTrainingGraduate(student) {
    if (!student) return false;
    const completed = Array.isArray(student.completedBooks) ? student.completedBooks : [];
    const requiredBooks = this.getStudyBooks();
    return student.status === 'خريج' || requiredBooks.every(book => completed.includes(book));
  },
  getStudentStatuses() { return SystemConfig.statuses(); },
  getStudentStatusMeta(status) {
    const value = status || 'نشط';
    const meta = {
      'نشط': ['🟢', 'نشط', '#2e7d32'],
      'ناجح': ['✅', 'ناجح', '#1976d2'],
      'راسب': ['🔴', 'راسب', '#c62828'],
      'مؤجل': ['🟡', 'مؤجل', '#f57c00'],
      'منقطع': ['⚫', 'منقطع', '#616161'],
      'عائد': ['🔄', 'عائد', '#6a1b9a'],
      'مستكمل': ['📘', 'مستكمل', '#00838f'],
      'خريج': ['🎓', 'خريج', '#795548'],
      'مستمع': ['👂', 'مستمع', '#455a64']
    };
    return meta[value] || meta['نشط'];
  },
  studentStatusBadge(status) {
    const [icon, label, color] = this.getStudentStatusMeta(status);
    return `<span class="badge" style="background:${color}18;color:${color};border:1px solid ${color}55;font-weight:700">${icon} ${this.escapeHtml(label)}</span>`;
  },
  getClassGroups() { return SystemConfig.trainingYears(); },
  getClassLetters() { return SystemConfig.classLetters(); },
  /* المواد المسحوبة لا تُعرض في الاختيار، لكنها تبقى في القائمة ليقرأها السجل القديم */
  getSubjectsAll() { return (Array.isArray(AppData.subjects) ? AppData.subjects : []); },
  getSubjects() {
    const active = this.getSubjectsAll().filter(subject => subject.retired !== true);
    const selectedBook = State.studyBookFilter;
    if (selectedBook && selectedBook !== 'all' && this.getStudyBooks().includes(selectedBook)) {
      return active.filter(subject => subject.books?.includes(selectedBook));
    }
    return active;
  },
  getSubjectsForBook(book) { return this.getSubjects().filter(subject => !book || subject.books?.includes(book)); },
  /* مواد الترم: مادة أُسقطت من منهج الترم لا تُعرض في شاشاته. وترم بلا منهج
     مسجَّل يبقى على السلوك القديم (كل المواد النشطة). */
  getSubjectsForTerm(termId, book) {
    const active = this.getSubjectsAll().filter(subject => subject && subject.retired !== true);
    const rule = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.curriculumRule === 'function')
      ? SystemConfig.curriculumRule(termId) : null;
    if (!rule) return this.getSubjects();
    const scoped = (typeof SystemConfig.applyCurriculum === 'function')
      ? SystemConfig.applyCurriculum(active, termId, book) : active;
    return scoped.length ? scoped : this.getSubjects();
  },
  getCompetitionSubjects(book) { return this.getSubjectsForBook(book).filter(subject => subject.competition !== false); },
  /* اسم المادة للسجل: تُقرأ من كل المواد ولو كانت مسحوبة، ثم من الاسم المحفوظ على السجل نفسه */
  /* دفعة الدراسة: من يدرس معه الدارس هذا الترم — من هم في القاعة معه.
     اليوم هي دفعة التسجيل نفسها، وهذا الموضع الوحيد الذي يُقرأ منه مستقبلًا،
     فحين تُفصل دفعة الدراسة عن دفعة القيد (دارس يعيد كتابًا مع الدفعة التالية)
     يتغيّر هذا السطر وحده ولا تُلمس الشاشات. */
  studyBatch(student) {
    const s = student || {};
    return String(s.studyBatchYear || s.batchYear || s.classGroup || '');
  },
  /* دفعة القيد: تبقى في السجل الأكاديمي ولا تتغيّر بإعادة الكتاب. */
  enrolmentBatch(student) {
    const s = student || {};
    return String(s.originalBatchYear || s.batchYear || s.classGroup || '');
  },
  /* عدد الحالات بصيغته العربية: الواحد والمثنى بلا رقم، والثلاثة إلى العشرة جمع.
     يُستخدم في أي جملة تعدّ حالات، فلا يُكتب «3 حالة». */
  caseCount(n) {
    const value = Number(n) || 0;
    if (value === 0) return 'لا حالات';
    if (value === 1) return 'حالة واحدة';
    if (value === 2) return 'حالتان';
    if (value <= 10) return `${value} حالات`;
    return `${value} حالة`;
  },
  getSubjectLabel(v, storedLabel = '') {
    if (!v) return storedLabel ? String(storedLabel) : '—';
    const s = this.getSubjectsAll().find(x => x.value === v || x.id === v);
    if (s) return `${s.icon || ''} ${s.label}`.trim();
    return storedLabel ? String(storedLabel) : String(v);
  },
  /* كم سجلاً يستخدم هذه المادة؟ العدد نفسه يُعرض في تأكيد الحذف */
  subjectUsageCount(value, termId = '') {
    const key = String(value || '');
    if (!key) return 0;
    const inTerm = row => !termId || String(row?.termId || '') === String(termId);
    const exams = (typeof AppData !== 'undefined' && Array.isArray(AppData.exams)) ? AppData.exams : [];
    const evals = (typeof AppData !== 'undefined' && Array.isArray(AppData.evaluations)) ? AppData.evaluations : [];
    const schedules = (typeof AppData !== 'undefined' && Array.isArray(AppData.examSchedules)) ? AppData.examSchedules : [];
    const rowsUsing = list => (Array.isArray(list) ? list.filter(row => String(row?.subject || '') === key).length : 0);
    return exams.filter(e => String(e.subject || '') === key && inTerm(e)).length
      + evals.filter(e => String(e.subject || '') === key && inTerm(e)).length
      + schedules.filter(v => inTerm(v)).reduce((sum, v) => sum + rowsUsing(v.rows) + rowsUsing(v.resits), 0);
  },
  /* مواد الترم نفسه: قائمة الترم إن كانت لقطته موجودة، وإلا القائمة الحالية */
  subjectsForTerm(termId) {
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.subjectsForTerm === 'function') {
      return SystemConfig.subjectsForTerm(termId);
    }
    return this.getSubjectsAll();
  },
  /* هل المادة مستخدمة في سجل قائم؟ */
  subjectInUse(value) {
    const key = String(value || '');
    if (!key) return false;
    const exams = (typeof AppData !== 'undefined' && Array.isArray(AppData.exams)) ? AppData.exams : [];
    const evals = (typeof AppData !== 'undefined' && Array.isArray(AppData.evaluations)) ? AppData.evaluations : [];
    const schedules = (typeof AppData !== 'undefined' && Array.isArray(AppData.examSchedules)) ? AppData.examSchedules : [];
    const inRows = list => (Array.isArray(list) ? list : []).some(row => String(row?.subject || '') === key);
    return exams.some(e => String(e.subject || '') === key)
      || evals.some(e => String(e.subject || '') === key)
      || schedules.some(v => inRows(v.rows) || inRows(v.resits));
  },
  /* خيارات قائمة من الإعدادات، ويُضاف إليها قيمة السجل الحالي حتى لو سُحبت من القائمة */
  lookupValues(key, current) {
    const list = SystemConfig.lookupActive(key);
    const value = String(current || '');
    if (!value || list.includes(value)) return list.slice();
    return [...list, value];
  },
  getGenders() { return SystemConfig.lookupActive('genders'); },
  getRegistrationSystems() { return SystemConfig.lookupActive('registrationSystems'); },
  getRetryTerms() { return SystemConfig.lookupActive('retryTerms'); },
  getStatusReasons(current) { return this.lookupValues('statusReasons', current); },
  getGraduationNames(current) { return this.lookupValues('graduationNames', current); },
  getGraduationStatuses(current) { return this.lookupValues('graduationStatuses', current); },
  getDeaconLadder(current) { return this.lookupValues('deaconLadder', current); },
  getBatchYears(from) {
    const fromLookup = SystemConfig.lookupActive('batchYears');
    if (fromLookup.length) return fromLookup.slice();
    const start = Number(from) || Number(SystemConfig.structure().batchStartYear) || 2017;
    const current = new Date().getFullYear() + 1;
    return Array.from({ length: Math.max(1, current - start + 1) }, (_, i) => String(start + i)).reverse();
  },
  getDeaconRanks(g) { return this.lookupValues('deaconRanks', g === 'أنثى' ? 'غير مطلوب' : ''); },
  getNoteCategories() { return [
    { value: 'general', label: '📝 ملاحظة عامة' }, { value: 'behavior', label: '🎭 سلوك' },
    { value: 'academic', label: '📚 أكاديمي' }, { value: 'family', label: '👨‍👩‍👧 أسري' },
    { value: 'health', label: '🏥 صحي' }, { value: 'spiritual', label: '🙏 روحي' },
    { value: 'urgent', label: '🚨 عاجل' }
  ]; },
  getCategoryLabel(v) { const f = this.getNoteCategories().find(c => c.value === v); return f ? f.label : '📝 عام'; },
  getServantAdminRolesList() { return [
    // ─── الأدوار القيادية ───
    { value: 'priest', label: '⛪ الأب الكاهن', description: 'السلطة النهائية في القرارات الأكاديمية والإدارية والروحية', color: '#6B0F1A', group: 'leadership' },
    { value: 'service_manager', label: '👨‍💼 أمين خدمة إعداد خدام', description: 'إدارة الخدمة كاملة وفق التكليف المعتمد', color: '#2e7d32', group: 'leadership' },
    { value: 'assistant_service_manager', label: '🤝 أمين مساعد خدمة إعداد خدام', description: 'تكليف مستقل بصلاحيات محددة عن أمين خدمة إعداد خدام', color: '#9e9e9e', group: 'leadership' },
    { value: 'service_supervisor', label: '🧭 مسؤول خدمة', description: 'مسؤول تشغيلي عن خدمة محددة وتوزيع مهامها', color: '#00838f', group: 'leadership' },
    // ─── الأدوار التشغيلية ───
    { value: 'class_supervisor', label: '👨‍🏫 مسؤول أسرة/دفعة', description: 'يسجل غياب دفعته + يرى الدرجات + يسجل النوتة الروحية', color: '#1976d2', group: 'operational' },
    { value: 'attendance_supervisor', label: '📋 مسؤول الحضور والافتقاد', description: 'متابعة الحضور والغياب والتأخير والافتقاد', color: '#00695c', group: 'operational' },
    { value: 'spiritual_supervisor', label: '📔 مسؤول النوتة الروحية', description: 'متابعة النوتة الروحية ومراجعتها واعتمادها', color: '#4a148c', group: 'operational' },
    { value: 'curriculum_supervisor', label: '🏆 مسؤول المسابقات والمنهج', description: 'متابعة المسابقات وأعمال السنة والمنهج', color: '#e65100', group: 'operational' },
    { value: 'main_control', label: '🎛️ مسؤول الكنترول والامتحانات', description: 'إدارة الامتحانات والدرجات والنتائج', color: '#c62828', group: 'operational' },
    // ─── أدوار مساندة ───
    { value: 'subject_teacher', label: '📚 مسؤول مادة', description: 'يرى ويعدل درجات مادته فقط', color: '#7b1fa2', group: 'support' },
    { value: 'admin_control', label: '⚙️ خادم إداري كنترول', description: 'يختار الدفعات المسؤولة + يضيف دارسين', color: '#455a64', group: 'support' },
    { value: 'monitor', label: '👁️ مراقب', description: 'عرض فقط ضمن نطاق البيانات المحدد', color: '#546e7a', group: 'support' },
    { value: 'student', label: '🎓 طالب', description: 'ملفه وبياناته الأكاديمية فقط', color: '#00897b', group: 'support' }
  ]; },
  getServantAdminRolesListByGroup(group) { return this.getServantAdminRolesList().filter(role => role.group === group); },
  getServiceDuties() { return typeof SERVICE_DUTIES !== 'undefined' ? SERVICE_DUTIES : []; },
  getServiceDuty(value) { return this.getServiceDuties().find(duty => duty.value === value) || null; },
  /* نافذة التكليف من تاريخيه. التاريخ المجرد (YYYY-MM-DD) يبدأ من أول اليوم وينتهي بآخر اليوم،
     والتاريخ الفارغ يعني تكليفاً مستمراً بلا نهاية. */
  roleAssignmentBounds(assignment) {
    const toMs = (value, endOfDay) => {
      if (value === null || value === undefined || value === '') return null;
      if (typeof value === 'number') return Number.isFinite(value) ? value : null;
      if (typeof value?.toMillis === 'function') return value.toMillis();
      if (typeof value?.seconds === 'number') return value.seconds * 1000;
      const text = String(value).trim();
      if (!text) return null;
      const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T${endOfDay ? '23:59:59' : '00:00:00'}` : text);
      return Number.isFinite(ms) ? ms : null;
    };
    return {
      start: toMs(assignment?.startDate ?? assignment?.startDateTs ?? assignment?.validFrom, false),
      end: toMs(assignment?.endDate ?? assignment?.endDateTs ?? assignment?.validUntil, true)
    };
  },
  /* التكليف حيّ بتاريخه لا بوجوده في المصفوفة: بعد تاريخ النهاية (أو بعد الإنهاء اليدوي)
     يعود صاحبه إلى دوره الأصلي حتى لو بقي الدور مكتوباً في السجل. */
  isRoleAssignmentLive(assignment, now = Date.now()) {
    if (!assignment || assignment.active === false) return false;
    const status = String(assignment.status || '').toLowerCase();
    if (['revoked', 'ended', 'expired', 'inactive', 'cancelled'].includes(status)) return false;
    const { start, end } = this.roleAssignmentBounds(assignment);
    if (start !== null && now < start) return false;
    if (end !== null && now > end) return false;
    return true;
  },
  /* الأدوار المكتوبة في السجل قبل أي تكليف (سجل قديم أو دور أساسي) لا يُلغيها التاريخ؛
     الدور الذي جاء بتكليف يُحسب من التكليف وحده. */
  getDeclaredAdminRoles(s) {
    if (!s) return [];
    const list = [];
    if (Array.isArray(s.adminRole)) list.push(...s.adminRole);
    else if (s.adminRole) list.push(s.adminRole);
    if (typeof COLLECTIONS !== 'undefined' && s.collectionName === COLLECTIONS.PRIESTS && !list.includes('priest')) {
      list.unshift('priest');
    }
    if (s.role && ['priest', 'service_manager', 'assistant_service_manager', 'admin', 'dev', 'developer'].includes(s.role) && !list.includes(s.role)) {
      list.push(s.role);
    }
    if (s.assignmentType === 'assistant_secretary' && !list.includes('assistant_service_manager')) {
      list.push('assistant_service_manager');
    } else if (s.assignmentType === 'service_secretary' && !list.includes('service_manager')) {
      list.push('service_manager');
    }
    return [...new Set(list.filter(Boolean))];
  },
  getServantAdminRoles(s) {
    if (!s) return [];
    const declared = this.getDeclaredAdminRoles(s);
    const assignments = this.getRoleAssignments(s);
    if (!assignments.length) return declared;
    /* كل دور له تكليف مسجّل يُحسب من التكليف: الحي فقط، حتى لو بقي مكتوباً في role أو adminRole */
    const assignedRoles = new Set(assignments.map(a => String(a.role || '').toLowerCase()).filter(Boolean));
    const liveRoles = assignments.filter(a => this.isRoleAssignmentLive(a))
      .map(a => String(a.role || '').toLowerCase()).filter(Boolean);
    const kept = declared.filter(role => !assignedRoles.has(String(role).toLowerCase()));
    return [...new Set([...kept, ...liveRoles])];
  },
  getServantSubjects(s) { if (!s || !s.subjectSpecialty) return []; return Array.isArray(s.subjectSpecialty) ? s.subjectSpecialty : [s.subjectSpecialty]; },
  /* اسم الدور كما هو في سجل الحساب نفسه (users + سجل القيادة)، لا كما يفترضه اسم الشاشة.
     الأولوية: الأدوار الحيّة من التكليفات (بتواريخها) ثم الأدوار المكتوبة بلا تكليف.
     عنوان اللوحة وشارة الهيدر وجدول الأدوار تقرأ كلها من هنا. */
  getRoleDisplay(s) {
    if (!s) return null;
    const roles = this.getServantAdminRoles(s).map(role => String(role).toLowerCase());
    if (roles.includes('dev') || roles.includes('developer')) {
      return { key: 'developer', label: 'مطور النظام', icon: '🛠️' };
    }
    if (roles.includes('priest')) {
      return { key: 'priest', label: 'الأب الكاهن', icon: '⛪' };
    }
    if (roles.includes('assistant_service_manager')) {
      return { key: 'assistant_service_manager', label: 'أمين مساعد خدمة إعداد خدام', icon: '🤝' };
    }
    if (roles.includes('service_manager')) {
      return { key: 'service_manager', label: 'أمين خدمة إعداد خدام', icon: '👨‍💼' };
    }
    if (roles.includes('admin')) {
      return { key: 'admin', label: 'إدارة النظام', icon: '⚙️' };
    }
    /* تكليف مسجّل انتهى أو لا دور قيادياً حياً: صاحب السجل خادم، لا «إدارة نظام» */
    if (this.getRoleAssignments(s).length) {
      return { key: 'servant', label: 'خادم إعداد خدام', icon: '👨‍🏫' };
    }
    return null;
  },
  getRoleLabel(s) {
    const display = this.getRoleDisplay(s);
    return display ? display.label : '—';
  },
  /* نوع حساب واحد لكل سجل في دليل الخدام، من نفس الحقول التي تُبنى منها شارات الأدوار
     (collectionName و role و adminRole و assignmentType)، بترتيب الأرفع أولاً. */
  getStaffAccountType(s) {
    if (!s) return 'servant';
    const display = this.getRoleDisplay(s);
    return display ? display.key : 'servant';
  },
  /* النوع الفعلي للحساب: من حمل تكليفاً قيادياً انتهى يعود خادماً في الشاشات والقرارات،
     ولو بقيت حقول الدور في سجله للتاريخ. */
  getEffectiveStaffType(userOrData) {
    const u = userOrData || (typeof State !== 'undefined' ? State.currentUser : null);
    if (!u) return '';
    const type = String(u.type || '').toLowerCase();
    if (type !== 'admin') return type;
    const data = u.data || u;
    const roles = this.getServantAdminRoles(data).map(role => String(role).toLowerCase());
    const leadership = ['priest', 'service_manager', 'assistant_service_manager', 'dev', 'developer', 'admin'];
    return roles.some(role => leadership.includes(role)) ? 'admin' : 'servant';
  },
  getStaffAccountTypeOptions() {
    return [
      { value: 'priest', label: 'الآباء الكهنة' },
      { value: 'service_manager', label: 'أمين خدمة إعداد خدام' },
      { value: 'assistant_service_manager', label: 'أمين مساعد خدمة إعداد خدام' },
      { value: 'servant', label: 'خادم إعداد خدام' }
    ];
  },
  /* هل لهذا الدور صفحة «الحساب والإعدادات» الموحدة؟ */
  hasAccountPage(user) {
    const u = user || (typeof State !== 'undefined' ? State.currentUser : null);
    if (!u) return false;
    if (u.type === 'student' || u.type === 'servant') return true;
    if (u.type !== 'admin') return false;
    if (this.isDeveloper(u)) return false;
    const d = u.data || {};
    const display = this.getRoleDisplay(d);
    return this.isFatherPriest(d) || this.isServiceManager(d)
      || (display && ['service_manager', 'assistant_service_manager'].includes(display.key));
  },
  /* سجل الموظف الخاص بالمستخدم الحالي: من دليل الخدام إن وُجد، وإلا من ملف الجلسة.
     يُستخدم في صفحة «بياناتي» لكل دور إداري. */
  getMyStaffRecord() {
    const u = typeof State !== 'undefined' ? State.currentUser : null;
    const base = u?.data || {};
    const dir = (typeof AppData !== 'undefined' && typeof AppData.getStaffDirectory === 'function')
      ? AppData.getStaffDirectory() : [];
    const found = dir.find(r => r && (
      (u?.uid && r.uid === u.uid)
      || (base.id && (r.id === base.id || r.profileId === base.id))
      || (base.code && r.code === base.code)
      || (base.email && r.email && String(r.email).toLowerCase() === String(base.email).toLowerCase())
    ));
    return { ...base, ...(found || {}) };
  },
  getServantClassGroups(s) {
    if (!s) return [];
    if (s.accessScope?.mode === 'all') return Helpers.getTrainingYears();
    if (!s.classGroup) return [];
    if (Array.isArray(s.classGroup)) return s.classGroup;
    if (s.classGroup === 'الكل') return Helpers.getTrainingYears();
    return [s.classGroup];
  },
  getServantAdminRoleLabel(v) { const f = this.getServantAdminRolesList().find(r => r.value === v); return f ? f.label : '—'; },
  hasAdminRole(s, role) { return this.getServantAdminRoles(s).includes(role); },
  isMainControl(s) { return this.hasAdminRole(s, 'main_control'); },
  isAdminControl(s) { return this.hasAdminRole(s, 'admin_control'); },
  isTechnicalAdmin(s) {
    if (this.isDeveloper(s)) return true;
    const role = String(s?.role || s?.data?.role || '').toLowerCase();
    return ['dev', 'developer', 'admin', 'platform_admin', 'platformadmin', 'super_admin'].includes(role);
  },
  isServiceManager(s) {
    if (this.isDeveloper(s)) return false;
    if (this.hasAdminRole(s, 'service_manager')) return true;
    /* الدور المكتوب وحده لا يكفي حين يوجد تكليف مسجّل: التكليف هو ما يمنح وما ينتهي */
    if (this.getRoleAssignments(s).length) return false;
    const role = String(s?.role || '').toLowerCase();
    return role === 'service_manager' && s?.assignmentType !== 'assistant_secretary';
  },
  isFatherPriest(s) {
    if (!s) {
      const currentUser = typeof State !== 'undefined' ? State.currentUser : null;
      if (!currentUser) return false;
      if (this.isDeveloper(currentUser)) return false;
      const roles = [
        ...this.getServantAdminRoles(currentUser.data),
        ...(currentUser.role ? [currentUser.role] : []),
        ...(currentUser.data?.role ? [currentUser.data.role] : [])
      ].map(r => String(r).toLowerCase());
      return roles.includes('priest');
    }
    if (this.isDeveloper(s)) return false;
    const roles = [
      ...this.getServantAdminRoles(s),
      ...(Array.isArray(s.role) ? s.role : (s.role ? [s.role] : [])),
      ...(s.data?.role ? [s.data.role] : [])
    ].map(r => String(r).toLowerCase());
    return roles.includes('priest');
  },
  isClassSupervisor(s) { return this.hasAdminRole(s, 'class_supervisor'); },
  isSubjectTeacherRole(s) { return this.hasAdminRole(s, 'subject_teacher'); },
  isSubjectTeacher(s) { return this.getServantSubjects(s).length > 0; },
  isServiceSupervisor(s) { return this.hasAdminRole(s, 'service_supervisor'); },
  isAttendanceSupervisor(s) { return this.hasAdminRole(s, 'attendance_supervisor'); },
  isSpiritualSupervisor(s) { return this.hasAdminRole(s, 'spiritual_supervisor'); },
  isCurriculumSupervisor(s) { return this.hasAdminRole(s, 'curriculum_supervisor'); },
  isAssistant(s) {
    if (this.isDeveloper(s)) return false;
    if (this.hasAdminRole(s, 'assistant_service_manager')) return true;
    if (this.getRoleAssignments(s).length) return false;
    return String(s?.role || '').toLowerCase() === 'assistant_service_manager'
      || s?.assignmentType === 'assistant_secretary';
  },
  isSuperAdmin(s) { return this.isServiceManager(s) || this.isFatherPriest(s); },
  /* معرّف مشروع Firebase الفعّال. أوامر السكربتات التي تُعرض على المطوّر
     تُبنى منه، فلا يشير أمر حذف أو إعادة ضبط إلى مشروع غير الذي يعمل عليه
     النظام. مشروع واحد فقط مدمج، وهذا ما يقرأه غيره. */
  firebaseProjectId() {
    const live = (typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId)
      || (typeof window !== 'undefined' && window.firebaseConfig?.projectId)
      || '';
    return String(live || '').trim();
  },
  isDeveloper(userOrData) {
    const u = userOrData || (typeof State !== 'undefined' ? State.currentUser : null);
    if (!u) return false;
    const role = String(u.role || u.data?.role || '').toLowerCase();
    if (['dev', 'developer'].includes(role)) return true;
    const roles = Array.isArray(u.roles) ? u.roles : (Array.isArray(u.data?.roles) ? u.data.roles : []);
    if (roles.some(r => ['dev', 'developer'].includes(String(r).toLowerCase()))) return true;
    const col = String(u.collectionName || u.data?.collectionName || '').toLowerCase();
    return col === 'dev';
  },
  hasMatrixPermission(s, resource, action) { return s?.permissions?.[resource]?.[action] === true; },
  /* الأرشفة والاستعادة: الأب الكاهن والمطوّر وحدهما — مطابقةً لقواعد students/graduates/servants.
     غيرهما لا يُعرض له الإجراء ولا تسمح به القواعد. */
  canArchiveOrRestore(s, target) {
    const isPriest = this.isFatherPriest(s);
    const isDeveloper = this.isDeveloper(s);
    if (!isPriest && !isDeveloper) return false;
    if (!target) return true;
    const targetData = target.data || target || {};
    const targetRole = String(targetData.role || '').toLowerCase();
    const primaryUid = String(typeof PRIMARY_DEVELOPER_UID !== 'undefined' ? PRIMARY_DEVELOPER_UID : '');
    const targetUid = String(targetData.uid || targetData.id || '');
    if (targetRole === 'priest' || targetRole === 'dev' || targetRole === 'developer'
      || targetData.isPrimaryDeveloper || (primaryUid && targetUid === primaryUid)
      || (isPriest && targetUid && targetUid === String(s?.uid || s?.data?.uid || s?.id || ''))) {
      return false;
    }
    if (isDeveloper) {
      if (['service_manager', 'assistant_service_manager'].includes(targetRole)) return false;
      return ['servant', 'student', 'graduate'].includes(targetRole)
        || String(targetData.accountType || '').toLowerCase() === 'servant';
    }
    return true;
  },
  canEditAttendance(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isSuperAdmin(s) || this.isMainControl(s) || this.isAdminControl(s) || this.isClassSupervisor(s)
      || this.isAttendanceSupervisor(s) || this.hasMatrixPermission(s, 'attendance', 'edit') || this.hasMatrixPermission(s, 'attendance', 'create');
  },
  canEditAttendanceForStudent(servant, student) {
    if (!this.canEditAttendance(servant)) return false;
    if (this.isSuperAdmin(servant) || this.isAttendanceSupervisor(servant) || servant?.accessScope?.mode === 'all') return true;
    const classes = this.getAccessScope(servant).classes || this.getServantClassGroups(servant);
    const studentClass = String(student?.classGroup || student?.batchYear || '');
    return !classes.length || classes.includes('الكل') || classes.map(String).includes(studentClass);
  },
  canEditGrades(s, sub = null) {
    if (this.isTechnicalAdmin(s)) return false;
    if (this.isSuperAdmin(s) || this.isMainControl(s) || this.isAdminControl(s) || this.isCurriculumSupervisor(s)) return true;
    if (this.hasMatrixPermission(s, 'grades', 'edit') || this.hasMatrixPermission(s, 'grades', 'create')) {
      const subjects = this.getServantSubjects(s);
      return !sub || !subjects.length || subjects.includes(sub);
    }
    if (sub && (this.isSubjectTeacherRole(s) || this.isClassSupervisor(s))) return this.getServantSubjects(s).includes(sub);
    return false;
  },
  canViewAllGrades(s) {
    return this.isSuperAdmin(s) || this.isMainControl(s) || this.isAdminControl(s) || this.isClassSupervisor(s)
      || this.isCurriculumSupervisor(s) || this.hasMatrixPermission(s, 'grades', 'view');
  },
  canCreateStudents(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isSuperAdmin(s) || this.isMainControl(s) || this.isAdminControl(s)
      || this.hasMatrixPermission(s, 'students', 'create');
  },
  canEditStudents(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isSuperAdmin(s) || this.isMainControl(s) || this.isAdminControl(s)
      || this.hasMatrixPermission(s, 'students', 'create') || this.hasMatrixPermission(s, 'students', 'edit');
  },
  canDeleteStudents(s) { return this.isFatherPriest(s); },
  canDeleteServants(s) { return this.isFatherPriest(s); },
  canViewAllData(s) {
    return this.isSuperAdmin(s) || this.isMainControl(s) || this.isAdminControl(s)
      || s?.accessScope?.mode === 'all' || this.hasMatrixPermission(s, 'students', 'view');
  },
  canAddVisitationNotes(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isSuperAdmin(s) || this.isClassSupervisor(s) || this.isAdminControl(s) || this.isSpiritualSupervisor(s)
      || this.hasMatrixPermission(s, 'spiritualNotes', 'create') || this.hasMatrixPermission(s, 'spiritualNotes', 'edit');
  },
  /* تفويض الاعتماد النهائي الساري للمستخدم نفسه (مستند finalApprovalDelegations/{uid}).
     المستند يضع classGroups و subjects في حقله الأعلى، وهو ما تقرأه القاعدة. */
  getFinalApprovalDelegation(s) {
    const delegation = (typeof AppData !== 'undefined' && AppData.finalApprovalDelegation) || null;
    if (!delegation || Array.isArray(delegation)) return null;
    const uid = String(s?.uid || s?.id || '');
    const owner = String(delegation.uid || '');
    if (owner && uid && owner !== uid) return null;
    return {
      ...delegation,
      scope: delegation.scope || {
        classGroups: Array.isArray(delegation.classGroups) ? delegation.classGroups : [],
        subjects: Array.isArray(delegation.subjects) ? delegation.subjects : []
      }
    };
  },
  /* نطاق السجل الذي تُفحصه القاعدة: فصل الدارس/الخادم والمادة */
  finalApprovalContext(record) {
    if (!record) return {};
    const rawClass = record.classGroup || record.batchYear || record.class || '';
    const classGroup = Array.isArray(rawClass) ? rawClass[0] : rawClass;
    const subject = record.subject || record.studySubject || '';
    return { classGroup: classGroup || undefined, batchYear: classGroup || undefined, subject: subject || undefined };
  },
  /* مطابق لقاعدة اعتماد النوتة (visitation_notes / spiritualMonthlyNotes):
     مشغّل عام (كاهن أو مطور أو أدمن) أو تفويض اعتماد نهائي سارٍ يغطي نطاق السجل.
     صلاحية مصفوفة spiritualNotes.approve وحدها لا تعتمد شيئاً في القاعدة. */
  canApproveSpiritualNotes(s, context = {}) {
    if (!s) return false;
    /* الاعتماد النهائي للأب الكاهن أو مفوّض نهائي نشط: المطوّر وأدمن المنصة
       صلاحيتهم تشغيلية، ولا يعتمدان نوتة ولا نتيجة. */
    if (this.isTechnicalAdmin(s)) return false;
    if (this.isFatherPriest(s)) return true;
    const delegation = this.getFinalApprovalDelegation(s);
    if (!delegation) return false;
    if (typeof AuthorizationEngine === 'undefined' || typeof AuthorizationEngine.hasFinalApproval !== 'function') return false;
    if (!AuthorizationEngine.hasFinalApproval([delegation], context)) return false;
    const classes = Array.isArray(delegation.classGroups) ? delegation.classGroups.map(String) : [];
    const subjects = Array.isArray(delegation.subjects) ? delegation.subjects.map(String) : [];
    if (classes.length && !classes.includes(String(context.classGroup ?? context.batchYear ?? ''))) return false;
    if (subjects.length && !subjects.includes(String(context.subject ?? ''))) return false;
    return true;
  },
  /* قراءة طابور طلبات الاعتماد: قاعدة approvalRequests تسمح للمشغّلين العامّين وأمين الخدمة */
  canReadApprovalRequests(s) {
    if (!s) return false;
    return this.isFatherPriest(s) || this.isDeveloper(s) || this.isServiceManager(s)
      || String(s.role || '').toLowerCase() === 'admin';
  },
  /* رفع طلب اعتماد متاح لكل موظف غير دارس: الطلب يُكتب في approvalRequests ويصل للأب الكاهن */
  canRequestSpiritualApproval(s) {
    if (!s) return false;
    if (this.isTechnicalAdmin(s)) return false;
    const role = String(s.role || s.data?.role || '').toLowerCase();
    return !['student', 'graduate'].includes(role) && this.isTechnicalAdmin(s) === false;
  },
  /* إجراء النوتة المتاح في الشاشة: اعتماد إن كانت القاعدة تسمح به، وإلا إرسال للاعتماد،
     وإلا لا شيء. لا يُعرض زر اعتماد حيث سيُرفض الطلب. */
  noteApprovalAction(s, context = {}) {
    if (!s) return 'none';
    if (this.canApproveSpiritualNotes(s, context)) return 'approve';
    return this.canRequestSpiritualApproval(s) ? 'request' : 'none';
  },
  canPrintReports(s) {
    return this.isSuperAdmin(s) || this.isClassSupervisor(s) || this.isMainControl(s) || this.isAdminControl(s)
      || this.isCurriculumSupervisor(s) || this.hasMatrixPermission(s, 'reports', 'view') || this.hasMatrixPermission(s, 'reports', 'export');
  },
  canManageSystem(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isSuperAdmin(s) || this.hasMatrixPermission(s, 'system', 'manageSettings');
  },
  canManageServants(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isSuperAdmin(s) || this.isServiceSupervisor(s)
      || this.hasMatrixPermission(s, 'servants', 'manageUsers') || this.hasMatrixPermission(s, 'servants', 'create');
  },
  canRecordServantAttendance(s) {
    return this.isSuperAdmin(s) || this.isServiceSupervisor(s) || this.isMainControl(s) || this.isAttendanceSupervisor(s)
      || this.hasMatrixPermission(s, 'attendance', 'edit');
  },
  /* قراءات محصورة بقواعد Firestore: لا يطلبها التطبيق إلا ممن يُسمح له بها فعلاً.
     تفويضات النسخ/الاعتماد النهائي: الأب الكاهن والمطور (أمين الخدمة يقرأها في القواعد
     لكن لا شاشة لديه تعرضها). سجل العمليات الحساسة وطلبات الصلاحيات: الأب الكاهن
     والمطور وأمين خدمة إعداد خدام. الأمين المساعد لا يقرأ الثلاثة في القواعد. */
  canReadBackupDelegations(s) {
    if (!s) return false;
    return this.isFatherPriest(s) || this.isDeveloper(s);
  },
  canReadSensitiveAuditLogs(s) {
    if (!s) return false;
    return this.isFatherPriest(s) || this.isDeveloper(s) || this.isServiceManager(s);
  },
  canReadAuthorizationRequests(s) {
    if (!s) return false;
    return this.isFatherPriest(s) || this.isDeveloper(s) || this.isServiceManager(s)
      || String(s.role || '').toLowerCase() === 'admin';
  },
  // توزيع أدوار الخدمة: الأب الكاهن وأمين خدمة إعداد خدام (وأمين مساعد خدمة إعداد خدام إن فُوّض بإدارة الصلاحيات)
  canManageRoleAssignments(s) {
    if (this.isTechnicalAdmin(s)) return false;
    return this.isFatherPriest(s) || this.isServiceManager(s) || this.isServiceSupervisor(s)
      || this.hasMatrixPermission(s, 'servants', 'managePermissions');
  },
  getRoleAssignments(servant) { const list = servant?.roleAssignments; return Array.isArray(list) ? list.slice() : []; },
  getActiveRoleAssignments(servant) { return this.getRoleAssignments(servant).filter(a => a.active !== false); },
  getRoleAssignmentHistory(servant) { return this.getRoleAssignments(servant).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); },
  getPermissionMatrix(s) { return s?.permissions && typeof s.permissions === 'object' ? s.permissions : {}; },
  canAccess(s, resource, action) {
    if (action === 'archive') return this.isFatherPriest(s);
    if (this.isSuperAdmin(s)) return true;
    return this.getPermissionMatrix(s)?.[resource]?.[action] === true;
  },
  // ─── نطاق قراءة البيانات: خادم إعداد خدام الافتراضي يعرض البيانات، والمقيد بفصل يرى فصله فقط ───
  filterStudentsByScope(actor, students) {
    if (!Array.isArray(students)) return [];
    if (!actor) return students;
    if (this.isSuperAdmin(actor) || actor?.accessScope?.mode === 'all' || this.isMainControl(actor) || this.isAdminControl(actor)) return students;
    const classes = this.getServantClassGroups(actor).map(String);
    if (!classes.length || classes.includes('الكل')) return students;
    return students.filter(s => classes.includes(String(s?.classGroup || s?.batchYear || '')));
  },
  // ─── حظر تعديل النوتة الروحية بعد الاعتماد ───
  isSpiritualNoteLocked(note) { return !!note && note.reviewStatus === 'approved'; },
  getAccessScope(s) { return s?.accessScope && typeof s.accessScope === 'object' ? s.accessScope : { classes: this.getServantClassGroups(s), subjects: this.getServantSubjects(s) }; },
  
  /* مصدر واحد لبداية الترم: تقويم الترم المضبوط أولًا، وإلا إعداد البداية القديم.
     كل من يسمّي أسبوعًا بتاريخ (القائمة، الرأس، سجل الحضور، أي شاشة) يمر من هنا. */
  termStartDate() {
    try {
      if (typeof TermPerformance !== 'undefined' && typeof TermPerformance.period === 'function') {
        const period = TermPerformance.period();
        if (period && period.startDate) return period.startDate;
      }
    } catch (_) {}
    return (AppData.settings && AppData.settings.termStart) || '';
  },
  getWeekWithDate(w) {
    const startIso = this.termStartDate();
    if (!startIso) return { week: w, date: '—', dateShort: '—' };
    const start = new Date(startIso);
    const d = new Date(start); d.setDate(start.getDate() + (w - 1) * 7);
    return {
      week: w,
      /* أرقام لاتينية في تاريخ الأسبوع: ٥ العربية في خط التطبيق تُرسم حلقة صغيرة تختفي
         فتقرأ «١٥» كأنها «١٠» في حجم الجدول. الرقم نفسه لا يتغير، ويتغير شكله فقط. */
      date: d.toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }),
      dateShort: d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })
    };
  },
  getWeekDate(w) { return this.getWeekWithDate(w).date; },
  getWeekDateShort(w) { return this.getWeekWithDate(w).dateShort; },
  getStudentAdder(s) { if (!s) return '—'; return s.addedByName || 'غير محدد'; },
  
  escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },
  sanitizeText(value, maxLength = 500) {
    if (value === null || value === undefined) return '';
    const cleaned = String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    return maxLength > 0 ? cleaned.slice(0, maxLength) : cleaned;
  },
  safeSpreadsheetCell(value) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  },
  /* خطأ الكتابة لا يُفسَّر دائمًا كرفض صلاحية: الطلب الذي لم يصل إلى الخادم
     (شبكة ضعيفة أو مانع إعلانات/إضافة متصفح تحجب firestore.googleapis.com) شيء،
     ورفض قواعد الصلاحيات شيء آخر. الرسالة تقول أي الاثنين حدث. */
  firestoreWriteError(error, context = {}) {
    const code = String(error?.code || '');
    const message = String(error?.message || '');
    const target = context.collection ? ` (${context.collection})` : '';
    const role = context.role || 'غير محدد';
    const blocked = /ERR_BLOCKED_BY_CLIENT|Failed to fetch|NetworkError|net::|blocked by client|Load failed/i.test(message);
    if (blocked || ['unavailable', 'deadline-exceeded', 'cancelled', 'network-request-failed', 'unknown'].includes(code)) {
      return `لم يصل الطلب إلى الخادم${target}: تعذر الاتصال بقاعدة البيانات، أو مانع إعلانات/إضافة متصفح تحجب firestore.googleapis.com. لم يُرفض دورك ولم تُحفظ البيانات. تحقق من الاتصال أو أوقف مانع الإعلانات ثم أعد المحاولة.`;
    }
    if (code === 'resource-exhausted') {
      return `حصة قاعدة البيانات مستنفدة مؤقتًا${target}: لم يُحفظ الطلب. أعد المحاولة بعد قليل.`;
    }
    if (code === 'permission-denied') {
      return `رفضت قواعد الصلاحيات الطلب${target}: الحساب بدور «${role}» لا يملك صلاحية الكتابة هنا.`;
    }
    if (code === 'not-found') return `السجل المطلوب غير موجود${target}.`;
    if (code === 'already-exists') return `هذا السجل مسجل بالفعل${target}.`;
    if (code === 'ENROLLMENT_EXISTS') return message || `تسجيل الدارس في هذا الترم مسجّل بالفعل${target}.`;
    if (code === 'ENROLLMENT_BOOK_MISSING') return message || `لا يوجد كتاب لتسجيل الدارس${target}.`;
    if (code === 'invalid-argument') return `بيانات الطلب غير صالحة${target}: ${message || 'تحقق من الحقول'}.`;
    return context.fallback || 'تعذر إتمام العملية، حاول مرة أخرى.';
  },
  safeErrorMessage(error, fallback = 'حدث خطأ غير متوقع، حاول مرة أخرى.') {
    const code = String(error?.code || '');
    const map = {
      'permission-denied': 'ليس لديك صلاحية تنفيذ هذه العملية.',
      'unavailable': 'الخدمة غير متاحة مؤقتاً. تحقق من اتصال الإنترنت.',
      'already-exists': 'هذا السجل أو الكود مسجل بالفعل.',
      'ENROLLMENT_EXISTS': 'تسجيل الدارس في هذا الترم مسجّل بالفعل.',
      'ENROLLMENT_BOOK_MISSING': 'لا يوجد كتاب لتسجيل الدارس.',
      'auth/email-already-in-use': 'البريد الإلكتروني مستخدم بالفعل.',
      'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.',
      'auth/weak-password': 'كلمة المرور أضعف من الحد المسموح.',
      'auth/wrong-password': 'كلمة المرور الحالية غير صحيحة.',
      'auth/invalid-credential': 'بيانات الدخول غير صحيحة.',
      'auth/user-not-found': 'بيانات الدخول غير صحيحة.',
      'auth/too-many-requests': 'محاولات متكررة كثيرة؛ يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
      'auth/requires-recent-login': 'يرجى إعادة تسجيل الدخول ثم إعادة المحاولة.',
      'auth/multi-factor-auth-required': 'يتطلب هذا الحساب التحقق بخطوتين (MFA) لإتمام الدخول.',
      'auth/network-request-failed': 'تعذر الاتصال بالشبكة. تحقق من الإنترنت وحاول مجدداً.'
    };
    if (code && map[code]) return map[code];
    if (error?.authCleanupFailed) return 'تعذر إكمال حفظ الحساب؛ يرجى مراجعة مسؤول النظام.';
    const msg = typeof error?.message === 'string' ? error.message.trim() : '';
    if (msg && /[\u0600-\u06FF]/.test(msg) && !/(firebase|firestore|projects\/|databases\/|stack|permission_denied)/i.test(msg)) {
      return msg;
    }
    return fallback;
  },
  validateUploadFile(inputOrFile, options = {}) {
    const isInput = inputOrFile && typeof inputOrFile === 'object' && 'files' in inputOrFile;
    const file = isInput ? inputOrFile.files?.[0] : inputOrFile;
    if (!file) return { valid: true, file: null };
    const allowPdf = Boolean(options.allowPdf);
    const maxBytes = Number(options.maxBytes) || (5 * 1024 * 1024);
    const allowedMimes = allowPdf
      ? ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
      : ['image/jpeg', 'image/png', 'image/webp'];
    const allowedExts = allowPdf
      ? ['.jpg', '.jpeg', '.png', '.webp', '.pdf']
      : ['.jpg', '.jpeg', '.png', '.webp'];
    const name = String(file.name || '').toLowerCase();
    const extValid = allowedExts.some(ext => name.endsWith(ext));
    const mimeValid = allowedMimes.includes(String(file.type || '').toLowerCase());
    if (!extValid || !mimeValid) {
      if (isInput) inputOrFile.value = '';
      const msg = allowPdf ? 'يسمح فقط بصور JPG/PNG/WEBP أو ملفات PDF' : 'يسمح فقط بصور JPG/PNG/WEBP';
      if (typeof showToast === 'function') showToast(`⚠️ ${msg}`, 'error');
      return { valid: false, reason: msg };
    }
    if (file.size <= 0 || file.size > maxBytes) {
      if (isInput) inputOrFile.value = '';
      const mb = Math.round(maxBytes / (1024 * 1024));
      const msg = `حجم الملف يتجاوز الحد المسموح (${mb} ميجابايت)`;
      if (typeof showToast === 'function') showToast(`⚠️ ${msg}`, 'error');
      return { valid: false, reason: msg };
    }
    return { valid: true, file };
  }
};

const RateLimiter = {
  _memory: new Map(),
  _actionTimestamps: new Map(),
  _readStore(key) {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      }
    } catch {}
    return this._memory.get(key) || null;
  },
  _writeStore(key, val) {
    this._memory.set(key, val);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  },
  _removeStore(key) {
    this._memory.delete(key);
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    } catch {}
  },
  checkAction(actionKey, cooldownMs = 1500) {
    const now = Date.now();
    const last = this._actionTimestamps.get(actionKey) || 0;
    const remaining = cooldownMs - (now - last);
    if (remaining > 0) return { allowed: false, remainingMs: remaining };
    this._actionTimestamps.set(actionKey, now);
    return { allowed: true, remainingMs: 0 };
  },
  getLoginLockRemainingMs(key = 'default') {
    const state = this._readStore(`habib_rl_login_${key}`);
    if (!state || !state.lockedUntil) return 0;
    const remaining = state.lockedUntil - Date.now();
    return remaining > 0 ? remaining : 0;
  },
  recordLoginFailure(key = 'default', maxFailures = 5, windowMs = 300000, lockMs = 60000) {
    const storeKey = `habib_rl_login_${key}`;
    const now = Date.now();
    const prev = this._readStore(storeKey);
    const withinWindow = prev && (now - (prev.firstAt || 0)) <= windowMs;
    const count = withinWindow ? (prev.count || 0) + 1 : 1;
    const firstAt = withinWindow ? prev.firstAt : now;
    const lockedUntil = count >= maxFailures ? now + lockMs : 0;
    this._writeStore(storeKey, { count, firstAt, lockedUntil });
    return { count, lockedUntil };
  },
  resetLoginAttempts(key = 'default') {
    this._removeStore(`habib_rl_login_${key}`);
  }
};

function showLoading(t = 'جارٍ التحميل...') { document.getElementById('loadingText').textContent = t; document.getElementById('loadingOverlay').classList.add('show'); }
function hideLoading() { document.getElementById('loadingOverlay').classList.remove('show'); }
function showToast(m, t = 'success') {
  const c = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${t}`; el.textContent = m;
  c.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 2800);
}
function showModal(html, size = '') {
  const c = document.getElementById('modalContent');
  c.className = `modal ${size}`; c.innerHTML = html;
  document.getElementById('modalOverlay').classList.add('show');
}
function closeModal() { document.getElementById('modalOverlay').classList.remove('show'); }
function toggleSidebar() { State.sidebarOpen = !State.sidebarOpen; document.getElementById('sidebar').classList.toggle('open', State.sidebarOpen); }

function renderClassFilterChips() {
  return `
    <div class="class-filter-chips">
      <button class="class-chip ${State.studyBookFilter === 'all' ? 'active' : ''}" onclick="State.setStudentFilter('studyBookFilter','all')">
        📚 كل الكتب <span class="count">${AppData.students.filter(s => s.status !== 'خريج').length}</span>
      </button>
      ${Helpers.getStudyBooks().map(book => {
        const count = AppData.students.filter(s => s.status !== 'خريج' && (s.studyBook || s.class) === book).length;
        return `<button class="class-chip ${State.studyBookFilter === book ? 'active' : ''}" onclick="State.setStudentFilter('studyBookFilter','${book}')">
          ${book} <span class="count">${count}</span>
        </button>`;
      }).join('')}
      <select class="filter-select" onchange="State.setStudentFilter('batchFilter', this.value)">
        <option value="all">جميع الدفعات</option>
        ${Helpers.getBatchYears().map(year => `<option value="${year}" ${State.batchFilter === String(year) ? 'selected' : ''}>دفعة ${year}</option>`).join('')}
      </select>
    </div>
  `;
}

function filterStudentsByClass(students) {
  return students.filter(s => {
    const active = s.status !== 'خريج';
    const book = s.studyBook || s.class || '';
    /* نفس الدفعة التي يطبعها عمود الجدول: دفعة الدراسة. مرشِّح يخالف العمود المجاور له
       يُظهر دارسًا تحت دفعة ويكتب تحته دفعة أخرى. */
    const batch = String(Helpers.studyBatch(s));
    return active
      && (State.studyBookFilter === 'all' || book === State.studyBookFilter)
      && (State.batchFilter === 'all' || batch === State.batchFilter);
  });
}

function filterStudentsByServantClasses(students, servant) { return students.filter(student => Helpers.canEditAttendanceForStudent(servant, student)); }

/* ============================================================
   مؤشرات الرئيسية: المؤشرات التي يطلبها صاحب الخدمة أولًا،
   والباقي في صف ثانٍ تحته لا يُحذف منه شيء.
   ============================================================ */
function indicatorCard(item = {}) {
  const cls = item.onClick ? 'stat-card clickable-stat' : 'stat-card';
  const onClick = item.onClick ? ` onclick="${item.onClick}"` : '';
  const title = item.title ? ` title="${Helpers.escapeHtml(item.title)}"` : '';
  return `<div class="${cls}"${onClick}${title}>${item.icon ? `<div class="icon">${item.icon}</div>` : ''}<div class="num">${item.num}</div><div class="lbl">${Helpers.escapeHtml(item.lbl)}</div></div>`;
}

/* بطاقة اختصارات: فعلان في مكان واحد بدل أزرار متفرقة */
function indicatorActionsCard(title, actions = []) {
  return `<div class="stat-card"><div class="lbl">${Helpers.escapeHtml(title)}</div><div class="table-actions mt-1">${actions.map(action => `<button class="btn btn-sm ${action.variant || 'btn-outline'}" onclick="${action.onClick}">${action.icon ? `${action.icon} ` : ''}${Helpers.escapeHtml(action.label)}</button>`).join('')}</div></div>`;
}

function moreIndicators(cards = []) {
  const list = (cards || []).filter(Boolean);
  if (!list.length) return '';
  return `<div class="section-header">مؤشرات أخرى</div><div class="stats-grid">${list.join('')}</div>`;
}

/* ============================================================
   RENDER
   ============================================================ */
