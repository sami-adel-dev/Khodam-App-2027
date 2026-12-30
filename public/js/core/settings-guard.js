/* ============================================================
   بوابة الكتابة على مستند الإعدادات.
   كل كتابة تمر من هنا: تعريف المفتاح في السجل، نوع القيمة، وصلاحية من يكتب.
   الرفض خطأ واضح باسم المفتاح، لا كتابة صامتة ولا تجاهل.
   ============================================================ */
const SettingsGuard = (() => {
  const systemOnly = entry => Array.isArray(entry?.editableBy) && entry.editableBy.includes('system');

  /* فحص دفعة مفاتيح قبل أي كتابة. يرجع قائمة أخطاء، ودفعة المفاتيح المجهولة
     منفصلة: تُسجَّل في سجل التعديل وتُبلَّغ للمراجعة بدل أن تكسر شاشة قائمة. */
  function check(data, user, options = {}) {
    const errors = [];
    const unknown = [];
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, errors: [{ code: 'settings-invalid-payload', message: 'قيمة الإعدادات المرسلة غير صالحة.' }], unknown };
    }
    const registry = typeof SettingsRegistry !== 'undefined' ? SettingsRegistry : null;
    if (!registry) {
      return { ok: false, errors: [{ code: 'settings-no-registry', message: 'سجل الإعدادات غير محمّل، فلا يمكن التحقق من الكتابة.' }], unknown };
    }
    const strictUnknown = options.strictUnknown === true;
    Object.keys(data).forEach(key => {
      const entry = registry.get(key);
      if (!entry) {
        unknown.push(key);
        if (strictUnknown) errors.push({ code: 'settings-unknown-key', key, message: `مفتاح إعدادات غير معرّف في السجل: ${key}` });
        return;
      }
      /* مفاتيح النظام (الإصدار، اللقطات، سجل السياسات) يكتبها المخزن نفسه لا شاشة */
      if (systemOnly(entry)) return;
      let verdict = null;
      try { verdict = registry.validate(key, data[key]); } catch (_) { verdict = null; }
      if (verdict && verdict.ok === false) {
        errors.push({ code: 'settings-invalid-value', key, message: verdict.message || `قيمة غير صالحة للمفتاح «${entry.label || key}».` });
      }
      let allowed = false;
      try { allowed = typeof registry.canEdit === 'function' ? registry.canEdit(key, user) : false; } catch (_) { allowed = false; }
      if (!allowed) {
        errors.push({ code: 'settings-not-allowed', key, message: `لا تملك صلاحية تعديل «${entry.label || key}».` });
      }
    });
    return { ok: errors.length === 0, errors, unknown };
  }

  /* الباب مقفول: أي مفتاح غير مسجّل يُرفض. الاستثناء يُطلب صراحةً بـstrictUnknown:false
     (لا يُستعمل في أي مسار كتابة، بل في التقارير والتشخيص فقط). */
  function assert(data, user, options = {}) {
    const result = check(data, user, { strictUnknown: true, ...options });
    if (!result.ok) {
      const first = result.errors[0];
      const error = new Error(first.message);
      error.code = first.code;
      error.errors = result.errors;
      throw error;
    }
    return result;
  }

  /* وصف المفتاح للعرض في سجل التعديل: التسمية والنطاق والترم إن كان تابعًا لترم */
  function describe(key, termId) {
    const registry = typeof SettingsRegistry !== 'undefined' ? SettingsRegistry : null;
    const entry = registry ? registry.get(key) : null;
    return {
      key,
      label: entry?.label || key,
      scope: entry?.scope || 'global',
      owner: entry?.owner || '',
      termId: (entry?.scope === 'term') ? (termId || '') : ''
    };
  }

  return { check, assert, describe };
})();
