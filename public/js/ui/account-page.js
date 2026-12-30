/* ============================================================
   الحساب والإعدادات — صفحة واحدة لكل الأدوار
   بيانات الحساب قراءةً فقط + تغيير كلمة المرور + جلساتي النشطة.
   التعديل يبقى في شاشة الخدام / شاشة الدارسين.
   ============================================================ */

/* سجل صاحب الجلسة: سجل الخادم/الأمين/الكاهن من دليل الخدام، أو سجل الدارس. */
function getMyAccountRecord() {
  const u = typeof State !== 'undefined' ? State.currentUser : null;
  if (!u) return {};
  if (u.type === 'student') return u.data || {};
  return typeof Helpers !== 'undefined' && typeof Helpers.getMyStaffRecord === 'function'
    ? Helpers.getMyStaffRecord()
    : (u.data || {});
}

/* الترم الجاري كما يعرفه النظام: الكتاب واسم الترم والعام الدراسي. */
function myAccountTermLine() {
  try {
    if (typeof TermPerformance === 'undefined' || typeof TermPerformance.period !== 'function') return '—';
    const period = TermPerformance.period();
    return [period?.studyBook, period?.termLabel, period?.academicYear].filter(Boolean).join(' — ') || '—';
  } catch (_) { return '—'; }
}

/* ملخص أداء الدارس من بياناته المحمّلة له وحده.
   النتيجة لا تظهر إلا بعد اعتمادها، كما في بطاقة النتيجة: الطالب يرى المعتمد لا المسودة. */
