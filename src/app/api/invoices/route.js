export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Invoice from '@/models/Invoice';
import { getNextSequence } from '@/lib/sequences';
import { calculateTotals } from '@/lib/billing';

// GET /api/invoices — List invoices with filters, search, and pagination
export async function GET(request) {
  const { error } = await authorize(request, 'invoices.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';
    const dealId = searchParams.get('dealId')?.trim() || '';
    const contactId = searchParams.get('contactId')?.trim() || '';
    const companyId = searchParams.get('companyId')?.trim() || '';
    const quoteId = searchParams.get('quoteId')?.trim() || '';
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const filter = {};
    if (search) {
      filter.$or = [
        { invoiceNumber: { $regex: search, $options: 'i' } },
        { notes: { $regex: search, $options: 'i' } },
        { 'lineItems.name': { $regex: search, $options: 'i' } },
      ];
    }
    if (status) {
      filter.status = status;
    }
    if (dealId) {
      filter.dealId = dealId;
    }
    if (contactId) {
      filter.contactId = contactId;
    }
    if (companyId) {
      filter.companyId = companyId;
    }
    if (quoteId) {
      filter.quoteId = quoteId;
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    else if (sort === 'total-asc') sortOption = { total: 1 };
    else if (sort === 'total-desc') sortOption = { total: -1 };
    else if (sort === 'due-asc') sortOption = { dueDate: 1 };

    const [invoices, total] = await Promise.all([
      Invoice.find(filter)
        .populate('quoteId', 'quoteNumber status')
        .populate('dealId', 'title value stageId')
        .populate('contactId', 'name email phone')
        .populate('companyId', 'name industry')
        .populate('ownerId', 'name email avatar')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean(),
      Invoice.countDocuments(filter),
    ]);

    return Response.json({
      success: true,
      invoices,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('[GET /api/invoices error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/invoices — Create an invoice directly (without a quote)
export async function POST(request) {
  const { user, error } = await authorize(request, 'invoices.create');
  if (error) return error;

  try {
    const body = await request.json();

    if (!Array.isArray(body.lineItems) || body.lineItems.length === 0) {
      return Response.json(
        { success: false, message: 'At least one line item is required' },
        { status: 400 }
      );
    }

    await connectDB();

    // Recompute totals server-side
    const computed = calculateTotals(body.lineItems, body.taxPercent);

    // Atomically generate collision-free invoice number (e.g. INV-0001)
    const invoiceNumber = await getNextSequence('invoice', 'INV', 4);

    const invoice = await Invoice.create({
      invoiceNumber,
      quoteId: body.quoteId || null,
      dealId: body.dealId || null,
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      lineItems: computed.lineItems, // Snapshotted flat data
      subtotal: computed.subtotal,
      discountTotal: computed.discountTotal,
      taxPercent: computed.taxPercent,
      taxAmount: computed.taxAmount,
      total: computed.total,
      currency: body.currency?.trim()?.toUpperCase() || 'USD',
      status: body.status || 'draft',
      dueDate: body.dueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      issuedDate: body.issuedDate || new Date(),
      amountPaid: 0,
      notes: body.notes ? body.notes.trim() : '',
      ownerId: body.ownerId || user?._id || null,
    });

    await invoice.populate([
      { path: 'dealId', select: 'title value stageId' },
      { path: 'contactId', select: 'name email phone' },
      { path: 'companyId', select: 'name industry' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    return Response.json({ success: true, invoice }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/invoices error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
