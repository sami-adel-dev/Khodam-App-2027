/* شرط الكتاب في القواعد: كل قراءة لسجل دارس تمر بسلسلة تفحص كتاب النافذة.
   الاختبار يقف على النص نفسه، لأن نشر القواعد لا يمر من هنا: ملف بلا توصيل
   يُنشر بصمت ويترك الخادم بلا تقييد. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const rules = fs.readFileSync(path.join(root, 'firebase/firestore.rules'), 'utf8');

const count = needle => rules.split(needle).length - 1;
const ruleFor = collection => {
  const start = rules.indexOf(`match /${collection}/{`);
  if (start === -1) return '';
  const open = rules.indexOf('{', rules.indexOf('}', start));
  const end = rules.indexOf('\n    }', open);
  return end === -1 ? '' : rules.slice(open, end);
};

test('windowBookMatchesV2 معرّفة ومستدعاة فعلاً', () => {
  assert.ok(count('function windowBookMatchesV2') === 1, 'تعريف واحد');
  assert.ok(count('windowBookMatchesV2(') >= 2, 'تعريف + نداء واحد على الأقل');
});

test('السلسلة كاملة: من القاعدة إلى شرط الكتاب', () => {
  ['permissionWindowBookMatchesV2', 'scopedPermissionMatchesBooksV2', 'hasProjectionGrantWithBookV2', 'hasGrantWithBookV2']
    .forEach(name => {
      assert.ok(count(`function ${name}`) === 1, `${name} معرّفة مرة واحدة`);
      assert.ok(count(`${name}(`) >= 2, `${name} مستدعاة`);
    });
});

test('شرط الكتاب يقرأ الكتاب المحسوب ثم القديم', () => {
  assert.ok(/data\.get\('currentBook', data\.get\('book', data\.get\('studyBook', ''\)\)\)/.test(rules),
    'القراءة تتدرّج: currentBook ثم book ثم studyBook');
});

test('قراءة الحضور والتقييمات والامتحانات والنوتة تمر بشرط الكتاب', () => {
  assert.ok(/hasGrantWithBookV2\('attendance', 'view', resource\.data\)/.test(ruleFor('attendance')), 'الحضور');
  assert.ok(/hasGrantWithBookV2\('grades', 'view', resource\.data\)/.test(ruleFor('evaluations')), 'التقييمات');
  assert.ok(/hasGrantWithBookV2\('grades', 'view', resource\.data\)/.test(ruleFor('exams')), 'الامتحانات');
  assert.ok(/hasGrantWithBookV2\('spiritualNotes', 'view', resource\.data\)/.test(ruleFor('visitation_notes')), 'النوتة');
});

test('ملفات الدارسين والخريجين وطلبات التخرج تُقرأ بإسقاط شرط الكتاب', () => {
  ['students', 'graduates', 'graduationRequests'].forEach(collection => {
    assert.ok(
      /hasProjectionGrantWithBookV2\('students', \['view'\], resource\.data\)/.test(ruleFor(collection)),
      `${collection} تمر بشرط الكتاب`
    );
  });
});

test('المشغّلون لا يُقيَّدون بالكتاب', () => {
  assert.ok(/function hasGrantWithBookV2\(resourceName, actionName, data\) \{\n      return isOperatorOrManagerV2\(\)/.test(rules),
    'الكاهن وأمين الخدمة والمطوّر يمرّون بلا شرط كتاب');
});
