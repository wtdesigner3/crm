export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteEvent from '@/models/WebsiteEvent';
import Contact from '@/models/Contact';
import Lead from '@/models/Lead';
import mongoose from 'mongoose';

/**
 * GET /api/website/visitors/[id]
 * Fetch a visitor's profile, session history, and time-series page views.
 * Requires: websiteIntelligence.view
 */
export async function GET(request, { params }) {
  const { user, error } = await authorize(request, 'websiteIntelligence.view');
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;

    // Search by ObjectId or visitorId string
    let visitor = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      visitor = await WebsiteVisitor.findById(id)
        .populate('siteId', 'name domain trackingKey')
        .populate('knownContactId', 'name email phone')
        .populate('knownLeadId', 'name email phone status');
    }
    if (!visitor) {
      visitor = await WebsiteVisitor.findOne({ visitorId: id })
        .populate('siteId', 'name domain trackingKey')
        .populate('knownContactId', 'name email phone')
        .populate('knownLeadId', 'name email phone status');
    }

    if (!visitor) {
      return Response.json({ success: false, message: 'Visitor not found' }, { status: 404 });
    }

    // Fetch sessions for this visitor
    const sessions = await WebsiteSession.find({ visitorId: visitor._id })
      .sort({ startedAt: -1 })
      .limit(50);

    // Fetch page view events for this visitor
    const events = await WebsiteEvent.find({ visitorId: visitor._id })
      .sort({ receivedAt: -1 })
      .limit(100);

    // Group C: Aggregate top pages visited by this visitor (path frequency & duration)
    const topPages = await WebsiteEvent.aggregate([
      { $match: { visitorId: visitor._id, type: 'page_view' } },
      {
        $group: {
          _id: '$path',
          viewCount: { $sum: 1 },
          totalDurationMs: { $sum: { $ifNull: ['$durationMs', 0] } },
          lastVisitedAt: { $max: '$occurredAt' },
        },
      },
      { $sort: { viewCount: -1, lastVisitedAt: -1 } },
      { $limit: 10 },
      {
        $project: {
          path: '$_id',
          viewCount: 1,
          totalDurationMs: 1,
          lastVisitedAt: 1,
          _id: 0,
        },
      },
    ]);

    const visitorObj = visitor.toObject ? visitor.toObject() : visitor;
    visitorObj.visitorType = (visitorObj.sessionCount || 1) > 1 ? 'returning' : 'new';

    return Response.json({
      success: true,
      data: {
        visitor: visitorObj,
        sessions,
        events,
        recentEvents: events,
        topPages,
      },
    });
  } catch (err) {
    console.error('[GET /api/website/visitors/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
