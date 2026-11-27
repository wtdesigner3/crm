export const dynamic = 'force-dynamic';

import mongoose from 'mongoose';
import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteSessionRecording from '@/models/WebsiteSessionRecording';

/**
 * GET /api/website/sessions/[id]/replay
 * Fetches ordered, concatenated recording events for a session.
 * Requires: websiteIntelligence.viewRecordings (distinct from websiteIntelligence.view)
 */
export async function GET(request, { params }) {
  // 1. RBAC authorization check for viewRecordings
  const { user, error } = await authorize(request, 'websiteIntelligence.viewRecordings');
  if (error) return error;

  try {
    await connectDB();
    const resolvedParams = await params;
    const id = resolvedParams?.id;

    if (!id) {
      return Response.json({ success: false, message: 'Session ID is required' }, { status: 400 });
    }

    // 2. Find session by MongoDB _id or string sessionId
    let session = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      session = await WebsiteSession.findById(id);
    }
    if (!session) {
      session = await WebsiteSession.findOne({ sessionId: id });
    }

    if (!session) {
      return Response.json({ success: false, message: 'Session not found' }, { status: 404 });
    }

    // 3. Query all recording chunks in chunkIndex order
    const chunks = await WebsiteSessionRecording.find({ sessionId: session._id })
      .sort({ chunkIndex: 1 })
      .lean();

    const allEvents = [];
    for (const chunk of chunks) {
      if (Array.isArray(chunk.events)) {
        allEvents.push(...chunk.events);
      }
    }

    return Response.json({
      success: true,
      data: {
        sessionId: session._id,
        sessionStringId: session.sessionId,
        siteId: session.siteId,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        lastActivityAt: session.lastActivityAt,
        chunkCount: chunks.length,
        totalEvents: allEvents.length,
        events: allEvents,
      },
    });
  } catch (err) {
    console.error('[GET /api/website/sessions/[id]/replay error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
