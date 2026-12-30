/* قاعدة ضد تكرار غلط «الكتابة في الذاكرة»: كل مسار كتابة يمر من هنا بريفريش.
   يشغّل التطبيق والمحاكي، ينشئ البيانات، يعيد تحميل الصفحة، ويتأكد أنها لسه موجودة.
   الاستخدام: E2E_FS_PORT=8089 node tests/e2e/persistence.mjs
   يحتاج محاكي Firestore عاملًا على المنفذ (نفس شرط بقية اختبارات e2e). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from './server.mjs';
import { launchChrome, cdpSession, openIsolatedPage } from './cdp.mjs';
import { startAuthStub } from './auth-stub.mjs';
import { seed, ACCOUNTS } from './seed.mjs';
import { loginAs } from './journeys.mjs';

const firestorePort = Number(process.env.E2E_FS_PORT || 8089);
const authPort = Number(process.env.E2E_AUTH_PORT || 9099);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`); };

await seed();
/* نفس سبب test-all.mjs: URL.pathname على ويندوز مسار مشوّه، فالسيرفر مايلاقيش public */
const { server, port } = await startStaticServer(path.dirname(fileURLToPath(new URL('../../public/index.html', import.meta.url))));
let authStub = null;
try { authStub = await startAuthStub(authPort); } catch (_) { authStub = null; }
const chrome = await launchChrome({});
const cdp = cdpSession(chrome.ws);
const url = `http://127.0.0.1:${port}/index.html?emu=1&fs=${firestorePort}`;
const boot = async () => {
  const page = await openIsolatedPage(cdp, url);
  await page.waitFor("document.body && document.body.innerText.includes('إعداد الخدام') && typeof State === 'object'", { timeout: 30000, label: 'boot' });
  await sleep(3200);
  return page;
};

try {
  /* ١) مهمة: تُنشأ، تُقرأ بعد إعادة التحميل، والإشعار يُحفظ معها */
  let page = await boot();
  await loginAs(page, ACCOUNTS.amin);
  await sleep(2400);
  const created = await page.evaluate(`(async () => {
    const made = NotificationTaskCenter.createTask(State.currentUser, {
      title: 'اختبار الاستمرارية', description: 'مهمة تُقرأ بعد الريفريش',
      requiredActionType: 'acknowledgement', targetUids: ['uid_student_e2e_test'], publishNow: true
    });
    try { await made.write; return { ok: true, id: made.task.id, notifs: made.notifications.length }; }
    catch (e) { return { ok: false, error: e.message }; }
  })()`);
  check('المهمة تُكتب في Firestore', created.ok === true, created.error || `إشعارات: ${created.notifs}`);
  await page.close();

  page = await boot();
  await loginAs(page, ACCOUNTS.student);
  await sleep(3000);
  const afterReload = await page.evaluate(`(async () => {
    const uid = String(State.currentUser?.data?.uid || '');
    const mine = (AppData.tasks || []).filter(task => (task.targetUids || []).map(String).includes(uid));
    const notif = (AppData.notifications || []).filter(n => n.entityType === 'task');
    return { tasks: mine.length, notifs: notif.length };
  })()`);
  check('المهمة تبقى بعد الريفريش', afterReload.tasks >= 1, `${afterReload.tasks} مهمة`);
  check('إشعار المهمة محفوظ ويُقرأ بعد الريفريش', afterReload.notifs >= 1, `${afterReload.notifs} إشعار`);
  await page.close();

  /* ٢) إعلان: يُنشر ويُقرأ بعد إعادة التحميل */
  page = await boot();
  await loginAs(page, ACCOUNTS.amin);
  await sleep(2400);
  const published = await page.evaluate(`(async () => {
    const draft = NotificationTaskCenter.createAnnouncementDraft(State.currentUser, {
      title: 'إعلان الاستمرارية', body: 'يجب أن يبقى بعد الريفريش',
      audienceType: 'students', audienceScope: { audienceType: 'students' }
    });
    await new Promise(r => setTimeout(r, 1200));
    const res = NotificationTaskCenter.publishAnnouncement(State.currentUser, draft.id);
    if (res && res.write) await res.write;
    return { ok: true, id: draft.id };
  })()`);
  check('الإعلان يُنشر', published.ok === true);
  await page.close();

  page = await boot();
  await loginAs(page, ACCOUNTS.student);
  await sleep(3000);
  const seen = await page.evaluate(`(async () => ({
    announcements: (AppData.announcements || []).filter(a => a.title === 'إعلان الاستمرارية').length,
    notifs: (AppData.notifications || []).filter(n => n.entityType === 'announcement').length
  }))()`);
  check('الإعلان يبقى بعد الريفريش', seen.announcements >= 1, `${seen.announcements}`);
  check('إشعار الإعلان محفوظ', seen.notifs >= 1, `${seen.notifs}`);
  await page.close();

  /* ٣) طلب تعديل إعداد: إشعاره محفوظ */
  page = await boot();
  await loginAs(page, ACCOUNTS.asst);
  await sleep(2400);
  const proposed = await page.evaluate(`(async () => {
    try { const d = await SettingsDraft.propose({ key: 'totalWeeks', value: 16, reason: 'اختبار الاستمرارية' }); return { ok: true, id: d.id }; }
    catch (e) { return { ok: false, error: e.message }; }
  })()`);
  check('طلب تعديل الإعداد يُنشأ', proposed.ok === true, proposed.error || '');
  await page.close();

  page = await boot();
  await loginAs(page, ACCOUNTS.amin);
  await sleep(3000);
  const queueNotif = await page.evaluate(`(async () => ({
    drafts: (AppData.settingsDrafts || []).length,
    notifs: (AppData.notifications || []).filter(n => n.entityType === 'settingsDraft').length
  }))()`);
  check('طلب الإعداد يبقى بعد الريفريش', queueNotif.drafts >= 1, `${queueNotif.drafts}`);
  check('إشعار طلب الإعداد محفوظ', queueNotif.notifs >= 1, `${queueNotif.notifs}`);
  await page.close();
} catch (error) {
  check('تشغيل السيناريو', false, error.message);
} finally {
  try { chrome.child.kill('SIGKILL'); } catch (_) {}
  try { authStub?.server.close(); } catch (_) {}
  server.close();
}

const failed = results.filter(item => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} يعدّي`);
process.exit(failed.length ? 1 : 0);
