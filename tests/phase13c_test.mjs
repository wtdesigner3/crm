/**
 * CRM Phase 13c: Identity Resolution Test Suite
 *
 * Verifies:
 * Group A: SDK command-queue API, window.crmTrack shim, identify method, lightweight size constraint (< 3500B)
 * Group B: Input validation, silent rejection of invalid emails without creating records
 * Group C: Contact resolution hierarchy (Contact match first, exact lowercase match, zero regex)
 * Group D: Lead resolution hierarchy (Lead match second, exact lowercase match)
 * Group E: Fallback unassigned Lead creation (ownerId: null, source: 'website', polymorphic Activity)
 * Group F: Strict idempotency guard (repeated identify calls return already_identified, ZERO duplicate leads)
 * Group G: Reverse website activity lookup API (/api/website/activity)
 * Group H: Model schemas & indexes (single-field email indexes, nullable Activity.ownerId)
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Lead from '../src/models/Lead.js';
import Activity from '../src/models/Activity.js';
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

async function runPhase13cTests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 13c: IDENTITY RESOLUTION TEST SUITE');
  console.log('======================================================\n');

  const baseUrl = TEST_BASE_URL;
  const createdRoleIds = [];
  const createdUserIds = [];
  const createdSiteIds = [];
  const createdVisitorIds = [];
  const createdSessionIds = [];
  const createdEventIds = [];
  const createdContactIds = [];
  const createdLeadIds = [];
  const createdActivityIds = [];

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl, requireHttpServer: true });
    const jwtSecret = process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026';

    // Setup test role and user for authorized API queries
    const testRole = await Role.create({
      name: `P13c_TestRole_${Date.now()}`,
      description: 'Role for Phase 13c test',
      permissions: ['websiteIntelligence.view', 'contacts.view', 'leads.view'],
    });
    createdRoleIds.push(testRole._id);

    const testUser = await User.create({
      name: 'Phase 13c Test Agent',
      email: `p13c.agent.${Date.now()}@example.com`,
      password: 'dummy_hash_for_testing',
      roles: [testRole._id],
      status: 'active',
    });
    createdUserIds.push(testUser._id);

    const authToken = jwt.sign(
      {
        id: testUser._id.toString(),
        userId: testUser._id.toString(),
        email: testUser.email,
        role: testRole.name,
      },
      jwtSecret,
      { expiresIn: '1h' }
    );

    // Setup test tracked site
    const testSite = await WebsiteSite.create({
      name: 'Phase 13c Test Site',
      domain: `p13c-test-${Date.now()}.example.org`,
      trackingKey: `tk_p13c_${Date.now()}`,
      isActive: true,
      createdBy: testUser._id,
    });
    createdSiteIds.push(testSite._id);

    // =========================================================================
    // GROUP A: SDK Delivery & Command-Queue API Verification
    // =========================================================================
    console.log('--- GROUP A: SDK Delivery & Command-Queue API Verification ---');
    const sdkRes = await fetch(`${baseUrl}/api/tracking/sdk.js?siteId=${testSite._id}`);
    assert(sdkRes.status === 200, 'GET /api/tracking/sdk.js returns HTTP 200');

    const sdkContentType = sdkRes.headers.get('content-type') || '';
    assert(sdkContentType.includes('javascript'), 'SDK Content-Type contains javascript');

    const sdkBody = await sdkRes.text();
    assert(sdkBody.length < 3500, `SDK unminified size is strictly under 3500 bytes (actual: ${sdkBody.length} bytes)`);
    assert(sdkBody.includes('crmTrack'), 'SDK defines or integrates crmTrack');
    assert(sdkBody.includes('crmTrack.q') || sdkBody.includes('prevQ'), 'SDK checks and flushes pre-load command queue (.q)');
    assert(sdkBody.includes('identify'), 'SDK contains identify command handling');
    assert(sdkBody.includes("signalType:'identify'") || sdkBody.includes("signalType: 'identify'"), 'SDK identify dispatcher attaches signalType: "identify"');

    // =========================================================================
    // GROUP B: Input Validation & Silent Rejection
    // =========================================================================
    console.log('\n--- GROUP B: Input Validation & Silent Rejection ---');
    const visitorBId = `v_b_test_${Date.now()}`;
    const sessionBId = `s_b_test_${Date.now()}`;

    // 1. Missing email
    const missingEmailRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorBId,
        sessionId: sessionBId,
        signalType: 'identify',
        name: 'No Email User',
      }),
    });
    assert(missingEmailRes.status === 200, 'Missing email in identify signal returns HTTP 200 (silent rejection)');
    const missingEmailJson = await missingEmailRes.json();
    assert(missingEmailJson.signal === 'identify_ignored_invalid_email', 'Missing email reports signal identify_ignored_invalid_email');

    // 2. Malformed email
    const badEmailRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorBId,
        sessionId: sessionBId,
        signalType: 'identify',
        email: 'notanemail-without-at',
        name: 'Bad Email User',
      }),
    });
    assert(badEmailRes.status === 200, 'Invalid email in identify signal returns HTTP 200 (silent rejection)');
    const badEmailJson = await badEmailRes.json();
    assert(badEmailJson.signal === 'identify_ignored_invalid_email', 'Invalid email reports signal identify_ignored_invalid_email');

    // Verify no visitor or lead created from rejected identify calls
    const rejectedVisitor = await WebsiteVisitor.findOne({ visitorId: visitorBId });
    assert(rejectedVisitor === null, 'No WebsiteVisitor record created for invalid identify calls');

    // =========================================================================
    // GROUP C: Contact Resolution Hierarchy (Exact-Match Normalized Stored Email)
    // =========================================================================
    console.log('\n--- GROUP C: Contact Resolution Hierarchy ---');
    const contactEmail = `alice.p13c.${Date.now()}@enterprisecorp.com`;
    const testContact = await Contact.create({
      name: 'Alice Enterprise',
      email: contactEmail,
      phone: '+1 555-0101',
      ownerId: testUser._id,
    });
    createdContactIds.push(testContact._id);

    const visitorCId = `v_c_contact_${Date.now()}`;
    const sessionCId = `s_c_contact_${Date.now()}`;
    // Send identify with raw uppercase and untrimmed email
    const contactIdentifyRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorCId,
        sessionId: sessionCId,
        signalType: 'identify',
        email: `  ${contactEmail.toUpperCase()}  `,
        name: 'Alice Enterprise Updated',
      }),
    });
    assert(contactIdentifyRes.status === 200, 'Identify with matching contact email returns HTTP 200');
    const contactIdentifyJson = await contactIdentifyRes.json();
    assert(contactIdentifyJson.success === true, 'Identify response success is true');
    assert(contactIdentifyJson.signal === 'identified_as_contact', 'Signal correctly reports identified_as_contact');
    assert(contactIdentifyJson.contactId === testContact._id.toString(), 'Response returns matching contactId');

    const dbVisitorC = await WebsiteVisitor.findOne({ visitorId: visitorCId });
    assert(dbVisitorC !== null, 'WebsiteVisitor document created for visitor');
    if (dbVisitorC) {
      createdVisitorIds.push(dbVisitorC._id);
      assert(dbVisitorC.knownContactId?.toString() === testContact._id.toString(), 'WebsiteVisitor.knownContactId linked to testContact._id');
      assert(dbVisitorC.knownLeadId === null, 'WebsiteVisitor.knownLeadId remains null');
    }

    // Verify polymorphic Activity note was created and inherited Contact ownerId
    const cAct = await Activity.findOne({ relatedToType: 'contact', relatedToId: testContact._id });
    assert(cAct !== null, 'Polymorphic Activity note logged on Contact record');
    if (cAct) {
      createdActivityIds.push(cAct._id);
      assert(cAct.type === 'note', 'Activity type is "note"');
      assert(cAct.ownerId?.toString() === testUser._id.toString(), 'Activity ownerId matches Contact ownerId (assigned agent, not null)');
      assert(cAct.notes?.includes(visitorCId), 'Activity note mentions visitorId');
    }

    // =========================================================================
    // GROUP D: Lead Resolution Hierarchy (Exact-Match Normalized Stored Email)
    // =========================================================================
    console.log('\n--- GROUP D: Lead Resolution Hierarchy ---');
    const leadEmail = `bob.p13c.${Date.now()}@prospectsco.net`;
    const testLead = await Lead.create({
      name: 'Bob Prospect',
      email: leadEmail,
      phone: '+1 555-0102',
      source: 'outbound',
      status: 'new',
      ownerId: testUser._id,
    });
    createdLeadIds.push(testLead._id);

    const visitorDId = `v_d_lead_${Date.now()}`;
    const sessionDId = `s_d_lead_${Date.now()}`;
    // Send identify with raw mixed-case email
    const leadIdentifyRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorDId,
        sessionId: sessionDId,
        signalType: 'identify',
        email: `   ${leadEmail.toUpperCase()}   `,
        name: 'Bob Prospect Tracked',
      }),
    });
    assert(leadIdentifyRes.status === 200, 'Identify with matching lead email returns HTTP 200');
    const leadIdentifyJson = await leadIdentifyRes.json();
    assert(leadIdentifyJson.success === true, 'Identify response success is true');
    assert(leadIdentifyJson.signal === 'identified_as_lead', 'Signal correctly reports identified_as_lead');
    assert(leadIdentifyJson.leadId === testLead._id.toString(), 'Response returns matching leadId');

    const dbVisitorD = await WebsiteVisitor.findOne({ visitorId: visitorDId });
    assert(dbVisitorD !== null, 'WebsiteVisitor document created for lead visitor');
    if (dbVisitorD) {
      createdVisitorIds.push(dbVisitorD._id);
      assert(dbVisitorD.knownLeadId?.toString() === testLead._id.toString(), 'WebsiteVisitor.knownLeadId linked to testLead._id');
      assert(dbVisitorD.knownContactId === null, 'WebsiteVisitor.knownContactId remains null');
    }

    // Verify polymorphic Activity note was created and inherited Lead ownerId
    const lAct = await Activity.findOne({ relatedToType: 'lead', relatedToId: testLead._id });
    assert(lAct !== null, 'Polymorphic Activity note logged on Lead record');
    if (lAct) {
      createdActivityIds.push(lAct._id);
      assert(lAct.type === 'note', 'Activity type is "note"');
      assert(lAct.ownerId?.toString() === testUser._id.toString(), 'Activity ownerId matches Lead ownerId (assigned agent, not null)');
      assert(lAct.notes?.includes(visitorDId), 'Activity note mentions visitorId');
    }

    // =========================================================================
    // GROUP E: Fallback Lead Creation (Unassigned System Intake)
    // =========================================================================
    console.log('\n--- GROUP E: Fallback Lead Creation (Unassigned System Intake) ---');
    const brandNewEmail = `carol.newbie.${Date.now()}@brandnewstartup.org`;
    const visitorEId = `v_e_brandnew_${Date.now()}`;
    const sessionEId = `s_e_brandnew_${Date.now()}`;

    const newLeadRes = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorEId,
        sessionId: sessionEId,
        signalType: 'identify',
        email: brandNewEmail,
        name: 'Carol Newbie',
        phone: '+1 555-0103',
      }),
    });
    assert(newLeadRes.status === 200, 'Identify with brand-new email returns HTTP 200');
    const newLeadJson = await newLeadRes.json();
    assert(newLeadJson.success === true, 'Identify response success is true');
    assert(newLeadJson.signal === 'new_lead_created_and_linked', 'Signal reports new_lead_created_and_linked');
    assert(Boolean(newLeadJson.leadId), 'Response returns newly created leadId');

    const createdLead = await Lead.findById(newLeadJson.leadId);
    assert(createdLead !== null, 'Lead document created in database');
    if (createdLead) {
      createdLeadIds.push(createdLead._id);
      assert(createdLead.name === 'Carol Newbie', 'Created Lead name is Carol Newbie');
      assert(createdLead.email === brandNewEmail.toLowerCase(), 'Created Lead email is stored lowercase');
      assert(createdLead.phone === '+1 555-0103', 'Created Lead phone stored correctly');
      assert(createdLead.source === 'website', 'Created Lead source is "website"');
      assert(createdLead.ownerId === null, 'Created Lead ownerId is null (unassigned system intake)');

      // Verify polymorphic Activity note on new Lead has ownerId: null
      const newLeadAct = await Activity.findOne({ relatedToType: 'lead', relatedToId: createdLead._id });
      assert(newLeadAct !== null, 'Polymorphic Activity note logged on new fallback Lead');
      if (newLeadAct) {
        createdActivityIds.push(newLeadAct._id);
        assert(newLeadAct.type === 'note', 'Activity type is "note"');
        assert(newLeadAct.ownerId === null, 'Activity ownerId on brand-new Lead is null ("Logged by System")');
        assert(newLeadAct.notes?.includes(visitorEId), 'Activity note mentions visitorId');
      }
    }

    const dbVisitorE = await WebsiteVisitor.findOne({ visitorId: visitorEId });
    assert(dbVisitorE !== null, 'WebsiteVisitor document created for new lead');
    if (dbVisitorE) {
      createdVisitorIds.push(dbVisitorE._id);
      assert(dbVisitorE.knownLeadId?.toString() === createdLead?._id.toString(), 'WebsiteVisitor.knownLeadId linked to created Lead');
    }

    // =========================================================================
    // GROUP F: Strict Idempotency Guard (Zero Duplicate Leads)
    // =========================================================================
    console.log('\n--- GROUP F: Strict Idempotency Guard (Zero Duplicate Leads) ---');
    // Immediate repeat identify call for the same visitor
    const repeatRes1 = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorEId,
        sessionId: sessionEId,
        signalType: 'identify',
        email: brandNewEmail,
        name: 'Carol Newbie Repeat 1',
      }),
    });
    assert(repeatRes1.status === 200, 'Repeat identify call 1 returns HTTP 200');
    const repeat1Json = await repeatRes1.json();
    assert(repeat1Json.signal === 'already_identified', 'Repeat identify 1 triggers idempotency guard (already_identified)');

    // Repeat identify call with a different email for the already-identified visitor
    const repeatRes2 = await fetch(`${baseUrl}/api/tracking/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingKey: testSite.trackingKey,
        visitorId: visitorEId,
        sessionId: sessionEId,
        signalType: 'identify',
        email: `carol.alternate.${Date.now()}@brandnewstartup.org`,
        name: 'Carol Newbie Alternate',
      }),
    });
    assert(repeatRes2.status === 200, 'Repeat identify call 2 returns HTTP 200');
    const repeat2Json = await repeatRes2.json();
    assert(repeat2Json.signal === 'already_identified', 'Repeat identify 2 triggers idempotency guard (already_identified)');

    // Verify DB count: strictly ONE Lead created for brandNewEmail, zero duplicates
    const leadCount = await Lead.countDocuments({ email: brandNewEmail.toLowerCase() });
    assert(leadCount === 1, `CRITICAL: Exactly 1 Lead exists in database for ${brandNewEmail} (count: ${leadCount})`);

    // =========================================================================
    // GROUP G: Reverse Activity Lookup API (/api/website/activity)
    // =========================================================================
    console.log('\n--- GROUP G: Reverse Activity Lookup API (/api/website/activity) ---');

    if (dbVisitorE && createdLead) {
      // Create session and event for visitorE to test data delivery
      const sessE = await WebsiteSession.create({
        siteId: testSite._id,
        visitorId: dbVisitorE._id,
        sessionId: `sess_e_${Date.now()}`,
        startedAt: new Date(Date.now() - 60000),
        lastActivityAt: new Date(),
        landingPage: '/pricing',
        durationSeconds: 60,
        pageViewsCount: 2,
      });
      createdSessionIds.push(sessE._id);

      const eventE = await WebsiteEvent.create({
        siteId: testSite._id,
        visitorId: dbVisitorE._id,
        sessionId: sessE._id,
        type: 'page_view',
        url: `${baseUrl}/pricing`,
        path: '/pricing',
        title: 'Pricing Plans',
        occurredAt: new Date(Date.now() - 30000),
        durationMs: 30000,
      });
      createdEventIds.push(eventE._id);

      // 1. Unauthorized request
      const unauthActRes = await fetch(`${baseUrl}/api/website/activity?leadId=${createdLead._id}`);
      assert(unauthActRes.status === 401, 'Unauthenticated reverse activity request returns HTTP 401');

      // 2. Missing query parameters
      const missingParamsRes = await fetch(`${baseUrl}/api/website/activity`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      assert(missingParamsRes.status === 400, 'Request without contactId or leadId returns HTTP 400');

      // 3. Lookup by leadId
      const leadActRes = await fetch(`${baseUrl}/api/website/activity?leadId=${createdLead._id}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      assert(leadActRes.status === 200, 'Reverse activity lookup by leadId returns HTTP 200');
      const leadActJson = await leadActRes.json();
      assert(leadActJson.success === true, 'leadId reverse activity returns success: true');
      assert(leadActJson.data?.visitor?._id === dbVisitorE._id.toString(), 'Returned visitor matches dbVisitorE._id');
      assert(leadActJson.data?.sessions?.length === 1, 'Returned 1 session for lead');
      assert(leadActJson.data?.events?.length === 1, 'Returned 1 event for lead');
      assert(leadActJson.data?.topPages?.[0]?.path === '/pricing', 'Returned top page is /pricing');

      // 4. Lookup by contactId
      const contactActRes = await fetch(`${baseUrl}/api/website/activity?contactId=${testContact._id}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      assert(contactActRes.status === 200, 'Reverse activity lookup by contactId returns HTTP 200');
      const contactActJson = await contactActRes.json();
      assert(contactActJson.success === true, 'contactId reverse activity returns success: true');
      assert(contactActJson.data?.visitor?._id === dbVisitorC?._id.toString(), 'Returned visitor matches dbVisitorC._id');

      // 5. Lookup for entity with no website activity
      const randomObjectId = new mongoose.Types.ObjectId();
      const noVisitorRes = await fetch(`${baseUrl}/api/website/activity?contactId=${randomObjectId}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      assert(noVisitorRes.status === 200, 'Reverse activity lookup for unlinked entity returns HTTP 200');
      const noVisitorJson = await noVisitorRes.json();
      assert(noVisitorJson.data?.visitor === null, 'Visitor is null for unlinked entity');
      assert(Array.isArray(noVisitorJson.data?.sessions) && noVisitorJson.data.sessions.length === 0, 'Sessions is empty array');
      assert(Array.isArray(noVisitorJson.data?.events) && noVisitorJson.data.events.length === 0, 'Events is empty array');
    }

    // =========================================================================
    // GROUP H: Database Schema & Index Guarantees
    // =========================================================================
    console.log('\n--- GROUP H: Database Schema & Index Guarantees ---');
    const visitorIndexes = await WebsiteVisitor.collection.indexes();
    const hasKnownContactIdx = visitorIndexes.some((idx) => idx.key.knownContactId === 1);
    const hasKnownLeadIdx = visitorIndexes.some((idx) => idx.key.knownLeadId === 1);
    assert(hasKnownContactIdx, 'WebsiteVisitor collection has index on knownContactId');
    assert(hasKnownLeadIdx, 'WebsiteVisitor collection has index on knownLeadId');

    const contactIndexes = await Contact.collection.indexes();
    const hasContactEmailIdx = contactIndexes.some((idx) => idx.key.email === 1);
    assert(hasContactEmailIdx, 'Contact collection has single-field index on email: 1');

    const leadIndexes = await Lead.collection.indexes();
    const hasLeadEmailIdx = leadIndexes.some((idx) => idx.key.email === 1);
    assert(hasLeadEmailIdx, 'Lead collection has single-field index on email: 1');

    const activityOwnerPath = Activity.schema.path('ownerId');
    assert(!activityOwnerPath.options.required, 'Activity.ownerId is not required');
    assert(activityOwnerPath.options.default === null, 'Activity.ownerId default is null');

  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    // =========================================================================
    // CLEANUP
    // =========================================================================
    console.log('\n--- Cleaning up test artifacts ---');
    try {
      if (createdActivityIds.length) await Activity.deleteMany({ _id: { $in: createdActivityIds } });
      if (createdEventIds.length) await WebsiteEvent.deleteMany({ _id: { $in: createdEventIds } });
      if (createdSessionIds.length) await WebsiteSession.deleteMany({ _id: { $in: createdSessionIds } });
      if (createdVisitorIds.length) await WebsiteVisitor.deleteMany({ _id: { $in: createdVisitorIds } });
      if (createdLeadIds.length) await Lead.deleteMany({ _id: { $in: createdLeadIds } });
      if (createdContactIds.length) await Contact.deleteMany({ _id: { $in: createdContactIds } });
      if (createdSiteIds.length) await WebsiteSite.deleteMany({ _id: { $in: createdSiteIds } });
      if (createdUserIds.length) await User.deleteMany({ _id: { $in: createdUserIds } });
      if (createdRoleIds.length) await Role.deleteMany({ _id: { $in: createdRoleIds } });
      console.log('Cleaned up test documents cleanly.');
    } catch (cleanErr) {
      console.error('Error during cleanup:', cleanErr);
    }
  }

  console.log('\n======================================================');
  console.log(`Phase 13c Test Summary: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase13cTests().then(() => {
  process.exit(0);
});
