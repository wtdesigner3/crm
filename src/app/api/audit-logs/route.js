export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import AuditLog from '@/models/AuditLog';
import mongoose from 'mongoose';

/**
 * GET /api/audit-logs — Paginated list of audit logs with filtering
 * Required Permission: audit.view
 */
export async function GET(request) {
  const { user, error } = await authorize(request, 'audit.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);

    // Pagination parameters
    const pageParam = parseInt(searchParams.get('page'), 10);
    const limitParam = parseInt(searchParams.get('limit'), 10);
    const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
    const rawLimit = Number.isInteger(limitParam) && limitParam > 0 ? limitParam : 25;
    const limit = Math.min(rawLimit, 100);
    const skip = (page - 1) * limit;

    // Filters
    const entityType = searchParams.get('entityType')?.trim();
    const action = searchParams.get('action')?.trim()?.toLowerCase();
    const userId = searchParams.get('userId')?.trim();
    const startDate = searchParams.get('startDate')?.trim();
    const endDate = searchParams.get('endDate')?.trim();

    const filter = {};

    if (entityType) {
      filter.entityType = new RegExp(`^${entityType}$`, 'i');
    }

    if (action && ['create', 'update', 'delete'].includes(action)) {
      filter.action = action;
    }

    if (userId) {
      if (mongoose.Types.ObjectId.isValid(userId)) {
        filter.userId = new mongoose.Types.ObjectId(userId);
      } else {
        filter.userId = userId;
      }
    }

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) {
        const start = new Date(startDate);
        if (!isNaN(start.getTime())) {
          filter.createdAt.$gte = start;
        }
      }
      if (endDate) {
        let end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          // If date-only format (e.g. YYYY-MM-DD), set to end of day
          if (endDate.length <= 10) {
            end.setHours(23, 59, 59, 999);
          }
          filter.createdAt.$lte = end;
        }
      }
      // If neither date was valid, cleanup filter
      if (Object.keys(filter.createdAt).length === 0) {
        delete filter.createdAt;
      }
    }

    // Execute query
    const [data, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'name email')
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return Response.json({
      success: true,
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (err) {
    console.error('[GET /api/audit-logs Error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
