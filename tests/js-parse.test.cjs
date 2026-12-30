/* كل ملف تحت public/js يجب أن يُحلَّل أولًا: ملف به خطأ نحوي لا يُنفَّذ أصلًا،
   فتختفي كل دالة فيه بينما الاختبارات السلوكية تبقى ناجحة. هذا الاختبار يمنع ذلك. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', 'public', 'js');

function scriptFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...scriptFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

/* سكربت عادي: يُحلَّل داخل العملية. ملف وحدة (import/export): يُحلَّل بـ node --check كملف .mjs */
function parseFile(file, source) {
  const isModule = /(^|\n)\s*(export|import)\s/.test(source);
  if (!isModule) {
    new vm.Script(source, { filename: file });
    return;
  }
  const temp = path.join(os.tmpdir(), `parse-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(temp, source);
  try {
    execFileSync(process.execPath, ['--check', temp], { stdio: 'pipe' });
  } finally {
    try { fs.unlinkSync(temp); } catch (_) {}
  }
}

test('every script under public/js parses', () => {
  const files = scriptFiles(root);
  assert.ok(files.length > 40, `عدد الملفات التي فُحصت ${files.length}`);
  const broken = [];
  for (const file of files) {
    try {
      parseFile(file, fs.readFileSync(file, 'utf8'));
    } catch (error) {
      broken.push(`${path.relative(root, file).split(/[\\/]+/).join('/')}: ${String(error.message || error).split('\n')[0]}`);
    }
  }
  assert.deepEqual(broken, [], `ملفات لا تُحلَّل:\n${broken.join('\n')}`);
});

test('the student module defines the functions the app calls on boot', () => {
  const source = fs.readFileSync(path.join(root, 'modules', 'students.js'), 'utf8');
  /* app.js ينادي هذه الدوال عند فتح الشاشة؛ وجودها شرط لعدم سقوط الواجهة */
  ['openAddStudentModal', 'saveNewStudent', 'updateStudentData', 'openEditStudentModal']
    .forEach(name => assert.match(source, new RegExp(`(^|\\n)(async )?function ${name}\\(`), `${name} معرَّفة في students.js`));
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.ok(app.includes('openAddStudentModal'), 'app.js يناديها فعلًا، فلا تُحذف بلا سبب');
});
