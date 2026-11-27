/**
 * Ad-hoc Cleanup Script for Leftover Phase 11 Test Deals
 *
 * SAFETY:
 * - Defaults to DRY RUN (no deletions performed).
 * - Prints every matching Deal _id, title, stageId, value, ownerId, and createdAt.
 * - Requires --confirm to actually delete matched documents.
 */

import dns from 'dns';
try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch {}

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import mongoose from 'mongoose';
import Deal from '../src/models/Deal.js';
import { assertScriptTargetsTestDb } from '../scripts/lib/requireTestDbOnly.mjs';

const TEST_TITLES = [
  'Audit Test Deal',
  'Audit Test Deal (Updated)',
  'Enterprise License, Tier "A"\nSpecial',
];

async function cleanupLeftovers() {
  const isConfirmed = process.argv.includes('--confirm');
  const dbName = await assertScriptTargetsTestDb('tests/cleanup_leftovers.mjs');

  const matches = await Deal.find({ title: { $in: TEST_TITLES } })
    .select('_id title value currency stageId ownerId createdAt')
    .sort({ createdAt: 1 })
    .lean();

  console.log(`\n[cleanup_leftovers] Database: ${dbName}`);
  console.log(`[cleanup_leftovers] Mode: ${isConfirmed ? 'APPLY (--confirm)' : 'DRY RUN (default)'}`);
  console.log(`[cleanup_leftovers] Matching deals found: ${matches.length}`);

  for (const d of matches) {
    console.log(
      `  - _id=${d._id} | title=${JSON.stringify(d.title)} | value=${d.value} ${d.currency || 'USD'} | stageId=${d.stageId} | ownerId=${d.ownerId} | createdAt=${d.createdAt?.toISOString?.() || d.createdAt}`
    );
  }

  if (!isConfirmed) {
    console.log('\n[DRY RUN] No records deleted. Pass --confirm to execute deletion.');
    await mongoose.disconnect();
    return;
  }

  if (matches.length === 0) {
    console.log('\nNothing to delete.');
    await mongoose.disconnect();
    return;
  }

  const ids = matches.map((m) => m._id);
  const res = await Deal.deleteMany({ _id: { $in: ids } });
  const remaining = await Deal.countDocuments();
  console.log(`\nDeleted deals (${res.deletedCount}): ${ids.map(String).join(', ')}`);
  console.log('Total remaining deals in database:', remaining);
  await mongoose.disconnect();
}

cleanupLeftovers().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
