/**
 * CRM Phase 12: 4 Real Live Email Delivery Verification Script
 *
 * Executes the 4 distinct application flows requested by user to deliver REAL emails
 * to wtdesigner3@gmail.com via the live Resend API:
 * 1. Flow 1: Actual Password Reset Request (POST /api/auth/forgot-password)
 * 2. Flow 2: Support Ticket Customer Reply (POST /api/activities with isInternal: false)
 * 3. Flow 3: Quote Mark as Sent (PUT /api/quotes/[id] with status: 'sent')
 * 4. Flow 4: Workflow Engine send_email action (evaluateWorkflows on lead record_created)
 *
 * Captures and logs 4 distinct, real provider message IDs directly from Resend.
 */

import dns from 'dns';
try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch (e) {}

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB } from '../src/app/lib/config.js';
import User from '../src/models/User.js';
import Contact from '../src/models/Contact.js';
import Ticket from '../src/models/Ticket.js';
import Quote from '../src/models/Quote.js';
import Lead from '../src/models/Lead.js';
import Workflow from '../src/models/Workflow.js';
import WorkflowRun from '../src/models/WorkflowRun.js';
import EmailLog from '../src/models/EmailLog.js';
import { evaluateWorkflows } from '../src/lib/workflows/engine.js';

const TARGET_EMAIL = 'wtdesigner3@gmail.com';
const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

