export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import WebsiteEvent from '@/models/WebsiteEvent';
import WebsiteSite from '@/models/WebsiteSite';

/**
 * GET /api/website/live-visitors
 * Returns active browsing sessions within the last 2-minute window (stateless polling).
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
      return Response.json({
        success: true,
        data: {
          activeCount: 0,
          sessions: [],
          topPages: [],
          deviceBreakdown: { desktop: 0, mobile: 0, tablet: 0 },
          countryBreakdown: {},
          windowSeconds: 120,
          timestamp: new Date(),
        },
      });
    }

    // 2-minute activity window (active sessions: endedAt null AND lastActivityAt >= now - 2m)
    const windowMs = 2 * 60 * 1000;
    const windowThreshold = new Date(Date.now() - windowMs);

    const activeSessions = await WebsiteSession.find({
      siteId,
      endedAt: null,
      lastActivityAt: { $gte: windowThreshold },
    })
      .populate('visitorId', 'visitorId sessionCount totalPageViews deviceType browser os')
      .sort({ lastActivityAt: -1 })
      .limit(100)
      .lean();

    // Fetch the latest event for each active session to show current page
    const sessionIds = activeSessions.map((s) => s._id);
    const recentEvents = await WebsiteEvent.aggregate([
      { $match: { sessionId: { $in: sessionIds } } },
      { $sort: { receivedAt: -1 } },
      {
        $group: {
          _id: '$sessionId',
          lastPath: { $first: '$path' },
          lastTitle: { $first: '$title' },
          lastUrl: { $first: '$url' },
          lastEventAt: { $first: '$occurredAt' },
        },
      },
    ]);

    const eventMap = new Map();
    recentEvents.forEach((e) => {
      eventMap.set(e._id.toString(), e);
    });

    const pageCountMap = {};
    const deviceBreakdown = { desktop: 0, mobile: 0, tablet: 0 };
    const countryBreakdown = {};

    const enrichedSessions = activeSessions.map((s) => {
      const recent = eventMap.get(s._id.toString());
      const currentPath = recent?.lastPath || s.landingPage || '/';
      const currentTitle = recent?.lastTitle || '';
      const lastActiveMsAgo = Math.max(0, Date.now() - new Date(s.lastActivityAt).getTime());

      // Aggregates
      pageCountMap[currentPath] = (pageCountMap[currentPath] || 0) + 1;
      const dev = (s.deviceType || 'desktop').toLowerCase();
      if (deviceBreakdown[dev] !== undefined) {
        deviceBreakdown[dev] = (deviceBreakdown[dev] || 0) + 1;
      } else {
        deviceBreakdown.desktop = (deviceBreakdown.desktop || 0) + 1;
      }

      const c = s.country || 'Unknown';
      countryBreakdown[c] = (countryBreakdown[c] || 0) + 1;

      const visitorObj = s.visitorId || {};
      const isReturning = (visitorObj.sessionCount || 1) > 1;

      return {
        _id: s._id,
        sessionId: s.sessionId,
        visitorId: visitorObj.visitorId || 'anonymous',
        visitorType: isReturning ? 'returning' : 'new',
        currentPath,
        currentTitle,
        landingPage: s.landingPage,
        referrer: s.referrer,
        country: s.country || null,
        region: s.region || null,
        city: s.city || null,
        deviceType: s.deviceType,
        browser: s.browser,
        os: s.os,
        isBot: s.isBot,
        startedAt: s.startedAt,
        lastActivityAt: s.lastActivityAt,
        lastActiveSecondsAgo: Math.round(lastActiveMsAgo / 1000),
      };
    });

    const topPages = Object.entries(pageCountMap)
      .map(([path, count]) => ({ path, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return Response.json({
      success: true,
      data: {
        activeCount: enrichedSessions.length,
        sessions: enrichedSessions,
        topPages,
        deviceBreakdown,
        countryBreakdown,
        windowSeconds: 120,
        timestamp: new Date(),
      },
    });
  } catch (err) {
    console.error('[GET /api/website/live-visitors error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
