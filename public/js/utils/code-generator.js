/* توليد أكواد الدارسين والخدام.
   الكود هو معرّف الحساب، وهو كلمة المرور الأولية للحساب الجديد، فمصدر العشوائية
   لازم يكون آمنًا: Math.random مولد قابل للتوقع ولا يصلح لسرّ.
   الشكل لم يتغيّر: حرف البادئة + حرف + رقمان + حرفان + رقمان (S/A…)،
   فكل ما يقرأ الكود في النظام — الأنماط والفحوص والاستيراد — يعمل كما هو. */
const CodeGenerator = {
  SERVANT_PATTERN: /^A[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$/,
  STUDENT_PATTERN: /^S[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$/,
  LETTERS: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  /* مصدر العشوائية: crypto.getRandomValues وحده. لا رجوع إلى Math.random:
     الرجوع الصامت عند غياب crypto يجعل الكود ضعيفًا حيث لا يلاحظه أحد. */
  randomSource() {
    const source = (typeof globalThis !== 'undefined') ? globalThis.crypto : null;
    if (!source || typeof source.getRandomValues !== 'function') {
      throw new Error('توليد كود الحساب يحتاج crypto.getRandomValues — استخدم متصفحًا حديثًا');
    }
    return source;
  },
  /* رقم في [0, limit) بلا تحيّز: نرفض ما يقع في آخر نطاق غير مكتمل،
     لأن الباقي (%) يجعل بعض القيم أكثر احتمالًا من غيرها. */
  randomBelow(limit) {
    const max = Math.floor(Number(limit));
    if (!Number.isFinite(max) || max < 1) throw new Error('مدى عشوائي غير صالح');
    if (max > 256) throw new Error('مدى عشوائي أكبر من بايت واحد');
    const source = this.randomSource();
    const range = 256 - (256 % max);
    const buffer = new Uint8Array(1);
    for (let attempt = 0; attempt < 128; attempt += 1) {
      source.getRandomValues(buffer);
      if (buffer[0] < range) return buffer[0] % max;
    }
    throw new Error('تعذر توليد رقم عشوائي آمن');
  },
  generateCode(prefix) {
    const letter = () => this.LETTERS[this.randomBelow(this.LETTERS.length)];
    const digits = () => String(10 + this.randomBelow(90));
    return `${prefix}${letter()}${digits()}${letter()}${letter()}${digits()}`;
  },
  generateServantCode() { return this.generateCode('A'); },
  generateStudentCode() { return this.generateCode('S'); },
  isValidServantCode(code) { return this.SERVANT_PATTERN.test(code); },
  isValidStudentCode(code) { return this.STUDENT_PATTERN.test(code); },
  generateUniqueCode(prefix, existingCodes = new Set(), maxAttempts = 1000) {
    for (let i = 0; i < maxAttempts; i++) {
      const code = this.generateCode(prefix);
      if (!existingCodes.has(code)) return code;
    }
    throw new Error('فشل توليد كود فريد');
  }
};
