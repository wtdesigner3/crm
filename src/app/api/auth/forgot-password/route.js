export const dynamic = 'force-dynamic';

import crypto from 'crypto';
import { connectDB, getAppBaseUrl } from '@/app/lib/config';
import User from '@/models/User';
import { validateEmail } from '@/lib/validation';
import { sendEmail } from '@/lib/email/resend';

export async function POST(request) {
  try {
    const body = await request.json();
    const emailErr = validateEmail(body.email);
    if (emailErr) {
      return Response.json({ success: false, message: emailErr }, { status: 400 });
    }

    await connectDB();
    const user = await User.findOne({ email: body.email.toLowerCase().trim() });

    if (user && user.status !== 'disabled') {
      const resetToken = crypto.randomBytes(24).toString('hex');
      user.resetPasswordToken = resetToken;
      user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
      await user.save();

      const baseUrl = getAppBaseUrl();
      const resetUrl = `${baseUrl}/reset-password?token=${resetToken}`;

      // Dev-only debug logging
      if (process.env.NODE_ENV !== 'production') {
        console.log('====================================================');
        console.log('[CRM Auth] PASSWORD RESET REQUESTED');
        console.log(`[CRM Auth] Target User: ${user.email}`);
        console.log(`[CRM Auth] Reset Token: ${resetToken}`);
        console.log(`[CRM Auth] Reset Link:  ${resetUrl}`);
        console.log('====================================================');
      }

      // Outbound email dispatch via Resend
      await sendEmail({
        to: user.email,
        subject: 'Reset Your Password — CRM Platform',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
            <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Password Reset Request</h2>
            <p style="color: #334155; font-size: 14px; line-height: 1.6;">
              Hello ${user.name || 'there'},
            </p>
            <p style="color: #334155; font-size: 14px; line-height: 1.6;">
              We received a request to reset the password for your CRM account. Click the button below to choose a new password:
            </p>
            <div style="margin: 24px 0;">
              <a href="${resetUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600; display: inline-block;">
                Reset Password
              </a>
            </div>
            <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
              This link is valid for 1 hour. If you did not request a password reset, you can safely ignore this email — your account remains secure.
            </p>
          </div>
        `,
        text: `Hello ${user.name || 'there'},\n\nWe received a request to reset your CRM password. Visit the link below to choose a new password:\n\n${resetUrl}\n\nThis link is valid for 1 hour. If you did not request this, please ignore this email.`,
        relatedToType: 'user',
        relatedToId: user._id,
      });
    }

    // Generic response to avoid email enumeration
    return Response.json({
      success: true,
      message: 'If an account exists with that email, a password reset link has been generated.',
    });
  } catch (error) {
    console.error('[API /auth/forgot-password error]:', error);
    return Response.json(
      { success: false, message: 'Internal server error processing password reset request' },
      { status: 500 }
    );
  }
}
