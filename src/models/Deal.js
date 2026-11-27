import mongoose from 'mongoose';
import './Contact.js';
import './Company.js';
import './Pipeline.js';
import './PipelineStage.js';
import './Tag.js';

const dealSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Deal title is required'],
      trim: true,
      maxlength: [150, 'Deal title cannot exceed 150 characters'],
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    pipelineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pipeline',
      required: [true, 'Pipeline is required'],
    },
    stageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PipelineStage',
      required: [true, 'Pipeline stage is required'],
    },
    value: {
      type: Number,
      default: 0,
      min: [0, 'Deal value cannot be negative'],
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true,
    },
    expectedCloseDate: {
      type: Date,
      default: null,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lostReason: {
      type: String,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
    },
    customFields: {
      type: Map,
      of: mongoose.Schema.Types.Mixed,
      default: {},
    },
    tags: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tag',
      },
    ],
  },
  {
    timestamps: true,
  }
);

dealSchema.index({ pipelineId: 1, stageId: 1 });
dealSchema.index({ contactId: 1 });
dealSchema.index({ companyId: 1 });
dealSchema.index({ ownerId: 1 });
dealSchema.index({ closedAt: 1 });
dealSchema.index({ tags: 1 });

// Ensure in-memory compiled model recompiles if customFields was missing
if (mongoose.models.Deal && (!mongoose.models.Deal.schema.paths['closedAt'] || !mongoose.models.Deal.schema.paths['customFields'])) {
  delete mongoose.models.Deal;
}

export default mongoose.models.Deal || mongoose.model('Deal', dealSchema);

