/* ============================================================
   قواعد النوتة الروحية — SpiritualNoteEngine
   ------------------------------------------------------------
   القاعدة المعتمدة (قرار صاحب الخدمة، ديسمبر ٢٠٢٦):
   1) الدارس يسجّل نوتة اليوم وأمس فقط، ويطّلع على نقطته الروحية
      الخاصة به.
   2) خادم إعداد خدام المسؤول أو أمين خدمة إعداد خدام يعدّل النوتة ويكتب أي تاريخ.
   3) لا يوجد إخفاء: ما يسجّله خادم إعداد خدام يظهر للدارس كأي يوم عادي، ويُحتسب
      في نقطته وفي الترم مثل أي يوم. وكل ما يخص الدارس يظهر في ملفه،
      ولو في مشكلة يرجع لخادم إعداد خدام على الخاص. لا يحتاج الاستثناء مسارًا
      خاصًا في النظام؛ خادم إعداد خدام يكتب التاريخ فقط.

   لذلك يُخزَّن مع كل نوتة:
   - entrySource: 'student' أو 'staff' — لصالح شاشات خادم إعداد خدام فقط، ولا يظهر للدارس
   - exceptionAccepted: true إذا كتبها خادم إعداد خدام لتاريخ خارج نافذة الدارس
   - termId وحقول الترم، حتى لا تختلط نوتة ترم بترم آخر.
   ============================================================ */
const SpiritualNoteEngine = {
  isoLocal(date) {
    const value = date instanceof Date ? date : new Date(date);
    const offset = value.getTimezoneOffset();
    return new Date(value.getTime() - offset * 60000).toISOString().slice(0, 10);
  },

  // نافذة الدارس: اليوم وأمس
  window(now = new Date()) {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    return { today: this.isoLocal(now), yesterday: this.isoLocal(yesterday) };
  },

  inStudentWindow(noteDate, now = new Date()) {
    const { today, yesterday } = this.window(now);
    return noteDate === today || noteDate === yesterday;
  },

  isStudentUser(user) {
    return !!user && user.type === 'student';
  },

  // هل الحساب مخوّل بكتابة نوتة أي دارس؟ (خادم إعداد خدام المسؤول أو أمين خدمة إعداد خدام)
  canStaffWrite(user) {
    if (!user || user.type === 'student') return false;
    if (user.type === 'admin') return true;
    const data = user.data || {};
    return Helpers.canAddVisitationNotes(data) || Helpers.canApproveSpiritualNotes(data);
  },

  // أي يوم مسجَّل يُحتسب في نقطة الدارس، سواء سجّله هو أو كتبه خادم إعداد خدام
  countsInPoints(note) {
    return !!note && note.type === 'spiritualDaily' && !!note.noteDate;
  },

  // من كتب النوتة — لشاشات خادم إعداد خدام فقط
  authorLabel(note) {
    if (!note) return '—';
    if (note.exceptionAccepted === true) return 'الخادم (استثناء)';
    return note.entrySource === 'staff' ? 'الخادم' : 'الدارس';
  },

  // ملخص نقطة الدارس في شهر معيّن
  monthSummary(notes, studentId, month) {
    const visible = (notes || []).filter(note => note
      && note.type === 'spiritualDaily'
      && String(note.studentId) === String(studentId)
      && String(note.noteDate || '').startsWith(month)
      && this.countsInPoints(note));
    const days = [...new Set(visible.map(note => note.noteDate))];
    const approvedDays = [...new Set(visible.filter(note => note.reviewStatus === 'approved').map(note => note.noteDate))];
    const items = { gospel: 0, morningPrayer: 0, eveningPrayer: 0, nightPrayer: 0, communion: 0, confession: 0 };
    visible.forEach(note => Object.keys(items).forEach(key => { if (note.items?.[key]) items[key] += 1; }));
    return { records: visible.length, days: days.length, approvedDays: approvedDays.length, items };
  },

  // نسبة الالتزام في الترم (نفس حساب شاشة الأداء)
  termCommitment(student, termId) {
    if (typeof TermPerformance === 'undefined' || !student) return 0;
    return TermPerformance.calculate(student, termId || TermPerformance.currentTermId()).spiritualCommitment;
  },

  // حقول الترم التي تُختم بها النوتة عند الحفظ
  termFields(student) {
    /* النوتة تُوقَّع بترم كتاب الدارس، لا بترم الشاشة: الترمات المتوازية لكل كتاب ترمها */
    const termId = student
      ? AttendanceEngine.termKeyForStudent(student)
      : AttendanceEngine.currentTermKey();
    const info = AttendanceEngine.termInfo(termId);
    return { termId, academicYear: info.academicYear || '', term: info.term || '', studyBook: info.studyBook || '' };
  }
};
