'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  PhoneCall,
  Mail,
  Users,
  FileText,
  CheckSquare,
  Plus,
  Trash2,
  Clock,
  CheckCircle2,
  Calendar,
  MapPin,
  ExternalLink,
  Lock,
} from 'lucide-react';

const ACTIVITY_TYPES = [
  { key: 'note', label: 'Note', icon: FileText, color: 'text-amber-600 bg-amber-500/10', type: 'note', isInternal: false },
  { key: 'call', label: 'Call', icon: PhoneCall, color: 'text-blue-600 bg-blue-500/10', type: 'call', isInternal: false },
  { key: 'email', label: 'Email', icon: Mail, color: 'text-purple-600 bg-purple-500/10', type: 'email', isInternal: false },
  { key: 'meeting', label: 'Meeting', icon: Users, color: 'text-emerald-600 bg-emerald-500/10', type: 'meeting', isInternal: false },
  { key: 'task', label: 'Task', icon: CheckSquare, color: 'text-rose-600 bg-rose-500/10', type: 'task', isInternal: false },
];

const TICKET_ACTIVITY_TABS = [
  { key: 'reply', label: 'Reply to Customer', icon: Mail, color: 'text-blue-600 bg-blue-500/10', type: 'note', isInternal: false },
  { key: 'internal_note', label: 'Internal Note', icon: FileText, color: 'text-amber-600 bg-amber-500/10', type: 'note', isInternal: true },
  { key: 'task', label: 'Task', icon: CheckSquare, color: 'text-rose-600 bg-rose-500/10', type: 'task', isInternal: false },
  { key: 'call', label: 'Call', icon: PhoneCall, color: 'text-emerald-600 bg-emerald-500/10', type: 'call', isInternal: false },
];

