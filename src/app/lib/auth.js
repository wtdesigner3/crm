import { authorize, hasPermission, verifyToken as rbacVerifyToken, extractToken } from '@/lib/auth/rbac';

export async function verifyToken(request) {
  const token = extractToken(request);
  return rbacVerifyToken(token);
}

export async function requireAuth(request) {
  const { user, permissions, error } = await authorize(request, null);
  if (error) return { error };
  return { user, permissions };
}

export async function requirePermission(request, permissionKey) {
  const { user, permissions, error } = await authorize(request, permissionKey);
  if (error) return { error };
  return { user, permissions };
}

export async function requireSuperAdmin(request) {
  // Map super_admin requirement to roles.manage or wildcard
  return requirePermission(request, 'roles.manage');
}
