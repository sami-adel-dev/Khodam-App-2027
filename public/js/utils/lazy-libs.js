/* مكتبتان ثقيلتان لا تُحمَّلان مع الصفحة: Excel و PDF.
   تُطلبان عند أول ضغطة تصدير أو طباعة فقط، ثم تبقى في ذاكرة المتصفح.
   سبب الوجود: الصفحة كانت تحمّل 1.2 ميجابايت قبل أن يرى المستخدم شيئًا،
   ولا يحتاجها إلا زرّان. */
(function (global) {
  'use strict';
  var LIBS = {
    xlsx: {
      src: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
      ready: function () { return typeof global.XLSX !== 'undefined'; }
    },
    jspdf: {
      src: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
      ready: function () { return !!(global.jspdf && global.jspdf.jsPDF); }
    }
  };
  var pending = {};

  function load(name) {
    var lib = LIBS[name];
    if (!lib) return Promise.reject(new Error('unknown library: ' + name));
    if (lib.ready()) return Promise.resolve(true);
    if (pending[name]) return pending[name];
    pending[name] = new Promise(function (resolve, reject) {
      var doc = global.document;
      if (!doc || !doc.head) { reject(new Error('no document')); return; }
      var script = doc.createElement('script');
      script.src = lib.src;
      script.async = true;
      script.onload = function () {
        if (lib.ready()) resolve(true);
        else { pending[name] = null; reject(new Error(name + ' loaded but did not define its global')); }
      };
      script.onerror = function () {
        pending[name] = null;
        reject(new Error('failed to load ' + name));
      };
      doc.head.appendChild(script);
    });
    return pending[name];
  }

  /* ينفّذ العمل إن كانت المكتبة جاهزة، وإلا يحمّلها ثم ينفّذه مرة واحدة.
     onFail يُستدعى فقط إذا فشل التحميل، فلا يبقى زر صامتًا. */
  function run(name, work, onFail) {
    var lib = LIBS[name];
    if (!lib) return false;
    if (lib.ready()) { work(); return true; }
    load(name).then(function () { work(); }).catch(function (error) {
      if (typeof onFail === 'function') onFail(error);
    });
    return false;
  }

  /* تحميل مسبق هادئ في وقت الفراغ: لا يعطّل شيئًا، ويجعل التصدير يعمل بلا اتصال
     بعد أول جلسة فيها شبكة. يُتخطّى على اتصال بطيء أو موفّر للبيانات. */
  function prefetch() {
    var conn = global.navigator && global.navigator.connection;
    if (conn && (conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g')) return;
    if (global.navigator && global.navigator.onLine === false) return;
    load('xlsx').then(function () { return load('jspdf'); }).catch(function () { /* يُطلب عند الحاجة */ });
  }
  if (global.addEventListener) {
    global.addEventListener('load', function () {
      var idle = global.requestIdleCallback || function (fn) { return global.setTimeout(fn, 4000); };
      idle(function () { global.setTimeout(prefetch, 1500); });
    });
  }

  global.LazyLibs = { load: load, run: run, prefetch: prefetch, ready: function (name) { return !!(LIBS[name] && LIBS[name].ready()); } };
})(typeof window !== 'undefined' ? window : this);
