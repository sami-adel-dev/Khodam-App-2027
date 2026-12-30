/* ============================================================
   رقم المشروع لسكربتات الإدارة: من البيئة، ويرجع إلى مشروع الخدمة الحالي
   (khodam-prod-2027) إن لم يُحدَّد. المشروع القديم khodam-app-39d79 بقى
   أرشيفًا معزولًا، وماينفعش يكون افتراضيًا لأي سكربت بيكتب.

   الرقم الثابت في مكان واحد هنا، وكل سكربت يقرأ منه ويؤكّد عليه قبل أي كتابة.

   الاستخدام على مشروع تانٍ:
     FIREBASE_PROJECT_ID=my-new-project FIREBASE_PROJECT_CONFIRM=my-new-project \
       npm run <script>
   ============================================================ */
export const DEFAULT_PROJECT_ID = 'khodam-prod-2027';

export const PROJECT_ID = String(process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID).trim();

/* نفس رقم المشروع في مكانين: الأول يقول أين نكتب، والثاني تأكيد صريح.
   اختلافهما يوقف السكربت قبل أن يلمس أي شيء. */
export function confirmedProject(value, envName = 'FIREBASE_PROJECT_CONFIRM') {
  const confirm = String(value || '').trim();
  if (confirm !== PROJECT_ID) {
    throw new Error(`Set ${envName}=${PROJECT_ID} to confirm the target project.`);
  }
  return PROJECT_ID;
}
