export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import WebsiteSession from '@/models/WebsiteSession';

/**
 * GET /api/cron/close-idle-sessions
 * Scheduled cron job to close browsing sessions with no activity for 30+ minutes.
 * Shared Secret Authorization: CRON_SECRET (Bearer token or x-cron-secret header)
 * External Scheduler required: Vercel Cron, GitHub Actions, or crontab
 */
export async function GET(request) {
  // 1. Shared Secret Authorization (Fail-closed)
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    console.error('[cron/close-idle-sessions] CRON_SECRET is not configured');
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
    const now = new Date();
    const IDLE_THRESHOLD_MS = 30 * 60 * 1000; // 30 minutes
    const cutoff = new Date(now.getTime() - IDLE_THRESHOLD_MS);

    // 2. Query sessions open with last activity older than 30 minutes
    const idleSessions = await WebsiteSession.find({
      endedAt: null,
      lastActivityAt: { $lt: cutoff },
    });

    let closedSessionsCount = 0;
    for (const session of idleSessions) {
      session.endedAt = session.lastActivityAt || cutoff;
      await session.save();
      closedSessionsCount++;
    }

    return Response.json({
      success: true,
      checkedAt: now.toISOString(),
      closedSessionsCount,
      idleThresholdMinutes: 30,
    });
  } catch (err) {
    console.error('[GET /api/cron/close-idle-sessions error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  return GET(request);
}
