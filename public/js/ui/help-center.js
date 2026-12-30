/* ============================================================
   مركز المساعدة — كل شرح النظام في مكان واحد، مُرشَّح بالدور
   ------------------------------------------------------------
   الشاشات تحتفظ بالحكم والأرقام فقط، وتفتح الموضوع من هنا بـ«؟».
   الموضوعات تأتي من HelpContent، والترشيح من نوع الحساب ودوره.
   ============================================================ */
const HelpCenter = {
  _query: '',
  sections() {
    return [
      { key: 'student', title: 'للدارس', icon: '👨‍🎓' },
      { key: 'staff', title: 'للخدمة', icon: '🧑‍🏫' },
      { key: 'tabs', title: 'دليل التبويبات', icon: '🧭' }
    ];
  },
  user() { return (typeof State !== 'undefined') ? State.currentUser : null; },
  topics(user) {
    if (typeof HelpContent === 'undefined') return [];
    return HelpContent.visible(user || this.user());
  },
  matches(topic, query) {
    if (!query) return true;
    const haystack = `${topic.title || ''} ${topic.keywords || ''} ${topic.section || ''}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  },
  /* القائمة بعد البحث — مصدر واحد للعرض وللعدّاد حتى لا يختلفا. */
  filtered() {
    return this.topics().filter(topic => this.matches(topic, this._query));
  },
  /* صيغة العدد في العربية تتغيّر مع العدد: واحد، مثنى، جمع، ثم التمييز المفرد. */
  countLabel(count) {
    const n = Number(count) || 0;
    if (!n) return 'لا نتائج';
    if (n === 1) return 'موضوع واحد';
    if (n === 2) return 'موضوعان';
    if (n <= 10) return `${n} موضوعات`;
    return `${n} موضوعًا`;
  },
  card(topic) {
    return `<button type="button" class="help-card" onclick="openHelpTopic('${topic.id}')">
        <span class="help-card-icon">${topic.icon || '📄'}</span>
        <span class="help-card-title">${Helpers.escapeHtml(topic.title || '')}</span>
      </button>`;
  },
  /* صف الموضوع: العنوان، وتحته ما يقوله الشرح نفسه عنه، ثم زر يفتحه */
  row(topic) {
    const sub = topic.summary || topic.keywords || '';
    return `<tr>
      <td><div class="help-row-title">${Helpers.escapeHtml(topic.title || '')}</div>${sub ? `<div class="help-row-sub">${Helpers.escapeHtml(sub)}</div>` : ''}</td>
      <td style="width:1%"><button type="button" class="btn btn-ghost btn-sm" onclick="openHelpTopic('${topic.id}')">افتح</button></td>
    </tr>`;
  },
  listHtml() {
    const list = this.filtered();
    if (!list.length) return `<div class="info-msg">لا يوجد شرح مطابق. جرّب كلمة أخرى.</div>`;
    return this.sections().map(section => {
      const items = list.filter(topic => topic.section === section.key);
      if (!items.length) return '';
      return `<div class="help-section">
          <div class="help-section-title">${section.icon} ${section.title}</div>
          <div class="table-wrap"><table><tbody>${items.map(topic => this.row(topic)).join('')}</tbody></table></div>
        </div>`;
    }).join('');
  },
  style() {
    return `<style>
      .help-wrap{max-width:1100px}
      .help-search{width:100%;max-width:420px;padding:9px 12px;border:1px solid #c3cfdd;border-radius:8px;font:inherit;margin:6px 0 14px}
      .help-section{margin-bottom:18px}
      .help-section-title{font-weight:700;margin:6px 0 8px;color:#1b3a5c}
      .help-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
      .help-card{display:flex;align-items:center;gap:9px;text-align:right;background:#fff;border:1px solid #d7e0ea;border-radius:10px;padding:11px 12px;cursor:pointer;font:inherit;color:#17304d}
      .help-card:hover{border-color:#8fb0cf;background:#f6faff}
      .help-card-icon{font-size:18px}
      .help-card-title{font-weight:600;line-height:1.4}
      .help-link{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;border:1px solid #b9c8d8;background:#f2f7fc;color:#1f4b76;font-weight:700;font-size:12px;line-height:1;cursor:pointer;padding:0;vertical-align:middle}
      .help-link:hover{background:#e3eefa;border-color:#8fb0cf}
      .help-row-title{font-weight:700;color:var(--navy)}
      .help-row-sub{font-size:13px;color:var(--muted);margin-top:2px}
      .help-topic p{margin:8px 0;line-height:1.85}
      .help-topic ul{margin:8px 0;padding-inline-start:22px;line-height:1.85}
      .help-topic li{margin:4px 0}
    </style>`;
  },
  render() {
    const user = this.user();
    const topics = this.topics(user);
    if (!topics.length) return `<div class="warn-msg">لا يوجد شرح متاح لهذا الحساب.</div>`;
    /* اسم الدور من نوع الحساب نفسه: لا تسمية مخترعة حين لا يجد المساعد تسمية */
    const roleLabel = (() => {
      try {
        const display = Helpers.getRoleDisplay(user?.data || user);
        if (display && display.label) return display.label;
      } catch { /* لا تسمية من المساعد */ }
      if (!user) return '';
      if (user.type === 'student') return 'دارس';
      if (user.type === 'servant') return 'خادم';
      try {
        if (Helpers.isFatherPriest(user.data)) return 'أب كاهن';
        if (Helpers.isDeveloper(user)) return 'مسؤول النظام';
        if (Helpers.isServiceManager(user.data)) return 'أمين الخدمة';
      } catch { /* نوع غير معروف */ }
      return 'مسؤول';
    })();
    const total = (typeof HelpContent !== 'undefined' && Array.isArray(HelpContent.topics)) ? HelpContent.topics.length : topics.length;
    return `${this.style()}
      <div class="help-wrap">
        <div class="toolbar">
          <div class="search">
            <input id="helpSearch" type="search" placeholder="ابحث في المساعدة: «النوتة» · «الأهلية» · «التأخير»" oninput="filterHelpTopics(this.value)">
          </div>
          <div class="spacer"></div>
          ${roleLabel ? `<div class="chip navy">مرشّح لدورك: ${Helpers.escapeHtml(roleLabel)}</div>` : ''}
          <div class="chip">${Helpers.escapeHtml(this.countLabel(total))} في المركز</div>
        </div>
        <div class="card">
          <div class="card-title">❓ مواضيع تخصّك</div>
          <div class="card-note">${this.countLabel(total)} في مركز المساعدة، وتظهر لك المواضيع التي تخصّ دورك فقط. الأرقام في الشرح تُقرأ من الإعدادات لا تُكتب.</div>
          <div class="gold-line"></div>
          <div id="helpList">${this.listHtml()}</div>
        </div>
      </div>`;
  },
  open(id) {
    const topic = (typeof HelpContent !== 'undefined') ? HelpContent.topic(id) : null;
    const user = this.user();
    if (!topic || (typeof HelpContent !== 'undefined' && !HelpContent.canSee(topic, user))) {
      if (typeof showToast === 'function') showToast('هذا الشرح غير متاح لهذا الحساب', 'warning');
      return;
    }
    const body = (typeof topic.body === 'function') ? topic.body() : String(topic.body || '');
    const html = `<div class="help-topic">
        <h3 class="modal-title">${topic.icon || '📄'} ${Helpers.escapeHtml(topic.title || '')}</h3>
        <div class="gold-line"></div>
        ${body}
        <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
      </div>`;
    if (typeof showModal === 'function') showModal(html);
  }
};

function renderHelpCenter() { return HelpCenter.render(); }
function openHelpTopic(id) { HelpCenter.open(id); }
function filterHelpTopics(value) {
  HelpCenter._query = String(value || '').trim();
  const host = document.getElementById('helpList');
  if (host) host.innerHTML = HelpCenter.listHtml();
  const counter = document.getElementById('helpCount');
  if (counter) counter.textContent = HelpCenter.countLabel(HelpCenter.filtered().length);
}
/* زر «؟» صغير يوضع بجوار عنوان الشاشة، ويفتح شرحها من مركز المساعدة. */
function helpLink(topicId, label = '؟') {
  return `<button type="button" class="help-link" onclick="openHelpTopic('${topicId}')" title="شرح هذه الشاشة" aria-label="شرح هذه الشاشة">${label}</button>`;
}
