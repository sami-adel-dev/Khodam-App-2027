const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const constantsSource = fs.readFileSync(path.join(workspace, 'public/js/core/constants.js'), 'utf8');
const codeGenSource = fs.readFileSync(path.join(workspace, 'public/js/utils/code-generator.js'), 'utf8');
const backupSource = fs.readFileSync(path.join(workspace, 'public/js/modules/backup-restore.js'), 'utf8');

function createBackupContext(overrides = {}) {
  const logs = [];
  const toasts = [];
  const modals = [];
  const downloadedBlobs = [];
  const writtenBatches = [];
  const createdAccounts = [];
  const store = overrides.store || {};

  const context = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Promise,
    encodeURIComponent,
    decodeURIComponent,
    firebaseConfig: { projectId: 'khodam-app-39d79' },
    db: {},
    State: {
      currentUser: overrides.currentUser || { type: 'admin', role: 'priest', data: { id: 'P1', name: 'أبونا', adminRole: ['priest'] } },
      lastBackupMeta: overrides.lastBackupMeta || null
    },
    AppData: {
      students: overrides.students || [],
      servants: [],
      settings: overrides.settings || { currentTerm: 'الترم الأول' },
      loadAll: async () => {}
    },
    Helpers: {
      escapeHtml: v => String(v ?? ''),
      formatDateTime: v => String(v ?? ''),
      safeSpreadsheetCell: v => v,
      safeErrorMessage: (e, fb) => e?.message || fb,
      isSuperAdmin: d => Array.isArray(d?.adminRole) && (d.adminRole.includes('priest') || d.adminRole.includes('service_manager')),
      isFatherPriest: d => Array.isArray(d?.adminRole) && d.adminRole.includes('priest'),
      canManageSystem: () => false,
      canCreateStudents: () => false,
      canEditStudents: () => false,
      hasMatrixPermission: () => false,
      getTrainingYears: () => ['السنة الأولى', 'السنة الثانية'],
      getStudyBooks: () => ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع'],
      getBatchYears: () => [2026, 2025, 2024],
      getDeaconRanks: g => g === 'أنثى' ? ['أبصالطس', 'أغنسطس', 'لم يتم الرسامة', 'غير مطلوب'] : ['أبصالطس', 'أغنسطس', 'لم يتم الرسامة']
    },
    SystemConfig: {
      books: () => ['الكتاب الأول', 'الكتاب الثاني', 'الكتاب الثالث', 'الكتاب الرابع']
    },
    TermPerformance: {
      currentTermId: () => 't1',
      catalog: () => [{ id: 't1', termLabel: 'الترم الأول' }],
      period: () => ({ id: 't1', termLabel: 'الترم الأول' })
    },
    DB: {
      KEYS: { STUDENTS: 'habib_students' },
      _cacheSet: () => {},
      addLog: async entry => { logs.push(entry); },
      getAllCodes: async () => new Set((overrides.students || []).map(s => s.id))
    },
    AccountProvisioning: {
      createAccount: async payload => {
        createdAccounts.push(payload);
        return { uid: `uid_${payload.profileId}` };
      }
    },
    Timestamp: {
      fromMillis: ms => ({ __hydratedTimestamp: true, seconds: Math.floor(ms / 1000) })
    },
    serverTimestamp: () => ({ __serverTimestamp: true }),
    collection: (_db, name) => ({ name }),
    doc: (_db, col, id) => ({ col, id }),
    getDocs: async colRef => {
      if (overrides.failCollections && overrides.failCollections.includes(colRef.name)) {
        throw new Error(`permission-denied on ${colRef.name}`);
      }
      const list = store[colRef.name] || [];
      return {
        docs: list.map(item => ({ id: item.id, data: () => item.data }))
      };
    },
    setDoc: async (ref, data) => {
      if (overrides.failDocIds && overrides.failDocIds.includes(`${ref.col}/${ref.id}`)) {
        throw new Error('permission-denied');
      }
      store[ref.col] = store[ref.col] || [];
      const idx = store[ref.col].findIndex(d => d.id === ref.id);
      if (idx >= 0) store[ref.col][idx] = { id: ref.id, data };
      else store[ref.col].push({ id: ref.id, data });
    },
    updateDoc: async (ref, data) => {
      store[ref.col] = store[ref.col] || [];
      const idx = store[ref.col].findIndex(d => d.id === ref.id);
      if (idx >= 0) store[ref.col][idx].data = { ...store[ref.col][idx].data, ...data };
    },
    writeBatch: () => {
      const ops = [];
      return {
        set: (ref, data, opt) => ops.push({ op: 'set', ref, data, opt }),
        update: (ref, data) => ops.push({ op: 'update', ref, data }),
        commit: async () => {
          for (const o of ops) {
            if (overrides.failDocIds && overrides.failDocIds.includes(`${o.ref.col}/${o.ref.id}`)) {
              throw new Error('batch permission-denied');
            }
          }
          writtenBatches.push(ops);
          for (const o of ops) {
            store[o.ref.col] = store[o.ref.col] || [];
            const idx = store[o.ref.col].findIndex(d => d.id === o.ref.id);
            if (idx >= 0) store[o.ref.col][idx].data = o.op === 'update' || o.opt?.merge ? { ...store[o.ref.col][idx].data, ...o.data } : o.data;
            else store[o.ref.col].push({ id: o.ref.id, data: o.data });
          }
        }
      };
    },
    XLSX: overrides.XLSX || {
      utils: { aoa_to_sheet: aoa => ({ aoa }), book_new: () => ({}), book_append_sheet: () => {} },
      writeFile: () => {}
    },
    Blob: class {
      constructor(parts) { this.textContent = parts.join(''); downloadedBlobs.push(this.textContent); }
    },
    URL: { createObjectURL: () => 'blob://test', revokeObjectURL: () => {} },
    document: {
      createElement: () => ({ click: () => {}, set href(v) {}, set download(v) {} }),
      getElementById: id => (overrides.elements && overrides.elements[id]) || null,
      querySelector: sel => (overrides.selectors && overrides.selectors[sel]) || null
    },
    showLoading: () => {},
    hideLoading: () => {},
    showToast: (m, t) => toasts.push({ m, t }),
    showModal: html => modals.push(html),
    closeModal: () => {},
    renderApp: () => {}
  });

  vm.runInContext(constantsSource, context);
  vm.runInContext(codeGenSource, context);
  vm.runInContext(`${backupSource}\nglobalThis.BackupRestore = BackupRestore; globalThis.STUDENT_EXCEL_COLUMNS = STUDENT_EXCEL_COLUMNS; globalThis.BACKUP_COLLECTIONS = BACKUP_COLLECTIONS;`, context);

  return { context, br: context.BackupRestore, logs, toasts, modals, downloadedBlobs, writtenBatches, createdAccounts, store };
}

