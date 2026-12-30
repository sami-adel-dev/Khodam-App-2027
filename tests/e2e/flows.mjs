/* الرحلات الخمسة على التطبيق الحقيقي: كل رحلة تبدأ من شاشة يدخلها إنسان
   وتنتهي بشيء يُقرأ — نص على الشاشة أو مستند في المحاكي. لا خطوة «مفترض أنها
   تعمل»: إن لم يتحقق الشرط تُعلن الرحلة فشلها وتقول عند أي خطوة وقفت. */
import { readCollection } from './seed.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/* تنفيذ دالة التطبيق نفسها التي يناديها زر، مع كائن الحدث نفسه:
   هذا ما يفعله النقر، لكن بلا اعتماد على إحداثيات أو تمرير. */
async function call(page, expression, label) {
  const ok = await page.evaluate(`(async () => { try { await (${expression}); return true; } catch (e) { return String(e && e.message || e); } })()`);
  if (ok !== true) throw new Error(`${label}: ${ok}`);
  return true;
}

async function setFields(page, fields) {
  const missing = await page.evaluate(`(function(){
    const missing = [];
    ${Object.entries(fields).map(([id, value]) => `
    (function(){
      const el = document.getElementById(${JSON.stringify(id)});
      if (!el) { missing.push(${JSON.stringify(id)}); return; }
      el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })();`).join('')}
    return missing;
  })()`);
  if (missing.length) throw new Error(`حقول غير موجودة: ${missing.join('، ')}`);
}

async function firstOption(page, id) {
  return page.evaluate(`(function(){
    const el = document.getElementById(${JSON.stringify(id)});
    if (!el || !el.options) return '';
    const opt = Array.from(el.options).find(o => o.value);
    return opt ? opt.value : '';
  })()`);
}

/* ١ · إنشاء دارس من الأول للآخر: النموذج يُفتح، يُملأ، يُحفظ، والمستند يُقرأ من القاعدة. */
export async function createStudent(page, stamp) {
  const name = `دارس اختبار ${stamp}`;
  const email = `e2e.student.${stamp}@e2e.test`;
  const before = (await readCollection('students')).length;
  await call(page, "State.setTab('students')", 'الانتقال إلى شاشة الدارسين');
  await sleep(1500);
  await call(page, 'openAddStudentModal()', 'فتح نموذج إضافة دارس');
  await page.waitFor("Boolean(document.getElementById('addStudentName'))", { timeout: 15000, label: 'نموذج إضافة الدارس' });
  /* الكتاب: المتوقع من دورة الدفعة إن كان معروضًا، وإلا أول خيار.
     من يسجّل دارسًا يختار الكتاب فعلاً؛ الرحلة تفعل ما يفعله الإنسان. */
  const classValue = await page.evaluate(`(function(){
    const sel = document.getElementById('addStudentClass');
    if (!sel || !sel.options) return '';
    const batch = document.getElementById('addStudentClassGroup')?.value || '';
    const termNumber = Helpers.termNumber(TermPerformance.period());
    const expected = Helpers.expectedBook(Helpers.bookCycleForBatch(batch), termNumber);
    const values = Array.from(sel.options).map(o => o.value).filter(Boolean);
    return values.includes(expected) ? expected : (values[0] || '');
  })()`);
  if (!classValue) throw new Error('قائمة الفصل فارغة: لا دفعة أو كتاب لإسناد الدارس');
  await setFields(page, {
    addStudentName: name,
    addStudentEmail: email,
    addStudentPhone1: '01000000000',
    addStudentClass: classValue
  });
  /* الرسائل التي تُعرض للمستخدم أثناء الحفظ تُجمَع، فإن مُنع الحفظ قالت
     الرحلة السبب بنصه بدل «لم يُكتب المستند» فقط */
  await page.evaluate(`(function(){
    window.__e2eToasts = [];
    const original = window.showToast;
    window.showToast = function (message) { window.__e2eToasts.push(String(message)); return original.apply(this, arguments); };
  })()`);
  await call(page, 'saveNewStudent()', 'حفظ الدارس الجديد');
  await sleep(4000);
  const after = await readCollection('students');
  const created = after.find(s => String(s.name || '') === name);
  if (!created) {
    const toasts = await page.evaluate('(window.__e2eToasts || []).join(" | ")');
    throw new Error(`لم يُكتب مستند الدارس في القاعدة (قبل: ${before}، بعد: ${after.length})${toasts ? ` — رسائل الشاشة: ${toasts}` : ''}`);
  }
  return { name, email, id: created.id, code: created.code || created.id, classValue, total: after.length };
}

