/* قواعد التنبيه: مين يُبلَّغ، ومتى.
   القاعدة الحاكمة: الدارس يُبلَّغ بما يقدر يفعله هو، والخادم يُبلَّغ بالمخالفة
   أو القرار الذي يحتاج مراجعة. ولا إنذار للدارس على حساب لحظي قبل أن يعتمده
   المسؤول — الإنذار حكم، والحكم يحتاج اعتمادًا. */
const NotificationRules = {
  /* أنواع تُعدّ «فعلًا مطلوبًا من الدارس»: يقدر يعمله بنفسه الآن */
  STUDENT_ACTIONABLE: ['note', 'coursework', 'exam', 'schedule', 'welcome', 'general'],
  /* أنواع تُعدّ حكمًا على الدارس: لا تُبلَّغ إلا بعد اعتماد المسؤول */
  STUDENT_JUDGEMENT: ['absence', 'listener', 'warning', 'denial'],
  STAFF_VIOLATION: ['absence', 'listener', 'violation', 'warning'],
  STAFF_DECISION: ['decision', 'approval', 'request', 'correction'],

  /* الدارس: يُبلَّغ بالفعل المطلوب، ويُمنع من الحكم غير المعتمد */
  forStudent(notification = {}) {
    const kind = String(notification.kind || 'general');
    if (this.STUDENT_JUDGEMENT.includes(kind)) {
      if (notification.approved === true) return { allowed: true, reason: 'حكم معتمد من المسؤول' };
      return { allowed: false, reason: 'حكم على الدارس لا يُبلَّغ قبل اعتماد المسؤول' };
    }
    if (notification.actionable === false) return { allowed: false, reason: 'لا فعل مطلوب من الدارس' };
    return { allowed: true, reason: 'فعل مطلوب من الدارس' };
  },

  /* الخادم: يُبلَّغ بالمخالفة أو القرار الذي ينتظر مراجعة، لا بكل حركة */
  forStaff(notification = {}) {
    const kind = String(notification.kind || 'general');
    if (this.STAFF_VIOLATION.includes(kind)) {
      return notification.violation === false
        ? { allowed: false, reason: 'لا مخالفة مبررة بالبلاغ' }
        : { allowed: true, reason: 'مخالفة تحتاج إجراء' };
    }
    if (this.STAFF_DECISION.includes(kind)) return { allowed: true, reason: 'قرار ينتظر مراجعة' };
    return { allowed: false, reason: 'ليس مخالفة ولا قرارًا' };
  },

  /* الحارس الواحد: أي إشعار يمر من هنا قبل الكتابة */
  allows(notification = {}, recipient = 'student') {
    return recipient === 'staff' ? this.forStaff(notification) : this.forStudent(notification);
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = NotificationRules;
