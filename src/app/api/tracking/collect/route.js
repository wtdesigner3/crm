export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import WebsiteSite from '@/models/WebsiteSite';
import WebsiteVisitor from '@/models/WebsiteVisitor';
import WebsiteSession from '@/models/WebsiteSession';
import WebsiteEvent from '@/models/WebsiteEvent';
import Contact from '@/models/Contact';
import Lead from '@/models/Lead';
import Activity from '@/models/Activity';
import geoip from 'geoip-lite';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

// 32 KB maximum payload size
const MAX_PAYLOAD_BYTES = 32 * 1024;

/**
 * Basic User-Agent parser for device, browser, OS, and bot detection
 */
function parseUserAgent(ua = '') {
  const uaLower = ua.toLowerCase();

  // 1. Bot heuristic
  const isBot = /bot|crawler|spider|crawling|googlebot|bingbot|yandex|duckduckbot|slurp|baiduspider/i.test(ua);

  // 2. Device classification
  let deviceType = 'desktop';
  if (/ipad|tablet/i.test(uaLower)) {
    deviceType = 'tablet';
  } else if (/mobile|android|iphone|ipod/i.test(uaLower)) {
    deviceType = 'mobile';
  }

  // 3. Browser classification
  let browser = 'unknown';
  if (/edg\//i.test(ua)) {
    browser = 'Edge';
  } else if (/chrome|crios/i.test(ua)) {
    browser = 'Chrome';
  } else if (/firefox|fxios/i.test(ua)) {
    browser = 'Firefox';
  } else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) {
    browser = 'Safari';
  } else if (/opera|opr/i.test(ua)) {
    browser = 'Opera';
  }

  // 4. OS classification
  let os = 'unknown';
  if (/windows/i.test(uaLower)) {
    os = 'Windows';
  } else if (/macintosh|mac os x/i.test(uaLower)) {
    os = 'macOS';
  } else if (/android/i.test(uaLower)) {
    os = 'Android';
  } else if (/iphone|ipad|ipod|ios/i.test(uaLower)) {
    os = 'iOS';
  } else if (/linux/i.test(uaLower)) {
    os = 'Linux';
  }

  return { isBot, deviceType, browser, os };
}

/**
 * Approximate Geo-Location Resolver
 * 
 * PRIVACY GUARANTEE:
 * The client IP address is read transiently IN-MEMORY ONLY on this single request
 * to perform a local offline geo lookup via geoip-lite.
 * The raw IP address itself is NEVER written to MongoDB Atlas, NEVER logged to disk,
 * and NEVER returned in any API response or telemetry document.
 */
function resolveGeoLocation(request) {
  try {
    const forwarded = request.headers.get('x-forwarded-for');
    const rawIp = forwarded ? forwarded.split(',')[0].trim() : (request.headers.get('x-real-ip') || '');
    if (!rawIp || rawIp.startsWith('127.') || rawIp === '::1' || rawIp === 'localhost') {
      return { country: null, region: null, city: null };
    }
    const lookupFn = geoip.lookup || geoip.default?.lookup;
    if (typeof lookupFn === 'function') {
      const geo = lookupFn(rawIp);
      if (geo) {
        return {
          country: geo.country || null,
          region: geo.region || null,
          city: geo.city || null,
        };
      }
    }
  } catch (err) {
    console.warn('[resolveGeoLocation warning]:', err?.message);
  }
  return { country: null, region: null, city: null };
}

/**
 * OPTIONS /api/tracking/collect — CORS Preflight
 */
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

/**
 * POST /api/tracking/collect — High-Throughput Public Telemetry Ingestion
 */
