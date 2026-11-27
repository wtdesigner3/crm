/**
 * Phase 16: Pure UTC Date Range Resolver
 *
 * Shared by both validator.js and compiler.js so the activities 365-day cap
 * measures the exact resolved time span in days (not just preset names).
 */

/**
 * Resolves a date preset or custom date range into UTC start and end Date objects.
 * Returns null for unbounded ranges (such as 'all_time' or missing dateRange).
 *
 * @param {object|null} dateRange
 * @param {Date} [referenceNow]
 * @returns {{ start: Date, end: Date } | null}
 */
export function resolveDateRange(dateRange, referenceNow = new Date()) {
  if (!dateRange) return null;

  if (dateRange.startDate && dateRange.endDate) {
    return {
      start: new Date(dateRange.startDate),
      end: new Date(dateRange.endDate),
    };
  }

  const preset = dateRange.preset;
  if (!preset || preset === 'all_time') return null;

  const now = referenceNow instanceof Date ? referenceNow : new Date(referenceNow);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const date = now.getUTCDate();
  const day = now.getUTCDay(); // 0 is Sunday, 1 is Monday

  let start;
  let end = new Date(Date.UTC(year, month, date, 23, 59, 59, 999));

  switch (preset) {
    case 'today':
      start = new Date(Date.UTC(year, month, date, 0, 0, 0, 0));
      break;

    case 'yesterday':
      start = new Date(Date.UTC(year, month, date - 1, 0, 0, 0, 0));
      end = new Date(Date.UTC(year, month, date - 1, 23, 59, 59, 999));
      break;

    case 'this_week': {
      // Monday is start of week
      const diffToMonday = (day + 6) % 7;
      start = new Date(Date.UTC(year, month, date - diffToMonday, 0, 0, 0, 0));
      break;
    }

    case 'last_week': {
      const diffToMonday = (day + 6) % 7;
      const lastMonday = date - diffToMonday - 7;
      start = new Date(Date.UTC(year, month, lastMonday, 0, 0, 0, 0));
      end = new Date(Date.UTC(year, month, lastMonday + 6, 23, 59, 59, 999));
      break;
    }

    case 'this_month':
      start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
      break;

    case 'last_month':
      start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
      break;

    case 'this_quarter': {
      const qMonth = Math.floor(month / 3) * 3;
      start = new Date(Date.UTC(year, qMonth, 1, 0, 0, 0, 0));
      break;
    }

    case 'last_quarter': {
      const prevQMonth = (Math.floor(month / 3) - 1) * 3;
      start = new Date(Date.UTC(year, prevQMonth, 1, 0, 0, 0, 0));
      end = new Date(Date.UTC(year, prevQMonth + 3, 0, 23, 59, 59, 999));
      break;
    }

    case 'this_year':
      start = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
      break;

    case 'last_year':
      start = new Date(Date.UTC(year - 1, 0, 1, 0, 0, 0, 0));
      end = new Date(Date.UTC(year - 1, 11, 31, 23, 59, 59, 999));
      break;

    case 'last_7_days':
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      end = now;
      break;

    case 'last_30_days':
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      end = now;
      break;

    case 'last_90_days':
      start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      end = now;
      break;

    case 'last_365_days':
      start = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
      end = now;
      break;

    default:
      return null;
  }

  return { start, end };
}