/* ٢ · حفظ حضور: الخادم يفتح شاشة الحضور، يغيّر حالة محاضرة دارس، يحفظ،
   والسجل يُقرأ من القاعدة بحالته. */
export async function saveAttendance(page) {
  await call(page, "State.setTab('students_group')", 'الانتقال إلى مجموعة الدارسين');
  await sleep(800);
  await call(page, "State.setDashTab('students_group_tab', 'active_students')", 'تبويب الدارسين الحاليين');
  await sleep(800);
  await call(page, "State.setDashTab('students_group_active_students_sub', 'attendance')", 'تبويب الحضور');
  await page.waitFor("Boolean(document.querySelector('select[name^=\"att_\"][name$=\"_lecture_1\"]'))", { timeout: 20000, label: 'جدول الحضور' });
  await sleep(800);
  /* الصف الأول: اسم الدارس وحالته الحالية، ثم نغيّرها كما يفعل الخادم */
  const target = await page.evaluate(`(function(){
    const select = document.querySelector('select[name^="att_"][name$="_lecture_1"]');
    if (!select) return null;
    const studentId = select.name.replace('att_', '').replace('_lecture_1', '');
    const previous = select.value;
    const wanted = previous === 'absent' ? 'present' : 'absent';
    select.value = wanted;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const action = document.querySelector('[onclick^="saveAttendanceForStudent"]');
    return { studentId, previous, wanted, action: action ? action.getAttribute('onclick') : null };
  })()`);
  if (!target || !target.action) throw new Error('لم أجد زر حفظ حضور دارس في الجدول');
  const before = await readCollection('attendance');
  await page.evaluate(`(async () => { window.__e2eToasts = []; const original = window.showToast; window.showToast = function (m) { window.__e2eToasts.push(String(m)); return original.apply(this, arguments); }; await ${target.action}; return true; })()`);
  await sleep(4000);
  const after = await readCollection('attendance');
  const record = after.find(r => String(r.studentId) === String(target.studentId) && Number(r.lecture) === 1 && String(r.status) === String(target.wanted));
  if (!record) {
    const toasts = await page.evaluate('(window.__e2eToasts || []).join(" | ")');
    throw new Error(`لا سجل حضور بالحالة ${target.wanted} للدارس ${target.studentId} (قبل: ${before.length}، بعد: ${after.length})${toasts ? ` — رسائل الشاشة: ${toasts}` : ''}`);
  }
  return { studentId: target.studentId, previous: target.previous, wanted: target.wanted, week: record.week, total: after.length };
}

/* ٣ · حفظ امتحان: درجة تُكتب في خلية الدارس ثم تُحفظ، والسجل يُقرأ من القاعدة. */
export async function saveExam(page) {
  await call(page, "State.setTab('students_group')", 'الانتقال إلى مجموعة الدارسين');
  await sleep(800);
  await call(page, "State.setDashTab('students_group_tab', 'active_students')", 'تبويب الدارسين الحاليين');
  await sleep(800);
  await call(page, "State.setDashTab('students_group_active_students_sub', 'exams')", 'تبويب الامتحانات');
  await page.waitFor("Boolean(document.querySelector('#examScoresCard .exam-input'))", { timeout: 20000, label: 'جدول درجات الامتحان' });
  await sleep(800);
  const target = await page.evaluate(`(function(){
    const card = document.getElementById('examScoresCard');
    const input = card.querySelector('.exam-input:not([disabled])');
    if (!input) return null;
    const subject = card.dataset.subject || '';
    const studentId = input.dataset.student;
    const score = input.value === '85' ? 86 : 85;
    input.value = String(score);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { subject, studentId, score, previous: input.defaultValue || '' };
  })()`);
  if (!target || !target.subject) throw new Error('لا خلية درجة قابلة للتعديل في شاشة الامتحانات');
  await page.evaluate(`(async () => { window.__e2eToasts = []; const original = window.showToast; window.showToast = function (m) { window.__e2eToasts.push(String(m)); return original.apply(this, arguments); }; await saveExamForStudent(${JSON.stringify(target.subject)}, ${JSON.stringify(target.studentId)}); return true; })()`);
  await sleep(4000);
  const exams = await readCollection('exams');
  const record = exams.find(e => String(e.studentId) === String(target.studentId) && String(e.subject) === String(target.subject));
  if (!record) {
    const toasts = await page.evaluate('(window.__e2eToasts || []).join(" | ")');
    throw new Error(`لم يُكتب سجل امتحان للدارس ${target.studentId} في مادة ${target.subject}${toasts ? ` — رسائل الشاشة: ${toasts}` : ''}`);
  }
  if (Number(record.score) !== Number(target.score)) throw new Error(`الدرجة المحفوظة ${record.score} والمطلوبة ${target.score}`);
  return { subject: target.subject, studentId: target.studentId, score: record.score, total: exams.length };
}

