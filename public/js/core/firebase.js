import { initializeApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, collection, doc, query, where, orderBy, limit, getDocs, getDocsFromServer, getDoc, getDocFromServer, setDoc, addDoc, updateDoc, onSnapshot, serverTimestamp, Timestamp, writeBatch, runTransaction, waitForPendingWrites } from "firebase/firestore";
import { getAuth, connectAuthEmulator, initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, deleteUser, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";
import { getAnalytics, isSupported } from "firebase/analytics";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import {
  firebaseConfig, firebaseConfigSourceLabel, BUNDLED_FIREBASE_CONFIG,
  saveStoredFirebaseConfig, restorePreviousFirebaseConfig, clearStoredFirebaseConfig,
  readStoredFirebaseConfig, isValidFirebaseConfig, FIREBASE_CONFIG_KEY,
  readRestoreMarker, clearRestoreMarker, FIREBASE_RESTORE_MARKER_KEY,
  exportFirebaseConfigPayload, parseImportedFirebaseConfig, FIREBASE_EXPORT_TYPE
} from './config.js';

/* الإعداد الفعّال يُعرَّض للشاشات: لوحة المطور تقرأ منه على أي مشروع هي شغالة.
   إعداد الويب ليس سرًا (مدمج في الحزمة أصلًا)، والبديل كان الشاشة تعرض رقمًا
   ثابتًا من الكود بدل الحقيقة. */
if (typeof window !== 'undefined') {
  window.firebaseConfig = firebaseConfig;
  window.firebaseConfigSource = firebaseConfigSourceLabel();
  window.firebaseBundledConfig = BUNDLED_FIREBASE_CONFIG;
  /* حفظ وقراءة إعداد الجهاز: الشاشات كلاسيكية، والموديول لا يُرى منها */
  window.FirebaseConfigStore = {
    save: saveStoredFirebaseConfig,
    restorePrevious: restorePreviousFirebaseConfig,
    clear: clearStoredFirebaseConfig,
    read: readStoredFirebaseConfig,
    isValid: isValidFirebaseConfig,
    key: FIREBASE_CONFIG_KEY,
    readRestoreMarker,
    clearRestoreMarker,
    restoreMarkerKey: FIREBASE_RESTORE_MARKER_KEY,
    exportPayload: exportFirebaseConfigPayload,
    parseImport: parseImportedFirebaseConfig,
    exportType: FIREBASE_EXPORT_TYPE
  };
}

const firebaseApp = initializeApp(firebaseConfig);
const appCheck = firebaseConfig.appCheckSiteKey
  ? initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaV3Provider(firebaseConfig.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    })
  : null;

/* ذاكرة محلية دائمة: الكتابة (مثل طلب الاعتماد) تُحفظ على الجهاز وتُرسل عند عودة الاتصال،
   فلا يضيع الطلب إذا أُغلق التبويب أو انقطع الاتصال في منتصف الإرسال. */
let db;
/* شبكات كثيرة تُسقط التدفق الطويل (WebChannel) فتعلن المكتبة «تعذّر الوصول إلى
   Firestore» وتعمل بلا اتصال، بينما طلبات HTTPS القصيرة تمرّ على الشبكة نفسها.
   long-polling يستعمل طلبات قصيرة بدل التدفق، فيبقى الاتصال حيًّا. و
   experimentalForceLongPolling تُلغي experimentalAutoDetectLongPolling (لا
   يُجمعان)، فهي بديلها هنا لا إضافة عليها. */
try {
  db = initializeFirestore(firebaseApp, {
    experimentalForceLongPolling: true,
    useFetchStreams: false,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch (_) {
  db = initializeFirestore(firebaseApp, {
    experimentalForceLongPolling: true,
    useFetchStreams: false
  });
}
const auth = getAuth(firebaseApp);
const accountRegistrationApp = initializeApp(firebaseConfig, 'account-registration');
const accountRegistrationAppCheck = firebaseConfig.appCheckSiteKey
  ? initializeAppCheck(accountRegistrationApp, {
      provider: new ReCaptchaV3Provider(firebaseConfig.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    })
  : null;
const accountRegistrationAuth = initializeAuth(accountRegistrationApp, {
  persistence: inMemoryPersistence
});
isSupported().then(supported => { if (supported) getAnalytics(firebaseApp); }).catch(() => {});

// The secondary in-memory Auth instance creates a user's credentials without
// replacing the signed-in administrator's session. Firestore still authorizes
// account/profile writes against the administrator's primary session.
async function provisionManagedAccount() {
  throw new Error('استخدم AccountProvisioning.createAccount لإضافة الحساب من الشاشة.');
}

/* وضع الاختبار المحلي: ?emu=1 يوجّه المصادقة وFirestore إلى المحاكيين على الجهاز.
   لا أثر له في أي رابط بلا العلامة، فلا يمسّ المنشور. */
const usingEmulators = typeof location !== 'undefined' && /[?&]emu=1\b/.test(location.search);
/* نسخة المصادقة الثانية (إضافة الحسابات) كانت تُترك على مشروع Firebase الحقيقي
   حتى في وضع المحاكي: كل اختبار لإضافة حساب كان ينشئ مستخدمًا حقيقيًا في مشروع
   الإنتاج. تُوجَّه الآن مع الأولى، وتُعلَن حالته في علم يقرأه مسار الإضافة. */
let accountRegistrationEmulated = false;
if (usingEmulators) {
  try { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); } catch (e) { console.warn('auth emulator', e); }
  try {
    connectAuthEmulator(accountRegistrationAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
    accountRegistrationEmulated = true;
  } catch (e) { console.warn('account registration auth emulator', e); }
  const emuPorts = new URLSearchParams(location.search);
  try { connectFirestoreEmulator(db, '127.0.0.1', Number(emuPorts.get('fs')) || 8080); } catch (e) { console.warn('firestore emulator', e); }
}

Object.assign(globalThis, {
  firebaseConfig, firebaseApp, db, auth, accountRegistrationAuth, accountRegistrationEmulated,
  usingEmulators, appCheck,
  accountRegistrationAppCheck, provisionManagedAccount,
  collection, doc, query, where, orderBy, limit, getDocs, getDocsFromServer, getDoc, getDocFromServer, setDoc, addDoc, updateDoc,
  onSnapshot, serverTimestamp, Timestamp, writeBatch, runTransaction, waitForPendingWrites,
  createUserWithEmailAndPassword, deleteUser, signInWithEmailAndPassword,
  sendPasswordResetEmail, signOut, onAuthStateChanged,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider
});
