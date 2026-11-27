import Attachment from '../../models/Attachment.js';
import AttachmentCounter from '../../models/AttachmentCounter.js';
import { connectDB } from '../../app/lib/config.js';
import { MAX_ATTACHMENTS_PER_RECORD } from './security.js';

/**
 * Atomically reserves a file attachment slot for a parent record.
 * 
 * Guarantees that even under concurrent upload requests, the total number
 * of attachments for a record strictly cannot exceed maxCap.
 * 
 * @param {string} relatedToType
 * @param {string|mongoose.Types.ObjectId} relatedToId
 * @param {number} maxCap
 * @returns {Promise<boolean>} - true if slot was reserved; false if capped at maxCap
 */
export async function reserveAttachmentSlot(relatedToType, relatedToId, maxCap = MAX_ATTACHMENTS_PER_RECORD) {
  await connectDB();

  // Try conditional increment if counter already exists
  const updated = await AttachmentCounter.findOneAndUpdate(
    { relatedToType, relatedToId, count: { $lt: maxCap } },
    { $inc: { count: 1 } },
    { returnDocument: 'after' }
  );

  if (updated) {
    return true;
  }

  // Check if counter already exists and is full
  const existing = await AttachmentCounter.findOne({ relatedToType, relatedToId }).lean();
  if (existing) {
    // Counter exists and count >= maxCap
    return false;
  }

  // No counter exists yet: initialize with count: 1 via upsert / create
  try {
    await AttachmentCounter.create({
      relatedToType,
      relatedToId,
      count: 1,
    });
    return true;
  } catch (err) {
    // If a concurrent insert occurred (duplicate key E11000), retry the conditional update
    if (err.code === 11000) {
      const retry = await AttachmentCounter.findOneAndUpdate(
        { relatedToType, relatedToId, count: { $lt: maxCap } },
        { $inc: { count: 1 } },
        { returnDocument: 'after' }
      );
      return Boolean(retry);
    }
    throw err;
  }
}

/**
 * Decrements the reserved attachment slot count for a parent record.
 * Called whenever an attachment upload fails or an attachment is deleted.
 * 
 * @param {string} relatedToType
 * @param {string|mongoose.Types.ObjectId} relatedToId
 */
export async function releaseAttachmentSlot(relatedToType, relatedToId) {
  try {
    await connectDB();
    await AttachmentCounter.findOneAndUpdate(
      { relatedToType, relatedToId, count: { $gt: 0 } },
      { $inc: { count: -1 } }
    );
  } catch (err) {
    console.error('[releaseAttachmentSlot error]:', err);
  }
}

/**
 * Reconciles the atomic counter against the actual count of Attachment documents in MongoDB.
 * Reports drift if any existed.
 * 
 * @param {string} relatedToType
 * @param {string|mongoose.Types.ObjectId} relatedToId
 * @returns {Promise<{ drift: boolean, oldCount: number, realCount: number }>}
 */
export async function reconcileAttachmentCounter(relatedToType, relatedToId) {
  await connectDB();
  const realCount = await Attachment.countDocuments({ relatedToType, relatedToId });

  const counterDoc = await AttachmentCounter.findOneAndUpdate(
    { relatedToType, relatedToId },
    { $set: { count: realCount } },
    { upsert: true, returnDocument: 'before' }
  );

  const oldCount = counterDoc ? counterDoc.count : 0;
  const drift = oldCount !== realCount;

  return {
    drift,
    oldCount,
    realCount,
  };
}
