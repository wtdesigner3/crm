import mongoose from 'mongoose';

const tagSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Tag name is required'],
      trim: true,
      maxlength: [50, 'Tag name cannot exceed 50 characters'],
    },
    nameLower: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    color: {
      type: String,
      default: '#3b82f6',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce case-insensitive and whitespace-trimmed uniqueness on nameLower
tagSchema.index({ nameLower: 1 }, { unique: true });

tagSchema.pre('validate', function () {
  if (this.name) {
    this.nameLower = this.name.trim().toLowerCase();
  }
});

export default mongoose.models.Tag || mongoose.model('Tag', tagSchema);
