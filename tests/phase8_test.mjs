import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';
import { connectDB } from '../src/app/lib/config.js';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { getAllPermissionKeys, validatePermissionKeys } from '../src/lib/permissions.js';
import { SLA_HOURS_BY_PRIORITY, computeSlaDueAt, isSlaBreached, getSlaRemainingInfo } from '../src/lib/sla.js';
import { getNextSequence } from '../src/lib/sequences.js';
import User from '../src/models/User.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Ticket from '../src/models/Ticket.js';
import Activity from '../src/models/Activity.js';
import Tag from '../src/models/Tag.js';
import Counter from '../src/models/Counter.js';
import EmailLog from '../src/models/EmailLog.js';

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

async function runPhase8Tests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 8: CUSTOMER SERVICE / TICKETS VERIFICATION');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });
  const preCounterKeys = new Set((await Counter.find({ key: { $in: ['test_tkt', 'ticket'] } }, { key: 1 }).lean()).map((c) => c.key));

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
  // TEST 1: Support Tickets Permissions Registry
  // -------------------------------------------------------------
  console.log('\n--- TEST 1: Support Tickets Permissions Registry ---');
  const allKeys = getAllPermissionKeys();
  assert(allKeys.includes('tickets.view'), 'Has tickets.view in permission registry');
  assert(allKeys.includes('tickets.create'), 'Has tickets.create in permission registry');
  assert(allKeys.includes('tickets.edit'), 'Has tickets.edit in permission registry');
  assert(allKeys.includes('tickets.delete'), 'Has tickets.delete in permission registry');
  assert(allKeys.includes('tickets.assign'), 'Has tickets.assign in permission registry');
  assert(
    validatePermissionKeys(['tickets.view', 'tickets.create', 'tickets.edit', 'tickets.delete', 'tickets.assign']),
    'validatePermissionKeys accepts all ticket permission keys'
  );

  // -------------------------------------------------------------
  // TEST 2: SLA Configuration & Live Breach Derivation
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: SLA Configuration & Live Breach Derivation ---');
  assert(SLA_HOURS_BY_PRIORITY.urgent === 4, 'Urgent priority SLA is 4 hours');
  assert(SLA_HOURS_BY_PRIORITY.high === 24, 'High priority SLA is 24 hours');
  assert(SLA_HOURS_BY_PRIORITY.medium === 48, 'Medium priority SLA is 48 hours');
  assert(SLA_HOURS_BY_PRIORITY.low === 96, 'Low priority SLA is 96 hours');

  const testOrigin = new Date('2026-09-16T10:00:00.000Z');
  const highDue = computeSlaDueAt('high', testOrigin);
  assert(highDue.getTime() === testOrigin.getTime() + 24 * 60 * 60 * 1000, 'computeSlaDueAt correctly calculates 24h offset');

  // Live Breach Derivations
  const pastDate = new Date(Date.now() - 3600000); // 1 hr ago
  const futureDate = new Date(Date.now() + 3600000); // 1 hr from now

  assert(isSlaBreached({ slaDueAt: pastDate, status: 'open' }) === true, 'Open ticket past due is breached');
  assert(isSlaBreached({ slaDueAt: pastDate, status: 'in_progress' }) === true, 'In-progress ticket past due is breached');
  assert(isSlaBreached({ slaDueAt: pastDate, status: 'waiting_on_customer' }) === true, 'Waiting ticket past due is breached');
  assert(isSlaBreached({ slaDueAt: pastDate, status: 'resolved' }) === false, 'Resolved ticket past due is NOT breached');
  assert(isSlaBreached({ slaDueAt: pastDate, status: 'closed' }) === false, 'Closed ticket past due is NOT breached');
  assert(isSlaBreached({ slaDueAt: futureDate, status: 'open' }) === false, 'Open ticket before deadline is NOT breached');

  const remainingInfo = getSlaRemainingInfo({ slaDueAt: pastDate, status: 'open' });
  assert(remainingInfo.isBreached === true, 'getSlaRemainingInfo flags breach');
  assert(remainingInfo.text.includes('Breached'), 'getSlaRemainingInfo formats breach text');

  // -------------------------------------------------------------
  // TEST 3: Concurrency-Safe Sequential Ticket Numbering
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Concurrency-Safe Ticket Numbering ---');
  const parallelSeqPromises = Array.from({ length: 5 }, () => getNextSequence('test_tkt', 'TKT', 4));
  const seqResults = await Promise.all(parallelSeqPromises);
  const uniqueSeqs = new Set(seqResults);
  assert(uniqueSeqs.size === 5, '5 parallel counter requests generated 5 unique numbers');
  assert(seqResults[0].startsWith('TKT-'), 'Ticket number formatted with TKT- prefix');

  // -------------------------------------------------------------
  // TEST 4: Polymorphic Activity Extension & Note Privacy
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Polymorphic Activity Extension & Note Privacy ---');
  assert(Activity.schema.paths.relatedToType.enumValues.includes('ticket'), 'Activity model accepts "ticket" relatedToType');
  assert(Boolean(Activity.schema.paths.isInternal), 'Activity model contains isInternal boolean path');

  // -------------------------------------------------------------
  // Setup Parent Entities for HTTP Verification
  // -------------------------------------------------------------
  const prefix = `P8Test_${Date.now()}`;
  const testCompany = await Company.create({
    name: `${prefix} Nimbus Cloud Inc`,
    industry: 'Technology',
    ownerId: adminUser._id,
  });

  const testContact = await Contact.create({
    name: `${prefix} Sarah Connor`,
    email: `${prefix.toLowerCase()}_sarah@nimbus.com`,
    phone: '+1 415 555 9090',
    companyId: testCompany._id,
    ownerId: adminUser._id,
  });

  const testTag = await Tag.create({
    name: `${prefix} Escalated`,
    color: '#ef4444',
  });

  // -------------------------------------------------------------
  // TEST 5: Ticket Model & API Validation (400 / 401)
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: API Validation Failures ---');
  const unauthRes = await fetch(`${TEST_BASE_URL}/api/tickets`);
  assert(unauthRes.status === 401, 'GET /api/tickets requires authentication (401)');

  const emptyBodyRes = await fetch(`${TEST_BASE_URL}/api/tickets`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({}),
  });
  assert(emptyBodyRes.status === 400, 'POST /api/tickets rejects missing subject (400)');

  const missingParentRes = await fetch(`${TEST_BASE_URL}/api/tickets`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ subject: 'No company or contact specified' }),
  });
  assert(missingParentRes.status === 400, 'POST /api/tickets rejects ticket without contact or company (400)');

  // -------------------------------------------------------------
  // TEST 6: Ticket Creation & Initial State
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: Ticket Creation & Initial State ---');
  const createRes = await fetch(`${TEST_BASE_URL}/api/tickets`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      subject: `${prefix} Database Cluster Latency Spike`,
      description: 'Customer reports 500ms latency on primary shard during peak traffic.',
      contactId: testContact._id.toString(),
      companyId: testCompany._id.toString(),
      priority: 'urgent',
      category: 'Infrastructure',
      source: 'web',
      tags: [testTag._id.toString()],
    }),
  });
  const createJson = await createRes.json();
  assert(createRes.status === 201, 'POST /api/tickets returns 201 Created');
  assert(Boolean(createJson.ticket?._id), 'Ticket created with MongoDB ObjectId');
  assert(Boolean(createJson.ticket?.ticketNumber?.startsWith('TKT-')), 'Ticket assigned sequential TKT-XXXX number');
  assert(createJson.ticket.priority === 'urgent', 'Priority set to urgent');
  assert(createJson.ticket.status === 'open', 'Status defaults to open');
  assert(createJson.ticket.isBreached === false, 'New urgent ticket is initially not breached');

  const ticketId = createJson.ticket._id;
  const ticketCreatedAt = new Date(createJson.ticket.createdAt);
  const ticketSlaDue = new Date(createJson.ticket.slaDueAt);
  const diffHours = Math.round((ticketSlaDue.getTime() - ticketCreatedAt.getTime()) / (1000 * 60 * 60));
  assert(diffHours === 4, `Urgent ticket SLA due exactly 4 hours from creation (got ${diffHours}h)`);

  // -------------------------------------------------------------
  // TEST 7: Ticket Listing & Advanced Filters
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Ticket Listing & Advanced Filters ---');
  const listRes = await fetch(`${TEST_BASE_URL}/api/tickets?priority=urgent&search=${encodeURIComponent(prefix)}`, {
    headers: adminHeaders,
  });
  const listJson = await listRes.json();
  assert(listRes.status === 200, 'GET /api/tickets returns 200 OK');
  assert(listJson.tickets.some((t) => t._id === ticketId), 'Listing filters by priority and search term');
  assert(listJson.tickets[0].isBreached !== undefined, 'Returned tickets include live derived isBreached');

  // Filter by contactId (Customer 360 query)
  const contactQueryRes = await fetch(`${TEST_BASE_URL}/api/tickets?contactId=${testContact._id.toString()}`, {
    headers: adminHeaders,
  });
  const contactQueryJson = await contactQueryRes.json();
  assert(contactQueryJson.tickets.some((t) => t._id === ticketId), 'Filtered tickets by contactId for Contact 360');

  // Filter by companyId (Customer 360 query)
  const companyQueryRes = await fetch(`${TEST_BASE_URL}/api/tickets?companyId=${testCompany._id.toString()}`, {
    headers: adminHeaders,
  });
  const companyQueryJson = await companyQueryRes.json();
  assert(companyQueryJson.tickets.some((t) => t._id === ticketId), 'Filtered tickets by companyId for Company 360');

  // -------------------------------------------------------------
  // TEST 8: Status Lifecycle Transitions & Timestamps
  // -------------------------------------------------------------
  console.log('\n--- TEST 8: Status Lifecycle Transitions & Timestamps ---');
  // Transition to resolved
  const resolveRes = await fetch(`${TEST_BASE_URL}/api/tickets/${ticketId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'resolved' }),
  });
  const resolveJson = await resolveRes.json();
  assert(resolveRes.status === 200, 'PUT /api/tickets/[id] returns 200 OK on status change');
  assert(Boolean(resolveJson.ticket?.resolvedAt), 'Transitioning to resolved sets resolvedAt timestamp');
  assert(resolveJson.ticket?.isBreached === false, 'Resolved ticket evaluates isBreached: false');

  // Reopen to in_progress
  const reopenRes = await fetch(`${TEST_BASE_URL}/api/tickets/${ticketId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'in_progress' }),
  });
  const reopenJson = await reopenRes.json();
  assert(reopenJson.ticket?.status === 'in_progress', 'Ticket status updated to in_progress');
  assert(reopenJson.ticket?.resolvedAt === null, 'Reopening ticket clears resolvedAt timestamp to null');

  // Transition to closed
  const closeRes = await fetch(`${TEST_BASE_URL}/api/tickets/${ticketId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'closed' }),
  });
  const closeJson = await closeRes.json();
  assert(Boolean(closeJson.ticket?.closedAt), 'Transitioning to closed sets closedAt timestamp');

  // Reopen to open
  await fetch(`${TEST_BASE_URL}/api/tickets/${ticketId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'open' }),
  });

  // -------------------------------------------------------------
  // TEST 9: Priority Change SLA Recalculation Relative to createdAt
  // -------------------------------------------------------------
  console.log('\n--- TEST 9: Priority Change SLA Recalculation Relative to createdAt ---');
  // Change priority to medium (48h)
  const priorityRes = await fetch(`${TEST_BASE_URL}/api/tickets/${ticketId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ priority: 'medium' }),
  });
  const priorityJson = await priorityRes.json();
  assert(priorityJson.ticket?.priority === 'medium', 'Priority updated to medium');

  const newSlaDue = new Date(priorityJson.ticket.slaDueAt);
  const newDiffHours = Math.round((newSlaDue.getTime() - ticketCreatedAt.getTime()) / (1000 * 60 * 60));
  assert(newDiffHours === 48, `SLA recalculated relative to ticket.createdAt to 48 hours (got ${newDiffHours}h)`);

  // -------------------------------------------------------------
  // TEST 10: Activity Logging on Ticket (Internal Note vs Customer Reply)
  // -------------------------------------------------------------
  console.log('\n--- TEST 10: Activity Logging on Ticket ---');
  const internalActRes = await fetch(`${TEST_BASE_URL}/api/activities`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      type: 'note',
      title: 'Internal ops investigation',
      notes: 'Investigating query plan for shard 2.',
      relatedToType: 'ticket',
      relatedToId: ticketId,
      isInternal: true,
    }),
  });
  const internalActJson = await internalActRes.json();
  assert(internalActRes.status === 201, 'Logged internal note via /api/activities (201)');
  assert(internalActJson.activity?.isInternal === true, 'Activity persisted with isInternal: true');
  assert(internalActJson.activity?.relatedToType === 'ticket', 'Activity linked to ticket parent');

  const customerReplyRes = await fetch(`${TEST_BASE_URL}/api/activities`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      type: 'note',
      title: 'Reply to customer',
      notes: 'We have optimized the index and latency has normalized.',
      relatedToType: 'ticket',
      relatedToId: ticketId,
      isInternal: false,
    }),
  });
  const customerReplyJson = await customerReplyRes.json();
  assert(customerReplyRes.status === 201, 'Logged customer reply via /api/activities (201)');
  assert(customerReplyJson.activity?.isInternal === false, 'Customer reply has isInternal: false');

  // -------------------------------------------------------------
  // TEST 11: Cascade Deletion & Cleanup
  // -------------------------------------------------------------
  console.log('\n--- TEST 11: Cascade Deletion & Cleanup ---');
  const delRes = await fetch(`${TEST_BASE_URL}/api/tickets/${ticketId}`, {
    method: 'DELETE',
    headers: adminHeaders,
  });
  assert(delRes.status === 200, 'DELETE /api/tickets/[id] returns 200 OK');

  const remainingActivities = await Activity.find({ relatedToType: 'ticket', relatedToId: ticketId });
  assert(remainingActivities.length === 0, 'Associated ticket activities cascade deleted cleanly (0 remaining)');

  // Cleanup test entities
  await EmailLog.deleteMany({ $or: [{ relatedToId: ticketId }, { to: testContact.email }] });
  const createdCounterKeys = ['test_tkt', 'ticket'].filter((k) => !preCounterKeys.has(k));
  if (createdCounterKeys.length > 0) {
    await Counter.deleteMany({ key: { $in: createdCounterKeys } });
  }
  await Contact.findByIdAndDelete(testContact._id);
  await Company.findByIdAndDelete(testCompany._id);
  await Tag.findByIdAndDelete(testTag._id);
  console.log('  ✓ Test fixtures cleaned up successfully');

  await mongoose.disconnect();

  console.log('\n======================================================');
  console.log(`PHASE 8 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase8Tests().catch((err) => {
  console.error('Test run failed with unhandled exception:', err);
  process.exit(1);
});
