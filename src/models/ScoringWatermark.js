import mongoose from 'mongoose';

const scoringWatermarkSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'cron_scoring',
      index: true,
    },
    isLocked: {
      type: Boolean,
      default: false,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lockToken: {
      type: String,
      default: null,
    },
    // Watermark for incremental website events: initial value is Epoch 0 (new Date(0))
    eventsWatermark: {
      type: Date,
      default: () => new Date(0),
    },
    // Watermark for newly identified visitors backfill: initial value is Epoch 0 (new Date(0))
    visitorsIdentifiedWatermark: {
      type: Date,
      default: () => new Date(0),
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Idempotently ensures the singleton 'cron_scoring' watermark document exists
 * with initial watermarks set to new Date(0).
 * Safe under concurrency via unique index on { key: 1 }.
 */
export async function ensureScoringWatermark() {
  const ScoringWatermark = mongoose.models.ScoringWatermark || mongoose.model('ScoringWatermark', scoringWatermarkSchema);
  await ScoringWatermark.updateOne(
    { key: 'cron_scoring' },
    {
      $setOnInsert: {
        key: 'cron_scoring',
        isLocked: false,
        lockedAt: null,
        lockToken: null,
        eventsWatermark: new Date(0),
        visitorsIdentifiedWatermark: new Date(0),
      },
    },
    { upsert: true }
  );
}

export default mongoose.models.ScoringWatermark || mongoose.model('ScoringWatermark', scoringWatermarkSchema);
