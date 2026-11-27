'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FloatingInput } from '../../components/ui/floating-input';
import { Button } from '../../components/ui/button';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import '../../components/dashboard/dashboard.css';

const AsteriskLogo = () => (
  <svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-white">
    <path
      d="M24 0V48M0 24H48M7.02944 7.02944L40.9706 40.9706M7.02944 40.9706L40.9706 7.02944"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSignup(e) {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (form.password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          password: form.password,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Registration failed');
      }

      if (data.token) {
        localStorage.setItem('crm_token', data.token);
        localStorage.setItem('crm_logged_in', 'true');
        localStorage.setItem('admin_token', data.token);
        localStorage.setItem('admin_logged_in', 'true');
      }

      router.push('/dashboard');
    } catch (err) {
      setError(err.message || 'Failed to create account. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center w-full bg-[#f4f6f8] font-sans text-slate-900 p-4 sm:p-8">
      <div className="w-full max-w-[1050px] min-h-[580px] flex flex-col lg:flex-row bg-white rounded-3xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] border border-slate-200/60 overflow-hidden">
        {/* LEFT PANEL */}
        <div className="hidden lg:flex flex-col relative w-[45%] xl:w-1/2 bg-[#2d3dda] text-white overflow-hidden selection:bg-white/20">
          <div
            className="absolute inset-0 opacity-[0.25] mix-blend-overlay"
            style={{
              backgroundImage:
                'url("data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.85%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E")',
            }}
          />

          <div className="relative z-10 flex flex-col h-full p-8 lg:p-12">
            <div className="mt-2 flex items-center gap-3">
              <AsteriskLogo />
              <span className="text-xl font-bold tracking-tight">CRM Platform</span>
            </div>

            <div className="mt-14 max-w-[400px]">
              <h1 className="text-[34px] lg:text-[40px] font-bold tracking-tight leading-[1.15] mb-4">
                Get Started with Your Team.
              </h1>
              <p className="text-[#aab3fa] text-[15px] leading-[1.6] font-medium">
                Set up your account to start managing users, defining fine-grained roles, and organizing your workspace.
              </p>
            </div>

            <div className="mt-auto pt-6">
              <p className="text-[#8894eb] text-[13px] font-medium tracking-wide">
                Phase 1: Foundation Architecture
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL */}
        <div className="w-full lg:w-[55%] xl:w-1/2 flex flex-col p-8 lg:p-12 justify-center relative bg-white">
          <div className="max-w-[400px] w-full mx-auto">
            <div className="text-left mb-8">
              <h1 className="text-[28px] font-extrabold tracking-tight text-slate-900 mb-2">
                Create an account
              </h1>
              <p className="text-[14px] text-slate-500 font-medium">
                Enter your details to register a new user profile.
              </p>
            </div>

            {error && (
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-[14px] font-medium flex items-center gap-3 mb-6 animate-in fade-in duration-300">
                <AlertCircle className="w-5 h-5 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSignup} className="space-y-4">
              <div className="relative group">
                <FloatingInput
                  label="Full Name"
                  type="text"
                  id="name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="relative group">
                <FloatingInput
                  label="Email Address"
                  type="email"
                  id="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div className="relative group">
                <FloatingInput
                  label="Password (min 6 characters)"
                  type={showPwd ? 'text' : 'password'}
                  id="password"
                  required
                  className="pr-12"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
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
                  label="Confirm Password"
                  type={showPwd ? 'text' : 'password'}
                  id="confirmPassword"
                  required
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                />
              </div>

              <div className="pt-4">
                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[52px] bg-[#1a1a1a] hover:bg-black text-white rounded-xl font-bold text-[15px] transition-all shadow-[0_4px_14px_0_rgba(0,0,0,0.25)] hover:shadow-[0_6px_20px_rgba(0,0,0,0.23)] active:scale-[0.98]"
                >
                  {loading ? 'Creating Account...' : 'Create Account'}
                </Button>
              </div>

              <div className="text-center pt-2 text-sm text-slate-600">
                Already have an account?{' '}
                <Link href="/login" className="text-blue-600 hover:text-blue-700 font-semibold hover:underline">
                  Sign in
                </Link>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
