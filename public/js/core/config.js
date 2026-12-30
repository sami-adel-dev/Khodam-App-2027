/* إعداد Firebase: المدمج مع الإصدار، أو إعداد مشروع آخر محفوظ على هذا الجهاز.

   القراءة متزامنة من localStorage وليست من Firestore، لسببين:
   ١. core/firebase.js ينادي initializeApp عند تحميل الموديول، فما فيش فرصة
      لانتظار شبكة أو IndexedDB قبل التهيئة.
   ٢. لو الإعداد محفوظ في القاعدة اللي بنبدّلها، أول ما نتحول للجديدة نقفل
      الباب على نفسنا: الإعداد القديم في قاعدة سيناها، ومش عارفين نرجع.

   التبديل على الجهاز اللي عمله فقط، وبيحتاج reload لأن initializeApp بيتنادى
   مرة واحدة. */

/* المدمج مع الإصدار: يُستخدم في كل جهاز لم يُضبط يدويًا، وهو ما يعمل عليه
   النظام المنشور اليوم. */
export const BUNDLED_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAH8SjVqMXtuCUo7qUlWCF38reN33vVetE",
  authDomain: "khodam-prod-2027.firebaseapp.com",
  projectId: "khodam-prod-2027",
  storageBucket: "khodam-prod-2027.firebasestorage.app",
  messagingSenderId: "268412922358",
  appId: "1:268412922358:web:68fa299a877c38b5a73fd7",
  measurementId: "G-E68CB1MHW9"
};

/* مفتاح واحد على الجهاز: الإعداد الحالي، مين كتبه وامتى، والإعداد اللي قبله */
export const FIREBASE_CONFIG_KEY = 'khodam.firebaseConfig.v1';

/* علامة رجوع: الرجوع من شاشة الدخول لا يجد جلسة على القاعدة التي يتركها، فلا
   يمكنه كتابة سجل تدقيق فيها. تُكتب العلامة هنا، وأول جلسة ناجحة على القاعدة
   التي رجع إليها تُفرّغها وتكتب السجل. */
export const FIREBASE_RESTORE_MARKER_KEY = 'khodam.firebaseRestore.pending';

const REQUIRED_FIELDS = ['apiKey', 'authDomain', 'projectId', 'appId'];

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (_) {
    return null;
  }
}

/* إعداد صالح يعني الحقول الأربعة موجودة، وprojectId بشكل مشروع Firebase.
   الإعداد الناقص لا يُستخدم أبدًا: التهيئة بإعداد ناقص تعطي شاشة بيضاء بلا
   رسالة، وهذا أسوأ من الرجوع للمدمج. */
export function isValidFirebaseConfig(config) {
  if (!config || typeof config !== 'object') return false;
  if (!REQUIRED_FIELDS.every(field => String(config[field] || '').trim())) return false;
  return /^[a-z0-9][a-z0-9-]{2,}$/.test(String(config.projectId).trim());
}

function normalizeConfig(config) {
  const clean = {};
  Object.keys(config || {}).forEach(key => {
    const value = config[key];
    if (value === null || value === undefined) return;
    clean[key] = String(value).trim();
  });
  return clean;
}

/* المحفوظ على الجهاز كما هو، أو null. الفشل في القراءة أو التحليل يعني «مفيش
   إعداد محفوظ»، ولا يُسقط النظام: المدمج يبقى موجودًا. */
export function readStoredFirebaseConfig() {
  const store = storage();
  if (!store) return null;
  let raw = null;
  try { raw = store.getItem(FIREBASE_CONFIG_KEY); } catch (_) { return null; }
  if (!raw) return null;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (_) { return null; }
  if (!parsed || typeof parsed !== 'object') return null;
  if (!isValidFirebaseConfig(parsed.config)) return null;
  return {
    config: normalizeConfig(parsed.config),
    savedAt: String(parsed.savedAt || ''),
    savedBy: String(parsed.savedBy || ''),
    previous: isValidFirebaseConfig(parsed.previous) ? normalizeConfig(parsed.previous) : null
  };
}

/* الحكم الوحيد: الإعداد المحفوظ إن كان صالحًا، وإلا المدمج */
export function resolveFirebaseConfig() {
  const stored = readStoredFirebaseConfig();
  return stored ? { ...stored.config } : { ...BUNDLED_FIREBASE_CONFIG };
}

/* مصدر الإعداد كما يُقرأ على الشاشة: جهاز هذا أم الإصدار */
export function firebaseConfigSourceLabel() {
  return readStoredFirebaseConfig() ? 'محفوظ على هذا الجهاز' : 'مدمج مع الإصدار';
}

/* حفظ إعداد جديد مع الاحتفاظ بالسابق للرجوع. لا يمسّ القاعدة ولا يبدّل شيئًا
   الآن: التبديل يحصل بـreload بعد الحفظ. */
