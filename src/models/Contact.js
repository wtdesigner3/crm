import mongoose from 'mongoose';
import './Company.js';

const contactSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Contact name is required'],
      trim: true,
      maxlength: [100, 'Contact name cannot exceed 100 characters'],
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
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Job title cannot exceed 100 characters'],
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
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
    source: {
      type: String,
      trim: true,
      default: 'direct',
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

contactSchema.index({ name: 'text', email: 'text' });
contactSchema.index({ email: 1 });
contactSchema.index({ companyId: 1 });
contactSchema.index({ ownerId: 1 });

// Ensure in-memory compiled model recompiles if customFields was missing
if (mongoose.models.Contact && !mongoose.models.Contact.schema.paths['customFields']) {
  delete mongoose.models.Contact;
}

export default mongoose.models.Contact || mongoose.model('Contact', contactSchema);

