import mongoose from 'mongoose';
import './Contact.js';
import './Tag.js';

const leadSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Lead name is required'],
      trim: true,
      maxlength: [100, 'Lead name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Phone cannot exceed 50 characters'],
    },
    companyName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Company name cannot exceed 200 characters'],
    },
    source: {
      type: String,
      trim: true,
      default: 'website',
    },
    // Stored as a plain string (not a hard Mongoose enum) so statuses can be admin-configured later
    status: {
      type: String,
      trim: true,
      default: 'new',
    },
    notes: {
      type: String,
      default: '',
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    convertedContactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    convertedDealId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deal',
      default: null,
    },
    score: {
      type: Number,
      default: 0,
      index: true,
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

leadSchema.index({ name: 'text', companyName: 'text', email: 'text' });
leadSchema.index({ email: 1 });
leadSchema.index({ status: 1 });
leadSchema.index({ ownerId: 1 });
leadSchema.index({ tags: 1 });

// Ensure in-memory compiled model recompiles if customFields or score was missing
if (mongoose.models.Lead && (!mongoose.models.Lead.schema.paths['customFields'] || !mongoose.models.Lead.schema.paths['score'])) {
  delete mongoose.models.Lead;
}

export default mongoose.models.Lead || mongoose.model('Lead', leadSchema);

