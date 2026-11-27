import mongoose from 'mongoose';
import './Contact.js';
import './Company.js';
import './User.js';
import './Tag.js';

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      required: [true, 'Ticket number is required'],
      unique: true,
      trim: true,
    },
    subject: {
      type: String,
      required: [true, 'Subject is required'],
      trim: true,
      maxlength: [250, 'Subject cannot exceed 250 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    priority: {
      type: String,
      enum: {
        values: ['low', 'medium', 'high', 'urgent'],
        message: '{VALUE} is not a valid priority',
      },
      default: 'medium',
    },
    category: {
      type: String,
      default: 'General',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'],
        message: '{VALUE} is not a valid ticket status',
      },
      default: 'open',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    source: {
      type: String,
      enum: {
        values: ['email', 'phone', 'web', 'manual'],
        message: '{VALUE} is not a valid ticket source',
      },
      default: 'manual',
    },
    slaDueAt: {
      type: Date,
      required: [true, 'SLA due timestamp is required'],
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
    },
    tags: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tag',
      },
    ],
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Ticket creator ownerId is required'],
    },
    slaBreachNotifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for query filtering, rollups, and SLA tracking
ticketSchema.index({ status: 1, priority: 1 });
ticketSchema.index({ assignedTo: 1, status: 1 });
ticketSchema.index({ contactId: 1, createdAt: -1 });
ticketSchema.index({ companyId: 1, createdAt: -1 });
ticketSchema.index({ slaDueAt: 1, status: 1 });
ticketSchema.index({ status: 1, slaDueAt: 1, slaBreachNotifiedAt: 1 });

if (mongoose.models.Ticket) {
  delete mongoose.models.Ticket;
}

export default mongoose.model('Ticket', ticketSchema);
