/* ============================================================
   سجل التغيير — شاشة القراءة
   الأثر يُكتب في كل مسار: الأب الكاهن مباشرة أو اعتماد طلب. هنا يُقرأ:
   من غيّر، ومتى، وفي أي مجال، وما تحرّك قبل وبعد. الشاشة تقرأ المجموعة
   كما هي بلا نسخة ثانية من البيانات، وترتّب الأحدث أولًا.
   ============================================================ */
const ChangeLog = (() => {
  /* سقفان: بلا مرشّح نقرأ أحدث ٣٠٠ ونقولها على الشاشة، ومع مرشّح نقرأ من
     الخادم بحدوده ونرفع السقف. السقف المعلن خير من نتيجة مقصوصة بصمت. */
  const LIMIT = 300;
  const FILTERED_LIMIT = 500;
  const AREA_LABELS = {
    spiritual_note: 'النوتة الروحية',
    spiritual_note_monthly: 'اعتماد نوتة شهر',
    exam_grade: 'درجة امتحان',
    exam_schedule: 'جدول الامتحانات',
    term_settings: 'إعدادات الترم',
    term_result: 'نتيجة الترم',
    attendance: 'حضور الدارسين',
    servant_attendance: 'حضور الخدام',
    graduation: 'التخرج'
  };
  const PATH_LABELS = { direct: 'مباشر', approved: 'بعد اعتماد طلب' };
  const SLOW_MS = 8000;
  const store = { records: [], loading: false, loaded: false, failed: false, error: '', queried: null, cap: LIMIT, capped: false };

  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(String(value ?? '')) : String(value ?? ''));

  function areaLabel(area) { return AREA_LABELS[area] || String(area || '—'); }
  function pathLabel(path) { return PATH_LABELS[path] || String(path || '—'); }

  /* التاريخ قد يصل Timestamp من Firestore، أو Date، أو نصًا من سجل قديم. */
  function toDate(value) {
    if (!value) return null;
    if (typeof value?.toDate === 'function') { try { return value.toDate(); } catch (_) { return null; } }
    if (value instanceof Date) return value;
    if (typeof value?.seconds === 'number') return new Date(value.seconds * 1000);
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  function formatAt(value) {
    const date = toDate(value);
    if (!date) return '—';
    try {
      return date.toLocaleString('ar-EG', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
      });
    } catch (_) { return date.toISOString().slice(0, 16).replace('T', ' '); }
  }

  function dayKey(value) {
    const date = toDate(value);
    if (!date) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /* القيمة تُقرأ كما هي: الصح والغلط علامة، والنص كما كتبه صاحبه، والحقل المركّب نصًا مختصرًا. */
  function stepText(value) {
    if (value === true) return '✓';
    if (value === false) return '✗';
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'object') {
      try {
        const json = JSON.stringify(value);
        return json.length > 120 ? `${json.slice(0, 117)}…` : json;
      } catch (_) { return '—'; }
    }
    return String(value);
  }

  function recordText(record) {
    return [record?.target?.label, record?.target?.docId, record?.actorName].filter(Boolean).join(' ');
  }

  /* الترشيح داخل الصفحة: لا يعيد التحميل ولا يفقد المؤشر مكانه. */
  function matchesFilters(record, filters = {}) {
    const term = String(filters.student || '').trim().toLowerCase();
    if (term && !recordText(record).toLowerCase().includes(term)) return false;
    const area = String(filters.area || '');
    if (area && String(record?.area || '') !== area) return false;
    const day = dayKey(record?.at);
    if (filters.from && day && day < filters.from) return false;
    if (filters.to && day && day > filters.to) return false;
    return true;
  }

  function stepsHtml(steps) {
    const list = Array.isArray(steps) ? steps : [];
    if (!list.length) return '—';
    return list.map(step => {
      if (step?.notItemised) return `<div class="muted" style="font-size:12px">و${esc(step.notItemised)} خطوة أخرى بلا تفصيل</div>`;
      return `<div style="font-size:12px"><code>${esc(step?.field || '')}</code>`
        + ` <span style="color:#9ca3af">${esc(stepText(step?.before))}</span>`
        + ` ← <strong>${esc(stepText(step?.after))}</strong></div>`;
    }).join('');
  }

  /* حدود الاستعلام كما يذهب بها إلى الخادم: التاريخ والمجال. البحث بالاسم
     نصّي، ويُطبَّق على ما قرأه الاستعلام، والسقف يُعلن على الشاشة. */
  function boundsOf(filters = {}) {
    return { from: String(filters.from || ''), to: String(filters.to || ''), area: String(filters.area || '') };
  }

  function hasBounds(bounds) {
    return Boolean(bounds.from || bounds.to || bounds.area);
  }

  function sameBounds(a, b) {
    return JSON.stringify(a || {}) === JSON.stringify(b || {});
  }

  /* التحميل لا يعيد تشغيل نفسه أبدًا: محاولة واحدة عند الفتح، وإن فشلت
     تُعلن الفشل وتعطي زر إعادة، ولا يُعاد الطلب من الرسم التالي. تكرار
     الطلب من داخل الرسم كان يجدّد الرسم كله في حلقة تُجمّد الصفحة. */
  async function load(filters = {}, options = {}) {
    const bounds = boundsOf(filters);
    if (store.loading) return store.records;
    if (store.loaded && !options.force && sameBounds(store.queried, bounds)) return store.records;
    store.loading = true;
    store.error = '';
    const cap = options.limit || (hasBounds(bounds) ? FILTERED_LIMIT : LIMIT);
    let watchdog = null;
    try {
      if (typeof getDocs !== 'function' || typeof collection !== 'function' || typeof db === 'undefined') {
        throw new Error('قاعدة البيانات غير متاحة الآن.');
      }
      const constraints = [];
      if (bounds.from) constraints.push(where('at', '>=', new Date(`${bounds.from}T00:00:00`)));
      if (bounds.to) constraints.push(where('at', '<=', new Date(`${bounds.to}T23:59:59`)));
      if (bounds.area) constraints.push(where('area', '==', bounds.area));
      const request = getDocs(query(collection(db, 'changeRecords'), ...constraints, orderBy('at', 'desc'), limit(cap)));
      /* سقف انتظار: طلب لا يعود لا يُترك يجمّد الشاشة على «جارٍ التحميل» */
      const timeout = new Promise((_resolve, reject) => {
        watchdog = setTimeout(() => {
          const slow = new Error('change-log-timeout');
          slow.code = 'slow';
          reject(slow);
        }, SLOW_MS);
      });
      const snap = await Promise.race([request, timeout]);
      store.records = snap.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
      store.queried = bounds;
      store.cap = cap;
      store.capped = snap.docs.length >= cap;
      store.loaded = true;
      store.failed = false;
    } catch (error) {
      /* الخطأ الحقيقي في الطرفية كما هو: رسالة الشاشة للمستخدم، والسجل للمطوّر */
      console.error('ChangeLog.load', error?.code || error?.name || '', error?.message || error, error);
      store.failed = true;
      store.error = error?.code === 'permission-denied'
        ? 'قراءة السجل متاحة للأب الكاهن وأمين الخدمة فقط.'
        : (error?.code === 'failed-precondition'
          ? 'هذا الترشيح يحتاج فهرسًا على الخادم لم يُنشر بعد. اضبط التاريخ أو أزل المجال.'
          : (error?.code === 'slow'
            ? 'تأخّر تحميل السجل أكثر من المتوقع. اضغط «إعادة المحاولة»، وإن تكرر فضيّق المدى الزمني.'
            : 'تعذّر تحميل السجل الآن. اضغط «إعادة المحاولة».'));
    } finally {
      if (watchdog) clearTimeout(watchdog);
      store.loading = false;
    }
    return store.records;
  }

  /* رسم واحد بعد اكتمال التحميل، لا أكثر: يمنع جدولة رسمين متتاليين. */
  function renderOnce() {
    if (renderOnce.queued) return;
    renderOnce.queued = true;
    setTimeout(() => {
      renderOnce.queued = false;
      if (typeof renderApp === 'function') renderApp();
    }, 0);
  }

  function ensureLoaded() {
    if (store.loaded || store.loading || store.failed) return;
    if (ensureLoaded.scheduled) return;
    ensureLoaded.scheduled = true;
    setTimeout(() => {
      ensureLoaded.scheduled = false;
      if (store.loaded || store.loading || store.failed) return;
      load(store.queried || {}).then(() => renderOnce());
    }, 0);
  }

  function reload() {
    store.loaded = false;
    store.failed = false;
    const bounds = boundsOf({
      from: document.getElementById('changeLogFrom')?.value || '',
      to: document.getElementById('changeLogTo')?.value || '',
      area: document.getElementById('changeLogArea')?.value || ''
    });
    return load(bounds, { force: true }).then(() => renderOnce());
  }

  function loadMore() {
    store.loaded = false;
    store.failed = false;
    return load(store.queried || {}, { force: true, limit: (store.cap || LIMIT) * 4 }).then(() => renderOnce());
  }

  /* تغيير تاريخ أو مجال = استعلام جديد على الخادم. تغيير الاسم = ترشيح
     داخل ما قُرئ، فلا رحلة أخرى إلى الخادم. */
  function applyFilters() {
    const filters = boundsOf({
      from: document.getElementById('changeLogFrom')?.value || '',
      to: document.getElementById('changeLogTo')?.value || '',
      area: document.getElementById('changeLogArea')?.value || ''
    });
    if (!sameBounds(filters, store.queried)) {
      store.loaded = false;
      store.failed = false;
      return load(filters, { force: true }).then(() => renderOnce());
    }
    filterRows();
    return Promise.resolve();
  }

  function filterRows() {
    const term = document.getElementById('changeLogStudent')?.value || '';
    let shown = 0;
    document.querySelectorAll('[data-cl-row]').forEach(row => {
      const record = store.records.find(item => String(item.id) === row.dataset.clRow);
      const visible = record ? matchesFilters(record, { student: term }) : false;
      row.hidden = !visible;
      if (visible) shown += 1;
    });
    const count = document.getElementById('changeLogCount');
    if (count) count.textContent = String(shown);
    const empty = document.getElementById('changeLogEmpty');
    if (empty) empty.hidden = shown !== 0;
  }

  function renderRows() {
    if (!store.records.length) return '';
    return store.records.map(record => `<tr data-cl-row="${esc(record.id)}">
        <td style="white-space:nowrap">${esc(formatAt(record.at))}</td>
        <td>${esc(record.actorName || '—')}</td>
        <td>${esc(record.actorRole || '—')}</td>
        <td>${esc(areaLabel(record.area))}</td>
        <td>${esc(pathLabel(record.path))}</td>
        <td>${esc(record.target?.label || record.target?.docId || '—')}</td>
        <td>${stepsHtml(record.steps)}</td>
        <td>${esc(record.reason || '—')}</td>
      </tr>`).join('');
  }

  function render() {
    ensureLoaded();
    const areas = Object.entries(AREA_LABELS);
    const queried = store.queried || {};
    const scopeLine = hasBounds(queried)
      ? `مقروء من الخادم بحدودك: ${[queried.area ? `المجال «${areaLabel(queried.area)}»` : '', queried.from ? `من ${queried.from}` : '', queried.to ? `إلى ${queried.to}` : ''].filter(Boolean).join(' • ')} — والبحث بالاسم داخل هذه النتائج.`
      : `أحدث ${store.cap} تغيير في السجل. لرؤية الأقدم اضبط تاريخًا أو مجالًا، أو اقرأ أكثر.`;
    const capLine = store.capped
      ? `<div class="warn-msg">بلغت النتائج سقف القراءة (${store.cap}) — قد يوجد أقدم لم يُقرأ. ضيّق المدى الزمني أو المجال.</div>`
      : '';
    const body = store.error
      ? `<div class="warn-msg">${esc(store.error)} <button class="btn btn-outline btn-sm" onclick="ChangeLog.reload()">إعادة المحاولة</button></div>`
      : (store.loading && !store.records.length
        ? '<div class="info-msg">جارٍ تحميل السجل…</div>'
        : `<div class="table-wrap"><table class="data-table">
            <thead><tr><th>التاريخ والوقت</th><th>من</th><th>الدور</th><th>المجال</th><th>المسار</th><th>الهدف</th><th>ما تحرّك (قبل ← بعد)</th><th>السبب</th></tr></thead>
            <tbody>${renderRows()}<tr id="changeLogEmpty" ${store.records.length ? 'hidden' : ''}><td colspan="8">لا يوجد تغيير مسجّل بعد.</td></tr></tbody>
          </table></div>`);
    return `<div class="card mb-2" id="changeLogRoot">
      <div class="flex-between mb-2">
        <div class="card-title">📜 سجل التغيير</div>
        <div class="row-acts">
          <button class="btn btn-outline btn-sm" onclick="ChangeLog.loadMore()">⬇️ اقرأ أكثر</button>
          <button class="btn btn-outline btn-sm" onclick="ChangeLog.reload()">🔄 تحديث</button>
        </div>
      </div>
      <div class="gold-line"></div>
      <div class="info-msg">كل تغيير يظهر هنا بمن غيّره ومتى وما تحرّك قبل وبعد. «مباشر» يعني أن صاحب الصلاحية غيّر بنفسه، و«بعد اعتماد طلب» يعني أن التغيير جاء من اعتماد طلب مرفوع.</div>
      <div class="filters-bar">
        <div class="search-box filter-item"><label>الدارس أو الهدف</label><input id="changeLogStudent" type="search" placeholder="الاسم أو الكود" oninput="ChangeLog.filterRows()"></div>
        <div class="filter-item"><label>من تاريخ</label><input id="changeLogFrom" type="date" value="${esc(queried.from || '')}" onchange="ChangeLog.applyFilters()"></div>
        <div class="filter-item"><label>إلى تاريخ</label><input id="changeLogTo" type="date" value="${esc(queried.to || '')}" onchange="ChangeLog.applyFilters()"></div>
        <div class="filter-item"><label>المجال</label><select id="changeLogArea" onchange="ChangeLog.applyFilters()">
          <option value="">الكل</option>
          ${areas.map(([key, label]) => `<option value="${esc(key)}" ${queried.area === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select></div>
        <div class="info-msg" style="margin:0">معروض: <strong id="changeLogCount">${store.records.length}</strong> تغيير</div>
      </div>
      <div class="info-msg">${esc(scopeLine)}</div>
      ${capLine}
      ${body}
    </div>`;
  }

  return { LIMIT, FILTERED_LIMIT, SLOW_MS, AREA_LABELS, PATH_LABELS, store, areaLabel, pathLabel, toDate, formatAt, dayKey, stepText, matchesFilters, stepsHtml, boundsOf, hasBounds, sameBounds, render, load, reload, loadMore, applyFilters, filterRows, ensureLoaded };
})();
