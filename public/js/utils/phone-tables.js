/* جداول الهاتف: على عرض 768 وأقل يصير كل جدول داخل .table-wrap كروتًا،
   واسم العمود يصبح تسمية الخلية (data-label) فلا يبقى عمود مقصوص ولا سحب أفقي.
   تعمل هذه الوحدة مرة عند الرسم، ومرة عند كل تغيير في الشاشة (تبويب، تصفية، نافذة)،
   ومرة عند تغيير عرض النافذة، حتى لا يعتمد الأمر على توقيت نداء واحد. */
(function (global) {
  'use strict';
  var MAX_WIDTH = 768;
  var SELECTOR = '#appContainer .table-wrap table, #appContainer .card table, #modalContent table';
  var timer = null;
  var started = false;

  function isPhone() {
    if (typeof global.innerWidth === 'number' && global.innerWidth > 0) return global.innerWidth <= MAX_WIDTH;
    var doc = global.document;
    var width = doc && doc.documentElement ? doc.documentElement.clientWidth : 0;
    return width > 0 && width <= MAX_WIDTH;
  }

  function labelTable(table) {
    var heads = [];
    var headCells = table.querySelectorAll('thead th');
    for (var i = 0; i < headCells.length; i += 1) heads.push((headCells[i].textContent || '').trim());
    if (!heads.length) return;
    table.classList.add('table-responsive-cards');
    var rows = table.querySelectorAll('tbody tr');
    for (var r = 0; r < rows.length; r += 1) {
      var cells = rows[r].children;
      for (var c = 0; c < cells.length; c += 1) {
        var cell = cells[c];
        if (!cell || cell.tagName !== 'TD') continue;
        if (!cell.dataset) continue;
        /* خلية تمتد على أعمدة (سطر شرح أو «لا توجد سجلات») لا تحمل تسمية عمود واحد */
        if (cell.hasAttribute('colspan') && Number(cell.getAttribute('colspan')) > 1) continue;
        if (!cell.dataset.label && heads[c]) cell.dataset.label = heads[c];
      }
    }
  }

  function label(root) {
    if (!isPhone()) return;
    var scope = root || global.document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    var tables = scope.querySelectorAll(SELECTOR);
    for (var i = 0; i < tables.length; i += 1) labelTable(tables[i]);
  }

  function labelSoon(root) {
    if (typeof global.setTimeout !== 'function') return;
    if (timer) global.clearTimeout(timer);
    timer = global.setTimeout(function () { timer = null; label(root); }, 60);
  }

  function watch() {
    var doc = global.document;
    if (!doc || !doc.body || typeof global.MutationObserver !== 'function') return;
    var observer = new global.MutationObserver(function () { labelSoon(doc.body); });
    observer.observe(doc.body, { childList: true, subtree: true });
  }

  function start() {
    if (started) { label(global.document); return; }
    started = true;
    label(global.document);
    watch();
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('resize', function () { labelSoon(global.document); });
    }
  }

  global.PhoneTables = { label: label, labelSoon: labelSoon, start: start, isPhone: isPhone };

  var doc = global.document;
  if (doc && doc.body && (doc.readyState === 'complete' || doc.readyState === 'interactive')) start();
  else if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('DOMContentLoaded', start);
})(typeof window !== 'undefined' ? window : this);
