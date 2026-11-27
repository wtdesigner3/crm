import { Resend } from 'resend';
import mongoose from 'mongoose';
import { connectDB, isTestMode, getDatabaseNameFromUri } from '../../app/lib/config.js';
import EmailLog from '../../models/EmailLog.js';

/**
 * Returns true whenever the runtime is in test mode or targeting a *_test database.
 * In test mode, live Resend dispatches are strictly disabled regardless of MOCK_EMAIL or forceReal.
 */
export function isForcedMockTestEnvironment() {
  const activeDb = mongoose.connection?.db?.databaseName || '';
  const rawUri = process.env.MONGODB_URI || process.env.MONGO_URI || '';
  const uriDb = getDatabaseNameFromUri(rawUri);
  return (
    Boolean(isTestMode) ||
    process.env.CRM_TEST_MODE === '1' ||
    process.env.NODE_ENV === 'test' ||
    activeDb.endsWith('_test') ||
    uriDb.endsWith('_test')
  );
}

/**
 * Helper to record an email send attempt to the database in a fail-safe manner.
 */
async function recordEmailLog({
  to,
  subject,
  status,
  providerMessageId = null,
  errorMessage = null,
  relatedToType = null,
  relatedToId = null,
  sentBy = null,
}) {
  try {
    await connectDB();
    const recipients = Array.isArray(to) ? to : (to ? [to] : []);
    await EmailLog.create({
      to: recipients,
      subject: subject || '(No Subject)',
      status,
      providerMessageId,
      errorMessage,
      relatedToType,
      relatedToId,
      sentBy,
    });
  } catch (logErr) {
    console.error('[email/resend] Failed to record EmailLog:', logErr.message);
  }
}

/**
 * Central outbound email dispatcher powered by Resend.
 *
 * Guarantees:
 * 1. Fail-closed: Both RESEND_API_KEY and FROM_EMAIL must be explicitly defined in environment.
 * 2. Non-blocking: Errors are caught and returned safely so caller operations are never broken.
 * 3. Auditable: Every attempt (sent or failed) is stored in the emailLogs collection.
 *
 * @param {object} options
 * @param {string|string[]} options.to - Recipient email address or list of addresses
 * @param {string} options.subject - Email subject line
 * @param {string} [options.html] - HTML body
 * @param {string} [options.text] - Plain text fallback body
 * @param {string} [options.replyTo] - Optional reply-to address
 * @param {string} [options.relatedToType] - Polymorphic entity type ('ticket', 'quote', 'invoice', 'user', 'workflow', etc.)
 * @param {string|mongoose.Types.ObjectId} [options.relatedToId] - Polymorphic entity ID
 * @param {string|mongoose.Types.ObjectId} [options.sentBy] - ID of user initiating the email (null for system automated)
 * @param {boolean} [options.forceReal] - Set true to bypass MOCK_EMAIL and dispatch to live Resend API
 * @returns {Promise<{ success: boolean, messageId?: string, error?: string }>}
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  replyTo,
  relatedToType = null,
  relatedToId = null,
  sentBy = null,
  forceReal = false,
}) {
  const recipients = Array.isArray(to) ? to : (to ? [to] : []);

  // 1. Validation check for recipient
  if (recipients.length === 0 || !recipients.some((r) => typeof r === 'string' && r.trim())) {
    const errorMsg = 'No valid recipient email address provided';
    await recordEmailLog({
      to: recipients,
      subject,
      status: 'failed',
      errorMessage: errorMsg,
      relatedToType,
      relatedToId,
      sentBy,
    });
    return { success: false, error: errorMsg };
  }

  // 2. Fail-closed check for required environment variables
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.FROM_EMAIL;

  if (!apiKey || !fromEmail) {
    const missing = [];
    if (!apiKey) missing.push('RESEND_API_KEY');
    if (!fromEmail) missing.push('FROM_EMAIL');
    const errorMsg = `Email service misconfigured: Missing environment variable(s): ${missing.join(', ')}`;
    console.error(`[email/resend] ${errorMsg}`);

    await recordEmailLog({
      to: recipients,
      subject,
      status: 'failed',
      errorMessage: errorMsg,
      relatedToType,
      relatedToId,
      sentBy,
    });

    return { success: false, error: errorMsg };
  }

  // 3. Mock mode & strict test-mode lock
  // When running in test mode (CRM_TEST_MODE=1, NODE_ENV=test, or *_test DB),
  // force mock mode regardless of MOCK_EMAIL and refuse forceReal Resend dispatches.
  const inTestEnv = isForcedMockTestEnvironment();
  if (inTestEnv && forceReal) {
    const errorMsg = 'Refused live Resend email dispatch while running in test mode';
    await recordEmailLog({
      to: recipients,
      subject,
      status: 'failed',
      errorMessage: errorMsg,
      relatedToType,
      relatedToId,
      sentBy,
    });
    return { success: false, error: errorMsg, refusedLiveSend: true };
  }

  const isMock = inTestEnv || (!forceReal && process.env.MOCK_EMAIL === 'true');
  if (isMock) {
    const mockMessageId = `mock_msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    await recordEmailLog({
      to: recipients,
      subject,
      status: 'sent',
      providerMessageId: mockMessageId,
      relatedToType,
      relatedToId,
      sentBy,
    });
    return { success: true, messageId: mockMessageId };
  }

  // Defense-in-depth hard lock: Resend SDK may never be invoked in test mode
  if (isForcedMockTestEnvironment()) {
    throw new Error('Refused to invoke Resend SDK in test mode');
  }

  // 4. Dispatch through Resend SDK safely
  try {
    const resend = new Resend(apiKey);
    const emailPayload = {
      from: fromEmail,
      to: recipients,
      subject: subject || '',
    };

    if (html) emailPayload.html = html;
    if (text) emailPayload.text = text;
    if (!html && !text) emailPayload.text = '';
    if (replyTo) emailPayload.reply_to = replyTo;

    const { data, error } = await resend.emails.send(emailPayload);

    if (error) {
      const errorMsg = error.message || 'Resend provider error';
      console.error('[email/resend] Resend error:', errorMsg);

      await recordEmailLog({
        to: recipients,
        subject,
        status: 'failed',
        errorMessage: errorMsg,
        relatedToType,
        relatedToId,
        sentBy,
      });

      return { success: false, error: errorMsg };
    }

    const messageId = data?.id || null;

    await recordEmailLog({
      to: recipients,
      subject,
      status: 'sent',
      providerMessageId: messageId,
      relatedToType,
      relatedToId,
      sentBy,
    });

    return { success: true, messageId };
  } catch (err) {
    const errorMsg = err.message || 'Unexpected error during email dispatch';
    console.error('[email/resend] Unexpected exception during sendEmail:', err);

    await recordEmailLog({
      to: recipients,
      subject,
      status: 'failed',
      errorMessage: errorMsg,
      relatedToType,
      relatedToId,
      sentBy,
    });

    return { success: false, error: errorMsg };
  }
}
