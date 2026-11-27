export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Workflow from '@/models/Workflow';
import WorkflowRun from '@/models/WorkflowRun';
import { validateActionParams } from '@/lib/workflows/actions';
import { logAudit } from '@/lib/audit';

const VALID_ENTITIES = ['contact', 'company', 'lead', 'deal'];
const VALID_TRIGGERS = ['record_created', 'record_updated', 'deal_stage_changed'];
const VALID_OPERATORS = ['equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'is_set', 'is_not_set'];

// GET /api/workflows — List all workflows with run stats (admin-only)
export async function GET(request) {
  const { error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('entityType')?.trim().toLowerCase();

    const filter = {};
    if (entityType && VALID_ENTITIES.includes(entityType)) {
      filter.entityType = entityType;
    }

    const workflows = await Workflow.find(filter)
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    // Aggregate run statistics per workflow
    const runStats = await WorkflowRun.aggregate([
      {
        $group: {
          _id: '$workflowId',
          totalRuns: { $sum: 1 },
          successfulRuns: {
            $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] },
          },
          skippedRuns: {
            $sum: { $cond: [{ $eq: ['$status', 'skipped_conditions_not_met'] }, 1, 0] },
          },
          failedRuns: {
            $sum: {
              $cond: [{ $in: ['$status', ['failed', 'partial_failure']] }, 1, 0],
            },
          },
        },
      },
    ]);

    const statsMap = new Map();
    runStats.forEach((s) => {
      if (s._id) statsMap.set(s._id.toString(), s);
    });

    const workflowsWithStats = workflows.map((wf) => {
      const stats = statsMap.get(wf._id.toString()) || {
        totalRuns: 0,
        successfulRuns: 0,
        skippedRuns: 0,
        failedRuns: 0,
      };
      return {
        ...wf,
        stats,
      };
    });

    return Response.json({
      success: true,
      workflows: workflowsWithStats,
    });
  } catch (err) {
    console.error('[GET /api/workflows error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/workflows — Create new workflow (admin-only)
export async function POST(request) {
  const { user, error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    const body = await request.json();
    const name = body.name?.trim();
    const description = body.description?.trim() || '';
    const entityType = body.entityType?.trim().toLowerCase();
    const trigger = body.trigger?.trim().toLowerCase();
    const conditionLogic = body.conditionLogic === 'any' ? 'any' : 'all';
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

    // Validate name
    if (!name) {
      return Response.json({ success: false, message: 'Workflow name is required' }, { status: 400 });
    }
    if (name.length > 100) {
      return Response.json({ success: false, message: 'Workflow name cannot exceed 100 characters' }, { status: 400 });
    }

    // Validate entityType
    if (!entityType || !VALID_ENTITIES.includes(entityType)) {
      return Response.json(
        { success: false, message: `Entity type must be one of: ${VALID_ENTITIES.join(', ')}` },
        { status: 400 }
      );
    }

    // Validate trigger
    if (!trigger || !VALID_TRIGGERS.includes(trigger)) {
      return Response.json(
        { success: false, message: `Trigger must be one of: ${VALID_TRIGGERS.join(', ')}` },
        { status: 400 }
      );
    }

    // deal_stage_changed can only target deals
    if (trigger === 'deal_stage_changed' && entityType !== 'deal') {
      return Response.json(
        { success: false, message: 'The "deal_stage_changed" trigger can only be used with the "deal" entity type' },
        { status: 400 }
      );
    }

    // Validate conditions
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

    // Validate actions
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

    await connectDB();

    const workflow = await Workflow.create({
      name,
      description,
      entityType,
      trigger,
      conditions,
      conditionLogic,
      actions,
      isActive,
      createdBy: user._id,
    });

    // Audit logging for workflow creation
    await logAudit({
      userId: user._id,
      action: 'create',
      entityType: 'workflow',
      entityId: workflow._id,
      changes: [
        { field: 'name', previousValue: null, newValue: workflow.name },
        { field: 'entityType', previousValue: null, newValue: workflow.entityType },
        { field: 'trigger', previousValue: null, newValue: workflow.trigger },
        { field: 'isActive', previousValue: null, newValue: workflow.isActive },
      ],
      request,
    });

    return Response.json({ success: true, workflow }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/workflows error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
