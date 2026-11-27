export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Workflow from '@/models/Workflow';
import WorkflowRun from '@/models/WorkflowRun';
import { validateActionParams } from '@/lib/workflows/actions';
import { logAudit } from '@/lib/audit';

const VALID_OPERATORS = ['equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'is_set', 'is_not_set'];

// GET /api/workflows/[id] — Single workflow details (admin-only)
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const workflow = await Workflow.findById(id).populate('createdBy', 'name email').lean();
    if (!workflow) {
      return Response.json({ success: false, message: 'Workflow not found' }, { status: 404 });
    }

    return Response.json({ success: true, workflow });
  } catch (err) {
    console.error('[GET /api/workflows/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/workflows/[id] — Update workflow definition (admin-only)
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const existing = await Workflow.findById(id);
    if (!existing) {
      return Response.json({ success: false, message: 'Workflow not found' }, { status: 404 });
    }

    const previousWorkflow = existing.toObject();

    if (body.name !== undefined) {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return Response.json({ success: false, message: 'Workflow name cannot be empty' }, { status: 400 });
      }
      existing.name = trimmed;
    }

    if (body.description !== undefined) {
      existing.description = body.description.trim();
    }

    if (body.isActive !== undefined) {
      existing.isActive = Boolean(body.isActive);
    }

    if (body.conditionLogic !== undefined) {
      existing.conditionLogic = body.conditionLogic === 'any' ? 'any' : 'all';
    }

    if (body.conditions !== undefined) {
      const conditions = Array.isArray(body.conditions) ? body.conditions : [];
      for (let i = 0; i < conditions.length; i++) {
        const cond = conditions[i];
        if (!cond.field || typeof cond.field !== 'string') {
          return Response.json({ success: false, message: `Condition #${i + 1} is missing a field` }, { status: 400 });
        }
        if (!cond.operator || !VALID_OPERATORS.includes(cond.operator)) {
          return Response.json(
            { success: false, message: `Condition #${i + 1} has an invalid operator "${cond.operator}"` },
            { status: 400 }
          );
        }
      }
      existing.conditions = conditions;
    }

    if (body.actions !== undefined) {
      const actions = Array.isArray(body.actions) ? body.actions : [];
      if (actions.length === 0) {
        return Response.json({ success: false, message: 'Workflows must contain at least one action' }, { status: 400 });
      }
      for (let i = 0; i < actions.length; i++) {
        const act = actions[i];
        const validation = validateActionParams(act.type, act.params);
        if (!validation.isValid) {
          return Response.json(
            { success: false, message: `Action #${i + 1} (${act.type}): ${validation.error}` },
            { status: 400 }
          );
        }
      }
      existing.actions = actions;
    }

    await existing.save();

    // Audit logging for workflow update
    await logAudit({
      userId: user?._id || null,
      action: 'update',
      entityType: 'workflow',
      entityId: existing._id,
      previousRecord: previousWorkflow,
      newRecord: existing.toObject(),
      request,
    });

    return Response.json({ success: true, workflow: existing });
  } catch (err) {
    console.error('[PUT /api/workflows/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// DELETE /api/workflows/[id] — Delete workflow and associated runs (admin-only)
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Workflow.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Workflow not found' }, { status: 404 });
    }

    // Clean up audit run logs for deleted workflow
    await WorkflowRun.deleteMany({ workflowId: id });

    // Audit logging for workflow deletion
    await logAudit({
      userId: user?._id || null,
      action: 'delete',
      entityType: 'workflow',
      entityId: deleted._id,
      changes: [
        { field: 'name', previousValue: deleted.name, newValue: null },
        { field: 'entityType', previousValue: deleted.entityType, newValue: null },
      ],
      request,
    });

    return Response.json({ success: true, message: 'Workflow and associated runs deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/workflows/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
