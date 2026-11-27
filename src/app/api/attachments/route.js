export const dynamic = 'force-dynamic';

import { Readable } from 'stream';
import busboy from 'busboy';
import mongoose from 'mongoose';
import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Attachment from '@/models/Attachment';
import { getStorageProvider } from '@/lib/storage';
import { logAudit } from '@/lib/audit';
import {
  getParentConfig,
  sanitizeFilename,
  validateFileContent,
  computeSha256,
  MAX_ATTACHMENT_SIZE_BYTES,
  MAX_ATTACHMENTS_PER_RECORD,
} from '@/lib/attachments/security';
import {
  reserveAttachmentSlot,
  releaseAttachmentSlot,
} from '@/lib/attachments/counter';

const MAX_ENVELOPE_BYTES = 4.2 * 1024 * 1024; // 4.2 MB total body envelope limit

/**
 * Parses multipart/form-data stream using busboy with early byte counting.
 */
function parseMultipartStream(request) {
  return new Promise((resolve, reject) => {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return reject(new Error('INVALID_CONTENT_TYPE'));
    }

    const bb = busboy({
      headers: { 'content-type': contentType },
      limits: {
        fileSize: MAX_ATTACHMENT_SIZE_BYTES,
        files: 1,
        fields: 10,
      },
    });

    const fields = {};
    let fileInfo = null;
    const fileChunks = [];
    let fileLimitExceeded = false;
    let payloadLimitExceeded = false;
    let cumulativeBytes = 0;

    const nodeStream = Readable.fromWeb(request.body);

    nodeStream.on('data', (chunk) => {
      cumulativeBytes += chunk.length;
      if (cumulativeBytes > MAX_ENVELOPE_BYTES) {
        payloadLimitExceeded = true;
        nodeStream.destroy(new Error('PAYLOAD_LIMIT_EXCEEDED'));
      }
    });

    bb.on('field', (name, val) => {
      fields[name] = val;
    });

    bb.on('file', (name, fileStream, info) => {
      fileInfo = info;
      fileStream.on('data', (data) => {
        fileChunks.push(data);
      });
      fileStream.on('limit', () => {
        fileLimitExceeded = true;
      });
    });

    bb.on('close', () => {
      if (payloadLimitExceeded || fileLimitExceeded) {
        return resolve({ limitExceeded: true });
      }
      const buffer = fileChunks.length > 0 ? Buffer.concat(fileChunks) : null;
      resolve({ fields, fileInfo, buffer, limitExceeded: false });
    });

    bb.on('error', (err) => {
      if (payloadLimitExceeded) {
        return resolve({ limitExceeded: true });
      }
      reject(err);
    });

    nodeStream.on('error', (err) => {
      if (payloadLimitExceeded) {
        return resolve({ limitExceeded: true });
      }
      reject(err);
    });

    nodeStream.pipe(bb);
  });
}

/**
 * POST /api/attachments — Upload attachment for a parent CRM record
 */
