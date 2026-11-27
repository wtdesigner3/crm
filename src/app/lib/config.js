import mongoose from 'mongoose';
import dns from 'dns';
import dotenv from 'dotenv';

// Force public DNS resolvers to handle SRV records
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch {
  // Ignore in restricted environments
}

// Ensure .env.local and .env are loaded in standalone scripts (Next.js loads them automatically)
if (!process.env.MONGODB_URI_TEST || (!process.env.MONGODB_URI && !process.env.MONGO_URI)) {
  try {
    dotenv.config({ path: '.env.local' });
    dotenv.config({ path: '.env' });
  } catch {
    // Ignore dotenv errors
  }
}

export function getDatabaseNameFromUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//i, '');
  const slashIdx = withoutScheme.indexOf('/');
  if (slashIdx === -1) return '';
  return withoutScheme.substring(slashIdx + 1).split('?')[0].trim();
}

export const isTestMode =
  process.env.CRM_TEST_MODE === '1' ||
  process.env.NODE_ENV === 'test' ||
  process.argv.some((arg) => /(?:^|[/\\])(?:run_all_tests\.mjs|[^/\\]+_test\.mjs)$/i.test(arg));

/**
 * Converts mongodb+srv:// to direct replica set URI to prevent
 * Windows router DNS 'querySrv ECONNREFUSED' issues.
 */
function resolveMongoURI(uri) {
  if (!uri) return uri;
  if (!uri.startsWith('mongodb+srv://')) return uri;

  try {
    const withoutScheme = uri.replace('mongodb+srv://', '');
    const atIdx = withoutScheme.lastIndexOf('@');
    if (atIdx === -1) return uri;

    const credentials = withoutScheme.substring(0, atIdx);
    const rest = withoutScheme.substring(atIdx + 1);
    const slashIdx = rest.indexOf('/');
    const host = slashIdx >= 0 ? rest.substring(0, slashIdx) : rest;
    const dbAndParams = slashIdx >= 0 ? rest.substring(slashIdx) : '/crm_database';

    // Pre-resolved shard hosts for this cluster to bypass router SRV block
    if (host.includes('stv0uym.mongodb.net')) {
      const shards = [
        'ac-vyrgzv6-shard-00-00.stv0uym.mongodb.net:27017',
        'ac-vyrgzv6-shard-00-01.stv0uym.mongodb.net:27017',
        'ac-vyrgzv6-shard-00-02.stv0uym.mongodb.net:27017',
      ].join(',');

      const sep = dbAndParams.includes('?') ? '&' : '?';
      return `mongodb://${credentials}@${shards}${dbAndParams}${sep}ssl=true&replicaSet=atlas-mkf0vf-shard-0&authSource=admin`;
    }
  } catch (err) {
    console.warn('[config.js] Fallback to original URI:', err.message);
  }

  return uri;
}

const RAW_URI = isTestMode
  ? process.env.MONGODB_URI_TEST
  : (process.env.MONGODB_URI || process.env.MONGO_URI);

if (!RAW_URI) {
  throw new Error(
    isTestMode
      ? '[config.js] ABORT: Test mode requires MONGODB_URI_TEST to be defined in .env.local or environment. Refusing to fall back to dev MONGODB_URI.'
      : 'Please define the MONGODB_URI (or MONGO_URI) environment variable in .env.local'
  );
}

const TARGET_DB_NAME = getDatabaseNameFromUri(RAW_URI);
if (isTestMode && (!TARGET_DB_NAME || TARGET_DB_NAME === 'crm_database' || !TARGET_DB_NAME.endsWith('_test'))) {
  throw new Error(
    `[config.js] ABORT: Test mode requires MONGODB_URI_TEST to target a dedicated *_test database (got "${TARGET_DB_NAME || 'unknown'}"). Refusing to touch non-test database.`
  );
}

const PUBLIC_BASE_URL_ENV_KEY = 'NEXT_PUBLIC_' + 'BASE_URL';

/**
 * Resolves the active runtime base URL without triggering Next.js/Turbopack build-time
 * NEXT_PUBLIC_* static inlining. In test mode, defaults to http://127.0.0.1:3100 unless a
 * non-dev explicit base URL is supplied.
 */
export function getAppBaseUrl() {
  const runtimeVal = process.env[PUBLIC_BASE_URL_ENV_KEY];
  if (isTestMode) {
    const testPort = process.env.TEST_PORT || process.env.PORT || '3100';
    const testBaseUrl = (process.env.TEST_BASE_URL || `http://127.0.0.1:${testPort}`).replace(/\/$/, '');
    if (runtimeVal && !/:3000(\/|$)/.test(runtimeVal)) {
      return runtimeVal.replace(/\/$/, '');
    }
    return testBaseUrl;
  }
  return (runtimeVal || 'http://localhost:3000').replace(/\/$/, '');
}

const MONGODB_URI = resolveMongoURI(RAW_URI);

if (isTestMode) {
  const testPort = process.env.TEST_PORT || process.env.PORT || '3100';
  const testBaseUrl = (process.env.TEST_BASE_URL || `http://127.0.0.1:${testPort}`).replace(/\/$/, '');
  process.env.CRM_TEST_MODE = '1';
  process.env.MONGODB_URI = MONGODB_URI;
  process.env.MONGO_URI = MONGODB_URI;
  if (!process.env[PUBLIC_BASE_URL_ENV_KEY] || /:3000(\/|$)/.test(process.env[PUBLIC_BASE_URL_ENV_KEY])) {
    process.env[PUBLIC_BASE_URL_ENV_KEY] = testBaseUrl;
  }
}

/**
 * Global cache across Next.js hot-reloads in development
 * and serverless function invocations in production.
 */
let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

export async function connectDB() {
  if (cached.conn) {
    const activeDb = cached.conn.connection?.db?.databaseName || '';
    if (isTestMode && (!activeDb || activeDb === 'crm_database' || !activeDb.endsWith('_test'))) {
      await cached.conn.disconnect();
      cached.conn = null;
      cached.promise = null;
      throw new Error(`[config.js] ABORT: Test connection cannot point to "${activeDb}".`);
    }
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      maxPoolSize: 10,
    };

    cached.promise = mongoose.connect(MONGODB_URI, opts).then(async (mongooseInstance) => {
      const activeDb = mongooseInstance.connection?.db?.databaseName || '';
      if (isTestMode && (!activeDb || activeDb === 'crm_database' || !activeDb.endsWith('_test'))) {
        await mongooseInstance.disconnect();
        throw new Error(
          `[config.js] ABORT: Test connection resolved to "${activeDb}" instead of a *_test database.`
        );
      }
      return mongooseInstance;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  return cached.conn;
}
