import mongoose from 'mongoose';

const visitSchema = new mongoose.Schema(
  {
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
    salespersonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Salesperson is required for field visits'],
    },
    scheduledAt: {
      type: Date,
      required: [true, 'Scheduled date and time is required'],
    },
    purpose: {
      type: String,
      trim: true,
      default: '',
    },
    // Plain string (not strict enum) for future configurability: e.g. 'planned', 'completed', 'cancelled'
    status: {
      type: String,
      trim: true,
      default: 'planned',
    },
    location: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      default: '',
    },
    outcome: {
      type: String,
      default: '',
    },
    nextAction: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Compound and lookup indexes
visitSchema.index({ salespersonId: 1, scheduledAt: -1 });
visitSchema.index({ contactId: 1, scheduledAt: -1 });
visitSchema.index({ companyId: 1, scheduledAt: -1 });
visitSchema.index({ status: 1 });

export default mongoose.models.Visit || mongoose.model('Visit', visitSchema);
