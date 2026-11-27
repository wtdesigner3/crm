export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import ScoringRule, { EVENT_TYPES } from '@/models/ScoringRule';
import { logAudit } from '@/lib/audit';
import { normalizeAndValidateMatcher } from '../route';

function validateUpdateInput(body, currentEventType) {
  const errors = {};

  if (body.name !== undefined) {
    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      errors.name = 'Rule name cannot be empty';
    } else if (body.name.trim().length > 100) {
      errors.name = 'Rule name cannot exceed 100 characters';
    }
  }

  if (body.eventType !== undefined && !EVENT_TYPES.includes(body.eventType)) {
    errors.eventType = `Invalid eventType. Must be one of: ${EVENT_TYPES.join(', ')}`;
  }

  if (body.points !== undefined) {
    const points = typeof body.points === 'number' ? body.points : parseInt(body.points, 10);
    if (isNaN(points) || !Number.isInteger(points) || points < -100 || points > 100) {
      errors.points = 'Points must be an integer between -100 and 100';
    }
  }

  if (body.maxOccurrences !== undefined && body.maxOccurrences !== null && body.maxOccurrences !== '') {
    const maxOcc = typeof body.maxOccurrences === 'number' ? body.maxOccurrences : parseInt(body.maxOccurrences, 10);
    if (isNaN(maxOcc) || !Number.isInteger(maxOcc) || maxOcc < 1) {
      errors.maxOccurrences = 'maxOccurrences must be an integer of at least 1 or null';
    }
  }

  const effectiveEventType = body.eventType || currentEventType;
  if (body.matcher !== undefined || body.eventType !== undefined) {
    const matcherResult = normalizeAndValidateMatcher(effectiveEventType, body.matcher);
    if (!matcherResult.isValid) {
      errors.matcher = matcherResult.error;
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * GET /api/scoring/rules/[id] — Single rule details
 */
export async function GET(request, { params }) {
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
    const { id } = await params;
    await connectDB();

    const rule = await ScoringRule.findById(id).populate('createdBy', 'name email avatar').lean();
    if (!rule) {
      return Response.json({ success: false, message: 'Scoring rule not found' }, { status: 404 });
    }

    return Response.json({ success: true, rule });
  } catch (err) {
    console.error('[GET /api/scoring/rules/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * PUT /api/scoring/rules/[id] — Update scoring rule
 */
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'scoring.manage');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();

    const existing = await ScoringRule.findById(id).lean();
    if (!existing) {
      return Response.json({ success: false, message: 'Scoring rule not found' }, { status: 404 });
    }

    const { isValid, errors } = validateUpdateInput(body, existing.eventType);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    const updateFields = {};
    if (body.name !== undefined) updateFields.name = body.name.trim();
    if (body.description !== undefined) updateFields.description = body.description.trim();
    if (body.isActive !== undefined) updateFields.isActive = Boolean(body.isActive);
    if (body.eventType !== undefined) updateFields.eventType = body.eventType;

    const effectiveEventType = body.eventType || existing.eventType;
    if (body.matcher !== undefined || body.eventType !== undefined) {
      const { normalizedMatcher } = normalizeAndValidateMatcher(
        effectiveEventType,
        body.matcher !== undefined ? body.matcher : existing.matcher
      );
      updateFields.matcher = normalizedMatcher;
    }

    if (body.points !== undefined) {
      updateFields.points = Math.min(100, Math.max(-100, parseInt(body.points, 10)));
    }
    if (body.maxOccurrences !== undefined) {
      updateFields.maxOccurrences =
        body.maxOccurrences === null || body.maxOccurrences === '' ? null : parseInt(body.maxOccurrences, 10);
    }

    const updated = await ScoringRule.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true }
    ).populate('createdBy', 'name email avatar');

    // Non-blocking Audit Logging
    await logAudit({
      userId: user._id,
      action: 'update',
      entityType: 'scoringRule',
      entityId: updated._id,
      previousRecord: existing,
      newRecord: updated.toObject(),
      request,
    });

    return Response.json({ success: true, rule: updated });
  } catch (err) {
    console.error('[PUT /api/scoring/rules/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * DELETE /api/scoring/rules/[id] — Delete scoring rule
 * (Does NOT delete or cascade to leadScoreEvents; historical ledger is immutable)
 */
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'scoring.manage');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const existing = await ScoringRule.findById(id).lean();
    if (!existing) {
      return Response.json({ success: false, message: 'Scoring rule not found' }, { status: 404 });
    }

    await ScoringRule.findByIdAndDelete(id);

    // Non-blocking Audit Logging
    await logAudit({
      userId: user._id,
      action: 'delete',
      entityType: 'scoringRule',
      entityId: existing._id,
      previousRecord: existing,
      request,
    });

    return Response.json({ success: true, message: 'Scoring rule deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/scoring/rules/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
