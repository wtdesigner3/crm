import { connectDB } from '../../app/lib/config.js';
import Workflow from '../../models/Workflow.js';
import WorkflowRun from '../../models/WorkflowRun.js';
import { executeAction } from './actions.js';

/**
 * Extracts a value from a record, supporting nested customFields.<key> lookups.
 */
export function getFieldValue(record, fieldPath) {
  if (!record || !fieldPath) return undefined;

  if (fieldPath.startsWith('customFields.')) {
    const key = fieldPath.replace('customFields.', '').trim();
    if (record.customFields instanceof Map) {
      return record.customFields.get(key);
    }
    if (record.customFields && typeof record.customFields === 'object') {
      return record.customFields[key];
    }
    return undefined;
  }

  // Support populated or raw object ID lookups
  const val = record[fieldPath];
  if (val && typeof val === 'object' && val._id) {
    return val._id.toString();
  }
  return val;
}

/**
 * Evaluates a single condition against the target record.
 */
export function matchCondition(condition, record) {
  const { field, operator, value: targetValue } = condition;
  const rawValue = getFieldValue(record, field);

  switch (operator) {
    case 'is_set':
      return rawValue !== null && rawValue !== undefined && String(rawValue).trim() !== '';

    case 'is_not_set':
      return rawValue === null || rawValue === undefined || String(rawValue).trim() === '';

    case 'equals': {
      if (typeof targetValue === 'number' || (!isNaN(Number(targetValue)) && !isNaN(Number(rawValue)) && targetValue !== '' && rawValue !== '')) {
        return Number(rawValue) === Number(targetValue);
      }
      if (typeof targetValue === 'boolean' || targetValue === 'true' || targetValue === 'false') {
        const boolTarget = targetValue === true || targetValue === 'true';
        const boolRaw = rawValue === true || rawValue === 'true';
        return boolRaw === boolTarget;
      }
      return String(rawValue ?? '').trim().toLowerCase() === String(targetValue ?? '').trim().toLowerCase();
    }

    case 'not_equals': {
      if (typeof targetValue === 'number' || (!isNaN(Number(targetValue)) && !isNaN(Number(rawValue)) && targetValue !== '' && rawValue !== '')) {
        return Number(rawValue) !== Number(targetValue);
      }
      return String(rawValue ?? '').trim().toLowerCase() !== String(targetValue ?? '').trim().toLowerCase();
    }

    case 'contains': {
      const targetStr = String(targetValue ?? '').trim().toLowerCase();
      if (!targetStr) return true;
      if (Array.isArray(rawValue)) {
        return rawValue.some((item) => String(item ?? '').toLowerCase().includes(targetStr));
      }
      return String(rawValue ?? '').toLowerCase().includes(targetStr);
    }

    case 'greater_than':
      return Number(rawValue) > Number(targetValue);

    case 'less_than':
      return Number(rawValue) < Number(targetValue);

    default:
      return false;
  }
}

/**
 * Checks whether all (or any) conditions in a workflow match the record.
 */
export function matchWorkflowConditions(workflow, record) {
  const conditions = workflow.conditions || [];
  if (conditions.length === 0) return true;

  if (workflow.conditionLogic === 'any') {
    return conditions.some((cond) => matchCondition(cond, record));
  }

  // Default: 'all'
  return conditions.every((cond) => matchCondition(cond, record));
}

/**
 * Core Workflow Engine Entry Point.
 *
 * Evaluates active workflows for the given entityType and triggerType.
 * Enforces the Loop-Safety Rule: writes tagged with __fromWorkflow: true
 * terminate immediately to prevent runaway automated cascades.
 *
 * Guaranteed never to throw or reject into the calling route.
 *
 * @param {object} params
 * @param {string} params.entityType - 'contact', 'company', 'lead', 'deal'
 * @param {string} params.triggerType - 'record_created', 'record_updated', 'deal_stage_changed'
 * @param {object} params.record - The modified or newly created document
 * @param {object} [params.previousRecord] - The state before the update (if update trigger)
 * @param {object} [params.context] - Execution context { __fromWorkflow, userId, depth, ... }
 */
export async function evaluateWorkflows({
  entityType,
  triggerType,
  record,
  previousRecord = null,
  context = {},
}) {
  // ─── THE LOOP-SAFETY RULE ───────────────────────────────────────
  // Writes originating from a workflow action are tagged with __fromWorkflow: true.
  // Immediate exit ensures workflow actions cannot trigger secondary cascades or infinite loops.
  if (context.__fromWorkflow === true || (context.depth && context.depth > 0)) {
    return;
  }

  if (!record || !record._id) return;

  try {
    await connectDB();

    // Find active workflows listening for this entity and trigger
    const workflows = await Workflow.find({
      entityType,
      trigger: triggerType,
      isActive: true,
    }).lean();

    if (!workflows || workflows.length === 0) return;

    // Evaluate each workflow
    for (const wf of workflows) {
      try {
        const conditionsMatched = matchWorkflowConditions(wf, record);

        if (!conditionsMatched) {
          // Log skipped run for transparency and audit trail
          await WorkflowRun.create({
            workflowId: wf._id,
            entityType,
            entityId: record._id,
            triggerType,
            conditionsMatched: false,
            actionsExecuted: [],
            status: 'skipped_conditions_not_met',
            errorMessage: null,
          });
          continue;
        }

        // Conditions matched: execute actions in sequence
        const actionsExecuted = [];
        let anyFailed = false;
        let anySucceeded = false;

        const actionContext = {
          __fromWorkflow: true,
          depth: (context.depth || 0) + 1,
          workflowId: wf._id,
          workflowName: wf.name,
          userId: context.userId || null,
        };

        for (const action of wf.actions || []) {
          const res = await executeAction(action, entityType, record, actionContext);
          actionsExecuted.push({
            type: action.type,
            success: res.success,
            error: res.error || null,
            details: res.details || null,
          });

          if (res.success) {
            anySucceeded = true;
          } else {
            anyFailed = true;
          }
        }

        let runStatus = 'success';
        if (anyFailed && anySucceeded) runStatus = 'partial_failure';
        else if (anyFailed && !anySucceeded) runStatus = 'failed';

        await WorkflowRun.create({
          workflowId: wf._id,
          entityType,
          entityId: record._id,
          triggerType,
          conditionsMatched: true,
          actionsExecuted,
          status: runStatus,
          errorMessage: anyFailed ? 'One or more actions failed' : null,
        });
      } catch (wfErr) {
        console.error(`[Workflow Engine] Error processing workflow ${wf._id}:`, wfErr);
        try {
          await WorkflowRun.create({
            workflowId: wf._id,
            entityType,
            entityId: record._id,
            triggerType,
            conditionsMatched: true,
            actionsExecuted: [],
            status: 'failed',
            errorMessage: wfErr.message,
          });
        } catch (logErr) {
          console.error('[Workflow Engine] Failed to record failed run log:', logErr);
        }
      }
    }
  } catch (topErr) {
    // Non-blocking guarantee: Top-level failure never bubbles up to break user CRUD
    console.error('[Workflow Engine Top-Level Error]:', topErr);
  }
}
