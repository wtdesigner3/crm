import mongoose from 'mongoose';
import './Contact.js';
import './User.js';

const activitySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: {
        values: ['call', 'email', 'meeting', 'note', 'task'],
        message: '{VALUE} is not a valid activity type',
      },
      required: [true, 'Activity type is required'],
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    notes: {
      type: String,
      default: '',
    },
    dueDate: {
      type: Date,
      default: null,
    },
    completed: {
      type: Boolean,
      default: false,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    // Polymorphic association: can relate to contact, company, lead, deal, or ticket
    relatedToType: {
      type: String,
      enum: {
        values: ['contact', 'company', 'lead', 'deal', 'ticket'],
        message: '{VALUE} is not a valid parent entity type',
      },
      required: [true, 'Related entity type is required'],
    },
    relatedToId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Related entity ID is required'],
    },
    // Optional Ticket-specific note visibility
    isInternal: {
      type: Boolean,
      default: false,
    },
    // Optional Call-specific fields (Group B)
    callOutcome: {
      type: String,
      enum: {
        values: ['connected', 'no-answer', 'voicemail', 'busy'],
        message: '{VALUE} is not a valid call outcome',
      },
      default: null,
    },
    durationMinutes: {
      type: Number,
      min: [0, 'Duration cannot be negative'],
      default: null,
    },
    // Optional Meeting-specific fields (Group B)
    location: {
      type: String,
      trim: true,
      default: '',
    },
    attendeeContactIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Contact',
      },
    ],
  },
  {
    timestamps: true,
  }
);

activitySchema.index({ relatedToType: 1, relatedToId: 1, createdAt: -1 });
activitySchema.index({ ownerId: 1, type: 1, completed: 1 });
activitySchema.index({ dueDate: 1 });

export default mongoose.models.Activity || mongoose.model('Activity', activitySchema);
