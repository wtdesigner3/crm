export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Contact from '@/models/Contact';
import { validateContactInput } from '@/lib/validation';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/contacts — List contacts with search, company filter, sort, and pagination
export async function GET(request) {
  const { error } = await authorize(request, 'contacts.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const companyId = searchParams.get('companyId')?.trim() || '';
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(searchParams.get('limit') || '50', 10)));
    const skip = (page - 1) * limit;

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { tags: { $regex: search, $options: 'i' } },
      ];
    }
    if (companyId) {
      filter.companyId = companyId;
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    else if (sort === 'a-z') sortOption = { name: 1 };
    else if (sort === 'z-a') sortOption = { name: -1 };

    const [contacts, total] = await Promise.all([
      Contact.find(filter)
        .populate('companyId', 'name industry website phone')
        .populate('ownerId', 'name email avatar')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean(),
      Contact.countDocuments(filter),
    ]);

    return Response.json({
      success: true,
      contacts,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error('[GET /api/contacts error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/contacts — Create a new contact
export async function POST(request) {
  const { user, error } = await authorize(request, 'contacts.create');
  if (error) return error;

  try {
    const body = await request.json();
    const { isValid, errors } = validateContactInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const contact = await Contact.create({
      name: body.name.trim(),
      email: body.email?.trim().toLowerCase() || '',
      phone: body.phone?.trim() || '',
      title: body.title?.trim() || '',
      companyId: body.companyId || null,
      tags: Array.isArray(body.tags) ? body.tags.map((t) => t.trim()).filter(Boolean) : [],
      ownerId: body.ownerId || user._id,
      source: body.source?.trim() || 'direct',
      customFields: body.customFields || {},
    });

    await contact.populate([
      { path: 'companyId', select: 'name industry website phone' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    // Trigger workflows for contact creation
    await evaluateWorkflows({
      entityType: 'contact',
      triggerType: 'record_created',
      record: contact,
      context: { __fromWorkflow: false, userId: user._id },
    });

    return Response.json({ success: true, contact }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/contacts error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