test('full JSON backup exports all collections, strips secrets, and reports partial failure honestly', async () => {
  const ctx = createBackupContext({
    currentUser: { type: 'admin', role: 'developer', data: { id: 'D1', uid: 'D1', name: 'Smart-DEV', role: 'developer' } },
    store: {
      students: [{ id: 'SB58PP28', data: { id: 'SB58PP28', name: 'جوسيانا', password: 'secret', mfaSecret: 'xyz' } }],
      settings: [{ id: 'main', data: { centerName: 'كنيسة العذراء', apiKey: 'hidden' } }]
    }
  });

  const payload = await ctx.br.exportFullBackup();
  assert.equal(payload.metadata.backupStatus, 'complete');
  assert.equal(payload.metadata.firebaseProjectId, 'khodam-app-39d79');
  assert.equal(payload.metadata.counts.students, 1);
  assert.equal(payload.collections.students[0].data.password, undefined);
  assert.equal(payload.collections.students[0].data.mfaSecret, undefined);
  assert.equal(payload.collections.settings[0].data.apiKey, undefined);
  assert.equal(ctx.logs.length, 1);
  assert.match(ctx.logs[0].action, /نسخة احتياطية كاملة/);

  const partialCtx = createBackupContext({
    currentUser: { type: 'admin', role: 'developer', data: { id: 'D1', uid: 'D1', name: 'Smart-DEV', role: 'developer' } },
    failCollections: ['auditLogs']
  });
  const partial = await partialCtx.br.exportFullBackup();
  assert.equal(partial.metadata.backupStatus, 'partial');
  assert.equal(partial.metadata.failedCollections.length, 1);
  assert.equal(partial.metadata.failedCollections[0].name, 'auditLogs');
  assert.match(partialCtx.modals[0], /غير مكتملة/);
});

