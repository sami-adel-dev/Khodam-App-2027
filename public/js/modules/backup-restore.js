/* ============================================================
   النسخ الاحتياطي والاستعادة واستيراد الدارسين من Excel
   متوافق مع خطة Spark وقواعد Firestore دون Cloud Functions.
   ============================================================ */

const BACKUP_SCHEMA_VERSION = '2.0';
const BACKUP_SYSTEM_NAME = 'نظام خدمة إعداد الخدام';
const BACKUP_RECENT_WINDOW_MS = 30 * 60 * 1000;

const BACKUP_COLLECTIONS = [
  'students', 'graduates', 'servants', 'priest', 'admins', 'users',
  'attendance', 'servants_attendance', 'evaluations', 'exams', 'visitation_notes',
  'settings', 'logs', 'auditLogs',
  'authorizations', 'authorizationAssignments', 'authorizationRequests', 'finalApprovalDelegations',
  'backupDelegations', 'sensitiveAuditLogs',
  'spiritualDailyRecords', 'spiritualMonthlyNotes',
  'books', 'subjects', 'academicYears', 'batches', 'terms', 'lectures', 'weeks',
  'activeSessions', 'systemMeta',
  /* مجموعات تشغيلية كانت خارج النسخة: نسخة بلا إعدادات الترم وجدول الامتحانات
     والاعتمادات وسجل التغيير ليست نسخة كاملة، ولو نجحت قراءتها كلها. */
  'termSettings', 'examSchedules', 'approvalRequests', 'approvalHistory', 'changeRecords',
  'notifications', 'settingsDrafts', 'tasks', 'taskRecipients', 'announcements',
  'rankPublications', 'graduationRequests', 'termResultStatus'
];

/* الاستعادة لا تكتب على الحسابات والصلاحيات والتفويضات: ملف نسخة قديم أو معدَّل
   يقدر يمنح دورًا أو يفتح صلاحية. هذه تُنسخ للقراءة ولا تُستعاد. */
const BACKUP_PROTECTED_COLLECTIONS = new Set([
  'users', 'admins', 'priest', 'authorizations', 'authorizationAssignments',
  'finalApprovalDelegations', 'backupDelegations'
]);

const BACKUP_READONLY_COLLECTIONS = new Set([
  'auditLogs', 'logs', 'DEV', 'principals', 'activeSessions', 'systemMeta'
]);

const BACKUP_SENSITIVE_KEYS = new Set([
  'password', 'initialPassword', 'passwordHash', 'mfaSecret',
  'secret', 'privateKey', 'apiKey', 'token', 'refreshToken', 'accessToken'
]);

const STUDENT_EXCEL_COLUMNS = [
  { key: 'serial', label: 'م', aliases: ['م'] },
  { key: 'code', label: 'كود الدارس', aliases: ['كود الدارس'] },
  { key: 'registrationSystem', label: 'نظام التسجيل', aliases: ['نظام التسجيل'] },
  { key: 'name', label: 'اسم الدارس بالكامل', aliases: ['اسم الدارس بالكامل'] },
  { key: 'gender', label: 'النوع', aliases: ['النوع'] },
  { key: 'nationalId', label: 'الرقم القومي', aliases: ['الرقم القومي'] },
  { key: 'birthdate', label: 'تاريخ الميلاد', aliases: ['تاريخ الميلاد'] },
  { key: 'phone1', label: 'رقم الهاتف', aliases: ['رقم الهاتف'] },
  { key: 'phone2', label: 'رقم الهاتف إضافي', aliases: ['رقم الهاتف إضافي', 'رقم الهاتف اضافي'] },
  { key: 'email', label: 'البريد الإلكتروني', aliases: ['البريد الإلكتروني', 'البريد الالكتروني'] },
  { key: 'school', label: 'المدرسة / الوظيفة', aliases: ['المدرسة / الوظيفة'] },
  { key: 'priest', label: 'أب الاعتراف', aliases: ['أب الاعتراف', 'اب الاعتراف'] },
  { key: 'term', label: 'الترم', aliases: ['الترم'] },
  { key: 'batch', label: 'دفعة التسجيل', aliases: ['دفعة التسجيل'] },
  { key: 'book', label: 'الكتاب', aliases: ['الكتاب'] },
  { key: 'address', label: 'العنوان', aliases: ['العنوان'] },
  { key: 'deaconRank', label: 'رتبة الشماسية', aliases: ['رتبة الشماسية'] },
  /* اختياري وفي الآخر عمدًا: الملفات القديمة بلا هذا العمود تبقى مقبولة،
     والغياب يعني ترم أول. وترتيبه في الآخر حتى لا تتحرك مواضع ما قبله. */
  { key: 'entryTerm', label: 'ترم الدخول', aliases: ['ترم الدخول'], optional: true },
  { key: 'passedBooks', label: 'الكتب المجتازة', aliases: ['الكتب المجتازة', 'الكتب المجتازه'], optional: true }
];
/* الأعمدة المطلوبة: كل ما ليس اختياريًا. المقارنة بعددها لا بطول القائمة. */
const STUDENT_EXCEL_REQUIRED_COLUMNS = STUDENT_EXCEL_COLUMNS.filter(column => column.optional !== true);

/* ترم الدخول: ١ أو ٢، بالرقم أو بالاسم. الفارغ يعني الأول. */
function parseEntryTerm(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return 1;
  if (raw === '1' || raw === '١') return 1;
  if (raw === '2' || raw === '٢') return 2;
  if (/ثاني|٢|2/.test(raw)) return 2;
  if (/أول|اول|١|1/.test(raw)) return 1;
  return null;
}

const FORBIDDEN_IMPORT_KEYS = new Set([
  'uid', 'role', 'adminRole', 'permissions', 'accessScope', 'active', 'accountStatus',
  'archived', 'archivedAt', 'statusHistory', 'academicRecords', 'academicRegistrations',
  'bookAttempts', 'academicAttempts', 'academicTerms', 'completedBooks', 'attendance',
  'evaluations', 'exams', 'visitationNotes', 'delegatedPermissions'
]);

