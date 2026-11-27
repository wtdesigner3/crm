'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import Link from 'next/link';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import FormField from '../../../components/dashboard/FormField';
import ConfirmDeleteModal from '../../../components/dashboard/ConfirmDeleteModal';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import {
  MapPin,
  Calendar,
  Clock,
  User as UserIcon,
  Building2,
  Contact as ContactIcon,
  CheckCircle2,
  Plus,
  Trash2,
  Edit,
  Check,
  Search,
  Filter,
  ExternalLink,
  CalendarDays,
  Paperclip,
} from 'lucide-react';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';

export default function VisitsPage() {
  const { user, hasPermission } = useAuth();
  const canCreate = hasPermission('visits.create');
  const canEdit = hasPermission('visits.edit');
  const canDelete = hasPermission('visits.delete');

  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('all'); // all, planned, completed, cancelled
  const [salespersonScope, setSalespersonScope] = useState('all'); // all, me
  const [expandedVisitId, setExpandedVisitId] = useState(null);

  // Dropdown options
  const [users, setUsers] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);

  // Schedule / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [form, setForm] = useState({
    contactId: '',
    companyId: '',
    salespersonId: '',
    scheduledAt: '',
    purpose: '',
    location: '',
    notes: '',
    status: 'planned',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Mark Completed Modal
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState(null);
  const [outcomeForm, setOutcomeForm] = useState({
    outcome: '',
    nextAction: '',
  });
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');

  // Delete Modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingVisit, setDeletingVisit] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchVisits() {
    setLoading(true);
    try {
      let query = `status=${statusTab}&`;
      if (search.trim()) query += `search=${encodeURIComponent(search.trim())}&`;
      if (salespersonScope === 'me') query += 'salespersonId=me&';

      const res = await fetch(`/api/visits?${query}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setVisits(data.visits || []);
        }
      }
    } catch (err) {
      console.error('Failed to load visits:', err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchMetadata() {
    try {
      const [resUsers, resContacts, resCompanies] = await Promise.all([
        fetch('/api/user?limit=100'),
        fetch('/api/contacts?limit=100'),
        fetch('/api/companies?limit=100'),
      ]);

      if (resUsers.ok) {
        const data = await resUsers.json();
        if (data.success) setUsers(data.users || []);
      }
      if (resContacts.ok) {
        const data = await resContacts.json();
        if (data.success) setContacts(data.contacts || []);
      }
      if (resCompanies.ok) {
        const data = await resCompanies.json();
        if (data.success) setCompanies(data.companies || []);
      }
    } catch (err) {
      console.error('Failed to fetch visit metadata:', err);
    }
  }

  useEffect(() => {
    fetchVisits();
  }, [statusTab, salespersonScope, search]);

  useEffect(() => {
    fetchMetadata();
  }, []);

  function handleOpenCreate() {
    setEditingVisit(null);

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const tzOffset = tomorrow.getTimezoneOffset() * 60000;
    const localISOTime = new Date(tomorrow.getTime() - tzOffset).toISOString().slice(0, 16);

    setForm({
      contactId: '',
      companyId: '',
      salespersonId: user?._id || '',
      scheduledAt: localISOTime,
      purpose: '',
      location: '',
      notes: '',
      status: 'planned',
    });
    setFormError('');
    setModalOpen(true);
  }

  function handleOpenEdit(visit) {
    setEditingVisit(visit);

    let localISOTime = '';
    if (visit.scheduledAt) {
      const date = new Date(visit.scheduledAt);
      const tzOffset = date.getTimezoneOffset() * 60000;
      localISOTime = new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
    }

    setForm({
      contactId: visit.contactId?._id || visit.contactId || '',
      companyId: visit.companyId?._id || visit.companyId || '',
      salespersonId: visit.salespersonId?._id || visit.salespersonId || '',
      scheduledAt: localISOTime,
      purpose: visit.purpose || '',
      location: visit.location || '',
      notes: visit.notes || '',
      status: visit.status || 'planned',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSaveVisit(e) {
    e.preventDefault();
    if (!form.scheduledAt) {
      setFormError('Scheduled date and time is required');
      return;
    }

    if (!form.contactId && !form.companyId) {
      setFormError('At least one of Contact or Company must be selected');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        contactId: form.contactId || null,
        companyId: form.companyId || null,
        salespersonId: form.salespersonId || user._id,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        purpose: form.purpose.trim(),
        location: form.location.trim(),
        notes: form.notes.trim(),
        status: form.status || 'planned',
      };

      const url = editingVisit ? `/api/visits/${editingVisit._id}` : '/api/visits';
      const method = editingVisit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to save visit');
        setSaving(false);
        return;
      }

      setModalOpen(false);
      fetchVisits();
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  function handleOpenComplete(visit) {
    setSelectedVisit(visit);
    setOutcomeForm({
      outcome: visit.outcome || '',
      nextAction: visit.nextAction || '',
    });
    setCompleteError('');
    setCompleteModalOpen(true);
  }

  async function handleCompleteSubmit(e) {
    e.preventDefault();
    if (!selectedVisit) return;

    setCompleting(true);
    setCompleteError('');

    try {
      const res = await fetch(`/api/visits/${selectedVisit._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          outcome: outcomeForm.outcome.trim(),
          nextAction: outcomeForm.nextAction.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setCompleteError(data.message || 'Failed to complete visit');
        setCompleting(false);
        return;
      }

      setCompleteModalOpen(false);
      setSelectedVisit(null);
      fetchVisits();
    } catch (err) {
      setCompleteError(err.message || 'An error occurred');
    } finally {
      setCompleting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingVisit) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/visits/${deletingVisit._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingVisit(null);
        fetchVisits();
      }
    } catch (err) {
      console.error('Failed to delete visit:', err);
    } finally {
      setDeleting(false);
    }
  }

  // Stats calculation
  const totalCount = visits.length;
  const plannedCount = visits.filter((v) => v.status === 'planned').length;
  const completedCount = visits.filter((v) => v.status === 'completed').length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Breadcrumb
        title="Field Visits"
        subtitle="Manage on-site client meetings, site inspections, and physical location visits"
        crumbs={[{ label: 'Visits' }]}
      />

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Visits Logged</p>
              <p className="text-xl font-bold text-foreground">{totalCount}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Upcoming / Planned</p>
              <p className="text-xl font-bold text-foreground">{plannedCount}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Completed Visits</p>
              <p className="text-xl font-bold text-foreground">{completedCount}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Control Bar: Search, Filters & Action Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl border border-border/60 overflow-x-auto no-scrollbar">
          {[
            { key: 'all', label: 'All Visits' },
            { key: 'planned', label: 'Planned' },
            { key: 'completed', label: 'Completed' },
            { key: 'cancelled', label: 'Cancelled' },
          ].map((tab) => {
            const isActive = statusTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusTab(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 ${
                  isActive
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right side: Search, Scope toggle, Add Button */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search visits, locations, notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <select
            value={salespersonScope}
            onChange={(e) => setSalespersonScope(e.target.value)}
            className="h-9 px-3 rounded-md border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="all">All Salespeople</option>
            <option value="me">Assigned to Me</option>
          </select>

          {canCreate && (
            <Button size="sm" onClick={handleOpenCreate} className="flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              Schedule Visit
            </Button>
          )}
        </div>
      </div>

      {/* Visits List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-muted/40 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : visits.length === 0 ? (
        <Card className="border border-dashed border-border/70 p-12 text-center">
          <MapPin className="w-10 h-10 text-muted-foreground mx-auto mb-2 opacity-50" />
          <p className="text-sm font-bold text-foreground mb-1">No field visits match your filters</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
            {search || statusTab !== 'all' || salespersonScope !== 'all'
              ? 'Try resetting your search or status filters.'
              : 'Schedule your first field visit to track client on-site appointments and meeting outcomes.'}
          </p>
          {canCreate && (
            <Button size="sm" onClick={handleOpenCreate}>
              Schedule Visit
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {visits.map((visit) => {
            const isPlanned = visit.status === 'planned';
            const isCompleted = visit.status === 'completed';
            const isCancelled = visit.status === 'cancelled';

            return (
              <div
                key={visit._id}
                className="bg-card border border-border/80 rounded-xl p-5 shadow-xs transition-all hover:border-primary/40 space-y-3.5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <Badge
                      variant="secondary"
                      className={`text-xs font-semibold capitalize px-2.5 py-0.5 ${
                        isCompleted
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                          : isCancelled
                          ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                          : 'bg-blue-500/10 text-blue-600 border-blue-500/20'
                      }`}
                    >
                      {visit.status}
                    </Badge>
                    <h3 className="font-bold text-base text-foreground leading-snug">
                      {visit.purpose || 'Field Visit'}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="font-medium text-foreground">
                      {new Date(visit.scheduledAt).toLocaleString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                {/* Associations and metadata row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-muted-foreground pt-1 border-t border-border/30">
                  {/* Contact / Company Associations */}
                  <div className="space-y-1">
                    {visit.companyId && (
                      <div className="flex items-center gap-1.5 truncate">
                        <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <Link
                          href={`/dashboard/companies/${visit.companyId._id}`}
                          className="font-medium text-foreground hover:text-blue-600 transition-colors truncate"
                        >
                          {visit.companyId.name}
                        </Link>
                      </div>
                    )}
                    {visit.contactId && (
                      <div className="flex items-center gap-1.5 truncate">
                        <ContactIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <Link
                          href={`/dashboard/contacts/${visit.contactId._id}`}
                          className="text-foreground hover:text-blue-600 transition-colors truncate"
                        >
                          {visit.contactId.name} {visit.contactId.title ? `(${visit.contactId.title})` : ''}
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Location */}
                  <div className="flex items-start gap-1.5 text-foreground truncate">
                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                    <span className="truncate">{visit.location || 'No physical location specified'}</span>
                  </div>

                  {/* Salesperson */}
                  <div className="flex items-center gap-1.5 sm:justify-end">
                    <UserIcon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span>Salesperson: <strong className="text-foreground">{visit.salespersonId?.name || 'Unassigned'}</strong></span>
                  </div>
                </div>

                {/* Notes */}
                {visit.notes && (
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed bg-muted/30 p-3 rounded-lg border border-border/40">
                    {visit.notes}
                  </p>
                )}

                {/* Completed Details: Outcome & Next Action */}
                {isCompleted && (visit.outcome || visit.nextAction) && (
                  <div className="p-3.5 bg-emerald-500/5 border border-emerald-500/20 rounded-lg text-xs space-y-2">
                    {visit.outcome && (
                      <div>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">Visit Outcome: </span>
                        <span className="text-foreground">{visit.outcome}</span>
                      </div>
                    )}
                    {visit.nextAction && (
                      <div>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">Next Action: </span>
                        <span className="text-foreground">{visit.nextAction}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Actions Footer */}
                <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2">
                  <div className="text-[11px] text-muted-foreground">
                    Logged {new Date(visit.createdAt).toLocaleDateString()}
                  </div>

                  <div className="flex items-center gap-2">
                    {isPlanned && canEdit && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenComplete(visit)}
                        className="h-8 text-xs text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Mark Completed
                      </Button>
                    )}

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setExpandedVisitId(expandedVisitId === visit._id ? null : visit._id)}
                      className={`h-8 px-2.5 gap-1.5 rounded-lg text-xs font-semibold ${
                        expandedVisitId === visit._id ? 'bg-primary/10 text-primary' : 'hover:bg-muted text-muted-foreground'
                      }`}
                      title="View & manage files for this visit"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Files</span>
                    </Button>

                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(visit)}
                        className="h-8 w-8 p-0 rounded-lg hover:bg-muted"
                        title="Edit visit"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                    )}

                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setDeletingVisit(visit);
                          setDeleteModalOpen(true);
                        }}
                        className="h-8 w-8 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Delete visit"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Visit Attachments Section */}
                {expandedVisitId === visit._id && (
                  <div className="pt-3 border-t border-border/40">
                    <AttachmentsPanel
                      relatedToType="visit"
                      relatedToId={visit._id}
                      canEdit={canEdit}
                      title="Visit Attachments"
                      description="On-site photos, signed meeting notes, sign-in sheets, and field files."
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Schedule / Edit Visit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingVisit ? 'Edit Field Visit' : 'Schedule Field Visit'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveVisit} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Scheduled Date & Time" required>
                <Input
                  type="datetime-local"
                  value={form.scheduledAt}
                  onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="Salesperson" required>
                <select
                  value={form.salespersonId}
                  onChange={(e) => setForm({ ...form, salespersonId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  required
                >
                  <option value="">Select salesperson...</option>
                  {users.map((u) => (
                    <option key={u._id || u.id} value={u._id || u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <FormField label="Visit Purpose / Objective" required>
              <Input
                placeholder="e.g. On-site technical demo & executive review"
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                required
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Associated Company">
                <select
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">None / Select company...</option>
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Associated Contact">
                <select
                  value={form.contactId}
                  onChange={(e) => setForm({ ...form, contactId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">None / Select contact...</option>
                  {contacts.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} {c.companyId?.name ? `(${c.companyId.name})` : ''}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <FormField label="Physical Location / Site Address">
              <Input
                placeholder="e.g. 100 Main St, Building 4, Austin, TX"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </FormField>

            {editingVisit && (
              <FormField label="Visit Status">
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="planned">Planned</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </FormField>
            )}

            <FormField label="Preparation Notes">
              <textarea
                rows={3}
                placeholder="Entry security instructions, stakeholders attending, specific talking points..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </FormField>

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingVisit ? 'Update Visit' : 'Schedule Visit'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Mark Completed Dialog */}
      <Dialog open={completeModalOpen} onOpenChange={setCompleteModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Complete Field Visit</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCompleteSubmit} className="space-y-4 py-2">
            {completeError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {completeError}
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Record the client feedback, outcome, and required next action for:{' '}
              <strong className="text-foreground">{selectedVisit?.purpose}</strong>
            </p>

            <FormField label="Visit Outcome / Summary" required>
              <textarea
                rows={3}
                placeholder="What was discussed or decided during the visit? (e.g. Client agreed to enterprise tier, requested revisions to section 3)"
                value={outcomeForm.outcome}
                onChange={(e) => setOutcomeForm({ ...outcomeForm, outcome: e.target.value })}
                className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                required
              />
            </FormField>

            <FormField label="Next Action (Optional)">
              <Input
                placeholder="e.g. Send revised SLA proposal by Friday"
                value={outcomeForm.nextAction}
                onChange={(e) => setOutcomeForm({ ...outcomeForm, nextAction: e.target.value })}
              />
            </FormField>

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setCompleteModalOpen(false)} disabled={completing}>
                Cancel
              </Button>
              <Button type="submit" disabled={completing} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {completing ? 'Saving...' : 'Mark Completed'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Field Visit"
        message={`Are you sure you want to delete the visit for "${deletingVisit?.purpose}"?`}
        isDeleting={deleting}
      />
    </div>
  );
}