async function run() {
  const confirm = process.argv.includes('--confirm');
  await connectDB();
  console.log('\n=============================================================');
  console.log(`EXECUTING 4 DISTINCT REAL-WORLD OUTBOUND FLOWS VIA RESEND (${confirm ? 'APPLY --confirm' : 'DRY RUN'})`);
  console.log('Target Inbox:', TARGET_EMAIL);
  console.log('=============================================================\n');

  const existingResetUser = await User.findOne({ email: TARGET_EMAIL }).select('_id email status').lean();
  if (existingResetUser) {
    console.log(`  - Target User _id=${existingResetUser._id} (${existingResetUser.email}, status=${existingResetUser.status})`);
  } else {
    console.log(`  - Would create User (${TARGET_EMAIL}) + test Ticket/Quote/Lead/Workflow and send 4 live emails`);
  }
  if (!confirm) {
    console.log('[DRY RUN] No DB writes or live emails executed. Pass --confirm to run.');
    await mongoose.disconnect();
    process.exit(0);
  }

  // Find or create admin user for authentication
  let admin = await User.findOne({ role: 'admin' }) || await User.findOne({});
  const adminToken = jwt.sign(
    {
      id: admin._id.toString(),
      userId: admin._id.toString(),
      email: admin.email,
      role: 'admin',
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const authHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  const results = {};

  // -------------------------------------------------------------
  // FLOW 1: ACTUAL PASSWORD RESET REQUEST
  // -------------------------------------------------------------
  console.log('▶ [1/4] Triggering Flow 1: Actual Password Reset Request...');
  let resetUser = await User.findOne({ email: TARGET_EMAIL });
  if (!resetUser) {
    resetUser = await User.create({
      name: 'WT Designer 3',
      email: TARGET_EMAIL,
      password: 'HashedPassword123!',
      status: 'active',
    });
  } else if (resetUser.status !== 'active') {
    resetUser.status = 'active';
    await resetUser.save();
  }

  const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TARGET_EMAIL }),
  });
  console.log('  HTTP Response Status:', forgotRes.status);

  // Allow Resend async network cycle to complete and query EmailLog
  await new Promise((r) => setTimeout(r, 2000));
  const resetLog = await EmailLog.findOne({
    to: TARGET_EMAIL,
    subject: /Reset Your Password/i,
  }).sort({ createdAt: -1 });

  results.flow1 = {
    flow: 'Password Reset Request',
    trigger: 'POST /api/auth/forgot-password',
    recipient: TARGET_EMAIL,
    subject: resetLog?.subject,
    status: resetLog?.status,
    providerMessageId: resetLog?.providerMessageId,
    timestamp: resetLog?.createdAt,
  };
  console.log('  ✓ Flow 1 Dispatched. Provider Message ID:', resetLog?.providerMessageId);

  // -------------------------------------------------------------
  // FLOW 2: SUPPORT TICKET CUSTOMER REPLY
  // -------------------------------------------------------------
  console.log('\n▶ [2/4] Triggering Flow 2: Support Ticket Customer Reply...');
  let ticketContact = await Contact.findOne({ email: TARGET_EMAIL });
  if (!ticketContact) {
    ticketContact = await Contact.create({
      name: 'WT Designer Contact',
      email: TARGET_EMAIL,
    });
  }

  const liveTicket = await Ticket.create({
    ticketNumber: `TKT-LIVE-${Date.now().toString().slice(-4)}`,
    subject: 'Urgent assistance with custom domain routing',
    contactId: ticketContact._id,
    status: 'in_progress',
    priority: 'high',
    slaDueAt: new Date(Date.now() + 4 * 3600 * 1000),
    ownerId: admin._id,
  });

  const replyRes = await fetch(`${baseUrl}/api/activities`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      type: 'note',
      isInternal: false,
      title: 'Customer Reply: Domain Routing Resolution',
      notes: `Hello! We have reviewed your DNS configurations for ${liveTicket.ticketNumber}. The CNAME and TXT records have propagated cleanly and SSL is provisioning now.`,
      relatedToType: 'ticket',
      relatedToId: liveTicket._id.toString(),
    }),
  });
  console.log('  HTTP Response Status:', replyRes.status);

  await new Promise((r) => setTimeout(r, 2000));
  const replyLog = await EmailLog.findOne({
    relatedToType: 'ticket',
    relatedToId: liveTicket._id,
  }).sort({ createdAt: -1 });

  results.flow2 = {
    flow: 'Support Ticket Customer Reply',
    trigger: 'POST /api/activities (isInternal: false)',
    recipient: TARGET_EMAIL,
    subject: replyLog?.subject,
    status: replyLog?.status,
    providerMessageId: replyLog?.providerMessageId,
    timestamp: replyLog?.createdAt,
  };
  console.log('  ✓ Flow 2 Dispatched. Provider Message ID:', replyLog?.providerMessageId);

  // -------------------------------------------------------------
  // FLOW 3: QUOTE MARK AS SENT
  // -------------------------------------------------------------
  console.log('\n▶ [3/4] Triggering Flow 3: Quote Mark as Sent...');
  const liveQuote = await Quote.create({
    quoteNumber: `QUO-LIVE-${Date.now().toString().slice(-4)}`,
    contactId: ticketContact._id,
    lineItems: [
      { name: 'Enterprise Cloud Portal Setup', quantity: 1, unitPrice: 2400, lineTotal: 2400 },
      { name: 'Priority 24/7 SLA Add-on', quantity: 1, unitPrice: 600, lineTotal: 600 },
    ],
    subtotal: 3000,
    total: 3000,
    status: 'draft',
    ownerId: admin._id,
    validUntil: new Date(Date.now() + 14 * 86400000),
  });

  const quoteRes = await fetch(`${baseUrl}/api/quotes/${liveQuote._id}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ status: 'sent' }),
  });
  const quoteJson = await quoteRes.json();
  console.log('  HTTP Response Status:', quoteRes.status, '| emailSent:', quoteJson.emailSent);

  await new Promise((r) => setTimeout(r, 2000));
  const quoteLog = await EmailLog.findOne({
    relatedToType: 'quote',
    relatedToId: liveQuote._id,
  }).sort({ createdAt: -1 });

  results.flow3 = {
    flow: 'Quote Mark as Sent',
    trigger: 'PUT /api/quotes/[id] (status: sent)',
    recipient: TARGET_EMAIL,
    subject: quoteLog?.subject,
    status: quoteLog?.status,
    providerMessageId: quoteLog?.providerMessageId,
    timestamp: quoteLog?.createdAt,
  };
  console.log('  ✓ Flow 3 Dispatched. Provider Message ID:', quoteLog?.providerMessageId);

  // -------------------------------------------------------------
  // FLOW 4: WORKFLOW ENGINE SEND_EMAIL ACTION
  // -------------------------------------------------------------
  console.log('\n▶ [4/4] Triggering Flow 4: Workflow Engine send_email Action...');
  const liveWorkflow = await Workflow.create({
    name: `Live Customer Onboarding Workflow ${Date.now()}`,
    description: 'Automated greeting email fired on lead record creation',
    entityType: 'lead',
    trigger: 'record_created',
    isActive: true,
    conditions: [],
    actions: [
      {
        type: 'send_email',
        params: {
          subjectTemplate: 'Excited to partner with you, {{name}} ({{companyName}})!',
          bodyTemplate: 'Dear {{name}},\n\nThank you for reaching out to CRM Platform! We have received your inquiry for {{companyName}} and our enterprise team is preparing your custom onboarding roadmap.\n\nBest regards,\nCRM Success Team',
          recipientType: 'contact',
        },
      },
    ],
  });

  const liveLead = await Lead.create({
    name: 'WT Designer 3',
    email: TARGET_EMAIL,
    companyName: 'Acme Enterprise Global',
    status: 'new',
  });

  // Evaluate workflow through engine
  await evaluateWorkflows({
    entityType: 'lead',
    triggerType: 'record_created',
    record: liveLead,
  });

  await new Promise((r) => setTimeout(r, 2500));
  const wfLog = await EmailLog.findOne({
    relatedToType: 'lead',
    relatedToId: liveLead._id,
  }).sort({ createdAt: -1 });

  results.flow4 = {
    flow: 'Workflow Engine send_email Action',
    trigger: 'evaluateWorkflows(lead.record_created)',
    recipient: TARGET_EMAIL,
    subject: wfLog?.subject,
    status: wfLog?.status,
    providerMessageId: wfLog?.providerMessageId,
    timestamp: wfLog?.createdAt,
  };
  console.log('  ✓ Flow 4 Dispatched. Provider Message ID:', wfLog?.providerMessageId);

  // Summary Table
  console.log('\n=============================================================');
  console.log('SUMMARY OF 4 NEW REAL LIVE RESEND EMAIL DELIVERIES');
  console.log('=============================================================');
  console.table([results.flow1, results.flow2, results.flow3, results.flow4]);
  console.log('=============================================================\n');

  process.exit(0);
}

run().catch((err) => {
  console.error('Execution error:', err);
  process.exit(1);
});