test('JSON restore validates system payload, enforces full-restore permissions, and reports failed docs', async () => {
  const ctx = createBackupContext({
    currentUser: { type: 'admin', role: 'developer', data: { id: 'D1', uid: 'D1', name: 'Smart-DEV', role: 'developer' } },
    failDocIds: ['visitation_notes/locked-note']
  });

  const invalid = ctx.br.validateBackupPayload({ foo: 'bar' });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 2);

  const validPayload = {
    metadata: { systemName: 'نظام خدمة إعداد الخدام', schemaVersion: '2.0', createdAt: '2026-12-03T10:00:00Z' },
    collections: {
      settings: [{ id: 'main', data: { centerName: 'مركز محدث' } }],
      visitation_notes: [
        { id: 'n1', data: { studentId: 'SB58PP28', noteDateTs: { __type: 'firestore_timestamp', seconds: 1794002400, nanoseconds: 0 } } },
        { id: 'locked-note', data: { studentId: 'SB58PP28' } }
      ],
      auditLogs: [{ id: 'a1', data: { action: 'test' } }]
    }
  };
  const checked = ctx.br.validateBackupPayload(validPayload);
  assert.equal(checked.valid, true);

  ctx.br._pendingRestore = { ...checked, fileName: 'backup.json' };
  const restoreRes = await ctx.br.executeRestore('merge');
  assert.equal(restoreRes.succeeded, 2);
  assert.equal(restoreRes.failed.length, 1);
  assert.equal(restoreRes.failed[0].id, 'locked-note');
  assert.equal(restoreRes.skipped, 1); // auditLogs skipped
  assert.equal(ctx.store.visitation_notes[0].data.noteDateTs.__hydratedTimestamp, true);

  // Non-priest service_manager cannot execute full replace
  const mgrCtx = createBackupContext({
    currentUser: { type: 'servant', role: 'service_manager', data: { id: 'A1', adminRole: ['service_manager'] } }
  });
  mgrCtx.br._pendingRestore = { ...checked, fileName: 'backup.json' };
  const denied = await mgrCtx.br.executeRestore('replace');
  assert.equal(denied, null);
});

