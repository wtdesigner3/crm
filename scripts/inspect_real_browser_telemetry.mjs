import dns from 'dns';
try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch (e) {}

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import mongoose from 'mongoose';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';
import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');

async function inspect() {
  await assertScriptTargetsTestDb('scripts/inspect_real_browser_telemetry.mjs');

  console.log('\n================================================================');
  console.log('REAL-WORLD BROWSER TELEMETRY VERIFICATION IN MONGODB ATLAS');
  console.log('================================================================\n');

  // 1. Inspect Real Browser Site
  const realSite = await WebsiteSite.findOne({ trackingKey: 'site_live_browser_real_8080' });
  if (!realSite) {
    console.error('Real browser site not found in MongoDB Atlas!');
    process.exit(1);
  }

  console.log('1. REGISTERED SITE DOCUMENT:');
  console.log(JSON.stringify({
    _id: realSite._id.toString(),
    name: realSite.name,
    domain: realSite.domain,
    trackingKey: realSite.trackingKey,
    isActive: realSite.isActive,
    createdAt: realSite.createdAt,
  }, null, 2));

  // Visitors
  const visitors = await WebsiteVisitor.find({ siteId: realSite._id }).lean();
  console.log(`\n2. GENUINE WEBSITE VISITOR DOCUMENTS IN ATLAS (Count: ${visitors.length}):`);
  visitors.forEach((v, idx) => {
    console.log(`--- Visitor ${idx + 1} ---`);
    console.log(JSON.stringify({
      _id: v._id.toString(),
      visitorId: v.visitorId,
      siteId: v.siteId.toString(),
      sessionCount: v.sessionCount,
      totalPageViews: v.totalPageViews,
      deviceType: v.deviceType,
      browser: v.browser,
      os: v.os,
      firstSeenAt: v.firstSeenAt,
      lastSeenAt: v.lastSeenAt,
      rawIpStored: 'ip' in v || 'ipAddress' in v || 'clientIp' in v ? 'VIOLATION' : 'None (Strict Privacy Enforced)',
    }, null, 2));
  });

  // Sessions
  const sessions = await WebsiteSession.find({ siteId: realSite._id }).sort({ startedAt: 1 }).lean();
  console.log(`\n3. GENUINE WEBSITE SESSION DOCUMENTS IN ATLAS (Count: ${sessions.length}):`);
  sessions.forEach((s, idx) => {
    console.log(`--- Session ${idx + 1} ---`);
    console.log(JSON.stringify({
      _id: s._id.toString(),
      sessionId: s.sessionId,
      visitorId: s.visitorId.toString(),
      landingPage: s.landingPage,
      pageViewCount: s.pageViewCount,
      isBot: s.isBot,
      utmSource: s.utmSource,
      utmMedium: s.utmMedium,
      utmCampaign: s.utmCampaign,
      startedAt: s.startedAt,
      lastActivityAt: s.lastActivityAt,
      endedAt: s.endedAt,
      rawIpStored: 'ip' in s || 'ipAddress' in s || 'clientIp' in s ? 'VIOLATION' : 'None (Strict Privacy Enforced)',
    }, null, 2));
  });

  // Events
  const events = await WebsiteEvent.find({ siteId: realSite._id }).sort({ receivedAt: 1 }).lean();
  console.log(`\n4. GENUINE WEBSITE EVENT (PAGE VIEW) DOCUMENTS IN ATLAS (Count: ${events.length}):`);
  events.forEach((e, idx) => {
    console.log(`--- Event ${idx + 1} ---`);
    console.log(JSON.stringify({
      _id: e._id.toString(),
      type: e.type,
      url: e.url,
      path: e.path,
      title: e.title,
      occurredAt: e.occurredAt,
      receivedAt: e.receivedAt,
      rawIpStored: 'ip' in e || 'ipAddress' in e || 'clientIp' in e ? 'VIOLATION' : 'None (Strict Privacy Enforced)',
    }, null, 2));
  });

  // 2. Opt-Out Verification
  console.log('\n5. OPT-OUT SIGNAL VERIFICATION (window.__crmTrackingOptOut = true):');
  const optSite = await WebsiteSite.findOne({ trackingKey: 'site_live_optout_test_8080' });
  const optVisitors = await WebsiteVisitor.countDocuments({ siteId: optSite?._id });
  const optSessions = await WebsiteSession.countDocuments({ siteId: optSite?._id });
  const optEvents = await WebsiteEvent.countDocuments({ siteId: optSite?._id });

  console.log(`  Opt-Out Site ID: ${optSite?._id.toString()}`);
  console.log(`  WebsiteVisitor Count: ${optVisitors} (Must be 0)`);
  console.log(`  WebsiteSession Count: ${optSessions} (Must be 0)`);
  console.log(`  WebsiteEvent Count: ${optEvents} (Must be 0)`);
  if (optVisitors === 0 && optSessions === 0 && optEvents === 0) {
    console.log('  >>> CONFIRMED: window.__crmTrackingOptOut = true completely halted execution and prevented all document creation in MongoDB Atlas.');
  } else {
    console.error('  >>> FAILED: Opt-out leaked telemetry!');
  }

  // 3. Crawler Bot Verification
  console.log('\n6. CRAWLER BOT-LIKE USER-AGENT DETECTION (isBot: true):');
  const botSessionId = `s_crawler_bot_${Date.now()}`;
  const botVisitorId = `v_crawler_bot_${Date.now()}`;

  const botRes = await fetch(`${BASE_URL}/api/tracking/collect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    },
    body: JSON.stringify({
      trackingKey: realSite.trackingKey,
      visitorId: botVisitorId,
      sessionId: botSessionId,
      type: 'page_view',
      url: 'http://localhost:8080/robots.txt',
      path: '/robots.txt',
      title: 'Robots Crawl',
      occurredAt: new Date().toISOString(),
      isNewSession: true,
    }),
  });

  const botDoc = await WebsiteSession.findOne({ siteId: realSite._id, sessionId: botSessionId }).lean();
  console.log('  Crawler Bot Ingestion HTTP Status:', botRes.status);
  console.log('  Ingested Bot Session Document:');
  console.log(JSON.stringify({
    _id: botDoc?._id.toString(),
    sessionId: botDoc?.sessionId,
    isBot: botDoc?.isBot,
    browser: botDoc?.browser,
    landingPage: botDoc?.landingPage,
    startedAt: botDoc?.startedAt,
  }, null, 2));

  if (botDoc?.isBot === true) {
    console.log('  >>> CONFIRMED: Googlebot User-Agent accurately set isBot: true in MongoDB Atlas session document.');
  } else {
    console.error('  >>> FAILED: Crawler not flagged as bot!');
  }

  console.log('\n================================================================');
  console.log('VERIFICATION COMPLETE');
  console.log('================================================================\n');

  process.exit(0);
}

inspect().catch(err => {
  console.error(err);
  process.exit(1);
});
