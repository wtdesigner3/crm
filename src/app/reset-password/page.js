'use client';

import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { FloatingInput } from '../../components/ui/floating-input';
import { Button } from '../../components/ui/button';
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from 'lucide-react';
import '../../components/dashboard/dashboard.css';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function handleReset(e) {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('Missing reset token in URL. Please use the complete link from your console/email.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to reset password');
      }

      setSuccess(true);
      setTimeout(() => {
        router.push('/login');
      }, 2500);
    } catch (err) {
      setError(err.message || 'Error updating password. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="text-left mb-8">
        <h1 className="text-[28px] font-extrabold tracking-tight text-slate-900 mb-2">
          Set new password
        </h1>
        <p className="text-[14px] text-slate-500 font-medium">
          Create a strong password for your CRM account.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl text-[14px] font-medium flex items-center gap-3 mb-6 animate-in fade-in duration-300">
          <AlertCircle className="w-5 h-5 shrink-0" />
          {error}
        </div>
      )}

      {success ? (
        <div className="space-y-6">
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-5 rounded-2xl text-[14px] leading-relaxed flex flex-col gap-2">
            <div className="flex items-center gap-2 font-bold text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Password Successfully Updated
            </div>
            <p>Your password has been changed. Redirecting to login...</p>
          </div>
          <Link href="/login">
            <Button className="w-full h-[48px] rounded-xl font-bold bg-[#1a1a1a] text-white">
              Go to Sign In
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleReset} className="space-y-4">
          <div className="relative group">
            <FloatingInput
              label="New Password (min 6 chars)"
              type={showPwd ? 'text' : 'password'}
              id="password"
              required
              className="pr-12"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowPwd(!showPwd)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 transition-colors z-20"
            >
              {showPwd ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          <div className="relative group">
            <FloatingInput
              label="Confirm New Password"
              type={showPwd ? 'text' : 'password'}
              id="confirmPassword"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <div className="pt-4">
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-[52px] bg-[#1a1a1a] hover:bg-black text-white rounded-xl font-bold text-[15px] transition-all shadow-[0_4px_14px_0_rgba(0,0,0,0.25)] hover:shadow-[0_6px_20px_rgba(0,0,0,0.23)] active:scale-[0.98]"
            >
              {loading ? 'Updating Password...' : 'Save New Password'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center w-full bg-[#f4f6f8] font-sans text-slate-900 p-4 sm:p-8">
      <div className="w-full max-w-[550px] bg-white rounded-3xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] border border-slate-200/60 p-8 sm:p-12">
        <Suspense fallback={<div className="text-center text-slate-500 py-12">Loading form...</div>}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}
