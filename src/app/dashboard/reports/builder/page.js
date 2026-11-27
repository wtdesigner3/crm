'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import {
  Sliders,
  Play,
  Save,
  Download,
  AlertTriangle,
  Clock,
  Layers,
  BarChart2,
  PieChart as PieIcon,
  TrendingUp,
  Table as TableIcon,
  Plus,
  Trash2,
  RotateCcw,
  Check,
  ChevronRight,
  Info,
  Sparkles,
  Bookmark,
  Calendar,
  Filter as FilterIcon,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import Breadcrumb from '@/components/dashboard/Breadcrumb';

const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#6366f1', '#14b8a6'];

export default function ReportBuilderPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const loadId = searchParams.get('load');

  const [registry, setRegistry] = useState(null);
  const [loadingRegistry, setLoadingRegistry] = useState(true);

  // Report Definition State
  const [entity, setEntity] = useState('deals');
  const [dateRangeType, setDateRangeType] = useState('preset'); // 'preset' | 'custom' | 'none'
  const [datePreset, setDatePreset] = useState('all_time');
  const [dateField, setDateField] = useState('createdAt');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filters, setFilters] = useState([]);
  const [groupByField, setGroupByField] = useState('stageId');
  const [groupByInterval, setGroupByInterval] = useState('month');
  const [metricAggregation, setMetricAggregation] = useState('count');
  const [metricField, setMetricField] = useState('value');
  const [chartType, setChartType] = useState('bar');

  // Execution & Preview State
  const [executing, setExecuting] = useState(false);
  const [reportResult, setReportResult] = useState(null);
  const [reportError, setReportError] = useState(null);

  // Save Modal State
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [reportName, setReportName] = useState('');
  const [reportDescription, setReportDescription] = useState('');
  const [reportVisibility, setReportVisibility] = useState('private');
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [savedReportId, setSavedReportId] = useState(null);

  // 1. Fetch Allowlisted Registry
  useEffect(() => {
    fetchRegistry();
  }, []);

  const fetchRegistry = async () => {
    try {
      setLoadingRegistry(true);
      const res = await fetch('/api/report-builder/registry');
      const json = await res.json();
      if (json.success) {
        setRegistry(json.data);
      } else {
        setReportError(json.message || 'Failed to load report registry');
      }
    } catch (err) {
      setReportError('Network error loading registry');
    } finally {
      setLoadingRegistry(false);
    }
  };

  // 2. Load existing report if ?load=id
  useEffect(() => {
    if (loadId && registry) {
      loadSavedReport(loadId);
    }
  }, [loadId, registry]);

  const loadSavedReport = async (id) => {
    try {
      const res = await fetch(`/api/report-builder/saved/${id}`);
      const json = await res.json();
      if (json.success && json.data) {
        const report = json.data;
        setReportName(report.name);
        setReportDescription(report.description || '');
        setReportVisibility(report.visibility || 'private');
        setSavedReportId(report._id);

        const def = report.definition;
        if (def) {
          if (def.entity) setEntity(def.entity);
          if (def.dateRange) {
            setDateField(def.dateRange.field || 'createdAt');
            if (def.dateRange.preset) {
              setDateRangeType('preset');
              setDatePreset(def.dateRange.preset);
            } else if (def.dateRange.startDate && def.dateRange.endDate) {
              setDateRangeType('custom');
              setStartDate(def.dateRange.startDate.split('T')[0]);
              setEndDate(def.dateRange.endDate.split('T')[0]);
            }
          } else {
            setDateRangeType('none');
          }
          if (Array.isArray(def.filters)) setFilters(def.filters);
          if (def.groupBy) {
            setGroupByField(def.groupBy.field || '');
            if (def.groupBy.interval) setGroupByInterval(def.groupBy.interval);
          } else {
            setGroupByField('');
          }
          if (def.metric) {
            setMetricAggregation(def.metric.aggregation || 'count');
            setMetricField(def.metric.field || '');
          }
          if (def.chartType) setChartType(def.chartType);
        }
      }
    } catch (err) {
      console.error('Failed to load saved report:', err);
    }
  };

  const currentEntityDef = registry?.entities?.[entity] || null;
  const entityFields = currentEntityDef?.fields || {};

  // Auto-adjust fields when entity changes
  const handleEntityChange = (newEntity) => {
    setEntity(newEntity);
    const newDef = registry?.entities?.[newEntity];
    if (newDef) {
      setDateField(newDef.defaultDateField || 'createdAt');
      if (newEntity === 'activities') {
        setDateRangeType('preset');
        setDatePreset('last_90_days');
      }
      // Set default group by
      const groupable = Object.values(newDef.fields).find((f) => f.canGroup);
      setGroupByField(groupable ? groupable.name : '');
      // Set default metric
      setMetricAggregation('count');
      const numField = Object.values(newDef.fields).find((f) => f.type === 'number');
      setMetricField(numField ? numField.name : '');
      setFilters([]);
      setReportResult(null);
    }
  };

  // Add / Remove Filters
  const handleAddFilter = () => {
    if (filters.length >= 10) return;
    const firstField = Object.values(entityFields)[0];
    if (!firstField) return;

    const allowedOps = registry?.operatorsByType?.[firstField.type] || ['equals'];
    const initialVal =
      firstField.type === 'boolean'
        ? true
        : ['in', 'not_in'].includes(allowedOps[0]) && firstField.type === 'enum'
        ? []
        : '';
    setFilters([
      ...filters,
      {
        field: firstField.name,
        operator: allowedOps[0],
        value: initialVal,
      },
    ]);
  };

  const handleUpdateFilter = (index, key, val) => {
    const updated = [...filters];
    const item = { ...updated[index], [key]: val };

    // If changing field, reset operator to first allowed
    if (key === 'field') {
      const fDef = entityFields[val];
      const ops = registry?.operatorsByType?.[fDef?.type] || ['equals'];
      item.operator = ops[0];
      item.value =
        fDef?.type === 'boolean'
          ? true
          : ['in', 'not_in'].includes(ops[0]) && fDef?.type === 'enum'
          ? []
          : '';
      delete item.valueTo;
    } else if (key === 'operator') {
      const fDef = entityFields[item.field];
      if (fDef?.type === 'enum' && ['in', 'not_in'].includes(val) && !Array.isArray(item.value)) {
        item.value = item.value ? [item.value] : [];
      } else if (fDef?.type === 'enum' && !['in', 'not_in'].includes(val) && Array.isArray(item.value)) {
        item.value = item.value[0] || '';
      }
      if (val !== 'between') {
        delete item.valueTo;
      }
    }

    updated[index] = item;
    setFilters(updated);
  };

  const handleRemoveFilter = (index) => {
    setFilters(filters.filter((_, i) => i !== index));
  };

  // Build clean definition payload
  const buildDefinitionPayload = () => {
    const def = {
      entity,
      filters: filters
        .filter((f) => f.field && f.operator)
        .map((f) => {
          const fDef = entityFields[f.field];
          let val = f.value;
          if (fDef?.type === 'number' && val !== '') val = Number(val);
          if (fDef?.type === 'boolean') val = val === true || val === 'true';
          if (['in', 'not_in'].includes(f.operator) && !Array.isArray(val)) {
            val = String(val || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
          }
          return {
            field: f.field,
            operator: f.operator,
            value: val,
            ...(f.operator === 'between' && f.valueTo ? { valueTo: f.valueTo } : {}),
          };
        }),
      groupBy: groupByField
        ? {
            field: groupByField,
            ...(entityFields[groupByField]?.type === 'date' ? { interval: groupByInterval } : {}),
          }
        : null,
      metric: {
        aggregation: metricAggregation,
        ...(metricAggregation !== 'count' ? { field: metricField || 'value' } : {}),
      },
      chartType,
    };

    if (dateRangeType === 'preset') {
      def.dateRange = { field: dateField, preset: datePreset };
    } else if (dateRangeType === 'custom' && startDate && endDate) {
      def.dateRange = {
        field: dateField,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate + 'T23:59:59.999Z').toISOString(),
      };
    }

    return def;
  };

  // Run Report Preview
  const handleRunReport = async () => {
    setExecuting(true);
    setReportError(null);
    setReportResult(null);

    const definition = buildDefinitionPayload();

    try {
      const res = await fetch('/api/report-builder/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ definition }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setReportResult(json.data);
      } else {
        setReportError(json.message || 'Error running report');
      }
    } catch (err) {
      setReportError('Network error executing report');
    } finally {
      setExecuting(false);
    }
  };

  // Save Report
  const handleSaveReport = async () => {
    if (!reportName.trim()) return;
    setSaving(true);
    setSaveSuccess(false);

    const definition = buildDefinitionPayload();
    const payload = {
      name: reportName.trim(),
      description: reportDescription.trim(),
      visibility: reportVisibility,
      definition,
    };

    try {
      const url = savedReportId
        ? `/api/report-builder/saved/${savedReportId}`
        : '/api/report-builder/saved';
      const method = savedReportId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setSaveSuccess(true);
        setSavedReportId(json.data._id);
        setTimeout(() => setShowSaveModal(false), 1200);
      } else {
        alert(json.message || 'Failed to save report');
      }
    } catch (err) {
      alert('Network error saving report');
    } finally {
      setSaving(false);
    }
  };

  if (loadingRegistry) {
    return (
      <div className="flex items-center justify-center min-h-[500px]">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <span>Loading Report Builder Registry...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto p-4 md:p-8">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', href: '/dashboard' },
              { label: 'Reports', href: '/dashboard/reports' },
              { label: 'Report Builder' },
            ]}
          />
          <h1 className="text-2xl font-bold text-foreground mt-2 flex items-center gap-2.5">
            <Sliders className="w-6 h-6 text-blue-600" />
            Custom Report Builder
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Build, test, and save ad-hoc analytical queries using strictly allowlisted CRM aggregations.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/reports/saved"
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-card hover:bg-muted border border-border text-foreground transition-colors shadow-2xs"
          >
            <Bookmark className="w-4 h-4 text-muted-foreground" />
            Saved Reports
          </Link>
          <button
            onClick={() => setShowSaveModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors"
          >
            <Save className="w-4 h-4" />
            Save Report
          </button>
        </div>
      </div>

      {/* Main Builder Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Query Configurator (5 cols) */}
        <div className="lg:col-span-5 space-y-6 bg-card border border-border rounded-2xl p-6 shadow-xs">
          {/* Step 1: Entity Selector */}
          <div>
            <label className="text-xs font-semibold text-foreground uppercase tracking-wider block mb-2">
              1. Source Entity
            </label>
            <select
              value={entity}
              onChange={(e) => handleEntityChange(e.target.value)}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {registry &&
                Object.values(registry.entities).map((ent) => (
                  <option key={ent.key} value={ent.key}>
                    {ent.label} ({ent.key})
                  </option>
                ))}
            </select>
          </div>

          {/* Step 2: Date Range */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-foreground uppercase tracking-wider">
                2. Date Filter
              </label>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                Times shown in UTC
              </span>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <select
                  value={dateField}
                  onChange={(e) => setDateField(e.target.value)}
                  className="bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none flex-1"
                >
                  {Object.values(entityFields)
                    .filter((f) => f.type === 'date')
                    .map((f) => (
                      <option key={f.name} value={f.name}>
                        {f.label} ({f.name})
                      </option>
                    ))}
                </select>

                <div className="flex rounded-xl border border-border bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setDateRangeType('preset');
                      if (
                        entity === 'activities' &&
                        ['all_time', 'this_year', 'last_year'].includes(datePreset)
                      ) {
                        setDatePreset('last_90_days');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                      dateRangeType === 'preset' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground'
                    }`}
                  >
                    Preset
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateRangeType('custom')}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                      dateRangeType === 'custom' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground'
                    }`}
                  >
                    Custom
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateRangeType('none')}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                      dateRangeType === 'none' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground'
                    }`}
                  >
                    {entity === 'activities' ? '90d Default' : 'All'}
                  </button>
                </div>
              </div>

              {dateRangeType === 'preset' && (
                <select
                  value={datePreset}
                  onChange={(e) => setDatePreset(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none"
                >
                  {(registry?.entities?.[entity]?.datePresets ||
                    registry?.datePresets?.filter(
                      (p) => entity !== 'activities' || !['all_time', 'this_year', 'last_year'].includes(p)
                    ))?.map((p) => (
                      <option key={p} value={p}>
                        {p.replace(/_/g, ' ').toUpperCase()}
                      </option>
                    ))}
                </select>
              )}

              {dateRangeType === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none"
                  />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none"
                  />
                </div>
              )}

              {entity === 'activities' && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  Note: Activities date range is capped at a maximum of 365 days.
                </p>
              )}
            </div>
          </div>

          {/* Step 3: Filters (Capped at 10) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-foreground uppercase tracking-wider">
                3. Filters ({filters.length}/10)
              </label>
              {filters.length < 10 && (
                <button
                  type="button"
                  onClick={handleAddFilter}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Filter
                </button>
              )}
            </div>

            {filters.length === 0 ? (
              <p className="text-xs text-muted-foreground italic bg-muted/30 p-3 rounded-xl border border-dashed border-border text-center">
                No filters applied. All records matching the date range will be queried.
              </p>
            ) : (
              <div className="space-y-2.5">
                {filters.map((filter, idx) => {
                  const fDef = entityFields[filter.field];
                  const ops = registry?.operatorsByType?.[fDef?.type] || ['equals'];
                  const isNullOp = filter.operator === 'is_empty' || filter.operator === 'is_not_empty';

                  return (
                    <div
                      key={idx}
                      className="p-3 bg-background rounded-xl border border-border space-y-2 shadow-2xs"
                    >
                      <div className="flex items-center gap-2">
                        <select
                          value={filter.field}
                          onChange={(e) => handleUpdateFilter(idx, 'field', e.target.value)}
                          className="bg-card border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground flex-1 focus:outline-none font-medium"
                        >
                          {Object.values(entityFields)
                            .filter((f) => f.canFilter)
                            .map((f) => (
                              <option key={f.name} value={f.name}>
                                {f.label} ({f.type})
                              </option>
                            ))}
                        </select>

                        <select
                          value={filter.operator}
                          onChange={(e) => handleUpdateFilter(idx, 'operator', e.target.value)}
                          className="bg-card border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
                        >
                          {ops.map((op) => (
                            <option key={op} value={op}>
                              {op.replace(/_/g, ' ')}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => handleRemoveFilter(idx)}
                          className="p-1.5 text-muted-foreground hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Filter Value Input */}
                      {!isNullOp && (
                        <div>
                          {fDef?.type === 'enum' && (filter.operator === 'in' || filter.operator === 'not_in') ? (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {fDef.enumValues?.map((opt) => {
                                const selectedArr = Array.isArray(filter.value) ? filter.value : [];
                                const checked = selectedArr.includes(opt);
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => {
                                      const next = checked
                                        ? selectedArr.filter((v) => v !== opt)
                                        : [...selectedArr, opt];
                                      handleUpdateFilter(idx, 'value', next);
                                    }}
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                                      checked
                                        ? 'bg-blue-600/15 border-blue-600 text-blue-600'
                                        : 'bg-card border-border text-muted-foreground hover:text-foreground'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          ) : fDef?.type === 'enum' ? (
                            <select
                              value={filter.value}
                              onChange={(e) => handleUpdateFilter(idx, 'value', e.target.value)}
                              className="w-full bg-card border border-border rounded-lg px-2.5 py-1 text-xs text-foreground focus:outline-none"
                            >
                              <option value="">Select option...</option>
                              {fDef.enumValues?.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : fDef?.type === 'boolean' ? (
                            <select
                              value={String(filter.value)}
                              onChange={(e) => handleUpdateFilter(idx, 'value', e.target.value === 'true')}
                              className="w-full bg-card border border-border rounded-lg px-2.5 py-1 text-xs text-foreground focus:outline-none"
                            >
                              <option value="true">True / Yes</option>
                              <option value="false">False / No</option>
                            </select>
                          ) : fDef?.type === 'date' && filter.operator === 'between' ? (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="date"
                                value={filter.value || ''}
                                onChange={(e) => handleUpdateFilter(idx, 'value', e.target.value)}
                                className="w-full bg-card border border-border rounded-lg px-2.5 py-1 text-xs text-foreground focus:outline-none"
                              />
                              <input
                                type="date"
                                value={filter.valueTo || ''}
                                onChange={(e) => handleUpdateFilter(idx, 'valueTo', e.target.value)}
                                className="w-full bg-card border border-border rounded-lg px-2.5 py-1 text-xs text-foreground focus:outline-none"
                              />
                            </div>
                          ) : (
                            <input
                              type={
                                fDef?.type === 'number'
                                  ? 'number'
                                  : fDef?.type === 'date'
                                  ? 'date'
                                  : 'text'
                              }
                              value={Array.isArray(filter.value) ? filter.value.join(', ') : filter.value}
                              onChange={(e) => handleUpdateFilter(idx, 'value', e.target.value)}
                              placeholder={
                                ['in', 'not_in'].includes(filter.operator)
                                  ? `Enter comma-separated ${fDef?.label || 'values'}...`
                                  : `Enter ${fDef?.label || 'value'}...`
                              }
                              className="w-full bg-card border border-border rounded-lg px-2.5 py-1 text-xs text-foreground focus:outline-none"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 4: Group By & Metric */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-foreground uppercase tracking-wider block mb-2">
                4. Group By
              </label>
              <select
                value={groupByField}
                onChange={(e) => setGroupByField(e.target.value)}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none font-medium"
              >
                <option value="">(None - Single Metric / KPI)</option>
                {Object.values(entityFields)
                  .filter((f) => f.canGroup)
                  .map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.label}
                    </option>
                  ))}
              </select>

              {entityFields[groupByField]?.type === 'date' && (
                <div className="mt-2">
                  <select
                    value={groupByInterval}
                    onChange={(e) => setGroupByInterval(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none"
                  >
                    <option value="day">Interval: Daily (YYYY-MM-DD)</option>
                    <option value="week">Interval: Weekly (YYYY-Www)</option>
                    <option value="month">Interval: Monthly (YYYY-MM)</option>
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold text-foreground uppercase tracking-wider block mb-2">
                5. Metric
              </label>
              <div className="space-y-2">
                <select
                  value={metricAggregation}
                  onChange={(e) => {
                    const agg = e.target.value;
                    setMetricAggregation(agg);
                    if (agg !== 'count' && !metricField) {
                      const numField = Object.values(entityFields).find((f) => f.type === 'number');
                      if (numField) setMetricField(numField.name);
                    }
                  }}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none font-medium"
                >
                  <option value="count">COUNT (Number of Records)</option>
                  <option value="sum">SUM (Total)</option>
                  <option value="avg">AVG (Average)</option>
                  <option value="min">MIN (Minimum)</option>
                  <option value="max">MAX (Maximum)</option>
                </select>

                {metricAggregation !== 'count' && (
                  <select
                    value={metricField}
                    onChange={(e) => setMetricField(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none"
                  >
                    <option value="">Select numeric field...</option>
                    {Object.values(entityFields)
                      .filter((f) => f.type === 'number')
                      .map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.label} {f.isMonetary ? '($)' : ''}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Step 5: Chart Type */}
          <div>
            <label className="text-xs font-semibold text-foreground uppercase tracking-wider block mb-2">
              6. Chart Style
            </label>
            <div className="grid grid-cols-5 gap-2">
              {[
                { id: 'bar', label: 'Bar', icon: BarChart2 },
                { id: 'line', label: 'Line', icon: TrendingUp },
                { id: 'pie', label: 'Pie', icon: PieIcon },
                { id: 'kpi', label: 'KPI', icon: Sparkles },
                { id: 'table', label: 'Table', icon: TableIcon },
              ].map((item) => {
                const Icon = item.icon;
                const active = chartType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setChartType(item.id)}
                    className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl border text-xs font-medium transition-all ${
                      active
                        ? 'bg-blue-600/10 border-blue-600 text-blue-600 font-bold shadow-2xs'
                        : 'bg-background border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <Icon className="w-4 h-4 mb-1" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Run Action Button */}
          <button
            type="button"
            onClick={handleRunReport}
            disabled={executing}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
          >
            {executing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Executing Pipeline...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                Run Report
              </>
            )}
          </button>
        </div>

        {/* Right Column: Visualization & Data Preview (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {reportError && (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs font-medium flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <div>
                <p className="font-semibold">Query Refused or Execution Failed</p>
                <p className="mt-0.5">{reportError}</p>
              </div>
            </div>
          )}

          {reportResult?.mixedCurrency && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-3 shadow-xs">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-bold text-sm">Mixed Currencies Detected</p>
                <p className="mt-0.5">
                  The filtered dataset spans multiple currencies (
                  {reportResult.currencies?.join(', ') || 'multiple'}). Totals and blended sums cannot be
                  accurately combined. Filter by a single currency for precise monetary totals.
                </p>
              </div>
            </div>
          )}

          {/* Visualization Container */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs min-h-[420px] flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div>
                <h3 className="font-bold text-base text-foreground tracking-tight">Report Preview</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {reportResult
                    ? `Showing ${reportResult.data?.length || 0} buckets (Total records: ${
                        reportResult.totalBuckets
                      })`
                    : 'Configure parameters on the left and click "Run Report" to preview.'}
                </p>
              </div>

              {reportResult && (
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2.5 py-1 rounded-lg bg-muted text-foreground font-semibold">
                    {chartType.toUpperCase()}
                  </span>
                </div>
              )}
            </div>

            {/* Chart Body */}
            <div className="my-auto py-6">
              {!reportResult ? (
                <div className="flex flex-col items-center justify-center text-center p-12 text-muted-foreground space-y-3">
                  <BarChart2 className="w-12 h-12 text-muted-foreground/30" />
                  <p className="text-sm font-medium">No results generated yet</p>
                  <p className="text-xs max-w-sm">
                    Select your entity and grouping options, then run the query to see the live Recharts preview.
                  </p>
                </div>
              ) : reportResult.data?.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Info className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm font-semibold text-foreground">Zero records matched</p>
                  <p className="text-xs mt-1">Try broadening your date range or adjusting filter criteria.</p>
                </div>
              ) : chartType === 'kpi' || !reportResult.groupBy ? (
                /* KPI Card Display */
                <div className="flex flex-col items-center justify-center py-10 space-y-3">
                  <p className="text-xs uppercase font-bold text-muted-foreground tracking-widest">
                    {reportResult.metric.aggregation.toUpperCase()} ({reportResult.metric.field || 'Records'})
                  </p>
                  {reportResult.mixedCurrency ? (
                    <div className="text-center">
                      <p className="text-3xl font-extrabold text-amber-500">Mixed Currencies</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Cannot display single total across multiple currencies
                      </p>
                    </div>
                  ) : (
                    <p className="text-5xl font-black text-foreground tracking-tight">
                      {typeof reportResult.summary?.total === 'number'
                        ? reportResult.summary.total.toLocaleString()
                        : reportResult.summary?.total || 0}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Aggregated across {reportResult.entity} collection in UTC
                  </p>
                </div>
              ) : chartType === 'bar' ? (
                /* Bar Chart */
                <div className="h-[320px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportResult.data} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} angle={-25} textAnchor="end" height={40} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#1e293b',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="value" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : chartType === 'line' ? (
                /* Line Chart */
                <div className="h-[320px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={reportResult.data} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} angle={-25} textAnchor="end" height={40} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#1e293b',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="value"
                        stroke="#3b82f6"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#3b82f6' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : chartType === 'pie' ? (
                /* Pie Chart */
                <div className="h-[320px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={reportResult.data}
                        dataKey="value"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        outerRadius={100}
                        innerRadius={50}
                        paddingAngle={2}
                      >
                        {reportResult.data.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#1e293b',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                /* Data Table View */
                <div className="max-h-[340px] overflow-y-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted text-muted-foreground sticky top-0 uppercase font-semibold">
                      <tr>
                        <th className="p-3">Bucket / Label</th>
                        <th className="p-3 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {reportResult.data.map((row, i) => (
                        <tr key={i} className="hover:bg-muted/40 transition-colors">
                          <td className="p-3 font-medium text-foreground">{row.label}</td>
                          <td className="p-3 text-right font-semibold text-foreground">
                            {typeof row.value === 'number' ? row.value.toLocaleString() : row.value}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer Summary & Truncation Notice */}
            {reportResult && (
              <div className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between text-xs text-muted-foreground gap-2">
                <div>
                  {reportResult.truncated ? (
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      Note: Truncated to top 50 buckets ({reportResult.totalBuckets} total).
                    </span>
                  ) : reportResult.totalBuckets > 50 ? (
                    <span>Excess buckets aggregated into "Other".</span>
                  ) : (
                    <span>All {reportResult.totalBuckets} bucket(s) included.</span>
                  )}
                </div>

                <div className="font-semibold text-foreground">
                  Overall Total:{' '}
                  {reportResult.mixedCurrency
                    ? '(Mixed currencies)'
                    : typeof reportResult.summary?.total === 'number'
                    ? reportResult.summary.total.toLocaleString()
                    : reportResult.summary?.total || 0}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Save Report Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-foreground">
              {savedReportId ? 'Update Saved Report' : 'Save Custom Report'}
            </h3>
            <p className="text-xs text-muted-foreground">
              Save this query configuration so you and your team can re-run it anytime with fresh live data.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-foreground block mb-1">Report Name *</label>
                <input
                  type="text"
                  maxLength={100}
                  value={reportName}
                  onChange={(e) => setReportName(e.target.value)}
                  placeholder="e.g. Deals Won by Stage this Quarter"
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground block mb-1">
                  Description (optional, max 300)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder="Brief context about this report..."
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground block mb-1">Visibility</label>
                <select
                  value={reportVisibility}
                  onChange={(e) => setReportVisibility(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2 text-xs text-foreground focus:outline-none"
                >
                  <option value="private">Private (Only visible to you)</option>
                  <option value="shared">Shared (Visible to all team members)</option>
                </select>
              </div>
            </div>

            {saveSuccess && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4" />
                Report saved successfully!
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSaveModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl text-muted-foreground hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveReport}
                disabled={saving || !reportName.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors disabled:opacity-50"
              >
                {saving ? 'Saving...' : savedReportId ? 'Update Report' : 'Save Report'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
