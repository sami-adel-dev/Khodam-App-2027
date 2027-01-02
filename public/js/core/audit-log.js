/* ============================================================
   قيد التدقيق — AuditEntry (نواة نقية لبناء القيد + محوّل كتابة اختياري)
   ------------------------------------------------------------
   كل عملية حساسة (احتساب نتيجة، اعتمادها، إرجاعها، إصدار سياسة/تثبيت
   لقطة) تُترك أثرًا ملحقًا فقط: من فعل، ماذا، على أي هدف، القيمة قبل
   وبعد، لماذا، ومتى، ونتيجة العملية. لا تعديل ولا حذف لقيد (INV-09).
   البناء هنا نقي؛ الكتابة تمر عبر DB.addAuditEntry إن وُجد، وإلا تُترك
   للمستدعي (اختبارات قديمة بلا طبقة تخزين لا تنكسر).
   ============================================================ */
const AuditEntry = (() => {
  let sequence = 0;

  function clean(value) {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'object') {
      if (Array.isArray(value)) return value.map(item => clean(item)).filter(item => item !== undefined);
      const out = {};
      Object.keys(value).forEach(key => {
        const item = clean(value[key]);
        if (item !== undefined) out[key] = item;
      });
      return out;
    }
    return String(value);
  }

  function actorRef(actor) {
    const data = (actor && actor.data) ? actor.data : (actor || {});
    return {
      uid: String(data.uid || actor?.uid || ''),
      name: String(data.name || data.email || actor?.name || actor?.email || '—'),
      role: String(data.role || actor?.role || ''),
      roleLabel: String(data.roleLabel || actor?.roleLabel || data.role || actor?.role || '')
    };
  }

  function build(input = {}) {
    if (!input.action) throw new Error('قيد التدقيق يحتاج إجراءً (action).');
    if (!input.targetType || !input.targetId) throw new Error('قيد التدقيق يحتاج هدفًا (targetType/targetId).');
    sequence += 1;
    const at = input.at || new Date().toISOString();
    return clean({
      entryId: input.entryId || `aud_${String(input.targetType).toLowerCase()}_${String(input.targetId).replace(/[^A-Za-z0-9_-]/g, '_')}_${Date.now()}_${sequence}`,
      actorRef: actorRef(input.actor),
      action: String(input.action),
      targetType: String(input.targetType),
      targetId: String(input.targetId),
      before: input.before === undefined ? null : input.before,
      after: input.after === undefined ? null : input.after,
      reason: String(input.reason || ''),
      at,
      result: input.result === undefined ? null : input.result
    });
  }

  async function append(entry, extra = {}) {
    if (!entry) return null;
    if (typeof DB === 'undefined' || typeof DB.addAuditEntry !== 'function') return entry;
    try {
      await DB.addAuditEntry({ ...entry, ...extra });
    } catch (error) {
      console.error('تعذر كتابة قيد التدقيق', error);
    }
    return entry;
  }

  function summary(entry) {
    if (!entry) return '';
    const actor = entry.actorRef?.name || '—';
    const reason = entry.reason ? ` — ${entry.reason}` : '';
    return `${actor}: ${entry.action} [${entry.targetType} ${entry.targetId}]${reason}`;
  }

  return { build, append, summary, actorRef, clean };
})();
