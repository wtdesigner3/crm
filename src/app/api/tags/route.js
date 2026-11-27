export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Tag from '@/models/Tag';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';

// GET /api/tags — List all managed tags (with optional usage counts if requested)
export async function GET(request) {
  const { error } = await authorize(request);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const includeCounts = searchParams.get('includeCounts') === 'true';

    const filter = {};
    if (search) {
      filter.name = { $regex: search, $options: 'i' };
    }

    const tags = await Tag.find(filter).sort({ nameLower: 1 }).lean();

    if (includeCounts) {
      // Calculate usage counts across Leads and Deals for admin view
      const tagIds = tags.map((t) => t._id);
      const [leadUsages, dealUsages] = await Promise.all([
        Lead.aggregate([
          { $unwind: '$tags' },
          { $match: { tags: { $in: tagIds } } },
          { $group: { _id: '$tags', count: { $sum: 1 } } },
        ]),
        Deal.aggregate([
          { $unwind: '$tags' },
          { $match: { tags: { $in: tagIds } } },
          { $group: { _id: '$tags', count: { $sum: 1 } } },
        ]),
      ]);

      const leadCountMap = new Map(leadUsages.map((u) => [u._id.toString(), u.count]));
      const dealCountMap = new Map(dealUsages.map((u) => [u._id.toString(), u.count]));

      const enrichedTags = tags.map((t) => {
        const idStr = t._id.toString();
        const leadCount = leadCountMap.get(idStr) || 0;
        const dealCount = dealCountMap.get(idStr) || 0;
        return {
          ...t,
          leadCount,
          dealCount,
          usageCount: leadCount + dealCount,
        };
      });

      return Response.json({ success: true, tags: enrichedTags });
    }

    return Response.json({ success: true, tags });
  } catch (err) {
    console.error('[GET /api/tags error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/tags — Create a new managed tag (admin or inline-create with record edit permissions)
export async function POST(request) {
  const { user, permissions, error } = await authorize(request);
  if (error) return error;

  // Verify authorization: either tags.manage OR permission to edit/create records
  const hasTagsManage = permissions.includes('tags.manage') || permissions.includes('*');
  const hasRecordPerm = ['leads.create', 'leads.edit', 'deals.create', 'deals.edit'].some((p) =>
    permissions.includes(p)
  );

  if (!hasTagsManage && !hasRecordPerm) {
    return Response.json({ success: false, message: 'Forbidden: Insufficient permissions to create tags' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const rawName = body.name;
    const color = body.color?.trim() || '#3b82f6';

    if (!rawName || typeof rawName !== 'string' || !rawName.trim()) {
      return Response.json({ success: false, message: 'Tag name is required' }, { status: 400 });
    }

    const trimmedName = rawName.trim();
    if (trimmedName.length > 50) {
      return Response.json({ success: false, message: 'Tag name cannot exceed 50 characters' }, { status: 400 });
    }

    const normalizedLower = trimmedName.toLowerCase();

    await connectDB();

    // Application-level duplicate check (case-insensitive and trimmed)
    const existing = await Tag.findOne({ nameLower: normalizedLower });
    if (existing) {
      return Response.json(
        { success: false, message: `Tag with name "${trimmedName}" already exists` },
        { status: 409 }
      );
    }

    try {
      const tag = await Tag.create({
        name: trimmedName,
        nameLower: normalizedLower,
        color,
      });

      return Response.json({ success: true, tag }, { status: 201 });
    } catch (createErr) {
      // MongoDB duplicate-key error (error code 11000)
      if (createErr.code === 11000 || (createErr.message && createErr.message.includes('E11000'))) {
        return Response.json(
          { success: false, message: `Tag with name "${trimmedName}" already exists` },
          { status: 409 }
        );
      }
      throw createErr;
    }
  } catch (err) {
    console.error('[POST /api/tags error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
