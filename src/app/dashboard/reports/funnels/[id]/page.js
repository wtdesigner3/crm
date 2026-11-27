'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Filter,
  ArrowLeft,
  Calendar,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Users,
  Award,
  CircleDollarSign,
  AlertCircle,
  Loader2,
  Globe,
  Sliders,
  Info,
  CheckCircle2,
  XCircle,
  Eye,
  UserCheck,
} from 'lucide-react';

const STEP_COLORS = [
  '#3b82f6', // blue
  '#06b6d4', // cyan
  '#10b981', // emerald
  '#f59e0b', // amber
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#64748b', // slate
];

const STEP_TYPE_LABELS = {
  page_view: 'Page View',
  lead_created: 'Lead Created',
  lead_status: 'Lead Status',
  deal_created: 'Deal Created',
  deal_won: 'Deal Won',
};

export default function FunnelReportPage() {
  const params = useParams();
  const router = useRouter();
  const funnelId = params?.id;

  const { hasPermission } = useAuth();
  const canView = hasPermission('websiteIntelligence.view') || hasPermission('websiteIntelligence.manage');
  const canManage = hasPermission('websiteIntelligence.manage');

  const [days, setDays] = useState('30');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchReport = useCallback(
    async (selectedDays) => {
      if (!funnelId) return;
      try {
        setLoading(true);
        setError('');
        const res = await fetch(`/api/funnels/${funnelId}/report?days=${selectedDays}`);
        const json = await res.json();
        if (res.ok && json.success) {
          setData(json.data);
        } else {
          setError(json.message || 'Failed to load funnel report');
        }
      } catch (err) {
        setError(err.message || 'Network error loading funnel report');
      } finally {
        setLoading(false);
      }
    },
    [funnelId]
  );

  useEffect(() => {
    if (canView && funnelId) {
      fetchReport(days);
    }
  }, [canView, funnelId, days, fetchReport]);

  if (!mounted) {
    return null;
  }

  if (!canView) {
    return (
      <div className="p-8">
        <Breadcrumb
          items={[
            { label: 'Reports', href: '/dashboard/reports' },
            { label: 'Conversion Funnels', href: '/dashboard/settings/funnels' },
            { label: 'Report' },
          ]}
        />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="text-sm text-muted-foreground mt-1">
              You do not have permission to view Conversion Funnel Reports.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const funnel = data?.funnel;
  const summary = data?.summary || {
    entrants: 0,
    completed: 0,
    overallConversionPercent: 0,
    totalDropOff: 0,
  };
  const steps = data?.steps || [];

  // Identify biggest drop-off step
  let biggestDropStep = null;
  let maxDropCount = -1;
  steps.forEach((s) => {
    if (s.dropOffCount > maxDropCount) {
      maxDropCount = s.dropOffCount;
      biggestDropStep = s;
    }
  });

  // Prepare chart data
  const chartData = steps.map((s, idx) => ({
    name: s.label || `Step ${idx + 1}`,
    count: s.count,
    stepOrder: s.stepOrder,
    stepConversionPercent: s.stepConversionPercent,
    overallConversionPercent: s.overallConversionPercent,
    dropOffCount: s.dropOffCount,
    dropOffPercent: s.dropOffPercent,
    type: s.type,
  }));

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header & Breadcrumb */}
      <div>
        <Breadcrumb
          items={[
            { label: 'Reports', href: '/dashboard/reports' },
            { label: 'Conversion Funnels', href: '/dashboard/settings/funnels' },
            { label: funnel?.name || 'Funnel Report' },
          ]}
        />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-3">
          <div className="flex items-center gap-3">
            <Link href="/dashboard/settings/funnels">
              <Button variant="outline" size="sm" className="h-9 w-9 p-0 border-border">
                <ArrowLeft className="w-4 h-4 text-muted-foreground" />
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  {funnel?.name || 'Conversion Funnel Report'}
                </h1>
                {funnel?.siteId ? (
                  <Badge variant="outline" className="text-xs border-border flex items-center gap-1">
                    <Globe className="w-3 h-3" />
                    {funnel.siteId.name || funnel.siteId.domain || 'Linked Site'}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-xs border-border">
                    Global (All Sites)
                  </Badge>
                )}
              </div>
              {funnel?.description && (
                <p className="text-xs text-muted-foreground mt-0.5">{funnel.description}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {canManage && (
              <Link href="/dashboard/settings/funnels">
                <Button variant="outline" size="sm" className="gap-1.5 border-border text-foreground">
                  <Sliders className="w-3.5 h-3.5 text-muted-foreground" />
                  Configure Funnel
                </Button>
              </Link>
            )}

            {/* Time Window Dropdown */}
            <div className="flex items-center gap-1.5 bg-card border border-border rounded-xl px-2.5 py-1">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <select
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="bg-transparent text-xs text-foreground font-medium focus:outline-none cursor-pointer"
              >
                <option value="7">Last 7 Days</option>
                <option value="30">Last 30 Days</option>
                <option value="90">Last 90 Days</option>
                <option value="365">Last 1 Year</option>
                <option value="all">All Time</option>
              </select>
            </div>

            <Button
              onClick={() => fetchReport(days)}
              disabled={loading}
              variant="outline"
              size="sm"
              className="h-9 w-9 p-0 border-border"
              title="Refresh Report"
            >
              <RefreshCw className={`w-4 h-4 text-muted-foreground ${loading ? 'animate-spin text-blue-500' : ''}`} />
            </Button>
          </div>
        </div>
      </div>

      {/* Prominent Simplification Disclosure Banner */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Cohort Milestone Evaluation:</span> Funnel steps evaluate whether each entrant reached each subsequent milestone during the selected window (<span className="text-foreground font-medium">{days === 'all' ? 'All time' : `Last ${days} days`}</span>), rather than requiring strict sequential micro-chronology.
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 flex items-center gap-3 text-red-500 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Entrants */}
        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Funnel Entrants</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {loading ? '—' : summary.entrants.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Started at Step 1</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </div>

        {/* Completed */}
        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Completed Funnel</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {loading ? '—' : summary.completed.toLocaleString()}
            </p>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Reached final milestone</span>
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>
        </div>

        {/* Overall Conversion % */}
        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Overall Conversion</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {loading ? '—' : `${summary.overallConversionPercent}%`}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Step 1 to final completion</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        {/* Biggest Drop-off */}
        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Largest Drop-Off</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {loading || !biggestDropStep || biggestDropStep.dropOffCount === 0
                ? '0'
                : `-${biggestDropStep.dropOffCount}`}
            </p>
            <p className="text-xs text-rose-500 mt-1 truncate max-w-[150px]">
              {biggestDropStep && biggestDropStep.dropOffCount > 0
                ? `At Step ${biggestDropStep.stepOrder} (${biggestDropStep.dropOffPercent}%)`
                : 'No drop-offs detected'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center">
            <TrendingDown className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Funnel Visualization Section */}
      <div className="bg-card border border-border rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-border">
          <div>
            <h2 className="text-lg font-bold text-foreground">Visual Funnel Progression</h2>
            <p className="text-xs text-muted-foreground">
              Sequential volume at each milestone and step-to-step drop-off analysis.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-muted rounded-full text-foreground">
            {steps.length} Defined Steps
          </span>
        </div>

        {loading ? (
          <div className="py-20 text-center flex flex-col items-center gap-2">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
            <p className="text-sm text-muted-foreground">Calculating progressive cohort intersections...</p>
          </div>
        ) : summary.entrants === 0 ? (
          <div className="py-16 text-center text-muted-foreground flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
              <Filter className="w-6 h-6 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold text-foreground">No entrants recorded in this period</p>
              <p className="text-xs text-muted-foreground mt-1">
                There were no visits or events matching Step 1 within the last {days === 'all' ? 'recording timeframe' : `${days} days`}.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Horizontal Funnel Bar Chart */}
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 10, right: 40, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={140}
                    tick={{ fontSize: 12, fill: 'var(--color-foreground, currentColor)' }}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="p-3 bg-popover border border-border rounded-xl shadow-lg text-xs space-y-1">
                          <p className="font-semibold text-foreground">{d.name}</p>
                          <p className="text-blue-500 font-bold">
                            Count: {d.count.toLocaleString()}
                          </p>
                          <p className="text-muted-foreground">
                            Step Conversion: <span className="text-foreground font-medium">{d.stepConversionPercent}%</span>
                          </p>
                          <p className="text-muted-foreground">
                            Overall Conversion: <span className="text-foreground font-medium">{d.overallConversionPercent}%</span>
                          </p>
                          {d.dropOffCount > 0 && (
                            <p className="text-rose-500 font-medium">
                              Dropped Off: -{d.dropOffCount} ({d.dropOffPercent}%)
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 8, 8, 0]}>
                    {chartData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={STEP_COLORS[index % STEP_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Detailed Funnel Table */}
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-3 px-4">Step #</th>
                    <th className="py-3 px-4">Milestone</th>
                    <th className="py-3 px-4">Rule / Criteria</th>
                    <th className="py-3 px-4 text-right">Cohort Count</th>
                    <th className="py-3 px-4 text-right">Step Conv.</th>
                    <th className="py-3 px-4 text-right">Overall Conv.</th>
                    <th className="py-3 px-4 text-right">Drop-Off</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {steps.map((step, idx) => {
                    const typeLabel = STEP_TYPE_LABELS[step.type] || step.type;
                    let ruleDetail = '—';
                    if (step.type === 'page_view') {
                      ruleDetail = `starts with "${step.path || '/'}"`;
                    } else if (step.type === 'lead_status') {
                      ruleDetail = `status = "${step.status || 'qualified'}"`;
                    } else if (step.type === 'lead_created') {
                      ruleDetail = 'identified lead';
                    } else if (step.type === 'deal_created') {
                      ruleDetail = 'deal created';
                    } else if (step.type === 'deal_won') {
                      ruleDetail = 'closed won';
                    }

                    return (
                      <tr key={idx} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-medium text-foreground">
                          <span
                            className="w-6 h-6 rounded-full text-white text-xs flex items-center justify-center font-bold"
                            style={{ backgroundColor: STEP_COLORS[idx % STEP_COLORS.length] }}
                          >
                            {step.stepOrder}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-foreground">{step.label || typeLabel}</p>
                          <span className="text-[11px] text-muted-foreground">{typeLabel}</span>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-muted-foreground">
                          {ruleDetail}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-foreground">
                          {step.count.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-foreground">
                          {step.stepConversionPercent}%
                        </td>
                        <td className="py-3 px-4 text-right text-muted-foreground">
                          {step.overallConversionPercent}%
                        </td>
                        <td className="py-3 px-4 text-right">
                          {step.dropOffCount > 0 ? (
                            <span className="text-rose-500 font-semibold text-xs">
                              -{step.dropOffCount} ({step.dropOffPercent}%)
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
