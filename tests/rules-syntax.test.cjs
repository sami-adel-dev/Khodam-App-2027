/* فحص بنية firestore.rules: القواعد لا تُترجمها الاختبارات، فخطأ قوس واحد
   يُكتشف عند النشر فقط — وقد حدث. هذا الفحص يمنع تكراره: يجرّد التعليقات
   والنصوص ثم يتأكد أن الأقواس الثلاثة متوازنة، وأن كل دالة وكل match تُغلق. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'firebase/firestore.rules'), 'utf8');

function stripCommentsAndStrings(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < text.length && text[i] !== quote) {
        if (text[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

test('every bracket in the rules file is balanced', () => {
  const clean = stripCommentsAndStrings(source);
  const depth = { '(': 0, '{': 0, '[': 0 };
  const closing = { ')': '(', '}': '{', ']': '[' };
  let line = 1;
  for (const ch of clean) {
    if (ch === '\n') { line += 1; continue; }
    if (depth[ch] !== undefined) depth[ch] += 1;
    else if (closing[ch]) {
      depth[closing[ch]] -= 1;
      assert.ok(depth[closing[ch]] >= 0, `قوس مغلق بلا فتح عند السطر ${line}`);
    }
  }
  assert.deepEqual(depth, { '(': 0, '{': 0, '[': 0 }, 'أقواس غير مغلقة');
});

test('every function and match block closes where it opens', () => {
  const lines = stripCommentsAndStrings(source).split('\n');
  const stack = [];
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const fn = trimmed.match(/^function\s+(\w+)\s*\(/);
    const matchBlock = trimmed.match(/^match\s+(\S+)\s*\{/);
    if (fn) stack.push({ kind: 'function', name: fn[1], line: index + 1 });
    else if (matchBlock) stack.push({ kind: 'match', name: matchBlock[1], line: index + 1 });
    else if (trimmed === '}' && stack.length) stack.pop();
  });
  assert.equal(stack.length, 0, `كتل لم تُغلق: ${stack.map(item => `${item.kind} ${item.name}@${item.line}`).join(', ')}`);
});

test('the termSettings update rule keeps the draft path and the approval path apart', () => {
  const clean = stripCommentsAndStrings(source);
  const fn = clean.slice(clean.indexOf('function termSettingsUpdateAllowedV2'), clean.indexOf('match /termSettings/{versionId}'));
  assert.ok(fn.includes('let draftEdit ='), 'مسار تعديل المسودة');
  assert.ok(fn.includes('&& (draftEdit || ('), 'المساران مفصولان');
  assert.ok(fn.includes('\n        ));\n'), 'والقوسان مغلقان قبل نهاية الدالة');
  assert.ok(fn.includes("&& isPriest\n        && request.resource.data.approvedByUid == request.auth.uid"), 'شروط الاعتماد كما هي');
});
