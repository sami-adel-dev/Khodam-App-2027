const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Spark deployment has one Firebase project and no Cloud Functions target', () => {
  const config = read('public/js/core/config.js');
  const firebaserc = JSON.parse(read('.firebaserc'));
  const firebaseJson = JSON.parse(read('firebase.json'));
  const projectId = config.match(/projectId:\s*"([^"]+)"/)?.[1];

  assert.match(projectId, /^[a-z0-9][a-z0-9-]{2,}$/, 'رقم مشروع Firebase صالح');
  /* المشروع الحالي هو المدمج في الإعداد، والقديم يبقى أرشيفًا باسمه */
  assert.equal(firebaserc.projects.default, projectId, 'الافتراضي هو المشروع المدمج');
  assert.equal(firebaserc.projects.v5, projectId, 'alias v5 هو المشروع المدمج');
  assert.equal(firebaserc.projects.archive, 'khodam-app-39d79', 'القديم يبقى أرشيفًا');
  assert.equal(firebaserc.projects['khodam-app'], 'khodam-app-39d79');
  assert.equal(firebaserc.projects.staging, 'khodam-app-39d79');
  assert.equal(firebaseJson.functions, undefined);
  assert.equal(firebaseJson.hosting[0].target, 'v5', 'الـhosting الحالي هو target المشروع الجديد');
});

test('the browser Firebase module has no unresolved Cloud Functions import', () => {
  const client = read('public/js/core/firebase.js');
  const importMap = read('public/index.html');

  assert.doesNotMatch(client, /firebase\/functions|httpsCallable|getFunctions/);
  assert.match(importMap, /"firebase\/firestore"/);
  assert.match(importMap, /"firebase\/auth"/);
});

test('the trusted local provisioning script is syntactically valid', () => {
  execFileSync(process.execPath, ['--check', 'scripts/provision-managed-account.mjs'], {
    cwd: root,
    stdio: 'pipe'
  });
});
