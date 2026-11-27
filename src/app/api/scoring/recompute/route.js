export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { recomputeAllScores } from '@/lib/scoring/engine';
import { logAudit } from '@/lib/audit';

/**
 * POST /api/scoring/recompute
 * Recomputes all Lead scores and LeadRuleCounters from the append-only LeadScoreEvent ledger.
 * Gated by scoring.manage permission.
 */
export async function POST(request) {
  const { user, error } = await authorize(request, 'scoring.manage');
  if (error) return error;

  try {
    const result = await recomputeAllScores();

    // Audit log the recompute action
    await logAudit({
      userId: user._id,
      action: 'update',
      entityType: 'scoringRecompute',
      entityId: user._id,
      newRecord: result,
      request,
    });

    return Response.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('[POST /api/scoring/recompute error]:', err);
    return Response.json(
      { success: false, message: err.message },
      { status: 500 }
    );
  }
}
