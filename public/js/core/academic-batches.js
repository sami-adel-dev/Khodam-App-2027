/* ============================================================
   الدفعة الأكاديمية: الكيان الذي يجمع أربعة ترمات وكتبها.
   الترم يبقى هو وحدة التشغيل (المنهج والسياسات والجدول)، والدفعة تجمعه
   بترتيبه: الأول ← الرابع، ولكل موضع كتابه من دورة الكتب.

   توافق خلفي كامل: لا ترحيل ولا كتابة. الترمات الموجودة اليوم مسطحة في
   settings.termCatalog وبلا حقل دفعة، فتُقرأ كدفعة مشتقة من عامها الدراسي.
   أول ما تُكتب دفعات صريحة في academicStructure.batches تُقرأ هي وحدها.
   ============================================================ */
const AcademicBatches = (() => {
  const SLOTS = 4;
  const POSITION_LABELS = { 1: 'الترم الأول', 2: 'الترم الثاني', 3: 'الترم الثالث', 4: 'الترم الرابع' };

  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const structure = () => {
    const value = settings().academicStructure;
    return (value && typeof value === 'object') ? value : {};
  };
  const catalog = () => (Array.isArray(settings().termCatalog) ? settings().termCatalog.filter(term => term && term.id) : []);
  const termById = id => catalog().find(term => String(term.id) === String(id)) || null;
  const startOf = term => String(term?.startDate || '9999-12-31');

  /* اسم الدفعة من عامها: «2026 / 2027» أو العام كما كُتب */
  function nameFromYear(academicYear) {
    const text = String(academicYear || '').trim();
    return text || 'غير محددة';
  }

  function normalize(input = {}) {
    const termIds = Array.isArray(input.termIds) ? input.termIds.map(value => String(value || '')).filter(Boolean).slice(0, SLOTS) : [];
    return {
      id: String(input.id || ''),
      name: String(input.name || nameFromYear(input.academicYear)),
      academicYear: String(input.academicYear || ''),
      startYear: Number.isFinite(Number(input.startYear)) ? Number(input.startYear) : null,
      endYear: Number.isFinite(Number(input.endYear)) ? Number(input.endYear) : null,
      cycleId: String(input.cycleId || ''),
      status: String(input.status || 'active'),
      termIds,
      derived: Boolean(input.derived)
    };
  }

  /* دفعة مشتقة من الترمات المسطحة: تجميع بعامها الدراسي، مرتّبة بتاريخ البداية.
     لا تُكتب ولا تُحفظ، وتُعرَف بـ«مشتقة» حتى لا تُخلط بدفعة حقيقية.
     الترم اللي دخل في دفعة صريحة ما بيتكررش في مشتقة: المشتقة بتغطي اللي فاضل بس. */
  function derivedBatches(explicit = []) {
    const taken = new Set();
    explicit.forEach(batch => batch.termIds.forEach(id => taken.add(String(id))));
    const usedIds = new Set(explicit.map(batch => String(batch.id)));
    const groups = new Map();
    catalog().forEach(term => {
      if (taken.has(String(term.id))) return;
      const key = String(term.academicYear || '').trim() || 'غير محددة';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(term);
    });
    return [...groups.entries()]
      .filter(([year]) => !usedIds.has(`legacy:${year}`))
      .map(([year, terms]) => normalize({
        id: `legacy:${year}`,
        name: nameFromYear(year),
        academicYear: year === 'غير محددة' ? '' : year,
        termIds: terms.slice().sort((a, b) => startOf(a).localeCompare(startOf(b))).map(term => String(term.id)),
        derived: true
      }));
  }

  /* الدفعات: الصريحة أولًا، ثم المشتقة لكل عام لسه مش مغطّى.
     دفعة صريحة فاضية ما تخفيش ترمات التقويم: المشتقة بتظهر جنبها. */
  function list() {
    const explicit = (Array.isArray(structure().batches) ? structure().batches : [])
      .filter(item => item && item.id)
      .map(normalize);
    return [...explicit, ...derivedBatches(explicit)];
  }

  /* الترمات اللي مش داخلة في أي دفعة صريحة: تُعرض في الشاشة بدل صفر صامت */
  function unattached() {
    const taken = new Set();
    (Array.isArray(structure().batches) ? structure().batches : [])
      .filter(item => item && item.id)
      .forEach(batch => (Array.isArray(batch.termIds) ? batch.termIds : []).forEach(id => taken.add(String(id))));
    return catalog().filter(term => !taken.has(String(term.id)));
  }

  const byId = id => list().find(batch => String(batch.id) === String(id)) || null;

  /* دفعة الترم: من قائمة الترمات في الدفعة، وإلا من عام الترم نفسه */
  function ofTerm(termId) {
    const id = String(termId || '');
    if (!id) return null;
    const owning = list().find(batch => batch.termIds.some(value => String(value) === id));
    if (owning) return owning;
    const term = termById(id);
    return term ? list().find(batch => !batch.derived && String(batch.academicYear) === String(term.academicYear || '')) || null : null;
  }

  function termsOf(batchId) {
    const batch = byId(batchId);
    if (!batch) return [];
    return batch.termIds.map(termById).filter(Boolean);
  }

  /* موضع الترم داخل دفعته: ١ إلى ٤، أو ٠ إن لم يكن في دفعة */
  function termPosition(termId) {
    const batch = ofTerm(termId);
    if (!batch) return 0;
    const index = batch.termIds.findIndex(value => String(value) === String(termId));
    return index >= 0 ? index + 1 : 0;
  }

  /* دورة الكتب المرتبطة بالدفعة، وكتبها. بلا دورة: الكتب المسموحة للموضع. */
  function cycleOf(batchId) {
    const batch = byId(batchId);
    if (!batch || !batch.cycleId) return null;
    const cycles = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.bookCycles === 'function')
      ? SystemConfig.bookCycles() : [];
    return (Array.isArray(cycles) ? cycles : []).find(cycle => String(cycle.id) === String(batch.cycleId)) || null;
  }

  function booksOf(batchId) {
    const cycle = cycleOf(batchId);
    if (cycle && Array.isArray(cycle.books) && cycle.books.length) return cycle.books.slice();
    const allowed = (typeof TERM_ALLOWED_BOOKS !== 'undefined') ? TERM_ALLOWED_BOOKS : null;
    if (!allowed) return [];
    return [1, 2, 3, 4].map(position => (allowed[position] || [])[0]).filter(Boolean);
  }

  /* كتاب موضع معيّن في الدفعة */
  function bookForSlot(batchId, position) {
    const books = booksOf(batchId);
    const index = Math.max(0, Math.min(SLOTS, Number(position) || 1) - 1);
    return books[index] || '';
  }

  /* فحص دفعة قبل حفظها: أربعة مواضع كحد أقصى، لا ترم في دفعتين، وتواريخ لا تتعارض */
  function validate(input = {}) {
    const batch = normalize(input);
    const errors = [];
    if (!batch.name || batch.name === 'غير محددة') errors.push('اسم الدفعة مطلوب.');
    if (!batch.termIds.length) errors.push('الدفعة تحتاج ترمًا واحدًا على الأقل.');
    if (batch.termIds.length > SLOTS) errors.push(`الدفعة تحمل ${SLOTS} ترمات كحد أقصى.`);
    if (new Set(batch.termIds).size !== batch.termIds.length) errors.push('الترم مكرر داخل الدفعة.');
    const others = list().filter(item => !item.derived && String(item.id) !== String(batch.id));
    batch.termIds.forEach(termId => {
      if (!termById(termId)) errors.push(`الترم ${termId} غير موجود في تقويم الترمات.`);
      const taken = others.find(item => item.termIds.some(value => String(value) === String(termId)));
      if (taken) errors.push(`الترم ${termId} مسجَّل في دفعة أخرى (${taken.name}).`);
    });
    const ordered = batch.termIds.map(termById).filter(Boolean);
    for (let i = 1; i < ordered.length; i += 1) {
      const previous = ordered[i - 1];
      const current = ordered[i];
      if (previous.endDate && current.startDate && String(current.startDate) < String(previous.endDate)) {
        errors.push(`مواعيد الترمين ${previous.id} و${current.id} متعارضة.`);
      }
    }
    if (batch.cycleId && !cycleOf(batch.id)) {
      const cycles = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.bookCycles === 'function') ? SystemConfig.bookCycles() : [];
      if (!(Array.isArray(cycles) ? cycles : []).some(cycle => String(cycle.id) === String(batch.cycleId))) {
        errors.push(`دورة الكتب ${batch.cycleId} غير معروفة.`);
      }
    }
    return { ok: errors.length === 0, errors, batch };
  }

  /* إضافة دفعة أو تحديثها في قائمة: دالة نقية، والكتابة تبقى على شاشة الإعدادات */
  function withBatch(batches, input) {
    /* المشتقة لا تُحفظ أبدًا: تُشال من القائمة قبل الكتابة حتى لو جت من list() */
    const batch = { ...normalize(input), derived: false };
    const rest = (Array.isArray(batches) ? batches : []).filter(item => item && !item.derived && String(item.id) !== String(batch.id));
    return [...rest, batch];
  }

  /* حذف دفعة من القائمة المحفوظة: دالة نقية. الدفعة تجميع لا وعاء بيانات:
     حذفها لا يمسّ ترماتها في التقويم ولا سجلّ أي دارس، لكنه يفرّق الترمات
     فترجع تظهر في دفعة مشتقة. المشتقة نفسها لا تدخل القائمة المحفوظة أصلًا. */
  function withoutBatch(batches, batchId) {
    const id = String(batchId || '');
    return (Array.isArray(batches) ? batches : []).filter(item => item && !item.derived && String(item.id) !== id);
  }

  /* أسباب منع الحذف. الممنوع ثلاثة، وكلها تُقال للمستخدم بجملتها:
     دفعة مشتقة (مافيش وثيقة تتحذف)، ودفعة تحمل الترم الجاري أو سنة عليها
     دارسون ومفيش دفعة تانية بنفس السنة (فيسقطوا من أي دفعة). */
  function removalBlockers(batchId, options = {}) {
    const batch = byId(batchId);
    if (!batch) return ['الدفعة غير موجودة'];
    const reasons = [];
    if (batch.derived) {
      reasons.push('دفعة مشتقة — بتتحسب من ترمات التقويم ومفيش وثيقة تتحذف. اربط ترماتها بدفعة صريحة من «تعديل»، أو احذف الترم الزيادة من تقويم الترمات.');
      return reasons;
    }
    const year = String(batch.academicYear || '').trim();
    const students = Array.isArray(options.students) ? options.students : [];
    const studentYear = typeof options.studentYear === 'function' ? options.studentYear : () => '';
    const onYear = year ? students.filter(student => String(studentYear(student) || '').trim() === year) : [];
    const runningId = String(options.runningTermId || '');
    const holdsRunning = Boolean(runningId) && batch.termIds.some(id => String(id) === runningId);
    const sameYear = list().filter(item => !item.derived && String(item.id) !== String(batch.id)
      && String(item.academicYear || '').trim() === year);
    if (year && (onYear.length || holdsRunning) && !sameYear.length) {
      const what = [];
      if (onYear.length) what.push(`دارسون على سنة ${year} (${onYear.length})`);
      if (holdsRunning) what.push('الترم الجاري');
      reasons.push(`عليها ${what.join(' و')}، ومفيش دفعة تانية بنفس السنة — أضف الدفعة الصح قبل حذفها.`);
    }
    return reasons;
  }

  /* ملخص للشاشات: عدد الدفعات والترمات، وما ينقص دفعة بعينها */
  function summary() {
    const batches = list();
    return {
      count: batches.length,
      derived: batches.every(batch => batch.derived),
      terms: batches.reduce((total, batch) => total + batch.termIds.length, 0),
      batches
    };
  }

  return {
    SLOTS, POSITION_LABELS,
    list, byId, ofTerm, termsOf, termPosition, cycleOf, booksOf, bookForSlot,
    normalize, validate, withBatch, withoutBatch, removalBlockers, summary, nameFromYear, derivedBatches, unattached
  };
})();
