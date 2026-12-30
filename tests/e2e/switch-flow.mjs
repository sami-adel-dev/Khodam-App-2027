/* رحلة تبديل قاعدة Firebase كاملة، على التطبيق والمحاكي: فحص الجهوزية،
   رفض الحفظ بلا تأكيد، رفض كلمة المرور الغلط، التبديل الفعلي، ثم الرجوع من
   شاشة الدخول وسجل التدقيق بعد أول جلسة ناجحة.

   تعمل على صفحة داخلة بحساب مطور. كل خطوة تقيس شيئًا يُقرأ: نص على الشاشة،
   أو مستند في القاعدة، أو مشروع التطبيق الفعّال بعد إعادة التحميل. */
import { readCollection, ACCOUNTS } from './seed.mjs';
import { loginAs, gotoLogin } from './journeys.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export const SECOND_PROJECT = 'khodam-e2e-second';

/* إعداد المشروع الثاني: نفس مفاتيح المشروع الحالي، ومعرّف مختلف. المحاكي
   يخدم أي معرّف، فالقاعدة الثانية تبدأ فاضية كما تبدأ قاعدة جديدة حقيقية. */
function secondProjectConfig() {
  const base = (typeof globalThis !== 'undefined' && globalThis.__E2E_BASE_CONFIG) || {};
  return {
    apiKey: base.apiKey || 'e2e-api-key',
    authDomain: `${SECOND_PROJECT}.firebaseapp.com`,
    projectId: SECOND_PROJECT,
    appId: base.appId || '1:0:web:e2e',
    storageBucket: `${SECOND_PROJECT}.firebasestorage.app`,
    messagingSenderId: base.messagingSenderId || '0'
  };
}

