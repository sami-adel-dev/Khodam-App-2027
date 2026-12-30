/* طابور القرارات: قائمة مرتبة أولًا، وبطاقة واحدة عند الطلب.
   كل قرار يحمل سبب انتظاره ودرجته، فالقرار الأعلى لا يضيع بين صفوف متساوية. */
const DecisionQueue = {
  PRIORITY: { critical: 3, high: 2, normal: 1 },
  PRIORITY_LABEL: { 3: 'عاجل', 2: 'مهم', 1: 'عادي' },
  PRIORITY_TONE: { 3: 'danger', 2: 'warning', 1: 'info' },

  /* درجة القرار من نوعه وأثره: ما يوقف ترمًا كاملًا قبل ما يخص دارسًا واحدًا */
  priorityOf(item = {}) {
    if (Number.isFinite(Number(item.priority))) return Number(item.priority);
    const affected = Number(item.affected || item.impact || 0);
    if (item.blocksTerm === true || affected >= 20) return 3;
    if (affected > 0 || item.needsSignature === true) return 2;
    return 1;
  },

  /* سبب الانتظار: من مين، ومن إمتى. الغياب سببٌ مقبول، والقدم يرفع الدرجة */
  waitReasonOf(item = {}, now = Date.now()) {
    if (item.waitReason) return String(item.waitReason);
    if (item.why) return String(item.why);
    const since = item.waitingSince || item.submittedAt || item.createdAt || '';
    const started = since ? new Date(since).getTime() : NaN;
    const who = item.from ? String(item.from) : '';
    if (!Number.isFinite(started)) return who ? `منتظر من ${who}` : 'مستني قرارك';
    const days = Math.max(0, Math.floor((now - started) / 86400000));
    const age = days === 0 ? 'من النهاردة' : days === 1 ? 'من يوم' : `من ${days} يوم`;
    return who ? `منتظر من ${who} — ${age}` : `منتظر ${age}`;
  },

  /* الترتيب: الدرجة أولًا، ثم الأقدم، ثم العنوان (ثابت لا يتغيّر بين رسمتين) */
  rank(items = [], now = Date.now()) {
    return (Array.isArray(items) ? items : [])
      .map((item, index) => {
        const priority = this.priorityOf(item);
        const started = new Date(item.waitingSince || item.submittedAt || item.createdAt || 0).getTime();
        return {
          ...item,
          index,
          priority,
          priorityLabel: this.PRIORITY_LABEL[priority],
          priorityTone: this.PRIORITY_TONE[priority],
          waitReason: this.waitReasonOf(item, now),
          age: Number.isFinite(started) ? started : 0
        };
      })
      .sort((left, right) => right.priority - left.priority
        || left.age - right.age
        || String(left.title || '').localeCompare(String(right.title || '')));
  },

  /* القائمة: سطر لكل قرار، والضغط يفتح بطاقته وحدها */
  renderList(items = [], options = {}) {
    const rows = this.rank(items, options.now);
    if (!rows.length) return '';
    const open = options.openCard || 'openDecisionCard';
    const esc = value => (typeof Helpers !== 'undefined' && Helpers.escapeHtml
      ? Helpers.escapeHtml(String(value == null ? '' : value))
      : String(value == null ? '' : value));
    return `<div class="table-wrap"><table class="decision-queue"><thead><tr><th>القرار</th><th>سبب الانتظار</th><th>الأولوية</th><th></th></tr></thead><tbody>
      ${rows.map(row => `<tr>
        <td data-label="القرار"><strong>${esc(row.icon || '')} ${esc(row.title || 'قرار')}</strong></td>
        <td data-label="سبب الانتظار"><small>${esc(row.waitReason)}</small></td>
        <td data-label="الأولوية"><span class="badge badge-${esc(row.priorityTone)}">${esc(row.priorityLabel)}</span></td>
        <td><button type="button" class="btn btn-sm btn-outline" onclick="${open}(${row.index})">افتح البطاقة</button></td>
      </tr>`).join('')}
    </tbody></table></div>`;
  },

  /* بطاقة قرار واحدة: التفاصيل والأرقام التي بُني عليها القرار، ثم الفعل */
  cardHtml(item = {}) {
    const esc = value => (typeof Helpers !== 'undefined' && Helpers.escapeHtml
      ? Helpers.escapeHtml(String(value == null ? '' : value))
      : String(value == null ? '' : value));
    const numbers = Array.isArray(item.numbers) ? item.numbers : [];
    return `<h3>${esc(item.icon || '✅')} ${esc(item.title || 'قرار')}</h3>
      <div class="gold-line"></div>
      <div class="info-msg"><strong>سبب الانتظار:</strong> ${esc(this.waitReasonOf(item))} · <span class="badge badge-${esc(this.PRIORITY_TONE[this.priorityOf(item)])}">${esc(this.PRIORITY_LABEL[this.priorityOf(item)])}</span></div>
      ${item.detail ? `<div class="footnote">${esc(item.detail)}</div>` : ''}
      ${numbers.length ? `<div class="stats-grid">${numbers.map(row => `<div class="stat-card"><div class="num">${esc(row.value)}</div><div class="lbl">${esc(row.label)}</div></div>`).join('')}</div>` : ''}
      ${item.impact ? `<div class="footnote">${item.impact}</div>` : ''}`;
  },

  /* فتح البطاقة في نافذة واحدة فوق الشاشة */
  open(items = [], index = 0, options = {}) {
    const rows = this.rank(items, options.now);
    const item = rows[index];
    if (!item) return false;
    /* زرار بلا مسار لا يُرسم: كان يصبح زر إغلاق اسمه يوهم أنه قرار */
    const actions = (Array.isArray(item.actions) ? item.actions : []).filter(action => action && action.onClick);
    if (typeof showModal === 'function') {
      showModal(`${this.cardHtml(item)}
        <div class="modal-actions">
          ${actions.map(action => `<button type="button" class="btn ${action.variant === 'primary' ? 'btn-gold' : 'btn-outline'}" onclick="${action.onClick || 'closeModal()'}">${action.icon || ''} ${action.label || ''}</button>`).join('')}
          <button type="button" class="btn btn-outline" onclick="closeModal()">إغلاق</button>
        </div>`);
      return true;
    }
    return false;
  }
};

if (typeof module !== 'undefined' && module.exports) module.exports = DecisionQueue;
