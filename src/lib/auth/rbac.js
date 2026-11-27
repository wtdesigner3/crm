import jwt from 'jsonwebtoken';
import { connectDB } from '../../app/lib/config.js';
import User from '../../models/User.js';
import '../../models/Role.js'; // Ensure Role model is registered

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Extracts the JWT string from either the Authorization header or the session cookie
 */
export function extractToken(request) {
  if (!request) return null;

  // 1. Bearer token in Authorization header
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token && token !== 'null' && token !== 'undefined') {
      return token;
    }
  }

  // 2. Session cookie (checks crm_token, admin_token)
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)(?:crm_token|admin_token)=([^;]+)/);
  if (match) {
    const token = decodeURIComponent(match[1]).trim();
    if (token && token !== 'null' && token !== 'undefined') {
      return token;
    }
  }

  return null;
}

/**
 * Verifies JWT and returns the decoded token payload or null
 */
export function verifyToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * Aggregates all permission keys across an array of populated Role objects
 */
export function aggregatePermissions(roles = []) {
  const perms = new Set();
  for (const role of roles) {
    if (!role) continue;
    const rolePermissions = role.permissions || [];
    for (const p of rolePermissions) {
      if (p) perms.add(p.trim());
    }
  }
  return Array.from(perms);
}

/**
 * Pure check: returns true if the user's permissions array satisfies the required permission key
 */
export function hasPermission(userWithRoles, requiredPermission) {
  if (!userWithRoles) return false;

  let permissions = [];
  if (Array.isArray(userWithRoles.permissions)) {
    permissions = userWithRoles.permissions;
  } else if (Array.isArray(userWithRoles.roles)) {
    permissions = aggregatePermissions(userWithRoles.roles);
  }

  // Wildcard grants access to everything
  if (permissions.includes('*')) return true;

  if (!requiredPermission) return true;

  return permissions.includes(requiredPermission);
}

/**
 * Central Server-Side Authorization Layer
 * 
 * Verifies authentication and RBAC permissions in a single, unified call.
 * Usage in any API route:
 *   const { user, permissions, error } = await authorize(request, 'users.view');
 *   if (error) return error;
 * 
 * @param {Request} request Next.js request
 * @param {string|null} requiredPermission Permission key (e.g. 'users.view'), or null for any authenticated user
 * @returns {Promise<{ user: Object, permissions: string[], error: Response|null }>}
 */
export async function authorize(request, requiredPermission = null) {
  const token = extractToken(request);
  if (!token) {
    return {
      user: null,
      permissions: [],
      error: Response.json(
        { success: false, message: 'Authentication required. Please log in.' },
        { status: 401 }
      ),
    };
  }

  const decoded = verifyToken(token);
  if (!decoded || !decoded.id) {
    return {
      user: null,
      permissions: [],
      error: Response.json(
        { success: false, message: 'Invalid or expired session. Please log in again.' },
        { status: 401 }
      ),
    };
  }

  try {
    await connectDB();
    const user = await User.findById(decoded.id)
      .populate('roles')
      .select('-password -resetPasswordToken -resetPasswordExpires');

    if (!user) {
      return {
        user: null,
        permissions: [],
        error: Response.json(
          { success: false, message: 'User account not found.' },
          { status: 404 }
        ),
      };
    }

    if (user.status === 'disabled') {
      return {
        user: null,
        permissions: [],
        error: Response.json(
          { success: false, message: 'Your account has been disabled. Please contact an administrator.' },
          { status: 403 }
        ),
      };
    }

    const permissions = aggregatePermissions(user.roles);

    // Permission enforcement
    if (requiredPermission && !hasPermission({ permissions }, requiredPermission)) {
      return {
        user,
        permissions,
        error: Response.json(
          {
            success: false,
            message: `Forbidden: You lack the required permission (${requiredPermission}) to perform this action.`,
          },
          { status: 403 }
        ),
      };
    }

    return {
      user,
      permissions,
      error: null,
    };
  } catch (err) {
    console.error('[RBAC authorize error]:', err);
    return {
      user: null,
      permissions: [],
      error: Response.json(
        { success: false, message: 'Internal server error during authorization.' },
        { status: 500 }
      ),
    };
  }
}
