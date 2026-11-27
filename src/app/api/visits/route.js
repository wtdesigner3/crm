export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Visit from '@/models/Visit';
import Contact from '@/models/Contact';
import Company from '@/models/Company';
import User from '@/models/User';

// GET /api/visits — List field visits with filters
export async function GET(request) {
  const { user, error } = await authorize(request, 'visits.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const contactId = searchParams.get('contactId');
    const companyId = searchParams.get('companyId');
    const salespersonFilter = searchParams.get('salespersonId');
    const status = searchParams.get('status');
    const search = searchParams.get('search')?.trim();

    const filter = {};

    if (contactId) filter.contactId = contactId;
    if (companyId) filter.companyId = companyId;

    if (salespersonFilter === 'me') {
      filter.salespersonId = user._id;
    } else if (salespersonFilter) {
      filter.salespersonId = salespersonFilter;
    }

    if (status && status !== 'all') {
      filter.status = status;
    }

    if (search) {
      filter.$or = [
        { purpose: { $regex: search, $options: 'i' } },
        { location: { $regex: search, $options: 'i' } },
        { notes: { $regex: search, $options: 'i' } },
        { outcome: { $regex: search, $options: 'i' } },
      ];
    }

    const visits = await Visit.find(filter)
      .populate('contactId', 'name email phone title')
      .populate('companyId', 'name industry website phone address')
      .populate('salespersonId', 'name email avatar')
      .sort({ scheduledAt: -1 })
      .lean();

    return Response.json({ success: true, visits });
  } catch (err) {
    console.error('[GET /api/visits error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/visits — Schedule a new field visit
export async function POST(request) {
  const { user, error } = await authorize(request, 'visits.create');
  if (error) return error;

  try {
    const body = await request.json();

    if (!body.scheduledAt) {
      return Response.json({ success: false, message: 'Scheduled date and time is required' }, { status: 400 });
    }

    if (!body.contactId && !body.companyId) {
      return Response.json(
        { success: false, message: 'At least one of Contact or Company must be associated with the visit' },
        { status: 400 }
      );
    }

    await connectDB();

    const visit = await Visit.create({
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      salespersonId: body.salespersonId || user._id,
      scheduledAt: new Date(body.scheduledAt),
      purpose: body.purpose?.trim() || '',
      status: body.status?.trim() || 'planned',
      location: body.location?.trim() || '',
      notes: body.notes?.trim() || '',
      outcome: body.outcome?.trim() || '',
      nextAction: body.nextAction?.trim() || '',
    });

    await visit.populate([
      { path: 'contactId', select: 'name email phone title' },
      { path: 'companyId', select: 'name industry website phone address' },
      { path: 'salespersonId', select: 'name email avatar' },
    ]);

    return Response.json({ success: true, visit }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/visits error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