/* ٤ · اعتماد نتيجة: احتساب النتيجة ثم اعتمادها بالأب الكاهن (المرحلة النهائية)،
   ثم قراءة حالة النتيجة من مستند الدارس. */
export async function approveResult(page) {
  const target = await page.evaluate(`(function(){
    const students = (typeof AppData !== 'undefined' && Array.isArray(AppData.students)) ? AppData.students : [];
    const created = students.find(s => String(s.name || '').startsWith('دارس اختبار'));
    const student = created || students[0];
    if (!student) return null;
    return { studentId: String(student.id), name: String(student.name || ''), termId: String(TermPerformance.currentTermId() || '') };
  })()`);
  if (!target || !target.termId) throw new Error('لا دارس أو لا ترم حالي لاحتساب نتيجته');
  await page.evaluate(`(function(){ window.__e2eToasts = []; const original = window.showToast; window.showToast = function (m) { window.__e2eToasts.push(String(m)); return original.apply(this, arguments); }; })()`);
  await page.evaluate(`(async () => { await computeStudentTermResult(${JSON.stringify(target.studentId)}, ${JSON.stringify(target.termId)}); return true; })()`);
  await sleep(5000);
  const computed = await page.evaluate(`(function(){
    const student = AppData.students.find(s => String(s.id) === ${JSON.stringify(target.studentId)});
    const list = (student && Array.isArray(student.academicTerms)) ? student.academicTerms : [];
    const term = list.find(item => String(item.termId) === ${JSON.stringify(target.termId)}) || null;
    return { status: term ? term.resultStatus : null, verdict: term ? (term.verdictLabel || '') : '', toasts: (window.__e2eToasts || []).slice() };
  })()`);
  if (!computed.status) throw new Error(`لم تُحتسب النتيجة: ${computed.toasts.join(' | ') || 'لا رسالة'}`);
  await page.evaluate(`(async () => { await approveStudentTermResult(${JSON.stringify(target.studentId)}, ${JSON.stringify(target.termId)}); return true; })()`);
  await sleep(1500);
  const modalOpen = await page.evaluate("Boolean([...document.querySelectorAll('button')].find(b => (b.textContent || '').includes('الاعتماد')))");
  if (!modalOpen) throw new Error(`نافذة الاعتماد لم تُفتح: ${await page.evaluate('(window.__e2eToasts || []).join(" | ")')}`);
  await page.evaluate(`(async () => { await confirmApproveTermResult(); return true; })()`);
  await sleep(5000);
  const students = await readCollection('students');
  const doc = students.find(s => String(s.id) === String(target.studentId));
  const term = (doc && Array.isArray(doc.academicTerms))
    ? (doc.academicTerms.find(item => String(item.termId) === String(target.termId)) || null)
    : null;
  if (!term) throw new Error(`مستند الدارس ${target.studentId} لا يحمل ترم ${target.termId}`);
  if (String(term.resultStatus) !== 'approved') {
    const toasts = await page.evaluate('(window.__e2eToasts || []).join(" | ")');
    throw new Error(`النتيجة لم تُعتمد (الحالة: ${term.resultStatus})${toasts ? ` — رسائل الشاشة: ${toasts}` : ''}`);
  }
  return { studentId: target.studentId, name: target.name, termId: target.termId, status: term.resultStatus, approvedBy: term.approvedBy || term.finalApprovedBy || '' };
}

