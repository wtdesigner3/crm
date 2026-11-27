export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';

export async function GET(request) {
  const { user, permissions, error } = await authorize(request, null);
  if (error) return error;

  return Response.json({
    success: true,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      roles: (user.roles || []).map((r) => ({
        id: r._id.toString(),
        name: r.name,
        description: r.description,
      })),
      permissions,
      status: user.status,
      avatar: user.avatar,
    },
  });
}
