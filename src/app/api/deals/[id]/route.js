export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Deal from '@/models/Deal';
import PipelineStage from '@/models/PipelineStage';
import { evaluateWorkflows } from '@/lib/workflows/engine';
import { logAudit } from '@/lib/audit';

// GET /api/deals/[id] — Single deal with populated associations
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'deals.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deal = await Deal.findById(id)
      .populate('contactId', 'name email phone title')
      .populate('companyId', 'name industry website phone address')
      .populate('stageId', 'name order probability isWon isLost')
      .populate('ownerId', 'name email avatar')
      .populate('tags', 'name color')
      .lean();

    if (!deal) {
      return Response.json({ success: false, message: 'Deal not found' }, { status: 404 });
    }

    return Response.json({ success: true, deal });
  } catch (err) {
    console.error('[GET /api/deals/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/deals/[id] — Update deal (stage transition, value, etc.)
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'deals.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const existingDeal = await Deal.findById(id).lean();
    if (!existingDeal) {
      return Response.json({ success: false, message: 'Deal not found' }, { status: 404 });
    }

    const updateData = {};
    if (body.title !== undefined) updateData.title = body.title.trim();
    if (body.value !== undefined) updateData.value = parseFloat(body.value) || 0;
    if (body.currency !== undefined) updateData.currency = body.currency.trim().toUpperCase();
    if (body.contactId !== undefined) updateData.contactId = body.contactId || null;
    if (body.companyId !== undefined) updateData.companyId = body.companyId || null;
    if (body.ownerId !== undefined) updateData.ownerId = body.ownerId || null;
    if (body.expectedCloseDate !== undefined) {
      updateData.expectedCloseDate = body.expectedCloseDate ? new Date(body.expectedCloseDate) : null;
    }
    if (body.customFields !== undefined) updateData.customFields = body.customFields;
    if (body.tags !== undefined) updateData.tags = Array.isArray(body.tags) ? body.tags : [];

    if (body.stageId) {
      updateData.stageId = body.stageId;
      const stage = await PipelineStage.findById(body.stageId);
      if (stage?.isLost && body.lostReason) {
        updateData.lostReason = body.lostReason.trim();
      } else if (stage && !stage.isLost) {
        updateData.lostReason = null;
      }

      // Set closedAt once when deal moves to a terminal stage (isWon or isLost)
      if (stage && (stage.isWon || stage.isLost)) {
        if (!existingDeal.closedAt) {
          updateData.closedAt = new Date();
        }
      }
    }

    const updated = await Deal.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true }
    ).populate([
      { path: 'contactId', select: 'name email phone title' },
      { path: 'companyId', select: 'name industry website phone' },
      { path: 'stageId', select: 'name order probability isWon isLost' },
      { path: 'ownerId', select: 'name email avatar' },
      { path: 'tags', select: 'name color' },
    ]);

    if (!updated) {
      return Response.json({ success: false, message: 'Deal not found' }, { status: 404 });
    }

    // Trigger deal_stage_changed if stage actually changed
    const isStageChanged =
      body.stageId &&
      String(existingDeal.stageId) !== String(updated.stageId?._id || updated.stageId);

    if (isStageChanged) {
      await evaluateWorkflows({
        entityType: 'deal',
        triggerType: 'deal_stage_changed',
        record: updated,
        previousRecord: existingDeal,
        context: { __fromWorkflow: false, userId: user?._id },
      });
    }

    // Trigger record_updated
    await evaluateWorkflows({
      entityType: 'deal',
      triggerType: 'record_updated',
      record: updated,
      previousRecord: existingDeal,
      context: { __fromWorkflow: false, userId: user?._id },
    });

    // Audit logging for deal update
    await logAudit({
      userId: user?._id || null,
      action: 'update',
      entityType: 'deal',
      entityId: updated._id,
      previousRecord: existingDeal,
      newRecord: updated,
      request,
    });

    return Response.json({ success: true, deal: updated });
  } catch (err) {
    console.error('[PUT /api/deals/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/deals/[id] — Delete deal
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'deals.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Deal.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Deal not found' }, { status: 404 });
    }

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('deal', id, { userId: user?._id, request });

    // Audit logging for deal deletion
    await logAudit({
      userId: user?._id || null,
      action: 'delete',
      entityType: 'deal',
      entityId: deleted._id,
      changes: [
        { field: 'title', previousValue: deleted.title, newValue: null },
        { field: 'value', previousValue: deleted.value, newValue: null },
      ],
      request,
    });

    return Response.json({ success: true, message: 'Deal deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/deals/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
