import { NextResponse } from 'next/server';

// ─── CRM Auth Proxy — Next.js 16 file convention ─────────────────────────────

export function proxy(request) {
  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  const token =
    request.cookies.get('crm_token')?.value ||
    request.cookies.get('admin_token')?.value ||
    bearerToken;

  const { pathname } = request.nextUrl;

  // 1. Root URL: Direct entry to CRM
  if (pathname === '/') {
    if (token) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // 2. Protect Dashboard Routes: Redirect unauthenticated users to /login
  if (pathname.startsWith('/dashboard')) {
    if (!token) {
      const loginUrl = new URL('/login', request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  // 3. Protect Guest Routes: Redirect authenticated users to /dashboard
  const guestRoutes = ['/login', '/signup', '/forgot-password', '/reset-password'];
  if (guestRoutes.includes(pathname)) {
    if (token) {
      const dashboardUrl = new URL('/dashboard', request.url);
      return NextResponse.redirect(dashboardUrl);
    }
  }

  // 4. API Protection: Block unauthenticated mutating requests to protected APIs
  if (pathname.startsWith('/api')) {
    const isMutatingRequest = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(request.method);

    const isPublicEndpoint =
      pathname.startsWith('/api/auth/login') ||
      pathname.startsWith('/api/auth/logout') ||
      pathname.startsWith('/api/auth/signup') ||
      pathname.startsWith('/api/auth/forgot-password') ||
      pathname.startsWith('/api/auth/reset-password') ||
      pathname.startsWith('/api/tracking/') ||
      pathname.startsWith('/api/cron/');

    if (isMutatingRequest && !isPublicEndpoint && !token) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized: Missing session token' },
        { status: 401 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/',
    '/dashboard/:path*',
    '/login',
    '/signup',
    '/forgot-password',
    '/reset-password',
    '/api/:path*',
  ],
};
