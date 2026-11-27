export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Funnel from '@/models/Funnel';
import WebsiteSite from '@/models/WebsiteSite';
import mongoose from 'mongoose';

const VALID_STEP_TYPES = ['page_view', 'lead_created', 'lead_status', 'deal_created', 'deal_won'];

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

/**
 * GET /api/funnels/[id]
 * Retrieve a single funnel definition.
 * Requires: websiteIntelligence.view OR websiteIntelligence.manage
 */
export async function GET(request, { params }) {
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
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return Response.json({ success: false, message: 'Invalid funnel ID' }, { status: 400 });
    }

    const funnel = await Funnel.findById(id)
      .populate('siteId', 'name domain trackingKey')
      .populate('createdBy', 'name email');

    if (!funnel) {
      return Response.json({ success: false, message: 'Funnel not found' }, { status: 404 });
    }

    return Response.json({ success: true, data: funnel });
  } catch (err) {
    console.error('[GET /api/funnels/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * PUT /api/funnels/[id]
 * Update a funnel definition.
 * Requires: websiteIntelligence.manage
 */
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'websiteIntelligence.manage');
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return Response.json({ success: false, message: 'Invalid funnel ID' }, { status: 400 });
    }

    const funnel = await Funnel.findById(id);
    if (!funnel) {
      return Response.json({ success: false, message: 'Funnel not found' }, { status: 404 });
    }

    const body = await request.json();

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) {
        return Response.json({ success: false, message: 'Funnel name cannot be empty' }, { status: 400 });
      }
      funnel.name = name;
    }

    if (body.description !== undefined) {
      funnel.description = typeof body.description === 'string' ? body.description.trim() : '';
    }

    if (body.siteId !== undefined) {
      if (!body.siteId || body.siteId === 'all' || body.siteId === 'null') {
        funnel.siteId = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(body.siteId)) {
          return Response.json({ success: false, message: 'Invalid siteId' }, { status: 400 });
        }
        const siteExists = await WebsiteSite.findById(body.siteId);
        if (!siteExists) {
          return Response.json({ success: false, message: 'Selected site does not exist' }, { status: 400 });
        }
        funnel.siteId = siteExists._id;
      }
    }

    if (body.isActive !== undefined) {
      funnel.isActive = Boolean(body.isActive);
    }

    if (body.steps !== undefined) {
      const steps = Array.isArray(body.steps) ? body.steps : [];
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
          matcher = '';
        }

        sanitizedSteps.push({
          type: step.type,
          matcher,
          label: typeof step.label === 'string' && step.label.trim() ? step.label.trim() : getDefaultLabel(step.type, matcher),
          order: typeof step.order === 'number' ? step.order : typeof step.stepOrder === 'number' ? step.stepOrder : i,
        });
      }

      funnel.steps = sanitizedSteps;
    }

    await funnel.save();

    const updated = await Funnel.findById(funnel._id)
      .populate('siteId', 'name domain trackingKey')
      .populate('createdBy', 'name email');

    return Response.json({ success: true, data: updated });
  } catch (err) {
    console.error('[PUT /api/funnels/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * DELETE /api/funnels/[id]
 * Delete a funnel definition.
 * Requires: websiteIntelligence.manage
 */
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'websiteIntelligence.manage');
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return Response.json({ success: false, message: 'Invalid funnel ID' }, { status: 400 });
    }

    const funnel = await Funnel.findById(id);
    if (!funnel) {
      return Response.json({ success: false, message: 'Funnel not found' }, { status: 404 });
    }

    await Funnel.findByIdAndDelete(id);

    return Response.json({ success: true, message: 'Funnel deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/funnels/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
