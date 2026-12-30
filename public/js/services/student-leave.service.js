/* الانقطاع: فترة يتوقف فيها الدارس عن الحضور، فلا تُحسب عليه غيابًا.
   الفترات تُخزَّن على ملف الدارس نفسه (`leaves`) لا في مجموعة جديدة: البيانات
   تسافر مع قراءة الدارسين التي تعمل أصلًا، فلا قواعد جديدة ولا نشر قواعد.
   الحساب هنا نقي: تواريخ فقط، والاستدعاء هو من يمرّر تاريخ كل أسبوع. */
const StudentLeave = {
  /* أسبوع واحد لكل سبت: التواريخ تُقارن باليوم لا باللحظة */
  dayOf(value) {
    const text = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
    return text;
  },
  /* الفترات المقبولة: بداية صحيحة، ونهاية اختيارية (مفتوحة = مستمر) */
  periods(student) {
    const list = Array.isArray(student?.leaves) ? student.leaves : [];
    return list.reduce((rows, row) => {
      const startDate = this.dayOf(row && row.startDate);
      if (!startDate) return rows;
      const endDate = this.dayOf(row && row.endDate);
      rows.push({
        id: String(row.id || startDate),
        kind: row.kind === 'postpone' ? 'postpone' : 'interrupt',
        startDate,
        endDate: endDate && endDate >= startDate ? endDate : '',
        reason: String(row.reason || ''),
        returnExpected: this.dayOf(row.returnExpected),
        recordedBy: String(row.recordedBy || ''),
        recordedAt: String(row.recordedAt || '')
      });
      return rows;
    }, []).sort((left, right) => left.startDate.localeCompare(right.startDate));
  },
  /* الفترة المفتوحة = انقطاع لم يُسجَّل رجوعه بعد */
  openPeriod(student) {
    return this.periods(student).find(row => !row.endDate) || null;
  },
  isOnLeave(student, today) {
    const day = this.dayOf(today);
    if (!day) return Boolean(this.openPeriod(student));
    return this.periods(student).some(row => day >= row.startDate && (!row.endDate || day <= row.endDate));
  },
  coversDate(student, date) {
    const day = this.dayOf(date);
    if (!day) return false;
    return this.periods(student).some(row => day >= row.startDate && (!row.endDate || day <= row.endDate));
  },
  /* أسابيع الترم التي تقع داخل انقطاع: هي وحدها ما يُستبعد من الحضور.
     `weekDate` يمرّره المستدعي (تاريخ الأسبوع) فيبقى هذا الملف بلا اعتماد على الشاشات. */
  weekNumbers(student, totalWeeks, weekDate) {
    const weeks = new Set();
    const count = Math.max(0, Number(totalWeeks) || 0);
    if (!count || typeof weekDate !== 'function') return weeks;
    const rows = this.periods(student);
    if (!rows.length) return weeks;
    for (let week = 1; week <= count; week += 1) {
      const date = this.dayOf(weekDate(week));
      if (date && this.coversDate(student, date)) weeks.add(week);
    }
    return weeks;
  },
  /* الفترة التي يُسجَّل رجوعها الآن: المفتوحة، أو آخر فترة لم تنتهِ */
  periodToClose(student, returnDate) {
    const day = this.dayOf(returnDate);
    const rows = this.periods(student);
    const open = rows.filter(row => !row.endDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    if (!open) return null;
    if (day && day < open.startDate) return null;
    return open;
  },
  /* إضافة انقطاع جديد: لا يُفتح انقطاع فوق انقطاع مفتوح */
  withNewPeriod(student, input = {}) {
    const rows = Array.isArray(student?.leaves) ? student.leaves.slice() : [];
    if (this.openPeriod(student)) throw new Error('الدارس منقطع بالفعل: سجّل رجوعه أولًا.');
    const startDate = this.dayOf(input.startDate);
    if (!startDate) throw new Error('تاريخ بداية الانقطاع مطلوب.');
    const expected = this.dayOf(input.returnExpected);
    if (expected && expected < startDate) throw new Error('تاريخ الرجوع المتوقع لا يسبق تاريخ البداية.');
    const reason = String(input.reason || '').trim();
    if (!reason) throw new Error('سبب الانقطاع مطلوب.');
    rows.push({
      id: `leave_${startDate}_${rows.length + 1}`,
      kind: input.kind === 'postpone' ? 'postpone' : 'interrupt',
      startDate,
      endDate: '',
      returnExpected: expected,
      reason,
      recordedBy: String(input.recordedBy || ''),
      recordedAt: String(input.recordedAt || new Date().toISOString())
    });
    return rows;
  },
  /* تسجيل الرجوع: يُغلق الفترة بتاريخ الرجوع، والعدّاد يكمل من عنده
     لأن الحساب مشتقّ من السجلات لا من عدّاد محفوظ. */
  withReturn(student, returnDate) {
    const day = this.dayOf(returnDate);
    if (!day) throw new Error('تاريخ الرجوع مطلوب.');
    const rows = Array.isArray(student?.leaves) ? student.leaves.map(row => ({ ...row })) : [];
    const target = rows.filter(row => !this.dayOf(row.endDate) && this.dayOf(row.startDate))
      .sort((a, b) => this.dayOf(b.startDate).localeCompare(this.dayOf(a.startDate)))[0];
    if (!target) throw new Error('لا يوجد انقطاع مفتوح لهذا الدارس.');
    if (day < this.dayOf(target.startDate)) throw new Error('تاريخ الرجوع يسبق بداية الانقطاع.');
    target.endDate = day;
    return rows;
  },
  /* سطر يُقرأ في الملف بعد سنين: من تاريخ إلى تاريخ، والسبب */
  describe(row) {
    if (!row) return '';
    const from = row.startDate;
    const to = row.endDate || 'حتى الآن';
    return `${from} ← ${to}${row.reason ? ` — ${row.reason}` : ''}`;
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = StudentLeave;
