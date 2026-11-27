export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Tag from '@/models/Tag';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';

// GET /api/tags/[id] — Single tag with usage info
export async function GET(request, { params }) {
  const { error } = await authorize(request);
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const tag = await Tag.findById(id).lean();
    if (!tag) {
      return Response.json({ success: false, message: 'Tag not found' }, { status: 404 });
    }

    const [leadCount, dealCount] = await Promise.all([
      Lead.countDocuments({ tags: id }),
      Deal.countDocuments({ tags: id }),
    ]);

    return Response.json({
      success: true,
      tag: {
        ...tag,
        leadCount,
        dealCount,
        usageCount: leadCount + dealCount,
      },
    });
  } catch (err) {
    console.error('[GET /api/tags/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/tags/[id] — Rename or recolor tag (admin-only)
export async function PUT(request, { params }) {
  const { error } = await authorize(request, 'tags.manage');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();
    const tag = await Tag.findById(id);
    if (!tag) {
      return Response.json({ success: false, message: 'Tag not found' }, { status: 404 });
    }

    if (body.name !== undefined) {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return Response.json({ success: false, message: 'Tag name cannot be empty' }, { status: 400 });
      }
      if (trimmed.length > 50) {
        return Response.json({ success: false, message: 'Tag name cannot exceed 50 characters' }, { status: 400 });
      }

      const normalizedLower = trimmed.toLowerCase();

      // Check case-insensitive duplicate against other tags
      const duplicate = await Tag.findOne({
        _id: { $ne: id },
        nameLower: normalizedLower,
      });

      if (duplicate) {
        return Response.json(
          { success: false, message: `Tag with name "${trimmed}" already exists` },
          { status: 409 }
        );
      }

      tag.name = trimmed;
      tag.nameLower = normalizedLower;
    }

    if (body.color !== undefined) {
      tag.color = body.color.trim() || '#3b82f6';
    }

    try {
      await tag.save();
      return Response.json({ success: true, tag });
    } catch (saveErr) {
      if (saveErr.code === 11000 || (saveErr.message && saveErr.message.includes('E11000'))) {
        return Response.json(
          { success: false, message: `Tag with name "${tag.name}" already exists` },
          { status: 409 }
        );
      }
      throw saveErr;
    }
  } catch (err) {
    console.error('[PUT /api/tags/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// DELETE /api/tags/[id] — Delete tag only if unused by all leads and deals
export async function DELETE(request, { params }) {
  const { error } = await authorize(request, 'tags.manage');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const tag = await Tag.findById(id);
    if (!tag) {
      return Response.json({ success: false, message: 'Tag not found' }, { status: 404 });
    }

    // Safe deletion rule: check if any Lead or Deal references this tag
    const [leadCount, dealCount] = await Promise.all([
      Lead.countDocuments({ tags: id }),
      Deal.countDocuments({ tags: id }),
    ]);

    const totalInUse = leadCount + dealCount;
    if (totalInUse > 0) {
      return Response.json(
        {
          success: false,
          inUse: true,
          leadCount,
          dealCount,
          totalInUse,
          message: `Cannot delete tag "${tag.name}" because it is currently assigned to ${totalInUse} record(s) (${leadCount} lead${leadCount === 1 ? '' : 's'}, ${dealCount} deal${dealCount === 1 ? '' : 's'}). Detach the tag from all records before deleting.`,
        },
        { status: 400 }
      );
    }

    await Tag.findByIdAndDelete(id);

    return Response.json({
      success: true,
      message: `Tag "${tag.name}" deleted successfully`,
    });
  } catch (err) {
    console.error('[DELETE /api/tags/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