function myAccountPerformanceSummary(record) {
  try {
    if (typeof TermPerformance === 'undefined' || typeof TermPerformance.calculate !== 'function') return null;
    const termId = TermPerformance.currentTermId();
    const result = TermPerformance.calculate(record, termId);
    const entry = TermPerformance.resultEntry(record, termId) || {};
    const approved = entry.resultStatus === 'approved';
    const percent = value => (value === null || value === undefined || Number.isNaN(Number(value)))
      ? '—'
      : `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;
    return {
      attendance: percent(result?.attendance?.percentage),
      spiritual: percent(result?.spiritualCommitment),
      verdict: approved ? (entry.verdictLabel || '—') : 'لم تُعتمد بعد'
    };
  } catch (_) { return null; }
}

function toggleAccountPassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  if (btn) {
    btn.textContent = show ? '🙈' : '👁️';
    btn.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    btn.title = show ? 'إخفاء' : 'إظهار';
  }
}

function validateAccountPasswordForm() {
  const cur = document.getElementById('currentPassword')?.value || '';
  const next = document.getElementById('newPassword')?.value || '';
  const conf = document.getElementById('confirmPassword')?.value || '';
  const setRule = (id, state) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('ok', 'err');
    if (state === true) el.classList.add('ok');
    else if (state === false) el.classList.add('err');
  };
  setRule('pwRuleLen', next.length === 0 ? null : next.length >= 6);
  setRule('pwRuleDiff', (!cur || !next) ? null : next !== cur);
  setRule('pwRuleMatch', (!next && !conf) ? null : (next.length > 0 && next === conf));
}

function getMyActiveSessions(record) {
  const u = typeof State !== 'undefined' ? State.currentUser : null;
  const uid = u?.uid || u?.data?.uid || '';
  const userId = record?.id || u?.data?.id || '';
  const all = (typeof AppData !== 'undefined' && Array.isArray(AppData.activeSessions)) ? AppData.activeSessions : [];
  /* نشطة = معلَّمة نشطة AND نبضها حيّ (آخر ظهور خلال دقيقتين). الصفوف القديمة
     التي تُركت مفتوحة كانت تُحسب جلسات وهمية. */
  const alive = s => (typeof SessionTracker !== 'undefined' && typeof SessionTracker.isSessionActive === 'function')
    ? SessionTracker.isSessionActive(s)
    : Boolean(s?.isActive);
  const mine = all.filter(s => s && s.isActive && alive(s) && (
    (uid && s.uid === uid) || (userId && String(s.userId) === String(userId))
  ));
  mine.sort((a, b) => new Date(b.lastSeen || 0) - new Date(a.lastSeen || 0));
  /* جهاز واحد = سطر واحد: لو بقي أكثر من وثيقة لنفس البصمة، تُعرض الأحدث */
  const byDevice = [];
  const seen = new Set();
  mine.forEach(session => {
    const key = String(session.deviceFingerprint || session.id || session.sessionId || '');
    if (seen.has(key)) return;
    seen.add(key);
    byDevice.push(session);
  });
  if (byDevice.length) return byDevice;
  const currentId = typeof SessionTracker !== 'undefined' ? SessionTracker.currentSessionId : null;
  if (!currentId) return [];
  return [{
    id: currentId,
    sessionId: currentId,
    deviceType: /Mobile|Android|iPhone/i.test(navigator.userAgent || '') ? '📱 جوال' : '💻 كمبيوتر',
    loginAt: new Date().toISOString(),
    lastSeen: new Date().toISOString(),
    isActive: true,
    _thisDeviceFallback: true
  }];
}

async function endMyOtherSession(sessionId) {
  if (!sessionId || typeof SessionTracker === 'undefined') return;
  if (!confirm('هل تريد تسجيل الخروج من هذا الجهاز؟')) return;
  try {
    if (typeof showLoading === 'function') showLoading('جارٍ إنهاء الجلسة...');
    const ok = await SessionTracker.forceLogout(sessionId);
    if (ok) {
      if (typeof showToast === 'function') showToast('✅ تم إنهاء الجلسة على الجهاز الآخر');
      if (typeof renderApp === 'function') renderApp();
    } else if (typeof showToast === 'function') {
      showToast('❌ تعذّر إنهاء الجلسة', 'error');
    }
  } finally {
    if (typeof hideLoading === 'function') hideLoading();
  }
}

function renderMyAccountSessionsCard(record) {
  const sessions = getMyActiveSessions(record);
  if (!sessions.length) return '';
  const rows = sessions.map(s => {
    const isThis = s._thisDeviceFallback || (typeof SessionTracker !== 'undefined' && SessionTracker.isThisDevice(s));
    const sid = Helpers.escapeHtml(s.id || s.sessionId || '');
    const loginText = s.loginAt ? Helpers.formatDateTime(s.loginAt) : '—';
    const seenText = s.lastSeen ? Helpers.formatTimeAgo(s.lastSeen) : 'الآن';
    return `
      <div class="account-session-row ${isThis ? 'is-this-device' : ''}">
        <div>
          <div class="account-session-device">
            <strong>${Helpers.escapeHtml(s.deviceType || '💻 جهاز')}</strong>
            ${isThis ? '<span class="badge badge-me">هذا جهازك</span>' : '<span class="badge badge-success">نشط</span>'}
          </div>
          <div class="text-muted" style="font-size:0.8rem">الدخول: ${Helpers.escapeHtml(loginText)} • آخر نشاط: ${Helpers.escapeHtml(seenText)}</div>
        </div>
        <div>
          ${isThis
            ? '<button type="button" class="btn btn-sm btn-outline" onclick="State.logout()">🚪 خروج</button>'
            : `<button type="button" class="btn btn-sm btn-danger" onclick="endMyOtherSession('${sid}')">إنهاء الجلسة</button>`}
        </div>
      </div>
    `;
  }).join('');
  return `
    <div class="card mt-2">
      <div class="card-title">🖥️ أجهزتي وجلساتي النشطة <span class="badge badge-info">${sessions.length}</span></div>
      <div class="gold-line"></div>
      <div class="account-sessions-list">${rows}</div>
    </div>
  `;
}

function renderAccountPage() {
  const u = typeof State !== 'undefined' ? State.currentUser : null;
  const record = getMyAccountRecord();
  const isStudent = u?.type === 'student';
  const val = v => Helpers.escapeHtml(v === null || v === undefined || String(v).trim() === '' ? '—' : String(v));
  const list = items => {
    const clean = (items || []).filter(x => x && x !== '—');
    return Helpers.escapeHtml(clean.length ? clean.join('، ') : '—');
  };

  const accountStatusLabel = record.accountStatus === 'pending'
    ? 'بانتظار التفعيل'
    : (record.accountStatus === 'suspended' || record.active === false) ? 'موقوف' : 'نشط';
  const accountTypeLabel = isStudent
    ? 'دارس'
    : ((Helpers.getStaffAccountTypeOptions().find(o => o.value === Helpers.getStaffAccountType(record)) || {}).label || '—');

  const rows = [];
  rows.push(['الاسم', val(record.name)]);
  rows.push(['الكود', `<code class="code-badge">${val(record.code || record.id)}</code>`]);
  if (isStudent) {
    /* بطاقة الدارس: بياناته الأكاديمية أولًا، فهي المقصودة من الصفحة. */
    rows.push(['السنة الدراسية', val(record.trainingYear || record.academicYear)]);
    rows.push(['الكتاب', val(record.studyBook || record.class)]);
    rows.push(['الترم الحالي', val(myAccountTermLine())]);
    rows.push(['الدفعة', val(record.batchYear || record.classGroup)]);
    rows.push(['الهاتف', val(record.phone || record.phone1)]);
    rows.push(['البريد الإلكتروني', val(record.email)]);
    rows.push(['النوع', val(record.gender)]);
    rows.push(['الميلاد', record.birthdate ? Helpers.escapeHtml(Helpers.formatDate(record.birthdate)) : '—']);
  } else {
    rows.push(['الهاتف', val(record.phone || record.phone1)]);
    rows.push(['البريد الإلكتروني', val(record.email)]);
    rows.push(['الدفعات', val(Helpers.getServantClassGroups(record).join(' • '))]);
    rows.push(['المواد', list(Helpers.getServantSubjects(record).map(x => Helpers.getSubjectLabel(x)))]);
    rows.push(['الأدوار', list(Helpers.getServantAdminRoles(record).map(r => Helpers.getServantAdminRoleLabel(r)))]);
  }
  rows.push(['نوع الحساب', val(accountTypeLabel)]);
  rows.push(['حالة الحساب', val(accountStatusLabel)]);
  rows.push(['المصادقة الثنائية', record.mfaRequired ? 'مفروضة على هذا الحساب' : 'غير مفروضة']);

  const readonlyNotice = isStudent
    ? `هذه بياناتك كما سجّلتها الخدمة، ولا تُعدَّل من هنا. لأي تصحيح راجع خادمك.${typeof helpLink === 'function' ? ` ${helpLink('student-record')}` : ''}`
    : 'هذه بياناتك المسجّلة في دليل الخدمة، ولا تُعدَّل من هنا. لأي تصحيح راجع أمين الخدمة أو مسؤول النظام.';

  /* الجلسات المفتوحة: عدد وأسماء الأجهزة من سجل الجلسات نفسه */
  const mySessions = getMyActiveSessions(record);
  const sessionDevices = mySessions.map(item => String(item.deviceType || '').trim()).filter(Boolean).slice(0, 3);
  const sessionsLine = mySessions.length
    ? `${typeof ArCount !== 'undefined' ? ArCount.count(mySessions.length, 'session', 'live') : mySessions.length}${sessionDevices.length ? ` (${Helpers.escapeHtml(sessionDevices.join('، '))})` : ''}`
    : 'لا جلسات مفتوحة الآن';

  /* ملخص الأداء للدارس فقط، ويُخفى كاملًا إن لم يكن محسوبًا: لا بطاقة فارغة. */
  const summary = isStudent ? myAccountPerformanceSummary(record) : null;

  const pwField = (id, label, auto) => `
    <div class="form-group">
      <label for="${id}">${label}</label>
      <div class="password-field-wrap">
        <input type="password" id="${id}" autocomplete="${auto}" ${id !== 'currentPassword' ? 'minlength="6"' : ''} oninput="validateAccountPasswordForm()">
        <button type="button" class="password-toggle-btn" onclick="toggleAccountPassword('${id}', this)" aria-label="إظهار كلمة المرور" title="إظهار">👁️</button>
      </div>
    </div>
  `;

  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-title">👤 بياناتي</div>
        <div class="gold-line"></div>
        <table style="min-width:auto;box-shadow:none;">
          ${rows.map(([label, value]) => `<tr><td><strong>${label}:</strong></td><td>${value}</td></tr>`).join('')}
        </table>
        <div class="info-msg mt-2">${readonlyNotice}</div>
      </div>
      <div class="card">
        <div class="card-title">🔑 كلمة المرور</div>
        <div class="gold-line"></div>
        <div class="kv">
          <div class="k">الجلسات المفتوحة</div>
          <div class="v">${sessionsLine}</div>
        </div>
        <div class="footnote">الجلسات من سجل الدخول نفسه؛ إنهاء أي جلسة من بطاقة «أجهزتي وجلساتي النشطة» أسفل الصفحة.</div>
        <div class="section-header mt-2">تغيير كلمة المرور</div>
        ${pwField('currentPassword', 'كلمة المرور الحالية', 'current-password')}
        ${pwField('newPassword', 'كلمة المرور الجديدة', 'new-password')}
        ${pwField('confirmPassword', 'تأكيد كلمة المرور', 'new-password')}
        <ul class="pw-rules-list" id="accountPwChecklist">
          <li class="pw-rule" id="pwRuleLen">6 أحرف على الأقل</li>
          <li class="pw-rule" id="pwRuleDiff">مختلفة عن كلمة المرور الحالية</li>
          <li class="pw-rule" id="pwRuleMatch">تطابق كلمة المرور الجديدة مع التأكيد</li>
        </ul>
        <button type="button" class="btn btn-primary mt-2" onclick="changeMyPassword()">🔑 تغيير كلمة المرور</button>
      </div>
    </div>
    ${renderMyAccountSessionsCard(record)}
    ${summary ? `
    <div class="card mt-2">
      <div class="card-title">📊 ملخص أدائي هذا الترم</div>
      <div class="gold-line"></div>
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${Helpers.escapeHtml(summary.attendance)}</div><div class="lbl">الحضور</div></div>
        <div class="stat-card"><div class="num">${Helpers.escapeHtml(summary.spiritual)}</div><div class="lbl">النوتة الروحية</div></div>
        <div class="stat-card"><div class="num">${Helpers.escapeHtml(summary.verdict)}</div><div class="lbl">نتيجة الترم</div></div>
      </div>
      <div class="info-msg">التفصيل الكامل في «ملف الأداء الشامل». النتيجة تظهر بعد اعتمادها فقط.</div>
    </div>` : ''}
  `;
}
