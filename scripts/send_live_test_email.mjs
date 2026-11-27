/**
 * Dedicated Manual Live Verification Script: Resend Outbound Delivery
 *
 * This script is NOT part of the repeatable automated test suite.
 * It is reserved for manual one-time delivery verification to the user's real inbox.
 *
 * Run manually via: node scripts/send_live_test_email.mjs
 */

import dns from 'dns';
try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch(e){}

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { sendEmail } from '../src/lib/email/resend.js';
import { connectDB } from '../src/app/lib/config.js';
import EmailLog from '../src/models/EmailLog.js';

async function main() {
  await connectDB();
  console.log('\n======================================================');
  console.log('CRM PHASE 12: DEDICATED LIVE RESEND EMAIL DISPATCH');
  console.log('======================================================\n');
  console.log('Sender (FROM_EMAIL):', process.env.FROM_EMAIL);
  console.log('Target Inbox:', 'wtdesigner3@gmail.com');
  console.log('API Key Present:', Boolean(process.env.RESEND_API_KEY));

  const result = await sendEmail({
    to: 'wtdesigner3@gmail.com',
    subject: `CRM Platform — Manual Live Delivery Test (${new Date().toLocaleTimeString()})`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">CRM Platform — Real Communication Hub</h2>
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">
          Hello! This email confirms a dedicated manual live send through the <strong>Resend API</strong>.
        </p>
        <div style="background-color: #f8fafc; border-left: 4px solid #2563eb; padding: 12px 16px; margin: 20px 0; border-radius: 4px;">
          <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
            <strong>Provider:</strong> Resend<br/>
            <strong>Sender:</strong> ${process.env.FROM_EMAIL}<br/>
            <strong>Recipient:</strong> wtdesigner3@gmail.com<br/>
            <strong>Timestamp:</strong> ${new Date().toISOString()}
          </p>
        </div>
        <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
          Automated regression tests run in mock mode to preserve your quota. This script verifies the live provider pipeline.
        </p>
      </div>
    `,
    text: `CRM Platform — Manual Live Delivery Test at ${new Date().toISOString()}.\nDispatched to wtdesigner3@gmail.com via Resend.`,
    relatedToType: 'system_manual_check',
    forceReal: true, // Strictly bypasses MOCK_EMAIL to hit the live Resend API
  });

  console.log('\nDispatch Result:', result);

  if (result.success) {
    const log = await EmailLog.findOne({ providerMessageId: result.messageId });
    console.log('\n✓ Live email delivered to Resend successfully.');
    console.log('✓ Recorded EmailLog Entry:');
    console.log({
      id: log?._id?.toString(),
      to: log?.to,
      subject: log?.subject,
      status: log?.status,
      providerMessageId: log?.providerMessageId,
      createdAt: log?.createdAt,
    });
  } else {
    console.error('\n✗ Live email dispatch failed:', result.error);
  }

  process.exit(result.success ? 0 : 1);
}

main().catch((err) => {
  console.error('Execution exception:', err);
  process.exit(1);
});