test('Excel template uses 17 required columns plus two optional ones, and the validator rejects wrong headers, duplicates, and invalid fields', () => {
  const exportedSheets = [];
  let exportedAoa = null;
  const existingStudent = {
    id: 'SB58PP28',
    name: 'جوسيانا روماني',
    gender: 'أنثى',
    phone1: '01115468887',
    email: 'jousiana@example.com',
    studyBook: 'الكتاب الأول',
    batchYear: '2026'
  };
  const ctx = createBackupContext({
    students: [existingStudent],
    XLSX: {
      utils: {
        aoa_to_sheet: aoa => { exportedSheets.push(aoa); if (!exportedAoa) exportedAoa = aoa; return { aoa }; },
        book_new: () => ({}),
        book_append_sheet: () => {}
      },
      writeFile: () => {}
    }
  });

  ctx.br.downloadStudentsTemplate(true);
  assert.equal(exportedAoa[0].length, 19, 'سبعة عشر مطلوبًا + عمودان اختياريان: ترم الدخول والكتب المجتازة');
  assert.equal(exportedAoa[0][0], 'م');
  assert.equal(exportedAoa[0][1], 'كود الدارس');
  assert.equal(exportedAoa[0][16], 'رتبة الشماسية');
  assert.equal(exportedAoa[0][17], 'ترم الدخول');
  assert.equal(exportedAoa[0][18], 'الكتب المجتازة');
  assert.equal(exportedAoa[1][17], 1, 'الترم الأول افتراضيًا في صفوف التصدير');
  assert.equal(exportedAoa[1][18], '', 'ولا كتب مجتازة لدارس بلا سجل');
  assert.equal(exportedAoa[1][1], 'SB58PP28');
  /* ورقة ثانية للشرح: الاستيراد يقرأ الورقة الأولى وحدها */
  assert.ok(exportedSheets.length >= 2, 'مع النموذج ورقة شرح');
  const guide = exportedSheets[1];
  assert.ok(guide.some(row => row[0] === 'دفعة التسجيل'), 'الشرح يوضّح دفعة التسجيل');
  assert.ok(guide.some(row => row[0] === 'الكتاب'), 'والكتاب');
  assert.ok(guide.some(row => row[0] === 'ترم الدخول'), 'وترم الدخول');

  // Wrong header order must fail
  const badHeaderCtx = createBackupContext({
    XLSX: {
      read: () => ({
        SheetNames: ['S1'],
        Sheets: { S1: {} }
      }),
      utils: {
        sheet_to_json: () => [['كود الدارس', 'م']]
      }
    }
  });
  const bad = badHeaderCtx.br.parseAndValidateStudentExcel(new ArrayBuffer(8));
  assert.equal(bad.validHeaders, false);

  // Valid headers (accepting "رقم الهاتف اضافي" without hamza too) + new + update + duplicate + bad nationalId
  const headers = ctx.context.STUDENT_EXCEL_COLUMNS.map(c => c.label);
  headers[8] = 'رقم الهاتف اضافي';
  const rowsAoa = [
    headers,
    [1, 'ST99AA11', 'نظام جديد', 'مارك نبيل', 'ذكر', '29901011234567', '1999-01-01', '01001112223', '', 'mark@example.com', 'هندسة', 'أبونا متى', 'الترم الأول', '2026', 'الكتاب الأول', 'فيصل', 'أبصالطس'],
    [2, 'SB58PP28', 'نظام قديم', 'جوسيانا روماني المعدلة', 'أنثى', '', '2006-05-28', '01115468887', '01200000000', 'jousiana@example.com', 'طب', 'أبونا بولس', 'الترم الأول', '2026', 'الكتاب الأول', 'الجيزة', 'غير مطلوب'],
    [3, 'ST99AA11', 'نظام جديد', 'صف مكرر', 'ذكر', '123', '2000-01-01', '01000000000', '', 'dup@example.com', '', '', '', '', '', '', '']
  ];
  const importCtx = createBackupContext({
    students: [existingStudent],
    XLSX: {
      read: () => ({ SheetNames: ['S1'], Sheets: { S1: {} } }),
      utils: { sheet_to_json: () => rowsAoa }
    }
  });

  const parsed = importCtx.br.parseAndValidateStudentExcel(new ArrayBuffer(8));
  assert.equal(parsed.validHeaders, true);
  assert.equal(parsed.summary.totalRows, 3);
  assert.equal(parsed.summary.newCount, 1);
  assert.equal(parsed.summary.updateCount, 1);
  assert.equal(parsed.summary.duplicateCount, 1);
  assert.equal(parsed.summary.errorRowCount, 1);

  // Privilege / academic fields are never accepted in allowed updates
  const safeUpdate = importCtx.br._buildAllowedStudentUpdates({ name: 'test', role: 'priest', permissions: { all: true }, attendance: [] });
  assert.equal(safeUpdate.role, undefined);
  assert.equal(safeUpdate.permissions, undefined);
  assert.equal(safeUpdate.attendance, undefined);
});

