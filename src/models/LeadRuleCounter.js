import mongoose from 'mongoose';
import './Lead.js';
import './ScoringRule.js';

const leadRuleCounterSchema = new mongoose.Schema(
  {
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      required: true,
      index: true,
    },
    ruleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScoringRule',
      required: true,
      index: true,
    },
    count: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

leadRuleCounterSchema.index({ leadId: 1, ruleId: 1 }, { unique: true });

export default mongoose.models.LeadRuleCounter || mongoose.model('LeadRuleCounter', leadRuleCounterSchema);
