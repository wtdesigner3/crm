export const dynamic = 'force-dynamic';

import mongoose from 'mongoose';
import { connectDB } from '@/app/lib/config';
import Attachment from '@/models/Attachment';
import AttachmentCounter from '@/models/AttachmentCounter';
import { getStorageProvider } from '@/lib/storage';
import { getParentConfig } from '@/lib/attachments/security';

/**
 * GET /api/cron/purge-orphan-attachments
 * 
 * Scheduled maintenance job (CRON_SECRET protected):
 * 1. Purges stored GridFS files that have no corresponding Attachment metadata.
 * 2. Purges Attachment metadata whose parent records have been deleted (and unlinks their bytes).
 * 3. Rebuilds AttachmentCounter documents from real Attachment counts and reports drift.
 */
export async function GET(request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization') || '';

  // Fail-closed CRON_SECRET verification
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return Response.json({ success: false, message: 'Unauthorized: Invalid or missing CRON_SECRET' }, { status: 401 });
  }

  try {
    await connectDB();
    const storage = getStorageProvider();
    const bucket = await storage.getBucket();

    let purgedOrphanFilesCount = 0;
    let purgedOrphanMetaCount = 0;
    let countersRebuilt = 0;
    let driftDetected = 0;

    // -------------------------------------------------------------
    // Step 1: Purge GridFS files with no Attachment metadata
    // -------------------------------------------------------------
    const gridfsFiles = await bucket.find({}).project({ _id: 1 }).toArray();
    const allAttachments = await Attachment.find({}).select('storageKey').lean();
    const validStorageKeys = new Set(allAttachments.map((a) => a.storageKey));

    for (const file of gridfsFiles) {
      const fileIdStr = file._id.toString();
      if (!validStorageKeys.has(fileIdStr)) {
        try {
          await storage.delete(fileIdStr);
          purgedOrphanFilesCount++;
        } catch (err) {
          console.error(`[purge-orphan-attachments] Failed to delete orphan GridFS file ${fileIdStr}:`, err.message);
        }
      }
    }

    // -------------------------------------------------------------
    // Step 2: Purge Attachment metadata whose parent record no longer exists
    // -------------------------------------------------------------
    const attachments = await Attachment.find({}).lean();
    for (const att of attachments) {
      const parentConfig = getParentConfig(att.relatedToType);
      let parentExists = false;

      if (parentConfig?.model) {
        try {
          const doc = await parentConfig.model.findById(att.relatedToId).select('_id').lean();
          parentExists = Boolean(doc);
        } catch {
          parentExists = false;
        }
      }

      if (!parentExists) {
        // Delete stored bytes in GridFS
        try {
          await storage.delete(att.storageKey);
        } catch (delErr) {
          console.error(`[purge-orphan-attachments] Failed to delete bytes for missing parent ${att._id}:`, delErr.message);
        }
        // Remove metadata
        await Attachment.findByIdAndDelete(att._id);
        purgedOrphanMetaCount++;
      }
    }

    // -------------------------------------------------------------
    // Step 3: Rebuild AttachmentCounters from real Attachment counts and report drift
    // -------------------------------------------------------------
    // Aggregate actual counts per parent
    const realCounts = await Attachment.aggregate([
      {
        $group: {
          _id: { relatedToType: '$relatedToType', relatedToId: '$relatedToId' },
          count: { $sum: 1 },
        },
      },
    ]);

    const activeParents = new Set();

    for (const item of realCounts) {
      const { relatedToType, relatedToId } = item._id;
      const realCount = item.count;
      activeParents.add(`${relatedToType}:${relatedToId.toString()}`);

      const counterDoc = await AttachmentCounter.findOneAndUpdate(
        { relatedToType, relatedToId },
        { $set: { count: realCount } },
        { upsert: true, returnDocument: 'before' }
      );

      countersRebuilt++;
      const previousCount = counterDoc ? counterDoc.count : 0;
      if (previousCount !== realCount) {
        driftDetected++;
      }
    }

    // Remove counter documents where parent has 0 attachments
    const existingCounters = await AttachmentCounter.find({}).lean();
    for (const c of existingCounters) {
      const key = `${c.relatedToType}:${c.relatedToId.toString()}`;
      if (!activeParents.has(key)) {
        if (c.count !== 0) {
          driftDetected++;
        }
        await AttachmentCounter.deleteOne({ _id: c._id });
        countersRebuilt++;
      }
    }

    return Response.json({
      success: true,
      purgedOrphanFilesCount,
      purgedOrphanMetaCount,
      countersRebuilt,
      driftDetected,
    });
  } catch (err) {
    console.error('[GET /api/cron/purge-orphan-attachments Error]:', err);
    return Response.json({ success: false, message: err.message || 'Internal server error' }, { status: 500 });
  }
}