test('Excel student import creates new students and updates existing ones without touching academic records', async () => {
  const existing = {
    id: 'SB58PP28',
    name: 'جوسيانا',
    gender: 'أنثى',
    email: 'jousiana@example.com',
    completedBooks: ['الكتاب الأول'],
    academicRecords: [{ id: 'hist-1' }]
  };
  const ctx = createBackupContext({
    students: [existing],
    store: { students: [{ id: 'SB58PP28', data: { ...existing } }] },
    selectors: { 'input[name="excelImportMode"]:checked': { value: 'add_and_update' } }
  });
  ctx.br._pendingExcelImport = {
    fileName: 'students.xlsx',
    rows: [
      {
        rowNum: 2, action: 'create', code: 'ST99AA11', valid: true,
        data: { code: 'ST99AA11', isNew: 'جديد', name: 'مارك نبيل', gender: 'ذكر', nationalId: '29901011234567', birthdate: '1999-01-01', phone1: '01001112223', phone2: '', email: 'mark@example.com', school: 'هندسة', priest: 'أبونا متى', currentTerm: 'الترم الأول', batchYear: '2026', book: 'الكتاب الأول', address: 'فيصل', deaconRank: 'أبصالطس' }
      },
      {
        rowNum: 3, action: 'update', code: 'SB58PP28', valid: true,
        data: { code: 'SB58PP28', isNew: 'قديم', name: 'جوسيانا المعدلة', gender: 'أنثى', nationalId: '', birthdate: '', phone1: '01115468887', phone2: '01299999999', email: 'jousiana@example.com', school: 'طب', priest: 'أبونا بولس', currentTerm: 'الترم الأول', batchYear: '2026', book: 'الكتاب الأول', address: 'الجيزة', deaconRank: '' }
      },
      { rowNum: 4, action: 'create', code: 'BAD', valid: false, data: {} }
    ]
  };

  const report = await ctx.br.executeStudentExcelImport();
  assert.equal(report.added, 1);
  assert.equal(report.updated, 1);
  assert.equal(report.skipped, 1);
  assert.equal(report.failed, 0);
  assert.equal(ctx.createdAccounts.length, 1);
  assert.equal(ctx.createdAccounts[0].profileId, 'ST99AA11');
  const updatedDoc = ctx.store.students.find(s => s.id === 'SB58PP28').data;
  assert.equal(updatedDoc.name, 'جوسيانا المعدلة');
  assert.deepEqual(updatedDoc.completedBooks, ['الكتاب الأول']);
  assert.deepEqual(updatedDoc.academicRecords, [{ id: 'hist-1' }]);
  assert.equal(ctx.logs.length, 1);
});

