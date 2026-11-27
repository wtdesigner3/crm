/**
 * Phase 16: In-Memory Rate Limiter for Report Executions
 *
 * Limit: 30 runs per minute per user.
 */

const userBuckets = new Map();

/**
 * Checks whether the user is within their rate limit.
 *
 * @param {string} userId
 * @param {number} maxPerMinute
 * @returns {{ allowed: boolean, remaining: number, resetInSeconds: number }}
 */
export function checkReportRateLimit(userId, maxPerMinute = 30) {
  const now = Date.now();
  const windowMs = 60 * 1000;

  let bucket = userBuckets.get(userId);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 1, resetAt: now + windowMs };
    userBuckets.set(userId, bucket);
    return {
      allowed: true,
      remaining: maxPerMinute - 1,
      resetInSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (bucket.count >= maxPerMinute) {
    return {
      allowed: false,
      remaining: 0,
      resetInSeconds: Math.ceil((bucket.resetAt - now) / 1000),
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: maxPerMinute - bucket.count,
    resetInSeconds: Math.ceil((bucket.resetAt - now) / 1000),
  };
}
