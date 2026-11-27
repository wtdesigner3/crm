import mongoose from 'mongoose';
import './WebsiteVisitor.js';
import './WebsiteSite.js';

const websiteSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: [true, 'Session ID is required'],
      unique: true,
      trim: true,
      index: true,
    },
    visitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteVisitor',
      required: [true, 'Visitor ID ref is required'],
      index: true,
    },
    siteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSite',
      required: [true, 'Site ID ref is required'],
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    endedAt: {
      type: Date,
      default: null, // Populated by idle-closing cron
      index: true,
    },
    pageViewCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    landingPage: {
      type: String,
      required: [true, 'Landing page URL is required'],
      trim: true,
    },
    referrer: {
      type: String,
      default: '',
      trim: true,
    },
    // First-touch UTM query parameters
    utmSource: {
      type: String,
      default: null,
      trim: true,
    },
    utmMedium: {
      type: String,
      default: null,
      trim: true,
    },
    utmCampaign: {
      type: String,
      default: null,
      trim: true,
    },
    utmTerm: {
      type: String,
      default: null,
      trim: true,
    },
    utmContent: {
      type: String,
      default: null,
      trim: true,
    },
    deviceType: {
      type: String,
      default: 'desktop',
      trim: true,
    },
    browser: {
      type: String,
      default: 'unknown',
      trim: true,
    },
    os: {
      type: String,
      default: 'unknown',
      trim: true,
    },
    isBot: {
      type: Boolean,
      default: false,
      index: true,
    },
    // Approximate Geo-Location (Derived from transient in-memory IP lookup; raw IP is NEVER stored)
    country: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    region: {
      type: String,
      default: null,
      trim: true,
    },
    city: {
      type: String,
      default: null,
      trim: true,
    },
  },
  { timestamps: true }
);

// Compound indexes
websiteSessionSchema.index({ siteId: 1, startedAt: -1 });
websiteSessionSchema.index({ endedAt: 1, lastActivityAt: 1 });

export default mongoose.models.WebsiteSession || mongoose.model('WebsiteSession', websiteSessionSchema);
