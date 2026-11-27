import mongoose from 'mongoose';

const pipelineSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Pipeline name is required'],
      trim: true,
      maxlength: [100, 'Pipeline name cannot exceed 100 characters'],
    },
    isDefault: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.models.Pipeline || mongoose.model('Pipeline', pipelineSchema);
