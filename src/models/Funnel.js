import mongoose from 'mongoose';
import './WebsiteSite.js';
import './User.js';

const funnelStepSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: {
        values: ['page_view', 'lead_created', 'lead_status', 'deal_created', 'deal_won'],
        message: '{VALUE} is not a valid funnel step type',
      },
      required: [true, 'Step type is required'],
    },
    matcher: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Matcher cannot exceed 500 characters'],
    },
    label: {
      type: String,
      default: '',
      trim: true,
      maxlength: [100, 'Step label cannot exceed 100 characters'],
    },
    order: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  { _id: true }
);

const funnelSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Funnel name is required'],
      trim: true,
      maxlength: [100, 'Funnel name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    siteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSite',
      default: null, // Nullable: null evaluates across all sites; ObjectId evaluates specific site
      index: true,
    },
    steps: {
      type: [funnelStepSchema],
      validate: {
        validator: function (steps) {
          return Array.isArray(steps) && steps.length >= 2;
        },
        message: 'A funnel must contain at least 2 steps',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

funnelSchema.index({ siteId: 1, isActive: 1 });
funnelSchema.index({ createdAt: -1 });

export default mongoose.models.Funnel || mongoose.model('Funnel', funnelSchema);