export async function POST(request) {
  // 1. Abuse Protection: Check Content-Length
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

  // 2. Validate and sanitize string bounds
  const trackingKey = typeof body.trackingKey === 'string' ? body.trackingKey.trim() : '';
  const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  const rawType = typeof body.type === 'string' ? body.type.trim() : 'page_view';
  const type = (rawType || 'page_view').slice(0, 64);

  if (!trackingKey || trackingKey.length > 100) {
    return Response.json({ success: false, message: 'Invalid tracking key' }, { status: 400, headers: CORS_HEADERS });
  }
  if (!visitorId || visitorId.length > 128) {
    return Response.json({ success: false, message: 'Invalid visitor ID' }, { status: 400, headers: CORS_HEADERS });
  }
  if (!sessionId || sessionId.length > 128) {
    return Response.json({ success: false, message: 'Invalid session ID' }, { status: 400, headers: CORS_HEADERS });
  }

  // 2b. Handle Page Exit Signal (Time on Page & Scroll Depth)
  const isPageExit = body.signalType === 'page_exit' || body.type === 'page_exit';
  if (isPageExit) {
    const durationMs = Math.min(86400000, Math.max(0, parseInt(body.durationMs, 10) || 0));
    const maxScrollPercent = (body.maxScrollPercent !== undefined && body.maxScrollPercent !== null)
      ? Math.min(100, Math.max(0, Math.round(Number(body.maxScrollPercent)) || 0))
      : null;
    const path = typeof body.path === 'string' ? body.path.trim().slice(0, 1024) : '';

    try {
      await connectDB();
      const site = await WebsiteSite.findOne({ trackingKey, isActive: true });
      if (!site) {
        return Response.json({ success: false, message: 'Invalid site configuration' }, { status: 400, headers: CORS_HEADERS });
      }

      const session = await WebsiteSession.findOne({ siteId: site._id, sessionId });
      if (session) {
        const query = { siteId: site._id, sessionId: session._id, durationMs: null };
        if (path) query.path = path;

        const updateFields = { durationMs };
        if (maxScrollPercent !== null) {
          updateFields.maxScrollPercent = maxScrollPercent;
        }

        const updatedEvent = await WebsiteEvent.findOneAndUpdate(
          query,
          { $set: updateFields },
          { sort: { receivedAt: -1 }, new: true }
        );

        session.lastActivityAt = new Date();
        await session.save();

        return Response.json({
          success: true,
          signal: 'page_exit_recorded',
          durationMs,
          maxScrollPercent,
          updatedEventId: updatedEvent?._id || null,
        }, { status: 200, headers: CORS_HEADERS });
      }

      return Response.json({ success: true, signal: 'session_not_found' }, { status: 200, headers: CORS_HEADERS });
    } catch (exitErr) {
      console.error('[POST /api/tracking/collect page_exit error]:', exitErr);
      return Response.json({ success: false, message: 'Exit signal error' }, { status: 500, headers: CORS_HEADERS });
    }
  }

  // 2c. Handle Identity Resolution Signal (Visitor -> Contact/Lead linking)
  const isIdentify = body.signalType === 'identify' || body.type === 'identify';
  if (isIdentify) {
    const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // Validate email format. Reject silently (log warning, don't error loudly to client) if invalid
    if (!rawEmail || !EMAIL_REGEX.test(rawEmail) || rawEmail.length > 254) {
      console.warn('[POST /api/tracking/collect identify warning]: Invalid or missing email received, silently ignoring:', rawEmail);
      return Response.json(
        { success: true, signal: 'identify_ignored_invalid_email' },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    try {
      await connectDB();
      const site = await WebsiteSite.findOne({ trackingKey, isActive: true });
      if (!site) {
        return Response.json({ success: false, message: 'Invalid site configuration' }, { status: 400, headers: CORS_HEADERS });
      }

      // Find or upsert WebsiteVisitor
      let visitor = await WebsiteVisitor.findOne({ siteId: site._id, visitorId });
      if (!visitor) {
        visitor = await WebsiteVisitor.create({
          siteId: site._id,
          visitorId,
          firstSeenAt: new Date(),
          lastSeenAt: new Date(),
        });
      }

      // Idempotency Guard: if already linked to a Contact or Lead, confirm existing link without duplicating
      if (visitor.knownContactId || visitor.knownLeadId) {
        return Response.json({
          success: true,
          signal: 'already_identified',
          visitorId,
          knownContactId: visitor.knownContactId || null,
          knownLeadId: visitor.knownLeadId || null,
        }, { status: 200, headers: CORS_HEADERS });
      }

      // Stored-normalized-field exact lookup: whitespace-trimmed and lowercased
      const normalizedEmail = rawEmail.toLowerCase();

      // 1. Check existing Contact by normalized email
      const matchedContact = await Contact.findOne({ email: normalizedEmail });
      if (matchedContact) {
        visitor.knownContactId = matchedContact._id;
        await WebsiteVisitor.findByIdAndUpdate(visitor._id, { $set: { knownContactId: matchedContact._id } });

        // Polymorphic Activity Log on matched Contact
        await Activity.create({
          type: 'note',
          title: 'Website Visitor Identified',
          notes: `Identified via website tracking — linked to visitor ${visitorId}.`,
          relatedToType: 'contact',
          relatedToId: matchedContact._id,
          ownerId: matchedContact.ownerId || null,
        });

        return Response.json({
          success: true,
          signal: 'identified_as_contact',
          contactId: matchedContact._id,
          visitorId,
        }, { status: 200, headers: CORS_HEADERS });
      }

      // 2. Check existing Lead by normalized email
      const matchedLead = await Lead.findOne({ email: normalizedEmail });
      if (matchedLead) {
        visitor.knownLeadId = matchedLead._id;
        visitor.identifiedAt = visitor.identifiedAt || new Date();
        await WebsiteVisitor.findByIdAndUpdate(visitor._id, {
          $set: {
            knownLeadId: matchedLead._id,
            identifiedAt: visitor.identifiedAt,
          },
        });

        // Polymorphic Activity Log on matched Lead
        await Activity.create({
          type: 'note',
          title: 'Website Visitor Identified',
          notes: `Identified via website tracking — linked to visitor ${visitorId}.`,
          relatedToType: 'lead',
          relatedToId: matchedLead._id,
          ownerId: matchedLead.ownerId || null,
        });

        return Response.json({
          success: true,
          signal: 'identified_as_lead',
          leadId: matchedLead._id,
          visitorId,
        }, { status: 200, headers: CORS_HEADERS });
      }

      // 3. Fallback: Create new unassigned Lead
      /**
       * AUTHORIZATION NOTE:
       * This Lead creation and Activity logging flow runs from the public, unauthenticated
       * /api/tracking/collect endpoint — there is no logged-in user making this request.
       * This is an intentional, deliberate architectural exception to normal authorize()-gated
       * mutations, mirroring system-triggered records like Notifications and WorkflowRuns.
       * The new Lead and Activity have ownerId set to null (unassigned) rather than
       * attributing to any specific user.
       */
      const leadName = (typeof body.name === 'string' && body.name.trim()) ? body.name.trim().slice(0, 100) : normalizedEmail;
      const leadPhone = (typeof body.phone === 'string' && body.phone.trim()) ? body.phone.trim().slice(0, 50) : '';

      const newLead = await Lead.create({
        name: leadName,
        email: normalizedEmail,
        phone: leadPhone,
        source: 'website',
        status: 'new',
        ownerId: null, // Deliberate unassigned system intake
      });

      visitor.knownLeadId = newLead._id;
      visitor.identifiedAt = visitor.identifiedAt || new Date();
      await WebsiteVisitor.findByIdAndUpdate(visitor._id, {
        $set: {
          knownLeadId: newLead._id,
          identifiedAt: visitor.identifiedAt,
        },
      });

      // Polymorphic Activity Log on newly created Lead
      await Activity.create({
        type: 'note',
        title: 'Website Visitor Identified',
        notes: `Identified via website tracking — linked to visitor ${visitorId}.`,
        relatedToType: 'lead',
        relatedToId: newLead._id,
        ownerId: null, // Deliberate unassigned system note
      });

      return Response.json({
        success: true,
        signal: 'new_lead_created_and_linked',
        leadId: newLead._id,
        visitorId,
      }, { status: 200, headers: CORS_HEADERS });
    } catch (identifyErr) {
      console.error('[POST /api/tracking/collect identify error]:', identifyErr);
      return Response.json({ success: false, message: 'Identify resolution error' }, { status: 500, headers: CORS_HEADERS });
    }
  }

  // 2d. Handle Click Batch Signal (Heatmap Coordinates)
  const isClickBatch = body.signalType === 'click_batch' || body.type === 'click_batch';
  if (isClickBatch) {
    const rawClicks = Array.isArray(body.clicks) ? body.clicks : [];
    // Abuse limit: cap at 50 clicks per batch
    const clicks = rawClicks.slice(0, 50);

    if (clicks.length === 0) {
      return Response.json({ success: true, count: 0, signal: 'empty_click_batch' }, { status: 200, headers: CORS_HEADERS });
    }

    try {
      await connectDB();
      const site = await WebsiteSite.findOne({ trackingKey, isActive: true });
      if (!site) {
        return Response.json({ success: false, message: 'Invalid site configuration' }, { status: 400, headers: CORS_HEADERS });
      }

      // Upsert visitor
      let visitor = await WebsiteVisitor.findOne({ siteId: site._id, visitorId });
      if (!visitor) {
        visitor = await WebsiteVisitor.create({
          siteId: site._id,
          visitorId,
          firstSeenAt: new Date(),
          lastSeenAt: new Date(),
        });
      } else {
        visitor.lastSeenAt = new Date();
        await visitor.save();
      }

      // Upsert session
      let session = await WebsiteSession.findOne({ siteId: site._id, sessionId });
      if (!session) {
        session = await WebsiteSession.create({
          siteId: site._id,
          sessionId,
          visitorId: visitor._id,
          startedAt: new Date(),
          lastActivityAt: new Date(),
          landingPage: typeof body.path === 'string' && body.path ? body.path.slice(0, 1024) : '/',
        });
      } else {
        session.lastActivityAt = new Date();
        await session.save();
      }

      const eventsToInsert = clicks.map(c => {
        const xPercent = typeof c.xPercent === 'number' ? Math.min(100, Math.max(0, Math.round(c.xPercent * 10) / 10)) : 0;
        const yPercent = typeof c.yPercent === 'number' ? Math.min(100, Math.max(0, Math.round(c.yPercent * 10) / 10)) : 0;
        const viewportBucket = ['mobile', 'tablet', 'desktop'].includes(c.viewportBucket) ? c.viewportBucket : 'desktop';
        const tagName = typeof c.tagName === 'string' ? c.tagName.trim().slice(0, 32).toLowerCase() : 'other';
        const cPath = typeof c.path === 'string' && c.path ? c.path.trim().slice(0, 1024) : (typeof body.path === 'string' && body.path ? body.path.trim().slice(0, 1024) : '/');
        const cUrl = typeof c.url === 'string' && c.url ? c.url.trim().slice(0, 2048) : `https://${site.domain}${cPath.startsWith('/') ? cPath : '/' + cPath}`;
        const occurredAt = c.occurredAt ? new Date(c.occurredAt) : new Date();

        return {
          siteId: site._id,
          visitorId: visitor._id,
          sessionId: session._id,
          type: 'click',
          url: cUrl,
          path: cPath,
          xPercent,
          yPercent,
          viewportBucket,
          tagName,
          occurredAt: isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
          receivedAt: new Date(),
        };
      });

      const inserted = await WebsiteEvent.insertMany(eventsToInsert);

      return Response.json({
        success: true,
        count: inserted.length,
        signal: 'clicks_recorded',
      }, { status: 200, headers: CORS_HEADERS });
    } catch (clickErr) {
      console.error('[POST /api/tracking/collect click_batch error]:', clickErr);
      return Response.json({ success: false, message: 'Click batch error' }, { status: 500, headers: CORS_HEADERS });
    }
  }

  // Sanitize and cap length of auxiliary string fields
  const url = typeof body.url === 'string' ? body.url.trim().slice(0, 2048) : '';
  const path = typeof body.path === 'string' ? body.path.trim().slice(0, 1024) : '';
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 500) : '';
  const referrer = typeof body.referrer === 'string' ? body.referrer.trim().slice(0, 2048) : '';

  if (!url || !path) {
    return Response.json({ success: false, message: 'URL and path are required' }, { status: 400, headers: CORS_HEADERS });
  }

  // UTM Parameters (capped at 255 chars each)
  const utms = body.utms || {};
  const utmSource = typeof utms.utmSource === 'string' ? utms.utmSource.trim().slice(0, 255) : null;
  const utmMedium = typeof utms.utmMedium === 'string' ? utms.utmMedium.trim().slice(0, 255) : null;
  const utmCampaign = typeof utms.utmCampaign === 'string' ? utms.utmCampaign.trim().slice(0, 255) : null;
  const utmTerm = typeof utms.utmTerm === 'string' ? utms.utmTerm.trim().slice(0, 255) : null;
  const utmContent = typeof utms.utmContent === 'string' ? utms.utmContent.trim().slice(0, 255) : null;

  const isNewSession = Boolean(body.isNewSession);
  const clientOccurredAt = body.occurredAt ? new Date(body.occurredAt) : new Date();

  try {
    await connectDB();

    // 3. Authorize site via trackingKey
    const site = await WebsiteSite.findOne({ trackingKey, isActive: true });
    if (!site) {
      return Response.json({ success: false, message: 'Invalid site configuration' }, { status: 400, headers: CORS_HEADERS });
    }

    // 4. Parse user-agent & approximate Geo-Location (Zero raw IP storage)
    const userAgent = request.headers.get('user-agent') || '';
    const { isBot, deviceType, browser, os } = parseUserAgent(userAgent);
    const { country, region, city } = resolveGeoLocation(request);

    const now = new Date();

    // 5. Atomic Upsert: WebsiteVisitor
    const visitor = await WebsiteVisitor.findOneAndUpdate(
      { siteId: site._id, visitorId },
      {
        $setOnInsert: {
          firstSeenAt: now,
          knownContactId: null, // Nullable seam for future phase
        },
        $set: {
          lastSeenAt: now,
          deviceType,
          browser,
          os,
        },
        $inc: {
          totalPageViews: 1,
          ...(isNewSession ? { sessionCount: 1 } : {}),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // 6. Atomic Upsert: WebsiteSession (Stores approximate geo; raw IP is NEVER stored)
    const session = await WebsiteSession.findOneAndUpdate(
      { siteId: site._id, sessionId },
      {
        $setOnInsert: {
          visitorId: visitor._id,
          startedAt: now,
          landingPage: url,
          referrer,
          utmSource,
          utmMedium,
          utmCampaign,
          utmTerm,
          utmContent,
          deviceType,
          browser,
          os,
          isBot,
          country,
          region,
          city,
          pageViewCount: 1,
        },
        $set: {
          lastActivityAt: now,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // If this was an existing session continuing, increment pageViewCount
    if (!session.isNew && !isNewSession) {
      await WebsiteSession.findByIdAndUpdate(session._id, {
        $inc: { pageViewCount: 1 },
      });
    }

    // 7. Insert Event Record (Time-series immutable log)
    await WebsiteEvent.create({
      siteId: site._id,
      visitorId: visitor._id,
      sessionId: session._id,
      type,
      url,
      path,
      title,
      referrer,
      metadata: body.metadata || {},
      occurredAt: isNaN(clientOccurredAt.getTime()) ? now : clientOccurredAt,
      receivedAt: now,
    });

    return Response.json(
      {
        success: true,
        replay: site.sessionReplayEnabled
          ? { enabled: true, sampleRate: site.sessionReplaySampleRate ?? 15 }
          : null,
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('[POST /api/tracking/collect error]:', err);
    return Response.json({ success: false, message: 'Telemetry ingestion error' }, { status: 500, headers: CORS_HEADERS });
  }
}
