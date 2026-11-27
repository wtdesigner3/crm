'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  History,
  Shield,
  Filter,
  RotateCcw,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  User,
  Monitor,
  Calendar,
  AlertCircle,
} from 'lucide-react';

const ENTITY_OPTIONS = [
  { value: '', label: 'All Entities' },
  { value: 'User', label: 'User' },
  { value: 'Role', label: 'Role' },
  { value: 'Deal', label: 'Deal' },
  { value: 'InvoicePayment', label: 'Invoice Payment' },
  { value: 'Workflow', label: 'Workflow' },
  { value: 'CustomField', label: 'Custom Field' },
];

const ACTION_OPTIONS = [
  { value: '', label: 'All Actions' },
  { value: 'create', label: 'Create' },
  { value: 'update', label: 'Update' },
  { value: 'delete', label: 'Delete' },
];

function getEntityLink(entityType, entityId) {
  if (!entityType || !entityId) return null;
  const lower = entityType.toLowerCase();
  if (lower === 'user') return `/dashboard/users`;
  if (lower === 'role') return `/dashboard/roles`;
  if (lower === 'deal') return `/dashboard/deals`;
  if (lower === 'workflow') return `/dashboard/settings/workflows`;
  if (lower.includes('customfield') || lower === 'custom-field') return `/dashboard/settings/custom-fields`;
  if (lower === 'invoicepayment' || lower === 'invoice') return `/dashboard/invoices`;
  return null;
}

function formatValue(val) {
  if (val === null || val === undefined) return <span className="text-muted-foreground italic">null</span>;
  if (typeof val === 'boolean') return <span className="font-mono text-purple-600 dark:text-purple-400">{val ? 'true' : 'false'}</span>;
  if (typeof val === 'object') {
    const str = JSON.stringify(val);
    return <span className="font-mono text-xs">{str.length > 50 ? str.slice(0, 50) + '...' : str}</span>;
  }
  const str = String(val);
  return <span className="font-medium text-foreground">{str.length > 60 ? str.slice(0, 60) + '...' : str}</span>;
}

function ActionBadge({ action }) {
  switch (action) {
    case 'create':
      return (
        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-semibold uppercase text-[10px] tracking-wide">
          Create
        </Badge>
      );
    case 'update':
      return (
        <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20 font-semibold uppercase text-[10px] tracking-wide">
          Update
        </Badge>
      );
    case 'delete':
      return (
        <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/20 font-semibold uppercase text-[10px] tracking-wide">
          Delete
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="font-semibold uppercase text-[10px] tracking-wide">
          {action}
        </Badge>
      );
  }
}

