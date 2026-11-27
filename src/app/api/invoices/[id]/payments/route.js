export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Invoice from '@/models/Invoice';
import Payment from '@/models/Payment';
import { recomputeInvoicePayments } from '@/lib/billing';
import { logAudit } from '@/lib/audit';

// GET /api/invoices/[id]/payments — List payments recorded for an invoice
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'invoices.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const payments = await Payment.find({ invoiceId: id })
      .populate('recordedBy', 'name email avatar')
      .sort({ paidAt: -1 })
      .lean();

    return Response.json({ success: true, payments });
  } catch (err) {
    console.error('[GET /api/invoices/[id]/payments error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/invoices/[id]/payments — Record a manual payment against an invoice
export async function POST(request, { params }) {
  const { user, error } = await authorize(request, 'payments.record');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    const amount = Number(body.amount);
    if (isNaN(amount) || amount <= 0) {
      return Response.json(
        { success: false, message: 'A valid payment amount greater than 0 is required' },
        { status: 400 }
      );
    }

    const validMethods = ['cash', 'bank_transfer', 'cheque', 'other'];
    const method = body.method?.trim()?.toLowerCase() || 'bank_transfer';
    if (!validMethods.includes(method)) {
      return Response.json(
        { success: false, message: `Invalid payment method. Allowed: ${validMethods.join(', ')}` },
        { status: 400 }
      );
    }

    await connectDB();

    const invoice = await Invoice.findById(id);
    if (!invoice) {
      return Response.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    if (invoice.status === 'void') {
      return Response.json(
        { success: false, message: 'Payments cannot be recorded against a void invoice' },
        { status: 400 }
      );
    }

    // 1. Insert new payment record
    const payment = await Payment.create({
      invoiceId: invoice._id,
      amount: Math.round(amount * 100) / 100,
      method,
      paidAt: body.paidAt || new Date(),
      reference: body.reference ? body.reference.trim() : '',
      recordedBy: user?._id || null,
    });

    // 2. Recompute invoice amountPaid fresh from the collection aggregate (immune to race conditions)
    const updatedInvoice = await recomputeInvoicePayments(invoice._id);

    // Audit logging for payment creation
    await logAudit({
      userId: user?._id || null,
      action: 'create',
      entityType: 'payment',
      entityId: payment._id,
      changes: [
        { field: 'invoiceId', previousValue: null, newValue: invoice._id.toString() },
        { field: 'invoiceNumber', previousValue: null, newValue: invoice.invoiceNumber },
        { field: 'amount', previousValue: null, newValue: payment.amount },
        { field: 'method', previousValue: null, newValue: payment.method },
        { field: 'invoiceAmountPaid', previousValue: invoice.amountPaid, newValue: updatedInvoice.amountPaid },
      ],
      request,
    });

    return Response.json({ success: true, payment, invoice: updatedInvoice }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/invoices/[id]/payments error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
