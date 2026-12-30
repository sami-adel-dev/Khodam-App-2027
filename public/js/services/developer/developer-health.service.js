/* ============================================================
   خدمة فحص صحة النظام للمطور — DeveloperHealthService
   تعمل بوضع القراءة فقط، وتعرض حالة كل خدمة منفصلة مع وقت آخر فحص.
   ============================================================ */

const DeveloperHealthService = {
  async checkServiceWorkerState() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return { supported: false, active: false, scriptURL: '' };
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      return {
        supported: true,
        active: Boolean(reg && reg.active),
        scriptURL: reg?.active?.scriptURL || ''
      };
    } catch {
      return { supported: true, active: false, scriptURL: '' };
    }
  },

  collectAlerts(snapshot) {
    const alerts = [];
    const rc = snapshot.runtime || {};
    if (rc.maintenanceMode?.enabled) {
      alerts.push({
        severity: 'high',
        title: 'وضع الصيانة مفعّل حالياً',
        detail: rc.maintenanceMode.message || 'العمليات التشغيلية مقيّدة لغير المطور.'
      });
    }
    if (rc.readOnlyMode?.enabled) {
      alerts.push({
        severity: 'medium',
        title: 'وضع القراءة فقط مفعّل حالياً',
        detail: rc.readOnlyMode.message || 'تم إيقاف الحفظ والتعديل لغير المطور.'
      });
    }
    if (!snapshot.lastBackup) {
      alerts.push({
        severity: 'medium',
        title: 'لم تُنشأ نسخة احتياطية في هذه الجلسة',
        detail: 'يُوصى بإنشاء نسخة احتياطية كاملة والتحقق منها قبل أي تعديل حساس.'
      });
    } else if (snapshot.lastBackup.status !== 'complete') {
      alerts.push({
        severity: 'high',
        title: 'آخر نسخة احتياطية بالجلسة غير مكتملة',
        detail: 'يرجى مراجعة المجموعات التي تعذر تصديرها في مركز النسخ والاستعادة.'
      });
    }
    if (snapshot.services?.firestore?.status !== 'reachable') {
      alerts.push({
        severity: 'high',
        title: 'الاتصال بقاعدة البيانات غير مؤكد',
        detail: 'يعرض التطبيق البيانات المخزنة محلياً حتى يستقر الاتصال.'
      });
    }
    const uid = snapshot.currentUserUid || '';
    if (typeof PRIMARY_DEVELOPER_UID !== 'undefined' && uid && uid !== PRIMARY_DEVELOPER_UID) {
      alerts.push({
        severity: 'medium',
        title: 'معرف المطور الحالي يختلف عن المعرف الأساسي المرجعي',
        detail: `الحالي: ${uid}`
      });
    }
    return alerts;
  },

  async collectOverviewSnapshot() {
    const checkedAt = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const svcInfo = typeof SystemConfig !== 'undefined' ? SystemConfig.service() : {};
    const runtime = typeof SystemConfig !== 'undefined' ? SystemConfig.runtimeControls() : {};
    const projectId = (typeof Helpers !== 'undefined' && typeof Helpers.firebaseProjectId === 'function') ? Helpers.firebaseProjectId() : '';
    const currentUid = (typeof AuthManager !== 'undefined' && AuthManager.currentUid)
      || (typeof State !== 'undefined' && State.currentUser?.data?.uid)
      || '';
    const isOnline = typeof ConnectionState !== 'undefined' ? Boolean(ConnectionState.isOnline) : true;
    const sw = await this.checkServiceWorkerState();
    const priests = [
      ...((typeof AppData !== 'undefined' && AppData.priests) || []),
      ...(((typeof AppData !== 'undefined' && AppData.admins) || []).filter(a => a.role === 'priest'))
    ];
    const uniquePriestKeys = new Set(priests.map(p => p.uid || p.id || p.email));

    const snapshot = {
      checkedAt,
      appName: svcInfo.centerName || 'نظام خدمة إعداد الخدام',
      serviceName: svcInfo.serviceName || 'خدمة إعداد الخدام',
      projectId,
      version: typeof APP_VERSION !== 'undefined' ? APP_VERSION : '2.0.0',
      buildLabel: typeof APP_BUILD_LABEL !== 'undefined' ? APP_BUILD_LABEL : 'Smart-DEV Console 2.0',
      currentUserUid: currentUid,
      services: {
        auth: {
          status: currentUid ? 'active' : 'signed_out',
          label: currentUid ? 'جلسة مصادقة نشطة' : 'غير مسجل',
          checkedAt
        },
        firestore: {
          status: isOnline ? 'reachable' : 'offline',
          label: isOnline ? 'متاح شبكياً (تخضع العمليات لقواعد Firestore)' : 'غير متصل / كاش محلي',
          checkedAt
        },
        hosting: {
          status: (typeof location !== 'undefined' && String(location.protocol || '').startsWith('http')) ? 'web' : 'local',
          label: (typeof location !== 'undefined' && location.host) ? location.host : 'بيئة محلية',
          checkedAt
        },
        cache: {
          status: sw.active ? 'active' : (sw.supported ? 'registered_pending' : 'unsupported'),
          label: sw.active ? 'Service Worker نشط' : (sw.supported ? 'Service Worker مدعوم (غير نشط بعد)' : 'غير مدعوم'),
          checkedAt
        }
      },
      counts: {
        students: ((typeof AppData !== 'undefined' && AppData.students) || []).length,
        graduates: ((typeof AppData !== 'undefined' && AppData.graduates) || []).length,
        servants: ((typeof AppData !== 'undefined' && AppData.servants) || []).length,
        priests: uniquePriestKeys.size,
        activeSessions: ((typeof AppData !== 'undefined' && AppData.activeSessions) || []).filter(s => s && s.status !== 'offline').length,
        activeDelegations: ((typeof AppData !== 'undefined' && AppData.backupDelegations) || []).filter(d => d && d.status === 'active').length
      },
      runtime,
      lastBackup: (typeof State !== 'undefined' && State.lastBackupMeta) ? State.lastBackupMeta : null,
      lastAuditCount: ((typeof AppData !== 'undefined' && AppData.sensitiveAuditLogs) || []).length
    };

    snapshot.alerts = this.collectAlerts(snapshot);
    return snapshot;
  }
};
