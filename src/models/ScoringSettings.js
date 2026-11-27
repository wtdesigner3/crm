import mongoose from 'mongoose';

const scoringSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'global_scoring_settings',
      unique: true,
      index: true,
    },
    // Cold threshold: score <= coldMax is Cold (default: 20)
    coldMax: {
      type: Number,
      default: 20,
      min: 0,
    },
    // Warm threshold: coldMax < score <= warmMax is Warm (default: 60); score > warmMax is Hot
    warmMax: {
      type: Number,
      default: 60,
      min: 1,
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Helper static to fetch or initialize the singleton global scoring settings.
 */
scoringSettingsSchema.statics.getSettings = async function () {
  let settings = await this.findOne({ key: 'global_scoring_settings' }).lean();
  if (!settings) {
    const created = await this.create({
      key: 'global_scoring_settings',
      coldMax: 20,
      warmMax: 60,
    });
    settings = created.toObject();
  }
  return settings;
};

/**
 * Derives the score band for a given numerical score based on settings.
 * Band is calculated at read time and is never stored on the Lead.
 * Missing or null scores are treated as 0.
 *
 * @param {number|null} score
 * @param {object} settings
 * @returns {'cold'|'warm'|'hot'}
 */
export function deriveScoreBand(score, settings = {}) {
  const num = typeof score === 'number' && !isNaN(score) ? score : 0;
  const coldMax = settings?.coldMax ?? 20;
  const warmMax = settings?.warmMax ?? 60;

  if (num <= coldMax) return 'cold';
  if (num <= warmMax) return 'warm';
  return 'hot';
}

if (mongoose.models.ScoringSettings && !mongoose.models.ScoringSettings.getSettings) {
  delete mongoose.models.ScoringSettings;
}

export default mongoose.models.ScoringSettings || mongoose.model('ScoringSettings', scoringSettingsSchema);
