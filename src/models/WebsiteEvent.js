import mongoose from 'mongoose';
import './WebsiteSite.js';
import './WebsiteVisitor.js';
import './WebsiteSession.js';

const websiteEventSchema = new mongoose.Schema(
  {
    siteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSite',
      required: [true, 'Site ID ref is required'],
      index: true,
    },
    visitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteVisitor',
      required: [true, 'Visitor ID ref is required'],
      index: true,
    },
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebsiteSession',
      required: [true, 'Session ID ref is required'],
      index: true,
    },
    type: {
      type: String,
      required: [true, 'Event type is required'],
      default: 'page_view', // Open string: page_view, click, scroll, form_submit, etc.
      trim: true,
      index: true,
    },
    url: {
      type: String,
      required: [true, 'URL is required'],
      trim: true,
    },
    path: {
      type: String,
      required: [true, 'Path is required'],
      trim: true,
    },
    title: {
      type: String,
      default: '',
      trim: true,
    },
    referrer: {
      type: String,
      default: '',
      trim: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}, // Open schema for future event-specific properties
    },
    occurredAt: {
      type: Date,
      required: [true, 'Client-reported occurredAt timestamp is required'],
    },
    durationMs: {
      type: Number,
      default: null,
      min: 0,
      index: true,
    },
    // Phase 13e: Click and scroll heatmap tracking fields
    xPercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    yPercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    viewportBucket: {
      type: String,
      enum: ['desktop', 'tablet', 'mobile', null],
      default: null,
      index: true,
    },
    tagName: {
      type: String,
      default: null,
      trim: true,
      maxlength: 32,
    },
    maxScrollPercent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
      index: true,
    },
    receivedAt: {
      type: Date,
      default: Date.now,
      index: true, // Authoritative server timestamp for queries and sorting
    },
  },
  { timestamps: true }
);

// Compound indexes
websiteEventSchema.index({ siteId: 1, receivedAt: -1 });
websiteEventSchema.index({ sessionId: 1, receivedAt: 1 });
websiteEventSchema.index({ visitorId: 1, receivedAt: -1 });
websiteEventSchema.index({ sessionId: 1, path: 1, durationMs: 1 });
websiteEventSchema.index({ siteId: 1, path: 1, occurredAt: -1 });
websiteEventSchema.index({ siteId: 1, path: 1, type: 1, viewportBucket: 1, occurredAt: -1 });

export default mongoose.models.WebsiteEvent || mongoose.model('WebsiteEvent', websiteEventSchema);