export async function POST(request) {
  try {
    // 1. Early Content-Length check
    const contentLength = parseInt(request.headers.get('content-length'), 10);
    if (!isNaN(contentLength) && contentLength > MAX_ENVELOPE_BYTES) {
      return Response.json(
        { success: false, message: 'File exceeds the 4 MB upload limit' },
        { status: 413 }
      );
    }

    // 2. Parse streaming multipart payload
    let parsed;
    try {
      parsed = await parseMultipartStream(request);
    } catch (parseErr) {
      if (parseErr.message === 'INVALID_CONTENT_TYPE') {
        return Response.json(
          { success: false, message: 'Invalid content type: expected multipart/form-data' },
          { status: 400 }
        );
      }
      throw parseErr;
    }

    if (parsed.limitExceeded) {
      return Response.json(
        { success: false, message: 'File exceeds the 4 MB upload limit' },
        { status: 413 }
      );
    }

    const { fields, fileInfo, buffer } = parsed;

    if (!buffer || buffer.length === 0) {
      return Response.json({ success: false, message: 'No file provided in request' }, { status: 400 });
    }

    const relatedToType = fields.relatedToType?.trim();
    const relatedToId = fields.relatedToId?.trim();

    if (!relatedToType || !relatedToId) {
      return Response.json(
        { success: false, message: 'Missing required parameters: relatedToType and relatedToId' },
        { status: 400 }
      );
    }

    const parentConfig = getParentConfig(relatedToType);
    if (!parentConfig) {
      return Response.json(
        { success: false, message: `Invalid parent entity type: '${relatedToType}'` },
        { status: 400 }
      );
    }

    if (!mongoose.Types.ObjectId.isValid(relatedToId)) {
      return Response.json({ success: false, message: 'Invalid relatedToId format' }, { status: 400 });
    }

    // 3. Authorization check on parent edit permission
    const { user, error: authError } = await authorize(request, parentConfig.edit);
    if (authError) return authError;

    await connectDB();

    // 4. Verify parent record exists before allocating slots or writing bytes
    const parentRecord = await parentConfig.model.findById(relatedToId).select('_id').lean();
    if (!parentRecord) {
      return Response.json(
        { success: false, message: `${parentConfig.name} record not found` },
        { status: 404 }
      );
    }

    // 5. Sanitize filename and validate file content & magic bytes in memory
    const originalName = sanitizeFilename(fileInfo?.filename || 'attachment.bin');
    const validation = await validateFileContent(buffer, originalName);
    if (!validation.valid) {
      return Response.json({ success: false, message: validation.error }, { status: 400 });
    }

    // 6. Atomically reserve slot as the final step before writing
    const slotReserved = await reserveAttachmentSlot(relatedToType, relatedToId, MAX_ATTACHMENTS_PER_RECORD);
    if (!slotReserved) {
      return Response.json(
        { success: false, message: `Maximum of ${MAX_ATTACHMENTS_PER_RECORD} attachments reached for this record` },
        { status: 400 }
      );
    }

    // 7. Write validated bytes to storage provider (GridFS)
    const sha256 = computeSha256(buffer);
    const storage = getStorageProvider();
    let storageResult = null;

    try {
      storageResult = await storage.put(buffer, {
        filename: originalName,
        mimeType: validation.mimeType,
        metadata: {
          relatedToType,
          relatedToId,
          uploadedBy: user._id.toString(),
          sha256,
        },
      });
    } catch (storageErr) {
      await releaseAttachmentSlot(relatedToType, relatedToId);
      console.error('[POST /api/attachments Storage Error]:', storageErr);
      return Response.json({ success: false, message: 'Failed to write file to storage' }, { status: 500 });
    }

    // 8. Create Attachment document; rollback storage bytes and slot if metadata insert fails
    let attachment = null;
    try {
      attachment = await Attachment.create({
        relatedToType,
        relatedToId,
        originalName,
        mimeType: validation.mimeType,
        size: buffer.length,
        sha256,
        storageProvider: 'gridfs',
        storageKey: storageResult.key,
        uploadedBy: user._id,
      });
    } catch (dbErr) {
      console.error('[POST /api/attachments DB Error]:', dbErr);
      if (storageResult?.key) {
        try {
          await storage.delete(storageResult.key);
        } catch (cleanupErr) {
          console.error('[POST /api/attachments Cleanup Error]:', cleanupErr);
        }
      }
      await releaseAttachmentSlot(relatedToType, relatedToId);
      return Response.json({ success: false, message: 'Failed to save attachment metadata' }, { status: 500 });
    }

    // 9. Audit logging (metadata only; never file contents)
    await logAudit({
      userId: user._id,
      action: 'create',
      entityType: 'attachment',
      entityId: attachment._id,
      changes: [
        { field: 'originalName', previousValue: null, newValue: originalName },
        { field: 'size', previousValue: null, newValue: buffer.length },
        { field: 'mimeType', previousValue: null, newValue: validation.mimeType },
        { field: 'relatedToType', previousValue: null, newValue: relatedToType },
        { field: 'relatedToId', previousValue: null, newValue: relatedToId.toString() },
      ],
      request,
    });

    const populated = await Attachment.findById(attachment._id)
      .populate('uploadedBy', 'name email avatar')
      .lean();

    return Response.json({ success: true, attachment: populated }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/attachments Unhandled Error]:', err);
    return Response.json({ success: false, message: err.message || 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/attachments?relatedToType=...&relatedToId=...
 * Lists metadata of attachments for the given parent record.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const relatedToType = searchParams.get('relatedToType')?.trim();
    const relatedToId = searchParams.get('relatedToId')?.trim();

    if (!relatedToType || !relatedToId) {
      return Response.json(
        { success: false, message: 'Missing required query parameters: relatedToType and relatedToId' },
        { status: 400 }
      );
    }

    const parentConfig = getParentConfig(relatedToType);
    if (!parentConfig) {
      return Response.json(
        { success: false, message: `Invalid parent entity type: '${relatedToType}'` },
        { status: 400 }
      );
    }

    if (!mongoose.Types.ObjectId.isValid(relatedToId)) {
      return Response.json({ success: false, message: 'Invalid relatedToId format' }, { status: 400 });
    }

    // Requires view permission on parent record
    const { error: authError } = await authorize(request, parentConfig.view);
    if (authError) return authError;

    await connectDB();

    const attachments = await Attachment.find({ relatedToType, relatedToId })
      .populate('uploadedBy', 'name email avatar')
      .sort({ createdAt: -1 })
      .lean();

    return Response.json({ success: true, attachments });
  } catch (err) {
    console.error('[GET /api/attachments Error]:', err);
    return Response.json({ success: false, message: err.message || 'Internal server error' }, { status: 500 });
  }
}
