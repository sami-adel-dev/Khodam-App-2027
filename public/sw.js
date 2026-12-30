/* نسخة الكاش تساوي نسخة الإصدار المنشور: كل إصدار جديد يفتح كاشًا جديدًا،
   والتنشيط يمسح كل كاش قديم. نسيت ترفعها؟ الاختبار
   tests/service-worker-version.test.cjs يفشل ويقولك إن الثلاثة مختلفين. */
const SW_VERSION = 'v5.0.0';
const CACHE_NAME = `khodam-servants-${SW_VERSION}`;
const DYNAMIC_CACHE = `khodam-servants-static-${SW_VERSION}`;

/* ملفا الخط في fonts/ مازالا في المستودع، لكن لا شيء في الأنماط يطلبهما،
   فإخراجهما من التحميل المسبق يوفّر 497 كيلوبايت على كل هاتف.
   اسم الكاش لم يتغيّر: التثبيت الجديد يكتب القائمة الجديدة فوق القديمة،
   والملفان القديمان يبقيان على القرص فقط ولا يُطلبان مرة أخرى.
   ومكتبتا التصدير لا تُحمَّلان مع الصفحة، لكنهما تُخزَّنان أول مرة تُطلبان
   (أو عند التحميل المسبق في وقت الفراغ) فتعملان بعدها بلا اتصال. */
const EXPORT_LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'
];

const STATIC_ASSETS = ['./', './index.html', './style.css', './js/loader.js', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      /* كل كاش لا يخص النسخة الحالية يُمسح: ملفات قديمة في الكاش تعني تطبيقًا
         قديمًا يعمل من الذاكرة بعد إصدار جديد */
      return Promise.all(keys.map((key) => {
        if (key !== CACHE_NAME && key !== DYNAMIC_CACHE) return caches.delete(key);
      }));
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!['http:', 'https:'].includes(new URL(request.url).protocol)) return;
  const url = new URL(request.url);
  const isExportLib = EXPORT_LIBS.indexOf(request.url) !== -1;
  if (!isExportLib && (url.hostname.includes('firebase') || url.hostname.includes('gstatic') || url.hostname.includes('googleapis') || url.hostname.includes('cloudflare') || request.method !== 'GET')) return;
  if (request.destination === 'script' || request.destination === 'style' || request.destination === 'document') {
    event.respondWith(
      fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, clone).catch(() => {})).catch(() => {});
        }
        return networkResponse;
      }).catch(() => caches.match(request))
    );
    return;
  }
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, networkResponse).catch(() => {})).catch(() => {});
        }).catch(() => {});
        return cachedResponse;
      }
      return fetch(request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type === 'opaque') return networkResponse;
        const responseClone = networkResponse.clone();
        caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, responseClone).catch(() => {})).catch(() => {});
        return networkResponse;
      }).catch(() => {
        if (request.destination === 'document') return caches.match('./index.html');
      });
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'CLEAR_CACHE') caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
});
