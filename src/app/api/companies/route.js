export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Company from '@/models/Company';
import { validateCompanyInput } from '@/lib/validation';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/companies — List companies with search, sort, and pagination
export async function GET(request) {
  const { error } = await authorize(request, 'companies.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { industry: { $regex: search, $options: 'i' } },
        { tags: { $regex: search, $options: 'i' } },
      ];
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    else if (sort === 'a-z') sortOption = { name: 1 };
    else if (sort === 'z-a') sortOption = { name: -1 };

    const [companies, total] = await Promise.all([
      Company.find(filter)
        .populate('ownerId', 'name email avatar')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean(),
      Company.countDocuments(filter),
    ]);

    return Response.json({
      success: true,
      companies,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('[GET /api/companies error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/companies — Create a new company
export async function POST(request) {
  const { user, error } = await authorize(request, 'companies.create');
  if (error) return error;

  try {
    const body = await request.json();
    const { isValid, errors } = validateCompanyInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const company = await Company.create({
      name: body.name.trim(),
      industry: body.industry?.trim() || '',
      website: body.website?.trim() || '',
      phone: body.phone?.trim() || '',
      address: body.address?.trim() || '',
      tags: Array.isArray(body.tags) ? body.tags.map((t) => t.trim()).filter(Boolean) : [],
      ownerId: body.ownerId || user._id,
      customFields: body.customFields || {},
    });

    await company.populate('ownerId', 'name email avatar');

    // Trigger workflows for company creation
    await evaluateWorkflows({
      entityType: 'company',
      triggerType: 'record_created',
      record: company,
      context: { __fromWorkflow: false, userId: user._id },
    });

    return Response.json({ success: true, company }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/companies error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
