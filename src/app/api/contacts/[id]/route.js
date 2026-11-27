export const dynamic = 'force-dynamic';

import { authorize, hasPermission } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Contact from '@/models/Contact';
import Lead from '@/models/Lead';
import ScoringSettings, { deriveScoreBand } from '@/models/ScoringSettings';
import { validateContactInput } from '@/lib/validation';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/contacts/[id] — Single contact with populated company and owner
export async function GET(request, { params }) {
  const { permissions, error } = await authorize(request, 'contacts.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const contact = await Contact.findById(id)
      .populate('companyId', 'name industry website phone address')
      .populate('ownerId', 'name email avatar')
      .lean();

    if (!contact) {
      return Response.json({ success: false, message: 'Contact not found' }, { status: 404 });
    }

    // Phase 14a: Check if contact was converted from a scored Lead.
    // Strictly gate convertedLead visibility on caller having leads.view (or wildcard) permission.
    if (hasPermission({ permissions }, 'leads.view')) {
      const convertedLead = await Lead.findOne({ convertedContactId: id }, '_id name score status').lean();
      if (convertedLead) {
        const scoringSettings = await ScoringSettings.getSettings();
        contact.convertedLead = {
          _id: convertedLead._id,
          name: convertedLead.name,
          score: convertedLead.score ?? 0,
          band: deriveScoreBand(convertedLead.score ?? 0, scoringSettings),
          status: convertedLead.status,
        };
      }
    }

    return Response.json({ success: true, contact });
  } catch (err) {
    console.error('[GET /api/contacts/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/contacts/[id] — Update contact
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'contacts.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    const { isValid, errors } = validateContactInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const existing = await Contact.findById(id).lean();

    const updated = await Contact.findByIdAndUpdate(
      id,
      {
        $set: {
          name: body.name.trim(),
          email: body.email?.trim().toLowerCase() || '',
          phone: body.phone?.trim() || '',
          title: body.title?.trim() || '',
          companyId: body.companyId || null,
          tags: Array.isArray(body.tags) ? body.tags.map((t) => t.trim()).filter(Boolean) : [],
          ownerId: body.ownerId || null,
          source: body.source?.trim() || 'direct',
          ...(body.customFields !== undefined ? { customFields: body.customFields } : {}),
        },
      },
      { new: true, runValidators: true }
    ).populate([
      { path: 'companyId', select: 'name industry website phone address' },
      { path: 'ownerId', select: 'name email avatar' },
    ]);

    if (!updated) {
      return Response.json({ success: false, message: 'Contact not found' }, { status: 404 });
    }

    // Trigger workflows for contact update
    await evaluateWorkflows({
      entityType: 'contact',
      triggerType: 'record_updated',
      record: updated,
      previousRecord: existing,
      context: { __fromWorkflow: false, userId: user?._id },
    });

    return Response.json({ success: true, contact: updated });
  } catch (err) {
    console.error('[PUT /api/contacts/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/contacts/[id] — Delete contact
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'contacts.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Contact.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Contact not found' }, { status: 404 });
    }

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('contact', id, { userId: user?._id, request });

    return Response.json({ success: true, message: 'Contact deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/contacts/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
