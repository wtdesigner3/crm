export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import SavedReport from '@/models/SavedReport';
import { validateReportDefinition } from '@/lib/reportBuilder/validator';
import { logAudit } from '@/lib/audit';

export async function GET(request, { params }) {
  const { user, permissions, error } = await authorize(request, 'reports.view');
  if (error) return error;

  try {
    const { id } = await params;
    const report = await SavedReport.findById(id).populate('createdBy', 'name email').lean();

    if (!report) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    const hasWildcard = permissions.includes('*');
    const isCreator = report.createdBy?._id?.toString() === user._id.toString();

    // Private report returns 404 to other users
    if (report.visibility === 'private' && !isCreator && !hasWildcard) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    return Response.json({ success: true, data: report });
  } catch (err) {
    console.error('[GET /api/report-builder/saved/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  const { user, permissions, error } = await authorize(request, 'reports.build');
  if (error) return error;

  try {
    const { id } = await params;
    const report = await SavedReport.findById(id);

    if (!report) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    const hasWildcard = permissions.includes('*');
    const isCreator = report.createdBy.toString() === user._id.toString();

    // Privacy rule: private reports must return 404 to non-creators
    if (report.visibility === 'private' && !isCreator && !hasWildcard) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    if (!isCreator && !hasWildcard) {
      return Response.json(
        { success: false, message: 'Forbidden: You can only edit reports you created' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { name, description, definition, visibility } = body;

    const previousRecord = report.toObject();

    if (name !== undefined) {
      if (!name || typeof name !== 'string' || !name.trim()) {
        return Response.json({ success: false, message: 'Report name is required' }, { status: 400 });
      }
      if (name.trim().length > 100) {
        return Response.json({ success: false, message: 'Report name cannot exceed 100 characters' }, { status: 400 });
      }
      report.name = name.trim();
    }

    if (description !== undefined) {
      if (description && description.length > 300) {
        return Response.json({ success: false, message: 'Description cannot exceed 300 characters' }, { status: 400 });
      }
      report.description = (description || '').trim();
    }

    if (visibility !== undefined) {
      if (!['private', 'shared'].includes(visibility)) {
        return Response.json({ success: false, message: 'Visibility must be private or shared' }, { status: 400 });
      }
      report.visibility = visibility;
    }

    if (definition !== undefined) {
      if (!definition || typeof definition !== 'object') {
        return Response.json({ success: false, message: 'Definition must be an object' }, { status: 400 });
      }
      const serialized = JSON.stringify(definition);
      if (serialized.length > 5120) {
        return Response.json({ success: false, message: 'Report definition exceeds 5 KB limit' }, { status: 400 });
      }

      const validation = validateReportDefinition(definition, permissions);
      if (!validation.valid) {
        return Response.json(
          { success: false, message: validation.error },
          { status: validation.status || 400 }
        );
      }
      report.definition = validation.sanitizedDefinition;
      report.entity = validation.sanitizedDefinition.entity;
    }

    await report.save();

    await logAudit({
      userId: user._id,
      action: 'update',
      entityType: 'savedReport',
      entityId: report._id,
      previousRecord,
      newRecord: report.toObject(),
      request,
    });

    return Response.json({ success: true, data: report });
  } catch (err) {
    console.error('[PUT /api/report-builder/saved/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const { user, permissions, error } = await authorize(request, 'reports.build');
  if (error) return error;

  try {
    const { id } = await params;
    const report = await SavedReport.findById(id);

    if (!report) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    const hasWildcard = permissions.includes('*');
    const isCreator = report.createdBy.toString() === user._id.toString();

    // Privacy rule: private reports must return 404 to non-creators
    if (report.visibility === 'private' && !isCreator && !hasWildcard) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    if (!isCreator && !hasWildcard) {
      return Response.json(
        { success: false, message: 'Forbidden: You can only delete reports you created' },
        { status: 403 }
      );
    }

    await SavedReport.deleteOne({ _id: report._id });

    await logAudit({
      userId: user._id,
      action: 'delete',
      entityType: 'savedReport',
      entityId: report._id,
      changes: [{ field: 'name', previousValue: report.name, newValue: null }],
      request,
    });

    return Response.json({ success: true, message: 'Report deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/report-builder/saved/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
