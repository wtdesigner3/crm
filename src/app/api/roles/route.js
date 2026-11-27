export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import Role from '@/models/Role';
import User from '@/models/User';
import { authorize } from '@/lib/auth/rbac';
import { validateRoleInput } from '@/lib/validation';
import { validatePermissionKeys } from '@/lib/permissions';
import { logAudit } from '@/lib/audit';

// GET /api/roles — List all roles with user counts (Requires 'roles.view')
export async function GET(request) {
  const { error } = await authorize(request, 'roles.view');
  if (error) return error;

  try {
    await connectDB();
    const roles = await Role.find().sort({ isSystem: -1, createdAt: 1 }).lean();

    // Attach user count for each role
    const rolesWithUserCount = await Promise.all(
      roles.map(async (r) => {
        const userCount = await User.countDocuments({ roles: r._id });
        return {
          ...r,
          _id: r._id.toString(),
          userCount,
        };
      })
    );

    return Response.json({
      success: true,
      data: rolesWithUserCount,
    });
  } catch (err) {
    console.error('[GET /api/roles error]:', err);
    return Response.json(
      { success: false, message: 'Internal server error fetching roles' },
      { status: 500 }
    );
  }
}

// POST /api/roles — Create a new role (Requires 'roles.manage')
export async function POST(request) {
  const { user, error } = await authorize(request, 'roles.manage');
  if (error) return error;

  try {
    const body = await request.json();

    // 1. Validate role input
    const { isValid, errors } = validateRoleInput(body);
    if (!isValid) {
      return Response.json(
        { success: false, message: 'Validation failed', errors },
        { status: 400 }
      );
    }

    const { name, description = '', permissions = [] } = body;
    const normalizedName = name.trim();

    // Validate permission keys
    if (!validatePermissionKeys(permissions)) {
      return Response.json(
        { success: false, message: 'One or more permission keys are invalid' },
        { status: 400 }
      );
    }

    await connectDB();

    // 2. Check for name uniqueness
    const existing = await Role.findOne({
      name: { $regex: new RegExp(`^${normalizedName}$`, 'i') },
    });
    if (existing) {
      return Response.json(
        { success: false, message: `A role named '${normalizedName}' already exists` },
        { status: 409 }
      );
    }

    // 3. Create role
    const newRole = await Role.create({
      name: normalizedName,
      description: description.trim(),
      permissions,
      isSystem: false,
    });

    // Audit logging for role creation
    await logAudit({
      userId: user?._id || null,
      action: 'create',
      entityType: 'role',
      entityId: newRole._id,
      changes: [
        { field: 'name', previousValue: null, newValue: newRole.name },
        { field: 'description', previousValue: null, newValue: newRole.description },
        { field: 'permissions', previousValue: null, newValue: newRole.permissions },
      ],
      request,
    });

    return Response.json(
      {
        success: true,
        message: 'Role created successfully',
        data: {
          ...newRole.toObject(),
          _id: newRole._id.toString(),
          userCount: 0,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/roles error]:', err);
    return Response.json(
      { success: false, message: err.message || 'Error creating role' },
      { status: 500 }
    );
  }
}
