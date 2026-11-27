export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Product from '@/models/Product';

// GET /api/products/[id] — Retrieve single product
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'products.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const product = await Product.findById(id).lean();
    if (!product) {
      return Response.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    return Response.json({ success: true, product });
  } catch (err) {
    console.error('[GET /api/products/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/products/[id] — Update product
export async function PUT(request, { params }) {
  const { error } = await authorize(request, 'products.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      return Response.json(
        { success: false, message: 'Product name is required' },
        { status: 400 }
      );
    }

    if (body.price === undefined || body.price === null || isNaN(Number(body.price)) || Number(body.price) < 0) {
      return Response.json(
        { success: false, message: 'A valid non-negative product price is required' },
        { status: 400 }
      );
    }

    await connectDB();

    const product = await Product.findById(id);
    if (!product) {
      return Response.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    product.name = body.name.trim();
    product.sku = body.sku ? body.sku.trim() : null;
    product.description = body.description !== undefined ? body.description.trim() : product.description;
    product.price = Math.round(Number(body.price) * 100) / 100;
    if (body.currency) product.currency = body.currency.trim().toUpperCase();
    if (body.unit !== undefined) product.unit = body.unit.trim();
    if (body.category !== undefined) product.category = body.category.trim();
    if (body.isActive !== undefined) product.isActive = Boolean(body.isActive);

    await product.save();

    return Response.json({ success: true, product });
  } catch (err) {
    console.error('[PUT /api/products/[id] error]:', err);
    if (err.code === 11000) {
      return Response.json(
        { success: false, message: 'A product with this SKU already exists' },
        { status: 409 }
      );
    }
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// DELETE /api/products/[id] — Delete product
export async function DELETE(request, { params }) {
  const { error } = await authorize(request, 'products.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Product.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    return Response.json({ success: true, message: 'Product deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/products/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