export default function AuditLogPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('audit.view');

  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & Pagination
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [userId, setUserId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });

  // Expanded row state for update diffs
  const [expandedRows, setExpandedRows] = useState(new Set());

  const toggleRow = (id) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Fetch users for filter dropdown
  useEffect(() => {
    async function fetchUsers() {
      try {
        const res = await fetch('/api/user');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            setUsers(json.data);
          }
        }
      } catch (e) {
        // Users fetch is optional for filter dropdown
      }
    }
    if (canView) {
      fetchUsers();
    }
  }, [canView]);

  const fetchLogs = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams();
      params.set('page', page.toString());
      params.set('limit', limit.toString());
      if (entityType) params.set('entityType', entityType);
      if (action) params.set('action', action);
      if (userId) params.set('userId', userId);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.message || `Error fetching audit logs (${res.status})`);
      }
      const json = await res.json();
      if (json.success) {
        setLogs(json.data || []);
        if (json.pagination) {
          setPagination(json.pagination);
        }
      } else {
        throw new Error(json.message || 'Failed to load audit logs');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [canView, page, limit, entityType, action, userId, startDate, endDate]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      if (!canView) return;
      try {
        const params = new URLSearchParams();
        params.set('page', page.toString());
        params.set('limit', limit.toString());
        if (entityType) params.set('entityType', entityType);
        if (action) params.set('action', action);
        if (userId) params.set('userId', userId);
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);

        const res = await fetch(`/api/audit-logs?${params.toString()}`);
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.message || `Error fetching audit logs (${res.status})`);
        }
        const json = await res.json();
        if (!ignore) {
          if (json.success) {
            setLogs(json.data || []);
            if (json.pagination) {
              setPagination(json.pagination);
            }
          } else {
            throw new Error(json.message || 'Failed to load audit logs');
          }
        }
      } catch (err) {
        if (!ignore) setError(err.message);
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [canView, page, limit, entityType, action, userId, startDate, endDate]);

  const handleResetFilters = () => {
    setEntityType('');
    setAction('');
    setUserId('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  if (!canView) {
    return (
      <div className="space-y-6">
        <Breadcrumb
          title="Audit Log"
          subtitle="System & Security Audit Trail"
          crumbs={[{ label: 'Settings', href: '/dashboard/settings' }, { label: 'Audit Log' }]}
        />
        <div className="flex flex-col items-center justify-center p-12 text-center bg-card rounded-xl border border-border">
          <Shield className="w-12 h-12 text-rose-500 mb-4" />
          <h2 className="text-xl font-semibold text-foreground">Access Denied</h2>
          <p className="text-muted-foreground mt-2 max-w-md">
            You do not have permission to view the audit log. Please contact your system administrator if you require access.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Breadcrumb
        title="Audit Log"
        subtitle="Track security events, data mutations, and administrative activities"
        crumbs={[{ label: 'Settings', href: '/dashboard/settings' }, { label: 'Audit Log' }]}
      />

      {/* Filter Toolbar */}
      <Card className="border border-border/80 shadow-xs">
        <CardContent className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Entity Type Filter */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                Entity Type
              </label>
              <select
                className="w-full text-sm border border-input rounded-md px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value);
                  setPage(1);
                }}
              >
                {ENTITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Action Filter */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                Action
              </label>
              <select
                className="w-full text-sm border border-input rounded-md px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                value={action}
                onChange={(e) => {
                  setAction(e.target.value);
                  setPage(1);
                }}
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Actor / User Filter */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                Actor
              </label>
              <select
                className="w-full text-sm border border-input rounded-md px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                value={userId}
                onChange={(e) => {
                  setUserId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Actors</option>
                {users.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.name || u.email}
                  </option>
                ))}
              </select>
            </div>

            {/* Start Date */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                From Date
              </label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="text-sm"
              />
            </div>

            {/* End Date */}
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
                To Date
              </label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/50 text-sm">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
                className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={fetchLogs}
                disabled={loading}
                className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Rows per page:</span>
              <select
                className="text-xs border border-input rounded px-2 py-1 bg-background text-foreground"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error state */}
      {error && (
        <div className="flex items-center gap-3 p-4 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-600 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Audit Log Table */}
      <Card className="border border-border/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 border-b border-border text-xs uppercase font-semibold text-muted-foreground tracking-wider">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Entity</th>
                <th className="py-3 px-4">Changes / Details</th>
                <th className="py-3 px-4">Client Info</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-primary" />
                    Loading audit records...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <History className="w-8 h-8 mx-auto mb-2 text-muted-foreground/60" />
                    No audit records found matching the active criteria.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const logId = log._id?.toString() || log._id;
                  const isExpanded = expandedRows.has(logId);
                  const recordLink = getEntityLink(log.entityType, log.entityId);
                  const actorName = log.userId?.name || (log.userId?.email ? log.userId.email.split('@')[0] : 'System');
                  const actorEmail = log.userId?.email || null;

                  return (
                    <tr key={logId} className="hover:bg-muted/30 transition-colors align-top">
                      {/* Timestamp */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-muted-foreground">
                        <div className="font-medium text-foreground">
                          {new Date(log.createdAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </div>
                      </td>

                      {/* Actor */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center font-medium text-xs">
                            {actorName[0]?.toUpperCase() || 'S'}
                          </div>
                          <div>
                            <div className="font-semibold text-foreground">{actorName}</div>
                            {actorEmail && (
                              <div className="text-[11px] text-muted-foreground">{actorEmail}</div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Action */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <ActionBadge action={log.action} />
                      </td>

                      {/* Entity */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        <div className="font-medium text-foreground">{log.entityType}</div>
                        <div className="text-[11px] text-muted-foreground font-mono flex items-center gap-1 mt-0.5">
                          <span>{String(log.entityId).slice(0, 10)}...</span>
                          {recordLink && (
                            <Link
                              href={recordLink}
                              className="text-primary hover:text-primary/80 transition-colors inline-flex items-center"
                              title="View record"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                        </div>
                      </td>

                      {/* Changes Summary */}
                      <td className="py-3.5 px-4 text-xs">
                        {log.action === 'create' && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            Created new {log.entityType?.toLowerCase() || 'record'}
                          </span>
                        )}

                        {log.action === 'delete' && (
                          <span className="text-rose-600 dark:text-rose-400 font-medium">
                            Deleted {log.entityType?.toLowerCase() || 'record'}
                          </span>
                        )}

                        {log.action === 'update' && (
                          <div className="space-y-1.5">
                            {log.changes && log.changes.length > 0 ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => toggleRow(logId)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                  {log.changes.length} field{log.changes.length > 1 ? 's' : ''} modified
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>

                                {isExpanded ? (
                                  <div className="mt-2 space-y-1.5 p-2.5 rounded-md bg-muted/50 border border-border/80 text-xs">
                                    {log.changes.map((c, idx) => (
                                      <div key={idx} className="grid grid-cols-1 md:grid-cols-3 gap-1 py-1 border-b border-border/40 last:border-0">
                                        <span className="font-mono font-medium text-foreground">{c.field}:</span>
                                        <div className="text-rose-600 dark:text-rose-400 flex items-center gap-1 line-through opacity-80">
                                          {formatValue(c.previousValue)}
                                        </div>
                                        <div className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                          {formatValue(c.newValue)}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-muted-foreground truncate max-w-xs">
                                    {log.changes.map((c) => c.field).join(', ')}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-muted-foreground italic">No tracked field changes</span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Client Info */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-muted-foreground">
                        <div className="font-mono text-[11px]">{log.ipAddress || '—'}</div>
                        <div className="text-[11px] truncate max-w-[140px] text-muted-foreground/80" title={log.userAgent || ''}>
                          {log.userAgent || '—'}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 border-t border-border bg-muted/20 text-xs text-muted-foreground">
          <div>
            Showing <span className="font-semibold text-foreground">{logs.length > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0}</span> to{' '}
            <span className="font-semibold text-foreground">
              {Math.min(pagination.page * pagination.limit, pagination.total)}
            </span>{' '}
            of <span className="font-semibold text-foreground">{pagination.total}</span> entries
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 gap-1 text-xs"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </Button>
            <span className="px-2 font-medium text-foreground">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 gap-1 text-xs"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
