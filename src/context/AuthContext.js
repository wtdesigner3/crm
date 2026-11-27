'use client';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Load authenticated user and their permissions from /api/auth/me
  const loadUser = useCallback(async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('crm_token') : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch('/api/auth/me', { headers });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          setUser(data.user);
          return;
        }
      }
    } catch (e) {
      console.error('[AuthContext] Error loading user:', e);
    }

    // Clear state on invalid or expired token
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }

    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('crm_token');
      localStorage.removeItem('crm_logged_in');
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_logged_in');
    }
  }, []);

  useEffect(() => {
    loadUser().finally(() => setLoading(false));
  }, [loadUser]);

  function login(userData, token) {
    setUser(userData);
    if (token && typeof window !== 'undefined') {
      localStorage.setItem('crm_token', token);
      localStorage.setItem('crm_logged_in', 'true');
      localStorage.setItem('admin_token', token);
      localStorage.setItem('admin_logged_in', 'true');
    }
  }

  async function logout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('[AuthContext] Logout error:', err);
    }

    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('crm_token');
      localStorage.removeItem('crm_logged_in');
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_logged_in');
      document.cookie = 'crm_token=; Max-Age=0; Path=/;';
      document.cookie = 'admin_token=; Max-Age=0; Path=/;';
      window.location.href = '/login';
    }
  }

  /**
   * Check if the authenticated user has a specific permission key.
   * Users with wildcard '*' (such as Admins) pass all checks.
   */
  function hasPermission(permissionKey) {
    if (!user) return false;
    const permissions = user.permissions || [];
    if (permissions.includes('*')) return true;
    if (!permissionKey) return true;
    return permissions.includes(permissionKey);
  }

  /**
   * Check if the user has at least one of the provided permissions
   */
  function hasAnyPermission(permissionKeys = []) {
    if (!user) return false;
    const permissions = user.permissions || [];
    if (permissions.includes('*')) return true;
    return permissionKeys.some((k) => permissions.includes(k));
  }

  /**
   * Check if user is assigned a specific role name (e.g. 'Admin')
   */
  function hasRole(roleName) {
    if (!user || !user.roles) return false;
    return user.roles.some((r) => r.name?.toLowerCase() === roleName.toLowerCase());
  }

  /**
   * Helper check for Admin access
   */
  function isAdmin() {
    if (!user) return false;
    const permissions = user.permissions || [];
    return permissions.includes('*') || hasRole('Admin');
  }

  // Compatibility aliases for existing components
  const isSuperAdmin = isAdmin;
  const hasModuleAccess = (module) => {
    if (isAdmin()) return true;
    return hasPermission(`${module}.view`) || hasPermission(module);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        loadUser,
        hasPermission,
        hasAnyPermission,
        hasRole,
        isAdmin,
        isSuperAdmin,
        hasModuleAccess,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
