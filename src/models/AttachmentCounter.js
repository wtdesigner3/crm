import mongoose from 'mongoose';

const attachmentCounterSchema = new mongoose.Schema(
  {
    relatedToType: {
      type: String,
      required: true,
      index: true,
    },
    relatedToId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    count: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Count cannot be negative'],
    },
  },
  {
    timestamps: true,
  }
);

attachmentCounterSchema.index({ relatedToType: 1, relatedToId: 1 }, { unique: true });

export default mongoose.models.AttachmentCounter || mongoose.model('AttachmentCounter', attachmentCounterSchema);