/* كتاب البداية في الاستيراد: يُقرأ موضعه من دورة الدارس إن كانت الدالة متاحة */
function entryPositionFor(entryBook, batchYear) {
  try {
    return (typeof Helpers !== 'undefined' && typeof Helpers.entryPositionOf === 'function')
      ? Helpers.entryPositionOf({ entryBook, batchYear }) : 1;
  } catch (_) { return 1; }
}
const BackupRestore = {
  _pendingRestore: null,
  _pendingExcelImport: null,

  _actor() {
    return typeof State !== 'undefined' ? State.currentUser : null;
  },

  _isDev(user = this._actor()) {
    if (!user) return false;
    if (typeof Helpers !== 'undefined' && typeof Helpers.isDeveloper === 'function') {
      return Helpers.isDeveloper(user);
    }
    const role = String(user.role || user.data?.role || '').toLowerCase();
    return ['dev', 'developer'].includes(role);
  },

  /* تصدير النسخة الكاملة مفتوح لأمين خدمة إعداد خدام والأمين المساعد بلا تفويض.
     الاستعادة لا تُفتح هنا: تبقى للأب الكاهن والمطور عبر canRestoreFull/canRestoreMerge. */
  _isBackupExporter(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    const role = String(user.role || user.data?.role || '').toLowerCase();
    if (['service_manager', 'assistant_service_manager'].includes(role)) return true;
    if (typeof Helpers === 'undefined') return false;
    return (typeof Helpers.isServiceManager === 'function' && Helpers.isServiceManager(user.data))
      || (typeof Helpers.isAssistantManager === 'function' && Helpers.isAssistantManager(user.data));
  },

  /* الأب الكاهن: تصدير واستعادة (دمج واستبدال) بلا تفويض. التفويض يبقى طريق المطور
     لمنح شخص آخر صلاحية مؤقتة. */
  _isFatherPriestActor(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    const role = String(user.role || user.data?.role || '').toLowerCase();
    if (role === 'priest') return true;
    return typeof Helpers !== 'undefined'
      && typeof Helpers.isFatherPriest === 'function'
      && Helpers.isFatherPriest(user.data);
  },

  /* تواريخ التفويض تُحفظ كـ YYYY-MM-DD، وnew Date('YYYY-MM-DD') تعني منتصف الليل UTC،
     فكان تاريخ النهاية يقطع التفويض قبل يومه الأخير (٢ صباحاً بتوقيت القاهرة).
     هنا يُحسب تاريخ النهاية آخر لحظة في اليوم بالتوقيت المحلي. */
  _delegationBound(value, isEnd) {
    if (!value) return isEnd ? Infinity : 0;
    const text = String(value);
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
    const ms = dateOnly
      ? new Date(text + (isEnd ? 'T23:59:59.999' : 'T00:00:00.000')).getTime()
      : new Date(text).getTime();
    if (Number.isFinite(ms)) return ms;
    return isEnd ? Infinity : 0;
  },

  getEffectiveBackupDelegation(user = this._actor()) {
    if (!user || user.type === 'student') return null;
    if (this._isDev(user)) {
      return {
        isDeveloper: true,
        status: 'active',
        scope: 'all',
        canCreateFull: true,
        canCreatePartial: true,
        canDownload: true,
        canRestoreFull: true,
        canRestorePartial: true,
        canRestoreStudentsOnly: true,
        allowedBatches: [],
        allowedTrainingYears: []
      };
    }
    const list = typeof AppData !== 'undefined' ? AppData.backupDelegations : undefined;
    if (!Array.isArray(list)) return null;
    const uid = String(user.data?.uid || user.uid || '');
    const profileId = String(user.data?.id || '');
    const now = Date.now();
    const match = list.find(d => {
      if (!d || d.status !== 'active') return false;
      const targetUid = String(d.uid || '');
      if (targetUid !== uid && (!profileId || targetUid !== profileId)) return false;
      const start = this._delegationBound(d.validFrom, false);
      const end = this._delegationBound(d.validUntil, true);
      if (Number.isFinite(start) && now < start) return false;
      if (Number.isFinite(end) && now > end) return false;
      return true;
    });
    return match || null;
  },

  canBackup(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    if (this._isDev(user)) return true;
    if (this._isBackupExporter(user) || this._isFatherPriestActor(user)) return true;
    const del = this.getEffectiveBackupDelegation(user);
    return !!(del && (del.canCreateFull || del.canCreatePartial) && del.canDownload !== false);
  },

  canBackupPartial(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    if (this._isDev(user)) return true;
    /* النسخة الجزئية مجموعة فرعية من الكاملة، فمن يملك التصدير الكامل بالدور يملكها بلا بيانات جديدة. */
    if (this._isBackupExporter(user) || this._isFatherPriestActor(user)) return true;
    const del = this.getEffectiveBackupDelegation(user);
    return !!(del && (del.canCreatePartial || del.canCreateFull) && del.canDownload !== false);
  },

  canRestoreMerge(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    if (this._isDev(user)) return true;
    if (this._isFatherPriestActor(user)) return true;
    const del = this.getEffectiveBackupDelegation(user);
    return !!(del && (del.canRestoreFull || del.canRestorePartial || del.canRestoreStudentsOnly));
  },

  canRestoreFull(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    if (this._isDev(user)) return true;
    if (this._isFatherPriestActor(user)) return true;
    const del = this.getEffectiveBackupDelegation(user);
    return !!(del && del.canRestoreFull);
  },

  canRestoreStudents(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    if (this._isDev(user)) return true;
    const del = this.getEffectiveBackupDelegation(user);
    return !!(del && (del.canRestoreFull || del.canRestorePartial || del.canRestoreStudentsOnly));
  },

  canImportStudentsExcel(user = this._actor()) {
    if (!user || user.type === 'student') return false;
    if (['dev', 'developer', 'admin', 'priest', 'service_manager', 'assistant_service_manager'].includes(user.role)) return true;
    return typeof Helpers !== 'undefined' && (
      Helpers.isSuperAdmin(user.data) ||
      Helpers.canCreateStudents(user.data) ||
      Helpers.canEditStudents(user.data)
    );
  },

  async _computeSha256(text) {
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch {}
    return '';
  },

  hasRecentCompleteBackup() {
    const meta = typeof State !== 'undefined' ? State.lastBackupMeta : null;
    if (!meta || meta.status !== 'complete') return false;
    return (Date.now() - Number(meta.at || 0)) <= BACKUP_RECENT_WINDOW_MS;
  },

  sanitizeForExport(value) {
    if (value === null || value === undefined) return value;
    if (typeof value !== 'object') return value;
    if (typeof value.toDate === 'function' || (Number.isFinite(value.seconds) && Number.isFinite(value.nanoseconds))) {
      const sec = typeof value.seconds === 'number' ? value.seconds : Math.floor(value.toDate().getTime() / 1000);
      const nano = typeof value.nanoseconds === 'number' ? value.nanoseconds : 0;
      return { __type: 'firestore_timestamp', seconds: sec, nanoseconds: nano };
    }
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(item => this.sanitizeForExport(item));
    const out = {};
    Object.keys(value).forEach(key => {
      if (BACKUP_SENSITIVE_KEYS.has(key)) return;
      out[key] = this.sanitizeForExport(value[key]);
    });
    return out;
  },

  hydrateFromBackup(value) {
    if (value === null || value === undefined) return value;
    if (typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(item => this.hydrateFromBackup(item));
    const isSerializedTs = (value.__type === 'firestore_timestamp' || value.type === 'firestore/timestamp/1.0')
      && Number.isFinite(Number(value.seconds));
    const isPlainTs = Object.keys(value).length === 2
      && Number.isFinite(Number(value.seconds)) && Number.isFinite(Number(value.nanoseconds));
    if ((isSerializedTs || isPlainTs) && typeof Timestamp !== 'undefined' && Timestamp.fromMillis) {
      const ms = Number(value.seconds) * 1000 + Math.floor((Number(value.nanoseconds) || 0) / 1e6);
      return Timestamp.fromMillis(ms);
    }
    const out = {};
    Object.keys(value).forEach(key => {
      if (BACKUP_SENSITIVE_KEYS.has(key)) return;
      out[key] = this.hydrateFromBackup(value[key]);
    });
    return out;
  },

  async exportFullBackup() {
    if (!this.canBackup()) {
      showToast('⚠️ لا تملك صلاحية إنشاء نسخة احتياطية', 'error');
      return null;
    }
    const collectionsData = {};
    const counts = {};
    const report = [];
    const failedCollections = [];
    const exportedCollections = [];

    showLoading('جارٍ استخراج جميع مجموعات قاعدة البيانات...');
    try {
      for (const colName of BACKUP_COLLECTIONS) {
        try {
          const snap = await getDocs(collection(db, colName));
          const docs = snap.docs.map(d => ({
            id: d.id,
            data: this.sanitizeForExport(d.data())
          }));
          collectionsData[colName] = docs;
          counts[colName] = docs.length;
          exportedCollections.push(colName);
          report.push({ name: colName, count: docs.length, status: 'ok' });
        } catch (err) {
          const msg = typeof Helpers?.safeErrorMessage === 'function'
            ? Helpers.safeErrorMessage(err, 'تعذر قراءة المجموعة')
            : (err?.message || 'تعذر قراءة المجموعة');
          failedCollections.push({ name: colName, error: msg });
          report.push({ name: colName, count: 0, status: 'error', error: msg });
        }
      }

      /* «مكتملة» تعني: كل مجموعة في القائمة قُرئت فعلًا، لا مجرد ألا يفشل شيء */
      const isComplete = failedCollections.length === 0 && exportedCollections.length === BACKUP_COLLECTIONS.length;
      const totalDocuments = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const createdAt = new Date().toISOString();
      const projectId = (typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId) || 'khodam-app';
      const batchIds = [...new Set((collectionsData.students || []).map(d => d.data?.batchYear || d.data?.classGroup).filter(Boolean))];
      const payload = {
        metadata: {
          systemName: BACKUP_SYSTEM_NAME,
          appVersion: '1.4.0',
          schemaVersion: BACKUP_SCHEMA_VERSION,
          backupType: 'full',
          scope: 'all',
          createdAt,
          createdBy: this._actor()?.data?.name || 'System',
          firebaseProjectId: projectId,
          backupStatus: isComplete ? 'complete' : 'partial',
          collectionsExported: exportedCollections,
          failedCollections,
          counts,
          batchesIncluded: batchIds,
          totalDocuments
        },
        collections: collectionsData
      };
      const sha256 = await this._computeSha256(JSON.stringify(payload.collections));
      if (sha256) payload.metadata.sha256 = sha256;

      const json = JSON.stringify(payload, null, 2);
      const fileName = `Khodam_Backup_${createdAt.slice(0, 10)}_Full.json`;
      const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      if (typeof State !== 'undefined') {
        State.lastBackupMeta = { at: Date.now(), status: isComplete ? 'complete' : 'partial', totalDocuments, fileName };
      }

      await DB.addLog({
        action: 'إنشاء نسخة احتياطية كاملة',
        details: `الملف: ${fileName} • الحالة: ${isComplete ? 'مكتملة' : 'جزئية'} • المجموعات: ${exportedCollections.length}/${BACKUP_COLLECTIONS.length} • المستندات: ${totalDocuments}`
      }).catch(() => {});
      if (typeof DB.addSensitiveAuditLog === 'function') {
        await DB.addSensitiveAuditLog({
          operationType: 'full_backup',
          scope: 'all',
          backupFileName: fileName,
          afterCount: totalDocuments,
          result: isComplete ? 'success' : 'partial',
          errors: failedCollections
        });
      }

      this.showBackupResultModal(payload.metadata, report);
      return payload;
    } finally {
      hideLoading();
    }
  },

  async exportPartialBackup(options = {}) {
    if (!this.canBackupPartial()) {
      showToast('⚠️ لا تملك صلاحية إنشاء نسخة احتياطية جزئية', 'error');
      return null;
    }
    const trainingYear = options.trainingYear || 'all';
    const batchYear = options.batchYear || 'all';
    const studentIds = Array.isArray(options.studentIds) ? options.studentIds.map(String).filter(Boolean) : [];
    const dataTypes = Array.isArray(options.dataTypes) && options.dataTypes.length
      ? options.dataTypes
      : ['students', 'attendance', 'evaluations', 'visitation_notes', 'exams'];

    const collectionsToRead = new Set(['settings', 'books', 'subjects', 'batches', 'terms']);
    dataTypes.forEach(t => collectionsToRead.add(t));
    if (trainingYear !== 'all' || batchYear !== 'all' || studentIds.length) {
      collectionsToRead.add('students');
    }

    const collectionsData = {};
    const counts = {};
    const report = [];
    const failedCollections = [];
    const exportedCollections = [];

    showLoading('جارٍ تجهيز النسخة الاحتياطية الجزئية...');
    try {
      const rawByCol = {};
      for (const colName of collectionsToRead) {
        try {
          const snap = await getDocs(collection(db, colName));
          rawByCol[colName] = snap.docs.map(d => ({ id: d.id, data: this.sanitizeForExport(d.data()) }));
        } catch (err) {
          const msg = typeof Helpers?.safeErrorMessage === 'function' ? Helpers.safeErrorMessage(err, 'تعذر القراءة') : (err?.message || 'تعذر القراءة');
          failedCollections.push({ name: colName, error: msg });
          report.push({ name: colName, count: 0, status: 'error', error: msg });
        }
      }

      const allStudents = rawByCol.students || [];
      const matchedStudents = allStudents.filter(item => {
        const d = item.data || {};
        if (studentIds.length && !studentIds.includes(String(item.id)) && !studentIds.includes(String(d.code || ''))) return false;
        if (trainingYear !== 'all' && String(d.trainingYear || d.academicYear || d.stage || '') !== String(trainingYear)) return false;
        if (batchYear !== 'all' && String(d.originalBatchYear || d.batchYear || d.classGroup || '') !== String(batchYear)) return false;
        return true;
      });
      const matchedIds = new Set(matchedStudents.map(s => String(s.id)));
      const hasStudentScope = trainingYear !== 'all' || batchYear !== 'all' || studentIds.length > 0;

      for (const colName of collectionsToRead) {
        if (!rawByCol[colName]) continue;
        let docs = rawByCol[colName];
        if (colName === 'students') {
          docs = hasStudentScope ? matchedStudents : docs;
        } else if (['attendance', 'evaluations', 'visitation_notes', 'exams'].includes(colName)) {
          if (hasStudentScope) docs = docs.filter(d => matchedIds.has(String(d.data?.studentId || '')));
          if (options.termId && options.termId !== 'all') {
            docs = docs.filter(d => !d.data?.termId || d.data.termId === options.termId);
          }
        }
        collectionsData[colName] = docs;
        counts[colName] = docs.length;
        exportedCollections.push(colName);
        report.push({ name: colName, count: docs.length, status: 'ok' });
      }

      const isComplete = failedCollections.length === 0;
      const totalDocuments = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const createdAt = new Date().toISOString();
      const projectId = (typeof firebaseConfig !== 'undefined' && firebaseConfig?.projectId) || 'khodam-app';
      const payload = {
        metadata: {
          systemName: BACKUP_SYSTEM_NAME,
          appVersion: '1.4.0',
          schemaVersion: BACKUP_SCHEMA_VERSION,
          backupType: 'partial',
          scope: { trainingYear, batchYear, studentIds, dataTypes, termId: options.termId || 'all' },
          createdAt,
          createdBy: this._actor()?.data?.name || 'System',
          firebaseProjectId: projectId,
          backupStatus: isComplete ? 'complete' : 'partial',
          collectionsExported: exportedCollections,
          failedCollections,
          counts,
          totalDocuments
        },
        collections: collectionsData
      };
      const sha256 = await this._computeSha256(JSON.stringify(payload.collections));
      if (sha256) payload.metadata.sha256 = sha256;

      const fileName = `Khodam_Backup_${createdAt.slice(0, 10)}_Partial.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      await DB.addLog({
        action: 'إنشاء نسخة احتياطية جزئية',
        details: `الملف: ${fileName} • النطاق: ${batchYear}/${trainingYear} • المستندات: ${totalDocuments}`
      }).catch(() => {});
      if (typeof DB.addSensitiveAuditLog === 'function') {
        await DB.addSensitiveAuditLog({
          operationType: 'partial_backup',
          scope: JSON.stringify(payload.metadata.scope),
          backupFileName: fileName,
          afterCount: totalDocuments,
          result: isComplete ? 'success' : 'partial',
          errors: failedCollections
        });
      }

      this.showBackupResultModal(payload.metadata, report);
      return payload;
    } finally {
      hideLoading();
    }
  },

  showBackupResultModal(meta, report) {
    const isComplete = meta.backupStatus === 'complete';
    const rowsHtml = report.map(item => `
      <tr>
        <td><code>${Helpers.escapeHtml(item.name)}</code></td>
        <td>${item.status === 'ok' ? item.count : '—'}</td>
        <td>${item.status === 'ok'
          ? '<span class="badge badge-success">✅ مكتمل</span>'
          : `<span class="badge badge-danger">❌ تعذر: ${Helpers.escapeHtml(item.error || 'خطأ')}</span>`}</td>
      </tr>
    `).join('');
    showModal(`
      <h3>${isComplete ? '✅ تم إنشاء النسخة الاحتياطية الكاملة' : '⚠️ نسخة احتياطية غير مكتملة'}</h3>
      <div class="info-msg" style="${isComplete ? '' : 'border-right-color:var(--danger)'}">
        ${isComplete
          ? `تم تصدير (${meta.collectionsExported.length}) مجموعة بإجمالي <strong>${meta.totalDocuments}</strong> مستند. <strong>تنبيه أمني:</strong> ملف النسخة الاحتياطية حساس — احفظه في مكان آمن.`
          : `تعذر تصدير ${meta.failedCollections.length} مجموعة؛ لذا لا تُعتبر هذه النسخة مكتملة بالكامل. راجع التفاصيل أدناه.`}
      </div>
      <div class="table-wrap" style="max-height:320px;overflow:auto;">
        <table>
          <thead><tr><th>المجموعة</th><th>عدد المستندات</th><th>الحالة</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" onclick="closeModal()">إغلاق</button>
      </div>
    `, 'lg');
  },

  validateBackupPayload(parsed) {
    const errors = [];
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, errors: ['الملف لا يحتوي على كائن JSON صالح.'] };
    }
    const meta = parsed.metadata;
    if (!meta || typeof meta !== 'object') {
      errors.push('الملف يفتقد بيانات التعريف (metadata) الخاصة بالنظام.');
    } else {
      if (!String(meta.systemName || '').includes('إعداد الخدام')) {
        errors.push('الملف غير صادر عن نظام خدمة إعداد الخدام.');
      }
      if (!['1.0', '2.0'].includes(String(meta.schemaVersion || ''))) {
        errors.push(`إصدار هيكل البيانات غير مدعوم (${meta.schemaVersion || 'غير محدد'}).`);
      }
    }
    const collections = parsed.collections;
    if (!collections || typeof collections !== 'object' || Array.isArray(collections)) {
      errors.push('الملف يفتقد قسم المجموعات (collections).');
      return { valid: false, errors };
    }

    const validCollections = {};
    const skippedUnknown = [];
    let totalDocuments = 0;

    Object.entries(collections).forEach(([colName, docs]) => {
      if (!BACKUP_COLLECTIONS.includes(colName)) {
        skippedUnknown.push(colName);
        return;
      }
      if (!Array.isArray(docs)) {
        errors.push(`بيانات المجموعة "${colName}" يجب أن تكون مصفوفة.`);
        return;
      }
      const cleanDocs = [];
      docs.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push(`المستند رقم ${idx + 1} في "${colName}" غير صالح.`);
          return;
        }
        const docId = String(entry.id || entry.data?.id || '').trim();
        const docData = entry.data && typeof entry.data === 'object' ? entry.data : null;
        if (!docId || !docData) {
          errors.push(`المستند رقم ${idx + 1} في "${colName}" يفتقد المعرّف أو البيانات.`);
          return;
        }
        if ((colName === 'students' || colName === 'servants') && typeof docData.name !== 'string') {
          errors.push(`السجل "${docId}" في "${colName}" يفتقد حقل الاسم النصي.`);
          return;
        }
        cleanDocs.push({ id: docId, data: docData });
      });
      validCollections[colName] = cleanDocs;
      totalDocuments += cleanDocs.length;
    });

    if (Object.keys(validCollections).length === 0) {
      errors.push('لا توجد مجموعات صالحة للاستعادة داخل الملف.');
    }

    return {
      valid: errors.length === 0,
      errors,
      metadata: meta || {},
      collections: validCollections,
      skippedUnknown,
      totalDocuments
    };
  },

  openRestoreBackupDialog() {
    if (!this.canRestoreMerge()) {
      showToast('⚠️ لا تملك صلاحية استعادة النسخ الاحتياطية', 'error');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        let parsed;
        try { parsed = JSON.parse(text); }
        catch {
          showModal(`<h3>❌ ملف JSON غير صالح</h3><div class="info-msg">تعذر قراءة الملف. تأكد من سلامة صيغة JSON.</div><div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>`);
          return;
        }
        const validation = this.validateBackupPayload(parsed);
        if (!validation.valid) {
          showModal(`
            <h3>❌ تعذر قبول ملف النسخة الاحتياطية</h3>
            <div class="info-msg" style="border-right-color:var(--danger)">
              ${validation.errors.map(e => `<div>• ${Helpers.escapeHtml(e)}</div>`).join('')}
            </div>
            <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
          `);
          return;
        }
        this._pendingRestore = { ...validation, fileName: file.name };
        this.showRestorePreviewModal();
      } catch (e) {
        showToast('❌ فشل قراءة الملف', 'error');
      }
    };
    input.click();
  },

  showRestorePreviewModal() {
    const pending = this._pendingRestore;
    if (!pending) return;
    const canFull = this.canRestoreFull();
    const hasRecentBackup = this.hasRecentCompleteBackup();
    const rows = Object.entries(pending.collections).map(([colName, docs]) => {
      const readonly = BACKUP_READONLY_COLLECTIONS.has(colName);
      const protectedCol = BACKUP_PROTECTED_COLLECTIONS.has(colName);
      const badge = protectedCol
        ? '<span class="badge badge-danger">حسابات وصلاحيات: لا تُستعاد</span>'
        : (readonly ? '<span class="badge badge-warning">محمية للقراءة فقط (تُتجاوز)</span>' : '<span class="badge badge-info">جاهزة للاستعادة</span>');
      return `<tr>
        <td><code>${Helpers.escapeHtml(colName)}</code></td>
        <td>${docs.length}</td>
        <td>${badge}</td>
      </tr>`;
    }).join('');

    showModal(`
      <h3>📥 مراجعة النسخة الاحتياطية قبل الاستعادة</h3>
      <div class="info-msg">
        <strong>الملف:</strong> ${Helpers.escapeHtml(pending.fileName)} •
        <strong>التاريخ:</strong> ${Helpers.escapeHtml(Helpers.formatDateTime(pending.metadata.createdAt))} •
        <strong>المشروع:</strong> ${Helpers.escapeHtml(pending.metadata.firebaseProjectId || '—')} •
        <strong>الحالة:</strong> ${pending.metadata.backupStatus === 'partial' ? 'جزئية' : 'مكتملة'}
      </div>
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${Object.keys(pending.collections).length}</div><div class="lbl">مجموعات</div></div>
        <div class="stat-card"><div class="num">${pending.totalDocuments}</div><div class="lbl">إجمالي المستندات</div></div>
      </div>
      <div class="form-section mt-2">
        <div class="section-header">⚙️ نمط الاستعادة</div>
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:8px;">
          <input type="radio" name="restoreMode" value="merge" checked onchange="BackupRestore.toggleFullRestoreWarning()">
          <span><strong>دمج البيانات (الوضع الافتراضي):</strong> إضافة السجلات الجديدة وتحديث المطابق دون حذف السجلات الأخرى.</span>
        </label>
        <label style="display:flex;gap:8px;align-items:center;${canFull ? '' : 'opacity:0.55'}">
          <input type="radio" name="restoreMode" value="replace" ${canFull ? '' : 'disabled'} onchange="BackupRestore.toggleFullRestoreWarning()">
          <span><strong>استعادة كاملة:</strong> استبدال مستندات المجموعات المستهدفة وأرشفة الزائد غير الموجود في النسخة.</span>
        </label>
        ${!canFull ? '<div class="info-msg mt-1">الاستعادة الكاملة متاحة فقط للأب الكاهن أو المسؤول الأعلى.</div>' : ''}
        <div id="fullRestoreWarningBox" style="display:none;margin-top:10px;padding:10px;border:1px solid var(--danger);border-radius:8px;background:#fff5f5;">
          ${hasRecentBackup
            ? '<div style="color:var(--danger);font-weight:700;">⚠️ تحذير: الاستعادة الكاملة ستستبدل البيانات الحالية بمحتوى النسخة وتؤرشف السجلات غير الموجودة بها.</div><label style="display:flex;gap:8px;align-items:center;margin-top:8px;"><input type="checkbox" id="confirmFullRestoreCheck"> أقرّ بأنني راجعت الملخص وأؤكد تنفيذ الاستعادة الكاملة.</label>'
            : '<div style="color:var(--danger);font-weight:700;">⚠️ يجب إنشاء نسخة احتياطية كاملة حديثة من البيانات الحالية قبل تنفيذ الاستعادة الكاملة.</div><button type="button" class="btn btn-success btn-sm mt-1" onclick="BackupRestore.exportFullBackup()">💾 إنشاء نسخة احتياطية الآن</button>'}
        </div>
      </div>
      <div class="table-wrap" style="max-height:240px;overflow:auto;">
        <table>
          <thead><tr><th>المجموعة</th><th>المستندات</th><th>الإجراء</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-gold" onclick="BackupRestore.confirmAndExecuteRestore()">🚀 تنفيذ الاستعادة</button>
      </div>
    `, 'lg');
  },

  toggleFullRestoreWarning() {
    const mode = document.querySelector('input[name="restoreMode"]:checked')?.value || 'merge';
    const box = document.getElementById('fullRestoreWarningBox');
    if (box) box.style.display = mode === 'replace' ? 'block' : 'none';
  },

  async confirmAndExecuteRestore() {
    const mode = document.querySelector('input[name="restoreMode"]:checked')?.value || 'merge';
    if (mode === 'replace') {
      if (!this.canRestoreFull()) {
        showToast('⚠️ الاستعادة الكاملة غير مصرح بها لحسابك', 'error');
        return;
      }
      if (!this.hasRecentCompleteBackup()) {
        showToast('⚠️ أنشئ نسخة احتياطية كاملة حديثة أولاً', 'error');
        return;
      }
      if (!document.getElementById('confirmFullRestoreCheck')?.checked) {
        showToast('⚠️ يرجى تأكيد مربع الموافقة على الاستعادة الكاملة', 'error');
        return;
      }
    }
    await this.executeRestore(mode);
  },

  async _commitDocsChunk(colName, docs, mode) {
    const mergeOption = mode === 'merge' ? { merge: true } : undefined;
    try {
      const batch = writeBatch(db);
      docs.forEach(item => {
        const ref = doc(db, colName, item.id);
        const hydrated = this.hydrateFromBackup(item.data);
        if (mergeOption) batch.set(ref, hydrated, mergeOption);
        else batch.set(ref, hydrated);
      });
      await batch.commit();
      return { succeeded: docs.length, failed: [] };
    } catch (_batchErr) {
      let succeeded = 0;
      const failed = [];
      for (const item of docs) {
        try {
          const ref = doc(db, colName, item.id);
          const hydrated = this.hydrateFromBackup(item.data);
          if (mergeOption) await setDoc(ref, hydrated, mergeOption);
          else await setDoc(ref, hydrated);
          succeeded++;
        } catch (err) {
          failed.push({
            collection: colName,
            id: item.id,
            error: typeof Helpers?.safeErrorMessage === 'function'
              ? Helpers.safeErrorMessage(err, 'تعذر كتابة المستند')
              : (err?.message || 'تعذر كتابة المستند')
          });
        }
      }
      return { succeeded, failed };
    }
  },

  async executeRestore(mode = 'merge') {
    if (!this.canRestoreMerge() || (mode === 'replace' && !this.canRestoreFull())) {
      showToast('⚠️ لا تملك صلاحية تنفيذ هذه الاستعادة', 'error');
      return null;
    }
    const pending = this._pendingRestore;
    if (!pending) return null;

    const result = { succeeded: 0, failed: [], skipped: 0, protectedSkipped: [], archivedExtra: 0, mode };
    const orderedCollections = [
      'settings', 'books', 'subjects', 'academicYears', 'batches', 'terms', 'lectures', 'weeks',
      'users', 'priest', 'admins', 'servants', 'students', 'graduates',
      'authorizations', 'authorizationAssignments', 'authorizationRequests', 'finalApprovalDelegations',
      'attendance', 'servants_attendance', 'evaluations', 'exams',
      'visitation_notes', 'spiritualDailyRecords', 'spiritualMonthlyNotes'
    ];
    const allCols = [
      ...orderedCollections.filter(c => pending.collections[c]),
      ...Object.keys(pending.collections).filter(c => !orderedCollections.includes(c))
    ];

    try {
      let processed = 0;
      for (const colName of allCols) {
        const docs = pending.collections[colName] || [];
        if (BACKUP_READONLY_COLLECTIONS.has(colName)) {
          result.skipped += docs.length;
          continue;
        }
        /* الحسابات والصلاحيات والتفويضات لا تُكتب من نسخة احتياطية */
        if (BACKUP_PROTECTED_COLLECTIONS.has(colName)) {
          result.protectedSkipped.push({ collection: colName, count: docs.length });
          continue;
        }
        // استعادة users مع الملفات المرتبطة أو كتابتها على دفعات من 150 مستنداً
        for (let i = 0; i < docs.length; i += 150) {
          const chunk = docs.slice(i, i + 150);
          showLoading(`جارٍ الاستعادة (${colName}): ${processed} / ${pending.totalDocuments}`);
          const res = await this._commitDocsChunk(colName, chunk, mode);
          result.succeeded += res.succeeded;
          result.failed.push(...res.failed);
          processed += chunk.length;
        }

        if (mode === 'replace' && ['students', 'graduates', 'servants', 'visitation_notes'].includes(colName)) {
          const backupIds = new Set(docs.map(d => d.id));
          try {
            const existingSnap = await getDocs(collection(db, colName));
            const extras = existingSnap.docs.filter(d => !backupIds.has(d.id) && d.data()?.archived !== true);
            for (let i = 0; i < extras.length; i += 150) {
              const batch = writeBatch(db);
              extras.slice(i, i + 150).forEach(d => {
                batch.update(doc(db, colName, d.id), { archived: true, archivedAt: serverTimestamp() });
              });
              await batch.commit();
              result.archivedExtra += Math.min(150, extras.length - i);
            }
          } catch (extraErr) {
            result.failed.push({
              collection: colName,
              id: '*',
              error: `تعذر أرشفة السجلات الزائدة: ${extraErr?.message || ''}`
            });
          }
        }
      }

      await DB.addLog({
        action: mode === 'replace' ? 'استعادة كاملة من نسخة احتياطية' : 'استعادة ودمج نسخة احتياطية',
        details: `ناجح: ${result.succeeded} • فاشل: ${result.failed.length} • متجاوز: ${result.skipped} • محمية لم تُستعد: ${result.protectedSkipped.map(item => item.collection).join('، ') || 'لا شيء'}`
      }).catch(() => {});
      if (typeof DB.addSensitiveAuditLog === 'function') {
        await DB.addSensitiveAuditLog({
          operationType: mode === 'replace' ? 'full_restore' : 'merge_restore',
          scope: pending.metadata?.backupType || 'full',
          backupFileName: pending.fileName || '',
          afterCount: result.succeeded,
          result: result.failed.length ? 'partial' : 'success',
          errors: result.failed.slice(0, 20)
        });
      }

      if (typeof AppData?.loadAll === 'function') {
        await AppData.loadAll();
      }
      this.showRestoreResultModal(result);
      if (typeof renderApp === 'function') renderApp();
      return result;
    } finally {
      hideLoading();
    }
  },

  analyzeStudentCompletion(validation, filter = {}) {
    const rawStudents = validation?.collections?.students || [];
    const trainingYear = filter.trainingYear || 'all';
    const batchYear = filter.batchYear || 'all';
    const existing = Array.isArray(AppData?.students) ? AppData.students : [];
    const byId = new Map(existing.map(s => [String(s.id || s.code || '').toUpperCase(), s]));
    const byEmail = new Map(existing.filter(s => s.email).map(s => [String(s.email).toLowerCase(), String(s.id || s.code || '').toUpperCase()]));

    const items = [];
    const stats = { total: 0, newCount: 0, matchedCount: 0, diffCount: 0, conflictCount: 0, otherBatchCount: 0, invalidCount: 0 };

    rawStudents.forEach(entry => {
      const d = entry.data || {};
      const code = String(entry.id || d.code || '').trim().toUpperCase();
      const sBatch = String(d.originalBatchYear || d.batchYear || d.classGroup || '');
      const sYear = String(d.trainingYear || d.academicYear || d.stage || '');
      if (trainingYear !== 'all' && sYear !== String(trainingYear)) return;
      if (batchYear !== 'all' && sBatch !== String(batchYear)) return;

      stats.total++;
      if (!code || !d.name) {
        stats.invalidCount++;
        items.push({ code: code || '—', name: d.name || '—', batch: sBatch, status: 'invalid', label: 'غير مكتمل أو غير صالح', data: d });
        return;
      }

      const emailOwner = d.email ? byEmail.get(String(d.email).toLowerCase()) : null;
      if (emailOwner && emailOwner !== code) {
        stats.conflictCount++;
        items.push({ code, name: d.name, batch: sBatch, status: 'code_conflict', label: `تعارض بريد مع الكود ${emailOwner}`, data: d });
        return;
      }

      const cur = byId.get(code);
      if (!cur) {
        stats.newCount++;
        items.push({ code, name: d.name, batch: sBatch, status: 'new', label: 'دارس جديد غير موجود', data: d });
        return;
      }

      const curBatch = String(cur.originalBatchYear || cur.batchYear || cur.classGroup || '');
      if (batchYear !== 'all' && curBatch && curBatch !== String(batchYear)) {
        stats.otherBatchCount++;
        items.push({ code, name: d.name, batch: sBatch, status: 'other_batch', label: `مرتبط بدفعة أخرى (${curBatch})`, data: d, existing: cur });
        return;
      }

      const diffFields = ['name', 'phone1', 'phone2', 'email', 'school', 'priest', 'address', 'nationalId']
        .filter(k => d[k] && String(d[k]) !== String(cur[k] || ''));
      if (diffFields.length) {
        stats.diffCount++;
        items.push({ code, name: d.name, batch: sBatch, status: 'diff', label: `اختلاف في: ${diffFields.join('، ')}`, data: d, existing: cur });
      } else {
        stats.matchedCount++;
        items.push({ code, name: d.name, batch: sBatch, status: 'matched', label: 'موجود ومطابق', data: d, existing: cur });
      }
    });

    return { items, stats };
  },

  async executeStudentCompletion(analysis, mode = 'add_and_update') {
    if (!this.canRestoreStudents()) {
      showToast('⚠️ لا تملك صلاحية استكمال بيانات الدارسين', 'error');
      return null;
    }
    const items = (analysis?.items || []).filter(it => !['invalid', 'code_conflict', 'other_batch'].includes(it.status));
    const report = { added: 0, updated: 0, skipped: (analysis?.items?.length || 0) - items.length, failed: 0, errors: [] };

    try {
      for (const it of items) {
        if (it.status === 'new') {
          if (mode === 'update_only') { report.skipped++; continue; }
          try {
            const allowed = this._buildAllowedStudentUpdates(it.data);
            await setDoc(doc(db, COLLECTIONS.STUDENTS, it.code), { ...it.data, ...allowed, id: it.code, code: it.code, updatedAt: serverTimestamp() }, { merge: true });
            report.added++;
          } catch (err) {
            report.failed++;
            report.errors.push({ code: it.code, reason: Helpers.safeErrorMessage(err, 'تعذر إضافة الدارس') });
          }
        } else if (it.status === 'diff' || it.status === 'matched') {
          if (mode === 'add_only' || it.status === 'matched') { report.skipped++; continue; }
          try {
            const allowed = this._buildAllowedStudentUpdates(it.data, it.existing || {});
            await updateDoc(doc(db, COLLECTIONS.STUDENTS, it.code), { ...allowed, updatedAt: serverTimestamp() });
            report.updated++;
          } catch (err) {
            report.failed++;
            report.errors.push({ code: it.code, reason: Helpers.safeErrorMessage(err, 'تعذر تحديث الدارس') });
          }
        }
      }

      await DB.addLog({
        action: 'استكمال بيانات الدارسين من نسخة احتياطية',
        details: `إضافة: ${report.added} • تحديث: ${report.updated} • تجاوز: ${report.skipped} • فشل: ${report.failed}`
      }).catch(() => {});
      if (typeof DB.addSensitiveAuditLog === 'function') {
        await DB.addSensitiveAuditLog({
          operationType: 'student_completion',
          scope: 'students',
          afterCount: report.added + report.updated,
          result: report.failed ? 'partial' : 'success',
          errors: report.errors
        });
      }
      if (typeof AppData?.loadAll === 'function') await AppData.loadAll();
      return report;
    } finally {
      hideLoading();
    }
  },

  showRestoreResultModal(result) {
    const errorsHtml = result.failed.length
      ? `<div class="table-wrap mt-2" style="max-height:220px;overflow:auto;"><table><thead><tr><th>المجموعة</th><th>المعرف</th><th>السبب</th></tr></thead><tbody>${result.failed.slice(0, 50).map(f => `<tr><td><code>${Helpers.escapeHtml(f.collection)}</code></td><td><code>${Helpers.escapeHtml(f.id)}</code></td><td>${Helpers.escapeHtml(f.error)}</td></tr>`).join('')}</tbody></table></div>`
      : '';
    showModal(`
      <h3>${result.failed.length ? '⚠️ اكتملت الاستعادة مع بعض الملاحظات' : '✅ تمت الاستعادة بنجاح'}</h3>
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${result.succeeded}</div><div class="lbl">مستندات ناجحة</div></div>
        <div class="stat-card"><div class="num">${result.failed.length}</div><div class="lbl">مستندات فاشلة</div></div>
        <div class="stat-card"><div class="num">${result.skipped}</div><div class="lbl">متجاوزة (للقراءة فقط)</div></div>
        <div class="stat-card"><div class="num">${(result.protectedSkipped || []).reduce((sum, item) => sum + item.count, 0)}</div><div class="lbl">حسابات وصلاحيات لم تُستعد</div></div>
        ${result.archivedExtra ? `<div class="stat-card"><div class="num">${result.archivedExtra}</div><div class="lbl">مؤرشفة (زائدة)</div></div>` : ''}
      </div>
      ${errorsHtml}
      <div class="modal-actions"><button class="btn btn-primary" onclick="closeModal()">إغلاق</button></div>
    `, 'lg');
  },

  /* ============================================================
     ثالثاً: نموذج Excel واستيراد بيانات الدارسين
     ============================================================ */
  downloadStudentsTemplate(includeExisting = false) {
    if (!this.canImportStudentsExcel()) {
      showToast('⚠️ لا تملك صلاحية تنزيل نموذج الدارسين', 'error');
      return;
    }
    if (typeof XLSX === 'undefined') {
      if (typeof LazyLibs !== 'undefined') {
        LazyLibs.run('xlsx', () => this.downloadStudentsTemplate(includeExisting),
          () => showToast('⚠️ تعذر تحميل مكتبة Excel — تحقق من الاتصال ثم حاول مرة أخرى', 'error'));
      } else {
        showToast('⚠️ تعذر تحميل مكتبة Excel', 'error');
      }
      return;
    }
    const headers = STUDENT_EXCEL_COLUMNS.map(c => c.label);
    const activeTerm = typeof TermPerformance?.period === 'function'
      ? (TermPerformance.period(TermPerformance.currentTermId())?.termLabel || AppData.settings?.currentTerm || '')
      : (AppData.settings?.currentTerm || '');
    const safeCell = v => typeof Helpers?.safeSpreadsheetCell === 'function' ? Helpers.safeSpreadsheetCell(v) : v;

    const dataRows = includeExisting
      ? (AppData.students || []).map((s, idx) => [
          idx + 1,
          safeCell(s.id || s.code || ''),
          safeCell(s.isNew === 'قديم' ? 'نظام قديم' : (s.isNew === 'جديد' ? 'نظام جديد' : (s.registrationSystem || 'نظام جديد'))),
          safeCell(s.name || ''),
          safeCell(s.gender || ''),
          safeCell(s.nationalId || ''),
          safeCell(s.birthdate || ''),
          safeCell(s.phone1 || s.phone || ''),
          safeCell(s.phone2 || s.phone3 || ''),
          safeCell(s.email || ''),
          safeCell(s.school || ''),
          safeCell(s.priest || s.confessionFather || ''),
          safeCell(s.currentTerm || s.term || activeTerm),
          safeCell(s.originalBatchYear || s.batchYear || s.classGroup || ''),
          safeCell(s.studyBook || s.class || ''),
          safeCell(s.address || ''),
          safeCell(s.deaconRank || ''),
          safeCell(s.entryTerm || (String(s.enrolmentSeason || '') === 'second' ? 2 : 1)),
          safeCell(typeof Helpers?.passedBooksText === 'function' ? Helpers.passedBooksText(s) : '')
        ])
      : [];

    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!views'] = [{ rightToLeft: true }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'نموذج الدارسين');
    /* ورقة ثانية للشرح: الاستيراد يقرأ الورقة الأولى وحدها، فالشرح لا يزاحم البيانات */
    const guide = [
      ['العمود', 'مطلوب؟', 'القيمة المتوقعة', 'مثال'],
      ['كود الدارس', 'مطلوب', 'S ثم حرف ثم رقمين ثم حرفين ثم رقمين — لا يُولَّد تلقائيًا', 'SA26BC01'],
      ['اسم الدارس بالكامل', 'مطلوب', 'الاسم كما سيظهر في الشاشات والتقارير', 'دارس مثال'],
      ['رقم الهاتف', 'مطلوب للجديد', 'أرقام كما تُتصل', '01000000001'],
      ['البريد الإلكتروني', 'مطلوب للجديد', 'بريد صالح وفريد لكل دارس', 'student@example.com'],
      ['تاريخ الميلاد', 'اختياري', 'YYYY-MM-DD', '2006-04-12'],
      ['النوع', 'اختياري', 'ذكر أو أنثى', 'ذكر'],
      ['الرقم القومي', 'اختياري', '14 رقمًا بلا مسافات', ''],
      ['الترم', 'اختياري', 'اسم ترم معرَّف في تقويم الترمات', 'الترم الثاني'],
      ['دفعة التسجيل', 'مهم', 'سنة الدفعة بأربعة أرقام — منها تُحسب دورة الدارس', '2026'],
      ['الكتاب', 'مهم', 'كتاب البداية من كتب النظام — منه تُحسب دورة الدارس', 'الكتاب الثاني'],
      ['ترم الدخول', 'اختياري', '١ أو ٢: الترم الذي دخل فيه الدارس. الفارغ يعني ١', '1'],
      ['الكتب المجتازة', 'اختياري', 'أرقام الكتب التي اجتازها فعلًا قبل نظامنا، مثل 1,2. تُقرأ منها أيضًا «الأول» و«الثاني». الفارغ للدارس الجديد', '1,2'],
      ['الترتيب والأسماء', 'ثابت', 'لا تُضف عمودًا ولا تغيّر ترتيبها: الاستيراد يقرأ مواضع الأعمدة. «ترم الدخول» وحده اختياري وفي الآخر', '']
    ];
    const guideSheet = XLSX.utils.aoa_to_sheet(guide);
    guideSheet['!views'] = [{ rightToLeft: true }];
    guideSheet['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 52 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, guideSheet, 'شرح الأعمدة');
    XLSX.writeFile(wb, includeExisting ? `students_template_data_${Date.now()}.xlsx` : `students_template_empty_${Date.now()}.xlsx`);
    showToast(includeExisting ? '✅ تم تنزيل النموذج مع بيانات الدارسين الحاليين' : '✅ تم تنزيل نموذج Excel الفارغ');
  },

  _normalizeHeader(val) {
    return String(val ?? '').trim().replace(/\s+/g, ' ');
  },

  _parseExcelDate(val) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'number' && Number.isFinite(val) && val > 1000 && val < 100000) {
      const utcDays = Math.floor(val - 25569);
      const dt = new Date(utcDays * 86400 * 1000);
      return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
    }
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const dt = new Date(`${str}T00:00:00Z`);
      return Number.isNaN(dt.getTime()) ? null : str;
    }
    const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      const iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      const dt = new Date(`${iso}T00:00:00Z`);
      return Number.isNaN(dt.getTime()) ? null : iso;
    }
    return null;
  },

  parseAndValidateStudentExcel(arrayBuffer) {
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      return { validHeaders: false, headerError: 'ملف Excel لا يحتوي على أي ورقة عمل.', rows: [], errors: [], summary: {} };
    }
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[firstSheetName], { header: 1, defval: '' });
    if (!aoa.length) {
      return { validHeaders: false, headerError: 'ورقة العمل فارغة.', rows: [], errors: [], summary: {} };
    }

    const rawHeaders = aoa[0].map(h => this._normalizeHeader(h));
    if (rawHeaders.length < STUDENT_EXCEL_REQUIRED_COLUMNS.length) {
      return {
        validHeaders: false,
        headerError: `عدد الأعمدة (${rawHeaders.length}) أقل من المطلوب (${STUDENT_EXCEL_REQUIRED_COLUMNS.length}). استخدم نموذج بيانات الدارسين الموحد.`,
        rows: [], errors: [], summary: {}
      };
    }
    /* الأعمدة المطلوبة تُفحص بالترتيب؛ والاختياري في الذيل يُقرأ بالاسم لا بالموضع،
       فمن يضيف «الكتب المجتازة» وحده لا يُلزم بترتيب الذيل. */
    for (let i = 0; i < STUDENT_EXCEL_REQUIRED_COLUMNS.length; i++) {
      const expected = STUDENT_EXCEL_REQUIRED_COLUMNS[i];
      const actual = rawHeaders[i];
      if (!expected.aliases.includes(actual)) {
        return {
          validHeaders: false,
          headerError: `اختلاف في العمود رقم ${i + 1}: المتوقع "${expected.label}" لكن وُجد "${actual || 'فارغ'}". يجب الالتزام بترتيب وأسماء الأعمدة الثابتة.`,
          rows: [], errors: [], summary: {}
        };
      }
    }
    const optionalColumns = STUDENT_EXCEL_COLUMNS.filter(column => column.optional === true);
    const tailIndex = {};
    for (let i = STUDENT_EXCEL_REQUIRED_COLUMNS.length; i < rawHeaders.length; i++) {
      const actual = rawHeaders[i];
      if (!actual) continue;
      const match = optionalColumns.find(column => column.aliases.includes(actual));
      if (!match) {
        return {
          validHeaders: false,
          headerError: `عمود غير معروف في الموضع ${i + 1}: "${actual}". الأعمدة الاختيارية: ${optionalColumns.map(column => column.label).join('، ')}.`,
          rows: [], errors: [], summary: {}
        };
      }
      tailIndex[match.key] = i;
    }
    const tailCell = (row, key) => (tailIndex[key] === undefined ? '' : String(row[tailIndex[key]] ?? '').trim());

    const existingStudents = Array.isArray(AppData?.students) ? AppData.students : [];
    const byCode = new Map(existingStudents.map(s => [String(s.id || s.code || '').toUpperCase(), s]));
    const byEmail = new Map(existingStudents.filter(s => s.email).map(s => [String(s.email).toLowerCase(), String(s.id || s.code || '').toUpperCase()]));
    const seenCodes = new Map();
    const seenEmails = new Map();
    const allowedBooks = typeof SystemConfig?.books === 'function' ? SystemConfig.books() : STUDY_BOOKS;
    const validYears = new Set((typeof Helpers?.getBatchYears === 'function' ? Helpers.getBatchYears() : []).map(String));
    const knownTerms = new Set(['الترم الأول', 'الترم الثاني', ...(typeof TermPerformance?.catalog === 'function' ? TermPerformance.catalog().map(t => t.termLabel).filter(Boolean) : [])]);
    const todayIso = new Date().toISOString().slice(0, 10);

    const parsedRows = [];
    const errors = [];
    let totalRows = 0;
    let newCount = 0;
    let updateCount = 0;
    let duplicateCount = 0;
    let reviewCount = 0;
    let errorRowCount = 0;

    for (let rIdx = 1; rIdx < aoa.length; rIdx++) {
      const raw = aoa[rIdx];
      if (!Array.isArray(raw) || raw.every(cell => String(cell ?? '').trim() === '')) continue;
      totalRows++;
      const rowNum = rIdx + 1;
      const cell = colIdx => String(raw[colIdx] ?? '').trim();

      const code = cell(1).toUpperCase();
      const regSysRaw = cell(2);
      const name = cell(3);
      const gender = cell(4);
      const nationalId = cell(5).replace(/\s+/g, '');
      const birthdateRaw = raw[6];
      const phone1 = cell(7);
      const phone2 = cell(8);
      const email = cell(9).toLowerCase();
      const school = cell(10);
      const priest = cell(11);
      const term = cell(12);
      const batch = cell(13);
      const book = cell(14);
      const address = cell(15);
      const deaconRank = cell(16);
      const entryTerm = parseEntryTerm(tailCell(raw, 'entryTerm'));
      const passedBooksParsed = (typeof Helpers !== 'undefined' && typeof Helpers.parsePassedBooksList === 'function')
        ? Helpers.parsePassedBooksList(tailCell(raw, 'passedBooks'))
        : { books: [], numbers: [], error: '' };

      const rowErrors = [];
      const rowWarnings = [];
      const addErr = (field, reason) => rowErrors.push({ row: rowNum, code: code || '—', field, reason, type: 'error' });
      const addWarn = (field, reason) => rowWarnings.push({ row: rowNum, code: code || '—', field, reason, type: 'review' });

      if (!code) addErr('كود الدارس', 'كود الدارس مطلوب ولا يتم توليده تلقائياً عند الاستيراد.');
      else if (typeof CodeGenerator !== 'undefined' && !CodeGenerator.isValidStudentCode(code)) {
        addErr('كود الدارس', `صيغة الكود "${code}" غير صالحة.`);
      }

      let isDuplicate = false;
      if (code) {
        if (seenCodes.has(code)) {
          isDuplicate = true;
          duplicateCount++;
          addErr('كود الدارس', `كود مكرر داخل الملف (ظهر سابقاً في الصف ${seenCodes.get(code)}).`);
        } else {
          seenCodes.set(code, rowNum);
        }
      }

      const existing = code ? byCode.get(code) : null;
      const action = existing ? 'update' : 'create';

      if (!name) addErr('اسم الدارس بالكامل', 'اسم الدارس مطلوب.');
      if (gender && !['ذكر', 'أنثى'].includes(gender)) addErr('النوع', 'يجب أن يكون النوع "ذكر" أو "أنثى".');
      if (nationalId && !/^\d{14}$/.test(nationalId)) addErr('الرقم القومي', 'يجب أن يتكون الرقم القومي من 14 رقماً.');

      const birthdate = this._parseExcelDate(birthdateRaw);
      if (birthdateRaw !== '' && birthdateRaw !== null && birthdateRaw !== undefined) {
        if (!birthdate) addErr('تاريخ الميلاد', 'صيغة تاريخ الميلاد غير صالحة (استخدم YYYY-MM-DD).');
        else if (birthdate > todayIso) addErr('تاريخ الميلاد', 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.');
      }

      if (action === 'create' && !phone1) addErr('رقم الهاتف', 'رقم الهاتف مطلوب لإضافة دارس جديد.');
      if (action === 'create' && !email) addErr('البريد الإلكتروني', 'البريد الإلكتروني مطلوب لإضافة دارس جديد.');
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) addErr('البريد الإلكتروني', 'صيغة البريد الإلكتروني غير صحيحة.');
      if (email) {
        if (seenEmails.has(email)) {
          addErr('البريد الإلكتروني', `البريد الإلكتروني مكرر في الصف ${seenEmails.get(email)}.`);
        } else {
          seenEmails.set(email, rowNum);
        }
        const ownerCode = byEmail.get(email);
        if (ownerCode && ownerCode !== code) {
          addErr('البريد الإلكتروني', `البريد مستخدم بالفعل للدارس صاحب الكود ${ownerCode}.`);
        }
      }

      let isNew = '';
      if (regSysRaw) {
        if (['نظام جديد', 'جديد'].includes(regSysRaw)) isNew = 'جديد';
        else if (['نظام قديم', 'قديم'].includes(regSysRaw)) isNew = 'قديم';
        else addErr('نظام التسجيل', 'القيمة المسموحة: نظام جديد أو نظام قديم.');
      }

      if (book && !allowedBooks.includes(book)) {
        addErr('الكتاب', `الكتاب "${book}" غير مدرج في كتب النظام المعتمدة.`);
      }
      if (batch && (!/^\d{4}$/.test(batch) || (validYears.size && !validYears.has(batch)))) {
        addErr('دفعة التسجيل', `دفعة التسجيل "${batch}" غير صالحة.`);
      }
      /* الدورة تُحسب من الدفعة والكتاب، ونقصهما يُدخل الدارس بكتاب مفترض بلا أن يدري:
         الصف يمرّ، لكن يُعلَّم «يحتاج مراجعة» قبل التأكيد. */
      if (action === 'create' && !book) {
        addWarn('الكتاب', 'بلا كتاب بداية: سيُفترض «الكتاب الأول» وتُحسب دورته منه. اكتب كتابه الحقيقي.');
      }
      if (action === 'create' && !batch) {
        addWarn('دفعة التسجيل', 'بلا دفعة تسجيل: ستُكتب سنة الاستيراد الحالية، ودورة الدارس تُحسب من الدفعة.');
      }
      if (term && knownTerms.size && !knownTerms.has(term)) {
        addWarn('الترم', `الترم "${term}" غير مطابق لقائمة الترمات المعرّفة (يحتاج مراجعة).`);
      }
      if (entryTerm === null) {
        addErr('ترم الدخول', 'ترم الدخول يُكتب ١ أو ٢ (أو «الترم الأول» / «الترم الثاني»).');
      }
      if (passedBooksParsed.error) addErr('الكتب المجتازة', passedBooksParsed.error);
      if (deaconRank) {
        const validRanks = typeof Helpers?.getDeaconRanks === 'function'
          ? Helpers.getDeaconRanks(gender || existing?.gender || 'ذكر')
          : ['أبصالطس', 'أغنسطس', 'لم يتم الرسامة', 'غير مطلوب'];
        if (!validRanks.includes(deaconRank)) {
          addWarn('رتبة الشماسية', `الرتبة "${deaconRank}" غير معتادة للنوع المحدد.`);
        }
      }

      if (rowErrors.length) errorRowCount++;
      else if (action === 'create') newCount++;
      else updateCount++;

      if (rowWarnings.length && !rowErrors.length) reviewCount++;

      errors.push(...rowErrors, ...rowWarnings);

      parsedRows.push({
        rowNum,
        action,
        code,
        isDuplicate,
        valid: rowErrors.length === 0,
        needsReview: rowWarnings.length > 0,
        errors: rowErrors,
        warnings: rowWarnings,
        data: {
          code,
          isNew: isNew || existing?.isNew || 'جديد',
          name,
          gender: gender || existing?.gender || 'ذكر',
          nationalId,
          birthdate: birthdate || '',
          phone1,
          phone2,
          email,
          school,
          priest,
          currentTerm: term,
          entryTerm: entryTerm === null ? 1 : entryTerm,
          passedBooks: passedBooksParsed.books,
          batchYear: batch,
          book,
          address,
          deaconRank
        }
      });
    }

    return {
      validHeaders: true,
      rows: parsedRows,
      errors,
      summary: { totalRows, newCount, updateCount, errorRowCount, duplicateCount, reviewCount }
    };
  },

  openImportStudentsExcelDialog() {
    if (!this.canImportStudentsExcel()) {
      showToast('⚠️ لا تملك صلاحية استيراد بيانات الدارسين', 'error');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        showLoading('جارٍ فحص ملف Excel...');
        const buffer = await file.arrayBuffer();
        if (typeof XLSX === 'undefined' && typeof LazyLibs !== 'undefined') await LazyLibs.load('xlsx');
        const analysis = this.parseAndValidateStudentExcel(buffer);
        hideLoading();
        if (!analysis.validHeaders) {
          showModal(`
            <h3>❌ تعذر قبول ملف Excel</h3>
            <div class="info-msg" style="border-right-color:var(--danger)">${Helpers.escapeHtml(analysis.headerError)}</div>
            <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">إغلاق</button></div>
          `);
          return;
        }
        this._pendingExcelImport = { ...analysis, fileName: file.name };
        this.showExcelImportPreviewModal();
      } catch (e) {
        hideLoading();
        showToast('❌ تعذر قراءة ملف Excel', 'error');
      }
    };
    input.click();
  },

  showExcelImportPreviewModal() {
    const pending = this._pendingExcelImport;
    if (!pending) return;
    const s = pending.summary;
    const issuesRows = pending.errors.slice(0, 60).map(err => `
      <tr>
        <td>${err.row}</td>
        <td><code>${Helpers.escapeHtml(err.code)}</code></td>
        <td>${Helpers.escapeHtml(err.field)}</td>
        <td>${Helpers.escapeHtml(err.reason)}</td>
        <td>${err.type === 'error' ? '<span class="badge badge-danger">خطأ</span>' : '<span class="badge badge-warning">مراجعة</span>'}</td>
      </tr>
    `).join('');

    const canProceed = (s.newCount + s.updateCount) > 0;
    showModal(`
      <h3>📊 معاينة استيراد بيانات الدارسين من Excel</h3>
      <div class="info-msg"><strong>الملف:</strong> ${Helpers.escapeHtml(pending.fileName)} • لن يتم رفع الصفوف التي تحتوي على أخطاء، ولن يُحذف أي دارس أو سجل حضور/درجات/نوتة.</div>
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${s.totalRows}</div><div class="lbl">إجمالي الصفوف</div></div>
        <div class="stat-card"><div class="num">${s.newCount}</div><div class="lbl">دارسون جدد</div></div>
        <div class="stat-card"><div class="num">${s.updateCount}</div><div class="lbl">تحديث حاليين</div></div>
        <div class="stat-card"><div class="num">${s.errorRowCount}</div><div class="lbl">صفوف بها أخطاء</div></div>
        <div class="stat-card"><div class="num">${s.duplicateCount}</div><div class="lbl">صفوف مكررة</div></div>
        <div class="stat-card"><div class="num">${s.reviewCount}</div><div class="lbl">تحتاج مراجعة</div></div>
      </div>
      <div class="form-section mt-2">
        <div class="section-header">⚙️ وضع الاستيراد</div>
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
          <input type="radio" name="excelImportMode" value="add_and_update" checked>
          <span>إضافة الدارسين الجدد وتحديث بيانات الدارسين المطابقين (وفق كود الدارس)</span>
        </label>
        <label style="display:flex;gap:8px;align-items:center;">
          <input type="radio" name="excelImportMode" value="add_only">
          <span>إضافة الدارسين الجدد فقط (تجاوز المطابقين)</span>
        </label>
      </div>
      ${pending.errors.length ? `
        <h4 class="mt-2">تفاصيل الأخطاء والملاحظات (${pending.errors.length})</h4>
        <div class="table-wrap" style="max-height:220px;overflow:auto;">
          <table><thead><tr><th>الصف</th><th>الكود</th><th>الحقل</th><th>السبب</th><th>النوع</th></tr></thead><tbody>${issuesRows}</tbody></table>
        </div>` : '<div class="info-msg">✅ جميع الصفوف سليمة وجاهزة للاستيراد.</div>'}
      <div class="modal-actions">
        <button class="btn btn-outline" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-gold" ${canProceed ? '' : 'disabled'} onclick="BackupRestore.executeStudentExcelImport()">🚀 تأكيد الاستيراد</button>
      </div>
    `, 'lg');
  },

  _buildAllowedStudentUpdates(d, existing = {}) {
    const out = {};
    Object.entries({
      name: d.name,
      isNew: d.isNew,
      gender: d.gender,
      nationalId: d.nationalId,
      birthdate: d.birthdate,
      phone1: d.phone1,
      phone2: d.phone2,
      email: d.email,
      school: d.school,
      priest: d.priest,
      currentTerm: d.currentTerm,
      address: d.address,
      deaconRank: d.deaconRank
    }).forEach(([k, v]) => {
      if (v !== '' && v !== undefined && v !== null) out[k] = v;
    });
    /* ثلاثية الدخول (السنة، الترم، الكتاب) هي مرساة الموضع. تُكتب أول مرة،
       ويُصحّحها الاستيراد بعد ذلك ما دام الدارس بلا سجل ترم معتمد — أي قبل أن
       تصير النتائج هي الحكم. بعدها لا يمسّها الاستيراد. */
    /* التصحيح مشروط بإثبات عدم وجود سجل: بلا الدالة لا نُعيد تثبيت مرساة أحد */
    const canCheckRecord = typeof Helpers !== 'undefined' && typeof Helpers.hasApprovedTermRecord === 'function';
    const reanchor = canCheckRecord && !Helpers.hasApprovedTermRecord(existing);
    if (d.batchYear) {
      out.batchYear = d.batchYear;
      out.classGroup = d.batchYear;
      if (!existing.originalBatchYear || reanchor) out.originalBatchYear = d.batchYear;
      /* دفعة التسجيل تُكتب مرة واحدة، إلا لتصحيح مرساة دارس بلا سجل */
      if (!existing.enrolmentBatch || reanchor) out.enrolmentBatch = d.batchYear;
    }
    if (d.book) {
      out.studyBook = d.book;
      out.class = d.book;
      /* عمود «الكتاب» في الملف هو كتاب البداية: منه تُحسب دورة الدارس */
      if (!existing.entryBook || reanchor) {
        out.entryBook = d.book;
        out.entryPosition = entryPositionFor(d.book, d.batchYear || existing.batchYear || existing.classGroup);
        out.entryBookSource = 'import';
      }
    }
    if (d.entryTerm === 1 || d.entryTerm === 2) {
      out.entryTerm = d.entryTerm;
      if (!existing.enrolmentSeason || reanchor) out.enrolmentSeason = d.entryTerm === 2 ? 'second' : 'first';
    }
    /* الكتب المجتازة تُكتب في الحقل القائم priorApprovedBooks بشكله نفسه:
       {book, state, source, recordedAt} — لا حقل موازٍ. */
    if (Array.isArray(d.passedBooks) && d.passedBooks.length) {
      if (!Array.isArray(existing.priorApprovedBooks) || !existing.priorApprovedBooks.length || reanchor) {
        const state = (typeof PRIOR_APPROVAL !== 'undefined' && PRIOR_APPROVAL.state) || 'معتمدة سابقاً';
        const at = new Date().toISOString();
        out.priorApprovedBooks = d.passedBooks.map(book => ({
          book, state, source: 'import', recordedBy: State?.currentUser?.data?.name || 'استيراد Excel', recordedAt: at
        }));
      }
    }
    // حظر أي حقول صلاحيات أو سجلات أكاديمية
    FORBIDDEN_IMPORT_KEYS.forEach(k => { delete out[k]; });
    return out;
  },

  async executeStudentExcelImport() {
    if (!this.canImportStudentsExcel()) {
      showToast('⚠️ لا تملك صلاحية استيراد الدارسين', 'error');
      return null;
    }
    const pending = this._pendingExcelImport;
    if (!pending) return null;
    const mode = document.querySelector('input[name="excelImportMode"]:checked')?.value || 'add_and_update';

    const report = { added: 0, updated: 0, skipped: 0, failed: 0, errors: [] };
    const validRows = pending.rows.filter(r => r.valid);
    report.skipped += pending.rows.length - validRows.length;

    const toCreate = validRows.filter(r => r.action === 'create');
    const toUpdate = mode === 'add_and_update' ? validRows.filter(r => r.action === 'update') : [];
    if (mode === 'add_only') report.skipped += validRows.filter(r => r.action === 'update').length;

    try {
      const existingCodes = await DB.getAllCodes();
      for (let i = 0; i < toCreate.length; i++) {
        const row = toCreate[i];
        showLoading(`جارٍ إضافة الدارسين الجدد: ${i + 1} / ${toCreate.length}`);
        if (existingCodes.has(row.code)) {
          report.failed++;
          report.errors.push({ row: row.rowNum, code: row.code, reason: 'الكود مستخدم بالفعل في قاعدة البيانات.' });
          continue;
        }
        const d = row.data;
        const allowed = this._buildAllowedStudentUpdates(d);
        const trainingYear = Helpers.getTrainingYears()[0] || 'السنة الأولى';
        const studyBook = allowed.studyBook || Helpers.getStudyBooks()[0] || 'الكتاب الأول';
        const batchYear = allowed.batchYear || String(new Date().getFullYear());
        const profile = {
          id: row.code,
          code: row.code,
          type: d.isNew || 'جديد',
          status: 'نشط',
          trainingYear,
          academicYear: trainingYear,
          studyBook,
          class: studyBook,
          batchYear,
          classGroup: batchYear,
          enrolmentBatch: batchYear,
          /* فصل الدخول من الملف لا من تاريخ اليوم: دفعة 2023 تُسجَّل بفصلها هي */
          enrolmentSeason: (allowed.entryTerm || d.entryTerm) === 2 ? 'second' : 'first',
          entryTerm: (allowed.entryTerm || d.entryTerm) === 2 ? 2 : 1,
          entryBook: studyBook,
          entryPosition: entryPositionFor(studyBook, batchYear),
          entryBookSource: 'import',
          completedBooks: [],
          enrollmentDate: new Date().toISOString(),
          academicRegistrations: [{
            id: createAcademicRecordId('registration'), type: 'registration', studentId: row.code,
            trainingYear, studyBook, batchYear, status: 'نشط', createdAt: new Date().toISOString()
          }],
          bookAttempts: [{
            id: createAcademicRecordId('book-attempt'), type: 'book-attempt', studentId: row.code,
            trainingYear, studyBook, attemptNumber: 1, status: 'جارية', createdAt: new Date().toISOString()
          }],
          academicRecords: [{
            id: createAcademicRecordId('history'), type: 'enrollment', label: 'استيراد من Excel', createdAt: new Date().toISOString()
          }],
          addedByName: State.currentUser?.data?.name || 'استيراد Excel',
          addedAt: new Date().toISOString(),
          ...allowed
        };
        try {
          const created = await AccountProvisioning.createAccount({
            accountType: 'student',
            name: d.name,
            email: d.email,
            profileId: row.code,
            profile
          });
          profile.uid = created.uid;
          profile.active = true;
          profile.accountStatus = 'active';
          AppData.students.push(profile);
          existingCodes.add(row.code);
          report.added++;
        } catch (err) {
          report.failed++;
          report.errors.push({
            row: row.rowNum,
            code: row.code,
            reason: Helpers.safeErrorMessage(err, 'فشل إنشاء سجل الدارس')
          });
        }
      }

      for (let i = 0; i < toUpdate.length; i += 200) {
        const chunk = toUpdate.slice(i, i + 200);
        showLoading(`جارٍ تحديث الدارسين: ${Math.min(i + chunk.length, toUpdate.length)} / ${toUpdate.length}`);
        try {
          const batch = writeBatch(db);
          chunk.forEach(row => {
            const existing = AppData.students.find(s => String(s.id || s.code).toUpperCase() === row.code) || {};
            const allowed = this._buildAllowedStudentUpdates(row.data, existing);
            batch.update(doc(db, COLLECTIONS.STUDENTS, row.code), { ...allowed, updatedAt: serverTimestamp() });
          });
          await batch.commit();
          chunk.forEach(row => {
            const existing = AppData.students.find(s => String(s.id || s.code).toUpperCase() === row.code);
            if (existing) Object.assign(existing, this._buildAllowedStudentUpdates(row.data, existing));
            report.updated++;
          });
        } catch (_batchErr) {
          for (const row of chunk) {
            try {
              const existing = AppData.students.find(s => String(s.id || s.code).toUpperCase() === row.code) || {};
              const allowed = this._buildAllowedStudentUpdates(row.data, existing);
              await updateDoc(doc(db, COLLECTIONS.STUDENTS, row.code), { ...allowed, updatedAt: serverTimestamp() });
              if (existing.id) Object.assign(existing, allowed);
              report.updated++;
            } catch (err) {
              report.failed++;
              report.errors.push({
                row: row.rowNum,
                code: row.code,
                reason: Helpers.safeErrorMessage(err, 'تعذر تحديث السجل')
              });
            }
          }
        }
      }

      DB._cacheSet(DB.KEYS.STUDENTS, AppData.students);
      await DB.addLog({
        action: 'استيراد بيانات الدارسين من Excel',
        details: `إضافة: ${report.added} • تحديث: ${report.updated} • تجاوز: ${report.skipped} • فشل: ${report.failed}`
      }).catch(() => {});

      this.showExcelImportResultModal(report);
      if (typeof renderApp === 'function') renderApp();
      return report;
    } finally {
      hideLoading();
    }
  },

  showExcelImportResultModal(report) {
    const errHtml = report.errors.length
      ? `<div class="table-wrap mt-2" style="max-height:220px;overflow:auto;"><table><thead><tr><th>الصف</th><th>كود الدارس</th><th>السبب</th></tr></thead><tbody>${report.errors.map(e => `<tr><td>${e.row}</td><td><code>${Helpers.escapeHtml(e.code)}</code></td><td>${Helpers.escapeHtml(e.reason)}</td></tr>`).join('')}</tbody></table></div>`
      : '';
    showModal(`
      <h3>${report.failed ? '⚠️ اكتمل الاستيراد مع وجود أخطاء' : '✅ تم استيراد بيانات الدارسين بنجاح'}</h3>
      <div class="stats-grid">
        <div class="stat-card"><div class="num">${report.added}</div><div class="lbl">تمت إضافتهم</div></div>
        <div class="stat-card"><div class="num">${report.updated}</div><div class="lbl">تم تحديثهم</div></div>
        <div class="stat-card"><div class="num">${report.skipped}</div><div class="lbl">تم تجاوزهم</div></div>
        <div class="stat-card"><div class="num">${report.failed}</div><div class="lbl">فشلوا</div></div>
      </div>
      ${errHtml}
      <div class="modal-actions"><button class="btn btn-primary" onclick="closeModal()">إغلاق</button></div>
    `, 'lg');
  }
};
