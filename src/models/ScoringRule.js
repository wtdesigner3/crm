import mongoose from 'mongoose';
import './User.js';

export const EVENT_TYPES = [
  'page_view',
  'return_visit',
  'time_on_page',
  'identify',
  'activity_logged',
  'lead_status',
  'quote_sent',
  'quote_accepted',
];

export const ACTIVITY_MATCHERS = ['call', 'email', 'meeting', 'note'];

const scoringRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Rule name is required'],
      trim: true,
      maxlength: [100, 'Rule name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      enum: {
        values: EVENT_TYPES,
        message: '{VALUE} is not a valid scoring event type',
      },
      index: true,
    },
    // Matcher meaning depends on eventType:
    // - page_view: literal starts-with path (e.g., /pricing)
    // - time_on_page: numeric threshold in seconds (e.g., 60)
    // - activity_logged: activity type (call, email, meeting, note)
    // - lead_status: status string (e.g., qualified, contacted)
    // - return_visit / identify / quote_sent / quote_accepted: optional/empty string
    matcher: {
      type: String,
      trim: true,
      default: '',
      maxlength: [255, 'Matcher cannot exceed 255 characters'],
    },
    points: {
      type: Number,
      required: [true, 'Points are required'],
      min: [-100, 'Points cannot be less than -100'],
      max: [100, 'Points cannot exceed 100'],
      validate: {
        validator: Number.isInteger,
        message: 'Points must be an integer',
      },
    },
    maxOccurrences: {
      type: Number,
      default: null,
      min: [1, 'maxOccurrences must be at least 1 if set'],
      validate: {
        validator: function (val) {
          return val === null || val === undefined || Number.isInteger(val);
        },
        message: 'maxOccurrences must be an integer or null',
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

scoringRuleSchema.index({ isActive: 1, eventType: 1 });
scoringRuleSchema.index({ createdAt: -1 });

export default mongoose.models.ScoringRule || mongoose.model('ScoringRule', scoringRuleSchema);
