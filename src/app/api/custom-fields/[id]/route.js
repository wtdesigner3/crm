export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import CustomFieldDefinition from '@/models/CustomFieldDefinition';
import Contact from '@/models/Contact';
import Company from '@/models/Company';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';
import { logAudit } from '@/lib/audit';

const MODEL_MAP = {
  contact: Contact,
  company: Company,
  lead: Lead,
  deal: Deal,
};

// GET /api/custom-fields/[id] — Get a single custom field definition
export async function GET(request, { params }) {
  const { error } = await authorize(request);
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const customField = await CustomFieldDefinition.findById(id).lean();
    if (!customField) {
      return Response.json({ success: false, message: 'Custom field not found' }, { status: 404 });
    }

    return Response.json({ success: true, customField });
  } catch (err) {
    console.error('[GET /api/custom-fields/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// PUT /api/custom-fields/[id] — Update custom field definition (label, options, required, order, isActive)
export async function PUT(request, { params }) {
  const { user, error } = await authorize(request, 'customFields.manage');
  if (error) return error;

  try {
    const { id } = await params;
    const body = await request.json();

    await connectDB();
    const existing = await CustomFieldDefinition.findById(id);
    if (!existing) {
      return Response.json({ success: false, message: 'Custom field not found' }, { status: 404 });
    }

    const previousField = existing.toObject();

    // Updates allowed
    if (body.label !== undefined) {
      const trimmed = body.label.trim();
      if (!trimmed) {
        return Response.json({ success: false, message: 'Label cannot be empty' }, { status: 400 });
      }
      existing.label = trimmed;
    }

    if (body.options !== undefined && ['select', 'multiselect'].includes(existing.type)) {
      const cleanOptions = Array.isArray(body.options)
        ? body.options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
        : [];
      if (cleanOptions.length === 0) {
        return Response.json(
          { success: false, message: 'Select and multiselect field types require at least one option' },
          { status: 400 }
        );
      }
      existing.options = cleanOptions;
    }

    if (body.required !== undefined) {
      existing.required = Boolean(body.required);
    }

    if (body.order !== undefined) {
      existing.order = Number(body.order) || 0;
    }

    if (body.isActive !== undefined) {
      const activeState = Boolean(body.isActive);
      existing.isActive = activeState;
      if (activeState) {
        existing.wasEverActive = true;
      }
    }

    await existing.save();

    // Audit logging for custom field update
    await logAudit({
      userId: user?._id || null,
      action: 'update',
      entityType: 'custom_field',
      entityId: existing._id,
      previousRecord: previousField,
      newRecord: existing.toObject(),
      request,
    });

    return Response.json({ success: true, customField: existing });
  } catch (err) {
    console.error('[PUT /api/custom-fields/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// DELETE /api/custom-fields/[id] — Delete custom field only if never activated and no records reference it
export async function DELETE(request, { params }) {
  const { user, error } = await authorize(request, 'customFields.manage');
  if (error) return error;

  try {
    const { id } = await params;
    await connectDB();

    const def = await CustomFieldDefinition.findById(id);
    if (!def) {
      return Response.json({ success: false, message: 'Custom field not found' }, { status: 404 });
    }

    // Safe deletion check:
    // 1. Check if any record in the entity's collection contains a non-null value for this field key
    const TargetModel = MODEL_MAP[def.entityType];
    let recordCount = 0;
    if (TargetModel) {
      recordCount = await TargetModel.countDocuments({
        [`customFields.${def.key}`]: { $exists: true, $ne: null },
      });
    }

    // 2. Reject deletion if records exist OR wasEverActive is true
    if (recordCount > 0 || def.wasEverActive) {
      return Response.json(
        {
          success: false,
          inUse: true,
          recordCount,
          wasEverActive: def.wasEverActive,
          message: `Cannot delete custom field "${def.label}" because it has been activated or historical records (${recordCount}) contain data for it. Deactivate the field instead to preserve historical records.`,
        },
        { status: 400 }
      );
    }

    await CustomFieldDefinition.findByIdAndDelete(id);

    // Audit logging for custom field deletion
    await logAudit({
      userId: user?._id || null,
      action: 'delete',
      entityType: 'custom_field',
      entityId: def._id,
      changes: [
        { field: 'key', previousValue: def.key, newValue: null },
        { field: 'label', previousValue: def.label, newValue: null },
        { field: 'entityType', previousValue: def.entityType, newValue: null },
      ],
      request,
    });

    return Response.json({
      success: true,
      message: `Custom field "${def.label}" deleted successfully`,
    });
  } catch (err) {
    console.error('[DELETE /api/custom-fields/[id] error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
