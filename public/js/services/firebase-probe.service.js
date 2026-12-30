/* اختبار اتصال مشروع Firebase قبل الحفظ: نسخة تطبيق منفصلة، قراءة واحدة من
   الخادم، ثم تُغلق النسخة. لا يمسّ الجلسة الحالية ولا القاعدة الحالية.

   ثلاث نتائج مختلفة، لأن «فشل» وحدها لا تقول للمطور يعمل إيه:
   • ready: وصل وقرأ settings/main.
   • empty: وصل والقواعد تسمح بالقراءة، لكن مفيش settings/main (قاعدة فاضية).
   • blocked: وصل والقراءة اترفضت (permission-denied): القواعد مش منشورة أو
     الحساب مش مسجل.
   • unreachable: مشروع غير موجود أو apiKey غلط أو الشبكة. */

const PROBE_TIMEOUT_MS = 15000;

const FirebaseProbe = {
  /* تصنيف الخطأ دالة نقية: تُختبر بلا شبكة ولا Firebase */
  classify({ error = null, docExists = false } = {}) {
    if (error) {
      const code = String(error.code || error.name || '').toLowerCase();
      if (code.includes('permission-denied')) {
        return {
          level: 'blocked',
          ok: false,
          message: 'المشروع موجود ومتاح، لكن القراءة مرفوضة: القواعد لم تُنشر على هذا المشروع، أو لا يوجد حساب مسجل فيه.'
        };
      }
      if (code.includes('unavailable') || code.includes('deadline') || code.includes('timeout') || code.includes('network')) {
        return { level: 'unreachable', ok: false, message: 'لم نصل إلى المشروع: تحقق من الاتصال ومن صحة apiKey وprojectId.' };
      }
      if (code.includes('not-found') || code.includes('invalid') || code.includes('unauthorized') || code.includes('api-key')) {
        return { level: 'unreachable', ok: false, message: 'المشروع أو المفتاح غير صحيح: راجع projectId وapiKey في إعداد المشروع.' };
      }
      return { level: 'unreachable', ok: false, message: `فشل الاتصال: ${error.message || code || 'خطأ غير معروف'}` };
    }
    if (!docExists) {
      return {
        level: 'empty',
        ok: true,
        message: 'وصلنا والقواعد تسمح بالقراءة، لكن القاعدة فاضية: لا يوجد settings/main بعد.'
      };
    }
    return { level: 'ready', ok: true, message: 'المشروع متاح والقواعد منشورة وsettings/main موجود.' };
  },

  /* يُنفَّذ في المتصفح فقط. config إعداد مشروع كامل. */
  async test(config) {
    const started = Date.now();
    const withTimeout = (promise, label) => Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error(`${label}: انتهت المهلة`), { code: 'timeout' })), PROBE_TIMEOUT_MS))
    ]);
    let app = null;
    try {
      const { initializeApp, deleteApp } = await import('firebase/app');
      const { initializeFirestore, doc, getDocFromServer, connectFirestoreEmulator } = await import('firebase/firestore');
      app = initializeApp(config, `probe-${Date.now()}`);
      const probeDb = initializeFirestore(app, { experimentalAutoDetectLongPolling: true, useFetchStreams: false });
      /* وضع المحاكي على هذا الجهاز: الاختبار يذهب للمحاكي كالتطبيق، وإلا صار
         اختبار الاتصال هو الوحيد الذي يكلم الإنترنت في تشغيل محلي */
      if (typeof location !== 'undefined' && /[?&]emu=1\b/.test(location.search)) {
        const ports = new URLSearchParams(location.search);
        connectFirestoreEmulator(probeDb, '127.0.0.1', Number(ports.get('fs')) || 8080);
      }
      let docExists = false;
      let failure = null;
      try {
        const snapshot = await withTimeout(getDocFromServer(doc(probeDb, 'settings', 'main')), 'قراءة settings/main');
        docExists = Boolean(snapshot && snapshot.exists && snapshot.exists());
      } catch (error) {
        failure = error;
      }
      const result = this.classify({ error: failure, docExists });
      return { ...result, projectId: String(config.projectId || ''), durationMs: Date.now() - started };
    } catch (error) {
      const result = this.classify({ error });
      return { ...result, projectId: String(config && config.projectId || ''), durationMs: Date.now() - started };
    } finally {
      if (app) {
        try { const { deleteApp } = await import('firebase/app'); await deleteApp(app); } catch (_) {}
      }
    }
  }
};

if (typeof window !== 'undefined') window.FirebaseProbe = FirebaseProbe;
