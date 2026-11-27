/**
 * CRM Phase 14a: Backfill Quote.leadId from Converted Contacts / Deals
 *
 * Migration:
 * For each Quote without leadId, looks up Lead matching convertedContactId: quote.contactId
 * or convertedDealId: quote.dealId, and sets quote.leadId.
 *
 * Idempotency:
 * Safe to run multiple times. Filter { leadId: null } ensures only unlinked quotes are processed.
 *
 * Rollback:
 * To rollback, run:
 * db.quotes.updateMany({ _migration_p14a_backfilled: true }, { $unset: { leadId: "", _migration_p14a_backfilled: "" } })
 */

import { connectDB } from '../app/lib/config.js';
import Quote from '../models/Quote.js';
import Lead from '../models/Lead.js';

async function run() {
  const confirm = process.argv.includes('--confirm');
  await connectDB();
  console.log(`Connected to MongoDB. Starting Quote.leadId backfill (${confirm ? 'APPLY --confirm' : 'DRY RUN'})...`);

  const quotes = await Quote.find({
    $or: [{ leadId: null }, { leadId: { $exists: false } }],
  });

  console.log(`Found ${quotes.length} quotes without leadId.`);

  const plannedUpdates = [];
  for (const quote of quotes) {
    if (!quote.contactId && !quote.dealId) continue;

    const orConditions = [];
    if (quote.contactId) orConditions.push({ convertedContactId: quote.contactId });
    if (quote.dealId) orConditions.push({ convertedDealId: quote.dealId });

    const linkedLead = await Lead.findOne({ $or: orConditions }).select('_id').lean();
    if (linkedLead) {
      plannedUpdates.push({ quoteId: quote._id, quoteNumber: quote.quoteNumber, leadId: linkedLead._id });
      console.log(`  - Quote _id=${quote._id} (${quote.quoteNumber || 'unnumbered'}) -> leadId=${linkedLead._id}`);
    }
  }

  if (!confirm) {
    console.log(`[DRY RUN] ${plannedUpdates.length} quote(s) would be updated. Pass --confirm to apply.`);
    process.exit(0);
  }

  let updatedCount = 0;
  for (const item of plannedUpdates) {
    await Quote.updateOne(
      { _id: item.quoteId },
      {
        $set: {
          leadId: item.leadId,
          _migration_p14a_backfilled: true,
        },
      }
    );
    updatedCount++;
  }

  console.log(`Successfully backfilled ${updatedCount} quotes with linked leadId.`);
  process.exit(0);
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
