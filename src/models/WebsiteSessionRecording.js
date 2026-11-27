import mongoose from 'mongoose';

const websiteSessionRecordingSchema = new mongoose.Schema(
  {
    siteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSite',
      required: true,
      index: true,
    },
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSession',
      required: true,
      index: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
    },
    eventCount: {
      type: Number,
      default: 0,
    },
    events: {
      type: [mongoose.Schema.Types.Mixed],
      required: true,
    },
    receivedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for ordered, gap-free reconstruction
websiteSessionRecordingSchema.index({ sessionId: 1, chunkIndex: 1 }, { unique: true });

// Compound index for site-scoped retention purging
websiteSessionRecordingSchema.index({ siteId: 1, createdAt: 1 });

const WebsiteSessionRecording =
  mongoose.models.WebsiteSessionRecording ||
  mongoose.model('WebsiteSessionRecording', websiteSessionRecordingSchema);

export default WebsiteSessionRecording;
