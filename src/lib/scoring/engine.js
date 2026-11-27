import crypto from 'crypto';
import { connectDB } from '../../app/lib/config.js';
import Lead from '../../models/Lead.js';
import ScoringRule from '../../models/ScoringRule.js';
import LeadScoreEvent from '../../models/LeadScoreEvent.js';
import LeadRuleCounter from '../../models/LeadRuleCounter.js';
import ScoringWatermark, { ensureScoringWatermark } from '../../models/ScoringWatermark.js';
import WebsiteVisitor from '../../models/WebsiteVisitor.js';
import WebsiteSession from '../../models/WebsiteSession.js';
import WebsiteEvent from '../../models/WebsiteEvent.js';

/**
 * Literal starts-with path matching (no regex, immune to ReDoS).
 * Reuses the Phase 13d funnel prefix matching standard:
 * - '/' matches '/' and '/?query' but not '/about'
 * - '/pricing' matches '/pricing', '/pricing/enterprise', and '/pricing?plan=pro', but NOT '/price-tag'
 */
export function matchPathPrefix(path = '', matcher = '/') {
  const p = String(path || '').trim();
  const m = String(matcher || '/').trim();

  if (!m || m === '/') {
    return p === '/' || p.startsWith('/?');
  }

  if (p === m) return true;
  if (p.startsWith(m + '/') || p.startsWith(m + '?')) return true;
  return false;
}

/**
 * Idempotently awards score points to a Lead based on a scoring rule.
 *
 * Guarantees:
 * 1. Checks rule.isActive before awarding.
 * 2. Atomic cap reservation via LeadRuleCounter under concurrency when rule.maxOccurrences is set.
 * 3. Idempotent insertion into append-only LeadScoreEvent ledger via compound unique index.
 * 4. Automatic rollback of counter reservation if duplicate sourceId was already inserted.
 * 5. Atomic $inc on Lead.score ONLY when ledger insertion actually succeeds.
 *
 * @param {object} params
 * @param {string|ObjectId} params.leadId
 * @param {object} params.rule - ScoringRule document or lean object
 * @param {number} [params.points] - Optional override, defaults to rule.points
 * @param {string} params.reason - Human-readable reason
 * @param {'website_event'|'activity'|'quote'|'lead'} params.sourceType
 * @param {string} params.sourceId - Explicit deterministic source identifier
 * @param {Date} [params.occurredAt]
 * @returns {Promise<{ awarded: boolean, points?: number, reason?: string, event?: object }>}
 */
export async function awardScore({
  leadId,
  rule,
  points,
  reason,
  sourceType,
  sourceId,
  occurredAt,
}) {
  if (!leadId || !rule || !rule._id) {
    return { awarded: false, reason: 'invalid_parameters' };
  }

  if (!rule.isActive) {
    return { awarded: false, reason: 'rule_inactive' };
  }

  const pts = points !== undefined && points !== null ? points : rule.points;
  if (typeof pts !== 'number' || isNaN(pts) || !Number.isInteger(pts)) {
    return { awarded: false, reason: 'invalid_points_value' };
  }

  await connectDB();

  let hasReservedCounter = false;

  // 1. Atomic Occurrence Cap Reservation (when rule.maxOccurrences is set)
  if (rule.maxOccurrences && rule.maxOccurrences > 0) {
    await LeadRuleCounter.updateOne(
      { leadId, ruleId: rule._id },
      { $setOnInsert: { count: 0 } },
      { upsert: true }
    );

    const counter = await LeadRuleCounter.findOneAndUpdate(
      { leadId, ruleId: rule._id, count: { $lt: rule.maxOccurrences } },
      { $inc: { count: 1 } },
      { returnDocument: 'after' }
    );

    if (!counter) {
      return { awarded: false, reason: 'max_occurrences_reached' };
    }
    hasReservedCounter = true;
  }

  // 2. Append-Only Ledger Insertion
  try {
    const event = await LeadScoreEvent.create({
      leadId,
      ruleId: rule._id,
      points: pts,
      reason: String(reason || '').trim() || `Awarded ${pts} points`,
      sourceType,
      sourceId: String(sourceId),
      occurredAt: occurredAt || new Date(),
    });

    // 3. Atomically update denormalized Lead.score cache ONLY on successful insert
    await Lead.findByIdAndUpdate(
      leadId,
      { $inc: { score: pts } },
      { returnDocument: 'after' }
    );

    return { awarded: true, points: pts, event };
  } catch (err) {
    // Graceful handling of MongoDB duplicate key error code 11000
    if (err.code === 11000 || (err.message && err.message.includes('E11000'))) {
      // Rollback occurrence counter reservation on duplicate sourceId
      if (hasReservedCounter) {
        await LeadRuleCounter.updateOne(
          { leadId, ruleId: rule._id },
          { $inc: { count: -1 } }
        );
      }
      return { awarded: false, reason: 'duplicate_skipped' };
    }

    // Rollback reservation on unexpected error as well
    if (hasReservedCounter) {
      await LeadRuleCounter.updateOne(
        { leadId, ruleId: rule._id },
        { $inc: { count: -1 } }
      );
    }
    throw err;
  }
}

