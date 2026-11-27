import mongoose from 'mongoose';

const conditionSchema = new mongoose.Schema(
  {
    field: {
      type: String,
      required: [true, 'Condition field is required'],
      trim: true,
    },
    operator: {
      type: String,
      required: [true, 'Condition operator is required'],
      enum: {
        values: ['equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'is_set', 'is_not_set'],
        message: 'Invalid condition operator: {VALUE}',
      },
    },
    value: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false }
);

const actionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: [true, 'Action type is required'],
      enum: {
        values: ['create_task', 'add_tag', 'update_field', 'notify_user', 'send_email'],
        message: 'Invalid action type: {VALUE}',
      },
    },
    params: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Action params are required'],
      default: {},
    },
  },
  { _id: false }
);

const workflowSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Workflow name is required'],
      trim: true,
      maxlength: [100, 'Workflow name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Workflow description cannot exceed 500 characters'],
      default: '',
    },
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      enum: {
        values: ['contact', 'company', 'lead', 'deal', 'ticket'],
        message: 'Invalid entity type: {VALUE}',
      },
    },
    trigger: {
      type: String,
      required: [true, 'Trigger type is required'],
      enum: {
        values: ['record_created', 'record_updated', 'deal_stage_changed', 'ticket_sla_breached'],
        message: 'Invalid trigger type: {VALUE}',
      },
    },
    conditions: {
      type: [conditionSchema],
      default: [],
    },
    conditionLogic: {
      type: String,
      enum: ['all', 'any'],
      default: 'all',
    },
    actions: {
      type: [actionSchema],
      required: [true, 'At least one action is required'],
      validate: {
        validator: function (actions) {
          return Array.isArray(actions) && actions.length > 0;
        },
        message: 'Workflows must contain at least one action',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for fast trigger evaluation queries
workflowSchema.index({ entityType: 1, trigger: 1, isActive: 1 });
workflowSchema.index({ createdAt: -1 });

if (mongoose.models.Workflow) {
  delete mongoose.models.Workflow;
}

export default mongoose.model('Workflow', workflowSchema);
