import mongoose from 'mongoose';

const customFieldDefinitionSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      enum: {
        values: ['contact', 'company', 'lead', 'deal'],
        message: 'Invalid entity type: {VALUE}',
      },
    },
    key: {
      type: String,
      required: [true, 'Field key is required'],
      trim: true,
      lowercase: true,
      maxlength: [50, 'Field key cannot exceed 50 characters'],
      validate: {
        validator: function (v) {
          return /^[a-z0-9_]+$/.test(v);
        },
        message: 'Field key must contain only lowercase letters, numbers, and underscores',
      },
    },
    label: {
      type: String,
      required: [true, 'Field label is required'],
      trim: true,
      maxlength: [100, 'Field label cannot exceed 100 characters'],
    },
    type: {
      type: String,
      required: [true, 'Field type is required'],
      enum: {
        values: ['text', 'number', 'date', 'boolean', 'select', 'multiselect', 'url', 'email', 'phone'],
        message: 'Invalid field type: {VALUE}',
      },
    },
    options: {
      type: [String],
      default: [],
      validate: {
        validator: function (v) {
          if (['select', 'multiselect'].includes(this.type)) {
            return Array.isArray(v) && v.filter((item) => typeof item === 'string' && item.trim().length > 0).length > 0;
          }
          return true;
        },
        message: 'Select and multiselect field types require at least one option',
      },
    },
    required: {
      type: Boolean,
      default: false,
    },
    order: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // Track if field was ever activated, ensuring safe deletion rules
    wasEverActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index ensuring key is unique per entity type
customFieldDefinitionSchema.index({ entityType: 1, key: 1 }, { unique: true });
customFieldDefinitionSchema.index({ entityType: 1, isActive: 1, order: 1 });

// Ensure wasEverActive is set to true if field is created or updated with isActive true
customFieldDefinitionSchema.pre('save', function () {
  if (this.isActive) {
    this.wasEverActive = true;
  }
});

export default mongoose.models.CustomFieldDefinition ||
  mongoose.model('CustomFieldDefinition', customFieldDefinitionSchema);