test('backup access: export by role for the secretary and the assistant, export and restore for the priest, delegation for everyone else', () => {
  const futureDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const pastDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const nowDate = new Date();
  const todayLocal = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;

  // أمين خدمة إعداد خدام والأمين المساعد: تصدير كامل بلا تفويض، ولا استعادة
  for (const role of ['service_manager', 'assistant_service_manager']) {
    const ctx = createBackupContext({
      currentUser: { type: 'admin', role, data: { uid: `u-${role}`, id: `u-${role}`, role } }
    });
    assert.equal(ctx.br.canBackup(), true, `${role} can export the full backup`);
    assert.equal(ctx.br.canBackupPartial(), true, `${role} also gets the partial backup, a subset of the full one`);
    assert.equal(ctx.br.canRestoreMerge(), false, `${role} cannot restore without a delegation`);
    assert.equal(ctx.br.canRestoreFull(), false, `${role} cannot replace without a delegation`);
    assert.equal(ctx.br.canRestoreStudents(), false, `${role} cannot restore students without a delegation`);
  }

  // الأب الكاهن: تصدير واستعادة بالدمج والاستبدال بلا تفويض
  const priestCtx = createBackupContext({
    currentUser: { type: 'admin', role: 'priest', data: { uid: 'p-1', id: 'p-1', role: 'priest', collectionName: 'priest' } }
  });
  assert.equal(priestCtx.br.canBackup(), true, 'the priest exports without a delegation');
  assert.equal(priestCtx.br.canBackupPartial(), true, 'the priest also gets the partial backup');
  assert.equal(priestCtx.br.canRestoreMerge(), true, 'the priest reaches the restore dialog without a delegation');
  assert.equal(priestCtx.br.canRestoreFull(), true, 'the priest may replace without a delegation');

  // خادم بلا تفويض: لا تصدير ولا استعادة
  const servantCtx = createBackupContext({
    currentUser: { type: 'servant', role: 'servant', data: { uid: 'srv-1', id: 'srv-1' } }
  });
  assert.equal(servantCtx.br.canBackup(), false);
  assert.equal(servantCtx.br.canRestoreMerge(), false);

  // تفويض فعال يمنح الخادم النسخة الجزئية واستكمال الدارسين، ولا يفتح الاستبدال الكامل
  servantCtx.context.AppData.backupDelegations = [{
    id: 'del-1', uid: 'srv-1', status: 'active', validFrom: pastDate, validUntil: futureDate,
    canCreateFull: false, canCreatePartial: true, canDownload: true,
    canRestoreFull: false, canRestorePartial: true, canRestoreStudentsOnly: true
  }];
  assert.equal(servantCtx.br.canBackup(), true);
  assert.equal(servantCtx.br.canBackupPartial(), true);
  assert.equal(servantCtx.br.canRestoreFull(), false);
  assert.equal(servantCtx.br.canRestoreStudents(), true);

  // التفويض الموقوف يمنع فوراً
  servantCtx.context.AppData.backupDelegations[0].status = 'suspended';
  assert.equal(servantCtx.br.canBackup(), false);
  assert.equal(servantCtx.br.canRestoreStudents(), false);

  // تاريخ النهاية يُحسب آخر لحظة في اليوم، فتفويض ينتهي اليوم يبقى فعّالاً
  servantCtx.context.AppData.backupDelegations[0].status = 'active';
  servantCtx.context.AppData.backupDelegations[0].validUntil = todayLocal;
  assert.equal(servantCtx.br.canBackup(), true);

  // والمنتهي يمنع فوراً
  servantCtx.context.AppData.backupDelegations[0].validUntil = pastDate;
  assert.equal(servantCtx.br.canBackup(), false);
  assert.equal(servantCtx.br.canRestoreMerge(), false);
});

test('partial backup filters by batch and data types and student completion detects conflicts without duplicates', async () => {
  const ctx = createBackupContext({
    currentUser: { type: 'admin', role: 'developer', data: { uid: 'dev-1', name: 'Smart-DEV', role: 'developer' } },
    students: [
      { id: 'S100AA11', name: 'مينا', email: 'mina@example.com', batchYear: '2026', phone1: '01000000001' },
      { id: 'S200BB22', name: 'كيرلس', email: 'kyrillos@example.com', batchYear: '2025', phone1: '01000000002' }
    ],
    store: {
      students: [
        { id: 'S100AA11', data: { id: 'S100AA11', name: 'مينا', batchYear: '2026', trainingYear: 'السنة الأولى', email: 'mina@example.com' } },
        { id: 'S200BB22', data: { id: 'S200BB22', name: 'كيرلس', batchYear: '2025', trainingYear: 'السنة الثانية', email: 'kyrillos@example.com' } }
      ],
      attendance: [
        { id: 'att1', data: { studentId: 'S100AA11', week: 1, status: 'present' } },
        { id: 'att2', data: { studentId: 'S200BB22', week: 1, status: 'present' } }
      ],
      settings: [{ id: 'main', data: { centerName: 'النظام' } }]
    }
  });

  const partial = await ctx.br.exportPartialBackup({
    batchYear: '2026',
    dataTypes: ['students', 'attendance']
  });
  assert.equal(partial.metadata.backupType, 'partial');
  assert.equal(partial.collections.students.length, 1);
  assert.equal(partial.collections.students[0].id, 'S100AA11');
  assert.equal(partial.collections.attendance.length, 1);
  assert.equal(partial.collections.attendance[0].id, 'att1');

  const analysis = ctx.br.analyzeStudentCompletion({
    collections: {
      students: [
        { id: 'S100AA11', data: { name: 'مينا', phone1: '01099999999', batchYear: '2026', email: 'mina@example.com' } }, // diff
        { id: 'S300CC33', data: { name: 'يوحنا', phone1: '01000000003', batchYear: '2026', email: 'yohanna@example.com' } }, // new
        { id: 'S400DD44', data: { name: 'تعارض', phone1: '01000000004', batchYear: '2026', email: 'mina@example.com' } }, // conflict email
        { id: 'S200BB22', data: { name: 'كيرلس', phone1: '01000000002', batchYear: '2025', email: 'kyrillos@example.com' } } // filtered out by batch 2026
      ]
    }
  }, { batchYear: '2026' });

  assert.equal(analysis.stats.total, 3);
  assert.equal(analysis.stats.diffCount, 1);
  assert.equal(analysis.stats.newCount, 1);
  assert.equal(analysis.stats.conflictCount, 1);

  const compRes = await ctx.br.executeStudentCompletion(analysis, 'add_and_update');
  assert.equal(compRes.added, 1);
  assert.equal(compRes.updated, 1);
  assert.equal(compRes.skipped, 1); // conflict skipped
});

