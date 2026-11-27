export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteEvent from '@/models/WebsiteEvent';
import WebsiteSite from '@/models/WebsiteSite';

/**
 * GET /api/website/heatmaps
 * 
 * Aggregates 25x25 spatial coordinate grid density for clicks and scroll depth distribution.
 * 
 * Query Params:
 * - siteId: Target site ObjectId (required)
 * - path: Target tracked page path (default: '/')
 * - viewportBucket: 'desktop' | 'tablet' | 'mobile' | 'all' (default: 'desktop')
 * - days: Lookback window in days (default: 30)
 * 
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
      if (firstSite) siteId = firstSite._id.toString();
    }

    if (!siteId) {
      return Response.json({
        success: true,
        data: {
          site: null,
          path: '/',
          viewportBucket: 'desktop',
          totalClicks: 0,
          grid: [],
          topElements: [],
          scrollDepth: {
            totalSessions: 0,
            avgScrollPercent: 0,
            reach25: 0,
            reach50: 0,
            reach75: 0,
            reach100: 0,
          },
        },
      });
    }

    const site = await WebsiteSite.findById(siteId);
    if (!site) {
      return Response.json({ success: false, message: 'Site not found' }, { status: 404 });
    }

    const rawPath = searchParams.get('path') || '/';
    const normalizedPath = '/' + rawPath.replace(/^\/+/, '').split('?')[0].split('#')[0];
    const viewportBucket = searchParams.get('viewportBucket') || 'desktop';
    const days = parseInt(searchParams.get('days'), 10) || 30;
    const since = new Date(Date.now() - days * 86400000);

    // 1. Build Click Match Filter
    const clickMatch = {
      siteId: site._id,
      path: normalizedPath,
      type: 'click',
      occurredAt: { $gte: since },
    };

    if (viewportBucket && viewportBucket !== 'all') {
      clickMatch.viewportBucket = viewportBucket;
    }

    // 2. Spatial 25x25 Coordinate Density Grid Aggregation Pipeline
    // xPercent and yPercent are 0-100.
    // Divided by 4 gives 0 to 25. Floor gives 0 to 24 (clamped via $min/$max).
    const gridPipeline = [
      { $match: clickMatch },
      {
        $project: {
          gridX: {
            $min: [24, { $max: [0, { $floor: { $divide: ['$xPercent', 4] } }] }],
          },
          gridY: {
            $min: [24, { $max: [0, { $floor: { $divide: ['$yPercent', 4] } }] }],
          },
        },
      },
      {
        $group: {
          _id: { x: '$gridX', y: '$gridY' },
          count: { $sum: 1 },
        },
      },
    ];

    // 3. Top Interactive Elements Pipeline
    const topElementsPipeline = [
      { $match: clickMatch },
      {
        $group: {
          _id: { $ifNull: ['$tagName', 'other'] },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ];

    // 4. Scroll Depth Distribution Pipeline (from page_exit signals)
    const scrollPipeline = [
      {
        $match: {
          siteId: site._id,
          path: normalizedPath,
          maxScrollPercent: { $ne: null, $gte: 0 },
          occurredAt: { $gte: since },
        },
      },
      {
        $group: {
          _id: null,
          totalExits: { $sum: 1 },
          avgScroll: { $avg: '$maxScrollPercent' },
          reach25: { $sum: { $cond: [{ $gte: ['$maxScrollPercent', 25] }, 1, 0] } },
          reach50: { $sum: { $cond: [{ $gte: ['$maxScrollPercent', 50] }, 1, 0] } },
          reach75: { $sum: { $cond: [{ $gte: ['$maxScrollPercent', 75] }, 1, 0] } },
          reach100: { $sum: { $cond: [{ $gte: ['$maxScrollPercent', 95] }, 1, 0] } },
        },
      },
    ];

    const [gridResults, topElementResults, scrollResults] = await Promise.all([
      WebsiteEvent.aggregate(gridPipeline),
      WebsiteEvent.aggregate(topElementsPipeline),
      WebsiteEvent.aggregate(scrollPipeline),
    ]);

    const totalClicks = gridResults.reduce((acc, cell) => acc + cell.count, 0);

    // Format 25x25 grid for quick client-side coordinate rendering
    // Each cell: { x: 0..24, y: 0..24, count, intensity: count / maxCount }
    let maxCellCount = 0;
    for (const cell of gridResults) {
      if (cell.count > maxCellCount) maxCellCount = cell.count;
    }

    const grid = gridResults.map(cell => ({
      x: cell._id.x,
      y: cell._id.y,
      xCenterPercent: cell._id.x * 4 + 2,
      yCenterPercent: cell._id.y * 4 + 2,
      count: cell.count,
      intensity: maxCellCount > 0 ? Math.round((cell.count / maxCellCount) * 100) / 100 : 0,
      percentOfTotal: totalClicks > 0 ? Math.round((cell.count / totalClicks) * 1000) / 10 : 0,
    }));

    const topElements = topElementResults.map(item => ({
      tagName: item._id,
      count: item.count,
      percent: totalClicks > 0 ? Math.round((item.count / totalClicks) * 1000) / 10 : 0,
    }));

    const scrollData = scrollResults[0] || {
      totalExits: 0,
      avgScroll: 0,
      reach25: 0,
      reach50: 0,
      reach75: 0,
      reach100: 0,
    };

    const totalExits = scrollData.totalExits || 0;
    const scrollDepth = {
      totalSessions: totalExits,
      avgScrollPercent: Math.round(scrollData.avgScroll || 0),
      reach25: totalExits > 0 ? Math.round((scrollData.reach25 / totalExits) * 100) : 0,
      reach50: totalExits > 0 ? Math.round((scrollData.reach50 / totalExits) * 100) : 0,
      reach75: totalExits > 0 ? Math.round((scrollData.reach75 / totalExits) * 100) : 0,
      reach100: totalExits > 0 ? Math.round((scrollData.reach100 / totalExits) * 100) : 0,
    };

    return Response.json({
      success: true,
      data: {
        site: {
          _id: site._id,
          name: site.name,
          domain: site.domain,
        },
        path: normalizedPath,
        viewportBucket,
        totalClicks,
        maxCellCount,
        grid,
        topElements,
        scrollDepth,
      },
    });
  } catch (err) {
    console.error('[GET /api/website/heatmaps error]:', err);
    return Response.json({ success: false, message: 'Failed to aggregate heatmap telemetry' }, { status: 500 });
  }
}
