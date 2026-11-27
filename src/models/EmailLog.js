import mongoose from 'mongoose';
import './User.js';

const emailLogSchema = new mongoose.Schema(
  {
    to: {
      type: [String],
      required: [true, 'Recipient email is required'],
    },
    subject: {
      type: String,
      required: [true, 'Subject is required'],
      trim: true,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: ['sent', 'failed'],
        message: 'Invalid email status: {VALUE}',
      },
      index: true,
    },
    providerMessageId: {
      type: String,
      default: null,
      trim: true,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    relatedToType: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    relatedToId: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      index: true,
    },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

emailLogSchema.index({ createdAt: -1 });
emailLogSchema.index({ status: 1, createdAt: -1 });
emailLogSchema.index({ relatedToType: 1, relatedToId: 1, createdAt: -1 });
emailLogSchema.index({ sentBy: 1, createdAt: -1 });

export default mongoose.models.EmailLog || mongoose.model('EmailLog', emailLogSchema);
