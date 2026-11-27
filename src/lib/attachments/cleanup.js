import Attachment from '../../models/Attachment.js';
import AttachmentCounter from '../../models/AttachmentCounter.js';
import { getStorageProvider } from '../storage/index.js';
import { connectDB } from '../../app/lib/config.js';
import { logAudit } from '../audit.js';

/**
 * Deletes all attachments and their stored bytes for a parent record.
 * Called when a parent entity is deleted.
 * 
 * @param {string} relatedToType
 * @param {string|mongoose.Types.ObjectId} relatedToId
 * @param {object} [auditOptions] - Optional audit context { userId, request }
 * @returns {Promise<{ deletedCount: number }>}
 */
export async function deleteAttachmentsForParent(relatedToType, relatedToId, auditOptions = {}) {
  try {
    await connectDB();
    const storage = getStorageProvider();

    // Find all attachments for this parent
    const attachments = await Attachment.find({ relatedToType, relatedToId }).lean();
    if (!attachments || attachments.length === 0) {
      // Remove any lingering counter document
      await AttachmentCounter.deleteOne({ relatedToType, relatedToId });
      return { deletedCount: 0 };
    }

    // Delete stored bytes for each attachment
    for (const att of attachments) {
      try {
        await storage.delete(att.storageKey);
      } catch (err) {
        console.error(`[deleteAttachmentsForParent] Failed to delete bytes for attachment ${att._id}:`, err.message);
      }

      // Log audit for attachment removal
      if (auditOptions.userId) {
        await logAudit({
          userId: auditOptions.userId,
          action: 'delete',
          entityType: 'attachment',
          entityId: att._id,
          changes: [
            { field: 'originalName', previousValue: att.originalName, newValue: null },
            { field: 'size', previousValue: att.size, newValue: null },
            { field: 'relatedToType', previousValue: att.relatedToType, newValue: null },
            { field: 'relatedToId', previousValue: att.relatedToId.toString(), newValue: null },
          ],
          request: auditOptions.request || null,
        });
      }
    }

    // Delete all attachment metadata documents
    await Attachment.deleteMany({ relatedToType, relatedToId });

    // Clean up counter document
    await AttachmentCounter.deleteOne({ relatedToType, relatedToId });

    return { deletedCount: attachments.length };
  } catch (err) {
    console.error(`[deleteAttachmentsForParent error]:`, err);
    throw err;
  }
}
