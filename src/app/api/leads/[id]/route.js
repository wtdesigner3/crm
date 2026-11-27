export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Lead from '@/models/Lead';
import ScoringRule from '@/models/ScoringRule';
import { awardScore } from '@/lib/scoring/engine';
import { validateLeadInput } from '@/lib/validation';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/leads/[id] — Single lead with populated relations
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'leads.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const lead = await Lead.findById(id)
      .populate('ownerId', 'name email avatar')
      .populate('convertedContactId', 'name email phone title companyId')
      .lean();

    if (!lead) {
      return Response.json({ success: false, message: 'Lead not found' }, { status: 404 });
    }

    return Response.json({ success: true, lead });
  } catch (err) {
    console.error('[GET /api/leads/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/leads/[id] — Update lead
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'leads.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    const { isValid, errors } = validateLeadInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const existing = await Lead.findById(id).lean();

    const updated = await Lead.findByIdAndUpdate(
      id,
      {
        $set: {
          name: body.name.trim(),
          email: body.email?.trim().toLowerCase() || '',
          phone: body.phone?.trim() || '',
          companyName: body.companyName?.trim() || '',
          source: body.source?.trim() || 'website',
          status: body.status?.trim() || 'new',
          notes: body.notes !== undefined ? body.notes : '',
          ownerId: body.ownerId || null,
          ...(body.customFields !== undefined ? { customFields: body.customFields } : {}),
          ...(body.tags !== undefined ? { tags: Array.isArray(body.tags) ? body.tags : [] } : {}),
        },
      },
      { returnDocument: 'after', runValidators: true }
    ).populate([
      { path: 'ownerId', select: 'name email avatar' },
      { path: 'tags', select: 'name color' },
    ]);

    if (!updated) {
      return Response.json({ success: false, message: 'Lead not found' }, { status: 404 });
    }

    // Phase 14a: Scoring hook for lead_status on update (non-blocking)
    if (updated.status && (!existing || existing.status !== updated.status)) {
      try {
        const rules = await ScoringRule.find({
          isActive: true,
          eventType: 'lead_status',
          matcher: updated.status.toLowerCase(),
        }).lean();

        for (const rule of rules) {
          await awardScore({
            leadId: updated._id,
            rule,
            reason: `Lead status changed to: ${updated.status}`,
            sourceType: 'lead',
            sourceId: `status_${updated.status.toLowerCase()}`,
            occurredAt: updated.updatedAt || new Date(),
          });
        }
      } catch (scoreErr) {
        console.error('[PUT /api/leads/[id]] Lead scoring hook failed:', scoreErr.message);
      }
    }

    // Trigger workflows for lead update
    await evaluateWorkflows({
      entityType: 'lead',
      triggerType: 'record_updated',
      record: updated,
      previousRecord: existing,
      context: { __fromWorkflow: false, userId: user?._id },
    });

    return Response.json({ success: true, lead: updated });
  } catch (err) {
    console.error('[PUT /api/leads/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/leads/[id] — Delete lead
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'leads.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Lead.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Lead not found' }, { status: 404 });
    }

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('lead', id, { userId: user?._id, request });

    return Response.json({ success: true, message: 'Lead deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/leads/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
