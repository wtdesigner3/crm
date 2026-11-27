export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteEvent from '@/models/WebsiteEvent';
import mongoose from 'mongoose';

/**
 * GET /api/website/activity
 * Reverse identity resolution lookup:
 * Returns the tracked website activity (visitor profile, session history,
 * page-view timeline, and top pages) for a given Contact or Lead.
 * 
 * Query parameters:
 * - contactId (ObjectId string)
 * - leadId (ObjectId string)
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId');
  const leadId = searchParams.get('leadId');

  if (!contactId && !leadId) {
    return Response.json(
      { success: false, message: 'Either contactId or leadId must be specified' },
      { status: 400 }
    );
  }

  // Authorize: requires either websiteIntelligence.view OR entity view permission (contacts.view / leads.view)
  const { user, permissions, error } = await authorize(request);
  if (error) return error;

  const requiredEntityPermission = contactId ? 'contacts.view' : 'leads.view';
  const hasAccess = permissions.includes('*') ||
                    permissions.includes('websiteIntelligence.view') ||
                    permissions.includes(requiredEntityPermission);
  if (!hasAccess) {
    return Response.json(
      { success: false, message: `Forbidden: requires websiteIntelligence.view or ${requiredEntityPermission}` },
      { status: 403 }
    );
  }

  try {
    await connectDB();

    const query = {};
    if (contactId) {
      if (!mongoose.Types.ObjectId.isValid(contactId)) {
        return Response.json({ success: false, message: 'Invalid contactId' }, { status: 400 });
      }
      query.knownContactId = contactId;
    } else if (leadId) {
      if (!mongoose.Types.ObjectId.isValid(leadId)) {
        return Response.json({ success: false, message: 'Invalid leadId' }, { status: 400 });
      }
      query.knownLeadId = leadId;
    }

    const visitor = await WebsiteVisitor.findOne(query)
      .populate('siteId', 'name domain trackingKey')
      .lean();

    if (!visitor) {
      const emptyData = {
        visitor: null,
        sessions: [],
        events: [],
        topPages: [],
      };
      return Response.json({
        success: true,
        identified: false,
        ...emptyData,
        data: emptyData,
      });
    }

    // Retrieve sessions for this identified visitor
    const sessions = await WebsiteSession.find({ visitorId: visitor._id })
      .sort({ startedAt: -1 })
      .limit(50)
      .lean();

    // Retrieve page view events for this identified visitor
    const events = await WebsiteEvent.find({ visitorId: visitor._id, type: 'page_view' })
      .sort({ occurredAt: -1 })
      .limit(100)
      .lean();

    // Aggregate top pages visited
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

    const activityPayload = {
      visitor: {
        _id: visitor._id,
        visitorId: visitor.visitorId,
        site: visitor.siteId,
        firstSeenAt: visitor.firstSeenAt,
        lastSeenAt: visitor.lastSeenAt,
        sessionCount: visitor.sessionCount || 1,
        totalPageViews: visitor.totalPageViews || 1,
        browser: visitor.browser,
        os: visitor.os,
        deviceType: visitor.deviceType,
      },
      sessions,
      events,
      topPages,
    };

    return Response.json({
      success: true,
      identified: true,
      ...activityPayload,
      data: activityPayload,
    });
  } catch (err) {
    console.error('[GET /api/website/activity error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
