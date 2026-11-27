export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WorkflowRun from '@/models/WorkflowRun';
import Workflow from '@/models/Workflow';

// GET /api/workflows/runs — Global recent runs across all workflows (admin-only)
export async function GET(request) {
  const { error } = await authorize(request, 'workflows.manage');
  if (error) return error;

  try {
    await connectDB();

    const runs = await WorkflowRun.find()
      .populate('workflowId', 'name trigger entityType')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return Response.json({ success: true, runs });
  } catch (err) {
    console.error('[GET /api/workflows/runs error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
