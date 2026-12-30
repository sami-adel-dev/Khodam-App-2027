/* مخزن الإعدادات: الكتابة لمفتاح واحد، لا للمستند كله.
   set(key, value, expectedVersion) يكتب مسار الحقل وحده، ويرفض إن تحرّك الإصدار
   من شاشة أخرى، فلا يمحو حفظٌ ما كتبته شاشة أخرى بعد تحميل الصفحة. */
const SettingsStore = (() => {
  function currentVersion(settings) {
    return String((settings || {}).settingsVersion || '0');
  }

  function bumpVersion(version) {
    const parts = String(version || '0').split('.');
    const major = Number(parts[0]) || 1;
    const minor = Number(parts[1]) || 0;
    return `${major}.${minor + 1}`;
  }

  function settings() {
    return (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  }

  /* كل الكتابات تمر من هنا: تحقق من السجل وبوابة الصلاحيات، ثم معاملة على settings/main.
     البوابة هنا لا في الشاشة: أي كاتب يمر من المخزن، فمافيش كاتب يتخطاها. */
  async function set(key, value, options = {}) {
    const entry = (typeof SettingsRegistry !== 'undefined') ? SettingsRegistry.get(key) : null;
    if (!entry) throw new Error(`مفتاح إعدادات غير معرّف في السجل: ${key}`);
    const check = SettingsRegistry.validate(key, value);
    if (!check.ok) throw new Error(check.message);
    if (typeof SettingsGuard !== 'undefined' && typeof SettingsGuard.assert === 'function') {
      const actor = options.user || (typeof State !== 'undefined' ? State.currentUser : null);
      SettingsGuard.assert({ [key]: value }, actor);
    }
    if (typeof db === 'undefined' || typeof runTransaction !== 'function') {
      throw new Error('مخزن الإعدادات يحتاج اتصال Firestore.');
    }
    const ref = doc(db, COLLECTIONS.SETTINGS, 'main');
    const expected = options.expectedVersion === undefined || options.expectedVersion === null
      ? null : String(options.expectedVersion);
    const result = await runTransaction(db, async transaction => {
      const snap = await transaction.get(ref);
      const current = snap.exists() ? snap.data() : {};
      const version = currentVersion(current);
      if (expected !== null && version !== expected) {
        const conflict = new Error('تغيّرت الإعدادات من شاشة أخرى. أعد تحميل الصفحة قبل الحفظ حتى لا تمحو تعديل غيرك.');
        conflict.code = 'settings-version-conflict';
        throw conflict;
      }
      const nextVersion = bumpVersion(version);
      const stamp = new Date().toISOString();
      const merged = { ...current, [key]: value };
      const patch = { [key]: value, settingsVersion: nextVersion, settingsUpdatedAt: stamp };
      /* لقطة الترم تُحدَّث في نفس الكتابة: حقل اللقطات وحده، لا المستند كله */
      try {
        if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.snapshotInto === 'function') {
          const withSnapshots = SystemConfig.snapshotInto({ ...merged, settingsVersion: nextVersion, settingsUpdatedAt: stamp }, options.actor);
          if (withSnapshots && withSnapshots.termSnapshots) patch.termSnapshots = withSnapshots.termSnapshots;
          if (withSnapshots && withSnapshots.termSnapshotHistory) patch.termSnapshotHistory = withSnapshots.termSnapshotHistory;
        }
      } catch (_) {}
      transaction.set(ref, patch, { merge: true });
      return { key, value, previous: current[key], previousVersion: version, version: nextVersion, settings: { ...current, ...patch } };
    });
    /* الذاكرة تتبع ما كُتب فعلاً */
    if (typeof AppData !== 'undefined') AppData.settings = { ...(AppData.settings || {}), ...result.settings };
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      Promise.resolve(DB.addLog({ action: `تعديل إعداد: ${key}`, details: `الإصدار ${result.previousVersion} ← ${result.version}` })).catch(() => {});
    }
    return result;
  }

  async function setMany(pairs, options = {}) {
    const results = [];
    for (const [key, value] of Object.entries(pairs || {})) {
      results.push(await set(key, value, options));
    }
    return results;
  }

  /* قراءة مفتاح: من السجل مع الافتراضي، لا قراءة مباشرة من كائن الإعدادات */
  function get(key, fallback) {
    const entry = (typeof SettingsRegistry !== 'undefined') ? SettingsRegistry.get(key) : null;
    const source = settings();
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined && source[key] !== null) return source[key];
    if (entry) return entry.default;
    return fallback;
  }

  return { set, setMany, get, bumpVersion, currentVersion };
})();
