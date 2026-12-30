/* خطوات الدارس القادمة: من نفس محرّك الأهلية والقواعد القائمة، بلا قاعدة جديدة.
   الهدف أن يقرأ الدارس ما ينقصه لا نسبة مجرّدة: خطوة، ولماذا، وأين يفعلها. */
const NextSteps = {
  MAX: 3,

  /* كل خطوة: مفتاح ثابت، عنوان قصير، تفصيل بالرقم، وإجراء يقود إلى مكانه */
  fromResult(result, options = {}) {
    if (!result || typeof result !== 'object') return [];
    const sections = result.sections || {};
    const limits = result.limits || options.limits || {};
    const attendance = sections.attendance || options.attendance || null;
    const spiritual = sections.spiritual || null;
    const yearWork = sections.yearWork || null;
    const steps = [];

    /* الحضور: الخطوة تُعرض بالفرق لا بالنسبة، فيعرف كم ينقصه بالظبط */
    const examFloor = Number(limits.minExamEntryPercent);
    if (attendance && Number.isFinite(examFloor) && Number(attendance.percent) < examFloor) {
      steps.push({
        key: 'attendance',
        weight: examFloor - Number(attendance.percent),
        label: `ارفع حضورك إلى ${examFloor}%`,
        detail: `حضورك ${attendance.percent}% — أقل من شرط دخول الامتحان. سجّل الأسابيع الناقصة عند الخادم.`,
        action: { label: 'الحضور', target: 'student_attendance' }
      });
    }

    /* النوتة: بند تحت الحد، أو شهور بلا تسجيل */
    if (spiritual) {
      const required = Number(limits.spiritualRequired);
      const short = Array.isArray(spiritual.shortItems) ? spiritual.shortItems : [];
      const pending = Array.isArray(spiritual.pendingMonths) ? spiritual.pendingMonths : [];
      if (short.length) {
        steps.push({
          key: 'spiritual-items',
          weight: short.reduce((sum, item) => sum + Math.max(0, required - Number(item.percent || 0)), 0),
          label: `أكمل ${short.length === 1 ? 'بند النوتة الناقص' : `${short.length} بنود في النوتة`}`,
          detail: `${short.map(item => `${item.label} ${item.percent}%`).join('، ')} — المطلوب ${required}% لكل بند.`,
          action: { label: 'النوتة', target: 'student_note' }
        });
      } else if (pending.length) {
        steps.push({
          key: 'spiritual-months',
          weight: pending.length * 10,
          label: `سجّل نوتة ${pending.length === 1 ? 'شهر ناقص' : `${pending.length} شهور ناقصة`}`,
          detail: `${pending.join('، ')} بلا تسجيل — الشهر المفتوح يمكن تسجيله الآن.`,
          action: { label: 'سجّل النوتة', target: 'student_note' }
        });
      }
    }

    /* أعمال السنة: تحت شرط أهلية الخدمة */
    const serviceFloor = Number(limits.serviceRequired);
    if (yearWork && Number.isFinite(serviceFloor) && Number(yearWork.percent) < serviceFloor) {
      steps.push({
        key: 'coursework',
        weight: serviceFloor - Number(yearWork.percent),
        label: `أكمل أعمال السنة إلى ${serviceFloor}%`,
        detail: `أعمالك ${yearWork.percent}% — أقل من شرط أهلية الخدمة.`,
        action: { label: 'أعمال السنة', target: 'student_coursework' }
      });
    }

    /* الانقطاع المفتوح ليس خطوة يفعلها الدارس، لكنه يفسّر توقف العدّاد */
    if (options.onLeave) {
      steps.unshift({
        key: 'leave',
        weight: 1000,
        label: 'أنت منقطع — سجّل رجوعك',
        detail: 'أيام الانقطاع لا تُحسب غيابًا. عند الرجوع يُسجَّل تاريخه ليكمل الحضور من عنده.',
        action: { label: 'ملفي', target: 'student_record' }
      });
    }

    return steps
      .sort((left, right) => right.weight - left.weight)
      .slice(0, this.MAX);
  },

  /* العنوان: «ناقصك ٣ خطوات» أو «لا شيء ناقص» */
  headline(steps) {
    const count = Array.isArray(steps) ? steps.length : 0;
    if (!count) return 'لا شيء ناقص — كل شروط ترمك مستوفاة';
    if (count === 1) return 'ناقصك خطوة واحدة';
    if (count === 2) return 'ناقصك خطوتان';
    return `ناقصك ${count} خطوات`;
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = NextSteps;
