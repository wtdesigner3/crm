import mongoose from 'mongoose';
import './Lead.js';
import './ScoringRule.js';

export const SOURCE_TYPES = ['website_event', 'activity', 'quote', 'lead'];

const leadScoreEventSchema = new mongoose.Schema(
  {
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      required: [true, 'leadId is required'],
      index: true,
    },
    ruleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScoringRule',
      required: [true, 'ruleId is required'],
      index: true,
    },
    points: {
      type: Number,
      required: [true, 'Points are required'],
      validate: {
        validator: Number.isInteger,
        message: 'Points must be an integer',
      },
    },
    reason: {
      type: String,
      required: [true, 'Human-readable reason is required'],
      trim: true,
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    sourceType: {
      type: String,
      required: [true, 'sourceType is required'],
      enum: {
        values: SOURCE_TYPES,
        message: '{VALUE} is not a valid score sourceType',
      },
      index: true,
    },
    sourceId: {
      type: String,
      required: [true, 'sourceId is required'],
      trim: true,
      maxlength: [255, 'sourceId cannot exceed 255 characters'],
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Unique compound index strictly guarantees idempotency per source event
leadScoreEventSchema.index(
  { leadId: 1, ruleId: 1, sourceType: 1, sourceId: 1 },
  { unique: true }
);

// Fast chronological ledger queries per lead
leadScoreEventSchema.index({ leadId: 1, occurredAt: -1 });

export default mongoose.models.LeadScoreEvent || mongoose.model('LeadScoreEvent', leadScoreEventSchema);
