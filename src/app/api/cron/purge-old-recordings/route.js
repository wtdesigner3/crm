export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import WebsiteSite from '@/models/WebsiteSite';
import WebsiteSessionRecording from '@/models/WebsiteSessionRecording';

/**
 * GET /api/cron/purge-old-recordings
 * Automatically purges recorded session chunks older than each site's sessionReplayRetentionDays.
 * Also purges orphan chunks older than 30 days.
 * Shared Secret Authorization: CRON_SECRET (Bearer token or x-cron-secret header)
 */
export async function GET(request) {
  // 1. Shared Secret Authorization (Fail-closed)
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    console.error('[cron/purge-old-recordings] CRON_SECRET is not configured');
    return Response.json({ success: false, message: 'Server misconfigured: CRON_SECRET missing' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  const cronSecretHeader = request.headers.get('x-cron-secret');
  const providedSecret = cronSecretHeader || (authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null);

  if (!providedSecret || providedSecret !== expectedSecret) {
    return Response.json({ success: false, message: 'Unauthorized: invalid cron secret' }, { status: 401 });
  }

  try {
    await connectDB();
    const now = Date.now();
    let totalPurgedChunks = 0;

    // 2. Query all sites to get individual retention day policies
    const sites = await WebsiteSite.find({}, '_id sessionReplayRetentionDays');

    for (const site of sites) {
      const retentionDays = Math.min(365, Math.max(1, site.sessionReplayRetentionDays || 30));
      const cutoff = new Date(now - retentionDays * 86400000);

      const delRes = await WebsiteSessionRecording.deleteMany({
        siteId: site._id,
        createdAt: { $lt: cutoff },
      });
      totalPurgedChunks += delRes.deletedCount || 0;
    }

    // 3. Purge orphan recordings from deleted/unknown sites older than default 30 days
    const defaultCutoff = new Date(now - 30 * 86400000);
    const orphanRes = await WebsiteSessionRecording.deleteMany({
      siteId: { $nin: sites.map((s) => s._id) },
      createdAt: { $lt: defaultCutoff },
    });
    totalPurgedChunks += orphanRes.deletedCount || 0;

    return Response.json({
      success: true,
      purgedChunksCount: totalPurgedChunks,
      evaluatedSitesCount: sites.length,
      purgedAt: new Date(now).toISOString(),
    });
  } catch (err) {
    console.error('[GET /api/cron/purge-old-recordings error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  return GET(request);
}
