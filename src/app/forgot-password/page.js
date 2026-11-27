'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FloatingInput } from '../../components/ui/floating-input';
import { Button } from '../../components/ui/button';
import { AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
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

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to submit password reset request');
      }

      setMessage(data.message);
    } catch (err) {
      setError(err.message || 'An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center w-full bg-[#f4f6f8] font-sans text-slate-900 p-4 sm:p-8">
      <div className="w-full max-w-[1050px] min-h-[500px] flex flex-col lg:flex-row bg-white rounded-3xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] border border-slate-200/60 overflow-hidden">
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
                Password Recovery.
              </h1>
              <p className="text-[#aab3fa] text-[15px] leading-[1.6] font-medium">
                Enter your registered email address and we will generate a secure reset token for your account.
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
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 font-medium mb-6 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to sign in
            </Link>

            <div className="text-left mb-8">
              <h1 className="text-[28px] font-extrabold tracking-tight text-slate-900 mb-2">
                Forgot password?
              </h1>
              <p className="text-[14px] text-slate-500 font-medium">
                No worries, enter your account email and we'll help you reset it.
              </p>
            </div>

            {error && (
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-[14px] font-medium flex items-center gap-3 mb-6 animate-in fade-in duration-300">
                <AlertCircle className="w-5 h-5 shrink-0" />
                {error}
              </div>
            )}

            {message ? (
              <div className="space-y-6">
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-5 rounded-2xl text-[14px] leading-relaxed flex flex-col gap-2">
                  <div className="flex items-center gap-2 font-bold text-emerald-900">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    Reset Request Processed
                  </div>
                  <p>{message}</p>
                  <p className="text-xs text-emerald-700 font-medium mt-2 bg-emerald-100/70 p-2 rounded-lg">
                    <strong>Developer Note:</strong> Per Phase 1 specifications, the reset token and link have been logged directly to your development server terminal.
                  </p>
                </div>

                <Button
                  onClick={() => setMessage('')}
                  variant="outline"
                  className="w-full h-[48px] rounded-xl font-bold"
                >
                  Send another request
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="relative group">
                  <FloatingInput
                    label="Account Email Address"
                    type="email"
                    id="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[52px] bg-[#1a1a1a] hover:bg-black text-white rounded-xl font-bold text-[15px] transition-all shadow-[0_4px_14px_0_rgba(0,0,0,0.25)] hover:shadow-[0_6px_20px_rgba(0,0,0,0.23)] active:scale-[0.98]"
                  >
                    {loading ? 'Processing...' : 'Send Reset Link'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
