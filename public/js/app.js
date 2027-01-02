async function init() {
  ConnectionState.init();
  await AuthManager.init();
  await registerServiceWorker();
  
  const cachedSession = DB.getSession();
  let session = null;
  let restoredUserDoc = null;
  /* فشل قراءة الملف الشخصي ليس حكمًا على الجلسة: الشبكة أو مانع يمنع القراءة
     كان يمحو الجلسة والكاش ويعيد المستخدم إلى شاشة الدخول كأنه غير مسجَّل. */
  let profileReadFailed = false;
  if (cachedSession && AuthManager.currentUid
      && cachedSession.data?.uid === AuthManager.currentUid) {
    try {
      const profileSnapshot = await getDoc(doc(db, 'users', AuthManager.currentUid));
      const profile = profileSnapshot.exists() ? profileSnapshot.data() : null;
      const cachedProfileId = cachedSession.data?.profileId || cachedSession.data?.id;
      const profileMatches = profile
        && cachedSession.role === profile.role
        && (cachedProfileId === profile.profileId || cachedProfileId === AuthManager.currentUid);
      if (profileMatches && profile.active === true && profile.accountStatus === 'active') {
        session = cachedSession;
        restoredUserDoc = profile;
      }
    } catch (e) {
      profileReadFailed = true;
      console.warn('تعذّر التحقق من الجلسة المحفوظة:', e);
    }
  }
  if (profileReadFailed && typeof ConnectionState !== 'undefined' && typeof ConnectionState.markReadFailure === 'function') {
    ConnectionState.markReadFailure();
  }
  if (cachedSession && !session && !profileReadFailed) {
    DB.clearSession();
    DB.clearCache();
    localStorage.removeItem('habib_session_id');
  }
  if (session) {
    // ─── تأمين البيانات: استعادة الجلسة من الحد الأدنى ثم إعادة تحميل الملف الشخصي من الخادم ───
    State.currentUser = session;
    try {
      const fullResolved = restoredUserDoc
        ? await AuthManager.resolveUserProfile(AuthManager.currentUid, restoredUserDoc)
        : null;
      if (fullResolved) {
        State.currentUser.data = fullResolved;
      } else {
        const profileId = session.data?.profileId || session.data?.id;
        const role = session.role;
        if (profileId && ['student', 'graduate'].includes(role)) {
          const students = await DB.getStudents();
          const full = students.find(s => s.id === profileId || s.uid === session.data?.uid);
          if (full) State.currentUser.data = full;
        } else if (profileId && role === 'servant') {
          const servants = await DB.getServants();
          const full = servants.find(s => s.id === profileId || s.uid === session.data?.uid);
          if (full) State.currentUser.data = full;
        }
      }
    } catch (e) { console.warn('تعذّر استعادة الملف الشخصي الكامل:', e); }
    /* الجلسة المحفوظة قد تحمل نوعاً قديماً: التكليف المنتهي يعود خادماً عند الاستعادة أيضاً */
    if (typeof Helpers !== 'undefined' && typeof Helpers.getEffectiveStaffType === 'function') {
      State.currentUser.type = Helpers.getEffectiveStaffType(State.currentUser) || State.currentUser.type;
    }
    const savedSessionId = localStorage.getItem('habib_session_id');
    let restoredSession = false;
    if (savedSessionId) {
      try {
        const savedSession = await getDoc(doc(db, COLLECTIONS.ACTIVE_SESSIONS, savedSessionId));
        if (savedSession.exists() && savedSession.data().uid === AuthManager.currentUid) {
          SessionTracker.currentSessionId = savedSessionId;
          SessionTracker.deviceFingerprint = getDeviceFingerprint();
          SessionTracker.startHeartbeat();
          restoredSession = true;
        }
      } catch (e) {
        console.warn('تعذّر التحقق من وثيقة الجلسة:', e);
      }
    }
    if (!restoredSession) {
      localStorage.removeItem('habib_session_id');
      await SessionTracker.startSession(session);
    }
  }
  
  document.getElementById('modalOverlay').addEventListener('click', function(e) { if (e.target === this) closeModal(); });
  
  /* تحديث الصفحة أو إغلاقها ليس خروجًا: الجلسة تبقى، والنبض يقف.
     كان endSession هنا يمسح معرّف الجلسة من الجهاز، فكل تحميل يفتح جلسة جديدة. */
  window.addEventListener('beforeunload', () => { SessionTracker.pauseSession(); });
  
  if (State.currentUser) await AppData.loadAll();
  
  if (State.currentUser?.type === 'admin') {
    SessionTracker.startMonitoring((sessions) => {
      AppData.activeSessions = sessions;
      if (State.currentPage === 'dashboard' && State.getTab() === 'sessions') renderApp();
    });
  }
  
  setInterval(() => {
    if (State.currentUser?.type === 'admin' && State.currentPage === 'dashboard' && State.getTab() === 'sessions') {
      renderApp();
    }
  }, 30000);
  
  renderApp();
  if (typeof AppData !== 'undefined' && AppData.loadFailed) showToast('⚠️ لم تُقرأ البيانات من الخادم — الشاشات تعرض آخر نسخة محفوظة', 'error');
  else showToast('✅ تم الاتصال');
}


