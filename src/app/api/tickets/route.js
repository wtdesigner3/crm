export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Ticket from '@/models/Ticket';
import '@/models/Contact';
import '@/models/Company';
import '@/models/User';
import '@/models/Tag';
import { getNextSequence } from '@/lib/sequences';
import { computeSlaDueAt, isSlaBreached } from '@/lib/sla';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/tickets — List and filter support tickets
export async function GET(request) {
  const { user, error } = await authorize(request, 'tickets.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);

    const status = searchParams.get('status');
    const priority = searchParams.get('priority');
    const assignedTo = searchParams.get('assignedTo');
    const contactId = searchParams.get('contactId');
    const companyId = searchParams.get('companyId');
    const search = searchParams.get('search');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 200);
    const skip = Math.max(parseInt(searchParams.get('skip') || '0', 10), 0);

    const filter = {};

    if (status && status !== 'all') {
      filter.status = status;
    }

    if (priority && priority !== 'all') {
      filter.priority = priority;
    }

    if (assignedTo === 'me') {
      filter.assignedTo = user._id;
    } else if (assignedTo && assignedTo !== 'all') {
      filter.assignedTo = assignedTo;
    }

    if (contactId) {
      filter.contactId = contactId;
    }

    if (companyId) {
      filter.companyId = companyId;
    }

    if (search && search.trim()) {
      const s = search.trim();
      filter.$or = [
        { ticketNumber: { $regex: s, $options: 'i' } },
        { subject: { $regex: s, $options: 'i' } },
      ];
    }

    const [tickets, total] = await Promise.all([
      Ticket.find(filter)
        .populate('contactId', 'name email phone')
        .populate('companyId', 'name industry')
        .populate('assignedTo', 'name email avatar')
        .populate('tags', 'name color')
        .populate('ownerId', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Ticket.countDocuments(filter),
    ]);

    // Live SLA breach derivation
    const enrichedTickets = tickets.map((t) => ({
      ...t,
      isBreached: isSlaBreached(t),
    }));

    return Response.json({
      success: true,
      tickets: enrichedTickets,
      total,
      limit,
      skip,
    });
  } catch (err) {
    console.error('[GET /api/tickets error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/tickets — Create a new support ticket
export async function POST(request) {
  const { user, error } = await authorize(request, 'tickets.create');
  if (error) return error;

  try {
    const body = await request.json();

    // 1. Validate subject
    if (!body.subject || typeof body.subject !== 'string' || !body.subject.trim()) {
      return Response.json(
        { success: false, message: 'Ticket subject is required' },
        { status: 400 }
      );
    }

    // 2. Validate at least Contact or Company is linked
    if (!body.contactId && !body.companyId) {
      return Response.json(
        { success: false, message: 'At least one of Contact or Company must be associated with the ticket' },
        { status: 400 }
      );
    }

    const priority = ['low', 'medium', 'high', 'urgent'].includes(body.priority)
      ? body.priority
      : 'medium';

    await connectDB();

    // 3. Atomically generate sequential ticket number (e.g. TKT-0001)
    const ticketNumber = await getNextSequence('ticket', 'TKT', 4);

    // 4. Calculate SLA deadline from priority
    const slaDueAt = computeSlaDueAt(priority);

    // 5. Persist Ticket document
    const ticket = await Ticket.create({
      ticketNumber,
      subject: body.subject.trim(),
      description: body.description?.trim() || '',
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      priority,
      category: body.category?.trim() || 'General',
      status: body.status || 'open',
      assignedTo: body.assignedTo || null,
      source: body.source || 'manual',
      slaDueAt,
      tags: Array.isArray(body.tags) ? body.tags : [],
      ownerId: user._id,
    });

    await ticket.populate([
      { path: 'contactId', select: 'name email phone' },
      { path: 'companyId', select: 'name industry' },
      { path: 'assignedTo', select: 'name email avatar' },
      { path: 'tags', select: 'name color' },
      { path: 'ownerId', select: 'name email' },
    ]);

    const ticketObj = ticket.toObject();
    ticketObj.isBreached = isSlaBreached(ticketObj);

    // Trigger workflow engine for ticket creation
    await evaluateWorkflows({
      entityType: 'ticket',
      triggerType: 'record_created',
      record: ticketObj,
      context: { __fromWorkflow: false, userId: user._id },
    });

    return Response.json({ success: true, ticket: ticketObj }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/tickets error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
