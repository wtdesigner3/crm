'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  Play,
  Edit2,
  Trash2,
  Download,
  Plus,
  Loader2,
  Lock,
  Globe,
  Calendar,
  AlertTriangle,
  X,
  Sliders,
  Search,
} from 'lucide-react';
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
import Breadcrumb from '@/components/dashboard/Breadcrumb';

const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#6366f1', '#14b8a6'];

export default function SavedReportsPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('all');

  // Runner Modal State
  const [activeReport, setActiveReport] = useState(null);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [runError, setRunError] = useState(null);

  useEffect(() => {
    fetchSavedReports();
  }, []);

  const fetchSavedReports = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/report-builder/saved');
      const json = await res.json();
      if (json.success) {
        setReports(json.data || []);
      }
    } catch (err) {
      console.error('Failed to load saved reports:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Are you sure you want to delete report "${name}"?`)) return;

    try {
      const res = await fetch(`/api/report-builder/saved/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (res.ok && json.success) {
        setReports(reports.filter((r) => r._id !== id));
      } else {
        alert(json.message || 'Failed to delete report');
      }
    } catch (err) {
      alert('Error deleting report');
    }
  };

  const handleRunReport = async (report) => {
    setActiveReport(report);
    setRunning(true);
    setRunError(null);
    setRunResult(null);

    try {
      const res = await fetch(`/api/report-builder/saved/${report._id}/run`, { method: 'POST' });
      const json = await res.json();
      if (res.ok && json.success) {
        setRunResult(json.data);
      } else {
        setRunError(json.message || 'Failed to run report');
      }
    } catch (err) {
      setRunError('Network error executing report');
    } finally {
      setRunning(false);
    }
  };

  const filteredReports = reports.filter((r) => {
    const matchesSearch =
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.description && r.description.toLowerCase().includes(search.toLowerCase()));
    const matchesEntity = entityFilter === 'all' || r.entity === entityFilter;
    return matchesSearch && matchesEntity;
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto p-4 md:p-8">
      {/* Header & Breadcrumbs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', href: '/dashboard' },
              { label: 'Reports', href: '/dashboard/reports' },
              { label: 'Saved Reports' },
            ]}
          />
          <h1 className="text-2xl font-bold text-foreground mt-2 flex items-center gap-2.5">
            <Bookmark className="w-6 h-6 text-blue-600" />
            Saved Custom Reports
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Manage, re-run, and export saved ad-hoc analytics configurations.
          </p>
        </div>

        <Link
          href="/dashboard/reports/builder"
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          Create New Report
        </Link>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-card border border-border p-4 rounded-2xl shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved reports..."
            className="w-full bg-background border border-border rounded-xl pl-9 pr-3.5 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs text-muted-foreground">Entity:</span>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="bg-background border border-border rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none"
          >
            <option value="all">All Entities</option>
            <option value="deals">Deals</option>
            <option value="tickets">Tickets</option>
            <option value="leads">Leads</option>
            <option value="contacts">Contacts</option>
            <option value="companies">Companies</option>
            <option value="quotes">Quotes</option>
            <option value="invoices">Invoices</option>
            <option value="activities">Activities</option>
          </select>
        </div>
      </div>

      {/* Reports Grid */}
      {loading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mr-2" />
          <span>Loading saved reports...</span>
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="text-center py-16 bg-card border border-border rounded-2xl p-6">
          <Bookmark className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-base font-semibold text-foreground">No saved reports found</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
            {search || entityFilter !== 'all'
              ? 'No reports matched your filters. Try resetting search criteria.'
              : 'Create your first custom report in the Report Builder and save it for rapid execution.'}
          </p>
          <Link
            href="/dashboard/reports/builder"
            className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white shadow-2xs hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Open Report Builder
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredReports.map((report) => (
            <div
              key={report._id}
              className="bg-card border border-border rounded-2xl p-5 shadow-xs flex flex-col justify-between hover:border-blue-500/40 transition-colors group"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    {report.entity}
                  </span>

                  <span
                    className={`flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md ${
                      report.visibility === 'shared'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {report.visibility === 'shared' ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    {report.visibility === 'shared' ? 'Shared' : 'Private'}
                  </span>
                </div>

                <h3 className="font-bold text-base text-foreground tracking-tight group-hover:text-blue-600 transition-colors">
                  {report.name}
                </h3>
                {report.description && (
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{report.description}</p>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-border flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">
                  By {report.createdBy?.name || 'User'}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleRunReport(report)}
                    title="Run report"
                    className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <a
                    href={`/api/report-builder/saved/${report._id}/export`}
                    title="Export CSV"
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <Link
                    href={`/dashboard/reports/builder?load=${report._id}`}
                    title="Edit in builder"
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    onClick={() => handleDelete(report._id, report.name)}
                    title="Delete report"
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-muted transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Report Execution Viewer Modal */}
      {activeReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    {activeReport.entity}
                  </span>
                  <h3 className="font-bold text-lg text-foreground">{activeReport.name}</h3>
                </div>
                {activeReport.description && (
                  <p className="text-xs text-muted-foreground mt-0.5">{activeReport.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`/api/report-builder/saved/${activeReport._id}/export`}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-card hover:bg-muted border border-border text-foreground transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </a>
                <button
                  onClick={() => setActiveReport(null)}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {running ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                  <p className="text-sm font-medium">Executing aggregation pipeline...</p>
                </div>
              ) : runError ? (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{runError}</span>
                </div>
              ) : runResult ? (
                <>
                  {runResult.mixedCurrency && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                      <span>
                        Mixed currencies detected ({runResult.currencies?.join(', ')}). Individual totals cannot
                        be reliably combined into a single sum.
                      </span>
                    </div>
                  )}

                  {/* Chart Display */}
                  <div className="h-[280px] w-full">
                    {runResult.chartType === 'pie' ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={runResult.data}
                            dataKey="value"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            outerRadius={90}
                            innerRadius={45}
                            paddingAngle={2}
                          >
                            {runResult.data.map((_, idx) => (
                              <Cell key={`cell-${idx}`} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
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
                    ) : runResult.chartType === 'line' ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={runResult.data} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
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
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={runResult.data} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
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
                    )}
                  </div>

                  {/* Data Table */}
                  <div className="max-h-[220px] overflow-y-auto rounded-xl border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted text-muted-foreground sticky top-0 uppercase font-semibold">
                        <tr>
                          <th className="p-2.5">Bucket / Group</th>
                          <th className="p-2.5 text-right">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {runResult.data?.map((row, i) => (
                          <tr key={i} className="hover:bg-muted/40 transition-colors">
                            <td className="p-2.5 font-medium text-foreground">{row.label}</td>
                            <td className="p-2.5 text-right font-semibold text-foreground">
                              {typeof row.value === 'number' ? row.value.toLocaleString() : row.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-2">
                    <span>
                      {runResult.truncated ? 'Truncated to top 50 buckets' : `Total buckets: ${runResult.totalBuckets}`}
                    </span>
                    <span className="font-semibold text-foreground">
                      Summary Total:{' '}
                      {runResult.mixedCurrency
                        ? '(Mixed currencies)'
                        : typeof runResult.summary?.total === 'number'
                        ? runResult.summary.total.toLocaleString()
                        : runResult.summary?.total || 0}
                    </span>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
