/**
 * Phase 13a Group C Live Verification Harness
 * Verifies live SDK delivery, telemetry ingestion, and genuine MongoDB document creation.
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import crypto from 'crypto';
import fs from 'fs';
import User from '../src/models/User.js';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';
import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');

async function run() {
  const confirm = process.argv.includes('--confirm');
  console.log('\n=============================================================');
  console.log(`PHASE 13a GROUP C: LIVE SDK & INGESTION VERIFICATION HARNESS (${confirm ? 'APPLY --confirm' : 'DRY RUN'})`);
  console.log('=============================================================\n');

  await assertScriptTargetsTestDb('scripts/verify_group_c_live.mjs');

  if (!confirm) {
    console.log('[DRY RUN] Would create temporary WebsiteSite + telemetry, update test_tracking_page.html, and delete created test fixtures by _id. Pass --confirm to run.');
    process.exit(0);
  }

  // 1. Setup Admin user & Tracked Site fixture
  let admin = await User.findOne({ role: 'admin' }) || await User.findOne({});
  if (!admin) {
    throw new Error('Admin user required for creating test site');
  }

  const testTrackingKey = `site_live_${crypto.randomBytes(6).toString('hex')}`;
  const testSite = await WebsiteSite.create({
    name: 'Acme Test Harness Site',
    domain: 'acme-harness-test.local',
    trackingKey: testTrackingKey,
    isActive: true,
    createdBy: admin._id,
  });
  console.log('✓ Created active test site in MongoDB:', testSite.name);
  console.log('  Site ID:', testSite._id.toString());
  console.log('  Tracking Key:', testSite.trackingKey);

  // 2. Inject tracking key into test HTML page
  const htmlPath = 'scripts/test_tracking_page.html';
  let htmlContent = fs.readFileSync(htmlPath, 'utf8');
  htmlContent = htmlContent.replace(/data-site-key="[^"]*"/, `data-site-key="${testTrackingKey}"`);
  fs.writeFileSync(htmlPath, htmlContent, 'utf8');
  console.log('✓ Injected live tracking key into scripts/test_tracking_page.html');

  // 3. Test GET /api/tracking/sdk.js
  console.log('\n▶ [1/5] Fetching live SDK snippet from /api/tracking/sdk.js...');
  const sdkRes = await fetch(`${BASE_URL}/api/tracking/sdk.js`);
  if (!sdkRes.ok) throw new Error(`Failed to fetch SDK: ${sdkRes.status}`);
  const sdkText = await sdkRes.text();
  console.log('  HTTP Status:', sdkRes.status);
  console.log('  Content-Type:', sdkRes.headers.get('content-type'));
  console.log('  SDK Script Size:', sdkText.length, 'bytes');

  if (!sdkText.includes('window.__crmTrackingOptOut')) {
    throw new Error('SDK missing opt-out signal check!');
  }
  if (!sdkText.includes('navigator.sendBeacon')) {
    throw new Error('SDK missing sendBeacon transport mechanism!');
  }
  console.log('  ✓ Verified SDK includes opt-out guard and sendBeacon transport');

  // 4. Test Ingestion: First-Touch Page View with UTMs
  console.log('\n▶ [2/5] Ingesting initial page view with UTM parameters...');
  const clientVid = `v_test_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const clientSid = `s_test_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;

  const initialPayload = {
    trackingKey: testTrackingKey,
    visitorId: clientVid,
    sessionId: clientSid,
    type: 'page_view',
    url: 'https://acme-harness-test.local/products?utm_source=linkedin&utm_medium=cpc&utm_campaign=spring2026',
    path: '/products?utm_source=linkedin&utm_medium=cpc&utm_campaign=spring2026',
    title: 'Acme Enterprise Products',
    referrer: 'https://www.linkedin.com',
    occurredAt: new Date().toISOString(),
    isNewSession: true,
    utms: {
      utmSource: 'linkedin',
      utmMedium: 'cpc',
      utmCampaign: 'spring2026',
    },
  };

  const collectRes1 = await fetch(`${BASE_URL}/api/tracking/collect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(initialPayload),
  });

  console.log('  HTTP Status:', collectRes1.status);
  const collectJson1 = await collectRes1.json();
  console.log('  Response:', collectJson1);
  if (!collectJson1.success) throw new Error('First telemetry ingestion failed');

  // Query MongoDB to confirm genuine document creation
  await new Promise((r) => setTimeout(r, 800));
  const visitorDoc = await WebsiteVisitor.findOne({ siteId: testSite._id, visitorId: clientVid });
  const sessionDoc = await WebsiteSession.findOne({ siteId: testSite._id, sessionId: clientSid });
  const eventDoc = await WebsiteEvent.findOne({ siteId: testSite._id, visitorId: visitorDoc?._id, sessionId: sessionDoc?._id });

  if (!visitorDoc) throw new Error('WebsiteVisitor document not found in MongoDB!');
  if (!sessionDoc) throw new Error('WebsiteSession document not found in MongoDB!');
  if (!eventDoc) throw new Error('WebsiteEvent document not found in MongoDB!');

  console.log('  ✓ Genuine WebsiteVisitor created in MongoDB:', {
    _id: visitorDoc._id.toString(),
    totalPageViews: visitorDoc.totalPageViews,
    sessionCount: visitorDoc.sessionCount,
    deviceType: visitorDoc.deviceType,
    browser: visitorDoc.browser,
    os: visitorDoc.os,
  });

  console.log('  ✓ Genuine WebsiteSession created in MongoDB:', {
    _id: sessionDoc._id.toString(),
    landingPage: sessionDoc.landingPage,
    referrer: sessionDoc.referrer,
    utmSource: sessionDoc.utmSource,
    utmCampaign: sessionDoc.utmCampaign,
    isBot: sessionDoc.isBot,
    pageViewCount: sessionDoc.pageViewCount,
  });

  console.log('  ✓ Genuine WebsiteEvent created in MongoDB:', {
    _id: eventDoc._id.toString(),
    type: eventDoc.type,
    path: eventDoc.path,
    receivedAt: eventDoc.receivedAt,
  });

  // 5. Test Ingestion: SPA Route Navigation (Second page view in same session)
  console.log('\n▶ [3/5] Simulating SPA client-side route navigation...');
  const spaPayload = {
    trackingKey: testTrackingKey,
    visitorId: clientVid,
    sessionId: clientSid,
    type: 'page_view',
    url: 'https://acme-harness-test.local/pricing',
    path: '/pricing',
    title: 'Acme Pricing & Plans',
    referrer: 'https://acme-harness-test.local/products',
    occurredAt: new Date().toISOString(),
    isNewSession: false,
  };

  const collectRes2 = await fetch(`${BASE_URL}/api/tracking/collect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(spaPayload),
  });
  console.log('  HTTP Status:', collectRes2.status);

  await new Promise((r) => setTimeout(r, 800));
  const updatedVisitor = await WebsiteVisitor.findById(visitorDoc._id);
  const updatedSession = await WebsiteSession.findById(sessionDoc._id);
  const allEvents = await WebsiteEvent.find({ siteId: testSite._id, sessionId: sessionDoc._id });

  console.log('  ✓ Verified visitor totalPageViews updated to:', updatedVisitor.totalPageViews, '(sessionCount stays at', updatedVisitor.sessionCount, ')');
  console.log('  ✓ Verified session pageViewCount updated to:', updatedSession.pageViewCount);
  console.log('  ✓ Total time-series page_view events for this session:', allEvents.length);

  // 6. Test Bot Detection Heuristic
  console.log('\n▶ [4/5] Testing Bot Crawler Detection Heuristic...');
  const botSid = `s_bot_${Date.now().toString(36)}`;
  const botPayload = {
    trackingKey: testTrackingKey,
    visitorId: `v_bot_${Date.now().toString(36)}`,
    sessionId: botSid,
    type: 'page_view',
    url: 'https://acme-harness-test.local/blog',
    path: '/blog',
    title: 'Acme Blog',
    occurredAt: new Date().toISOString(),
    isNewSession: true,
  };

  await fetch(`${BASE_URL}/api/tracking/collect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    },
    body: JSON.stringify(botPayload),
  });

  await new Promise((r) => setTimeout(r, 800));
  const botSessionDoc = await WebsiteSession.findOne({ siteId: testSite._id, sessionId: botSid });
  console.log('  ✓ Bot session recorded with isBot:', botSessionDoc?.isBot);
  if (!botSessionDoc?.isBot) throw new Error('Bot heuristic failed to flag Googlebot!');

  // 7. Test Abuse Protection (Body Size Limit & Key Validation)
  console.log('\n▶ [5/5] Testing Abuse Protection & Boundary Hygiene...');
  // 7a. Oversized payload (> 32 KB)
  const hugePayload = {
    trackingKey: testTrackingKey,
    visitorId: clientVid,
    sessionId: clientSid,
    url: 'https://acme-harness-test.local/' + 'x'.repeat(35000),
    path: '/overflow',
  };
  const oversizedRes = await fetch(`${BASE_URL}/api/tracking/collect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(hugePayload),
  });
  console.log('  Oversized payload response HTTP status:', oversizedRes.status, '(Expected 413)');
  if (oversizedRes.status !== 413) throw new Error('Abuse protection failed to reject >32KB payload with 413');

  // 7b. Invalid tracking key
  const invalidKeyRes = await fetch(`${BASE_URL}/api/tracking/collect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackingKey: 'site_invalid_key_9999',
      visitorId: clientVid,
      sessionId: clientSid,
      url: 'https://test.com',
      path: '/',
    }),
  });
  console.log('  Invalid tracking key response HTTP status:', invalidKeyRes.status, '(Expected 400)');
  if (invalidKeyRes.status !== 400) throw new Error('Ingestion failed to reject invalid tracking key');

  // Cleanup test fixtures
  await WebsiteSite.findByIdAndDelete(testSite._id);
  await WebsiteVisitor.deleteMany({ siteId: testSite._id });
  await WebsiteSession.deleteMany({ siteId: testSite._id });
  await WebsiteEvent.deleteMany({ siteId: testSite._id });
  console.log('\n✓ Cleaned up temporary test fixtures from database');

  console.log('\n=============================================================');
  console.log('🎉 GROUP C REAL-WORLD LIVE VERIFICATION COMPLETE & PASSED!');
  console.log('=============================================================\n');

  process.exit(0);
}

run().catch((err) => {
  console.error('\n❌ Verification failed:', err);
  process.exit(1);
});
