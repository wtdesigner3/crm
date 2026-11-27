/**
 * CRM Support Ticket SLA Configuration & Helpers
 * 
 * Defines SLA resolution windows per priority level and live derivation helpers.
 */

export const SLA_HOURS_BY_PRIORITY = {
  urgent: 4,     // 4 hours
  high: 24,      // 24 hours (1 day)
  medium: 48,    // 48 hours (2 days)
  low: 96,       // 96 hours (4 days)
};

/**
 * Calculates the SLA deadline Date from a given starting Date.
 * 
 * @param {string} priority 'urgent' | 'high' | 'medium' | 'low'
 * @param {Date|string|number} fromDate Starting timestamp (defaults to now)
 * @returns {Date}
 */
export function computeSlaDueAt(priority = 'medium', fromDate = new Date()) {
  const normalizedPriority = (priority || 'medium').toLowerCase();
  const hours = SLA_HOURS_BY_PRIORITY[normalizedPriority] ?? SLA_HOURS_BY_PRIORITY.medium;
  const startMs = new Date(fromDate).getTime();
  return new Date(startMs + hours * 60 * 60 * 1000);
}

/**
 * Derives whether a ticket has breached its SLA live.
 * 
 * A ticket is considered breached if and only if:
 *   1. slaDueAt is in the past (slaDueAt < now)
 *   2. The ticket is NOT in a resolved or closed status
 * 
 * @param {Object} ticket Ticket document or object
 * @param {Date|number} now Optional reference timestamp for testing
 * @returns {boolean}
 */
export function isSlaBreached(ticket, now = Date.now()) {
  if (!ticket || !ticket.slaDueAt) return false;
  if (['resolved', 'closed'].includes(ticket.status)) return false;
  const currentMs = typeof now === 'number' ? now : new Date(now).getTime();
  return new Date(ticket.slaDueAt).getTime() < currentMs;
}

/**
 * Returns human-readable SLA timing status for UI display.
 * 
 * @param {Object} ticket Ticket document
 * @returns {{ text: string, isBreached: boolean, isComplete?: boolean, hours: number, minutes: number }}
 */
export function getSlaRemainingInfo(ticket) {
  if (!ticket || !ticket.slaDueAt) {
    return { text: 'No SLA', isBreached: false, hours: 0, minutes: 0 };
  }

  if (['resolved', 'closed'].includes(ticket.status)) {
    return {
      text: ticket.status === 'resolved' ? 'Resolved' : 'Closed',
      isBreached: false,
      isComplete: true,
      hours: 0,
      minutes: 0,
    };
  }

  const diffMs = new Date(ticket.slaDueAt).getTime() - Date.now();
  const isBreached = diffMs < 0;
  const absMs = Math.abs(diffMs);
  const hours = Math.floor(absMs / (1000 * 60 * 60));
  const minutes = Math.floor((absMs % (1000 * 60 * 60)) / (1000 * 60));

  if (isBreached) {
    return {
      text: hours >= 24 ? `Breached by ${Math.floor(hours / 24)}d` : `Breached by ${hours}h ${minutes}m`,
      isBreached: true,
      hours,
      minutes,
    };
  }

  return {
    text: hours >= 24 ? `${Math.floor(hours / 24)}d left` : `${hours}h ${minutes}m left`,
    isBreached: false,
    hours,
    minutes,
  };
}
