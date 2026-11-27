export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteSite from '@/models/WebsiteSite';

/**
 * PUT /api/website-sites/[id]
 * Update a tracked website's name, domain, or active status.
 * Requires: websiteIntelligence.manage
 */
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'websiteIntelligence.manage');
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;
    const body = await request.json();

    const site = await WebsiteSite.findById(id);
    if (!site) {
      return Response.json({ success: false, message: 'Tracked site not found' }, { status: 404 });
    }

    if (body.name !== undefined) {
      const name = body.name?.trim();
      if (!name) return Response.json({ success: false, message: 'Name cannot be empty' }, { status: 400 });
      site.name = name;
    }

    if (body.domain !== undefined) {
      let domain = body.domain?.trim()?.toLowerCase();
      if (!domain) return Response.json({ success: false, message: 'Domain cannot be empty' }, { status: 400 });
      site.domain = domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
    }

    if (body.isActive !== undefined) {
      site.isActive = Boolean(body.isActive);
    }

    if (body.sessionReplayEnabled !== undefined) {
      site.sessionReplayEnabled = Boolean(body.sessionReplayEnabled);
    }

    if (body.sessionReplaySampleRate !== undefined) {
      const rate = Number(body.sessionReplaySampleRate);
      site.sessionReplaySampleRate = Math.min(100, Math.max(0, isNaN(rate) ? 15 : rate));
    }

    if (body.sessionReplayRetentionDays !== undefined) {
      const days = parseInt(body.sessionReplayRetentionDays, 10);
      site.sessionReplayRetentionDays = Math.min(365, Math.max(1, isNaN(days) ? 30 : days));
    }

    await site.save();
    await site.populate('createdBy', 'name email');

    return Response.json({ success: true, data: site });
  } catch (err) {
    console.error('[PUT /api/website-sites/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export const PATCH = PUT;

/**
 * DELETE /api/website-sites/[id]
 * Remove a tracked website.
 * Requires: websiteIntelligence.manage
 */
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'websiteIntelligence.manage');
  if (error) return error;

  try {
    await connectDB();
    const { id } = await params;

    const site = await WebsiteSite.findByIdAndDelete(id);
    if (!site) {
      return Response.json({ success: false, message: 'Tracked site not found' }, { status: 404 });
    }

    return Response.json({ success: true, message: 'Site deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/website-sites/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
