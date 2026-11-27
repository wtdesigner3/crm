import mongoose from 'mongoose';
import './User.js';

const ALLOWED_PARENT_TYPES = [
  'contact',
  'company',
  'lead',
  'deal',
  'ticket',
  'visit',
  'quote',
  'invoice',
];

const attachmentSchema = new mongoose.Schema(
  {
    relatedToType: {
      type: String,
      enum: {
        values: ALLOWED_PARENT_TYPES,
        message: '{VALUE} is not a valid parent entity type for attachments',
      },
      required: [true, 'Related entity type is required'],
      index: true,
    },
    relatedToId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Related entity ID is required'],
      index: true,
    },
    originalName: {
      type: String,
      required: [true, 'Original filename is required'],
      trim: true,
      maxlength: [255, 'Filename cannot exceed 255 characters'],
    },
    mimeType: {
      type: String,
      required: [true, 'Server-detected MIME type is required'],
      trim: true,
    },
    size: {
      type: Number,
      required: [true, 'File size in bytes is required'],
      min: [0, 'Size cannot be negative'],
    },
    sha256: {
      type: String,
      required: [true, 'SHA-256 checksum is required'],
      trim: true,
      length: 64,
    },
    storageProvider: {
      type: String,
      required: [true, 'Storage provider is required'],
      default: 'gridfs',
      trim: true,
    },
    storageKey: {
      type: String,
      required: [true, 'Storage key identifier is required'],
      trim: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Uploaded by user reference is required'],
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

attachmentSchema.index({ relatedToType: 1, relatedToId: 1, createdAt: -1 });

export default mongoose.models.Attachment || mongoose.model('Attachment', attachmentSchema);
