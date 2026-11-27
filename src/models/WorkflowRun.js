import mongoose from 'mongoose';

const actionExecutionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
    },
    success: {
      type: Boolean,
      required: true,
    },
    error: {
      type: String,
      default: null,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false }
);

const workflowRunSchema = new mongoose.Schema(
  {
    workflowId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workflow',
      required: [true, 'workflowId is required'],
      index: true,
    },
    entityType: {
      type: String,
      required: [true, 'entityType is required'],
      enum: ['contact', 'company', 'lead', 'deal', 'ticket'],
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'entityId is required'],
      index: true,
    },
    triggerType: {
      type: String,
      required: [true, 'triggerType is required'],
      enum: ['record_created', 'record_updated', 'deal_stage_changed', 'ticket_sla_breached'],
    },
    conditionsMatched: {
      type: Boolean,
      required: true,
    },
    actionsExecuted: {
      type: [actionExecutionSchema],
      default: [],
    },
    status: {
      type: String,
      required: true,
      enum: ['success', 'partial_success', 'partial_failure', 'skipped_conditions_not_met', 'failed'],
    },
    errorMessage: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for run history queries and dashboard debugging
workflowRunSchema.index({ workflowId: 1, createdAt: -1 });
workflowRunSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
workflowRunSchema.index({ createdAt: -1 });

if (mongoose.models.WorkflowRun) {
  delete mongoose.models.WorkflowRun;
}

export default mongoose.model('WorkflowRun', workflowRunSchema);
