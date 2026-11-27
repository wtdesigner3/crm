export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteEvent from '@/models/WebsiteEvent';
import WebsiteSite from '@/models/WebsiteSite';

/**
 * GET /api/website/heatmaps/paths
 * Returns distinct paths for a site that have tracked clicks or page views.
 * Requires: websiteIntelligence.view
 */
export async function GET(request) {
  const { user, error } = await authorize(request, 'websiteIntelligence.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const siteId = searchParams.get('siteId');

    if (!siteId) {
      return Response.json({ success: false, message: 'siteId is required' }, { status: 400 });
    }

    const site = await WebsiteSite.findById(siteId);
    if (!site) {
      return Response.json({ success: false, message: 'Site not found' }, { status: 404 });
    }

    // Get paths that have click events first
    const clickPaths = await WebsiteEvent.distinct('path', {
      siteId: site._id,
      type: 'click',
    });

    // Also get page_view paths so user can choose any tracked page
    const pageViewPaths = await WebsiteEvent.distinct('path', {
      siteId: site._id,
      type: 'page_view',
    });

    const combinedSet = new Set([...clickPaths, ...pageViewPaths]);
    const paths = Array.from(combinedSet).sort();

    return Response.json({
      success: true,
      paths: paths.length > 0 ? paths : ['/'],
      clickPaths,
    });
  } catch (err) {
    console.error('[GET /api/website/heatmaps/paths error]:', err);
    return Response.json({ success: false, message: 'Failed to load heatmap paths' }, { status: 500 });
  }
}