/**
 * Recomputes all Lead scores and LeadRuleCounters from the immutable LeadScoreEvent ledger.
 * Fixes any drift between stored totals and ledger sums.
 *
 * @returns {Promise<object>} Audit report containing drift metrics
 */
export async function recomputeAllScores() {
  await connectDB();

  // 1. Audit and reconcile Lead scores from ledger sum(points)
  const scoreSums = await LeadScoreEvent.aggregate([
    {
      $group: {
        _id: '$leadId',
        totalScore: { $sum: '$points' },
        eventCount: { $sum: 1 },
      },
    },
  ]);

  const scoreMap = new Map();
  for (const s of scoreSums) {
    scoreMap.set(String(s._id), s.totalScore);
  }

  const allLeads = await Lead.find({}, '_id score').lean();
  let driftedLeads = 0;
  let fixedLeads = 0;

  for (const lead of allLeads) {
    const leadIdStr = String(lead._id);
    const expectedScore = scoreMap.get(leadIdStr) ?? 0;
    const currentScore = lead.score ?? 0;

    if (currentScore !== expectedScore) {
      driftedLeads++;
      await Lead.findByIdAndUpdate(
        lead._id,
        { $set: { score: expectedScore } },
        { returnDocument: 'after' }
      );
      fixedLeads++;
    }
  }

  // 2. Audit and reconcile LeadRuleCounters from ledger count(events)
  const counterCounts = await LeadScoreEvent.aggregate([
    {
      $group: {
        _id: { leadId: '$leadId', ruleId: '$ruleId' },
        count: { $sum: 1 },
      },
    },
  ]);

  const counterMap = new Map();
  for (const c of counterCounts) {
    const key = `${c._id.leadId}_${c._id.ruleId}`;
    counterMap.set(key, c.count);
  }

  const existingCounters = await LeadRuleCounter.find().lean();
  let driftedCounters = 0;
  let fixedCounters = 0;

  for (const ctr of existingCounters) {
    const key = `${ctr.leadId}_${ctr.ruleId}`;
    const expectedCount = counterMap.get(key) ?? 0;

    if (ctr.count !== expectedCount) {
      driftedCounters++;
      await LeadRuleCounter.findByIdAndUpdate(
        ctr._id,
        { $set: { count: expectedCount } },
        { returnDocument: 'after' }
      );
      fixedCounters++;
    }
  }

  // Upsert any missing counters that exist in ledger but not in LeadRuleCounter
  for (const c of counterCounts) {
    const exists = existingCounters.some(
      (ec) => String(ec.leadId) === String(c._id.leadId) && String(ec.ruleId) === String(c._id.ruleId)
    );
    if (!exists) {
      driftedCounters++;
      await LeadRuleCounter.create({
        leadId: c._id.leadId,
        ruleId: c._id.ruleId,
        count: c.count,
      });
      fixedCounters++;
    }
  }

  return {
    auditedLeads: allLeads.length,
    driftedLeads,
    fixedLeads,
    auditedCounters: existingCounters.length,
    driftedCounters,
    fixedCounters,
  };
}

/**
 * Core Lead Scoring Background Processor.
 *
 * Evaluates website events, return visits, session duration, and identification
 * retroactive scoring for identified Leads.
 *
 * @param {object} [options]
 * @param {number} [options.lagMs=60000] - Safety lag window in milliseconds (default: 60s)
 * @returns {Promise<object>} Processing report
 */
