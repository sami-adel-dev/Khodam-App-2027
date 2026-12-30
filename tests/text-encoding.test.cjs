/* نص الشاشة يصل سليمًا: حرف واحد فسد بترميز خاطئ يظهر على الشاشة مربعًا أو رقزًا.
   الفحص يمسك أثر قراءة UTF-8 كلاتيني-1 (ðŸ / â˜ / âœ / Ã) في أي ملف يُعرض للمستخدم. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const MOJIBAKE = /ðŸ|â˜|âœ|âœ|Ã©|Ã¨|Ã |â€/;

const files = () => {
  const out = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|css|html)$/.test(entry.name)) out.push(full);
  });
  walk(path.join(root, 'public'));
  return out;
};

test('no file the user sees carries a character broken by the wrong encoding', () => {
  const broken = [];
  files().forEach(file => {
    const text = fs.readFileSync(file, 'utf8');
    text.split('\n').forEach((line, index) => {
      if (MOJIBAKE.test(line)) broken.push(`${path.relative(root, file)}:${index + 1} → ${line.trim().slice(0, 90)}`);
    });
  });
  assert.equal(broken.length, 0, `حروف مفسودة:\n${broken.join('\n')}`);
});

test('the icons drawn in CSS are the intended glyphs, not their broken bytes', () => {
  const css = fs.readFileSync(path.join(root, 'public/style.css'), 'utf8');
  const rule = selector => (css.match(new RegExp(`\\${selector}[^}]*content:\\s*'([^']*)'`)) || [])[1];
  assert.equal(rule('.search-box::before'), '🔍', 'أيقونة البحث');
  assert.equal(rule('.attendance-radio:checked.present::after'), '✓', 'علامة الحضور');
  assert.equal(rule('.attendance-radio:checked.absent::after'), '✗', 'علامة الغياب');
});