/* ============================================================
   Global Exports
   ============================================================ */
if (typeof DateFmt !== 'undefined' && typeof DateFmt.watch === 'function') {
  try { DateFmt.watch(); } catch (_) { /* بلا مراقبة: الحقول تبقى كما هي */ }
}

Object.assign(window, {
  State, AppData, Helpers, GRADING_SYSTEM, TermPerformance, SessionTracker, renderApp, setTermPerformanceFilter, ChangeLog,
  ResultEngine, SpiritualNoteEngine, computeStudentTermResult, approveStudentTermResult, confirmApproveTermResult, reviewStudentTermResult, confirmReviewStudentTermResult, toggleApprovalCarried, printStudentResultStatement,
  bulkComputeTermResults, bulkApproveTermResults, confirmBulkApproveTermResults, bulkPrintResultStatements, printResultStatements, printStudentsAcademicFiles,
  stampUntaggedRecords, previewUntaggedRecords, untaggedRecordCounts,
  handleLogin, switchLoginTab, closeModal, showToast, toggleSidebar, restorePreviousDatabase, flushDatabaseAuditMarker,
  saveAttendanceBulk, saveAttendanceForStudent, showAttendanceCorrectionReceipt, openCorrectionRequestModal, submitCorrectionRequest, saveCourseworkEvaluationForStudent, setTableSearch,
  markAllPresent, markAllAbsent, changeWeek, setAttendanceArrival, updateAttendanceLecturePreview,
  markAllServantsPresent, markAllServantsAbsent, saveServantsAttendanceBulk, updateServantAttendancePreview, setServantAttendanceArrival,
  openAssignDutyModal, saveServantRoleAssignment, endServantRoleAssignment, openServantRoleHistoryModal,
  openDutyAssigneePicker, continueDutyAssignment,
  applyRolePreset, handleAccountTypeMatrixSync, approveAssistantProposal, rejectAssistantProposal,
  publishApprovedExamRanks, checkRankPublication, loadOwnApprovedExamRank,
  saveQuickEvaluations, saveExamsBulk, saveExamForStudent, editExamRow, filterExamScoreRows, setExamInputDraft, showGradeCorrectionReceipt, RankingEngine,
  changeServantPassword, changeStudentPassword, changeAdminPassword, changeMyPassword, sendLoginPasswordReset,
  openAddStudentModal, saveNewStudent, regenerateStudentCode, updateStudyBookOptions, copyToClipboard,
  showLocalAdminPayload, downloadLocalAdminPayload, copyLocalAdminCommand, copyLocalPasswordResetCommand,
  openEditStudentModal, updateStudentData, deleteStudentConfirm, openStudentFile, filterStudentsTable, updateDeaconOptions,
  openArchivedStudentsModal, restoreStudentConfirm,
  openAddServantModal, saveNewServant, regenerateServantCode, toggleAllClassesBtn, toggleClassBtn,
  openEditServantModal, updateServantData, deleteServantConfirm, sendServantResetLink,
  openArchivedServantsModal, restoreServantConfirm,
  resetServantPasswordToCode, resetStudentPasswordToCode,
  toggleEditAllClassesBtn, toggleEditClassBtn,
  openNotesModal, saveNote, filterNotesStudents, openSpiritualNoteModal, reloadSpiritualNote, saveSpiritualNote, openSpiritualNoteRules,
  openStudentSpiritualNoteModal, approveSpiritualNote, correctApprovedSpiritualNote, showNoteCorrectionReceipt, requestNoteCorrection,
  saveCurriculum, saveCourseworkWeights, saveCourseworkLessonPolicy, saveSystemPolicies, saveGeneralSettings, syncWeeksFromDates,
  addCurriculumSubject, selectAttendancePolicyTerm, saveAttendancePolicy, viewAttendancePolicyHistory, addTermCatalogRow, AttendanceEngine,
  saveCourseworkEvaluations, CourseworkEngine,
  backupFullData, restoreFullData, executeSystemReset, BackupRestore, DeveloperPanel,
  exportStudentsExcel, exportServantsExcel, exportAllGradesExcel,
  exportAttendanceExcel, exportEvaluationsExcel, exportExamsExcel, exportTermRankingReports, exportPDF,
  printClassList, printAttendanceReport, printClassGradesReport,
  printClassNotesReport, printAllVisitationReports, printStudentCard, printStudentAcademicFile,
  printMonthlySpiritualNoteReport, approveMonthlySpiritualNotes, canApproveMonthlyNotes, toggleMonthNonSubmission, canConfirmMonthNonSubmission,
  sendSpiritualReminder, nonSubmissionGate,
  DateFmt,
  openListenerRevertModal, revertListenerConversion, canRevertListener, convertStudentsToListeners,
  printSystemReport, printAllReports,
  forceLogoutUser, cleanupSessions,
  installPWA, dismissPWA
});

init();
