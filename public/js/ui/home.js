function renderHome() {
  const signedIn = Boolean(State.currentUser);
  const enter = signedIn
    ? `<button class="btn btn-primary btn-lg" onclick="State.setPage('dashboard')">لوحة التحكم</button>`
    : `<button class="btn btn-primary btn-lg" onclick="State.setPage('login')">تسجيل الدخول</button>`;
  return `
    <section class="hero public-hero">
      <div class="public-cross">☩</div>
      <p class="public-kicker">كنيسة السيدة العذراء ومار يوحنا الحبيب — فيصل</p>
      <h1>نظام خدمة إعداد الخدام</h1>
      <p class="public-lead">متابعة الدراسة، والحضور، والنوتة الروحية، والنتائج المعتمدة في مكان واحد.</p>
      <div class="public-actions">
        ${enter}
        <a class="btn btn-outline btn-lg" href="#admission">شروط الالتحاق</a>
      </div>
    </section>

    <section class="public-section">
      <h2 class="section-title">الرؤية والرسالة</h2>
      <div class="grid-3">
        <article class="public-card"><h2>رؤية الاجتماع</h2><p>كيان متكامل في فكره، شامل في موضوعاته، فعال في إدارته، ويحتوي الكل بالمشاركة والتلمذة.</p></article>
        <article class="public-card"><h2>رؤية الخريج</h2><p>خادم أرثوذكسي صحيح العقيدة، متأصل كنسيًا، عميق روحيًا، وواعٍ لمتطلبات عصره.</p></article>
        <article class="public-card"><h2>الرسالة</h2><p>بناء خدام متخصصين، وتأسيسهم روحيًا وعقليًا وتنمويًا بالتعليم والمعايشة والتكوين.</p></article>
      </div>
    </section>

    <section class="public-section" id="audiences">
      <h2 class="section-title">من يستخدم النظام</h2>
      <div class="grid-3">
        <article class="public-card"><h2>الدارس</h2><p>يرى موقفه، ويسجّل نوتته في حدود اليوم وأمس، ويطبع نتيجته بعد اعتمادها.</p></article>
        <article class="public-card"><h2>الخادم</h2><p>يسجّل حضور مجموعته ونوتتها ومسابقاتها داخل القاعة، على الدارسين المسندين إليه.</p></article>
        <article class="public-card"><h2>أمين الخدمة</h2><p>يدير الدراسة والمتابعة والأهلية والتقارير، ويجهّز ما يحتاج اعتمادًا.</p></article>
        <article class="public-card"><h2>الكنترول</h2><p>يراجع الدرجات مادة بمادة. الدرجة الناقصة لا تُحسب صفرًا، والنتيجة لا تُنشر قبل اعتمادها.</p></article>
        <article class="public-card"><h2>الأب الكاهن</h2><p>يعتمد إعداد الترم والسياسات والنتائج وإغلاق الترم، ويحسم الاستثناءات والتخرج.</p></article>
        <article class="public-card"><h2>المسؤول التقني</h2><p>يدير الحسابات والنسخ والتشخيص. لا يعتمد درجة ولا يغيّر موقفًا أكاديميًا.</p></article>
      </div>
    </section>

    <section class="public-section" id="study">
      <h2 class="section-title">نظام الدراسة</h2>
      <article class="public-card">
        <p>مدة الدراسة <strong>سنتان</strong> في <strong>أربعة ترمات</strong>. كل ترم كتاب واحد يضم مواد المنهج. يمكن أن تسير دفعتان بكتابين مختلفين في الفترة نفسها.</p>
        <div class="study-books-row">
          <div class="study-year-box"><strong>السنة الأولى</strong><br>الترم الأول: الكتاب الأول أو الثالث<br>الترم الثاني: الكتاب الثاني أو الرابع</div>
          <div class="study-year-box"><strong>السنة الثانية</strong><br>الترم الأول: الكتاب الأول أو الثالث<br>الترم الثاني: الكتاب الثاني أو الرابع</div>
        </div>
      </article>
    </section>

    <section class="public-section" id="admission">
      <h2 class="section-title">الالتحاق</h2>
      <div class="grid-2">
        <article class="public-card">
          <h2>الشروط والمواعيد</h2>
          <p>يُفضَّل البدء في المرحلة الثانوية، حتى يتسنى للخادم أن يخدم في ريعان شبابه.</p>
          <p>استقبال الدفعات الجديدة في صيف الصف الأول الثانوي، بعد اندماج المخدوم في مرحلة ثانوي.</p>
        </article>
        <article class="public-card">
          <h2>مراحل القبول</h2>
          <ol class="public-steps">
            <li>تقديم الطلب</li>
            <li>مراجعة البيانات واستكمال النواقص</li>
            <li>تحديد موعد المقابلة ثم المقابلة</li>
            <li>قرار: قبول، أو رفض، أو تأجيل، أو طلب غير مكتمل</li>
          </ol>
          <p class="text-muted">طلب الالتحاق الإلكتروني غير مفتوح من هذه الصفحة بعد. التقديم الحالي يتم عبر أمين الخدمة، وبعد القبول يُنشأ ملف الدارس وحساب الدخول.</p>
        </article>
      </div>
    </section>

    <section class="public-section">
      <h2 class="section-title">مواعيد الخدمة</h2>
      <div class="schedule-banner"><strong>كل سبت</strong><span>من 6:00 مساءً حتى 9:00 مساءً</span></div>
      <div class="timeline-grid">
        <div class="timeline-item"><b>6:00 – 6:30</b><h3>رفع بخور عشية</h3><p>لا يُحسب فيها غياب.</p></div>
        <div class="timeline-item"><b>6:30 – 7:00</b><h3>الافتتاحية</h3><p>التأخير يُحسب ربع محاضرة.</p></div>
        <div class="timeline-item"><b>7:00 – 7:45</b><h3>المحاضرة الأولى</h3><p>المادة الأولى في المنهج الأسبوعي.</p></div>
        <div class="timeline-item"><b>7:45 – 8:00</b><h3>استراحة</h3><p>انتقال بين المحاضرتين.</p></div>
        <div class="timeline-item"><b>8:00 – 8:45</b><h3>المحاضرة الثانية</h3><p>المادة الثانية في المنهج الأسبوعي.</p></div>
        <div class="timeline-item"><b>8:45 – 9:00</b><h3>الختام</h3><p>أسئلة، مسابقات، وتسليم النوتة.</p></div>
      </div>
    </section>

    <section class="public-section public-news">
      <h2 class="section-title">الأخبار</h2>
      <div class="grid-3">
        <article class="news-card"><h3>فتح باب التقدم</h3><p>استقبال الدفعة الجديدة في صيف الصف الأول الثانوي، وفق الجدول المعتمد.</p></article>
        <article class="news-card"><h3>الامتحانات والنتائج</h3><p>مواعيد الامتحانات والنتائج المعتمدة تُعلن من داخل النظام بعد اعتمادها.</p></article>
        <article class="news-card"><h3>الأنشطة الروحية</h3><p>مواعيد الأيام الروحية والرحلات تُنشر بعد اعتمادها.</p></article>
      </div>
      <p class="public-contact">للاستفسار: أمين خدمة إعداد الخدام في الكنيسة.</p>
    </section>
  `;
}
function renderLogin() {
  return `
    <div class="login-box">
      <h2>☩ تسجيل الدخول</h2>
      <p class="sub">أدخل بياناتك للوصول إلى لوحة التحكم</p>
      <div class="login-tabs" id="loginTabs">
        <button data-role="student" class="active">دارس</button>
        <button data-role="servant">خادم إعداد خدام</button>
        <button data-role="admin">مسؤول</button>
      </div>
      <div id="loginFormContainer">${renderStudentLoginForm()}</div>
      <div class="error-msg" id="loginError" style="display:none;"></div>
      ${renderLoginDatabaseRecovery()}
    </div>
  `;
}

