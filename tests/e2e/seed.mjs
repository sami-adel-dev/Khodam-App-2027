/* بذرة المحاكي: الحسابات الخمسة التي يجب أن يخدمها الترم، وبياناتها الدنيا.
   تُكتب بتجاوز القواعد (Authorization: Bearer owner) — البذرة ليست تحت الاختبار،
   الاختبار يبدأ بعدها من شاشة الدخول. */
const PROJECT = process.env.E2E_PROJECT || 'khodam-prod-2027';
/* المنفذ يُقرأ عند كل نداء لا عند تحميل الملف: run.mjs يشغّل محاكيه على منفذ
   حر بعد التحميل، فقراءة ثابتة هنا تذهب إلى 8089 وتفشل بـECONNREFUSED. */
const fsPort = () => Number(process.env.E2E_FS_PORT || 8089);

const uidFor = email => 'uid_' + String(email).toLowerCase().replace(/[^a-z0-9]/g, '_');

export const ACCOUNTS = {
  priest: { email: 'priest@e2e.test', password: 'e2e-password', role: 'priest', name: 'الأب أنطونيوس', tab: 'admin' },
  amin: { email: 'amin@e2e.test', password: 'e2e-password', role: 'service_manager', name: 'أمين الخدمة', tab: 'admin' },
  asst: { email: 'asst@e2e.test', password: 'e2e-password', role: 'assistant_service_manager', name: 'الأمين المساعد', tab: 'admin' },
  servant: { email: 'servant@e2e.test', password: 'e2e-password', role: 'servant', name: 'الخادم مرقص', tab: 'servant' },
  student: { email: 'student@e2e.test', password: 'e2e-password', role: 'student', name: 'مينا عادل', tab: 'student' }
};

export const CLASS_IN = 'السنة الأولى';
export const CLASS_OUT = 'السنة الثانية';

async function put(path, data) {
  const url = `http://127.0.0.1:${fsPort()}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
  const body = {
    fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)]))
  };
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}

function toValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value && typeof value === 'object' && value.__timestamp) return { timestampValue: value.__timestamp };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } };
  if (typeof value === 'object') {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toValue(v)])) } };
  }
  return { stringValue: String(value) };
}

export async function readDoc(path) {
  const url = `http://127.0.0.1:${fsPort()}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
  const res = await fetch(url, { headers: { authorization: 'Bearer owner' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`read ${path}: ${res.status}`);
  return fromDoc(await res.json());
}

export async function readCollection(name) {
  const url = `http://127.0.0.1:${fsPort()}/v1/projects/${PROJECT}/databases/(default)/documents/${name}?pageSize=300`;
  const res = await fetch(url, { headers: { authorization: 'Bearer owner' } });
  if (!res.ok) return [];
  const json = await res.json();
  return (json.documents || []).map(d => ({ id: d.name.split('/').pop(), ...fromDoc(d) }));
}

function fromDoc(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = fromValue(v);
  return out;
}
function fromValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)]));
  return null;
}

/* رحلة تبديل القاعدة تحتاج حسابًا بدور مطور: تُرقّى حساب الأب الكاهن في
   المحاكي وحده، وبعد أن تنتهي الرحلات الأخرى، لأن دور dev يخرج من بعض مسارات
   الأب الكاهن. لا تُستدعى في أي رحلة أخرى. */
export async function promotePriestToDeveloper() {
  const p = uidFor(ACCOUNTS.priest.email);
  const url = `http://127.0.0.1:${fsPort()}/v1/projects/${PROJECT}/databases/(default)/documents/users/${p}?updateMask.fieldPaths=role`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: { role: { stringValue: 'dev' } } })
  });
  if (!res.ok) throw new Error(`promote priest: ${res.status} ${await res.text()}`);
  return p;
}

