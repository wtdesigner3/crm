'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import CreateTicketDialog from '@/components/dashboard/CreateTicketDialog';
import {
  LifeBuoy,
  Plus,
  ArrowUpRight,
  AlertCircle,
  Clock,
  CheckCircle2,
  Filter,
} from 'lucide-react';
import { getSlaRemainingInfo } from '@/lib/sla';

const STATUS_CONFIG = {
  open: { label: 'Open', className: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-400' },
  in_progress: { label: 'In Progress', className: 'bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-400' },
  waiting_on_customer: { label: 'Waiting on Customer', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400' },
  resolved: { label: 'Resolved', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400' },
  closed: { label: 'Closed', className: 'bg-slate-100 text-slate-800 dark:bg-slate-900/50 dark:text-slate-400' },
};

const PRIORITY_CONFIG = {
  urgent: { label: 'Urgent', className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-400' },
  high: { label: 'High', className: 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-400' },
  medium: { label: 'Medium', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400' },
  low: { label: 'Low', className: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400' },
};

export default function TicketsTab({ contactId = null, companyId = null }) {
  const { hasPermission } = useAuth();
  const canCreateTicket = hasPermission('tickets.create');

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  async function fetchTickets() {
    if (!contactId && !companyId) return;
    setLoading(true);
    try {
      const queryParam = contactId ? `contactId=${contactId}` : `companyId=${companyId}`;
      let url = `/api/tickets?${queryParam}&limit=100`;
      if (statusFilter && statusFilter !== 'all') {
        url += `&status=${encodeURIComponent(statusFilter)}`;
      }

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setTickets(data.tickets || []);
      }
    } catch (err) {
      console.error('Failed to load tickets for 360 profile:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTickets();
  }, [contactId, companyId, statusFilter]);

  const openTicketsCount = tickets.filter((t) => !['resolved', 'closed'].includes(t.status)).length;
  const breachedTicketsCount = tickets.filter((t) => t.isBreached).length;

  return (
    <div className="space-y-4">
      {/* Top action header and stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-primary" />
            Support Tickets
          </h3>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs">
              {tickets.length} total
            </Badge>
            {openTicketsCount > 0 && (
              <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/20 text-xs">
                {openTicketsCount} open
              </Badge>
            )}
            {breachedTicketsCount > 0 && (
              <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 text-xs font-bold flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {breachedTicketsCount} breached
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_on_customer">Waiting</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>

          {canCreateTicket && (
            <Button size="sm" onClick={() => setCreateDialogOpen(true)} className="h-8 text-xs flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              New Ticket
            </Button>
          )}
        </div>
      </div>

      {/* Ticket List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-muted/40 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <Card className="border border-dashed border-border/70 p-10 text-center">
          <LifeBuoy className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
          <p className="text-sm font-bold text-foreground mb-1">No support tickets found</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
            Track inquiries, technical bugs, and SLA resolutions linked directly to this account.
          </p>
          {canCreateTicket && (
            <Button size="sm" onClick={() => setCreateDialogOpen(true)} className="flex items-center gap-1.5 mx-auto">
              <Plus className="w-3.5 h-3.5" />
              Create Support Ticket
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {tickets.map((t) => {
            const priorityConf = PRIORITY_CONFIG[t.priority] || PRIORITY_CONFIG.medium;
            const statusConf = STATUS_CONFIG[t.status] || STATUS_CONFIG.open;
            const slaInfo = getSlaRemainingInfo(t);

            return (
              <div
                key={t._id}
                className="bg-card border border-border/80 hover:border-primary/40 rounded-xl p-4 shadow-xs transition-all hover:shadow-md space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                        {t.ticketNumber}
                      </span>
                      <Link
                        href={`/dashboard/tickets/${t._id}`}
                        className="font-bold text-sm text-foreground hover:text-primary transition-colors truncate"
                      >
                        {t.subject}
                      </Link>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                      <span>Category: {t.category || 'General'}</span>
                      {t.assignedTo && <span>• Assignee: {t.assignedTo.name}</span>}
                      <span>• Created: {new Date(t.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>

                  <Link href={`/dashboard/tickets/${t._id}`} className="shrink-0">
                    <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-primary flex items-center gap-1">
                      View <ArrowUpRight className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-border/40">
                  <Badge variant="outline" className={`text-[10px] font-semibold ${priorityConf.className}`}>
                    {priorityConf.label}
                  </Badge>

                  <Badge variant="outline" className={`text-[10px] font-semibold ${statusConf.className}`}>
                    {statusConf.label}
                  </Badge>

                  {/* SLA Badge */}
                  {slaInfo.isBreached ? (
                    <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 text-[10px] font-bold flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 text-rose-600" />
                      SLA Breached
                    </Badge>
                  ) : slaInfo.isComplete ? (
                    <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-[10px] flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {slaInfo.text}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-medium flex items-center gap-1 ${
                        slaInfo.hours < 4
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 font-bold'
                          : 'text-muted-foreground'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {slaInfo.text}
                    </Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Dialog for creating ticket pre-filled with this contact/company */}
      <CreateTicketDialog
        isOpen={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onSuccess={() => fetchTickets()}
        initialContactId={contactId || ''}
        initialCompanyId={companyId || ''}
      />
    </div>
  );
}