/* الرجوع من شاشة الدخول: لو إعداد الجهاز بيشاور على قاعدة بايظة، مش هتقدر
   تدخل أصلًا عشان ترجع من جوه النظام. الزر يظهر فقط لو الجهاز مضبوط على
   إعداد محفوظ، ويقول على أي قاعدة هو دلوقتي وعلى أي قاعدة هيرجع. */
function renderLoginDatabaseRecovery() {
  let stored = null;
  try {
    stored = (typeof FirebaseConfigStore !== 'undefined' && typeof FirebaseConfigStore.read === 'function')
      ? FirebaseConfigStore.read() : null;
  } catch (_) { stored = null; }
  if (!stored) return '';
  const current = String(stored.config?.projectId || '');
  const previous = stored.previous?.projectId ? String(stored.previous.projectId) : 'الإعداد المدمج مع الإصدار';
  return `
    <div style="margin-top:14px;border-top:1px solid var(--gray-light);padding-top:12px">
      <div class="text-muted" style="font-size:.85rem;margin-bottom:8px">
        هذا الجهاز مضبوط على قاعدة بيانات: <code>${Helpers.escapeHtml(current)}</code>
      </div>
      <button type="button" class="btn btn-outline btn-block" onclick="restorePreviousDatabase()">↩️ الرجوع إلى: ${Helpers.escapeHtml(previous)}</button>
    </div>
  `;
}

/* تفريغ علامة الرجوع: تُكتب عند الرجوع (من الشاشة أو من اللوحة) وتُقرأ هنا
   بعد أول جلسة ناجحة على القاعدة التي رجع إليها الجهاز، فيُكتب السجل في
   القاعدة الصحيحة ويُمسح. بلا ده يبقى فيه تبديل بلا أثر. */
