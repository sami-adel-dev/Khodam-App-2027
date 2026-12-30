/* ============================================================
   منطق خطة تصفير الترمات — نقي، بلا Firestore وبلا صلاحيات.
   مفصول عن scripts/reset-terms.mjs حتى يُختبر وحده: الجرد مدخل، والخطة مخرج،
   والحذف نفسه في السكربت.
   ============================================================ */
/* معرّفا الترم اللي اتقالوا في الشاشة. أي معرّف تاني يُمرَّر بـ--terms */
export const DEFAULT_TERMS = ['batch:1790399856575', 'legacy:2026/2027'];

/* المجموعات اللي سجلاتها بتتشال مع الترم: كل واحدة فيها بيانات ترم أو نتائج.
   المجموعات اللي مش هنا (notifications, logs, changeRecords, auditLogs) تاريخ
   لا يُحذف — تُعرض في الجرد فقط. */
export const TERM_RECORD_COLLECTIONS = [
  'attendance', 'servants_attendance', 'evaluations', 'exams', 'examSchedules',
  'visitation_notes', 'spiritualDailyRecords', 'spiritualMonthlyNotes',
  'coursework', 'competitions', 'preparations', 'rankPublications',
  'termResultStatus', 'termSettings'
];

/* المجموعات اللي تخصّ الدارس نفسه (تُحذف في الوضع full فقط) */
export const STUDENT_COLLECTIONS = ['students', 'graduates'];

/* الحقول اللي بتحمل معرّف ترم — تُقرأ بالاسم قبل البحث العميق */
const TERM_FIELDS = ['termId', 'termIds', 'term', 'termKey', 'fromTermId', 'toTermId'];

/* ---------- أدوات نقية: تُختبر بلا قاعدة بيانات ---------- */
const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);

/* كل القيم النصية داخل مستند، مع مسارها */
export function stringValues(value, path = '', out = []) {
  if (typeof value === 'string') { out.push({ path, value }); return out; }
  if (Array.isArray(value)) { value.forEach((item, index) => stringValues(item, `${path}[${index}]`, out)); return out; }
  if (isPlainObject(value)) {
    Object.entries(value).forEach(([key, item]) => stringValues(item, path ? `${path}.${key}` : key, out));
  }
  return out;
}

/* هل المستند بيشير لمعرّف ترم؟ بالمعرّف نفسه أو بحقل ترم أو بقيمة جوه المستند */
export function referencesTerm(doc, terms) {
  const wanted = new Set(terms.map(String));
  if (wanted.has(String(doc.id))) return { hit: true, how: 'id' };
  for (const field of TERM_FIELDS) {
    const value = doc.data?.[field];
    const list = Array.isArray(value) ? value : [value];
    if (list.some(item => item !== undefined && wanted.has(String(item)))) return { hit: true, how: field };
  }
  const deep = stringValues(doc.data).find(item => wanted.has(String(item.value)));
  return deep ? { hit: true, how: deep.path } : { hit: false, how: '' };
}

/* كل معرّفات الترمات المذكورة في مستند — لاكتشاف اليتامى */
export function termIdsIn(doc) {
  const out = new Set();
  TERM_FIELDS.forEach(field => {
    const value = doc.data?.[field];
    (Array.isArray(value) ? value : [value]).forEach(item => {
      if (typeof item === 'string' && item.trim()) out.add(item.trim());
    });
  });
  return [...out];
}

/* الخطة: تُبنى من الجرد وحده، فتُختبر وتُعرض قبل أي كتابة.
   inventory = { settings, docs: [{path, collection, id, data}] } */
