/* ============================================================
   إصدار السياسة — PolicyVersion (نواة نقية، بلا وصول للبيانات ولا واجهة)
   ------------------------------------------------------------
   كل نتيجة تُحسب بسياسة ترم محددة: هذه السياسة تُجسَّد في إصدار
   غير قابل للتغيير له معرّف وبصمة (fingerprint) مشتقة من محتواه
   فقط (نجاح، نوتة، تأخير، أوزان، بنود أعمال سنة، مواد، تقويم الترم).
   - تعديل نسبة لاحقًا يُنتج إصدارًا/بصمة جديدة، ولا يغيّر إصدار
     نتيجة معتمدة ولا أرقامها (INV-01: النتيجة ترتبط بإصدارها).
   - البصمة حتمية: نفس المحتوى = نفس البصمة مهما تغيّر الترتيب
     أو حقول الوقت/المنفّذ.
   ============================================================ */
const PolicyVersion = (() => {
  const POLICY_KEYS = [
    'successPolicy', 'spiritualPolicy', 'delayPolicy', 'gradingWeights',
    'courseworkTypes', 'courseworkBonus', 'psalmsSchedule', 'subjects',
    'termPeriod', 'totalWeeks', 'totalLectures', 'bookCycles'
  ];

  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    const keys = Object.keys(value)
      .filter(key => value[key] !== undefined && typeof value[key] !== 'function')
      .sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }

  function hash(text) {
    const input = String(text || '');
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let index = 0; index < input.length; index += 1) {
      const code = input.charCodeAt(index);
      h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0;
    }
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
  }

  function normalizePolicy(source) {
    const src = source || {};
    const payload = {};
    POLICY_KEYS.forEach(key => {
      const value = src[key];
      if (value === undefined || value === null) return;
      payload[key] = clone(value);
    });
    return payload;
  }

  function fingerprint(policyOrPayload) {
    const source = (policyOrPayload && policyOrPayload.payload) ? policyOrPayload.payload : normalizePolicy(policyOrPayload);
    return hash(canonical(source));
  }

  function safeTerm(termId) {
    return String(termId || '').replace(/[^A-Za-z0-9_-]/g, '_') || 'term';
  }

  function idFor(termId, version) {
    return `pol_${safeTerm(termId)}_v${Number(version) || 1}`;
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.values(value).forEach(deepFreeze);
    return Object.freeze(value);
  }

  function fromPolicy(termId, policy, meta = {}) {
    const src = policy || {};
    const existing = src.policyVersion && src.policyVersion.policyVersionId ? src.policyVersion : null;
    if (existing) {
      const kept = { ...existing, payload: clone(existing.payload || {}) };
      if (!kept.fingerprint) kept.fingerprint = fingerprint(kept);
      kept.payloadFingerprint = kept.payloadFingerprint || kept.fingerprint;
      return deepFreeze(kept);
    }
    const payload = normalizePolicy(src);
    const fp = fingerprint(payload);
    const record = meta.record || null;
    let version = meta.version !== undefined ? meta.version : src.version;
    if (!version && record && record.version !== undefined) version = record.version;
    if (!version && src.policyVersion && src.policyVersion.version !== undefined) version = src.policyVersion.version;
    version = Number(version) >= 1 ? Number(version) : 1;
    let policyVersionId = meta.policyVersionId || src.policyVersionId || '';
    if (!policyVersionId && record && record.version !== undefined) policyVersionId = idFor(termId, record.version);
    if (!policyVersionId) {
      const frozen = Boolean(meta.frozen || src.frozen || (record && record.status === 'approved'));
      policyVersionId = frozen ? `pol_${safeTerm(termId)}_v${version}` : `pol_${safeTerm(termId)}_live_${fp.slice(0, 8)}`;
    }
    const createdBy = meta.createdBy || (record ? {
      uid: record.approvedByUid || record.createdByUid || '',
      name: record.approvedByName || record.createdByName || '',
      role: record.approvedByRole || '',
      roleLabel: record.approvedByRoleLabel || ''
    } : null);
    const recordOut = {
      policyVersionId,
      termRef: String(termId || ''),
      version,
      effectiveFrom: meta.effectiveFrom || (record && (record.effectiveFrom || record.approvedAt)) || src.effectiveFrom || '',
      payload,
      fingerprint: fp,
      payloadFingerprint: fp,
      createdBy: clone(createdBy),
      createdAt: meta.createdAt || (record && (record.approvedAt || record.createdAt)) || src.createdAt || '',
      frozen: Boolean(meta.frozen || src.frozen || (record && record.status === 'approved')),
      source: meta.source || (src.frozen ? 'frozen' : 'live')
    };
    return deepFreeze(recordOut);
  }

  function fromPolicyUsed(termId, policyUsed, meta = {}) {
    const used = policyUsed || {};
    if (used.policyVersion && used.policyVersion.policyVersionId) return fromPolicy(termId, used, meta);
    return fromPolicy(termId, used, meta);
  }

  function changedKeys(before, after) {
    const a = normalizePolicy((before && before.payload) ? before.payload : before);
    const b = normalizePolicy((after && after.payload) ? after.payload : after);
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return keys.filter(key => canonical(a[key]) !== canonical(b[key]));
  }

  function assertResultLink(record) {
    if (!record || !record.policyVersionId) {
      throw new Error('النتيجة بلا إصدار سياسة مرتبط (policyVersionId) — لا تُحفظ نتيجة بلا إصدار (INV-01).');
    }
    return true;
  }

  return {
    POLICY_KEYS, canonical, normalizePolicy, fingerprint, idFor,
    fromPolicy, fromPolicyUsed, changedKeys, assertResultLink
  };
})();
