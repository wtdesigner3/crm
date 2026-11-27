export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import User from '@/models/User';
import bcrypt from 'bcryptjs';
import { validatePassword } from '@/lib/validation';

export async function POST(request) {
  try {
    const body = await request.json();
    const { token, password } = body;

    if (!token || typeof token !== 'string') {
      return Response.json(
        { success: false, message: 'Reset token is required' },
        { status: 400 }
      );
    }

    const pwdErr = validatePassword(password, 6);
    if (pwdErr) {
      return Response.json(
        { success: false, message: pwdErr },
        { status: 400 }
      );
    }

    await connectDB();
    const user = await User.findOne({
      resetPasswordToken: token.trim(),
      resetPasswordExpires: { $gt: new Date() },
    });

    if (!user) {
      return Response.json(
        { success: false, message: 'Invalid or expired password reset token' },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    user.password = hashedPassword;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    return Response.json({
      success: true,
      message: 'Password has been successfully updated. You may now log in.',
    });
  } catch (error) {
    console.error('[API /auth/reset-password error]:', error);
    return Response.json(
      { success: false, message: 'Internal server error resetting password' },
      { status: 500 }
    );
  }
}
