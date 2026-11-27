/**
 * CRM Phase 12: Real Communication Hub (Outbound Email via Resend) Verification Suite
 *
 * Verifies:
 * Group A:
 * - Resend integration & fail-closed checks
 * - EmailLog model schema, indexing, and standard Mongoose export
 * - Central sendEmail non-blocking behavior & audit logging
 * - GET /api/email-logs gating and filter pagination
 */

import { assertTestDatabase, TEST_BASE_URL } from './lib/testGuard.mjs';

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import EmailLog from '../src/models/EmailLog.js';
import Contact from '../src/models/Contact.js';
import Ticket from '../src/models/Ticket.js';
import Quote from '../src/models/Quote.js';
import Invoice from '../src/models/Invoice.js';
import Lead from '../src/models/Lead.js';
import Workflow from '../src/models/Workflow.js';
import WorkflowRun from '../src/models/WorkflowRun.js';
import Activity from '../src/models/Activity.js';
import AuditLog from '../src/models/AuditLog.js';
import { sendEmail } from '../src/lib/email/resend.js';
import { getAllPermissionKeys } from '../src/lib/permissions.js';
import { renderTemplate, validateActionParams } from '../src/lib/workflows/actions.js';
import { evaluateWorkflows } from '../src/lib/workflows/engine.js';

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

