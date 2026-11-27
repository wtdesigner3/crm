export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import ScoringRule, { EVENT_TYPES, ACTIVITY_MATCHERS } from '@/models/ScoringRule';
import { logAudit } from '@/lib/audit';

export function normalizeAndValidateMatcher(eventType, rawMatcher) {
  const str = typeof rawMatcher === 'string' ? rawMatcher.trim() : '';

  if (['identify', 'quote_sent', 'quote_accepted', 'return_visit'].includes(eventType)) {
    // Matcher is ignored for these event types
    return { isValid: true, normalizedMatcher: '' };
  }

  if (eventType === 'page_view') {
    if (!str) {
      return { isValid: true, normalizedMatcher: '/' };
    }
    // Normalise leading slash
    let normalized = str.startsWith('/') ? str : '/' + str;
    if (normalized.length > 255) {
      return { isValid: false, error: 'Path matcher cannot exceed 255 characters' };
    }
    // Reject regex injection attempts (strict literal prefix matching only)
    if (/[*+?^${}()|[\]\\]/.test(normalized)) {
      return { isValid: false, error: 'Page view matcher must be a literal path prefix, not a regular expression' };
    }
    return { isValid: true, normalizedMatcher: normalized };
  }

  if (eventType === 'time_on_page') {
    const seconds = parseInt(str, 10);
    if (isNaN(seconds) || seconds < 1 || seconds > 86400) {
      return { isValid: false, error: 'time_on_page matcher must be a positive integer between 1 and 86400 seconds' };
    }
    return { isValid: true, normalizedMatcher: String(seconds) };
  }

  if (eventType === 'activity_logged') {
    const actType = str.toLowerCase();
    if (!ACTIVITY_MATCHERS.includes(actType)) {
      return { isValid: false, error: `Activity matcher must be one of: ${ACTIVITY_MATCHERS.join(', ')}` };
    }
    return { isValid: true, normalizedMatcher: actType };
  }

  if (eventType === 'lead_status') {
    if (!str || str.length > 50) {
      return { isValid: false, error: 'Lead status matcher is required and cannot exceed 50 characters' };
    }
    return { isValid: true, normalizedMatcher: str.toLowerCase() };
  }

  return { isValid: true, normalizedMatcher: str.slice(0, 255) };
}

function validateRuleInput(body) {
  const errors = {};

  if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
    errors.name = 'Rule name is required';
  } else if (body.name.trim().length > 100) {
    errors.name = 'Rule name cannot exceed 100 characters';
  }

  if (!body.eventType || !EVENT_TYPES.includes(body.eventType)) {
    errors.eventType = `Invalid eventType. Must be one of: ${EVENT_TYPES.join(', ')}`;
  }

  const points = typeof body.points === 'number' ? body.points : parseInt(body.points, 10);
  if (isNaN(points) || !Number.isInteger(points) || points < -100 || points > 100) {
    errors.points = 'Points must be an integer between -100 and 100';
  }

  if (body.maxOccurrences !== undefined && body.maxOccurrences !== null && body.maxOccurrences !== '') {
    const maxOcc = typeof body.maxOccurrences === 'number' ? body.maxOccurrences : parseInt(body.maxOccurrences, 10);
    if (isNaN(maxOcc) || !Number.isInteger(maxOcc) || maxOcc < 1) {
      errors.maxOccurrences = 'maxOccurrences must be an integer of at least 1 or null';
    }
  }

  if (body.eventType && EVENT_TYPES.includes(body.eventType)) {
    const matcherResult = normalizeAndValidateMatcher(body.eventType, body.matcher);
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
 * GET /api/scoring/rules — List scoring rules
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
    const { searchParams } = new URL(request.url);
    const activeFilter = searchParams.get('active');

    const filter = {};
    if (activeFilter === 'true') filter.isActive = true;
    else if (activeFilter === 'false') filter.isActive = false;

    const rules = await ScoringRule.find(filter)
      .populate('createdBy', 'name email avatar')
      .sort({ createdAt: -1 })
      .lean();

    return Response.json({ success: true, rules });
  } catch (err) {
    console.error('[GET /api/scoring/rules error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * POST /api/scoring/rules — Create new scoring rule
 */
export async function POST(request) {
  const { user, error } = await authorize(request, 'scoring.manage');
  if (error) return error;

  try {
    const body = await request.json();
    const { isValid, errors } = validateRuleInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const maxOccurrences =
      body.maxOccurrences !== undefined && body.maxOccurrences !== null && body.maxOccurrences !== ''
        ? parseInt(body.maxOccurrences, 10)
        : null;

    const { normalizedMatcher } = normalizeAndValidateMatcher(body.eventType, body.matcher);

    const rule = await ScoringRule.create({
      name: body.name.trim(),
      description: body.description?.trim() || '',
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      eventType: body.eventType,
      matcher: normalizedMatcher,
      points: Math.min(100, Math.max(-100, parseInt(body.points, 10))),
      maxOccurrences,
      createdBy: user._id,
    });

    await rule.populate({ path: 'createdBy', select: 'name email avatar' });

    // Non-blocking Audit Logging
    await logAudit({
      userId: user._id,
      action: 'create',
      entityType: 'scoringRule',
      entityId: rule._id,
      newRecord: rule.toObject(),
      request,
    });

    return Response.json({ success: true, rule }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/scoring/rules error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
