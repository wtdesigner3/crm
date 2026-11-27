export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Company from '@/models/Company';
import Contact from '@/models/Contact';
import { validateCompanyInput } from '@/lib/validation';
import { evaluateWorkflows } from '@/lib/workflows/engine';

// GET /api/companies/[id] — Single company with associated contacts
export async function GET(request, { params }) {
  const { error } = await authorize(request, 'companies.view');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const company = await Company.findById(id)
      .populate('ownerId', 'name email avatar')
      .lean();

    if (!company) {
      return Response.json({ success: false, message: 'Company not found' }, { status: 404 });
    }

    const contacts = await Contact.find({ companyId: id })
      .select('name email phone title')
      .lean();

    return Response.json({ success: true, company, contacts });
  } catch (err) {
    console.error('[GET /api/companies/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/companies/[id] — Update company
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'companies.edit');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();
    const { isValid, errors } = validateCompanyInput(body);
    if (!isValid) {
      return Response.json({ success: false, message: 'Validation failed', errors }, { status: 400 });
    }

    await connectDB();

    const existing = await Company.findById(id).lean();

    const updated = await Company.findByIdAndUpdate(
      id,
      {
        $set: {
          name: body.name.trim(),
          industry: body.industry?.trim() || '',
          website: body.website?.trim() || '',
          phone: body.phone?.trim() || '',
          address: body.address?.trim() || '',
          tags: Array.isArray(body.tags) ? body.tags.map((t) => t.trim()).filter(Boolean) : [],
          ownerId: body.ownerId || null,
          ...(body.customFields !== undefined ? { customFields: body.customFields } : {}),
        },
      },
      { new: true, runValidators: true }
    ).populate('ownerId', 'name email avatar');

    if (!updated) {
      return Response.json({ success: false, message: 'Company not found' }, { status: 404 });
    }

    // Trigger workflows for company update
    await evaluateWorkflows({
      entityType: 'company',
      triggerType: 'record_updated',
      record: updated,
      previousRecord: existing,
      context: { __fromWorkflow: false, userId: user?._id },
    });

    return Response.json({ success: true, company: updated });
  } catch (err) {
    console.error('[PUT /api/companies/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

import { deleteAttachmentsForParent } from '@/lib/attachments/cleanup';

// DELETE /api/companies/[id] — Delete company and unlink references
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'companies.delete');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const deleted = await Company.findByIdAndDelete(id);
    if (!deleted) {
      return Response.json({ success: false, message: 'Company not found' }, { status: 404 });
    }

    // Cascade delete associated attachments and stored bytes
    await deleteAttachmentsForParent('company', id, { userId: user?._id, request });

    // Unlink any contacts linked to this company
    await Contact.updateMany({ companyId: id }, { $set: { companyId: null } });

    return Response.json({ success: true, message: 'Company deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/companies/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
