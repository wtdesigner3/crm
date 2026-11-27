export const dynamic = 'force-dynamic';

import mongoose from 'mongoose';
import { connectDB, isTestMode, getAppBaseUrl } from '@/app/lib/config';

/**
 * GET /api/health — Lightweight runtime DB, mode & port indicator.
 * Used by test guards to verify HTTP API requests never hit the dev database or dev port.
 */
export async function GET(request) {
  try {
    await connectDB();
    const database = mongoose.connection?.db?.databaseName || null;
    const hostHeader = request?.headers?.get('host') || '';
    const hostPortMatch = hostHeader.match(/:(\d+)$/);
    const port = process.env.PORT || (hostPortMatch ? hostPortMatch[1] : null);
    return Response.json({
      ok: true,
      database,
      testMode: Boolean(isTestMode),
      port: port ? String(port) : null,
      baseUrl: getAppBaseUrl(),
    });
  } catch (err) {
    return Response.json({ ok: false, error: err.message }, { status: 500 });
  }
}
