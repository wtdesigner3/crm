/**
 * CRM Phase 13d: Conversion Funnels Test Suite
 *
 * Verifies:
 * Group A: Funnel Definition Model, Schemas, & Indexes (Compound Index on WebsiteEvent, Min 2 Steps, Valid Types)
 * Group B: RBAC Permissions & Funnel CRUD APIs (/api/funnels & /api/funnels/[id])
 * Group C: Path Matching Engine (Starts-With Literal Prefix Matching, Metacharacter Escaping, Safe Root Handling)
 * Group D: Multi-Step Calculation Engine & Progression Math (Cohort Intersection, Step %, Overall %, Drop-Off Counts)
 * Group E: Edge Cases & Zero-Data Safety (No Zero-Division Errors, NaN Guards, Proper Cleanup)
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';
import Funnel from '../src/models/Funnel.js';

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

async function runPhase13dTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 13d: CONVERSION FUNNELS TEST SUITE');
  console.log('======================================================\n');

  const baseUrl = TEST_BASE_URL;
  const createdRoleIds = [];
  const createdUserIds = [];
  const createdSiteIds = [];
  const createdVisitorIds = [];
  const createdSessionIds = [];
  const createdEventIds = [];
  const createdLeadIds = [];
  const createdPipelineIds = [];
  const createdDealIds = [];
  const createdFunnelIds = [];

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl, requireHttpServer: true });
    const jwtSecret = process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026';

    // -----------------------------------------------------------------
    // SETUP: Test Roles & Users
    // -----------------------------------------------------------------
    const manageRole = await Role.create({
      name: `P13d_ManageRole_${Date.now()}`,
      description: 'Manage permissions for Phase 13d',
      permissions: ['websiteIntelligence.view', 'websiteIntelligence.manage'],
    });
    createdRoleIds.push(manageRole._id);

    const viewOnlyRole = await Role.create({
      name: `P13d_ViewRole_${Date.now()}`,
      description: 'View only role for Phase 13d',
      permissions: ['websiteIntelligence.view'],
    });
    createdRoleIds.push(viewOnlyRole._id);

    const noPermRole = await Role.create({
      name: `P13d_NoPermRole_${Date.now()}`,
      description: 'No permissions role for Phase 13d',
      permissions: ['contacts.view'],
    });
    createdRoleIds.push(noPermRole._id);

    const managerUser = await User.create({
      name: 'P13d Manager',
      email: `manager_${Date.now()}@funnels.test`,
      password: 'password123',
      roles: [manageRole._id],
      status: 'active',
    });
    createdUserIds.push(managerUser._id);
    const managerToken = jwt.sign(
      { id: managerUser._id.toString(), userId: managerUser._id.toString(), email: managerUser.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const viewerUser = await User.create({
      name: 'P13d Viewer',
      email: `viewer_${Date.now()}@funnels.test`,
      password: 'password123',
      roles: [viewOnlyRole._id],
      status: 'active',
    });
    createdUserIds.push(viewerUser._id);
    const viewerToken = jwt.sign(
      { id: viewerUser._id.toString(), userId: viewerUser._id.toString(), email: viewerUser.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const restrictedUser = await User.create({
      name: 'P13d Restricted',
      email: `restricted_${Date.now()}@funnels.test`,
      password: 'password123',
      roles: [noPermRole._id],
      status: 'active',
    });
    createdUserIds.push(restrictedUser._id);
    const restrictedToken = jwt.sign(
      { id: restrictedUser._id.toString(), userId: restrictedUser._id.toString(), email: restrictedUser.email },
      jwtSecret,
      { expiresIn: '1h' }
    );

    // =================================================================
    // GROUP A: Model & Schema Validation
    // =================================================================
    console.log('\n--- Group A: Model & Schema Validation ---');

    // 1. Compound index on WebsiteEvent { siteId: 1, path: 1, occurredAt: -1 }
    const eventIndexes = await WebsiteEvent.collection.indexes();
    const hasCompoundPathIndex = eventIndexes.some((idx) => {
      const keys = Object.keys(idx.key);
      return keys.includes('siteId') && keys.includes('path') && keys.includes('occurredAt');
    });
    assert(hasCompoundPathIndex, 'WebsiteEvent has compound index on { siteId: 1, path: 1, occurredAt: -1 }');

    // 2. Minimum 2 steps validation in Funnel schema
    let validationFailedAsExpected = false;
    try {
      const invalidFunnel = new Funnel({
        name: 'Single Step Invalid Funnel',
        steps: [{ stepOrder: 1, type: 'page_view', path: '/home' }],
        createdBy: managerUser._id,
      });
      await invalidFunnel.validate();
    } catch (e) {
      validationFailedAsExpected = true;
    }
    assert(validationFailedAsExpected, 'Funnel model rejects definitions with fewer than 2 steps');

    // 3. Step type enum validation
    let badTypeRejected = false;
    try {
      const invalidTypeFunnel = new Funnel({
        name: 'Bad Type Funnel',
        steps: [
          { stepOrder: 1, type: 'page_view', path: '/home' },
          { stepOrder: 2, type: 'invalid_step_type' },
        ],
        createdBy: managerUser._id,
      });
      await invalidTypeFunnel.validate();
    } catch (e) {
      badTypeRejected = true;
    }
    assert(badTypeRejected, 'Funnel model rejects invalid step types not in allowed enum');

    // =================================================================
    // GROUP B: RBAC & Funnel CRUD APIs
    // =================================================================
    console.log('\n--- Group B: RBAC & Funnel CRUD APIs ---');

    // 1. Unauthenticated request to /api/funnels returns 401
    const unauthRes = await fetch(`${baseUrl}/api/funnels`);
    assert(unauthRes.status === 401, 'Unauthenticated GET /api/funnels returns 401 Unauthorized');

    // 2. Restricted user without websiteIntelligence.view returns 403
    const restrictedRes = await fetch(`${baseUrl}/api/funnels`, {
      headers: { Authorization: `Bearer ${restrictedToken}` },
    });
    assert(restrictedRes.status === 403, 'Restricted user GET /api/funnels returns 403 Forbidden');

    // 3. Viewer user without websiteIntelligence.manage returns 403 on POST
    const viewerPostRes = await fetch(`${baseUrl}/api/funnels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({
        name: 'Viewer Funnel Attempt',
        steps: [
          { stepOrder: 1, type: 'page_view', path: '/one' },
          { stepOrder: 2, type: 'page_view', path: '/two' },
        ],
      }),
    });
    assert(viewerPostRes.status === 403, 'Viewer POST /api/funnels returns 403 Forbidden');

    // 4. Manager can create a funnel (POST /api/funnels)
    const createRes = await fetch(`${baseUrl}/api/funnels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        name: 'E2E Test Funnel',
        description: 'Multi-step visitor to deal funnel',
        steps: [
          { stepOrder: 1, type: 'page_view', path: 'pricing', label: 'Pricing Page' }, // path without leading /
          { stepOrder: 2, type: 'page_view', path: '/signup', label: 'Signup Page' },
          { stepOrder: 3, type: 'lead_created', label: 'Lead Created' },
          { stepOrder: 4, type: 'lead_status', status: 'qualified', label: 'Lead Qualified' },
          { stepOrder: 5, type: 'deal_won', label: 'Deal Won' },
        ],
      }),
    });
    const createJson = await createRes.json();
    assert(createRes.status === 201 && createJson.success, 'Manager can create a valid funnel (201 Created)');
    assert(
      createJson.data?.steps?.[0]?.matcher === '/pricing' || createJson.data?.steps?.[0]?.path === '/pricing',
      'Path prefix without leading slash is automatically normalized'
    );
    const funnelId = createJson.data?._id;
    createdFunnelIds.push(funnelId);

    // 5. Viewer can read the funnel (GET /api/funnels/[id])
    const getRes = await fetch(`${baseUrl}/api/funnels/${funnelId}`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    const getJson = await getRes.json();
    assert(getRes.status === 200 && getJson.data.name === 'E2E Test Funnel', 'Viewer can read funnel details (GET /api/funnels/[id])');

    // 6. Manager can update the funnel (PUT /api/funnels/[id])
    const putRes = await fetch(`${baseUrl}/api/funnels/${funnelId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        name: 'Updated E2E Funnel Name',
        description: 'Updated description',
      }),
    });
    const putJson = await putRes.json();
    assert(putRes.status === 200 && putJson.data.name === 'Updated E2E Funnel Name', 'Manager can update funnel (PUT /api/funnels/[id])');

    // =================================================================
    // GROUP C: Path Matching Safety (Literal Prefix Matching)
    // =================================================================
    console.log('\n--- Group C: Path Matching Engine & ReDoS Safety ---');

    // Test tracked property
    const testSite = await WebsiteSite.create({
      name: `P13d Test Site ${Date.now()}`,
      domain: `site-${Date.now()}.funneltest.com`,
      trackingKey: `crm_site_p13d_${Date.now()}`,
      isActive: true,
      createdBy: managerUser._id,
    });
    createdSiteIds.push(testSite._id);

    // Seed test visitor for literal matching test
    const regexSafeVisitor = await WebsiteVisitor.create({
      siteId: testSite._id,
      visitorId: `vis_regex_test_${Date.now()}`,
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
    });
    createdVisitorIds.push(regexSafeVisitor._id);

    const regexSafeSession = await WebsiteSession.create({
      siteId: testSite._id,
      visitorId: regexSafeVisitor._id,
      sessionId: `sess_regex_${Date.now()}`,
      landingPage: '/app+v2(beta)',
      startedAt: new Date(),
      lastActivityAt: new Date(),
    });
    createdSessionIds.push(regexSafeSession._id);

    // Event 1: literal path with metacharacters
    const specialEvent = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: regexSafeVisitor._id,
      sessionId: regexSafeSession._id,
      type: 'page_view',
      url: `https://${testSite.domain}/app+v2(beta)/pricing`,
      path: '/app+v2(beta)/pricing',
      title: 'Pricing Beta',
      occurredAt: new Date(),
    });
    createdEventIds.push(specialEvent._id);

    // Create a funnel matching the special prefix literal
    const specialFunnel = await Funnel.create({
      name: 'Special Regex Characters Funnel',
      siteId: testSite._id,
      steps: [
        { order: 0, type: 'page_view', matcher: '/app+v2(beta)', label: 'Beta App' },
        { order: 1, type: 'lead_created', label: 'Lead' },
      ],
      createdBy: managerUser._id,
    });
    createdFunnelIds.push(specialFunnel._id);

    const specialReportRes = await fetch(`${baseUrl}/api/funnels/${specialFunnel._id}/report?days=30`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    const specialReportJson = await specialReportRes.json();
    assert(
      specialReportRes.status === 200 && specialReportJson.data.steps[0].count === 1,
      'Paths with special regex metacharacters (+, (, )) match safely as literal prefixes without crashing'
    );

    // =================================================================
    // GROUP D: Multi-Step Calculation Engine & Hand-Counted Math
    // =================================================================
    console.log('\n--- Group D: Multi-Step Cohort Calculation & Drop-Off Math ---');

    // Create a 5-step test pipeline with PipelineStage documents
    const testPipeline = await Pipeline.create({
      name: `P13d Funnel Pipeline ${Date.now()}`,
      isDefault: false,
    });
    createdPipelineIds.push(testPipeline._id);

    const prospectStage = await PipelineStage.create({
      pipelineId: testPipeline._id,
      name: 'Prospect',
      order: 1,
      probability: 10,
      isWon: false,
      isLost: false,
    });
    const wonStage = await PipelineStage.create({
      pipelineId: testPipeline._id,
      name: 'Closed Won',
      order: 2,
      probability: 100,
      isWon: true,
      isLost: false,
    });
    const wonStageId = wonStage._id;

    // We will seed 4 distinct visitors:
    // Visitor A: Reaches ALL 5 steps (/pricing -> /signup -> lead -> qualified -> won)
    // Visitor B: Reaches Steps 1-4 (/pricing -> /signup -> lead -> qualified) -> Drops at Step 5
    // Visitor C: Reaches Steps 1-3 (/pricing -> /signup -> lead [contacted]) -> Drops at Step 4
    // Visitor D: Reaches Step 1 only (/pricing) -> Drops at Step 2

    const now = new Date();

    // Visitor A (Full conversion)
    const visA = await WebsiteVisitor.create({
      siteId: testSite._id,
      visitorId: `vis_A_${Date.now()}`,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    createdVisitorIds.push(visA._id);
    const sessA = await WebsiteSession.create({
      siteId: testSite._id,
      visitorId: visA._id,
      sessionId: `sess_A_${Date.now()}`,
      landingPage: '/pricing',
      startedAt: now,
      lastActivityAt: now,
    });
    createdSessionIds.push(sessA._id);

    const evA1 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visA._id,
      sessionId: sessA._id,
      type: 'page_view',
      url: `https://${testSite.domain}/pricing`,
      path: '/pricing',
      occurredAt: new Date(now.getTime() - 50000),
    });
    const evA2 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visA._id,
      sessionId: sessA._id,
      type: 'page_view',
      url: `https://${testSite.domain}/signup/enterprise`,
      path: '/signup/enterprise',
      occurredAt: new Date(now.getTime() - 40000),
    });
    createdEventIds.push(evA1._id, evA2._id);

    const leadA = await Lead.create({
      name: 'Alice Funnel',
      email: `alice_${Date.now()}@funnels.test`,
      status: 'qualified',
      source: 'website',
    });
    createdLeadIds.push(leadA._id);
    visA.knownLeadId = leadA._id;
    await visA.save();

    const dealA = await Deal.create({
      title: 'Deal Alice Enterprise',
      pipelineId: testPipeline._id,
      stageId: wonStageId,
      value: 10000,
    });
    createdDealIds.push(dealA._id);
    leadA.convertedDealId = dealA._id;
    await leadA.save();

    // Visitor B (Drops at Step 5)
    const visB = await WebsiteVisitor.create({
      siteId: testSite._id,
      visitorId: `vis_B_${Date.now()}`,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    createdVisitorIds.push(visB._id);
    const sessB = await WebsiteSession.create({
      siteId: testSite._id,
      visitorId: visB._id,
      sessionId: `sess_B_${Date.now()}`,
      landingPage: '/pricing',
      startedAt: now,
      lastActivityAt: now,
    });
    createdSessionIds.push(sessB._id);

    const evB1 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visB._id,
      sessionId: sessB._id,
      type: 'page_view',
      url: `https://${testSite.domain}/pricing`,
      path: '/pricing',
      occurredAt: new Date(now.getTime() - 50000),
    });
    const evB2 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visB._id,
      sessionId: sessB._id,
      type: 'page_view',
      url: `https://${testSite.domain}/signup`,
      path: '/signup',
      occurredAt: new Date(now.getTime() - 40000),
    });
    createdEventIds.push(evB1._id, evB2._id);

    const leadB = await Lead.create({
      name: 'Bob Funnel',
      email: `bob_${Date.now()}@funnels.test`,
      status: 'qualified',
      source: 'website',
    });
    createdLeadIds.push(leadB._id);
    visB.knownLeadId = leadB._id;
    await visB.save();

    // Visitor C (Drops at Step 4, status is 'contacted' not 'qualified')
    const visC = await WebsiteVisitor.create({
      siteId: testSite._id,
      visitorId: `vis_C_${Date.now()}`,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    createdVisitorIds.push(visC._id);
    const sessC = await WebsiteSession.create({
      siteId: testSite._id,
      visitorId: visC._id,
      sessionId: `sess_C_${Date.now()}`,
      landingPage: '/pricing',
      startedAt: now,
      lastActivityAt: now,
    });
    createdSessionIds.push(sessC._id);

    const evC1 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visC._id,
      sessionId: sessC._id,
      type: 'page_view',
      url: `https://${testSite.domain}/pricing/compare`,
      path: '/pricing/compare',
      occurredAt: new Date(now.getTime() - 50000),
    });
    const evC2 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visC._id,
      sessionId: sessC._id,
      type: 'page_view',
      url: `https://${testSite.domain}/signup`,
      path: '/signup',
      occurredAt: new Date(now.getTime() - 40000),
    });
    createdEventIds.push(evC1._id, evC2._id);

    const leadC = await Lead.create({
      name: 'Charlie Funnel',
      email: `charlie_${Date.now()}@funnels.test`,
      status: 'contacted',
      source: 'website',
    });
    createdLeadIds.push(leadC._id);
    visC.knownLeadId = leadC._id;
    await visC.save();

    // Visitor D: Reaches Steps 1 & 2 (/pricing -> /signup) -> Drops at Step 3 (not identified as lead)
    const visD = await WebsiteVisitor.create({
      siteId: testSite._id,
      visitorId: `vis_D_${Date.now()}`,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    createdVisitorIds.push(visD._id);
    const sessD = await WebsiteSession.create({
      siteId: testSite._id,
      visitorId: visD._id,
      sessionId: `sess_D_${Date.now()}`,
      landingPage: '/pricing',
      startedAt: now,
      lastActivityAt: now,
    });
    createdSessionIds.push(sessD._id);

    const evD1 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visD._id,
      sessionId: sessD._id,
      type: 'page_view',
      url: `https://${testSite.domain}/pricing`,
      path: '/pricing',
      occurredAt: new Date(now.getTime() - 50000),
    });
    const evD2 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visD._id,
      sessionId: sessD._id,
      type: 'page_view',
      url: `https://${testSite.domain}/signup`,
      path: '/signup',
      occurredAt: new Date(now.getTime() - 40000),
    });
    createdEventIds.push(evD1._id, evD2._id);

    // Visitor E: Reaches Step 1 only (/pricing) -> Drops at Step 2
    const visE = await WebsiteVisitor.create({
      siteId: testSite._id,
      visitorId: `vis_E_${Date.now()}`,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    createdVisitorIds.push(visE._id);
    const sessE = await WebsiteSession.create({
      siteId: testSite._id,
      visitorId: visE._id,
      sessionId: `sess_E_${Date.now()}`,
      landingPage: '/pricing',
      startedAt: now,
      lastActivityAt: now,
    });
    createdSessionIds.push(sessE._id);

    const evE1 = await WebsiteEvent.create({
      siteId: testSite._id,
      visitorId: visE._id,
      sessionId: sessE._id,
      type: 'page_view',
      url: `https://${testSite.domain}/pricing`,
      path: '/pricing',
      occurredAt: new Date(now.getTime() - 50000),
    });
    createdEventIds.push(evE1._id);

    // Create 5-step funnel tied to testSite
    const handCountedFunnel = await Funnel.create({
      name: 'Hand Counted 5-Step Funnel',
      siteId: testSite._id,
      steps: [
        { order: 0, type: 'page_view', matcher: '/pricing', label: 'Viewed Pricing' },
        { order: 1, type: 'page_view', matcher: '/signup', label: 'Viewed Signup' },
        { order: 2, type: 'lead_created', label: 'Converted to Lead' },
        { order: 3, type: 'lead_status', matcher: 'qualified', label: 'Lead Qualified' },
        { order: 4, type: 'deal_won', label: 'Deal Won' },
      ],
      createdBy: managerUser._id,
    });
    createdFunnelIds.push(handCountedFunnel._id);

    // Call report endpoint
    const reportRes = await fetch(`${baseUrl}/api/funnels/${handCountedFunnel._id}/report?days=30`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    const reportJson = await reportRes.json();
    assert(reportRes.status === 200 && reportJson.success, 'Funnel report calculated successfully');

    const s = reportJson.data.steps;
    const sum = reportJson.data.summary;

    // Step 1: All 5 visitors visited /pricing
    assert(s[0].count === 5, 'Step 1 count is 5 visitors');
    assert(s[0].stepConversionPercent === 100, 'Step 1 stepConversionPercent is 100%');
    assert(s[0].overallConversionPercent === 100, 'Step 1 overallConversionPercent is 100%');
    assert(s[0].dropOffCount === 0, 'Step 1 dropOffCount is 0');

    // Step 2: Visitors A, B, C, D visited /signup (Visitor E dropped off)
    assert(s[1].count === 4, 'Step 2 count is 4 visitors');
    assert(s[1].stepConversionPercent === 80, 'Step 2 stepConversionPercent is 80% (4/5)');
    assert(s[1].overallConversionPercent === 80, 'Step 2 overallConversionPercent is 80% (4/5)');
    assert(s[1].dropOffCount === 1, 'Step 2 dropOffCount is 1 (Visitor E)');
    assert(s[1].dropOffPercent === 20, 'Step 2 dropOffPercent is 20%');

    // Step 3: Visitors A, B, C identified as Leads (Visitor D dropped off)
    assert(s[2].count === 3, 'Step 3 count is 3 visitors');
    assert(s[2].stepConversionPercent === 75, 'Step 3 stepConversionPercent is 75% (3/4)');
    assert(s[2].overallConversionPercent === 60, 'Step 3 overallConversionPercent is 60% (3/5)');
    assert(s[2].dropOffCount === 1, 'Step 3 dropOffCount is 1 (Visitor D)');
    assert(s[2].dropOffPercent === 25, 'Step 3 dropOffPercent is 25%');

    // Step 4: Visitors A, B are qualified (Visitor C was only contacted)
    assert(s[3].count === 2, 'Step 4 count is 2 visitors');
    assert(s[3].stepConversionPercent === 66.7, 'Step 4 stepConversionPercent is 66.7% (2/3)');
    assert(s[3].overallConversionPercent === 40, 'Step 4 overallConversionPercent is 40% (2/5)');
    assert(s[3].dropOffCount === 1, 'Step 4 dropOffCount is 1 (Visitor C)');
    assert(s[3].dropOffPercent === 33.3, 'Step 4 dropOffPercent is 33.3%');

    // Step 5: Visitor A has closed won deal (Visitor B dropped off)
    assert(s[4].count === 1, 'Step 5 count is 1 visitor');
    assert(s[4].stepConversionPercent === 50, 'Step 5 stepConversionPercent is 50% (1/2)');
    assert(s[4].overallConversionPercent === 20, 'Step 5 overallConversionPercent is 20% (1/5)');
    assert(s[4].dropOffCount === 1, 'Step 5 dropOffCount is 1 (Visitor B)');
    assert(s[4].dropOffPercent === 50, 'Step 5 dropOffPercent is 50%');

    // Funnel Summary
    assert(sum.entrants === 5, 'Summary entrants is 5');
    assert(sum.completed === 1, 'Summary completed is 1');
    assert(sum.overallConversionPercent === 20, 'Summary overallConversionPercent is 20% (1/5)');
    assert(sum.totalDropOff === 4, 'Summary totalDropOff is 4 visitors (5 - 1)');

    // =================================================================
    // GROUP E: Edge Cases & Zero-Data Safety
    // =================================================================
    console.log('\n--- Group E: Edge Cases & Zero-Data Safety ---');

    // 1. Funnel with zero matching events returns clean 0s with no NaN
    const emptyFunnel = await Funnel.create({
      name: 'Empty Funnel With Zero Data',
      steps: [
        { order: 0, type: 'page_view', matcher: '/non-existent-page-xyz' },
        { order: 1, type: 'lead_created' },
      ],
      createdBy: managerUser._id,
    });
    createdFunnelIds.push(emptyFunnel._id);

    const emptyReportRes = await fetch(`${baseUrl}/api/funnels/${emptyFunnel._id}/report?days=7`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    const emptyReportJson = await emptyReportRes.json();
    assert(emptyReportRes.status === 200, 'Empty funnel report returns 200 OK');
    assert(emptyReportJson.data.summary.entrants === 0, 'Empty funnel reports 0 entrants');
    assert(emptyReportJson.data.summary.overallConversionPercent === 0, 'Empty funnel reports 0% overall conversion without NaN');
    assert(emptyReportJson.data.steps[0].count === 0 && emptyReportJson.data.steps[1].count === 0, 'All step counts are 0');

    // 2. Delete funnel (DELETE /api/funnels/[id])
    const delRes = await fetch(`${baseUrl}/api/funnels/${emptyFunnel._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert(delRes.status === 200, 'DELETE /api/funnels/[id] successfully deletes funnel');

    const verifyDel = await Funnel.findById(emptyFunnel._id);
    assert(verifyDel === null, 'Deleted funnel is permanently removed from database');
  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    // -----------------------------------------------------------------
    // CLEANUP
    // -----------------------------------------------------------------
    console.log('\n--- Cleaning up test artifacts ---');
    if (createdFunnelIds.length) await Funnel.deleteMany({ _id: { $in: createdFunnelIds } });
    if (createdDealIds.length) await Deal.deleteMany({ _id: { $in: createdDealIds } });
    if (createdPipelineIds.length) {
      await PipelineStage.deleteMany({ pipelineId: { $in: createdPipelineIds } });
      await Pipeline.deleteMany({ _id: { $in: createdPipelineIds } });
    }
    if (createdLeadIds.length) await Lead.deleteMany({ _id: { $in: createdLeadIds } });
    if (createdEventIds.length) await WebsiteEvent.deleteMany({ _id: { $in: createdEventIds } });
    if (createdSessionIds.length) await WebsiteSession.deleteMany({ _id: { $in: createdSessionIds } });
    if (createdVisitorIds.length) await WebsiteVisitor.deleteMany({ _id: { $in: createdVisitorIds } });
    if (createdSiteIds.length) await WebsiteSite.deleteMany({ _id: { $in: createdSiteIds } });
    if (createdUserIds.length) await User.deleteMany({ _id: { $in: createdUserIds } });
    if (createdRoleIds.length) await Role.deleteMany({ _id: { $in: createdRoleIds } });

    console.log(`\n======================================================`);
    console.log(`PHASE 13d TEST COMPLETE: ${passed} passed, ${failed} failed`);
    console.log(`======================================================\n`);

    await mongoose.disconnect();

    if (failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  }
}

runPhase13dTests();
