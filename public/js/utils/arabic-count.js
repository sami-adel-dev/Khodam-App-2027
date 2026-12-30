/* عدّ عربي سليم: الرقم مع صيغة الاسم الصحيحة.
   العربية تفرّق بين: واحد، مثنى، جمع (٣–١٠)، ومفرد منصوب (١١ فأكثر).
   الصيغ مكتوبة لكل اسم هنا بقصد، لا مشتقّة آليًا، لأن الجمع السليم لا يُشتق بقاعدة.
   الأرقام غربية كما في بقية الشاشات، والفواصل لا تُضاف. */
const ArCount = (() => {
  const NOUNS = {
    term: { zero: 'لا يوجد ترم', one: 'ترم واحد', two: 'ترمان', few: 'ترام', many: 'ترم' },
    subject: { zero: 'لا توجد مادة', one: 'مادة واحدة', two: 'مادتان', few: 'مواد', many: 'مادة' },
    policy: { zero: 'لا توجد سياسة', one: 'سياسة واحدة', two: 'سياستان', few: 'سياسات', many: 'سياسة' },
    option: { zero: 'لا يوجد خيار', one: 'خيار واحد', two: 'خياران', few: 'خيارات', many: 'خيار' },
    list: { zero: 'لا توجد قائمة', one: 'قائمة واحدة', two: 'قائمتان', few: 'قوائم', many: 'قائمة' },
    group: { zero: 'لا توجد مجموعة', one: 'مجموعة واحدة', two: 'مجموعتان', few: 'مجموعات', many: 'مجموعة' },
    tool: { zero: 'لا توجد أداة', one: 'أداة واحدة', two: 'أداتان', few: 'أدوات', many: 'أداة' },
    record: { zero: 'لا يوجد سجل', one: 'سجل واحد', two: 'سجلان', few: 'سجلات', many: 'سجل' },
    field: { zero: 'لا يوجد حقل', one: 'حقل واحد', two: 'حقلان', few: 'حقول', many: 'حقل' },
    student: { zero: 'لا يوجد دارس', one: 'دارس واحد', two: 'دارسان', few: 'دارسين', many: 'دارس' },
    batch: { zero: 'لا توجد دفعة', one: 'دفعة واحدة', two: 'دفعتان', few: 'دفعات', many: 'دفعة' },
    unit: { zero: 'لا توجد وحدة', one: 'وحدة واحدة', two: 'وحدتان', few: 'وحدات', many: 'وحدة' },
    stage: { zero: 'لا توجد مرحلة', one: 'مرحلة واحدة', two: 'مرحلتان', few: 'مراحل', many: 'مرحلة' },
    template: { zero: 'لا يوجد قالب', one: 'قالب واحد', two: 'قالبان', few: 'قوالب', many: 'قالب' },
    version: { zero: 'لا يوجد إصدار', one: 'إصدار واحد', two: 'إصداران', few: 'إصدارات', many: 'إصدار' },
    item: { zero: 'لا يوجد عنصر', one: 'عنصر واحد', two: 'عنصران', few: 'عناصر', many: 'عنصر' },
    key: { zero: 'لا يوجد مفتاح', one: 'مفتاح واحد', two: 'مفتاحان', few: 'مفاتيح', many: 'مفتاح' },
    session: { zero: 'لا توجد جلسة', one: 'جلسة واحدة', two: 'جلستان', few: 'جلسات', many: 'جلسة' },
    book: { zero: 'لا يوجد كتاب', one: 'كتاب واحد', two: 'كتابان', few: 'كتب', many: 'كتاب' },
    lesson: { zero: 'لا توجد دروس', one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درسًا' },
    request: { zero: 'لا توجد طلبات', one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلبًا' },
    notice: { zero: 'لا توجد تنبيهات', one: 'تنبيه واحد', two: 'تنبيهان', few: 'تنبيهات', many: 'تنبيهًا' },
    topic: { zero: 'لا مواضيع', one: 'موضوع واحد', two: 'موضوعان', few: 'موضوعات', many: 'موضوعًا' },
    note: { zero: 'لا توجد نوتات', one: 'نوتة واحدة', two: 'نوتتان', few: 'نوتات', many: 'نوتة' },
    report: { zero: 'لا توجد تقارير', one: 'تقرير واحد', two: 'تقريران', few: 'تقارير', many: 'تقريرًا' },
    section: { zero: 'لا توجد أقسام', one: 'قسم واحد', two: 'قسمان', few: 'أقسام', many: 'قسمًا' },
    servant: { zero: 'لا يوجد خدام', one: 'خادم واحد', two: 'خادمان', few: 'خدام', many: 'خادمًا' },
    duty: { zero: 'لا توجد مهام', one: 'مهمة واحدة', two: 'مهمتان', few: 'مهام', many: 'مهمة' },
    graduate: { zero: 'لا يوجد خريج', one: 'خريج واحد', two: 'خريجان', few: 'خريجين', many: 'خريجًا' }
  };

  /* صيغ العدّاد: النص الذي يقف تحت الرقم أو مكانه، كاملًا وبلا رقم داخله.
     العربية لا تكتب الرقم مع الواحد ولا مع المثنى، فالصيغة وحدها تحلّ محلّه،
     والصفة تتبع الصيغة في التذكير والتأنيث والإفراد والجمع. */
  const PHRASES = {
    subject: {
      plain: { zero: 'مواد', one: 'مادة واحدة', two: 'مادتان', few: 'مواد', many: 'مادة' },
      active: { zero: 'مواد نشطة', one: 'مادة نشطة واحدة', two: 'مادتان نشطتان', few: 'مواد نشطة', many: 'مادة نشطة' },
      retired: { zero: 'مواد موقوفة', one: 'مادة موقوفة واحدة', two: 'مادتان موقوفتان', few: 'مواد موقوفة', many: 'مادة موقوفة' }
    },
    book: { plain: { zero: 'كتب دراسية', one: 'كتاب دراسي واحد', two: 'كتابان دراسيان', few: 'كتب دراسية', many: 'كتابًا دراسيًا' } },
    stage: { plain: { zero: 'مراحل', one: 'مرحلة واحدة', two: 'مرحلتان', few: 'مراحل', many: 'مرحلة' } },
    option: {
      active: { zero: 'خيارات نشطة', one: 'خيار واحد نشط', two: 'خياران نشطان', few: 'خيارات نشطة', many: 'خيارًا نشطًا' },
      retired: { zero: 'خيارات موقوفة', one: 'خيار واحد موقوف', two: 'خياران موقوفان', few: 'خيارات موقوفة', many: 'خيارًا موقوفًا' }
    },
    group: { plain: { zero: 'مجموعات', one: 'مجموعة واحدة', two: 'مجموعتان', few: 'مجموعات', many: 'مجموعة' } },
    batch: { plain: { zero: 'دفعات', one: 'دفعة واحدة', two: 'دفعتان', few: 'دفعات', many: 'دفعة' } },
    unit: { plain: { zero: 'وحدات', one: 'وحدة واحدة', two: 'وحدتان', few: 'وحدات', many: 'وحدة' } },
    list: { plain: { zero: 'قوائم', one: 'قائمة واحدة', two: 'قائمتان', few: 'قوائم', many: 'قائمة' } },
    template: { saved: { zero: 'قوالب محفوظة', one: 'قالب محفوظ واحد', two: 'قالبان محفوظان', few: 'قوالب محفوظة', many: 'قالبًا محفوظًا' } },
    session: { live: { zero: 'جلسات متصلة', one: 'جلسة متصلة واحدة', two: 'جلستان متصلتان', few: 'جلسات متصلة', many: 'جلسة متصلة' } },
    request: {
      pending: { zero: 'طلبات اعتماد معلقة', one: 'طلب اعتماد معلق واحد', two: 'طلبان اعتماد معلقان', few: 'طلبات اعتماد معلقة', many: 'طلب اعتماد معلقًا' },
      graduation: { zero: 'طلبات تخرج معلقة', one: 'طلب تخرج معلق واحد', two: 'طلبان تخرج معلقان', few: 'طلبات تخرج معلقة', many: 'طلب تخرج معلقًا' }
    },
    notice: { plain: { zero: 'تنبيهات', one: 'تنبيه واحد', two: 'تنبيهان', few: 'تنبيهات', many: 'تنبيهًا' } },
    graduate: { plain: { zero: 'خريجون', one: 'خريج واحد', two: 'خريجان', few: 'خريجين', many: 'خريجًا' } },
    duty: {
      plain: { zero: 'مهام', one: 'مهمة واحدة', two: 'مهمتان', few: 'مهام', many: 'مهمة' },
      assigned: { zero: 'مهام موزَّعة', one: 'مهمة موزَّعة واحدة', two: 'مهمتان موزَّعتان', few: 'مهام موزَّعة', many: 'مهمة موزَّعة' },
      unassigned: { zero: 'مهام بلا مسؤول', one: 'مهمة واحدة بلا مسؤول', two: 'مهمتان بلا مسؤول', few: 'مهام بلا مسؤول', many: 'مهمة بلا مسؤول' }
    }
  };

  /* الصيغة وحدها، بحسب موقع الرقم: صفر، واحد، مثنى، جمع (٣–١٠)، ومفرد منصوب (١١ فأكثر) */
  function phrase(value, key, state) {
    const group = PHRASES[key];
    if (!group) return '';
    const forms = group[state] || group.plain || Object.values(group)[0];
    if (!forms) return '';
    const n = Math.max(0, Math.trunc(Number(value) || 0));
    if (n === 1) return forms.one;
    if (n === 2) return forms.two;
    if (n <= 10) return forms.few;
    return forms.many;
  }

  /* عدّاد جاهز: { num, text } — الرقم يظهر للصفر وللثلاثة فأكثر، والصيغة وحدها للواحد والمثنى */
  function tile(value, key, state) {
    const n = Math.max(0, Math.trunc(Number(value) || 0));
    return { num: (n === 0 || n >= 3) ? number(n) : '', text: phrase(n, key, state) };
  }

  /* العدّ كلامًا داخل سطر: «20 خيارًا نشطًا»، «خياران نشطان»، «0 خيارات نشطة» */
  function count(value, key, state) {
    const parts = tile(value, key, state);
    if (!parts.text) return number(value);
    return parts.num ? `${parts.num} ${parts.text}` : parts.text;
  }

  /* العدّاد كـ HTML: رقم كبير وتحته الصيغة، أو الصيغة وحدها في مكان الرقم */
  function stat(value, key, state) {
    const parts = tile(value, key, state);
    if (!parts.text) return `<span class="num">${number(value)}</span>`;
    return parts.num
      ? `<span class="num">${parts.num}</span><span class="lbl">${parts.text}</span>`
      : `<span class="num">${parts.text}</span>`;
  }

  /* الرقم وحده بصيغة غربية، بلا فواصل */
  function number(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0';
    return String(Math.trunc(n));
  }

  /* الرقم ومعه الاسم: «ترم واحد»، «ترمان»، «3 ترام»، «11 ترمًا» */
  function label(value, noun) {
    const forms = NOUNS[noun];
    const n = Math.max(0, Math.trunc(Number(value) || 0));
    if (!forms) return number(n);
    if (n === 0) return forms.zero;
    if (n === 1) return forms.one;
    if (n === 2) return forms.two;
    if (n <= 10) return `${number(n)} ${forms.few}`;
    return `${number(n)} ${forms.many}`;
  }

  /* نسبة: الرقم الأيسر بلا اسم، والاسم مرة واحدة مع المجموع.
     «5 من 6 سياسات مسجَّلة» لا «5 سياسات من 6 سياسات مسجَّلة». */
  function ratio(value, total, nounKey) {
    const n = Math.max(0, Math.trunc(Number(value) || 0));
    return `${number(n)} من ${label(total, nounKey)}`;
  }

  /* اسم فقط في الصيغة الصحيحة، حين يكون الرقم مكتوبًا بجانبه في الشاشة */
  function noun(value, nounKey) {
    const text = label(value, nounKey);
    return text.replace(/^\d+\s+/, '');
  }

  return { label, noun, ratio, number, phrase, tile, count, stat, NOUNS, PHRASES };
})();
