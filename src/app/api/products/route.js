export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Product from '@/models/Product';

// GET /api/products — List products with search, category, activeOnly, sort, and pagination
export async function GET(request) {
  const { error } = await authorize(request, 'products.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const category = searchParams.get('category')?.trim() || '';
    const activeOnly = searchParams.get('activeOnly');
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { sku: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
      ];
    }
    if (category) {
      filter.category = category;
    }
    if (activeOnly === 'true' || activeOnly === '1') {
      filter.isActive = true;
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    else if (sort === 'a-z') sortOption = { name: 1 };
    else if (sort === 'z-a') sortOption = { name: -1 };
    else if (sort === 'price-asc') sortOption = { price: 1 };
    else if (sort === 'price-desc') sortOption = { price: -1 };

    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter),
    ]);

    return Response.json({
      success: true,
      products,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('[GET /api/products error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/products — Create a new product
export async function POST(request) {
  const { error } = await authorize(request, 'products.create');
  if (error) return error;

  try {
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

    const productData = {
      name: body.name.trim(),
      sku: body.sku ? body.sku.trim() : null,
      description: body.description ? body.description.trim() : '',
      price: Math.round(Number(body.price) * 100) / 100,
      currency: body.currency?.trim()?.toUpperCase() || 'USD',
      unit: body.unit ? body.unit.trim() : 'each',
      category: body.category ? body.category.trim() : 'General',
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    };

    const product = await Product.create(productData);

    return Response.json({ success: true, product }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/products error]:', err);
    if (err.code === 11000) {
      return Response.json(
        { success: false, message: 'A product with this SKU already exists' },
        { status: 409 }
      );
    }
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
