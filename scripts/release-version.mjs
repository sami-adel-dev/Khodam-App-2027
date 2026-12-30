#!/usr/bin/env node
/* أمر الإصدار: رقم واحد يُكتب في ثلاثة ملفات، ثم يُفحص.

   `npm run release:version 4.2.0`

   - يرفض رقمًا غير صالح، أو مساويًا للحالي، أو أقل منه.
   - يكتب package.json وAPP_VERSION وSW_VERSION معًا، فلا يبقى إصدار منشور
     برقم قديم في الكاش (اسم الكاش يتبع الرقم، وهو ما يمسح القديم على الأجهزة).
   - يشغّل اختبار النسخة نفسه، فإن اختلفت الثلاثة يفشل الأمر.

   لا يعمل commit: المطوّر يراجع الفرق ثم يرفع. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

export function normalizeVersion(input) {
  const value = String(input || '').trim().replace(/^v/i, '');
  if (!VERSION_PATTERN.test(value)) return null;
  return value;
}

export function parseVersion(value) {
  const clean = normalizeVersion(value);
  if (!clean) return null;
  return clean.split('.').map(Number);
}

/* هل الجديد أعلى من الحالي؟ (مقارنة رقمية لا نصية: 4.10.0 أعلى من 4.9.0) */
export function isHigherVersion(next, current) {
  const a = parseVersion(next);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

/* الكتابة الذرية: ملف مؤقت ثم إعادة تسمية، فلا يبقى ملف نصف مكتوب لو انقطع
   الأمر في منتصفه */
function writeAtomic(file, content) {
  const temp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(temp, content);
  fs.renameSync(temp, file);
}

export function bumpFiles({ root, version }) {
  const clean = normalizeVersion(version);
  if (!clean) throw new Error(`رقم إصدار غير صالح: ${version} (المطلوب مثل 4.2.0)`);
  const targets = [
    { file: 'package.json', apply: text => text.replace(/("version"\s*:\s*")[^"]+(")/, `$1${clean}$2`) },
    { file: 'public/js/core/constants.js', apply: text => text.replace(/(const APP_VERSION = ')[^']+(')/, `$1${clean}$2`) },
    { file: 'public/sw.js', apply: text => text.replace(/(const SW_VERSION = 'v)[^']+(')/, `$1${clean}$2`) }
  ];
  const changed = [];
  for (const target of targets) {
    const full = path.join(root, target.file);
    const before = fs.readFileSync(full, 'utf8');
    const after = target.apply(before);
    if (after === before) continue;
    writeAtomic(full, after);
    changed.push(target.file);
  }
  return changed;
}

export function currentVersion(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  return String(pkg.version || '');
}

function main(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const requested = argv[0];
  if (!requested) {
    console.error('الاستخدام: npm run release:version 4.2.0');
    return 1;
  }
  const clean = normalizeVersion(requested);
  if (!clean) {
    console.error(`⛔ رقم إصدار غير صالح: ${requested} — المطلوب مثل 4.2.0`);
    return 1;
  }
  const current = currentVersion(root);
  if (clean === current) {
    console.error(`⛔ الإصدار الحالي ${current} هو المطلوب نفسه: لا شيء يتغيّر`);
    return 1;
  }
  if (!isHigherVersion(clean, current)) {
    console.error(`⛔ ${clean} أقل من الإصدار الحالي ${current}: الإصدار لا ينزل`);
    return 1;
  }
  const changed = bumpFiles({ root, version: clean });
  console.log(`الإصدار: ${current} → ${clean}`);
  console.log(`الملفات: ${changed.join('، ')}`);
  try {
    execFileSync(process.execPath, ['--test', 'tests/service-worker-version.test.cjs'], { cwd: root, stdio: 'inherit' });
  } catch (_) {
    console.error('⛔ اختبار النسخة فشل بعد التعديل: راجع الملفات الثلاثة');
    return 1;
  }
  console.log('✅ الثلاثة على الرقم نفسه. راجع الفرق ثم ارفع.');
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exit(main(process.argv.slice(2)));
}
