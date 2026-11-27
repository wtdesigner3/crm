'use client';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from 'next-themes';
import { LogOut, User as UserIcon, Sun, Moon, Menu, Shield } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import GlobalSearch from './GlobalSearch';
import NotificationBell from './NotificationBell';

const AsteriskLogo = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-white">
    <path
      d="M24 0V48M0 24H48M7.02944 7.02944L40.9706 40.9706M7.02944 40.9706L40.9706 7.02944"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export default function Topbar({ mobileMenuOpen, setMobileMenuOpen }) {
  const { user, logout, hasPermission } = useAuth();
  const { setTheme, resolvedTheme } = useTheme();
  const [dropOpen, setDropOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    setMounted(true);
    function handler(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setDropOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const displayName = user?.name || user?.email || 'User';
  const initials = displayName.charAt(0).toUpperCase();
  const avatarSrc = user?.avatar || null;
  const primaryRole = user?.roles?.[0]?.name || (user?.permissions?.includes('*') ? 'Admin' : 'Member');

  const canViewUsers = hasPermission('users.view');
  const canViewRoles = hasPermission('roles.view');

  return (
    <header className="sticky top-0 z-40 h-16 bg-background border-b border-border flex items-center justify-between px-4 lg:px-8 transition-colors duration-200 shadow-xs shrink-0">
      {/* Mobile brand & menu button */}
      <div className="flex items-center gap-3 lg:hidden">
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 -ml-2 text-muted-foreground hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          aria-label="Toggle navigation menu"
        >
          <Menu className="w-6 h-6" />
        </button>
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center overflow-hidden text-white shadow-xs">
            <AsteriskLogo />
          </div>
          <span className="font-bold text-lg text-foreground tracking-tight">CRM Platform</span>
        </Link>
      </div>

      {/* Global Search Bar */}
      <div className="flex-1 max-w-md mx-4 hidden md:flex items-center justify-center">
        <GlobalSearch />
      </div>

      <div className="flex items-center gap-4" ref={menuRef}>
        {/* Theme Toggle */}
        {mounted && (
          <button
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="p-2 text-muted-foreground hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full transition-colors"
            title="Toggle theme"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        )}

        {/* Notifications Bell */}
        <NotificationBell />

        {/* User Menu */}
        <div className="relative">
          <button
            className="flex items-center gap-2.5 hover:opacity-80 transition-opacity focus:outline-none"
            onClick={() => setDropOpen(!dropOpen)}
          >
            <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-white text-sm font-bold shadow-xs border-2 border-background overflow-hidden">
              {avatarSrc ? (
                <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-sm font-semibold text-foreground leading-tight">{displayName}</p>
              <p className="text-xs text-muted-foreground leading-tight">{primaryRole}</p>
            </div>
          </button>

          <AnimatePresence>
            {dropOpen && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 mt-2 w-60 bg-background border border-border rounded-xl shadow-xl overflow-hidden flex flex-col z-50 origin-top-right"
              >
                {/* User info header */}
                <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-sm shrink-0 overflow-hidden">
                    {avatarSrc ? (
                      <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover" />
                    ) : (
                      initials
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{displayName}</p>
                    <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                  </div>
                </div>

                <div className="py-1">
                  {canViewUsers && (
                    <Link
                      href="/dashboard/users"
                      onClick={() => setDropOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                    >
                      <UserIcon className="w-4 h-4 text-muted-foreground" />
                      Manage Users
                    </Link>
                  )}
                  {canViewRoles && (
                    <Link
                      href="/dashboard/roles"
                      onClick={() => setDropOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                    >
                      <Shield className="w-4 h-4 text-muted-foreground" />
                      Roles & Permissions
                    </Link>
                  )}
                </div>

                <div className="py-1 border-t border-border">
                  <button
                    onClick={() => {
                      setDropOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-destructive/10 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign out
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