export async function seed() {
  const p = uidFor(ACCOUNTS.priest.email);
  const a = uidFor(ACCOUNTS.amin.email);
  const s = uidFor(ACCOUNTS.asst.email);
  const v = uidFor(ACCOUNTS.servant.email);
  const st = uidFor(ACCOUNTS.student.email);

  const staff = (uid, role, name, extra = {}) => ({
    uid, role, name, email: `${role}@e2e.test`, active: true, accountStatus: 'active', archived: false, ...extra
  });

  await put(`users/${p}`, { uid: p, role: 'priest', profileId: p, name: ACCOUNTS.priest.name, email: ACCOUNTS.priest.email, active: true, accountStatus: 'active' });
  await put(`priest/${p}`, staff(p, 'priest', ACCOUNTS.priest.name));

  await put(`users/${a}`, { uid: a, role: 'service_manager', profileId: a, name: ACCOUNTS.amin.name, email: ACCOUNTS.amin.email, active: true, accountStatus: 'active' });
  await put(`admins/${a}`, staff(a, 'service_manager', ACCOUNTS.amin.name, { accessScope: { mode: 'all', classes: ['الكل'], subjects: [] } }));

  await put(`users/${s}`, { uid: s, role: 'assistant_service_manager', profileId: s, name: ACCOUNTS.asst.name, email: ACCOUNTS.asst.email, active: true, accountStatus: 'active' });
  await put(`admins/${s}`, staff(s, 'assistant_service_manager', ACCOUNTS.asst.name, {
    classes: [CLASS_IN], classGroup: [CLASS_IN], accessScope: { mode: 'selected', classes: [CLASS_IN], subjects: [] }
  }));

  await put(`users/${v}`, { uid: v, role: 'servant', profileId: v, name: ACCOUNTS.servant.name, email: ACCOUNTS.servant.email, active: true, accountStatus: 'active' });
  await put(`servants/${v}`, {
    uid: v, code: 'SRV-001', role: 'servant', name: ACCOUNTS.servant.name, email: ACCOUNTS.servant.email,
    classes: [CLASS_IN], classGroup: [CLASS_IN], accessScope: { mode: 'selected', classes: [CLASS_IN], subjects: [] },
    active: true, accountStatus: 'active', archived: false
  });

  await put(`users/${st}`, { uid: st, role: 'student', profileId: 'STU-001', name: ACCOUNTS.student.name, email: ACCOUNTS.student.email, active: true, accountStatus: 'active' });
  await put('students/STU-001', {
    uid: st, code: 'STU-001', name: ACCOUNTS.student.name, email: ACCOUNTS.student.email,
    classGroup: CLASS_IN, batchYear: CLASS_IN, status: 'نشط', studyBook: 'الكتاب الأول',
    isGraduate: false, archived: false, phone: '01000000001'
  });
  /* دارس ثانٍ خارج نطاق الخادم والأمين المساعد: لقياس ما يُمنع لا ما يُسمح */
  await put('students/STU-002', {
    code: 'STU-002', name: 'بيشوي فايز', classGroup: CLASS_OUT, batchYear: CLASS_OUT,
    status: 'نشط', studyBook: 'الكتاب الأول', isGraduate: false, archived: false, phone: '01000000002'
  });

  /* إسقاط الصلاحيات الذي تكتبه الخدمة نفسها عند إنشاء الحساب (AccountProvisioning
     → AuthorizationEngine.projectForRules). بلا هذا المستند لا يقرأ الخادم ولا
     الأمين المساعد شيئًا: القواعد تقرأ الصلاحيات من authorizations/{uid} وحدها.
     الحسابان المزروعان هنا بلا تكليفات، فيأخذان أساس الدور: عرض لا كتابة. */
  const baseline = (resources, uid) => ({
    uid, ok: true, version: 3, computedAt: { __timestamp: new Date().toISOString() },
    permissions: Object.fromEntries(resources.map(resource => [resource, {
      windows: [{
        validFrom: { __timestamp: '1970-01-01T00:00:00Z' },
        validUntil: { __timestamp: '9999-12-31T23:59:59.999Z' },
        actions: { view: true }, subjects: [], classGroups: [], baseline: true, assignmentIds: []
      }]
    }]))
  });
  await put(`authorizations/${v}`, baseline(['students', 'attendance', 'grades', 'spiritualNotes', 'reports'], v));
  await put(`authorizations/${s}`, baseline(['students', 'servants', 'attendance', 'grades', 'spiritualNotes', 'curriculum', 'reports', 'system'], s));

  /* خادمان للمقارنة: واحد مسؤول عن كتاب واحد، وآخر عن كتابين (الثاني والرابع).
     نطاق الخادم في الشاشة الجديدة هو كتابه، فالعدّاد يُبنى من هذا الحقل. */
  const one = uidFor('servant.one@e2e.test');
  const two = uidFor('servant.two@e2e.test');
  const bookOne = { email: 'servant.one@e2e.test', password: 'e2e-password', role: 'servant', name: 'الخادم مينا', tab: 'servant' };
  const bookTwo = { email: 'servant.two@e2e.test', password: 'e2e-password', role: 'servant', name: 'الخادم بيشوي', tab: 'servant' };
  ACCOUNTS.servantOne = bookOne;
  ACCOUNTS.servantTwo = bookTwo;
  for (const [uid, account, books, code] of [[one, bookOne, ['الكتاب الأول'], 'AB56CD78'], [two, bookTwo, ['الكتاب الثاني', 'الكتاب الرابع'], 'AB90CD12']]) {
    await put(`users/${uid}`, { uid, role: 'servant', profileId: uid, name: account.name, email: account.email, active: true, accountStatus: 'active' });
    await put(`servants/${uid}`, {
      uid, code, role: 'servant', name: account.name, email: account.email,
      classes: books, classGroup: books, accessScope: { mode: 'selected', classes: books, subjects: [] },
      active: true, accountStatus: 'active', archived: false
    });
    await put(`authorizations/${uid}`, baseline(['students', 'attendance', 'grades', 'spiritualNotes', 'reports'], uid));
  }
  /* دارسون في كل كتاب، ليكون لكل عدّاد رقم حقيقي */
  const roster = [
    ['STU-101', 'مينا سمير', 'الكتاب الأول'], ['STU-102', 'مرقص فؤاد', 'الكتاب الأول'],
    ['STU-201', 'بيتر مجدي', 'الكتاب الثاني'], ['STU-202', 'يوحنا رافت', 'الكتاب الثاني'],
    ['STU-401', 'داود شريف', 'الكتاب الرابع']
  ];
  for (const [id, name, book] of roster) {
    await put(`students/${id}`, { id, code: id, name, classGroup: book, batchYear: book, studyBook: book, status: 'نشط', archived: false });
  }

  await put('settings/main', { academicYear: '2026 / 2027', currentTerm: 'الترم الأول', totalWeeks: 15, currentWeek: 1, totalEvaluations: 10 });

  return { uids: { priest: p, amin: a, asst: s, servant: v, student: st } };
}
