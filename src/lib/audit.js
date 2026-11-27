import { connectDB } from '../app/lib/config.js';
import AuditLog from '../models/AuditLog.js';

/**
 * Sensitive and internal fields excluded from automatic diff calculation
 */
const IGNORED_FIELDS = new Set([
  '__v',
  'password',
  'passwordHash',
  'token',
  'crm_token',
  'admin_token',
  'resetPasswordToken',
  'resetPasswordExpires',
  'updatedAt',
  'createdAt',
  '_id',
]);

function isIgnoredField(field) {
  if (IGNORED_FIELDS.has(field)) return true;
  const lower = String(field).toLowerCase();
  if (lower.includes('password') || lower.includes('token') || lower.includes('secret')) {
    return true;
  }
  return false;
}

/**
 * Normalizes values for equality comparison in diff calculation
 */
function normalizeValue(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if (val._id) return val._id.toString();
    if (Array.isArray(val)) {
      return val.map((item) => (item && item._id ? item._id.toString() : item));
    }
    // Handle Mongoose Maps or plain objects
    if (val instanceof Map) {
      const obj = {};
      for (const [k, v] of val.entries()) {
        obj[k] = normalizeValue(v);
      }
      return obj;
    }
  }
  return val;
}

/**
 * Checks whether two normalized values are deeply or loosely equal
 */
function areValuesEqual(a, b) {
  const normA = normalizeValue(a);
  const normB = normalizeValue(b);

  if (normA === normB) return true;
  if (normA === null || normB === null) return normA === normB;

  if (typeof normA === 'object' && typeof normB === 'object') {
    return JSON.stringify(normA) === JSON.stringify(normB);
  }

  return String(normA) === String(normB);
}

/**
 * Automatically computes field-level differences between before and after records
 */
export function computeFieldChanges(previousRecord = {}, newRecord = {}) {
  const prevObj = previousRecord && typeof previousRecord.toObject === 'function'
    ? previousRecord.toObject()
    : { ...previousRecord };

  const newObj = newRecord && typeof newRecord.toObject === 'function'
    ? newRecord.toObject()
    : { ...newRecord };

  const changes = [];
  const allKeys = new Set([...Object.keys(prevObj), ...Object.keys(newObj)]);

  for (const key of allKeys) {
    if (isIgnoredField(key)) continue;

    const prevVal = prevObj[key];
    const newVal = newObj[key];

    if (!areValuesEqual(prevVal, newVal)) {
      changes.push({
        field: key,
        previousValue: normalizeValue(prevVal),
        newValue: normalizeValue(newVal),
      });
    }
  }

  return changes;
}

/**
 * Extracts client IP address from Next.js request headers
 */
export function extractIpAddress(request) {
  if (!request || !request.headers) return null;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || null;
}

/**
 * Extracts User-Agent string from Next.js request headers
 */
export function extractUserAgent(request) {
  if (!request || !request.headers) return null;
  return request.headers.get('user-agent') || null;
}

/**
 * Core Audit Logging Helper.
 *
 * Persists an entry in the `auditLogs` collection with client metadata and field-level diffs.
 * Guaranteed to be non-blocking: internal errors are caught and logged, never bubbling up
 * to fail the primary mutation.
 *
 * @example
 * // 1. Using automatic diff calculation (for updates):
 * await logAudit({
 *   userId: user._id,
 *   action: 'update',
 *   entityType: 'deal',
 *   entityId: deal._id,
 *   previousRecord: existingDeal,
 *   newRecord: updatedDeal,
 *   request,
 * });
 *
 * // 2. Using explicit changes array (for creates/deletes/custom events):
 * await logAudit({
 *   userId: user._id,
 *   action: 'create',
 *   entityType: 'role',
 *   entityId: role._id,
 *   changes: [{ field: 'name', previousValue: null, newValue: role.name }],
 *   request,
 * });
 *
 * @param {object} params
 * @param {string|mongoose.Types.ObjectId} [params.userId] - ID of actor (nullable for system events)
 * @param {'create'|'update'|'delete'} params.action - Action performed
 * @param {string} params.entityType - Target entity type (e.g. 'user', 'role', 'deal', 'workflow')
 * @param {string|mongoose.Types.ObjectId} params.entityId - Primary key ID of target document
 * @param {Array<{field: string, previousValue: any, newValue: any}>} [params.changes] - Explicit changes array
 * @param {object} [params.previousRecord] - Snapshot of document before mutation
 * @param {object} [params.newRecord] - Snapshot of document after mutation
 * @param {Request} [params.request] - Next.js Request object to extract IP and User-Agent
 * @returns {Promise<{ success: boolean, logId?: string, error?: string }>}
 */
export async function logAudit({
  userId = null,
  action,
  entityType,
  entityId,
  changes = null,
  previousRecord = null,
  previousState = null,
  newRecord = null,
  nextState = null,
  request = null,
  req = null,
}) {
  try {
    const effectiveRequest = request || req;
    const effectivePrev = previousRecord || previousState;
    const effectiveNext = newRecord || nextState;
    const effectiveEntityId = entityId || effectiveNext?._id || effectivePrev?._id;

    if (!action || !entityType || !effectiveEntityId) {
      console.warn('[logAudit] Missing required parameters:', { action, entityType, entityId: effectiveEntityId });
      return { success: false, error: 'Missing required parameters' };
    }

    // 1. Determine changes array
    let finalChanges = [];
    if (Array.isArray(changes)) {
      finalChanges = changes;
    } else if (effectivePrev || effectiveNext) {
      finalChanges = computeFieldChanges(effectivePrev || {}, effectiveNext || {});
    }

    // 2. Extract client metadata
    const ipAddress = extractIpAddress(effectiveRequest);
    const userAgent = extractUserAgent(effectiveRequest);

    // 3. Connect DB and persist entry
    await connectDB();
    const log = await AuditLog.create({
      userId: userId || null,
      action,
      entityType,
      entityId: effectiveEntityId,
      changes: finalChanges,
      ipAddress,
      userAgent,
    });

    return { success: true, logId: log._id.toString(), log };
  } catch (err) {
    // Non-blocking guarantee: Log error internally without interrupting calling mutation
    console.error('[logAudit Error]:', err);
    return { success: false, error: err.message };
  }
}
