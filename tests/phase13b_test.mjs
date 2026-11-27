/**
 * CRM Phase 13b: Time-on-Site, Returning Visitors, Geo-Location & Live Dashboard Test Suite
 *
 * Verifies:
 * Group A: Event durationMs field, page-exit signal capture, session duration aggregation
 * Group B: Returning visitor detection (visitorType = 'returning' vs 'new') & query filtering
 * Group C: Top pages frequency & duration aggregation in visitor detail (/api/website/visitors/[id])
 * Group D: Approximate geo-location lookup (8.8.8.8 -> US) & strict zero raw IP persistence guarantee
 * Group E: Live visitors rolling 2-minute polling endpoint (/api/website/live-visitors)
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

async function runPhase13bTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 13b: TIME-ON-SITE, GEO & LIVE DASHBOARD TEST');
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

    // -------------------------------------------------------------
    // SETUP: Test Role, User & Tracked Site
    // -------------------------------------------------------------
    console.log('--- SETUP: Test Role, User & Tracked Site ---');

    const testRole = await Role.create({
      name: `Website13bRole_${Date.now()}`,
      description: 'Role with websiteIntelligence.view permission for Phase 13b testing',
      permissions: ['websiteIntelligence.view'],
      isSystem: false,
    });
    createdRoleIds.push(testRole._id);

    const testUser = await User.create({
      name: 'Phase 13b Tester',
      email: `tester13b_${Date.now()}@example.com`,
      password: 'HashedPassword123!',
      roles: [testRole._id],
      status: 'active',
      isActive: true,
    });
    createdUserIds.push(testUser._id);

    const testToken = jwt.sign(
      {
        id: testUser._id.toString(),
        userId: testUser._id.toString(),
        email: testUser.email,
        role: 'user',
      },
      jwtSecret,
      { expiresIn: '1h' }
    );
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${testToken}`,
      Cookie: `token=${testToken}`,
    };

    const trackingKey = `key_13b_test_${Date.now()}`;
    const testSite = await WebsiteSite.create({
      name: 'Phase 13b Test Property',
      domain: 'test-property-13b.example.com',
      trackingKey,
      createdBy: testUser._id,
      isActive: true,
    });
    createdSiteIds.push(testSite._id);

    assert(testSite && testSite._id, 'Tracked site fixture initialized');

    // -------------------------------------------------------------
    // GROUP A: Time on Page / Time on Site Telemetry
    // -------------------------------------------------------------
    console.log('\n--- GROUP A: Time on Page / Time on Site ---');

    // 1. Model schema inspection
    const eventDurationPath = WebsiteEvent.schema.paths['durationMs'];
    assert(eventDurationPath && eventDurationPath.instance === 'Number', 'WebsiteEvent schema has durationMs Number field');

    const eventIndexes = WebsiteEvent.schema.indexes();
    const hasCompoundExitIndex = eventIndexes.some((idx) => {
      const fields = idx[0];
      return fields.sessionId === 1 && fields.path === 1 && fields.durationMs === 1;
    });
    assert(hasCompoundExitIndex, 'WebsiteEvent has compound index on { sessionId: 1, path: 1, durationMs: 1 }');

    // 2. Ingest initial page view
    const sidA = `s_exit_${Date.now()}`;
    const vidA = `v_exit_${Date.now()}`;

    const initialRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidA,
        sessionId: sidA,
        type: 'page_view',
        url: 'https://test-property-13b.example.com/checkout',
        path: '/checkout',
        title: 'Checkout Flow',
      }),
    });
    assert(initialRes.status === 200, 'Initial page view event ingested successfully');

    const createdEvent = await WebsiteEvent.findOne({ path: '/checkout' }).sort({ receivedAt: -1 });
    assert(createdEvent && createdEvent.durationMs === null, 'Initial event has durationMs: null before exit signal');

    // 3. Send page exit signal
    const exitRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidA,
        sessionId: sidA,
        type: 'page_exit',
        signalType: 'page_exit',
        path: '/checkout',
        durationMs: 7850,
      }),
    });
    assert(exitRes.status === 200, 'Page exit signal accepted by /api/tracking/collect');

    const exitJson = await exitRes.json();
    assert(exitJson.signal === 'page_exit_recorded', 'Collect route acknowledged page_exit_recorded signal');

    const updatedEvent = await WebsiteEvent.findById(createdEvent._id);
    assert(updatedEvent.durationMs === 7850, 'WebsiteEvent document durationMs updated to 7850ms');

    // 4. Ingest second page view with duration
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidA,
        sessionId: sidA,
        type: 'page_view',
        url: 'https://test-property-13b.example.com/thank-you',
        path: '/thank-you',
        title: 'Order Confirmed',
      }),
    });
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidA,
        sessionId: sidA,
        type: 'page_exit',
        signalType: 'page_exit',
        path: '/thank-you',
        durationMs: 2150,
      }),
    });

    // 5. Test Sessions duration aggregation
    const sessionsRes = await fetch(`${baseUrl}/api/website/sessions?siteId=${testSite._id.toString()}`, {
      headers: authHeaders,
    });
    const sessionsJson = await sessionsRes.json();
    const testSession = sessionsJson.data?.find((s) => s.sessionId === sidA);

    assert(testSession !== undefined, 'Target session retrieved via GET /api/website/sessions');
    assert(testSession.totalDurationMs === 10000, `Session totalDurationMs aggregated to 10000ms (got ${testSession?.totalDurationMs})`);
    assert(testSession.avgTimePerPageMs === 5000, `Session avgTimePerPageMs calculated to 5000ms (got ${testSession?.avgTimePerPageMs})`);

    // -------------------------------------------------------------
    // GROUP B: Returning Visitor Detection
    // -------------------------------------------------------------
    console.log('\n--- GROUP B: Returning Visitor Detection ---');

    const vidNew = `v_new_${Date.now()}`;
    const vidReturning = `v_ret_${Date.now()}`;

    // New visitor: 1 session
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidNew,
        sessionId: `s_new_1_${Date.now()}`,
        url: 'https://test-property-13b.example.com/home',
        path: '/home',
        isNewSession: true,
      }),
    });

    // Returning visitor: session 1
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidReturning,
        sessionId: `s_ret_1_${Date.now()}`,
        url: 'https://test-property-13b.example.com/home',
        path: '/home',
        isNewSession: true,
      }),
    });
    // Returning visitor: session 2 (triggers sessionCount = 2)
    await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidReturning,
        sessionId: `s_ret_2_${Date.now()}`,
        url: 'https://test-property-13b.example.com/pricing',
        path: '/pricing',
        isNewSession: true,
      }),
    });

    // Test GET /api/website/visitors listing
    const visitorsRes = await fetch(`${baseUrl}/api/website/visitors?siteId=${testSite._id}`, {
      headers: authHeaders,
    });
    const visitorsJson = await visitorsRes.json();
    const visitorNewDoc = visitorsJson.data.find((v) => v.visitorId === vidNew);
    const visitorRetDoc = visitorsJson.data.find((v) => v.visitorId === vidReturning);

    assert(visitorNewDoc && visitorNewDoc.visitorType === 'new', "Visitor with sessionCount=1 labeled visitorType='new'");
    assert(visitorRetDoc && visitorRetDoc.visitorType === 'returning', "Visitor with sessionCount=2 labeled visitorType='returning'");

    // Filter by visitorType=returning
    const retFilterRes = await fetch(`${baseUrl}/api/website/visitors?siteId=${testSite._id}&visitorType=returning`, {
      headers: authHeaders,
    });
    const retFilterJson = await retFilterRes.json();
    const allReturning = retFilterJson.data.every((v) => v.visitorType === 'returning' && v.sessionCount > 1);
    assert(allReturning && retFilterJson.data.length >= 1, 'GET /api/website/visitors?visitorType=returning filters correctly');

    // Filter by visitorType=new
    const newFilterRes = await fetch(`${baseUrl}/api/website/visitors?siteId=${testSite._id}&visitorType=new`, {
      headers: authHeaders,
    });
    const newFilterJson = await newFilterRes.json();
    const allNew = newFilterJson.data.every((v) => v.visitorType === 'new' && v.sessionCount <= 1);
    assert(allNew && newFilterJson.data.length >= 1, 'GET /api/website/visitors?visitorType=new filters correctly');

    // -------------------------------------------------------------
    // GROUP C: Per-Page Visit Frequency
    // -------------------------------------------------------------
    console.log('\n--- GROUP C: Per-Page Visit Frequency ---');

    // Fetch visitor detail for the returning visitor
    const visitorDetailRes = await fetch(`${baseUrl}/api/website/visitors/${visitorRetDoc._id}`, {
      headers: authHeaders,
    });
    assert(visitorDetailRes.status === 200, 'GET /api/website/visitors/[id] returns 200');

    const visitorDetailJson = await visitorDetailRes.json();
    const topPages = visitorDetailJson.data?.topPages;

    assert(Array.isArray(topPages), 'Visitor profile contains topPages array');
    assert(topPages.length >= 2, 'topPages includes visited paths (/home and /pricing)');
    assert(topPages[0].path && typeof topPages[0].viewCount === 'number', 'topPages items contain path and viewCount');
    assert(topPages[0].totalDurationMs !== undefined, 'topPages items contain totalDurationMs');
    assert(visitorDetailJson.data?.visitor?.visitorType === 'returning', 'Visitor profile object has visitorType');

    // -------------------------------------------------------------
    // GROUP D: Geo-Location (Local geoip-lite & Zero Raw IP Persistence)
    // -------------------------------------------------------------
    console.log('\n--- GROUP D: Geo-Location & Privacy Guarantee ---');

    const sessionGeoPath = WebsiteSession.schema.paths['country'];
    assert(sessionGeoPath && sessionGeoPath.instance === 'String', 'WebsiteSession schema has country String field');

    const sidGeo = `s_geo_8888_${Date.now()}`;
    const vidGeo = `v_geo_8888_${Date.now()}`;

    // Dispatch event with X-Forwarded-For: 8.8.8.8
    const geoCollectRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '8.8.8.8',
      },
      body: JSON.stringify({
        trackingKey,
        visitorId: vidGeo,
        sessionId: sidGeo,
        url: 'https://test-property-13b.example.com/geo-test',
        path: '/geo-test',
        title: 'Geo Test Page',
      }),
    });
    assert(geoCollectRes.status === 200, 'Collect with X-Forwarded-For: 8.8.8.8 returned 200');

    const persistedGeoSession = await WebsiteSession.findOne({ sessionId: sidGeo }).lean();
    assert(persistedGeoSession !== null, 'Session persisted successfully with geo lookup');
    assert(persistedGeoSession.country === 'US', `8.8.8.8 deterministically resolved to country: 'US' (got '${persistedGeoSession?.country}')`);

    // Strict Privacy Verification: Zero raw IP persistence
    const sessionDocString = JSON.stringify(persistedGeoSession);
    assert(!sessionDocString.includes('8.8.8.8'), 'Privacy Guarantee: Raw IP 8.8.8.8 is NOT present anywhere in WebsiteSession');

    const persistedGeoEvent = await WebsiteEvent.findOne({ sessionId: persistedGeoSession._id }).lean();
    const eventDocString = JSON.stringify(persistedGeoEvent);
    assert(!eventDocString.includes('8.8.8.8'), 'Privacy Guarantee: Raw IP 8.8.8.8 is NOT present anywhere in WebsiteEvent');

    const persistedGeoVisitor = await WebsiteVisitor.findById(persistedGeoSession.visitorId).lean();
    const visitorDocString = JSON.stringify(persistedGeoVisitor);
    assert(!visitorDocString.includes('8.8.8.8'), 'Privacy Guarantee: Raw IP 8.8.8.8 is NOT present anywhere in WebsiteVisitor');

    // Confirm schema fields contain zero ip fields
    const sessionKeys = Object.keys(WebsiteSession.schema.paths);
    const eventKeys = Object.keys(WebsiteEvent.schema.paths);
    const visitorKeys = Object.keys(WebsiteVisitor.schema.paths);
    const allPaths = [...sessionKeys, ...eventKeys, ...visitorKeys];
    const hasRawIpField = allPaths.some((p) => p.toLowerCase() === 'ip' || p.toLowerCase() === 'rawip' || p.toLowerCase() === 'clientip');
    assert(!hasRawIpField, 'Privacy Guarantee: No model has ip/rawIp/clientIp schema fields');

    // -------------------------------------------------------------
    // GROUP E: Live Polling Dashboard Endpoint
    // -------------------------------------------------------------
    console.log('\n--- GROUP E: Live Polling Dashboard ---');

    // 1. Authorization check
    const unauthLiveRes = await fetch(`${baseUrl}/api/website/live-visitors?siteId=${testSite._id}`);
    assert(unauthLiveRes.status === 401, 'GET /api/website/live-visitors requires authentication (returns 401)');

    // 2. Query live active visitors
    const liveRes = await fetch(`${baseUrl}/api/website/live-visitors?siteId=${testSite._id}`, {
      headers: authHeaders,
    });
    assert(liveRes.status === 200, 'GET /api/website/live-visitors returns 200 for authorized user');

    const liveJson = await liveRes.json();
    assert(liveJson.success === true, 'Live visitors response indicates success: true');
    assert(typeof liveJson.data?.activeCount === 'number', 'Response contains activeCount number');
    assert(Array.isArray(liveJson.data?.sessions), 'Response contains sessions array');
    assert(liveJson.data?.windowSeconds === 120, 'Response windowSeconds confirms 120-second active threshold');
    assert(Array.isArray(liveJson.data?.topPages), 'Response contains topPages aggregation');
    assert(liveJson.data?.deviceBreakdown !== undefined, 'Response contains deviceBreakdown object');

    // 3. Confirm active session presence in 2-min window
    const liveSessionItem = liveJson.data?.sessions.find((s) => s.sessionId === sidGeo);
    assert(liveSessionItem !== undefined, 'Recently active session is present in live visitors feed');
    assert(liveSessionItem?.currentPath === '/geo-test', 'Live session accurately reports currentPath');
    assert(liveSessionItem?.country === 'US', 'Live session includes approximate country');
    assert(typeof liveSessionItem?.lastActiveSecondsAgo === 'number', 'Live session computes lastActiveSecondsAgo');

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
    console.log(`Phase 13b Complete Test Summary: ${passed} passed, ${failed} failed`);
    console.log('------------------------------------------------------\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  }
}

runPhase13bTests();
