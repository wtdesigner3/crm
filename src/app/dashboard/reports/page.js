'use client';

import { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import Link from 'next/link';
import {
  BarChart3,
  Calendar,
  TrendingUp,
  Award,
  DollarSign,
  UserCheck,
  Activity as ActivityIcon,
  Phone,
  Mail,
  Video,
  FileText,
  CheckSquare,
  Loader2,
  RefreshCw,
  Receipt,
  Wallet,
  Clock,
  ArrowUpRight,
  CreditCard,
  Building2,
  Package,
  User,
  AlertCircle,
  HelpCircle,
  Filter,
  Sliders,
  Bookmark,
} from 'lucide-react';
import Breadcrumb from '@/components/dashboard/Breadcrumb';

const SOURCE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#64748b', '#ec4899'];
const FUNNEL_COLORS = ['#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8'];
const WIN_LOSS_COLORS = {
  won: '#10b981',
  lost: '#ef4444',
};

const AR_BUCKET_CONFIG = {
  current: { color: '#10b981', bg: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', badge: 'bg-emerald-500/10 text-emerald-600', risk: 'Healthy' },
  '1-30': { color: '#f59e0b', bg: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', badge: 'bg-amber-500/10 text-amber-600', risk: 'Low Risk' },
  '31-60': { color: '#f97316', bg: 'bg-orange-500', text: 'text-orange-600 dark:text-orange-400', badge: 'bg-orange-500/10 text-orange-600', risk: 'Moderate' },
  '61-90': { color: '#f43f5e', bg: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', badge: 'bg-rose-500/10 text-rose-600', risk: 'High Risk' },
  '90+': { color: '#dc2626', bg: 'bg-red-600', text: 'text-red-600 dark:text-red-400', badge: 'bg-red-500/10 text-red-600', risk: 'Critical' },
};

const ACTIVITY_ICONS = {
  call: Phone,
  email: Mail,
  meeting: Video,
  note: FileText,
  task: CheckSquare,
};

export default function ReportsPage() {
  const [days, setDays] = useState('90');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [funnels, setFunnels] = useState([]);

  useEffect(() => {
    setMounted(true);
    fetchFunnels();
  }, []);

  const fetchFunnels = async () => {
    try {
      const res = await fetch('/api/funnels');
      const json = await res.json();
      if (json.success) {
        setFunnels(json.data || []);
      }
    } catch (err) {
      console.error('Failed to load conversion funnels:', err);
    }
  };

  const fetchReports = async (selectedDays) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/reports?days=${selectedDays}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (err) {
      console.error('Failed to load reports:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports(days);
  }, [days]);

  if (!mounted) {
    return (
      <div className="p-8 space-y-6 max-w-7xl mx-auto">
        <div className="h-8 w-48 bg-muted animate-pulse rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-muted animate-pulse rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const {
    leadsBySource = [],
    leadsByStatus = { funnel: [], unqualified: { count: 0 }, totalLeads: 0 },
    dealsByStage = [],
    totalPipelineValue = 0,
    totalDealsCount = 0,
    winLossRate = {
      wonCount: 0,
      lostCount: 0,
      terminalCount: 0,
      winCountPercent: 0,
      lossCountPercent: 0,
      wonValue: 0,
      lostValue: 0,
      terminalValue: 0,
      winValuePercent: 0,
      lossValuePercent: 0,
    },
    activityVolume = [],
    totalActivityVolume = 0,
    revenue = null,
  } = data || {};

  const revenueOverview = revenue?.overview || {
    totalInvoiced: 0,
    invoicedCount: 0,
    totalCollected: 0,
    collectedCount: 0,
    outstandingReceivables: 0,
    unpaidInvoiceCount: 0,
  };

  const revenueOverTime = revenue?.revenueOverTime || [];
  const arAging = revenue?.arAging || {
    asOf: new Date().toISOString(),
    totalOutstanding: 0,
    totalInvoices: 0,
    buckets: [],
  };
  const revenueByProduct = revenue?.revenueByProduct || [];
  const revenueByCategory = revenue?.revenueByCategory || [];
  const topCustomers = revenue?.topCustomers || [];

  const totalSourceLeads = leadsBySource.reduce((sum, item) => sum + item.count, 0);

  const winLossCountPieData = [
    { name: 'Won Deals', value: winLossRate.wonCount, color: WIN_LOSS_COLORS.won },
    { name: 'Lost Deals', value: winLossRate.lostCount, color: WIN_LOSS_COLORS.lost },
  ].filter((d) => d.value > 0);

  const winLossValuePieData = [
    { name: 'Won Value ($)', value: winLossRate.wonValue, color: WIN_LOSS_COLORS.won },
    { name: 'Lost Value ($)', value: winLossRate.lostValue, color: WIN_LOSS_COLORS.lost },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-8 max-w-7xl mx-auto p-4 md:p-8">
      {/* Breadcrumbs */}
      <Breadcrumb items={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Reports' }]} />

      {/* Header & Date Range Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border rounded-2xl p-6 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 flex items-center justify-center font-bold">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Executive Analytics & Reports</h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Real-time MongoDB aggregation metrics across sales pipeline, lead conversion, and team activities.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href="/dashboard/reports/builder"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors"
          >
            <Sliders className="w-3.5 h-3.5" />
            Report Builder
          </Link>

          <Link
            href="/dashboard/reports/saved"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-background border border-border hover:bg-muted text-foreground text-xs font-semibold shadow-2xs transition-colors"
          >
            <Bookmark className="w-3.5 h-3.5 text-muted-foreground" />
            Saved Reports
          </Link>

          <div className="flex items-center gap-2 bg-background border border-border px-3 py-1.5 rounded-xl shadow-2xs text-xs font-medium text-foreground">
            <Calendar className="w-4 h-4 text-muted-foreground" />
            <span>Range:</span>
            <select
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="bg-transparent border-none focus:outline-none text-foreground font-semibold cursor-pointer"
            >
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
              <option value="180">Last 180 Days</option>
              <option value="365">Last 1 Year</option>
              <option value="all">All Time</option>
            </select>
          </div>

          <button
            onClick={() => fetchReports(days)}
            disabled={loading}
            className="p-2 border border-border hover:bg-muted text-muted-foreground hover:text-foreground rounded-xl transition-colors"
            title="Refresh Reports"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Top KPI Callout Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Win Rate (Count)</p>
            <p className="text-2xl font-bold text-foreground mt-1">{winLossRate.winCountPercent}%</p>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1 font-medium">
              <Award className="w-3.5 h-3.5" />
              <span>{winLossRate.wonCount} won / {winLossRate.terminalCount} closed deals</span>
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Pipeline Volume</p>
            <p className="text-2xl font-bold text-foreground mt-1">${totalPipelineValue.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground mt-1 font-medium">
              {totalDealsCount} active deals in pipeline
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Leads</p>
            <p className="text-2xl font-bold text-foreground mt-1">{leadsByStatus.totalLeads}</p>
            <p className="text-xs text-muted-foreground mt-1 font-medium">
              {leadsByStatus.funnel.find((f) => f.status === 'converted')?.count || 0} converted to customers
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
            <UserCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Activity Velocity</p>
            <p className="text-2xl font-bold text-foreground mt-1">{totalActivityVolume}</p>
            <p className="text-xs text-muted-foreground mt-1 font-medium">Actions logged (last 30 days)</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center font-bold">
            <ActivityIcon className="w-6 h-6" />
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="py-20 text-center">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Running aggregation pipelines across database collections...</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* ========================================================= */}
          {/* REPORT 1: LEADS BY SOURCE */}
          {/* ========================================================= */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div>
                <h2 className="text-lg font-bold text-foreground">1. Leads by Acquisition Source</h2>
                <p className="text-xs text-muted-foreground">Distribution of customer leads by originating marketing channel.</p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-muted rounded-full text-foreground">
                Total: {totalSourceLeads} Leads
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-center">
              {/* Chart */}
              <div className="lg:col-span-6 h-72 w-full">
                {leadsBySource.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                    No lead source data available
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={leadsBySource}
                        dataKey="count"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={3}
                      >
                        {leadsBySource.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={SOURCE_COLORS[index % SOURCE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val, name) => [`${val} leads`, name]}
                        contentStyle={{
                          backgroundColor: 'var(--color-popover, #1e293b)',
                          borderColor: 'var(--color-border, #334155)',
                          borderRadius: '8px',
                          color: '#fff',
                        }}
                      />
                      <Legend verticalAlign="bottom" height={36} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Table */}
              <div className="lg:col-span-6">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4">Channel / Source</th>
                        <th className="py-2.5 px-4 text-right">Lead Count</th>
                        <th className="py-2.5 px-4 text-right">Share (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {leadsBySource.map((item, idx) => {
                        const pct = totalSourceLeads > 0 ? ((item.count / totalSourceLeads) * 100).toFixed(1) : 0;
                        return (
                          <tr key={item.source} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-4 flex items-center gap-2 font-medium text-foreground">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: SOURCE_COLORS[idx % SOURCE_COLORS.length] }}
                              />
                              <span>{item.label}</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-foreground">{item.count}</td>
                            <td className="py-2.5 px-4 text-right text-muted-foreground">{pct}%</td>
                          </tr>
                        );
                      })}
                      {leadsBySource.length === 0 && (
                        <tr>
                          <td colSpan={3} className="py-4 text-center text-sm text-muted-foreground">
                            No leads recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* REPORT 2: LEADS BY STATUS (FUNNEL VIEW) */}
          {/* ========================================================= */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div>
                <h2 className="text-lg font-bold text-foreground">2. Lead Qualification Funnel</h2>
                <p className="text-xs text-muted-foreground">
                  Step-by-step conversion pipeline from New Inbound to Converted Customer.
                </p>
              </div>
              <span className="text-xs font-medium px-2.5 py-1 bg-amber-500/10 text-amber-600 rounded-full">
                Unqualified: {leadsByStatus.unqualified?.count || 0}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-center">
              {/* Funnel Chart */}
              <div className="lg:col-span-6 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={leadsByStatus.funnel}
                    layout="vertical"
                    margin={{ top: 10, right: 30, left: 40, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis dataKey="label" type="category" width={90} tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(val) => [`${val} leads`, 'Count']}
                      contentStyle={{
                        backgroundColor: 'var(--color-popover, #1e293b)',
                        borderColor: 'var(--color-border, #334155)',
                        borderRadius: '8px',
                        color: '#fff',
                      }}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                      {leadsByStatus.funnel.map((entry, index) => (
                        <Cell key={`funnel-${index}`} fill={FUNNEL_COLORS[index % FUNNEL_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Funnel Table */}
              <div className="lg:col-span-6">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4">Funnel Stage</th>
                        <th className="py-2.5 px-4 text-right">Lead Count</th>
                        <th className="py-2.5 px-4 text-right">Conversion Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {leadsByStatus.funnel.map((stage, idx) => {
                        const pct =
                          leadsByStatus.totalLeads > 0
                            ? ((stage.count / leadsByStatus.totalLeads) * 100).toFixed(1)
                            : 0;
                        return (
                          <tr key={stage.status} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-4 flex items-center gap-2 font-medium text-foreground">
                              <span className="w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-600 text-xs flex items-center justify-center font-bold">
                                {idx + 1}
                              </span>
                              <span>{stage.label}</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-foreground">{stage.count}</td>
                            <td className="py-2.5 px-4 text-right text-muted-foreground">{pct}%</td>
                          </tr>
                        );
                      })}
                      {/* Unqualified row */}
                      <tr className="bg-muted/20 text-muted-foreground italic">
                        <td className="py-2.5 px-4">Unqualified (Dropped)</td>
                        <td className="py-2.5 px-4 text-right">{leadsByStatus.unqualified?.count || 0}</td>
                        <td className="py-2.5 px-4 text-right">
                          {leadsByStatus.totalLeads > 0
                            ? (((leadsByStatus.unqualified?.count || 0) / leadsByStatus.totalLeads) * 100).toFixed(1)
                            : 0}
                          %
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* REPORT 2b: WEBSITE & CRM CONVERSION FUNNELS */}
          {/* ========================================================= */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <Filter className="w-5 h-5 text-blue-500" />
                  Website Conversion Funnels
                </h2>
                <p className="text-xs text-muted-foreground">
                  Multi-stage funnels tracking visitor progression from page view to closed-won deal.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard/settings/funnels"
                  className="text-xs font-semibold px-3 py-1.5 bg-muted hover:bg-muted/80 rounded-lg text-foreground transition-colors flex items-center gap-1.5 border border-border"
                >
                  Manage Funnels
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="mt-5">
              {funnels.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  <p>No conversion funnels configured yet.</p>
                  <Link
                    href="/dashboard/settings/funnels"
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline mt-1.5 inline-block font-medium"
                  >
                    Configure your first conversion funnel in Settings →
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {funnels.map((fn) => (
                    <div
                      key={fn._id}
                      className="p-4 rounded-xl border border-border bg-muted/20 hover:border-blue-500/30 transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-semibold text-sm text-foreground truncate">{fn.name}</h3>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 font-semibold shrink-0">
                            {fn.steps?.length || 0} Steps
                          </span>
                        </div>
                        {fn.description && (
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                            {fn.description}
                          </p>
                        )}
                        <div className="mt-3 flex items-center gap-1 text-[11px] text-muted-foreground flex-wrap">
                          {fn.steps?.slice(0, 3).map((st, i) => (
                            <span key={i} className="bg-muted px-1.5 py-0.5 rounded text-foreground border border-border">
                              {st.label || (st.type === 'page_view' ? st.path : st.type.replace('_', ' '))}
                            </span>
                          ))}
                          {fn.steps?.length > 3 && (
                            <span className="text-[10px] text-muted-foreground">+{fn.steps.length - 3} more</span>
                          )}
                        </div>
                      </div>
                      <div className="mt-4 pt-3 border-t border-border flex items-center justify-between">
                        <span className="text-[11px] text-muted-foreground truncate max-w-[140px]">
                          {fn.siteId?.name || (fn.siteId ? 'Linked Site' : 'Global')}
                        </span>
                        <Link
                          href={`/dashboard/reports/funnels/${fn._id}`}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 flex items-center gap-1 hover:underline"
                        >
                          View Funnel
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ========================================================= */}
          {/* REPORT 3: DEALS BY PIPELINE STAGE */}
          {/* ========================================================= */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div>
                <h2 className="text-lg font-bold text-foreground">3. Deals & Revenue by Pipeline Stage</h2>
                <p className="text-xs text-muted-foreground">
                  Dynamic progression across pipeline stages with volume count and monetary value ($).
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-500/10 text-emerald-600 rounded-full">
                Total: ${totalPipelineValue.toLocaleString()} ({totalDealsCount} Deals)
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-center">
              {/* Stage Bar Chart */}
              <div className="lg:col-span-6 h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dealsByStage} margin={{ top: 20, right: 30, left: 20, bottom: 50 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis
                      dataKey="name"
                      interval={0}
                      angle={-30}
                      textAnchor="end"
                      tick={{ fontSize: 11 }}
                      height={60}
                    />
                    <YAxis yAxisId="left" allowDecimals={false} orientation="left" stroke="#3b82f6" />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      stroke="#10b981"
                      tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                    />
                    <Tooltip
                      formatter={(val, name) => [
                        name === 'Total Value ($)' ? `$${val.toLocaleString()}` : `${val} deals`,
                        name,
                      ]}
                      contentStyle={{
                        backgroundColor: 'var(--color-popover, #1e293b)',
                        borderColor: 'var(--color-border, #334155)',
                        borderRadius: '8px',
                        color: '#fff',
                      }}
                    />
                    <Legend verticalAlign="top" height={36} />
                    <Bar yAxisId="left" dataKey="dealCount" name="Deal Count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="totalValue" name="Total Value ($)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Stage Table */}
              <div className="lg:col-span-6">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4">Stage Name</th>
                        <th className="py-2.5 px-3 text-center">Prob.</th>
                        <th className="py-2.5 px-4 text-right">Deals</th>
                        <th className="py-2.5 px-4 text-right">Total Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {dealsByStage.map((stage) => (
                        <tr key={stage.stageId} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-4 font-medium text-foreground flex items-center gap-2">
                            <span>{stage.name}</span>
                            {stage.isWon && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-emerald-500/10 text-emerald-600 rounded-md font-semibold">
                                Won
                              </span>
                            )}
                            {stage.isLost && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-rose-500/10 text-rose-600 rounded-md font-semibold">
                                Lost
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center text-xs text-muted-foreground">{stage.probability}%</td>
                          <td className="py-2.5 px-4 text-right font-semibold text-foreground">{stage.dealCount}</td>
                          <td className="py-2.5 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                            ${stage.totalValue.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* REPORT 4: WIN / LOSS RATE */}
          {/* ========================================================= */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div>
                <h2 className="text-lg font-bold text-foreground">4. Terminal Win / Loss Performance</h2>
                <p className="text-xs text-muted-foreground">
                  Outcome analysis of deals closed within range (filtered precisely by <code className="text-blue-500 font-mono">closedAt</code>).
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-muted rounded-full text-foreground">
                {winLossRate.terminalCount} Closed Deals (${winLossRate.terminalValue.toLocaleString()})
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-center">
              {/* Donut Comparison */}
              <div className="lg:col-span-6 grid grid-cols-2 gap-2 h-64">
                <div className="h-full flex flex-col items-center">
                  <p className="text-xs font-semibold text-muted-foreground mb-1">By Deal Count</p>
                  <ResponsiveContainer width="100%" height="90%">
                    <PieChart>
                      <Pie
                        data={winLossCountPieData}
                        dataKey="value"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={65}
                        paddingAngle={4}
                      >
                        {winLossCountPieData.map((entry, idx) => (
                          <Cell key={`win-loss-count-${idx}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val, name) => [`${val} deals`, name]} />
                    </PieChart>
                  </ResponsiveContainer>
                  <p className="text-xs font-bold text-emerald-600 mt-[-10px]">{winLossRate.winCountPercent}% Won</p>
                </div>

                <div className="h-full flex flex-col items-center">
                  <p className="text-xs font-semibold text-muted-foreground mb-1">By Dollar Value ($)</p>
                  <ResponsiveContainer width="100%" height="90%">
                    <PieChart>
                      <Pie
                        data={winLossValuePieData}
                        dataKey="value"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={65}
                        paddingAngle={4}
                      >
                        {winLossValuePieData.map((entry, idx) => (
                          <Cell key={`win-loss-val-${idx}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val, name) => [`$${val.toLocaleString()}`, name]} />
                    </PieChart>
                  </ResponsiveContainer>
                  <p className="text-xs font-bold text-emerald-600 mt-[-10px]">{winLossRate.winValuePercent}% Value Won</p>
                </div>
              </div>

              {/* Summary Table */}
              <div className="lg:col-span-6">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4">Metric Dimension</th>
                        <th className="py-2.5 px-4 text-right">Closed Won</th>
                        <th className="py-2.5 px-4 text-right">Closed Lost</th>
                        <th className="py-2.5 px-4 text-right font-bold">Win Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-medium text-foreground">Deal Volume (Count)</td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-600">
                          {winLossRate.wonCount}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-rose-600">
                          {winLossRate.lostCount}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600 text-base">
                          {winLossRate.winCountPercent}%
                        </td>
                      </tr>
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-medium text-foreground">Monetary Value ($)</td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-600">
                          ${winLossRate.wonValue.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-rose-600">
                          ${winLossRate.lostValue.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600 text-base">
                          {winLossRate.winValuePercent}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* REPORT 5: ACTIVITY VOLUME (LAST 30 DAYS) */}
          {/* ========================================================= */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div>
                <h2 className="text-lg font-bold text-foreground">5. Customer Activity & Engagement Volume</h2>
                <p className="text-xs text-muted-foreground">
                  Interaction metrics logged per activity type over the rolling 30-day window.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-purple-500/10 text-purple-600 rounded-full">
                Total: {totalActivityVolume} Activities
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-center">
              {/* Activity Bar Chart */}
              <div className="lg:col-span-6 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activityVolume} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip
                      formatter={(val) => [`${val} logged`, 'Volume']}
                      contentStyle={{
                        backgroundColor: 'var(--color-popover, #1e293b)',
                        borderColor: 'var(--color-border, #334155)',
                        borderRadius: '8px',
                        color: '#fff',
                      }}
                    />
                    <Bar dataKey="count" fill="#8b5cf6" radius={[6, 6, 0, 0]}>
                      {activityVolume.map((entry, index) => (
                        <Cell
                          key={`act-${index}`}
                          fill={['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'][index % 5]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Activity Breakdown Table */}
              <div className="lg:col-span-6">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-4">Activity Channel</th>
                        <th className="py-2.5 px-4 text-right">Logged (30d)</th>
                        <th className="py-2.5 px-4 text-right">Share (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {activityVolume.map((item) => {
                        const IconComponent = ACTIVITY_ICONS[item.type] || ActivityIcon;
                        const pct =
                          totalActivityVolume > 0 ? ((item.count / totalActivityVolume) * 100).toFixed(1) : 0;
                        return (
                          <tr key={item.type} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-4 flex items-center gap-2 font-medium text-foreground">
                              <IconComponent className="w-4 h-4 text-muted-foreground" />
                              <span>{item.label}</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-foreground">{item.count}</td>
                            <td className="py-2.5 px-4 text-right text-muted-foreground">{pct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* SECTION 6: REVENUE & FINANCIAL ANALYTICS (PHASE 9)        */}
          {/* ========================================================= */}
          <div className="pt-6 border-t border-border/80">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-emerald-600/10 text-emerald-600 flex items-center justify-center font-bold">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-foreground tracking-tight">Revenue & Billing Analytics</h2>
                <p className="text-xs text-muted-foreground">
                  Cash vs. accrual performance, aging accounts receivable, and top revenue drivers.
                </p>
              </div>
            </div>

            {/* 6.1: REVENUE OVERVIEW & CASH VS ACCRUAL (GROUP A) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
              {/* Accrual Card */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-xs relative overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2.5 py-0.5 rounded-full">
                      Accrual Basis
                    </span>
                    <span className="text-[11px] text-muted-foreground font-medium">
                      {days === 'all' ? 'All Time' : `Last ${days} Days`}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-muted-foreground">Total Invoiced</p>
                  <p className="text-2xl font-bold text-foreground mt-1">
                    ${revenueOverview.totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{revenueOverview.invoicedCount} invoices issued</span>
                  <span className="text-[11px] text-blue-600 dark:text-blue-400">By Issue Date</span>
                </div>
              </div>

              {/* Cash Card */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-xs relative overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full">
                      Cash Basis
                    </span>
                    <span className="text-[11px] text-muted-foreground font-medium">
                      {days === 'all' ? 'All Time' : `Last ${days} Days`}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-muted-foreground">Total Collected</p>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    ${revenueOverview.totalCollected.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{revenueOverview.collectedCount} payments recorded</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">By Settlement Date</span>
                </div>
              </div>

              {/* Point-in-Time Receivables Card */}
              <div className="bg-card border border-border rounded-2xl p-5 shadow-xs relative overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full">
                      Point-in-Time
                    </span>
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                      <Clock className="w-3 h-3" /> As of Today
                    </span>
                  </div>
                  <p className="text-xs font-medium text-muted-foreground">Outstanding Receivables</p>
                  <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                    ${revenueOverview.outstandingReceivables.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{revenueOverview.unpaidInvoiceCount} active unpaid invoices</span>
                  <span className="text-[11px] text-muted-foreground">Sent / Overdue</span>
                </div>
              </div>
            </div>

            {/* 6.2: REVENUE OVER TIME (GROUP A CHART) */}
            <div className="bg-card border border-border rounded-2xl p-6 shadow-xs mb-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-border">
                <div>
                  <h3 className="text-base font-bold text-foreground">Revenue Over Time (Accrual vs. Cash)</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Comparison between invoiced revenue (recognized on issue date) and actual cash received (settlement date).
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="flex items-center gap-1.5 font-medium">
                    <span className="w-3 h-3 rounded-xs bg-blue-500" />
                    <span>Invoiced (Accrual)</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-medium">
                    <span className="w-3 h-3 rounded-xs bg-emerald-500" />
                    <span>Collected (Cash)</span>
                  </div>
                </div>
              </div>

              <div className="h-80 w-full mt-6">
                {revenueOverTime.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-muted-foreground text-sm">
                    <Receipt className="w-8 h-8 mb-2 opacity-40" />
                    <p>No revenue or payment transactions in the selected date range.</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={revenueOverTime} margin={{ top: 20, right: 30, left: 20, bottom: 25 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11 }}
                        angle={revenueOverTime.length > 10 ? -30 : 0}
                        textAnchor={revenueOverTime.length > 10 ? 'end' : 'middle'}
                        height={40}
                      />
                      <YAxis
                        tickFormatter={(v) => `$${v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v}`}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        formatter={(val, name) => [`$${Number(val).toLocaleString()}`, name]}
                        labelFormatter={(label) => `Period: ${label}`}
                        contentStyle={{
                          backgroundColor: 'var(--color-popover, #1e293b)',
                          borderColor: 'var(--color-border, #334155)',
                          borderRadius: '8px',
                          color: '#fff',
                        }}
                      />
                      <Legend verticalAlign="top" height={36} />
                      <Bar dataKey="invoiced" name="Invoiced (Accrual)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="collected" name="Collected (Cash)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 6.3: ACCOUNTS RECEIVABLE AGING (GROUP B) */}
            <div className="bg-card border border-border rounded-2xl p-6 shadow-xs mb-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-foreground">Accounts Receivable (AR) Aging</h3>
                    <span className="text-[11px] font-semibold bg-amber-500/10 text-amber-600 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Point-in-Time
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Overdue balances relative to invoice due dates. Only includes active sent, partially paid, and overdue invoices (excludes draft, paid, and void).
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs text-muted-foreground">Total Open AR</p>
                  <p className="text-lg font-bold text-foreground">
                    ${arAging.totalOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
              </div>

              {/* Overdue Distribution Visual Bar */}
              {arAging.totalOutstanding > 0 && (
                <div className="mt-5 mb-6">
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5 font-medium">
                    <span>Aging Distribution</span>
                    <span>{arAging.totalInvoices} unpaid invoices</span>
                  </div>
                  <div className="h-3 w-full bg-muted rounded-full overflow-hidden flex">
                    {arAging.buckets.map((b) => {
                      if (b.percentShare <= 0) return null;
                      const cfg = AR_BUCKET_CONFIG[b.key] || AR_BUCKET_CONFIG.current;
                      return (
                        <div
                          key={b.key}
                          className={`${cfg.bg} transition-all duration-300`}
                          style={{ width: `${b.percentShare}%` }}
                          title={`${b.label}: $${b.totalValue.toLocaleString()} (${b.percentShare}%)`}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Detailed AR Aging Table */}
              <div className="overflow-x-auto rounded-xl border border-border mt-4">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4">Aging Bracket</th>
                      <th className="py-2.5 px-3 text-center">Risk Tier</th>
                      <th className="py-2.5 px-4 text-right">Invoices</th>
                      <th className="py-2.5 px-4 text-right">Outstanding ($)</th>
                      <th className="py-2.5 px-4 text-right">Share of AR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {arAging.buckets.map((b) => {
                      const cfg = AR_BUCKET_CONFIG[b.key] || AR_BUCKET_CONFIG.current;
                      return (
                        <tr key={b.key} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span className={`w-2.5 h-2.5 rounded-full ${cfg.bg}`} />
                              <div>
                                <span className="font-semibold text-foreground">{b.label}</span>
                                <span className="text-xs text-muted-foreground ml-2">({b.sublabel})</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${cfg.badge}`}>
                              {cfg.risk}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-foreground">
                            {b.count}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-foreground">
                            ${b.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${cfg.bg}`}
                                  style={{ width: `${Math.min(100, b.percentShare)}%` }}
                                />
                              </div>
                              <span className="text-xs font-medium text-muted-foreground w-10 text-right">
                                {b.percentShare}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/30 font-bold border-t border-border text-foreground">
                    <tr>
                      <td className="py-3 px-4">Total Accounts Receivable</td>
                      <td className="py-3 px-3 text-center">—</td>
                      <td className="py-3 px-4 text-right">{arAging.totalInvoices}</td>
                      <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 font-bold">
                        ${arAging.totalOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right">100.0%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* 6.4 & 6.5: REVENUE BREAKDOWNS (GROUP C) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
              {/* Product / Item Breakdown */}
              <div className="bg-card border border-border rounded-2xl p-6 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-4 border-b border-border">
                    <div>
                      <h3 className="text-base font-bold text-foreground">Revenue by Product / Item</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Top revenue-generating catalog products and custom services in range.
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 bg-muted rounded-full text-foreground">
                      Top {revenueByProduct.length} Items
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border mt-4">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                        <tr>
                          <th className="py-2.5 px-4">Item / Product</th>
                          <th className="py-2.5 px-3">Category</th>
                          <th className="py-2.5 px-3 text-right">Qty</th>
                          <th className="py-2.5 px-4 text-right">Revenue ($)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {revenueByProduct.map((item, idx) => (
                          <tr key={`${item._id || item.name}-${idx}`} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-2">
                                <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                <div>
                                  <p className="font-semibold text-foreground leading-snug">{item.name}</p>
                                  {item.sku ? (
                                    <span className="text-[10px] text-muted-foreground font-mono">
                                      SKU: {item.sku}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                                      Custom Item
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-md">
                                {item.category}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium text-foreground">
                              {item.quantitySold}
                            </td>
                            <td className="py-2.5 px-4 text-right font-bold text-foreground">
                              ${item.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        ))}
                        {revenueByProduct.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                              No product revenue recorded in selected range.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Category summary tags */}
                {revenueByCategory.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground font-medium mr-1">Categories:</span>
                    {revenueByCategory.map((cat) => (
                      <span
                        key={cat.category}
                        className="text-xs bg-muted/60 text-foreground px-2 py-1 rounded-md flex items-center gap-1.5"
                      >
                        <span className="font-semibold">{cat.category}:</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">${cat.totalRevenue.toLocaleString()}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Customers Breakdown */}
              <div className="bg-card border border-border rounded-2xl p-6 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-4 border-b border-border">
                    <div>
                      <h3 className="text-base font-bold text-foreground">Top Customers by Revenue</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Highest value customer accounts and direct contacts by total invoiced volume.
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 bg-blue-500/10 text-blue-600 rounded-full">
                      Top {topCustomers.length} Accounts
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border mt-4">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                        <tr>
                          <th className="py-2.5 px-3 text-center">#</th>
                          <th className="py-2.5 px-4">Customer Account</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3 text-right">Invoices</th>
                          <th className="py-2.5 px-4 text-right">Invoiced ($)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {topCustomers.map((cust, idx) => (
                          <tr key={`${cust.id || 'del'}-${idx}`} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-3 text-center text-xs font-bold text-muted-foreground">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-2">
                                {cust.type === 'company' ? (
                                  <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                                ) : (
                                  <User className="w-4 h-4 text-muted-foreground shrink-0" />
                                )}
                                <div>
                                  {cust.name === '(Deleted customer)' ? (
                                    <span className="text-muted-foreground italic flex items-center gap-1 font-medium">
                                      <AlertCircle className="w-3 h-3 text-muted-foreground" />
                                      (Deleted customer)
                                    </span>
                                  ) : (
                                    <Link
                                      href={cust.href}
                                      className="text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 font-semibold group"
                                      title="View 360 Profile"
                                    >
                                      <span>{cust.name}</span>
                                      <ArrowUpRight className="w-3 h-3 opacity-60 group-hover:opacity-100 transition-opacity" />
                                    </Link>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                                {cust.type}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium text-foreground">
                              {cust.invoiceCount}
                            </td>
                            <td className="py-2.5 px-4 text-right font-bold text-foreground">
                              ${cust.totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        ))}
                        {topCustomers.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                              No customer invoice volume recorded in selected range.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-border text-xs text-muted-foreground flex items-center justify-between">
                  <span>Links connect directly to Customer 360 profile views.</span>
                  <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Accrual Invoiced</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
