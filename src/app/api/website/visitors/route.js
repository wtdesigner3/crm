export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import WebsiteSite from '@/models/WebsiteSite';
import Contact from '@/models/Contact';
import Lead from '@/models/Lead';

/**
 * GET /api/website/visitors
 * Paginated list of tracked visitors for a site.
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
      // Default to the first available active site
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
    const search = searchParams.get('search')?.trim();
    const visitorType = searchParams.get('visitorType')?.trim().toLowerCase();

    const query = { siteId };
    if (search) {
      query.visitorId = new RegExp(search, 'i');
    }
    if (visitorType === 'returning') {
      query.sessionCount = { $gt: 1 };
    } else if (visitorType === 'new') {
      query.sessionCount = { $lte: 1 };
    }

    const total = await WebsiteVisitor.countDocuments(query);
    const rawVisitors = await WebsiteVisitor.find(query)
      .populate('knownContactId', 'name email')
      .populate('knownLeadId', 'name email status')
      .sort({ lastSeenAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const visitors = rawVisitors.map((v) => ({
      ...v,
      visitorType: (v.sessionCount || 1) > 1 ? 'returning' : 'new',
    }));

    return Response.json({
      success: true,
      data: visitors,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    console.error('[GET /api/website/visitors error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