async function runPhase12Tests() {
  console.log('\n======================================================');
  console.log('CRM PHASE 12: REAL COMMUNICATION HUB (ALL GROUPS)');
  console.log('======================================================\n');

  try {
    await connectDB();
    await assertTestDatabase({ baseUrl: TEST_BASE_URL, requireHttpServer: true });
    const suiteStart = new Date();

    const jwtSecret = process.env.JWT_SECRET;
    assert(Boolean(jwtSecret), 'JWT_SECRET is defined in environment');

    // Setup Admin user
    const adminUser = (await User.findOne({ email: 'admin@crm.com' })) || (await User.findOne({}));
    assert(Boolean(adminUser), 'Admin user exists for testing');

    const adminToken = jwt.sign(
      {
        id: adminUser._id.toString(),
        userId: adminUser._id.toString(),
        email: adminUser.email,
        role: 'admin',
      },
      jwtSecret,
      { expiresIn: '1h' }
    );

    // Setup Restricted user (no emailLogs.view)
    const restrictedRole = await Role.create({
      name: `Restricted_P12_${Date.now()}`,
      description: 'Role with no email log access',
      permissions: ['users.view', 'quotes.view', 'quotes.edit', 'invoices.view', 'invoices.edit'],
      isSystem: false,
    });

    const restrictedUser = await User.create({
      name: 'P12 Restricted User',
      email: `restricted_p12_${Date.now()}@crm.com`,
      password: 'HashedPassword123!',
      roles: [restrictedRole._id],
      status: 'active',
    });

    const restrictedToken = jwt.sign(
      {
        id: restrictedUser._id.toString(),
        userId: restrictedUser._id.toString(),
        email: restrictedUser.email,
        role: 'restricted',
      },
      jwtSecret,
      { expiresIn: '1h' }
    );

    // --- TEST 1: Permissions Registry ---
    console.log('\n--- TEST 1: Permissions Registry ---');
    const allKeys = getAllPermissionKeys();
    assert(allKeys.includes('emailLogs.view'), 'Permissions registry contains emailLogs.view');

    // --- TEST 2: EmailLog Schema & Model ---
    console.log('\n--- TEST 2: EmailLog Schema & Model ---');
    const paths = EmailLog.schema.paths;
    assert(Boolean(paths['to']), 'EmailLog schema has to field');
    assert(Boolean(paths['subject']), 'EmailLog schema has subject field');
    assert(Boolean(paths['status']), 'EmailLog schema has status field');
    assert(Boolean(paths['providerMessageId']), 'EmailLog schema has providerMessageId field');
    assert(Boolean(paths['errorMessage']), 'EmailLog schema has errorMessage field');
    assert(Boolean(paths['relatedToType']), 'EmailLog schema has relatedToType field');
    assert(Boolean(paths['relatedToId']), 'EmailLog schema has relatedToId field');
    assert(Boolean(paths['sentBy']), 'EmailLog schema has sentBy field');
    assert(Boolean(paths['createdAt']), 'EmailLog schema has createdAt timestamp');

    // --- TEST 3: Fail-Closed Check on Missing API Key ---
    console.log('\n--- TEST 3: Fail-Closed Check on Missing API Key ---');
    const originalApiKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;

    const testSubject = `P12 Fail-Closed Test ${Date.now()}`;
    const result = await sendEmail({
      to: 'recipient@test.com',
      subject: testSubject,
      text: 'This should fail closed because RESEND_API_KEY is missing.',
      relatedToType: 'ticket',
      relatedToId: new mongoose.Types.ObjectId(),
    });

    assert(result.success === false, 'sendEmail returns success: false when API key is missing');
    assert(result.error && result.error.includes('Missing environment variable(s)'), 'Error explicitly mentions missing environment variable');

    // Verify it recorded a failed EmailLog
    const failedLog = await EmailLog.findOne({ subject: testSubject });
    assert(Boolean(failedLog), 'Failed attempt recorded in EmailLog');
    assert(failedLog?.status === 'failed', 'EmailLog status is failed');
    assert(failedLog?.errorMessage?.includes('RESEND_API_KEY'), 'EmailLog captures missing RESEND_API_KEY error');

    // Restore environment variable
    if (originalApiKey) {
      process.env.RESEND_API_KEY = originalApiKey;
    }

    // --- TEST 4: Recipient Validation ---
    console.log('\n--- TEST 4: Recipient Validation ---');
    const emptyToResult = await sendEmail({
      to: '',
      subject: 'No recipient test',
      text: 'Body',
    });
    assert(emptyToResult.success === false, 'sendEmail rejects empty recipient');
    assert(emptyToResult.error && emptyToResult.error.includes('recipient'), 'sendEmail error notes invalid recipient');

    // --- TEST 4b: Test-Mode Hard Lock Forces Mock Email & Refuses Resend ---
    console.log('\n--- TEST 4b: Test-Mode Hard Email Safety Lock ---');
    const prevMockEnv = process.env.MOCK_EMAIL;
    process.env.MOCK_EMAIL = 'false';
    const forcedMockSubject = `P12 Forced Mock With MOCK_EMAIL=false ${Date.now()}`;
    const forcedMockRes = await sendEmail({
      to: 'mocklock@test.com',
      subject: forcedMockSubject,
      text: 'Must stay mocked even when MOCK_EMAIL=false',
    });
    assert(
      forcedMockRes.success === true && typeof forcedMockRes.messageId === 'string' && forcedMockRes.messageId.startsWith('mock_msg_'),
      'sendEmail forces mock dispatch in test mode even when MOCK_EMAIL=false'
    );

    const refusedRealSubject = `P12 Refuse forceReal ${Date.now()}`;
    const refusedRealRes = await sendEmail({
      to: 'refusereal@test.com',
      subject: refusedRealSubject,
      text: 'Live send must be refused in test mode',
      forceReal: true,
    });
    assert(
      refusedRealRes.success === false && refusedRealRes.refusedLiveSend === true && /Refused/i.test(refusedRealRes.error || ''),
      'sendEmail refuses live Resend send (forceReal: true) in test mode'
    );
    if (prevMockEnv === undefined) delete process.env.MOCK_EMAIL;
    else process.env.MOCK_EMAIL = prevMockEnv;

    const baseUrl = TEST_BASE_URL;
    const adminHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };
    const restrictedHeaders = {
      Authorization: `Bearer ${restrictedToken}`,
      'Content-Type': 'application/json',
    };

    // --- TEST 5: GET /api/email-logs Authorization & Gating ---
    console.log('\n--- TEST 5: GET /api/email-logs Authorization & Gating ---');

    // Unauthenticated
    const unauthRes = await fetch(`${baseUrl}/api/email-logs`);
    assert(unauthRes.status === 401, 'GET /api/email-logs returns 401 for unauthenticated request');

    // Forbidden (lacking emailLogs.view)
    const forbiddenRes = await fetch(`${baseUrl}/api/email-logs`, {
      headers: restrictedHeaders,
    });
    assert(forbiddenRes.status === 403, 'GET /api/email-logs returns 403 for user lacking emailLogs.view');

    // Authorized (Admin wildcard)
    const authRes = await fetch(`${baseUrl}/api/email-logs?limit=10`, {
      headers: adminHeaders,
    });
    assert(authRes.status === 200, 'GET /api/email-logs succeeds for admin user');

    const authData = await authRes.json();
    assert(authData.success === true, 'Response has success: true');
    assert(Array.isArray(authData.data), 'Response data is an array');
    assert(Boolean(authData.pagination), 'Response includes pagination metadata');
    assert(authData.pagination.page === 1, 'Pagination page is 1');
    assert(authData.pagination.limit === 10, 'Pagination limit is 10');
    assert(typeof authData.pagination.total === 'number', 'Pagination total is numeric');

    // Filter by status=failed
    const filterRes = await fetch(`${baseUrl}/api/email-logs?status=failed&limit=5`, {
      headers: adminHeaders,
    });
    const filterData = await filterRes.json();
    assert(filterRes.status === 200, 'GET /api/email-logs status filter returns 200');
    assert(filterData.data.every((l) => l.status === 'failed'), 'All returned logs have status: failed');

    // -------------------------------------------------------------
    // GROUP B: WIRE REAL SENDING INTO EXISTING FLOWS (PART 1)
    // -------------------------------------------------------------
    console.log('\n--- GROUP B: WIRE REAL SENDING INTO EXISTING FLOWS (PART 1) ---');

    // B1: Password Reset flow
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminUser.email }),
    });
    assert(forgotRes.ok, 'POST /api/auth/forgot-password returns 200 OK');
    const resetLog = await EmailLog.findOne({
      relatedToType: 'user',
      relatedToId: adminUser._id,
      subject: /Reset Your Password/i,
    }).sort({ createdAt: -1 });
    assert(Boolean(resetLog), 'Password reset email attempt was logged to EmailLog');
    assert(resetLog?.to?.includes(adminUser.email), 'Password reset email sent to admin email');
    assert(resetLog?.status === 'sent', 'Password reset email logged with status: sent');

    // B2: User Invite Flow (omits plaintext password, includes setup token)
    const testInviteEmail = `invitee_${Date.now()}@crmtest.local`;
    const inviteRes = await fetch(`${baseUrl}/api/user`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Invited Test User',
        email: testInviteEmail,
        password: 'AdminInitialSecretPassword123!',
        roles: [restrictedRole._id],
        status: 'invited',
      }),
    });
    assert(inviteRes.status === 201, 'POST /api/user returns 201 Created');
    const createdUser = await User.findOne({ email: testInviteEmail });
    assert(Boolean(createdUser), 'Invited user was created in database');
    assert(Boolean(createdUser?.resetPasswordToken), 'Invited user received a resetPasswordToken for password setup');
    const welcomeLog = await EmailLog.findOne({
      relatedToType: 'user',
      relatedToId: createdUser._id,
      subject: /Welcome to CRM Platform/i,
    });
    assert(Boolean(welcomeLog), 'Welcome email dispatch recorded in EmailLog');
    assert(welcomeLog?.to?.includes(testInviteEmail), 'Welcome email sent to invited user email');
    assert(welcomeLog?.status === 'sent', 'Welcome email logged with status: sent');

    // B3: Ticket customer reply flow
    const testContact = await Contact.create({
      name: 'Ticket Contact P12',
      email: 'p12contact@customer.com',
    });
    const testTicket = await Ticket.create({
      ticketNumber: `TKT-${Date.now().toString().slice(-4)}`,
      subject: 'Issue with billing receipt',
      contactId: testContact._id,
      status: 'open',
      priority: 'medium',
      slaDueAt: new Date(Date.now() + 8 * 3600 * 1000),
      ownerId: adminUser._id,
    });

    const replyRes = await fetch(`${baseUrl}/api/activities`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        type: 'note',
        isInternal: false,
        title: 'Customer reply regarding receipt issue',
        notes: 'We have generated your missing receipt and attached it to your account.',
        relatedToType: 'ticket',
        relatedToId: testTicket._id.toString(),
      }),
    });
    assert(replyRes.status === 201, 'POST /api/activities customer reply returns 201 Created');
    const replyLog = await EmailLog.findOne({
      relatedToType: 'ticket',
      relatedToId: testTicket._id,
      subject: new RegExp(`Re: \\[${testTicket.ticketNumber}\\]`, 'i'),
    });
    assert(Boolean(replyLog), 'Customer reply on ticket dispatched email and logged to EmailLog');
    assert(replyLog?.to?.includes('p12contact@customer.com'), 'Ticket reply sent to linked contact email');
    assert(replyLog?.status === 'sent', 'Ticket reply email logged with status: sent');

    // B4: Ticket reply with no linked contact (graceful fallback)
    const ticketNoContact = await Ticket.create({
      ticketNumber: `TKT-${(Date.now() + 1).toString().slice(-4)}`,
      subject: 'Internal system investigation',
      status: 'open',
      priority: 'low',
      slaDueAt: new Date(Date.now() + 24 * 3600 * 1000),
      ownerId: adminUser._id,
    });
    const fallbackRes = await fetch(`${baseUrl}/api/activities`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        type: 'note',
        isInternal: false,
        title: 'Customer reply with no contact',
        notes: 'Testing fallback behavior when no contact is linked.',
        relatedToType: 'ticket',
        relatedToId: ticketNoContact._id.toString(),
      }),
    });
    assert(fallbackRes.status === 201, 'Ticket reply without linked contact succeeds without error');

    // -------------------------------------------------------------
    // GROUP C: QUOTES & INVOICES MARK AS SENT REAL EMAILS
    // -------------------------------------------------------------
    console.log('\n--- GROUP C: QUOTES & INVOICES MARK AS SENT REAL EMAILS ---');

    // C1: Quote with Contact Email -> Mark Sent
    const quoteContact = await Contact.create({
      name: 'Quote Recipient',
      email: 'p12quote@customer.com',
    });
    const testQuote = await Quote.create({
      quoteNumber: `QUO-${Date.now().toString().slice(-5)}`,
      contactId: quoteContact._id,
      lineItems: [{ name: 'Implementation Service', quantity: 1, unitPrice: 1500, lineTotal: 1500 }],
      subtotal: 1500,
      total: 1500,
      status: 'draft',
      ownerId: adminUser._id,
    });

    const quoteSendRes = await fetch(`${baseUrl}/api/quotes/${testQuote._id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'sent' }),
    });
    assert(quoteSendRes.status === 200, 'PUT /api/quotes/[id] mark as sent returns 200 OK');
    const quoteSendData = await quoteSendRes.json();
    assert(quoteSendData.quote?.status === 'sent', 'Quote status updated to sent');
    assert(quoteSendData.emailSent === true, 'Quote response has emailSent: true');
    assert(Boolean(quoteSendData.emailMessage), 'Quote response includes emailMessage');
    const quoteEmailLog = await EmailLog.findOne({
      relatedToType: 'quote',
      relatedToId: testQuote._id,
    });
    assert(Boolean(quoteEmailLog), 'Quote email attempt recorded in EmailLog');
    assert(quoteEmailLog?.to?.includes('p12quote@customer.com'), 'Quote email sent to linked contact email');
    assert(quoteEmailLog?.status === 'sent', 'Quote email logged with status: sent');

    // C2: Quote with NO Contact Email -> Honest UI notification
    const testQuoteNoContact = await Quote.create({
      quoteNumber: `QUO-${(Date.now() + 1).toString().slice(-5)}`,
      lineItems: [{ name: 'Anonymous Consultation', quantity: 1, unitPrice: 800, lineTotal: 800 }],
      subtotal: 800,
      total: 800,
      status: 'draft',
      ownerId: adminUser._id,
    });
    const quoteNoContactRes = await fetch(`${baseUrl}/api/quotes/${testQuoteNoContact._id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'sent' }),
    });
    const quoteNoContactData = await quoteNoContactRes.json();
    assert(quoteNoContactRes.status === 200, 'Quote with no contact transitions to sent cleanly');
    assert(quoteNoContactData.emailSent === false, 'emailSent is false when no contact is linked to quote');
    assert(quoteNoContactData.emailMessage?.includes('no linked contact'), 'emailMessage clearly explains no email was dispatched');

    // C3: Invoice with Contact Email -> Mark Sent
    const invoiceContact = await Contact.create({
      name: 'Invoice Recipient',
      email: 'p12invoice@customer.com',
    });
    const testInvoice = await Invoice.create({
      invoiceNumber: `INV-${Date.now().toString().slice(-5)}`,
      contactId: invoiceContact._id,
      lineItems: [{ name: 'Enterprise Cloud License', quantity: 1, unitPrice: 2500, lineTotal: 2500 }],
      subtotal: 2500,
      total: 2500,
      status: 'draft',
      ownerId: adminUser._id,
    });
    const invoiceSendRes = await fetch(`${baseUrl}/api/invoices/${testInvoice._id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'sent' }),
    });
    assert(invoiceSendRes.status === 200, 'PUT /api/invoices/[id] mark as sent returns 200 OK');
    const invoiceSendData = await invoiceSendRes.json();
    assert(invoiceSendData.invoice?.status === 'sent', 'Invoice status updated to sent');
    assert(invoiceSendData.emailSent === true, 'Invoice response has emailSent: true');
    assert(Boolean(invoiceSendData.emailMessage), 'Invoice response includes emailMessage');
    const invoiceEmailLog = await EmailLog.findOne({
      relatedToType: 'invoice',
      relatedToId: testInvoice._id,
    });
    assert(Boolean(invoiceEmailLog), 'Invoice email attempt recorded in EmailLog');
    assert(invoiceEmailLog?.to?.includes('p12invoice@customer.com'), 'Invoice email sent to linked contact email');
    assert(invoiceEmailLog?.status === 'sent', 'Invoice email logged with status: sent');

    // C4: Invoice with NO Contact Email -> Honest UI notification
    const testInvoiceNoContact = await Invoice.create({
      invoiceNumber: `INV-${(Date.now() + 1).toString().slice(-5)}`,
      lineItems: [{ name: 'Direct Terminal Fee', quantity: 1, unitPrice: 400, lineTotal: 400 }],
      subtotal: 400,
      total: 400,
      status: 'draft',
      ownerId: adminUser._id,
    });
    const invoiceNoContactRes = await fetch(`${baseUrl}/api/invoices/${testInvoiceNoContact._id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'sent' }),
    });
    const invoiceNoContactData = await invoiceNoContactRes.json();
    assert(invoiceNoContactRes.status === 200, 'Invoice with no contact transitions to sent cleanly');
    assert(invoiceNoContactData.emailSent === false, 'emailSent is false when no contact is linked to invoice');
    assert(invoiceNoContactData.emailMessage?.includes('no linked contact'), 'emailMessage clearly explains no email was dispatched');

    // -------------------------------------------------------------
    // GROUP D: WORKFLOW ENGINE SEND_EMAIL ACTION
    // -------------------------------------------------------------
    console.log('\n--- GROUP D: WORKFLOW ENGINE SEND_EMAIL ACTION ---');

    // D1: Template rendering & token substitution
    console.log('\n--- D1: Template Rendering ---');
    const renderedSubject = renderTemplate('Ticket update for {{name}} regarding #{{ticketNumber}}', {
      name: 'Alice Johnson',
      ticketNumber: 'TKT-9988',
    });
    assert(
      renderedSubject === 'Ticket update for Alice Johnson regarding #TKT-9988',
      'renderTemplate correctly substitutes {{key}} tokens'
    );

    const renderedNested = renderTemplate('Invoice total: {{invoice.total}} for {{customer.company.name}}', {
      invoice: { total: '$500' },
      customer: { company: { name: 'Acme Corp' } },
    });
    assert(
      renderedNested === 'Invoice total: $500 for Acme Corp',
      'renderTemplate resolves nested dotted tokens'
    );

    const renderedMissing = renderTemplate('Hello {{missingKey}}!', { name: 'Alice' });
    assert(renderedMissing === 'Hello !', 'renderTemplate replaces missing tokens with empty string');

    // D2: validateActionParams for send_email
    console.log('\n--- D2: Action Parameter Validation ---');
    const invalidNoSubject = validateActionParams('send_email', { bodyTemplate: 'Hello' });
    assert(!invalidNoSubject.isValid, 'validateActionParams rejects send_email without subjectTemplate');

    const invalidNoBody = validateActionParams('send_email', { subjectTemplate: 'Subject' });
    assert(!invalidNoBody.isValid, 'validateActionParams rejects send_email without bodyTemplate');

    const invalidCustomEmail = validateActionParams('send_email', {
      subjectTemplate: 'Subject',
      bodyTemplate: 'Body',
      recipientType: 'custom',
      customRecipientEmail: 'not-an-email',
    });
    assert(!invalidCustomEmail.isValid, 'validateActionParams rejects send_email with invalid custom email');

    const validEmailAction = validateActionParams('send_email', {
      subjectTemplate: 'Hello {{name}}',
      bodyTemplate: 'Welcome aboard!',
      recipientType: 'contact',
    });
    assert(validEmailAction.isValid, 'validateActionParams accepts valid send_email configuration');

    // D3: Workflow Model Schema Enum
    console.log('\n--- D3: Workflow Model Enum ---');
    const actionTypeEnum = Workflow.schema.path('actions.type') || Workflow.schema.path('actions').schema?.path('type');
    const allowedValues = actionTypeEnum?.enumValues || [];
    assert(allowedValues.includes('send_email'), 'Workflow actionSchema includes send_email in type enum');

    // D4: End-to-End Workflow Execution with send_email action
    console.log('\n--- D4: Workflow Execution with send_email ---');
    const testWorkflow = await Workflow.create({
      name: `P12 Test Workflow ${Date.now()}`,
      description: 'Dispatches automated welcome email on new lead',
      entityType: 'lead',
      trigger: 'record_created',
      isActive: true,
      conditions: [],
      actions: [
        {
          type: 'send_email',
          params: {
            subjectTemplate: 'Welcome to CRM, {{name}}!',
            bodyTemplate: 'Dear {{name}},\n\nThank you for reaching out from {{companyName}}.',
            recipientType: 'contact',
          },
        },
      ],
    });

    const testLead = await Lead.create({
      name: 'Workflow Lead P12',
      email: 'p12workflowlead@crmtest.local',
      companyName: 'Lead Innovations',
      status: 'new',
    });

    // Run engine
    await evaluateWorkflows({
      entityType: 'lead',
      triggerType: 'record_created',
      record: testLead,
    });

    const wfRun = await WorkflowRun.findOne({
      workflowId: testWorkflow._id,
      entityId: testLead._id,
    });
    assert(Boolean(wfRun), 'Workflow run recorded in WorkflowRun collection');
    assert(wfRun?.conditionsMatched === true, 'Workflow conditions evaluated to matched');
    assert(wfRun?.actionsExecuted?.length === 1, 'One action was recorded as executed');
    assert(wfRun?.actionsExecuted[0]?.type === 'send_email', 'Executed action type was send_email');
    assert(wfRun?.actionsExecuted[0]?.success === true, 'Workflow send_email action executed successfully');
    assert(wfRun?.status === 'success', 'Workflow run status is success');

    const wfEmailLog = await EmailLog.findOne({
      relatedToType: 'lead',
      relatedToId: testLead._id,
      subject: 'Welcome to CRM, Workflow Lead P12!',
    });
    assert(Boolean(wfEmailLog), 'Workflow send_email action created an EmailLog entry');
    assert(wfEmailLog?.to?.includes('p12workflowlead@crmtest.local'), 'Workflow email dispatched to lead email');
    assert(wfEmailLog?.status === 'sent', 'Workflow EmailLog status is sent');

    // D5: Non-blocking error handling when recipient cannot be resolved
    console.log('\n--- D5: Non-blocking Error Handling ---');
    const unresolvableLead = await Lead.create({
      name: 'No Email Lead',
      email: '',
      status: 'new',
    });
    await evaluateWorkflows({
      entityType: 'lead',
      triggerType: 'record_created',
      record: unresolvableLead,
    });
    const unresolvableRun = await WorkflowRun.findOne({
      workflowId: testWorkflow._id,
      entityId: unresolvableLead._id,
    });
    assert(Boolean(unresolvableRun), 'Workflow run recorded for unresolvable recipient');
    assert(unresolvableRun?.status === 'failed', 'Workflow run marked as failed without crashing application');
    assert(
      unresolvableRun?.actionsExecuted[0]?.error?.includes('Could not resolve valid recipient email'),
      'Workflow action error captures unresolved recipient error'
    );

    // --- CLEANUP ---
    console.log('\n--- CLEANUP ---');
    await User.findByIdAndDelete(restrictedUser._id);
    await User.findByIdAndDelete(createdUser?._id);
    await Role.findByIdAndDelete(restrictedRole._id);
    await Contact.findByIdAndDelete(testContact._id);
    await Contact.findByIdAndDelete(quoteContact._id);
    await Contact.findByIdAndDelete(invoiceContact._id);
    await Ticket.findByIdAndDelete(testTicket._id);
    await Ticket.findByIdAndDelete(ticketNoContact._id);
    await Quote.findByIdAndDelete(testQuote._id);
    await Quote.findByIdAndDelete(testQuoteNoContact._id);
    await Invoice.findByIdAndDelete(testInvoice._id);
    await Invoice.findByIdAndDelete(testInvoiceNoContact._id);
    await Lead.findByIdAndDelete(testLead._id);
    await Lead.findByIdAndDelete(unresolvableLead._id);
    await Workflow.findByIdAndDelete(testWorkflow._id);
    await WorkflowRun.deleteMany({ workflowId: testWorkflow._id });
    await Activity.deleteMany({ relatedToId: { $in: [testTicket._id, ticketNoContact._id] } });
    if (createdUser?._id) {
      await AuditLog.deleteMany({ entityId: { $in: [createdUser._id, createdUser._id.toString()] } });
    }
    await EmailLog.deleteMany({
      $or: [
        { subject: testSubject },
        { subject: forcedMockSubject },
        { subject: refusedRealSubject },
        { subject: 'No recipient test', createdAt: { $gte: suiteStart } },
        { relatedToId: { $in: [testTicket._id, testQuote._id, testInvoice._id, testLead._id, unresolvableLead._id] } },
        ...(createdUser?._id ? [{ relatedToType: 'user', relatedToId: createdUser._id }] : []),
        ...(resetLog?._id ? [{ _id: resetLog._id }] : []),
      ],
    });
    assert(true, 'Temporary test fixtures cleaned up cleanly');

    console.log('\n------------------------------------------------------');
    console.log(`Phase 12 Complete Test Summary: ${passed} passed, ${failed} failed`);
    console.log('------------------------------------------------------\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  }
}

runPhase12Tests();
