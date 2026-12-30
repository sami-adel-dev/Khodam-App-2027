import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from '../project-id.mjs';
/* يُعاد تصديره لمن يستورده من هنا */
export { PROJECT_ID };

export const MIGRATIONS = {
  'MIG-2026-001': {
    migrationId: 'MIG-2026-001',
    fromVersion: '1.4.x / legacy',
    toVersion: '2.0.0',
    affectedCollections: ['students', 'servants'],
    rollbackPlan: 'Unset schemaVersion/newly added archived fields or restore pre-migration backup JSON.',
    computePatch(data) {
      const patch = {};
      if (data.archived === undefined) patch.archived = data.accountStatus === 'archived';
      if (!data.schemaVersion) patch.schemaVersion = '2.0.0';
      return Object.keys(patch).length ? patch : null;
    }
  },
  'MIG-2026-002': {
    migrationId: 'MIG-2026-002',
    fromVersion: '1.4.x / 1.5.2',
    toVersion: '2.0.0',
    affectedCollections: ['settings'],
    rollbackPlan: 'Reset runtimeControls in settings/main to disabled defaults.',
    computePatch(data) {
      if (data.runtimeControls && data.runtimeControls.maintenanceMode && data.runtimeControls.readOnlyMode) {
        return null;
      }
      return {
        runtimeControls: {
          maintenanceMode: { enabled: false, message: 'النظام في وضع الصيانة حالياً، يرجى المحاولة لاحقاً.', updatedAt: '', updatedBy: '' },
          readOnlyMode: { enabled: false, message: 'النظام في وضع القراءة فقط حالياً؛ لا يمكن حفظ تعديلات جديدة.', updatedAt: '', updatedBy: '' },
          featureFlags: { enableReportsExport: true, enableExcelImport: true, enableBackupDelegation: true, enableStudentSelfView: true }
        }
      };
    }
  }
};

export function planMigrationBatches({ migrationId, docsByCollection = {}, batchSize = 200, startAfterId = '' } = {}) {
  const mig = MIGRATIONS[migrationId];
  if (!mig) throw new Error(`Unknown migration: ${migrationId}`);
  const operations = [];
  for (const col of mig.affectedCollections) {
    const docs = [...(docsByCollection[col] || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    for (const d of docs) {
      const key = `${col}/${d.id}`;
      if (startAfterId && key <= startAfterId) continue;
      const patch = mig.computePatch(d.data || {});
      if (patch) {
        operations.push({ collection: col, id: d.id, checkpoint: key, patch });
      }
    }
  }
  const batches = [];
  for (let i = 0; i < operations.length; i += batchSize) {
    batches.push(operations.slice(i, i + batchSize));
  }
  return {
    migrationId,
    fromVersion: mig.fromVersion,
    toVersion: mig.toVersion,
    totalOperations: operations.length,
    batchSize,
    totalBatches: batches.length,
    batches,
    rollbackPlan: mig.rollbackPlan
  };
}

function parseArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

async function runCli() {
  const migrationId = parseArg('--migration', 'MIG-2026-001');
  const execute = process.argv.includes('--execute');
  const batchSize = Math.max(1, Math.min(400, Number(parseArg('--batch-size', '200')) || 200));
  const startAfterId = parseArg('--start-after', '');
  const backupPath = parseArg('--backup', '');
  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

  if (!isEmulator && process.env.FIREBASE_PROJECT_CONFIRM?.trim() !== PROJECT_ID) {
    throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID}.`);
  }
  if (execute) {
    if (!isEmulator && process.env.MIGRATION_CONFIRM?.trim() !== `MIGRATE-${PROJECT_ID}`) {
      throw new Error(`Set MIGRATION_CONFIRM=MIGRATE-${PROJECT_ID} to execute writes.`);
    }
    if (!backupPath || !fs.existsSync(backupPath)) {
      throw new Error('Provide an existing --backup <path.json> file before executing a migration.');
    }
    const parsedBackup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    if (!parsedBackup?.collections || typeof parsedBackup.collections !== 'object') {
      throw new Error('Backup verification failed: invalid backup JSON structure.');
    }
  }

  const app = initializeApp({
    ...(isEmulator ? {} : { credential: applicationDefault() }),
    projectId: PROJECT_ID
  });
  const db = getFirestore(app);
  const mig = MIGRATIONS[migrationId];
  if (!mig) throw new Error(`Unknown migration: ${migrationId}`);

  const docsByCollection = {};
  for (const col of mig.affectedCollections) {
    const snap = await db.collection(col).get();
    docsByCollection[col] = snap.docs.map(d => ({ id: d.id, data: d.data() }));
  }

  const plan = planMigrationBatches({ migrationId, docsByCollection, batchSize, startAfterId });
  console.log(`Migration ${migrationId} (${mig.fromVersion} -> ${mig.toVersion}) | mode=${execute ? 'EXECUTE' : 'DRY-RUN'}`);
  console.log(`Planned operations: ${plan.totalOperations} across ${plan.totalBatches} batch(es).`);
  console.log(`Rollback plan: ${plan.rollbackPlan}`);

  if (!execute) {
    console.log('Sample operations:', JSON.stringify(plan.batches[0]?.slice(0, 5) || [], null, 2));
    return;
  }

  let applied = 0;
  let lastCheckpoint = startAfterId;
  for (let bIdx = 0; bIdx < plan.batches.length; bIdx++) {
    const chunk = plan.batches[bIdx];
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(db.doc(`${op.collection}/${op.id}`), {
        ...op.patch,
        migratedAt: FieldValue.serverTimestamp(),
        lastMigrationId: migrationId
      }, { merge: true });
      lastCheckpoint = op.checkpoint;
    }
    await batch.commit();
    applied += chunk.length;
    console.log(`Committed batch ${bIdx + 1}/${plan.totalBatches} (applied=${applied}, checkpoint=${lastCheckpoint})`);
  }

  await db.collection('sensitiveAuditLogs').add({
    operationType: 'database_migration',
    migrationId,
    scope: mig.affectedCollections.join(','),
    affectedCount: applied,
    lastCheckpoint,
    result: 'success',
    timestamp: FieldValue.serverTimestamp()
  });
  console.log(`✅ Migration ${migrationId} completed (${applied} docs updated).`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli().catch((err) => {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  });
}