test('the backup covers the operational collections, and «complete» means every collection was read', () => {
  const ctx = createBackupContext({});
  const cols = Array.from(ctx.context.BACKUP_COLLECTIONS);
  /* المجموعات اللي كانت ناقصة: إعدادات الترم وجدول الامتحانات والاعتمادات وسجل التغيير والإشعارات والمهام */
  ['termSettings', 'examSchedules', 'approvalRequests', 'approvalHistory', 'changeRecords',
    'notifications', 'settingsDrafts', 'tasks', 'taskRecipients', 'announcements',
    'rankPublications', 'graduationRequests', 'termResultStatus'].forEach(name => {
    assert.ok(cols.includes(name), `${name} داخل النسخة`);
  });
  /* مجموعات المصادقة الداخلية لا تُنسخ */
  ['DEV', 'dev', 'principals'].forEach(name => assert.ok(!cols.includes(name), `${name} ليست نسخة بيانات`));
  const source = fs.readFileSync(path.join(__dirname, '..', 'public/js/modules/backup-restore.js'), 'utf8');
  assert.ok(
    source.includes('exportedCollections.length === BACKUP_COLLECTIONS.length'),
    'الاكتمال يعني قراءة كل مجموعة في القائمة، لا مجرد ألا يفشل شيء'
  );
});

test('restore never writes accounts, permissions or delegations, and says it skipped them', async () => {
  const ctx = createBackupContext({
    currentUser: { type: 'admin', role: 'developer', data: { id: 'D1', uid: 'D1', name: 'Smart-DEV', role: 'developer' } }
  });
  const payload = {
    metadata: { systemName: 'نظام خدمة إعداد الخدام', schemaVersion: '2.0', createdAt: '2026-12-03T10:00:00Z' },
    collections: {
      settings: [{ id: 'main', data: { centerName: 'مركز' } }],
      users: [{ id: 'u1', data: { role: 'priest', active: true } }],
      admins: [{ id: 'a1', data: { role: 'service_manager' } }],
      authorizations: [{ id: 'x1', data: { permissions: [] } }],
      finalApprovalDelegations: [{ id: 'd1', data: { active: true } }]
    }
  };
  const checked = ctx.br.validateBackupPayload(payload);
  assert.equal(checked.valid, true);
  ctx.br._pendingRestore = { ...checked, fileName: 'backup.json' };
  const result = await ctx.br.executeRestore('merge');
  assert.equal(result.succeeded, 1, 'الإعدادات وحدها تُكتب');
  const skipped = Array.from(result.protectedSkipped, item => item.collection).sort();
  assert.deepEqual(skipped, ['admins', 'authorizations', 'finalApprovalDelegations', 'users']);
  ['users', 'admins', 'authorizations', 'finalApprovalDelegations'].forEach(name => {
    assert.ok(!Array.isArray(ctx.store[name]) || ctx.store[name].length === 0, `${name} لم تُكتب`);
  });
});
