export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import ScoringSettings from '@/models/ScoringSettings';
import { logAudit } from '@/lib/audit';

/**
 * GET /api/scoring/settings — Retrieve score band thresholds
 */
export async function GET(request) {
  const { permissions, error } = await authorize(request, null);
  if (error) return error;

  const canAccess =
    hasPermission({ permissions }, 'scoring.manage') ||
    hasPermission({ permissions }, 'leads.view');
  if (!canAccess) {
    return Response.json(
      { success: false, message: 'Forbidden: scoring.manage or leads.view required' },
      { status: 403 }
    );
  }

  try {
    await connectDB();
    let settings = await ScoringSettings.findOne({ key: 'global_scoring_settings' }).lean();
    if (!settings) {
      settings = await ScoringSettings.create({
        key: 'global_scoring_settings',
        coldMax: 20,
        warmMax: 60,
      });
      settings = settings.toObject();
    }

    return Response.json({ success: true, settings });
  } catch (err) {
    console.error('[GET /api/scoring/settings error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * PUT /api/scoring/settings — Update score band thresholds
 */
export async function PUT(request) {
  const { user, error } = await authorize(request, 'scoring.manage');
  if (error) return error;

  try {
    const body = await request.json();
    const coldMax = parseInt(body.coldMax, 10);
    const warmMax = parseInt(body.warmMax, 10);

    if (isNaN(coldMax) || coldMax < 0) {
      return Response.json({ success: false, message: 'coldMax must be a non-negative integer' }, { status: 400 });
    }
    if (isNaN(warmMax) || warmMax <= coldMax) {
      return Response.json({ success: false, message: 'warmMax must be greater than coldMax' }, { status: 400 });
    }

    await connectDB();

    const existing = await ScoringSettings.findOne({ key: 'global_scoring_settings' }).lean();

    const updated = await ScoringSettings.findOneAndUpdate(
      { key: 'global_scoring_settings' },
      { $set: { coldMax, warmMax } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // Non-blocking Audit Logging
    await logAudit({
      userId: user._id,
      action: 'update',
      entityType: 'scoringSettings',
      entityId: updated._id,
      previousRecord: existing,
      newRecord: updated.toObject(),
      request,
    });

    return Response.json({ success: true, settings: updated });
  } catch (err) {
    console.error('[PUT /api/scoring/settings error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
