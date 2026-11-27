/**
 * CRM Phase 14a Migration / Backfill Script:
 * 1. Backfills `score: 0` on existing Lead documents where score is undefined or null.
 * 2. Backfills `identifiedAt` on existing WebsiteVisitor documents where `knownLeadId != null`
 *    using `visitor.updatedAt || visitor.firstSeenAt || visitor.createdAt || new Date(0)`.
 *
 * ROLLBACK INSTRUCTIONS (Per project migration rule):
 * - Lead score rollback:
 *   `db.leads.updateMany({}, { $unset: { score: "" } })`
 * - WebsiteVisitor identifiedAt rollback:
 *   `db.websitevisitors.updateMany({ knownLeadId: { $ne: null } }, { $unset: { identifiedAt: "" } })`
 */

import { connectDB } from '../app/lib/config.js';
import Lead from '../models/Lead.js';
import WebsiteVisitor from '../models/WebsiteVisitor.js';

export async function runBackfill({ confirm = false } = {}) {
  await connectDB();

  const leadsToUpdate = await Lead.find({
    $or: [{ score: { $exists: false } }, { score: null }],
  })
    .select('_id email name')
    .lean();

  const visitorsToUpdate = await WebsiteVisitor.find({
    knownLeadId: { $ne: null },
    identifiedAt: null,
  })
    .select('_id visitorId knownLeadId updatedAt firstSeenAt createdAt')
    .lean();

  console.log(`[backfill_lead_scores] Mode: ${confirm ? 'APPLY (--confirm)' : 'DRY RUN (default)'}`);
  console.log(`[backfill_lead_scores] Leads missing score: ${leadsToUpdate.length}`);
  for (const l of leadsToUpdate) {
    console.log(`  - Lead _id=${l._id} (${l.email || l.name || 'unnamed'})`);
  }
  console.log(`[backfill_lead_scores] WebsiteVisitors missing identifiedAt: ${visitorsToUpdate.length}`);
  for (const v of visitorsToUpdate) {
    console.log(`  - WebsiteVisitor _id=${v._id} (knownLeadId=${v.knownLeadId})`);
  }

  if (!confirm) {
    console.log('[DRY RUN] No records modified. Pass --confirm to apply.');
    return {
      dryRun: true,
      leadsMatched: leadsToUpdate.length,
      leadsModified: 0,
      visitorsMatched: visitorsToUpdate.length,
      visitorsUpdated: 0,
    };
  }

  const leadIds = leadsToUpdate.map((l) => l._id);
  const leadRes = leadIds.length
    ? await Lead.updateMany({ _id: { $in: leadIds } }, { $set: { score: 0 } })
    : { matchedCount: 0, modifiedCount: 0 };

  let visitorsUpdated = 0;
  for (const v of visitorsToUpdate) {
    const timestamp = v.updatedAt || v.firstSeenAt || v.createdAt || new Date(0);
    await WebsiteVisitor.updateOne({ _id: v._id }, { $set: { identifiedAt: timestamp } });
    visitorsUpdated++;
  }

  return {
    dryRun: false,
    leadsMatched: leadRes.matchedCount,
    leadsModified: leadRes.modifiedCount,
    visitorsUpdated,
  };
}

if (process.argv[1] && process.argv[1].endsWith('backfill_lead_scores.mjs')) {
  const confirm = process.argv.includes('--confirm');
  runBackfill({ confirm })
    .then((res) => {
      console.log('Phase 14a Backfill Result:', res);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Phase 14a Backfill Failed:', err);
      process.exit(1);
    });
}
