export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Activity from '@/models/Activity';

// PUT /api/activities/[id] — Update activity or toggle task completion
export async function PUT(request, { params }) {
  const { error } = await authorize(request, 'activities.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const updateData = {};
    if (body.title !== undefined) updateData.title = body.title.trim();
    if (body.notes !== undefined) updateData.notes = body.notes.trim();
    if (body.completed !== undefined) updateData.completed = Boolean(body.completed);
    if (body.dueDate !== undefined) updateData.dueDate = body.dueDate ? new Date(body.dueDate) : null;

    const updated = await Activity.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true }
    ).populate('ownerId', 'name email avatar');

    if (!updated) {
      return Response.json({ success: false, message: 'Activity not found' }, { status: 404 });
    }

    return Response.json({ success: true, activity: updated });
  } catch (err) {
    console.error('[PUT /api/activities/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// DELETE /api/activities/[id] — Delete activity
export async function DELETE(request, { params }) {
  const { error } = await authorize(request, 'activities.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Activity.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Activity not found' }, { status: 404 });
    }

    return Response.json({ success: true, message: 'Activity deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/activities/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
