export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import User from '@/models/User';
import Role from '@/models/Role';
import { authorize } from '@/lib/auth/rbac';

export async function GET(request) {
  const { error } = await authorize(request, null);
  if (error) return error;

  try {
    await connectDB();

    const [usersCount, activeUsersCount, rolesCount] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'active' }),
      Role.countDocuments(),
    ]);

    return Response.json({
      success: true,
      stats: {
        users: usersCount,
        activeUsers: activeUsersCount,
        roles: rolesCount,
      },
    });
  } catch (err) {
    console.error('[GET /api/dashboard/stats error]:', err);
    return Response.json(
      { success: false, message: 'Internal server error fetching dashboard stats' },
      { status: 500 }
    );
  }
}
