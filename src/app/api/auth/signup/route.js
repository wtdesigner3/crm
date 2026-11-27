export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import User from '@/models/User';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { validateSignupInput } from '@/lib/validation';
import { seedRolesAndPermissions } from '@/lib/seed';
import { aggregatePermissions } from '@/lib/auth/rbac';

const JWT_SECRET = process.env.JWT_SECRET;

export async function POST(request) {
  try {
    const body = await request.json();

    // 1. Validate input
    const { isValid, errors } = validateSignupInput(body);
    if (!isValid) {
      return Response.json(
        { success: false, message: 'Invalid input', errors },
        { status: 400 }
      );
    }

    await connectDB();
    const { adminRole, memberRole } = await seedRolesAndPermissions();

    const { name, email, password } = body;
    const normalizedEmail = email.toLowerCase().trim();

    // 2. Check for duplicate email
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return Response.json(
        { success: false, message: 'An account with this email already exists' },
        { status: 409 }
      );
    }

    // 3. Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // 4. Role assignment: if this is the first user, assign Admin; otherwise Member
    const userCount = await User.countDocuments();
    const assignedRole = userCount === 0 ? adminRole : memberRole;

    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      roles: [assignedRole._id],
      status: 'active',
    });

    // Populate roles for response
    await newUser.populate('roles');
    const permissions = aggregatePermissions(newUser.roles);

    // 5. Generate session token
    const token = jwt.sign(
      {
        id: newUser._id.toString(),
        email: newUser.email,
        name: newUser.name,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const userPayload = {
      id: newUser._id.toString(),
      name: newUser.name,
      email: newUser.email,
      roles: (newUser.roles || []).map((r) => ({
        id: r._id.toString(),
        name: r.name,
        description: r.description,
      })),
      permissions,
      status: newUser.status,
      avatar: newUser.avatar,
    };

    const response = Response.json(
      {
        success: true,
        message: 'Account created successfully',
        token,
        user: userPayload,
      },
      { status: 201 }
    );

    const isProduction = process.env.NODE_ENV === 'production';
    const cookieFlags = `HttpOnly; Path=/; Max-Age=604800; SameSite=Lax${isProduction ? '; Secure' : ''}`;
    response.headers.append('Set-Cookie', `crm_token=${token}; ${cookieFlags}`);
    response.headers.append('Set-Cookie', `admin_token=${token}; ${cookieFlags}`);

    return response;
  } catch (error) {
    console.error('[API /auth/signup error]:', error);
    return Response.json(
      { success: false, message: 'Internal server error during registration' },
      { status: 500 }
    );
  }
}
