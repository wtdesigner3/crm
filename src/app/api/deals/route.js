export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Deal from '@/models/Deal';
import Pipeline from '@/models/Pipeline';
import PipelineStage from '@/models/PipelineStage';
import { seedDefaultPipeline } from '@/lib/seed';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/deals — List deals with populated stages and parent contacts/companies
export async function GET(request) {
  const { error } = await authorize(request, 'deals.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const stageId = searchParams.get('stageId');
    const pipelineId = searchParams.get('pipelineId');
    const contactId = searchParams.get('contactId');
    const companyId = searchParams.get('companyId');

    const filter = {};
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
      ];
    }
    if (stageId) filter.stageId = stageId;
    if (pipelineId) filter.pipelineId = pipelineId;
    if (contactId) filter.contactId = contactId;
    if (companyId) filter.companyId = companyId;

    const deals = await Deal.find(filter)
      .populate('contactId', 'name email phone title')
      .populate('companyId', 'name industry website phone')
      .populate('stageId', 'name order probability isWon isLost')
      .populate('ownerId', 'name email avatar')
      .populate('tags', 'name color')
      .sort({ createdAt: -1 })
      .lean();

    return Response.json({ success: true, deals });
  } catch (err) {
    console.error('[GET /api/deals error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/deals — Create a new deal
export async function POST(request) {
  const { user, error } = await authorize(request, 'deals.create');
  if (error) return error;

  try {
    const body = await request.json();

    if (!body.title || !body.title.trim()) {
      return Response.json({ success: false, message: 'Deal title is required' }, { status: 400 });
    }

    await connectDB();

    // Ensure default pipeline exists
    let pipelineId = body.pipelineId;
    let stageId = body.stageId;

    if (!pipelineId || !stageId) {
      const { pipeline, stages } = await seedDefaultPipeline();
      pipelineId = pipeline._id;
      if (!stageId && stages.length > 0) {
        stageId = stages[0]._id;
      }
    }

    const stage = await PipelineStage.findById(stageId);
    const isTerminal = stage && (stage.isWon || stage.isLost);

    const deal = await Deal.create({
      title: body.title.trim(),
      value: parseFloat(body.value) || 0,
      currency: body.currency?.trim().toUpperCase() || 'USD',
      pipelineId,
      stageId,
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      expectedCloseDate: body.expectedCloseDate ? new Date(body.expectedCloseDate) : null,
      ownerId: body.ownerId || user._id,
      lostReason: body.lostReason || null,
      closedAt: isTerminal ? new Date() : null,
      customFields: body.customFields || {},
      tags: Array.isArray(body.tags) ? body.tags : [],
    });

    await deal.populate([
      { path: 'contactId', select: 'name email phone title' },
      { path: 'companyId', select: 'name industry website phone' },
      { path: 'stageId', select: 'name order probability isWon isLost' },
      { path: 'ownerId', select: 'name email avatar' },
      { path: 'tags', select: 'name color' },
    ]);

    // Trigger workflows for deal creation
    await evaluateWorkflows({
      entityType: 'deal',
      triggerType: 'record_created',
      record: deal,
      context: { __fromWorkflow: false, userId: user._id },
    });

    return Response.json({ success: true, deal }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/deals error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
