export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { getFilteredRegistry } from '@/lib/reportBuilder/registry';

export async function GET(request) {
  const { permissions, error } = await authorize(request);
  if (error) return error;

  try {
    const registry = getFilteredRegistry(permissions);
    return Response.json({ success: true, data: registry });
  } catch (err) {
    console.error('[GET /api/report-builder/registry error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
