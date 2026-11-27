import mongoose from 'mongoose';
import './WebsiteSite.js';
import './Contact.js';
import './Lead.js';

const websiteVisitorSchema = new mongoose.Schema(
  {
    visitorId: {
      type: String,
      required: [true, 'Visitor ID is required'],
      trim: true,
      index: true,
    },
    siteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSite',
      required: [true, 'Site ID is required'],
      index: true,
    },
    firstSeenAt: {
      type: Date,
      default: Date.now,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    sessionCount: {
      type: Number,
      default: 1,
      min: 0,
    },
    totalPageViews: {
      type: Number,
      default: 1,
      min: 0,
    },
    knownContactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
      index: true,
    },
    knownLeadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
      index: true,
    },
    identifiedAt: {
      type: Date,
      default: null,
      index: true,
    },
    deviceType: {
      type: String,
      default: 'desktop', // Open string: desktop, mobile, tablet, etc.
      trim: true,
    },
    browser: {
      type: String,
      default: 'unknown', // Open string: Chrome, Safari, Firefox, Edge, etc.
      trim: true,
    },
    os: {
      type: String,
      default: 'unknown', // Open string: Windows, macOS, iOS, Android, Linux, etc.
      trim: true,
    },
  },
  { timestamps: true }
);

// Compound indexes
websiteVisitorSchema.index({ siteId: 1, visitorId: 1 }, { unique: true });
websiteVisitorSchema.index({ siteId: 1, lastSeenAt: -1 });

export default mongoose.models.WebsiteVisitor || mongoose.model('WebsiteVisitor', websiteVisitorSchema);
