export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Funnel from '@/models/Funnel';
import WebsiteSite from '@/models/WebsiteSite';
import mongoose from 'mongoose';

const VALID_STEP_TYPES = ['page_view', 'lead_created', 'lead_status', 'deal_created', 'deal_won'];

/**
 * GET /api/funnels
 * List configured funnels.
 * Query params:
 * - siteId (optional ObjectId string or 'null')
 * - isActive (optional boolean string)
 * Requires: websiteIntelligence.view OR websiteIntelligence.manage
 */
export async function GET(request) {
  const { user, permissions, error } = await authorize(request, null);
  if (error) return error;

  const canView =
    hasPermission({ permissions }, 'websiteIntelligence.view') ||
    hasPermission({ permissions }, 'websiteIntelligence.manage');
  if (!canView) {
    return Response.json(
      { success: false, message: 'Forbidden: websiteIntelligence.view or websiteIntelligence.manage required' },
      { status: 403 }
    );
  }

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const siteId = searchParams.get('siteId');
    const isActive = searchParams.get('isActive');

    const filter = {};
    if (siteId) {
      if (siteId === 'all' || siteId === 'null') {
        filter.siteId = null;
      } else if (mongoose.Types.ObjectId.isValid(siteId)) {
        filter.siteId = siteId;
      }
    }
    if (isActive !== null && isActive !== undefined && isActive !== '') {
      filter.isActive = isActive === 'true';
    }

    const funnels = await Funnel.find(filter)
      .populate('siteId', 'name domain trackingKey')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });

    return Response.json({ success: true, data: funnels });
  } catch (err) {
    console.error('[GET /api/funnels error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * POST /api/funnels
 * Create a new conversion funnel.
 * Requires: websiteIntelligence.manage
 */
export async function POST(request) {
  const { user, error } = await authorize(request, 'websiteIntelligence.manage');
  if (error) return error;

  try {
    await connectDB();
    const body = await request.json();

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const rawSiteId = body.siteId;
    const steps = Array.isArray(body.steps) ? body.steps : [];

    if (!name) {
      return Response.json({ success: false, message: 'Funnel name is required' }, { status: 400 });
    }

    let siteId = null;
    if (rawSiteId && rawSiteId !== 'all' && rawSiteId !== 'null') {
      if (!mongoose.Types.ObjectId.isValid(rawSiteId)) {
        return Response.json({ success: false, message: 'Invalid siteId' }, { status: 400 });
      }
      const siteExists = await WebsiteSite.findById(rawSiteId);
      if (!siteExists) {
        return Response.json({ success: false, message: 'Selected site does not exist' }, { status: 400 });
      }
      siteId = siteExists._id;
    }

    if (steps.length < 2) {
      return Response.json(
        { success: false, message: 'A funnel must contain at least 2 steps' },
        { status: 400 }
      );
    }

    const sanitizedSteps = [];
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (!step || typeof step !== 'object') {
        return Response.json({ success: false, message: `Step ${i + 1} is invalid` }, { status: 400 });
      }
      if (!VALID_STEP_TYPES.includes(step.type)) {
        return Response.json(
          { success: false, message: `Step ${i + 1} has invalid type: ${step.type}` },
          { status: 400 }
        );
      }

      let matcher = '';
      if (typeof step.matcher === 'string' && step.matcher.trim()) {
        matcher = step.matcher.trim();
      } else if (step.type === 'page_view' && typeof step.path === 'string' && step.path.trim()) {
        matcher = step.path.trim();
      } else if (step.type === 'lead_status' && typeof step.status === 'string' && step.status.trim()) {
        matcher = step.status.trim();
      }

      if (step.type === 'page_view') {
        if (!matcher) {
          return Response.json(
            { success: false, message: `Step ${i + 1} (page_view) requires a path matcher (e.g. /pricing)` },
            { status: 400 }
          );
        }
        if (!matcher.startsWith('/')) {
          matcher = '/' + matcher;
        }
      } else if (step.type === 'lead_status') {
        if (!matcher) {
          return Response.json(
            { success: false, message: `Step ${i + 1} (lead_status) requires a status matcher (e.g. qualified)` },
            { status: 400 }
          );
        }
      } else {
        // lead_created, deal_created, deal_won do not require matcher
        matcher = '';
      }

      sanitizedSteps.push({
        type: step.type,
        matcher,
        label: typeof step.label === 'string' && step.label.trim() ? step.label.trim() : getDefaultLabel(step.type, matcher),
        order: typeof step.order === 'number' ? step.order : typeof step.stepOrder === 'number' ? step.stepOrder : i,
      });
    }

    const funnel = await Funnel.create({
      name,
      description,
      siteId,
      steps: sanitizedSteps,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      createdBy: user._id,
    });

    const populated = await Funnel.findById(funnel._id)
      .populate('siteId', 'name domain trackingKey')
      .populate('createdBy', 'name email');

    return Response.json({ success: true, data: populated }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/funnels error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

function getDefaultLabel(type, matcher) {
  switch (type) {
    case 'page_view':
      return `View ${matcher}`;
    case 'lead_created':
      return 'Lead Created';
    case 'lead_status':
      return `Lead Status: ${matcher}`;
    case 'deal_created':
      return 'Deal Created';
    case 'deal_won':
      return 'Deal Won';
    default:
      return type;
  }
}
