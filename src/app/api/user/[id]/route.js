export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import User from '@/models/User';
import Role from '@/models/Role';
import bcrypt from 'bcryptjs';
import { authorize } from '@/lib/auth/rbac';
import { validateUpdateUserInput } from '@/lib/validation';
import { logAudit } from '@/lib/audit';

// GET /api/user/[id] — Get single user details (Requires 'users.view')
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'users.view');
  if (error) return error;

  const { id } = await params;

  try {
    await connectDB();
    const user = await User.findById(id)
      .populate('roles', 'name description isSystem permissions')
      .select('-password -resetPasswordToken -resetPasswordExpires')
      .lean();

    if (!user) {
      return Response.json(
        { success: false, message: 'User not found' },
        { status: 404 }
      );
    }

    return Response.json({
      success: true,
      data: {
        ...user,
        _id: user._id.toString(),
        roles: (user.roles || []).map((r) => ({
          ...r,
          _id: r._id.toString(),
        })),
      },
    });
  } catch (err) {
    console.error('[GET /api/user/[id] error]:', err);
    return Response.json(
      { success: false, message: 'Internal server error fetching user' },
      { status: 500 }
    );
  }
}

// PUT /api/user/[id] — Update user details, role assignment, status (Requires 'users.edit')
export async function PUT(request, { params }) {
  const { user: requester, error } = await authorize(request, 'users.edit');
  if (error) return error;

  const { id } = await params;

  try {
    const body = await request.json();

    const { isValid, errors } = validateUpdateUserInput(body);
    if (!isValid) {
      return Response.json(
        { success: false, message: 'Validation failed', errors },
        { status: 400 }
      );
    }

    await connectDB();
    const user = await User.findById(id);

    if (!user) {
      return Response.json(
        { success: false, message: 'User not found' },
        { status: 404 }
      );
    }

    // Safety check: Prevent disabling one's own account
    if (requester._id.toString() === id && body.status === 'disabled') {
      return Response.json(
        { success: false, message: 'You cannot disable your own account' },
        { status: 400 }
      );
    }

    const previousUser = user.toObject();

    // Update name
    if (body.name !== undefined) {
      user.name = body.name.trim();
    }

    // Update email if changed
    if (body.email !== undefined) {
      const normalized = body.email.toLowerCase().trim();
      if (normalized !== user.email) {
        const duplicate = await User.findOne({ _id: { $ne: id }, email: normalized });
        if (duplicate) {
          return Response.json(
            { success: false, message: 'Another user with this email already exists' },
            { status: 409 }
          );
        }
        user.email = normalized;
      }
    }

    // Update status
    if (body.status !== undefined) {
      user.status = body.status;
    }

    // Update roles
    if (body.roles !== undefined) {
      const validRoles = await Role.find({ _id: { $in: body.roles } });
      if (validRoles.length !== body.roles.length) {
        return Response.json(
          { success: false, message: 'One or more assigned roles do not exist' },
          { status: 400 }
        );
      }
      user.roles = body.roles;
    }

    // Update password if provided
    if (body.password) {
      user.password = await bcrypt.hash(body.password, 12);
    }

    await user.save();
    await user.populate('roles', 'name description isSystem');

    // Audit logging for user update
    await logAudit({
      userId: requester._id,
      action: 'update',
      entityType: 'user',
      entityId: user._id,
      previousRecord: previousUser,
      newRecord: user.toObject(),
      request,
    });

    const formatted = {
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      roles: (user.roles || []).map((r) => ({
        _id: r._id.toString(),
        name: r.name,
        description: r.description,
      })),
      status: user.status,
      updatedAt: user.updatedAt,
    };

    return Response.json({
      success: true,
      message: 'User updated successfully',
      data: formatted,
    });
  } catch (err) {
    console.error('[PUT /api/user/[id] error]:', err);
    return Response.json(
      { success: false, message: err.message || 'Error updating user' },
      { status: 500 }
    );
  }
}

// DELETE /api/user/[id] — Delete user (Requires 'users.delete')
export async function DELETE(request, { params }) {
  const { user: requester, error } = await authorize(request, 'users.delete');
  if (error) return error;

  const { id } = await params;

  try {
    // Safety check: Cannot delete own account
    if (requester._id.toString() === id) {
      return Response.json(
        { success: false, message: 'You cannot delete your own account' },
        { status: 400 }
      );
    }

    await connectDB();
    const user = await User.findById(id);

    if (!user) {
      return Response.json(
        { success: false, message: 'User not found' },
        { status: 404 }
      );
    }

    const previousUser = user.toObject();
    await user.deleteOne();

    // Audit logging for user deletion
    await logAudit({
      userId: requester._id,
      action: 'delete',
      entityType: 'user',
      entityId: user._id,
      changes: [
        { field: 'name', previousValue: previousUser.name, newValue: null },
        { field: 'email', previousValue: previousUser.email, newValue: null },
        { field: 'status', previousValue: previousUser.status, newValue: null },
      ],
      request,
    });

    return Response.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (err) {
    console.error('[DELETE /api/user/[id] error]:', err);
    return Response.json(
      { success: false, message: err.message || 'Error deleting user' },
      { status: 500 }
    );
  }
}
