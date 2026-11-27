import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: [150, 'Product name cannot exceed 150 characters'],
    },
    sku: {
      type: String,
      trim: true,
      default: null,
    },
    skuLower: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    price: {
      type: Number,
      required: [true, 'Product price is required'],
      min: [0, 'Price cannot be negative'],
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true,
    },
    unit: {
      type: String,
      default: 'each',
      trim: true,
    },
    category: {
      type: String,
      default: 'General',
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce case-insensitive and whitespace-trimmed uniqueness on skuLower when SKU is provided
productSchema.index(
  { skuLower: 1 },
  {
    unique: true,
    partialFilterExpression: { skuLower: { $type: 'string' } },
  }
);

productSchema.index({ name: 1, category: 1 });

productSchema.pre('validate', function () {
  if (this.sku && typeof this.sku === 'string') {
    const trimmed = this.sku.trim();
    if (trimmed.length > 0) {
      this.sku = trimmed;
      this.skuLower = trimmed.toLowerCase();
    } else {
      this.sku = null;
      this.skuLower = null;
    }
  } else {
    this.sku = null;
    this.skuLower = null;
  }
});

export default mongoose.models.Product || mongoose.model('Product', productSchema);
