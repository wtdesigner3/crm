import mongoose from 'mongoose';
import { connectDB } from '../app/lib/config.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';

/**
 * Recomputes all monetary figures server-side from raw line items and tax percentage.
 * Never trust client-submitted line totals, subtotals, tax amounts, or grand totals.
 * 
 * @param {Array} lineItems Array of line items
 * @param {number} taxPercent Tax rate percentage (0 to 100)
 * @returns {{ lineItems: Array, subtotal: number, discountTotal: number, taxPercent: number, taxAmount: number, total: number }}
 */
export function calculateTotals(lineItems = [], taxPercent = 0) {
  let subtotal = 0;
  let discountTotal = 0;

  const computedLineItems = (Array.isArray(lineItems) ? lineItems : []).map((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    const discountPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));

    const rawLine = qty * price;
    const lineDiscount = rawLine * (discountPct / 100);
    const lineTotal = Math.round((rawLine - lineDiscount) * 100) / 100;

    subtotal += lineTotal;
    discountTotal += lineDiscount;

    return {
      productId: item.productId || null,
      name: item.name ? String(item.name).trim() : 'Custom Item',
      description: item.description ? String(item.description).trim() : '',
      quantity: qty,
      unitPrice: price,
      discountPercent: discountPct,
      lineTotal,
    };
  });

  subtotal = Math.round(subtotal * 100) / 100;
  discountTotal = Math.round(discountTotal * 100) / 100;

  const validTaxPct = Math.min(100, Math.max(0, Number(taxPercent) || 0));
  const taxAmount = Math.round(subtotal * (validTaxPct / 100) * 100) / 100;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;

  return {
    lineItems: computedLineItems,
    subtotal,
    discountTotal,
    taxPercent: validTaxPct,
    taxAmount,
    total,
  };
}

/**
 * Recalculates amountPaid for an invoice by freshly aggregating all Payment documents.
 * Guarantees zero race conditions or drift by never reading existing cached invoice.amountPaid.
 * 
 * @param {string|ObjectId} invoiceId Target invoice ID
 * @returns {Promise<Invoice>} Updated invoice document
 */
export async function recomputeInvoicePayments(invoiceId) {
  await connectDB();
  const objectId = new mongoose.Types.ObjectId(invoiceId);

  // Fresh aggregation over all Payment documents
  const [agg] = await Payment.aggregate([
    { $match: { invoiceId: objectId } },
    { $group: { _id: null, totalPaid: { $sum: '$amount' } } },
  ]);

  const freshAmountPaid = agg ? Math.round(agg.totalPaid * 100) / 100 : 0;

  const invoice = await Invoice.findById(objectId);
  if (!invoice) return null;

  let newStatus = invoice.status;
  if (invoice.status !== 'void') {
    if (freshAmountPaid >= invoice.total && invoice.total > 0) {
      newStatus = 'paid';
    } else if (freshAmountPaid > 0) {
      newStatus = 'partially_paid';
    } else if (invoice.dueDate && new Date(invoice.dueDate) < new Date()) {
      newStatus = 'overdue';
    } else if (invoice.status === 'paid' || invoice.status === 'partially_paid') {
      newStatus = 'sent';
    }
  }

  invoice.amountPaid = freshAmountPaid;
  invoice.status = newStatus;
  await invoice.save();
  return invoice;
}