export function buildPlan(inventory, options = {}) {
  const authUsers = Array.isArray(options.authUsers) ? options.authUsers : [];
  const terms = (options.terms && options.terms.length ? options.terms : DEFAULT_TERMS).map(String);
  const mode = options.mode === 'full' ? 'full' : 'terms';
  const wipeStudents = mode === 'full' && options.wipeStudents === true;
  const docs = Array.isArray(inventory.docs) ? inventory.docs : [];
  const settings = inventory.settings || {};
  const catalog = Array.isArray(settings.termCatalog) ? settings.termCatalog : [];
  const knownTermIds = new Set(catalog.map(term => String(term?.id || '')).filter(Boolean));

  const plan = {
    terms, mode, wipeStudents,
    deleteDocs: [], reportOnly: [], students: [], authUids: [], orphans: [],
    settingsPatch: null, counts: {},
    /* المراحل كما طلبها سامي: (١) الترمات، (٢) إعدادات الترم وسياساته وسجلاته، (٣) الدارسون والاستيراد */
    stages: { terms: [], termSettings: [], records: [], students: [], import: [] },
    auth: { students: [], staff: [], unknown: [] },
    importReadiness: { existingStudentCodes: 0, collisionNote: '', accounts: 0 }
  };

  /* 1) مستندات السجلات الترمية */
  docs.forEach(doc => {
    const ref = referencesTerm(doc, terms);
    if (!ref.hit) return;
    const collection = String(doc.collection || '');
    const bucket = plan.counts[collection] || (plan.counts[collection] = { total: 0, deleting: 0 });
    bucket.total += 1;
    if (TERM_RECORD_COLLECTIONS.includes(collection)) {
      const entry = { path: doc.path, collection, id: doc.id, how: ref.how };
      plan.deleteDocs.push(entry);
      bucket.deleting += 1;
      (collection === 'termSettings' ? plan.stages.termSettings : plan.stages.records).push(entry);
      return;
    }
    if (STUDENT_COLLECTIONS.includes(collection)) {
      /* الدارس ما يتشالش مع الترم: نقرأ سجله ونقول هيفضل بإيه */
      const academicTerms = Array.isArray(doc.data?.academicTerms) ? doc.data.academicTerms : [];
      const kept = academicTerms.filter(row => row && !terms.includes(String(row.termId || '')));
      const dropped = academicTerms.filter(row => row && terms.includes(String(row.termId || '')));
      plan.students.push({
        id: doc.id, name: String(doc.data?.name || ''),
        uid: String(doc.data?.uid || ''),
        termsBefore: academicTerms.length,
        termsAfter: kept.length,
        dropped: dropped.map(row => String(row.termId || '')),
        keptTermIds: kept.map(row => String(row.termId || ''))
      });
      bucket.deleting += 0;
      return;
    }
    /* أي حاجة تانية فيها معرّف الترم: تُعرض للمراجعة ولا تُحذف */
    plan.reportOnly.push({ path: doc.path, collection, id: doc.id, how: ref.how });
  });

  /* 2) الوضع full: الدارسون وكل ما يتعلق بيهم */
  if (wipeStudents) {
    const studentIds = new Set(plan.students.map(item => String(item.id)));
    plan.students.forEach(item => { if (item.uid) plan.authUids.push(item.uid); });
    docs.forEach(doc => {
      const collection = String(doc.collection || '');
      const ownerId = String(doc.data?.studentId || doc.data?.student?.id || '');
      if (STUDENT_COLLECTIONS.includes(collection) && studentIds.has(String(doc.id))) {
        plan.deleteDocs.push({ path: doc.path, collection, id: doc.id, how: 'student' });
        return;
      }
      if (ownerId && studentIds.has(ownerId) && !plan.deleteDocs.some(row => row.path === doc.path)) {
        plan.deleteDocs.push({ path: doc.path, collection, id: doc.id, how: 'studentId' });
      }
    });
  }

  /* 3) settings/main: شيل الترمين من التقويم، ومن termIds في الدفعات فقط */
  const nextCatalog = catalog.filter(term => !terms.includes(String(term?.id || '')));
  const structure = isPlainObject(settings.academicStructure) ? settings.academicStructure : {};
  const batches = Array.isArray(structure.batches) ? structure.batches : [];
  const nextBatches = batches.map(batch => ({
    ...batch,
    termIds: (Array.isArray(batch?.termIds) ? batch.termIds : []).filter(id => !terms.includes(String(id)))
  }));
  plan.settingsPatch = {
    termCatalog: nextCatalog,
    academicStructure: { ...structure, batches: nextBatches },
    activeTermId: terms.includes(String(settings.activeTermId || '')) ? '' : String(settings.activeTermId || ''),
    before: {
      termCatalog: catalog.map(term => String(term?.id || '')),
      activeTermId: String(settings.activeTermId || ''),
      batchTerms: batches.map(batch => ({ id: String(batch?.id || ''), termIds: (batch?.termIds || []).map(String) }))
    },
    after: {
      termCatalog: nextCatalog.map(term => String(term?.id || '')),
      activeTermId: terms.includes(String(settings.activeTermId || '')) ? '' : String(settings.activeTermId || ''),
      batchTerms: nextBatches.map(batch => ({ id: String(batch?.id || ''), termIds: (batch?.termIds || []).map(String) }))
    }
  };

  /* المرحلة ١: الترمات نفسها */
  plan.stages.terms = [
    ...catalog.filter(term => terms.includes(String(term?.id || ''))).map(term => ({ kind: 'term', id: String(term.id), studyBook: String(term.studyBook || '') })),
    ...(terms.includes(String(settings.activeTermId || '')) ? [{ kind: 'activeTermId', id: String(settings.activeTermId) }] : []),
    ...batches
      .filter(batch => (Array.isArray(batch?.termIds) ? batch.termIds : []).some(id => terms.includes(String(id))))
      .map(batch => ({ kind: 'batchStrip', id: String(batch?.id || ''), removes: (batch.termIds || []).filter(id => terms.includes(String(id))) }))
  ];

  /* الحسابات: الدارس يُعرف بـuid المخزَّن في مستنده. غير الدارس لا يُلمس. */
  const studentUids = new Map();
  docs.forEach(doc => {
    if (!STUDENT_COLLECTIONS.includes(String(doc.collection || ''))) return;
    const uid = String(doc.data?.uid || '');
    if (uid) studentUids.set(uid, { uid, id: doc.id, name: String(doc.data?.name || '') });
  });
  authUsers.forEach(user => {
    const uid = String(user?.uid || '');
    const email = String(user?.email || '');
    if (!uid) return;
    if (studentUids.has(uid)) plan.auth.students.push({ uid, email, name: studentUids.get(uid).name });
    else if (email) plan.auth.staff.push({ uid, email });
    else plan.auth.unknown.push({ uid });
  });
  plan.importReadiness.existingStudentCodes = docs.filter(doc => STUDENT_COLLECTIONS.includes(String(doc.collection || '')) && doc.id).length;
  plan.importReadiness.accounts = plan.auth.students.length;
  plan.importReadiness.collisionNote = plan.wipeStudents
    ? 'الدارسون وحساباتهم بيتشالوا، فالاستيراد يدخل بكوده وإيميله بلا تعارض.'
    : 'الدارسون باقيين بكوداتهم: إعادة استيراد نفس الشيت هتُرفض بـ«الكود مستخدم بالفعل في قاعدة البيانات» لحد ما يتشالوا أو يتغيّر الكود.';

  plan.stages.students = plan.students.map(item => ({
    kind: 'student', id: item.id, name: item.name,
    termsBefore: item.termsBefore, termsAfter: item.termsAfter, dropped: item.dropped
  }));
  plan.stages.import = [{
    kind: 'import',
    existingCodes: plan.importReadiness.existingStudentCodes,
    studentAccounts: plan.importReadiness.accounts,
    note: plan.importReadiness.collisionNote
  }];

  /* 4) اليتامى: مستندات بتشير لترم مش موجود في التقويم ومش من الترمين */
  docs.forEach(doc => {
    termIdsIn(doc).forEach(id => {
      if (knownTermIds.has(id) || terms.includes(id)) return;
      plan.orphans.push({ path: doc.path, collection: String(doc.collection || ''), id: doc.id, missingTermId: id });
    });
  });

  return plan;
}

