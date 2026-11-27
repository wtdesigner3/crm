export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';
import ScoringRule from '@/models/ScoringRule';
import ScoringSettings, { deriveScoreBand } from '@/models/ScoringSettings';
import { awardScore } from '@/lib/scoring/engine';
import { validateLeadInput } from '@/lib/validation';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/leads — List leads with search, status filter, sort, and pagination
export async function GET(request) {
  const { error } = await authorize(request, 'leads.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';
    const band = searchParams.get('band')?.trim()?.toLowerCase() || '';
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const scoringSettings = await ScoringSettings.getSettings();

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }
    if (status && status !== 'all') {
      filter.status = status;
    }
    if (band && band !== 'all') {
      if (band === 'hot') {
        filter.score = { $gt: scoringSettings.warmMax };
      } else if (band === 'warm') {
        filter.score = { $gt: scoringSettings.coldMax, $lte: scoringSettings.warmMax };
      } else if (band === 'cold') {
        filter.score = { $lte: scoringSettings.coldMax };
      }
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    else if (sort === 'a-z') sortOption = { name: 1 };
    else if (sort === 'z-a') sortOption = { name: -1 };
    else if (sort === 'highest_score' || sort === 'score-desc') sortOption = { score: -1, createdAt: -1 };
    else if (sort === 'lowest_score' || sort === 'score-asc') sortOption = { score: 1, createdAt: -1 };

    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .populate('ownerId', 'name email avatar')
        .populate('convertedContactId', 'name email phone')
        .populate('tags', 'name color')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean(),
      Lead.countDocuments(filter),
    ]);

    const enrichedLeads = leads.map((lead) => ({
      ...lead,
      scoreBand: deriveScoreBand(lead.score ?? 0, scoringSettings),
    }));

    return Response.json({
      success: true,
      leads: enrichedLeads,
      scoringSettings: {
        coldMax: scoringSettings.coldMax,
        warmMax: scoringSettings.warmMax,
      },
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('[GET /api/leads error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/leads — Create a new lead
export async function POST(request) {
  const { user, error } = await authorize(request, 'leads.create');
  if (error) return error;

  try {
    const body = await request.json();
    const { isValid, errors } = validateLeadInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const lead = await Lead.create({
      name: body.name.trim(),
      email: body.email?.trim().toLowerCase() || '',
      phone: body.phone?.trim() || '',
      companyName: body.companyName?.trim() || '',
      source: body.source?.trim() || 'website',
      status: body.status?.trim() || 'new',
      notes: body.notes?.trim() || '',
      ownerId: body.ownerId || user._id,
      customFields: body.customFields || {},
      tags: Array.isArray(body.tags) ? body.tags : [],
    });

    await lead.populate([
      { path: 'ownerId', select: 'name email avatar' },
      { path: 'tags', select: 'name color' },
    ]);

    // Phase 14a: Scoring hook for lead_status on create (non-blocking)
    if (lead.status) {
      try {
        const rules = await ScoringRule.find({
          isActive: true,
          eventType: 'lead_status',
          matcher: lead.status.toLowerCase(),
        }).lean();

        for (const rule of rules) {
          await awardScore({
            leadId: lead._id,
            rule,
            reason: `Lead created with status: ${lead.status}`,
            sourceType: 'lead',
            sourceId: `status_${lead.status.toLowerCase()}`,
            occurredAt: lead.createdAt || new Date(),
          });
        }
      } catch (scoreErr) {
        console.error('[POST /api/leads] Lead scoring hook failed:', scoreErr.message);
      }
    }

    // Trigger workflows for lead creation
    await evaluateWorkflows({
      entityType: 'lead',
      triggerType: 'record_created',
      record: lead,
      context: { __fromWorkflow: false, userId: user._id },
    });

    return Response.json({ success: true, lead }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/leads error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
