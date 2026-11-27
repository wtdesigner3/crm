import { connectDB } from '@/app/lib/config';
import WebsiteSite from '@/models/WebsiteSite';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteSessionRecording from '@/models/WebsiteSessionRecording';

export const dynamic = 'force-dynamic';

const MAX_PAYLOAD_BYTES = 256 * 1024; // 256 KB
const MAX_EVENTS_PER_CHUNK = 100;
const MAX_CHUNKS_PER_SESSION = 200;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

/**
 * OPTIONS /api/tracking/replay-events — CORS Preflight
 */
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

/**
 * POST /api/tracking/replay-events — Replay Chunk Ingestion
 */
export async function POST(request) {
  // 1. Content-Length check
  const contentLength = parseInt(request.headers.get('content-length') || '0', 10);
  if (contentLength > MAX_PAYLOAD_BYTES) {
    return Response.json(
      { success: false, message: 'Payload Too Large' },
      { status: 413, headers: CORS_HEADERS }
    );
  }

  let rawBodyText = '';
  try {
    rawBodyText = await request.text();
  } catch (readErr) {
    return Response.json(
      { success: false, message: 'Invalid request body' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (rawBodyText.length > MAX_PAYLOAD_BYTES) {
    return Response.json(
      { success: false, message: 'Payload Too Large' },
      { status: 413, headers: CORS_HEADERS }
    );
  }

  let body = {};
  try {
    body = JSON.parse(rawBodyText);
  } catch (jsonErr) {
    return Response.json(
      { success: false, message: 'Malformed JSON payload' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  // 2. Validate input fields
  const trackingKey = typeof body.trackingKey === 'string' ? body.trackingKey.trim() : '';
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  const chunkIndex = typeof body.chunkIndex === 'number' ? Math.floor(body.chunkIndex) : parseInt(body.chunkIndex, 10);
  const events = Array.isArray(body.events) ? body.events : null;

  if (!trackingKey || trackingKey.length > 100) {
    return Response.json({ success: false, message: 'Invalid tracking key' }, { status: 400, headers: CORS_HEADERS });
  }
  if (!sessionId || sessionId.length > 128) {
    return Response.json({ success: false, message: 'Invalid session ID' }, { status: 400, headers: CORS_HEADERS });
  }
  if (isNaN(chunkIndex) || chunkIndex < 0) {
    return Response.json({ success: false, message: 'Invalid chunk index' }, { status: 400, headers: CORS_HEADERS });
  }
  if (!events || events.length === 0) {
    return Response.json({ success: false, message: 'Events array cannot be empty' }, { status: 400, headers: CORS_HEADERS });
  }
  if (events.length > MAX_EVENTS_PER_CHUNK) {
    return Response.json(
      { success: false, message: `Maximum ${MAX_EVENTS_PER_CHUNK} events allowed per chunk` },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  try {
    await connectDB();

    // 3. Verify active site
    const site = await WebsiteSite.findOne({ trackingKey, isActive: true });
    if (!site) {
      return Response.json({ success: false, message: 'Invalid or inactive site' }, { status: 400, headers: CORS_HEADERS });
    }

    // 4. Opt-in verification: ignore if replay is disabled
    if (!site.sessionReplayEnabled) {
      return Response.json(
        { success: true, ignored: 'replay_disabled', message: 'Session replay is disabled for this site' },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // 5. Look up or create session (ensuring required visitorId is linked)
    let session = await WebsiteSession.findOne({ siteId: site._id, sessionId });
    if (!session) {
      const visitor = await WebsiteVisitor.findOneAndUpdate(
        { siteId: site._id, visitorId: `v_rep_${sessionId}` },
        {
          $setOnInsert: {
            siteId: site._id,
            visitorId: `v_rep_${sessionId}`,
            firstSeenAt: new Date(),
            lastSeenAt: new Date(),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      session = await WebsiteSession.create({
        siteId: site._id,
        sessionId,
        visitorId: visitor._id,
        landingPage: '/',
        startedAt: new Date(),
        lastActivityAt: new Date(),
      });
    }

    // 6. Enforce max chunks limit
    const existingChunkCount = await WebsiteSessionRecording.countDocuments({ sessionId: session._id });
    if (existingChunkCount >= MAX_CHUNKS_PER_SESSION) {
      return Response.json(
        { success: false, message: `Max session chunks reached (${MAX_CHUNKS_PER_SESSION} limit)` },
        { status: 429, headers: CORS_HEADERS }
      );
    }

    // 7. Store chunk atomically (idempotent on duplicate chunkIndex)
    const recordingChunk = await WebsiteSessionRecording.findOneAndUpdate(
      { sessionId: session._id, chunkIndex },
      {
        $setOnInsert: {
          siteId: site._id,
          sessionId: session._id,
          chunkIndex,
          eventCount: events.length,
          events,
          receivedAt: new Date(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    session.lastActivityAt = new Date();
    await session.save();

    return Response.json(
      {
        success: true,
        chunkId: recordingChunk._id,
        chunkIndex,
        eventCount: events.length,
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('[POST /api/tracking/replay-events error]:', err);
    return Response.json(
      { success: false, message: 'Replay chunk ingestion error' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
