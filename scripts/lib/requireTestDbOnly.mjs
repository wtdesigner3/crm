import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

/**
 * Strict non-production guard for ad-hoc scripts that match records by fixture titles/names.
 * Unlike testGuard.mjs, this does NOT silently rewrite MONGODB_URI to test DB;
 * if the active database name does not end in "_test", it aborts immediately.
 */
export async function assertScriptTargetsTestDb(scriptLabel = 'ad-hoc script') {
  const { connectDB } = await import('../../src/app/lib/config.js');
  await connectDB();
  const dbName = mongoose.connection?.db?.databaseName || '';
  if (!dbName || dbName === 'crm_database' || !dbName.endsWith('_test')) {
    console.error(
      `\n[SAFETY ABORT] ${scriptLabel} matches fixture records by title/name and refuses to run against non-test database "${dbName || 'unknown'}" (must end in "_test").`
    );
    console.error('To target the isolated test database, run with CRM_TEST_MODE=1.');
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
  return dbName;
}
