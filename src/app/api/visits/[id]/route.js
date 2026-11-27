export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Visit from '@/models/Visit';

// GET /api/visits/[id] — Retrieve single visit
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'visits.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const visit = await Visit.findById(id)
      .populate('contactId', 'name email phone title')
      .populate('companyId', 'name industry website phone address')
      .populate('salespersonId', 'name email avatar')
      .lean();

    if (!visit) {
      return Response.json({ success: false, message: 'Field visit not found' }, { status: 404 });
    }

    return Response.json({ success: true, visit });
  } catch (err) {
    console.error('[GET /api/visits/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/visits/[id] — Update field visit, record outcome, mark completed
export async function PUT(request, { params }) {
  const { error } = await authorize(request, 'visits.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();

    const updateDoc = {};

    if (body.scheduledAt) updateDoc.scheduledAt = new Date(body.scheduledAt);
    if (body.purpose !== undefined) updateDoc.purpose = body.purpose?.trim() || '';
    if (body.status !== undefined) updateDoc.status = body.status?.trim() || 'planned';
    if (body.location !== undefined) updateDoc.location = body.location?.trim() || '';
    if (body.notes !== undefined) updateDoc.notes = body.notes?.trim() || '';
    if (body.outcome !== undefined) updateDoc.outcome = body.outcome?.trim() || '';
    if (body.nextAction !== undefined) updateDoc.nextAction = body.nextAction?.trim() || '';
    if (body.salespersonId) updateDoc.salespersonId = body.salespersonId;
    if (body.contactId !== undefined) updateDoc.contactId = body.contactId || null;
    if (body.companyId !== undefined) updateDoc.companyId = body.companyId || null;

    const updated = await Visit.findByIdAndUpdate(
      id,
      { $set: updateDoc },
      { new: true, runValidators: true }
    ).populate([
      { path: 'contactId', select: 'name email phone title' },
      { path: 'companyId', select: 'name industry website phone address' },
      { path: 'salespersonId', select: 'name email avatar' },
    ]);

    if (!updated) {
      return Response.json({ success: false, message: 'Field visit not found' }, { status: 404 });
    }

    return Response.json({ success: true, visit: updated });
  } catch (err) {
    console.error('[PUT /api/visits/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/visits/[id] — Delete field visit
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'visits.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Visit.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Field visit not found' }, { status: 404 });
    }

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('visit', id, { userId: user?._id, request });

    return Response.json({ success: true, message: 'Field visit deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/visits/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
