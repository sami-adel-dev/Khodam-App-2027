/* كود الحساب: مولّد آمن (crypto) بنفس الشكل القديم، بلا تحيّز، وبلا رجوع صامت إلى Math.random. */
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workspace = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(workspace, 'public/js/utils/code-generator.js'), 'utf8');

function createContext(options = {}) {
  const sandbox = { console, Math, Number, String, Array, Object, Set, Uint8Array, Error };
  sandbox.window = sandbox;
  sandbox.crypto = options.crypto === undefined ? webcrypto : options.crypto;
  if (options.mathRandom) sandbox.Math = Object.assign(Object.create(Math), { random: options.mathRandom });
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'public/js/utils/code-generator.js' });
  return sandbox;
}

const run = (ctx, code) => vm.runInContext(code, ctx);

test('codes keep the format the rest of the system reads', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const students = Array.from({ length: 500 }, () => CodeGenerator.generateStudentCode());
    const servants = Array.from({ length: 500 }, () => CodeGenerator.generateServantCode());
    return {
      students, servants,
      badStudents: students.filter(code => !CodeGenerator.isValidStudentCode(code)),
      badServants: servants.filter(code => !CodeGenerator.isValidServantCode(code)),
      unique: new Set(students.concat(servants)).size
    };
  })()`);
  assert.equal(out.badStudents.length, 0, 'كل كود دارس يطابق النمط');
  assert.equal(out.badServants.length, 0, 'كل كود خادم يطابق النمط');
  assert.equal(out.unique, 1000, 'لا تكرار في ألف كود');
});

test('the random source is crypto, not Math.random', () => {
  /* لو رجع المولد إلى Math.random لأي سبب، هذا الاختبار يفشل بدل أن يمرّ صامتًا */
  const ctx = createContext({ mathRandom: () => { throw new Error('Math.random استُخدم'); } });
  const code = run(ctx, `CodeGenerator.generateStudentCode()`);
  assert.match(code, /^S[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$/);
});

test('without crypto it refuses instead of falling back to a weak generator', () => {
  const ctx = createContext({ crypto: null });
  assert.throws(() => run(ctx, `CodeGenerator.generateStudentCode()`), /crypto/);
});

test('bytes map to the code positions, and rejected bytes are drawn again', () => {
  /* LETTERS طولها ٢٤، فالمدى المقبول ٠..٢٣٩: البايت ٢٤٠ مرفوض ويُسحب غيره.
     الأرقام: 10 + (byte % 90)، فالبايت ٠ يعطي 10. */
  const draws = [240, 0, 0, 1, 2, 0];
  let index = 0;
  const ctx = createContext({
    crypto: { getRandomValues: buffer => { buffer[0] = draws[index] ?? 0; index += 1; return buffer; } }
  });
  const code = run(ctx, `CodeGenerator.generateStudentCode()`);
  assert.equal(code, 'SA10BC10', 'البايت المرفوض يُعاد سحبه، والبقية تتبع مواضعها');
  assert.equal(index, 6, 'ست سحبات: واحدة مرفوضة وخمس للكود');
});

test('a taken code is skipped by the unique generator', () => {
  /* أول خمس سحبات تعطي الكود المأخوذ SA10AA10، والخمس التالية تعطي غيره */
  let draws = 0;
  const ctx = createContext({
    crypto: { getRandomValues: buffer => { draws += 1; buffer[0] = draws <= 5 ? 0 : 1; return buffer; } }
  });
  const out = run(ctx, `(() => {
    const taken = new Set(['SA10AA10']);
    const code = CodeGenerator.generateUniqueCode('S', taken);
    return { code, taken };
  })()`);
  assert.equal(out.code, 'SB11BB11', 'الكود المأخوذ يُرفض ويُسحب غيره: البايت ١ يعطي الحرف B والرقم 11');
  assert.equal(draws, 10, 'خمس سحبات للكود الأول وخمس للثاني');
});

test('the app no longer makes account codes with Math.random', () => {
  const app = fs.readdirSync(path.join(workspace, 'public/js/utils'))
    .filter(name => name.endsWith('.js'))
    .map(name => fs.readFileSync(path.join(workspace, 'public/js/utils', name), 'utf8'))
    .join('\n');
  const generator = app.slice(app.indexOf('const CodeGenerator'), app.indexOf('generateUniqueCode'));
  assert.ok(!/Math\.random\s*\(/.test(generator), 'مولّد الكود لا يستدعي Math.random');
  assert.ok(/getRandomValues/.test(generator), 'ويستخدم crypto.getRandomValues');
});

test('ten thousand generated codes are unique, valid, and show no sequential pattern', () => {
  const ctx = createContext();
  const out = run(ctx, `(() => {
    const taken = new Set();
    const codes = [];
    for (let i = 0; i < 10000; i += 1) {
      const code = CodeGenerator.generateUniqueCode('S', taken);
      taken.add(code);
      codes.push(code);
    }
    const sequential = codes.filter((code, index) => {
      if (index === 0) return false;
      const prev = codes[index - 1];
      const sameLetters = code[1] === prev[1] && code[4] === prev[4] && code[5] === prev[5];
      const nextDigits = Number(code.slice(2, 4)) === Number(prev.slice(2, 4)) + 1
        && Number(code.slice(6, 8)) === Number(prev.slice(6, 8)) + 1;
      return sameLetters && nextDigits;
    });
    return {
      count: codes.length,
      unique: new Set(codes).size,
      invalid: codes.filter(code => !CodeGenerator.isValidStudentCode(code)).length,
      sequential: sequential.length,
      firstLetters: new Set(codes.map(code => code[1])).size
    };
  })()`);
  assert.equal(out.count, 10000);
  assert.equal(out.unique, 10000, 'عشرة آلاف كود فريد بلا تكرار');
  assert.equal(out.invalid, 0, 'كلها تطابق نمط الكود');
  assert.equal(out.sequential, 0, 'لا نمط متسلسل بين الأكواد');
  assert.ok(out.firstLetters >= 20, 'الحروف موزعة لا ثابتة');
});
