import mongoose from 'mongoose';

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      maxlength: [200, 'Company name cannot exceed 200 characters'],
    },
    industry: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Industry cannot exceed 100 characters'],
    },
    website: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Website cannot exceed 200 characters'],
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'Phone cannot exceed 50 characters'],
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    tags: [
      {
        type: String,
        trim: true,
      },
    ],
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    customFields: {
      type: Map,
      of: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

companySchema.index({ name: 'text', industry: 'text' });
companySchema.index({ ownerId: 1 });

// Ensure in-memory compiled model recompiles if customFields was missing
if (mongoose.models.Company && !mongoose.models.Company.schema.paths['customFields']) {
  delete mongoose.models.Company;
}

export default mongoose.models.Company || mongoose.model('Company', companySchema);

