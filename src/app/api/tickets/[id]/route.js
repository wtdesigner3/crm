export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Ticket from '@/models/Ticket';
import Activity from '@/models/Activity';
import '@/models/Contact';
import '@/models/Company';
import '@/models/User';
import '@/models/Tag';
import { computeSlaDueAt, isSlaBreached } from '@/lib/sla';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/tickets/[id] — Retrieve single ticket by ID
export async function GET(request, { params }) {
  const { user, error } = await authorize(request, 'tickets.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const ticket = await Ticket.findById(id)
      .populate('contactId', 'name email phone avatar')
      .populate('companyId', 'name industry phone website')
      .populate('assignedTo', 'name email avatar')
      .populate('tags', 'name color')
      .populate('ownerId', 'name email avatar');

    if (!ticket) {
      return Response.json({ success: false, message: 'Ticket not found' }, { status: 404 });
    }

    const ticketObj = ticket.toObject();
    ticketObj.isBreached = isSlaBreached(ticketObj);

    return Response.json({ success: true, ticket: ticketObj });
  } catch (err) {
    console.error('[GET /api/tickets/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/tickets/[id] — Update ticket details, status, or assignee
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'tickets.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();
    const ticket = await Ticket.findById(id);

    if (!ticket) {
      return Response.json({ success: false, message: 'Ticket not found' }, { status: 404 });
    }

    const previousRecord = ticket.toObject();

    // 1. Assignee permission check
    if (body.assignedTo !== undefined && String(body.assignedTo) !== String(ticket.assignedTo)) {
      if (!hasPermission(user, 'tickets.assign') && !hasPermission(user, 'tickets.edit')) {
        return Response.json(
          { success: false, message: 'Missing tickets.assign permission to reassign ticket' },
          { status: 403 }
        );
      }
      ticket.assignedTo = body.assignedTo || null;
    }

    // 2. Status lifecycle transitions
    if (body.status && body.status !== ticket.status) {
      const validStatuses = ['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'];
      if (!validStatuses.includes(body.status)) {
        return Response.json({ success: false, message: 'Invalid ticket status' }, { status: 400 });
      }

      // Transition to resolved
      if (body.status === 'resolved' && ticket.status !== 'resolved') {
        ticket.resolvedAt = new Date();
      } else if (ticket.status === 'resolved' && body.status !== 'resolved') {
        ticket.resolvedAt = null;
      }

      // Transition to closed
      if (body.status === 'closed' && ticket.status !== 'closed') {
        ticket.closedAt = new Date();
      } else if (ticket.status === 'closed' && body.status !== 'closed') {
        ticket.closedAt = null;
      }

      // Reset breach notification timestamp when reopening from resolved/closed to active
      const wasTerminal = ['resolved', 'closed'].includes(ticket.status);
      const isNowActive = ['open', 'in_progress', 'waiting_on_customer'].includes(body.status);
      if (wasTerminal && isNowActive) {
        ticket.slaBreachNotifiedAt = null;
      }

      ticket.status = body.status;
    }

    // 3. Priority change & SLA recalculation relative to ticket.createdAt
    if (body.priority && body.priority !== ticket.priority) {
      const validPriorities = ['low', 'medium', 'high', 'urgent'];
      if (!validPriorities.includes(body.priority)) {
        return Response.json({ success: false, message: 'Invalid ticket priority' }, { status: 400 });
      }

      ticket.priority = body.priority;

      // When ticket is active, recalculate SLA strictly from initial createdAt
      if (!['resolved', 'closed'].includes(ticket.status)) {
        ticket.slaDueAt = computeSlaDueAt(body.priority, ticket.createdAt);
        // Reset breach notification timestamp since deadline was recalculated
        ticket.slaBreachNotifiedAt = null;
      }
    }

    // 4. Update other mutable fields
    if (body.subject && typeof body.subject === 'string' && body.subject.trim()) {
      ticket.subject = body.subject.trim();
    }
    if (body.description !== undefined) {
      ticket.description = body.description ? body.description.trim() : '';
    }
    if (body.category !== undefined) {
      ticket.category = body.category ? body.category.trim() : 'General';
    }
    if (body.source !== undefined) {
      ticket.source = body.source;
    }
    if (body.contactId !== undefined) {
      ticket.contactId = body.contactId || null;
    }
    if (body.companyId !== undefined) {
      ticket.companyId = body.companyId || null;
    }
    if (Array.isArray(body.tags)) {
      ticket.tags = body.tags;
    }

    await ticket.save();

    await ticket.populate([
      { path: 'contactId', select: 'name email phone avatar' },
      { path: 'companyId', select: 'name industry phone website' },
      { path: 'assignedTo', select: 'name email avatar' },
      { path: 'tags', select: 'name color' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    const ticketObj = ticket.toObject();
    ticketObj.isBreached = isSlaBreached(ticketObj);

    // Trigger workflow engine for ticket update
    await evaluateWorkflows({
      entityType: 'ticket',
      triggerType: 'record_updated',
      record: ticketObj,
      previousRecord,
      context: { __fromWorkflow: false, userId: user._id },
    });

    return Response.json({ success: true, ticket: ticketObj });
  } catch (err) {
    console.error('[PUT /api/tickets/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/tickets/[id] — Delete ticket and cascade remove associated polymorphic activities
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'tickets.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const ticket = await Ticket.findByIdAndDelete(id);
    if (!ticket) {
      return Response.json({ success: false, message: 'Ticket not found' }, { status: 404 });
    }

    // Cascade delete ticket comments/notes/activities
    await Activity.deleteMany({ relatedToType: 'ticket', relatedToId: id });

    // Cascade delete ticket attachments and stored bytes
    await deleteAttachmentsForParent('ticket', id, { userId: user?._id, request });

    return Response.json({
      success: true,
      message: 'Ticket and associated activities deleted successfully',
    });
  } catch (err) {
    console.error('[DELETE /api/tickets/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
