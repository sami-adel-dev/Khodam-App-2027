/* ============================================================
   PWA - Service Worker Registration
   ============================================================ */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  setTimeout(() => {
    if (deferredPrompt && !localStorage.getItem('pwa_dismissed')) {
      document.getElementById('pwaBanner').classList.add('show');
    }
  }, 5000);
});

function installPWA() {
  if (!deferredPrompt) { showToast('⚠️ التطبيق مثبت بالفعل', 'warning'); return; }
  deferredPrompt.prompt();
  deferredPrompt.userChoice.then((choiceResult) => {
    if (choiceResult.outcome === 'accepted') showToast('✅ تم تثبيت التطبيق');
    deferredPrompt = null;
    document.getElementById('pwaBanner').classList.remove('show');
  });
}
function dismissPWA() {
  document.getElementById('pwaBanner').classList.remove('show');
  localStorage.setItem('pwa_dismissed', 'true');
}
async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch (e) { /* Service Worker registration skipped */ }
  }
}

/* ============================================================
   Init
   ============================================================ */
