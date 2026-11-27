export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB, getAppBaseUrl } from '@/app/lib/config';
import Quote from '@/models/Quote';
import Lead from '@/models/Lead';
import ScoringRule from '@/models/ScoringRule';
import { awardScore } from '@/lib/scoring/engine';
import { calculateTotals } from '@/lib/billing';
import { sendEmail } from '@/lib/email/resend';

// GET /api/quotes/[id] — Retrieve single quote
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'quotes.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const quote = await Quote.findById(id)
      .populate('dealId', 'title value stageId')
      .populate('contactId', 'name email phone address title')
      .populate('companyId', 'name industry website phone address')
      .populate('ownerId', 'name email avatar')
      .populate('lineItems.productId', 'name sku price unit')
      .lean();

    if (!quote) {
      return Response.json({ success: false, message: 'Quote not found' }, { status: 404 });
    }

    return Response.json({ success: true, quote });
  } catch (err) {
    console.error('[GET /api/quotes/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/quotes/[id] — Update quote
export async function PUT(request, { params }) {
  const { error } = await authorize(request, 'quotes.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();

    const quote = await Quote.findById(id);
    if (!quote) {
      return Response.json({ success: false, message: 'Quote not found' }, { status: 404 });
    }

    const previousStatus = quote.status;
    let emailSent = false;
    let emailMessage = null;

    // Update status if provided
    if (body.status && ['draft', 'sent', 'accepted', 'rejected', 'expired'].includes(body.status)) {
      quote.status = body.status;
    }

    if (body.notes !== undefined) {
      quote.notes = body.notes.trim();
    }

    if (body.validUntil !== undefined) {
      quote.validUntil = body.validUntil || null;
    }

    if (body.dealId !== undefined) {
      quote.dealId = body.dealId || null;
    }

    if (body.leadId !== undefined) {
      quote.leadId = body.leadId || null;
    } else if (!quote.leadId) {
      const cId = body.contactId !== undefined ? body.contactId : quote.contactId;
      const dId = body.dealId !== undefined ? body.dealId : quote.dealId;
      if (cId || dId) {
        const orConditions = [];
        if (cId) orConditions.push({ convertedContactId: cId });
        if (dId) orConditions.push({ convertedDealId: dId });
        const linkedLead = await Lead.findOne({ $or: orConditions }).select('_id').lean();
        if (linkedLead) quote.leadId = linkedLead._id;
      }
    }

    if (body.contactId !== undefined) {
      quote.contactId = body.contactId || null;
    }

    if (body.companyId !== undefined) {
      quote.companyId = body.companyId || null;
    }

    // If lineItems are updated, strictly recalculate totals server-side
    if (Array.isArray(body.lineItems)) {
      if (body.lineItems.length === 0) {
        return Response.json(
          { success: false, message: 'Quote must have at least one line item' },
          { status: 400 }
        );
      }
      const taxPercent = body.taxPercent !== undefined ? body.taxPercent : quote.taxPercent;
      const computed = calculateTotals(body.lineItems, taxPercent);

      quote.lineItems = computed.lineItems;
      quote.subtotal = computed.subtotal;
      quote.discountTotal = computed.discountTotal;
      quote.taxPercent = computed.taxPercent;
      quote.taxAmount = computed.taxAmount;
      quote.total = computed.total;
    } else if (body.taxPercent !== undefined) {
      // If only tax percent changed
      const computed = calculateTotals(quote.lineItems, body.taxPercent);
      quote.taxPercent = computed.taxPercent;
      quote.taxAmount = computed.taxAmount;
      quote.total = computed.total;
    }

    await quote.save();

    await quote.populate([
      { path: 'dealId', select: 'title value stageId' },
      { path: 'contactId', select: 'name email phone address title' },
      { path: 'companyId', select: 'name industry website phone address' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    // Phase 14a: Scoring hooks for quote_sent and quote_accepted (non-blocking)
    if (body.status && body.status !== previousStatus) {
      try {
        let targetLeadId = quote.leadId;
        if (!targetLeadId && (quote.contactId || quote.dealId)) {
          const orConditions = [];
          if (quote.contactId) orConditions.push({ convertedContactId: quote.contactId });
          if (quote.dealId) orConditions.push({ convertedDealId: quote.dealId });
          const linkedLead = await Lead.findOne({ $or: orConditions }).select('_id').lean();
          if (linkedLead) targetLeadId = linkedLead._id;
        }

        if (targetLeadId) {
          if (body.status === 'sent') {
            const rules = await ScoringRule.find({
              isActive: true,
              eventType: 'quote_sent',
            }).lean();
            for (const rule of rules) {
              await awardScore({
                leadId: targetLeadId,
                rule,
                reason: `Quote sent: ${quote.quoteNumber || quote._id}`,
                sourceType: 'quote',
                sourceId: `${quote._id}_sent`,
                occurredAt: new Date(),
              });
            }
          } else if (body.status === 'accepted') {
            const rules = await ScoringRule.find({
              isActive: true,
              eventType: 'quote_accepted',
            }).lean();
            for (const rule of rules) {
              await awardScore({
                leadId: targetLeadId,
                rule,
                reason: `Quote accepted: ${quote.quoteNumber || quote._id}`,
                sourceType: 'quote',
                sourceId: `${quote._id}_accepted`,
                occurredAt: new Date(),
              });
            }
          }
        }
      } catch (scoreErr) {
        console.error('[PUT /api/quotes/[id]] Quote scoring hook failed:', scoreErr.message);
      }
    }

    // Phase 12 Group C: Mark as Sent real email dispatch
    if (body.status === 'sent' && previousStatus !== 'sent') {
      const contactEmail = quote.contactId?.email;
      if (contactEmail) {
        const baseUrl = getAppBaseUrl();
        const quoteUrl = `${baseUrl}/dashboard/quotes/${quote._id}`;
        const currency = quote.currency || 'USD';
        const formattedTotal = `${currency} ${Number(quote.total || 0).toLocaleString()}`;

        const sendResult = await sendEmail({
          to: contactEmail,
          subject: `Quote #${quote.quoteNumber || quote._id.toString().slice(-6)} from CRM Platform`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
              <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Quote #${quote.quoteNumber || ''}</h2>
              <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                Dear ${quote.contactId?.name || 'Customer'},
              </p>
              <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                A new quote has been prepared for you totaling <strong>${formattedTotal}</strong>.
              </p>
              <div style="margin: 24px 0;">
                <a href="${quoteUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 600; display: inline-block;">
                  View & Print Quote
                </a>
              </div>
              <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
                ${quote.validUntil ? `This quote is valid until ${new Date(quote.validUntil).toLocaleDateString()}.` : ''}
              </p>
            </div>
          `,
          text: `Dear ${quote.contactId?.name || 'Customer'},\n\nA new quote has been prepared for you totaling ${formattedTotal}.\n\nView and print your quote at:\n${quoteUrl}`,
          relatedToType: 'quote',
          relatedToId: quote._id,
        });

        if (sendResult.success) {
          emailSent = true;
          emailMessage = `Quote marked as sent and emailed to ${contactEmail}.`;
        } else {
          emailSent = false;
          emailMessage = `Quote marked as sent, but email delivery failed: ${sendResult.error}`;
        }
      } else {
        emailSent = false;
        emailMessage = 'Quote marked as sent. Note: No email was sent because this quote has no linked contact with an email address on file.';
      }
    }

    return Response.json({
      success: true,
      quote,
      emailSent,
      emailMessage,
    });
  } catch (err) {
    console.error('[PUT /api/quotes/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/quotes/[id] — Delete quote
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'quotes.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Quote.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Quote not found' }, { status: 404 });
    }

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('quote', id, { userId: user?._id, request });

    return Response.json({ success: true, message: 'Quote deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/quotes/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
