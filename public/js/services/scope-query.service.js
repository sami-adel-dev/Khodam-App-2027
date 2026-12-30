/* نطاق قراءة المجموعة — من التصريح إلى استعلام.
   القاعدة في firestore.rules تفحص حقول المستند نفسه، واستعلام «كل المجموعة»
   بلا شرط لا يمكن إثباته لها فترفضه كله: لا مستند واحد يمر، فتعود الشاشة من
   الكاش صفرًا وتقول «تعذر التحميل».
   هنا تُبنى الاستعلامات من نوافذ مستند التصريح نفسه (authorizations/{uid}):
   لكل نافذة سارية وفيها إجراء القراءة، شرط على الحقل الذي تفحصه القاعدة.
   النطاق هو الكتاب الدراسي: كتاب واحد، أو كتابا الترم، أو لا شيء = كل الكتب.
   والكتاب يُحسب من ترم السجل (book) أو من حقل الدارس (studyBook)، لا من سنة
   الدفعة: دارس السنة الأولى قد يدرس الكتاب الثاني، والعكس.
   الملف نقي: لا يلمس Firestore، فيُختبر وحده. */
const ScopeQuery = {
  /* المورد كما تسميه القاعدة، والحقل الذي يحمل الكتاب على مستنداته.
     classField: الحقل الذي تفحصه القاعدة كنطاق فصل — لا يُوضع إلا لمورد تشترط
     قاعدته الفصل في القراءة. الخريجون كذلك (قراءتهم تشترط الفصل والكتاب معًا)،
     أما ملف الدارس فقراءته تشترط الكتاب وحده، فلا قيد فصل في استعلامه. */
  SPECS: {
    students: { resource: 'students', bookField: 'currentBook' },
    graduates: { resource: 'students', bookField: 'currentBook', classField: 'classGroup' },
    attendance: { resource: 'attendance', bookField: 'book' },
    evaluations: { resource: 'grades', bookField: 'book', subjectField: 'subject' },
    exams: { resource: 'grades', bookField: 'book', subjectField: 'subject' },
    visitation_notes: { resource: 'spiritualNotes', bookField: 'book' },
    graduationRequests: { resource: 'students', bookField: 'book' }
  },
  /* حد Firestore لقيم in في استعلام واحد */
  IN_LIMIT: 30,
  MAX_QUERIES: 12,
  /* أدوار المشغّل في القاعدة: تُقرأ بلا شرط نطاق، ومسارها لا يتغير هنا */
  OPERATOR_ROLES: ['priest', 'dev', 'developer', 'admin', 'service_manager'],

  /* الطابع الزمني يصل من Firestore أو من كاش JSON أو من تاريخ محسوب: كل الأشكال تُقرأ.
     الفحص بالشكل لا بـinstanceof: تاريخ قادم من سياق آخر (أو من JSON) يفشل في instanceof
     فيُقرأ غيابًا، وتُسقط نافذة سارية بلا سبب. */
  toMillis(value) {
    if (value == null) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'object') {
      if (typeof value.toMillis === 'function') { try { return value.toMillis(); } catch (e) { return null; } }
      if (typeof value.getTime === 'function') {
        const time = value.getTime();
        return Number.isNaN(time) ? null : time;
      }
      const seconds = value.seconds ?? value._seconds;
      if (typeof seconds === 'number') {
        const nanos = value.nanoseconds ?? value._nanoseconds ?? 0;
        return seconds * 1000 + Math.floor(nanos / 1e6);
      }
    }
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? null : parsed;
    }
    return null;
  },

  /* المشغّل يقرأ كما كان: دوره في القاعدة يفتح المجموعة، فتضييق استعلامه
     كان سيخفي عنه ما يراه اليوم. غياب الدور يعني حسابًا عاديًا. */
  isOperator(profile) {
    if (!profile) return false;
    const role = String(profile.role || '').toLowerCase();
    if (!this.OPERATOR_ROLES.includes(role)) return false;
    if (profile.active === false) return false;
    const status = String(profile.accountStatus || '').toLowerCase();
    return !['suspended', 'archived', 'inactive', 'disabled'].includes(status);
  },

  /* النوافذ السارية الآن لهذا المورد وهذا الإجراء.
     القاعدة تشترط validFrom وvalidUntil طابعين زمنيين: نافذة بلا أحدهما
     لا تفتح شيئًا، فلا تُبنى لها قراءة. */
  windows(authDoc, resource, action, now = Date.now()) {
    const permissions = authDoc && authDoc.permissions;
    const entry = permissions && permissions[resource];
    const list = entry && entry.windows;
    if (!Array.isArray(list)) return [];
    return list.reduce((open, window) => {
      if (!window || typeof window !== 'object') return open;
      const from = this.toMillis(window.validFrom);
      const until = this.toMillis(window.validUntil);
      if (from === null || until === null) return open;
      if (now < from || now > until) return open;
      const actions = window.actions;
      if (!actions || actions[action] !== true) return open;
      open.push({
        subjects: Array.isArray(window.subjects) ? window.subjects.map(String).filter(Boolean) : [],
        classGroups: Array.isArray(window.classGroups) ? window.classGroups.map(String).filter(Boolean) : [],
        /* الكتاب الدراسي للتكليف: يُختار من كتب الترم الحالي، ويُثبت في الاستعلام */
        books: Array.isArray(window.books) ? window.books.map(String).filter(Boolean) : []
      });
      return open;
    }, []);
  },

  chunk(values, size = this.IN_LIMIT) {
    const out = [];
    for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size));
    return out;
  },

  /* خطط الاستعلام: كل خطة قائمة شروط [{ field, values }] تُوضع في query واحد.
     خطة بلا شروط = المجموعة كاملة، وهي جائزة فقط لنافذة بلا كتاب ولا مادة:
     القاعدة نفسها لا تفحص المستند حينها، فالإثبات تام. */
  plans(collectionName, windows) {
    const spec = this.SPECS[collectionName];
    if (!spec || !Array.isArray(windows) || windows.length === 0) return [];
    const plans = [];
    const seen = new Set();
    const add = constraints => {
      const key = JSON.stringify(constraints);
      if (seen.has(key)) return;
      seen.add(key);
      plans.push(constraints);
    };
    windows.forEach(window => {
      const constraints = [];
      const subjects = window.subjects || [];
      if (subjects.length) {
        /* نافذة مقيّدة بمادة: تُثبت بحقل المادة، ومورد بلا حقل مادة لا يُقرأ بها */
        if (!spec.subjectField) return;
        constraints.push({ field: spec.subjectField, values: subjects });
      }
      const books = window.books || [];
      if (books.length) constraints.push({ field: spec.bookField, values: books });
      /* نطاق الفصل: مورد تشترط قاعدته الفصل في القراءة (الخريجون) يُثبت الفصل
         بشرط على حقل المستند نفسه، وإلا رُفض الاستعلام كله ولو كان الكتاب مطابقًا. */
      const classGroups = window.classGroups || [];
      if (spec.classField && classGroups.length) constraints.push({ field: spec.classField, values: classGroups });
      add(constraints);
    });
    return plans.slice(0, this.MAX_QUERIES);
  },

  /* وصف مختصر يُكتب في الكونسول مع الفشل: أي شرط طُلب حتى يُعرف ما رُفض. */
  describe(plans) {
    return (Array.isArray(plans) ? plans : []).map(constraints =>
      constraints.length === 0
        ? 'كل المجموعة (نافذة بلا قيد)'
        : constraints.map(c => `${c.field} in [${c.values.join(', ')}]`).join(' + ')
    );
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = ScopeQuery;
