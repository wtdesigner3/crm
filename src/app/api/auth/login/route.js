export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import User from '@/models/User';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { validateLoginInput } from '@/lib/validation';
import { seedRolesAndPermissions } from '@/lib/seed';
import { aggregatePermissions } from '@/lib/auth/rbac';

const JWT_SECRET = process.env.JWT_SECRET;

export async function POST(request) {
  try {
    const body = await request.json();

    // 1. Input validation
    const { isValid, errors } = validateLoginInput(body);
    if (!isValid) {
      return Response.json(
        { success: false, message: 'Invalid input', errors },
        { status: 400 }
      );
    }

    await connectDB();
    await seedRolesAndPermissions();

    const { email, password } = body;
    const user = await User.findOne({ email: email.toLowerCase() }).populate('roles');

    if (!user) {
      return Response.json(
        { success: false, message: 'Invalid email or password' },
        { status: 401 }
      );
    }

    if (user.status === 'disabled') {
      return Response.json(
        { success: false, message: 'Your account has been disabled. Please contact an administrator.' },
        { status: 403 }
      );
    }

    // 2. Password verification
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return Response.json(
        { success: false, message: 'Invalid email or password' },
        { status: 401 }
      );
    }

    const permissions = aggregatePermissions(user.roles);

    // 3. Issue stateless JWT
    const token = jwt.sign(
      {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    // 4. Clean user response payload (never return password hash)
    const userPayload = {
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
    };

    const response = Response.json({
      success: true,
      message: 'Login successful',
      token,
      user: userPayload,
    });

    // 5. Set HttpOnly session cookie
    const isProduction = process.env.NODE_ENV === 'production';
    const cookieFlags = `HttpOnly; Path=/; Max-Age=604800; SameSite=Lax${isProduction ? '; Secure' : ''}`;
    
    // Set both crm_token and admin_token cookies for seamless compatibility
    response.headers.append('Set-Cookie', `crm_token=${token}; ${cookieFlags}`);
    response.headers.append('Set-Cookie', `admin_token=${token}; ${cookieFlags}`);

    return response;
  } catch (error) {
    console.error('[API /auth/login error]:', error);
    return Response.json(
      { success: false, message: 'Internal server error during login' },
      { status: 500 }
    );
  }
}
