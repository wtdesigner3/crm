export const dynamic = 'force-dynamic';

import { Readable } from 'stream';
import mongoose from 'mongoose';
import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Attachment from '@/models/Attachment';
import { getStorageProvider } from '@/lib/storage';
import { getParentConfig } from '@/lib/attachments/security';

/**
 * GET /api/attachments/[id]/download — Authenticated, safe file streaming
 */
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return Response.json({ success: false, message: 'Invalid attachment ID format' }, { status: 400 });
    }

    await connectDB();

    // 1. Fetch real Attachment document from database (never trust client-supplied parent metadata)
    const attachment = await Attachment.findById(id).lean();
    if (!attachment) {
      return Response.json({ success: false, message: 'Attachment not found' }, { status: 404 });
    }

    // 2. Derive parent permissions from the real attachment record
    const parentConfig = getParentConfig(attachment.relatedToType);
    if (!parentConfig) {
      return Response.json({ success: false, message: 'Invalid parent configuration for attachment' }, { status: 500 });
    }

    // 3. Authorization check on parent view permission
    const { error: authError } = await authorize(request, parentConfig.view);
    if (authError) return authError;

    // 4. Verify parent record exists
    const parentDoc = await parentConfig.model.findById(attachment.relatedToId).select('_id').lean();
    if (!parentDoc) {
      return Response.json(
        { success: false, message: `Associated ${parentConfig.name} record no longer exists` },
        { status: 404 }
      );
    }

    // 5. Retrieve file stream from storage provider (GridFS)
    const storage = getStorageProvider();
    const nodeStream = await storage.getStream(attachment.storageKey);

    const safeAsciiName = (attachment.originalName || 'file').replace(/[^\x20-\x7E]|["\\]/g, '_');
    const rfc5987Name = encodeURIComponent(attachment.originalName || 'file');

    const headers = new Headers();
    headers.set('Content-Type', attachment.mimeType || 'application/octet-stream');
    headers.set('Content-Disposition', `attachment; filename="${safeAsciiName}"; filename*=UTF-8''${rfc5987Name}`);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
    headers.set('Pragma', 'no-cache');
    if (attachment.size) {
      headers.set('Content-Length', attachment.size.toString());
    }

    const webStream = Readable.toWeb(nodeStream);

    return new Response(webStream, {
      status: 200,
      headers,
    });
  } catch (err) {
    console.error('[GET /api/attachments/[id]/download Error]:', err);
    return Response.json({ success: false, message: err.message || 'Internal server error' }, { status: 500 });
  }
}
