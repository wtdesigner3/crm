export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Quote from '@/models/Quote';
import Invoice from '@/models/Invoice';
import { getNextSequence } from '@/lib/sequences';

// POST /api/quotes/[id]/convert-to-invoice — Convert an accepted quote to an invoice
export async function POST(request, { params }) {
  const { user, error } = await authorize(request, 'invoices.create');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const quote = await Quote.findById(id);
    if (!quote) {
      return Response.json({ success: false, message: 'Quote not found' }, { status: 404 });
    }

    if (quote.status !== 'accepted') {
      return Response.json(
        { success: false, message: 'Only accepted quotes can be converted to an invoice' },
        { status: 400 }
      );
    }

    if (quote.invoiceId) {
      return Response.json(
        { success: false, message: 'This quote has already been converted to an invoice' },
        { status: 400 }
      );
    }

    // Generate collision-free sequential invoice number (e.g. INV-0001)
    const invoiceNumber = await getNextSequence('invoice', 'INV', 4);

    // Snapshot line items strictly so subsequent product changes never alter this invoice
    const snapshottedLineItems = (quote.lineItems || []).map((item) => ({
      productId: item.productId || null,
      name: item.name,
      description: item.description || '',
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountPercent: item.discountPercent || 0,
      lineTotal: item.lineTotal,
    }));

    const invoice = await Invoice.create({
      invoiceNumber,
      quoteId: quote._id,
      dealId: quote.dealId || null,
      contactId: quote.contactId || null,
      companyId: quote.companyId || null,
      lineItems: snapshottedLineItems,
      subtotal: quote.subtotal,
      discountTotal: quote.discountTotal,
      taxPercent: quote.taxPercent,
      taxAmount: quote.taxAmount,
      total: quote.total,
      currency: quote.currency || 'USD',
      status: 'draft',
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // Default 30-day net payment term
      issuedDate: new Date(),
      amountPaid: 0,
      notes: quote.notes ? `Converted from Quote ${quote.quoteNumber}. ${quote.notes}` : `Converted from Quote ${quote.quoteNumber}`,
      ownerId: quote.ownerId || user?._id || null,
    });

    // Update quote conversion tracker
    quote.invoiceId = invoice._id;
    quote.invoicedAt = new Date();
    await quote.save();

    return Response.json({ success: true, invoice, quote }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/quotes/[id]/convert-to-invoice error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
