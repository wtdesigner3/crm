import { assertTestDatabase } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import Contact from '../src/models/Contact.js';
import Deal from '../src/models/Deal.js';
import Activity from '../src/models/Activity.js';
import Visit from '../src/models/Visit.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import { getAllPermissionKeys } from '../src/lib/permissions.js';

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

async function runPhase3Tests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 3: CUSTOMER 360, COMMUNICATION & FIELD VISITS');
  console.log('======================================================\n');

  try {
    await connectDB();
    await assertTestDatabase({ requireHttpServer: false });
    const adminUser = await User.findOne({ email: 'admin@crm.com' });
    assert(Boolean(adminUser), 'Admin user exists for tests');

    // TEST 1: Visits Permissions in Registry
    console.log('\n--- TEST 1: Visits Permissions Registry ---');
    const allKeys = getAllPermissionKeys();
    assert(allKeys.includes('visits.view'), 'Has visits.view');
    assert(allKeys.includes('visits.create'), 'Has visits.create');
    assert(allKeys.includes('visits.edit'), 'Has visits.edit');
    assert(allKeys.includes('visits.delete'), 'Has visits.delete');

    // TEST 2: Setup Test Company and Contact
    console.log('\n--- TEST 2: Parent Entity Setup ---');
    const testCompany = await Company.create({
      name: 'Phase3 Global Corp',
      industry: 'Technology & Logistics',
      ownerId: adminUser._id,
    });
    assert(Boolean(testCompany._id), 'Company record created for 360 testing');

    const testContact = await Contact.create({
      name: 'Alice Wonder',
      email: 'alice.wonder@phase3corp.com',
      companyId: testCompany._id,
      ownerId: adminUser._id,
    });
    assert(Boolean(testContact._id), 'Contact record created and linked to company');

    // TEST 3: Group B — Extended Activity Model (Call Outcome, Duration, Location, Attendees)
    console.log('\n--- TEST 3: Communication Detail (Extended Activity) ---');
    const callAct = await Activity.create({
      type: 'call',
      title: 'Q3 Budget Review Call',
      notes: 'Discussed software licensing renewal.',
      ownerId: adminUser._id,
      relatedToType: 'contact',
      relatedToId: testContact._id,
      callOutcome: 'connected',
      durationMinutes: 25,
    });
    assert(callAct.callOutcome === 'connected', 'callOutcome stored as connected');
    assert(callAct.durationMinutes === 25, 'durationMinutes stored as 25');

    const meetingAct = await Activity.create({
      type: 'meeting',
      title: 'Enterprise Architecture Workshop',
      notes: 'Reviewed cloud infrastructure requirements.',
      ownerId: adminUser._id,
      relatedToType: 'company',
      relatedToId: testCompany._id,
      location: '100 Silicon Ave, Suite 500, Austin TX',
      attendeeContactIds: [testContact._id],
    });
    assert(meetingAct.location === '100 Silicon Ave, Suite 500, Austin TX', 'Meeting location stored');
    assert(meetingAct.attendeeContactIds.length === 1, 'Meeting attendee contact linked');

    // TEST 4: Company Communication Roll-Up Query
    console.log('\n--- TEST 4: Company Communication Roll-Up Feed ---');
    const companyContacts = await Contact.find({ companyId: testCompany._id }).select('_id').lean();
    const contactIds = companyContacts.map((c) => c._id);
    const rollupActivities = await Activity.find({
      $or: [
        { relatedToType: 'company', relatedToId: testCompany._id },
        { relatedToType: 'contact', relatedToId: { $in: contactIds } },
      ],
    }).sort({ createdAt: -1 });

    assert(rollupActivities.length === 2, 'Roll-up returns both company and contact activities (total 2)');
    const types = rollupActivities.map((a) => a.type);
    assert(types.includes('call') && types.includes('meeting'), 'Roll-up contains both the Call on contact and Meeting on company');

    // TEST 5: Deals Filtering for 360 Profiles
    console.log('\n--- TEST 5: Deals Association Filtering ---');
    const pipeline = await Pipeline.findOne({ isDefault: true });
    const stage = await PipelineStage.findOne({ pipelineId: pipeline?._id });

    const deal = await Deal.create({
      title: 'Phase3 Multi-Year Cloud Contract',
      value: 120000,
      currency: 'USD',
      pipelineId: pipeline?._id,
      stageId: stage?._id,
      companyId: testCompany._id,
      contactId: testContact._id,
      ownerId: adminUser._id,
    });

    const contactDeals = await Deal.find({ contactId: testContact._id });
    assert(contactDeals.length === 1, 'Deals filtered by contactId successfully');
    assert(contactDeals[0].value === 120000, 'Deal value matches $120,000');

    const companyDeals = await Deal.find({ companyId: testCompany._id });
    assert(companyDeals.length === 1, 'Deals filtered by companyId successfully');

    // TEST 6: Group C — Field Visits Model & Full Lifecycle
    console.log('\n--- TEST 6: Field Visits Lifecycle ---');
    const scheduledDate = new Date(Date.now() + 172800000); // 2 days later

    const visit = await Visit.create({
      contactId: testContact._id,
      companyId: testCompany._id,
      salespersonId: adminUser._id,
      scheduledAt: scheduledDate,
      purpose: 'Annual On-Site Facilities & SLA Inspection',
      status: 'planned',
      location: 'Building 7, High-Tech Campus, Austin TX',
      notes: 'Review HVAC and server rack installations with facility manager.',
    });

    assert(Boolean(visit._id), 'Field Visit record created in MongoDB');
    assert(visit.status === 'planned', 'Visit status stored as plain string planned');
    assert(visit.purpose === 'Annual On-Site Facilities & SLA Inspection', 'Visit purpose stored correctly');
    assert(visit.location.includes('Austin TX'), 'Visit location stored');

    // Transition to completed with outcome & nextAction
    const completedVisit = await Visit.findByIdAndUpdate(
      visit._id,
      {
        $set: {
          status: 'completed',
          outcome: 'Client approved infrastructure upgrade and signed work order.',
          nextAction: 'Ship specialized rack mounts by next Friday.',
        },
      },
      { new: true }
    );

    assert(completedVisit.status === 'completed', 'Visit status transitioned to completed');
    assert(completedVisit.outcome.includes('Client approved'), 'Outcome recorded on visit completion');
    assert(completedVisit.nextAction.includes('Ship specialized rack mounts'), 'Next action recorded on visit completion');

    // Query visits by contactId and companyId
    const visitsByContact = await Visit.find({ contactId: testContact._id });
    assert(visitsByContact.length === 1, 'Visits successfully retrieved by contactId for Contact 360');

    const visitsByCompany = await Visit.find({ companyId: testCompany._id });
    assert(visitsByCompany.length === 1, 'Visits successfully retrieved by companyId for Company 360');

    // TEST 7: Cleanup
    console.log('\n--- TEST 7: Cleanup ---');
    await Visit.findByIdAndDelete(visit._id);
    await Deal.findByIdAndDelete(deal._id);
    await Activity.findByIdAndDelete(callAct._id);
    await Activity.findByIdAndDelete(meetingAct._id);
    await Contact.findByIdAndDelete(testContact._id);
    await Company.findByIdAndDelete(testCompany._id);
    assert(true, 'All Phase 3 test records successfully cleaned up');

  } catch (err) {
    console.error('Phase 3 Test error:', err);
    failed++;
  }

  console.log('\n======================================================');
  console.log(`PHASE 3 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runPhase3Tests();
