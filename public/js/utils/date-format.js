/* تنسيق التواريخ والشهور للعرض والتعديل.
   التاريخ يُقرأ ويُكتب بصيغة يوم/شهر/سنة، وبجانبه صيغة عربية صريحة (٥ يناير ٢٠٢٧)،
   لأن 01/05/2027 تُقرأ خطأً كأنها أول مايو. الشهر يُعرض باسمه العربي لا بالاسم الإنجليزي.

   كل حقل تاريخ في النظام يفتح منتقي التاريخ المشترك (DatePicker) نفسه:
   الحقل المرئي نصّي (يوم/شهر/سنة) ويظل قابلًا للكتابة، والضغط عليه يفتح تقويمًا عربيًا
   فيه تنقّل بالشهر والسنة. القيمة المحفوظة تبقى ISO (YYYY-MM-DD) في حقل مخفي بنفس
   المعرّف، فلا يتغير ما يُكتب إلى Firestore ولا طريقة قراءة أي شاشة للحقل. */
const DateFmt = {
  AR_MONTHS: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],

  /* أرقام عربية هندية للعرض النصي */
  arabicNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '';
    return String(number).replace(/\d/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
  },

  /* يقبل YYYY-MM-DD أو Date أو طابعًا زمنيًا ويعيد [سنة، شهر، يوم] */
  parts(value) {
    if (!value) return null;
    let date;
    if (value instanceof Date) date = value;
    else {
      const text = String(value);
      const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
      date = new Date(text);
    }
    if (!date || Number.isNaN(date.getTime())) return null;
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
  },

  /* 05/01/2027 */
  dmy(value) {
    const parts = this.parts(value);
    if (!parts) return '—';
    return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`;
  },

  /* 5 يناير 2027 — أرقام لاتينية: «٥» العربية الهندية تُقرأ كصفر على شاشة الهاتف */
  arabic(value) {
    const parts = this.parts(value);
    if (!parts) return '—';
    return `${parts.day} ${this.AR_MONTHS[parts.month - 1]} ${parts.year}`;
  },

  /* الصيغة العربية كثلاث كلمات منفصلة داخل حاوية ltr، فلا يعيد المتصفح ترتيبها
     ولا تلتصق السنة بالشهر: ٥ يناير ٢٠٢٧ */
  arabicHtml(value) {
    const parts = this.parts(value);
    if (!parts) return '—';
    const word = text => `<span style="unicode-bidi:isolate">${text}</span>`;
    /* أرقام لاتينية داخل الصيغة العربية: «٥» العربية الهندية تُقرأ كصفر على شاشة الهاتف */
    return `<span dir="ltr" style="unicode-bidi:isolate;display:inline-block">${word(parts.day)} ${word(this.AR_MONTHS[parts.month - 1])} ${word(parts.year)}</span>`;
  },

  /* الصيغة المقروءة: رقمي ltr، وبجانبه العربي، كل واحد في عنصره المنفصل */
  render(value, options = {}) {
    const iso = this.iso(value);
    if (!iso) return '—';
    const pieces = [];
    if (options.numeric !== false) {
      pieces.push(`<span dir="ltr" style="unicode-bidi:isolate;display:inline-block">${this.dmy(iso)}</span>`);
    }
    pieces.push(this.arabicHtml(iso));
    return pieces.join(' <span style="opacity:.55">·</span> ');
  },

  /* 05/01/2027 · ٥ يناير ٢٠٢٧ — علامتا RLM تثبتان اتجاه الصيغة العربية داخل أي سطر */
  both(value) {
    const parts = this.parts(value);
    if (!parts) return '—';
    return `${this.dmy(value)} · \u200F${this.arabic(value)}\u200F`;
  },

  /* ديسمبر ٢٠٢٦ من YYYY-MM */
  monthLabel(monthKey) {
    const match = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
    if (!match) return String(monthKey || '—');
    return `${this.AR_MONTHS[Number(match[2]) - 1] || ''} ${this.arabicNumber(match[1])}`.trim();
  },

  /* قائمة أشهر حول شهر مختار: ١٢ شهرًا قبله و١٢ بعده */
  monthOptions(selected) {
    const match = String(selected || '').match(/^(\d{4})-(\d{2})$/);
    const today = new Date();
    const base = match ? { year: Number(match[1]), month: Number(match[2]) } : { year: today.getFullYear(), month: today.getMonth() + 1 };
    const list = [];
    for (let offset = -12; offset <= 12; offset++) {
      const total = base.year * 12 + (base.month - 1) + offset;
      const year = Math.floor(total / 12);
      const month = total % 12 + 1;
      const key = `${year}-${String(month).padStart(2, '0')}`;
      list.push({ key, label: this.monthLabel(key) });
    }
    return list;
  },

  /* يحوّل حقل الشهر إلى قائمة أشهر عربية بنفس المعرف والحدث، فيبقى this.value = YYYY-MM */
  upgradeMonthInput(input) {
    if (!input || input.dataset.dateFmtMonth === 'true') return;
    const select = document.createElement('select');
    for (const attribute of Array.from(input.attributes)) {
      if (['type', 'value'].includes(attribute.name)) continue;
      try { select.setAttribute(attribute.name, attribute.value); } catch (_) { /* سمة غير قابلة للنسخ */ }
    }
    const options = this.monthOptions(input.value);
    if (input.value && !options.some(item => item.key === input.value)) {
      options.unshift({ key: input.value, label: this.monthLabel(input.value) });
    }
    select.innerHTML = options.map(item => `<option value="${item.key}" ${item.key === input.value ? 'selected' : ''}>${item.label}</option>`).join('');
    select.dataset.dateFmtMonth = 'true';
    input.replaceWith(select);
  },

  /* 05/01/2027 إلى 2027-01-05، ويرفض ما ليس تاريخًا */
  parseDmy(text) {
    const match = String(text || '').trim().match(/^(\d{1,2})[\/\-.]{1}(\d{1,2})[\/\-.]{1}(\d{4})$/);
    if (!match) return '';
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return '';
    const probe = new Date(year, month - 1, day);
    if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return '';
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  },

  iso(value) {
    const parts = this.parts(value);
    if (!parts) return '';
    return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  },

  /* حقل التاريخ: يُقرأ ويُكتب يوم/شهر/سنة، والضغط عليه يفتح التقويم المشترك،
     والقيمة المحفوظة تبقى ISO في حقل مخفي بنفس المعرّف،
     وبجانبه الصيغة العربية الصريحة (٥ يناير ٢٠٢٧) فلا يلتبس الشهر باليوم. */
  upgradeDateInput(input) {
    if (!input || input.dataset.dateFmtHint === 'true') return;
    input.dataset.dateFmtHint = 'true';
    const min = input.getAttribute('min') || '';
    const max = input.getAttribute('max') || '';
    const iso = this.iso(input.value);

    const text = document.createElement('input');
    text.type = 'text';
    for (const attribute of Array.from(input.attributes)) {
      if (['type', 'id', 'value', 'min', 'max', 'onchange', 'oninput', 'data-native-date'].includes(attribute.name)) continue;
      try { text.setAttribute(attribute.name, attribute.value); } catch (_) { /* سمة غير قابلة للنسخ */ }
    }
    text.setAttribute('placeholder', 'يوم/شهر/سنة');
    text.setAttribute('inputmode', 'numeric');
    text.setAttribute('maxlength', '10');
    text.setAttribute('autocomplete', 'off');
    text.setAttribute('dir', 'ltr');
    text.classList.add('dp-input');
    text.style.textAlign = 'center';
    text.value = iso ? this.dmy(iso) : '';

    input.type = 'hidden';
    input.style.display = 'none';
    input.value = iso;

    const wrap = document.createElement('span');
    wrap.className = 'dp-field';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'dp-toggle';
    toggle.title = 'اختيار من التقويم';
    toggle.setAttribute('aria-label', 'اختيار من التقويم');
    toggle.textContent = '📅';
    wrap.append(text, toggle);

    const hint = document.createElement('small');
    hint.className = 'date-hint';
    hint.style.display = 'block';
    hint.style.marginTop = '4px';
    hint.style.color = '#5b6b80';
    hint.style.textAlign = 'right';
    const numericSpan = document.createElement('span');
    numericSpan.setAttribute('dir', 'ltr');
    numericSpan.style.unicodeBidi = 'isolate';
    numericSpan.style.display = 'inline-block';
    const arabicSpan = document.createElement('span');
    arabicSpan.setAttribute('dir', 'ltr');
    arabicSpan.style.unicodeBidi = 'isolate';
    arabicSpan.style.display = 'inline-block';
    const arabicWord = text => {
      const word = document.createElement('span');
      word.style.unicodeBidi = 'isolate';
      word.textContent = text;
      return word;
    };
    const separator = document.createElement('span');
    separator.textContent = ' · ';
    separator.style.opacity = '0.55';
    const paint = parsedIso => {
      hint.style.color = '#5b6b80';
      numericSpan.textContent = parsedIso ? this.dmy(parsedIso) : '';
      const parts = parsedIso ? this.parts(parsedIso) : null;
      if (parts) {
        arabicSpan.replaceChildren(
          arabicWord(String(parts.day)),
          document.createTextNode(' '),
          arabicWord(this.AR_MONTHS[parts.month - 1]),
          document.createTextNode(' '),
          arabicWord(String(parts.year))
        );
      } else {
        arabicSpan.textContent = '';
      }
      hint.replaceChildren(numericSpan, separator, arabicSpan);
    };
    paint(iso);

    /* كتابة القيمة في الحقل المخفي: تغيير واحد يُطلق change مرة واحدة فقط،
       حتى لا تُعاد الشاشة أثناء الكتابة حرفًا بحرف. */
    const commit = (parsedIso, notify) => {
      const value = parsedIso || '';
      const changed = (input.value || '') !== value;
      input.value = value;
      if (changed && notify) input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    text.__dpCommit = commit;

    input.insertAdjacentElement('afterend', wrap);
    wrap.insertAdjacentElement('afterend', hint);

    const readText = () => {
      const raw = text.value.trim();
      if (!raw) return { value: '', valid: true };
      const parsed = this.parseDmy(raw);
      if (!parsed) return { value: '', valid: false };
      if (min && parsed < min) return { value: '', valid: false };
      if (max && parsed > max) return { value: '', valid: false };
      return { value: parsed, valid: true };
    };

    /* الكتابة اليدوية تعمل كما هي: ما يُكتب صحيحًا يُحفظ فورًا، وما لا يُقرأ يُمسح */
    const syncFromText = (strict, notify) => {
      const result = readText();
      if (result.valid) {
        if (result.value) text.value = this.dmy(result.value);
        paint(result.value);
        commit(result.value, notify);
        return;
      }
      hint.textContent = 'تاريخ غير صالح — اكتب يوم/شهر/سنة';
      hint.style.color = '#c62828';
      if (strict) text.value = '';
      commit('', notify);
    };

    text.addEventListener('input', () => syncFromText(false, false));
    text.addEventListener('change', () => syncFromText(true, true));
    text.addEventListener('blur', () => { syncFromText(true, true); DatePicker.close(); });
    text.addEventListener('click', () => DatePicker.open(text, input));
    text.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' && event.altKey) { event.preventDefault(); DatePicker.open(text, input); }
      if (event.key === 'Escape') DatePicker.close();
    });
    toggle.addEventListener('mousedown', event => event.preventDefault());
    toggle.addEventListener('click', () => {
      if (DatePicker.isOpenFor(text)) DatePicker.close();
      else DatePicker.open(text, input);
    });
  },

  upgradeAll(root) {
    const scope = root || document;
    scope.querySelectorAll('input[type="month"]').forEach(input => this.upgradeMonthInput(input));
    scope.querySelectorAll('input[type="date"]').forEach(input => this.upgradeDateInput(input));
  },

  /* كل شاشة تُعاد رسمها تُرقّى تلقائيًا، فلا يبقى حقل بصيغة إنجليزية أو تاريخ ملتبس */
  watch() {
    if (typeof MutationObserver === 'undefined') return;
    this.upgradeAll(document);
    const observer = new MutationObserver(mutations => {
      mutations.forEach(mutation => {
        mutation.addedNodes.forEach(node => {
          if (node.nodeType !== 1) return;
          if (node.matches?.('input[type="date"], input[type="month"]')) this.upgradeAll(node.parentNode || document);
          else if (node.querySelector?.('input[type="date"], input[type="month"]')) this.upgradeAll(node);
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
};

/* منتقي التاريخ المشترك: تقويم واحد عربي RTL يفتح من أي حقل تاريخ في النظام.
   لا يكتب في Firestore بنفسه؛ يعيد القيمة ISO إلى الحقل المخفي عبر text.__dpCommit. */
const DatePicker = {
  WEEKDAYS: ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'],
  popup: null,
  text: null,
  hidden: null,
  view: { year: 2026, month: 1 },
  min: '',
  max: '',

  now() {
    const date = new Date();
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
  },

  iso(year, month, day) {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  },

  daysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  },

  /* 0 = الأحد */
  firstWeekday(year, month) {
    return new Date(year, month - 1, 1).getDay();
  },

  /* خلايا الشهر: '' لخلايا الفراغ قبل أول يوم، ثم ISO لكل يوم */
  monthCells(year, month) {
    const cells = [];
    for (let blank = 0; blank < this.firstWeekday(year, month); blank++) cells.push('');
    const total = this.daysInMonth(year, month);
    for (let day = 1; day <= total; day++) cells.push(this.iso(year, month, day));
    return cells;
  },

  /* نطاق السنوات في القائمة: من min/max إن وُجدا، وإلا 1940 حتى السنة القادمة */
  yearRange() {
    const current = this.now().year;
    const low = Number(String(this.min || '').slice(0, 4)) || Math.min(current, 1940);
    const high = Number(String(this.max || '').slice(0, 4)) || current + 1;
    return { low: Math.min(low, current), high: Math.max(high, current) };
  },

  allowed(value) {
    if (!value) return true;
    if (this.min && value < this.min) return false;
    if (this.max && value > this.max) return false;
    return true;
  },

  isOpenFor(text) {
    return this.isOpen() && this.text === text;
  },

  isOpen() {
    return !!(this.popup && this.popup.style.display !== 'none');
  },

  ensure() {
    if (this.popup && this.popup.isConnected) return this.popup;
    const popup = document.createElement('div');
    popup.className = 'dp-popup';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('dir', 'rtl');
    popup.setAttribute('aria-label', 'اختيار التاريخ');
    popup.style.display = 'none';
    document.body.appendChild(popup);
    /* الضغط داخل التقويم لا يسحب التركيز من الحقل، فلا يُغلق قبل اختيار اليوم */
    popup.addEventListener('mousedown', event => event.preventDefault());
    popup.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.dataset.step) { this.setView(this.view.year, this.view.month + Number(target.dataset.step)); return; }
      if (target.dataset.iso) { this.choose(target.dataset.iso); return; }
      if (target.dataset.today) {
        const today = this.now();
        const value = this.iso(today.year, today.month, today.day);
        if (this.allowed(value)) this.choose(value);
        else this.setView(today.year, today.month);
        return;
      }
      if (target.dataset.clear) this.choose('');
    });
    popup.addEventListener('change', event => {
      const target = event.target;
      if (target.classList.contains('dp-month')) this.setView(this.view.year, Number(target.value));
      else if (target.classList.contains('dp-year')) this.setView(Number(target.value), this.view.month);
    });
    /* التمرير لا يغلق التقويم: يتبعه، وإن خرج الحقل من الشاشة أُغلق */
    window.addEventListener('scroll', () => {
      if (!this.isOpen()) return;
      const rect = this.text ? this.text.getBoundingClientRect() : null;
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) { this.close(); return; }
      this.position();
    }, true);
    window.addEventListener('resize', () => { if (this.isOpen()) this.position(); });
    document.addEventListener('mousedown', event => {
      if (!this.isOpen()) return;
      if (this.popup.contains(event.target)) return;
      if (this.text && (event.target === this.text || this.text.parentNode?.contains(event.target))) return;
      this.close();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') this.close(); });
    this.popup = popup;
    return popup;
  },

  open(text, hidden) {
    if (!text || !hidden) return;
    this.text = text;
    this.hidden = hidden;
    this.min = hidden.getAttribute('min') || '';
    this.max = hidden.getAttribute('max') || '';
    const current = DateFmt.iso(hidden.value);
    const parts = current ? DateFmt.parts(current) : this.now();
    this.view = { year: parts.year, month: parts.month };
    this.ensure();
    this.popup.style.display = 'block';
    this.paint();
    this.position();
  },

  close() {
    if (this.popup) this.popup.style.display = 'none';
  },

  position() {
    if (!this.text || !this.popup) return;
    const rect = this.text.getBoundingClientRect();
    const width = this.popup.offsetWidth || 292;
    const height = this.popup.offsetHeight || 330;
    const margin = 8;
    let top = rect.bottom + margin;
    if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - margin);
    let left = rect.right - width;
    left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - width - margin));
    this.popup.style.top = `${Math.round(top)}px`;
    this.popup.style.left = `${Math.round(left)}px`;
  },

  setView(year, month) {
    while (month > 12) { month -= 12; year += 1; }
    while (month < 1) { month += 12; year -= 1; }
    const range = this.yearRange();
    this.view = { year: Math.min(Math.max(year, range.low), range.high), month };
    this.paint();
  },

  choose(value) {
    if (!this.text || !this.hidden) return;
    const iso = value ? DateFmt.iso(value) : '';
    this.text.value = iso ? DateFmt.dmy(iso) : '';
    if (typeof this.text.__dpCommit === 'function') this.text.__dpCommit(iso, true);
    this.close();
  },

  paint() {
    const popup = this.ensure();
    const { year, month } = this.view;
    const range = this.yearRange();
    const selected = this.hidden ? DateFmt.iso(this.hidden.value) : '';
    const today = this.now();
    const todayIso = this.iso(today.year, today.month, today.day);
    const years = [];
    for (let value = range.low; value <= range.high; value++) years.push(value);

    const cells = this.monthCells(year, month).map(value => {
      if (!value) return '<span class="dp-cell dp-blank"></span>';
      const classes = ['dp-cell'];
      if (value === selected) classes.push('is-selected');
      if (value === todayIso) classes.push('is-today');
      const disabled = !this.allowed(value);
      return `<button type="button" class="${classes.join(' ')}" data-iso="${value}" ${disabled ? 'disabled' : ''}>${Number(value.slice(8))}</button>`;
    }).join('');

    popup.innerHTML = `
      <div class="dp-head">
        <button type="button" class="dp-nav" data-step="-1" title="الشهر السابق" aria-label="الشهر السابق">›</button>
        <select class="dp-month" aria-label="الشهر">${DateFmt.AR_MONTHS.map((name, index) => `<option value="${index + 1}" ${index + 1 === month ? 'selected' : ''}>${name}</option>`).join('')}</select>
        <select class="dp-year" aria-label="السنة">${years.map(value => `<option value="${value}" ${value === year ? 'selected' : ''}>${value}</option>`).join('')}</select>
        <button type="button" class="dp-nav" data-step="1" title="الشهر التالي" aria-label="الشهر التالي">‹</button>
      </div>
      <div class="dp-week">${this.WEEKDAYS.map(name => `<span>${name}</span>`).join('')}</div>
      <div class="dp-grid">${cells}</div>
      <div class="dp-foot">
        <button type="button" class="dp-today" data-today="1">اليوم</button>
        <button type="button" class="dp-clear" data-clear="1">مسح</button>
      </div>`;
  }
};
