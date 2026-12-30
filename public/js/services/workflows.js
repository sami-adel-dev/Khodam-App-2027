let _loginInFlight = false;

async function handleLogin(role) {
  const errEl = document.getElementById('loginError');
  if (errEl) errEl.style.display = 'none';
  if (_loginInFlight) return;
  const rlKey = String(role || 'default');
  if (typeof RateLimiter !== 'undefined') {
    const lockMs = RateLimiter.getLoginLockRemainingMs(rlKey);
    if (lockMs > 0) {
      const secs = Math.ceil(lockMs / 1000);
      showLoginError(`تم تجاوز عدد محاولات الدخول المسموحة. انتظر ${secs} ثانية ثم حاول مرة أخرى.`);
      return;
    }
  }
  const submitBtn = document.querySelector('#loginFormContainer button[type="submit"]');
  _loginInFlight = true;
  if (submitBtn) submitBtn.disabled = true;
  try {
    showLoading('جارٍ التحقق...');
    const email = role === 'student'
      ? document.getElementById('studentEmail')?.value.trim()
      : role === 'servant'
        ? document.getElementById('servantEmail')?.value.trim()
        : document.getElementById('adminUsername')?.value.trim();
    const password = role === 'student'
      ? document.getElementById('studentPassword')?.value
      : role === 'servant'
        ? document.getElementById('servantPassword')?.value
        : document.getElementById('adminPassword')?.value;
    if (!email || !password) { hideLoading(); showLoginError('أدخل البريد الإلكتروني وكلمة المرور'); return; }
    const credential = await signInWithEmailAndPassword(auth, email, password);
    AuthManager.currentUid = credential.user.uid;
    AuthManager.ready = true;
    const userSnapshot = await getDoc(doc(db, 'users', credential.user.uid));
    const profile = userSnapshot.exists() ? userSnapshot.data() : null;
    if (!profile || profile.active !== true || profile.accountStatus !== 'active') {
      await signOut(auth);
      showLoginError('الحساب غير نشط أو لم تُفعّل حالته بعد. تواصل مع مسؤول النظام.');
      return;
    }
    const adminRoles = ['dev', 'developer', 'admin', 'priest', 'service_manager', 'assistant_service_manager'];
    const roleMatches = role === 'admin' ? adminRoles.includes(profile.role) : profile.role === role;
    if (!roleMatches) { await signOut(auth); showLoginError('نوع الحساب لا يطابق صفحة الدخول'); return; }
    if (typeof RateLimiter !== 'undefined') RateLimiter.resetLoginAttempts(rlKey);
    const profileId = profile.profileId || credential.user.uid;
    const resolvedData = (await AuthManager.resolveUserProfile(credential.user.uid, profile))
      || { ...profile, id: profileId, name: profile.name, uid: credential.user.uid };
    /* النوع الفعلي: تكليف قيادي انتهى يعود خادماً حتى لو بقي الدور مكتوباً في السجل */
    const effectiveType = (typeof Helpers !== 'undefined' && typeof Helpers.getEffectiveStaffType === 'function')
      ? Helpers.getEffectiveStaffType({ type: role, role: profile.role, data: resolvedData })
      : role;
    State.setUser({ type: effectiveType || role, role: profile.role, data: resolvedData });
    /* الشاشة تغادر فورم الدخول فور قبول الحساب: الترويسة كانت تتغيّر والفورم يبقى واقفًا
       حتى ينتهي تحميل البيانات، فيبدو الدخول كأنه لم يحدث. */
    State.setPage('dashboard');
    if (typeof showLoading === 'function') showLoading('جارٍ تحميل بياناتك...');
    try {
      await AppData.loadAll();
      /* أول جلسة ناجحة بعد رجوع قاعدة: تُكتب العلامة سجلًا في القاعدة الجديدة */
      if (typeof flushDatabaseAuditMarker === 'function') { try { await flushDatabaseAuditMarker(); } catch (_) {} }
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
    const loadedProfile = ['student', 'graduate'].includes(profile.role)
      ? (AppData.students.find(s => s.id === profileId || s.uid === credential.user.uid)
        || AppData.graduates.find(s => s.id === profileId || s.uid === credential.user.uid))
      : profile.role === 'servant'
        ? AppData.servants.find(s => s.id === profileId || s.uid === credential.user.uid)
        : profile.role === 'priest'
          ? AppData.priests.find(s => s.uid === credential.user.uid || s.id === credential.user.uid)
          : AppData.admins.find(s => s.uid === credential.user.uid || s.id === credential.user.uid);
    if (loadedProfile) {
      State.currentUser.data = { ...resolvedData, ...loadedProfile };
      DB.setSession(State.currentUser);
    }
    await SessionTracker.startSession({ type: role, role: profile.role, data: State.currentUser.data });
    State.setPage('dashboard');
    /* لا توست ترحيب: الشريط الكحلي يقول «مرحبًا بك» بالاسم واسم الشاشة،
       والتوست كان يطفو فوق الكروت ويكرر الترحيب. */
  } catch (e) {
    if (typeof RateLimiter !== 'undefined' && ['auth/user-not-found', 'auth/wrong-password', 'auth/invalid-credential'].includes(e?.code)) {
      RateLimiter.recordLoginFailure(rlKey);
    }
    if (e?.code === 'permission-denied' || e?.code === 'unavailable') {
      showLoginError('تعذّر الاتصال بقاعدة البيانات. عطّل مانع الإعلانات لهذه الصفحة أو تحقق من اتصال الإنترنت.');
    } else if (e?.code === 'auth/too-many-requests') {
      showLoginError('تم حظر المحاولات مؤقتاً لكثرة المحاولات الخاطئة. انتظر قليلاً ثم أعد المحاولة.');
    } else if (e?.code === 'auth/multi-factor-auth-required') {
      showLoginError('هذا الحساب محمي بالمصادقة الثنائية (2FA/MFA). استخدم حساباً مفعّلاً من لوحة Firebase أو أكمل التحقق.');
    } else if (e?.code === 'auth/user-not-found' || e?.code === 'auth/wrong-password' || e?.code === 'auth/invalid-credential') {
      showLoginError('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    } else {
      showLoginError('حدث خطأ أثناء تسجيل الدخول');
    }
  }
  finally {
    _loginInFlight = false;
    if (submitBtn) submitBtn.disabled = false;
    hideLoading();
  }
}
function showLoginError(msg) {
  const el = document.getElementById('loginError');
  if (el) { el.textContent = msg; el.style.display = 'block'; }
}

async function sendLoginPasswordReset(role) {
  if (role === 'student') {
    showLoginError('استعادة كلمة المرور بالبريد غير متاحة للدارس. تواصل مع المسؤول.');
    return;
  }
  if (!['servant', 'admin'].includes(role)) return;
  if (typeof RateLimiter !== 'undefined') {
    const check = RateLimiter.checkAction(`pwd_reset_${role}`, 30000);
    if (!check.allowed) {
      showLoginError(`انتظر ${Math.ceil(check.remainingMs / 1000)} ثانية قبل إرسال طلب جديد.`);
      return;
    }
  }
  const inputId = role === 'servant' ? 'servantEmail' : 'adminUsername';
  const email = document.getElementById(inputId)?.value.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    showLoginError('أدخل البريد الإلكتروني أولاً.');
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    showLoginError('إذا كان البريد مسجلاً، فسيصلك رابط آمن لاستعادة كلمة المرور.');
  } catch (error) {
    showLoginError('تعذر إرسال الرابط حالياً. تحقق من البريد وحاول مرة أخرى.');
  }
}

function switchLoginTab(role) {
  const c = document.getElementById('loginFormContainer');
  document.querySelectorAll('#loginTabs button').forEach(t => t.classList.remove('active'));
  document.querySelector(`#loginTabs button[data-role="${role}"]`).classList.add('active');
  if (role === 'student') c.innerHTML = renderStudentLoginForm();
  else if (role === 'servant') c.innerHTML = renderServantLoginForm();
  else if (role === 'admin') c.innerHTML = renderAdminLoginForm();
  const err = document.getElementById('loginError');
  if (err) err.style.display = 'none';
}

async function changeWeek(w) {
  const user = State.currentUser;
  const allowed = user?.type === 'admin'
    || Helpers.canManageSystem(user?.data)
    || Helpers.canEditAttendance(user?.data)
    || Helpers.canRecordServantAttendance(user?.data);
  if (!allowed) { showToast('⚠️ لا تملك صلاحية تغيير الأسبوع الحالي', 'error'); return; }
  const weekNum = parseInt(w, 10);
  if (!Number.isFinite(weekNum) || weekNum < 1 || weekNum > 60) return;
  /* حفظ الأسبوع كتابة على settings/main: قد يرفضها الدور، فلا نتركها رفضاً غير معالج. */
  /* مفتاح الأسبوع وحده: لا يُعاد كتابة الإعدادات كلها من ذاكرة هذه الشاشة */
  try {
    await SettingsStore.set('currentWeek', weekNum, {
      expectedVersion: SettingsStore.currentVersion(AppData.settings),
      actor: user?.data
    });
    renderApp();
  } catch (e) {
    console.error(e);
    showToast(e?.code === 'settings-version-conflict'
      ? '⚠️ تغيّرت الإعدادات من شاشة أخرى — أعد تحميل الصفحة ثم غيّر الأسبوع'
      : '❌ تعذر حفظ الأسبوع الحالي — تحقق من صلاحية تعديل إعدادات النظام', 'error');
  }
}

function markAllPresent() {
  const policy = AttendanceEngine.policy();
  document.querySelectorAll('select[name$="_lecture_1"], select[name$="_lecture_2"]').forEach(select => { if (!select.disabled) select.value = 'present'; });
  document.querySelectorAll('input[name$="_arrival_1"], input[name$="_arrival_2"]').forEach(input => {
    if (input.disabled || input.value) return;
    const lecture = Number(input.name.match(/_arrival_(\d+)$/)?.[1]);
    input.value = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
  });
  document.querySelectorAll('input[type="radio"][value="present"]').forEach(r => { if (!r.disabled) r.checked = true; });
  document.querySelectorAll('select[name^="att_"][name*="_lecture_"]').forEach(select => {
    const match = select.name.match(/^att_(.+)_lecture_(\d+)$/);
    if (match) updateAttendanceLecturePreview(match[1], Number(match[2]));
  });
  showToast('✅ تم تحديد الجميع كحاضر', 'info');
}
function markAllAbsent() {
  document.querySelectorAll('select[name$="_lecture_1"], select[name$="_lecture_2"]').forEach(select => { if (!select.disabled) select.value = 'absent'; });
  document.querySelectorAll('input[type="radio"][value="absent"]').forEach(r => { if (!r.disabled) r.checked = true; });
  document.querySelectorAll('select[name^="att_"][name*="_lecture_"]').forEach(select => {
    const match = select.name.match(/^att_(.+)_lecture_(\d+)$/);
    if (match) updateAttendanceLecturePreview(match[1], Number(match[2]));
  });
  showToast('⚠️ تم تحديد الجميع كغائب', 'warning');
}

function setAttendanceArrival(studentId, lecture, arrivalTime) {
  const statusSelect = document.getElementById(`att_${studentId}_lecture_${lecture}`);
  if (!statusSelect || statusSelect.disabled || !arrivalTime) return;
  const status = AttendanceEngine.getStatusByArrival(arrivalTime, Number(lecture));
  if (status) statusSelect.value = status;
  updateAttendanceLecturePreview(studentId, Number(lecture));
}

function formatAttendanceScore(value) {
  return Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function attendanceLectureRecordFromInputs(studentId, lecture) {
  const policy = AttendanceEngine.policy();
  const scheduledStartTime = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
  const actualArrivalTime = document.querySelector(`input[name="att_${studentId}_arrival_${lecture}"]`)?.value || '';
  const status = document.querySelector(`select[name="att_${studentId}_lecture_${lecture}"]`)?.value || 'present';
  const questionsScore = document.getElementById(`att_${studentId}_questions_${lecture}`)?.value || 0;
  return {
    lecture,
    status,
    scheduledStartTime,
    actualArrivalTime,
    delayMinutes: AttendanceEngine.delayMinutes(actualArrivalTime, scheduledStartTime),
    questionsScore
  };
}

function updateAttendanceLecturePreview(studentId, lecture) {
  const summary = AttendanceEngine.lectureScore(attendanceLectureRecordFromInputs(studentId, lecture));
  const update = (suffix, value) => {
    const element = document.getElementById(`att_${studentId}_${suffix}_${lecture}`);
    if (element) element.textContent = formatAttendanceScore(value);
  };
  update('delay', summary.delayMinutes);
  update('balance', summary.attendanceScore);
  update('lecture_total', summary.lectureTotal);
  const first = AttendanceEngine.lectureScore(attendanceLectureRecordFromInputs(studentId, 1));
  const second = AttendanceEngine.lectureScore(attendanceLectureRecordFromInputs(studentId, 2));
  const daily = document.getElementById(`att_${studentId}_day_total`);
  if (daily) daily.textContent = formatAttendanceScore(first.lectureTotal + second.lectureTotal);
}

function renderAttendanceLectureEditor(student, lecture, record, canEdit = true) {
  const policy = AttendanceEngine.policy();
  const scheduledStartTime = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
  /* بلا افتراضي «حاضر»: الخادم ينسى ويعدّي غايبين. السرعة من زر «الكل حاضر» لا من الافتراضي. */
  const data = { lecture, status: record?.status || '', scheduledStartTime, actualArrivalTime: record?.actualArrivalTime || '', delayMinutes: record?.delayMinutes, questionsScore: record?.questionsScore ?? '' };
  const summary = AttendanceEngine.lectureScore(data);
  const options = (data.status ? '' : '<option value="" selected>— لم يُسجَّل —</option>')
    + ATTENDANCE_STATUSES.map(status => `<option value="${status}" ${data.status === status ? 'selected' : ''}>${AttendanceEngine.statusLabel(status)}</option>`).join('');
  const disabled = canEdit ? '' : 'disabled';
  /* الحالة وحدها ظاهرة دائمًا؛ الوقت والأسئلة والأرصدة تُطوى في «تفاصيل» حتى لا تضيق
     الأعمدة الوظيفية (الحالة والملاحظة) على شاشة لابتوب. القيم تبقى في الصفحة فيُقرأ منها الحفظ. */
  return `<div class="attendance-lecture-editor">
    <select id="att_${student.id}_lecture_${lecture}" name="att_${student.id}_lecture_${lecture}" onchange="updateAttendanceLecturePreview('${student.id}',${lecture})" ${disabled}>${options}</select>
    <details class="lec-extra">
      <summary>تفاصيل</summary>
      <div class="lec-extra-body">
        <label>الحضور <input aria-label="وقت حضور المحاضرة ${lecture} لـ ${Helpers.escapeHtml(student.name)}" type="time" name="att_${student.id}_arrival_${lecture}" value="${data.actualArrivalTime}" oninput="setAttendanceArrival('${student.id}',${lecture},this.value)" ${disabled}></label>
        <label>الأسئلة (من ${formatAttendanceScore(summary.questionsMax)}) <input id="att_${student.id}_questions_${lecture}" type="number" min="0" max="${summary.questionsMax}" step="0.25" value="${data.questionsScore}" oninput="updateAttendanceLecturePreview('${student.id}',${lecture})" ${disabled}></label>
        <small>البداية: ${scheduledStartTime} · التأخير: <strong id="att_${student.id}_delay_${lecture}">${formatAttendanceScore(summary.delayMinutes)}</strong> د</small>
        <small>رصيد الحضور: <strong id="att_${student.id}_balance_${lecture}">${formatAttendanceScore(summary.attendanceScore)}</strong> / ${formatAttendanceScore(summary.attendanceMax)}</small>
        <strong>إجمالي المحاضرة: <span id="att_${student.id}_lecture_total_${lecture}">${formatAttendanceScore(summary.lectureTotal)}</span> / ${formatAttendanceScore(summary.attendanceMax + summary.questionsMax)}</strong>
      </div>
    </details>
  </div>`;
}

/* ---------- الترم على الشاشة: شريحة تقول أي ترم تُكتب فيه السجلات ----------
   مع ترمين متوازيين (نفس التواريخ، كتابان مختلفان) الشاشة الواحدة قد تخدم كتابين،
   فيُعرض ترم كل كتاب باسمه. وبترم واحد تظهر شريحة واحدة كما كانت الشاشة دائمًا. */
function termChipsHtml() {
  if (typeof AttendanceEngine === 'undefined') return '';
  const parallel = (typeof AttendanceEngine.parallelTerms === 'function') ? AttendanceEngine.parallelTerms() : [];
  const keys = parallel.length ? parallel.map(term => String(term.id)) : [AttendanceEngine.currentTermKey()];
  return keys.map(key => {
    const info = AttendanceEngine.termInfo(key);
    const label = [info.studyBook, info.term, info.academicYear].filter(Boolean).join(' — ') || 'الترم غير محدد';
    return `<span class="badge badge-info" title="السجلات تُحفظ على الترم ده">📅 ${Helpers.escapeHtml(label)}</span>`;
  }).join(' ');
}

/* قائمة الدارسين لترم الشاشة: بترمات متوازية الكتاب هو الفاصل، فالقائمة تعرض
   كتاب الترم المفتوح وحده. بلا ترمات متوازية ترجع القائمة كما هي. */
function studentsForScreenTerm(students, book) {
  const list = Array.isArray(students) ? students : [];
  if (typeof AttendanceEngine === 'undefined' || typeof AttendanceEngine.parallelTerms !== 'function') return list;
  if (!AttendanceEngine.parallelTerms().length) return list;
  const info = AttendanceEngine.termInfo(AttendanceEngine.termKeyForBook(book));
  const wanted = String(info.studyBook || '');
  if (!wanted) return list;
  return list.filter(student => String(AttendanceEngine.bookOfStudent(student)) === wanted);
}

/* بناء سجلات الحضور من الصفوف المعروضة — لدارس واحد أو لمجموعة.
   لا يكتب شيئًا؛ الحفظ نفسه في persistAttendanceRecords. */
function buildAttendanceRecordsForStudents(studentIds, week) {
  const records = [];
  const withoutRows = [];
  [...new Set((studentIds || []).map(String))].forEach(studentId => {
    /* كل دارس يُوقَّع بترم كتابه: مع ترمين متوازيين (كتاب ثانٍ وكتاب رابع) لا يصح
       أن يُكتب سجل صاحب الكتاب الرابع في ترم الكتاب الثاني. بترم واحد لا يتغير شيء. */
    const termFields = AttendanceEngine.termFieldsFor(studentId);
    const policy = AttendanceEngine.policy(termFields.termId);
    const reason = document.querySelector(`input[name="att_reason_${studentId}"]`)?.value.trim() || '';
    let added = 0;
    [1, 2].forEach(lecture => {
      const select = document.querySelector(`select[name="att_${studentId}_lecture_${lecture}"]`);
      if (!select || select.disabled || !select.value) return;
      const scheduledStartTime = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
      const actualArrivalTime = document.querySelector(`input[name="att_${studentId}_arrival_${lecture}"]`)?.value || '';
      const previous = AttendanceEngine.record(AppData.attendance, studentId, week, lecture);
      const score = AttendanceEngine.lectureScore({
        lecture,
        status: select.value,
        scheduledStartTime,
        actualArrivalTime,
        questionsScore: document.getElementById(`att_${studentId}_questions_${lecture}`)?.value || 0
      });
      records.push({
        studentId, week, studyDay: week, lecture, status: select.value, type: 'attendance',
        ...termFields,
        scheduledStartTime,
        actualArrivalTime,
        originalArrivalTime: previous?.originalArrivalTime || actualArrivalTime || null,
        delayMinutes: score.delayMinutes,
        questionsScore: score.questionsScore,
        attendanceBaseScore: score.attendanceMax,
        attendanceDeduction: score.attendanceDeduction,
        attendanceFinalScore: score.attendanceScore,
        lectureTotalScore: score.lectureTotal,
        changeReason: reason,
        policyVersion: policy.version || 1,
        policySnapshot: policy,
        changedBy: State.currentUser?.data?.name || 'System', changedAt: new Date().toISOString()
      });
      added++;
    });
    if (!added) withoutRows.push(studentId);
  });
  return { records, withoutRows };
}

/* تصحيح حضور قائم: ما تحرّك في سجل محفوظ يُجمع لدارس واحد في سجل تغيير واحد.
   السجل الجديد (أول تسجيل للأسبوع) ليس تصحيحًا ولا يُسجَّل. */
function attendanceCorrectionRecords(records) {
  const groups = new Map();
  (Array.isArray(records) ? records : []).forEach(record => {
    const previous = AttendanceEngine.record(AppData.attendance, record.studentId, record.week, record.lecture);
    if (!previous) return;
    const steps = (typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.attendanceCorrectionSteps === 'function')
      ? ChangeRecord.attendanceCorrectionSteps(previous, record)
      : [];
    if (!steps.length) return;
    const student = (AppData.students || []).find(item => String(item.id) === String(record.studentId));
    const key = String(record.studentId);
    const entry = groups.get(key) || {
      area: 'attendance',
      path: 'direct',
      reason: record.changeReason || '',
      target: {
        collection: 'attendance',
        docId: key,
        label: `${student?.name || key} — الأسبوع ${record.week}`
      },
      steps: []
    };
    entry.steps.push(...steps);
    groups.set(key, entry);
  });
  return [...groups.values()];
}

/* حضور الخدام: نفس الشكل، وسجل الخادم هو الهدف. لا نتيجة ترم له فيُرجَّع. */
function servantAttendanceCorrectionRecords(records) {
  const groups = new Map();
  (Array.isArray(records) ? records : []).forEach(record => {
    const previous = (AppData.servantsAttendance || []).find(item => String(item.servantId) === String(record.servantId)
      && Number(item.week) === Number(record.week) && Number(item.lecture) === Number(record.lecture)
      && item.termId === record.termId);
    if (!previous) return;
    const steps = (typeof ChangeRecord !== 'undefined' && typeof ChangeRecord.attendanceCorrectionSteps === 'function')
      ? ChangeRecord.attendanceCorrectionSteps(previous, record)
      : [];
    if (!steps.length) return;
    const servant = (AppData.servants || []).find(item => String(item.id) === String(record.servantId));
    const key = String(record.servantId);
    const entry = groups.get(key) || {
      area: 'servant_attendance',
      path: 'direct',
      reason: record.changeReason || '',
      target: {
        collection: 'servantsAttendance',
        docId: key,
        label: `${servant?.name || key} — الأسبوع ${record.week}`
      },
      steps: []
    };
    entry.steps.push(...steps);
    groups.set(key, entry);
  });
  return [...groups.values()];
}

/* ─── طلب تصحيح سجل معتمد ──────────────────────────────────────
   من لا يملك التصحيح لا يُترك بلا طريق: يفتح طلبًا من الشاشة التي رأى
   فيها الخطأ، يكتب ما يراه خطأً ولماذا، ويصل الطلب إلى الأب الكاهن في
   مركز الاعتمادات. القرار يفتح السجل، والتصحيح نفسه يبقى للأب. */
const CORRECTION_AREAS = {
  attendance: 'سجل حضور',
  exam_grade: 'درجة امتحان',
  evaluation: 'تقييم أعمال سنة',
  spiritual_note: 'نوتة روحية'
};

function openCorrectionRequestModal(options = {}) {
  const area = String(options.area || 'attendance');
  const areaLabel = CORRECTION_AREAS[area] || area;
  State.correctionDraft = { ...options, area };
  showModal(`
    <h3>📝 طلب تصحيح</h3>
    <div class="info-msg">هذا السجل داخل نتيجة معتمدة، فلا يُعدَّل إلا بقرار الأب الكاهن. اكتب ما تراه خطأً ولماذا، ويصل الطلب إلى مركز الاعتمادات باسمك.</div>
    <div class="form-grid">
      <div><strong>المجال:</strong> ${Helpers.escapeHtml(areaLabel)}</div>
      <div><strong>السجل:</strong> ${Helpers.escapeHtml(options.label || '—')}</div>
    </div>
    <div class="form-group" style="margin-top:10px"><label>ما تراه خطأً</label><textarea id="correctionWhat" rows="3" placeholder="مثال: الأسبوع الخامس مسجّل غياب والصحيح حضور"></textarea></div>
    <div class="form-group"><label>لماذا يجب أن يُصحح</label><input id="correctionWhy" type="text" placeholder="السبب الذي يعتمده الأب الكاهن"></div>
    <div class="modal-actions">
      <button class="btn btn-gold" onclick="submitCorrectionRequest()">📤 إرسال الطلب</button>
      <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

async function submitCorrectionRequest() {
  const draft = State.correctionDraft || {};
  const what = (document.getElementById('correctionWhat')?.value || '').trim();
  const why = (document.getElementById('correctionWhy')?.value || '').trim();
  if (what.length < 5) return showToast('اكتب ما تراه خطأً أولًا', 'error');
  if (!why) return showToast('اكتب سبب التصحيح', 'error');
  const user = State.currentUser;
  if (!user || user.type === 'student') return showToast('طلب التصحيح لحسابات الخدام والإدارة', 'error');
  const student = (AppData.students || []).find(item => String(item.id) === String(draft.studentId || ''));
  try {
    const request = ApprovalCenter.submitRequest(user, {
      operationType: 'correction_request',
      operationLabel: `طلب تصحيح: ${CORRECTION_AREAS[draft.area] || draft.area} — ${draft.label || draft.studentId || ''}`,
      scope: student ? { classGroups: [String(student.classGroup || student.batchYear || '')].filter(Boolean), subjects: [] } : {},
      targetRef: {
        collection: draft.collection || '', docId: draft.docId || '',
        studentId: draft.studentId || '', termId: draft.termId || '', area: draft.area || ''
      },
      payloadSnapshot: {
        area: draft.area || '', studentId: draft.studentId || '', termId: draft.termId || '',
        what, reason: why, label: draft.label || ''
      },
      previousReviewNote: what
    });
    closeModal();
    showToast('✅ أُرسل طلب التصحيح إلى الأب الكاهن');
    return request;
  } catch (error) {
    console.error(error);
    showToast(`❌ ${error?.message || 'تعذر إرسال طلب التصحيح'}`, 'error');
  }
}

/* النتيجة المعتمدة ترجع للمراجعة إذا تحرّك حضورها. */
async function reopenTermsForCorrections(records, reason) {
  const termId = AttendanceEngine.currentTermKey();
  if (!termResultApproved(termId)) return [];
  /* فتح النتيجة كتابة على ملف الدارس، والقواعد تسمح بها للأب الكاهن وحده.
     لغيره: الكتابة تُرفض بالرسالة، ولا يُفتح شيء باسمه. */
  if (!Helpers.isFatherPriest(State.currentUser?.data)) return [];
  if (typeof ResultEngine === 'undefined' || typeof ResultEngine.reopenAfterCorrection !== 'function') return [];
  const reopened = [];
  const seen = new Set();
  for (const record of records) {
    const key = String(record.studentId);
    if (seen.has(key)) continue;
    seen.add(key);
    const student = (AppData.students || []).find(item => String(item.id) === key);
    if (!student) continue;
    try {
      const done = await ResultEngine.reopenAfterCorrection(student, record.termId || termId, State.currentUser?.data || State.currentUser, { reason });
      if (done) reopened.push(student.name || key);
    } catch (error) { console.error('تعذر إرجاع النتيجة للمراجعة', error); }
  }
  return reopened;
}

/* الحضور المصحّح يبقى ظاهرًا على الشاشة بعد الحفظ: قبل ← بعد لكل ما تحرّك. */
function showAttendanceCorrectionReceipt(corrections, reopened = [], title = 'تصحيح حضور محفوظ') {
  if (typeof showModal !== 'function' || !corrections?.length) return;
  const label = step => (step.field || '').split('.').slice(-1)[0];
  const fieldLabel = key => ({ status: 'الحالة', arrival: 'وقت الوصول', questionsScore: 'درجة الأسئلة', lectureTotal: 'درجة المحاضرة' }[key] || key);
  const value = v => v === true ? '✓' : (v === false ? '✗' : (v === '' || v === null || v === undefined ? '—' : String(v)));
  const rows = corrections.map(entry => entry.steps.map(step => `<tr>
      <td>${Helpers.escapeHtml(entry.target?.label || '')}</td>
      <td>${Helpers.escapeHtml(step.field?.split('.')[0] || '')} — ${Helpers.escapeHtml(fieldLabel(label(step)))}</td>
      <td>${Helpers.escapeHtml(value(step.before))}</td>
      <td><strong>${Helpers.escapeHtml(value(step.after))}</strong></td>
    </tr>`).join('')).join('');
  showModal(`
    <h3>🛠️ ${Helpers.escapeHtml(title)}</h3>
    <div class="info-msg">هذا ما تحرّك في سجلات كانت محفوظة، والقيمة السابقة بجانب الجديدة. محفوظ في سجل التغيير بمن ومتى.</div>
    ${reopened.length ? `<div class="warn-msg">نتيجة الترم كانت معتمدة، فرجعت إلى «تحت المراجعة» لـ ${Helpers.escapeHtml(reopened.join('، '))}: أعد احتسابها ثم اعتمدها من جديد.</div>` : ''}
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>الدارس والأسبوع</th><th>ما تحرّك</th><th>قبل</th><th>بعد</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
  `);
}

async function persistAttendanceRecords(records, label = '') {
  try {
    showLoading(`جارٍ حفظ ${records.length} سجل...`);
    const corrections = attendanceCorrectionRecords(records);
    /* الحارس في القواعد: لا كتابة على حضور داخل نتيجة معتمدة قبل فتحها */
    const reopened = await reopenTermsForCorrections(records, corrections.length ? 'تصحيح سجل حضور' : 'تسجيل حضور على نتيجة معتمدة');
    await DB.saveAttendanceBulk(records, corrections, State.currentUser);
    for (const record of records) {
      await DB.addLog({
        action: 'تعديل حضور',
        studentId: record.studentId,
        details: `الأسبوع ${record.week} - المحاضرة ${record.lecture}: ${AttendanceEngine.statusLabel(record.status)}${record.changeReason ? ` - السبب: ${record.changeReason}` : ''}`,
        policyVersion: record.policyVersion
      });
    }
    records.forEach(r => {
      const idx = AppData.attendance.findIndex(a => a.studentId === r.studentId && a.week === r.week && Number(a.lecture) === Number(r.lecture) && a.type === 'attendance' && a.termId === r.termId);
      if (idx !== -1) AppData.attendance[idx] = { ...AppData.attendance[idx], ...r };
      else AppData.attendance.push(r);
    });
    /* بعد حفظ الحضور: من بلغ حدود الغياب في سياسة الترم يُحوَّل إلى مستمع بسجل وتدقيق. */
    await convertStudentsToListeners([...new Set(records.map(record => String(record.studentId)))]);
    showToast(`✅ تم حفظ ${records.length} سجل حضور${label ? ` — ${label}` : ''}${corrections.length ? ` • ${corrections.length} تصحيح مسجّل` : ''}${reopened.length ? ' • ورجعت نتيجة الترم إلى «تحت المراجعة»' : ''}`);
    if (corrections.length) showAttendanceCorrectionReceipt(corrections, reopened);
    renderApp();
  } catch (e) {
    console.error(e);
    if (e?.code === 'permission-denied') {
      const ids = [...new Set(records.map(record => String(record.studentId)))];
      if (ids.length === 1) {
        const only = ids[0];
        const student = (AppData.students || []).find(item => String(item.id) === only);
        return openCorrectionRequestModal({
          area: 'attendance',
          collection: 'attendance',
          docId: '',
          studentId: only,
          termId: AttendanceEngine.currentTermKey(),
          label: `${student?.name || only} — الأسبوع ${records[0]?.week || ''}`
        });
      }
      showToast('🔒 سجلات في نتيجة معتمدة: لا تُعدَّل. احفظ الدارس واحدًا واحدًا لتطلب التصحيح على سجله.', 'error');
      return;
    }
    showToast('❌ فشل حفظ الحضور', 'error');
  } finally {
    hideLoading();
  }
}

/* الحفظ الجماعي — يكتب لكل دارس ظاهر في الجدول. لا يغيّر سلوكه القديم،
   لكنه يوضّح العدد قبل الكتابة حتى لا يُحفظ ٨٠ دارسًا بالخطأ. */
/* «الكل حاضر» بضغطة: السرعة تجي من الزرار لا من افتراضي مخفي.
   بعدها يغيّر الخادم الغايب والمتأخر فقط. */
function markAllPresentAttendance() {
  const selects = Array.from(document.querySelectorAll('select[name^="att_"][name*="_lecture_"]')).filter(select => !select.disabled);
  if (!selects.length) { showToast('⚠️ لا صفوف على الشاشة', 'warning'); return; }
  selects.forEach(select => { select.value = 'present'; });
  selects.forEach(select => {
    const match = /^att_(.+)_lecture_(\d)$/.exec(select.name || '');
    if (match && typeof updateAttendanceLecturePreview === 'function') updateAttendanceLecturePreview(match[1], Number(match[2]));
  });
  const students = new Set(selects.map(select => (select.name || '').split('_lecture_')[0]));
  showToast(`✅ ${students.size} دارسًا اتعلّموا حاضر — غيّر الغايب والمتأخر بس`, 'success');
}

async function saveAttendanceBulk(week) {
  const user = State.currentUser;
  const isFullLeader = ['dev', 'developer', 'admin'].includes(user?.role) || Helpers.isSuperAdmin(user?.data);
  const mayEdit = isFullLeader || Helpers.canEditAttendance(user?.data);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تسجيل الحضور', 'error'); return; }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveAttendanceBulk', 1500).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const studentIds = new Set(Array.from(document.querySelectorAll('select[name^="att_"][name$="_lecture_1"]')).map(input => input.name.split('_lecture_')[0].replace('att_', '')));
  if (!studentIds.size) {
    document.querySelectorAll('input[type="radio"][name^="att_"]:checked:not(:disabled)').forEach(input => studentIds.add(input.name.replace('att_', '')));
  }
  if (!studentIds.size) { showToast('⚠️ لم يتم تحديد أي طالب', 'warning'); return; }
  const permittedStudents = new Set(isFullLeader
    ? AppData.students.map(student => String(student.id))
    : AppData.students.filter(student => Helpers.canEditAttendanceForStudent(user.data, student)).map(student => String(student.id)));
  const unauthorized = [...studentIds].filter(studentId => !permittedStudents.has(String(studentId)));
  if (unauthorized.length) { showToast('⚠️ توجد سجلات خارج نطاق صلاحياتك', 'error'); return; }
  const { records } = buildAttendanceRecordsForStudents([...studentIds], week);
  if (!records.length) { showToast('⚠️ مفيش دارس متسجل — علّم الحضور أو اضغط «الكل حاضر»', 'warning'); return; }
  const studentCount = new Set(records.map(record => String(record.studentId))).size;
  /* الملخص قبل التثبيت: من حاضر، ومن غايب، ومن لسه فاضي (مش هيتحفظ) */
  const presentCount = new Set(records.filter(record => record.status === 'present').map(record => String(record.studentId))).size;
  const absentCount = new Set(records.filter(record => record.status === 'absent').map(record => String(record.studentId))).size;
  const pendingCount = Math.max(0, studentIds.size - studentCount);
  const summaryLine = `${presentCount} حاضر من ${studentIds.size}`
    + (absentCount ? ` · ${absentCount} غايب` : '')
    + (pendingCount ? ` · ${pendingCount} لسه فاضي (مش هيتحفظ)` : '');
  if (!confirm(`${summaryLine}\nحفظ حضور ${studentCount} دارس — ${records.length} سجل (محاضرتان لكل دارس) للأسبوع ${week}؟\nلو عايز دارسًا واحدًا فقط، استخدم زر «حفظ» في صف الدارس.`)) return;
  await persistAttendanceRecords(records);
}

/* الحفظ الفردي — يكتب محاضرتي دارس واحد فقط، ولا يمس غيره. */
async function saveAttendanceForStudent(studentId, week) {
  const user = State.currentUser;
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) { showToast('لم يتم العثور على الدارس', 'error'); return; }
  const isFullLeader = ['dev', 'developer', 'admin'].includes(user?.role) || Helpers.isSuperAdmin(user?.data);
  const mayEdit = isFullLeader || Helpers.canEditAttendanceForStudent(user?.data, student);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تسجيل حضور هذا الدارس', 'error'); return; }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveAttendanceForStudent', 1200).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const { records } = buildAttendanceRecordsForStudents([studentId], week);
  if (!records.length) { showToast('⚠️ صفوف المحاضرات غير متاحة', 'warning'); return; }
  await persistAttendanceRecords(records, student.name);
}

/* ============================================================
   حضور الخدام — مطابق لحضور الدارسين بدون أسئلة المحاضرة
   ============================================================ */
function servantAttendancePolicy() {
  const base = AttendanceEngine.policy();
  return {
    ...base,
    lecture1: { ...base.lecture1, questionsScore: 0 },
    lecture2: { ...base.lecture2, questionsScore: 0 }
  };
}

function servantAttendanceRecord(servantId, week, lecture) {
  const termKey = AttendanceEngine.currentTermKey();
  return (AppData.servantsAttendance || []).find(a => String(a.servantId) === String(servantId)
    && Number(a.week) === Number(week) && Number(a.lecture) === Number(lecture)
    && a.termId === termKey) || null;
}

function servantAttendanceRecordFromInputs(servantId, lecture) {
  const policy = AttendanceEngine.policy();
  const scheduledStartTime = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
  const actualArrivalTime = document.querySelector(`input[name="satt_${servantId}_arrival_${lecture}"]`)?.value || '';
  const status = document.querySelector(`select[name="satt_${servantId}_lecture_${lecture}"]`)?.value || 'present';
  return {
    lecture,
    status,
    scheduledStartTime,
    actualArrivalTime,
    delayMinutes: AttendanceEngine.delayMinutes(actualArrivalTime, scheduledStartTime),
    questionsScore: 0,
    policySnapshot: servantAttendancePolicy()
  };
}

function renderServantAttendanceEditor(servant, lecture, record, canEdit = true) {
  const policy = AttendanceEngine.policy();
  const scheduledStartTime = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
  const data = { lecture, status: record?.status || 'present', scheduledStartTime, actualArrivalTime: record?.actualArrivalTime || '', delayMinutes: record?.delayMinutes };
  const summary = AttendanceEngine.lectureScore({ ...data, questionsScore: 0, policySnapshot: servantAttendancePolicy() });
  const options = ATTENDANCE_STATUSES.map(status => `<option value="${status}" ${data.status === status ? 'selected' : ''}>${AttendanceEngine.statusLabel(status)}</option>`).join('');
  const disabled = canEdit ? '' : 'disabled';
  return `<div class="attendance-lecture-editor">
    <select id="satt_${servant.id}_lecture_${lecture}" name="satt_${servant.id}_lecture_${lecture}" onchange="updateServantAttendancePreview('${servant.id}',${lecture})" ${disabled}>${options}</select>
    <details class="lec-extra">
      <summary>تفاصيل</summary>
      <div class="lec-extra-body">
        <label>الحضور <input aria-label="وقت حضور المحاضرة ${lecture} لخادم إعداد خدام ${Helpers.escapeHtml(servant.name)}" type="time" name="satt_${servant.id}_arrival_${lecture}" value="${data.actualArrivalTime}" oninput="setServantAttendanceArrival('${servant.id}',${lecture},this.value)" ${disabled}></label>
        <small>البداية: ${scheduledStartTime} · التأخير: <strong id="satt_${servant.id}_delay_${lecture}">${formatAttendanceScore(summary.delayMinutes)}</strong> د</small>
        <small>رصيد الحضور: <strong id="satt_${servant.id}_balance_${lecture}">${formatAttendanceScore(summary.attendanceScore)}</strong> / ${formatAttendanceScore(summary.attendanceMax)}</small>
        <strong>إجمالي المحاضرة: <span id="satt_${servant.id}_lecture_total_${lecture}">${formatAttendanceScore(summary.lectureTotal)}</span> / ${formatAttendanceScore(summary.attendanceMax)}</strong>
      </div>
    </details>
  </div>`;
}

function updateServantAttendancePreview(servantId, lecture) {
  const summary = AttendanceEngine.lectureScore(servantAttendanceRecordFromInputs(servantId, lecture));
  const update = (suffix, value) => {
    const element = document.getElementById(`satt_${servantId}_${suffix}_${lecture}`);
    if (element) element.textContent = formatAttendanceScore(value);
  };
  update('delay', summary.delayMinutes);
  update('balance', summary.attendanceScore);
  update('lecture_total', summary.lectureTotal);
  const first = AttendanceEngine.lectureScore(servantAttendanceRecordFromInputs(servantId, 1));
  const second = AttendanceEngine.lectureScore(servantAttendanceRecordFromInputs(servantId, 2));
  const daily = document.getElementById(`satt_${servantId}_day_total`);
  if (daily) daily.textContent = formatAttendanceScore(first.lectureTotal + second.lectureTotal);
}

function setServantAttendanceArrival(servantId, lecture, arrivalTime) {
  const statusSelect = document.getElementById(`satt_${servantId}_lecture_${lecture}`);
  if (!statusSelect || statusSelect.disabled || !arrivalTime) return;
  const status = AttendanceEngine.getStatusByArrival(arrivalTime, Number(lecture));
  if (status) statusSelect.value = status;
  updateServantAttendancePreview(servantId, Number(lecture));
}

function markAllServantsPresent() {
  const policy = AttendanceEngine.policy();
  /* أزرار «الكل» تعمل على الصفوف المعروضة فقط؛ الصفوف المخفية بفلتر البحث أو النوع لا تتغير،
     والحفظ وحده يكتب كل الصفوف. */
  document.querySelectorAll('select[name^="satt_"][name*="_lecture_"]').forEach(select => {
    if (select.disabled || select.closest('tr[hidden]')) return;
    select.value = 'present';
  });
  document.querySelectorAll('input[name^="satt_"][name*="_arrival_"]').forEach(input => {
    if (input.disabled || input.value || input.closest('tr[hidden]')) return;
    const lecture = Number(input.name.match(/_arrival_(\d+)$/)?.[1]);
    input.value = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
  });
  document.querySelectorAll('select[name^="satt_"][name*="_lecture_"]').forEach(select => {
    if (select.closest('tr[hidden]')) return;
    const match = select.name.match(/^satt_(.+)_lecture_(\d+)$/);
    if (match) updateServantAttendancePreview(match[1], Number(match[2]));
  });
  showToast('✅ تم تحديد الخدام المعروضين كحاضرين', 'info');
}

function markAllServantsAbsent() {
  document.querySelectorAll('select[name^="satt_"][name*="_lecture_"]').forEach(select => {
    if (select.disabled || select.closest('tr[hidden]')) return;
    select.value = 'absent';
  });
  document.querySelectorAll('select[name^="satt_"][name*="_lecture_"]').forEach(select => {
    if (select.closest('tr[hidden]')) return;
    const match = select.name.match(/^satt_(.+)_lecture_(\d+)$/);
    if (match) updateServantAttendancePreview(match[1], Number(match[2]));
  });
  showToast('⚠️ تم تحديد الخدام المعروضين كغائبين', 'warning');
}

async function saveServantsAttendanceBulk(week) {
  const user = State.currentUser;
  const mayEdit = ['dev', 'developer', 'admin'].includes(user?.role) || Helpers.canRecordServantAttendance(user?.data);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تسجيل حضور الخدام', 'error'); return; }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveServantsAttendanceBulk', 1500).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const servantIds = new Set(Array.from(document.querySelectorAll('select[name^="satt_"][name$="_lecture_1"]')).map(input => input.name.split('_lecture_')[0].replace('satt_', '')));
  if (!servantIds.size) { showToast('⚠️ لم يتم تحديد أي خادم', 'warning'); return; }
  const policy = AttendanceEngine.policy();
  const snapshot = servantAttendancePolicy();
  const termKey = AttendanceEngine.currentTermKey();
  const termFields = AttendanceEngine.termFields(termKey);
  const records = [];
  servantIds.forEach(servantId => {
    const reason = document.querySelector(`input[name="satt_reason_${servantId}"]`)?.value.trim() || '';
    [1, 2].forEach(lecture => {
      const select = document.querySelector(`select[name="satt_${servantId}_lecture_${lecture}"]`);
      if (select && !select.disabled) {
        const scheduledStartTime = (lecture === 2 ? policy.lecture2 : policy.lecture1).quarterAfter;
        const actualArrivalTime = document.querySelector(`input[name="satt_${servantId}_arrival_${lecture}"]`)?.value || '';
        const previous = (AppData.servantsAttendance || []).find(a => String(a.servantId) === String(servantId) && Number(a.week) === Number(week) && Number(a.lecture) === Number(lecture) && a.termId === termKey);
        const score = AttendanceEngine.lectureScore({ lecture, status: select.value, scheduledStartTime, actualArrivalTime, questionsScore: 0, policySnapshot: snapshot });
        records.push({
          servantId, week, studyDay: week, lecture, status: select.value, type: 'servant_attendance',
          ...termFields,
          scheduledStartTime,
          actualArrivalTime,
          originalArrivalTime: previous?.originalArrivalTime || actualArrivalTime || null,
          delayMinutes: score.delayMinutes,
          questionsScore: 0,
          attendanceBaseScore: score.attendanceMax,
          attendanceDeduction: score.attendanceDeduction,
          attendanceFinalScore: score.attendanceScore,
          lectureTotalScore: score.lectureTotal,
          changeReason: reason,
          policyVersion: policy.version || 1,
          policySnapshot: snapshot,
          changedBy: State.currentUser?.data?.name || 'System', changedAt: new Date().toISOString()
        });
      }
    });
  });
  if (!records.length) { showToast('⚠️ لا توجد سجلات للحفظ', 'warning'); return; }
  try {
    showLoading(`جارٍ حفظ ${records.length} سجل...`);
    const corrections = servantAttendanceCorrectionRecords(records);
    await DB.saveServantsAttendanceBulk(records, corrections, State.currentUser);
    if (!Array.isArray(AppData.servantsAttendance)) AppData.servantsAttendance = [];
    records.forEach(r => {
      const idx = AppData.servantsAttendance.findIndex(a => String(a.servantId) === String(r.servantId) && Number(a.week) === Number(r.week) && Number(a.lecture) === Number(r.lecture) && a.termId === r.termId);
      if (idx !== -1) AppData.servantsAttendance[idx] = { ...AppData.servantsAttendance[idx], ...r };
      else AppData.servantsAttendance.push(r);
    });
    await DB.addLog({ action: 'تسجيل حضور خدام', details: `الأسبوع ${week} - عدد السجلات ${records.length}` });
    showToast(`✅ تم حفظ ${records.length} سجل حضور خدام${corrections.length ? ` • ${corrections.length} تصحيح مسجّل` : ''}`);
    if (corrections.length) showAttendanceCorrectionReceipt(corrections, [], 'تصحيح حضور خدام محفوظ');
    renderApp();
  } catch (e) { console.error(e); showToast('❌ فشل حفظ حضور الخدام', 'error'); }
  finally { hideLoading(); }
}

async function saveQuickEvaluations(subject, week) {
  const user = State.currentUser;
  const mayEdit = user?.type === 'admin' || Helpers.canEditGrades(user?.data, subject);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تعديل التقييمات لهذه المادة', 'error'); return; }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveQuickEvaluations', 1500).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const inputs = document.querySelectorAll('.quick-eval-input');
  const records = [];
  inputs.forEach(input => {
    const score = parseInt(input.value);
    if (!isNaN(score) && score >= 1 && score <= 10) records.push({ studentId: input.dataset.student, subject, week, score, ...AttendanceEngine.termFieldsFor(input.dataset.student) });
  });
  if (records.length === 0) { showToast('⚠️ لا توجد درجات', 'warning'); return; }
  try {
    showLoading(`جارٍ حفظ ${records.length} تقييم...`);
    await DB.saveEvaluationsBulk(records);
    records.forEach(r => {
      const idx = AppData.evaluations.findIndex(e => e.studentId === r.studentId && e.subject === r.subject && e.week === r.week && e.termId === r.termId);
      if (idx !== -1) AppData.evaluations[idx] = { ...AppData.evaluations[idx], ...r };
      else AppData.evaluations.push(r);
    });
    showToast(`✅ تم حفظ ${records.length} تقييم`);
    renderApp();
  } catch (e) { showToast('❌ فشل الحفظ', 'error'); }
  finally { hideLoading(); }
}

async function saveCourseworkEvaluations(selectedType, week, lesson) {
  const user = State.currentUser;
  const mayEdit = user?.type === 'admin' || Helpers.canEditGrades(user?.data);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تعديل أعمال السنة', 'error'); return; }
  if (blockGradeEditAfterApproval(AttendanceEngine.currentTermKey())) return;
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveCourseworkEvaluations', 1500).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const bonus = CourseworkEngine.bonusItems().find(item => item.key === selectedType);
  const core = CourseworkEngine.types().find(item => item.key === selectedType);
  const deduction = selectedType === '__deduction__';
  const item = bonus || core;
  const lessonMode = !deduction && CourseworkEngine.isLessonType(item);
  const lessonNumber = lessonMode ? Math.max(1, Number(lesson) || 1) : null;
  const max = deduction ? 20 : (lessonMode ? CourseworkEngine.lessonMax(item) : (item?.max || 20));
  const records = [];
  let missingDeductionReason = false;
  document.querySelectorAll('.coursework-score-input').forEach(input => {
    const score = CourseworkEngine.safeScore(input.value, max);
    if (!input.value && input.value !== '0') return;
    const note = document.querySelector(`.coursework-note-input[data-student="${input.dataset.student}"]`)?.value.trim() || '';
    if (deduction && score > 0 && !note) {
      missingDeductionReason = true;
    }
    const stamp = new Date().toISOString();
    records.push({
      studentId: input.dataset.student,
      subject: 'coursework',
      courseworkType: selectedType,
      week,
      lesson: lessonNumber,
      score,
      maxScore: max,
      note,
      isBonus: Boolean(bonus) && !deduction,
      isDeduction: deduction,
      componentLabel: deduction ? 'خصم أعمال السنة' : item?.label || selectedType,
      /* تاريخ التسليم هو وقت الحفظ نفسه، لا تاريخ الأسبوع ولا تاريخ المحاضرة. */
      submittedAt: lessonMode ? stamp : null,
      submittedBy: lessonMode ? (State.currentUser?.data?.uid || State.currentUser?.uid || '') : null,
      submittedByName: lessonMode ? (State.currentUser?.data?.name || '') : null,
      ...AttendanceEngine.termFieldsFor(studentId),
      updatedAt: stamp
    });
  });
  if (missingDeductionReason) {
    showToast('سبب الخصم مطلوب عند إدخال درجة خصم', 'error');
    return;
  }
  if (!records.length) { showToast('لا توجد درجات للحفظ', 'warning'); return; }
  try {
    await DB.saveEvaluationsBulk(records);
    records.forEach(record => {
      const index = AppData.evaluations.findIndex(e => String(e.studentId) === String(record.studentId)
        && (record.lesson ? true : e.week === record.week)
        && e.courseworkType === record.courseworkType && Number(e.lesson || 0) === Number(record.lesson || 0)
        && Boolean(e.isDeduction) === record.isDeduction && e.termId === record.termId);
      if (index >= 0) AppData.evaluations[index] = { ...AppData.evaluations[index], ...record };
      else AppData.evaluations.push(record);
    });
    await DB.addLog({ action: 'تسجيل تقييم أعمال سنة', details: `${item?.label || 'خصم أعمال سنة'}${lessonNumber ? ` - الدرس ${lessonNumber}` : ''} - الأسبوع ${week} - عدد السجلات ${records.length}` });
    showToast('✅ تم حفظ تقييمات أعمال السنة');
    renderApp();
  } catch (error) {
    console.error(error);
    if (error?.code === 'permission-denied') {
      const ids = [...new Set(records.map(record => String(record.studentId)))];
      if (ids.length === 1) {
        const only = ids[0];
        const student = (AppData.students || []).find(item => String(item.id) === only);
        return openCorrectionRequestModal({
          area: 'evaluation',
          collection: 'evaluations',
          docId: '',
          studentId: only,
          termId: AttendanceEngine.currentTermKey(),
          label: `${student?.name || only} — ${subject || ''}`
        });
      }
      showToast('🔒 تقييمات في نتيجة معتمدة: لا تُعدَّل. احفظ الدارس واحدًا واحدًا لتطلب التصحيح على سجله.', 'error');
      return;
    }
    showToast('فشل حفظ التقييمات', 'error');
  }
}

/* ============================================================
   تحويل الدارس إلى مستمع — تلقائي عند حدود الغياب المضبوطة في سياسة الترم
   (٧ غياب متقطع أو ٤ متتالي): يُكتب الحالة والسبب والتاريخ في سجل الدارس
   مع سطر تدقيق، ويُحتفظ بالحالة السابقة حتى يمكن الإرجاع.
   ============================================================ */
const LISTENER_LOCKED_STATUSES = ['مستمع', 'متخرج', 'خريج', 'منسحب', 'غير نشط'];

function listenerThresholds(termKey = AttendanceEngine.currentTermKey()) {
  const policy = AttendanceEngine.policy(termKey);
  return {
    interrupted: Math.max(1, Number(policy.warningInterrupted) || 7),
    consecutive: Math.max(1, Number(policy.warningConsecutive) || 4)
  };
}

async function convertStudentsToListeners(studentIds) {
  const termKey = AttendanceEngine.currentTermKey();
  const limits = listenerThresholds(termKey);
  const actor = SystemConfig.actorStamp();
  const converted = [];
  for (const studentId of studentIds) {
    const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
    if (!student || LISTENER_LOCKED_STATUSES.includes(String(student.status || ''))) continue;
    const attendance = AttendanceEngine.calculate(AppData.attendance, student.id, termKey);
    if (!attendance.needsWarning) continue;
    const reason = attendance.interruptedAbsences >= limits.interrupted
      ? `تجاوز حد الغياب المتقطع: ${attendance.interruptedAbsences} من ${limits.interrupted}`
      : `تجاوز حد الغياب المتتالي: ${attendance.consecutiveAbsentDays} من ${limits.consecutive}`;
    const today = new Date().toISOString().slice(0, 10);
    const updates = {
      status: 'مستمع',
      statusBeforeListener: String(student.status || ''),
      listenerReason: reason,
      conversionReason: reason,
      conversionDate: today,
      listenerDate: today,
      conversionTermId: termKey,
      conversionBy: actor.name,
      conversionById: actor.uid,
      conversionAuto: true
    };
    try {
      await DB.updateStudent(student.id, updates);
      Object.assign(student, updates);
      await DB.addLog({
        action: 'تحويل تلقائي إلى مستمع', studentId: student.id,
        details: `${reason} — الترم ${termKey}`,
        actorName: actor.name, actorUid: actor.uid, actorRole: actor.role, actorRoleLabel: actor.roleLabel
      });
      converted.push({ name: student.name, reason });
    } catch (error) { console.error('تعذر تحويل الدارس إلى مستمع', student.id, error); }
  }
  if (converted.length) {
    showToast(`👂 حُوّل ${converted.length} دارسًا إلى مستمعين: ${converted.map(item => item.name).join('، ')}`, 'warning');
  }
  return converted;
}

/* إرجاع دارس من المستمعين إلى الترم — بسبب يُسجَّل، ومقصور على أمين الخدمة أو الأب الكاهن. */
function canRevertListener(user = State.currentUser) {
  if (!user) return false;
  if (user.type === 'admin') return true;
  const data = user.data || {};
  return Helpers.isSuperAdmin(data) || Helpers.isFatherPriest(data) || Helpers.isServiceManager(data);
}

function openListenerRevertModal(studentId) {
  if (!canRevertListener()) return showToast('الإرجاع من المستمعين مقصور على أمين الخدمة أو الأب الكاهن', 'error');
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  showModal(`
    <h3 style="margin-top:0">↩️ إرجاع ${Helpers.escapeHtml(student.name)} إلى الترم</h3>
    <div class="gold-line"></div>
    <div class="info-msg">سبب التحويل الحالي: ${Helpers.escapeHtml(student.listenerReason || student.conversionReason || '—')}${student.conversionDate ? ` — بتاريخ ${Helpers.escapeHtml(student.conversionDate)}` : ''}<br>ستعود حالته إلى: ${Helpers.escapeHtml(student.statusBeforeListener || 'دارس حالي')}</div>
    <div class="form-group"><label>سبب الإرجاع (مطلوب ويُسجَّل)</label><textarea id="listenerRevertReason" rows="3" placeholder="مثال: انقطاع بعذر مقبول، ومتابعة الخادم المسؤول"></textarea></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إلغاء</button><button class="btn btn-gold" onclick="revertListenerConversion('${Helpers.escapeHtml(student.id)}')">تأكيد الإرجاع</button></div>
  `);
}

async function revertListenerConversion(studentId) {
  if (!canRevertListener()) return showToast('الإرجاع من المستمعين مقصور على أمين الخدمة أو الأب الكاهن', 'error');
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) return showToast('لم يتم العثور على الدارس', 'error');
  const reason = String(document.getElementById('listenerRevertReason')?.value || '').trim();
  if (!reason) return showToast('اكتب سبب الإرجاع أولًا', 'error');
  const restore = student.statusBeforeListener && !LISTENER_LOCKED_STATUSES.includes(String(student.statusBeforeListener))
    ? student.statusBeforeListener : 'دارس حالي';
  const actor = SystemConfig.actorStamp();
  const updates = {
    status: restore,
    listenerRevertedAt: new Date().toISOString(),
    listenerRevertReason: reason,
    listenerRevertBy: actor.name,
    listenerRevertById: actor.uid
  };
  try {
    showLoading('جارٍ إرجاع الدارس...');
    await DB.updateStudent(student.id, updates);
    Object.assign(student, updates);
    await DB.addLog({
      action: 'إرجاع دارس من المستمعين', studentId: student.id,
      details: `عاد إلى: ${restore} — السبب: ${reason}`,
      actorName: actor.name, actorUid: actor.uid, actorRole: actor.role, actorRoleLabel: actor.roleLabel
    });
    closeModal();
    renderApp();
    showToast(`✅ رجع ${student.name} إلى الترم`);
  } catch (error) {
    console.error(error);
    showToast('تعذر إرجاع الدارس', 'error');
  } finally { hideLoading(); }
}

/* حفظ درجة أعمال السنة لدارس واحد فقط — نفس حقول الحفظ الجماعي. */
async function saveCourseworkEvaluationForStudent(studentId, selectedType, week, lesson) {
  const user = State.currentUser;
  const student = (AppData.students || []).find(item => String(item.id) === String(studentId));
  if (!student) { showToast('لم يتم العثور على الدارس', 'error'); return; }
  const mayEdit = user?.type === 'admin' || Helpers.canEditGrades(user?.data);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تعديل أعمال السنة', 'error'); return; }
  if (blockGradeEditAfterApproval(AttendanceEngine.currentTermKey())) return;
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveCourseworkEvaluationForStudent', 1000).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const bonus = CourseworkEngine.bonusItems().find(item => item.key === selectedType);
  const core = CourseworkEngine.types().find(item => item.key === selectedType);
  const deduction = selectedType === '__deduction__';
  const item = bonus || core;
  const lessonMode = !deduction && CourseworkEngine.isLessonType(item);
  const lessonNumber = lessonMode ? Math.max(1, Number(lesson) || 1) : null;
  const max = deduction ? 20 : (lessonMode ? CourseworkEngine.lessonMax(item) : (item?.max || 20));
  const input = document.querySelector(`.coursework-score-input[data-student="${studentId}"]`);
  if (!input) { showToast('صف الدارس غير ظاهر في الشاشة', 'warning'); return; }
  if (!input.value && input.value !== '0') { showToast('اكتب الدرجة أولًا ثم احفظ', 'warning'); return; }
  const score = CourseworkEngine.safeScore(input.value, max);
  const note = document.querySelector(`.coursework-note-input[data-student="${studentId}"]`)?.value.trim() || '';
  if (deduction && score > 0 && !note) { showToast('سبب الخصم مطلوب عند إدخال درجة خصم', 'error'); return; }
  const record = {
    studentId,
    subject: 'coursework',
    courseworkType: selectedType,
    week,
    lesson: lessonNumber,
    score,
    maxScore: max,
    note,
    isBonus: Boolean(bonus) && !deduction,
    isDeduction: deduction,
    componentLabel: deduction ? 'خصم أعمال السنة' : item?.label || selectedType,
    ...AttendanceEngine.termFieldsFor(studentId),
    updatedAt: new Date().toISOString()
  };
  try {
    showLoading('جارٍ حفظ الدرجة...');
    await DB.saveEvaluationsBulk([record]);
    const index = AppData.evaluations.findIndex(e => String(e.studentId) === String(record.studentId) && e.week === record.week && e.courseworkType === record.courseworkType && Number(e.lesson || 0) === Number(record.lesson || 0) && Boolean(e.isDeduction) === record.isDeduction && e.termId === record.termId);
    if (index >= 0) AppData.evaluations[index] = { ...AppData.evaluations[index], ...record };
    else AppData.evaluations.push(record);
    await DB.addLog({ action: 'تسجيل تقييم أعمال سنة', studentId, details: `${record.componentLabel}${lessonNumber ? ` - الدرس ${lessonNumber}` : ''} - الأسبوع ${week}: ${score} / ${max}` });
    showToast(`✅ حُفظت درجة ${student.name}`);
    renderApp();
  } catch (error) {
    console.error(error);
    showToast('فشل حفظ الدرجة', 'error');
  } finally {
    hideLoading();
  }
}

/* بحث في الجداول الطويلة — يخزّن القيمة ويعيد الرسم بعد توقف الكتابة */
/* بحث الجداول: يعيد الرسم بعد توقف الكتابة ثم يرجّع المؤشر لنفس الخانة في نفس الموضع،
   فلا يضطر المستخدم لدخول الخانة من جديد بعد كل حرف. */
function setTableSearch(key, value, elementId) {
  State.activeTab[key] = value;
  const input = document.getElementById(elementId);
  if (!input) return;
  clearTimeout(window._tableSearchTimer);
  window._tableSearchTimer = setTimeout(() => {
    if (document.getElementById(elementId) !== input || document.activeElement !== input) return;
    const start = input.selectionStart, end = input.selectionEnd, direction = input.selectionDirection;
    renderApp();
    const replacement = document.getElementById(elementId);
    if (!replacement) return;
    replacement.focus({ preventScroll: true });
    if (start !== null && end !== null) replacement.setSelectionRange(start, end, direction);
  }, 250);
}

/* ============================================================
   درجات الامتحانات — حفظ لكل دارس، وتعديل للأدوار المصرّح لها فقط
   ============================================================ */
function canCorrectExamScores(user) {
  return ['priest', 'service_manager', 'assistant_service_manager'].includes(user?.role || user?.data?.role);
}

function canEnterExamScores(user, subject) {
  return user?.type === 'admin' || canCorrectExamScores(user) || Helpers.canEditGrades(user?.data, subject);
}

/* بعد اعتماد نتيجة الترم لا تُعدَّل الدرجات بصمت: التعديل يغيّر نتيجة منشورة.
   المنع هنا في المسار نفسه، لا في الواجهة وحدها. */
function termResultApproved(termId = AttendanceEngine.currentTermKey()) {
  try {
    if (typeof SystemConfig !== 'undefined' && typeof SystemConfig.termHasApprovedResults === 'function') {
      return SystemConfig.termHasApprovedResults(termId);
    }
  } catch (_) {}
  return false;
}

/* بعد اعتماد النتيجة يقفل تعديل الدرجات على الجميع. الأب الكاهن وحده يمر:
   التصحيح المباشر من الشاشة، ويُسجَّل في سجل التغيير بمن ومتى وما تحرّك. */
function blockGradeEditAfterApproval(termId) {
  if (!termResultApproved(termId)) return false;
  if (Helpers.isFatherPriest(State.currentUser?.data)) return false;
  showToast('🔒 نتيجة هذا الترم معتمدة: لا تُعدَّل الدرجات بعده. تصحيح الدرجة للأب الكاهن وحده، وإن كنت ترى خطأً فارفع طلب تصحيح.', 'error');
  return true;
}

function currentTermExam(studentId, subject, termId = AttendanceEngine.currentTermKey()) {
  return RankingEngine.examRecord(studentId, subject, termId);
}

function examRowInput(studentId, subject) {
  const card = document.getElementById('examScoresCard');
  if (!card || card.dataset.subject !== String(subject)) return null;
  return [...card.querySelectorAll('.exam-input')].find(input => input.dataset.student === String(studentId));
}

function examDraftKey(subject, studentId) {
  return JSON.stringify([AttendanceEngine.currentTermKey(), subject, studentId]);
}

function setExamInputDraft(input) {
  const card = input.closest('#examScoresCard');
  if (!card || currentTermExam(input.dataset.student, card.dataset.subject)) return;
  const drafts = State.activeTab.examDrafts || (State.activeTab.examDrafts = Object.create(null));
  const key = examDraftKey(card.dataset.subject, input.dataset.student);
  if (input.value === '') delete drafts[key];
  else drafts[key] = input.value;
}

function clearExamInputDraft(subject, studentId) {
  if (State.activeTab.examDrafts) delete State.activeTab.examDrafts[examDraftKey(subject, studentId)];
}

function filterExamScoreRows(value) {
  State.activeTab.exams_search = value;
  const students = new Map((AppData.students || []).map(student => [String(student.id), student]));
  let count = 0;
  document.querySelectorAll('#examScoresCard tr[data-exam-student]').forEach(row => {
    row.hidden = !RankingEngine.matches(students.get(row.dataset.examStudent), value);
    if (!row.hidden) count++;
  });
  document.getElementById('examScoresCount').textContent = count;
  document.getElementById('examScoresEmpty').hidden = count !== 0;
}

function renderExamScoresCard({ subject, students, canEnter, canCorrect, subjectKey, population, title = '', back = null }) {
  const termId = AttendanceEngine.termFields().termId;
  const scope = RankingEngine.currentScope();
  const search = String(State.activeTab.exams_search || '');
  const ranks = RankingEngine.examRanks(termId, scope, population);
  const subjectRank = ranks.bySubject[subject] || new Map();
  const subjects = (typeof Helpers.getSubjectsForTerm === 'function') ? Helpers.getSubjectsForTerm(termId) : Helpers.getSubjects();
  /* مصفوفة الترم: مادة موقوفة لكتاب الدارس لا تُقاس على صاحبه */
  const matrixRule = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.curriculumRule === 'function')
    ? SystemConfig.curriculumRule(termId) : null;
  const activeForBook = book => {
    if (!matrixRule) return true;
    const row = matrixRule.matrix ? matrixRule.matrix[String(subject)] : null;
    if (!row || !book) return true;
    return row[book] !== false;
  };
  const visibleStudents = students.filter(student => {
    const book = student.studyBook || student.class;
    const books = subjects.find(item => item.value === subject)?.books;
    const carried = (typeof ResultEngine !== 'undefined' && ResultEngine.openCarried(student).some(item => item.subject === subject));
    const bookOk = !book || !books?.length || books.includes(book);
    return carried || (bookOk && activeForBook(book));
  });
  const shownCount = visibleStudents.filter(s => RankingEngine.matches(s, search)).length;
  const rows = visibleStudents.map((s, i) => {
    const exam = currentTermExam(s.id, subject);
    const saved = Boolean(exam);
    const grade = RankingEngine.examPercent(exam);
    const label = RankingEngine.gradeLabel(grade, SystemConfig.termPolicies(termId).successPolicy);
    const rank = subjectRank.get(String(s.id));
    const avgRank = RankingEngine.examPlace(ranks, s);
    const locked = saved;
    const id = Helpers.escapeHtml(s.id);
    const studentArg = Helpers.escapeHtml(JSON.stringify(String(s.id)));
    const subjectArg = Helpers.escapeHtml(JSON.stringify(String(subject)));
    const actions = [];
    if (canEnter && !saved) actions.push(`<button class="btn btn-success btn-sm" onclick="saveExamForStudent(${subjectArg},${studentArg})" title="حفظ درجة هذا الدارس فقط">💾 حفظ</button>`);
    if (canEnter && saved && canCorrect) {
      actions.push(`<button class="btn btn-outline btn-sm" data-edit-btn="${id}" onclick="editExamRow(${studentArg})" title="تعديل درجة مسجلة (لأمين الخدمة والأمين المساعد والأب الكاهن فقط)">✏️ تعديل</button>`);
      actions.push(`<button class="btn btn-success btn-sm hidden" data-save-btn="${id}" onclick="saveExamForStudent(${subjectArg},${studentArg})">💾 حفظ التعديل</button>`);
    }
    if (saved && !canCorrect) actions.push('<span class="badge badge-info" title="التعديل لأمين الخدمة أو الأمين المساعد أو الأب الكاهن">🔒 محفوظة</span>');
    return `<tr data-exam-student="${id}" ${RankingEngine.matches(s, search) ? '' : 'hidden'}>
      <td>${i + 1}</td><td>${Helpers.escapeHtml(s.name)}</td><td>${Helpers.escapeHtml(Helpers.studyBatch(s) || '—')}</td>
      <td><input type="number" min="0" max="100" step="0.1" class="exam-input" data-student="${id}" oninput="setExamInputDraft(this)" value="${Helpers.escapeHtml(saved ? grade : State.activeTab.examDrafts?.[examDraftKey(String(subject), String(s.id))] ?? '')}" ${(!canEnter || locked) ? 'disabled' : ''}></td>
      <td>${label.passed ? `<span class="badge" style="background:${label.color};color:#fff">${Helpers.escapeHtml(label.label)}</span>` : '—'}</td>
      <td>${saved ? (label.passed ? '<span class="badge badge-success">ناجح</span>' : '<span class="badge badge-danger">محمولة</span>') : '<span class="badge badge-warning">بلا درجة</span>'}</td>
      <td>${Helpers.escapeHtml(RankingEngine.subjectPlace(ranks, subject, s))}</td>
      <td>${Helpers.escapeHtml(avgRank)}</td>
      <td style="white-space:nowrap">${actions.join(' ') || '—'}</td>
    </tr>`;
  }).join('');
  const band = RankingEngine.bands(SystemConfig.termPolicies(termId).successPolicy);
  return `<div class="card" id="examScoresCard" data-subject="${Helpers.escapeHtml(subject)}">
      <div class="flex-between mb-2">
        <div class="card-title">🎓 ${Helpers.escapeHtml(title || 'درجات الامتحانات')}</div>
        <div class="row-acts">
          ${back ? `<button class="btn btn-outline btn-sm" onclick="${back.onClick}">↩ ${Helpers.escapeHtml(back.label || 'رجوع')}</button>` : ''}
          ${canEnter ? `<button class="btn btn-success btn-sm" onclick="saveExamsBulk(${Helpers.escapeHtml(JSON.stringify(String(subject)))})" title="يحفظ فقط الدرجات الجديدة في الصفوف المعروضة">💾 حفظ الجميع</button>` : '<span class="badge badge-info">👁️ عرض فقط</span>'}
        </div>
      </div>
      <div class="gold-line"></div>
      <div class="filters-bar">
        <div class="filter-item"><label>المادة</label>
          <select onchange="State.activeTab['${subjectKey}']=this.value;renderApp()">${subjects.map(x => `<option value="${Helpers.escapeHtml(x.value)}" ${x.value === subject ? 'selected' : ''}>${x.icon} ${Helpers.escapeHtml(x.label)}</option>`).join('')}</select></div>
        <div class="search-box filter-item"><label>بحث</label><input id="examsSearch" type="search" value="${Helpers.escapeHtml(search)}" placeholder="الاسم أو الكود أو الهاتف" oninput="filterExamScoreRows(this.value)"></div>
        ${RankingEngine.scopeSwitcher()}
        <div class="info-msg" style="margin:0">معروض: <strong id="examScoresCount">${shownCount}</strong> دارس</div>
      </div>
      <div class="info-msg">التقدير: مقبول من ${band.pass}% • جيد من ${band.good}% • جيد جدًا من ${band.veryGood}% • ممتاز من ${band.excellent}%. ما تحت ${band.pass}% يُحمَّل ويُعاد. الترتيب على ${RankingEngine.scopeLabel(scope)}، والمتعادلون يشتركون في نفس المركز، وترتيب المادة والإجمالي من النتائج المعتمدة فقط؛ والدارس غير المعتمد له ترتيب مبدئي منفصل في عمود الإجمالي ولا يدخل ترتيب المادة.${canCorrect ? '' : ' الدرجة المحفوظة لا يعدّلها إلا أمين الخدمة أو الأمين المساعد أو الأب الكاهن.'}</div>
      <div class="table-wrap"><table>
        <thead><tr><th>#</th><th>الدارس</th><th>الدفعة</th><th>درجة الامتحان (من ١٠٠)</th><th>التقدير</th><th>الحالة</th><th>ترتيب المادة (معتمد)</th><th>ترتيب الإجمالي (حالته)</th><th>إجراء</th></tr></thead>
        <tbody>${rows}<tr id="examScoresEmpty" ${shownCount ? 'hidden' : ''}><td colspan="9">لا يوجد دارسون مطابقون</td></tr></tbody>
      </table></div>
    </div>`;
}

function editExamRow(studentId) {
  const input = document.querySelector(`.exam-input[data-student="${CSS.escape(String(studentId))}"]`);
  if (!input) return;
  if (!canCorrectExamScores(State.currentUser)) return showToast('⚠️ تعديل الدرجة المسجلة لأمين الخدمة أو الأمين المساعد أو الأب الكاهن فقط', 'error');
  input.disabled = false;
  input.focus();
  const edit = document.querySelector(`[data-edit-btn="${CSS.escape(String(studentId))}"]`);
  const save = document.querySelector(`[data-save-btn="${CSS.escape(String(studentId))}"]`);
  if (edit) edit.classList.add('hidden');
  if (save) save.classList.remove('hidden');
}

async function saveExamForStudent(subject, studentId) {
  const user = State.currentUser;
  if (!canEnterExamScores(user, subject)) return showToast('⚠️ لا تملك صلاحية تعديل درجات الامتحان لهذه المادة', 'error');
  const input = examRowInput(studentId, subject);
  if (!input || input.disabled) return;
  const score = input.value === '' ? NaN : Number(input.value);
  if (!Number.isFinite(score) || score < 0 || score > 100 || !input.validity.valid) return showToast('⚠️ أدخل درجة بين ٠ و١٠٠', 'warning');
  const existing = currentTermExam(studentId, subject);
  if (existing && !canCorrectExamScores(user)) return showToast('⚠️ الدرجة محفوظة، وتعديلها لأمين الخدمة أو الأمين المساعد أو الأب الكاهن فقط', 'error');
  if (existing && blockGradeEditAfterApproval(AttendanceEngine.currentTermKey())) return;
  if (existing && RankingEngine.examPercent(existing) === score) return showToast('الدرجة كما هي، لا تغيير', 'warning');
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction(`saveExam_${studentId}`, 800).allowed) return;
  if (existing && (!existing.id || !existing.termId)) return showToast('راجع وسم الترم للسجل القديم قبل تعديله', 'error');
  /* الاسم يُحفظ مع الدرجة: لو حُذفت المادة لاحقاً يظل السجل مقروءاً باسمها */
  const subjectLabel = (() => {
    const found = (typeof AppData !== 'undefined' && Array.isArray(AppData.subjects))
      ? AppData.subjects.find(item => String(item.value) === String(subject)) : null;
    return found ? String(found.label || '') : '';
  })();
  const record = { studentId, subject, subjectLabel, score, examType: 'final', maxScore: 100, ...AttendanceEngine.termFieldsFor(studentId) };
  if (existing) record.previousScore = existing.score;
  const studentName = (typeof AppData !== 'undefined' && Array.isArray(AppData.students))
    ? (AppData.students.find(item => String(item.id) === String(studentId))?.name || '') : '';
  /* تعديل درجة محفوظة = تصحيح: قبلها وبعدها في سجل واحد مع الدرجة نفسها */
  const changePayload = existing ? {
    area: 'exam_grade',
    path: 'direct',
    target: { collection: 'exams', docId: existing.id || DB.examDocumentId(record), label: `${studentName || studentId} — ${subjectLabel || subject}` },
    steps: [{ field: 'score', before: RankingEngine.examPercent(existing), after: score }]
  } : null;
  /* الحارس في القواعد يمنع تعديل سجل نتيجة معتمدة: الفتح أولًا، ثم الكتابة.
     خطوتان في الشبكة، وضغطة واحدة عند الأب. */
  let reopened = null;
  if (termResultApproved(AttendanceEngine.currentTermKey()) && Helpers.isFatherPriest(user?.data)) {
    const studentRecord = (typeof AppData !== 'undefined' && Array.isArray(AppData.students))
      ? AppData.students.find(item => String(item.id) === String(studentId)) : null;
    if (studentRecord && typeof ResultEngine !== 'undefined' && typeof ResultEngine.reopenAfterCorrection === 'function') {
      try {
        reopened = await ResultEngine.reopenAfterCorrection(studentRecord, AttendanceEngine.currentTermKey(), user?.data || user, {
          reason: `تصحيح درجة ${subjectLabel || subject} من ${RankingEngine.examPercent(existing)} إلى ${score}`,
          steps: [{ field: 'score', before: RankingEngine.examPercent(existing), after: score }]
        });
      } catch (error) { console.error('تعذر إرجاع النتيجة للمراجعة', error); }
    }
  }
  try {
    showLoading('جارٍ حفظ الدرجة...');
    await DB.saveExamsBulk([record], existing?.id || null, changePayload, user);
    const id = existing?.id || DB.examDocumentId(record);
    const idx = AppData.exams.findIndex(e => e.id === id);
    if (idx !== -1) AppData.exams[idx] = { ...AppData.exams[idx], ...record, id };
    else AppData.exams.push({ ...record, id });
    clearExamInputDraft(subject, studentId);
    showToast(existing
      ? (reopened ? '✅ تم تصحيح الدرجة — ورجعت نتيجة الترم إلى «تحت المراجعة» لاعتماد جديد' : '✅ تم تعديل الدرجة — القيمة السابقة في سجل التغيير')
      : '✅ تم حفظ الدرجة');
    if (existing) showGradeCorrectionReceipt({ studentName: studentName || studentId, subjectLabel: subjectLabel || subject, before: RankingEngine.examPercent(existing), after: score, reopened: !!reopened });
    renderApp();
  } catch (e) {
    console.error(e);
    if (e?.code === 'permission-denied') {
      return openCorrectionRequestModal({
        area: 'exam_grade',
        collection: 'exams',
        docId: existing?.id || '',
        studentId, termId: AttendanceEngine.currentTermKey(),
        label: `${studentName || studentId} — ${subjectLabel || subject}`
      });
    }
    showToast('❌ فشل الحفظ', 'error');
  }
  finally { hideLoading(); }
}

/* الدرجة السابقة تبقى ظاهرة بعد التعديل، لا في السجل وحده. */
function showGradeCorrectionReceipt({ studentName, subjectLabel, before, after, reopened = false }) {
  if (typeof showModal !== 'function') return;
  showModal(`
    <h3>🛠️ تصحيح درجة — ${Helpers.escapeHtml(studentName || '')}</h3>
    <div class="info-msg">${Helpers.escapeHtml(subjectLabel || '')}: الدرجة المحفوظة قبل التصحيح بجانب الدرجة بعده، وما تحرّك محفوظ في سجل التغيير.</div>
    ${reopened ? '<div class="warn-msg">كانت نتيجة الترم معتمدة، فرجعت إلى «تحت المراجعة» لأن رقمًا فيها تحرّك. أعد احتسابها ثم اعتمدها من جديد.</div>' : ''}
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>المادة</th><th>قبل التصحيح</th><th>بعد التصحيح</th></tr></thead>
      <tbody><tr><td>${Helpers.escapeHtml(subjectLabel || '')}</td><td>${Helpers.escapeHtml(String(before))}</td><td>${Helpers.escapeHtml(String(after))}</td></tr></tbody>
    </table></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
  `);
}

async function saveExamsBulk(subject) {
  const user = State.currentUser;
  const mayEdit = canEnterExamScores(user, subject);
  if (!mayEdit) { showToast('⚠️ لا تملك صلاحية تعديل درجات الامتحان لهذه المادة', 'error'); return; }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveExamsBulk', 1500).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
    return;
  }
  const card = document.getElementById('examScoresCard');
  if (!card || card.dataset.subject !== String(subject)) return;
  const inputs = card.querySelectorAll('tr:not([hidden]) .exam-input:not([disabled])');
  /* درجة المادة = درجة الامتحان وحدها، والامتحان يُسجَّل من ١٠٠. */
  const examMax = 100;
  const records = [];
  inputs.forEach(input => {
    const score = input.value === '' ? NaN : Number(input.value);
    if (currentTermExam(input.dataset.student, subject)) return; // محفوظة: لا يعدّلها إلا من له صلاحية التعديل
    if (input.validity.valid && !isNaN(score) && score >= 0 && score <= examMax) records.push({ studentId: input.dataset.student, subject, score, examType: 'final', maxScore: examMax, ...AttendanceEngine.termFieldsFor(input.dataset.student) });
  });
  if (records.length === 0) { showToast('⚠️ لا توجد درجات', 'warning'); return; }
  try {
    showLoading(`جارٍ حفظ ${records.length} امتحان...`);
    const outcomes = await DB.saveNewExamsIndividually(records);
    const saved = records.filter((record, index) => outcomes[index].status === 'fulfilled');
    saved.forEach(r => {
      clearExamInputDraft(subject, r.studentId);
      const idx = AppData.exams.findIndex(e => e.studentId === r.studentId && e.subject === r.subject && e.examType === r.examType && e.termId === r.termId);
      if (idx !== -1) AppData.exams[idx] = { ...AppData.exams[idx], ...r };
      else AppData.exams.push({ ...r, id: DB.examDocumentId(r) });
    });
    const failed = records.length - saved.length;
    showToast(failed ? `حُفظت ${saved.length} درجة، وتعذر حفظ ${failed}. راجع الصفوف غير المحفوظة.` : `✅ تم حفظ ${saved.length} امتحان`, failed ? 'warning' : 'success');
    renderApp();
  } catch (e) { showToast('❌ فشل', 'error'); }
  finally { hideLoading(); }
}

async function updateCurrentPassword({ currentId, newId, confirmId }) {
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('updateCurrentPassword', 5000).allowed) {
    return showToast('⏳ انتظر لحظات قبل إعادة المحاولة', 'warning');
  }
  const current = document.getElementById(currentId)?.value || '';
  const newPassword = document.getElementById(newId)?.value || '';
  const confirmPassword = document.getElementById(confirmId)?.value || '';
  const user = auth.currentUser;
  if (!user?.email) return showToast('لا توجد جلسة دخول نشطة', 'error');
  if (!current) return showToast('أدخل كلمة المرور الحالية', 'error');
  if (newPassword.length < 6) return showToast('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف', 'error');
  if (newPassword !== confirmPassword) return showToast('تأكيد كلمة المرور غير مطابق', 'error');

  try {
    showLoading('جارٍ تغيير كلمة المرور...');
    await reauthenticateWithCredential(
      user, EmailAuthProvider.credential(user.email, current)
    );
    await updatePassword(user, newPassword);
    [currentId, newId, confirmId].forEach(id => {
      const input = document.getElementById(id);
      if (input) input.value = '';
    });
    showToast('تم تغيير كلمة المرور بنجاح');
    return true;
  } catch (error) {
    if (['auth/wrong-password', 'auth/invalid-credential'].includes(error?.code)) {
      showToast('كلمة المرور الحالية غير صحيحة', 'error');
    } else if (error?.code === 'auth/weak-password') {
      showToast('كلمة المرور الجديدة ضعيفة', 'error');
    } else if (error?.code === 'auth/requires-recent-login') {
      showToast('أعد تسجيل الدخول ثم حاول تغيير كلمة المرور', 'error');
    } else {
      showToast('تعذر تغيير كلمة المرور', 'error');
    }
    return false;
  } finally {
    hideLoading();
  }
}

async function changeServantPassword(id) {
  if (State.currentUser?.type !== 'servant' || State.currentUser?.data?.id !== id) {
    return showToast('يمكنك تغيير كلمة مرور حسابك فقط من هذه الشاشة', 'error');
  }
  return changeMyPassword();
}

async function changeStudentPassword() {
  if (State.currentUser?.type !== 'student') {
    return showToast('هذه الشاشة مخصصة للدارس المسجل حالياً', 'error');
  }
  return changeMyPassword();
}

async function changeAdminPassword() {
  if (State.currentUser?.type !== 'admin') {
    return showToast('هذه الشاشة مخصصة للمسؤول المسجل حالياً', 'error');
  }
  return changeMyPassword();
}

/* صفحة «الحساب والإعدادات» الموحدة لكل الأدوار: نفس الحقول ونفس المسار. */
async function changeMyPassword() {
  if (!State.currentUser) return showToast('لا توجد جلسة دخول نشطة', 'error');
  return updateCurrentPassword({
    currentId: 'currentPassword', newId: 'newPassword', confirmId: 'confirmPassword'
  });
}

function updateDeaconOptions(p) {
  const g = document.getElementById(`${p}StudentGender`).value;
  const sel = document.getElementById(`${p}StudentDeacon`);
  const cur = sel.value;
  sel.innerHTML = `<option value="">-- اختر --</option><option value="أبصالطس">أبصالطس</option><option value="أغنسطس">أغنسطس</option><option value="لم يتم الرسامة">لم يتم الرسامة</option>${g === 'أنثى' ? '<option value="غير مطلوب">غير مطلوب</option>' : ''}`;
  if (cur) sel.value = cur;
}

/* ============================================================
   ✅ استمارة إضافة دارس جديدة شاملة (8 أقسام)
   ============================================================ */
