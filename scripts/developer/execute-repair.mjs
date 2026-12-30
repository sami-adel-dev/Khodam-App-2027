import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

import { PROJECT_ID } from '../project-id.mjs';
/* يُعاد تصديره لمن يستورده من هنا */
export { PROJECT_ID };

export function buildRepairOperations({ planCodes = [], docsByCollection = {}, now = Date.now() } = {}) {
  const codes = new Set(planCodes);
  const ops = [];

  if (codes.has('ARCHIVED_PROFILE_STILL_ACTIVE')) {
    for (const col of ['servants', 'priest', 'admins']) {
      for (const d of (docsByCollection[col] || [])) {
        const data = d.data || {};
        if ((data.archived === true || data.accountStatus === 'archived') && data.active === true) {
          ops.push({
            code: 'ARCHIVED_PROFILE_STILL_ACTIVE',
            collection: col,
            id: d.id,
            before: { archived: data.archived, accountStatus: data.accountStatus, active: true },
            patch: { active: false }
          });
        }
      }
    }
  }

  if (codes.has('EXPIRED_ACTIVE_ASSIGNMENTS')) {
    for (const d of (docsByCollection.authorizationAssignments || [])) {
      const data = d.data || {};
      const rawEnd = data.endDateTs ?? data.validUntil;
      const endMs = typeof rawEnd === 'number'
        ? rawEnd
        : (typeof rawEnd?.toMillis === 'function' ? rawEnd.toMillis() : Date.parse(rawEnd || ''));
      if (data.status === 'active' && data.active !== false && Number.isFinite(endMs) && now > endMs) {
        ops.push({
          code: 'EXPIRED_ACTIVE_ASSIGNMENTS',
          collection: 'authorizationAssignments',
          id: d.id,
          before: { status: data.status },
          patch: { status: 'expired' }
        });
      }
    }
  }

  return ops;
}

function parseArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

async function runCli() {
  const rawCodes = parseArg('--plan-codes', '');
  const planCodes = rawCodes.split(',').map(s => s.trim()).filter(Boolean);
  const execute = process.argv.includes('--execute');
  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

  if (!planCodes.length) {
    throw new Error('Provide --plan-codes "CODE1,CODE2".');
  }
  if (!isEmulator && process.env.FIREBASE_PROJECT_CONFIRM?.trim() !== PROJECT_ID) {
    throw new Error(`Set FIREBASE_PROJECT_CONFIRM=${PROJECT_ID}.`);
  }
  if (execute && !isEmulator && process.env.REPAIR_CONFIRM?.trim() !== `REPAIR-${PROJECT_ID}`) {
    throw new Error(`Set REPAIR_CONFIRM=REPAIR-${PROJECT_ID} to execute approved repairs.`);
  }

  const app = initializeApp({
    ...(isEmulator ? {} : { credential: applicationDefault() }),
    projectId: PROJECT_ID
  });
  const db = getFirestore(app);
  const readCol = async (name) => {
    const snap = await db.collection(name).get();
    return snap.docs.map(d => ({ id: d.id, data: d.data() }));
  };
  const docsByCollection = {
    servants: await readCol('servants'),
    priest: await readCol('priest'),
    admins: await readCol('admins'),
    authorizationAssignments: await readCol('authorizationAssignments')
  };

  const ops = buildRepairOperations({ planCodes, docsByCollection });
  console.log(`Repair mode=${execute ? 'EXECUTE' : 'DRY-RUN'} | planned=${ops.length}`);
  if (!execute) {
    console.log('Preview:', JSON.stringify(ops.slice(0, 10), null, 2));
    return;
  }

  for (const op of ops) {
    await db.doc(`${op.collection}/${op.id}`).set(op.patch, { merge: true });
  }
  await db.collection('sensitiveAuditLogs').add({
    operationType: 'approved_repair_execution',
    scope: planCodes.join(','),
    affectedCount: ops.length,
    result: 'success',
    timestamp: FieldValue.serverTimestamp()
  });
  console.log(`✅ Executed ${ops.length} approved repair operations.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli().catch((err) => {
    console.error('❌ Repair failed:', err.message);
    process.exit(1);
  });
}
