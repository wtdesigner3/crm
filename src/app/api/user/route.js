export const dynamic = 'force-dynamic';

import { connectDB, getAppBaseUrl } from '@/app/lib/config';
import User from '@/models/User';
import Role from '@/models/Role';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { authorize } from '@/lib/auth/rbac';
import { validateCreateUserInput } from '@/lib/validation';
import { logAudit } from '@/lib/audit';
import { sendEmail } from '@/lib/email/resend';

// GET /api/user — List all users (Requires 'users.view')
export async function GET(request) {
  const { error } = await authorize(request, 'users.view');
  if (error) return error;

  try {
    await connectDB();
    const users = await User.find()
      .populate('roles', 'name description isSystem')
      .select('-password -resetPasswordToken -resetPasswordExpires')
      .sort({ createdAt: -1 })
      .lean();

    const formatted = users.map((u) => ({
      ...u,
      _id: u._id.toString(),
      roles: (u.roles || []).map((r) => ({
        ...r,
        _id: r._id.toString(),
      })),
    }));

    return Response.json({
      success: true,
      data: formatted,
    });
  } catch (err) {
    console.error('[GET /api/user error]:', err);
    return Response.json(
      { success: false, message: 'Internal server error fetching users' },
      { status: 500 }
    );
  }
}

// POST /api/user — Invite / Create a user (Requires 'users.create')
export async function POST(request) {
  const { user: requester, error } = await authorize(request, 'users.create');
  if (error) return error;

  try {
    const body = await request.json();

    // 1. Validate input
    const { isValid, errors } = validateCreateUserInput(body);
    if (!isValid) {
      return Response.json(
        { success: false, message: 'Validation failed', errors },
        { status: 400 }
      );
    }

    const { name, email, password, roles = [], status = 'active' } = body;
    const normalizedEmail = email.toLowerCase().trim();

    await connectDB();

    // 2. Check for duplicate email
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return Response.json(
        { success: false, message: 'A user with this email already exists' },
        { status: 409 }
      );
    }

    // 3. Validate role IDs exist
    let assignedRoleIds = roles;
    if (roles.length === 0) {
      // Default to Member role if none provided
      const defaultRole = await Role.findOne({ name: 'Member' });
      if (defaultRole) assignedRoleIds = [defaultRole._id];
    } else {
      const validRoles = await Role.find({ _id: { $in: roles } });
      if (validRoles.length !== roles.length) {
        return Response.json(
          { success: false, message: 'One or more assigned roles do not exist' },
          { status: 400 }
        );
      }
    }

    // 4. Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      roles: assignedRoleIds,
      status,
    });

    await newUser.populate('roles', 'name description isSystem');

    // Audit logging for user creation
    await logAudit({
      userId: requester._id,
      action: 'create',
      entityType: 'user',
      entityId: newUser._id,
      changes: [
        { field: 'name', previousValue: null, newValue: newUser.name },
        { field: 'email', previousValue: null, newValue: newUser.email },
        { field: 'roles', previousValue: null, newValue: assignedRoleIds },
        { field: 'status', previousValue: null, newValue: newUser.status },
      ],
      request,
    });

    // Generate secure 24-hour setup token for initial password creation
    const setupToken = crypto.randomBytes(24).toString('hex');
    newUser.resetPasswordToken = setupToken;
    newUser.resetPasswordExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    await newUser.save();

    const baseUrl = getAppBaseUrl();
    const setupUrl = `${baseUrl}/reset-password?token=${setupToken}`;

    // Send Welcome Email (omits plaintext password per security guidelines)
    await sendEmail({
      to: newUser.email,
      subject: 'Welcome to CRM Platform — Set Your Password',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Welcome to CRM Platform</h2>
          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
            Hello ${newUser.name},
          </p>
          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
            An account has been created for you on the CRM platform with the username: <strong>${newUser.email}</strong>.
          </p>
          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
            Please click the button below to set your secure password and activate your access:
          </p>
          <div style="margin: 24px 0;">
            <a href="${setupUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600; display: inline-block;">
              Set Your Password
            </a>
          </div>
          <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
            This setup link is valid for 24 hours. If you have any questions, please contact your CRM administrator.
          </p>
        </div>
      `,
      text: `Hello ${newUser.name},\n\nAn account has been created for you on the CRM platform with username: ${newUser.email}.\n\nPlease visit the link below to set your password and access your account:\n\n${setupUrl}\n\nThis setup link is valid for 24 hours.`,
      relatedToType: 'user',
      relatedToId: newUser._id,
      sentBy: requester._id,
    });

    const formatted = {
      _id: newUser._id.toString(),
      name: newUser.name,
      email: newUser.email,
      roles: (newUser.roles || []).map((r) => ({
        _id: r._id.toString(),
        name: r.name,
        description: r.description,
      })),
      status: newUser.status,
      createdAt: newUser.createdAt,
    };

    return Response.json(
      {
        success: true,
        message: 'User created successfully',
        data: formatted,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/user error]:', err);
    return Response.json(
      { success: false, message: err.message || 'Internal server error creating user' },
      { status: 500 }
    );
  }
}