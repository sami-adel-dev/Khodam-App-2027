/* ============================================================
   محتوى مركز المساعدة — الشرح في مكان واحد، والأرقام من الإعدادات
   ------------------------------------------------------------
   كل رقم في هذا الملف يُقرأ لحظة العرض من SystemConfig أو من سياسة
   الحضور. لا يُكتب رقم الحد نصًّا هنا، حتى لا يخالف الشرح التطبيق أبدًا.
   المقياسان ٦٥٪ و١٠٠٪ هما مرساتا المقياس في النظام كله (ثابتان في
   HELP_SCALE)، وليسا إعدادًا يمكن تغييره من الشاشة.
   ============================================================ */
const HELP_SCALE = { pass: 65, full: 100 };

const HelpContent = {
  /* ── قراءة الأرقام ───────────────────────────────────────── */
  _n(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  },
  success() { return (typeof SystemConfig !== 'undefined') ? SystemConfig.successPolicy() : {}; },
  spiritual() { return (typeof SystemConfig !== 'undefined') ? SystemConfig.spiritualPolicy() : {}; },
  delay() { return (typeof SystemConfig !== 'undefined') ? SystemConfig.delayPolicy() : {}; },
  attendance() {
    try {
      if (typeof AttendanceEngine !== 'undefined' && typeof AttendanceEngine.policy === 'function') return AttendanceEngine.policy() || {};
    } catch (error) { /* سياسة الترم غير مهيأة بعد */ }
    return {};
  },
  coursework() {
    const types = (typeof CourseworkEngine !== 'undefined') ? CourseworkEngine.types() : [];
    const bonus = (typeof CourseworkEngine !== 'undefined') ? CourseworkEngine.bonusItems() : [];
    return {
      types: types.filter(item => item && item.active !== false),
      bonus: bonus.filter(item => item && item.active !== false)
    };
  },
  numbers() {
    const s = this.success();
    const sp = this.spiritual();
    const d = this.delay();
    const a = this.attendance();
    const c = this.coursework();
    return {
      examEntry: this._n(s.minExamEntryPercent, HELP_SCALE.pass),
      noteGate: this._n(s.spiritualRequired, HELP_SCALE.pass),
      courseworkRequired: this._n(s.courseworkRequired, 55),
      subjectPass: this._n(s.minSubjectPass, 50),
      recordDays: this._n(sp.recordDays, 19),
      fullDays: this._n(sp.dailyFullDays, 28),
      confessionTermMin: this._n(sp.confessionTermMin, 4),
      confessionTermFull: this._n(sp.confessionTermFull, 6),
      confessionPerMonth: this._n(sp.confessionPerMonth, 1),
      communionTermMin: this._n(sp.communionTermMin, 12),
      communionTermFull: this._n(sp.communionTermFull, 24),
      communionPerMonth: this._n(sp.communionPerMonth, 2),
      delaysPerAbsence: this._n(d.delaysPerAbsence, 4),
      attendanceEligibility: this._n(a.eligibilityPercent, HELP_SCALE.pass),
      interrupted: this._n(a.warningInterrupted, 7),
      consecutive: this._n(a.warningConsecutive, 4),
      partialPercent: this._n(a.partialAttendancePercent, 50),
      delaySliceMinutes: this._n(a.delaySliceMinutes, 15),
      delayDeductionPercent: this._n(a.delayDeductionPercent, 25),
      courseworkTypes: c.types,
      courseworkBonus: c.bonus
    };
  },

  /* ── الجمهور: نوع الحساب والدور ─────────────────────────── */
  staffRoles(user) {
    const data = (user && user.data) || {};
    const roles = [];
    const helpers = (typeof Helpers !== 'undefined') ? Helpers : null;
    if (helpers && typeof helpers.isDeveloper === 'function' && helpers.isDeveloper(user)) roles.push('developer');
    if (helpers && typeof helpers.isFatherPriest === 'function' && helpers.isFatherPriest(data)) roles.push('priest');
    if (helpers && typeof helpers.isServiceManager === 'function' && helpers.isServiceManager(data)) roles.push('service_manager');
    if ((user && user.role === 'assistant_service_manager') || data.role === 'assistant_service_manager') roles.push('assistant');
    if (!roles.length) roles.push(user && user.type === 'admin' ? 'admin' : 'servant');
    return roles;
  },
  canSee(topic, user) {
    if (!topic || !user) return false;
    if (user.type === 'student') return Array.isArray(topic.audience) && topic.audience.includes('student');
    const roles = this.staffRoles(user);
    if (Array.isArray(topic.roles) && topic.roles.length && !topic.roles.some(role => roles.includes(role))) return false;
    if (topic.requires && typeof Helpers !== 'undefined' && typeof Helpers.hasMatrixPermission === 'function') {
      if (!Helpers.hasMatrixPermission(user.data, topic.requires.group, topic.requires.action)) return false;
    }
    return Array.isArray(topic.audience) && (topic.audience.includes('staff') || topic.audience.includes('servant'));
  },
  visible(user) {
    return this.topics.filter(topic => this.canSee(topic, user));
  },
  topic(id) {
    return this.topics.find(item => item.id === id) || null;
  },

  /* ── الموضوعات ──────────────────────────────────────────── */
  topics: [
    /* ===== للدارس ===== */
    {
      id: 'student-note', title: 'كيف تُحسب النوتة الروحية', icon: '📔', section: 'student',
      audience: ['student'], tab: 'spiritualNote', keywords: 'نوتة اعتراف تناول إنجيل صلاة',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>النوتة ستة بنود: قراءة الإنجيل، صلاة باكر، صلاة الغروب، صلاة النوم، الاعتراف، التناول. كل بند يُقاس <strong>على حدة على الترم كله</strong>، لا بالمتوسط.</p>
          <ul>
            <li>البنود اليومية: النسبة = المسجَّل ÷ <strong>${x.fullDays} يومًا</strong> (أيام الشهر) × ١٠٠، وحد الأهلية <strong>${x.noteGate}%</strong> = <strong>${x.recordDays} يومًا</strong>.</li>
            <li>الاعتراف: <strong>${x.confessionTermMin} مرات في الترم = ${HELP_SCALE.pass}%</strong>، و<strong>${x.confessionTermFull} = ${HELP_SCALE.full}%</strong>. والهدف الشهري ${x.confessionPerMonth} للمتابعة، لا للخصم.</li>
            <li>التناول: <strong>${x.communionTermMin} مرة في الترم = ${HELP_SCALE.pass}%</strong>، و<strong>${x.communionTermFull} = ${HELP_SCALE.full}%</strong>، والشهري ${x.communionPerMonth}.</li>
          </ul>
          <p>التعويض مسموح <strong>داخل البند الواحد</strong> عبر شهوره (شهر قوي يغطي شهرًا ضعيفًا)، وممنوع بين بند وبند. كل بند يجب أن يصل الحد بنفسه.</p>
          <p>تسجّل نوتتك لليوم والأمس فقط. خادم إعداد خدام أو مسؤول النوتة يمكنه التسجيل لأي تاريخ، وما يسجّله يظهر لك كيوم عادي بلا علامة.</p>
          <p>الشهر الذي لم يُسجَّل فيه شيء يظهر لك <strong>بلا تسجيل</strong>، ولا يُحسب صفرًا. لكن ثلاثة شهور متتالية مؤكَّدة بعدم التقديم تمنع دخول الامتحان، وغياب التسجيل وحده لا يُعدّ تأكيدًا.</p>`;
      }
    },
    {
      id: 'student-attendance', title: 'كيف يُحسب الحضور والغياب والتأخير', icon: '📋', section: 'student',
      audience: ['student'], tab: 'attendance', keywords: 'حضور غياب تأخير محاضرة',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>كل محاضرة لها درجة حضور وأسئلة. الوصول بعد ربع المحاضرة تأخير، وبعد حدّها غياب. كل <strong>${x.delaySliceMinutes} دقيقة</strong> تأخير تُخصم <strong>${x.delayDeductionPercent}%</strong> من درجة حضور المحاضرة، والحد المسموح <strong>${x.delaysPerAbsence}</strong> تأخيرات مقابل كل غياب.</p>
          <p>الغياب الجزئي (حضور محاضرة من اثنتين) يُحسب بنسبة <strong>${x.partialPercent}%</strong> من درجة اليوم.</p>
          <p>التنبيه يظهر عند <strong>${x.consecutive}</strong> غيابات متتالية أو <strong>${x.interrupted}</strong> غيابات متقطعة. الغياب المتقطع يعني غيابًا يفصله حضور.</p>
          <p>نسبة الحضور المعروضة نوعان: <strong>نقاط الحضور</strong> من درجات المحاضرات (وهي التي تدخل بوابة الامتحان)، و<strong>نسبة الحضور الفعلي</strong> من عدد الأيام. النسبة الثانية للعرض والتنبيه فقط.</p>`;
      }
    },
    {
      id: 'student-coursework', title: 'كيف تُحسب أعمال السنة', icon: '📝', section: 'student',
      audience: ['student'], tab: 'coursework', keywords: 'أعمال سنة تقييم بونص خصم',
      body: () => {
        const x = HelpContent.numbers();
        const types = x.courseworkTypes.map(item => `<li>${Helpers.escapeHtml(item.label || item.key)}: حتى ${item.max}%</li>`).join('');
        const bonus = x.courseworkBonus.map(item => `<li>${Helpers.escapeHtml(item.label || item.key)}: حتى ${item.max}%</li>`).join('');
        return `
          <p>أعمال السنة بنود منفصلة، درجتها المئوية مجموع ما حصلت عليه من حدودها.</p>
          <ul>${types}</ul>
          ${bonus ? `<p>بنود إضافية (بونص):</p><ul>${bonus}</ul>` : ''}
          <p><strong>أهلية الخدمة</strong> تحتاج أعمال السنة <strong>${x.courseworkRequired}%</strong> على الأقل. وهي شرط مستقل عن الامتحان.</p>`;
      }
    },
    {
      id: 'student-exams', title: 'كيف تُحسب درجات المواد والامتحانات', icon: '🎓', section: 'student',
      audience: ['student'], tab: 'exams', keywords: 'امتحان درجة مادة تقدير',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>درجة المادة = درجة الامتحان وحدها، والحضور وأعمال السنة بوابتان مستقلتان.</p>
          <p>الامتحان يُسجَّل من ١٠٠. <strong>الامتحان غير المسجَّل يبقى غير مسجَّل</strong>، ولا يُحسب صفرًا ولا يُنقل من ترم سابق.</p>
          <p>حد النجاح في المادة <strong>${x.subjectPass}%</strong>. المادة التي لم تصل الحد تُحمَّل على الترم القادم باختيار المسؤول.</p>
          <p>الترتيب الذي تراه <strong>مبدئي</strong> حتى تُعتمد النتيجة، ولا يُنشر ترتيب الدفعة إلا بعد الاعتماد.</p>
          <p>تعديل درجة امتحان مسجّلة متاح لمسؤول الخدمة وأمين مساعد خدمة إعداد خدام والأب الكاهن فقط، وكل تعديل يُسجَّل باسم صاحبه.</p>`;
      }
    },
    {
      id: 'student-eligibility', title: 'من يدخل الامتحان ومن يؤهل للخدمة', icon: '🎫', section: 'student',
      audience: ['student'], tab: 'performance', keywords: 'أهلية دخول امتحان خدمة',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p><strong>دخول الامتحان</strong> يحتاج شرطين معًا:</p>
          <ul>
            <li>نقاط الحضور <strong>${x.examEntry}%</strong> على الأقل.</li>
            <li>كل بند من بنود النوتة الستة يصل <strong>${x.noteGate}%</strong> على حدة.</li>
          </ul>
          <p>مادة واحدة تحت الحد أو بند واحد تحت الحد يمنع الدخول، ويُذكر السبب صريحًا في الشاشة.</p>
          <p><strong>أهلية الخدمة</strong> شرط آخر مستقل: أعمال السنة <strong>${x.courseworkRequired}%</strong>. قد تدخل الامتحان ولا تكون مؤهلًا للخدمة، والعكس.</p>
          <p>ثلاثة شهور متتالية مؤكَّدة بعدم تقديم الاعتراف تمنع دخول الامتحان حتى لو كانت النسب مرتفعة.</p>`;
      }
    },
    {
      id: 'student-performance', title: 'ما معنى «أدائي» و«الأداء الفصلي»', icon: '📈', section: 'student',
      audience: ['student'], tab: 'performance', keywords: 'أداء فصلي ترم موقف',
      body: () => `
        <p>الأداء الفصلي هو موقفك في الترم الحالي، مجمّعًا من أربعة أقسام مستقلة: الحضور، النوتة الروحية، أعمال السنة، الامتحانات. لكل قسم حدّه، وفوقها حكمان: دخول الامتحان وأهلية الخدمة.</p>
        <p>ما تراه قبل اعتماد النتيجة <strong>حساب حالي</strong> من السجلات لحظة العرض، ويتغيّر مع أي تسجيل جديد.</p>
        <p>بعد الاعتماد يصبح ما تراه <strong>الموقف المعتمد</strong>: لا يتغيّر بتسجيل لاحق، ويظهر لك تنبيه إن اختلفت السجلات الحالية عن المعتمد، حتى يُعاد الاحتساب والاعتماد بقرار المسؤول.</p>`
    },
    {
      id: 'student-record', title: 'ما يعرضه السجل الأكاديمي', icon: '🗂️', section: 'student',
      audience: ['student'], tab: 'academicRecord', keywords: 'سجل أكاديمي ترم اعتماد',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>السجل يعرض كل ترم على حدة: النتيجة، والموقف، و<strong>الحدود التي حُكم بها في ذلك الترم</strong>. قد تختلف حدود الترم الأول عن الرابع، وكل ترم يُطبع بحدوده هو لا بحدود اليوم.</p>
          <p>سجل الترم لا يُعاد كتابته بعد اعتماده. تغيير أي نسبة يسري على الترم الجاري أو التالي، ولا يسري على ترم منشور.</p>
          <p>الحدود الحالية: دخول الامتحان ${x.examEntry}%، النوتة ${x.noteGate}%، أعمال السنة ${x.courseworkRequired}%، نجاح المادة ${x.subjectPass}%.</p>
          <p>الاعتماد يُسجَّل باسم من اعتمد ودوره، ويُطبع في السجل.</p>`;
      }
    },

    /* ===== للخدمة ===== */
    {
      id: 'staff-terms', title: 'الكتب والترمات وسياسة الترم', icon: '📚', section: 'staff',
      audience: ['staff', 'servant'], tab: 'term_performance', keywords: 'ترم كتاب سياسة إعدادات',
      body: () => `
        <p>لكل كتاب أربعة ترمات، والتخرج باجتياز الكتب الأربعة. الترم النشط هو الذي تُقيَّد فيه السجلات الجديدة.</p>
        <p>إعدادات الترم يضبطها الأب الكاهن في أوله وتُحفظ، وتُطبَّق على ذلك الترم. أي تغيير في نسبة يسري على الترم الجاري، ولا يسري على ترم سبق اعتماده.</p>
        <p>عند حفظ إعدادات الترم تُلتقط <strong>نسخة مجمّدة</strong> للسياسة بقيمها، وتُختم باسم من حفظها. ولحظة اعتماد أول نتيجة في الترم تُثبَّت النسخة إن لم تكن موجودة، من القيم التي حُكم بها فعلًا.</p>
        <p>بعد أن يصبح في الترم نتيجة معتمدة، لا تُمسّ نسخته إطلاقًا. وإن تغيّرت الحدود بعد احتساب نتيجة قبل اعتمادها، يُعلَّم السجل بأنه متقادم ويُرفض اعتماده حتى يُعاد الاحتساب.</p>`
    },

    {
      id: 'staff-term-approval', title: 'من يكتب إعدادات الترم ومن يعتمدها', icon: '✅', section: 'staff',
      audience: ['staff', 'servant', 'priest'], tab: 'term_performance', keywords: 'اعتماد أمين خدمة أب كاهن مسودة',
      body: () => `
        <p>أمين الخدمة يجهّز إعدادات الترم ويحفظها مسودة واحدة، والأب الكاهن وحده يعتمدها، فلا تُطبَّق على الدارسين قبل اعتماده.</p>`
    },
    {
      id: 'staff-term-versions', title: 'إصدارات الترم وسجلها', icon: '🗂️', section: 'staff',
      audience: ['staff', 'servant', 'priest'], tab: 'term_performance', keywords: 'إصدار مسودة معتمد سريان سجل',
      body: () => `
        <p>لكل ترم إصداراته: مسودة تُعدَّل بحفظ جديد، وإصدار معتمد لا يُعدَّل ويسري من تاريخه، وسجل الترمات يرجعك إلى أي ترم بقيمه وإصداراته.</p>`
    },
    {
      id: 'staff-advanced-settings', title: 'ما تحت «إعدادات متقدمة»', icon: '⚙️', section: 'staff',
      audience: ['staff', 'servant', 'priest'], tab: 'system', keywords: 'متقدم تفاصيل أكورديون إعدادات',
      body: () => `
        <p>كل وحدة تعرض قيمها الأساسية وحدها، وتُفتح تفاصيلها النادرة من «إعدادات متقدمة» حتى تبقى الشاشة اليومية قصيرة.</p>`
    },
    {
      id: 'staff-technical-ids', title: 'لماذا لا تظهر المعرّفات التقنية', icon: '🔒', section: 'staff',
      audience: ['staff', 'servant', 'priest'], tab: 'system', keywords: 'معرّف slug مفتاح إنجليزي اسم',
      body: () => `
        <p>الاسم هو ما تكتبه وتقرأه، والمعرّف الثابت يعمل في الخلفية ولا يُعرض، فتغيير الاسم لا يكسر نتيجة أو تقريرًا قديمًا.</p>`
    },
    {
      id: 'staff-lectures', title: 'المحاضرات والحضور والنسب', icon: '📋', section: 'staff',
      audience: ['staff', 'servant'], tab: 'attendance', keywords: 'محاضرة حضور غياب تأخير نسبة',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>كل أسبوع محاضرتان. لكل محاضرة درجة حضور وأسئلة، ودرجة اليوم مجموعهما. أوزان المحاضرة والخصم تُقرأ من سياسة الحضور المعتمدة للترم.</p>
          <ul>
            <li>أهلية الحضور: <strong>${x.attendanceEligibility}%</strong>.</li>
            <li>تنبيه الغياب المتقطع: <strong>${x.interrupted}</strong> يومًا، والمتتالي: <strong>${x.consecutive}</strong> أيام.</li>
            <li>الغياب الجزئي يُحسب <strong>${x.partialPercent}%</strong> من درجة اليوم.</li>
            <li>كل <strong>${x.delaySliceMinutes} دقيقة</strong> تأخير تُخصم <strong>${x.delayDeductionPercent}%</strong>، والحد <strong>${x.delaysPerAbsence}</strong> تأخيرات لكل غياب.</li>
          </ul>
          <p>نقاط الحضور هي التي تدخل بوابة الامتحان. نسبة الحضور الفعلي من عدد الأيام تُعرض للتنبيه ولا تحكم.</p>
          <p>سياسة الحضور تُعتمد لكل ترم على حدة، ولكل نسخة رقم وتاريخ سريان، والنسخ السابقة تبقى محفوظة.</p>`;
      }
    },
    {
      id: 'staff-coursework', title: 'أعمال السنة: البنود والأوزان', icon: '📝', section: 'staff',
      audience: ['staff', 'servant'], tab: 'coursework', keywords: 'أعمال سنة بند وزن بونص خصم',
      body: () => {
        const x = HelpContent.numbers();
        const types = x.courseworkTypes.map(item => `<li>${Helpers.escapeHtml(item.label || item.key)}: حتى ${item.max}%</li>`).join('');
        const bonus = x.courseworkBonus.map(item => `<li>${Helpers.escapeHtml(item.label || item.key)}: حتى ${item.max}%</li>`).join('');
        return `
          <p>البنود الأساسية ومجموعها ١٠٠%، ولها بنود بونص وخصومات منفصلة.</p>
          <ul>${types}</ul>
          ${bonus ? `<p>بونص:</p><ul>${bonus}</ul>` : ''}
          <p>حد أهلية الخدمة من أعمال السنة: <strong>${x.courseworkRequired}%</strong>. البند غير المفعّل لا يُحسب ولا يُطالب به.</p>`;
      }
    },
    {
      id: 'staff-spiritual', title: 'النوتة الروحية: التسجيل والاعتماد', icon: '📔', section: 'staff',
      audience: ['staff', 'servant'], tab: 'spiritual', keywords: 'نوتة اعتراف تناول تسجيل شهر اعتماد',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>ستة بنود: أربعة يومية (الإنجيل، باكر، الغروب، النوم) واثنان دوريان (الاعتراف، التناول). كل بند يُقاس على الترم كله على حدة، والحد <strong>${x.noteGate}%</strong> لكل بند.</p>
          <ul>
            <li>اليومية: النسبة = المسجَّل ÷ <strong>${x.fullDays} يومًا</strong> (أيام الشهر) × ١٠٠، وحد الأهلية <strong>${x.noteGate}%</strong> = <strong>${x.recordDays} يومًا</strong>.</li>
            <li>الاعتراف: <strong>${x.confessionTermMin} في الترم = ${HELP_SCALE.pass}%</strong>، و<strong>${x.confessionTermFull} = ${HELP_SCALE.full}%</strong>، والشهري ${x.confessionPerMonth} هدف متابعة.</li>
            <li>التناول: <strong>${x.communionTermMin} في الترم = ${HELP_SCALE.pass}%</strong>، و<strong>${x.communionTermFull} = ${HELP_SCALE.full}%</strong>، والشهري ${x.communionPerMonth}.</li>
          </ul>
          <p>الدارس يسجّل لليوم والأمس فقط؛ خادم إعداد خدام ومسؤول النوتة لأي تاريخ. ما يسجّله خادم إعداد خدام يظهر للدارس كيوم عادي بلا علامة، وهذا مقصود.</p>
          <p>الشهر يُرفع للاعتماد ثم يُعتمد. الشهر الذي لا تسجيل فيه يظهر «بلا تسجيل» ولا يُحسب صفرًا، ولا يُستنتج منه عدم تقديم. التأكيد الصريح بعدم التقديم شيء آخر: <strong>ثلاثة شهور متتالية مؤكَّدة</strong> تمنع دخول الامتحان.</p>`;
      }
    },
    {
      id: 'staff-exams', title: 'الامتحانات والتصحيح والترتيب', icon: '🎓', section: 'staff',
      audience: ['staff', 'servant'], tab: 'exams', keywords: 'امتحان درجة تصحيح ترتيب مادة',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>الامتحان يُدخل لكل مادة على حدة، وحفظ كل صف على حدة. الامتحان غير المسجَّل يبقى غير مسجَّل: لا صفر ولا ترحيل.</p>
          <p>درجة المادة = درجة الامتحان وحدها. حد النجاح <strong>${x.subjectPass}%</strong>.</p>
          <p>من يعدّل درجة مسجّلة: مسؤول الخدمة وأمين مساعد خدمة إعداد خدام والأب الكاهن (زر ✏️). خادم إعداد خدام الذي له إدخال الدرجات يرى 💾 فقط. كل تعديل يُسجَّل باسم صاحبه.</p>
          <p>الترتيب المنشور لا يُبنى إلا على النتائج المعتمدة. الترتيب قبل الاعتماد مبدئي، ومتى نقصت مادة صار الترتيب مبدئيًا غير مكتمل.</p>`;
      }
    },
    {
      id: 'staff-results', title: 'النتائج: الاحتساب والاعتماد', icon: '✅', section: 'staff',
      audience: ['staff', 'servant'], tab: 'term_performance', keywords: 'نتيجة احتساب اعتماد موقف',
      body: () => {
        const x = HelpContent.numbers();
        return `
          <p>الطريق واحد: تُحتسب النتيجة، ثم تُعتمد. <strong>الاعتماد يعتمد الحكم الذي حُسب فعلًا</strong>، ولا يعيد الحساب.</p>
          <p>قبل الاعتماد يتحقق النظام من ثلاثة أشياء: أن السجلات لم تتغيّر بعد الاحتساب، وأن حدود الترم لم تتغيّر بعده، وأن النوتة ليست موقوفة على شهر بلا تسجيل. أي اختلاف يجعل السجل متقادمًا ويُطلب إعادة الاحتساب.</p>
          <p>الاعتماد هو الشيء الوحيد الذي ينشر النتيجة للدارس. ويُسجَّل باسم من اعتمد ودوره، ويُطبع في السجل.</p>
          <p>حالة الترم بعد الاعتماد: النتيجة مقفولة على السياسة المجمّدة لذلك الترم، والحدود المعتمدة تُطبع معها.</p>
          <p>حدود اليوم: دخول الامتحان ${x.examEntry}%، النوتة ${x.noteGate}%، أعمال السنة ${x.courseworkRequired}%، نجاح المادة ${x.subjectPass}%.</p>`;
      }
    },
    {
      id: 'staff-performance', title: 'ما هو «الأداء الفصلي»', icon: '📈', section: 'staff',
      audience: ['staff', 'servant'], tab: 'term_performance', keywords: 'أداء فصلي موقف ترم',
      body: () => `
        <p>الأداء الفصلي هو موقف الدارس في ترم واحد، مجمّعًا من أربعة أقسام لا تُدمج: الحضور، النوتة الروحية، أعمال السنة، الامتحانات. فوقها حكمان: <strong>دخول الامتحان</strong> و<strong>أهلية الخدمة</strong>.</p>
        <p>الشاشة تعرض حسابًا حاليًا من السجلات، أو الموقف المعتمد إن وُجد. الفرق بينهما يُنبَّه عليه ولا يُدمج: المعتمد لا يتغيّر تلقائيًا.</p>
        <p>الأداء الفصلي ليس متوسطًا عامًا؛ كل قسم يُحكم بحدّه. دارس بمتوسط عالٍ قد يُمنع من الامتحان بسبب بند نوتة واحد أو نقاط حضور.</p>`
    },
    {
      id: 'staff-reports', title: 'التقارير وما تحمله', icon: '🖨️', section: 'staff',
      audience: ['staff', 'servant'], tab: 'reports', keywords: 'تقرير طباعة تصدير تدقيق',
      body: () => `
        <p>كل تقرير يخرج من مركز التقارير بفلتر الترم أو الكتاب أو الدفعة، ويُطبع أو يُصدَّر. التقارير الحساسة تُسجَّل في سجل التدقيق عند تصديرها.</p>
        <p>تقارير الأهلية والنوتة وأعمال السنة والدرجات كلها تقرأ من نفس الحكم الذي تحكم به الشاشات، فلا يختلف تقرير عن شاشة.</p>
        <p>السجل الأكاديمي وبيان نتيجة الترم يطبعان الحدود التي حُكم بها في ذلك الترم، ومن اعتمد ومن ضبط السياسة، ودورهما.</p>
        <p>سجل التدقيق يعرض كل تغيير في قيمة بسطر: من غيّرها، ودوره، والقيمة قبل وبعد.</p>`
    },
    {
      id: 'staff-permissions', title: 'الأدوار والصلاحيات', icon: '🛡️', section: 'staff',
      audience: ['staff', 'servant'], tab: 'servants_group', keywords: 'صلاحية دور كاهن أمين خادم',
      body: () => `
        <p>الأب الكاهن: السلطة النهائية في القرارات الأكاديمية والإدارية والروحية.</p>
        <p>أمين خدمة إعداد خدام: إدارة الخدمة كاملة وفق التكليف. أمين مساعد خدمة إعداد خدام: تكليف مستقل بصلاحيات محددة، وقد يشمل إدارة الصلاحيات.</p>
        <p>خادم إعداد خدام: يعمل داخل ما يمنحه دوره — مسؤول أسرة، مسؤول حضور، مسؤول نوتة، مسؤول مادة، مراقب — ولا يرى ما ليس من دوره.</p>
        <p>صلاحيات التقارير تُضبط من شاشة صلاحيات التقارير لكل دور، وما لا يُمنح لا يظهر.</p>
        <p>كل تكليف يُسجَّل بتاريخ بدايته ونهايته وصاحب القرار، والتفويض المؤقت ينتهي بانتهاء مدته.</p>`
    },
    {
      id: 'staff-settings', title: 'إعدادات النظام: من يغيّر وماذا يُسجَّل', icon: '⚙️', section: 'staff',
      audience: ['staff'], roles: ['priest', 'service_manager', 'assistant', 'developer'], tab: 'system', keywords: 'إعدادات سياسات تغيير سجل',
      body: () => `
        <p>شاشة إدارة النظام تضبط الحدود والبوابات والأوزان وبنود أعمال السنة وتقويم الكتب والترمات.</p>
        <p>لكل بوابة مفتاح واحد لا اثنان: «نسبة الحضور المطلوبة لدخول الامتحان» و«نسبة النوتة الروحية المطلوبة لدخول الامتحان». المفتاحان القديمان للعرض فقط ولا يُضبطان بقيمة تخالفهما.</p>
        <p>كل حفظ يُسجَّل: من حفظ، وحسابه، ودوره، وكل قيمة تغيّرت وقيمتها قبل وبعد. السجل يُطبع من تقرير سجل التدقيق.</p>
        <p>حفظ إعدادات الترم يلتقط نسخة السياسة المجمّدة للترم النشط. وإن كان في الترم نتيجة معتمدة، لا تُمسّ نسخته، والتغيير يسري على الترم التالي.</p>`
    },
    {
      id: 'settings-term', title: 'الترم: النشط ودليله وتواريخه', icon: '📅', section: 'staff',
      audience: ['staff'], roles: ['priest', 'service_manager', 'assistant', 'developer'], tab: 'system', keywords: 'ترم دليل ترمات تاريخ بداية نهاية اسابيع',
      body: () => `
        <p>الترم النشط هو الترم الذي تُسجَّل عليه الحضور والنوتة والدرجات. ترم واحد نشط في وقت واحد.</p>
        <p>دليل الترمات يحفظ كل ترم بتاريخه وكتابه. الترم المنتهي يُقرأ من لقطته، فلا تغيّره إعدادات اليوم.</p>
        <p>الأسابيع تُحسب من تاريخ البداية والنهاية ويوم الخدمة، لا من رقم مخزَّن.</p>`
    },
    {
      id: 'settings-schedule', title: 'الجدول: الحصص والامتحانات', icon: '🗓️', section: 'staff',
      audience: ['staff'], roles: ['priest', 'service_manager', 'assistant', 'developer'], tab: 'system', keywords: 'جدول حصص امتحانات مواعيد',
      body: () => `
        <p>الجدول يخص ترمًا وكتابًا: لا جدول بلا كتاب محدد للترم.</p>
        <p>المسودة لا تُنشر، والمعتمد لا يُعدَّل: أي تغيير يُنشئ نسخة جديدة تُعتمد من جديد.</p>`
    },
    {
      id: 'settings-policies', title: 'السياسات: النسب والحدود', icon: '📜', section: 'staff',
      audience: ['staff'], roles: ['priest', 'service_manager', 'assistant', 'developer'], tab: 'system', keywords: 'سياسة حضور غياب نجاح نوتة تاخير',
      body: () => `
        <p>السياسة تُحفظ لكل ترم على حدة، وتغييرها لا يمسّ ترمًا فات.</p>
        <p>الحد الأدنى لدخول الامتحان مفتاح واحد للحضور ومفتاح واحد للنوتة، وما عداهما للعرض.</p>`
    },
    {
      id: 'settings-indicators', title: 'المؤشرات: أرقام الترم', icon: '📊', section: 'staff',
      audience: ['staff'], roles: ['priest', 'service_manager', 'assistant', 'developer'], tab: 'system', keywords: 'مؤشرات احصاءات ارقام تقدم',
      body: () => `
        <p>المؤشرات قراءة فقط: تُجمع من الحضور والنوتة والدرجات المسجَّلة، ولا تُكتب بيد.</p>
        <p>الرقم الذي لا بيانات له يظهر صفرًا مع سبب واضح، لا صفرًا صامتًا.</p>`
    },
    {
      id: 'staff-audit', title: 'سجل التدقيق وسجل القرارات', icon: '🧾', section: 'staff',
      audience: ['staff'], roles: ['priest', 'service_manager', 'assistant', 'developer'], tab: 'delegations_audit', keywords: 'تدقيق قرار سجل عمليات',
      body: () => `
        <p>سجل التدقيق يجمع كل حدث: احتساب، اعتماد، تعديل درجة، تصدير تقرير حساس، تغيير قيمة في الإعدادات.</p>
        <p>سطر تغيير القيمة يُفصَّل إلى سطر لكل قيمة: بواسطة، الدور، اسم القيمة، قبل، بعد، والنطاق (أي شاشة وأي ترم).</p>
        <p>الأسماء تُحفظ كما كانت لحظة الفعل مع حساب صاحبها، فالسجل يبقى صحيحًا بعد تغيّر الأسماء أو خروج أحد من الخدمة.</p>`
    },

    /* ===== دليل التبويبات ===== */
    {
      id: 'tabs-student', title: 'تبويبات لوحة الدارس', icon: '👨‍🎓', section: 'tabs',
      audience: ['student'], tab: 'overview', keywords: 'تبويب لوحة الدارس تعريف',
      body: () => `
        <p><strong>الرئيسية:</strong> ملخص موقفك في الترم الحالي.</p>
        <p><strong>الحضور:</strong> أيام الحضور والغياب والتأخير ونسبتك.</p>
        <p><strong>أعمال السنة:</strong> درجاتك في بنود أعمال السنة وحدودها.</p>
        <p><strong>النوتة الروحية:</strong> تسجيلك اليومي وحالة كل بند.</p>
        <p><strong>الامتحانات:</strong> درجات موادك وتقديراتها.</p>
        <p><strong>أدائي:</strong> موقفك المجمّع في الترم وحكم دخول الامتحان وأهلية الخدمة.</p>
        <p><strong>ملفي الشخصي:</strong> بياناتك المسجّلة.</p>
        <p><strong>السجل الأكاديمي:</strong> نتائجك المعتمدة ترمًا بترم بحدود كل ترم.</p>
        <p><strong>الحساب والإعدادات:</strong> بيانات حسابك وكلمة المرور.</p>`
    },
    {
      id: 'tabs-servant', title: 'تبويبات لوحة خادم إعداد خدام', icon: '👨‍🏫', section: 'tabs',
      audience: ['staff', 'servant'], roles: ['servant'], tab: 'overview', keywords: 'تبويب خادم تعريف',
      body: () => `
        <p><strong>لوحة التحكم:</strong> ملخص الدارسين المسندين إليك.</p>
        <p><strong>الدارسون الحاليون:</strong> قائمة دارسيك وما يحتاج متابعة.</p>
        <p><strong>بيانات الدارسين:</strong> بطاقة كل دارس وبياناته.</p>
        <p><strong>الحضور:</strong> تسجيل حضور المحاضرات ومتابعة الغياب.</p>
        <p><strong>أعمال السنة:</strong> إدخال تقييمات البنود.</p>
        <p><strong>النوتة الروحية:</strong> تسجيل ومراجعة نوتة الدارسين.</p>
        <p><strong>الامتحانات:</strong> إدخال درجات المواد المسندة إليك.</p>
        <p><strong>أداء الترم:</strong> جدول واحد يجيب: ما موقف كل دارس في الترم المحدد الآن؟ نسبة نقاط الحضور وأعمال السنة والنوتة ودخول الامتحان وأهلية الخدمة والموقف العام وسببه والموقف النهائي والترتيب المبدئي.</p>
        <p><strong>قياس الأداء العام:</strong> تفاصيل القياس ومقارنة الدارسين: الحضور الفعلي ونقاطه، التأخير، النوتة، أعمال السنة، متوسط الامتحانات، الأهلية، والموقف.</p>
        <p><strong>بيانات الخدام / توزيع الأدوار:</strong> حسب ما يمنحه دورك.</p>
        <p><strong>التقارير:</strong> حسب صلاحية التقارير الممنوحة.</p>
        <p><strong>الحساب والإعدادات:</strong> بيانات حسابك وكلمة المرور.</p>`
    },
    {
      id: 'tabs-admin', title: 'تبويبات لوحة الإدارة', icon: '👨‍💼', section: 'tabs',
      audience: ['staff'], roles: ['admin', 'developer'], tab: 'overview', keywords: 'تبويب إدارة تعريف',
      body: () => `
        <p><strong>إدارة الدارسين:</strong> الدارسون الحاليون، بياناتهم، الحضور، أعمال السنة، النوتة الروحية، الامتحانات، أداء الترم، قياس الأداء العام، الخريجون.</p>
        <p><strong>إدارة الخدام:</strong> بيانات الخدام، حضورهم، وتوزيع أدوار الخدمة.</p>
        <p><strong>المتصلون:</strong> الجلسات النشطة وسجل الدخول.</p>
        <p><strong>التقارير:</strong> مركز التقارير والتصدير.</p>
        <p><strong>إدارة النظام:</strong> الترم والجدول، المواد والمناهج، السياسات واللوائح، الإعدادات العامة، صلاحيات التقارير، النسخ الاحتياطي.</p>
        <p><strong>لوحة المطور:</strong> أدوات تقنية لا تظهر لغير المطوّر.</p>
        <p><strong>الحساب والإعدادات:</strong> بيانات حسابك وكلمة المرور.</p>`
    },
    {
      id: 'tabs-manager', title: 'تبويبات لوحة أمين خدمة إعداد خدام', icon: '📊', section: 'tabs',
      audience: ['staff'], roles: ['service_manager', 'assistant'], tab: 'overview', keywords: 'تبويب أمين خدمة تعريف',
      body: () => `
        <p><strong>الملخص التنفيذي:</strong> صورة سريعة عن الخدمة هذا الترم.</p>
        <p><strong>الدارسون والمحاضرات:</strong> الدارسون، الحضور، أعمال السنة، النوتة الروحية، الامتحانات، الأداء الفصلي، الخريجون.</p>
        <p><strong>إعادة الدارسين:</strong> من يعود بعد انقطاع ومن يستكمل.</p>
        <p><strong>إدارة الخدام:</strong> البيانات والحضور والأدوار.</p>
        <p><strong>مركز الحالات والمهام:</strong> الحالات التي تحتاج إجراءً.</p>
        <p><strong>الإعلانات والمهام:</strong> ما يُرسل للخدام.</p>
        <p><strong>طلبات الاعتماد:</strong> ما يرفع للاعتماد من النوتة والنتائج.</p>
        <p><strong>التقارير والتصدير:</strong> مركز التقارير.</p>
        <p><strong>التفويضات وسجل العمليات:</strong> من فوّض ومن فعل ماذا.</p>
        <p><strong>المتصلون</strong> و<strong>إدارة النظام:</strong> حسب الصلاحية.</p>
        <p><strong>الحساب والإعدادات:</strong> بيانات حسابك وكلمة المرور.</p>`
    },
    {
      id: 'tabs-priest', title: 'تبويبات لوحة الأب الكاهن', icon: '⛪', section: 'tabs',
      audience: ['staff'], roles: ['priest'], tab: 'overview', keywords: 'تبويب كاهن تعريف',
      body: () => `
        <p><strong>الملخص الإشرافي:</strong> صورة الخدمة كاملة.</p>
        <p><strong>مركز الاعتمادات الموحد:</strong> كل ما ينتظر اعتمادك في مكان واحد.</p>
        <p><strong>النتائج والحالات الاستثنائية:</strong> ما خرج عن القاعدة ولماذا.</p>
        <p><strong>الأداء الأكاديمي والروحي:</strong> مقارنة الأداء على مستوى الخدمة.</p>
        <p><strong>التفويضات والمراجعات:</strong> من ينوب عنك وفي أي حدود.</p>
        <p><strong>التقارير وسجل القرارات:</strong> ما صدر من قرارات وتقارير.</p>
        <p><strong>الإعلانات والمهام</strong> و<strong>المتصلون الآن:</strong> التواصل والمتابعة.</p>
        <p><strong>بيانات الدارسين</strong> و<strong>الخدام</strong> و<strong>إدارة النظام:</strong> السجلات والحدود.</p>
        <p><strong>الحساب والإعدادات:</strong> بيانات حسابك وكلمة المرور.</p>`
    }
  ]
};
