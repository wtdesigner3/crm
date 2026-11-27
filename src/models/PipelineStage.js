import mongoose from 'mongoose';
import './Pipeline.js';

const pipelineStageSchema = new mongoose.Schema(
  {
    pipelineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pipeline',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Stage name is required'],
      trim: true,
      maxlength: [100, 'Stage name cannot exceed 100 characters'],
    },
    order: {
      type: Number,
      required: true,
      default: 0,
    },
    probability: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    isWon: {
      type: Boolean,
      default: false,
    },
    isLost: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

pipelineStageSchema.index({ pipelineId: 1, order: 1 });

export default mongoose.models.PipelineStage || mongoose.model('PipelineStage', pipelineStageSchema);
