'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import ActivityTimeline from '@/components/dashboard/ActivityTimeline';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';
import TagPicker from '@/components/dashboard/TagPicker';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  LifeBuoy,
  ArrowLeft,
  Clock,
  AlertCircle,
  CheckCircle2,
  User,
  Building2,
  Mail,
  Phone,
  Trash2,
  ExternalLink,
  Shield,
  Calendar,
  Tag as TagIcon,
} from 'lucide-react';
import { getSlaRemainingInfo } from '@/lib/sla';

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'waiting_on_customer', label: 'Waiting on Customer' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

const PRIORITY_OPTIONS = [
  { value: 'urgent', label: 'Urgent (4h SLA)' },
  { value: 'high', label: 'High (24h SLA)' },
  { value: 'medium', label: 'Medium (48h SLA)' },
  { value: 'low', label: 'Low (96h SLA)' },
];

export default function TicketDetailPage({ params }) {
  const router = useRouter();
  const { id } = use(params);
  const { hasPermission } = useAuth();

  const canEdit = hasPermission('tickets.edit');
  const canDelete = hasPermission('tickets.delete');
  const canAssign = hasPermission('tickets.assign') || canEdit;

  const [ticket, setTicket] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function fetchTicket() {
    setLoading(true);
    try {
      const res = await fetch(`/api/tickets/${id}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setTicket(data.ticket);
      } else {
        setError(data.message || 'Ticket not found');
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch ticket');
    } finally {
      setLoading(false);
    }
  }

  async function fetchUsers() {
    try {
      const res = await fetch('/api/users?status=active');
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      }
    } catch (err) {
      console.error('Failed to load users for assignment:', err);
    }
  }

  useEffect(() => {
    fetchTicket();
    fetchUsers();
  }, [id]);

  async function handleUpdateField(fields) {
    setUpdating(true);
    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTicket(data.ticket);
      } else {
        alert(data.message || 'Failed to update ticket');
      }
    } catch (err) {
      console.error('Error updating ticket:', err);
    } finally {
      setUpdating(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/tickets/${id}`, { method: 'DELETE' });
      if (res.ok) {
        router.push('/dashboard/tickets');
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to delete ticket');
      }
    } catch (err) {
      console.error('Error deleting ticket:', err);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-6 w-32 bg-muted rounded" />
        <div className="h-20 bg-card border border-border rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-96 bg-card border border-border rounded-xl" />
          <div className="h-96 bg-card border border-border rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
        <Button variant="outline" size="sm" onClick={() => router.push('/dashboard/tickets')} className="flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" /> Back to Tickets
        </Button>
        <Card className="p-8 text-center border-destructive/20">
          <AlertCircle className="w-8 h-8 text-destructive mx-auto mb-2" />
          <p className="text-destructive font-semibold mb-4">{error || 'Ticket not found'}</p>
          <Button onClick={() => router.push('/dashboard/tickets')}>Return to Tickets</Button>
        </Card>
      </div>
    );
  }

  const slaInfo = getSlaRemainingInfo(ticket);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Breadcrumb
        items={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Support Tickets', href: '/dashboard/tickets' },
          { label: ticket.ticketNumber, href: `/dashboard/tickets/${ticket._id}` },
        ]}
      />

      {/* Top Banner Header */}
      <div className="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-mono text-sm font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded-md">
                {ticket.ticketNumber}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-foreground">{ticket.subject}</h1>
            </div>
            <p className="text-xs text-muted-foreground">
              Created on {new Date(ticket.createdAt).toLocaleString()} by {ticket.ownerId?.name || 'Staff'} • Source: {ticket.source}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Quick Status Changer */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status:</span>
              <select
                value={ticket.status}
                disabled={!canEdit || updating}
                onChange={(e) => handleUpdateField({ status: e.target.value })}
                className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Priority Changer */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Priority:</span>
              <select
                value={ticket.priority}
                disabled={!canEdit || updating}
                onChange={(e) => handleUpdateField({ priority: e.target.value })}
                className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {canDelete && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeleteModalOpen(true)}
                className="text-destructive hover:bg-destructive/10 h-9"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        {/* SLA Status Bar */}
        <div
          className={`p-3 rounded-lg flex items-center justify-between text-xs font-semibold border ${
            slaInfo.isBreached
              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30'
              : slaInfo.isComplete
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
              : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
          }`}
        >
          <div className="flex items-center gap-2">
            {slaInfo.isBreached ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            ) : slaInfo.isComplete ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Clock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {slaInfo.isBreached
                ? `CRITICAL: SLA Breached! Target resolution deadline passed on ${new Date(ticket.slaDueAt).toLocaleString()}`
                : slaInfo.isComplete
                ? `Resolution recorded. Ticket ${ticket.status === 'resolved' ? 'resolved' : 'closed'} on ${new Date(ticket.resolvedAt || ticket.closedAt).toLocaleString()}`
                : `Resolution Target: Due by ${new Date(ticket.slaDueAt).toLocaleString()} (${slaInfo.text})`}
            </span>
          </div>

          <Badge
            variant="outline"
            className={`capitalize font-bold text-[10px] ${
              slaInfo.isBreached ? 'bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-500/40' : ''
            }`}
          >
            {slaInfo.isBreached ? 'Breached' : slaInfo.text}
          </Badge>
        </div>
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Description, Tags & Timeline */}
        <div className="lg:col-span-2 space-y-6">
          {/* Ticket Description Card */}
          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <LifeBuoy className="w-4 h-4 text-primary" />
                Ticket Details
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                  Description
                </h4>
                <p className="text-sm text-foreground whitespace-pre-wrap bg-muted/30 p-3 rounded-lg border border-border/40">
                  {ticket.description || <span className="text-muted-foreground italic">No description provided.</span>}
                </p>
              </div>

              {/* Tag Picker */}
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <TagIcon className="w-3.5 h-3.5 text-muted-foreground" />
                  Managed Tags
                </h4>
                <TagPicker
                  value={ticket.tags || []}
                  disabled={!canEdit}
                  onChange={(newTags) =>
                    handleUpdateField({ tags: newTags.map((t) => (typeof t === 'object' ? t._id : t)) })
                  }
                  placeholder="Assign tags to this ticket..."
                />
              </div>
            </CardContent>
          </Card>

          {/* Activity Timeline & Communications */}
          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary" />
                Ticket Communications & Notes
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Log internal notes visible only to staff, or post updates and replies.
              </p>
            </CardHeader>
            <CardContent className="pt-4">
              <ActivityTimeline relatedToType="ticket" relatedToId={ticket._id} />
            </CardContent>
          </Card>

          {/* Ticket Attachments Panel */}
          <AttachmentsPanel
            relatedToType="ticket"
            relatedToId={ticket._id}
            canEdit={canEdit}
            title="Ticket Attachments"
            description="Diagnostic logs, error screenshots, and customer documentation."
          />
        </div>

        {/* Right 1 Column: Requester, Assignee & SLA Details */}
        <div className="space-y-6">
          {/* Requester Information */}
          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <User className="w-4 h-4 text-primary" />
                Requester Information
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 text-xs">
              {ticket.contactId ? (
                <div className="space-y-1.5">
                  <span className="text-muted-foreground uppercase tracking-wider font-semibold block text-[10px]">
                    Contact
                  </span>
                  <Link
                    href={`/dashboard/contacts/${ticket.contactId._id}`}
                    className="font-bold text-sm text-foreground hover:text-primary transition-colors flex items-center gap-1"
                  >
                    {ticket.contactId.name}
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </Link>
                  {ticket.contactId.email && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Mail className="w-3 h-3 text-muted-foreground" />
                      <span>{ticket.contactId.email}</span>
                    </div>
                  )}
                  {ticket.contactId.phone && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Phone className="w-3 h-3 text-muted-foreground" />
                      <span>{ticket.contactId.phone}</span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-muted-foreground italic">No contact linked</p>
              )}

              <div className="pt-3 border-t border-border/40 space-y-1.5">
                <span className="text-muted-foreground uppercase tracking-wider font-semibold block text-[10px]">
                  Company Account
                </span>
                {ticket.companyId ? (
                  <div>
                    <Link
                      href={`/dashboard/companies/${ticket.companyId._id}`}
                      className="font-bold text-sm text-foreground hover:text-primary transition-colors flex items-center gap-1"
                    >
                      <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
                      {ticket.companyId.name}
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </Link>
                    {ticket.companyId.industry && (
                      <span className="text-muted-foreground text-[11px]">{ticket.companyId.industry}</span>
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground italic">No company linked</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Ticket Assignment */}
          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                Assignment
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Assigned Staff
                </label>
                <select
                  value={ticket.assignedTo?._id || ticket.assignedTo || ''}
                  disabled={!canAssign || updating}
                  onChange={(e) => handleUpdateField({ assignedTo: e.target.value || null })}
                  className="w-full h-9 px-3 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">-- Unassigned --</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Category
                </label>
                <Input
                  value={ticket.category || ''}
                  disabled={!canEdit || updating}
                  onBlur={(e) => {
                    if (e.target.value !== ticket.category) {
                      handleUpdateField({ category: e.target.value });
                    }
                  }}
                  onChange={(e) => setTicket({ ...ticket, category: e.target.value })}
                  placeholder="e.g. Technical"
                  className="h-9 text-xs"
                />
              </div>
            </CardContent>
          </Card>

          {/* Ticket Lifecycle & Timestamps */}
          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/40">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" />
                SLA & Timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs">
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Intake Created</span>
                <span className="font-medium text-foreground">{new Date(ticket.createdAt).toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">SLA Target Date</span>
                <span className={`font-bold ${slaInfo.isBreached ? 'text-rose-600' : 'text-foreground'}`}>
                  {new Date(ticket.slaDueAt).toLocaleString()}
                </span>
              </div>
              {ticket.resolvedAt && (
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Resolved At</span>
                  <span className="font-medium text-emerald-600">{new Date(ticket.resolvedAt).toLocaleString()}</span>
                </div>
              )}
              {ticket.closedAt && (
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Closed At</span>
                  <span className="font-medium text-slate-600">{new Date(ticket.closedAt).toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">Last Updated</span>
                <span className="font-medium text-foreground">{new Date(ticket.updatedAt).toLocaleString()}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Support Ticket"
        description={`Are you sure you want to delete ticket ${ticket.ticketNumber}? This will permanently remove the ticket and all internal notes.`}
      />
    </div>
  );
}
