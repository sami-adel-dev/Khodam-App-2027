/* نموذج Excel الذي ينزّله التطبيق نفسه: نفس أعمدة الاستيراد، والدورة تُحسب من
   «دفعة التسجيل» و«الكتاب». ونقصهما يمرّ بلا حجب لكن يُعلَّم للمراجعة. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/modules/backup-restore.js'), 'utf8');

function columnLabels() {
  const block = source.slice(source.indexOf('const STUDENT_EXCEL_COLUMNS = ['), source.indexOf('const FORBIDDEN_IMPORT_KEYS'));
  return [...block.matchAll(/label:\s*'([^']+)'/g)].map(match => match[1]);
}

test('the template the app generates carries the joining batch and the starting book', () => {
  const labels = columnLabels();
  assert.equal(labels.length, 19, 'تسعة عشر عمودًا: سبعة عشر مطلوبًا وعمودان اختياريان');
  assert.equal(labels[17], 'ترم الدخول');
  assert.equal(labels[18], 'الكتب المجتازة');
  assert.equal(labels[13], 'دفعة التسجيل');
  assert.equal(labels[14], 'الكتاب');
  assert.ok(labels.includes('كود الدارس') && labels.includes('اسم الدارس بالكامل'));
});

test('the generated template and the importer use one column list', () => {
  const download = source.slice(source.indexOf('downloadStudentsTemplate('), source.indexOf('_normalizeHeader('));
  assert.ok(download.includes('STUDENT_EXCEL_COLUMNS.map(c => c.label)'), 'النموذج من نفس القائمة');
  assert.ok(download.includes('شرح الأعمدة'), 'ومعه ورقة شرح');
  assert.ok(download.includes('منها تُحسب دورة الدارس') || download.includes('منه تُحسب دورة الدارس'), 'والشرح يوضّح الكتاب والدفعة');
});

test('a new row without a book or a batch is flagged for review, not blocked', () => {
  assert.ok(source.includes("if (action === 'create' && !book) {"), 'تحذير الكتاب');
  assert.ok(source.includes("if (action === 'create' && !batch) {"), 'تحذير الدفعة');
  const warnBlocks = source.slice(source.indexOf("if (action === 'create' && !book) {"), source.indexOf('if (term && knownTerms.size'));
  assert.ok(warnBlocks.includes('addWarn('), 'التحذير عبر addWarn لا addErr');
  assert.ok(!warnBlocks.includes('addErr('), 'ولا يمنع الصف من الاستيراد');
});

test('the importer derives the cycle from the row book and batch', () => {
  assert.ok(source.includes('entryBook: studyBook'), 'كتاب البداية عند الإضافة');
  assert.ok(source.includes('entryPosition: entryPositionFor(studyBook, batchYear)'), 'وموضعه في دورة الدفعة');
  assert.ok(source.includes("out.entryBookSource = 'import'"), 'ومصدره الاستيراد');
  assert.ok(source.includes('if (!existing.entryBook || reanchor)'), 'ولا يكتب فوق مرساة دارس له سجل معتمد');
});
