import mongoose from 'mongoose';
import './Invoice.js';
import './User.js';

const paymentSchema = new mongoose.Schema(
  {
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      required: [true, 'Invoice ID is required'],
      index: true,
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: [0.01, 'Payment amount must be greater than 0'],
    },
    method: {
      type: String,
      enum: ['cash', 'bank_transfer', 'cheque', 'other'],
      required: [true, 'Payment method is required'],
      default: 'bank_transfer',
    },
    paidAt: {
      type: Date,
      required: [true, 'Payment date is required'],
      default: Date.now,
    },
    reference: {
      type: String,
      trim: true,
      default: '',
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ invoiceId: 1, paidAt: -1 });

export default mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