async function flushDatabaseAuditMarker() {
  if (typeof FirebaseConfigStore === 'undefined' || typeof FirebaseConfigStore.readRestoreMarker !== 'function') return null;
  const marker = FirebaseConfigStore.readRestoreMarker();
  if (!marker) return null;
  if (typeof DB === 'undefined' || typeof DB.addLog !== 'function') return null;
  try {
    await DB.addLog({
      action: 'رجوع إلى قاعدة بيانات سابقة',
      auditType: 'firebase_project_restore',
      target: String(marker.to || ''),
      details: `من ${String(marker.from || '')} إلى ${String(marker.to || '')} — سُجّل بعد أول جلسة ناجحة على القاعدة التي رجع إليها الجهاز`
    });
    FirebaseConfigStore.clearRestoreMarker();
    return marker;
  } catch (_) {
    /* القاعدة ما زالت غير قابلة للكتابة: العلامة تبقى حتى جلسة ناجحة تالية */
    return null;
  }
}

/* الرجوع: يكتب سجلًا في القاعدة الحالية إن أمكن، ثم يرجع الإعداد السابق
   ويعيد التحميل. لا يمسّ أي قاعدة بيانات. */
function restorePreviousDatabase() {
  if (typeof FirebaseConfigStore === 'undefined' || typeof FirebaseConfigStore.read !== 'function') {
    return showToast('⚠️ إعداد قاعدة البيانات غير متاح على هذا الجهاز', 'error');
  }
  const stored = FirebaseConfigStore.read();
  if (!stored) return showToast('⚠️ لا يوجد إعداد محفوظ على هذا الجهاز', 'warning');
  const from = String(stored.config?.projectId || '');
  const to = stored.previous?.projectId ? String(stored.previous.projectId) : 'الإعداد المدمج مع الإصدار';
  const message = `الرجوع من قاعدة ${from} إلى ${to}؟ سيُعاد تحميل النظام على القاعدة السابقة.`;
  if (typeof confirm === 'function' && !confirm(message)) return null;
  try {
    if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
      DB.addLog({
        action: 'رجوع إلى قاعدة بيانات سابقة',
        auditType: 'firebase_project_restore',
        target: String(stored.previous?.projectId || 'bundled'),
        details: `من ${from} إلى ${to} — من شاشة الدخول`
      });
    }
  } catch (_) {}
  try {
    FirebaseConfigStore.restorePrevious();
  } catch (error) {
    return showToast(`⚠️ ${error?.message || 'تعذر الرجوع'}`, 'error');
  }
  showToast('✅ جارٍ الرجوع وإعادة التحميل...');
  setTimeout(() => { if (typeof location !== 'undefined') location.reload(); }, 600);
  return true;
}
function renderStudentLoginForm() {
  return `<form class="login-form" onsubmit="handleLogin('student'); return false;">
  <div class="form-group"><label>البريد الإلكتروني</label><input type="email" id="studentEmail" autocomplete="email" placeholder="name@example.com"></div>
  <div class="form-group"><label>كلمة المرور</label><input type="password" id="studentPassword" autocomplete="current-password" placeholder="أدخل كلمة المرور"></div>
  <button type="submit" class="btn btn-primary btn-block">دخول</button>
  </form>`;
}
function renderServantLoginForm() {
  return `<form class="login-form" onsubmit="handleLogin('servant'); return false;">
  <div class="form-group"><label>البريد الإلكتروني</label><input type="email" id="servantEmail" autocomplete="email" placeholder="name@example.com"></div>
  <div class="form-group"><label>كلمة المرور</label><input type="password" id="servantPassword" autocomplete="current-password" placeholder="أدخل كلمة المرور"></div>
  <button type="submit" class="btn btn-primary btn-block">دخول</button>
  <button type="button" class="btn btn-outline btn-block" onclick="sendLoginPasswordReset('servant')">نسيت كلمة المرور؟ أرسل رابطاً إلى البريد</button>
  </form>`;
}
function renderAdminLoginForm() {
  return `<form class="login-form" onsubmit="handleLogin('admin'); return false;">
  <div class="form-group"><label>البريد الإلكتروني</label><input type="email" id="adminUsername" autocomplete="username" placeholder="name@example.com"></div>
  <div class="form-group"><label>كلمة المرور</label><input type="password" id="adminPassword" autocomplete="current-password" placeholder="كلمة المرور"></div>
  <button type="submit" class="btn btn-primary btn-block">دخول</button>
  <button type="button" class="btn btn-outline btn-block" onclick="sendLoginPasswordReset('admin')">نسيت كلمة المرور؟ أرسل رابطاً إلى البريد</button>
  </form>`;
}
