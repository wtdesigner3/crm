export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import CustomFieldDefinition from '@/models/CustomFieldDefinition';
import { logAudit } from '@/lib/audit';

const VALID_ENTITY_TYPES = ['contact', 'company', 'lead', 'deal'];
const VALID_FIELD_TYPES = ['text', 'number', 'date', 'boolean', 'select', 'multiselect', 'url', 'email', 'phone'];

// GET /api/custom-fields — List custom field definitions
export async function GET(request) {
  // Authenticated users can read custom fields (needed for entity Add/Edit modals)
  const { error } = await authorize(request);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('entityType')?.trim().toLowerCase();
    const activeOnly = searchParams.get('activeOnly') === 'true';

    const filter = {};
    if (entityType) {
      if (!VALID_ENTITY_TYPES.includes(entityType)) {
        return Response.json({ success: false, message: 'Invalid entityType' }, { status: 400 });
      }
      filter.entityType = entityType;
    }

    if (activeOnly) {
      filter.isActive = true;
    }

    const customFields = await CustomFieldDefinition.find(filter)
      .sort({ order: 1, createdAt: 1 })
      .lean();

    return Response.json({
      success: true,
      customFields,
    });
  } catch (err) {
    console.error('[GET /api/custom-fields error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}

// POST /api/custom-fields — Create a new custom field definition (admin-only)
export async function POST(request) {
  const { user, error } = await authorize(request, 'customFields.manage');
  if (error) return error;

  try {
    const body = await request.json();
    const entityType = body.entityType?.trim().toLowerCase();
    const rawKey = body.key?.trim().toLowerCase();
    const label = body.label?.trim();
    const type = body.type?.trim().toLowerCase();
    const options = Array.isArray(body.options)
      ? body.options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
      : [];
    const required = Boolean(body.required);
    const order = typeof body.order === 'number' ? body.order : 0;
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

    // Validate entityType
    if (!entityType || !VALID_ENTITY_TYPES.includes(entityType)) {
      return Response.json(
        { success: false, message: `Entity type must be one of: ${VALID_ENTITY_TYPES.join(', ')}` },
        { status: 400 }
      );
    }

    // Validate key format
    if (!rawKey) {
      return Response.json({ success: false, message: 'Field key is required' }, { status: 400 });
    }
    if (!/^[a-z0-9_]+$/.test(rawKey)) {
      return Response.json(
        { success: false, message: 'Field key must contain only lowercase alphanumeric characters and underscores' },
        { status: 400 }
      );
    }
    if (rawKey.length > 50) {
      return Response.json({ success: false, message: 'Field key cannot exceed 50 characters' }, { status: 400 });
    }

    // Validate label
    if (!label) {
      return Response.json({ success: false, message: 'Field label is required' }, { status: 400 });
    }
    if (label.length > 100) {
      return Response.json({ success: false, message: 'Field label cannot exceed 100 characters' }, { status: 400 });
    }

    // Validate type
    if (!type || !VALID_FIELD_TYPES.includes(type)) {
      return Response.json(
        { success: false, message: `Field type must be one of: ${VALID_FIELD_TYPES.join(', ')}` },
        { status: 400 }
      );
    }

    // Validate options if select/multiselect
    if (['select', 'multiselect'].includes(type) && options.length === 0) {
      return Response.json(
        { success: false, message: 'Select and multiselect field types require at least one option' },
        { status: 400 }
      );
    }

    await connectDB();

    // Check for existing duplicate key on this entity type (case-insensitive & trimmed)
    const existing = await CustomFieldDefinition.findOne({
      entityType,
      key: rawKey,
    });
    if (existing) {
      return Response.json(
        { success: false, message: `Field key "${rawKey}" already exists for entity "${entityType}"` },
        { status: 409 }
      );
    }

    try {
      const customField = await CustomFieldDefinition.create({
        entityType,
        key: rawKey,
        label,
        type,
        options,
        required,
        order,
        isActive,
        wasEverActive: isActive,
      });

      // Audit logging for custom field creation
      await logAudit({
        userId: user?._id || null,
        action: 'create',
        entityType: 'custom_field',
        entityId: customField._id,
        changes: [
          { field: 'key', previousValue: null, newValue: customField.key },
          { field: 'label', previousValue: null, newValue: customField.label },
          { field: 'entityType', previousValue: null, newValue: customField.entityType },
          { field: 'type', previousValue: null, newValue: customField.type },
        ],
        request,
      });

      return Response.json({ success: true, customField }, { status: 201 });
    } catch (createErr) {
      // MongoDB duplicate key error code 11000
      if (createErr.code === 11000 || (createErr.message && createErr.message.includes('E11000'))) {
        return Response.json(
          { success: false, message: `Field key "${rawKey}" already exists for entity "${entityType}"` },
          { status: 409 }
        );
      }
      throw createErr;
    }
  } catch (err) {
    console.error('[POST /api/custom-fields error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