export async function runLeadScoring({ lagMs = 60000 } = {}) {
  await connectDB();

  // 1. Ensure singleton watermark document exists before acquire (idempotent upsert with $setOnInsert)
  await ensureScoringWatermark();

  // 2. Single-flight lock acquisition without upsert
  const lockToken = crypto.randomUUID();
  const lockTimeout = new Date(Date.now() - 5 * 60 * 1000); // 5 min stale threshold

  const acquiredDoc = await ScoringWatermark.findOneAndUpdate(
    {
      key: 'cron_scoring',
      $or: [
        { isLocked: false },
        { isLocked: null },
        { lockedAt: { $lt: lockTimeout } },
      ],
    },
    {
      $set: {
        isLocked: true,
        lockedAt: new Date(),
        lockToken,
      },
    },
    { returnDocument: 'after' }
  );

  if (!acquiredDoc) {
    return {
      success: false,
      status: 409,
      message: 'Scoring job is already running',
    };
  }

  try {
    const runStartTime = new Date();
    const upperBound = new Date(runStartTime.getTime() - Math.max(0, lagMs));

    const eventsWatermark = acquiredDoc.eventsWatermark || new Date(0);
    const visitorsIdentifiedWatermark = acquiredDoc.visitorsIdentifiedWatermark || new Date(0);

    const activeRules = await ScoringRule.find({
      isActive: true,
      eventType: { $in: ['page_view', 'return_visit', 'time_on_page', 'identify'] },
    }).lean();

    const identifyRules = activeRules.filter((r) => r.eventType === 'identify');
    const returnVisitRules = activeRules.filter((r) => r.eventType === 'return_visit');
    const pageViewRules = activeRules.filter((r) => r.eventType === 'page_view');
    const timeOnPageRules = activeRules.filter((r) => r.eventType === 'time_on_page');

    let processedVisitorsCount = 0;
    let processedSessionsCount = 0;
    let processedEventsCount = 0;
    let totalAwardsCount = 0;

    // STEP A: Retroactive scoring for newly identified visitors
    const newlyIdentifiedVisitors = await WebsiteVisitor.find({
      identifiedAt: { $gt: visitorsIdentifiedWatermark, $lte: upperBound },
      knownLeadId: { $ne: null },
    }).lean();

    processedVisitorsCount += newlyIdentifiedVisitors.length;

    for (const visitor of newlyIdentifiedVisitors) {
      const leadId = visitor.knownLeadId;

      for (const rule of identifyRules) {
        const res = await awardScore({
          leadId,
          rule,
          reason: 'Identified website visitor',
          sourceType: 'website_event',
          sourceId: visitor._id.toString(),
          occurredAt: visitor.identifiedAt || visitor.firstSeenAt,
        });
        if (res.awarded) totalAwardsCount++;
      }

      const sessions = await WebsiteSession.find({
        visitorId: visitor._id,
        startedAt: { $lte: upperBound },
      })
        .sort({ startedAt: 1, _id: 1 })
        .lean();

      processedSessionsCount += sessions.length;

      for (let i = 0; i < sessions.length; i++) {
        if (i > 0) {
          for (const rule of returnVisitRules) {
            const res = await awardScore({
              leadId,
              rule,
              reason: 'Return visit',
              sourceType: 'website_event',
              sourceId: sessions[i]._id.toString(),
              occurredAt: sessions[i].startedAt,
            });
            if (res.awarded) totalAwardsCount++;
          }
        }
      }

      const events = await WebsiteEvent.find({
        visitorId: visitor._id,
        receivedAt: { $lte: upperBound },
      })
        .sort({ receivedAt: 1, _id: 1 })
        .lean();

      processedEventsCount += events.length;

      for (const evt of events) {
        if (evt.type === 'page_view') {
          for (const rule of pageViewRules) {
            if (matchPathPrefix(evt.path, rule.matcher)) {
              const res = await awardScore({
                leadId,
                rule,
                reason: `Visited ${evt.path}`,
                sourceType: 'website_event',
                sourceId: evt._id.toString(),
                occurredAt: evt.receivedAt || evt.occurredAt,
              });
              if (res.awarded) totalAwardsCount++;
            }
          }
        }

        if (timeOnPageRules.length > 0) {
          const durationSec = Math.round((evt.durationMs || 0) / 1000);
          for (const rule of timeOnPageRules) {
            const threshold = parseInt(rule.matcher, 10);
            if (threshold > 0 && durationSec >= threshold) {
              const res = await awardScore({
                leadId,
                rule,
                reason: `Spent ${durationSec}s on ${evt.path} (threshold ${threshold}s)`,
                sourceType: 'website_event',
                sourceId: evt._id.toString(),
                occurredAt: evt.receivedAt || evt.occurredAt,
              });
              if (res.awarded) totalAwardsCount++;
            }
          }
        }
      }
    }

    // STEP B: Incremental events for previously identified visitors
    const previouslyIdentifiedVisitors = await WebsiteVisitor.find({
      identifiedAt: { $lte: visitorsIdentifiedWatermark },
      knownLeadId: { $ne: null },
    })
      .select('_id knownLeadId')
      .lean();

    if (previouslyIdentifiedVisitors.length > 0) {
      const visitorLeadMap = new Map(
        previouslyIdentifiedVisitors.map((v) => [v._id.toString(), v.knownLeadId])
      );
      const prevVisitorIds = previouslyIdentifiedVisitors.map((v) => v._id);

      const incSessions = await WebsiteSession.find({
        visitorId: { $in: prevVisitorIds },
        startedAt: { $gt: eventsWatermark, $lte: upperBound },
      })
        .sort({ startedAt: 1, _id: 1 })
        .lean();

      processedSessionsCount += incSessions.length;

      for (const sess of incSessions) {
        const earlierSessionExists = await WebsiteSession.exists({
          visitorId: sess.visitorId,
          startedAt: { $lt: sess.startedAt },
        });

        if (earlierSessionExists) {
          const leadId = visitorLeadMap.get(sess.visitorId.toString());
          if (leadId) {
            for (const rule of returnVisitRules) {
              const res = await awardScore({
                leadId,
                rule,
                reason: 'Return visit',
                sourceType: 'website_event',
                sourceId: sess._id.toString(),
                occurredAt: sess.startedAt,
              });
              if (res.awarded) totalAwardsCount++;
            }
          }
        }
      }

      const incEvents = await WebsiteEvent.find({
        visitorId: { $in: prevVisitorIds },
        receivedAt: { $gt: eventsWatermark, $lte: upperBound },
      })
        .sort({ receivedAt: 1, _id: 1 })
        .lean();

      processedEventsCount += incEvents.length;

      for (const evt of incEvents) {
        const leadId = visitorLeadMap.get(evt.visitorId.toString());
        if (!leadId) continue;

        if (evt.type === 'page_view') {
          for (const rule of pageViewRules) {
            if (matchPathPrefix(evt.path, rule.matcher)) {
              const res = await awardScore({
                leadId,
                rule,
                reason: `Visited ${evt.path}`,
                sourceType: 'website_event',
                sourceId: evt._id.toString(),
                occurredAt: evt.receivedAt || evt.occurredAt,
              });
              if (res.awarded) totalAwardsCount++;
            }
          }
        }

        if (timeOnPageRules.length > 0) {
          const durationSec = Math.round((evt.durationMs || 0) / 1000);
          for (const rule of timeOnPageRules) {
            const threshold = parseInt(rule.matcher, 10);
            if (threshold > 0 && durationSec >= threshold) {
              const res = await awardScore({
                leadId,
                rule,
                reason: `Spent ${durationSec}s on ${evt.path} (threshold ${threshold}s)`,
                sourceType: 'website_event',
                sourceId: evt._id.toString(),
                occurredAt: evt.receivedAt || evt.occurredAt,
              });
              if (res.awarded) totalAwardsCount++;
            }
          }
        }
      }
    }

    // STEP C: Advance Watermarks (monotonically non-decreasing)
    const newEventsWatermark =
      upperBound > eventsWatermark ? upperBound : eventsWatermark;
    const newVisitorsWatermark =
      upperBound > visitorsIdentifiedWatermark
        ? upperBound
        : visitorsIdentifiedWatermark;

    await ScoringWatermark.updateOne(
      { key: 'cron_scoring' },
      {
        $set: {
          eventsWatermark: newEventsWatermark,
          visitorsIdentifiedWatermark: newVisitorsWatermark,
        },
      }
    );

    return {
      success: true,
      status: 200,
      processedVisitorsCount,
      processedSessionsCount,
      processedEventsCount,
      totalAwardsCount,
      eventsWatermark: newEventsWatermark,
      visitorsIdentifiedWatermark: newVisitorsWatermark,
      upperBound,
    };
  } finally {
    await ScoringWatermark.updateOne(
      { key: 'cron_scoring', lockToken },
      { $set: { isLocked: false, lockToken: null } }
    );
  }
}

