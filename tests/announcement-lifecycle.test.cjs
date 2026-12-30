/* دورة حياة المنشور: مسودة، منشور، متوقف مؤقتًا، منتهٍ، مؤرشف — وكل إجراء مسجّل بسببه وفاعله.
   كل السجلات هنا تركيبية للاختبار فقط. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(workspace, rel), 'utf8');

function createContext() {
  const sandbox = { console, setTimeout, clearTimeout, showToast() {}, showLoading() {}, hideLoading() {} };
  sandbox.window = sandbox;
  sandbox.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  vm.createContext(sandbox);
  ['public/js/core/constants.js', 'public/js/core/system-config.js', 'public/js/utils/helpers.js',
   'public/js/services/notification-task-center.service.js']
    .forEach(file => vm.runInContext(read(file), sandbox, { filename: file }));
  vm.runInContext(`
    globalThis.AppData = {
      students: [
        { id: 'S1', uid: 'uid_s1', name: 'مارك', batchYear: '2026', classGroup: '2026', studyBook: 'الكتاب الأول' },
        { id: 'S2', uid: 'uid_s2', name: 'مينا', batchYear: '2025', classGroup: '2025', studyBook: 'الكتاب الثاني' }
      ],
      servants: [{ id: 'V1', uid: 'uid_v1', name: 'أ/ بطرس', classGroups: ['2026'], role: 'servant' }],
      admins: [{ id: 'M1', uid: 'uid_m1', name: 'أ/ بولس', role: 'service_manager' }],
      priests: [{ id: 'P1', uid: 'uid_p1', name: 'أبونا يوحنا', role: 'priest' }],
      announcements: [], notifications: [], tasks: [], taskRecipients: [],
      sensitiveAuditLogs: [],
      getStaffDirectory() { return [...this.servants, ...this.admins, ...this.priests]; }
    };
    globalThis.State = { currentUser: null, activeTab: {} };
    Helpers.isDeveloper = u => u?.role === 'developer' || u?.role === 'dev';
    Helpers.isFatherPriest = d => d?.role === 'priest';
    Helpers.isServiceManager = d => d?.role === 'service_manager';
    Helpers.getServantClassGroups = d => Array.isArray(d?.classGroups) ? d.classGroups : [];
    globalThis.manager = { type: 'admin', role: 'service_manager', data: AppData.admins[0] };
    globalThis.priest = { type: 'admin', role: 'priest', data: AppData.priests[0] };
    globalThis.servant = { type: 'servant', role: 'servant', data: AppData.servants[0] };
    globalThis.student = { type: 'student', role: 'student', data: AppData.students[0] };
    globalThis.publishPost = () => {
      const draft = NotificationTaskCenter.createAnnouncementDraft(manager, {
        title: 'موعد تسليم النوتة الروحية', body: 'يرجى تسليم النوتة الشهرية في الموعد المحدد.',
        audienceType: 'batch', audienceScope: { audienceType: 'batch', batchYears: ['2026'] }
      });
      NotificationTaskCenter.publishAnnouncement(manager, draft.id);
      return draft;
    };
  `, sandbox);
  return sandbox;
}

const run = (ctx, code) => vm.runInContext(code, ctx);
const call = (ctx, code) => run(ctx, code);

test('a paused post stops showing to the audience, keeps itself and the notifications already sent', () => {
  const ctx = createContext();
  const paused = call(ctx, `(() => { const post = publishPost(); const before = AppData.notifications.length;
    NotificationTaskCenter.pauseAnnouncement(manager, post.id, 'تأجيل التسليم أسبوعًا');
    return { status: post.status, visible: NotificationTaskCenter.isAnnouncementVisibleToUser(post, student), notifications: AppData.notifications.length, before, count: AppData.announcements.length }; })()`);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.visible, false, 'المتوقف مؤقتًا لا يظهر للمستهدف');
  assert.equal(paused.notifications, paused.before, 'الإيقاف لا يحذف إشعارات من شاهده');
  assert.equal(paused.count, 1, 'الإيقاف لا يحذف المنشور');

  const resumed = call(ctx, `(() => { const post = AppData.announcements[0];
    NotificationTaskCenter.resumeAnnouncement(manager, post.id, 'انتهى التأجيل');
    return { status: post.status, visible: NotificationTaskCenter.isAnnouncementVisibleToUser(post, student) }; })()`);
  assert.equal(resumed.status, 'published');
  assert.equal(resumed.visible, true);
});

test('every action needs a written reason and is recorded with actor, time and reason', () => {
  const ctx = createContext();
  const outcome = call(ctx, `(() => { const post = publishPost();
    let refused = '';
    try { NotificationTaskCenter.pauseAnnouncement(manager, post.id, '   '); } catch (err) { refused = err.message; }
    NotificationTaskCenter.pauseAnnouncement(manager, post.id, 'الموعد تغيّر');
    const entry = post.editHistory[post.editHistory.length - 1];
    const log = AppData.sensitiveAuditLogs[0];
    return { refused, action: entry.action, reason: entry.reason, actor: entry.actorName, at: entry.at, logAction: log.action, logReason: log.reason }; })()`);
  assert.match(outcome.refused, /سبب الإجراء مطلوب/);
  assert.equal(outcome.action, 'pause');
  assert.equal(outcome.reason, 'الموعد تغيّر');
  assert.equal(outcome.actor, 'أ/ بولس');
  assert.ok(outcome.at, 'وقت الإجراء محفوظ');
  assert.equal(outcome.logReason, 'الموعد تغيّر', 'السجل التدقيقي يحمل السبب');
});

test('editing keeps the old and the new content, and is refused once the post is ended', () => {
  const ctx = createContext();
  const edit = call(ctx, `(() => { const post = publishPost();
    NotificationTaskCenter.editAnnouncement(manager, post.id, { title: 'موعد تسليم النوتة (معدّل)', body: 'التسليم يوم الجمعة.' }, 'تصحيح الموعد');
    const entry = post.editHistory[post.editHistory.length - 1];
    return { title: post.title, before: entry.before.title, after: entry.after.title, reason: entry.reason }; })()`);
  assert.equal(edit.title, 'موعد تسليم النوتة (معدّل)');
  assert.equal(edit.before, 'موعد تسليم النوتة الروحية');
  assert.equal(edit.after, 'موعد تسليم النوتة (معدّل)');
  assert.equal(edit.reason, 'تصحيح الموعد');

  const refused = call(ctx, `(() => { const post = AppData.announcements[0];
    NotificationTaskCenter.endAnnouncement(manager, post.id, 'انتهى موعده');
    try { NotificationTaskCenter.editAnnouncement(manager, post.id, { title: 'محاولة' }, 'لاحقًا'); return 'no-error'; }
    catch (err) { return err.message; } })()`);
  assert.match(refused, /منتهٍ أو مؤرشف/);
});

test('ending closes the display and keeps the post in the archive; only an authorised role can reactivate it', () => {
  const ctx = createContext();
  const ended = call(ctx, `(() => { const post = publishPost();
    NotificationTaskCenter.endAnnouncement(manager, post.id, 'انتهى الموعد');
    return { status: post.status, endedAt: Boolean(post.endedAt), visible: NotificationTaskCenter.isAnnouncementVisibleToUser(post, student), stillThere: AppData.announcements.length }; })()`);
  assert.equal(ended.status, 'ended');
  assert.ok(ended.endedAt);
  assert.equal(ended.visible, false);
  assert.equal(ended.stillThere, 1, 'المنشور المنتهي يبقى في الأرشيف');

  const servantRefused = call(ctx, `(() => { const post = AppData.announcements[0];
    try { NotificationTaskCenter.restoreAnnouncement(servant, post.id, 'أرجو إعادته'); return 'no-error'; }
    catch (err) { return err.message; } })()`);
  assert.match(servantRefused, /إجراء مخوّل/);

  const priestAllowed = call(ctx, `(() => { const post = AppData.announcements[0];
    NotificationTaskCenter.restoreAnnouncement(priest, post.id, 'يُعاد للعرض بأمر الأب الكاهن');
    return { status: post.status, visible: NotificationTaskCenter.isAnnouncementVisibleToUser(post, student), lastAction: post.editHistory[post.editHistory.length - 1].action }; })()`);
  assert.equal(priestAllowed.status, 'published');
  assert.equal(priestAllowed.visible, true);
  assert.equal(priestAllowed.lastAction, 'restore');
});

test('a student cannot touch a post, and a servant cannot edit an administrative one', () => {
  const ctx = createContext();
  const studentAttempt = call(ctx, `(() => { const post = publishPost();
    try { NotificationTaskCenter.pauseAnnouncement(student, post.id, 'لا يعنيني'); return 'no-error'; }
    catch (err) { return err.message; } })()`);
  assert.match(studentAttempt, /غير مصرح/);

  const servantAttempt = call(ctx, `(() => { const post = AppData.announcements[0];
    try { NotificationTaskCenter.editAnnouncement(servant, post.id, { title: 'تعديل خادم' }, 'محاولة'); return 'no-error'; }
    catch (err) { return err.message; } })()`);
  assert.match(servantAttempt, /غير مصرح/);
  assert.equal(call(ctx, `AppData.announcements[0].title`), 'موعد تسليم النوتة الروحية');
});

test('task actions close the task without deleting a recipient\'s completion record', () => {
  const ctx = createContext();
  const result = call(ctx, `(() => {
    const { task, recipients } = NotificationTaskCenter.createTask(manager, {
      title: 'تسليم النوتة', requiredActionType: 'spiritual_note', targetUids: ['uid_s1', 'uid_s2'], publishNow: true
    });
    NotificationTaskCenter.completeTaskByAction(task.id, 'uid_s1', { actionType: 'spiritual_note', refId: 'note_1' });
    NotificationTaskCenter.taskAction(manager, task.id, 'pause', 'انتظار تعليمات');
    const pausedStatus = task.status;
    NotificationTaskCenter.taskAction(manager, task.id, 'resume', 'استكمال');
    let refused = '';
    try { NotificationTaskCenter.taskAction(manager, task.id, 'cancel', '  '); } catch (err) { refused = err.message; }
    NotificationTaskCenter.taskAction(manager, task.id, 'end', 'انتهى الموسم');
    const kept = AppData.taskRecipients.filter(rec => rec.taskId === task.id);
    const done = kept.filter(rec => rec.status === 'completed');
    return { pausedStatus, status: task.status, kept: kept.length, done: done.length, proof: done[0] && done[0].actionProof.refId, refused, log: AppData.sensitiveAuditLogs.length }; })()`);
  assert.equal(result.pausedStatus, 'paused');
  assert.equal(result.status, 'ended');
  assert.equal(result.kept, 2, 'سجلات المستهدفين تبقى');
  assert.equal(result.done, 1, 'من أنجز يبقى إنجازه');
  assert.equal(result.proof, 'note_1');
  assert.match(result.refused, /سبب الإجراء مطلوب/);
  assert.ok(result.log >= 3, 'كل إجراء مهمة يُسجَّل');
});

test('the management screen offers the lifecycle actions and the status labels', () => {
  const ctx = createContext();
  const html = call(ctx, `(() => { publishPost(); const post = AppData.announcements[0];
    NotificationTaskCenter.pauseAnnouncement(manager, post.id, 'تأجيل');
    return NotificationTaskCenter.renderManagementView(manager); })()`);
  for (const label of ['مسودة', 'منشور', 'متوقف مؤقتًا', 'منتهٍ', 'مؤرشف']) {
    assert.ok(call(ctx, 'JSON.stringify(NotificationTaskCenter.ANNOUNCEMENT_STATUS_LABELS)').includes(label), `حالة مفقودة: ${label}`);
  }
  assert.match(html, /openActionDialog\(/);
  assert.match(html, /openEditDialog\(/);
  assert.match(html, /استئناف/);
  assert.match(html, /الإنهاء يغلق العرض ويبقى المنشور في الأرشيف/);
});
