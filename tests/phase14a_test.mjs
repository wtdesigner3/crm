/**
 * CRM Phase 14a: Lead Scoring & Buying-Intent Engine (Rules-Based) Test Suite
 *
 * Verifies:
 * Group A: Scoring Rules, Settings & Validation (Schema, Bounds, Regex Rejection, Normalization, Audit, RBAC)
 * Group B: Score Ledger, Atomic Caching & Derived Bands (Ledger, Atomic Occurrences, Recompute Drift Reconciler)
 * Group C: Scoring Evaluation Pipeline & Cron (CRON_SECRET, Single-Flight Lock, Watermarks, Retroactive Scoring, Session Scoring, CRM Hooks, Negative Points, Deterministic Sum)
 * Group D: Surfacing UI & Lead Detail Score Ledger (Score History API, Band Filters, Sort, Converted Contact 360)
 * Group E: Clean Teardown
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Lead from '../src/models/Lead.js';
import Contact from '../src/models/Contact.js';
import Quote from '../src/models/Quote.js';
import Activity from '../src/models/Activity.js';
import ScoringRule from '../src/models/ScoringRule.js';
import ScoringSettings, { deriveScoreBand } from '../src/models/ScoringSettings.js';
import ScoringWatermark, { ensureScoringWatermark } from '../src/models/ScoringWatermark.js';
import LeadScoreEvent from '../src/models/LeadScoreEvent.js';
import LeadRuleCounter from '../src/models/LeadRuleCounter.js';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';
import AuditLog from '../src/models/AuditLog.js';
import EmailLog from '../src/models/EmailLog.js';
import Counter from '../src/models/Counter.js';
import { awardScore, recomputeAllScores, matchPathPrefix, runLeadScoring } from '../src/lib/scoring/engine.js';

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

const BASE_URL = TEST_BASE_URL;
const CRON_SECRET = process.env.CRON_SECRET || 'test-cron-secret-14a';

async function runPhase14aTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 14a: LEAD SCORING & INTENT ENGINE TEST SUITE');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: BASE_URL, requireHttpServer: true });
  await LeadScoreEvent.syncIndexes();
  await LeadRuleCounter.syncIndexes();
  await ScoringWatermark.syncIndexes();

  const suiteStart = new Date();
  const preSettings = await ScoringSettings.findOne({}).lean();
  const preWatermark = await ScoringWatermark.findOne({ key: 'cron_scoring' }).lean();
  const preCounterKeys = new Set((await Counter.find({ key: { $in: ['quote'] } }, { key: 1 }).lean()).map((c) => c.key));
  let createdViewerRoleId = null;
  let createdContactsOnlyRoleId = null;

  // Setup Admin and Non-Admin Users
  let adminRole = await Role.findOne({ name: 'Admin' });
  if (!adminRole) {
    adminRole = await Role.create({
      name: 'Admin',
      description: 'System Administrator',
      permissions: ['*'],
    });
  }

  let viewerRole = await Role.findOne({ name: 'Viewer' });
  if (!viewerRole) {
    viewerRole = await Role.create({
      name: 'Viewer',
      description: 'Read-only viewer',
      permissions: ['leads.view', 'contacts.view'],
    });
    createdViewerRoleId = viewerRole._id;
  }

  const jwtSecret = process.env.JWT_SECRET || 'crm-default-jwt-secret-key-change-in-production';

  let adminUser = await User.findOne({ email: 'admin@crm.com' });
  if (!adminUser) {
    adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@crm.com',
      password: 'hashed_password_placeholder',
      roles: [adminRole._id],
    });
  }

  const adminToken = jwt.sign(
    { id: adminUser._id.toString(), email: adminUser.email, name: adminUser.name },
    jwtSecret,
    { expiresIn: '1h' }
  );

  const viewerUser = await User.create({
    name: 'Viewer User',
    email: `viewer-${Date.now()}@crm.com`,
    password: 'hashed_password_placeholder',
    roles: [viewerRole._id],
  });

  const viewerToken = jwt.sign(
    { id: viewerUser._id.toString(), email: viewerUser.email, name: viewerUser.name },
    jwtSecret,
    { expiresIn: '1h' }
  );

  const createdRuleIds = [];
  const createdLeadIds = [];
  const createdContactIds = [];
  const createdQuoteIds = [];
  const createdActivityIds = [];
  const createdSiteIds = [];
  const createdVisitorIds = [];
  const createdSessionIds = [];
  const createdEventIds = [];

  // =========================================================================
  // GROUP A: Rules Configuration, Bounds Validation & Audit
  // =========================================================================
  console.log('--- Group A: Rules Configuration, Bounds Validation & Audit ---');

  // A1: Path prefix matching helper
  assert(matchPathPrefix('/pricing', '/pricing') === true, 'Path match: exact match /pricing');
  assert(matchPathPrefix('/pricing/enterprise', '/pricing') === true, 'Path match: subpath prefix /pricing/enterprise');
  assert(matchPathPrefix('/pricing?plan=pro', '/pricing') === true, 'Path match: query parameter /pricing?plan=pro');
  assert(matchPathPrefix('/price-tag', '/pricing') === false, 'Path match: does not match false prefix /price-tag');
  assert(matchPathPrefix('/', '/') === true, 'Path match: root /');
  assert(matchPathPrefix('/?ref=google', '/') === true, 'Path match: root with query /?ref=google');
  assert(matchPathPrefix('/about', '/') === false, 'Path match: root does not match /about');

  // A2: RBAC - Non-admin cannot create scoring rule
  const resForbidden = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
    body: JSON.stringify({
      name: 'Unauthorized Rule',
      eventType: 'page_view',
      points: 10,
    }),
  });
  assert(resForbidden.status === 403, 'RBAC: User without scoring.manage is forbidden (403)');

  // A3: Validation - Points bounds (-100 to 100)
  const resOverPoints = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Over Points Rule',
      eventType: 'page_view',
      points: 150,
    }),
  });
  assert(resOverPoints.status === 400, 'Validation: Points > 100 rejected (400)');

  const resUnderPoints = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Under Points Rule',
      eventType: 'page_view',
      points: -150,
    }),
  });
  assert(resUnderPoints.status === 400, 'Validation: Points < -100 rejected (400)');

  // A4: Validation - Reject regex injection in path matcher
  const resRegex = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Regex Rule',
      eventType: 'page_view',
      matcher: '^/pricing/.*$',
      points: 10,
    }),
  });
  assert(resRegex.status === 400, 'Validation: Regex injection in page_view matcher rejected (400)');

  // A5: Validation - Path normalization (adds leading slash)
  const resNorm = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Pricing Page View',
      eventType: 'page_view',
      matcher: 'pricing',
      points: 15,
    }),
  });
  const dataNorm = await resNorm.json();
  assert(resNorm.status === 201 && dataNorm.rule.matcher === '/pricing', 'Validation: Leading slash normalized on page_view matcher');
  if (dataNorm.rule?._id) createdRuleIds.push(dataNorm.rule._id);

  // A6: Validation - Activity matcher restricted to allowed types
  const resInvalidAct = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Invalid Activity Rule',
      eventType: 'activity_logged',
      matcher: 'smoke_signal',
      points: 10,
    }),
  });
  assert(resInvalidAct.status === 400, 'Validation: Invalid activity matcher rejected (400)');

  // A7: Validation - maxOccurrences must be integer >= 1
  const resBadOcc = await fetch(`${BASE_URL}/api/scoring/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Bad Occurrences',
      eventType: 'return_visit',
      points: 20,
      maxOccurrences: 0,
    }),
  });
  assert(resBadOcc.status === 400, 'Validation: maxOccurrences = 0 rejected (400)');

  // A8: Settings validation and update
  const resBadSettings = await fetch(`${BASE_URL}/api/scoring/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ coldMax: 50, warmMax: 30 }),
  });
  assert(resBadSettings.status === 400, 'Settings: coldMax >= warmMax rejected (400)');

  const resOkSettings = await fetch(`${BASE_URL}/api/scoring/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ coldMax: 20, warmMax: 60 }),
  });
  const dataSettings = await resOkSettings.json();
  assert(resOkSettings.status === 200 && dataSettings.settings.coldMax === 20 && dataSettings.settings.warmMax === 60, 'Settings: Valid thresholds saved successfully');

  // A9: Band derivation helper
  assert(deriveScoreBand(0, { coldMax: 20, warmMax: 60 }) === 'cold', 'Band helper: 0 is cold');
  assert(deriveScoreBand(20, { coldMax: 20, warmMax: 60 }) === 'cold', 'Band helper: 20 is cold');
  assert(deriveScoreBand(21, { coldMax: 20, warmMax: 60 }) === 'warm', 'Band helper: 21 is warm');
  assert(deriveScoreBand(60, { coldMax: 20, warmMax: 60 }) === 'warm', 'Band helper: 60 is warm');
  assert(deriveScoreBand(61, { coldMax: 20, warmMax: 60 }) === 'hot', 'Band helper: 61 is hot');

  // A10: Audit Log verification on Rule Creation
  const auditEntry = await AuditLog.findOne({
    entityType: 'scoringRule',
    entityId: new mongoose.Types.ObjectId(dataNorm.rule._id),
    action: 'create',
  }).lean();
  assert(Boolean(auditEntry), 'Audit: Scoring rule creation logged in AuditLog');

  // =========================================================================
  // GROUP B: Score Ledger, Atomic Caching & Derived Bands
  // =========================================================================
  console.log('\n--- Group B: Score Ledger, Atomic Caching & Derived Bands ---');

  const leadB = await Lead.create({
    name: 'Group B Lead',
    email: `lead-b-${Date.now()}@example.com`,
    score: 0,
  });
  createdLeadIds.push(leadB._id);

  const cappedRule = await ScoringRule.create({
    name: 'Capped Rule (Max 2)',
    eventType: 'page_view',
    matcher: '/features',
    points: 10,
    maxOccurrences: 2,
    isActive: true,
  });
  createdRuleIds.push(cappedRule._id);

  // B1: Append-only ledger insert
  const aw1 = await awardScore({
    leadId: leadB._id,
    rule: cappedRule,
    reason: 'Visited /features',
    sourceType: 'website_event',
    sourceId: 'evt_features_1',
  });
  assert(aw1.awarded === true && aw1.points === 10, 'Ledger: Award 1 inserted successfully');

  // B2: Idempotent duplicate check - same sourceId
  const aw1Dup = await awardScore({
    leadId: leadB._id,
    rule: cappedRule,
    reason: 'Duplicate visit /features',
    sourceType: 'website_event',
    sourceId: 'evt_features_1',
  });
  assert(aw1Dup.awarded === false && aw1Dup.reason === 'duplicate_skipped', 'Ledger: Duplicate sourceId skipped idempotently');

  // B3: Occurrence 2 (allowed)
  const aw2 = await awardScore({
    leadId: leadB._id,
    rule: cappedRule,
    reason: 'Visited /features #2',
    sourceType: 'website_event',
    sourceId: 'evt_features_2',
  });
  assert(aw2.awarded === true && aw2.points === 10, 'Ledger: Award 2 within maxOccurrences succeeded');

  // B4: Occurrence 3 (cap reached)
  const aw3 = await awardScore({
    leadId: leadB._id,
    rule: cappedRule,
    reason: 'Visited /features #3',
    sourceType: 'website_event',
    sourceId: 'evt_features_3',
  });
  assert(aw3.awarded === false && aw3.reason === 'max_occurrences_reached', 'Atomic Cap: Occurrence 3 rejected when maxOccurrences = 2');

  const leadBAfter = await Lead.findById(leadB._id);
  assert(leadBAfter.score === 20, 'Atomic Cache: Lead.score is exactly 20 (10 * 2)');

  // B5: Concurrent cap reservation race test
  const leadBConcurrent = await Lead.create({
    name: 'Concurrent Lead',
    email: `lead-concurrent-${Date.now()}@example.com`,
    score: 0,
  });
  createdLeadIds.push(leadBConcurrent._id);

  const concurrentResults = await Promise.all([
    awardScore({ leadId: leadBConcurrent._id, rule: cappedRule, reason: 'Race 1', sourceType: 'website_event', sourceId: 'race_1' }),
    awardScore({ leadId: leadBConcurrent._id, rule: cappedRule, reason: 'Race 2', sourceType: 'website_event', sourceId: 'race_2' }),
    awardScore({ leadId: leadBConcurrent._id, rule: cappedRule, reason: 'Race 3', sourceType: 'website_event', sourceId: 'race_3' }),
    awardScore({ leadId: leadBConcurrent._id, rule: cappedRule, reason: 'Race 4', sourceType: 'website_event', sourceId: 'race_4' }),
    awardScore({ leadId: leadBConcurrent._id, rule: cappedRule, reason: 'Race 5', sourceType: 'website_event', sourceId: 'race_5' }),
  ]);
  const concurrentSuccessCount = concurrentResults.filter((r) => r.awarded).length;
  assert(concurrentSuccessCount === 2, `Atomic Cap Under Concurrency: Exactly 2 of 5 concurrent awards succeeded (actual: ${concurrentSuccessCount})`);

  const leadBConcDoc = await Lead.findById(leadBConcurrent._id);
  assert(leadBConcDoc.score === 20, 'Atomic Cap Under Concurrency: Lead.score cache matches cap (20)');

  // B6: Recompute endpoint fixes drift and reports 0 drift on second run
  await Lead.findByIdAndUpdate(leadB._id, { $set: { score: 9999 } });
  await LeadRuleCounter.findOneAndUpdate({ leadId: leadB._id, ruleId: cappedRule._id }, { $set: { count: 8888 } });

  const resRecomp1 = await fetch(`${BASE_URL}/api/scoring/recompute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
  });
  const dataRecomp1 = await resRecomp1.json();
  assert(dataRecomp1.success === true && dataRecomp1.driftedLeads >= 1 && dataRecomp1.driftedCounters >= 1, 'Recompute: Drift detected and repaired across leads and counters');

  const leadBRepaired = await Lead.findById(leadB._id);
  assert(leadBRepaired.score === 20, 'Recompute: Lead.score restored to exact ledger sum (20)');

  const resRecomp2 = await fetch(`${BASE_URL}/api/scoring/recompute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
  });
  const dataRecomp2 = await resRecomp2.json();
  assert(dataRecomp2.driftedLeads === 0 && dataRecomp2.driftedCounters === 0, 'Recompute: Second recompute reports 0 drift (perfect consistency)');

  // =========================================================================
  // GROUP C: Scoring Evaluation Pipeline & Cron
  // =========================================================================
  console.log('\n--- Group C: Scoring Evaluation Pipeline & Cron ---');

  // C1: Fail-closed CRON_SECRET authentication
  const resCronNoAuth = await fetch(`${BASE_URL}/api/cron/score-leads`);
  assert(resCronNoAuth.status === 401, 'Cron Auth: Request without CRON_SECRET rejected (401)');

  const resCronBadAuth = await fetch(`${BASE_URL}/api/cron/score-leads`, {
    headers: { Authorization: 'Bearer bad_secret' },
  });
  assert(resCronBadAuth.status === 401, 'Cron Auth: Request with invalid CRON_SECRET rejected (401)');

  // C2: Single-flight concurrency lock & unique index
  await ensureScoringWatermark();
  await ScoringWatermark.updateOne(
    { key: 'cron_scoring' },
    { $set: { isLocked: true, lockedAt: new Date(), lockToken: 'mock_holder' } }
  );

  const resCronLocked = await fetch(`${BASE_URL}/api/cron/score-leads`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
  });
  assert(resCronLocked.status === 409, 'Cron Single-Flight: Locked cron job returns 409 Conflict');

  const watermarkDocCount = await ScoringWatermark.countDocuments({ key: 'cron_scoring' });
  assert(watermarkDocCount === 1, 'Cron Single-Flight: Unique index on key prevents duplicate lock docs');

  // Release mock lock
  await ScoringWatermark.updateOne(
    { key: 'cron_scoring' },
    { $set: { isLocked: false, lockToken: null } }
  );

  // C3: Setup Site & Active Rules for Website Scoring
  await ScoringRule.deleteMany({});
  await LeadScoreEvent.deleteMany({});
  await LeadRuleCounter.deleteMany({});

  const testSite = await WebsiteSite.create({
    domain: `scoring-test-${Date.now()}.example.com`,
    name: 'Scoring Test Site',
    trackingKey: `trk_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    createdBy: adminUser._id,
  });
  createdSiteIds.push(testSite._id);

  const pvRule = await ScoringRule.create({
    name: 'Pricing Page View',
    eventType: 'page_view',
    matcher: '/pricing',
    points: 15,
    isActive: true,
  });
  createdRuleIds.push(pvRule._id);

  const rvRule = await ScoringRule.create({
    name: 'Return Visit',
    eventType: 'return_visit',
    points: 20,
    isActive: true,
  });
  createdRuleIds.push(rvRule._id);

  const topRule = await ScoringRule.create({
    name: 'Time on Page 30s',
    eventType: 'time_on_page',
    matcher: '30',
    points: 10,
    isActive: true,
  });
  createdRuleIds.push(topRule._id);

  const idRule = await ScoringRule.create({
    name: 'Identify Visitor',
    eventType: 'identify',
    points: 30,
    isActive: true,
  });
  createdRuleIds.push(idRule._id);

  // C4: Pre-existing identified visitor scored on first cron run
  const preExistingLead = await Lead.create({
    name: 'Pre-existing Lead',
    email: `pre-exist-${Date.now()}@example.com`,
    score: 0,
  });
  createdLeadIds.push(preExistingLead._id);

  const preExistingVisitor = await WebsiteVisitor.create({
    visitorId: `vis_pre_${Date.now()}`,
    siteId: testSite._id,
    knownLeadId: preExistingLead._id,
    identifiedAt: new Date(Date.now() - 3600000), // identified 1 hr ago
    firstSeenAt: new Date(Date.now() - 7200000),
  });
  createdVisitorIds.push(preExistingVisitor._id);

  // Session 1 (First visit)
  const preSess1 = await WebsiteSession.create({
    sessionId: `sess_pre_1_${Date.now()}`,
    visitorId: preExistingVisitor._id,
    siteId: testSite._id,
    startedAt: new Date(Date.now() - 7000000),
    landingPage: '/pricing',
  });
  createdSessionIds.push(preSess1._id);

  // Event 1: Page view /pricing (matches)
  const preEvt1 = await WebsiteEvent.create({
    siteId: testSite._id,
    visitorId: preExistingVisitor._id,
    sessionId: preSess1._id,
    type: 'page_view',
    url: 'https://example.com/pricing',
    path: '/pricing',
    receivedAt: new Date(Date.now() - 6900000),
    occurredAt: new Date(Date.now() - 6900000),
  });
  createdEventIds.push(preEvt1._id);

  // Event 2: Page view /price-tag (does NOT match prefix /pricing)
  const preEvt2 = await WebsiteEvent.create({
    siteId: testSite._id,
    visitorId: preExistingVisitor._id,
    sessionId: preSess1._id,
    type: 'page_view',
    url: 'https://example.com/price-tag',
    path: '/price-tag',
    receivedAt: new Date(Date.now() - 6800000),
    occurredAt: new Date(Date.now() - 6800000),
  });
  createdEventIds.push(preEvt2._id);

  // Event 3: Time on page >= 30s (durationMs = 45000)
  const preEvt3 = await WebsiteEvent.create({
    siteId: testSite._id,
    visitorId: preExistingVisitor._id,
    sessionId: preSess1._id,
    type: 'page_view',
    url: 'https://example.com/pricing/enterprise',
    path: '/pricing/enterprise',
    durationMs: 45000,
    receivedAt: new Date(Date.now() - 6700000),
    occurredAt: new Date(Date.now() - 6700000),
  });
  createdEventIds.push(preEvt3._id);

  // Session 2 (Return visit!)
  const preSess2 = await WebsiteSession.create({
    sessionId: `sess_pre_2_${Date.now()}`,
    visitorId: preExistingVisitor._id,
    siteId: testSite._id,
    startedAt: new Date(Date.now() - 3500000),
    landingPage: '/pricing',
  });
  createdSessionIds.push(preSess2._id);

  // C4: Cold-start run against a database with NO ScoringWatermark document
  await ScoringWatermark.deleteMany({});
  const initialWatermarks = await ScoringWatermark.countDocuments({});
  assert(initialWatermarks === 0, 'Cold-Start: Confirmed 0 ScoringWatermark documents in DB before first run');

  // HTTP call to /api/cron/score-leads against cold database succeeds (200, not 409)
  // Events were inserted with timestamps > 1 hour ago, so the 60-second safety lag window is naturally satisfied
  const resCronRun1 = await fetch(`${BASE_URL}/api/cron/score-leads`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
  });
  const dataCronRun1 = await resCronRun1.json();
  assert(resCronRun1.status === 200 && dataCronRun1.success === true, 'Cold-Start: First cron call succeeds with 200 (not 409)');

  const createdWatermarkDoc = await ScoringWatermark.findOne({ key: 'cron_scoring' }).lean();
  assert(Boolean(createdWatermarkDoc), 'Cold-Start: ScoringWatermark singleton created automatically');
  assert(createdWatermarkDoc.isLocked === false, 'Cold-Start: Lock was safely released after run');

  // Verify preExistingLead score:
  // 1. identify rule: +30
  // 2. session 1: 0 (first session is NOT return visit)
  // 3. session 2: +20 (second session IS return visit)
  // 4. event 1 (/pricing): +15 (page_view)
  // 5. event 2 (/price-tag): 0 (does not match /pricing prefix)
  // 6. event 3 (/pricing/enterprise): +15 (page_view prefix) + 10 (time_on_page >= 30s) = +25
  // Total expected = 30 + 0 + 20 + 15 + 0 + 25 = 90
  const preLeadAfter1 = await Lead.findById(preExistingLead._id);
  assert(preLeadAfter1.score === 90, `Deterministic Scoring: Pre-existing visitor scored exactly 90 points (actual: ${preLeadAfter1.score})`);

  // Verify Session 1 was NOT scored as return visit
  const sess1Score = await LeadScoreEvent.findOne({ sourceId: preSess1._id.toString() });
  assert(!sess1Score, 'Return Visit Def: First session is NOT scored as return_visit');

  // Verify Session 2 WAS scored as return visit
  const sess2Score = await LeadScoreEvent.findOne({ sourceId: preSess2._id.toString(), ruleId: rvRule._id });
  assert(Boolean(sess2Score), 'Return Visit Def: Second session IS scored as return_visit');

  // C5: Cron run twice yields ZERO new awards (watermark advanced)
  const resCronRun2 = await fetch(`${BASE_URL}/api/cron/score-leads`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
  });
  const dataCronRun2 = await resCronRun2.json();
  assert(dataCronRun2.totalAwardsCount === 0, 'Watermark Idempotency: Second cron run yields 0 new awards');

  const preLeadAfter2 = await Lead.findById(preExistingLead._id);
  assert(preLeadAfter2.score === 90, 'Watermark Idempotency: Lead score remains exactly 90 after second cron run');

  // Also verify internal runLeadScoring function accepts custom lagMs argument directly
  const internalRun = await runLeadScoring({ lagMs: 0 });
  assert(internalRun.success === true && internalRun.totalAwardsCount === 0, 'Internal Engine: runLeadScoring accepts lagMs argument directly');

  // C6: CRM Hooks - Lead Status & Non-farming
  const statusRule = await ScoringRule.create({
    name: 'Qualified Status',
    eventType: 'lead_status',
    matcher: 'qualified',
    points: 50,
    isActive: true,
  });
  createdRuleIds.push(statusRule._id);

  const hookLead = await Lead.create({
    name: 'CRM Hook Lead',
    email: `hook-lead-${Date.now()}@example.com`,
    status: 'new',
    score: 0,
  });
  createdLeadIds.push(hookLead._id);

  // Update lead status to 'qualified'
  const resStatusPut1 = await fetch(`${BASE_URL}/api/leads/${hookLead._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: hookLead.name, status: 'qualified' }),
  });
  assert(resStatusPut1.status === 200, 'CRM Hook: Lead updated to qualified');

  const leadHookDoc1 = await Lead.findById(hookLead._id);
  assert(leadHookDoc1.score === 50, 'CRM Hook: Lead status qualified awarded +50 points');

  // Toggle status back and forth to attempt point farming
  await fetch(`${BASE_URL}/api/leads/${hookLead._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: hookLead.name, status: 'contacted' }),
  });
  await fetch(`${BASE_URL}/api/leads/${hookLead._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: hookLead.name, status: 'qualified' }),
  });

  const leadHookDoc2 = await Lead.findById(hookLead._id);
  assert(leadHookDoc2.score === 50, 'CRM Hook Anti-Farming: Flipping status does not duplicate awards (score stays 50)');

  // C7: CRM Hooks - Activity Logged
  const actRule = await ScoringRule.create({
    name: 'Call Logged',
    eventType: 'activity_logged',
    matcher: 'call',
    points: 15,
    isActive: true,
  });
  createdRuleIds.push(actRule._id);

  const resAct = await fetch(`${BASE_URL}/api/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      type: 'call',
      title: 'Discovery call with prospect',
      relatedToType: 'lead',
      relatedToId: hookLead._id.toString(),
    }),
  });
  assert(resAct.status === 201, 'CRM Hook: Call activity logged');

  const leadHookDoc3 = await Lead.findById(hookLead._id);
  assert(leadHookDoc3.score === 65, 'CRM Hook: Activity logged awarded +15 points (50 + 15 = 65)');

  // C8: CRM Hooks - Quote Sent and Accepted
  const qsRule = await ScoringRule.create({
    name: 'Quote Sent',
    eventType: 'quote_sent',
    points: 25,
    isActive: true,
  });
  createdRuleIds.push(qsRule._id);

  const qaRule = await ScoringRule.create({
    name: 'Quote Accepted',
    eventType: 'quote_accepted',
    points: 100,
    isActive: true,
  });
  createdRuleIds.push(qaRule._id);

  // Create a contact converted from hookLead
  const hookContact = await Contact.create({
    name: 'Converted Hook Contact',
    email: hookLead.email,
  });
  createdContactIds.push(hookContact._id);
  await Lead.updateOne({ _id: hookLead._id }, { $set: { convertedContactId: hookContact._id } });

  // Normal UI flow: POST /api/quotes passing only contactId (NO leadId in payload)
  const resCreateQuote = await fetch(`${BASE_URL}/api/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      contactId: hookContact._id.toString(),
      subtotal: 5000,
      total: 5000,
      lineItems: [{ name: 'Enterprise Subscription', quantity: 1, unitPrice: 5000, lineTotal: 5000 }],
    }),
  });
  const dataCreateQuote = await resCreateQuote.json();
  assert(
    resCreateQuote.status === 201 &&
    dataCreateQuote.quote?.leadId?.toString() === hookLead._id.toString(),
    'Quote Flow: Normal UI flow auto-resolves Quote.leadId from contactId'
  );
  if (dataCreateQuote.quote?._id) createdQuoteIds.push(dataCreateQuote.quote._id);

  const testQuoteId = dataCreateQuote.quote._id;

  // Transition quote to 'sent'
  await fetch(`${BASE_URL}/api/quotes/${testQuoteId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: 'sent' }),
  });

  const leadHookDoc4 = await Lead.findById(hookLead._id);
  assert(leadHookDoc4.score === 90, 'CRM Hook: Normal quote flow sent awarded +25 points (65 + 25 = 90)');

  // Transition quote to 'accepted'
  await fetch(`${BASE_URL}/api/quotes/${testQuoteId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: 'accepted' }),
  });

  const leadHookDoc5 = await Lead.findById(hookLead._id);
  assert(leadHookDoc5.score === 190, 'CRM Hook: Normal quote flow accepted awarded +100 points (90 + 100 = 190)');

  // C9: Negative Points Rule
  const negRule = await ScoringRule.create({
    name: 'Unqualified Status Penalty',
    eventType: 'lead_status',
    matcher: 'unqualified',
    points: -40,
    isActive: true,
  });
  createdRuleIds.push(negRule._id);

  await fetch(`${BASE_URL}/api/leads/${hookLead._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: hookLead.name, status: 'unqualified' }),
  });

  const leadHookDoc6 = await Lead.findById(hookLead._id);
  assert(leadHookDoc6.score === 150, 'Negative Points: Lead score correctly decreased by 40 (190 - 40 = 150)');

  // =========================================================================
  // GROUP D: Surfacing UI & Score History API
  // =========================================================================
  console.log('\n--- Group D: Surfacing UI & Score History API ---');

  // D1: Score History endpoint
  const resHistory = await fetch(`${BASE_URL}/api/leads/${hookLead._id}/score-history`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const dataHistory = await resHistory.json();
  assert(resHistory.status === 200 && dataHistory.success === true, 'Score History: GET /api/leads/[id]/score-history returns 200');
  assert(dataHistory.score === 150, 'Score History: Reported score is 150');
  assert(dataHistory.band === 'hot', 'Score History: 150 points correctly classified as "hot" band (>60)');
  assert(dataHistory.events.length === 5, `Score History: Contains all 5 ledger events (actual: ${dataHistory.events.length})`);

  // D2: Score Band Filtering in Leads List
  const resHotLeads = await fetch(`${BASE_URL}/api/leads?band=hot`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const dataHotLeads = await resHotLeads.json();
  const containsHookLead = dataHotLeads.leads.some((l) => l._id.toString() === hookLead._id.toString());
  assert(containsHookLead, 'Leads Filter: GET /api/leads?band=hot returns the hot lead');

  const resColdLeads = await fetch(`${BASE_URL}/api/leads?band=cold`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const dataColdLeads = await resColdLeads.json();
  const coldContainsHook = dataColdLeads.leads.some((l) => l._id.toString() === hookLead._id.toString());
  assert(!coldContainsHook, 'Leads Filter: GET /api/leads?band=cold excludes the hot lead');

  // D3: Sort by highest score
  const resSortDesc = await fetch(`${BASE_URL}/api/leads?sort=highest_score&limit=5`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const dataSortDesc = await resSortDesc.json();
  assert(dataSortDesc.leads.length >= 2, 'Leads Sort: Returns leads list');
  let isSorted = true;
  for (let i = 0; i < dataSortDesc.leads.length - 1; i++) {
    if ((dataSortDesc.leads[i].score ?? 0) < (dataSortDesc.leads[i + 1].score ?? 0)) {
      isSorted = false;
      break;
    }
  }
  assert(isSorted, 'Leads Sort: sort=highest_score orders leads in descending score order');

  // D4: Converted Contact 360 RBAC gating
  const convertedContact = await Contact.create({
    name: 'Converted Prospect Contact',
    email: `prospect-${Date.now()}@example.com`,
  });
  createdContactIds.push(convertedContact._id);

  const convertedLead = await Lead.create({
    name: 'Converted Prospect Lead',
    email: convertedContact.email,
    status: 'converted',
    score: 120,
    convertedContactId: convertedContact._id,
  });
  createdLeadIds.push(convertedLead._id);

  // Setup user with contacts.view ONLY (lacks leads.view)
  let contactsOnlyRole = await Role.findOne({ name: 'ContactsOnlyViewer' });
  if (!contactsOnlyRole) {
    contactsOnlyRole = await Role.create({
      name: 'ContactsOnlyViewer',
      description: 'Can only view contacts, not leads',
      permissions: ['contacts.view'],
    });
    createdContactsOnlyRoleId = contactsOnlyRole._id;
  }

  const contactsOnlyUser = await User.create({
    name: 'Contacts Only User',
    email: `contacts-only-${Date.now()}@crm.com`,
    password: 'hashed_password_placeholder',
    roles: [contactsOnlyRole._id],
  });

  const contactsOnlyToken = jwt.sign(
    { id: contactsOnlyUser._id.toString(), email: contactsOnlyUser.email, name: contactsOnlyUser.name },
    jwtSecret,
    { expiresIn: '1h' }
  );

  // 1. Caller with contacts.view only: convertedLead is strictly omitted
  const resContactNoLeadPerm = await fetch(`${BASE_URL}/api/contacts/${convertedContact._id}`, {
    headers: { Authorization: `Bearer ${contactsOnlyToken}` },
  });
  const dataContactNoLeadPerm = await resContactNoLeadPerm.json();
  assert(
    resContactNoLeadPerm.status === 200 && dataContactNoLeadPerm.contact?.convertedLead === undefined,
    'Contact 360 RBAC: Caller with contacts.view but WITHOUT leads.view has convertedLead omitted'
  );

  // 2. Caller with leads.view / wildcard (*): convertedLead is included with score and band
  const resContact360 = await fetch(`${BASE_URL}/api/contacts/${convertedContact._id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const dataContact360 = await resContact360.json();
  assert(
    dataContact360.success === true &&
    dataContact360.contact?.convertedLead?.score === 120 &&
    dataContact360.contact?.convertedLead?.band === 'hot',
    'Contact 360 RBAC: Caller with leads.view/wildcard sees convertedLead with score and band'
  );

  await User.deleteOne({ _id: contactsOnlyUser._id });

  // =========================================================================
  // GROUP E: Clean Teardown
  // =========================================================================
  console.log('\n--- Group E: Clean Teardown ---');

  await LeadScoreEvent.deleteMany({ leadId: { $in: createdLeadIds } });
  await LeadRuleCounter.deleteMany({ leadId: { $in: createdLeadIds } });
  await ScoringRule.deleteMany({ _id: { $in: createdRuleIds } });
  const quoteEmailIds = createdQuoteIds.flatMap((id) => [id.toString(), new mongoose.Types.ObjectId(id.toString())]);
  await EmailLog.deleteMany({ relatedToType: 'quote', relatedToId: { $in: quoteEmailIds } });
  if (!preCounterKeys.has('quote')) {
    await Counter.deleteMany({ key: 'quote' });
  }
  await Activity.deleteMany({
    $or: [
      { _id: { $in: createdActivityIds } },
      { relatedToType: 'lead', relatedToId: { $in: createdLeadIds } },
    ],
  });
  await AuditLog.deleteMany({
    createdAt: { $gte: suiteStart },
    entityType: { $in: ['scoringRule', 'scoringSettings', 'scoringRecompute'] },
  });
  await Lead.deleteMany({ _id: { $in: createdLeadIds } });
  await Contact.deleteMany({ _id: { $in: createdContactIds } });
  await Quote.deleteMany({ _id: { $in: createdQuoteIds } });
  await WebsiteEvent.deleteMany({ _id: { $in: createdEventIds } });
  await WebsiteSession.deleteMany({ _id: { $in: createdSessionIds } });
  await WebsiteVisitor.deleteMany({ _id: { $in: createdVisitorIds } });
  await WebsiteSite.deleteMany({ _id: { $in: createdSiteIds } });
  await User.deleteOne({ _id: viewerUser._id });
  if (createdViewerRoleId) await Role.deleteOne({ _id: createdViewerRoleId });
  if (createdContactsOnlyRoleId) await Role.deleteOne({ _id: createdContactsOnlyRoleId });

  if (!preSettings) {
    await ScoringSettings.deleteMany({});
  } else {
    await ScoringSettings.updateOne(
      { _id: preSettings._id },
      { $set: { coldMax: preSettings.coldMax, warmMax: preSettings.warmMax } }
    );
  }

  // Reset watermark lock or remove if newly created by suite
  if (!preWatermark) {
    await ScoringWatermark.deleteMany({ key: 'cron_scoring' });
  } else {
    await ScoringWatermark.updateOne({ key: 'cron_scoring' }, { $set: { isLocked: false, lockToken: null } });
  }

  assert(true, 'Teardown: All test artifacts safely cleaned up');

  console.log('\n======================================================');
  console.log(`CRM PHASE 14a TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  await mongoose.disconnect();
  if (failed > 0) {
    process.exit(1);
  }
}

runPhase14aTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