/* ٥ · تصدير تقرير: التقرير يُفتح، ثم CSV يُصدَّر فعلاً، ويُقرأ محتوى الملف
   الناتج — لا يكفي أن الزر لا يشتكي. */
export async function exportReport(page) {
  await call(page, "State.setTab('reports')", 'الانتقال إلى مركز التقارير');
  await sleep(1200);
  await call(page, "reportsSetSection('students')", 'قسم تقارير الدارسين');
  await sleep(2500);
  await page.waitFor("Boolean(document.querySelector('#reportsCenterBody table tbody tr'))", { timeout: 25000, label: 'جدول التقرير' });
  const prepared = await page.evaluate(`(function(){
    window.__e2eDownload = null;
    const proto = HTMLAnchorElement.prototype;
    if (!proto.__e2ePatched) {
      const original = proto.click;
      proto.click = function () { window.__e2eDownload = { href: this.href, name: this.download || '' }; return undefined; };
      proto.__e2ePatched = true;
    }
    /* الملف نفسه يُحتفظ به قبل أن يُلغى رابطه: التصدير ينادي revoke فورًا بعد
       الضغط، فلا يمكن قراءة المحتوى من الرابط لاحقًا */
    if (!URL.__e2ePatched) {
      const create = URL.createObjectURL.bind(URL);
      URL.createObjectURL = function (blob) { window.__e2eBlob = blob; return create(blob); };
      URL.__e2ePatched = true;
    }
    const firstRow = document.querySelector('#reportsCenterBody table tbody tr');
    return { report: (ReportsCenter.last && ReportsCenter.last.def && ReportsCenter.last.def.label) || '', firstCell: firstRow ? firstRow.innerText.replace(/\\s+/g, ' ').trim().slice(0, 60) : '' };
  })()`);
  await page.evaluate(`(async () => { window.__e2eToasts = []; const original = window.showToast; window.showToast = function (m) { window.__e2eToasts.push(String(m)); return original.apply(this, arguments); }; reportsExportCSV(); return true; })()`);
  await sleep(1500);
  const download = await page.evaluate(`(async () => {
    const info = window.__e2eDownload;
    if (!info) return { missing: true, toasts: (window.__e2eToasts || []) };
    const blob = window.__e2eBlob;
    const text = blob ? await blob.text() : await (await fetch(info.href)).text();
    return { name: info.name, bytes: text.length, head: text.slice(0, 200), text: text.slice(0, 4000), toasts: (window.__e2eToasts || []) };
  })()`);
  if (download.missing) throw new Error(`لم يُنتج التصدير ملفًا${download.toasts.length ? ` — رسائل الشاشة: ${download.toasts.join(' | ')}` : ''}`);
  if (!download.name.endsWith('.csv')) throw new Error(`اسم الملف ليس CSV: ${download.name}`);
  if (download.bytes < 50) throw new Error(`ملف التصدير شبه فارغ (${download.bytes} بايت)`);
  if (!/كود الدارس/.test(download.head)) throw new Error(`رأس الملف لا يحمل أعمدة التقرير: ${download.head.slice(0, 80)}`);
  const lines = String(download.text || '').split(String.fromCharCode(10)).filter(line => line.trim()).length;
  if (lines < 2) throw new Error(`الملف بلا صفوف بيانات (${lines} سطر)`);
  return { report: prepared.report, firstCell: prepared.firstCell, file: download.name, bytes: download.bytes, lines };
}

export const FLOWS = [
  { key: 'create-student', label: '١ · إنشاء دارس من الأول للآخر', run: createStudent },
  { key: 'save-attendance', label: '٢ · حفظ حضور دارس', run: saveAttendance },
  { key: 'save-exam', label: '٣ · حفظ درجة امتحان', run: saveExam },
  { key: 'approve-result', label: '٤ · اعتماد نتيجة الترم', run: approveResult },
  { key: 'export-report', label: '٥ · تصدير تقرير', run: exportReport }
];
