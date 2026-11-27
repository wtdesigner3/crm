'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import Sidebar from '../../components/dashboard/Sidebar';
import Topbar from '../../components/dashboard/Topbar';
import '../../components/dashboard/dashboard.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import { ThemeProvider } from '../../components/dashboard/ThemeProvider';

const AsteriskLogo = () => (
  <svg width="24" height="24" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-white">
    <path
      d="M24 0V48M0 24H48M7.02944 7.02944L40.9706 40.9706M7.02944 40.9706L40.9706 7.02944"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

function DashboardGuard({ children }) {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) {
      window.location.href = '/login';
    }
  }, [user, loading]);

  if (loading) {
    return (
      <div className="fixed inset-0 bg-[#0f172a] flex flex-col items-center justify-center z-50">
        <div className="relative flex items-center justify-center">
          <div className="w-20 h-20 rounded-full border-4 border-slate-700/50 border-t-blue-500 animate-spin" />
          <div
            className="absolute w-14 h-14 rounded-full border-4 border-slate-700/30 border-b-blue-400/60 animate-spin"
            style={{ animationDuration: '1.5s', animationDirection: 'reverse' }}
          />
          <div className="absolute w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center shadow-xl text-white">
            <AsteriskLogo />
          </div>
        </div>
        <div className="mt-6 text-center">
          <h2 className="text-white font-bold text-lg tracking-wide">CRM Platform</h2>
          <p className="text-slate-400 text-xs mt-1 tracking-widest uppercase">Loading Workspace</p>
        </div>
        <div className="flex gap-1.5 mt-5">
          {[0, 0.2, 0.4].map((delay, i) => (
            <div
              key={i}
              className="w-2 h-2 rounded-full bg-blue-500 animate-bounce"
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (!user) return null;

  return children;
}

function DashboardShell({ children }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background text-foreground font-inter antialiased transition-colors duration-200">
      <Sidebar mobileMenuOpen={mobileMenuOpen} setMobileMenuOpen={setMobileMenuOpen} />
      <div className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden">
        <Topbar mobileMenuOpen={mobileMenuOpen} setMobileMenuOpen={setMobileMenuOpen} />
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <AuthProvider>
        <DashboardGuard>
          <DashboardShell>{children}</DashboardShell>
        </DashboardGuard>
      </AuthProvider>
    </ThemeProvider>
  );
}
