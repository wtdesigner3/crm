import mongoose from 'mongoose';
import './User.js';

const websiteSiteSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Site name is required'],
      trim: true,
    },
    domain: {
      type: String,
      required: [true, 'Domain is required'],
      trim: true,
      lowercase: true,
    },
    trackingKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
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
    sessionReplayEnabled: {
      type: Boolean,
      default: false,
      index: true,
    },
    sessionReplaySampleRate: {
      type: Number,
      default: 15,
      min: 0,
      max: 100,
    },
    sessionReplayRetentionDays: {
      type: Number,
      default: 30,
      min: 1,
      max: 365,
    },
  },
  { timestamps: true }
);

websiteSiteSchema.index({ domain: 1 });

export default mongoose.models.WebsiteSite || mongoose.model('WebsiteSite', websiteSiteSchema);
