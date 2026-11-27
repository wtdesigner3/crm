export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WorkflowRun from '@/models/WorkflowRun';

// GET /api/workflows/[id]/runs — Get recent runs for a specific workflow (admin-only)
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const runs = await WorkflowRun.find({ workflowId: id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return Response.json({ success: true, runs });
  } catch (err) {
    console.error('[GET /api/workflows/[id]/runs error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
