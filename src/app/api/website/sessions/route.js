export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteSite from '@/models/WebsiteSite';
import WebsiteEvent from '@/models/WebsiteEvent';
import WebsiteSessionRecording from '@/models/WebsiteSessionRecording';

/**
 * GET /api/website/sessions
 * Paginated list of sessions for a site.
 * Requires: websiteIntelligence.view
 */
export async function GET(request) {
  const { user, error } = await authorize(request, 'websiteIntelligence.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);

    let siteId = searchParams.get('siteId');
    if (!siteId) {
      const firstSite = await WebsiteSite.findOne({ isActive: true }).sort({ createdAt: -1 });
      if (firstSite) {
        siteId = firstSite._id.toString();
      }
    }

    if (!siteId) {
      return Response.json({ success: true, data: [], pagination: { total: 0, page: 1, limit: 25 } });
    }

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '25', 10)));
    const isBot = searchParams.get('isBot');
    const search = searchParams.get('search')?.trim();

    const query = { siteId };
    if (isBot !== null && isBot !== undefined && isBot !== '') {
      query.isBot = isBot === 'true';
    }
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { sessionId: searchRegex },
        { landingPage: searchRegex },
        { referrer: searchRegex },
        { utmSource: searchRegex },
        { utmCampaign: searchRegex },
      ];
    }

    const total = await WebsiteSession.countDocuments(query);
    const rawSessions = await WebsiteSession.find(query)
      .populate('visitorId', 'visitorId deviceType browser os')
      .sort({ startedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    // Aggregate durationMs from WebsiteEvents for each session
    const sessionIds = rawSessions.map((s) => s._id);
    const durationAggs = await WebsiteEvent.aggregate([
      { $match: { sessionId: { $in: sessionIds }, durationMs: { $ne: null } } },
      {
        $group: {
          _id: '$sessionId',
          totalDurationMs: { $sum: '$durationMs' },
          eventCount: { $sum: 1 },
        },
      },
    ]);

    const durationMap = new Map();
    durationAggs.forEach((agg) => {
      durationMap.set(agg._id.toString(), {
        totalDurationMs: agg.totalDurationMs || 0,
        avgTimePerPageMs: agg.eventCount > 0 ? Math.round(agg.totalDurationMs / agg.eventCount) : 0,
      });
    });

    // Check which sessions have recordings in WebsiteSessionRecording
    const recordingAggs = await WebsiteSessionRecording.aggregate([
      { $match: { sessionId: { $in: sessionIds } } },
      { $group: { _id: '$sessionId', chunkCount: { $sum: 1 }, totalEvents: { $sum: '$eventCount' } } },
    ]);
    const recordingMap = new Map();
    recordingAggs.forEach((agg) => {
      recordingMap.set(agg._id.toString(), {
        hasReplay: true,
        chunkCount: agg.chunkCount,
        totalEvents: agg.totalEvents,
      });
    });

    const sessions = rawSessions.map((s) => {
      const dur = durationMap.get(s._id.toString()) || { totalDurationMs: 0, avgTimePerPageMs: 0 };
      const rec = recordingMap.get(s._id.toString()) || { hasReplay: false, chunkCount: 0, totalEvents: 0 };
      return {
        ...s,
        totalDurationMs: dur.totalDurationMs,
        avgTimePerPageMs: dur.avgTimePerPageMs,
        hasReplay: rec.hasReplay,
        recordingChunkCount: rec.chunkCount,
        recordingTotalEvents: rec.totalEvents,
      };
    });

    return Response.json({
      success: true,
      data: sessions,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    console.error('[GET /api/website/sessions error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
