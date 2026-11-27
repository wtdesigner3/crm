/**
 * Stage Merge Migration Script (Duplicate Order-0 Pipeline Stage)
 *
 * Merges duplicate stage 6aa7ba473ee20d5c862d2409 ("New") into
 * surviving order-0 stage 6aa79f55a06bc1a76ed99ba6 (renamed to "New").
 *
 * Safety & Idempotency Guarantees:
 * - Defaults to DRY RUN (no DB writes). Pass --confirm to apply.
 * - Writes and fsync-flushes rollback manifest JSON BEFORE the first DB write.
 * - Safe to re-run after a partial apply (preserves original rollback manifest).
 * - Deletes duplicate stage ONLY after re-querying that zero deals reference it.
 * - Stops immediately on any write or verification error.
 * - Supports --rollback <manifest-path> [--confirm] to revert.
 */

import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Deal from '../src/models/Deal.js';

const DUPLICATE_STAGE_ID = '6aa7ba473ee20d5c862d2409';
const SURVIVING_STAGE_ID = '6aa79f55a06bc1a76ed99ba6';

const ACTIONABLE_REF_COLLECTIONS = new Set([
  'deals',
  'savedreports',
  'funnels',
  'scoringrules',
  'workflows',
  'pipelinestages',
]);

function parseArgs(argv) {
  const args = {
    confirm: argv.includes('--confirm'),
    name: 'New',
    rollbackPath: null,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--name' && argv[i + 1]) {
      args.name = argv[i + 1].trim();
      i++;
    } else if (argv[i] === '--rollback' && argv[i + 1]) {
      args.rollbackPath = argv[i + 1];
      i++;
    }
  }
  return args;
}

function writeAndFlushJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const fd = fs.openSync(filePath, 'w');
  try {
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function findExistingManifest(rollbackDir, stageId) {
  if (!fs.existsSync(rollbackDir)) return null;
  const files = fs
    .readdirSync(rollbackDir)
    .filter((f) => f.startsWith(`stage-merge-${stageId}-`) && f.endsWith('.json'))
    .sort();
  if (files.length === 0) return null;
  return path.join(rollbackDir, files[0]);
}

async function scanAllCollectionsForStageId(db, stageIdStr) {
  const cols = (await db.listCollections().toArray()).map((c) => c.name).sort();
  const report = [];
  for (const name of cols) {
    const docs = await db.collection(name).find({}).toArray();
    const matches = docs.filter((doc) => JSON.stringify(doc).includes(stageIdStr));
    if (matches.length > 0) {
      report.push({
        collection: name,
        actionable: ACTIONABLE_REF_COLLECTIONS.has(name),
        count: matches.length,
        ids: matches.map((m) => String(m._id)),
        docs: matches,
      });
    }
  }
  return report;
}

async function printPostStateSummary(db, manifestPath) {
  const stages = await db.collection('pipelinestages').find({}).sort({ order: 1, _id: 1 }).toArray();
  const totalDeals = await Deal.countDocuments({});

  const nameCounts = new Map();
  for (const s of stages) {
    const key = String(s.name || '').trim();
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
  }
  const duplicateNames = Array.from(nameCounts.entries()).filter(([, c]) => c > 1);

  console.log('\n--- AFTER COUNTS & VERIFICATION ---');
  console.log(`Total pipelinestages: ${stages.length}`);
  console.log(`Duplicate stage names count: ${duplicateNames.length}`);
  console.log(`Total deals: ${totalDeals}`);
  console.log('Deal counts per stage:');
  for (const s of stages) {
    const count = await db.collection('deals').countDocuments({
      stageId: { $in: [s._id, String(s._id)] },
    });
    console.log(`  - order=${s.order} | _id=${s._id} | name="${s.name}" | deals=${count}`);
  }
  if (manifestPath) {
    console.log(`Rollback manifest path: ${manifestPath}`);
  }
}

async function runRollback(args) {
  const resolvedPath = path.resolve(process.cwd(), args.rollbackPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Rollback manifest not found: ${resolvedPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));

  await connectDB();
  const db = mongoose.connection.db;
  console.log(`\n[Stage Merge Rollback] Database: ${db.databaseName}`);
  console.log(`[Stage Merge Rollback] Mode: ${args.confirm ? 'APPLY (--confirm)' : 'DRY RUN (default)'}`);
  console.log(`[Stage Merge Rollback] Manifest: ${resolvedPath}`);

  const beforeStages = await db.collection('pipelinestages').countDocuments({});
  const beforeDeals = await db.collection('deals').countDocuments({});
  console.log(`\nBefore counts -> pipelinestages: ${beforeStages}, deals: ${beforeDeals}`);

  console.log('\nPlanned rollback actions:');
  console.log(`  1. Re-insert deleted stage document _id=${manifest.deletedStage._id} ("${manifest.deletedStage.name}")`);
  console.log(
    `  2. Restore surviving stage _id=${manifest.survivingStage._id} name: "${manifest.survivingStage.newName}" -> "${manifest.survivingStage.previousName}"`
  );
  console.log(`  3. Move ${manifest.dealMoves.length} deal(s) back to stageId=${manifest.deletedStage._id}:`);
  for (const dm of manifest.dealMoves) {
    console.log(`     - Deal _id=${dm._id} ("${dm.title}") -> previousStageId=${dm.previousStageId}`);
  }

  if (!args.confirm) {
    console.log('\n[DRY RUN] No records modified. Re-run with --rollback <file> --confirm to revert.');
    await mongoose.disconnect();
    return;
  }

  const deletedStageDoc = {
    ...manifest.deletedStage,
    _id: new mongoose.Types.ObjectId(manifest.deletedStage._id),
    pipelineId: new mongoose.Types.ObjectId(manifest.deletedStage.pipelineId),
    createdAt: new Date(manifest.deletedStage.createdAt),
    updatedAt: new Date(manifest.deletedStage.updatedAt),
  };

  const exists = await db.collection('pipelinestages').findOne({ _id: deletedStageDoc._id });
  if (!exists) {
    const ins = await db.collection('pipelinestages').insertOne(deletedStageDoc);
    if (!ins.acknowledged) throw new Error('Failed to re-insert deleted stage document');
  }

  const renameRes = await db.collection('pipelinestages').updateOne(
    { _id: new mongoose.Types.ObjectId(manifest.survivingStage._id) },
    { $set: { name: manifest.survivingStage.previousName } }
  );
  if (!renameRes.acknowledged) throw new Error('Failed to restore surviving stage name');

  for (const dm of manifest.dealMoves) {
    const moveRes = await db.collection('deals').updateOne(
      { _id: new mongoose.Types.ObjectId(dm._id) },
      { $set: { stageId: new mongoose.Types.ObjectId(dm.previousStageId) } }
    );
    if (!moveRes.acknowledged) throw new Error(`Failed to restore deal ${dm._id}`);
  }

  const afterStages = await db.collection('pipelinestages').countDocuments({});
  const afterDeals = await db.collection('deals').countDocuments({});
  console.log(`\n[ROLLBACK APPLIED] After counts -> pipelinestages: ${afterStages}, deals: ${afterDeals}`);
  await mongoose.disconnect();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.rollbackPath) {
    await runRollback(args);
    return;
  }

  await connectDB();
  const db = mongoose.connection.db;

  console.log('\n======================================================');
  console.log(`STAGE MERGE MIGRATION (${args.confirm ? 'APPLY MODE' : 'DRY RUN MODE'})`);
  console.log(`Database: ${db.databaseName}`);
  console.log('======================================================');

  const duplicateStageObjId = new mongoose.Types.ObjectId(DUPLICATE_STAGE_ID);
  const survivingStageObjId = new mongoose.Types.ObjectId(SURVIVING_STAGE_ID);

  const duplicateStage = await db.collection('pipelinestages').findOne({ _id: duplicateStageObjId });
  const survivingStage = await db.collection('pipelinestages').findOne({ _id: survivingStageObjId });

  if (!survivingStage) {
    throw new Error(`Surviving stage ${SURVIVING_STAGE_ID} not found.`);
  }

  const rollbackDir = path.resolve(process.cwd(), 'scripts/rollbacks');
  const existingManifestPath = findExistingManifest(rollbackDir, DUPLICATE_STAGE_ID);

  const totalStagesBefore = await PipelineStage.countDocuments({});
  const totalDealsBefore = await Deal.countDocuments({});
  const dealsInDuplicate = await db
    .collection('deals')
    .find({ stageId: { $in: [duplicateStageObjId, DUPLICATE_STAGE_ID] } })
    .sort({ _id: 1 })
    .toArray();
  const dealsInSurvivingBefore = await db
    .collection('deals')
    .countDocuments({ stageId: { $in: [survivingStageObjId, SURVIVING_STAGE_ID] } });

  console.log('\n--- BEFORE COUNTS ---');
  console.log(`Total pipelinestages: ${totalStagesBefore}`);
  console.log(`Total deals: ${totalDealsBefore}`);
  console.log(`Duplicate stage (${DUPLICATE_STAGE_ID}): ${duplicateStage ? `present ("${duplicateStage.name}"), deals=${dealsInDuplicate.length}` : `already deleted, deals=${dealsInDuplicate.length}`}`);
  console.log(`Surviving stage (${SURVIVING_STAGE_ID} "${survivingStage.name}"): deals=${dealsInSurvivingBefore}`);

  if (!duplicateStage && dealsInDuplicate.length === 0 && survivingStage.name === args.name) {
    console.log('\n[IDEMPOTENT NO-OP] Merge is already complete (duplicate stage absent, 0 deals reference it, surviving stage named "New").');
    await printPostStateSummary(db, existingManifestPath ? path.relative(process.cwd(), existingManifestPath) : null);
    await mongoose.disconnect();
    return;
  }

  console.log('\n--- FULL REFERENCE SCAN FOR 6aa7ba473ee20d5c862d2409 ---');
  const refs = await scanAllCollectionsForStageId(db, DUPLICATE_STAGE_ID);
  for (const r of refs) {
    console.log(
      `  • ${r.collection}: ${r.count} doc(s) [${r.actionable ? 'ACTIONABLE' : 'HISTORICAL LOG (PRESERVED)'}] -> _ids: ${r.ids.join(', ')}`
    );
  }

  const unexpectedActionable = refs.filter(
    (r) => r.actionable && !['deals', 'pipelinestages'].includes(r.collection)
  );
  if (unexpectedActionable.length > 0) {
    throw new Error(`Unexpected actionable references found in collections: ${unexpectedActionable.map((r) => r.collection).join(', ')}`);
  }

  const rollbackManifest = {
    createdAt: new Date().toISOString(),
    database: db.databaseName,
    survivingStage: {
      _id: String(survivingStage._id),
      previousName: survivingStage.name,
      newName: args.name,
    },
    dealMoves: dealsInDuplicate.map((d) => ({
      _id: String(d._id),
      title: d.title,
      value: d.value,
      currency: d.currency || 'USD',
      previousStageId: String(d.stageId),
      newStageId: SURVIVING_STAGE_ID,
    })),
    deletedStage: duplicateStage || null,
  };

  console.log('\n--- PLANNED CHANGES ---');
  console.log(`1. Move ${dealsInDuplicate.length} deal(s) referencing ${DUPLICATE_STAGE_ID} -> ${SURVIVING_STAGE_ID}:`);
  for (const dm of rollbackManifest.dealMoves) {
    console.log(`   - Deal _id=${dm._id} ("${dm.title}", value=${dm.value} ${dm.currency})`);
  }
  console.log(
    survivingStage.name !== args.name
      ? `2. Rename surviving stage _id=${SURVIVING_STAGE_ID}: "${survivingStage.name}" -> "${args.name}"`
      : `2. Surviving stage _id=${SURVIVING_STAGE_ID} already named "${args.name}"`
  );
  console.log(
    duplicateStage
      ? `3. Re-query zero deal references, then delete duplicate stage _id=${DUPLICATE_STAGE_ID} ("${duplicateStage.name}")`
      : `3. Duplicate stage _id=${DUPLICATE_STAGE_ID} already deleted`
  );

  if (!existingManifestPath) {
    console.log('\n--- ROLLBACK MANIFEST PREVIEW ---');
    console.log(JSON.stringify(rollbackManifest, null, 2));
  } else {
    console.log(`\nExisting rollback manifest found (will be preserved on partial-apply re-run): ${path.relative(process.cwd(), existingManifestPath)}`);
  }

  if (!args.confirm) {
    console.log('\n[DRY RUN] No changes made to database. Pass --confirm to apply.');
    await mongoose.disconnect();
    return;
  }

  // Write and fsync-flush rollback manifest BEFORE the first database write (preserving prior manifest on partial re-run)
  let manifestFile = existingManifestPath;
  if (!manifestFile) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    manifestFile = path.join(rollbackDir, `stage-merge-${DUPLICATE_STAGE_ID}-${stamp}.json`);
    writeAndFlushJson(manifestFile, rollbackManifest);
    console.log(`\nWrote and fsync-flushed rollback manifest: ${manifestFile}`);
  } else {
    console.log(`\nPreserving existing rollback manifest: ${manifestFile}`);
  }

  // Step 1: Move deals referencing duplicate stage
  if (dealsInDuplicate.length > 0) {
    const moveIds = dealsInDuplicate.map((d) => d._id);
    const moveRes = await db.collection('deals').updateMany(
      { _id: { $in: moveIds }, stageId: { $in: [duplicateStageObjId, DUPLICATE_STAGE_ID] } },
      { $set: { stageId: survivingStageObjId } }
    );
    if (!moveRes.acknowledged || moveRes.matchedCount !== dealsInDuplicate.length) {
      throw new Error(
        `Deal move mismatch (expected matched=${dealsInDuplicate.length}, got matched=${moveRes.matchedCount}, acknowledged=${moveRes.acknowledged})`
      );
    }
  }

  // Step 2: Rename surviving stage to target name if needed
  if (survivingStage.name !== args.name) {
    const renameRes = await db.collection('pipelinestages').updateOne(
      { _id: survivingStageObjId },
      { $set: { name: args.name } }
    );
    if (!renameRes.acknowledged || renameRes.matchedCount !== 1) {
      throw new Error(`Failed to rename surviving stage ${SURVIVING_STAGE_ID}`);
    }
  }

  // Step 3: Re-query that ZERO deals still reference DUPLICATE_STAGE_ID before deleting stage
  const remainingRefCount = await db.collection('deals').countDocuments({
    stageId: { $in: [duplicateStageObjId, DUPLICATE_STAGE_ID] },
  });
  if (remainingRefCount !== 0) {
    throw new Error(
      `SAFETY ABORT: ${remainingRefCount} deal(s) still reference duplicate stage ${DUPLICATE_STAGE_ID}; refusing to delete stage.`
    );
  }

  // Step 4: Delete duplicate stage only after zero-reference verification succeeds
  if (duplicateStage) {
    const delRes = await db.collection('pipelinestages').deleteOne({ _id: duplicateStageObjId });
    if (!delRes.acknowledged || delRes.deletedCount !== 1) {
      throw new Error(`Failed to delete duplicate stage ${DUPLICATE_STAGE_ID} (deletedCount=${delRes.deletedCount})`);
    }
  }

  await printPostStateSummary(db, path.relative(process.cwd(), manifestFile));
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('\n[MIGRATION ERROR - STOPPED]:', err.message || err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
