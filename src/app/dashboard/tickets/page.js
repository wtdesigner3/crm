'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import DataTable from '@/components/dashboard/DataTable';
import TableToolbar from '@/components/dashboard/TableToolbar';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import CreateTicketDialog from '@/components/dashboard/CreateTicketDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  LifeBuoy,
  AlertCircle,
  Clock,
  CheckCircle2,
  Trash2,
  ArrowUpRight,
  User,
  Building2,
  Filter,
} from 'lucide-react';
import { getSlaRemainingInfo } from '@/lib/sla';

const STATUS_CONFIG = {
  open: { label: 'Open', className: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-400 border-blue-500/20' },
  in_progress: { label: 'In Progress', className: 'bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-400 border-purple-500/20' },
  waiting_on_customer: { label: 'Waiting on Customer', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400 border-amber-500/20' },
  resolved: { label: 'Resolved', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400 border-emerald-500/20' },
  closed: { label: 'Closed', className: 'bg-slate-100 text-slate-800 dark:bg-slate-900/50 dark:text-slate-400 border-slate-500/20' },
};

const PRIORITY_CONFIG = {
  urgent: { label: 'Urgent', className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-400 border-rose-500/20' },
  high: { label: 'High', className: 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-400 border-orange-500/20' },
  medium: { label: 'Medium', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400 border-amber-500/20' },
  low: { label: 'Low', className: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400 border-slate-500/20' },
};

export default function TicketsPage() {
  const { user, hasPermission } = useAuth();
  const canCreate = hasPermission('tickets.create');
  const canDelete = hasPermission('tickets.delete');

  const [tickets, setTickets] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [myTicketsOnly, setMyTicketsOnly] = useState(false);
  const [page, setPage] = useState(1);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingTicket, setDeletingTicket] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchTickets() {
    setLoading(true);
    try {
      let query = `/api/tickets?limit=50&page=${page}`;
      if (search) query += `&search=${encodeURIComponent(search)}`;
      if (statusFilter && statusFilter !== 'all') query += `&status=${encodeURIComponent(statusFilter)}`;
      if (priorityFilter && priorityFilter !== 'all') query += `&priority=${encodeURIComponent(priorityFilter)}`;
      if (myTicketsOnly) query += `&assignedTo=me`;

      const res = await fetch(query);
      const data = await res.json();
      if (res.ok && data.success) {
        setTickets(data.tickets || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTickets();
  }, [search, statusFilter, priorityFilter, myTicketsOnly, page]);

  async function handleDeleteConfirm() {
    if (!deletingTicket) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/tickets/${deletingTicket._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingTicket(null);
        fetchTickets();
      }
    } catch (err) {
      console.error('Failed to delete ticket:', err);
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      header: 'Ticket #',
      accessor: 'ticketNumber',
      cell: (row) => (
        <Link
          href={`/dashboard/tickets/${row._id}`}
          className="font-mono font-bold text-xs text-primary hover:underline flex items-center gap-1"
        >
          {row.ticketNumber}
          <ArrowUpRight className="w-3 h-3 opacity-60" />
        </Link>
      ),
    },
    {
      header: 'Subject',
      accessor: 'subject',
      cell: (row) => (
        <div className="max-w-xs sm:max-w-md">
          <Link
            href={`/dashboard/tickets/${row._id}`}
            className="font-semibold text-sm text-foreground hover:text-primary transition-colors line-clamp-1"
          >
            {row.subject}
          </Link>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[11px] text-muted-foreground">{row.category || 'General'}</span>
            {row.tags && row.tags.length > 0 && (
              <div className="flex items-center gap-1">
                {row.tags.slice(0, 2).map((tag) => (
                  <span
                    key={tag._id || tag}
                    className="text-[10px] px-1.5 py-0.5 rounded-sm font-medium border"
                    style={{
                      backgroundColor: `${tag.color || '#3b82f6'}15`,
                      color: tag.color || '#3b82f6',
                      borderColor: `${tag.color || '#3b82f6'}40`,
                    }}
                  >
                    {tag.name || 'Tag'}
                  </span>
                ))}
                {row.tags.length > 2 && (
                  <span className="text-[10px] text-muted-foreground">+{row.tags.length - 2}</span>
                )}
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Requester',
      accessor: 'contactId',
      cell: (row) => {
        const contactName = row.contactId?.name;
        const companyName = row.companyId?.name;
        return (
          <div className="text-xs">
            {contactName ? (
              <span className="font-medium text-foreground flex items-center gap-1">
                <User className="w-3 h-3 text-muted-foreground shrink-0" />
                {contactName}
              </span>
            ) : null}
            {companyName ? (
              <span className="text-muted-foreground flex items-center gap-1 text-[11px] mt-0.5">
                <Building2 className="w-3 h-3 shrink-0" />
                {companyName}
              </span>
            ) : null}
            {!contactName && !companyName && <span className="text-muted-foreground">—</span>}
          </div>
        );
      },
    },
    {
      header: 'Priority',
      accessor: 'priority',
      cell: (row) => {
        const config = PRIORITY_CONFIG[row.priority] || PRIORITY_CONFIG.medium;
        return (
          <Badge variant="outline" className={`text-[11px] font-semibold ${config.className}`}>
            {config.label}
          </Badge>
        );
      },
    },
    {
      header: 'Status',
      accessor: 'status',
      cell: (row) => {
        const config = STATUS_CONFIG[row.status] || STATUS_CONFIG.open;
        return (
          <Badge variant="outline" className={`text-[11px] font-semibold ${config.className}`}>
            {config.label}
          </Badge>
        );
      },
    },
    {
      header: 'Assignee',
      accessor: 'assignedTo',
      cell: (row) => {
        if (!row.assignedTo) {
          return <span className="text-xs text-muted-foreground italic">Unassigned</span>;
        }
        return (
          <div className="flex items-center gap-1.5 text-xs text-foreground">
            <div className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-[10px]">
              {row.assignedTo.name?.[0] || 'U'}
            </div>
            <span className="truncate max-w-[120px]">{row.assignedTo.name}</span>
          </div>
        );
      },
    },
    {
      header: 'SLA Status',
      accessor: 'slaDueAt',
      cell: (row) => {
        const info = getSlaRemainingInfo(row);
        if (info.isBreached) {
          return (
            <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 text-[11px] font-bold flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0 text-rose-600 dark:text-rose-400" />
              SLA Breached
            </Badge>
          );
        }
        if (info.isComplete) {
          return (
            <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-[11px] flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              {info.text}
            </Badge>
          );
        }
        // Due soon (< 4 hours)
        const isUrgentClock = info.hours < 4;
        return (
          <Badge
            variant="outline"
            className={`text-[11px] font-medium flex items-center gap-1 ${
              isUrgentClock
                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 font-bold'
                : 'text-muted-foreground border-border/70'
            }`}
          >
            <Clock className={`w-3 h-3 ${isUrgentClock ? 'text-amber-600' : 'text-muted-foreground'}`} />
            {info.text}
          </Badge>
        );
      },
    },
    {
      header: 'Created',
      accessor: 'createdAt',
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.createdAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          })}
        </span>
      ),
    },
    {
      header: '',
      accessor: '_id',
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Link href={`/dashboard/tickets/${row._id}`}>
            <Button size="sm" variant="ghost" className="h-8 px-2 text-xs">
              View
            </Button>
          </Link>
          {canDelete && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDeletingTicket(row);
                setDeleteModalOpen(true);
              }}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
              title="Delete Ticket"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Breadcrumb
        items={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Support Tickets', href: '/dashboard/tickets' },
        ]}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <LifeBuoy className="w-7 h-7 text-primary" />
            Support Tickets
          </h1>
          <p className="text-sm text-muted-foreground">
            Customer service requests, SLA tracking, and ticket communications.
          </p>
        </div>

        {canCreate && (
          <Button onClick={() => setCreateModalOpen(true)} className="flex items-center gap-2">
            <LifeBuoy className="w-4 h-4" />
            Create Ticket
          </Button>
        )}
      </div>

      {/* Filter toolbar */}
      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        extraFilters={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-full border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="waiting_on_customer">Waiting on Customer</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>

            {/* Priority Filter */}
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-10 px-3 rounded-full border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* My Tickets toggle */}
            <Button
              variant={myTicketsOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setMyTicketsOnly(!myTicketsOnly)}
              className="rounded-full h-10 px-3.5 text-xs font-medium"
            >
              My Tickets
            </Button>
          </div>
        }
      />

      <DataTable
        columns={columns}
        data={tickets}
        loading={loading}
        emptyTitle="No support tickets found"
        emptyDescription={
          search || statusFilter !== 'all' || priorityFilter !== 'all' || myTicketsOnly
            ? 'Try adjusting your filters or search query.'
            : 'Get started by creating your first support ticket.'
        }
      />

      {/* Create Ticket Modal */}
      <CreateTicketDialog
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSuccess={() => fetchTickets()}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeletingTicket(null);
        }}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        title="Delete Support Ticket"
        description={`Are you sure you want to delete ticket ${deletingTicket?.ticketNumber} (${deletingTicket?.subject})? All related notes and timeline activities will be permanently deleted.`}
      />
    </div>
  );
}
