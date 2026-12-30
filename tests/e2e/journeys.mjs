/* رحلات الأدوار الخمسة على التطبيق الحقيقي: كل دور يدخل من شاشة الدخول نفسها
   التي يدخل منها إنسان، ثم يمشي مسار أول أسبوع في الترم. كل خطوة تُقاس بشيء
   يُقرأ: نص على الشاشة، أو مستند في القاعدة. لا خطوة «مفترض أنها تعمل». */

export const FIELD = {
  admin: { email: '#adminUsername', password: '#adminPassword' },
  servant: { email: '#servantEmail', password: '#servantPassword' },
  student: { email: '#studentEmail', password: '#studentPassword' }
};

export async function gotoLogin(page) {
  await page.evaluate("(async () => { if (typeof State !== 'undefined' && State.currentUser) { try { await State.logout(); } catch (e) {} } return true; })()");
  /* زر الدخول في الترويسة لا يستجيب قبل أن ينتهي init ويعيد الرسم، فنضغط ثم
     نتحقق، ونكرر مرة واحدة بدل إعلان فشل كاذب. */
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.evaluate("(() => { const b = document.querySelector('#navLoginBtn'); if (b) b.click(); return true; })()");
    await page.waitFor("document.getElementById('loginTabs')", { timeout: 6000, label: 'login tabs' }).catch(() => {});
    const ready = await page.evaluate("Boolean(document.getElementById('loginTabs'))");
    if (ready) return true;
    await new Promise(r => setTimeout(r, 2000));
  }
  throw new Error('login form never appeared');
}

export async function loginAs(page, account) {
  await gotoLogin(page);
  const field = FIELD[account.tab];
  await page.evaluate(`(() => { const b = document.querySelector('#loginTabs button[data-role="${account.tab}"]'); if (!b) throw new Error('no tab ${account.tab}'); b.click(); return true; })()`);
  await page.waitFor(`Boolean(document.querySelector('${field.email}'))`, { timeout: 5000, label: `form for ${account.role}` });
  await page.evaluate(`(() => {
    const email = document.querySelector('${field.email}');
    const password = document.querySelector('${field.password}');
    email.value = ${JSON.stringify(account.email)};
    password.value = ${JSON.stringify(account.password)};
    email.dispatchEvent(new Event('input', { bubbles: true }));
    password.dispatchEvent(new Event('input', { bubbles: true }));
    const form = email.closest('form');
    form.requestSubmit ? form.requestSubmit() : form.submit();
    return true;
  })()`);
  const outcome = await page.waitFor(`(() => {
    if (typeof State !== 'undefined' && State.currentUser && State.currentPage === 'dashboard') return 'in';
    const err = document.getElementById('loginError');
    if (err && err.style.display !== 'none' && err.textContent.trim()) return 'error:' + err.textContent.trim();
    return false;
  })()`, { timeout: 30000, label: `sign-in as ${account.role}` }).catch(() => 'timeout');
  const state = await page.evaluate(`(() => ({
    page: typeof State !== 'undefined' ? State.currentPage : 'no-state',
    type: State.currentUser?.type || null,
    role: State.currentUser?.role || null,
    name: State.currentUser?.data?.name || null,
    loadFailed: typeof AppData !== 'undefined' ? Boolean(AppData.loadFailed) : null,
    body: (document.getElementById('appContainer')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 220)
  }))()`);
  return { outcome, ...state };
}
