export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import EmailLog from '@/models/EmailLog';
import mongoose from 'mongoose';

/**
 * GET /api/email-logs — Paginated list of outbound email logs with filtering
 * Required Permission: emailLogs.view
 */
export async function GET(request) {
  const { user, error } = await authorize(request, 'emailLogs.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);

    // Pagination
    const pageParam = parseInt(searchParams.get('page'), 10);
    const limitParam = parseInt(searchParams.get('limit'), 10);
    const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
    const rawLimit = Number.isInteger(limitParam) && limitParam > 0 ? limitParam : 25;
    const limit = Math.min(rawLimit, 100);
    const skip = (page - 1) * limit;

    // Filters
    const status = searchParams.get('status')?.trim()?.toLowerCase();
    const relatedToType = searchParams.get('relatedToType')?.trim();
    const search = searchParams.get('search')?.trim();
    const startDate = searchParams.get('startDate')?.trim();
    const endDate = searchParams.get('endDate')?.trim();

    const filter = {};

    if (status && ['sent', 'failed'].includes(status)) {
      filter.status = status;
    }

    if (relatedToType) {
      filter.relatedToType = new RegExp(`^${relatedToType}$`, 'i');
    }

    if (search) {
      const searchRegex = new RegExp(search, 'i');
      filter.$or = [
        { to: searchRegex },
        { subject: searchRegex },
        { providerMessageId: searchRegex },
      ];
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
        const end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          if (endDate.length <= 10) {
            end.setHours(23, 59, 59, 999);
          }
          filter.createdAt.$lte = end;
        }
      }
      if (Object.keys(filter.createdAt).length === 0) {
        delete filter.createdAt;
      }
    }

    const [data, total] = await Promise.all([
      EmailLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('sentBy', 'name email')
        .lean(),
      EmailLog.countDocuments(filter),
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
    console.error('[GET /api/email-logs error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
