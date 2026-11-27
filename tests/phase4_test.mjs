import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';
import '../src/app/lib/config.js';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { getAllPermissionKeys, validatePermissionKeys } from '../src/lib/permissions.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Lead from '../src/models/Lead.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Activity from '../src/models/Activity.js';
import AuditLog from '../src/models/AuditLog.js';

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

async function runTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 4: GLOBAL SEARCH & REPORTING VERIFICATION');
  console.log('======================================================\n');

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI);
  }
  await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });

  // Ensure Admin User for Testing
  let adminUser = await User.findOne({ email: 'admin@crm.com' }) || await User.findOne({});
  assert(Boolean(adminUser), 'Admin user exists for tests');

  const adminToken = jwt.sign(
    {
      id: adminUser._id.toString(),
      userId: adminUser._id.toString(),
      email: adminUser.email,
      role: 'admin',
    },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  const adminHeaders = {
    'Content-Type': 'application/json',
    Cookie: `crm_token=${adminToken}`,
  };

  // -------------------------------------------------------------
  // TEST 1: Reports Permissions Registry
  // -------------------------------------------------------------
  console.log('\n--- TEST 1: Reports Permissions Registry ---');
  const allKeys = getAllPermissionKeys();
  assert(allKeys.includes('reports.view'), 'Has reports.view in permission registry');
  assert(validatePermissionKeys(['reports.view']), 'validatePermissionKeys accepts reports.view');

  // -------------------------------------------------------------
  // TEST 2: Deal Additive closedAt Schema & Stage Transitions
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Deal closedAt Schema & Stage Transition ---');
  let pipeline = await Pipeline.findOne({}) || await Pipeline.create({ name: 'Default Test Pipeline' });
  let openStage = await PipelineStage.findOne({ pipelineId: pipeline._id, isWon: false, isLost: false });
  if (!openStage) {
    openStage = await PipelineStage.create({
      pipelineId: pipeline._id,
      name: 'Discovery',
      order: 0,
      isWon: false,
      isLost: false,
    });
  }

  let wonStage = await PipelineStage.findOne({ pipelineId: pipeline._id, isWon: true });
  if (!wonStage) {
    wonStage = await PipelineStage.create({
      pipelineId: pipeline._id,
      name: 'Closed Won',
      order: 10,
      isWon: true,
      probability: 100,
    });
  }

  // Create deal in open stage
  const testDeal = await Deal.create({
    title: `Phase4 Test Deal ${Date.now()}`,
    pipelineId: pipeline._id,
    stageId: openStage._id,
    value: 50000,
    currency: 'USD',
  });

  assert(testDeal.closedAt === null, 'Deal initialized with closedAt: null in open stage');

  // Transition to Won stage via PUT /api/deals/[id]
  const putRes = await fetch(`${TEST_BASE_URL}/api/deals/${testDeal._id.toString()}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ stageId: wonStage._id.toString() }),
  });
  const putJson = await putRes.json();
  assert(putRes.status === 200, 'Deal updated to Won stage via API');
  assert(Boolean(putJson.deal?.closedAt), 'Deal closedAt timestamp set when moving to isWon stage');
  const originalClosedAt = new Date(putJson.deal.closedAt).getTime();

  // Subsequent edit to value/title should preserve existing closedAt
  const editRes = await fetch(`${TEST_BASE_URL}/api/deals/${testDeal._id.toString()}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ value: 65000, title: 'Updated Won Deal' }),
  });
  const editJson = await editRes.json();
  const subsequentClosedAt = new Date(editJson.deal.closedAt).getTime();
  assert(subsequentClosedAt === originalClosedAt, 'closedAt remains immutable when deal is subsequently edited');
  assert(editJson.deal.value === 65000, 'Deal value updated successfully to 65000');

  // -------------------------------------------------------------
  // TEST 3: Group A Global Search API
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Global Search API ---');
  const searchPrefix = `P4Search_${Date.now()}`;

  const sContact = await Contact.create({
    name: `${searchPrefix} Elena Contact`,
    email: `${searchPrefix.toLowerCase()}@elena.com`,
    phone: '+1 800 555 1234',
  });

  const sCompany = await Company.create({
    name: `${searchPrefix} Enterprise Ltd`,
    industry: 'Manufacturing',
  });

  const sLead = await Lead.create({
    name: `${searchPrefix} Marcus Lead`,
    email: `${searchPrefix.toLowerCase()}@marcus.com`,
    companyName: `${searchPrefix} Venture Partners`,
    status: 'qualified',
  });

  // 3a. Search unauthorized
  const unauthRes = await fetch(`${TEST_BASE_URL}/api/search?q=${searchPrefix}`);
  assert(unauthRes.status === 401, 'Search requires authentication (returns 401)');

  // 3b. Search as Admin (has all permissions)
  const searchRes = await fetch(`${TEST_BASE_URL}/api/search?q=${encodeURIComponent(searchPrefix)}`, {
    headers: adminHeaders,
  });
  const searchJson = await searchRes.json();
  assert(searchRes.status === 200, 'Admin search returns 200 OK');
  assert(searchJson.results.contacts?.some((c) => c.title.includes(searchPrefix)), 'Search returns matching contact');
  assert(searchJson.results.companies?.some((c) => c.title.includes(searchPrefix)), 'Search returns matching company');
  assert(searchJson.results.leads?.some((l) => l.title.includes(searchPrefix)), 'Search returns matching lead');
  assert(searchJson.results.contacts[0].href === `/dashboard/contacts/${sContact._id.toString()}`, 'Contact result contains detail href');

  // 3c. Search as Restricted User (only contacts.view)
  const contactOnlyRole = await Role.create({
    name: `ContactOnly_${Date.now()}`,
    permissions: ['contacts.view'],
  });
  const restrictedUser = await User.create({
    name: 'Search Restricted',
    email: `restricted_${Date.now()}@test.com`,
    password: 'password123',
    roles: [contactOnlyRole._id],
  });
  const restrictedToken = jwt.sign(
    { id: restrictedUser._id.toString(), userId: restrictedUser._id.toString(), email: restrictedUser.email, role: 'restricted' },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );
  const restSearchRes = await fetch(`${TEST_BASE_URL}/api/search?q=${encodeURIComponent(searchPrefix)}`, {
    headers: { Cookie: `crm_token=${restrictedToken}` },
  });
  const restSearchJson = await restSearchRes.json();
  assert(restSearchJson.results.contacts.length >= 1, 'Restricted user can search permitted Contacts');
  assert(restSearchJson.results.companies.length === 0, 'Restricted user cannot search Companies (0 returned)');
  assert(restSearchJson.results.leads.length === 0, 'Restricted user cannot search Leads (0 returned)');
  assert(restSearchJson.results.deals.length === 0, 'Restricted user cannot search Deals (0 returned)');

  // -------------------------------------------------------------
  // TEST 4: Group B Reports Aggregation API
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Reports Aggregation API ---');

  // Create extra sample activity for rolling 30-day activity volume test
  const sampleNote = await Activity.create({
    type: 'note',
    title: 'Phase 4 Sample Note',
    notes: 'Testing volume report',
    relatedToType: 'contact',
    relatedToId: sContact._id,
    ownerId: adminUser._id,
  });

  const reportsRes = await fetch(`${TEST_BASE_URL}/api/reports?days=90`, {
    headers: adminHeaders,
  });
  const reportsJson = await reportsRes.json();
  assert(reportsRes.status === 200, 'Reports API returns 200 OK');
  assert(Boolean(reportsJson.data), 'Reports response contains data payload');

  // 4a. Leads by Source
  assert(Array.isArray(reportsJson.data.leadsBySource), 'Report 1: leadsBySource is array');
  assert(reportsJson.data.leadsBySource.length > 0, 'Report 1: contains aggregated source categories');

  // 4b. Leads by Status
  assert(Array.isArray(reportsJson.data.leadsByStatus?.funnel), 'Report 2: leadsByStatus contains ordered funnel array');
  assert(reportsJson.data.leadsByStatus.funnel.some((f) => f.status === 'qualified'), 'Report 2: funnel contains qualified status');
  assert(reportsJson.data.leadsByStatus.unqualified !== undefined, 'Report 2: unqualified status tracked separately');

  // 4c. Deals by Stage
  assert(Array.isArray(reportsJson.data.dealsByStage), 'Report 3: dealsByStage is array');
  assert(reportsJson.data.dealsByStage.length >= 2, 'Report 3: contains pipeline stages');
  const wonStageInReport = reportsJson.data.dealsByStage.find((s) => s.isWon);
  assert(Boolean(wonStageInReport && wonStageInReport.totalValue >= 65000), 'Report 3: reflects Won deal value in stage metrics');

  // 4d. Win / Loss Rate
  assert(reportsJson.data.winLossRate !== undefined, 'Report 4: winLossRate object present');
  assert(reportsJson.data.winLossRate.wonCount >= 1, 'Report 4: accurately counted Won deal');
  assert(reportsJson.data.winLossRate.winCountPercent >= 0 && reportsJson.data.winLossRate.winCountPercent <= 100, 'Report 4: winCountPercent is valid percentage');
  assert(reportsJson.data.winLossRate.wonValue >= 65000, 'Report 4: accurately summed Won deal dollar value');

  // 4e. Activity Volume
  assert(Array.isArray(reportsJson.data.activityVolume), 'Report 5: activityVolume is array');
  assert(reportsJson.data.activityVolume.length === 5, 'Report 5: tracks all 5 activity types (call, email, meeting, note, task)');
  assert(reportsJson.data.totalActivityVolume >= 1, 'Report 5: totalActivityVolume counts recent activities');

  // -------------------------------------------------------------
  // TEST 5: Cleanup
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: Cleanup ---');
  await AuditLog.deleteMany({
    entityType: { $regex: /^deal$/i },
    entityId: { $in: [testDeal._id, testDeal._id.toString()] },
  });
  await Deal.findByIdAndDelete(testDeal._id);
  await Contact.findByIdAndDelete(sContact._id);
  await Company.findByIdAndDelete(sCompany._id);
  await Lead.findByIdAndDelete(sLead._id);
  await Activity.findByIdAndDelete(sampleNote._id);
  await User.findByIdAndDelete(restrictedUser._id);
  await Role.findByIdAndDelete(contactOnlyRole._id);
  console.log('  ✓ Test records cleaned up');

  await mongoose.disconnect();

  console.log('\n======================================================');
  console.log(`PHASE 4 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test run failed with unhandled exception:', err);
  process.exit(1);
});
