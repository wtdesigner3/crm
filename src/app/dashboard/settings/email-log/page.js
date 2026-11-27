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
  Mail,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Filter,
  RotateCcw,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Search,
  Calendar,
  Send,
  User,
  Hash,
} from 'lucide-react';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'sent', label: 'Sent' },
  { value: 'failed', label: 'Failed' },
];

const ENTITY_OPTIONS = [
  { value: '', label: 'All Entities' },
  { value: 'ticket', label: 'Ticket' },
  { value: 'quote', label: 'Quote' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'user', label: 'User / Auth' },
  { value: 'workflow', label: 'Workflow' },
];

function getEntityLink(type, id) {
  if (!type || !id) return null;
  const lower = type.toLowerCase();
  if (lower === 'ticket') return `/dashboard/tickets/${id}`;
  if (lower === 'quote') return `/dashboard/quotes/${id}`;
  if (lower === 'invoice') return `/dashboard/invoices/${id}`;
  if (lower === 'user') return `/dashboard/users`;
  if (lower === 'workflow') return `/dashboard/settings/workflows`;
  return null;
}

export default function EmailLogPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('emailLogs.view');

  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  // Filters
  const [status, setStatus] = useState('');
  const [relatedToType, setRelatedToType] = useState('');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const fetchLogs = useCallback(
    async (pageNumber = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set('page', String(pageNumber));
        params.set('limit', String(pagination.limit));

        if (status) params.set('status', status);
        if (relatedToType) params.set('relatedToType', relatedToType);
        if (search.trim()) params.set('search', search.trim());
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);

        const res = await fetch(`/api/email-logs?${params.toString()}`);
        if (!res.ok) throw new Error('Failed to load email logs');

        const data = await res.json();
        if (data.success) {
          setLogs(data.data || []);
          setPagination(data.pagination);
        }
      } catch (err) {
        console.error('Error fetching email logs:', err);
      } finally {
        setLoading(false);
      }
    },
    [status, relatedToType, search, startDate, endDate, pagination.limit]
  );

  useEffect(() => {
    if (canView) {
      fetchLogs(1);
    }
  }, [canView, fetchLogs]);

  function handleReset() {
    setStatus('');
    setRelatedToType('');
    setSearch('');
    setStartDate('');
    setEndDate('');
  }

  if (!canView) {
    return (
      <div className="p-8 max-w-4xl mx-auto space-y-6">
        <Breadcrumb items={[{ label: 'Settings', href: '/dashboard/settings' }, { label: 'Email Logs' }]} />
        <Card className="border-rose-500/20 bg-rose-500/5">
          <CardContent className="p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-xl font-bold text-foreground">Access Restricted</h2>
            <p className="text-sm text-muted-foreground">
              You lack the <code className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">emailLogs.view</code> permission required to inspect outbound email logs.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-6">
        <div className="space-y-1">
          <Breadcrumb items={[{ label: 'Settings', href: '/dashboard/settings' }, { label: 'Email Logs' }]} />
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-3">
            <span className="p-2 rounded-xl bg-blue-500/10 text-blue-600">
              <Mail className="w-6 h-6" />
            </span>
            Communication Hub — Email Logs
          </h1>
          <p className="text-sm text-muted-foreground">
            Complete deliverability log and audit history of all outbound emails sent via Resend.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchLogs(pagination.page)}
          disabled={loading}
          className="gap-2 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Filter Bar */}
      <Card className="bg-card shadow-xs">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Filter className="w-3.5 h-3.5" />
            Filters
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search recipient or subject..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>

            {/* Status Selector */}
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-9 px-3 text-xs rounded-md border border-input bg-background text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Entity Selector */}
            <select
              value={relatedToType}
              onChange={(e) => setRelatedToType(e.target.value)}
              className="h-9 px-3 text-xs rounded-md border border-input bg-background text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring"
            >
              {ENTITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Date Pickers */}
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 text-xs"
              placeholder="From Date"
            />
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 text-xs"
              placeholder="To Date"
            />
          </div>

          {(status || relatedToType || search || startDate || endDate) && (
            <div className="flex justify-end pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="text-xs gap-1.5 text-muted-foreground hover:text-foreground h-8 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Table Card */}
      <Card className="shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/50 border-b text-muted-foreground uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date & Time</th>
                <th className="py-3 px-4">Recipient(s)</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Entity</th>
                <th className="py-3 px-4">Sent By</th>
                <th className="py-3 px-4">Provider / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
                      <span>Loading email history...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Mail className="w-8 h-8 text-muted-foreground/40" />
                      <p className="font-medium text-foreground">No outbound emails recorded</p>
                      <p className="text-xs">Email dispatches triggered by the system or team members will appear here.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isSent = log.status === 'sent';
                  const entityLink = getEntityLink(log.relatedToType, log.relatedToId);

                  return (
                    <tr key={log._id} className="hover:bg-muted/30 transition-colors">
                      {/* Status */}
                      <td className="py-3 px-4">
                        {isSent ? (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-semibold uppercase text-[10px] gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Sent
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/20 font-semibold uppercase text-[10px] gap-1">
                            <XCircle className="w-3 h-3" />
                            Failed
                          </Badge>
                        )}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3 px-4 whitespace-nowrap text-muted-foreground">
                        <div>{new Date(log.createdAt).toLocaleDateString()}</div>
                        <div className="text-[10px] text-muted-foreground/70">{new Date(log.createdAt).toLocaleTimeString()}</div>
                      </td>

                      {/* Recipients */}
                      <td className="py-3 px-4 font-mono font-medium max-w-[200px] truncate" title={log.to.join(', ')}>
                        {log.to.join(', ')}
                      </td>

                      {/* Subject */}
                      <td className="py-3 px-4 font-medium max-w-[240px] truncate text-foreground" title={log.subject}>
                        {log.subject}
                      </td>

                      {/* Associated Entity */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {log.relatedToType ? (
                          <div className="flex items-center gap-1.5">
                            <span className="capitalize font-medium text-foreground">{log.relatedToType}</span>
                            {entityLink && (
                              <Link
                                href={entityLink}
                                className="text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 text-[11px]"
                                title="Open related record"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                      </td>

                      {/* Sent By */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {log.sentBy ? (
                          <div className="flex items-center gap-1.5" title={log.sentBy.email}>
                            <User className="w-3.5 h-3.5 text-muted-foreground" />
                            <span className="truncate max-w-[120px]">{log.sentBy.name || log.sentBy.email}</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic">System / Auto</span>
                        )}
                      </td>

                      {/* Provider Message ID or Error */}
                      <td className="py-3 px-4">
                        {isSent ? (
                          log.providerMessageId ? (
                            <span className="font-mono text-[10px] text-muted-foreground truncate block max-w-[180px]" title={log.providerMessageId}>
                              {log.providerMessageId}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )
                        ) : (
                          <span className="text-rose-600 text-[11px] font-medium block max-w-[240px] truncate" title={log.errorMessage}>
                            {log.errorMessage || 'Unknown error'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {pagination.totalPages > 1 && (
          <div className="p-4 border-t flex items-center justify-between text-xs text-muted-foreground bg-muted/20">
            <span>
              Showing {logs.length > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0} to{' '}
              {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} entries
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchLogs(pagination.page - 1)}
                disabled={pagination.page <= 1 || loading}
                className="h-8 gap-1 text-xs cursor-pointer"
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
                onClick={() => fetchLogs(pagination.page + 1)}
                disabled={pagination.page >= pagination.totalPages || loading}
                className="h-8 gap-1 text-xs cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
