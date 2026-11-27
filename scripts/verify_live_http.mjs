import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import Contact from '../src/models/Contact.js';
import Lead from '../src/models/Lead.js';
import Company from '../src/models/Company.js';
import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');

async function main() {
  const confirm = process.argv.includes('--confirm');
  console.log(`--- STARTING LIVE HTTP VERIFICATION ON ${BASE_URL} (${confirm ? 'APPLY --confirm' : 'DRY RUN'}) ---`);

  await assertScriptTargetsTestDb('scripts/verify_live_http.mjs');

  if (!confirm) {
    console.log('[DRY RUN] Would create temporary Contact/Lead/Company/Activity records via HTTP and delete them by _id. Pass --confirm to run.');
    await mongoose.disconnect().catch(() => {});
    return;
  }

  // 1. Get or create test admin user and generate auth token
  let adminUser = await User.findOne({ email: 'admin@crm.local' });
  if (!adminUser) {
    adminUser = await User.findOne({});
  }
  if (!adminUser) {
    throw new Error('No user found to create auth token');
  }

  const token = jwt.sign(
    {
      id: adminUser._id.toString(),
      userId: adminUser._id.toString(),
      email: adminUser.email,
      role: 'admin',
    },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  const authHeaders = {
    'Content-Type': 'application/json',
    Cookie: `crm_token=${token}`,
  };

  // Create a dummy contact for testing
  const testContact = await Contact.create({
    name: 'HttpLive Tester',
    email: `httplive_${Date.now()}@example.com`,
  });

  const testAttendee = await Contact.create({
    name: 'Attendee Tester',
    email: `attendee_${Date.now()}@example.com`,
  });

  console.log('Created test contacts:', testContact._id, testAttendee._id);

  try {
    // -------------------------------------------------------------
    // TEST 1: Note Logging (Bug 1 Check)
    // -------------------------------------------------------------
    console.log('\nTesting Live Note Logging...');
    const noteRes = await fetch(`${BASE_URL}/api/activities`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'note',
        title: 'Live Test Note',
        notes: 'This is a test note created over live HTTP.',
        relatedToType: 'contact',
        relatedToId: testContact._id.toString(),
      }),
    });
    const noteJson = await noteRes.json();
    console.log('Note POST status:', noteRes.status, 'Body:', noteJson);
    if (noteRes.status !== 201 || !noteJson.activity?._id) {
      throw new Error(`Note logging failed: ${JSON.stringify(noteJson)}`);
    }
    console.log('✓ Note logged successfully without populate error!');

    // -------------------------------------------------------------
    // TEST 2: Task Logging (Bug 1 Check)
    // -------------------------------------------------------------
    console.log('\nTesting Live Task Logging...');
    const taskRes = await fetch(`${BASE_URL}/api/activities`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'task',
        title: 'Live Test Task',
        priority: 'high',
        dueDate: new Date().toISOString(),
        relatedToType: 'contact',
        relatedToId: testContact._id.toString(),
      }),
    });
    const taskJson = await taskRes.json();
    console.log('Task POST status:', taskRes.status, 'Body:', taskJson);
    if (taskRes.status !== 201 || !taskJson.activity?._id) {
      throw new Error(`Task logging failed: ${JSON.stringify(taskJson)}`);
    }
    console.log('✓ Task logged successfully without populate error!');

    // -------------------------------------------------------------
    // TEST 3: Call Logging
    // -------------------------------------------------------------
    console.log('\nTesting Live Call Logging...');
    const callRes = await fetch(`${BASE_URL}/api/activities`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'call',
        title: 'Live Test Call',
        callOutcome: 'connected',
        durationMinutes: 15,
        relatedToType: 'contact',
        relatedToId: testContact._id.toString(),
      }),
    });
    const callJson = await callRes.json();
    console.log('Call POST status:', callRes.status, 'Body:', callJson);
    if (callRes.status !== 201 || !callJson.activity?._id) {
      throw new Error(`Call logging failed: ${JSON.stringify(callJson)}`);
    }
    console.log('✓ Call logged successfully!');

    // -------------------------------------------------------------
    // TEST 4: Meeting Logging (with attendees)
    // -------------------------------------------------------------
    console.log('\nTesting Live Meeting Logging...');
    const meetingRes = await fetch(`${BASE_URL}/api/activities`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'meeting',
        title: 'Live Test Meeting',
        location: 'Zoom Conference Room 1',
        attendeeContactIds: [testAttendee._id.toString()],
        relatedToType: 'contact',
        relatedToId: testContact._id.toString(),
      }),
    });
    const meetingJson = await meetingRes.json();
    console.log('Meeting POST status:', meetingRes.status, 'Body:', meetingJson);
    if (meetingRes.status !== 201 || !meetingJson.activity?._id) {
      throw new Error(`Meeting logging failed: ${JSON.stringify(meetingJson)}`);
    }
    console.log('✓ Meeting logged successfully with attendees populated!');

    // -------------------------------------------------------------
    // TEST 5: GET Activities Feed
    // -------------------------------------------------------------
    console.log('\nTesting GET Activities Feed...');
    const feedRes = await fetch(
      `${BASE_URL}/api/activities?relatedToType=contact&relatedToId=${testContact._id.toString()}`,
      { headers: authHeaders }
    );
    const feedJson = await feedRes.json();
    console.log('Feed GET status:', feedRes.status, 'Activities count:', feedJson.activities?.length);
    if (feedRes.status !== 200 || !feedJson.activities || feedJson.activities.length < 4) {
      throw new Error(`Feed query failed: ${JSON.stringify(feedJson)}`);
    }
    console.log('✓ Activities feed retrieved successfully!');

    // -------------------------------------------------------------
    // TEST 6 & 7: Lead Conversion Deduplication (Bug 2 Check)
    // -------------------------------------------------------------
    console.log('\nTesting Lead Conversion Deduplication...');
    const uniqueCompanyBase = `LiveTest Co ${Date.now()}`;

    // Create 2 leads with case and whitespace variations
    const lead1 = await Lead.create({
      name: 'Alice LiveTest1',
      email: `alice_${Date.now()}@test.com`,
      companyName: uniqueCompanyBase, // e.g. "LiveTest Co 12345"
      status: 'qualified',
    });

    const lead2 = await Lead.create({
      name: 'Bob LiveTest2',
      email: `bob_${Date.now()}@test.com`,
      companyName: `   ${uniqueCompanyBase.toLowerCase()}   `, // e.g. "   livetest co 12345   "
      status: 'qualified',
    });

    console.log('Created Lead 1:', lead1._id, 'companyName:', lead1.companyName);
    console.log('Created Lead 2:', lead2._id, 'companyName:', lead2.companyName);

    // Convert Lead 1 via HTTP
    const conv1Res = await fetch(`${BASE_URL}/api/leads/${lead1._id.toString()}/convert`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ createDeal: true, dealName: 'Deal for Lead 1', dealValue: 5000 }),
    });
    const conv1Json = await conv1Res.json();
    console.log('Convert Lead 1 status:', conv1Res.status, 'Result:', conv1Json);
    if (conv1Res.status !== 200 || !conv1Json.company?._id) {
      throw new Error(`Conversion of Lead 1 failed: ${JSON.stringify(conv1Json)}`);
    }

    const companyId1 = conv1Json.company._id;

    // Convert Lead 2 via HTTP
    const conv2Res = await fetch(`${BASE_URL}/api/leads/${lead2._id.toString()}/convert`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ createDeal: true, dealName: 'Deal for Lead 2', dealValue: 8000 }),
    });
    const conv2Json = await conv2Res.json();
    console.log('Convert Lead 2 status:', conv2Res.status, 'Result:', conv2Json);
    if (conv2Res.status !== 200 || !conv2Json.company?._id) {
      throw new Error(`Conversion of Lead 2 failed: ${JSON.stringify(conv2Json)}`);
    }

    const companyId2 = conv2Json.company._id;

    console.log('\nCompany 1 ID:', companyId1);
    console.log('Company 2 ID:', companyId2);

    if (companyId1.toString() !== companyId2.toString()) {
      throw new Error(`DUPLICATE CREATED! Company 1: ${companyId1}, Company 2: ${companyId2}`);
    }
    console.log('✓ Successfully deduplicated! Both leads resolved to EXACT same company ID:', companyId1);

    // Verify company count in database matching that name
    const companies = await Company.find({
      name: { $regex: new RegExp(uniqueCompanyBase, 'i') },
    });
    console.log('Total companies in DB matching pattern:', companies.length);
    if (companies.length !== 1) {
      throw new Error(`Expected exactly 1 company in DB, found ${companies.length}`);
    }
    console.log('✓ Exactly 1 company record exists in DB!');

    // Clean up test records
    await Contact.deleteMany({ _id: { $in: [testContact._id, testAttendee._id, conv1Json.contact._id, conv2Json.contact._id] } });
    await Lead.deleteMany({ _id: { $in: [lead1._id, lead2._id] } });
    await Company.deleteMany({ _id: companyId1 });
    console.log('Cleaned up test records.');

    console.log('\n======================================================');
    console.log('🎉 ALL LIVE HTTP ENDPOINT CHECKS PASSED FLAWLESSLY!');
    console.log('======================================================');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