export default function ActivityTimeline({ relatedToType, relatedToId, rollupCompanyId }) {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('activities.create');
  const canEdit = hasPermission('activities.edit');
  const canDelete = hasPermission('activities.delete');

  const isTicket = relatedToType === 'ticket';
  const availableTabs = isTicket ? TICKET_ACTIVITY_TABS : ACTIVITY_TYPES;

  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form state
  const [activeTab, setActiveTab] = useState(isTicket ? 'reply' : 'note');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [callOutcome, setCallOutcome] = useState('connected');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [location, setLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchActivities = useCallback(async () => {
    if (!rollupCompanyId && (!relatedToType || !relatedToId)) return;
    try {
      const url = rollupCompanyId
        ? `/api/activities?rollupCompanyId=${rollupCompanyId}`
        : `/api/activities?relatedToType=${relatedToType}&relatedToId=${relatedToId}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setActivities(data.activities || []);
        }
      }
    } catch (err) {
      console.error('Error loading activities:', err);
    } finally {
      setLoading(false);
    }
  }, [relatedToType, relatedToId, rollupCompanyId]);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (!rollupCompanyId && (!relatedToType || !relatedToId)) {
        if (isMounted) setLoading(false);
        return;
      }
      try {
        const url = rollupCompanyId
          ? `/api/activities?rollupCompanyId=${rollupCompanyId}`
          : `/api/activities?relatedToType=${relatedToType}&relatedToId=${relatedToId}`;
        const res = await fetch(url);
        if (res.ok && isMounted) {
          const data = await res.json();
          if (data.success) {
            setActivities(data.activities || []);
          }
        }
      } catch (err) {
        console.error('Error loading activities:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [relatedToType, relatedToId, rollupCompanyId]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Title is required');
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const targetType = relatedToType || (rollupCompanyId ? 'company' : '');
      const targetId = relatedToId || rollupCompanyId;
      const selectedTab = availableTabs.find((t) => t.key === activeTab) || availableTabs[0];
      const actualType = selectedTab.type || 'note';
      const isInternal = Boolean(selectedTab.isInternal);

      const payload = {
        type: actualType,
        isInternal,
        title: title.trim(),
        notes: notes.trim(),
        dueDate: (actualType === 'task' || actualType === 'meeting') && dueDate ? dueDate : null,
        relatedToType: targetType,
        relatedToId: targetId,
        callOutcome: actualType === 'call' ? callOutcome : null,
        durationMinutes: actualType === 'call' && durationMinutes !== '' ? parseInt(durationMinutes, 10) : null,
        location: actualType === 'meeting' ? location.trim() : '',
      };

      const res = await fetch('/api/activities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setTitle('');
        setNotes('');
        setDueDate('');
        setCallOutcome('connected');
        setDurationMinutes('');
        setLocation('');
        fetchActivities();
      } else {
        setFormError(data.message || 'Failed to log activity');
      }
    } catch (err) {
      setFormError(err.message || 'An error occurred');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleComplete(activity) {
    if (!canEdit) return;
    try {
      const res = await fetch(`/api/activities/${activity._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: !activity.completed }),
      });
      if (res.ok) {
        setActivities((prev) =>
          prev.map((a) => (a._id === activity._id ? { ...a, completed: !a.completed } : a))
        );
      }
    } catch (err) {
      console.error('Failed to toggle task completion:', err);
    }
  }

  async function handleDelete(id) {
    if (!canDelete) return;
    try {
      const res = await fetch(`/api/activities/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setActivities((prev) => prev.filter((a) => a._id !== id));
      }
    } catch (err) {
      console.error('Failed to delete activity:', err);
    }
  }

  function getTypeConfig(type) {
    return ACTIVITY_TYPES.find((t) => t.key === type) || ACTIVITY_TYPES[0];
  }

  return (
    <div className="space-y-6">
      {/* Quick Activity Logger */}
      {canCreate && (
        <Card className="border border-border/70 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/40">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {availableTabs.map((t) => {
                const Icon = t.icon;
                const isSelected = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleSubmit} className="space-y-3">
              {formError && <p className="text-xs text-destructive font-medium">{formError}</p>}

              <Input
                placeholder={
                  activeTab === 'reply'
                    ? 'Reply to customer or summary of update...'
                    : activeTab === 'internal_note'
                    ? 'Internal note (staff only, not visible to customer)...'
                    : activeTab === 'call'
                    ? 'Call summary (e.g. Support troubleshooting call)'
                    : activeTab === 'meeting'
                    ? 'Meeting title (e.g. Executive escalation review)'
                    : activeTab === 'task'
                    ? 'Task to accomplish (e.g. Follow up on engineering fix)'
                    : activeTab === 'email'
                    ? 'Email subject or summary'
                    : 'Note title...'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />

              <textarea
                rows={2}
                placeholder={
                  activeTab === 'internal_note'
                    ? 'Add internal investigation notes, logs, or escalation details...'
                    : activeTab === 'reply'
                    ? 'Write response or resolution details for the customer...'
                    : 'Add additional details, notes, or outcomes...'
                }
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />

              {/* Call-specific fields (Group B) */}
              {activeTab === 'call' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                      Call Outcome
                    </label>
                    <select
                      value={callOutcome}
                      onChange={(e) => setCallOutcome(e.target.value)}
                      className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="connected">Connected</option>
                      <option value="no-answer">No Answer</option>
                      <option value="voicemail">Left Voicemail</option>
                      <option value="busy">Busy</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                      Duration (Minutes)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      placeholder="e.g. 15"
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Meeting-specific fields (Group B) */}
              {activeTab === 'meeting' && (
                <div className="pt-0.5">
                  <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                    Meeting Location / Link
                  </label>
                  <Input
                    placeholder="e.g. 120 Main St, Conf Rm 4, or https://meet.google.com/..."
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                {(activeTab === 'task' || activeTab === 'meeting') ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Due / Date:</span>
                    <Input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-8 text-xs w-auto"
                    />
                  </div>
                ) : (
                  <div />
                )}

                <Button type="submit" size="sm" disabled={submitting} className="flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" />
                  {submitting ? 'Logging...' : `Log ${getTypeConfig(activeTab).label}`}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Activity Timeline List */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-foreground tracking-tight flex items-center justify-between">
          <span>Activity Timeline</span>
          <span className="text-xs font-normal text-muted-foreground">{activities.length} entries</span>
        </h3>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-muted/40 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : activities.length === 0 ? (
          <Card className="border border-dashed border-border/70 p-8 text-center">
            <Clock className="w-6 h-6 text-muted-foreground mx-auto mb-2 opacity-50" />
            <p className="text-xs font-medium text-foreground mb-1">No activities logged yet</p>
            <p className="text-xs text-muted-foreground">Use the logger above to log calls, emails, notes, or tasks.</p>
          </Card>
        ) : (
          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
            {activities.map((act) => {
              const config = getTypeConfig(act.type);
              const Icon = config.icon;
              const isTask = act.type === 'task';

              return (
                <div key={act._id} className="relative group">
                  {/* Icon on timeline track */}
                  <div
                    className={`absolute -left-6 top-1 w-6 h-6 rounded-full flex items-center justify-center ring-4 ring-background ${config.color}`}
                  >
                    <Icon className="w-3 h-3" />
                  </div>

                  <div className="bg-card border border-border rounded-xl p-4 shadow-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isTask && canEdit && (
                          <button
                            type="button"
                            onClick={() => handleToggleComplete(act)}
                            className="text-muted-foreground hover:text-primary transition-colors mt-0.5"
                            title={act.completed ? 'Mark incomplete' : 'Mark complete'}
                          >
                            <CheckCircle2
                              className={`w-4 h-4 ${
                                act.completed ? 'text-emerald-600 fill-emerald-100 dark:fill-emerald-950/40' : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                          </button>
                        )}
                        <span className={`font-semibold text-sm text-foreground ${act.completed ? 'line-through text-muted-foreground' : ''}`}>
                          {act.title}
                        </span>
                        <Badge variant="outline" className="text-[10px] capitalize px-1.5 py-0">
                          {act.type}
                        </Badge>
                        {act.isInternal && (
                          <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-[10px] flex items-center gap-1 font-semibold">
                            <Lock className="w-2.5 h-2.5" /> Internal Note
                          </Badge>
                        )}
                        {isTicket && !act.isInternal && act.type === 'note' && (
                          <Badge className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-[10px] flex items-center gap-1">
                            <Mail className="w-2.5 h-2.5" /> Customer Reply
                          </Badge>
                        )}
                        {act.callOutcome && (
                          <Badge
                            variant="secondary"
                            className={`text-[10px] capitalize px-1.5 py-0 ${
                              act.callOutcome === 'connected'
                                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                                : act.callOutcome === 'voicemail'
                                ? 'bg-amber-500/10 text-amber-600 border-amber-500/20'
                                : 'bg-slate-500/10 text-slate-600 border-slate-500/20'
                            }`}
                          >
                            {act.callOutcome}
                          </Badge>
                        )}
                        {act.durationMinutes !== null && act.durationMinutes !== undefined && (
                          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3 text-muted-foreground" />
                            {act.durationMinutes} min{act.durationMinutes !== 1 ? 's' : ''}
                          </span>
                        )}
                        {act.relatedEntity && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                            {act.relatedEntity.type === 'contact' ? `Contact: ${act.relatedEntity.name}` : act.relatedEntity.name}
                          </Badge>
                        )}
                        {isTask && act.completed && (
                          <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px]">
                            Completed
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(act.createdAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(act._id)}
                            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-muted-foreground hover:text-destructive"
                            title="Delete activity"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Meeting Location & Attendees (Group B) */}
                    {act.location && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground pt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        {act.location.startsWith('http') ? (
                          <a
                            href={act.location}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 hover:underline flex items-center gap-1"
                          >
                            {act.location}
                            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                          </a>
                        ) : (
                          <span>{act.location}</span>
                        )}
                      </div>
                    )}
                    {act.attendeeContactIds && act.attendeeContactIds.length > 0 && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Users className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>Attendees: {act.attendeeContactIds.map((c) => c.name || c).join(', ')}</span>
                      </div>
                    )}

                    {act.notes && (
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                        {act.notes}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/30">
                      <span>Logged by {act.ownerId?.name || 'System'}</span>
                      {act.dueDate && (
                        <span className="flex items-center gap-1 font-medium text-foreground">
                          <Calendar className="w-3 h-3 text-muted-foreground" />
                          Due {new Date(act.dueDate).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
