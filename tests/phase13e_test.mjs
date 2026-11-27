/**
 * CRM Phase 13e: Click & Scroll Heatmaps Test Suite
 *
 * Verifies:
 * Group A: Tracking SDK Delivery, Script Size Integrity (< 3500 bytes), Click/Scroll Instrumentation
 * Group B: Ingestion Pipeline & Model Validation (WebsiteEvent coordinates, viewportBucket, maxScrollPercent)
 * Group C: Spatial 25x25 Density Grid & Scroll Depth Fold Aggregation Math
 * Group D: SSRF Protection & Frame Security Pre-Flight API (/api/website/heatmaps/check-frame)
 * Group E: Path Discovery API (/api/website/heatmaps/paths)
 * Group F: Clean Teardown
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

async function runPhase13eTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 13e: CLICK & SCROLL HEATMAPS TEST SUITE');
  console.log('======================================================\n');

  const baseUrl = TEST_BASE_URL;
  const createdRoleIds = [];
  const createdUserIds = [];
  const createdSiteIds = [];
  const createdVisitorIds = [];
  const createdSessionIds = [];
  const createdEventIds = [];

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl, requireHttpServer: true });
    const jwtSecret = process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026';

    // -----------------------------------------------------------------
    // SETUP: Test Roles & Users
    // -----------------------------------------------------------------
    const viewerRole = await Role.create({
      name: `P13e_ViewRole_${Date.now()}`,
      description: 'Viewer role for Phase 13e heatmaps',
      permissions: ['websiteIntelligence.view'],
    });
    createdRoleIds.push(viewerRole._id);

    const restrictedRole = await Role.create({
      name: `P13e_RestrictedRole_${Date.now()}`,
      description: 'Role lacking websiteIntelligence.view',
      permissions: ['contacts.view'],
    });
    createdRoleIds.push(restrictedRole._id);

    const viewerUser = await User.create({
      name: 'P13e Heatmap Viewer',
      email: `viewer.heatmaps.${Date.now()}@example.com`,
      password: 'dummy_hash_for_test',
      roles: [viewerRole._id],
      status: 'active',
    });
    createdUserIds.push(viewerUser._id);

    const restrictedUser = await User.create({
      name: 'P13e Restricted User',
      email: `restricted.heatmaps.${Date.now()}@example.com`,
      password: 'dummy_hash_for_test',
      roles: [restrictedRole._id],
      status: 'active',
    });
    createdUserIds.push(restrictedUser._id);

    const viewerToken = jwt.sign(
      { id: viewerUser._id.toString(), userId: viewerUser._id.toString(), email: viewerUser.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const restrictedToken = jwt.sign(
      { id: restrictedUser._id.toString(), userId: restrictedUser._id.toString(), email: restrictedUser.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const testSite = await WebsiteSite.create({
      name: `P13e Heatmap Test Site ${Date.now()}`,
      domain: 'example.com',
      trackingKey: `site_p13e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      isActive: true,
      createdBy: viewerUser._id,
    });
    createdSiteIds.push(testSite._id);

    // =================================================================
    // GROUP A: SDK Delivery & Size Integrity (< 3500 bytes)
    // =================================================================
    console.log('--- Group A: Tracking SDK Delivery & Size Integrity ---');

    const sdkRes = await fetch(`${baseUrl}/api/tracking/sdk.js?siteId=${testSite._id}`);
    assert(sdkRes.status === 200, 'GET /api/tracking/sdk.js returns HTTP 200');

    const sdkContentType = sdkRes.headers.get('content-type') || '';
    assert(sdkContentType.includes('javascript'), 'SDK Content-Type contains javascript');

    const sdkBody = await sdkRes.text();
    assert(
      sdkBody.length < 3500,
      `SDK unminified size is strictly under 3500 bytes (actual: ${sdkBody.length} bytes)`
    );

    assert(sdkBody.includes('click_batch'), 'SDK contains click_batch signal dispatcher');
    assert(sdkBody.includes('xPercent') && sdkBody.includes('yPercent'), 'SDK computes normalized xPercent and yPercent coordinates');
    assert(sdkBody.includes('viewportBucket'), 'SDK classifies device viewportBucket (mobile/tablet/desktop)');
    assert(sdkBody.includes('maxScrollPercent'), 'SDK calculates and attaches maxScrollPercent on exit');
    assert(sdkBody.includes('page_exit'), 'SDK attaches page_exit signal');

    // =================================================================
    // GROUP B: Ingestion Pipeline & Model Validation
    // =================================================================
    console.log('\n--- Group B: Ingestion Pipeline & Model Validation ---');

    const eventSchemaPaths = Object.keys(WebsiteEvent.schema.paths);
    assert(eventSchemaPaths.includes('xPercent'), 'WebsiteEvent schema has xPercent path');
    assert(eventSchemaPaths.includes('yPercent'), 'WebsiteEvent schema has yPercent path');
    assert(eventSchemaPaths.includes('viewportBucket'), 'WebsiteEvent schema has viewportBucket path');
    assert(eventSchemaPaths.includes('tagName'), 'WebsiteEvent schema has tagName path');
    assert(eventSchemaPaths.includes('maxScrollPercent'), 'WebsiteEvent schema has maxScrollPercent path');

    const eventIndexes = await WebsiteEvent.collection.indexes();
    const hasHeatmapIndex = eventIndexes.some(idx => {
      const k = idx.key;
      return k.siteId === 1 && k.path === 1 && k.type === 1 && k.viewportBucket === 1 && k.occurredAt === -1;
    });
    assert(hasHeatmapIndex, 'WebsiteEvent has compound index on { siteId: 1, path: 1, type: 1, viewportBucket: 1, occurredAt: -1 }');

    // Test empty click_batch signal handling
    const emptyBatchRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        signalType: 'click_batch',
        visitorId: `v_test_${Date.now()}`,
        sessionId: `s_test_${Date.now()}`,
        clicks: [],
      }),
    });
    const emptyBatchJson = await emptyBatchRes.json();
    assert(emptyBatchRes.status === 200, 'Empty click_batch returns HTTP 200');
    assert(emptyBatchJson.signal === 'empty_click_batch', 'Empty click_batch acknowledged safely without inserting');

    // Ingest initial page_view session for scroll depth testing
    const testVisitorId = `v_heat_${Date.now()}`;
    const testSessionId = `s_heat_${Date.now()}`;
    const targetPath = '/features';

    const pvRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: testVisitorId,
        sessionId: testSessionId,
        type: 'page_view',
        url: `https://example.com${targetPath}`,
        path: targetPath,
        isNewSession: true,
      }),
    });
    assert(pvRes.status === 200, 'Ingested initial page_view for session');

    // Test click_batch ingestion with 5 distinct coordinates
    const testClicks = [
      { xPercent: 12.5, yPercent: 25.0, viewportBucket: 'desktop', tagName: 'button', path: targetPath },
      { xPercent: 12.0, yPercent: 24.5, viewportBucket: 'desktop', tagName: 'button', path: targetPath }, // Same 25x25 cell (x:3, y:6)
      { xPercent: 50.0, yPercent: 10.0, viewportBucket: 'desktop', tagName: 'a', path: targetPath },      // Cell (x:12, y:2)
      { xPercent: 85.0, yPercent: 80.0, viewportBucket: 'desktop', tagName: 'a', path: targetPath },      // Cell (x:21, y:20)
      { xPercent: 20.0, yPercent: 30.0, viewportBucket: 'mobile', tagName: 'button', path: targetPath },  // Mobile click
    ];

    const clickBatchRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        signalType: 'click_batch',
        visitorId: testVisitorId,
        sessionId: testSessionId,
        clicks: testClicks,
      }),
    });

    const clickBatchJson = await clickBatchRes.json();
    assert(clickBatchRes.status === 200, 'click_batch ingestion returns HTTP 200');
    assert(clickBatchJson.success === true, 'click_batch response indicates success: true');
    assert(clickBatchJson.count === 5, 'click_batch recorded exactly 5 click events');

    // Verify stored click documents in DB
    const dbClicks = await WebsiteEvent.find({ siteId: testSite._id, type: 'click' });
    assert(dbClicks.length === 5, 'Exactly 5 click WebsiteEvent documents found in database');
    dbClicks.forEach(c => createdEventIds.push(c._id));

    const sampleClick = dbClicks.find(c => c.viewportBucket === 'mobile');
    assert(sampleClick !== undefined, 'Mobile viewport click successfully stored');
    assert(sampleClick.xPercent === 20 && sampleClick.yPercent === 30, 'Stored click coordinates match payload');
    assert(sampleClick.tagName === 'button', 'Stored click tagName matches payload');

    // Test page_exit with maxScrollPercent
    const exitRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        signalType: 'page_exit',
        visitorId: testVisitorId,
        sessionId: testSessionId,
        path: targetPath,
        durationMs: 8500,
        maxScrollPercent: 78,
      }),
    });
    const exitJson = await exitRes.json();
    assert(exitRes.status === 200, 'page_exit signal returns HTTP 200');
    assert(exitJson.signal === 'page_exit_recorded', 'page_exit acknowledged as recorded');
    assert(exitJson.maxScrollPercent === 78, 'page_exit response returned maxScrollPercent 78');

    // Verify event in DB got updated with maxScrollPercent
    const updatedPvEvent = await WebsiteEvent.findById(exitJson.updatedEventId);
    assert(updatedPvEvent !== null, 'Updated page_view event found in database');
    if (updatedPvEvent) {
      createdEventIds.push(updatedPvEvent._id);
      assert(updatedPvEvent.durationMs === 8500, 'durationMs updated to 8500ms');
      assert(updatedPvEvent.maxScrollPercent === 78, 'maxScrollPercent updated to 78');
    }

    // =================================================================
    // GROUP C: Heatmap Aggregation API (/api/website/heatmaps)
    // =================================================================
    console.log('\n--- Group C: Heatmap Aggregation API ---');

    // 1. Unauthenticated request
    const unauthRes = await fetch(`${baseUrl}/api/website/heatmaps?siteId=${testSite._id}&path=${targetPath}`);
    assert(unauthRes.status === 401, 'Unauthenticated GET /api/website/heatmaps returns 401');

    // 2. Unauthorized request (lacking permission)
    const forbidRes = await fetch(`${baseUrl}/api/website/heatmaps?siteId=${testSite._id}&path=${targetPath}`, {
      headers: { Authorization: `Bearer ${restrictedToken}` },
    });
    assert(forbidRes.status === 403, 'Restricted user GET /api/website/heatmaps returns 403 Forbidden');

    // 3. Authorized request - Desktop viewport
    const heatmapRes = await fetch(
      `${baseUrl}/api/website/heatmaps?siteId=${testSite._id}&path=${targetPath}&viewportBucket=desktop&days=30`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    );
    assert(heatmapRes.status === 200, 'Authorized GET /api/website/heatmaps returns HTTP 200');
    const heatmapJson = await heatmapRes.json();
    assert(heatmapJson.success === true, 'Heatmap response indicates success: true');

    const heatmapData = heatmapJson.data;
    assert(heatmapData.totalClicks === 4, `Desktop totalClicks is 4 (actual: ${heatmapData.totalClicks})`);

    // Verify 25x25 Grid cell aggregation:
    // Coordinate (12.5, 25.0) and (12.0, 24.5) -> floor(12.5/4)=3, floor(25/4)=6
    const cell3_6 = heatmapData.grid.find(c => c.x === 3 && c.y === 6);
    assert(cell3_6 !== undefined, 'Grid cell (x:3, y:6) exists in density grid');
    assert(cell3_6?.count === 2, `Cell (x:3, y:6) density count is 2 (actual: ${cell3_6?.count})`);
    assert(cell3_6?.percentOfTotal === 50, `Cell (x:3, y:6) represents 50% of desktop clicks (actual: ${cell3_6?.percentOfTotal}%)`);

    // Top Clicked Elements Breakdown
    assert(Array.isArray(heatmapData.topElements), 'topElements is returned as an array');
    const buttonElement = heatmapData.topElements.find(e => e.tagName === 'button');
    const aElement = heatmapData.topElements.find(e => e.tagName === 'a');
    assert(buttonElement !== undefined && buttonElement.count === 2, 'Top elements includes <button> with count 2');
    assert(aElement !== undefined && aElement.count === 2, 'Top elements includes <a> with count 2');

    // Scroll Depth Aggregation Math
    const scrollDepth = heatmapData.scrollDepth;
    assert(scrollDepth.totalSessions === 1, 'Scroll depth evaluated 1 session exit');
    assert(scrollDepth.avgScrollPercent === 78, `Average scroll percent is 78% (actual: ${scrollDepth.avgScrollPercent}%)`);
    assert(scrollDepth.reach25 === 100, '100% of exits reached 25% fold');
    assert(scrollDepth.reach50 === 100, '100% of exits reached 50% fold');
    assert(scrollDepth.reach75 === 100, '100% of exits reached 75% fold');
    assert(scrollDepth.reach100 === 0, '0% of exits reached 100% fold (exit was at 78%)');

    // Viewport Partitioning check: Mobile viewport
    const mobileRes = await fetch(
      `${baseUrl}/api/website/heatmaps?siteId=${testSite._id}&path=${targetPath}&viewportBucket=mobile&days=30`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    );
    const mobileJson = await mobileRes.json();
    assert(mobileJson.data.totalClicks === 1, `Mobile totalClicks is exactly 1 (actual: ${mobileJson.data.totalClicks})`);

    // =================================================================
    // GROUP D: SSRF Protection & Frame Security Pre-Flight API
    // =================================================================
    console.log('\n--- Group D: SSRF Protection & Frame Security Pre-Flight API ---');

    // 1. Unauthenticated request
    const checkUnauth = await fetch(`${baseUrl}/api/website/heatmaps/check-frame?siteId=${testSite._id}&path=${targetPath}`);
    assert(checkUnauth.status === 401, 'Unauthenticated GET /api/website/heatmaps/check-frame returns 401');

    // 2. Missing siteId returns 400
    const checkMissing = await fetch(`${baseUrl}/api/website/heatmaps/check-frame`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert(checkMissing.status === 400, 'Missing siteId returns HTTP 400');

    // 3. Non-existent siteId returns 404
    const fakeId = new mongoose.Types.ObjectId();
    const checkNotFound = await fetch(`${baseUrl}/api/website/heatmaps/check-frame?siteId=${fakeId}`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert(checkNotFound.status === 404, 'Non-existent siteId returns HTTP 404');

    // 4. SSRF Defense: Request attempting path-injection of arbitrary foreign host
    // Even if path is manipulated like "http://attacker.com", the server must strictly
    // construct the URL with testSite.domain (https://example.com/http://attacker.com)
    const ssrfProbeRes = await fetch(
      `${baseUrl}/api/website/heatmaps/check-frame?siteId=${testSite._id}&path=${encodeURIComponent('https://attacker-target.com/exploit')}`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    );
    const ssrfProbeJson = await ssrfProbeRes.json();
    assert(ssrfProbeRes.status === 200, 'SSRF probe request handled safely with 200 OK');
    assert(
      ssrfProbeJson.targetUrl.startsWith('https://example.com/'),
      `Target URL strictly begins with registered domain https://example.com/ (actual: ${ssrfProbeJson.targetUrl})`
    );
    assert(
      !ssrfProbeJson.targetUrl.startsWith('https://attacker-target.com'),
      'CRITICAL: SSRF prevented — server never initiates outbound request to attacker domain'
    );

    // 5. Timeout & Graceful Degradation Test:
    // Create site with non-resolvable domain to verify graceful fallback (canFrame: null)
    const unreachableSite = await WebsiteSite.create({
      name: 'Unreachable Site Test',
      domain: 'unreachable-test-domain-999999.invalid',
      trackingKey: `site_unreach_${Date.now()}`,
      isActive: true,
      createdBy: viewerUser._id,
    });
    createdSiteIds.push(unreachableSite._id);

    const unreachableRes = await fetch(
      `${baseUrl}/api/website/heatmaps/check-frame?siteId=${unreachableSite._id}&path=/test`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    );
    const unreachableJson = await unreachableRes.json();
    assert(unreachableRes.status === 200, 'Unreachable site frame check returns HTTP 200 without throwing 500');
    assert(unreachableJson.canFrame === null, 'canFrame is null (indicates graceful fallback to manual toggle)');
    assert(
      unreachableJson.reason === 'unreachable' || unreachableJson.reason === 'timeout',
      `Reason clearly indicates network timeout or unreachable (actual: ${unreachableJson.reason})`
    );

    // =================================================================
    // GROUP E: Path Discovery API (/api/website/heatmaps/paths)
    // =================================================================
    console.log('\n--- Group E: Path Discovery API ---');

    const pathsUnauth = await fetch(`${baseUrl}/api/website/heatmaps/paths?siteId=${testSite._id}`);
    assert(pathsUnauth.status === 401, 'Unauthenticated GET /api/website/heatmaps/paths returns 401');

    const pathsRes = await fetch(`${baseUrl}/api/website/heatmaps/paths?siteId=${testSite._id}`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert(pathsRes.status === 200, 'Authorized GET /api/website/heatmaps/paths returns 200');
    const pathsJson = await pathsRes.json();
    assert(pathsJson.success === true, 'Paths response contains success: true');
    assert(Array.isArray(pathsJson.paths), 'paths is returned as an array');
    assert(pathsJson.paths.includes(targetPath), `Paths array includes tracked path ${targetPath}`);

  } catch (err) {
    console.error('Fatal test execution error:', err);
    failed++;
  } finally {
    // -----------------------------------------------------------------
    // CLEANUP: Cleanly delete test fixtures
    // -----------------------------------------------------------------
    console.log('\n--- Cleaning up test fixtures ---');
    if (createdSiteIds.length > 0) {
      await WebsiteEvent.deleteMany({ siteId: { $in: createdSiteIds } });
      await WebsiteSession.deleteMany({ siteId: { $in: createdSiteIds } });
      await WebsiteVisitor.deleteMany({ siteId: { $in: createdSiteIds } });
    }
    if (createdEventIds.length > 0) {
      await WebsiteEvent.deleteMany({ _id: { $in: createdEventIds } });
    }
    if (createdSessionIds.length > 0) {
      await WebsiteSession.deleteMany({ _id: { $in: createdSessionIds } });
    }
    if (createdVisitorIds.length > 0) {
      await WebsiteVisitor.deleteMany({ _id: { $in: createdVisitorIds } });
    }
    if (createdSiteIds.length > 0) {
      await WebsiteSite.deleteMany({ _id: { $in: createdSiteIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdRoleIds.length > 0) {
      await Role.deleteMany({ _id: { $in: createdRoleIds } });
    }
    console.log('Cleaned up test documents cleanly.');
    try { await mongoose.disconnect(); } catch (e) { }
  }

  console.log('\n======================================================');
  console.log(`Phase 13e Test Summary: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runPhase13eTests();
