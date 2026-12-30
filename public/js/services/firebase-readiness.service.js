/* فحص جهوزية مشروع Firebase قبل التبديل إليه.

   المشكلة الحقيقية: القاعدة الجديدة فاضية. لا مستخدمين، ولا settings/main، ولا
   قواعد منشورة. الفحص بيقول للمطور اللي ناقص بالاسم قبل ما يحفظ، ويفرّق بين
   «مش عارف» و«تمام» — لأن ادعاء المعرفة بما لا يُعرف هو سبب أول تبديل غلط.

   كل عنصر له حالة واحدة من أربع:
   ok      — متحقق
   warn    — متحقق لكن يحتاج انتباه (قاعدة فاضية، أو قواعد مفتوحة للمجهول)
   unknown — لا يمكن التحقق منه قبل الدخول بحساب على المشروع الجديد
   fail    — يمنع الحفظ (لا اتصال أصلًا) */

const FirebaseReadiness = {
  /* بناء القائمة من نتيجة الاختبار. دالة نقية تُختبر بلا شبكة. */
  build(probeResult) {
    const items = [];
    const level = String(probeResult?.level || 'unreachable');

    if (level === 'unreachable') {
      items.push({ key: 'connection', label: 'الاتصال بالمشروع', status: 'fail', detail: probeResult?.message || 'لم نصل إلى المشروع' });
    } else {
      items.push({ key: 'connection', label: 'الاتصال بالمشروع', status: 'ok', detail: 'المشروع موجود ومتاح' });
    }

    if (level === 'ready') {
      items.push({ key: 'settings', label: 'settings/main', status: 'ok', detail: 'موجود: المشروع فيه بيانات نظام' });
      items.push({ key: 'rules', label: 'قواعد Firestore', status: 'warn', detail: 'القراءة المجهولة ناجحة: القواعد إما غير منشورة أو تسمح بالقراءة العامة. راجعها قبل الاستخدام' });
    } else if (level === 'empty') {
      items.push({ key: 'settings', label: 'settings/main', status: 'warn', detail: 'غير موجود: قاعدة جديدة، ويجب إدخال بيانات النظام بعد الدخول' });
      items.push({ key: 'rules', label: 'قواعد Firestore', status: 'warn', detail: 'القراءة المجهولة ناجحة: القواعد إما غير منشورة أو تسمح بالقراءة العامة. راجعها قبل الاستخدام' });
    } else if (level === 'blocked') {
      items.push({ key: 'settings', label: 'settings/main', status: 'unknown', detail: 'القراءة المجهولة مرفوضة: لا يمكن التأكد من وجود البيانات قبل الدخول' });
      items.push({ key: 'rules', label: 'قواعد Firestore', status: 'ok', detail: 'منشورة وترفض القراءة المجهولة' });
    } else {
      items.push({ key: 'settings', label: 'settings/main', status: 'unknown', detail: 'لم نتحقق' });
      items.push({ key: 'rules', label: 'قواعد Firestore', status: 'unknown', detail: 'لم نتحقق' });
    }

    /* لا يمكن التأكد من وجود حساب مطور قبل الدخول على المشروع الجديد، ولا
       ادعاء غير ذلك. التطبيق يقولها صريحة بدل ما يعديها */
    items.push({
      key: 'developer_account',
      label: 'حساب مطور في المشروع الجديد',
      status: 'unknown',
      detail: 'لا يمكن التحقق منه قبل الدخول: أنشئ الحساب في Authentication وسجّل له users/{uid} بدور dev قبل التبديل، وإلا ستقف على شاشة دخول بلا حساب'
    });

    const blocking = items.filter(item => item.status === 'fail');
    return {
      ok: blocking.length === 0,
      level,
      items,
      blocking,
      warnings: items.filter(item => item.status === 'warn'),
      unknowns: items.filter(item => item.status === 'unknown')
    };
  },

  /* قرار الحفظ: لا حفظ على فحص فاشل، ولا حفظ بلا تأكيد مكتوب بيد المطور.
     دالة نقية: الحقول والتأكيد والفحص يدخلون، والقرار يخرج. */
  saveGate({ readiness, projectId, confirm1, confirm2 } = {}) {
    const target = String(projectId || '').trim();
    if (!target) return { ok: false, reason: 'اكتب معرّف المشروع أولًا' };
    if (!readiness) return { ok: false, reason: 'افحص جهوزية المشروع قبل الحفظ' };
    if (!readiness.ok) return { ok: false, reason: 'الفحص لم ينجح: لا حفظ على مشروع لا يمكن الوصول إليه' };
    if (String(confirm1 || '').trim() !== target || String(confirm2 || '').trim() !== target) {
      return { ok: false, reason: `اكتب معرّف المشروع (${target}) في الخانتين مرتين للتأكيد` };
    }
    return { ok: true, reason: '' };
  },

  async check(config) {
    if (typeof FirebaseProbe === 'undefined') throw new Error('خدمة اختبار الاتصال غير محمّلة');
    const probe = await FirebaseProbe.test(config);
    return { ...this.build(probe), probe };
  }
};

if (typeof window !== 'undefined') window.FirebaseReadiness = FirebaseReadiness;