export async function runDatabaseSwitchJourney({ page, log = () => {} }) {
  const steps = [];
  const record = (step, detail) => { steps.push({ step, ok: true, detail }); log(`# ok ${step}`); };

  /* ── الإعداد: فتح لوحة المطور على تبويب الإعدادات التقنية ── */
  await page.evaluate("State.setTab('developer_panel')");
  await sleep(1000);
  await page.evaluate("State.setDashTab('developer_tab','configuration')");
  await sleep(2000);
  const opened = await page.evaluate("Boolean(document.getElementById('devProbeProjectId'))");
  if (!opened) throw new Error('لوحة المطور لم تفتح: لا حقول إعداد المشروع');
  record('١ · لوحة المطور تفتح على الإعدادات التقنية');

  const liveProject = await page.evaluate("String((window.firebaseConfig || {}).projectId || '')");
  if (!liveProject) throw new Error('التطبيق لا يعرّف مشروعه الفعّال');

  /* ── ٢. فحص الجهوزية لمشروع ثانٍ فاضي ── */
  const config = secondProjectConfig();
  await page.evaluate(`(function(){
    const values = ${JSON.stringify(config)};
    Object.entries({
      devProbeProjectId: values.projectId,
      devProbeApiKey: values.apiKey,
      devProbeAuthDomain: values.authDomain,
      devProbeAppId: values.appId,
      devProbeStorageBucket: values.storageBucket,
      devProbeMessagingSenderId: values.messagingSenderId
    }).forEach(([id, value]) => { const el = document.getElementById(id); if (el) el.value = value; });
    document.getElementById('devProbeConfirm1').value = '';
    document.getElementById('devProbeConfirm2').value = '';
  })()`);
  const readiness = await page.evaluate("(async () => { const r = await DeveloperPanel.checkReadiness(); return { ok: r.ok, level: r.level, items: r.items.map(i => i.key + '=' + i.status) }; })()");
  if (!readiness.ok) throw new Error(`فحص الجهوزية منع الحفظ: ${JSON.stringify(readiness.items)}`);
  if (readiness.level !== 'empty') throw new Error(`المشروع الثاني يجب أن يكون قاعدة فاضية، والنتيجة: ${readiness.level}`);
  if (!readiness.items.includes('developer_account=unknown')) throw new Error('الفحص ادّعى معرفة حساب المطور قبل الدخول');
  record('٢ · فحص الجهوزية: قاعدة فاضية، وحساب المطور غير معروف كما يجب', readiness.items.join('، '));

  /* ── ٣. الحفظ بلا تأكيد مكتوب مرفوض ── */
  const withoutConfirm = await page.evaluate("(async () => { await DeveloperPanel.saveFirebaseProject(); await new Promise(r => setTimeout(r, 400)); return document.getElementById('devProbeResult').textContent.trim(); })()");
  if (!withoutConfirm.includes('للتأكيد')) throw new Error(`الحفظ بلا تأكيد لم يُرفض كما يجب: ${withoutConfirm}`);
  record('٣ · الحفظ بلا تأكيد مكتوب مرفوض', withoutConfirm);

  /* ── ٤. كلمة المرور الغلط توقف التبديل ── */
  await page.evaluate(`(function(){
    document.getElementById('devProbeConfirm1').value = ${JSON.stringify(SECOND_PROJECT)};
    document.getElementById('devProbeConfirm2').value = ${JSON.stringify(SECOND_PROJECT)};
  })()`);
  await page.evaluate("(async () => { await DeveloperPanel.saveFirebaseProject(); await new Promise(r => setTimeout(r, 400)); return true; })()");
  const wrongPassword = await page.evaluate(`(async () => {
    document.getElementById('devSwitchPassword').value = 'wrong-password';
    await DeveloperPanel.confirmSwitchWithPassword();
    await new Promise(r => setTimeout(r, 600));
    return { error: (document.getElementById('devSwitchPasswordError') || {}).textContent || '', project: (window.firebaseConfig || {}).projectId };
  })()`);
  if (!wrongPassword.error.includes('كلمة المرور')) throw new Error(`كلمة المرور الغلط لم تُرفض: ${JSON.stringify(wrongPassword)}`);
  if (wrongPassword.project !== liveProject) throw new Error('التبديل وقع بكلمة مرور غلط');
  record('٤ · كلمة المرور الغلط توقف التبديل', wrongPassword.error);

  /* ── ٥. التبديل الفعلي بكلمة المرور الصحيحة ── */
  const switched = await page.evaluate(`(async () => {
    document.getElementById('devSwitchPassword').value = ${JSON.stringify(ACCOUNTS.priest.password)};
    return DeveloperPanel.confirmSwitchWithPassword();
  })()`);
  if (!switched || !switched.saved) throw new Error(`التبديل لم يتم: ${JSON.stringify(switched)}`);
  await sleep(6000);
  const afterSwitch = await page.evaluate("(function(){ return { project: (window.firebaseConfig || {}).projectId, source: window.firebaseConfigSource }; })()");
  if (afterSwitch.project !== SECOND_PROJECT) throw new Error(`التطبيق لم يعد التحميل على المشروع الجديد: ${JSON.stringify(afterSwitch)}`);
  record('٥ · التبديل وإعادة التحميل', `${liveProject} → ${afterSwitch.project}`);

  /* ── ٦. شاشة الدخول تعرض طريق الرجوع ── */
  await gotoLogin(page).catch(() => {});
  await sleep(1500);
  const recovery = await page.evaluate(`(function(){
    const btn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').includes('الرجوع إلى'));
    return { visible: Boolean(btn), text: btn ? btn.textContent.trim() : '' };
  })()`);
  if (!recovery.visible) throw new Error('شاشة الدخول على القاعدة الجديدة لا تعرض طريق الرجوع');
  record('٦ · شاشة الدخول تعرض الرجوع', recovery.text);

  /* ── ٧. الرجوع الفعلي ── */
  await page.evaluate("(function(){ window.confirm = () => true; const b = [...document.querySelectorAll('button')].find(x => (x.textContent || '').includes('الرجوع إلى')); b.click(); return true; })()");
  await sleep(9000);
  const afterRestore = await page.evaluate("(function(){ return { project: (window.firebaseConfig || {}).projectId, source: window.firebaseConfigSource }; })()");
  if (afterRestore.project !== liveProject) throw new Error(`الرجوع لم يعمل: ${JSON.stringify(afterRestore)}`);
  record('٧ · الرجوع إلى القاعدة السابقة', `${SECOND_PROJECT} → ${afterRestore.project}`);

  /* ── ٨. أول جلسة ناجحة تكتب سجل الرجوع ── */
  const signed = await loginAs(page, ACCOUNTS.priest);
  if (signed.outcome !== true && signed.outcome !== 'in') throw new Error(`الدخول بعد الرجوع فشل: ${signed.outcome}`);
  await sleep(4000);
  const logs = await readCollection('logs');
  const switchLog = logs.find(entry => entry.auditType === 'firebase_project_switch' && String(entry.target) === SECOND_PROJECT);
  const restoreLog = logs.find(entry => entry.auditType === 'firebase_project_restore');
  if (!switchLog) throw new Error('سجل تبديل المشروع غير مكتوب في القاعدة');
  if (!restoreLog) throw new Error('سجل الرجوع غير مكتوب بعد أول جلسة ناجحة');
  record('٨ · سجل التدقيق', `${switchLog.action} / ${restoreLog.action}`);

  return { steps, liveProject, secondProject: SECOND_PROJECT };
}
