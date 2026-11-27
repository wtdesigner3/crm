/**
 * Phase 16: Report Builder Validator
 *
 * Strictly validates user-submitted report definitions against the allowlisted registry.
 * Rejects unknown fields, unauthorized entities/references, malformed operators,
 * out-of-spec filter counts, and invalid scalar types.
 */

import {
  REPORT_ENTITIES,
  OPERATORS_BY_TYPE,
  AGGREGATIONS,
  CHART_TYPES,
  DATE_INTERVALS,
  DATE_PRESETS,
} from './registry.js';
import { resolveDateRange } from './dateRange.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const NUMERIC_REGEX = /^-?\d+(?:\.\d+)?$/;

/**
 * Checks whether an object contains any keys starting with '$' or containing '.'
 */
function hasForbiddenKeys(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) return true;
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      if (hasForbiddenKeys(obj[key])) return true;
    }
  }
  return false;
}

/**
 * Validates a report definition against the registry and caller permissions.
 *
 * @param {object} definition - The report definition payload
 * @param {string[]} userPermissions - The caller's permissions
 * @returns {{ valid: boolean, error?: string, status?: number, sanitizedDefinition?: object }}
 */
export function validateReportDefinition(definition, userPermissions = [], options = {}) {
  if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
    return { valid: false, error: 'Report definition must be an object', status: 400 };
  }

  // 1. Deep check for forbidden injection keys ($ or .)
  if (hasForbiddenKeys(definition)) {
    return { valid: false, error: 'Forbidden characters in query keys ($ or .)', status: 400 };
  }

  // 2. Disallow arbitrary top-level properties
  const allowedTopKeys = new Set(['entity', 'filters', 'groupBy', 'metric', 'chartType', 'dateRange']);
  for (const k of Object.keys(definition)) {
    if (!allowedTopKeys.has(k)) {
      return { valid: false, error: `Unknown report definition property: "${k}"`, status: 400 };
    }
  }

  const hasWildcard = userPermissions.includes('*');

  // 3. Entity check & permissions
  const entityKey = definition.entity;
  if (!entityKey || typeof entityKey !== 'string') {
    return { valid: false, error: 'Entity is required', status: 400 };
  }

  const entityDef = REPORT_ENTITIES[entityKey];
  if (!entityDef) {
    return { valid: false, error: `Invalid entity: "${entityKey}"`, status: 400 };
  }

  if (!hasWildcard && !userPermissions.includes(entityDef.permission)) {
    return { valid: false, error: `Forbidden: Missing required permission "${entityDef.permission}"`, status: 403 };
  }

  // 4. Date Range check
  let sanitizedDateRange = null;
  if (definition.dateRange) {
    const dr = definition.dateRange;
    if (typeof dr !== 'object' || Array.isArray(dr)) {
      return { valid: false, error: 'dateRange must be an object', status: 400 };
    }

    const hasPreset = dr.preset !== undefined && dr.preset !== null && dr.preset !== '';
    const hasExplicit = (dr.startDate !== undefined && dr.startDate !== null && dr.startDate !== '') ||
                        (dr.endDate !== undefined && dr.endDate !== null && dr.endDate !== '');

    // Exactly ONE of preset OR (startDate + endDate)
    if (hasPreset && hasExplicit) {
      return { valid: false, error: 'dateRange cannot specify both preset and custom dates', status: 400 };
    }

    let fieldName = dr.field || entityDef.defaultDateField;
    const fieldDef = entityDef.fields[fieldName];
    if (!fieldDef || fieldDef.type !== 'date') {
      return { valid: false, error: `Invalid date field "${fieldName}" for entity "${entityKey}"`, status: 400 };
    }

    if (hasPreset) {
      if (!DATE_PRESETS.includes(dr.preset)) {
        return { valid: false, error: `Invalid date preset: "${dr.preset}"`, status: 400 };
      }
      sanitizedDateRange = { field: fieldName, preset: dr.preset };
    } else if (hasExplicit) {
      if (!dr.startDate || !dr.endDate) {
        return { valid: false, error: 'Custom dateRange requires both startDate and endDate', status: 400 };
      }
      const start = new Date(dr.startDate);
      const end = new Date(dr.endDate);
      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return { valid: false, error: 'startDate and endDate must be valid dates', status: 400 };
      }
      if (start > end) {
        return { valid: false, error: 'startDate must be before or equal to endDate', status: 400 };
      }

      sanitizedDateRange = {
        field: fieldName,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      };
    }
  }

  // Activities default date range if none provided
  if (entityKey === 'activities' && !sanitizedDateRange) {
    sanitizedDateRange = {
      field: entityDef.defaultDateField,
      preset: 'last_90_days',
    };
  }

  // Enforce activities 365-day cap by measuring actual resolved span in days (not preset name)
  if (entityKey === 'activities') {
    const resolved = resolveDateRange(sanitizedDateRange, options.now);
    if (!resolved) {
      return {
        valid: false,
        error: 'Date range for activities cannot exceed 365 days',
        status: 400,
      };
    }
    const diffDays = (resolved.end.getTime() - resolved.start.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays > 365) {
      return {
        valid: false,
        error: 'Date range for activities cannot exceed 365 days',
        status: 400,
      };
    }
  }

  // 5. Filters validation
  const sanitizedFilters = [];
  if (definition.filters !== undefined && definition.filters !== null) {
    if (!Array.isArray(definition.filters)) {
      return { valid: false, error: 'filters must be an array', status: 400 };
    }
    if (definition.filters.length > 10) {
      return { valid: false, error: 'Maximum 10 filters allowed per report', status: 400 };
    }

    for (let i = 0; i < definition.filters.length; i++) {
      const f = definition.filters[i];
      if (!f || typeof f !== 'object' || Array.isArray(f)) {
        return { valid: false, error: `Filter at index ${i} must be an object`, status: 400 };
      }

      const { field, operator, value, valueTo } = f;
      if (!field || typeof field !== 'string') {
        return { valid: false, error: `Filter at index ${i} requires a field name`, status: 400 };
      }

      const fieldDef = entityDef.fields[field];
      if (!fieldDef) {
        return { valid: false, error: `Field "${field}" not found in entity "${entityKey}"`, status: 400 };
      }

      // Check reference permission
      if (fieldDef.type === 'reference') {
        if (!hasWildcard && !userPermissions.includes(fieldDef.targetPermission)) {
          return {
            valid: false,
            error: `Forbidden: Missing permission "${fieldDef.targetPermission}" for reference field "${field}"`,
            status: 403,
          };
        }
      }

      const allowedOps = OPERATORS_BY_TYPE[fieldDef.type] || [];
      if (!operator || !allowedOps.includes(operator)) {
        return {
          valid: false,
          error: `Operator "${operator}" not permitted for field "${field}" of type "${fieldDef.type}"`,
          status: 400,
        };
      }

      // Strictly validate filter value based on operator & field type
      if (operator === 'is_empty' || operator === 'is_not_empty') {
        sanitizedFilters.push({ field, operator, value: null });
        continue;
      }

      if (operator === 'between') {
        if (fieldDef.type !== 'date') {
          return { valid: false, error: 'Operator "between" is only permitted on date fields', status: 400 };
        }
        const d1 = new Date(value);
        const d2 = new Date(valueTo);
        if (isNaN(d1.getTime()) || isNaN(d2.getTime())) {
          return { valid: false, error: `Filter "${field}" between requires valid dates`, status: 400 };
        }
        if (d1 > d2) {
          return { valid: false, error: `Filter "${field}" between start date must be <= end date`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: d1.toISOString(), valueTo: d2.toISOString() });
        continue;
      }

      if (operator === 'in' || operator === 'not_in') {
        if (!Array.isArray(value)) {
          return { valid: false, error: `Operator "${operator}" requires an array value for "${field}"`, status: 400 };
        }
        if (value.length === 0) {
          return { valid: false, error: `Operator "${operator}" array cannot be empty`, status: 400 };
        }
        if (value.length > 20) {
          return { valid: false, error: `Operator "${operator}" array exceeds maximum of 20 elements`, status: 400 };
        }

        const sanitizedArr = [];
        for (const item of value) {
          if (fieldDef.type === 'reference') {
            if (typeof item !== 'string' || !OBJECT_ID_REGEX.test(item)) {
              return { valid: false, error: `Invalid ObjectId in "${field}" list`, status: 400 };
            }
            sanitizedArr.push(item);
          } else if (fieldDef.type === 'enum') {
            if (typeof item !== 'string' || !fieldDef.enumValues.includes(item)) {
              return { valid: false, error: `Invalid enum value "${item}" for "${field}"`, status: 400 };
            }
            sanitizedArr.push(item);
          } else if (fieldDef.type === 'string') {
            if (typeof item !== 'string' || item.length > 200) {
              return { valid: false, error: `Invalid string value in "${field}" list`, status: 400 };
            }
            sanitizedArr.push(item.trim());
          } else if (fieldDef.type === 'number') {
            const num = Number(item);
            if (typeof item === 'boolean' || isNaN(num) || !isFinite(num)) {
              return { valid: false, error: `Invalid number in "${field}" list`, status: 400 };
            }
            sanitizedArr.push(num);
          } else {
            return { valid: false, error: `Operator "${operator}" not supported on "${fieldDef.type}"`, status: 400 };
          }
        }
        sanitizedFilters.push({ field, operator, value: sanitizedArr });
        continue;
      }

      // Scalar operator validation
      if (value === undefined || value === null) {
        return { valid: false, error: `Value required for filter "${field}"`, status: 400 };
      }

      // Reject non-scalar objects and arrays where scalar is expected
      if (typeof value === 'object') {
        return { valid: false, error: `Scalar value expected for filter "${field}", received object/array`, status: 400 };
      }

      if (fieldDef.type === 'reference') {
        if (typeof value !== 'string' || !OBJECT_ID_REGEX.test(value.trim())) {
          return { valid: false, error: `Invalid ObjectId format for "${field}"`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: value.trim() });
      } else if (fieldDef.type === 'number') {
        if (typeof value === 'boolean') {
          return { valid: false, error: `Boolean is not a valid number for "${field}"`, status: 400 };
        }
        const num = Number(value);
        if (isNaN(num) || !isFinite(num) || (typeof value === 'string' && !NUMERIC_REGEX.test(value.trim()))) {
          return { valid: false, error: `Invalid number for "${field}"`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: num });
      } else if (fieldDef.type === 'date') {
        const d = new Date(value);
        if (isNaN(d.getTime())) {
          return { valid: false, error: `Invalid date string for "${field}"`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: d.toISOString() });
      } else if (fieldDef.type === 'boolean') {
        const b = value === true || value === 'true' ? true : value === false || value === 'false' ? false : null;
        if (b === null) {
          return { valid: false, error: `Invalid boolean for "${field}"`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: b });
      } else if (fieldDef.type === 'enum') {
        if (typeof value !== 'string' || !fieldDef.enumValues.includes(value.trim())) {
          return { valid: false, error: `Invalid enum value "${value}" for "${field}"`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: value.trim() });
      } else if (fieldDef.type === 'string') {
        const strVal = String(value);
        if (strVal.length > 200) {
          return { valid: false, error: `String filter value for "${field}" exceeds 200 characters`, status: 400 };
        }
        sanitizedFilters.push({ field, operator, value: strVal });
      }
    }
  }

  // 6. GroupBy validation
  let sanitizedGroupBy = null;
  if (definition.groupBy) {
    const gb = definition.groupBy;
    if (typeof gb !== 'object' || Array.isArray(gb)) {
      return { valid: false, error: 'groupBy must be an object', status: 400 };
    }

    const { field, interval } = gb;
    if (!field || typeof field !== 'string') {
      return { valid: false, error: 'groupBy requires a field name', status: 400 };
    }

    const fieldDef = entityDef.fields[field];
    if (!fieldDef) {
      return { valid: false, error: `GroupBy field "${field}" does not exist in "${entityKey}"`, status: 400 };
    }

    if (fieldDef.canGroup === false) {
      return { valid: false, error: `Grouping by field "${field}" is not supported`, status: 400 };
    }

    // Check reference target permission
    if (fieldDef.type === 'reference') {
      if (!hasWildcard && !userPermissions.includes(fieldDef.targetPermission)) {
        return {
          valid: false,
          error: `Forbidden: Missing permission "${fieldDef.targetPermission}" to group by "${field}"`,
          status: 403,
        };
      }
    }

    if (fieldDef.type === 'date') {
      if (!interval || !DATE_INTERVALS.includes(interval)) {
        return {
          valid: false,
          error: `Date grouping requires a valid interval (${DATE_INTERVALS.join(', ')})`,
          status: 400,
        };
      }
      sanitizedGroupBy = { field, interval };
    } else {
      sanitizedGroupBy = { field };
    }
  }

  // 7. Metric validation
  const metric = definition.metric;
  if (!metric || typeof metric !== 'object' || Array.isArray(metric)) {
    return { valid: false, error: 'metric must be an object', status: 400 };
  }

  const { aggregation, field } = metric;
  if (!aggregation || !AGGREGATIONS.includes(aggregation)) {
    return { valid: false, error: `Invalid metric aggregation: "${aggregation}"`, status: 400 };
  }

  let sanitizedMetric = { aggregation };
  if (aggregation === 'count') {
    sanitizedMetric.field = field || '_id';
  } else {
    // sum, avg, min, max require a number field
    if (!field || typeof field !== 'string') {
      return { valid: false, error: `Metric "${aggregation}" requires a field name`, status: 400 };
    }
    const fieldDef = entityDef.fields[field];
    if (!fieldDef) {
      return { valid: false, error: `Metric field "${field}" does not exist in "${entityKey}"`, status: 400 };
    }
    if (fieldDef.type !== 'number') {
      return { valid: false, error: `Metric "${aggregation}" is only allowed on number fields`, status: 400 };
    }
    sanitizedMetric.field = field;
  }

  // 8. ChartType validation
  const chartType = definition.chartType || 'table';
  if (!CHART_TYPES.includes(chartType)) {
    return { valid: false, error: `Invalid chartType: "${chartType}"`, status: 400 };
  }

  if (['bar', 'line', 'pie'].includes(chartType) && !sanitizedGroupBy) {
    return { valid: false, error: `Chart type "${chartType}" requires a groupBy setting`, status: 400 };
  }

  return {
    valid: true,
    sanitizedDefinition: {
      entity: entityKey,
      filters: sanitizedFilters,
      groupBy: sanitizedGroupBy,
      metric: sanitizedMetric,
      chartType,
      dateRange: sanitizedDateRange,
    },
  };
}
