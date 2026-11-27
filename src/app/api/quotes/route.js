export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Quote from '@/models/Quote';
import Lead from '@/models/Lead';
import { getNextSequence } from '@/lib/sequences';
import { calculateTotals } from '@/lib/billing';

// GET /api/quotes — List quotes with filters, search, and pagination
export async function GET(request) {
  const { error } = await authorize(request, 'quotes.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';
    const dealId = searchParams.get('dealId')?.trim() || '';
    const contactId = searchParams.get('contactId')?.trim() || '';
    const companyId = searchParams.get('companyId')?.trim() || '';
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const filter = {};
    if (search) {
      filter.$or = [
        { quoteNumber: { $regex: search, $options: 'i' } },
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

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    else if (sort === 'total-asc') sortOption = { total: 1 };
    else if (sort === 'total-desc') sortOption = { total: -1 };

    const [quotes, total] = await Promise.all([
      Quote.find(filter)
        .populate('dealId', 'title value stageId')
        .populate('contactId', 'name email phone')
        .populate('companyId', 'name industry')
        .populate('ownerId', 'name email avatar')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean(),
      Quote.countDocuments(filter),
    ]);

    return Response.json({
      success: true,
      quotes,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('[GET /api/quotes error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/quotes — Create a new quote
export async function POST(request) {
  const { user, error } = await authorize(request, 'quotes.create');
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

    // Recompute all totals server-side (never trust client figures)
    const computed = calculateTotals(body.lineItems, body.taxPercent);

    // Atomically generate collision-free sequence number (e.g. Q-0001)
    const quoteNumber = await getNextSequence('quote', 'Q', 4);

    // Auto-resolve linked Lead from contact or deal if not explicitly provided
    let resolvedLeadId = body.leadId || null;
    if (!resolvedLeadId && (body.contactId || body.dealId)) {
      const orConditions = [];
      if (body.contactId) orConditions.push({ convertedContactId: body.contactId });
      if (body.dealId) orConditions.push({ convertedDealId: body.dealId });
      const linkedLead = await Lead.findOne({ $or: orConditions }).select('_id').lean();
      if (linkedLead) resolvedLeadId = linkedLead._id;
    }

    const quote = await Quote.create({
      quoteNumber,
      dealId: body.dealId || null,
      leadId: resolvedLeadId,
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      lineItems: computed.lineItems,
      subtotal: computed.subtotal,
      discountTotal: computed.discountTotal,
      taxPercent: computed.taxPercent,
      taxAmount: computed.taxAmount,
      total: computed.total,
      currency: body.currency?.trim()?.toUpperCase() || 'USD',
      status: body.status || 'draft',
      validUntil: body.validUntil || null,
      notes: body.notes ? body.notes.trim() : '',
      ownerId: body.ownerId || user?._id || null,
    });

    await quote.populate([
      { path: 'dealId', select: 'title value stageId' },
      { path: 'contactId', select: 'name email phone' },
      { path: 'companyId', select: 'name industry' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    return Response.json({ success: true, quote }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/quotes error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
