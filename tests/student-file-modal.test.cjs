/* ملف الدارس نافذة منبثقة بشريط تابات كما في التصميم القديم، وإجراءات الصف ثلاثة
   أزرار ظاهرة: ملف الدارس، تعديل، حذف. التصميم مرجعُه الفرع V3.0، والبيانات
   والسلوك من V5 نفسه. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(workspace, file), 'utf8');

const students = read('public/js/modules/students.js');
const dashboard = read('public/js/ui/admin-dashboard.js');
const components = read('public/js/ui/components.js');

function fileBody() {
  const from = students.indexOf('function openStudentFile(');
  const to = students.indexOf('/* Servants */');
  return students.slice(from, to);
}

test('ملف الدارس نافذة منبثقة، لا شاشة تحلّ محل اللوحة', () => {
  const body = fileBody();
  assert.ok(body.includes('showModal(`'), 'يُفتح بـshowModal');
  assert.ok(!body.includes("State.activeTab[State.currentPage] = 'student_file'"), 'ما بقاش يبدّل شاشة اللوحة');
});

test('النافذة بعنوانها القديم وزرّي الطباعة والإغلاق', () => {
  const body = fileBody();
  assert.ok(body.includes('<h3>📁 ملف الطالب الأكاديمي</h3>'), 'العنوان القديم');
  assert.ok(body.includes('printStudentAcademicFile('), 'زر طباعة الملف');
  assert.ok(body.includes('>إغلاق</button>'), 'زر الإغلاق');
  assert.ok(body.includes(", 'lg');"), 'نافذة واسعة');
});

test('شريط التابات ستة، بنفس ترتيب التصميم القديم', () => {
  const body = fileBody();
  const labels = ['البيانات', 'أداء الترم', 'الحضور والغياب', 'النوتة الروحية', 'أعمال السنة', 'السجل الأكاديمي والامتحانات'];
  let cursor = -1;
  labels.forEach(label => {
    const at = body.indexOf(`'${label}'`);
    assert.ok(at > cursor, `التاب «${label}» موجود وبالترتيب`);
    cursor = at;
  });
  assert.equal((body.match(/tabButton\(/g) || []).length, 6, 'ستة تابات بالضبط');
});

test('كل تاب يقرأ من محرك V5 نفسه، ومافيش محتوى جديد مخترع', () => {
  const body = fileBody();
  ['profile', 'performance', 'attendance', 'spiritual', 'coursework', 'academic'].forEach(key => {
    assert.ok(body.includes(`buildTabContent('${key}')`) || body.includes(`buildTabContent(activeTab)`), `تاب ${key}`);
  });
  assert.ok(body.includes('buildTabContent(activeTab)'), 'المحتوى من الدالة الواحدة');
});

test('إجراءات صف الدارس ثلاثة أزرار ظاهرة، والحذف لمن يملك الأرشفة وحدها', () => {
  const from = dashboard.indexOf('function renderAdminStudents(');
  const row = dashboard.slice(from, dashboard.indexOf('const table = UI.dataTable(', from));
  assert.ok(row.includes("name: 'open', label: 'ملف الدارس'"), 'ملف الدارس');
  assert.ok(row.includes("name: 'edit', label: 'تعديل البيانات'"), 'تعديل');
  assert.ok(row.includes("name: 'delete'"), 'حذف');
  assert.ok(row.includes('${canArchive ?'), 'الحذف بشرط الأرشفة');
  assert.ok(!row.includes('row-more'), 'مافيش قائمة «⋯» في صف الدارس');
});

test('أيقونة الحذف موجودة في مجموعة الأيقونات', () => {
  assert.ok(components.includes('delete: '), 'مسار أيقونة الحذف');
});
