/**
 * Phase 16: Report Builder Query Compiler & Execution Engine
 *
 * Compiles validated report definitions into secure MongoDB aggregation pipelines.
 * Enforces literal regex escaping, UTC date boundaries, post-group reference lookups
 * on <= 50 rows, mixed currency detection, maxTimeMS (10s), and "Other" bucket calculation.
 */

import mongoose from 'mongoose';
import { connectDB } from '../../app/lib/config.js';
import { REPORT_ENTITIES } from './registry.js';
import { resolveDateRange } from './dateRange.js';

export { resolveDateRange };

// Ensure all models are registered
import '../../models/Contact.js';
import '../../models/Company.js';
import '../../models/Lead.js';
import '../../models/Deal.js';
import '../../models/Ticket.js';
import '../../models/Quote.js';
import '../../models/Invoice.js';
import '../../models/Activity.js';
import '../../models/User.js';
import '../../models/Pipeline.js';
import '../../models/PipelineStage.js';

/**
 * Escapes special regex characters for safe literal matching.
 * Capped at 100 characters.
 */
function escapeRegex(text) {
  const truncated = String(text || '').slice(0, 100);
  return truncated.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds the $match query criteria for a single filter.
 */
function buildFilterCriterion(filter, fieldDef) {
  const { operator, value, valueTo } = filter;

  if (operator === 'is_empty') {
    if (fieldDef.type === 'string' || fieldDef.type === 'enum') {
      return { $in: [null, ''] };
    }
    return { $in: [null] };
  }
  if (operator === 'is_not_empty') {
    if (fieldDef.type === 'string' || fieldDef.type === 'enum') {
      return { $nin: [null, ''], $exists: true };
    }
    return { $ne: null, $exists: true };
  }

  if (fieldDef.type === 'reference') {
    if (operator === 'equals') {
      return new mongoose.Types.ObjectId(value);
    }
    if (operator === 'not_equals') {
      return { $ne: new mongoose.Types.ObjectId(value) };
    }
    if (operator === 'in') {
      return { $in: value.map((id) => new mongoose.Types.ObjectId(id)) };
    }
    if (operator === 'not_in') {
      return { $nin: value.map((id) => new mongoose.Types.ObjectId(id)) };
    }
  }

  if (fieldDef.type === 'number') {
    if (operator === 'equals') return value;
    if (operator === 'not_equals') return { $ne: value };
    if (operator === 'gt') return { $gt: value };
    if (operator === 'gte') return { $gte: value };
    if (operator === 'lt') return { $lt: value };
    if (operator === 'lte') return { $lte: value };
    if (operator === 'in') return { $in: value };
    if (operator === 'not_in') return { $nin: value };
  }

  if (fieldDef.type === 'date') {
    const dVal = new Date(value);
    if (operator === 'equals') {
      // Full day match in UTC
      const y = dVal.getUTCFullYear();
      const m = dVal.getUTCMonth();
      const d = dVal.getUTCDate();
      return {
        $gte: new Date(Date.UTC(y, m, d, 0, 0, 0, 0)),
        $lte: new Date(Date.UTC(y, m, d, 23, 59, 59, 999)),
      };
    }
    if (operator === 'not_equals') {
      // Full day negative match in UTC
      const y = dVal.getUTCFullYear();
      const m = dVal.getUTCMonth();
      const d = dVal.getUTCDate();
      return {
        $not: {
          $gte: new Date(Date.UTC(y, m, d, 0, 0, 0, 0)),
          $lte: new Date(Date.UTC(y, m, d, 23, 59, 59, 999)),
        },
      };
    }
    if (operator === 'before') return { $lt: dVal };
    if (operator === 'after') return { $gt: dVal };
    if (operator === 'between') {
      return { $gte: new Date(value), $lte: new Date(valueTo) };
    }
  }

  if (fieldDef.type === 'boolean') {
    return value;
  }

  if (fieldDef.type === 'enum' || fieldDef.type === 'string') {
    if (operator === 'equals') return value;
    if (operator === 'not_equals') return { $ne: value };
    if (operator === 'in') return { $in: value };
    if (operator === 'not_in') return { $nin: value };
    if (operator === 'contains') {
      return { $regex: escapeRegex(value), $options: 'i' };
    }
    if (operator === 'starts_with') {
      return { $regex: '^' + escapeRegex(value), $options: 'i' };
    }
  }

  return value;
}

/**
 * Executes a sanitized report definition and returns data, chart configuration,
 * mixedCurrency information, and execution metadata.
 *
 * @param {object} definition - Sanitized report definition
 * @returns {Promise<object>} Execution result
 */
export async function executeReport(definition, options = {}) {
  await connectDB();

  const entityDef = REPORT_ENTITIES[definition.entity];
  const Model = mongoose.model(entityDef.modelName);

  // 1. Compile $match stage
  const matchCriteria = {};

  // Date Range filter
  if (definition.dateRange) {
    const resolved = resolveDateRange(definition.dateRange);
    if (resolved) {
      const field = definition.dateRange.field || entityDef.defaultDateField;
      matchCriteria[field] = { $gte: resolved.start, $lte: resolved.end };
    }
  }

  // User filters
  if (Array.isArray(definition.filters)) {
    for (const filter of definition.filters) {
      const fieldDef = entityDef.fields[filter.field];
      const criterion = buildFilterCriterion(filter, fieldDef);

      if (matchCriteria[filter.field] !== undefined) {
        matchCriteria.$and = matchCriteria.$and || [];
        matchCriteria.$and.push({ [filter.field]: criterion });
      } else {
        matchCriteria[filter.field] = criterion;
      }
    }
  }

  // 2. Mixed Currency Detection
  let mixedCurrency = false;
  let detectedCurrencies = [];
  const metricFieldDef = definition.metric.field ? entityDef.fields[definition.metric.field] : null;

  if (metricFieldDef && metricFieldDef.isMonetary) {
    try {
      const distinctCurrencies = await Model.distinct('currency', matchCriteria);
      detectedCurrencies = (distinctCurrencies || []).filter(Boolean);
      if (detectedCurrencies.length > 1) {
        mixedCurrency = true;
      }
    } catch {
      // Ignore currency lookup error if currency field does not exist on entity
    }
  }

  // 3. Metric accumulator
  const metricAgg = definition.metric.aggregation;
  let metricAccumulator;
  if (metricAgg === 'count') {
    metricAccumulator = { $sum: 1 };
  } else {
    metricAccumulator = { [`$${metricAgg}`]: `$${definition.metric.field}` };
  }

  // 4. GroupBy logic
  const groupBy = definition.groupBy;

  const maxTime = options.maxTimeMS || 10000;

  // Case A: Un-grouped (e.g. KPI or total summary)
  if (!groupBy) {
    const pipeline = [
      { $match: matchCriteria },
      ...(options.slowStage ? [options.slowStage] : []),
      {
        $group: {
          _id: null,
          value: metricAccumulator,
        },
      },
    ];

    let result;
    try {
      result = await Model.aggregate(pipeline).option({ maxTimeMS: maxTime });
    } catch (err) {
      if (err.code === 50 || /timeout|maxTimeMS|execution exceeded time limit/i.test(err.message)) {
        throw new Error(`Query timed out after ${maxTime === 10000 ? '10000ms' : maxTime + 'ms'}. Please refine your date range or filters.`);
      }
      throw err;
    }

    const value = result && result.length > 0 && result[0].value !== null ? result[0].value : 0;
    const roundedValue = typeof value === 'number' ? Math.round(value * 100) / 100 : value;

    return {
      entity: definition.entity,
      chartType: definition.chartType,
      metric: definition.metric,
      groupBy: null,
      mixedCurrency,
      currencies: detectedCurrencies,
      summary: {
        total: roundedValue,
        count: 1,
      },
      data: [
        {
          key: 'Total',
          label: 'Total',
          value: roundedValue,
        },
      ],
      totalBuckets: 1,
      truncated: false,
    };
  }

  // Case B: Grouped
  const groupFieldDef = entityDef.fields[groupBy.field];
  let groupIdExpr;

  if (groupFieldDef.type === 'date') {
    let fmt = '%Y-%m-%d';
    if (groupBy.interval === 'week') fmt = '%Y-W%V';
    if (groupBy.interval === 'month') fmt = '%Y-%m';

    groupIdExpr = {
      $dateToString: {
        format: fmt,
        date: `$${groupBy.field}`,
        timezone: 'UTC',
      },
    };
  } else {
    groupIdExpr = `$${groupBy.field}`;
  }

  const sortStage = groupFieldDef.type === 'date'
    ? { $sort: { _id: 1 } } // Chronological for dates
    : { $sort: { value: -1, _id: 1 } }; // Descending metric for categories

  const pipeline = [
    { $match: matchCriteria },
    ...(options.slowStage ? [options.slowStage] : []),
    {
      $group: {
        _id: groupIdExpr,
        value: metricAccumulator,
      },
    },
    sortStage,
    {
      $facet: {
        rows: [{ $limit: 50 }],
        totalCount: [{ $count: 'count' }],
        otherRemainder: [
          { $skip: 50 },
          {
            $group: {
              _id: null,
              value: metricAgg === 'count'
                ? { $sum: 1 }
                : metricAgg === 'sum'
                  ? { $sum: '$value' }
                  : { $first: null },
            },
          },
        ],
      },
    },
  ];

  let rawFacet;
  try {
    rawFacet = await Model.aggregate(pipeline).option({ maxTimeMS: maxTime });
  } catch (err) {
    if (err.code === 50 || /timeout|maxTimeMS|execution exceeded time limit/i.test(err.message)) {
      throw new Error(`Query timed out after ${maxTime === 10000 ? '10000ms' : maxTime + 'ms'}. Please refine your date range or filters.`);
    }
    throw err;
  }

  const facetResult = rawFacet[0] || { rows: [], totalCount: [], otherRemainder: [] };
  const rows = facetResult.rows || [];
  const totalBuckets = facetResult.totalCount[0]?.count || rows.length;

  // 5. Post-group Reference Label Lookup (on <= 50 rows)
  const lookupMap = new Map();
  if (groupFieldDef.type === 'reference' && rows.length > 0) {
    const rawIds = rows
      .map((r) => r._id)
      .filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));

    if (rawIds.length > 0) {
      try {
        const TargetModel = mongoose.model(groupFieldDef.targetModel);
        const docs = await TargetModel.find(
          { _id: { $in: rawIds } },
          { [groupFieldDef.displayField]: 1 }
        ).lean();

        for (const doc of docs) {
          lookupMap.set(String(doc._id), doc[groupFieldDef.displayField]);
        }
      } catch (err) {
        console.error('Reference lookup failed:', err);
      }
    }
  }

  // 6. Format Top-50 Data Rows
  let overallTotal = 0;
  const formattedRows = rows.map((r) => {
    let label;
    let key;

    if (r._id === null || r._id === undefined || r._id === '') {
      key = 'none';
      label = '(none)';
    } else if (groupFieldDef.type === 'reference') {
      const idStr = String(r._id);
      key = idStr;
      if (lookupMap.has(idStr)) {
        label = lookupMap.get(idStr) || '(none)';
      } else {
        label = '(Deleted)';
      }
    } else if (groupFieldDef.type === 'boolean') {
      key = String(r._id);
      label = r._id === true ? 'Yes' : 'No';
    } else {
      key = String(r._id);
      label = String(r._id);
    }

    const val = r.value !== null && typeof r.value === 'number' ? Math.round(r.value * 100) / 100 : r.value;
    if (typeof val === 'number') {
      overallTotal += val;
    }

    return {
      key,
      label,
      value: val,
    };
  });

  // 7. Calculate "Other" bucket if total buckets > 50
  let truncated = false;
  if (totalBuckets > 50) {
    if (metricAgg === 'count' || metricAgg === 'sum') {
      const otherValRaw = facetResult.otherRemainder[0]?.value;
      if (otherValRaw !== null && otherValRaw !== undefined) {
        const otherVal = Math.round(otherValRaw * 100) / 100;
        formattedRows.push({
          key: '__other__',
          label: 'Other',
          value: otherVal,
        });
        overallTotal += otherVal;
      }
    } else {
      // For avg, min, max: omit "Other" and set truncated: true
      truncated = true;
    }
  }

  return {
    entity: definition.entity,
    chartType: definition.chartType,
    metric: definition.metric,
    groupBy: definition.groupBy,
    mixedCurrency,
    currencies: detectedCurrencies,
    summary: {
      total: Math.round(overallTotal * 100) / 100,
      count: totalBuckets,
    },
    data: formattedRows,
    totalBuckets,
    truncated,
  };
}
