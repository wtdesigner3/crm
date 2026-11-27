import mongoose from 'mongoose';
import './Product.js';
import './Deal.js';
import './Contact.js';
import './Company.js';
import './Lead.js';
import './User.js';

const lineItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    name: {
      type: String,
      required: [true, 'Line item name is required'],
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
      default: 1,
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required'],
      min: [0, 'Unit price cannot be negative'],
      default: 0,
    },
    discountPercent: {
      type: Number,
      min: [0, 'Discount percent cannot be negative'],
      max: [100, 'Discount percent cannot exceed 100%'],
      default: 0,
    },
    lineTotal: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  { _id: true }
);

const quoteSchema = new mongoose.Schema(
  {
    quoteNumber: {
      type: String,
      required: [true, 'Quote number is required'],
      unique: true,
      trim: true,
    },
    dealId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deal',
      default: null,
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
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
    lineItems: {
      type: [lineItemSchema],
      default: [],
    },
    subtotal: {
      type: Number,
      required: true,
      default: 0,
    },
    discountTotal: {
      type: Number,
      default: 0,
    },
    taxPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    taxAmount: {
      type: Number,
      default: 0,
    },
    total: {
      type: Number,
      required: true,
      default: 0,
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: ['draft', 'sent', 'accepted', 'rejected', 'expired'],
      default: 'draft',
    },
    validUntil: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
    },
    invoicedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

quoteSchema.index({ dealId: 1 });
quoteSchema.index({ leadId: 1 });
quoteSchema.index({ contactId: 1 });
quoteSchema.index({ companyId: 1 });
quoteSchema.index({ status: 1 });
quoteSchema.index({ createdAt: -1 });

// Ensure in-memory compiled model recompiles if leadId path was missing
if (mongoose.models.Quote && !mongoose.models.Quote.schema.paths['leadId']) {
  delete mongoose.models.Quote;
}

export default mongoose.models.Quote || mongoose.model('Quote', quoteSchema);
