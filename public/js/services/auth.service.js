const AuthManager = {
  currentUid: null, ready: false,
  async init() {
    return new Promise((resolve) => {
      onAuthStateChanged(auth, async (user) => {
        if (user) this.currentUid = user.uid;
        else this.currentUid = null;
        this.ready = true;
        resolve(this.currentUid);
      });
    });
  },
  async resolveUserProfile(uid, profile) {
    if (!uid || !profile) return null;
    const role = profile.role;
    const profileId = profile.profileId || uid;
    let specialized = null;
    try {
      if (['dev', 'developer'].includes(role)) {
        const devLower = await getDoc(doc(db, 'dev', uid));
        if (devLower.exists()) specialized = { id: devLower.id, ...devLower.data(), collectionName: 'dev' };
        else {
          const devUpper = await getDoc(doc(db, 'DEV', uid));
          if (devUpper.exists()) specialized = { id: devUpper.id, ...devUpper.data(), collectionName: 'DEV' };
        }
      } else if (role === 'priest') {
        const pSnap = await getDoc(doc(db, COLLECTIONS.PRIESTS, uid));
        if (pSnap.exists()) specialized = { id: pSnap.id, ...pSnap.data(), collectionName: COLLECTIONS.PRIESTS };
        else {
          const aSnap = await getDoc(doc(db, COLLECTIONS.ADMINS, uid));
          if (aSnap.exists()) specialized = { id: aSnap.id, ...aSnap.data(), collectionName: COLLECTIONS.ADMINS };
        }
      } else if (['service_manager', 'assistant_service_manager', 'admin'].includes(role)) {
        const aSnap = await getDoc(doc(db, COLLECTIONS.ADMINS, uid));
        if (aSnap.exists()) specialized = { id: aSnap.id, ...aSnap.data(), collectionName: COLLECTIONS.ADMINS };
      } else if (role === 'servant') {
        const sSnap = await getDoc(doc(db, COLLECTIONS.SERVANTS, profileId));
        if (sSnap.exists()) specialized = { id: sSnap.id, ...sSnap.data(), collectionName: COLLECTIONS.SERVANTS };
      } else if (['student', 'graduate'].includes(role)) {
        const stSnap = await getDoc(doc(db, COLLECTIONS.STUDENTS, profileId));
        if (stSnap.exists()) specialized = { id: stSnap.id, ...stSnap.data(), collectionName: COLLECTIONS.STUDENTS };
        else {
          const gSnap = await getDoc(doc(db, COLLECTIONS.GRADUATES, profileId));
          if (gSnap.exists()) specialized = { id: gSnap.id, ...gSnap.data(), collectionName: COLLECTIONS.GRADUATES };
        }
      }
    } catch (err) {
      console.warn('تعذر جلب السجل التفصيلي للمستخدم:', err);
    }
    return {
      ...profile,
      ...(specialized || {}),
      uid,
      id: specialized?.id || profileId || uid,
      role: specialized?.role || role,
      name: specialized?.name || profile.name
    };
  }
};

const ConnectionState = {
  isOnline: true,
  /* جهاز متصل بالشبكة لا يعني أن قاعدة البيانات تُقرأ: مانع أو مهلة تجعل كل قراءة تفشل
     والشبكة سليمة. الحالتان مفصولتان حتى لا يقول الشريط «متصل» وكل شيء فارغ. */
  readFailed: false,
  readFailedAt: null,
  init() { window.addEventListener('online', () => this.update(true)); window.addEventListener('offline', () => this.update(false)); this.update(navigator.onLine); },
  markReadFailure() {
    this.readFailed = true;
    this.readFailedAt = new Date().toISOString();
    this.paint();
  },
  markReadSuccess() { this.readFailed = false; this.readFailedAt = null; this.paint(); },
  update(online) {
    this.isOnline = online;
    if (!online) this.readFailed = false;
    this.paint();
  },
  paint() {
    const badge = document.getElementById('fbStatus');
    if (!badge) return;
    if (!this.isOnline) {
      badge.className = 'fb-status offline';
      badge.textContent = '🔴 غير متصل';
      return;
    }
    if (this.readFailed) {
      badge.className = 'fb-status offline';
      badge.textContent = '🔴 تعذر الوصول إلى قاعدة البيانات';
      return;
    }
    badge.className = 'fb-status online';
    badge.textContent = '🟢 متصل بـ Firebase';
  },
  setSyncing() {
    const badge = document.getElementById('fbStatus');
    if (badge) { badge.className = 'fb-status syncing'; badge.textContent = '⏳ جارٍ المزامنة...'; }
  }
};

