export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteSite from '@/models/WebsiteSite';

/**
 * GET /api/website/heatmaps/check-frame
 * 
 * SSRF-Safe Server-Side Frame Security Pre-Flight Check.
 * 
 * Security Invariants:
 * 1. Target host is ALWAYS extracted from the verified WebsiteSite.domain model in the database.
 *    No arbitrary client-supplied hosts, protocols, or ports are ever fetched.
 * 2. Strict 2-second timeout via AbortSignal.timeout(2000).
 * 3. Graceful fallback on unreachable/timeout — returns canFrame: null so the UI can offer
 *    the manual grid toggle without breaking the heatmap view.
 * 
 * Requires: websiteIntelligence.view
 */
export async function GET(request) {
  const { user, error } = await authorize(request, 'websiteIntelligence.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const siteId = searchParams.get('siteId');

    if (!siteId) {
      return Response.json({ success: false, message: 'siteId is required' }, { status: 400 });
    }

    const site = await WebsiteSite.findById(siteId);
    if (!site) {
      return Response.json({ success: false, message: 'Site not found' }, { status: 404 });
    }

    // SSRF Guard: Domain is strictly derived from the registered DB model
    const safeDomain = site.domain.replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].trim();
    if (!safeDomain) {
      return Response.json({ success: false, message: 'Site has invalid domain configured' }, { status: 400 });
    }

    // Sanitize path: force leading slash, strip query/fragment injection
    const rawPath = searchParams.get('path') || '/';
    const cleanPath = '/' + rawPath.replace(/^\/+/, '').split('?')[0].split('#')[0];
    const targetUrl = `https://${safeDomain}${cleanPath}`;

    // Perform HEAD request with strict 2-second timeout
    let res;
    try {
      res = await fetch(targetUrl, {
        method: 'HEAD',
        signal: AbortSignal.timeout(2000),
        redirect: 'follow',
        headers: {
          'User-Agent': 'CRM-WebsiteIntelligence-HeatmapCheck/1.0',
        },
      });
    } catch (networkErr) {
      // Graceful fallback on timeout, DNS failure, or connection error
      const isTimeout = networkErr.name === 'TimeoutError' || networkErr.name === 'AbortError';
      return Response.json({
        success: true,
        canFrame: null,
        targetUrl,
        reason: isTimeout ? 'timeout' : 'unreachable',
        message: 'Could not determine framing security headers within 2s. Use manual view toggle.',
      });
    }

    // Inspect HTTP security headers
    const xfo = (res.headers.get('x-frame-options') || '').toLowerCase().trim();
    if (xfo.includes('deny') || xfo.includes('sameorigin')) {
      return Response.json({
        success: true,
        canFrame: false,
        targetUrl,
        reason: `x-frame-options: ${xfo}`,
        message: `This site forbids framing via header: X-Frame-Options: ${xfo}`,
      });
    }

    const csp = (res.headers.get('content-security-policy') || '').toLowerCase();
    if (csp.includes('frame-ancestors')) {
      // Check if frame-ancestors directive forbids embedding
      const match = csp.match(/frame-ancestors\s+([^;]+)/);
      const directive = match ? match[1].trim() : '';
      if (directive.includes("'none'") || directive.includes("'self'")) {
        return Response.json({
          success: true,
          canFrame: false,
          targetUrl,
          reason: `csp frame-ancestors: ${directive}`,
          message: `This site restricts framing via Content-Security-Policy: frame-ancestors ${directive}`,
        });
      }
    }

    return Response.json({
      success: true,
      canFrame: true,
      targetUrl,
      reason: 'permitted',
      status: res.status,
    });
  } catch (err) {
    console.error('[GET /api/website/heatmaps/check-frame error]:', err);
    return Response.json({
      success: true,
      canFrame: null,
      reason: 'error',
      message: 'Frame check encountered an internal error. Falling back gracefully.',
    });
  }
}
