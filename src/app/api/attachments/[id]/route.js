export const dynamic = 'force-dynamic';

import mongoose from 'mongoose';
import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Attachment from '@/models/Attachment';
import { getStorageProvider } from '@/lib/storage';
import { getParentConfig } from '@/lib/attachments/security';
import { releaseAttachmentSlot } from '@/lib/attachments/counter';
import { logAudit } from '@/lib/audit';

/**
 * DELETE /api/attachments/[id] — Permanently delete attachment and stored bytes
 */
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return Response.json({ success: false, message: 'Invalid attachment ID format' }, { status: 400 });
    }

    await connectDB();

    // 1. Fetch real Attachment document to determine parent authorization
    const attachment = await Attachment.findById(id);
    if (!attachment) {
      return Response.json({ success: false, message: 'Attachment not found' }, { status: 404 });
    }

    const parentConfig = getParentConfig(attachment.relatedToType);
    if (!parentConfig) {
      return Response.json({ success: false, message: 'Invalid parent configuration for attachment' }, { status: 500 });
    }

    // 2. Authorization check: requires edit permission on the parent entity
    const { user, error: authError } = await authorize(request, parentConfig.edit);
    if (authError) return authError;

    // 3. Delete stored bytes in storage provider (GridFS)
    const storage = getStorageProvider();
    try {
      await storage.delete(attachment.storageKey);
    } catch (storageErr) {
      console.error(`[DELETE /api/attachments/[id]] Storage deletion error for key ${attachment.storageKey}:`, storageErr);
    }

    // 4. Remove metadata document from database
    await Attachment.findByIdAndDelete(id);

    // 5. Decrement atomic slot counter
    await releaseAttachmentSlot(attachment.relatedToType, attachment.relatedToId);

    // 6. Audit logging for attachment deletion
    await logAudit({
      userId: user._id,
      action: 'delete',
      entityType: 'attachment',
      entityId: attachment._id,
      changes: [
        { field: 'originalName', previousValue: attachment.originalName, newValue: null },
        { field: 'size', previousValue: attachment.size, newValue: null },
        { field: 'mimeType', previousValue: attachment.mimeType, newValue: null },
        { field: 'relatedToType', previousValue: attachment.relatedToType, newValue: null },
        { field: 'relatedToId', previousValue: attachment.relatedToId.toString(), newValue: null },
      ],
      request,
    });

    return Response.json({ success: true, message: 'Attachment deleted successfully' });
  } catch (err) {
    console.error('[DELETE /api/attachments/[id] Error]:', err);
    return Response.json({ success: false, message: err.message || 'Internal server error' }, { status: 500 });
  }
}
