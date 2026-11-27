export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Notification from '@/models/Notification';

// GET /api/notifications — Get current user's notifications
export async function GET(request) {
  const { user, error } = await authorize(request);
  if (error) return error;

  try {
    await connectDB();

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      Notification.countDocuments({ userId: user._id, isRead: false }),
    ]);

    return Response.json({
      success: true,
      notifications,
      unreadCount,
    });
  } catch (err) {
    console.error('[GET /api/notifications error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/notifications — Mark notification(s) as read
export async function PUT(request) {
  const { user, error } = await authorize(request);
  if (error) return error;

  try {
    const body = await request.json();
    await connectDB();

    if (body.markAllRead) {
      await Notification.updateMany(
        { userId: user._id, isRead: false },
        { $set: { isRead: true } }
      );
      return Response.json({ success: true, message: 'All notifications marked as read' });
    }

    if (body.id) {
      const notification = await Notification.findOneAndUpdate(
        { _id: body.id, userId: user._id },
        { $set: { isRead: true } },
        { new: true }
      );

      if (!notification) {
        return Response.json({ success: false, message: 'Notification not found' }, { status: 404 });
      }

      return Response.json({ success: true, notification });
    }

    return Response.json({ success: false, message: 'Either id or markAllRead is required' }, { status: 400 });
  } catch (err) {
    console.error('[PUT /api/notifications error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
