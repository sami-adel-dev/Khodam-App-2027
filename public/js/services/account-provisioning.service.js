const AccountProvisioning = {
  inFlight: false,

  _canActorCreate(targetRole, actorRole, actorData) {
    /* D2: لا مسار عميل لإنشاء كاهن أو قيادة. المطوّر يدير الحسابات التشغيلية
       فقط (خادم/دارس/خريج) بلا صلاحيات. أدمن المنصة ليس ضمن تسلسل الإنشاء. */
    const isPriest = actorRole === 'priest'
      || (typeof Helpers !== 'undefined' && Helpers.isFatherPriest(actorData));
    const isDeveloper = ['dev', 'developer'].includes(actorRole)
      || (typeof Helpers !== 'undefined' && Helpers.isDeveloper(actorData));
    const isServiceMgr = actorRole === 'service_manager'
      || (typeof Helpers !== 'undefined' && Helpers.isServiceManager(actorData));
    const isAssistant = actorRole === 'assistant_service_manager'
      || (typeof Helpers !== 'undefined' && Helpers.isAssistant(actorData));

    if (['service_manager', 'assistant_service_manager'].includes(targetRole)) return isPriest;
    if (targetRole === 'priest') return false;
    if (targetRole === 'servant') {
      return isPriest || isServiceMgr || isAssistant
        || (typeof Helpers !== 'undefined' && Helpers.canManageServants(actorData));
    }
    if (['student', 'graduate'].includes(targetRole)) {
      return isPriest || isServiceMgr || isAssistant
        || (typeof Helpers !== 'undefined' && Helpers.canCreateStudents(actorData));
    }
    return false;
  },

  _defaultPermissionsForRole(roleKey) {
    if (typeof AuthorizationEngine !== 'undefined' && AuthorizationEngine.grantsForRole) {
      return AuthorizationEngine.grantsForRole(roleKey);
    }
    return {
      students: { view: true },
      attendance: { view: true },
      grades: { view: true },
      spiritualNotes: { view: true },
      reports: { view: true }
    };
  },

  async createAccount({
    accountType, name, email, profileId, profile = {},
    leadershipRole = '', assignmentType = '',
    accountStatus = 'active', sendActivationLink = false
  }) {
    if (this.inFlight) throw new Error('هناك عملية إضافة أخرى قيد التنفيذ.');
    /* حارس: قاعدة البيانات على المحاكي والمصادقة على المشروع الحقيقي = مستخدمون
       حقيقيون يُنشأون في الإنتاج من اختبار. لا يُسمح بهذا الجمع إطلاقًا. */
    const emulatedFirestore = typeof usingEmulators !== 'undefined' && usingEmulators;
    const emulatedAuth = typeof accountRegistrationEmulated !== 'undefined' && accountRegistrationEmulated;
    if (emulatedFirestore && !emulatedAuth) {
      throw new Error('مسار إضافة الحساب متوقف: قاعدة البيانات على المحاكي ومصادقة الإضافة على المشروع الحقيقي. لا يُنشأ حساب حقيقي من اختبار.');
    }
    if (!auth.currentUser?.uid || auth.currentUser.uid !== AuthManager.currentUid) {
      throw new Error('انتهت جلسة المسؤول. سجّل الدخول من جديد.');
    }

    const actorRole = State.currentUser?.role;
    const actorData = State.currentUser?.data;

    let resolvedRole = accountType;
    let resolvedAssignmentType = assignmentType;
    if (accountType === 'leadership') {
      if (leadershipRole === 'priest') {
        throw new Error('إنشاء حساب الأب الكاهن يتم خارج التطبيق (Admin SDK) فقط.');
      }
      if (!['service_manager', 'assistant_service_manager'].includes(leadershipRole)) {
        throw new Error('اختر الصفة القيادية المطلوبة.');
      }
      if (leadershipRole === 'service_manager' && assignmentType === 'assistant_secretary') {
        resolvedRole = 'assistant_service_manager';
      } else {
        resolvedRole = leadershipRole;
      }
    }

    if (!['priest', 'service_manager', 'assistant_service_manager', 'servant', 'student', 'graduate'].includes(resolvedRole)) {
      throw new Error('نوع الحساب غير مدعوم.');
    }

    if (resolvedRole === 'priest') {
      throw new Error('إنشاء حساب الأب الكاهن يتم خارج التطبيق (Admin SDK) فقط.');
    }
    if (!this._canActorCreate(resolvedRole, actorRole, actorData)) {
      throw new Error('لا توجد صلاحية لإضافة هذا النوع من الحسابات.');
    }
    const actorIsDeveloper = ['dev', 'developer'].includes(actorRole)
      || (typeof Helpers !== 'undefined' && Helpers.isDeveloper(actorData));
    if (actorIsDeveloper && !['servant', 'student', 'graduate'].includes(resolvedRole)) {
      throw new Error('المطوّر ينشئ الحسابات التشغيلية فقط (خادم/دارس/خريج).');
    }

    if (resolvedRole === 'service_manager' && !resolvedAssignmentType) {
      resolvedAssignmentType = 'service_secretary';
    } else if (resolvedRole === 'assistant_service_manager' && !resolvedAssignmentType) {
      resolvedAssignmentType = 'assistant_secretary';
    } else if (resolvedRole === 'priest') {
      resolvedAssignmentType = '';
    }

    const normalizedName = String(name || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedProfileId = String(profileId || '').trim();
    if (!normalizedName || !normalizedProfileId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new Error('تحقق من الاسم والبريد الإلكتروني والكود.');
    }

    const normalizedStatus = ['active', 'pending', 'suspended'].includes(accountStatus) ? accountStatus : 'active';
    const isActiveFlag = normalizedStatus === 'active';

    const isStudent = ['student', 'graduate'].includes(resolvedRole);
    const defaultCode = String(profile?.code || normalizedProfileId).trim().toUpperCase();
    const expectedCode = isStudent
      ? CodeGenerator.isValidStudentCode(defaultCode)
      : CodeGenerator.isValidServantCode(defaultCode);
    if (!expectedCode || (isStudent && defaultCode !== normalizedProfileId.toUpperCase())) {
      throw new Error('كود الحساب غير صالح.');
    }

    const hasExplicitPerms = profile?.permissions && Object.keys(profile.permissions).length > 0;
    const effectivePermissions = (!isStudent && !actorIsDeveloper)
      ? (hasExplicitPerms ? profile.permissions : this._defaultPermissionsForRole(resolvedRole))
      : {};
    const accessScope = profile?.accessScope || {
      mode: ['priest', 'service_manager', 'assistant_service_manager'].includes(resolvedRole) ? 'all' : 'assigned',
      classes: [],
      subjects: Array.isArray(profile?.subjectSpecialty) ? profile.subjectSpecialty : []
    };
    /* الصلاحيات تُبنى من تكليفات الحساب؛ وحساب جديد بلا تكليف يأخذ أساس دوره وحده */
    const authProjection = (!isStudent && !actorIsDeveloper && isActiveFlag
      && typeof AuthorizationEngine !== 'undefined' && AuthorizationEngine.projectForRules)
      ? AuthorizationEngine.projectForRules(
          Array.isArray(profile?.roleAssignments) ? profile.roleAssignments : [],
          { baseRole: resolvedRole }
        )
      : { permissions: {}, computedAt: new Date(), version: 3 };

    const targetCollection = resolvedRole === 'priest'
      ? COLLECTIONS.PRIESTS
      : ['service_manager', 'assistant_service_manager'].includes(resolvedRole)
        ? COLLECTIONS.ADMINS
        : isStudent
          ? COLLECTIONS.STUDENTS
          : COLLECTIONS.SERVANTS;

    this.inFlight = true;
    let credential = null;
    try {
      await signOut(accountRegistrationAuth);
      credential = await createUserWithEmailAndPassword(
        accountRegistrationAuth, normalizedEmail, defaultCode
      );
      const uid = credential.user.uid;
      const docProfileId = ['priest', 'service_manager', 'assistant_service_manager'].includes(resolvedRole)
        ? uid
        : normalizedProfileId;

      const userRef = doc(db, COLLECTIONS.USERS, uid);
      const profileRef = doc(db, targetCollection, docProfileId);
      const graduateRef = (resolvedRole === 'graduate' || profile?.status === 'خريج' || profile?.isGraduate === true)
        ? doc(db, COLLECTIONS.GRADUATES, docProfileId)
        : null;
      const authProjectionRef = !isStudent ? doc(db, COLLECTIONS.AUTHORIZATIONS, uid) : null;

      await runTransaction(db, async transaction => {
        const refs = [
          userRef,
          profileRef,
          ...(graduateRef ? [graduateRef] : []),
          ...(authProjectionRef ? [authProjectionRef] : [])
        ];
        const snapshots = [];
        for (const ref of refs) snapshots.push(await transaction.get(ref));
        if (snapshots.some((snapshot, index) => index < 2 && snapshot.exists())) {
          const duplicate = new Error('هذا الكود أو الحساب مسجل بالفعل.');
          duplicate.code = 'already-exists';
          throw duplicate;
        }

        const now = serverTimestamp();
        const adminRoles = actorIsDeveloper
          ? []
          : (Array.isArray(profile?.adminRole) ? [...profile.adminRole] : []);
        if (!actorIsDeveloper && ['service_manager', 'assistant_service_manager'].includes(resolvedRole) && !adminRoles.includes(resolvedRole)) {
          adminRoles.unshift(resolvedRole);
        }

        transaction.set(userRef, {
          uid,
          name: normalizedName,
          email: normalizedEmail,
          phone: String(profile?.phone || profile?.phone1 || '').trim(),
          profileId: docProfileId,
          profileCollection: targetCollection,
          ...(!isStudent ? { servantCode: defaultCode } : {}),
          profileRefs: { [resolvedRole]: docProfileId },
          role: resolvedRole,
          adminRole: adminRoles,
          accessScope,
          permissions: effectivePermissions,
          mfaRequired: Boolean(profile?.mfaRequired),
          active: isActiveFlag,
          accountStatus: normalizedStatus,
          createdAt: now,
          updatedAt: now
        });

        const baseProfileData = {
          ...profile,
          id: docProfileId,
          code: defaultCode,
          servantProfileId: normalizedProfileId,
          uid,
          name: normalizedName,
          email: normalizedEmail,
          role: resolvedRole,
          accountType: resolvedRole,
          adminRole: adminRoles,
          accessScope,
          permissions: effectivePermissions,
          mfaRequired: Boolean(profile?.mfaRequired),
          archived: false,
          active: isActiveFlag,
          accountStatus: normalizedStatus,
          createdAt: now,
          updatedAt: now
        };
        if (actorIsDeveloper) {
          baseProfileData.permissions = {};
          baseProfileData.adminRole = [];
          baseProfileData.roleAssignments = [];
          baseProfileData.delegatedPermissions = [];
        }
        if (resolvedRole === 'service_manager' || resolvedRole === 'assistant_service_manager') {
          baseProfileData.assignmentType = resolvedAssignmentType;
          baseProfileData.assignmentStartAt = now;
          baseProfileData.assignmentEndAt = null;
          baseProfileData.delegatedPermissions = Array.isArray(profile?.delegatedPermissions) ? profile.delegatedPermissions : [];
        }

        transaction.set(profileRef, baseProfileData);

        if (graduateRef) {
          transaction.set(graduateRef, {
            ...baseProfileData,
            isGraduate: true,
            status: 'خريج'
          });
        }

        if (authProjectionRef) {
          transaction.set(authProjectionRef, {
            uid,
            role: resolvedRole,
            permissions: authProjection.permissions,
            computedAt: now,
            version: authProjection.version || 2,
            updatedAt: now
          });
        }
      });

      let activationLinkSent = false;
      if (!isStudent && (sendActivationLink || normalizedStatus === 'pending')) {
        try {
          await sendPasswordResetEmail(accountRegistrationAuth, normalizedEmail);
          activationLinkSent = true;
        } catch (resetErr) {
          console.warn('تعذر إرسال رابط التفعيل/استعادة كلمة المرور تلقائياً:', resetErr);
        }
      }

      return {
        uid,
        profileId: docProfileId,
        collection: targetCollection,
        email: normalizedEmail,
        code: defaultCode,
        role: resolvedRole,
        accountStatus: normalizedStatus,
        activationLinkSent
      };
    } catch (error) {
      if (credential?.user) {
        try {
          await deleteUser(credential.user);
        } catch (cleanupError) {
          error.authCleanupFailed = true;
          console.error('Failed to remove the unlinked Auth account:', cleanupError);
        }
      }
      throw error;
    } finally {
      if (accountRegistrationAuth.currentUser) {
        await signOut(accountRegistrationAuth).catch(() => {});
      }
      this.inFlight = false;
    }
  }
};

globalThis.AccountProvisioning = AccountProvisioning;

function showCreatedAccountNotice(title, email, code, options = {}) {
  const safeTitle = Helpers.escapeHtml(title);
  const safeEmail = Helpers.escapeHtml(email);
  const { activationLinkSent = false, pendingNote = '', hidePassword = false } = options;
  showModal(`
    <h3>✅ ${safeTitle}</h3>
    <div class="info-msg">
      ${hidePassword
        ? 'تم الحفظ بنجاح. البريد الإلكتروني هو معرف الدخول.'
        : 'تم الحفظ بنجاح. البريد الإلكتروني هو اسم الدخول، والكود هو كلمة المرور الأولية.'}
      ${activationLinkSent ? '<br>📧 تم إرسال رابط تفعيل وتعيين كلمة المرور إلى البريد الإلكتروني.' : ''}
      ${pendingNote ? `<br>${Helpers.escapeHtml(pendingNote)}` : ''}
    </div>
    <div class="form-group"><label>معرف الدخول (البريد الإلكتروني)</label><input type="text" value="${safeEmail}" readonly></div>
    <div class="code-display">
      <div class="code-label">${hidePassword ? 'كود السجل' : 'الكود / كلمة المرور الأولية'}</div>
      <div class="code-value">${Helpers.escapeHtml(code)}</div>
      <div class="code-actions"><button class="btn btn-sm" onclick="copyToClipboard('${Helpers.escapeHtml(code)}')">📋 نسخ الكود</button></div>
    </div>
    <div class="modal-actions"><button class="btn btn-gold" onclick="closeModal()">تم</button></div>
  `);
}

globalThis.showCreatedAccountNotice = showCreatedAccountNotice;
