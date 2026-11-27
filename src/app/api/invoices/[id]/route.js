export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB, getAppBaseUrl } from '@/app/lib/config';
import Invoice from '@/models/Invoice';
import Payment from '@/models/Payment';
import { calculateTotals } from '@/lib/billing';
import { sendEmail } from '@/lib/email/resend';

// GET /api/invoices/[id] — Retrieve single invoice with populated parties and payment history
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'invoices.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const [invoice, payments] = await Promise.all([
      Invoice.findById(id)
        .populate('quoteId', 'quoteNumber status')
        .populate('dealId', 'title value stageId')
        .populate('contactId', 'name email phone address title')
        .populate('companyId', 'name industry website phone address')
        .populate('ownerId', 'name email avatar')
        .lean(),
      Payment.find({ invoiceId: id })
        .populate('recordedBy', 'name email')
        .sort({ paidAt: -1 })
        .lean(),
    ]);

    if (!invoice) {
      return Response.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    return Response.json({ success: true, invoice, payments });
  } catch (err) {
    console.error('[GET /api/invoices/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/invoices/[id] — Update invoice
export async function PUT(request, { params }) {
  const { error } = await authorize(request, 'invoices.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();

    const invoice = await Invoice.findById(id);
    if (!invoice) {
      return Response.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    const previousStatus = invoice.status;
    let emailSent = false;
    let emailMessage = null;

    if (body.status && ['draft', 'sent', 'paid', 'partially_paid', 'overdue', 'void'].includes(body.status)) {
      invoice.status = body.status;
    }

    if (body.notes !== undefined) {
      invoice.notes = body.notes.trim();
    }

    if (body.dueDate !== undefined) {
      invoice.dueDate = body.dueDate || null;
    }

    if (body.issuedDate !== undefined) {
      invoice.issuedDate = body.issuedDate || invoice.issuedDate;
    }

    // If lineItems are updated, strictly recalculate totals server-side
    if (Array.isArray(body.lineItems)) {
      if (body.lineItems.length === 0) {
        return Response.json(
          { success: false, message: 'Invoice must have at least one line item' },
          { status: 400 }
        );
      }
      const taxPercent = body.taxPercent !== undefined ? body.taxPercent : invoice.taxPercent;
      const computed = calculateTotals(body.lineItems, taxPercent);

      invoice.lineItems = computed.lineItems;
      invoice.subtotal = computed.subtotal;
      invoice.discountTotal = computed.discountTotal;
      invoice.taxPercent = computed.taxPercent;
      invoice.taxAmount = computed.taxAmount;
      invoice.total = computed.total;
    } else if (body.taxPercent !== undefined) {
      const computed = calculateTotals(invoice.lineItems, body.taxPercent);
      invoice.taxPercent = computed.taxPercent;
      invoice.taxAmount = computed.taxAmount;
      invoice.total = computed.total;
    }

    await invoice.save();

    await invoice.populate([
      { path: 'dealId', select: 'title value stageId' },
      { path: 'contactId', select: 'name email phone address title' },
      { path: 'companyId', select: 'name industry website phone address' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    // Phase 12 Group C: Mark as Sent real email dispatch
    if (body.status === 'sent' && previousStatus !== 'sent') {
      const contactEmail = invoice.contactId?.email;
      if (contactEmail) {
        const baseUrl = getAppBaseUrl();
        const invoiceUrl = `${baseUrl}/dashboard/invoices/${invoice._id}`;
        const currency = invoice.currency || 'USD';
        const formattedTotal = `${currency} ${Number(invoice.total || 0).toLocaleString()}`;
        const balance = Math.max(0, (invoice.total || 0) - (invoice.amountPaid || 0));
        const formattedBalance = `${currency} ${Number(balance).toLocaleString()}`;

        const sendResult = await sendEmail({
          to: contactEmail,
          subject: `Invoice #${invoice.invoiceNumber || invoice._id.toString().slice(-6)} from CRM Platform`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
              <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Invoice #${invoice.invoiceNumber || ''}</h2>
              <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                Dear ${invoice.contactId?.name || 'Customer'},
              </p>
              <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                A new invoice has been issued to your account totaling <strong>${formattedTotal}</strong> (Current balance due: <strong>${formattedBalance}</strong>).
              </p>
              <div style="margin: 24px 0;">
                <a href="${invoiceUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600; display: inline-block;">
                  View & Pay Invoice
                </a>
              </div>
              <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
                ${invoice.dueDate ? `Payment due date: ${new Date(invoice.dueDate).toLocaleDateString()}.` : ''}
              </p>
            </div>
          `,
          text: `Dear ${invoice.contactId?.name || 'Customer'},\n\nA new invoice has been issued to your account totaling ${formattedTotal} (Balance due: ${formattedBalance}).\n\nView and pay your invoice at:\n${invoiceUrl}`,
          relatedToType: 'invoice',
          relatedToId: invoice._id,
        });

        if (sendResult.success) {
          emailSent = true;
          emailMessage = `Invoice marked as sent and emailed to ${contactEmail}.`;
        } else {
          emailSent = false;
          emailMessage = `Invoice marked as sent, but email delivery failed: ${sendResult.error}`;
        }
      } else {
        emailSent = false;
        emailMessage = 'Invoice marked as sent. Note: No email was sent because this invoice has no linked contact with an email address on file.';
      }
    }

    return Response.json({
      success: true,
      invoice,
      emailSent,
      emailMessage,
    });
  } catch (err) {
    console.error('[PUT /api/invoices/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/invoices/[id] — Delete invoice
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'invoices.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Invoice.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    // Clean up related payments
    await Payment.deleteMany({ invoiceId: id });

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('invoice', id, { userId: user?._id, request });

    return Response.json({ success: true, message: 'Invoice and associated payments deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/invoices/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
