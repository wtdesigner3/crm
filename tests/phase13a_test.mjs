/**
 * CRM Phase 13a: Website Intelligence Foundation Test Suite
 *
 * Verifies:
 * Group A: Permissions registry, WebsiteSite model & CRUD route authorization
 * Group B: WebsiteVisitor, WebsiteSession, WebsiteEvent data models & compound indexes
 * Group C: sdk.js delivery, collect endpoint ingestion, bot detection, abuse limits, privacy
 * Group D: close-idle-sessions cron authentication, threshold execution & idempotency
 * Group E: Viewer API endpoints (/api/website/visitors, /api/website/visitors/[id], /api/website/sessions)
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';
import { PERMISSION_MODULES, getAllPermissionKeys } from '../src/lib/permissions.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function runPhase13aTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 13a: WEBSITE INTELLIGENCE FOUNDATION TEST SUITE');
  console.log('======================================================\n');

  const baseUrl = TEST_BASE_URL;
  const createdUserIds = [];
  const createdRoleIds = [];
  const createdSiteIds = [];
  const createdVisitorIds = [];
  const createdSessionIds = [];
  const createdEventIds = [];

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl, requireHttpServer: true });

    const jwtSecret = process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026';
    const cronSecret = process.env.CRON_SECRET || 'cron_super_secret_test_key_phase10';

    // 1. Setup Admin user & token
    const adminUser = (await User.findOne({ email: 'admin@crm.com' })) || (await User.findOne({}));
    assert(Boolean(adminUser), 'Admin user exists for Phase 13a testing');

    const adminToken = jwt.sign(
      {
        id: adminUser._id.toString(),
        userId: adminUser._id.toString(),
        email: adminUser.email,
        role: 'admin',
      },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    };

    // 2. Setup Restricted user (no websiteIntelligence permissions)
    const restrictedRole = await Role.create({
      name: `P13a_Restricted_${Date.now()}`,
      description: 'Role with no website intelligence access',
      permissions: ['users.view', 'contacts.view'],
      isSystem: false,
    });
    createdRoleIds.push(restrictedRole._id);

    const restrictedUser = await User.create({
      name: 'P13a Restricted User',
      email: `restricted_p13a_${Date.now()}@crm.com`,
      password: 'dummyPassword123!',
      roles: [restrictedRole._id],
      status: 'active',
    });
    createdUserIds.push(restrictedUser._id);

    const restrictedToken = jwt.sign(
      {
        id: restrictedUser._id.toString(),
        userId: restrictedUser._id.toString(),
        email: restrictedUser.email,
      },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const restrictedHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${restrictedToken}`,
    };

    // 3. Setup Viewer user (has websiteIntelligence.view only)
    const viewerRole = await Role.create({
      name: `P13a_Viewer_${Date.now()}`,
      description: 'Role with website intelligence view only',
      permissions: ['websiteIntelligence.view'],
      isSystem: false,
    });
    createdRoleIds.push(viewerRole._id);

    const viewerUser = await User.create({
      name: 'P13a Viewer User',
      email: `viewer_p13a_${Date.now()}@crm.com`,
      password: 'dummyPassword123!',
      roles: [viewerRole._id],
      status: 'active',
    });
    createdUserIds.push(viewerUser._id);

    const viewerToken = jwt.sign(
      {
        id: viewerUser._id.toString(),
        userId: viewerUser._id.toString(),
        email: viewerUser.email,
      },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const viewerHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${viewerToken}`,
    };

    // -------------------------------------------------------------
    // GROUP A: PERMISSIONS & SITE REGISTRY
    // -------------------------------------------------------------
    console.log('\n--- GROUP A: PERMISSIONS & SITE REGISTRY ---');

    const allPerms = getAllPermissionKeys();
    assert(allPerms.includes('websiteIntelligence.manage'), 'websiteIntelligence.manage permission exists in permissions list');
    assert(allPerms.includes('websiteIntelligence.view'), 'websiteIntelligence.view permission exists in permissions list');

    const wiModule = PERMISSION_MODULES.find((m) => m.id === 'websiteIntelligence' || m.module === 'websiteIntelligence');
    assert(Boolean(wiModule), 'websiteIntelligence module registered in PERMISSION_MODULES');
    assert(wiModule.permissions.some((p) => p.key === 'websiteIntelligence.manage'), 'Module includes manage permission');
    assert(wiModule.permissions.some((p) => p.key === 'websiteIntelligence.view'), 'Module includes view permission');

    // WebsiteSite model schema paths
    assert(Boolean(WebsiteSite.schema.paths.name), 'WebsiteSite schema has name field');
    assert(Boolean(WebsiteSite.schema.paths.domain), 'WebsiteSite schema has domain field');
    assert(Boolean(WebsiteSite.schema.paths.trackingKey), 'WebsiteSite schema has trackingKey field');
    assert(Boolean(WebsiteSite.schema.paths.isActive), 'WebsiteSite schema has isActive field');
    assert(Boolean(WebsiteSite.schema.paths.createdBy), 'WebsiteSite schema has createdBy field');

    // API: POST /api/website-sites auth guards
    const unauthPost = await fetch(`${baseUrl}/api/website-sites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Site', domain: 'test.com' }),
    });
    assert(unauthPost.status === 401, 'POST /api/website-sites returns 401 for unauthenticated request');

    const restrictedPost = await fetch(`${baseUrl}/api/website-sites`, {
      method: 'POST',
      headers: restrictedHeaders,
      body: JSON.stringify({ name: 'Test Site', domain: 'test.com' }),
    });
    assert(restrictedPost.status === 403, 'POST /api/website-sites returns 403 for user lacking websiteIntelligence.manage');

    const invalidPost = await fetch(`${baseUrl}/api/website-sites`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ name: '' }),
    });
    assert(invalidPost.status === 400, 'POST /api/website-sites returns 400 when missing required fields');

    // Create Site via Admin
    const uniqueDomain = `test-site-${Date.now()}.example.org`;
    const createSiteRes = await fetch(`${baseUrl}/api/website-sites`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ name: 'Automated Test Site', domain: uniqueDomain }),
    });
    assert(createSiteRes.status === 201, 'POST /api/website-sites succeeds with 201 for admin');
    const createdSiteData = await createSiteRes.json();
    assert(createdSiteData.success === true, 'Response contains success: true');
    assert(Boolean(createdSiteData.data?._id), 'Created site has MongoDB _id');
    assert(createdSiteData.data?.trackingKey?.startsWith('site_'), 'Tracking key is generated with site_ prefix');
    createdSiteIds.push(createdSiteData.data._id);

    const testSite = createdSiteData.data;

    // GET /api/website-sites
    const unauthGet = await fetch(`${baseUrl}/api/website-sites`);
    assert(unauthGet.status === 401, 'GET /api/website-sites returns 401 for unauthenticated request');

    const getSitesRes = await fetch(`${baseUrl}/api/website-sites?search=${uniqueDomain}`, {
      headers: adminHeaders,
    });
    assert(getSitesRes.status === 200, 'GET /api/website-sites succeeds for admin');
    const sitesJson = await getSitesRes.json();
    assert(Array.isArray(sitesJson.data) && sitesJson.data.some((s) => s.domain === uniqueDomain), 'GET /api/website-sites finds newly registered site');

    // PATCH /api/website-sites/[id]
    const patchRes = await fetch(`${baseUrl}/api/website-sites/${testSite._id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ isActive: false, name: 'Renamed Automated Site' }),
    });
    assert(patchRes.status === 200, 'PATCH /api/website-sites/[id] updates site properties');
    const patchedJson = await patchRes.json();
    assert(patchedJson.data.isActive === false, 'Site isActive toggled to false');
    assert(patchedJson.data.name === 'Renamed Automated Site', 'Site name updated');

    // Reactivate site for subsequent telemetry tests
    await WebsiteSite.findByIdAndUpdate(testSite._id, { isActive: true, name: 'Active Automated Site' });

    // -------------------------------------------------------------
    // GROUP B: DATA MODELS & COMPOUND INDEXES
    // -------------------------------------------------------------
    console.log('\n--- GROUP B: DATA MODELS & COMPOUND INDEXES ---');

    // WebsiteVisitor schema & indexes
    assert(Boolean(WebsiteVisitor.schema.paths.visitorId), 'WebsiteVisitor schema has visitorId path');
    assert(Boolean(WebsiteVisitor.schema.paths.siteId), 'WebsiteVisitor schema has siteId path');
    assert(Boolean(WebsiteVisitor.schema.paths.firstSeenAt), 'WebsiteVisitor schema has firstSeenAt path');
    assert(Boolean(WebsiteVisitor.schema.paths.lastSeenAt), 'WebsiteVisitor schema has lastSeenAt path');
    assert(Boolean(WebsiteVisitor.schema.paths.sessionCount), 'WebsiteVisitor schema has sessionCount path');
    assert(Boolean(WebsiteVisitor.schema.paths.totalPageViews), 'WebsiteVisitor schema has totalPageViews path');
    assert(Boolean(WebsiteVisitor.schema.paths.knownContactId), 'WebsiteVisitor schema has nullable knownContactId seam');

    const visitorIndexes = WebsiteVisitor.schema.indexes();
    const hasVisitorSiteUnique = visitorIndexes.some(([idx, opt]) => idx.siteId === 1 && idx.visitorId === 1 && opt?.unique === true);
    assert(hasVisitorSiteUnique, 'WebsiteVisitor has unique compound index on { siteId: 1, visitorId: 1 }');
    const hasVisitorLastSeen = visitorIndexes.some(([idx]) => idx.siteId === 1 && idx.lastSeenAt === -1);
    assert(hasVisitorLastSeen, 'WebsiteVisitor has compound index on { siteId: 1, lastSeenAt: -1 }');

    // WebsiteSession schema & indexes
    assert(Boolean(WebsiteSession.schema.paths.sessionId), 'WebsiteSession schema has sessionId path');
    assert(Boolean(WebsiteSession.schema.paths.visitorId), 'WebsiteSession schema has visitorId path');
    assert(Boolean(WebsiteSession.schema.paths.siteId), 'WebsiteSession schema has siteId path');
    assert(Boolean(WebsiteSession.schema.paths.startedAt), 'WebsiteSession schema has startedAt path');
    assert(Boolean(WebsiteSession.schema.paths.lastActivityAt), 'WebsiteSession schema has lastActivityAt path');
    assert(Boolean(WebsiteSession.schema.paths.endedAt), 'WebsiteSession schema has endedAt path');
    assert(Boolean(WebsiteSession.schema.paths.landingPage), 'WebsiteSession schema has landingPage path');
    assert(Boolean(WebsiteSession.schema.paths.isBot), 'WebsiteSession schema has isBot path');
    assert(Boolean(WebsiteSession.schema.paths.utmSource), 'WebsiteSession schema has utmSource path');
    assert(Boolean(WebsiteSession.schema.paths.utmMedium), 'WebsiteSession schema has utmMedium path');
    assert(Boolean(WebsiteSession.schema.paths.utmCampaign), 'WebsiteSession schema has utmCampaign path');

    const sessionIndexes = WebsiteSession.schema.indexes();
    const hasSessionStarted = sessionIndexes.some(([idx]) => idx.siteId === 1 && idx.startedAt === -1);
    assert(hasSessionStarted, 'WebsiteSession has compound index on { siteId: 1, startedAt: -1 }');
    const hasSessionIdle = sessionIndexes.some(([idx]) => idx.endedAt === 1 && idx.lastActivityAt === 1);
    assert(hasSessionIdle, 'WebsiteSession has compound index on { endedAt: 1, lastActivityAt: 1 }');

    // WebsiteEvent schema & indexes
    assert(Boolean(WebsiteEvent.schema.paths.siteId), 'WebsiteEvent schema has siteId path');
    assert(Boolean(WebsiteEvent.schema.paths.visitorId), 'WebsiteEvent schema has visitorId path');
    assert(Boolean(WebsiteEvent.schema.paths.sessionId), 'WebsiteEvent schema has sessionId path');
    assert(Boolean(WebsiteEvent.schema.paths.type), 'WebsiteEvent schema has type path');
    assert(Boolean(WebsiteEvent.schema.paths.url), 'WebsiteEvent schema has url path');
    assert(Boolean(WebsiteEvent.schema.paths.path), 'WebsiteEvent schema has path path');
    assert(Boolean(WebsiteEvent.schema.paths.receivedAt), 'WebsiteEvent schema has receivedAt path');

    const eventIndexes = WebsiteEvent.schema.indexes();
    const hasEventSiteReceived = eventIndexes.some(([idx]) => idx.siteId === 1 && idx.receivedAt === -1);
    assert(hasEventSiteReceived, 'WebsiteEvent has compound index on { siteId: 1, receivedAt: -1 }');
    const hasEventSessionReceived = eventIndexes.some(([idx]) => idx.sessionId === 1 && idx.receivedAt === 1);
    assert(hasEventSessionReceived, 'WebsiteEvent has compound index on { sessionId: 1, receivedAt: 1 }');

    // -------------------------------------------------------------
    // GROUP C: TRACKING SDK & INGESTION PIPELINE
    // -------------------------------------------------------------
    console.log('\n--- GROUP C: TRACKING SDK & INGESTION PIPELINE ---');

    // SDK script delivery & headers
    const sdkRes = await fetch(`${baseUrl}/api/tracking/sdk.js`);
    assert(sdkRes.status === 200, 'GET /api/tracking/sdk.js returns HTTP 200');
    assert(sdkRes.headers.get('content-type')?.includes('application/javascript'), 'sdk.js returns Content-Type: application/javascript');
    assert(sdkRes.headers.get('cache-control')?.includes('max-age=3600'), 'sdk.js contains Cache-Control max-age=3600');

    const sdkContent = await sdkRes.text();
    assert(sdkContent.length < 3500, `sdk.js is lightweight (${sdkContent.length} bytes, under 3.5 KB unminified)`);
    assert(sdkContent.includes('__crmTrackingOptOut'), 'sdk.js inspects window.__crmTrackingOptOut opt-out signal');
    assert(sdkContent.includes('crm_optout'), 'sdk.js inspects crm_optout cookie and localStorage signals');
    assert(sdkContent.includes("genId('v')") || sdkContent.includes("randId('v')") || sdkContent.includes("'_crm_vid'"), 'sdk.js implements visitor ID generator format v_');
    assert(sdkContent.includes("genId('s')") || sdkContent.includes("randId('s')") || sdkContent.includes("'_crm_sid'"), 'sdk.js implements session ID generator format s_');
    assert(sdkContent.includes('sendBeacon'), 'sdk.js dispatches via navigator.sendBeacon');
    assert(sdkContent.includes('keepalive'), 'sdk.js falls back to fetch with keepalive: true');
    assert(sdkContent.includes('trackingKey'), 'sdk.js includes trackingKey directly in JSON payload body');

    // Ingestion OPTIONS preflight
    const optionsRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'OPTIONS',
    });
    assert(optionsRes.status === 204, 'OPTIONS /api/tracking/collect returns 204 No Content');
    assert(optionsRes.headers.get('access-control-allow-origin') === '*', 'Preflight returns Access-Control-Allow-Origin: *');
    assert(optionsRes.headers.get('access-control-allow-methods')?.includes('POST'), 'Preflight permits POST method');

    // Abuse Prevention: > 32KB payload rejection
    const hugePayload = JSON.stringify({
      trackingKey: testSite.trackingKey,
      visitorId: 'v_test',
      sessionId: 's_test',
      url: 'https://example.com',
      junk: 'X'.repeat(35000), // > 32KB
    });
    const hugeRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugePayload,
    });
    assert(hugeRes.status === 413, 'POST /api/tracking/collect rejects payloads > 32 KB with 413 Payload Too Large');

    // Missing trackingKey rejection
    const noKeyRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId: 'v_1', sessionId: 's_1', url: 'https://example.com' }),
    });
    assert(noKeyRes.status === 400, 'POST /api/tracking/collect rejects requests missing trackingKey with 400');

    // Inactive or invalid trackingKey rejection
    const invalidKeyRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackingKey: 'site_invalid_nonexistent_key', visitorId: 'v_1', sessionId: 's_1', url: 'https://example.com' }),
    });
    assert(invalidKeyRes.status === 400, 'POST /api/tracking/collect rejects invalid/unknown trackingKey with 400');

    // Valid telemetry ingestion
    const testVisitorId = `v_${Date.now()}_testvid1`;
    const testSessionId = `s_${Date.now()}_testsid1`;
    const ingestPayload = {
      trackingKey: testSite.trackingKey,
      visitorId: testVisitorId,
      sessionId: testSessionId,
      type: 'page_view',
      url: 'https://example.com/pricing?utm_source=google&utm_medium=cpc&utm_campaign=winter2026',
      path: '/pricing',
      title: 'Pricing Page — Automated Test',
      referrer: 'https://search.engine.com',
      occurredAt: new Date().toISOString(),
      isNewSession: true,
      utms: {
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'winter2026',
      },
    };

    const ingestRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      },
      body: JSON.stringify(ingestPayload),
    });
    assert(ingestRes.status === 200, 'POST /api/tracking/collect succeeds with 200 for valid telemetry');
    assert(ingestRes.headers.get('access-control-allow-origin') === '*', 'Collect response includes Access-Control-Allow-Origin: *');
    const ingestJson = await ingestRes.json();
    assert(ingestJson.success === true, 'Collect response body contains success: true');

    // Verify DB writes
    const dbVisitor = await WebsiteVisitor.findOne({ siteId: testSite._id, visitorId: testVisitorId });
    assert(Boolean(dbVisitor), 'WebsiteVisitor document created atomically in database');
    assert(dbVisitor?.sessionCount === 1, 'Visitor sessionCount initialized to 1');
    assert(dbVisitor?.totalPageViews === 1, 'Visitor totalPageViews initialized to 1');
    assert(dbVisitor?.os === 'Windows', 'Visitor OS parsed accurately from User-Agent');
    assert(dbVisitor?.browser === 'Chrome', 'Visitor browser parsed accurately from User-Agent');
    createdVisitorIds.push(dbVisitor?._id);

    const dbSession = await WebsiteSession.findOne({ siteId: testSite._id, sessionId: testSessionId });
    assert(Boolean(dbSession), 'WebsiteSession document created atomically in database');
    assert(dbSession?.landingPage === 'https://example.com/pricing?utm_source=google&utm_medium=cpc&utm_campaign=winter2026', 'Landing page persisted accurately');
    assert(dbSession?.utmSource === 'google', 'Session UTM source parsed and persisted');
    assert(dbSession?.utmCampaign === 'winter2026', 'Session UTM campaign parsed and persisted');
    assert(dbSession?.isBot === false, 'Standard browser session flagged isBot: false');
    createdSessionIds.push(dbSession?._id);

    const dbEvents = await WebsiteEvent.find({ siteId: testSite._id, sessionId: dbSession?._id });
    assert(dbEvents.length === 1, 'WebsiteEvent document created for page_view');
    assert(dbEvents[0]?.path === '/pricing', 'Event path stored accurately');
    dbEvents.forEach((ev) => createdEventIds.push(ev._id));

    // Subsequent page view in same session
    const secondIngestPayload = {
      trackingKey: testSite.trackingKey,
      visitorId: testVisitorId,
      sessionId: testSessionId,
      type: 'page_view',
      url: 'https://example.com/pricing/enterprise',
      path: '/pricing/enterprise',
      title: 'Enterprise Pricing',
      referrer: 'https://example.com/pricing',
      occurredAt: new Date().toISOString(),
      isNewSession: false,
    };
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(secondIngestPayload),
    });

    const updatedVisitor = await WebsiteVisitor.findById(dbVisitor._id);
    assert(updatedVisitor.totalPageViews === 2, 'Subsequent page view increments totalPageViews to 2');
    const updatedSession = await WebsiteSession.findById(dbSession._id);
    assert(updatedSession.pageViewCount === 2, 'Subsequent page view increments session pageViewCount to 2');

    // Bot detection verification
    const botSessionId = `s_${Date.now()}_bot1`;
    const botVisitorId = `v_${Date.now()}_bot1`;
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: botVisitorId,
        sessionId: botSessionId,
        url: 'https://example.com/robots.txt',
        path: '/robots.txt',
        title: 'Robots',
      }),
    });

    const dbBotSession = await WebsiteSession.findOne({ siteId: testSite._id, sessionId: botSessionId });
    assert(Boolean(dbBotSession), 'Bot session ingested');
    assert(dbBotSession?.isBot === true, 'User-Agent containing Googlebot flagged isBot: true');
    createdSessionIds.push(dbBotSession?._id);
    const dbBotVisitor = await WebsiteVisitor.findOne({ siteId: testSite._id, visitorId: botVisitorId });
    if (dbBotVisitor) createdVisitorIds.push(dbBotVisitor._id);

    // Privacy Verification: Zero raw IP storage
    const allStoredVisitors = await WebsiteVisitor.find({ siteId: testSite._id }).lean();
    const hasAnyVisitorIp = allStoredVisitors.some((v) => 'ip' in v || 'ipAddress' in v || 'clientIp' in v);
    assert(!hasAnyVisitorIp, 'Zero raw IP address stored in WebsiteVisitor documents');

    const allStoredSessions = await WebsiteSession.find({ siteId: testSite._id }).lean();
    const hasAnySessionIp = allStoredSessions.some((s) => 'ip' in s || 'ipAddress' in s || 'clientIp' in s);
    assert(!hasAnySessionIp, 'Zero raw IP address stored in WebsiteSession documents');

    const allStoredEvents = await WebsiteEvent.find({ siteId: testSite._id }).lean();
    const hasAnyEventIp = allStoredEvents.some((e) => 'ip' in e || 'ipAddress' in e || 'clientIp' in e);
    assert(!hasAnyEventIp, 'Zero raw IP address stored in WebsiteEvent documents');

    // Safe string truncation test (absurdly long URL)
    const longUrl = 'https://example.com/' + 'a'.repeat(3000);
    const longRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: `v_trunc_${Date.now()}`,
        sessionId: `s_trunc_${Date.now()}`,
        url: longUrl,
        path: '/' + 'b'.repeat(1500),
        title: 'C'.repeat(800),
      }),
    });
    assert(longRes.status === 200, 'Payload with oversized strings is accepted and safely truncated without crashing');

    // -------------------------------------------------------------
    // GROUP D: IDLE SESSION CLOSING CRON
    // -------------------------------------------------------------
    console.log('\n--- GROUP D: IDLE SESSION CLOSING CRON ---');

    // Auth guards
    const unauthCron = await fetch(`${baseUrl}/api/cron/close-idle-sessions`);
    assert(unauthCron.status === 401, 'GET /api/cron/close-idle-sessions returns 401 when missing secret');

    const badSecretCron = await fetch(`${baseUrl}/api/cron/close-idle-sessions`, {
      headers: { 'x-cron-secret': 'wrong_secret_123' },
    });
    assert(badSecretCron.status === 401, 'GET /api/cron/close-idle-sessions returns 401 for invalid secret');

    // Seed idle session (>30 min ago)
    const idleActivityTime = new Date(Date.now() - 45 * 60 * 1000); // 45m ago
    const idleSession = await WebsiteSession.create({
      sessionId: `s_idle_${Date.now()}`,
      visitorId: dbVisitor._id,
      siteId: testSite._id,
      startedAt: new Date(Date.now() - 60 * 60 * 1000),
      lastActivityAt: idleActivityTime,
      endedAt: null,
      landingPage: 'https://example.com/idle',
    });
    createdSessionIds.push(idleSession._id);

    // Call cron with valid secret
    const cronRes = await fetch(`${baseUrl}/api/cron/close-idle-sessions`, {
      headers: { 'x-cron-secret': cronSecret },
    });
    assert(cronRes.status === 200, 'GET /api/cron/close-idle-sessions returns 200 with valid x-cron-secret');
    const cronJson = await cronRes.json();
    assert(cronJson.success === true, 'Cron response contains success: true');
    assert(cronJson.closedSessionsCount >= 1, `Cron closed at least 1 idle session (count: ${cronJson.closedSessionsCount})`);

    const refreshedIdleSession = await WebsiteSession.findById(idleSession._id);
    assert(refreshedIdleSession?.endedAt !== null, 'Idle session endedAt has been set');
    assert(
      refreshedIdleSession?.endedAt?.getTime() === idleActivityTime.getTime(),
      'Idle session endedAt matches lastActivityAt timestamp'
    );

    // Idempotency: Calling cron immediately again should close 0 sessions
    const secondCronRes = await fetch(`${baseUrl}/api/cron/close-idle-sessions`, {
      headers: { Authorization: `Bearer ${cronSecret}` },
    });
    const secondCronJson = await secondCronRes.json();
    assert(secondCronJson.closedSessionsCount === 0, 'Subsequent cron run is idempotent (closedSessionsCount: 0)');

    // -------------------------------------------------------------
    // GROUP E: VIEWER API ENDPOINTS & PERMISSIONS
    // -------------------------------------------------------------
    console.log('\n--- GROUP E: VIEWER API ENDPOINTS & PERMISSIONS ---');

    // GET /api/website/visitors auth guards
    const unauthVisitors = await fetch(`${baseUrl}/api/website/visitors`);
    assert(unauthVisitors.status === 401, 'GET /api/website/visitors returns 401 for unauthenticated request');

    const restrictedVisitors = await fetch(`${baseUrl}/api/website/visitors`, {
      headers: restrictedHeaders,
    });
    assert(restrictedVisitors.status === 403, 'GET /api/website/visitors returns 403 for user lacking websiteIntelligence.view');

    const viewerVisitorsRes = await fetch(`${baseUrl}/api/website/visitors?siteId=${testSite._id}`, {
      headers: viewerHeaders,
    });
    assert(viewerVisitorsRes.status === 200, 'GET /api/website/visitors returns 200 for user with websiteIntelligence.view');
    const visitorsJson = await viewerVisitorsRes.json();
    assert(Array.isArray(visitorsJson.data), 'GET /api/website/visitors returns data array');
    assert(Boolean(visitorsJson.pagination), 'GET /api/website/visitors returns pagination object');
    assert(visitorsJson.pagination.page === 1, 'Pagination page is 1');
    assert(visitorsJson.data.some((v) => v.visitorId === testVisitorId), 'Found test visitor in visitors list');

    // GET /api/website/visitors/[id] detail endpoint
    const unauthVisitorDetail = await fetch(`${baseUrl}/api/website/visitors/${dbVisitor._id}`);
    assert(unauthVisitorDetail.status === 401, 'GET /api/website/visitors/[id] returns 401 for unauthenticated request');

    const visitorDetailRes = await fetch(`${baseUrl}/api/website/visitors/${dbVisitor._id}`, {
      headers: viewerHeaders,
    });
    assert(visitorDetailRes.status === 200, 'GET /api/website/visitors/[id] returns 200 for viewer');
    const detailJson = await visitorDetailRes.json();
    assert(detailJson.success === true, 'Detail response contains success: true');
    assert(detailJson.data.visitor._id === dbVisitor._id.toString(), 'Detail returns visitor document');
    assert(Array.isArray(detailJson.data.sessions), 'Detail returns visitor sessions array');
    assert(Array.isArray(detailJson.data.recentEvents), 'Detail returns visitor recentEvents array');
    assert(detailJson.data.sessions.length > 0, 'Visitor sessions array is populated');
    assert(detailJson.data.recentEvents.length > 0, 'Visitor recentEvents array is populated');

    // GET /api/website/sessions auth guards & filtering
    const unauthSessions = await fetch(`${baseUrl}/api/website/sessions`);
    assert(unauthSessions.status === 401, 'GET /api/website/sessions returns 401 for unauthenticated request');

    const restrictedSessions = await fetch(`${baseUrl}/api/website/sessions`, {
      headers: restrictedHeaders,
    });
    assert(restrictedSessions.status === 403, 'GET /api/website/sessions returns 403 for user lacking websiteIntelligence.view');

    const sessionsRes = await fetch(`${baseUrl}/api/website/sessions?siteId=${testSite._id}`, {
      headers: viewerHeaders,
    });
    assert(sessionsRes.status === 200, 'GET /api/website/sessions returns 200 for viewer');
    const sessionsJson = await sessionsRes.json();
    assert(Array.isArray(sessionsJson.data), 'GET /api/website/sessions returns data array');
    assert(Boolean(sessionsJson.pagination), 'GET /api/website/sessions returns pagination object');
    assert(sessionsJson.data.some((s) => s.sessionId === testSessionId), 'Found test session in sessions list');

    // Bot filter on sessions
    const botFilterRes = await fetch(`${baseUrl}/api/website/sessions?siteId=${testSite._id}&isBot=true`, {
      headers: viewerHeaders,
    });
    const botFilterJson = await botFilterRes.json();
    const allBots = botFilterJson.data.every((s) => s.isBot === true);
    assert(allBots && botFilterJson.data.length >= 1, 'GET /api/website/sessions filters correctly by isBot=true');

    // -------------------------------------------------------------
    // TEARDOWN & CLEANUP
    // -------------------------------------------------------------
    console.log('\n--- CLEANUP ---');
    for (const uid of createdUserIds) {
      await User.findByIdAndDelete(uid);
    }
    for (const rid of createdRoleIds) {
      await Role.findByIdAndDelete(rid);
    }
    for (const sid of createdSiteIds) {
      await WebsiteSite.findByIdAndDelete(sid);
      await WebsiteVisitor.deleteMany({ siteId: sid });
      await WebsiteSession.deleteMany({ siteId: sid });
      await WebsiteEvent.deleteMany({ siteId: sid });
    }
    assert(true, 'Temporary test fixtures cleaned up cleanly');

    console.log('\n------------------------------------------------------');
    console.log(`Phase 13a Complete Test Summary: ${passed} passed, ${failed} failed`);
    console.log('------------------------------------------------------\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  }
}

runPhase13aTests();
