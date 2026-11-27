import dns from 'dns';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch {
  // Ignore DNS override failures in restricted environments
}

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

export const TEST_PORT = String(process.env.TEST_PORT || '3100');
export const TEST_BASE_URL = (process.env.TEST_BASE_URL || `http://127.0.0.1:${TEST_PORT}`).replace(/\/$/, '');

function extractDbName(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const noScheme = uri.replace(/^mongodb(\+srv)?:\/\//i, '');
  const slashIdx = noScheme.indexOf('/');
  if (slashIdx === -1) return '';
  return noScheme.substring(slashIdx + 1).split('?')[0].trim();
}

const rawTestUri = process.env.MONGODB_URI_TEST;
const parsedTestDb = extractDbName(rawTestUri);

if (!rawTestUri) {
  console.error('\n[TEST GUARD ABORT] MONGODB_URI_TEST is not defined in .env.local or environment.');
  console.error('Tests refuse to run without a dedicated test database URI.');
  process.exit(1);
}

if (!parsedTestDb || parsedTestDb === 'crm_database' || !parsedTestDb.endsWith('_test')) {
  console.error(`\n[TEST GUARD ABORT] MONGODB_URI_TEST must point to a dedicated *_test database (got "${parsedTestDb || 'unknown'}").`);
  console.error('Refusing to connect tests to non-test database "crm_database".');
  process.exit(1);
}

// Lock environment to test database & dedicated test port BEFORE config.js is evaluated
process.env.CRM_TEST_MODE = '1';
process.env.MONGODB_URI = rawTestUri;
process.env.MONGO_URI = rawTestUri;
process.env.NEXT_PUBLIC_BASE_URL = TEST_BASE_URL;

/**
 * Verifies active Mongoose connection AND optional HTTP server target both use the isolated test DB
 * on a dedicated non-dev test port. Aborts immediately if pointed at crm_database or dev port 3000.
 */
export async function assertTestDatabase({ baseUrl, requireHttpServer = false } = {}) {
  const { connectDB } = await import('../../src/app/lib/config.js');
  await connectDB();

  const dbName = mongoose.connection?.db?.databaseName || '';
  if (!dbName || dbName === 'crm_database' || !dbName.endsWith('_test')) {
    console.error(`\n[TEST GUARD ABORT] Active DB is "${dbName || 'unknown'}" — refusing to run against non-test database!`);
    await mongoose.disconnect().catch(() => { });
    process.exit(1);
  }

  const targetUrl = (baseUrl || TEST_BASE_URL).replace(/\/$/, '');
  if (/:3000(\/|$)/.test(targetUrl) && !process.env.ALLOW_DEV_PORT_FOR_TEST) {
    console.error(`\n[TEST GUARD ABORT] Test HTTP target "${targetUrl}" uses dev port 3000! Start the test server on port ${TEST_PORT} (${TEST_BASE_URL}).`);
    await mongoose.disconnect().catch(() => { });
    process.exit(1);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${targetUrl}/api/health`, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      if (requireHttpServer) {
        console.error(`\n[TEST GUARD ABORT] HTTP server at ${targetUrl} returned ${res.status} on /api/health. Rebuild and start test server with CRM_TEST_MODE=1 on port ${TEST_PORT}.`);
        await mongoose.disconnect().catch(() => { });
        process.exit(1);
      }
    } else {
      const health = await res.json();
      if (
        health.database === 'crm_database' ||
        !health.database?.endsWith('_test') ||
        health.testMode !== true ||
        /:3000(\/|$)/.test(health.baseUrl || '')
      ) {
        console.error(`\n[TEST GUARD ABORT] HTTP server at ${targetUrl} is connected to "${health.database}" (testMode=${health.testMode}, baseUrl=${health.baseUrl}) instead of "${dbName}" on test port ${TEST_PORT}!`);
        console.error(`Start the test server on port ${TEST_PORT} with CRM_TEST_MODE=1 before running tests.`);
        await mongoose.disconnect().catch(() => { });
        process.exit(1);
      }
    }
  } catch (err) {
    if (requireHttpServer) {
      console.error(`\n[TEST GUARD ABORT] Expected test HTTP server at ${targetUrl} is unreachable (${err.message}).`);
      await mongoose.disconnect().catch(() => { });
      process.exit(1);
    }
  }

  return dbName;
}

/**
 * Seeds baseline roles, default pipeline, and default test admin ONLY on a verified *_test database.
 */
export async function ensureTestBaselineSeed() {
  const dbName = await assertTestDatabase();
  if (!dbName.endsWith('_test') || dbName === 'crm_database') {
    throw new Error(`Refusing baseline seed on non-test database: ${dbName}`);
  }
  const { seedRolesAndPermissions, seedDefaultPipeline, seedInitialAdmin } = await import('../../src/lib/seed.js');
  const User = (await import('../../src/models/User.js')).default;
  const bcrypt = (await import('bcryptjs')).default;

  const { adminRole } = await seedRolesAndPermissions();
  await seedDefaultPipeline();
  await seedInitialAdmin('admin@crm.com', 'Admin@123456', 'System Admin');

  // Ensure admin@crm.com exists even if another user already existed in crm_database_test
  const existingAdmin = await User.findOne({ email: 'admin@crm.com' });
  if (!existingAdmin) {
    const hashedPassword = await bcrypt.hash('Admin@123456', 10);
    await User.create({
      name: 'System Admin',
      email: 'admin@crm.com',
      password: hashedPassword,
      roles: [adminRole._id],
      status: 'active',
    });
  }
}

/**
 * Returns a sorted map of { collectionName: count } across all collections in the active DB.
 */
export async function snapshotCollectionCounts() {
  await assertTestDatabase();
  const db = mongoose.connection.db;
  const collections = await db.listCollections().toArray();
  const names = collections.map((c) => c.name).sort();
  const counts = {};
  for (const name of names) {
    counts[name] = await db.collection(name).countDocuments({});
  }
  return counts;
}
