/* ============================================================
   سجل التغيير — Change Records
   سجل واحد لكل تغيير: من غيّره، وماذا تغيّر، وقبل وبعد، ومتى، ولماذا.
   يُكتب مع أثره في الدفعة نفسها، لا بعده: تغيير بلا سجل، أو سجل بلا تغيير،
   كلاهما أسوأ من لا شيء. مسار واحد للكتابة: الأب الكاهن مباشرة، أو اعتماد
   طلب — الشكل واحد، فلا سجل غني في مكان وسجل رقيق في مكان آخر.
   ============================================================ */
const ChangeRecord = (() => {
  const COLLECTION = 'changeRecords';
  /* الحد الأعلى للخطوات في سجل واحد. التغيير يُقرأ بعد سنة، وسجل لا يُفتح
     ليس سجلًا: ما زاد على الحد يُجمع في خطوة أخيرة تقول كم بقي بلا تفصيل. */
  const MAX_STEPS = 40;

  function makeId() {
    return `chg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function sameValue(a, b) {
    return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  }

  function actorOf(actor) {
    const data = actor?.data || {};
    return {
      actorUid: data.uid || actor?.uid || '',
      actorName: data.name || data.email || actor?.name || 'مسؤول',
      actorRole: data.role || actor?.role || ''
    };
  }

  /* خطوة واحدة لكل حقل تحرّك: الحقل بمساره، والقيمة قبله وبعده. لا نسخة من المستند. */
  function buildSteps(steps) {
    const list = (Array.isArray(steps) ? steps : [])
      .filter(step => step && typeof step.field === 'string' && step.field)
      .filter(step => !sameValue(step.before, step.after))
      .map(step => ({
        field: step.field,
        before: step.before === undefined ? null : step.before,
        after: step.after === undefined ? null : step.after
      }));
    if (list.length <= MAX_STEPS) return list;
    const kept = list.slice(0, MAX_STEPS);
    kept.push({ field: '—', notItemised: list.length - MAX_STEPS });
    return kept;
  }

  function build(payload = {}, actor) {
    const bounded = buildSteps(payload.steps);
    if (!payload.area) throw new Error('سجل التغيير بلا مجال: لا يُكتب.');
    if (!bounded.length) throw new Error('سجل التغيير بلا خطوة واحدة: لا يُكتب.');
    const target = payload.target || {};
    /* الختم من الخادم شرط القاعدة (`at == request.time`). وغياب الدالة كان
       يكتب null فيُرفض السجل برسالة صلاحيات لا تقول السبب — فالغياب الآن خطأ
       صريح باسمه. */
    const stamp = typeof serverTimestamp === 'function' ? serverTimestamp() : null;
    if (!stamp) throw new Error('سجل التغيير بلا ختم وقت الخادم: serverTimestamp غير متاح.');
    return {
      at: stamp,
      ...actorOf(actor),
      path: payload.path === 'approved' ? 'approved' : 'direct',
      approvalPath: payload.approvalPath || null,
      requestId: payload.requestId || null,
      area: String(payload.area),
      target: {
        collection: String(target.collection || ''),
        docId: String(target.docId || ''),
        label: String(target.label || '')
      },
      reason: payload.reason ? String(payload.reason) : null,
      effectiveFrom: payload.effectiveFrom || null,
      steps: bounded
    };
  }

  /* يُضاف إلى دفعة الأثر نفسها، فيصل الاثنان أو لا يصل شيء */
  function appendTo(batch, payload, actor) {
    const data = build(payload, actor);
    const id = makeId();
    batch.set(doc(db, COLLECTION, id), data);
    return { id, data };
  }

  /* كتابة مباشرة حيث لا توجد دفعة (مسار اعتماد طلب يكتب سجلاته واحدة واحدة).
     الشكل نفسه والتحقق نفسه، فالفرق في الحاوية لا في السجل. */
  function write(payload, actor) {
    const data = build(payload, actor);
    const id = makeId();
    if (typeof db === 'undefined' || typeof setDoc !== 'function' || typeof doc !== 'function') {
      return Promise.resolve({ id, data, skipped: true });
    }
    return Promise.resolve(setDoc(doc(db, COLLECTION, id), data)).then(() => ({ id, data }));
  }

  /* اعتماد شهر نوتة لدارس واحد: ختم كل سجل + سجل تغيير واحد للشهر، في دفعة واحدة.
     الوحدة دارس/شهر — أقصى ما فيها 31 سجلًا + سجل واحد — فالسقف لا يُقترب،
     والاعتماد الجماعي يكتب سجلًا لكل دارس تشترك في الوقت وصاحبه فتُقرأ حدثًا واحدًا. */
  function appendMonthApproval(batch, { student, month, records, actor, reviewedBy, reviewedAt }) {
    const list = Array.isArray(records) ? records : [];
    if (!list.length) return null;
    list.forEach(note => {
      batch.update(doc(db, COLLECTIONS.VISITATION_NOTES, note.id), {
        reviewStatus: 'approved',
        reviewedBy,
        reviewedAt,
        updatedAt: typeof serverTimestamp === 'function' ? serverTimestamp() : reviewedAt
      });
    });
    return appendTo(batch, {
      area: 'spiritual_note_monthly',
      path: 'direct',
      target: {
        collection: 'students',
        docId: String(student?.id || ''),
        label: `${student?.name || student?.id || ''} — ${month}`
      },
      steps: list.map(note => ({
        field: `visitation_notes/${note.id}.reviewStatus`,
        before: note.reviewStatus || 'draft',
        after: 'approved'
      }))
    }, actor);
  }

  /* ─── تصحيح نوتة معتمدة ───────────────────────────────────────
     الأب الكاهن وحده يصلح خطأً في نوتة اعتمدها. النوتة تبقى معتمدة،
     والسجل يحمل القيمة المعتمدة (قبل) والتي صارت (بعد) لكل بند تحرّك،
     فالقيمة السابقة لا تُفقد وإنما تبقى مقروءة في السجل. */
  const NOTE_ITEM_LABELS = {
    gospel: 'قراءة الإنجيل', morningPrayer: 'صلاة باكر', eveningPrayer: 'صلاة الغروب',
    nightPrayer: 'صلاة النوم', communion: 'التناول', confession: 'الاعتراف'
  };

  function noteCorrectionSteps(before, after) {
    const steps = Object.keys(NOTE_ITEM_LABELS).map(key => ({
      field: `items.${key}`,
      before: before?.items?.[key] === true,
      after: after?.items?.[key] === true
    }));
    steps.push({
      field: 'text',
      before: String(before?.text || ''),
      after: String(after?.text || '')
    });
    return steps;
  }

  function movedSteps(steps) {
    return (Array.isArray(steps) ? steps : [])
      .filter(step => JSON.stringify(step.before) !== JSON.stringify(step.after));
  }

  /* التصحيح وسجلّه في دفعة واحدة. تصحيح بلا تغيير فعلي لا يكتب شيئًا:
     إعادة الحفظ نفسها ليست تغييرًا، فلا سجل ثانٍ ولا خطوة فارغة. */
  function appendNoteCorrection(batch, { note, next, actor, reason } = {}) {
    if (!note || !note.id) throw new Error('لا نوتة معتمدة للتصحيح.');
    const steps = noteCorrectionSteps(note, next);
    if (!movedSteps(steps).length) return null;
    const stamp = typeof serverTimestamp === 'function' ? serverTimestamp() : null;
    batch.update(doc(db, COLLECTIONS.VISITATION_NOTES, note.id), {
      items: next?.items || {},
      text: String(next?.text || ''),
      reviewStatus: 'approved',
      lastEditedByRole: 'staff',
      lastEditedBy: actor?.data?.name || actor?.name || actor?.email || '',
      updatedAt: stamp
    });
    return appendTo(batch, {
      area: 'spiritual_note',
      path: 'direct',
      reason: reason || '',
      target: {
        collection: 'visitation_notes',
        docId: String(note.id),
        label: `${note.studentName || note.studentId || ''} — ${note.noteDate || ''}`
      },
      steps
    }, actor);
  }

  /* تصحيح سجل حضور: الخطوات على ما يقرأه الإنسان ويُحكم به — الحالة،
     وقت الوصول، درجة الأسئلة، ودرجة المحاضرة الناتجة. لا خطوة لحقل لم يتحرك. */
  function attendanceCorrectionSteps(previous, record) {
    const head = `W${record?.week}.L${record?.lecture}`;
    const steps = [
      { field: `${head}.status`, before: previous?.status ?? null, after: record?.status ?? null },
      { field: `${head}.arrival`, before: previous?.actualArrivalTime || '', after: record?.actualArrivalTime || '' },
      { field: `${head}.questionsScore`, before: Number(previous?.questionsScore || 0), after: Number(record?.questionsScore || 0) },
      { field: `${head}.lectureTotal`, before: Number(previous?.lectureTotalScore || 0), after: Number(record?.lectureTotalScore || 0) }
    ];
    return movedSteps(steps);
  }

  return { COLLECTION, MAX_STEPS, NOTE_ITEM_LABELS, makeId, buildSteps, build, appendTo, write, appendMonthApproval, noteCorrectionSteps, movedSteps, appendNoteCorrection, attendanceCorrectionSteps };
})();
