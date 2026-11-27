export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';
import LeadScoreEvent from '@/models/LeadScoreEvent';
import ScoringSettings, { deriveScoreBand } from '@/models/ScoringSettings';

/**
 * GET /api/leads/[id]/score-history
 * Returns the total score, derived score band, settings, and full chronological
 * immutable ledger of LeadScoreEvents for the specified Lead.
 * Gated by leads.view permission.
 */
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'leads.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const lead = await Lead.findById(id, '_id name score email companyName').lean();
    if (!lead) {
      return Response.json({ success: false, message: 'Lead not found' }, { status: 404 });
    }

    const settings = await ScoringSettings.getSettings();
    const currentScore = lead.score ?? 0;
    const band = deriveScoreBand(currentScore, settings);

    const events = await LeadScoreEvent.find({ leadId: id })
      .populate('ruleId', 'name eventType points matcher')
      .sort({ occurredAt: -1 })
      .lean();

    return Response.json({
      success: true,
      leadId: lead._id,
      score: currentScore,
      band,
      settings: {
        coldMax: settings.coldMax,
        warmMax: settings.warmMax,
      },
      events,
    });
  } catch (err) {
    console.error('[GET /api/leads/[id]/score-history error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
