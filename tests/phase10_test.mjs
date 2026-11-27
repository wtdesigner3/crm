import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';
import fs from 'fs';
import { connectDB } from '../src/app/lib/config.js';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contact from '../src/models/Contact.js';
import Company from '../src/models/Company.js';
import Deal from '../src/models/Deal.js';
import Pipeline from '../src/models/Pipeline.js';
import PipelineStage from '../src/models/PipelineStage.js';
import Ticket from '../src/models/Ticket.js';
import Quote from '../src/models/Quote.js';
import Invoice from '../src/models/Invoice.js';
import Tag from '../src/models/Tag.js';
import Workflow from '../src/models/Workflow.js';
import WorkflowRun from '../src/models/WorkflowRun.js';
import Notification from '../src/models/Notification.js';
import Activity from '../src/models/Activity.js';
import Counter from '../src/models/Counter.js';
import { getNextSequence } from '../src/lib/sequences.js';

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
  console.log('CRM PHASE 10: SEARCH COVERAGE & TICKET SLA WORKFLOW');
  console.log('======================================================\n');

  await connectDB();
  await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });
  const suiteStart = new Date();
  const preCounterKeys = new Set((await Counter.find({ key: { $in: ['ticket'] } }, { key: 1 }).lean()).map((c) => c.key));

  // Ensure Admin User for Testing
  const adminUser = (await User.findOne({ email: 'admin@crm.com' })) || (await User.findOne({}));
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

  // Create restricted role & user without tickets.view, quotes.view, invoices.view
  const restrictedRole = await Role.create({
    name: `P10_Restricted_${Date.now()}`,
    description: 'Restricted role for search gating tests',
    permissions: ['contacts.view'],
    isSystem: false,
  });

  const restrictedUser = await User.create({
    name: 'P10 Restricted User',
    email: `restricted_p10_${Date.now()}@crm.com`,
    password: 'dummy',
    roles: [restrictedRole._id],
    status: 'active',
  });

  const restrictedToken = jwt.sign(
    {
      id: restrictedUser._id.toString(),
      userId: restrictedUser._id.toString(),
      email: restrictedUser.email,
      role: restrictedRole.name,
    },
    process.env.JWT_SECRET || 'crm_super_secret_jwt_key_2026',
    { expiresIn: '1h' }
  );

  const restrictedHeaders = {
    'Content-Type': 'application/json',
    Cookie: `crm_token=${restrictedToken}`,
  };

  // -------------------------------------------------------------
  // TEST 1: Cron Endpoint Security & Fail-Closed Authorization
  // -------------------------------------------------------------
  console.log('\n--- TEST 1: Cron Security & Fail-Closed Authorization ---');

  // 1a. Missing headers -> 401
  const noAuthCron = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`);
  assert(noAuthCron.status === 401, 'Unauthenticated GET /api/cron/check-sla-breaches returns 401 Unauthorized');

  // 1b. Invalid secret -> 401
  const invalidSecretCron = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`, {
    headers: { 'x-cron-secret': 'wrong_secret_123' },
  });
  assert(invalidSecretCron.status === 401, 'Invalid secret returns 401 Unauthorized');

  // 1c. Fail-closed test: Ensure server endpoint fails closed if CRON_SECRET is not configured
  const routeContent = fs.readFileSync('src/app/api/cron/check-sla-breaches/route.js', 'utf8');
  assert(
    !routeContent.includes("|| '") && !routeContent.includes('|| "'),
    'Cron endpoint has no hardcoded fallback secret'
  );
  assert(
    routeContent.includes('if (!expectedSecret)') &&
    routeContent.includes('status: 500') &&
    routeContent.includes("'Server misconfigured'"),
    'Cron endpoint fails closed with HTTP 500 Server misconfigured if CRON_SECRET is missing'
  );

  // 1d. Valid secret via x-cron-secret header -> 200 OK
  const validCronHeader = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`, {
    headers: { 'x-cron-secret': process.env.CRON_SECRET },
  });
  assert(validCronHeader.status === 200, 'Valid x-cron-secret header returns 200 OK');

  // 1e. Valid secret via Bearer token -> 200 OK
  const validCronBearer = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`, {
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  assert(validCronBearer.status === 200, 'Valid Bearer token authorization returns 200 OK');

  // -------------------------------------------------------------
  // TEST 2: Extended Search Coverage (Tickets, Quotes, Invoices)
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: Extended Search Coverage ---');

  const testSuffix = Date.now();
  const testCompany = await Company.create({
    name: `P10 Test Corp ${testSuffix}`,
    industry: 'Technology',
    ownerId: adminUser._id,
  });

  const testContact = await Contact.create({
    name: `P10 Jane Doe ${testSuffix}`,
    email: `jane.p10.${testSuffix}@example.com`,
    companyId: testCompany._id,
    ownerId: adminUser._id,
  });

  let pipeline = await Pipeline.findOne();
  if (!pipeline) {
    pipeline = await Pipeline.create({ name: 'Default Pipeline', isDefault: true });
  }
  let stage = await PipelineStage.findOne({ pipelineId: pipeline._id });
  if (!stage) {
    stage = await PipelineStage.create({ name: 'Discovery', pipelineId: pipeline._id, order: 0 });
  }

  const testDeal = await Deal.create({
    title: `P10 Mega Deal ${testSuffix}`,
    value: 50000,
    currency: 'USD',
    companyId: testCompany._id,
    contactId: testContact._id,
    pipelineId: pipeline._id,
    stageId: stage._id,
    ownerId: adminUser._id,
  });

  const testTicket = await Ticket.create({
    ticketNumber: `TKT-P10-${testSuffix}`,
    subject: `Database Deadlock In Production ${testSuffix}`,
    contactId: testContact._id,
    companyId: testCompany._id,
    priority: 'urgent',
    status: 'open',
    slaDueAt: new Date(Date.now() + 4 * 3600000),
    ownerId: adminUser._id,
  });

  const testQuote = await Quote.create({
    quoteNumber: `Q-P10-${testSuffix}`,
    dealId: testDeal._id,
    contactId: testContact._id,
    companyId: testCompany._id,
    status: 'sent',
    lineItems: [{ name: 'Cloud Migration', quantity: 1, unitPrice: 25000, lineTotal: 25000 }],
    subtotal: 25000,
    total: 25000,
    ownerId: adminUser._id,
  });

  const testInvoice = await Invoice.create({
    invoiceNumber: `INV-P10-${testSuffix}`,
    dealId: testDeal._id,
    contactId: testContact._id,
    companyId: testCompany._id,
    status: 'sent',
    lineItems: [{ name: 'Initial Milestone', quantity: 1, unitPrice: 15000, lineTotal: 15000 }],
    subtotal: 15000,
    total: 15000,
    amountPaid: 0,
    issuedDate: new Date(),
    dueDate: new Date(Date.now() + 30 * 86400000),
    ownerId: adminUser._id,
  });

  // Search by Ticket Number
  const searchByTicketNum = await fetch(
    `${TEST_BASE_URL}/api/search?q=${encodeURIComponent(testTicket.ticketNumber)}`,
    { headers: adminHeaders }
  );
  const ticketNumData = await searchByTicketNum.json();
  assert(ticketNumData.success === true, 'Search by ticketNumber returns 200 OK');
  assert(Array.isArray(ticketNumData.results.tickets), 'results.tickets is an array');
  assert(ticketNumData.results.tickets.length >= 1, 'Found matching ticket by ticketNumber');
  const foundTicket = ticketNumData.results.tickets.find((t) => t.id === testTicket._id.toString());
  assert(Boolean(foundTicket), 'Matched ticket found in results');
  assert(foundTicket.title.includes(testTicket.ticketNumber), 'Ticket result includes ticketNumber in title');
  assert(foundTicket.type === 'ticket', 'Ticket result type is "ticket"');
  assert(foundTicket.href === `/dashboard/tickets/${testTicket._id}`, 'Ticket result links to detail page');

  // Search by Ticket Subject
  const searchBySubject = await fetch(
    `${TEST_BASE_URL}/api/search?q=${encodeURIComponent('Database Deadlock In Production')}`,
    { headers: adminHeaders }
  );
  const subjectData = await searchBySubject.json();
  assert(subjectData.results.tickets.some((t) => t.id === testTicket._id.toString()), 'Found ticket by partial subject text');

  // Search by Quote Number
  const searchByQuote = await fetch(
    `${TEST_BASE_URL}/api/search?q=${encodeURIComponent(testQuote.quoteNumber)}`,
    { headers: adminHeaders }
  );
  const quoteData = await searchByQuote.json();
  assert(Array.isArray(quoteData.results.quotes), 'results.quotes is an array');
  const foundQuote = quoteData.results.quotes.find((q) => q.id === testQuote._id.toString());
  assert(Boolean(foundQuote), 'Found matching quote by quoteNumber');
  assert(foundQuote.title === testQuote.quoteNumber, 'Quote result title matches quoteNumber');
  assert(foundQuote.type === 'quote', 'Quote result type is "quote"');
  assert(foundQuote.href === `/dashboard/quotes/${testQuote._id}`, 'Quote result links to /dashboard/quotes/[id]');

  // Search by Invoice Number
  const searchByInvoice = await fetch(
    `${TEST_BASE_URL}/api/search?q=${encodeURIComponent(testInvoice.invoiceNumber)}`,
    { headers: adminHeaders }
  );
  const invoiceData = await searchByInvoice.json();
  assert(Array.isArray(invoiceData.results.invoices), 'results.invoices is an array');
  const foundInvoice = invoiceData.results.invoices.find((inv) => inv.id === testInvoice._id.toString());
  assert(Boolean(foundInvoice), 'Found matching invoice by invoiceNumber');
  assert(foundInvoice.title === testInvoice.invoiceNumber, 'Invoice result title matches invoiceNumber');
  assert(foundInvoice.type === 'invoice', 'Invoice result type is "invoice"');
  assert(foundInvoice.href === `/dashboard/invoices/${testInvoice._id}`, 'Invoice result links to /dashboard/invoices/[id]');

  // -------------------------------------------------------------
  // TEST 3: Search Server-Side Permission Gating
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Search Permission Gating ---');

  // Restricted user lacks tickets.view, quotes.view, invoices.view
  const restrictedSearch = await fetch(
    `${TEST_BASE_URL}/api/search?q=${encodeURIComponent('P10')}`,
    { headers: restrictedHeaders }
  );
  const restrictedData = await restrictedSearch.json();
  assert(restrictedData.success === true, 'Restricted search returns 200 OK');
  assert(restrictedData.results.tickets.length === 0, 'Restricted user gets 0 ticket results server-side');
  assert(restrictedData.results.quotes.length === 0, 'Restricted user gets 0 quote results server-side');
  assert(restrictedData.results.invoices.length === 0, 'Restricted user gets 0 invoice results server-side');
  assert(restrictedData.results.contacts.length >= 1, 'Restricted user can still search permitted Contacts');

  // -------------------------------------------------------------
  // TEST 4: Ticket Workflow Trigger — record_created
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Ticket Workflow — record_created ---');

  const testTag = await Tag.create({
    name: `P10-Urgent-${testSuffix}`,
    nameLower: `p10-urgent-${testSuffix}`.toLowerCase(),
    color: '#ef4444',
  });

  // Create workflow listening for ticket record_created
  const createdWf = await Workflow.create({
    name: `Auto Tag Urgent Tickets ${testSuffix}`,
    entityType: 'ticket',
    trigger: 'record_created',
    conditionLogic: 'all',
    conditions: [
      {
        field: 'priority',
        operator: 'equals',
        value: 'urgent',
      },
    ],
    actions: [
      {
        type: 'add_tag',
        params: { tagId: testTag._id.toString() },
      },
      {
        type: 'notify_user',
        params: {
          message: 'An urgent support ticket was created',
          recipientType: 'specific_user',
          recipientUserId: adminUser._id.toString(),
        },
      },
    ],
    isActive: true,
  });

  // Create a new urgent ticket via POST /api/tickets
  const postTicketRes = await fetch(`${TEST_BASE_URL}/api/tickets`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      subject: `Production Outage Test ${testSuffix}`,
      description: 'System down',
      priority: 'urgent',
      contactId: testContact._id.toString(),
      companyId: testCompany._id.toString(),
    }),
  });

  assert(postTicketRes.status === 201, 'POST /api/tickets returns 201 Created');
  const postTicketData = await postTicketRes.json();
  const newTicketId = postTicketData.ticket._id;

  // Verify WorkflowRun was recorded
  const createdRuns = await WorkflowRun.find({
    workflowId: createdWf._id,
    entityId: newTicketId,
  });
  assert(createdRuns.length === 1, 'WorkflowRun recorded for ticket record_created');
  assert(createdRuns[0].status === 'success', 'record_created workflow run status is success');
  assert(createdRuns[0].conditionsMatched === true, 'conditionsMatched is true');

  // Verify Tag was added to the ticket
  const taggedTicket = await Ticket.findById(newTicketId);
  assert(
    taggedTicket.tags.some((t) => t.toString() === testTag._id.toString()),
    'Ticket automatically received tag from workflow action'
  );

  // Verify Notification was created
  const notif = await Notification.findOne({
    userId: adminUser._id,
    message: 'An urgent support ticket was created',
  });
  assert(Boolean(notif), 'In-app notification created by workflow action');

  // -------------------------------------------------------------
  // TEST 5: Ticket Workflow Trigger — record_updated
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: Ticket Workflow — record_updated ---');

  const updatedWf = await Workflow.create({
    name: `Task On Ticket In-Progress ${testSuffix}`,
    entityType: 'ticket',
    trigger: 'record_updated',
    conditionLogic: 'all',
    conditions: [
      {
        field: 'status',
        operator: 'equals',
        value: 'in_progress',
      },
    ],
    actions: [
      {
        type: 'create_task',
        params: {
          title: `Investigate outage ${testSuffix}`,
          dueDateOffsetDays: 1,
          assigneeType: 'specific_user',
          assignedUserId: adminUser._id.toString(),
        },
      },
    ],
    isActive: true,
  });

  // Update ticket to in_progress via PUT /api/tickets/[id]
  const putTicketRes = await fetch(`${TEST_BASE_URL}/api/tickets/${newTicketId}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'in_progress' }),
  });
  assert(putTicketRes.status === 200, 'PUT /api/tickets/[id] returns 200 OK');

  const updateRuns = await WorkflowRun.find({
    workflowId: updatedWf._id,
    entityId: newTicketId,
  });
  assert(updateRuns.length === 1, 'WorkflowRun recorded for ticket record_updated');
  assert(updateRuns[0].status === 'success', 'record_updated workflow run status is success');

  // Verify Task was created
  const createdTask = await Activity.findOne({
    relatedToType: 'ticket',
    relatedToId: newTicketId,
    title: `Investigate outage ${testSuffix}`,
  });
  assert(Boolean(createdTask), 'Task activity created with relatedToType: "ticket"');

  // -------------------------------------------------------------
  // TEST 6: SLA Breach Trigger & Atomic Idempotency Guard
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: SLA Breach Cron & Idempotency Guard ---');

  // Create a ticket that has breached its SLA:
  // slaDueAt is 2 hours in the past, slaBreachNotifiedAt is null
  const breachedTicket = await Ticket.create({
    ticketNumber: `TKT-BREACH-${testSuffix}`,
    subject: `Overdue SLA Incident ${testSuffix}`,
    contactId: testContact._id,
    companyId: testCompany._id,
    priority: 'high',
    status: 'open',
    slaDueAt: new Date(Date.now() - 2 * 3600000), // 2 hours ago
    slaBreachNotifiedAt: null,
    ownerId: adminUser._id,
  });

  // Create workflow for ticket_sla_breached
  const slaWf = await Workflow.create({
    name: `SLA Breach Alert ${testSuffix}`,
    entityType: 'ticket',
    trigger: 'ticket_sla_breached',
    conditionLogic: 'all',
    conditions: [],
    actions: [
      {
        type: 'notify_user',
        params: {
          message: `SLA Breached for ${breachedTicket.ticketNumber}`,
          recipientType: 'specific_user',
          recipientUserId: adminUser._id.toString(),
        },
      },
    ],
    isActive: true,
  });

  // FIRST EXECUTION: Run cron endpoint
  const firstCronRes = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`, {
    headers: { 'x-cron-secret': process.env.CRON_SECRET },
  });
  assert(firstCronRes.status === 200, 'First cron call returns 200 OK');
  const firstCronData = await firstCronRes.json();
  assert(firstCronData.processedCount >= 1, `First cron processed >= 1 newly breached ticket (got ${firstCronData.processedCount})`);
  assert(
    firstCronData.tickets.some((t) => t.ticketNumber === breachedTicket.ticketNumber),
    'Breached ticket processed in first cron run'
  );

  // Verify ticket was stamped with slaBreachNotifiedAt
  const postCronTicket = await Ticket.findById(breachedTicket._id);
  assert(postCronTicket.slaBreachNotifiedAt !== null, 'ticket.slaBreachNotifiedAt is stamped with Date');
  assert(postCronTicket.slaBreachNotifiedAt instanceof Date, 'slaBreachNotifiedAt is a valid Date instance');

  // Verify WorkflowRun was recorded
  const firstSlaRuns = await WorkflowRun.find({
    workflowId: slaWf._id,
    entityId: breachedTicket._id,
  });
  assert(firstSlaRuns.length === 1, 'Exactly 1 WorkflowRun recorded for first breach');
  assert(firstSlaRuns[0].status === 'success', 'Breach workflow executed successfully');

  // SECOND EXECUTION (IDEMPOTENCY TEST): Run cron immediately a 2nd time against the exact same ticket
  const secondCronRes = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`, {
    headers: { 'x-cron-secret': process.env.CRON_SECRET },
  });
  assert(secondCronRes.status === 200, 'Second cron call returns 200 OK');
  const secondCronData = await secondCronRes.json();
  const reprocessed = secondCronData.tickets.some((t) => t.ticketNumber === breachedTicket.ticketNumber);
  assert(!reprocessed, 'Breached ticket was NOT reprocessed in second cron run (Idempotency Guard Active)');

  // Verify WorkflowRuns count is STILL exactly 1
  const secondSlaRuns = await WorkflowRun.find({
    workflowId: slaWf._id,
    entityId: breachedTicket._id,
  });
  assert(secondSlaRuns.length === 1, 'WorkflowRuns count remains strictly 1 — zero duplicate notifications created');

  // -------------------------------------------------------------
  // TEST 7: Reopening Reset & Fresh Breach Verification
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Reopening Reset Verification ---');

  // 7a. Resolve ticket -> terminal status
  await fetch(`${TEST_BASE_URL}/api/tickets/${breachedTicket._id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'resolved' }),
  });

  const resolvedTicket = await Ticket.findById(breachedTicket._id);
  assert(resolvedTicket.status === 'resolved', 'Ticket transitioned to resolved');

  // 7b. Reopen ticket from resolved -> open
  await fetch(`${TEST_BASE_URL}/api/tickets/${breachedTicket._id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'open' }),
  });

  const reopenedTicket = await Ticket.findById(breachedTicket._id);
  assert(reopenedTicket.status === 'open', 'Ticket reopened to open');
  assert(reopenedTicket.slaBreachNotifiedAt === null, 'slaBreachNotifiedAt successfully reset to null upon reopening');

  // 7c. Run cron again: Because it was reopened and deadline is still past, it is re-armed for fresh notification
  const reopenCronRes = await fetch(`${TEST_BASE_URL}/api/cron/check-sla-breaches`, {
    headers: { 'x-cron-secret': process.env.CRON_SECRET },
  });
  const reopenCronData = await reopenCronRes.json();
  assert(
    reopenCronData.tickets.some((t) => t.ticketNumber === breachedTicket.ticketNumber),
    'Reopened ticket processed once more under fresh breach cycle'
  );

  const thirdSlaRuns = await WorkflowRun.find({
    workflowId: slaWf._id,
    entityId: breachedTicket._id,
  });
  assert(thirdSlaRuns.length === 2, 'Exactly 2 total runs after intentional reopening lifecycle');

  // -------------------------------------------------------------
  // TEST 8: Priority Change SLA Recalculation & Breach Reset
  // -------------------------------------------------------------
  console.log('\n--- TEST 8: Priority Change Reset Verification ---');

  // Create ticket that was already notified
  const priorityTicket = await Ticket.create({
    ticketNumber: `TKT-PRIO-${testSuffix}`,
    subject: `Priority Shift Test ${testSuffix}`,
    contactId: testContact._id,
    companyId: testCompany._id,
    priority: 'low',
    status: 'open',
    slaDueAt: new Date(Date.now() - 3600000),
    slaBreachNotifiedAt: new Date(Date.now() - 1800000), // was marked notified
    ownerId: adminUser._id,
  });

  // Change priority to medium
  const prioUpdateRes = await fetch(`${TEST_BASE_URL}/api/tickets/${priorityTicket._id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ priority: 'medium' }),
  });
  assert(prioUpdateRes.status === 200, 'PUT /api/tickets/[id] priority update returns 200 OK');

  const updatedPrioTicket = await Ticket.findById(priorityTicket._id);
  assert(updatedPrioTicket.priority === 'medium', 'Priority updated to medium');
  assert(updatedPrioTicket.slaBreachNotifiedAt === null, 'slaBreachNotifiedAt reset to null on priority change');

  // -------------------------------------------------------------
  // TEST 9: Phase 1-9 Regressions Check
  // -------------------------------------------------------------
  console.log('\n--- TEST 9: Phase 1-9 Regressions Check ---');

  // Search returns contacts, companies, leads, deals
  const regressionSearch = await fetch(`${TEST_BASE_URL}/api/search?q=${encodeURIComponent('P10')}`, {
    headers: adminHeaders,
  });
  const regData = await regressionSearch.json();
  assert(regData.results.contacts.length >= 1, 'Phase 2A Contacts search preserved');
  assert(regData.results.companies.length >= 1, 'Phase 2A Companies search preserved');
  assert(regData.results.deals.length >= 1, 'Phase 2D Deals search preserved');

  // --- CLEANUP ---
  console.log('\n--- CLEANUP ---');
  await Ticket.deleteMany({ _id: { $in: [testTicket._id, newTicketId, breachedTicket._id, priorityTicket._id] } });
  await Quote.deleteMany({ _id: testQuote._id });
  await Invoice.deleteMany({ _id: testInvoice._id });
  await Deal.deleteMany({ _id: testDeal._id });
  await Contact.deleteMany({ _id: testContact._id });
  await Company.deleteMany({ _id: testCompany._id });
  await Tag.deleteMany({ _id: testTag._id });
  await Workflow.deleteMany({ _id: { $in: [createdWf._id, updatedWf._id, slaWf._id] } });
  await WorkflowRun.deleteMany({ workflowId: { $in: [createdWf._id, updatedWf._id, slaWf._id] } });
  await Notification.deleteMany({
    $or: [
      ...(notif?._id ? [{ _id: notif._id }] : []),
      { userId: adminUser._id, message: { $regex: testSuffix.toString() } },
      { userId: adminUser._id, message: 'An urgent support ticket was created', createdAt: { $gte: suiteStart } },
    ],
  });
  await Activity.deleteMany({ relatedToId: { $in: [testTicket._id, newTicketId, breachedTicket._id] } });
  await User.findByIdAndDelete(restrictedUser._id);
  await Role.findByIdAndDelete(restrictedRole._id);
  if (!preCounterKeys.has('ticket')) {
    await Counter.deleteMany({ key: 'ticket' });
  }
  assert(true, 'Test fixtures cleaned up successfully');

  await mongoose.disconnect();

  console.log('\n======================================================');
  console.log(`PHASE 10 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Phase 10 test failed with unhandled exception:', err);
  process.exit(1);
});
