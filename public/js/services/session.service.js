/* ============================================================
   Device Fingerprint
   ============================================================ */
function getDeviceFingerprint() {
  let fingerprint = localStorage.getItem('habib_device_fp');
  if (!fingerprint) {
    const nav = window.navigator;
    const screen = window.screen;
    const data = [
      nav.userAgent, nav.language, screen.colorDepth,
      screen.width + 'x' + screen.height,
      new Date().getTimezoneOffset(),
      nav.hardwareConcurrency || 'unknown',
      nav.platform || 'unknown'
    ].join('|');
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    fingerprint = 'dev_' + Math.abs(hash).toString(36);
    localStorage.setItem('habib_device_fp', fingerprint);
  }
  return fingerprint;
}

/* ============================================================
   Session Tracker
   ============================================================ */
const SessionTracker = {
  currentSessionId: null,
  heartbeatInterval: null,
  unsubscribe: null,
  deviceFingerprint: null,

  generateSessionId() {
    return 'sess_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  },

  /* معرّف الجلسة من المستخدم والجهاز: جهاز واحد = وثيقة واحدة.
     قبل ذلك كان كل تحميل يولّد معرّفًا جديدًا، فكل دخول أو تحديث صفحة يضيف
     سطرًا جديدًا في activeSessions، والعداد يزيد بلا سبب. */
  sessionDocId(uid, fingerprint) {
    const safe = value => String(value || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
    return `sess_${safe(uid)}_${safe(fingerprint)}`;
  },

  async startSession(user) {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('A Firebase Authentication user is required to start a session.');
      AuthManager.currentUid = uid;
      AuthManager.ready = true;
      this.deviceFingerprint = getDeviceFingerprint();
      const sessionId = this.sessionDocId(uid, this.deviceFingerprint);
      const ref = doc(db, COLLECTIONS.ACTIVE_SESSIONS, sessionId);
      /* نفس الجهاز عاد: تُحدَّث وثيقته، فلا تتكرر. والقواعد لا تسمح بتغيير
         غير lastSeen وisActive وlogoutAt وforcedLogout بعد الإنشاء. */
      const existing = (typeof getDoc === 'function') ? await getDoc(ref).catch(() => null) : null;
      if (existing && existing.exists()) {
        await updateDoc(ref, { lastSeen: new Date().toISOString(), isActive: true });
      } else {
        await setDoc(ref, {
          sessionId,
          uid,
          userType: user.type,
          userId: user.data.id || user.data.username || user.data.uid,
          userName: user.data.name || 'غير محدد',
          userCode: user.data.code || user.data.id || '',
          userRole: user.type,
          roles: Helpers.getServantAdminRoles(user.data),
          classes: Helpers.getServantClassGroups(user.data),
          device: navigator.userAgent,
          deviceFingerprint: this.deviceFingerprint,
          deviceType: /Mobile|Android|iPhone/i.test(navigator.userAgent) ? '📱 جوال' : '💻 كمبيوتر',
          loginAt: new Date().toISOString(),
          lastSeen: new Date().toISOString(),
          isActive: true
        });
      }

      this.currentSessionId = sessionId;
      localStorage.setItem('habib_session_id', sessionId);
      this.startHeartbeat();
      /* تنظيف ما خلّفه السلوك القديم: الجلسات الباهتة تُعلَّم منتهية */
      this.cleanupOldSessions();
    } catch (e) { console.error('Failed to start session'); }
  },

  /* مغادرة الصفحة ليست خروجًا: يُوقف النبض ويُحفظ آخر ظهور، ويبقى معرّف
     الجلسة على الجهاز. حذفه كان يجعل كل تحميل يفتح وثيقة جديدة. */
  pauseSession() {
    if (this.heartbeatInterval) { clearInterval(this.heartbeatInterval); this.heartbeatInterval = null; }
    if (!this.currentSessionId) return;
    try {
      updateDoc(doc(db, COLLECTIONS.ACTIVE_SESSIONS, this.currentSessionId), {
        lastSeen: new Date().toISOString()
      }).catch(() => {});
    } catch (e) {}
  },

  startHeartbeat() {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.heartbeatInterval = setInterval(async () => {
      if (!this.currentSessionId) return;
      try {
        await updateDoc(doc(db, COLLECTIONS.ACTIVE_SESSIONS, this.currentSessionId), {
          lastSeen: new Date().toISOString(),
          isActive: true
        });
      } catch (e) {}
    }, 30000);
  },

  async endSession() {
    if (this.heartbeatInterval) { clearInterval(this.heartbeatInterval); this.heartbeatInterval = null; }
    if (this.currentSessionId) {
      try {
        await updateDoc(doc(db, COLLECTIONS.ACTIVE_SESSIONS, this.currentSessionId), {
          isActive: false,
          logoutAt: new Date().toISOString()
        });
      } catch (e) {}
      localStorage.removeItem('habib_session_id');
      this.currentSessionId = null;
    }
  },

  async forceLogout(sessionId) {
    try {
      await updateDoc(doc(db, COLLECTIONS.ACTIVE_SESSIONS, sessionId), {
        isActive: false,
        forcedLogout: true,
        logoutAt: new Date().toISOString()
      });
      return true;
    } catch (e) { return false; }
  },

  isThisDevice(session) {
    if (!this.deviceFingerprint) this.deviceFingerprint = getDeviceFingerprint();
    return session.deviceFingerprint === this.deviceFingerprint;
  },

  startMonitoring(callback) {
    if (this.unsubscribe) this.unsubscribe();
    this.unsubscribe = onSnapshot(collection(db, COLLECTIONS.ACTIVE_SESSIONS), (snap) => {
      const sessions = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      callback(sessions);
    }, () => {});
  },

  isSessionActive(session) {
    if (!session.isActive) return false;
    return (Date.now() - new Date(session.lastSeen).getTime()) < 120000;
  },

  isSessionIdle(session) {
    if (!session.isActive) return false;
    const diff = Date.now() - new Date(session.lastSeen).getTime();
    return diff >= 120000 && diff < 300000;
  },

  async cleanupOldSessions() {
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.ACTIVE_SESSIONS));
      const batch = writeBatch(db);
      let count = 0;
      snap.docs.forEach(d => {
        const data = d.data();
        if (Date.now() - new Date(data.lastSeen).getTime() > 300000) {
          batch.update(d.ref, { isActive: false });
          count++;
        }
      });
      if (count > 0) await batch.commit();
    } catch (e) {}
  }
};

/* ============================================================
   DB Layer
   ============================================================ */
