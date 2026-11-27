export const dynamic = 'force-dynamic';

import { runLeadScoring } from '@/lib/scoring/engine';

/**
 * GET /api/cron/score-leads
 * Background cron endpoint to evaluate website events, return visits, session duration,
 * and identification retroactive scoring for identified Leads.
 *
 * Protected by CRON_SECRET (fail-closed Bearer token or x-cron-secret header).
 * The HTTP route strictly enforces a 60-second safety lag window in all environments.
 * No query parameters or headers can remove or bypass this lag.
 */
export async function GET(request) {
  // 1. Shared Secret Authorization (Fail-closed)
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    console.error('[cron/score-leads] CRON_SECRET is not configured');
    return Response.json(
      { success: false, message: 'Server misconfigured: CRON_SECRET missing' },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get('authorization');
  const cronSecretHeader = request.headers.get('x-cron-secret');
  const providedSecret =
    cronSecretHeader ||
    (authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null);

  if (!providedSecret || providedSecret !== expectedSecret) {
    return Response.json(
      { success: false, message: 'Unauthorized: invalid cron secret' },
      { status: 401 }
    );
  }

  try {
    // Safety lag is fixed at 60,000ms. It is not removable via HTTP.
    const result = await runLeadScoring({ lagMs: 60000 });

    if (!result.success) {
      return Response.json(
        { success: false, message: result.message },
        { status: result.status || 500 }
      );
    }

    return Response.json(result, { status: 200 });
  } catch (err) {
    console.error('[GET /api/cron/score-leads error]:', err);
    return Response.json(
      { success: false, message: err.message },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  return GET(request);
}
