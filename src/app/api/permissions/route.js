export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { PERMISSION_MODULES } from '@/lib/permissions';

// GET /api/permissions — Returns the permissions registry (Requires 'roles.view')
export async function GET(request) {
  const { error } = await authorize(request, 'roles.view');
  if (error) return error;

  return Response.json({
    success: true,
    data: PERMISSION_MODULES,
  });
}
