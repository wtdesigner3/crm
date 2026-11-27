export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import SavedReport from '@/models/SavedReport';
import { validateReportDefinition } from '@/lib/reportBuilder/validator';
import { executeReport } from '@/lib/reportBuilder/compiler';
import { checkReportRateLimit } from '@/lib/reportBuilder/rateLimiter';
import { generateCsv } from '@/lib/csv';

export async function GET(request, { params }) {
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

    // Re-validate definition against CALLER permissions
    const validation = validateReportDefinition(report.definition, permissions);
    if (!validation.valid) {
      return Response.json(
        { success: false, message: validation.error },
        { status: validation.status || 403 }
      );
    }

    const result = await executeReport(validation.sanitizedDefinition);

    // Format CSV headers and rows
    const metricLabel = validation.sanitizedDefinition.metric.field
      ? `${validation.sanitizedDefinition.metric.aggregation.toUpperCase()} (${validation.sanitizedDefinition.metric.field})`
      : 'COUNT';

    const groupLabel = validation.sanitizedDefinition.groupBy
      ? `Group (${validation.sanitizedDefinition.groupBy.field})`
      : 'Metric';

    const headers = [groupLabel, metricLabel];
    const rows = (result.data || []).map((row) => [row.label, row.value]);

    const csvContent = generateCsv(headers, rows);
    const sanitizedFilename = report.name.replace(/[^a-zA-Z0-9_-]/g, '_');

    return new Response(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${sanitizedFilename}_export.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    console.error('[GET /api/report-builder/saved/[id]/export error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 400 });
  }
}