export function saveStoredFirebaseConfig(config, { savedBy = '' } = {}) {
  const store = storage();
  if (!store) throw new Error('لا يمكن الحفظ: تخزين الجهاز غير متاح');
  const clean = normalizeConfig(config);
  if (!isValidFirebaseConfig(clean)) throw new Error('إعداد المشروع غير مكتمل: apiKey وauthDomain وprojectId وappId مطلوبة');
  const current = resolveFirebaseConfig();
  const payload = {
    config: clean,
    savedAt: new Date().toISOString(),
    savedBy: String(savedBy || ''),
    previous: isValidFirebaseConfig(current) ? normalizeConfig(current) : null
  };
  store.setItem(FIREBASE_CONFIG_KEY, JSON.stringify(payload));
  return payload;
}

/* الرجوع: يُمسح المحفوظ فيرجع المدمج، أو يُستعاد الإعداد السابق إن وُجد */
export function restorePreviousFirebaseConfig() {
  const store = storage();
  if (!store) return null;
  const stored = readStoredFirebaseConfig();
  /* الرجوع إلى المشروع المدمج نفسه = مسح الإعداد المحفوظ، لا حفظ نسخة مطابقة:
     الجهاز يرجع لحالته الطبيعية بلا «إعداد محفوظ» يشاور على نفس المشروع */
  if (stored && stored.previous && String(stored.previous.projectId) === String(BUNDLED_FIREBASE_CONFIG.projectId)) {
    writeRestoreMarker(stored.config?.projectId, BUNDLED_FIREBASE_CONFIG.projectId, 'restore');
    clearStoredFirebaseConfig();
    return null;
  }
  if (stored && stored.previous) {
    writeRestoreMarker(stored.config?.projectId, stored.previous.projectId, 'restore');
    const payload = {
      config: stored.previous,
      savedAt: new Date().toISOString(),
      savedBy: 'رجوع للإعداد السابق',
      previous: null
    };
    store.setItem(FIREBASE_CONFIG_KEY, JSON.stringify(payload));
    return payload;
  }
  clearStoredFirebaseConfig();
  return null;
}

/* تصدير إعداد هذا الجهاز لملف، واستيراده على جهاز آخر.
   الملف يحمل إعداد الويب فقط: apiKey وauthDomain وprojectId وappId وباقي
   الحقول العامة. لا مفاتيح خدمة ولا أسرار: إعداد الويب مدمج في كل صفحة
   يفتحها أي زائر للنظام، والحماية في قواعد Firestore والمصادقة لا فيه. */
export const FIREBASE_EXPORT_TYPE = 'khodam-firebase-config';

export function exportFirebaseConfigPayload({ exportedBy = '' } = {}) {
  const stored = readStoredFirebaseConfig();
  const config = stored ? stored.config : { ...BUNDLED_FIREBASE_CONFIG };
  return JSON.stringify({
    type: FIREBASE_EXPORT_TYPE,
    version: 1,
    projectId: String(config.projectId || ''),
    exportedAt: new Date().toISOString(),
    exportedBy: String(exportedBy || ''),
    config
  }, null, 2);
}

/* قراءة ملف مستورد: يرفض ما ليس من نوعه، وما ينقصه حقل، وما معرّف مشروعه
   غير صالح. لا يثق في الملف: كل حقل يُفحص قبل أن يصل إلى الشاشة. */
export function parseImportedFirebaseConfig(text) {
  let parsed = null;
  try { parsed = JSON.parse(String(text || '')); } catch (_) {
    return { ok: false, error: 'الملف ليس JSON صالحًا' };
  }
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'الملف لا يحتوي إعدادًا' };
  if (parsed.type !== FIREBASE_EXPORT_TYPE) return { ok: false, error: 'الملف ليس ملف إعداد قاعدة بيانات من هذا النظام' };
  const config = normalizeConfig(parsed.config || {});
  if (!isValidFirebaseConfig(config)) return { ok: false, error: 'الإعداد داخل الملف ناقص أو معرّف المشروع غير صالح' };
  return {
    ok: true,
    config,
    meta: {
      projectId: String(config.projectId || ''),
      exportedAt: String(parsed.exportedAt || ''),
      exportedBy: String(parsed.exportedBy || '')
    }
  };
}

export function readRestoreMarker() {
  const store = storage();
  if (!store) return null;
  let raw = null;
  try { raw = store.getItem(FIREBASE_RESTORE_MARKER_KEY); } catch (_) { return null; }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) { return null; }
}

export function clearRestoreMarker() {
  const store = storage();
  if (!store) return;
  try { store.removeItem(FIREBASE_RESTORE_MARKER_KEY); } catch (_) {}
}

function writeRestoreMarker(from, to, source) {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(FIREBASE_RESTORE_MARKER_KEY, JSON.stringify({
      from: String(from || ''),
      to: String(to || ''),
      source: String(source || ''),
      at: new Date().toISOString()
    }));
  } catch (_) {}
}

export function clearStoredFirebaseConfig() {
  const store = storage();
  if (!store) return;
  try { store.removeItem(FIREBASE_CONFIG_KEY); } catch (_) {}
}

export const firebaseConfig = resolveFirebaseConfig();
