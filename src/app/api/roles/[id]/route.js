export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import Role from '@/models/Role';
import User from '@/models/User';
import { authorize } from '@/lib/auth/rbac';
import { validateRoleInput } from '@/lib/validation';
import { validatePermissionKeys } from '@/lib/permissions';
import { logAudit } from '@/lib/audit';

// GET /api/roles/[id] — Get single role details (Requires 'roles.view')
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'roles.view');
  if (error) return error;

  const { id } = await params;

  try {
    await connectDB();
    const role = await Role.findById(id).lean();

    if (!role) {
      return Response.json(
        { success: false, message: 'Role not found' },
        { status: 404 }
      );
    }

    const userCount = await User.countDocuments({ roles: role._id });

    return Response.json({
      success: true,
      data: {
        ...role,
        _id: role._id.toString(),
        userCount,
      },
    });
  } catch (err) {
    console.error('[GET /api/roles/[id] error]:', err);
    return Response.json(
      { success: false, message: 'Internal server error fetching role' },
      { status: 500 }
    );
  }
}

// PUT /api/roles/[id] — Update role (Requires 'roles.manage')
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'roles.manage');
  if (error) return error;

  const { id } = await params;

  try {
    const body = await request.json();

    const { isValid, errors } = validateRoleInput(body);
    if (!isValid) {
      return Response.json(
        { success: false, message: 'Validation failed', errors },
        { status: 400 }
      );
    }

    const { name, description = '', permissions = [] } = body;
    const normalizedName = name.trim();

    if (!validatePermissionKeys(permissions)) {
      return Response.json(
        { success: false, message: 'One or more permission keys are invalid' },
        { status: 400 }
      );
    }

    await connectDB();
    const role = await Role.findById(id);

    if (!role) {
      return Response.json(
        { success: false, message: 'Role not found' },
        { status: 404 }
      );
    }

    // Protect system role name from being modified
    if (role.isSystem && role.name !== normalizedName) {
      return Response.json(
        { success: false, message: `The system role '${role.name}' cannot be renamed` },
        { status: 400 }
      );
    }

    // Check name uniqueness if changed
    if (role.name.toLowerCase() !== normalizedName.toLowerCase()) {
      const duplicate = await Role.findOne({
        _id: { $ne: id },
        name: { $regex: new RegExp(`^${normalizedName}$`, 'i') },
      });
      if (duplicate) {
        return Response.json(
          { success: false, message: `Another role named '${normalizedName}' already exists` },
          { status: 409 }
        );
      }
      role.name = normalizedName;
    }

    const previousRole = role.toObject();

    role.description = description.trim();
    role.permissions = permissions;
    await role.save();

    // Audit logging for role update
    await logAudit({
      userId: user?._id || null,
      action: 'update',
      entityType: 'role',
      entityId: role._id,
      previousRecord: previousRole,
      newRecord: role.toObject(),
      request,
    });

    const userCount = await User.countDocuments({ roles: role._id });

    return Response.json({
      success: true,
      message: 'Role updated successfully',
      data: {
        ...role.toObject(),
        _id: role._id.toString(),
        userCount,
      },
    });
  } catch (err) {
    console.error('[PUT /api/roles/[id] error]:', err);
    return Response.json(
      { success: false, message: err.message || 'Error updating role' },
      { status: 500 }
    );
  }
}

// DELETE /api/roles/[id] — Delete role (Requires 'roles.manage')
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'roles.manage');
  if (error) return error;

  const { id } = await params;

  try {
    await connectDB();
    const role = await Role.findById(id);

    if (!role) {
      return Response.json(
        { success: false, message: 'Role not found' },
        { status: 404 }
      );
    }

    // 1. Prevent deleting system roles
    if (role.isSystem) {
      return Response.json(
        { success: false, message: `The system role '${role.name}' is protected and cannot be deleted` },
        { status: 400 }
      );
    }

    // 2. Prevent deleting roles that are currently assigned to users
    const usersWithRole = await User.countDocuments({ roles: role._id });
    if (usersWithRole > 0) {
      return Response.json(
        {
          success: false,
          message: `Cannot delete role '${role.name}'. It is currently assigned to ${usersWithRole} user(s). Reassign them first.`,
        },
        { status: 400 }
      );
    }

    const previousRole = role.toObject();
    await role.deleteOne();

    // Audit logging for role deletion
    await logAudit({
      userId: user?._id || null,
      action: 'delete',
      entityType: 'role',
      entityId: role._id,
      changes: [
        { field: 'name', previousValue: previousRole.name, newValue: null },
        { field: 'permissions', previousValue: previousRole.permissions, newValue: null },
      ],
      request,
    });

    return Response.json({
      success: true,
      message: `Role '${role.name}' deleted successfully`,
    });
  } catch (err) {
    console.error('[DELETE /api/roles/[id] error]:', err);
    return Response.json(
      { success: false, message: err.message || 'Error deleting role' },
      { status: 500 }
    );
  }
}
