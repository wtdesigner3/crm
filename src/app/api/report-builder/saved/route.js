export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import SavedReport from '@/models/SavedReport';
import { validateReportDefinition } from '@/lib/reportBuilder/validator';
import { logAudit } from '@/lib/audit';

export async function GET(request) {
  const { user, permissions, error } = await authorize(request, 'reports.view');
  if (error) return error;

  try {
    const hasWildcard = permissions.includes('*');
    const query = hasWildcard
      ? {}
      : {
          $or: [{ visibility: 'shared' }, { createdBy: user._id }],
        };

    const reports = await SavedReport.find(query)
      .populate('createdBy', 'name email')
      .sort({ updatedAt: -1 })
      .lean();

    return Response.json({ success: true, data: reports });
  } catch (err) {
    console.error('[GET /api/report-builder/saved error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  const { user, permissions, error } = await authorize(request, 'reports.build');
  if (error) return error;

  try {
    const body = await request.json();
    const { name, description, definition, visibility } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return Response.json({ success: false, message: 'Report name is required' }, { status: 400 });
    }
    if (name.trim().length > 100) {
      return Response.json({ success: false, message: 'Report name cannot exceed 100 characters' }, { status: 400 });
    }
    if (description && description.length > 300) {
      return Response.json({ success: false, message: 'Description cannot exceed 300 characters' }, { status: 400 });
    }

    if (visibility && !['private', 'shared'].includes(visibility)) {
      return Response.json({ success: false, message: 'Visibility must be private or shared' }, { status: 400 });
    }

    if (!definition || typeof definition !== 'object') {
      return Response.json({ success: false, message: 'Definition is required' }, { status: 400 });
    }

    // Size limit 5 KB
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

    const report = await SavedReport.create({
      name: name.trim(),
      description: (description || '').trim(),
      entity: validation.sanitizedDefinition.entity,
      definition: validation.sanitizedDefinition,
      visibility: visibility || 'private',
      createdBy: user._id,
    });

    await logAudit({
      userId: user._id,
      action: 'create',
      entityType: 'savedReport',
      entityId: report._id,
      changes: [
        { field: 'name', previousValue: null, newValue: report.name },
        { field: 'entity', previousValue: null, newValue: report.entity },
        { field: 'visibility', previousValue: null, newValue: report.visibility },
      ],
      request,
    });

    return Response.json({ success: true, data: report }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/report-builder/saved error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
