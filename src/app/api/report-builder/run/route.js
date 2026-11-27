export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { validateReportDefinition } from '@/lib/reportBuilder/validator';
import { executeReport } from '@/lib/reportBuilder/compiler';
import { checkReportRateLimit } from '@/lib/reportBuilder/rateLimiter';

export async function POST(request) {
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
    const body = await request.json();
    const definition = body.definition || body;

    const validation = validateReportDefinition(definition, permissions);
    if (!validation.valid) {
      return Response.json(
        { success: false, message: validation.error },
        { status: validation.status || 400 }
      );
    }

    const result = await executeReport(validation.sanitizedDefinition);
    return Response.json({ success: true, data: result });
  } catch (err) {
    console.error('[POST /api/report-builder/run error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 400 });
  }
}
