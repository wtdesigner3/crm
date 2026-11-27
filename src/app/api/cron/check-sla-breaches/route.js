export const dynamic = 'force-dynamic';

import { connectDB } from '@/app/lib/config';
import Ticket from '@/models/Ticket';
import '@/models/Contact';
import '@/models/Company';
import '@/models/User';
import '@/models/Tag';
import { isSlaBreached } from '@/lib/sla';
import { evaluateWorkflows } from '@/lib/workflows/engine';

export async function GET(request) {
  // 1. Shared Secret Authorization (Fail-closed)
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    console.error('[cron/check-sla-breaches] CRON_SECRET is not configured');
    return Response.json({ success: false, message: 'Server misconfigured' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  const cronSecretHeader = request.headers.get('x-cron-secret');
  const providedSecret = cronSecretHeader || (authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null);

  if (!providedSecret || providedSecret !== expectedSecret) {
    return Response.json({ success: false, message: 'Unauthorized: invalid cron secret' }, { status: 401 });
  }

  try {
    await connectDB();
    const now = new Date();

    // 2. Candidate Selection Query
    // Strictly targets active tickets whose deadline has passed AND have not yet been notified
    const candidates = await Ticket.find({
      status: { $in: ['open', 'in_progress', 'waiting_on_customer'] },
      slaDueAt: { $lt: now },
      slaBreachNotifiedAt: null,
    }).populate([
      { path: 'assignedTo', select: 'name email avatar' },
      { path: 'ownerId', select: 'name email avatar' },
      { path: 'contactId', select: 'name email phone' },
      { path: 'companyId', select: 'name industry' },
      { path: 'tags', select: 'name color' },
    ]);

    const processed = [];

    // 3. Process Each Newly Breached Ticket
    for (const ticket of candidates) {
      // Re-verify breach using official helper
      if (!isSlaBreached(ticket, now)) continue;

      // Idempotency Step: Set timestamp BEFORE / AT evaluation
      await Ticket.findByIdAndUpdate(ticket._id, {
        $set: { slaBreachNotifiedAt: now },
      });

      const ticketObj = ticket.toObject();
      ticketObj.slaBreachNotifiedAt = now;
      ticketObj.isBreached = true;

      // Fire ticket_sla_breached workflow trigger (system-originated, not a workflow cascade)
      await evaluateWorkflows({
        entityType: 'ticket',
        triggerType: 'ticket_sla_breached',
        record: ticketObj,
        context: { __fromWorkflow: false },
      });

      processed.push({
        id: ticket._id.toString(),
        ticketNumber: ticket.ticketNumber,
        subject: ticket.subject,
        slaDueAt: ticket.slaDueAt,
      });
    }

    return Response.json({
      success: true,
      checkedAt: now.toISOString(),
      processedCount: processed.length,
      tickets: processed,
    });
  } catch (err) {
    console.error('[GET /api/cron/check-sla-breaches error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  return GET(request);
}
