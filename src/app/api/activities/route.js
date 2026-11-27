export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Activity from '@/models/Activity';
import Contact from '@/models/Contact';
import Company from '@/models/Company';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';
import Ticket from '@/models/Ticket';
import ScoringRule from '@/models/ScoringRule';
import { awardScore } from '@/lib/scoring/engine';
import { sendEmail } from '@/lib/email/resend';

// GET /api/activities — List activities by parent entity or for task list
export async function GET(request) {
  const { user, error } = await authorize(request, 'activities.view');
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const relatedToType = searchParams.get('relatedToType');
    const relatedToId = searchParams.get('relatedToId');
    const ownerFilter = searchParams.get('owner');
    const typeFilter = searchParams.get('type');
    const completedFilter = searchParams.get('completed');

    const rollupCompanyId = searchParams.get('rollupCompanyId');

    const filter = {};

    if (rollupCompanyId) {
      const companyContacts = await Contact.find({ companyId: rollupCompanyId }).select('_id').lean();
      const contactIds = companyContacts.map((c) => c._id);
      filter.$or = [
        { relatedToType: 'company', relatedToId: rollupCompanyId },
        { relatedToType: 'contact', relatedToId: { $in: contactIds } },
      ];
    } else if (relatedToType && relatedToId) {
      filter.relatedToType = relatedToType;
      filter.relatedToId = relatedToId;
    }

    if (ownerFilter === 'me') {
      filter.ownerId = user._id;
    } else if (ownerFilter) {
      filter.ownerId = ownerFilter;
    }

    if (typeFilter) {
      filter.type = typeFilter;
    }

    if (completedFilter !== null && completedFilter !== undefined && completedFilter !== '') {
      filter.completed = completedFilter === 'true';
    }

    let query = Activity.find(filter).populate('ownerId', 'name email avatar');

    // Only populate attendee contact refs when querying meetings or a mixed feed
    if (!typeFilter || typeFilter === 'meeting') {
      if (Activity.schema.paths['attendeeContactIds']) {
        query = query.populate('attendeeContactIds', 'name email phone');
      }
    }

    const activities = await query.sort({ createdAt: -1 }).lean();

    // Enrich activities with parent entity details if queried as a task list, roll-up, or general feed
    if (typeFilter === 'task' || !relatedToId || rollupCompanyId) {
      for (const act of activities) {
        try {
          if (act.relatedToType === 'contact') {
            const parent = await Contact.findById(act.relatedToId).select('name email').lean();
            act.relatedEntity = parent ? { name: parent.name, subtitle: parent.email, type: 'contact' } : null;
          } else if (act.relatedToType === 'company') {
            const parent = await Company.findById(act.relatedToId).select('name industry').lean();
            act.relatedEntity = parent ? { name: parent.name, subtitle: parent.industry, type: 'company' } : null;
          } else if (act.relatedToType === 'lead') {
            const parent = await Lead.findById(act.relatedToId).select('name companyName').lean();
            act.relatedEntity = parent ? { name: parent.name, subtitle: parent.companyName, type: 'lead' } : null;
          } else if (act.relatedToType === 'deal') {
            const parent = await Deal.findById(act.relatedToId).select('title value').lean();
            act.relatedEntity = parent ? { name: parent.title, subtitle: `$${parent.value}`, type: 'deal' } : null;
          } else if (act.relatedToType === 'ticket') {
            const parent = await Ticket.findById(act.relatedToId).select('ticketNumber subject priority').lean();
            act.relatedEntity = parent ? { name: `${parent.ticketNumber}: ${parent.subject}`, subtitle: parent.priority, type: 'ticket' } : null;
          }
        } catch {
          act.relatedEntity = null;
        }
      }
    }

    return Response.json({ success: true, activities });
  } catch (err) {
    console.error('[GET /api/activities error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/activities — Log an activity or task
export async function POST(request) {
  const { user, error } = await authorize(request, 'activities.create');
  if (error) return error;

  try {
    const body = await request.json();

    if (!body.type || !['call', 'email', 'meeting', 'note', 'task'].includes(body.type)) {
      return Response.json({ success: false, message: 'Invalid activity type' }, { status: 400 });
    }

    if (!body.title || !body.title.trim()) {
      return Response.json({ success: false, message: 'Activity title is required' }, { status: 400 });
    }

    if (!body.relatedToType || !['contact', 'company', 'lead', 'deal', 'ticket'].includes(body.relatedToType)) {
      return Response.json({ success: false, message: 'Invalid parent entity type' }, { status: 400 });
    }

    if (!body.relatedToId) {
      return Response.json({ success: false, message: 'Parent entity ID is required' }, { status: 400 });
    }

    await connectDB();

    const activity = await Activity.create({
      type: body.type,
      title: body.title.trim(),
      notes: body.notes?.trim() || '',
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      completed: Boolean(body.completed),
      ownerId: body.ownerId || user._id,
      relatedToType: body.relatedToType,
      relatedToId: body.relatedToId,
      isInternal: Boolean(body.isInternal),
      callOutcome: body.type === 'call' && body.callOutcome ? body.callOutcome : null,
      durationMinutes: body.type === 'call' && body.durationMinutes !== undefined && body.durationMinutes !== '' && body.durationMinutes !== null ? parseInt(body.durationMinutes, 10) : null,
      location: body.type === 'meeting' && body.location ? body.location.trim() : '',
      attendeeContactIds: body.type === 'meeting' && Array.isArray(body.attendeeContactIds) ? body.attendeeContactIds : [],
    });

    const populateFields = [{ path: 'ownerId', select: 'name email avatar' }];
    if (activity.type === 'meeting' && activity.attendeeContactIds && activity.attendeeContactIds.length > 0) {
      if (Activity.schema.paths['attendeeContactIds']) {
        populateFields.push({ path: 'attendeeContactIds', select: 'name email phone' });
      }
    }

    await activity.populate(populateFields);

    // Phase 14a: Scoring hook for activity_logged (non-blocking)
    if (activity.relatedToType === 'lead' && activity.relatedToId) {
      try {
        const rules = await ScoringRule.find({
          isActive: true,
          eventType: 'activity_logged',
          matcher: activity.type.toLowerCase(),
        }).lean();

        for (const rule of rules) {
          await awardScore({
            leadId: activity.relatedToId,
            rule,
            reason: `Activity logged: ${activity.type}${activity.title ? ' - ' + activity.title : ''}`,
            sourceType: 'activity',
            sourceId: activity._id.toString(),
            occurredAt: activity.createdAt || new Date(),
          });
        }
      } catch (scoreErr) {
        console.error('[POST /api/activities] Lead scoring hook failed:', scoreErr.message);
      }
    }

    // Phase 12 Group B: When replying to customer on a ticket (isInternal: false), send real email if linked contact has email
    if (activity.relatedToType === 'ticket' && !activity.isInternal) {
      try {
        const ticket = await Ticket.findById(activity.relatedToId).populate('contactId', 'name email');
        if (ticket && ticket.contactId && ticket.contactId.email) {
          const recipientEmail = ticket.contactId.email;
          const subject = `Re: [${ticket.ticketNumber || 'TKT'}] ${ticket.subject}`;
          const replyText = activity.notes || activity.title;

          await sendEmail({
            to: recipientEmail,
            subject,
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
                <h3 style="color: #0f172a; margin-top: 0; font-size: 16px;">Update on Ticket #${ticket.ticketNumber || ''}: ${ticket.subject}</h3>
                <div style="margin: 20px 0; padding: 16px; background-color: #f8fafc; border-left: 4px solid #3b82f6; border-radius: 4px;">
                  <p style="white-space: pre-wrap; margin: 0; color: #1e293b; font-size: 14px; line-height: 1.6;">${replyText}</p>
                </div>
                <p style="color: #64748b; font-size: 12px;">
                  Replied by ${user.name || user.email}
                </p>
              </div>
            `,
            text: `Update on Ticket #${ticket.ticketNumber || ''}: ${ticket.subject}\n\n${replyText}\n\nReplied by ${user.name || user.email}`,
            relatedToType: 'ticket',
            relatedToId: ticket._id,
            sentBy: user._id,
          });
        }
      } catch (emailErr) {
        console.error('[POST /api/activities] Failed to dispatch ticket reply email:', emailErr.message);
      }
    }

    return Response.json({ success: true, activity }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/activities error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
