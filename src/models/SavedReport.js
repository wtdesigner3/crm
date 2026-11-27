import mongoose from 'mongoose';
import './User.js';

const savedReportSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Report name is required'],
      trim: true,
      maxlength: [100, 'Report name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Description cannot exceed 300 characters'],
    },
    entity: {
      type: String,
      required: [true, 'Entity is required'],
      enum: {
        values: ['contacts', 'companies', 'leads', 'deals', 'tickets', 'quotes', 'invoices', 'activities'],
        message: '{VALUE} is not a valid report entity',
      },
    },
    definition: {
      type: Object,
      required: [true, 'Report definition is required'],
    },
    visibility: {
      type: String,
      enum: {
        values: ['private', 'shared'],
        message: '{VALUE} is not a valid visibility',
      },
      default: 'private',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator is required'],
    },
  },
  {
    timestamps: true,
  }
);

savedReportSchema.index({ createdBy: 1 });
savedReportSchema.index({ visibility: 1 });
savedReportSchema.index({ entity: 1 });
savedReportSchema.index({ updatedAt: -1 });

export default mongoose.models.SavedReport || mongoose.model('SavedReport', savedReportSchema);
