'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import FormField from './FormField';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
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
  ArrowRight,
  Check,
} from 'lucide-react';

export default function VisitsManager({ contactId, companyId, contactName, companyName }) {
  const { user, hasPermission } = useAuth();
  const canCreate = hasPermission('visits.create');
  const canEdit = hasPermission('visits.edit');
  const canDelete = hasPermission('visits.delete');

  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);

  // Schedule Modal
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [form, setForm] = useState({
    scheduledAt: '',
    purpose: '',
    location: '',
    notes: '',
    salespersonId: '',
  });
  const [submitting, setSubmitting] = useState(false);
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
      let query = '';
      if (contactId) query += `contactId=${contactId}&`;
      if (companyId) query += `companyId=${companyId}&`;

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

  async function fetchUsers() {
    try {
      const res = await fetch('/api/user?limit=100');
      if (res.ok) {
        const data = await res.json();
        if (data.success) setUsers(data.users || []);
      }
    } catch (err) {
      console.error('Failed to load users:', err);
    }
  }

  useEffect(() => {
    fetchVisits();
    fetchUsers();
  }, [contactId, companyId]);

  function handleOpenSchedule() {
    // Default scheduledAt to tomorrow at 10:00 AM local ISO string formatted for datetime-local
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const tzOffset = tomorrow.getTimezoneOffset() * 60000;
    const localISOTime = new Date(tomorrow.getTime() - tzOffset).toISOString().slice(0, 16);

    setForm({
      scheduledAt: localISOTime,
      purpose: '',
      location: '',
      notes: '',
      salespersonId: user?._id || '',
    });
    setFormError('');
    setScheduleModalOpen(true);
  }

  async function handleScheduleSubmit(e) {
    e.preventDefault();
    if (!form.scheduledAt) {
      setFormError('Scheduled date and time is required');
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const payload = {
        contactId: contactId || null,
        companyId: companyId || null,
        salespersonId: form.salespersonId || user._id,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        purpose: form.purpose.trim(),
        location: form.location.trim(),
        notes: form.notes.trim(),
        status: 'planned',
      };

      const res = await fetch('/api/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to schedule visit');
        setSubmitting(false);
        return;
      }

      setScheduleModalOpen(false);
      fetchVisits();
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSubmitting(false);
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
        setCompleteError(data.message || 'Failed to mark visit completed');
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

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            <span>Field Visits & Site Inspections</span>
            <span className="text-xs font-normal text-muted-foreground">({visits.length})</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Track planned on-site client appointments, physical address locations, and meeting outcomes
          </p>
        </div>

        {canCreate && (
          <Button size="sm" onClick={handleOpenSchedule} className="flex items-center gap-1.5 self-start sm:self-auto">
            <Plus className="w-3.5 h-3.5" />
            Schedule Field Visit
          </Button>
        )}
      </div>

      {/* Visits List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 bg-muted/40 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : visits.length === 0 ? (
        <Card className="border border-dashed border-border/70 p-10 text-center">
          <MapPin className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
          <p className="text-sm font-bold text-foreground mb-1">No field visits scheduled</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
            Schedule an on-site client visit to record agenda, assigned salesperson, and report visit outcomes.
          </p>
          {canCreate && (
            <Button size="sm" onClick={handleOpenSchedule}>
              Schedule First Visit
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
                className="bg-card border border-border/80 rounded-xl p-4 shadow-xs transition-all hover:border-primary/40 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Badge
                      variant="secondary"
                      className={`text-[11px] font-semibold capitalize px-2 py-0.5 ${
                        isCompleted
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                          : isCancelled
                          ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                          : 'bg-blue-500/10 text-blue-600 border-blue-500/20'
                      }`}
                    >
                      {visit.status}
                    </Badge>
                    <span className="font-bold text-sm text-foreground">
                      {visit.purpose || 'Field Visit'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>
                      {new Date(visit.scheduledAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                {/* Location & Salesperson Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground pt-1 border-t border-border/30">
                  {visit.location && (
                    <div className="flex items-center gap-1.5 text-foreground truncate">
                      <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="truncate">{visit.location}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <UserIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Salesperson: {visit.salespersonId?.name || 'Unassigned'}</span>
                  </div>
                </div>

                {/* Notes */}
                {visit.notes && (
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed bg-muted/30 p-2.5 rounded-lg border border-border/40">
                    {visit.notes}
                  </p>
                )}

                {/* Completed Details: Outcome & Next Action */}
                {isCompleted && (visit.outcome || visit.nextAction) && (
                  <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-lg text-xs space-y-1.5">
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
                    Created {new Date(visit.createdAt).toLocaleDateString()}
                  </div>

                  <div className="flex items-center gap-1.5">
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
              </div>
            );
          })}
        </div>
      )}

      {/* Schedule Visit Dialog */}
      <Dialog open={scheduleModalOpen} onOpenChange={setScheduleModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Schedule Field Visit</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleScheduleSubmit} className="space-y-4 py-2">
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

            <FormField label="Visit Purpose / Agenda" required>
              <Input
                placeholder="e.g. On-site technical demo & contract negotiation"
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                required
              />
            </FormField>

            <FormField label="Physical Location / Site Address">
              <Input
                placeholder="e.g. 500 Enterprise Way, Suite 200, Austin, TX"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </FormField>

            <FormField label="Preparation Notes">
              <textarea
                rows={3}
                placeholder="Key stakeholders attending, site entry requirements, special agenda items..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </FormField>

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setScheduleModalOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Scheduling...' : 'Schedule Visit'}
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
