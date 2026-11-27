export const dynamic = 'force-dynamic';

import crypto from 'crypto';
import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteSite from '@/models/WebsiteSite';

/**
 * GET /api/website-sites
 * List registered websites.
 * Requires: websiteIntelligence.view OR websiteIntelligence.manage
 */
export async function GET(request) {
  const { user, permissions, error } = await authorize(request, null);
  if (error) return error;

  const canView = hasPermission({ permissions }, 'websiteIntelligence.view') ||
                  hasPermission({ permissions }, 'websiteIntelligence.manage');
  if (!canView) {
    return Response.json(
      { success: false, message: 'Forbidden: websiteIntelligence.view or websiteIntelligence.manage required' },
      { status: 403 }
    );
  }

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim();
    const isActive = searchParams.get('isActive');

    const filter = {};
    if (isActive !== null && isActive !== undefined && isActive !== '') {
      filter.isActive = isActive === 'true';
    }

    if (search) {
      const searchRegex = new RegExp(search, 'i');
      filter.$or = [{ name: searchRegex }, { domain: searchRegex }, { trackingKey: searchRegex }];
    }

    const sites = await WebsiteSite.find(filter)
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });

    return Response.json({ success: true, data: sites });
  } catch (err) {
    console.error('[GET /api/website-sites error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * POST /api/website-sites
 * Register a new tracked website property.
 * Requires: websiteIntelligence.manage
 */
export async function POST(request) {
  const { user, error } = await authorize(request, 'websiteIntelligence.manage');
  if (error) return error;

  try {
    await connectDB();
    const body = await request.json();

    const name = body.name?.trim();
    let domain = body.domain?.trim()?.toLowerCase();

    if (!name) {
      return Response.json({ success: false, message: 'Site name is required' }, { status: 400 });
    }
    if (!domain) {
      return Response.json({ success: false, message: 'Domain is required' }, { status: 400 });
    }

    // Clean domain: strip protocol and trailing slashes if entered by user
    domain = domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();

    // Generate unique non-secret public trackingKey
    const trackingKey = `site_${crypto.randomBytes(8).toString('hex')}`;

    const newSite = await WebsiteSite.create({
      name,
      domain,
      trackingKey,
      isActive: body.isActive !== false,
      sessionReplayEnabled: Boolean(body.sessionReplayEnabled),
      sessionReplaySampleRate: body.sessionReplaySampleRate !== undefined ? Math.min(100, Math.max(0, Number(body.sessionReplaySampleRate) || 15)) : 15,
      sessionReplayRetentionDays: body.sessionReplayRetentionDays !== undefined ? Math.min(365, Math.max(1, parseInt(body.sessionReplayRetentionDays, 10) || 30)) : 30,
      createdBy: user._id,
    });

    await newSite.populate('createdBy', 'name email');

    return Response.json({ success: true, data: newSite }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/website-sites error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
