/* سقوف أعمال السنة كما هي مضبوطة في البنود، وبديل آمن إن لم يكن المحرك محمَّلًا. */
function courseworkCaps() {
  return (typeof CourseworkEngine !== 'undefined' && typeof CourseworkEngine.maxima === 'function')
    ? CourseworkEngine.maxima()
    : { core: 100, bonus: 20, total: 120 };
}

async function openAddStudentModal() {
  if (!Helpers.canCreateStudents(State.currentUser?.data) && !['dev', 'developer', 'priest', 'service_manager', 'assistant_service_manager'].includes(State.currentUser?.role)) {
    return showToast('ليس لديك صلاحية إضافة دارس', 'error');
  }
  showLoading('جارٍ توليد الكود...');
  try {
    const code = await DB.generateStudentCode();
    hideLoading();
    const curUser = State.currentUser;
    let adderName = 'غير محدد';
    if (curUser?.type === 'servant') adderName = curUser.data.name;
    else if (curUser?.type === 'admin') adderName = curUser.data.name || 'الأدمن';

    showModal(`
      <h3>👤 إضافة دارس جديد</h3>
      
      <div class="code-display">
        <div class="code-label">كود الدارس (تلقائي)</div>
        <div class="code-value" id="newStudentCodeDisplay">${Helpers.escapeHtml(code)}</div>
        <div class="code-actions">
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);" onclick="copyToClipboard('${Helpers.escapeHtml(code)}')">📋 نسخ</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);" onclick="regenerateStudentCode()">🔄 تغيير</button>
        </div>
        <div class="code-label">سيكون هذا الكود كلمة المرور الأولية</div>
      </div>
      
      <div class="info-msg" style="font-size:0.82rem;">
        📌 <strong>سيتم تسجيل الدارس باسمك:</strong> ${Helpers.escapeHtml(adderName)}
      </div>
      
      <input type="hidden" id="addStudentCode" value="${Helpers.escapeHtml(code)}">
      
      <div class="form-section">
        <div class="section-header">📋 البيانات الشخصية</div>
        <div class="form-group">
          <label>الاسم الكامل *</label>
          <input type="text" id="addStudentName" placeholder="أدخل اسم الدارس بالكامل">
        </div>
        <div class="form-group">
          <label>البريد الإلكتروني *</label>
          <input type="email" id="addStudentEmail" autocomplete="email" placeholder="name@example.com">
        </div>
        <div class="form-group">
          <label>هاتف الدارس *</label>
          <input type="tel" id="addStudentPhone1" placeholder="01xxxxxxxxx">
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>النوع *</label>
            <select id="addStudentGender" onchange="updateDeaconOptions('add')">
              ${Helpers.getGenders().map(gender => `<option value="${Helpers.escapeHtml(gender)}">${Helpers.escapeHtml(gender)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>تاريخ الميلاد</label>
            <input type="date" id="addStudentBirth" max="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>الرقم القومي</label>
            <input type="text" id="addStudentNationalId" placeholder="14 رقم" maxlength="14">
          </div>
          <div class="form-group">
            <label>المدرسة / الوظيفة</label>
            <input type="text" id="addStudentSchool" placeholder="اسم المدرسة أو الوظيفة">
          </div>
        </div>
      </div>
      
      <details class="form-section">
        <summary class="section-header">البيانات الدراسية والتفاصيل الإضافية (اختياري)</summary>
      <div class="form-section">
        <div class="section-header">📚 البيانات الدراسية</div>
        <div class="form-grid">
          <div class="form-group">
            <label>السنة الدراسية *</label>
            <select id="addStudentSchoolYear">
              ${Helpers.getSchoolYears().map(year => `<option value="${year}">${year}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>دفعة التسجيل *</label>
            <select id="addStudentClassGroup">
              ${Helpers.getBatchYears().map(year => `<option value="${year}">${year}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>السنة الدراسية في إعداد الخدام *</label>
            <select id="addStudentStage" onchange="updateStudyBookOptions('add')">
              ${Helpers.getTrainingYears().map(year => `<option value="${year}">${year}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>كتاب البداية في إعداد الخدام *</label>
            <select id="addStudentClass" onchange="refreshBookCycleHint('add')">
              ${Helpers.booksForStudentForm({}, TermPerformance.period()).allowed.map(book => `<option value="${book}">${book}</option>`).join('')}
            </select>
            <small>كتاب البداية هو الكتاب اللي الدارس يبدأ منه دورته، مش شرط الكتاب اللي يدرسه الترم الجاي. الكتاب الحالي بيتحسب من كتاب البداية + ترماته الناجحة + ترم الدخول.</small>
          </div>
          <div class="form-group">
            <label>دورة الكتب</label>
            <select id="addStudentBookCycle" onchange="refreshBookCycleHint('add')">
              <option value="">تُستنتج من الدفعة</option>
              ${Helpers.bookCycles().map(cycle => `<option value="${Helpers.escapeHtml(cycle.id)}">${Helpers.escapeHtml(Helpers.cycleLabel(cycle))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>سنة الالتحاق بالنظام</label>
            <select id="addStudentEntryYear" onchange="refreshBookCycleHint('add')">
              <option value="السنة الأولى">السنة الأولى — يبدأ من أول كتاب في دورته</option>
              <option value="السنة الثانية">السنة الثانية — سنته الأولى معتمدة سابقاً</option>
            </select>
          </div>
        </div>
        <div class="info-msg" id="addBookCycleHint"></div>
        <div class="info-msg" id="addPriorYearHint"></div>        <div class="form-grid">
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>رتبة الشماسية</label>
            <select id="addStudentDeacon">
              <option value="">-- اختر --</option>
              ${Helpers.getDeaconRanks('').map(rank => `<option value="${Helpers.escapeHtml(rank)}">${Helpers.escapeHtml(rank)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>حالة الدارس</label>
            <select id="addStudentAcademicStatus">
              ${Helpers.getStudentStatuses().map(status => `<option value="${status}" ${status === 'نشط' ? 'selected' : ''}>${status}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>نظام التسجيل</label>
            <select id="addStudentIsNew">
              ${Helpers.getRegistrationSystems().map(system => `<option value="${Helpers.escapeHtml(system)}">${Helpers.escapeHtml(system)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
      
      <div class="form-section">
        <div class="section-header">📞 بيانات الاتصال</div>
        <div class="form-grid">
          <div class="form-group">
            <label>هاتف ولي الأمر</label>
            <input type="tel" id="addStudentPhone2" placeholder="01xxxxxxxxx">
          </div>
        </div>
        <div class="form-group">
          <label>هاتف إضافي</label>
          <input type="tel" id="addStudentPhone3" placeholder="01xxxxxxxxx">
        </div>
        <div class="form-group">
          <label>العنوان بالتفصيل</label>
          <textarea id="addStudentAddress" rows="2" placeholder="المحافظة - المدينة - الشارع - رقم العقار"></textarea>
        </div>
      </div>
      
      <div class="form-section">
        <div class="section-header">👨‍👩‍👧 بيانات الأسرة</div>
        <div class="form-grid">
          <div class="form-group">
            <label>اسم الأب</label>
            <input type="text" id="addStudentFather" placeholder="اسم الأب">
          </div>
          <div class="form-group">
            <label>اسم الأم</label>
            <input type="text" id="addStudentMother" placeholder="اسم الأم">
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>هاتف الأب</label>
            <input type="tel" id="addStudentFatherPhone" placeholder="01xxxxxxxxx">
          </div>
          <div class="form-group">
            <label>هاتف الأم</label>
            <input type="tel" id="addStudentMotherPhone" placeholder="01xxxxxxxxx">
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>عدد الأخوات</label>
            <input type="number" id="addStudentSiblings" min="0" value="0">
          </div>
          <div class="form-group">
            <label>ترتيب الدارس</label>
            <input type="number" id="addStudentOrder" min="1" value="1">
          </div>
        </div>
      </div>
      
      <div class="form-section">
        <div class="section-header">⛪ البيانات الكنسية</div>
        <div class="form-group">
          <label>الكنيسة التابع لها</label>
          <input type="text" id="addStudentChurch" placeholder="اسم الكنيسة">
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>الأب الكاهن المسؤول</label>
            <input type="text" id="addStudentPriest" placeholder="اسم الأب الكاهن">
          </div>
          <div class="form-group">
            <label>المنطقة الكنسية</label>
            <input type="text" id="addStudentChurchArea" placeholder="المنطقة">
          </div>
        </div>
      </div>
      
      <div class="form-section">
        <div class="section-header">📎 المستندات</div>
        <div class="form-grid">
          <div class="form-group">
            <label>📷 الصورة الشخصية (JPG/PNG/WEBP بحد أقصى 5MB)</label>
            <input type="file" id="addStudentPhoto" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onchange="Helpers.validateUploadFile(this)">
          </div>
          <div class="form-group">
            <label>📄 صورة الاستمارة (JPG/PNG/WEBP بحد أقصى 5MB)</label>
            <input type="file" id="addStudentFormPhoto" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onchange="Helpers.validateUploadFile(this)">
          </div>
        </div>
        <div class="form-group">
          <label>📋 شهادة الميلاد (JPG/PNG/WEBP/PDF بحد أقصى 5MB)</label>
          <input type="file" id="addStudentBirthCert" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" onchange="Helpers.validateUploadFile(this, { allowPdf: true })">
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>📘 البطاقة (وجه)</label>
            <input type="file" id="addStudentIdFront" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onchange="Helpers.validateUploadFile(this)">
          </div>
          <div class="form-group">
            <label>📘 البطاقة (ظهر)</label>
            <input type="file" id="addStudentIdBack" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onchange="Helpers.validateUploadFile(this)">
          </div>
        </div>
      </div>
      
      <div class="form-section">
        <div class="section-header">✅ حالة الاستمارة والدفع</div>
        <div class="checkbox-group">
          <input type="checkbox" id="addStudentForm">
          <label>تم استلام الاستمارة الورقية</label>
        </div>
        <div class="checkbox-group">
          <input type="checkbox" id="addStudentPaid">
          <label>تم دفع رسوم الاشتراك</label>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>المبلغ المدفوع</label>
            <input type="number" id="addStudentPaidAmount" min="0" value="0">
          </div>
          <div class="form-group">
            <label>تاريخ الدفع</label>
            <input type="date" id="addStudentPaidDate">
          </div>
        </div>
      </div>
      
      <div class="form-section">
        <div class="section-header">📝 ملاحظات إضافية</div>
        <div class="form-group">
          <textarea id="addStudentNotes" rows="3" placeholder="أي ملاحظات إضافية..."></textarea>
        </div>
      </div>
      </details>
      
      <div class="modal-actions" style="position:sticky;bottom:0;background:white;padding-top:16px;border-top:2px solid var(--gray-light);margin-top:20px;">
        <button class="btn btn-gold" onclick="saveNewStudent()" style="flex:1;">💾 حفظ الدارس</button>
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
      </div>
    `, 'lg');
    /* التنبيه يُحسب عند فتح النموذج لا عند أول تغيير: من يحفظ بلا أن يلمس
       أي قائمة يجب أن يرى الكتاب المتوقع من دورة دفعته قبل أن يُمنع */
    refreshBookCycleHint('add');
  } catch (e) {
    hideLoading();
    showToast('❌ فشل توليد الكود', 'error');
  }
}

async function regenerateStudentCode() {
  try {
    const c = await DB.generateStudentCode();
    document.getElementById('addStudentCode').value = c;
    document.getElementById('newStudentCodeDisplay').textContent = c;
    showToast('🔄 تم تغيير الكود');
  } catch (e) { }
}

/* الكتاب يحدده الترم ودورة الدارس، لا السنة الدراسية: التغيير هنا لا يغيّر الكتاب.
   القيمة المختارة الآن تبقى مختارة، وإن كانت خارج كتب الترم تبقى ظاهرة حتى لا يتغير السجل بصمت. */
function updateStudyBookOptions(mode = 'add') {
  const bookId = mode === 'edit' ? 'editStudentClass' : 'addStudentClass';
  const select = document.getElementById(bookId);
  if (!select) return;
  const selected = select.value;
  const form = Helpers.booksForStudentForm({}, TermPerformance.period());
  const options = form.allowed.slice();
  if (selected && !options.includes(selected)) options.push(selected);
  select.innerHTML = options.map(book => `<option value="${Helpers.escapeHtml(book)}" ${book === selected ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('');
}

function copyToClipboard(text) { navigator.clipboard.writeText(text).then(() => showToast('📋 تم النسخ')); }

async function saveNewStudent() {
  if (!Helpers.canCreateStudents(State.currentUser?.data) && !['dev', 'developer', 'priest', 'service_manager', 'assistant_service_manager'].includes(State.currentUser?.role)) {
    showToast('ليس لديك صلاحية إضافة دارس', 'error');
    return;
  }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('saveNewStudent', 2000).allowed) {
    showToast('⏳ انتظر لحظة قبل إعادة الإرسال', 'warning');
    return;
  }
  const uploadChecks = [
    ['addStudentPhoto', false],
    ['addStudentFormPhoto', false],
    ['addStudentBirthCert', true],
    ['addStudentIdFront', false],
    ['addStudentIdBack', false]
  ];
  for (const [inputId, allowPdf] of uploadChecks) {
    const inputEl = document.getElementById(inputId);
    if (inputEl && !Helpers.validateUploadFile(inputEl, { allowPdf }).valid) return;
  }
  /* الكتاب المختار يجب أن يكون من كتب الترم النشط */
  const addBookCheck = Helpers.checkBookForTerm(
    document.getElementById('addStudentClass').value,
    Helpers.termNumber(TermPerformance.period()),
    { status: document.getElementById('addStudentAcademicStatus')?.value || '' },
    TermPerformance.period()
  );
  if (!addBookCheck.ok) { showToast(`⚠️ ${addBookCheck.message}`, 'error'); return; }
  /* كتاب البداية يحدد دورة الدارس الشخصية، فلا يُقارن بكتاب موضع في الدفعة:
     داخل على الكتاب الثالث في ترم يوليو يبدأ دورته من الثالث، وهذا ليس خطأً. */
  const cycleGuard = {
    manual: true,
    cycle: (document.getElementById('addStudentBookCycle')?.value || '') || Helpers.bookCycleForBatch(document.getElementById('addStudentClassGroup').value),
    expected: document.getElementById('addStudentClass').value
  };
  const code = document.getElementById('addStudentCode').value.trim().toUpperCase();
  const name = document.getElementById('addStudentName').value.trim();
  const email = document.getElementById('addStudentEmail').value.trim().toLowerCase();
  const phone1 = document.getElementById('addStudentPhone1').value.trim();

  if (!name) { showToast('⚠️ أدخل اسم الدارس', 'error'); return; }
  if (!email || !email.includes('@')) { showToast('⚠️ أدخل بريدًا إلكترونيًا صحيحًا', 'error'); return; }
  if (!phone1) { showToast('⚠️ أدخل هاتف الدارس', 'error'); return; }
  if (!code || !CodeGenerator.isValidStudentCode(code)) { showToast('❌ الكود غير صالح', 'error'); return; }

  try {
    const allCodes = await DB.getAllCodes();
    if (allCodes.has(code)) { showToast('❌ الكود مستخدم', 'error'); await regenerateStudentCode(); return; }

    const cur = State.currentUser;
    let addedByName = 'غير محدد', addedByType = '';
    if (cur?.type === 'servant') { addedByName = cur.data.name; addedByType = 'خادم إعداد خدام'; }
    else if (cur?.type === 'admin') { addedByName = cur.data.name || 'الأدمن'; addedByType = 'مسؤول'; }

    showLoading('جارٍ حفظ الدارس...');

    const student = {
      id: code, code, name, email, type: 'جديد',
      gender: document.getElementById('addStudentGender').value,
      birthdate: document.getElementById('addStudentBirth').value,
      nationalId: document.getElementById('addStudentNationalId').value.trim(),
      school: document.getElementById('addStudentSchool').value.trim(),
      schoolYear: document.getElementById('addStudentSchoolYear').value,
      stage: document.getElementById('addStudentSchoolYear').value,
      classGroup: document.getElementById('addStudentClassGroup').value,
      class: document.getElementById('addStudentClass').value,
      bookCycle: document.getElementById('addStudentBookCycle')?.value || '',
      /* دفعة التسجيل تُكتب مرة واحدة وقت الالتحاق ولا تتغير بعد ذلك،
         ودفعة الدراسة تبقى في classGroup/batchYear وتتغير لو أعاد كتابًا. */
      enrolmentBatch: document.getElementById('addStudentClassGroup').value,
      enrolmentSeason: Helpers.seasonOfTerm(TermPerformance.period()),
      /* كتاب البداية: منه تُشتق دورة الدارس الشخصية وموضعه فيها */
      entryBook: document.getElementById('addStudentClass').value,
      entryPosition: Helpers.entryPositionOf({
        entryBook: document.getElementById('addStudentClass').value,
        bookCycle: document.getElementById('addStudentBookCycle')?.value || '',
        batchYear: document.getElementById('addStudentClassGroup').value
      }),
      entryBookSource: 'enrolment',
      entryBookConfirmedAt: new Date().toISOString(),
      /* هل اختار المسجِّل الدورة بيده، أم جاءت من دفعة الدارس؟ يُقرأ لاحقًا
         ليعرف من يراجع السجل أن المخالفة كانت قرارًا لا سهوًا */
      bookCycleManual: Boolean(document.getElementById('addStudentBookCycle')?.value),
      bookCycleExpectedBook: cycleGuard.expected || '',
      entryYear: document.getElementById('addStudentEntryYear')?.value || 'السنة الأولى',
      /* لقطة إعدادات ترم الالتحاق: دورته وتواريخ ترمه وقت دخوله، لا تتغير بتعديل لاحق */
      enrolmentTermId: (typeof AppData !== 'undefined' && AppData.settings?.activeTermId) || (typeof TermPerformance !== 'undefined' ? TermPerformance.currentTermId() : ''),
      priorApprovedBooks: Helpers.priorBooksForEntry({
        entryYear: document.getElementById('addStudentEntryYear')?.value || 'السنة الأولى',
        bookCycle: document.getElementById('addStudentBookCycle')?.value || '',
        batchYear: document.getElementById('addStudentClassGroup').value
      }, { data: { name: addedByName } }),
      enrolmentSnapshot: (() => {
        const termId = (typeof AppData !== 'undefined' && AppData.settings?.activeTermId) || (typeof TermPerformance !== 'undefined' ? TermPerformance.currentTermId() : '');
        const snapshot = (typeof SystemConfig !== 'undefined' && typeof SystemConfig.buildTermSnapshot === 'function')
          ? SystemConfig.buildTermSnapshot(termId, { source: 'enrolment' }) : null;
        const cycle = Helpers.bookCycleOf({
          bookCycle: document.getElementById('addStudentBookCycle')?.value || '',
          batchYear: document.getElementById('addStudentClassGroup').value
        });
        return {
          termId: termId || '',
          capturedAt: snapshot?.capturedAt || new Date().toISOString(),
          settingsVersion: snapshot?.settingsVersion || '',
          termPeriod: snapshot?.termPeriod || null,
          bookCycle: cycle,
          cycleBooks: Helpers.cycleOrder(cycle),
          bookCycles: (snapshot?.bookCycles || Helpers.bookCycles()).map(item => ({ id: item.id, name: item.name, books: (item.books || []).slice() }))
        };
      })(),
      trainingYear: document.getElementById('addStudentStage').value,
      academicYear: document.getElementById('addStudentStage').value,
      batchYear: document.getElementById('addStudentClassGroup').value,
      studyBook: document.getElementById('addStudentClass').value,
      completedBooks: [],
      /* سجل الالتحاق: ترم الالتحاق وحده، لا كل ترمات الكتاب في التقويم */
      academicTerms: (typeof TermSettings !== 'undefined' && typeof TermSettings.scaffoldTermsFor === 'function')
        ? TermSettings.scaffoldTermsFor({
          studyBook: document.getElementById('addStudentClass').value,
          batchYear: document.getElementById('addStudentClassGroup').value
        }, { onlyTermId: (typeof AppData !== 'undefined' && AppData.settings?.activeTermId) || (typeof TermPerformance !== 'undefined' ? TermPerformance.currentTermId() : '') })
        : [],
      enrollmentDate: new Date().toISOString(),
      admission: { requestStatus: 'مسجل', interviewStatus: 'غير محدد', decision: 'قيد المتابعة' },
      photoUrl: '', documents: [], transferHistory: [], academicDecisions: [],
      academicRegistrations: [{
        id: createAcademicRecordId('registration'), type: 'registration', studentId: code,
        trainingYear: document.getElementById('addStudentStage').value,
        studyBook: document.getElementById('addStudentClass').value,
        batchYear: document.getElementById('addStudentClassGroup').value,
        status: 'نشط', createdAt: new Date().toISOString()
      }],
      bookAttempts: [{
        id: createAcademicRecordId('book-attempt'), type: 'book-attempt', studentId: code,
        trainingYear: document.getElementById('addStudentStage').value,
        studyBook: document.getElementById('addStudentClass').value,
        attemptNumber: 1, status: 'جارية', createdAt: new Date().toISOString()
      }],
      academicRecords: [{ id: createAcademicRecordId('history'), type: 'enrollment', label: 'التحاق بإعداد الخدام', createdAt: new Date().toISOString() }],
      status: document.getElementById('addStudentAcademicStatus').value,
      deaconRank: document.getElementById('addStudentDeacon').value,
      previousRanks: document.getElementById('addStudentLadder')?.value || '',
      isNew: document.getElementById('addStudentIsNew').value,
      phone1,
      phone2: document.getElementById('addStudentPhone2').value.trim(),
      phone3: document.getElementById('addStudentPhone3').value.trim(),
      address: document.getElementById('addStudentAddress').value.trim(),
      fatherName: document.getElementById('addStudentFather').value.trim(),
      motherName: document.getElementById('addStudentMother').value.trim(),
      fatherPhone: document.getElementById('addStudentFatherPhone').value.trim(),
      motherPhone: document.getElementById('addStudentMotherPhone').value.trim(),
      siblings: parseInt(document.getElementById('addStudentSiblings').value) || 0,
      order: parseInt(document.getElementById('addStudentOrder').value) || 1,
      church: document.getElementById('addStudentChurch').value.trim(),
      priest: document.getElementById('addStudentPriest').value.trim(),
      churchArea: document.getElementById('addStudentChurchArea').value.trim(),
      formReceived: document.getElementById('addStudentForm').checked,
      formPaid: document.getElementById('addStudentPaid').checked,
      paidAmount: parseFloat(document.getElementById('addStudentPaidAmount').value) || 0,
      paidDate: document.getElementById('addStudentPaidDate').value,
      notes: document.getElementById('addStudentNotes').value.trim(),
      addedByName, addedByType,
      addedAt: new Date().toISOString()
    };

    /* تسجيل الترم الأول مفتاحه (الدارس، الترم): كتابه يُقرأ من تسجيله لا من الدفعة */
    if (typeof EnrollmentModel !== 'undefined' && typeof EnrollmentModel.bootstrapStudent === 'function') {
      const enrolled = EnrollmentModel.bootstrapStudent(student, {
        termId: student.enrolmentTermId,
        book: student.studyBook,
        at: student.enrollmentDate,
        status: 'نشط'
      });
      student.enrollments = enrolled.enrollments;
      student.bookAttempts = enrolled.bookAttempts;
      EnrollmentModel.assertStudent({}, { enrollments: student.enrollments, academicTerms: student.academicTerms });
    }

    const created = await AccountProvisioning.createAccount({
      accountType: 'student', name, email, profileId: code, profile: student
    });
    student.uid = created.uid;
    student.active = true;
    student.accountStatus = 'active';
    AppData.students.push(student);
    DB._cacheSet(DB.KEYS.STUDENTS, AppData.students);
    DB.addLog({
      action: 'إضافة دارس', target: name,
      details: `الكود: ${code} - بواسطة: ${addedByName}`
    }).catch(error => console.warn('تعذر حفظ سجل التدقيق:', error));
    closeModal();
    renderApp();
    showCreatedAccountNotice('تمت إضافة الدارس', email, code);
  } catch (e) {
    const message = Helpers.safeErrorMessage(e, 'حدث خطأ غير متوقع');
    showToast('❌ فشل الحفظ: ' + message, 'error');
  } finally { hideLoading(); }
}

/* سطر يوضح الدورة والكتاب المتوقع والمسموح في الترم، ويحدّث نفسه عند تغيير الدورة */
function refreshBookCycleHint(mode, studentId) {
  const period = TermPerformance.period();
  const termNumber = Helpers.termNumber(period);
  const cycleSelect = document.getElementById(mode === 'add' ? 'addStudentBookCycle' : 'editStudentBookCycle');
  const batchInput = document.getElementById(mode === 'add' ? 'addStudentClassGroup' : 'editStudentClassGroup');
  const cycle = (cycleSelect?.value || '') || Helpers.bookCycleForBatch(batchInput?.value || '');
  const allowed = Helpers.allowedBooksForTerm(termNumber);
  const repeat = Helpers.isRepeatBookCase({ status: document.getElementById(mode === 'add' ? 'addStudentStatus' : 'editStudentStatus')?.value || '' });
  /* الكتاب الحالي محسوب من كتاب البداية والموضع، لا من موضع الكتاب في الدورة */
  const existing = (mode === 'edit' && studentId) ? findStudentOrGraduate(studentId) : null;
  const entryBook = document.getElementById(mode === 'add' ? 'addStudentClass' : 'editStudentEntryBook')?.value || '';
  const entryTermSelect = document.getElementById(mode === 'add' ? 'addStudentEntryTerm' : 'editStudentEntryTerm');
  const entryTerm = entryTermSelect ? (Number(entryTermSelect.value) === 2 ? 2 : 1) : Helpers.entryTermOf(existing || {});
  /* سنة الدخول المحرَّرة تُقدَّم على المخزَّنة، فيتغيّر التوقع مع الكتابة لا بعد الحفظ */
  const probe = {
    ...(existing || {}), entryBook, entryTerm,
    originalBatchYear: batchInput?.value || existing?.originalBatchYear || '',
    bookCycle: cycleSelect?.value || existing?.bookCycle || '',
    batchYear: batchInput?.value || ''
  };
  const expected = Helpers.currentBookState(probe, period).label;
  const text = existing
    ? `الترم ${termNumber} (${period?.termLabel || ''}): يقبل ${allowed.join(' أو ')}. كتاب البداية ${entryBook || '—'} يجعل كتابه الحالي ${expected || '—'} بعد ${Helpers.caseCount(Helpers.passedTermCount(existing))} ناجحة.${repeat ? ' حالة إعادة: موضعه لا يتقدم حتى ينجح.' : ''}`
    : `الترم ${termNumber} (${period?.termLabel || ''}): يقبل ${allowed.join(' أو ')}. كتاب البداية ${entryBook || '—'} يبدأ منه الدارس دورته.${repeat ? ' حالة إعادة: يُسمح بكتاب سابق أيضًا.' : ''}`;
  const hint = document.getElementById(mode === 'add' ? 'addBookCycleHint' : 'editBookCycleHint');
  if (hint) hint.textContent = text;
  const expectedInput = document.getElementById(mode === 'edit' ? 'editStudentExpectedBook' : 'addStudentExpectedBook');
  if (expectedInput) expectedInput.value = expected;
  /* سنة الالتحاق: السنة الثانية تعني سنة أولى معتمدة سابقاً، بلا ترمات ولا أرقام */
  const entrySelect = document.getElementById(mode === 'add' ? 'addStudentEntryYear' : 'editStudentEntryYear');
  const entryYear = entrySelect?.value || 'السنة الأولى';
  const priorHint = document.getElementById(mode === 'add' ? 'addPriorYearHint' : 'editPriorYearHint');
  if (priorHint) {
    const preview = Helpers.priorBooksForEntry({ entryYear, bookCycle: cycle, batchYear: batchInput?.value || '' }, { data: { name: 'من يسجّل الآن' } });
    priorHint.textContent = preview.length
      ? `سنة الالتحاق ${entryYear}: تُسجَّل ${preview.map(row => row.book).join(' و')} كـ«معتمدة سابقاً» بمصدرها ومن سجّلها وتاريخه، ولا تُنشأ لها ترمات ولا أرقام.`
      : `سنة الالتحاق ${entryYear}: يبدأ من أول كتاب في دورته، ولا كتب سابقة.`;
  }
  return { cycle, termNumber, expected, allowed, repeat, entryYear };
}

function findStudentOrGraduate(id) {
  return AppData.students.find(x => String(x.id) === String(id))
    || (AppData.graduates || []).find(x => String(x.id) === String(id));
}

function openEditStudentModal(id) {
  if (!Helpers.canEditStudents(State.currentUser?.data) && !['dev', 'developer', 'admin', 'priest', 'service_manager', 'assistant_service_manager'].includes(State.currentUser?.role)) {
    return showToast('ليس لديك صلاحية تعديل بيانات الدارس', 'error');
  }
  const s = findStudentOrGraduate(id);
  if (!s) return;
  /* الخريج يُعدَّل بنموذج الخريج لا بنموذج الدارس */
  if (typeof Graduates !== 'undefined' && Graduates.isGraduate(s)) { Graduates.openEditForm(s.id); return; }
  const safeId = Helpers.escapeHtml(s.id);
  showModal(`
    <h3>✏️ تعديل بيانات الدارس</h3>
    <div class="info-msg"><strong>الكود:</strong> ${safeId} • <strong>أضيف بواسطة:</strong> ${Helpers.escapeHtml(Helpers.getStudentAdder(s))}</div>
    
    <div class="form-section">
      <div class="section-header">📋 البيانات الشخصية</div>
      <div class="form-group"><label>الاسم الكامل</label><input type="text" id="editStudentName" value="${Helpers.escapeHtml(s.name || '')}"></div>
      <div class="form-group"><label>البريد الإلكتروني</label><input type="email" id="editStudentEmail" autocomplete="email" value="${Helpers.escapeHtml(s.email || '')}"></div>
      <div class="form-grid">
        <div class="form-group"><label>النوع</label><select id="editStudentGender">${Helpers.lookupValues('genders', s.gender).map(gender => `<option value="${Helpers.escapeHtml(gender)}" ${gender === s.gender ? 'selected' : ''}>${Helpers.escapeHtml(gender)}</option>`).join('')}</select></div>
        <div class="form-group"><label>الميلاد</label><input type="date" id="editStudentBirth" max="${new Date().toISOString().slice(0, 10)}" value="${Helpers.escapeHtml(s.birthdate || '')}"></div>
        <div class="form-group"><label>تاريخ الالتحاق</label><input type="date" id="editStudentJoinDate" value="${Helpers.escapeHtml(String(s.joinDate || s.enrollmentDate || s.createdAt || '').slice(0, 10))}"></div>
        <div class="form-group"><label>دورة الكتب</label><select id="editStudentBookCycle" onchange="refreshBookCycleHint('edit','${safeId}')"><option value="">تُستنتج من الدفعة</option>${Helpers.bookCycles().map(cycle => `<option value="${Helpers.escapeHtml(cycle.id)}" ${String(s.bookCycle || '') === String(cycle.id) ? 'selected' : ''}>${Helpers.escapeHtml(Helpers.cycleLabel(cycle))}</option>`).join('')}</select></div>
        <div class="form-group"><label>كتاب البداية</label><select id="editStudentEntryBook" onchange="refreshBookCycleHint('edit','${safeId}')">${(() => {
      const cycleBooks = Helpers.cycleBooksForStudent(s);
      const entry = s.entryBook || '';
      const options = cycleBooks.includes(entry) || !entry ? cycleBooks : [entry, ...cycleBooks];
      return options.map(book => `<option value="${Helpers.escapeHtml(book)}" ${book === entry ? 'selected' : ''}>${Helpers.escapeHtml(book)}</option>`).join('');
    })()}</select><small>منه تُحسب دورة الدارس وموضعه فيها. لا يتغيّر بعد أول ترم.</small></div>
        <div class="form-group"><label>ترم الدخول</label><select id="editStudentEntryTerm" onchange="refreshBookCycleHint('edit','${safeId}')">
          <option value="1" ${Helpers.entryTermOf(s) === 1 ? 'selected' : ''}>الترم الأول</option>
          <option value="2" ${Helpers.entryTermOf(s) === 2 ? 'selected' : ''}>الترم الثاني</option>
        </select><small>الترم الذي دخل فيه الدارس. مع سنة الدخول وكتاب البداية يحسبون موضعه قبل أن تُعتمد له نتيجة.</small></div>
        <div class="form-group"><label>الكتب المجتازة سابقًا</label><input type="text" id="editStudentPassedBooks" placeholder="1,2" value="${Helpers.escapeHtml(Helpers.passedBooksText(s))}"><small>أرقام الكتب التي اجتازها فعلًا قبل النظام. تسبق التقويم في حساب موضعه.</small></div>
        <div class="form-group"><label>الكتاب الحالي (محسوب)</label><input type="text" id="editStudentExpectedBook" readonly value="${Helpers.escapeHtml(Helpers.currentBookState(s, TermPerformance.period()).label || '—')}"></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>الرقم القومي</label><input type="text" id="editStudentNationalId" value="${Helpers.escapeHtml(s.nationalId || '')}" maxlength="14"></div>
        <div class="form-group"><label>المدرسة / الوظيفة</label><input type="text" id="editStudentSchool" value="${Helpers.escapeHtml(s.school || '')}"></div>
      </div>
    </div>
    
    <div class="form-section">
      <div class="section-header">📚 البيانات الدراسية</div>
      <div class="form-grid">
        <div class="form-group"><label>السنة الدراسية</label><select id="editStudentSchoolYear">${Helpers.getSchoolYears().map(year => `<option value="${Helpers.escapeHtml(year)}" ${year === (s.schoolYear || s.stage) ? 'selected' : ''}>${Helpers.escapeHtml(year)}</option>`).join('')}</select></div>
        <div class="form-group"><label>دفعة التسجيل</label>${(() => {
      const enrolled = String(s.enrolmentBatch || s.originalBatchYear || '');
      if (enrolled) return `<input type="text" id="editStudentClassGroup" readonly value="${Helpers.escapeHtml(enrolled)}"><small>سنة الالتحاق — لا تتغير بعد أول ترم.</small>`;
      return `<select id="editStudentClassGroup">${Helpers.getBatchYears().map(year => `<option value="${year}" ${String(year) === String(s.batchYear || s.classGroup) ? 'selected' : ''}>${year}</option>`).join('')}</select>`;
    })()}</div>
        <div class="form-group"><label>دفعة الدراسة</label><select id="editStudentStudyBatch"><option value="">نفس دفعة التسجيل</option>${Helpers.getBatchYears().map(year => `<option value="${year}" ${String(year) === String(s.studyBatchYear || '') ? 'selected' : ''}>${year}</option>`).join('')}</select><small>الدفعة التي يدرس معها هذا الترم. تختلف عن دفعة التسجيل إذا أعاد كتابًا مع الدفعة التالية.</small></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>السنة الدراسية في إعداد الخدام</label><select id="editStudentStage" onchange="updateStudyBookOptions('edit')">${Helpers.getTrainingYears().map(year => `<option value="${Helpers.escapeHtml(year)}" ${year === (s.trainingYear || s.academicYear) ? 'selected' : ''}>${Helpers.escapeHtml(year)}</option>`).join('')}</select></div>
        <div class="form-group"><label>الكتاب الدراسي في إعداد الخدام</label><select id="editStudentClass">${(() => {
      const bookForm = Helpers.booksForStudentForm(s, TermPerformance.period());
      const currentBook = s.studyBook || s.class || '';
      return bookForm.options.map(book => `<option value="${Helpers.escapeHtml(book)}" ${book === currentBook ? 'selected' : ''}>${Helpers.escapeHtml(book)}${book === bookForm.kept ? ' — الكتاب الحالي (خارج كتب الترم)' : ''}</option>`).join('');
    })()}</select></div>
      </div>
      <div class="form-grid">
        <div class="form-group"><label>رتبة الشماسية</label><select id="editStudentDeacon">${Helpers.lookupValues('deaconRanks', s.deaconRank).map(r => `<option value="${Helpers.escapeHtml(r)}" ${r === s.deaconRank ? 'selected' : ''}>${Helpers.escapeHtml(r)}</option>`).join('')}</select></div>
        <div class="form-group"><label>حالة الدارس</label><select id="editStudentStatus">${Helpers.lookupValues('statuses', s.status).map(status => `<option value="${Helpers.escapeHtml(status)}" ${(s.status || 'نشط') === status ? 'selected' : ''}>${Helpers.escapeHtml(status)}</option>`).join('')}</select></div>
        <div class="form-group"><label>سبب انتقال الحالة</label><select id="editStudentStatusReason"><option value="">—</option>${Helpers.getStatusReasons(s.statusReason).map(reason => `<option value="${Helpers.escapeHtml(reason)}" ${reason === s.statusReason ? 'selected' : ''}>${Helpers.escapeHtml(reason)}</option>`).join('')}</select></div>
        <div class="form-group"><label>فترة التخرج (نيروز / ختام)</label><select id="editStudentGraduationName"><option value="">—</option>${Helpers.getGraduationNames(s.graduationName).map(name => `<option value="${Helpers.escapeHtml(name)}" ${name === s.graduationName ? 'selected' : ''}>${Helpers.escapeHtml(name)}</option>`).join('')}</select></div>
      </div>
      <div class="form-group"><label>الكتب المكتملة</label><div class="subjects-grid">${Helpers.getStudyBooks().map(book => {
      const result = typeof Graduates !== 'undefined' && typeof Graduates.bookResult === 'function' ? Graduates.bookResult(s, book) : { passed: false, source: 'none' };
      const prior = Helpers.priorApprovedBooks(s).find(row => String(row.book) === String(book));
      const fromResults = result.source === 'results' && result.passed;
      const manual = (s.manualCompletedBooks || s.completedBooks || []).includes(book);
      const checked = fromResults || Boolean(prior) || manual;
      const source = fromResults ? 'results' : (prior ? 'prior' : 'manual');
      const locked = fromResults || Boolean(prior);
      const title = fromResults
        ? 'من نتيجة معتمدة داخل النظام — لا تُعدَّل بيد'
        : (prior
          ? `معتمدة سابقاً — سجّلها ${prior.recordedBy || 'غير محدد'} في ${String(prior.recordedAt || '').slice(0, 10) || 'تاريخ غير مسجل'}`
          : 'تعليم يدوي: دارس أتمّ الكتاب قبل النظام أو في منتصف الدورة');
      const mark = fromResults ? ' ✓ (من النتائج)' : (prior ? ' ✓ (معتمدة سابقاً)' : (manual ? ' ✓ (يدوي)' : ''));
      return `<label class="subject-checkbox" title="${title}"><input type="checkbox" class="edit-completed-book" data-source="${source}" value="${Helpers.escapeHtml(book)}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''}><span>${Helpers.escapeHtml(book)}${mark}</span></label>`;
    }).join('')}</div>
      ${Helpers.priorBooksLine(s) ? `<div class="info-msg">سنة الالتحاق: ${Helpers.escapeHtml(s.entryYear || 'غير مسجلة')} — ${Helpers.escapeHtml(Helpers.priorBooksLine(s))}. التفاصيل إن وصلت تُضاف إلى نفس السجل دون تغيير حالته.</div>` : ''}
      <div class="info-msg">الكتاب الذي له نتيجة معتمدة داخل النظام يُعلَّم تلقائيًا ولا يُعدَّل بيد. الكتاب الذي أتمّه الدارس قبل النظام أو في منتصف الدورة يعلّمه الخادم بيده. التخرج يكتمل بأربعة كتب من المصادر الثلاثة معًا، ويعتمده الأب الكاهن وحده.</div></div>
      ${s.status === 'راسب' || s.status === 'مستكمل' ? `
      <div class="info-msg">📌 تم حفظ نتيجة المحاولة الحالية. عند إضافة إعادة، سيتم إنشاء محاولة جديدة دون حذف التقييمات والحضور والنوتة السابقة.</div>
      <div class="form-grid">
        <div class="form-group"><label>دفعة إعادة الدراسة</label><select id="editStudentRetryBatch">${Helpers.getBatchYears().map(year => `<option value="${year}" ${String(year) === String(s.retryBatchYear) ? 'selected' : ''}>دفعة ${year}</option>`).join('')}</select></div>
        <div class="form-group"><label>الترم</label><select id="editStudentRetryTerm">${Helpers.getRetryTerms(s.retryTerm).map(term => `<option value="${Helpers.escapeHtml(term)}" ${term === s.retryTerm ? 'selected' : ''}>${Helpers.escapeHtml(term)}</option>`).join('')}</select></div>
      </div>` : ''}
    </div>
    
    <div class="form-section">
      <div class="section-header">📞 بيانات الاتصال</div>
      <div class="form-grid">
        <div class="form-group"><label>هاتف 1</label><input type="tel" id="editStudentPhone1" value="${Helpers.escapeHtml(s.phone1 || '')}"></div>
        <div class="form-group"><label>هاتف 2</label><input type="tel" id="editStudentPhone2" value="${Helpers.escapeHtml(s.phone2 || '')}"></div>
      </div>
      <div class="form-group"><label>العنوان</label><textarea id="editStudentAddress" rows="2">${Helpers.escapeHtml(s.address || '')}</textarea></div>
    </div>
    
    <div class="form-section">
      <div class="section-header">👨‍👩‍👧 بيانات الأسرة</div>
      <div class="form-grid">
        <div class="form-group"><label>اسم الأب</label><input type="text" id="editStudentFather" value="${Helpers.escapeHtml(s.fatherName || '')}"></div>
        <div class="form-group"><label>اسم الأم</label><input type="text" id="editStudentMother" value="${Helpers.escapeHtml(s.motherName || '')}"></div>
      </div>
    </div>
    
    <div class="form-section">
      <div class="section-header">⛪ البيانات الكنسية</div>
      <div class="form-group"><label>الكنيسة</label><input type="text" id="editStudentChurch" value="${Helpers.escapeHtml(s.church || '')}"></div>
      <div class="form-grid">
        <div class="form-group"><label>الأب الكاهن</label><input type="text" id="editStudentPriest" value="${Helpers.escapeHtml(s.priest || '')}"></div>
        <div class="form-group"><label>المنطقة</label><input type="text" id="editStudentChurchArea" value="${Helpers.escapeHtml(s.churchArea || '')}"></div>
      </div>
    </div>
    
    <div class="form-section">
      <div class="section-header">✅ حالة الاستمارة والدفع</div>
      <div class="checkbox-group"><input type="checkbox" id="editStudentForm" ${s.formReceived ? 'checked' : ''}><label>تم استلام الاستمارة</label></div>
      <div class="checkbox-group"><input type="checkbox" id="editStudentPaid" ${s.formPaid ? 'checked' : ''}><label>تم الدفع</label></div>
      <div class="form-grid">
        <div class="form-group"><label>المبلغ المدفوع</label><input type="number" id="editStudentPaidAmount" value="${Number(s.paidAmount) || 0}" min="0"></div>
        <div class="form-group"><label>تاريخ الدفع</label><input type="date" id="editStudentPaidDate" value="${Helpers.escapeHtml(s.paidDate || '')}"></div>
      </div>
    </div>
    
    <div class="form-section">
      <div class="section-header">📝 ملاحظات</div>
      <div class="form-group"><textarea id="editStudentNotes" rows="3">${Helpers.escapeHtml(s.notes || '')}</textarea></div>
    </div>
    
    <div class="modal-actions" style="position:sticky;bottom:0;background:white;padding-top:16px;border-top:2px solid var(--gray-light);">
      <button class="btn btn-gold" onclick="updateStudentData('${safeId}')" style="flex:1;">💾 حفظ التعديلات</button>
      ${s.uid && ['dev', 'developer', 'admin', 'priest'].includes(State.currentUser?.role)
      ? `<button class="btn btn-outline" onclick="resetStudentPasswordToCode('${safeId}')">إعادة كلمة المرور إلى الكود</button>`
      : ''}
      <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `, 'lg');
}

function resetStudentPasswordToCode(id) {
  const student = findStudentOrGraduate(id);
  if (!['dev', 'developer', 'admin', 'priest'].includes(State.currentUser?.role)) {
    return showToast('إعادة كلمة المرور متاحة للمسؤول أو الأب الكاهن فقط', 'error');
  }
  if (!student?.uid) return showToast('هذا الملف غير مرتبط بحساب دخول', 'error');
  showLocalPasswordResetCommand(student.uid);
}

async function updateStudentData(id) {
  if (!Helpers.canEditStudents(State.currentUser?.data) && !['dev', 'developer', 'admin', 'priest', 'service_manager', 'assistant_service_manager'].includes(State.currentUser?.role)) {
    return showToast('ليس لديك صلاحية تعديل بيانات الدارس', 'error');
  }
  if (typeof RateLimiter !== 'undefined' && !RateLimiter.checkAction('updateStudentData', 1500).allowed) {
    return showToast('⏳ انتظر لحظة قبل إعادة الحفظ', 'warning');
  }
  const existingStudent = findStudentOrGraduate(id) || {};
  /* الكتاب المخزَّن يبقى كما هو ما لم يُغيَّر بيد؛ والمغيَّر يُفحص ضد الترم النشط */
  const previousBook = existingStudent.studyBook || existingStudent.class || '';
  const selectedBook = document.getElementById('editStudentClass')?.value || previousBook;
  if (selectedBook && selectedBook !== previousBook) {
    const bookCheck = Helpers.checkBookForTerm(selectedBook, Helpers.termNumber(TermPerformance.period()), existingStudent, TermPerformance.period());
    if (!bookCheck.ok) { showToast(`⚠️ ${bookCheck.message}`, 'error'); return; }
  }
  const completedBooks = Array.from(document.querySelectorAll('.edit-completed-book:checked')).map(input => input.value);
  /* الكتب المجتازة: تُقرأ من الحقل بأرقامها، والخطأ يُقال ولا يُخمَّن */
  const passedParsed = Helpers.parsePassedBooksList(document.getElementById('editStudentPassedBooks')?.value || '');
  if (passedParsed.error) { showToast(`⚠️ ${passedParsed.error}`, 'error'); return; }
  const passedBooks = passedParsed.books.length
    ? passedParsed.books.map(book => {
      const previous = (existingStudent.priorApprovedBooks || []).find(row => String(row?.book || '') === book);
      return {
        book,
        state: previous?.state || (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.state) || 'معتمدة سابقاً',
        source: previous?.source || 'edit',
        recordedBy: previous?.recordedBy || State?.currentUser?.data?.name || '',
        recordedAt: previous?.recordedAt || new Date().toISOString()
      };
    })
    : (Array.isArray(existingStudent.priorApprovedBooks) ? existingStudent.priorApprovedBooks : []);
  /* الحالة لا تُشتق من مربعات الكتب: التخرج يعتمده الأب الكاهن بعد اكتمال الكتب الأربعة */
  const isGraduated = ['خريج', 'متخرج'].includes(String(existingStudent.status || ''));
  const updates = {
    name: document.getElementById('editStudentName').value.trim(),
    email: document.getElementById('editStudentEmail').value.trim().toLowerCase(),
    gender: document.getElementById('editStudentGender').value,
    birthdate: document.getElementById('editStudentBirth').value,
    joinDate: document.getElementById('editStudentJoinDate')?.value || existingStudent.joinDate || existingStudent.enrollmentDate || '',
    bookCycle: document.getElementById('editStudentBookCycle')?.value || existingStudent.bookCycle || '',
    nationalId: document.getElementById('editStudentNationalId').value.trim(),
    school: document.getElementById('editStudentSchool').value.trim(),
    schoolYear: document.getElementById('editStudentSchoolYear').value,
    stage: document.getElementById('editStudentSchoolYear').value,
    classGroup: document.getElementById('editStudentClassGroup').value,
    class: selectedBook || previousBook,
    trainingYear: document.getElementById('editStudentStage').value,
    academicYear: document.getElementById('editStudentStage').value,
    batchYear: document.getElementById('editStudentClassGroup').value,
    studyBatchYear: document.getElementById('editStudentStudyBatch')?.value || '',
    /* دفعة التسجيل تُثبَّت عند أول حفظ، إلا إذا عدّلها المسؤول صراحةً في هذا الحفظ. */
    originalBatchYear: (String(document.getElementById('editStudentClassGroup').value) !== String(existingStudent.batchYear || existingStudent.classGroup || ''))
      ? document.getElementById('editStudentClassGroup').value
      : (existingStudent.originalBatchYear || existingStudent.batchYear || document.getElementById('editStudentClassGroup').value),
    studyBook: selectedBook || previousBook,
    /* كتاب البداية يُحفظ مرة ويُقرأ منه موضع الدارس في دورته؛ تغييره يوقّع عليه من عدّله */
    entryBook: document.getElementById('editStudentEntryBook')?.value || existingStudent.entryBook || previousBook,
    entryPosition: Helpers.entryPositionOf({
      entryBook: document.getElementById('editStudentEntryBook')?.value || existingStudent.entryBook || previousBook,
      bookCycle: document.getElementById('editStudentBookCycle')?.value || existingStudent.bookCycle || '',
      batchYear: existingStudent.enrolmentBatch || existingStudent.originalBatchYear || existingStudent.batchYear
    }),
    entryBookSource: existingStudent.entryBookSource || 'edit',
    entryBookConfirmedAt: existingStudent.entryBookConfirmedAt || new Date().toISOString(),
    enrolmentBatch: existingStudent.enrolmentBatch || existingStudent.originalBatchYear || existingStudent.batchYear || document.getElementById('editStudentClassGroup').value,
    priorApprovedBooks: passedBooks,
    /* ترم الدخول: يُقرأ من الحقل، وهو مرساة الموضع مع سنة الدخول وكتاب البداية */
    enrolmentSeason: Number(document.getElementById('editStudentEntryTerm')?.value) === 2 ? 'second' : 'first',
    entryTerm: Number(document.getElementById('editStudentEntryTerm')?.value) === 2 ? 2 : 1,
    status: isGraduated ? 'خريج' : document.getElementById('editStudentStatus').value,
    completedBooks,
    /* المقفول بنتيجة أو باعتماد سابق لا يصير تعليمًا يدويًا عند الحفظ */
    manualCompletedBooks: completedBooks.filter(book => {
      const result = (typeof Graduates !== 'undefined' && typeof Graduates.bookResult === 'function')
        ? Graduates.bookResult(existingStudent, book) : { passed: false, source: 'none' };
      return !(result.passed && (result.source === 'results' || result.source === 'prior'));
    }),
    isGraduate: isGraduated,
    graduationName: document.getElementById('editStudentGraduationName').value.trim(),
    retryBatchYear: document.getElementById('editStudentRetryBatch')?.value || existingStudent.retryBatchYear || '',
    retryTerm: document.getElementById('editStudentRetryTerm')?.value || existingStudent.retryTerm || '',
    deaconRank: document.getElementById('editStudentDeacon').value,
    previousRanks: document.getElementById('editStudentLadder')?.value || existingStudent.previousRanks || '',
    statusReason: document.getElementById('editStudentStatusReason')?.value || existingStudent.statusReason || '',
    phone1: document.getElementById('editStudentPhone1').value.trim(),
    phone2: document.getElementById('editStudentPhone2').value.trim(),
    address: document.getElementById('editStudentAddress').value.trim(),
    fatherName: document.getElementById('editStudentFather').value.trim(),
    motherName: document.getElementById('editStudentMother').value.trim(),
    church: document.getElementById('editStudentChurch').value.trim(),
    priest: document.getElementById('editStudentPriest').value.trim(),
    churchArea: document.getElementById('editStudentChurchArea').value.trim(),
    formReceived: document.getElementById('editStudentForm').checked,
    formPaid: document.getElementById('editStudentPaid').checked,
    paidAmount: parseFloat(document.getElementById('editStudentPaidAmount').value) || 0,
    paidDate: document.getElementById('editStudentPaidDate').value,
    notes: document.getElementById('editStudentNotes').value.trim()
  };
  if (!updates.name) { showToast('⚠️ أدخل الاسم', 'error'); return; }
  if (!updates.email || !updates.email.includes('@')) { showToast('⚠️ أدخل بريدًا إلكترونيًا صحيحًا', 'error'); return; }
  try {
    showLoading('جارٍ الحفظ...');
    const now = new Date().toISOString();
    const previousTrainingYear = existingStudent.trainingYear || existingStudent.academicYear || existingStudent.stage || '';
    const previousBook = existingStudent.studyBook || existingStudent.class || '';
    const registrationHistory = Array.isArray(existingStudent.academicRegistrations) ? [...existingStudent.academicRegistrations] : [];
    const lastRegistration = registrationHistory[registrationHistory.length - 1];
    if (!lastRegistration || lastRegistration.trainingYear !== updates.trainingYear || lastRegistration.studyBook !== updates.studyBook || String(lastRegistration.batchYear) !== String(updates.batchYear) || String(lastRegistration.studyBatchYear || '') !== String(updates.studyBatchYear || '')) {
      registrationHistory.push({
        id: createAcademicRecordId('registration'), type: 'registration', studentId: id,
        trainingYear: updates.trainingYear, studyBook: updates.studyBook, batchYear: updates.batchYear,
        studyBatchYear: updates.studyBatchYear || updates.batchYear,
        status: updates.status, createdAt: now
      });
    }
    updates.academicRegistrations = registrationHistory;
    const bookAttempts = Array.isArray(existingStudent.bookAttempts) ? [...existingStudent.bookAttempts] : [];
    const lastAttempt = bookAttempts[bookAttempts.length - 1];
    if (!lastAttempt || lastAttempt.trainingYear !== updates.trainingYear || lastAttempt.studyBook !== updates.studyBook || (['راسب', 'مستكمل'].includes(existingStudent.status) && lastAttempt.status !== existingStudent.status)) {
      const sameBookAttempts = bookAttempts.filter(attempt => attempt.trainingYear === updates.trainingYear && attempt.studyBook === updates.studyBook);
      const repeatingBook = Boolean(lastAttempt)
        && (String(lastAttempt.studyBook || '') === String(updates.studyBook || '') || ['راسب', 'مستكمل'].includes(existingStudent.status));
      if (repeatingBook && typeof EnrollmentModel !== 'undefined' && typeof EnrollmentModel.repeatBook === 'function') {
        /* الإعادة تفتح محاولة جديدة والقديمة تبقى «راسب» كاملة بإصدارها */
        const repeated = EnrollmentModel.repeatBook({
          ...existingStudent,
          id,
          bookAttempts,
          enrollments: Array.isArray(existingStudent.enrollments) ? existingStudent.enrollments : []
        }, {
          termId: existingStudent.enrolmentTermId || (typeof AppData !== 'undefined' && AppData.settings?.activeTermId) || '',
          book: updates.studyBook,
          reason: `إعادة الكتاب (${existingStudent.status || 'مستكمل'})`,
          decidedBy: State.currentUser?.data?.name || '',
          at: now,
          trainingYear: updates.trainingYear
        });
        if (repeated.ok) {
          updates.bookAttempts = repeated.attempts;
          updates.enrollments = repeated.enrollments;
        }
      }
      if (!Array.isArray(updates.bookAttempts)) {
        bookAttempts.push({
          id: createAcademicRecordId('book-attempt'), type: 'book-attempt', studentId: id,
          trainingYear: updates.trainingYear, studyBook: updates.studyBook,
          attemptNumber: sameBookAttempts.length + 1, status: updates.status, version: 1, createdAt: now
        });
        updates.bookAttempts = bookAttempts;
      }
    } else {
      updates.bookAttempts = bookAttempts;
    }
    const history = Array.isArray(existingStudent.academicRecords) ? [...existingStudent.academicRecords] : [];
    if (previousTrainingYear !== updates.trainingYear || previousBook !== updates.studyBook || existingStudent.status !== updates.status || (existingStudent.status !== 'خريج' && updates.status === 'خريج')) {
      history.push({
        id: createAcademicRecordId('history'), type: updates.status === 'خريج' ? 'graduation' : 'academic-update',
        studentId: id, fromTrainingYear: previousTrainingYear, fromBook: previousBook,
        trainingYear: updates.trainingYear, studyBook: updates.studyBook, status: updates.status, createdAt: now
      });
    }
    updates.academicRecords = history;
    if (existingStudent.status !== updates.status) {
      const reason = document.getElementById('editStudentStatusReason')?.value.trim();
      if (!reason) throw new Error('اكتب سبب انتقال الحالة قبل الحفظ');
      updates.statusHistory = [{
        id: createAcademicRecordId('status'), fromStatus: existingStudent.status || '', toStatus: updates.status,
        reason, at: now, decidedBy: State.currentUser?.data?.name || '', decidedById: State.currentUser?.data?.id || '',
        approvalStatus: 'تحت الاعتماد', approver: '', notes: ''
      }];
    }
    if (updates.status === 'راسب' || updates.status === 'مستكمل') {
      const attempts = existingStudent.academicAttempts || [];
      const attemptKey = `${existingStudent.academicYear || existingStudent.stage || ''}-${existingStudent.studyBook || existingStudent.class || ''}-${attempts.length + 1}`;
      if (!attempts.some(attempt => attempt.key === attemptKey)) {
        attempts.push({
          key: attemptKey,
          studentId: id,
          academicYear: existingStudent.academicYear || existingStudent.stage || '',
          term: existingStudent.currentTerm || AppData.settings.currentTerm || '',
          book: existingStudent.studyBook || existingStudent.class || '',
          originalBatchYear: existingStudent.batchYear || existingStudent.classGroup || '',
          retryBatchYear: updates.retryBatchYear || '',
          status: updates.status,
          updatedAt: new Date().toISOString()
        });
        updates.academicAttempts = attempts;
      }
    }
    /* تغيير الكتاب يدويًا يحدّث تسجيل الترم النشط، فالكتاب يُقرأ من التسجيل */
    if (typeof EnrollmentModel !== 'undefined' && typeof EnrollmentModel.syncEnrollmentBook === 'function') {
      if (selectedBook && selectedBook !== previousBook) {
        const activeTermId = existingStudent.enrolmentTermId || (typeof AppData !== 'undefined' && AppData.settings?.activeTermId) || '';
        if (activeTermId) {
          const synced = EnrollmentModel.syncEnrollmentBook({
            ...existingStudent,
            id,
            enrollments: Array.isArray(updates.enrollments) ? updates.enrollments : existingStudent.enrollments
          }, activeTermId, selectedBook, { at: now });
          if (synced.ok) updates.enrollments = synced.enrollments;
        }
      }
    }
    await DB.updateStudent(id, updates);
    const idx = AppData.students.findIndex(s => s.id === id);
    if (idx !== -1) Object.assign(AppData.students[idx], updates);
    const gIdx = (AppData.graduates || []).findIndex(s => s.id === id);
    if (gIdx !== -1) Object.assign(AppData.graduates[gIdx], updates);
    if (updates.status === 'خريج' && idx !== -1) {
      const updatedCopy = { ...AppData.students[idx] };
      if (gIdx === -1) AppData.graduates.push(updatedCopy);
    }
    closeModal();
    showToast('✅ تم التحديث');
    renderApp();
  } catch (e) {
    /* الشبكة أو الحجب شيء، ورفض الصلاحية شيء آخر: الرسالة تقول أي الاثنين. */
    const role = String(State.currentUser?.role || State.currentUser?.data?.role || 'غير محدد');
    showToast('❌ ' + Helpers.firestoreWriteError(e, { collection: 'students', role, fallback: Helpers.safeErrorMessage(e, 'فشل الحفظ') }), 'error');
  }
  finally { hideLoading(); }
}

/* الانقطاع: يُسجَّل من ملف الدارس نفسه، ولا يضيف قسمًا جديدًا للقائمة.
   الأيام من تاريخ البداية لا تُحسب غيابًا، والعدّاد يكمل من عنده بعد الرجوع
   لأن الحساب مشتقّ من سجلات الحضور لا من عدّاد محفوظ. */
function openInterruptModal(id) {
  const student = (AppData.students || []).find(item => String(item.id) === String(id));
  if (!student) return showToast('الدارس غير موجود', 'error');
  if (typeof StudentLeave !== 'undefined' && StudentLeave.openPeriod(student)) {
    return showToast('الدارس منقطع بالفعل — سجّل رجوعه أولًا', 'error');
  }
  const today = new Date().toISOString().slice(0, 10);
  showModal(`
    <h3>⏸️ تسجيل انقطاع — ${Helpers.escapeHtml(student.name || '')}</h3>
    <div class="gold-line"></div>
    <div class="info-msg">الأيام من تاريخ البداية لا تُحسب غيابًا ولا تدخل نسبة الحضور. عند الرجوع يسجّل تاريخه، والعدّاد يكمل من عنده.</div>
    <div class="form-grid">
      <div class="form-group"><label>تاريخ بداية الانقطاع *</label><input type="date" id="leaveStart" value="${today}"></div>
      <div class="form-group"><label>تاريخ الرجوع المتوقع (اختياري)</label><input type="date" id="leaveReturn"></div>
    </div>
    <div class="form-group"><label>السبب *</label><input type="text" id="leaveReason" placeholder="سفر، مرض، ظرف عائلي..."></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-gold" onclick="saveInterrupt('${Helpers.escapeHtml(String(id))}')">حفظ الانقطاع</button>
      <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

async function saveInterrupt(id) {
  const student = (AppData.students || []).find(item => String(item.id) === String(id));
  if (!student) return showToast('الدارس غير موجود', 'error');
  try {
    const leaves = StudentLeave.withNewPeriod(student, {
      startDate: document.getElementById('leaveStart')?.value,
      returnExpected: document.getElementById('leaveReturn')?.value,
      reason: document.getElementById('leaveReason')?.value,
      recordedBy: State.currentUser?.data?.name || State.currentUser?.name || ''
    });
    showLoading('جارٍ تسجيل الانقطاع...');
    await DB.updateStudent(id, {
      leaves,
      status: 'منقطع',
      statusReason: 'انقطاع',
      leaveSince: leaves[leaves.length - 1].startDate
    });
    hideLoading();
    closeModal();
    showToast('✅ سُجّل الانقطاع: أيامه لا تُحسب غيابًا');
    renderApp();
  } catch (error) {
    hideLoading();
    showToast('❌ ' + (error && error.message ? error.message : 'تعذر تسجيل الانقطاع'), 'error');
  }
}

function openReturnModal(id) {
  const student = (AppData.students || []).find(item => String(item.id) === String(id));
  if (!student) return showToast('الدارس غير موجود', 'error');
  const open = (typeof StudentLeave !== 'undefined') ? StudentLeave.openPeriod(student) : null;
  if (!open) return showToast('لا يوجد انقطاع مفتوح لهذا الدارس', 'error');
  const today = new Date().toISOString().slice(0, 10);
  showModal(`
    <h3>▶️ تسجيل رجوع — ${Helpers.escapeHtml(student.name || '')}</h3>
    <div class="gold-line"></div>
    <div class="info-msg">منقطع من ${Helpers.escapeHtml(open.startDate)}${open.reason ? ` — ${Helpers.escapeHtml(open.reason)}` : ''}. تاريخ الرجوع يُغلق الفترة، والحضور يُحسب من بعده.</div>
    <div class="form-group"><label>تاريخ الرجوع *</label><input type="date" id="returnDate" value="${today}" min="${Helpers.escapeHtml(open.startDate)}"></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-gold" onclick="saveReturn('${Helpers.escapeHtml(String(id))}')">تسجيل الرجوع</button>
      <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

async function saveReturn(id) {
  const student = (AppData.students || []).find(item => String(item.id) === String(id));
  if (!student) return showToast('الدارس غير موجود', 'error');
  try {
    const leaves = StudentLeave.withReturn(student, document.getElementById('returnDate')?.value);
    showLoading('جارٍ تسجيل الرجوع...');
    await DB.updateStudent(id, {
      leaves,
      status: 'عائد للدراسة',
      statusReason: 'عودة للدراسة',
      returnedAt: document.getElementById('returnDate')?.value || new Date().toISOString().slice(0, 10)
    });
    hideLoading();
    closeModal();
    showToast('✅ سُجّل الرجوع: الحضور يُحسب من تاريخه');
    renderApp();
  } catch (error) {
    hideLoading();
    showToast('❌ ' + (error && error.message ? error.message : 'تعذر تسجيل الرجوع'), 'error');
  }
}

async function deleteStudentConfirm(id) {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return showToast('أرشفة الدارسين واسترجاعهم متاحة للأب الكاهن فقط', 'error');
  }
  const student = AppData.students.find(item => item.id === id) || (AppData.graduates || []).find(item => item.id === id);
  if (!student) return;
  if (!confirm('أرشفة ملف الدارس؟ لا يتم الحذف النهائي من واجهة النظام؛ سيبقى السجل في قاعدة البيانات ويُعطّل الدخول، ويمكن استرجاعه لاحقاً بواسطة الأب الكاهن فقط.')) return;
  try {
    showLoading('جارٍ الأرشفة...');
    await DB.deleteStudent(id);
    AppData.students = AppData.students.filter(s => s.id !== id);
    AppData.graduates = (AppData.graduates || []).filter(s => s.id !== id);
    await DB.addLog({ action: 'أرشفة دارس', target: student.name || id, details: 'تمت الأرشفة بواسطة الأب الكاهن' });
    hideLoading();
    showToast('🗂️ تمت أرشفة الدارس في قاعدة البيانات ويمكن استرجاعه لاحقاً بواسطة الأب الكاهن');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ فشلت الأرشفة: ' + Helpers.safeErrorMessage(e, 'خطأ غير معروف'), 'error');
  }
}

async function getArchivedStudents() {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return [];
  }
  try {
    const [stuSnap, gradSnap] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.STUDENTS)),
      getDocs(collection(db, COLLECTIONS.GRADUATES))
    ]);
    const byId = new Map();
    [...stuSnap.docs, ...gradSnap.docs].forEach(d => {
      const data = { id: d.id, ...d.data() };
      if (data.archived === true) byId.set(d.id, data);
    });
    return [...byId.values()];
  } catch (e) { return []; }
}

async function openArchivedStudentsModal() {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return showToast('عرض واسترجاع الدارسين المؤرشفين متاح للأب الكاهن فقط', 'error');
  }
  showLoading('جارٍ تحميل المؤرشفات...');
  const archived = await getArchivedStudents();
  hideLoading();
  showModal(`
    <h3>🗂️ الدارسون المؤرشفون (${archived.length})</h3>
    <div class="info-msg">الدارسون المؤرشفون لا يمكنهم تسجيل الدخول. يمكن للأب الكاهن فقط الضغط على "استرجاع" لإعادة تفعيل الحساب.</div>
    ${archived.length === 0 ? '<div class="empty-state">لا يوجد دارسون مؤرشفون</div>' : `
      <div class="table-wrap">
        <table>
          <thead><tr><th>الكود</th><th>الاسم</th><th>تاريخ الأرشفة</th><th>إجراءات</th></tr></thead>
          <tbody>
            ${archived.map(s => `
              <tr>
                <td><code class="code-badge">${Helpers.escapeHtml(s.id)}</code></td>
                <td>${Helpers.escapeHtml(s.name || '—')}</td>
                <td>${s.archivedAt ? new Date(s.archivedAt.seconds ? s.archivedAt.seconds * 1000 : s.archivedAt).toLocaleString('ar-EG') : '—'}</td>
                <td>${UI.iconAction({ name: 'restore', label: 'استرجاع', tone: 'ok', onClick: `restoreStudentConfirm('${Helpers.escapeHtml(s.id)}')` })}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">إغلاق</button>
    </div>
  `, 'lg');
}

async function restoreStudentConfirm(id) {
  if (!Helpers.canArchiveOrRestore(State.currentUser?.data) && !['dev', 'developer'].includes(State.currentUser?.role)) {
    return showToast('استرجاع الدارسين متاح للأب الكاهن فقط', 'error');
  }
  if (!confirm('استرجاع الدارس من الأرشيف؟ سيتم إعادة تفعيل الحساب والسماح له بتسجيل الدخول.')) return;
  try {
    showLoading('جارٍ الاسترجاع...');
    await DB.restoreStudent(id);
    await DB.addLog({ action: 'استرجاع دارس من الأرشيف', target: id, details: 'تمت العملية بواسطة الأب الكاهن' });
    hideLoading();
    closeModal();
    showToast('✅ تم استرجاع الدارس وإعادة تفعيل حسابه');
    renderApp();
  } catch (e) {
    hideLoading();
    showToast('❌ فشل الاسترجاع: ' + Helpers.safeErrorMessage(e, 'خطأ غير معروف'), 'error');
  }
}

function openStudentFile(id, requestedTab) {
  /* تُحفظ هوية الملف المفتوح، فبعض عناصره (اختيار الترم) تحتاج إعادة رسم النافذة نفسها */
  State.activeTab.studentFileId = id;
  if (State.currentUser?.type === 'student' && String(id) !== String(State.currentUser?.data?.id)) {
    showToast('غير مصرح بعرض ملف دارس آخر', 'error');
    return;
  }
  const student = findStudentOrGraduate(id);
  if (!student) {
    showToast('لم يتم العثور على ملف الطالب', 'error');
    return;
  }
  /* الخريج يُعرض بملفه الخاص لا بملف الدارس */
  if (typeof Graduates !== 'undefined' && Graduates.isGraduate(student) && Graduates.openProfile(student.id)) return;
  const matchesStudent = record => {
    const value = `${record.studentId || ''}|${record.studentCode || ''}|${record.studentName || ''}|${record.name || ''}`;
    return String(record.studentId || '') === String(student.id) ||
      String(record.studentCode || '') === String(student.id) ||
      String(record.studentName || record.name || '') === String(student.name || '');
  };
  const formatFileDate = value => {
    if (!value) return '—';
    if (typeof value === 'object' && value.seconds != null) value = new Date(value.seconds * 1000);
    const date = value instanceof Date ? value : new Date(value);
    return isNaN(date.getTime()) ? String(value) : date.toLocaleString('ar-EG');
  };
  const recordCard = (row, type) => {
    if (!row || typeof row !== 'object') return String(row || '—');
    const status = row.status || row.result || row.score;
    const label = row.subject ? Helpers.getSubjectLabel(row.subject) : '';
    return `${type}${row.id || row.registrationId || row.attemptId ? ` • رقم السجل: ${row.id || row.registrationId || row.attemptId}` : ''}
      ${label ? ` • المادة: ${label}` : ''}
      ${row.week ? ` • الأسبوع: ${row.week}` : ''}
      ${row.studyBook || row.book ? ` • الكتاب: ${row.studyBook || row.book}` : ''}
      ${row.batchYear || row.classGroup ? ` • دفعة التسجيل: ${row.batchYear || row.classGroup}` : ''}
      ${row.studyBatchYear ? ` • دفعة الدراسة: ${row.studyBatchYear}` : ''}
      ${row.term ? ` • الترم: ${row.term}` : ''}
      ${status !== undefined ? ` • النتيجة/الحالة: ${status}` : ''}
      ${row.score !== undefined ? ` • الدرجة: ${row.score}` : ''}
      ${row.text ? ` • ${row.text}` : ''}
      ${row.category ? ` • التصنيف: ${Helpers.getCategoryLabel(row.category)}` : ''}
      ${row.createdAt ? ` • التاريخ: ${formatFileDate(row.createdAt)}` : ''}
      ${row.date ? ` • التاريخ: ${formatFileDate(row.date)}` : ''}`;
  };
  const section = (title, rows, type = '') => `
    <div class="card" style="margin-bottom:12px">
      <div class="card-title">${title}</div><div class="gold-line"></div>
      ${rows && rows.length ? rows.map(row => `<div style="padding:7px 0;border-bottom:1px solid #eee">${Helpers.escapeHtml(recordCard(row, type)).replace(/\n/g, '<br>')}</div>`).join('') : '<div class="empty-state" style="padding:12px">لا توجد بيانات مسجلة</div>'}
    </div>`;
  const attempts = Array.isArray(student.academicAttempts) ? student.academicAttempts : [];
  const records = Array.isArray(student.academicRecords) ? student.academicRecords : [];
  const attendance = AppData.attendance.filter(matchesStudent);
  const evaluations = AppData.evaluations.filter(matchesStudent);
  const courseworkRecords = evaluations.filter(record =>
    record.subject === 'coursework' || record.courseworkType || record.isBonus || record.isDeduction
  );
  const courseworkSummary = CourseworkEngine.total(AppData.evaluations, student.id);
  const exams = AppData.exams.filter(matchesStudent);
  /* وسم الترم لكل سجل امتحان. السجل القديم بلا وسم لا يُنسب إلى ترم،
     فلا يُعرض كأنه نتيجة معتمدة في ترم ولا يدخل في حساب أي ترم. */
  const examTermTag = (row) => {
    const termId = String(row.termId || '');
    if (!termId) return '';
    try {
      const info = AttendanceEngine.termInfo(termId);
      return [info.studyBook, info.term, info.academicYear].filter(Boolean).join(' — ') || termId;
    } catch (error) { return termId; }
  };
  const taggedExams = exams.filter(row => examTermTag(row));
  const untaggedExams = exams.filter(row => !examTermTag(row));
  const examRowHtml = (row, untagged) => `<tr><td>${Helpers.escapeHtml(row.studyBook || row.book || Helpers.getSubjectLabel(row.subject, row.subjectLabel || '') || '—')}</td><td>${Helpers.fraction(row.score, row.maxScore ?? 100)}</td><td>${Helpers.escapeHtml(untagged ? 'بلا وسم ترم' : (row.status || row.result || 'مسجل'))}</td><td>${Helpers.escapeHtml(untagged ? '—' : examTermTag(row))}</td><td>${Helpers.escapeHtml(formatFileDate(row.date || row.examDate || row.updatedAt))}</td></tr>`;
  const untaggedCaption = untaggedExams.length
    ? `<tr><td colspan="5"><small>سجلات بلا ترم — ${Helpers.escapeHtml(typeof ArCount !== 'undefined' ? ArCount.label(untaggedExams.length, 'record') : String(untaggedExams.length))} · لا تُنسب إلى ترم حتى يُراجع وسمها</small></td></tr>`
    : '';
  const notes = AppData.visitationNotes.filter(matchesStudent);
  /* تابات الملف الستة: أي مفتاح خارجها يرجع للبيانات، فلا يُفتح تاب فارغ */
  const FILE_TABS = ['profile', 'performance', 'attendance', 'spiritual', 'coursework', 'academic'];
  const wantedTab = requestedTab || State.activeTab.studentFileTab || 'profile';
  const activeTab = FILE_TABS.includes(wantedTab) ? wantedTab : 'profile';
  State.activeTab.studentFileTab = activeTab;
  const tabButton = (key, icon, label) => `<button class="btn btn-sm ${activeTab === key ? 'btn-primary' : 'btn-outline'}" onclick="openStudentFile('${Helpers.escapeHtml(student.id)}','${Helpers.escapeHtml(key)}')">${icon} ${Helpers.escapeHtml(label)}</button>`;

  const attendanceSummary = AttendanceEngine.calculate(AppData.attendance, student.id);
  const registrationHistory = Array.isArray(student.academicRegistrations) ? student.academicRegistrations : [];
  const bookAttempts = [...(Array.isArray(student.bookAttempts) ? student.bookAttempts : []), ...(Array.isArray(student.academicAttempts) ? student.academicAttempts : [])];
  const academicHistory = Array.isArray(student.academicRecords) ? student.academicRecords : [];
  const currentTermId = typeof TermPerformance?.currentTermId === 'function' ? TermPerformance.currentTermId() : '';
  const termPolicies = typeof SystemConfig?.termPolicies === 'function' ? SystemConfig.termPolicies(currentTermId) : null;
  const period = termPolicies?.termPeriod || (typeof TermPerformance?.period === 'function' ? TermPerformance.period(currentTermId) : null);
  const termDailyNotes = AppData.visitationNotes.filter(note => note.type === 'spiritualDaily' && note.noteDate
    && (!note.termId || note.termId === currentTermId));
  const dailyNotes = notes.filter(note => note.type === 'spiritualDaily' && note.noteDate);
  const noteMonths = [...new Set(dailyNotes.map(note => String(note.noteDate).slice(0, 7)))].sort();
  const termMonths = typeof TermPerformance?.spiritualMonths === 'function'
    ? TermPerformance.spiritualMonths(period, termDailyNotes, dailyNotes)
    : noteMonths;
  const termMonthCount = Math.max(1, termMonths.length);
  const spiritualLabels = { gospel: 'الإنجيل', morningPrayer: 'صلاة باكر', eveningPrayer: 'الصلاة المسائية', nightPrayer: 'صلاة النوم', confession: 'الاعتراف', communion: 'التناول' };
  const spiritualPolicy = termPolicies?.spiritualPolicy || SystemConfig.spiritualPolicy();
  /* النسب هنا من محرك النوتة نفسه (TermPerformance)، فلا قسمة يدوية ثانية:
     البنود اليومية على أيام الشهر من الإعدادات، والدوريّة على حدّها الشهري. */
  const fulfillmentPercent = Number(SystemConfig.successPolicy().spiritualRequired) || 65;
  const dailyScale = typeof TermPerformance?.dailyScale === 'function' ? TermPerformance.dailyScale(spiritualPolicy) : null;
  const gateLineText = dailyScale
    ? (dailyScale.hasOverride
      ? `حد البنود اليومية ${dailyScale.minDays} يومًا من ${dailyScale.fullDays} (تجاوز يدوي، والمحسوب ${dailyScale.derivedMinDays})، والاعتراف والتناول بحدّهما الشهري`
      : `الحد ${fulfillmentPercent}% لكل بند (البنود اليومية = ${dailyScale.minDays} يومًا من ${dailyScale.fullDays})`)
    : `الحد ${fulfillmentPercent}% لكل بند على حدة`;
  const spiritualBreakdown = typeof TermPerformance?.spiritualBreakdown === 'function'
    ? TermPerformance.spiritualBreakdown(notes, spiritualPolicy, { period, termNotes: termDailyNotes, required: fulfillmentPercent })
    : null;
  const spiritualStats = spiritualBreakdown
    ? spiritualBreakdown.items.map(item => ({
      key: item.key,
      total: item.done,
      monthCounts: (item.monthly || []).map(row => row.done),
      percent: item.percent
    }))
    : Object.keys(spiritualLabels).map(key => ({ key, total: 0, monthCounts: [], percent: 0 }));

  const buildTabContent = key => {
  if (key === 'attendance') {
    return renderStudentAttendance(student, { inFile: true });
  } else if (key === 'performance') {
    return renderStudentTermPerformance(student, { thirdPerson: true });
  } else if (key === 'spiritual') {
    const coreEligible = ['gospel', 'morningPrayer', 'eveningPrayer'].every(key => {
      const item = spiritualBreakdown?.items.find(stat => stat.key === key);
      return item ? Boolean(item.passed) : Number(spiritualStats.find(stat => stat.key === key)?.percent) >= fulfillmentPercent;
    });
    return `<div class="card">
      <div class="footnote">${gateLineText} ${typeof helpLink === 'function' ? helpLink('student-note') : ''}</div>
      <div class="stats-grid">${spiritualStats.map(stat => { const recorded = Number(stat.total || 0) > 0 || (stat.monthCounts || []).length > 0; return `<div class="stat-card"><div class="num">${recorded ? `${stat.percent}%` : '—'}</div><div class="lbl">${recorded ? spiritualLabels[stat.key] : `${spiritualLabels[stat.key]} — لم تُسجَّل بعد`}</div></div>`; }).join('')}</div>
      ${termDailyNotes.length ? `<span class="badge ${coreEligible && noteMonths.length >= 3 ? 'badge-success' : 'badge-danger'}">${coreEligible && noteMonths.length >= 3 ? 'النوتة مستوفاة' : 'النوتة غير مستوفاة حاليًا'}</span>` : '<span class="badge">لم تُسجَّل بعد</span>'}
      <div class="table-wrap mt-2"><table><thead><tr><th>البند</th><th>الإجمالي</th><th>الأشهر المسجلة</th><th>النسبة</th></tr></thead><tbody>${spiritualStats.map(stat => { const recorded = Number(stat.total || 0) > 0 || (stat.monthCounts || []).length > 0; return `<tr><td>${spiritualLabels[stat.key]}</td><td>${recorded ? stat.total : '—'}</td><td>${stat.monthCounts.join(' / ') || '—'}</td><td>${recorded ? `${stat.percent}%` : '—'}</td></tr>`; }).join('')}</tbody></table></div>
      ${(() => {
        if ((typeof ResultEngine === 'undefined' || typeof ResultEngine.resultView !== 'function') || typeof renderSpiritualMonthlyTable !== 'function') return '';
        try {
          const resolved = ResultEngine.resultView(student, TermPerformance.currentTermId(), { withLive: true });
          const monthly = resolved.view.sections?.spiritual?.monthly || null;
          const monthlyTable = monthly ? renderSpiritualMonthlyTable(monthly) : '';
          return monthlyTable ? `<div class="section-header mt-2">نسبة كل شهر (محفوظة)</div>${monthlyTable}` : '';
        } catch (error) { return ''; }
      })()}</div>`;
  } else if (key === 'coursework') {
    return `<div class="card">
      ${courseworkRecords.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><span class="badge badge-info">الأساس: ${courseworkSummary.core} / ${courseworkSummary.core + courseworkSummary.bonus}</span><span class="badge badge-warning">البونص: ${courseworkSummary.bonus} / ${courseworkCaps().bonus}</span><span class="badge badge-danger">الخصم: ${courseworkSummary.deductions}</span><span class="badge badge-success">الإجمالي: ${courseworkSummary.total} / ${courseworkCaps().total}</span></div>` : '<div class="footnote">لم تُسجَّل أعمال سنة لهذا الترم بعد.</div>'}

      <div class="table-wrap mt-2"><table><thead><tr><th>البند</th><th>الأسبوع/الترم</th><th>الدرجة</th><th>من</th><th>السبب / الملاحظات</th></tr></thead><tbody>${courseworkRecords.length ? courseworkRecords.slice().sort((a, b) => (b.week || 0) - (a.week || 0)).map(record => {
      const core = CourseworkEngine.types().find(item => item.key === record.courseworkType);
      const bonus = CourseworkEngine.bonusItems().find(item => item.key === record.courseworkType);
      const label = record.isDeduction ? 'خصم من البونص' : (bonus?.label || core?.label || record.componentLabel || record.courseworkType || 'تقييم أعمال السنة');
      return `<tr><td>${Helpers.escapeHtml(label)}</td><td>${record.lesson ? `الدرس ${Helpers.escapeHtml(record.lesson)}` : Helpers.escapeHtml(record.week || record.term || '—')}</td><td>${Helpers.escapeHtml(record.score ?? '—')}</td><td>${Helpers.escapeHtml(record.maxScore ?? 20)}</td><td>${Helpers.escapeHtml(record.note || '—')}</td></tr>`;
    }).join('') : '<tr><td colspan="5"><div class="empty-state">لا توجد درجات أعمال سنة مسجلة</div></td></tr>'}</tbody></table></div></div>`;
  } else if (key === 'academic') {
    const leavePeriods = (typeof StudentLeave !== 'undefined') ? StudentLeave.periods(student) : [];
    const onLeaveNow = leavePeriods.some(row => !row.endDate);
    const leaveBlock = `<div class="section-header mt-2">⏸️ الانقطاع</div>
      <div class="footnote">فترة الانقطاع لا تُحسب غيابًا ولا تدخل في نسبة الحضور. عند الرجوع يُسجَّل تاريخه، والعدّاد يكمل من عنده لا من الصفر.</div>
      ${leavePeriods.length ? `<div class="table-wrap mt-2"><table><thead><tr><th>من</th><th>إلى</th><th>السبب</th><th>الرجوع المتوقع</th></tr></thead><tbody>${leavePeriods.map(row => `<tr><td>${Helpers.escapeHtml(row.startDate)}</td><td>${row.endDate ? Helpers.escapeHtml(row.endDate) : '<span class="badge badge-warning">مستمر</span>'}</td><td>${Helpers.escapeHtml(row.reason || '—')}</td><td>${row.returnExpected ? Helpers.escapeHtml(row.returnExpected) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="footnote">لا توجد فترات انقطاع مسجلة.</div>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        ${onLeaveNow
          ? `<button type="button" class="btn btn-gold btn-sm" onclick="openReturnModal('${Helpers.escapeHtml(String(student.id))}')">▶️ تسجيل الرجوع</button>`
          : `<button type="button" class="btn btn-outline btn-sm" onclick="openInterruptModal('${Helpers.escapeHtml(String(student.id))}')">⏸️ تسجيل انقطاع</button>`}
      </div>`;
    const historyRows = [...academicHistory, ...registrationHistory, ...bookAttempts].sort((a, b) => String(b.createdAt || b.updatedAt || '').localeCompare(String(a.createdAt || a.updatedAt || '')));
    return `<div class="card">
      <div class="stats-grid"><div class="stat-card"><div class="num">${attendanceSummary.held ? attendanceSummary.held : '—'}</div><div class="lbl">محاضرات منعقدة</div></div><div class="stat-card"><div class="num">${attendanceSummary.present}</div><div class="lbl">حضور</div></div><div class="stat-card"><div class="num">${attendanceSummary.absent}</div><div class="lbl">غياب</div></div><div class="stat-card"><div class="num">${attendanceSummary.held ? `${attendanceSummary.percentage}%` : '—'}</div><div class="lbl">${attendanceSummary.held ? 'نسبة الحضور' : 'لم تُسجَّل بعد'}</div></div></div>
      <details class="help-inline"><summary>تفصيل الحضور</summary><div class="footnote">التأخير: ${attendanceSummary.late} • الغياب الجزئي: ${attendanceSummary.partial} • المتقطع: ${attendanceSummary.interruptedAbsences} • المتتالي: ${attendanceSummary.consecutive} • المتبقي: ${attendanceSummary.remainingInterrupted}</div></details>
      <span class="badge ${attendanceSummary.eligible === 'مؤهل' ? 'badge-success' : 'badge-danger'}">${attendanceSummary.eligible} لدخول الامتحان</span>
      ${attendanceSummary.warning ? `<div class="footnote" style="color:var(--danger)">⚠️ ${attendanceSummary.warning}</div>` : ''}
      ${leaveBlock}
      ${(() => {
        /* ترماته هو: كل ترم حضر فيه فعلًا (سطر في سجله أو سجل فيه)، لا كل ترمات كتابه
           في التقويم. والكتاب المعروض هو الذي درسه في ذلك الترم، لا المحسوب اليوم. */
        const studied = Helpers.studiedTermsOf(student, {
          catalog: (typeof TermSettings !== 'undefined' && typeof TermSettings.catalog === 'function') ? TermSettings.catalog() : [],
          records: { attendance, evaluations, exams, notes }
        });
        const resultLabel = row => {
          const status = row.resultStatus;
          if (status === 'approved') return Helpers.termPassed(row.entry) ? '✅ ناجح' : '🔴 راسب';
          if (status === 'under_review') return 'قيد المراجعة';
          if (status === 'pending_approval') return 'بانتظار الاعتماد';
          if (status === 'correction_requested') return 'مطلوب تصحيح';
          if (!status) return row.records ? 'دارس — بلا نتيجة بعد' : 'دارس';
          return status;
        };
        const span = row => [row.startDate, row.endDate].filter(Boolean).map(value => Helpers.formatDate(value)).join(' — ') || '—';
        const current = Helpers.currentBookState(student, period);
        const repeats = Helpers.repeatTermLinks(studied);
        return `<h4>ترماته</h4>
          <div class="table-wrap"><table>
            <thead><tr><th>الترم</th><th>الفترة</th><th>الكتاب الذي درسه</th><th>النتيجة</th><th>السجل</th></tr></thead>
            <tbody>${studied.length ? studied.map(row => {
              const repeatOf = repeats.get(String(row.termId));
              /* الإعادة تُسمّى بترمها وسنته: «الترم الأول» وحدها تتكرّر في كل سنة */
              const repeatLabel = repeatOf ? [repeatOf.termLabel || repeatOf.termId, repeatOf.term?.academicYear].filter(Boolean).join(' — ') : '';
              return `<tr>
              <td>${Helpers.escapeHtml(row.termLabel || row.termId)}${repeatLabel ? `<div class="footnote">↩️ إعادة للترم ${Helpers.escapeHtml(repeatLabel)}</div>` : ''}</td>
              <td>${Helpers.escapeHtml(span(row))}</td>
              <td>${Helpers.escapeHtml(row.book || '—')}</td>
              <td>${Helpers.escapeHtml(resultLabel(row))}</td>
              <td>${row.records ? `${Helpers.escapeHtml(String(row.records))} سجل` : (row.entry ? 'سطر ترم' : '—')}</td>
            </tr>`;
            }).join('') : '<tr><td colspan="5"><div class="empty-state">لا ترمات مسجلة بعد</div></td></tr>'}</tbody>
          </table></div>
          <div class="footnote">الكتاب الحالي محسوب من دورته وموضعه: <strong>${Helpers.escapeHtml(current.label || '—')}</strong> — الموضع ${Helpers.escapeHtml(String(current.position))} من ${Helpers.escapeHtml(String(current.cycle.length || 0))}${current.passed ? ` بعد ${Helpers.escapeHtml(Helpers.caseCount(current.passed))} ناجحة` : ''}.${current.allowedHere ? '' : ' ⚠️ هذا الكتاب لا يُدرَّس في الترم الحالي — راجع موضعه.'}</div>`;
      })()}
      <h4>التسجيلات والمحاولات السابقة</h4><div class="table-wrap"><table><thead><tr><th>المعرف</th><th>السنة</th><th>الكتاب</th><th>الدفعة</th><th>الحالة</th></tr></thead><tbody>${historyRows.length ? historyRows.map(row => `<tr><td><code>${Helpers.escapeHtml(row.id || row.key || '—')}</code></td><td>${Helpers.escapeHtml(row.trainingYear || row.academicYear || '—')}</td><td>${Helpers.escapeHtml(row.studyBook || row.book || '—')}</td><td>${Helpers.escapeHtml(row.batchYear || row.originalBatchYear || '—')}</td><td>${Helpers.escapeHtml(row.status || row.label || '—')}</td></tr>`).join('') : '<tr><td colspan="5">لا توجد سجلات تاريخية</td></tr>'}</tbody></table></div>
      <h4>نتائج الامتحانات</h4><div class="table-wrap"><table><thead><tr><th>الكتاب/المادة</th><th>الدرجة</th><th>الحالة</th><th>الترم</th><th>التاريخ</th></tr></thead><tbody>${exams.length ? [...taggedExams.map(row => examRowHtml(row, false)), ...(untaggedExams.length ? [untaggedCaption, ...untaggedExams.map(row => examRowHtml(row, true))] : [])].join('') : '<tr><td colspan="5">لا توجد نتائج امتحانات</td></tr>'}</tbody></table></div></div>`;
  } else {
    return `<div class="form-grid"><div class="card"><div class="card-title">👤 بياناته</div><div class="gold-line"></div>
      <div><strong>الاسم:</strong> ${Helpers.escapeHtml(student.name || '—')}</div>
      <div><strong>الكود:</strong> <code>${Helpers.escapeHtml(student.id || '—')}</code></div>
      <div><strong>النوع:</strong> ${Helpers.escapeHtml(student.gender || '—')}</div>
      <div><strong>تاريخ الميلاد:</strong> ${Helpers.escapeHtml(formatFileDate(student.birthdate))}</div>
      <div><strong>الهاتف:</strong> ${Helpers.escapeHtml(student.phone1 || student.phone || '—')}</div>
      <div><strong>هاتف ولي الأمر:</strong> ${Helpers.escapeHtml(student.phone2 || student.fatherPhone || '—')}${student.fatherName ? ` — ${Helpers.escapeHtml(student.fatherName)}` : ''}</div>
      <div><strong>البريد:</strong> ${Helpers.escapeHtml(student.email || '—')}</div></div>
      <div class="card"><div class="card-title">📚 بياناته الدراسية</div><div class="gold-line"></div>
      <div><strong>الحالة:</strong> ${Helpers.studentStatusBadge(student.status)}</div>
      ${student.listenerReason || student.conversionReason ? `<div><strong>سبب التحويل لمستمع:</strong> ${Helpers.escapeHtml(student.listenerReason || student.conversionReason)}</div><div><strong>تاريخ القرار:</strong> ${Helpers.escapeHtml(student.conversionDate || student.listenerDate || '—')}${student.listenerRevertedAt ? ` — <strong>أُرجع بتاريخ:</strong> ${Helpers.escapeHtml(formatFileDate(student.listenerRevertedAt))}` : ''}</div>` : ''}
      <div><strong>المرحلة:</strong> ${Helpers.escapeHtml(student.stage || '—')}</div>
      <div><strong>دفعة التسجيل:</strong> ${Helpers.escapeHtml(Helpers.enrolmentBatch(student) || '—')}</div>
      ${Helpers.studyBatch(student) && Helpers.studyBatch(student) !== Helpers.enrolmentBatch(student) ? `<div><strong>دفعة الدراسة:</strong> ${Helpers.escapeHtml(Helpers.studyBatch(student))}</div>` : ''}
      <div><strong>الكتاب الحالي:</strong> ${Helpers.escapeHtml(Helpers.currentBookState(student, period).label || '—')} <small>محسوب من دورته وموضعه</small></div>
      <div><strong>كتاب البداية:</strong> ${Helpers.escapeHtml(student.entryBook || student.bookCycleExpectedBook || '—')}</div>
      ${student.enrolmentSeason ? `<div><strong>فصل الالتحاق:</strong> ${Helpers.escapeHtml(Helpers.seasonLabel(student.enrolmentSeason))}</div>` : ''}
      ${Helpers.priorPassedBookList(student).length ? `<div><strong>الكتب المجتازة سابقًا:</strong> ${Helpers.escapeHtml(Helpers.priorPassedBookList(student).join('، '))}</div>` : ''}
      <div><strong>تاريخ الالتحاق:</strong> ${Helpers.escapeHtml(formatFileDate(student.joinDate || student.enrollmentDate || student.createdAt))}</div></div></div>
      <div class="card"><div class="card-title">🏠 أسرته وخدمته</div><div class="gold-line"></div>
      <div class="form-grid">
        <div><strong>الأب:</strong> ${Helpers.escapeHtml(student.fatherName || '—')}</div>
        <div><strong>الأم:</strong> ${Helpers.escapeHtml(student.motherName || '—')}</div>
        <div><strong>هاتف الأب:</strong> ${Helpers.escapeHtml(student.fatherPhone || student.phone2 || '—')}</div>
        <div><strong>هاتف الأم:</strong> ${Helpers.escapeHtml(student.motherPhone || '—')}</div>
        <div><strong>الكنيسة:</strong> ${Helpers.escapeHtml(student.church || '—')}</div>
        <div><strong>الأب الكاهن المسؤول:</strong> ${Helpers.escapeHtml(student.priest || '—')}</div>
        <div><strong>المنطقة الكنسية:</strong> ${Helpers.escapeHtml(student.churchArea || '—')}</div>
        <div><strong>العنوان:</strong> ${Helpers.escapeHtml(student.address || '—')}</div>
      </div></div>`;
  }
  };

  /* الملف نافذة كما كان في التصميم القديم: عنوان، وشريط تابات، والمحتوى تحته.
     التابات الستة هي نفسها التي كانت، وكل تاب يقرأ من محرك V5 نفسه. */
  showModal(`
    <div class="flex-between"><h3>📁 ملف الطالب الأكاديمي</h3><div>${student.status === 'مستمع' && typeof openListenerRevertModal === 'function' ? `<button class="btn btn-gold btn-sm" onclick="openListenerRevertModal('${Helpers.escapeHtml(student.id)}')">↩️ إرجاع إلى الترم</button>` : ''}<button class="btn btn-outline btn-sm" onclick="printStudentAcademicFile('${Helpers.escapeHtml(student.id)}')">🖨️ طباعة الملف</button><button class="btn btn-outline btn-sm" onclick="closeModal()">إغلاق</button></div></div>
    <div class="tabs mt-2" style="overflow-x:auto">${tabButton('profile', '👤', 'البيانات')}${tabButton('performance', '📈', 'أداء الترم')}${tabButton('attendance', '📋', 'الحضور والغياب')}${tabButton('spiritual', '📔', 'النوتة الروحية')}${tabButton('coursework', '📝', 'أعمال السنة')}${tabButton('academic', '🎓', 'السجل الأكاديمي والامتحانات')}</div>
    <div class="mt-2">${buildTabContent(activeTab)}</div>
  `, 'lg');
}

/* Servants */
