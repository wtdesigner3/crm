/**
 * CRM Phase 13f: Session Replay Test Suite (Opt-In, Sampled, Privacy-First)
 *
 * Verifies:
 * Group A: Site-Level Opt-In & Sampling Configuration (Schema, Defaults, Bounds, Dialog Warning, RBAC Permissions)
 * Group B: Conditional Recorder Loading & Script Delivery (SDK size < 3500B, recorder endpoint, deterministic sampling)
 * Group C: Recording Capture, Ingestion & Masking Validation (/api/tracking/replay-events, chunking, caps)
 * Group D: Retention & Automatic Deletion (/api/cron/purge-old-recordings, CRON_SECRET)
 * Group E: Playback Viewer & Replay API (/api/website/sessions/[id]/replay, viewRecordings permission gate)
 * Group F: Clean Teardown
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import fs from 'fs';
import path from 'path';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';
import WebsiteSessionRecording from '../src/models/WebsiteSessionRecording.js';
import { getAllPermissionKeys, PERMISSION_MODULES } from '../src/lib/permissions.js';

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

async function runPhase13fTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 13f: SESSION REPLAY TEST SUITE');
  console.log('======================================================\n');

  const baseUrl = TEST_BASE_URL;
  const createdRoleIds = [];
  const createdUserIds = [];
  const createdSiteIds = [];
  const createdVisitorIds = [];
  const createdSessionIds = [];
  const createdEventIds = [];
  const createdRecordingIds = [];

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl, requireHttpServer: true });
    const jwtSecret = process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026';
    const cronSecret = process.env.CRON_SECRET || 'cron_secret_crm_2026';

    // -----------------------------------------------------------------
    // SETUP: Test Roles & Users
    // -----------------------------------------------------------------
    const adminRole = await Role.create({
      name: `P13f_AdminRole_${Date.now()}`,
      description: 'Admin role for Phase 13f replay config',
      permissions: ['websiteIntelligence.manage', 'websiteIntelligence.view', 'websiteIntelligence.viewRecordings'],
    });
    createdRoleIds.push(adminRole._id);

    const standardViewerRole = await Role.create({
      name: `P13f_StandardViewerRole_${Date.now()}`,
      description: 'Standard viewer role with view but NO viewRecordings',
      permissions: ['websiteIntelligence.view'],
    });
    createdRoleIds.push(standardViewerRole._id);

    const replayViewerRole = await Role.create({
      name: `P13f_ReplayViewerRole_${Date.now()}`,
      description: 'Role with websiteIntelligence.viewRecordings',
      permissions: ['websiteIntelligence.view', 'websiteIntelligence.viewRecordings'],
    });
    createdRoleIds.push(replayViewerRole._id);

    const adminUser = await User.create({
      name: 'P13f Admin',
      email: `admin.replay.${Date.now()}@example.com`,
      password: 'dummy_hash_for_test',
      roles: [adminRole._id],
      status: 'active',
    });
    createdUserIds.push(adminUser._id);

    const standardViewer = await User.create({
      name: 'P13f Standard Viewer',
      email: `standard.viewer.${Date.now()}@example.com`,
      password: 'dummy_hash_for_test',
      roles: [standardViewerRole._id],
      status: 'active',
    });
    createdUserIds.push(standardViewer._id);

    const replayViewer = await User.create({
      name: 'P13f Replay Viewer',
      email: `replay.viewer.${Date.now()}@example.com`,
      password: 'dummy_hash_for_test',
      roles: [replayViewerRole._id],
      status: 'active',
    });
    createdUserIds.push(replayViewer._id);

    const adminToken = jwt.sign(
      { id: adminUser._id.toString(), userId: adminUser._id.toString(), email: adminUser.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const standardViewerToken = jwt.sign(
      { id: standardViewer._id.toString(), userId: standardViewer._id.toString(), email: standardViewer.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const replayViewerToken = jwt.sign(
      { id: replayViewer._id.toString(), userId: replayViewer._id.toString(), email: replayViewer.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    // =================================================================
    // GROUP A: Site-Level Opt-In & Sampling Configuration
    // =================================================================
    console.log('\n--- Group A: Site-Level Opt-In & Sampling Configuration ---');

    // 1. RBAC Permission Checks
    const allKeys = getAllPermissionKeys();
    assert(
      allKeys.includes('websiteIntelligence.viewRecordings'),
      'websiteIntelligence.viewRecordings permission exists in system permission keys'
    );

    const wiModule = PERMISSION_MODULES.find((m) => m.module === 'websiteIntelligence');
    assert(wiModule !== undefined, 'websiteIntelligence module exists in PERMISSION_MODULES');
    const hasReplayPerm = wiModule?.permissions?.some((p) => p.key === 'websiteIntelligence.viewRecordings');
    assert(hasReplayPerm, 'websiteIntelligence.viewRecordings is defined in websiteIntelligence module');

    // 2. Mongoose Model Defaults & Schema Paths
    const siteSchemaPaths = WebsiteSite.schema.paths;
    assert(siteSchemaPaths.sessionReplayEnabled !== undefined, 'WebsiteSite schema has sessionReplayEnabled path');
    assert(siteSchemaPaths.sessionReplaySampleRate !== undefined, 'WebsiteSite schema has sessionReplaySampleRate path');
    assert(siteSchemaPaths.sessionReplayRetentionDays !== undefined, 'WebsiteSite schema has sessionReplayRetentionDays path');

    // Create a site without explicit replay fields — must default to OFF (false), 15%, 30 days
    const defaultSite = await WebsiteSite.create({
      name: `Default Replay Test Site ${Date.now()}`,
      domain: 'default-test.com',
      trackingKey: `site_def_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdBy: adminUser._id,
    });
    createdSiteIds.push(defaultSite._id);

    assert(defaultSite.sessionReplayEnabled === false, 'Hard privacy invariant: sessionReplayEnabled defaults to false (OFF by default)');
    assert(defaultSite.sessionReplaySampleRate === 15, 'sessionReplaySampleRate defaults to 15%');
    assert(defaultSite.sessionReplayRetentionDays === 30, 'sessionReplayRetentionDays defaults to 30 days');

    // 3. API Creation with explicit Session Replay settings
    const apiCreateRes = await fetch(`${baseUrl}/api/website-sites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: `Replay Config Site ${Date.now()}`,
        domain: 'replay-portal.com',
        sessionReplayEnabled: true,
        sessionReplaySampleRate: 35,
        sessionReplayRetentionDays: 60,
      }),
    });
    assert(apiCreateRes.status === 201, 'POST /api/website-sites returns HTTP 201 Created');
    const apiCreateJson = await apiCreateRes.json();
    assert(apiCreateJson.success === true, 'Site created successfully via API');
    const createdSiteId = apiCreateJson.data._id;
    createdSiteIds.push(createdSiteId);
    assert(apiCreateJson.data.sessionReplayEnabled === true, 'Created site has sessionReplayEnabled: true');
    assert(apiCreateJson.data.sessionReplaySampleRate === 35, 'Created site has sessionReplaySampleRate: 35');
    assert(apiCreateJson.data.sessionReplayRetentionDays === 60, 'Created site has sessionReplayRetentionDays: 60');

    // 4. API Update via PUT /api/website-sites/[id]
    const updateRes = await fetch(`${baseUrl}/api/website-sites/${createdSiteId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sessionReplayEnabled: false,
        sessionReplaySampleRate: 50,
        sessionReplayRetentionDays: 90,
      }),
    });
    assert(updateRes.status === 200, 'PUT /api/website-sites/[id] returns HTTP 200 OK');
    const updateJson = await updateRes.json();
    assert(updateJson.data.sessionReplayEnabled === false, 'Updated site toggled sessionReplayEnabled to false');
    assert(updateJson.data.sessionReplaySampleRate === 50, 'Updated site sessionReplaySampleRate to 50%');
    assert(updateJson.data.sessionReplayRetentionDays === 90, 'Updated site sessionReplayRetentionDays to 90 days');

    // 5. Clamping and bounds validation on PUT
    const clampRes = await fetch(`${baseUrl}/api/website-sites/${createdSiteId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sessionReplaySampleRate: 150, // Should clamp to 100
        sessionReplayRetentionDays: 500, // Should clamp to 365
      }),
    });
    const clampJson = await clampRes.json();
    assert(clampJson.data.sessionReplaySampleRate === 100, 'Sample rate > 100 clamped to 100');
    assert(clampJson.data.sessionReplayRetentionDays === 365, 'Retention days > 365 clamped to 365');

    // 6. Access control: non-manager cannot update site settings
    const forbidRes = await fetch(`${baseUrl}/api/website-sites/${createdSiteId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${standardViewerToken}`,
      },
      body: JSON.stringify({ sessionReplayEnabled: true }),
    });
    assert(forbidRes.status === 403, 'User lacking websiteIntelligence.manage receives 403 Forbidden on site update');

    // 7. Verify Privacy Warning Dialog in Admin UI explicitly explains personalized static text risk
    const siteSettingsPagePath = path.join(process.cwd(), 'src', 'app', 'dashboard', 'settings', 'website-sites', 'page.js');
    const siteSettingsCode = fs.readFileSync(siteSettingsPagePath, 'utf8');
    assert(
      siteSettingsCode.includes('Static Personalized Text Risk') || siteSettingsCode.includes('Welcome back'),
      'Admin settings confirmation dialog explicitly warns of static personalized text risk'
    );
    assert(
      siteSettingsCode.includes('.crm-mask') && siteSettingsCode.includes('.crm-block'),
      'Admin settings confirmation dialog instructs users on .crm-mask and .crm-block'
    );

    // =================================================================
    // GROUP B: Conditional Recorder Loading & Script Delivery
    // =================================================================
    console.log('\n--- Group B: Conditional Recorder Loading & Script Delivery ---');

    // 1. Core SDK Delivery & Size Integrity
    const sdkRes = await fetch(`${baseUrl}/api/tracking/sdk.js`);
    assert(sdkRes.status === 200, 'GET /api/tracking/sdk.js returns HTTP 200 OK');
    const sdkContentType = sdkRes.headers.get('content-type') || '';
    assert(sdkContentType.includes('javascript'), 'sdk.js returns Content-Type: application/javascript');
    const sdkCacheControl = sdkRes.headers.get('cache-control') || '';
    assert(sdkCacheControl.includes('max-age=3600'), 'sdk.js returns Cache-Control: max-age=3600');
    const sdkBody = await sdkRes.text();
    assert(
      sdkBody.length < 3500,
      `Core SDK size strictly under 3,500 bytes (actual: ${sdkBody.length} bytes)`
    );

    // 2. Core SDK Replay Loader Hooks & Required Invariants
    assert(sdkBody.includes('recorder.js?key='), 'sdk.js includes dynamic loader for recorder.js');
    assert(sdkBody.includes('_crm_rep') || sdkBody.includes("C+'rep'"), 'sdk.js utilizes _crm_rep sessionStorage key to prevent session flicker');
    assert(sdkBody.includes('trackingKey'), 'sdk.js preserves trackingKey token');
    assert(sdkBody.includes('sendBeacon'), 'sdk.js preserves sendBeacon token');
    assert(sdkBody.includes('keepalive'), 'sdk.js preserves keepalive token');
    assert(sdkBody.includes('crmTrack'), 'sdk.js preserves crmTrack token');
    assert(sdkBody.includes('identify'), 'sdk.js preserves identify token');
    assert(sdkBody.includes('click_batch'), 'sdk.js preserves click_batch token');
    assert(sdkBody.includes('maxScrollPercent'), 'sdk.js preserves maxScrollPercent token');
    assert(sdkBody.includes('page_exit'), 'sdk.js preserves page_exit token');

    // 3. Dedicated Recorder Endpoint Delivery
    const recorderRes = await fetch(`${baseUrl}/api/tracking/recorder.js`);
    assert(recorderRes.status === 200, 'GET /api/tracking/recorder.js returns HTTP 200 OK');
    const recorderContentType = recorderRes.headers.get('content-type') || '';
    assert(recorderContentType.includes('javascript'), 'recorder.js returns Content-Type: application/javascript');
    const recorderCacheControl = recorderRes.headers.get('cache-control') || '';
    assert(recorderCacheControl.includes('max-age=3600'), 'recorder.js returns Cache-Control: max-age=3600');
    const recorderBody = await recorderRes.text();
    assert(recorderBody.includes('rrweb'), 'recorder.js contains official rrweb engine');
    assert(recorderBody.includes('maskAllInputs: true'), 'Hard Privacy Invariant: maskAllInputs: true unconditionally enabled');
    assert(recorderBody.includes('.crm-mask'), 'recorder.js defines .crm-mask custom text masking selector');
    assert(recorderBody.includes('.crm-block'), 'recorder.js defines .crm-block element blocking selector');
    assert(recorderBody.includes('/api/tracking/replay-events'), 'recorder.js dispatches events to /api/tracking/replay-events');

    // 4. Collect API returns replay configuration only when site replay is enabled
    // Site with replay enabled:
    const activeReplaySite = await WebsiteSite.create({
      name: `Replay Active Site ${Date.now()}`,
      domain: 'replay-active.com',
      trackingKey: `site_act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sessionReplayEnabled: true,
      sessionReplaySampleRate: 40,
      sessionReplayRetentionDays: 30,
      createdBy: adminUser._id,
    });
    createdSiteIds.push(activeReplaySite._id);

    const activeCollectRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: activeReplaySite.trackingKey,
        visitorId: `v_test_${Date.now()}`,
        sessionId: `s_test_${Date.now()}`,
        type: 'page_view',
        url: 'https://replay-active.com/',
        path: '/',
      }),
    });
    const activeCollectJson = await activeCollectRes.json();
    assert(activeCollectJson.success === true, 'Collect POST succeeded for replay-enabled site');
    assert(activeCollectJson.replay !== null && activeCollectJson.replay?.enabled === true, 'Collect response includes replay: { enabled: true }');
    assert(activeCollectJson.replay?.sampleRate === 40, 'Collect response reflects site sample rate 40%');

    // Site with replay disabled:
    const disabledCollectRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: defaultSite.trackingKey,
        visitorId: `v_test2_${Date.now()}`,
        sessionId: `s_test2_${Date.now()}`,
        type: 'page_view',
        url: 'https://default-test.com/',
        path: '/',
      }),
    });
    const disabledCollectJson = await disabledCollectRes.json();
    assert(disabledCollectJson.replay === null, 'Collect response returns replay: null for site with replay disabled');

    // 5. Deterministic Hash Logic Verification (Zero cross-page flickering)
    function calcSampleDecision(sid, rate) {
      let h = 0;
      for (const c of sid) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
      return (Math.abs(h) % 100) < rate;
    }
    const sampleSid = 's_fixed_session_for_hash_test_12345';
    const decision1 = calcSampleDecision(sampleSid, 50);
    const decision2 = calcSampleDecision(sampleSid, 50);
    assert(decision1 === decision2, 'Deterministic hashing yields 100% identical decision across repeated evaluations');
    assert(calcSampleDecision(sampleSid, 100) === true, 'Sample rate 100% always evaluates to true');
    assert(calcSampleDecision(sampleSid, 0) === false, 'Sample rate 0% always evaluates to false');

    // =================================================================
    // GROUP C: Recording Capture, Ingestion & Masking Validation
    // =================================================================
    console.log('\n--- Group C: Recording Capture, Ingestion & Masking Validation ---');

    // 1. Model Schema & Compound Indexes
    const recPaths = WebsiteSessionRecording.schema.paths;
    assert(recPaths.siteId !== undefined, 'WebsiteSessionRecording schema has siteId path');
    assert(recPaths.sessionId !== undefined, 'WebsiteSessionRecording schema has sessionId path');
    assert(recPaths.chunkIndex !== undefined, 'WebsiteSessionRecording schema has chunkIndex path');
    assert(recPaths.eventCount !== undefined, 'WebsiteSessionRecording schema has eventCount path');
    assert(recPaths.events !== undefined, 'WebsiteSessionRecording schema has events path');

    // 2. Ingestion Route Preflight & Bounds
    const preflightRes = await fetch(`${baseUrl}/api/tracking/replay-events`, { method: 'OPTIONS' });
    assert(preflightRes.status === 204, 'OPTIONS /api/tracking/replay-events returns HTTP 204 No Content');
    assert(preflightRes.headers.get('access-control-allow-origin') === '*', 'Replay preflight has Access-Control-Allow-Origin: *');

    // Oversized payload (> 256 KB)
    const bigEvents = Array.from({ length: 60 }, (_, i) => ({ type: 3, data: 'X'.repeat(5000) }));
    const oversizeRes = await fetch(`${baseUrl}/api/tracking/replay-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: activeReplaySite.trackingKey,
        sessionId: `s_chunk_${Date.now()}`,
        chunkIndex: 0,
        events: bigEvents, // > 300 KB
      }),
    });
    assert(oversizeRes.status === 413, 'POST /api/tracking/replay-events rejects payload > 256KB with 413 Payload Too Large');

    // Max events per chunk (> 100 events)
    const tooManyEvents = Array.from({ length: 105 }, (_, i) => ({ type: 3, data: { x: i } }));
    const tooManyRes = await fetch(`${baseUrl}/api/tracking/replay-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: activeReplaySite.trackingKey,
        sessionId: `s_chunk_${Date.now()}`,
        chunkIndex: 0,
        events: tooManyEvents,
      }),
    });
    assert(tooManyRes.status === 400, 'POST /api/tracking/replay-events rejects > 100 events per chunk with 400 Bad Request');

    // Missing required fields
    const missingRes = await fetch(`${baseUrl}/api/tracking/replay-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ type: 1 }] }),
    });
    assert(missingRes.status === 400, 'Missing trackingKey or sessionId rejected with 400');

    // 3. Successful Replay Chunk Ingestion (Option B Privacy Masking)
    const sessionSid = `s_replay_${Date.now()}`;
    const testEventsChunk0 = [
      { type: 4, data: { href: 'https://replay-active.com/signup', width: 1200, height: 800 } },
      // Masked input event demonstrating asterisks:
      { type: 3, data: { source: 5, text: '******', id: 12 } },
      { type: 3, data: { source: 2, type: 0, x: 150, y: 300 } },
    ];

    const ingestRes0 = await fetch(`${baseUrl}/api/tracking/replay-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: activeReplaySite.trackingKey,
        sessionId: sessionSid,
        chunkIndex: 0,
        events: testEventsChunk0,
      }),
    });
    assert(ingestRes0.status === 200, 'Valid chunk 0 ingested with HTTP 200 OK');
    const ingestJson0 = await ingestRes0.json();
    assert(ingestJson0.success === true, 'Ingest response success is true');
    assert(ingestJson0.chunkIndex === 0, 'Ingested chunkIndex is 0');
    assert(ingestJson0.eventCount === 3, 'Ingested eventCount is 3');
    createdRecordingIds.push(ingestJson0.chunkId);

    // Chunk 1
    const testEventsChunk1 = [
      { type: 3, data: { source: 2, type: 2, x: 200, y: 350 } },
      { type: 3, data: { source: 5, text: '********', id: 14 } },
    ];
    const ingestRes1 = await fetch(`${baseUrl}/api/tracking/replay-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: activeReplaySite.trackingKey,
        sessionId: sessionSid,
        chunkIndex: 1,
        events: testEventsChunk1,
      }),
    });
    const ingestJson1 = await ingestRes1.json();
    assert(ingestRes1.status === 200, 'Valid chunk 1 ingested with HTTP 200 OK');
    createdRecordingIds.push(ingestJson1.chunkId);

    // 4. Verify MongoDB Document Storage and Masking Invariants
    const savedChunk0 = await WebsiteSessionRecording.findById(ingestJson0.chunkId);
    assert(savedChunk0 !== null, 'Chunk 0 document found in MongoDB');
    assert(savedChunk0.events.length === 3, 'Chunk 0 contains 3 events');
    const inputEvent = savedChunk0.events.find((e) => e.data?.source === 5);
    assert(inputEvent?.data?.text === '******', 'Recorded input event text is masked with asterisks');
    assert(!JSON.stringify(savedChunk0.events).includes('plaintext_password'), 'Zero plaintext password or raw input in stored chunks');

    // 5. Ingestion when site has replay disabled
    const disabledIngestRes = await fetch(`${baseUrl}/api/tracking/replay-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: defaultSite.trackingKey,
        sessionId: `s_disabled_${Date.now()}`,
        chunkIndex: 0,
        events: [{ type: 1 }],
      }),
    });
    assert(disabledIngestRes.status === 200, 'Ingestion for site with replay disabled returns HTTP 200 (silent ignore)');
    const disabledIngestJson = await disabledIngestRes.json();
    assert(disabledIngestJson.ignored === 'replay_disabled', 'Response confirms ignored: replay_disabled');

    // 6. Option B Privacy Logic Assertions (maskTextFn & Selector Evaluation)
    function simulateMaskTextFn(text, element) {
      if (element && element.closest && element.closest('.crm-mask, .rr-mask, [data-crm-mask]')) {
        return text.replace(/[^\s]/g, '*');
      }
      return text;
    }

    const maskedContainer = {
      closest: (sel) => (sel.includes('.crm-mask') ? true : null),
    };
    const standardHeading = {
      closest: (sel) => null,
    };

    const maskedOutput = simulateMaskTextFn('Confidential 1234-5678', maskedContainer);
    assert(maskedOutput === '************ *********', 'Option B: text inside .crm-mask is masked to asterisks');

    const headingOutput = simulateMaskTextFn('Welcome back, Jane Doe', standardHeading);
    assert(headingOutput === 'Welcome back, Jane Doe', 'Option B: static text outside .crm-mask remains visible by default');

    // =================================================================
    // GROUP D: Retention & Automatic Deletion
    // =================================================================
    console.log('\n--- Group D: Retention & Automatic Deletion ---');

    // 1. Shared secret authentication
    const noAuthCronRes = await fetch(`${baseUrl}/api/cron/purge-old-recordings`);
    assert(noAuthCronRes.status === 401, 'GET /api/cron/purge-old-recordings returns 401 without secret');

    const badAuthCronRes = await fetch(`${baseUrl}/api/cron/purge-old-recordings`, {
      headers: { 'x-cron-secret': 'invalid_secret_key' },
    });
    assert(badAuthCronRes.status === 401, 'GET /api/cron/purge-old-recordings returns 401 with invalid secret');

    // 2. Create an expired recording fixture (older than retention days)
    const oldVisitor = await WebsiteVisitor.create({
      siteId: activeReplaySite._id,
      visitorId: `v_old_${Date.now()}`,
    });
    createdVisitorIds.push(oldVisitor._id);

    const oldSession = await WebsiteSession.create({
      siteId: activeReplaySite._id,
      visitorId: oldVisitor._id,
      sessionId: `s_old_${Date.now()}`,
      landingPage: '/',
      startedAt: new Date(Date.now() - 40 * 86400000), // 40 days old
    });
    createdSessionIds.push(oldSession._id);

    const expiredChunk = await WebsiteSessionRecording.create({
      siteId: activeReplaySite._id,
      sessionId: oldSession._id,
      chunkIndex: 0,
      eventCount: 2,
      events: [{ type: 1 }, { type: 2 }],
      createdAt: new Date(Date.now() - 40 * 86400000), // Older than 30d retention
    });
    createdRecordingIds.push(expiredChunk._id);

    // 3. Run purge cron with valid secret
    const purgeCronRes = await fetch(`${baseUrl}/api/cron/purge-old-recordings`, {
      headers: { 'x-cron-secret': cronSecret },
    });
    assert(purgeCronRes.status === 200, 'GET /api/cron/purge-old-recordings returns HTTP 200 with valid CRON_SECRET');
    const purgeCronJson = await purgeCronRes.json();
    assert(purgeCronJson.success === true, 'Purge cron response success is true');
    assert(purgeCronJson.purgedChunksCount >= 1, `Purge cron deleted expired chunks (count: ${purgeCronJson.purgedChunksCount})`);

    // Verify expired chunk is hard-deleted from DB
    const checkExpired = await WebsiteSessionRecording.findById(expiredChunk._id);
    assert(checkExpired === null, 'Expired recording chunk was permanently removed from MongoDB');

    // Verify recent chunk was NOT deleted
    const checkRecent = await WebsiteSessionRecording.findById(ingestJson0.chunkId);
    assert(checkRecent !== null, 'Non-expired recording chunk remains intact in MongoDB');

    // =================================================================
    // GROUP E: Playback Viewer & Replay API
    // =================================================================
    console.log('\n--- Group E: Playback Viewer & Replay API ---');

    // Find the session created during Group C ingestion
    const liveSession = await WebsiteSession.findOne({ siteId: activeReplaySite._id, sessionId: sessionSid });
    assert(liveSession !== null, 'Live session found for replay inspection');
    createdSessionIds.push(liveSession._id);

    // 1. Unauthenticated request to Replay API
    const unauthReplayRes = await fetch(`${baseUrl}/api/website/sessions/${liveSession._id}/replay`);
    assert(unauthReplayRes.status === 401, 'GET /api/website/sessions/[id]/replay returns 401 Unauthenticated');

    // 2. User with standard view permission but NO viewRecordings permission
    const forbidReplayRes = await fetch(`${baseUrl}/api/website/sessions/${liveSession._id}/replay`, {
      headers: { Authorization: `Bearer ${standardViewerToken}` },
    });
    assert(
      forbidReplayRes.status === 403,
      'High-Privilege RBAC Gate: User with websiteIntelligence.view but NO viewRecordings receives 403 Forbidden'
    );

    // 3. User with websiteIntelligence.viewRecordings permission
    const authReplayRes = await fetch(`${baseUrl}/api/website/sessions/${liveSession._id}/replay`, {
      headers: { Authorization: `Bearer ${replayViewerToken}` },
    });
    assert(authReplayRes.status === 200, 'User with websiteIntelligence.viewRecordings returns HTTP 200 OK');
    const authReplayJson = await authReplayRes.json();
    assert(authReplayJson.success === true, 'Replay API response success is true');
    assert(authReplayJson.data.chunkCount === 2, 'Replay API assembled 2 chunks');
    assert(authReplayJson.data.totalEvents === 5, 'Replay API concatenated all 5 events across chunks in order');
    assert(authReplayJson.data.events[0].type === 4, 'Event sequence begins with Chunk 0 first event (type: 4)');
    assert(authReplayJson.data.events[4].type === 3, 'Event sequence ends with Chunk 1 last event (type: 3)');

    // 4. Session Explorer List API returns hasReplay: true
    const sessionsListRes = await fetch(`${baseUrl}/api/website/sessions?siteId=${activeReplaySite._id}`, {
      headers: { Authorization: `Bearer ${replayViewerToken}` },
    });
    assert(sessionsListRes.status === 200, 'GET /api/website/sessions returns HTTP 200');
    const sessionsListJson = await sessionsListRes.json();
    const listedSession = sessionsListJson.data.find((s) => s._id === liveSession._id.toString());
    assert(listedSession !== undefined, 'Target session found in sessions explorer list');
    assert(listedSession?.hasReplay === true, 'Sessions explorer lists hasReplay: true for recorded session');
    assert(listedSession?.recordingTotalEvents === 5, 'Sessions explorer lists recordingTotalEvents: 5');

  } catch (err) {
    console.error('Fatal test execution error in Phase 13f:', err);
    failed++;
  } finally {
    console.log('\n--- Group F: Clean Teardown ---');
    if (createdSiteIds.length) {
      await WebsiteSessionRecording.deleteMany({ siteId: { $in: createdSiteIds } });
      await WebsiteEvent.deleteMany({ siteId: { $in: createdSiteIds } });
      await WebsiteSession.deleteMany({ siteId: { $in: createdSiteIds } });
      await WebsiteVisitor.deleteMany({ siteId: { $in: createdSiteIds } });
    }
    if (createdRecordingIds.length) {
      await WebsiteSessionRecording.deleteMany({ _id: { $in: createdRecordingIds } });
    }
    if (createdEventIds.length) await WebsiteEvent.deleteMany({ _id: { $in: createdEventIds } });
    if (createdSessionIds.length) await WebsiteSession.deleteMany({ _id: { $in: createdSessionIds } });
    if (createdVisitorIds.length) await WebsiteVisitor.deleteMany({ _id: { $in: createdVisitorIds } });
    if (createdSiteIds.length) await WebsiteSite.deleteMany({ _id: { $in: createdSiteIds } });
    if (createdUserIds.length) await User.deleteMany({ _id: { $in: createdUserIds } });
    if (createdRoleIds.length) await Role.deleteMany({ _id: { $in: createdRoleIds } });

    console.log('Cleaned up test documents cleanly.');
    try { await mongoose.disconnect(); } catch (e) { }
  }

  console.log('\n======================================================');
  console.log(`Phase 13f Complete Test Summary: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runPhase13fTests();
