export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import SavedReport from '@/models/SavedReport';
import { validateReportDefinition } from '@/lib/reportBuilder/validator';
import { executeReport } from '@/lib/reportBuilder/compiler';
import { checkReportRateLimit } from '@/lib/reportBuilder/rateLimiter';

export async function POST(request, { params }) {
  const { user, permissions, error } = await authorize(request, 'reports.view');
  if (error) return error;

  const rateCheck = checkReportRateLimit(user._id.toString());
  if (!rateCheck.allowed) {
    return Response.json(
      { success: false, message: 'Rate limit exceeded: maximum 30 report runs per minute.' },
      { status: 429 }
    );
  }

  try {
    const { id } = await params;
    const report = await SavedReport.findById(id).lean();

    if (!report) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    const hasWildcard = permissions.includes('*');
    const isCreator = report.createdBy.toString() === user._id.toString();

    if (report.visibility === 'private' && !isCreator && !hasWildcard) {
      return Response.json({ success: false, message: 'Report not found' }, { status: 404 });
    }

    // Re-validate definition against CALLER permissions on every run
    const validation = validateReportDefinition(report.definition, permissions);
    if (!validation.valid) {
      return Response.json(
        { success: false, message: validation.error },
        { status: validation.status || 403 }
      );
    }

    const result = await executeReport(validation.sanitizedDefinition);
    return Response.json({
      success: true,
      report: {
        id: report._id,
        name: report.name,
        entity: report.entity,
        description: report.description,
      },
      data: result,
    });
  } catch (err) {
    console.error('[POST /api/report-builder/saved/[id]/run error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 400 });
  }
}
