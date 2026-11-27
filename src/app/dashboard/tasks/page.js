'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import FormField from '../../../components/dashboard/FormField';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import {
  CheckSquare,
  Calendar,
  Clock,
  AlertCircle,
  CheckCircle2,
  Plus,
  Trash2,
  Building2,
  Contact,
  UserCheck,
  CircleDollarSign,
} from 'lucide-react';

export default function TasksPage() {
  const { user, hasPermission } = useAuth();
  const canCreate = hasPermission('activities.create');
  const canEdit = hasPermission('activities.edit');
  const canDelete = hasPermission('activities.delete');

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  // Add Task Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    notes: '',
    dueDate: '',
    relatedToType: 'contact',
    relatedToId: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Parent entity candidates for selector
  const [parentOptions, setParentOptions] = useState([]);

  async function fetchTasks() {
    setLoading(true);
    try {
      const res = await fetch('/api/activities?owner=me&type=task');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setTasks(data.activities || []);
        }
      }
    } catch (err) {
      console.error('Error loading tasks:', err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchParentOptions(type) {
    try {
      let endpoint = '';
      if (type === 'contact') endpoint = '/api/contacts?limit=50';
      else if (type === 'company') endpoint = '/api/companies?limit=50';
      else if (type === 'lead') endpoint = '/api/leads?limit=50';
      else if (type === 'deal') endpoint = '/api/deals?limit=50';

      if (endpoint) {
        const res = await fetch(endpoint);
        if (res.ok) {
          const data = await res.json();
          const items = data.contacts || data.companies || data.leads || data.deals || [];
          setParentOptions(items);
          if (items.length > 0 && !form.relatedToId) {
            setForm((prev) => ({ ...prev, relatedToId: items[0]._id }));
          }
        }
      }
    } catch (err) {
      console.error('Failed to load parent options:', err);
    }
  }

  useEffect(() => {
    fetchTasks();
  }, []);

  useEffect(() => {
    if (modalOpen) {
      fetchParentOptions(form.relatedToType);
    }
  }, [modalOpen, form.relatedToType]);

  async function handleToggleComplete(task) {
    if (!canEdit) return;
    try {
      const newStatus = !task.completed;
      const res = await fetch(`/api/activities/${task._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: newStatus }),
      });
      if (res.ok) {
        setTasks((prev) =>
          prev.map((t) => (t._id === task._id ? { ...t, completed: newStatus } : t))
        );
      }
    } catch (err) {
      console.error('Failed to toggle task:', err);
    }
  }

  async function handleDelete(id) {
    if (!canDelete) return;
    try {
      const res = await fetch(`/api/activities/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setTasks((prev) => prev.filter((t) => t._id !== id));
      }
    } catch (err) {
      console.error('Failed to delete task:', err);
    }
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Task title is required');
      return;
    }
    if (!form.relatedToId) {
      setFormError('Please select a related entity');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        type: 'task',
        title: form.title.trim(),
        notes: form.notes.trim(),
        dueDate: form.dueDate ? form.dueDate : null,
        relatedToType: form.relatedToType,
        relatedToId: form.relatedToId,
      };

      const res = await fetch('/api/activities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setModalOpen(false);
        setForm({
          title: '',
          notes: '',
          dueDate: '',
          relatedToType: 'contact',
          relatedToId: '',
        });
        fetchTasks();
      } else {
        setFormError(data.message || 'Failed to create task');
      }
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  // Categorize tasks
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const overdueTasks = tasks.filter((t) => !t.completed && t.dueDate && new Date(t.dueDate) < now);
  const upcomingTasks = tasks.filter(
    (t) => !t.completed && (!t.dueDate || new Date(t.dueDate) >= now)
  );
  const completedTasks = tasks.filter((t) => t.completed);

  function getParentIcon(type) {
    switch (type) {
      case 'company':
        return Building2;
      case 'contact':
        return Contact;
      case 'lead':
        return UserCheck;
      case 'deal':
        return CircleDollarSign;
      default:
        return CheckSquare;
    }
  }

  function renderTaskList(taskList, emptyMsg) {
    if (taskList.length === 0) {
      return (
        <div className="py-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-border/60">
          {emptyMsg}
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        {taskList.map((task) => {
          const ParentIcon = getParentIcon(task.relatedToType);
          const isOverdue = !task.completed && task.dueDate && new Date(task.dueDate) < now;

          return (
            <div
              key={task._id}
              className={`p-4 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                task.completed
                  ? 'bg-muted/30 border-border/40 opacity-75'
                  : isOverdue
                  ? 'bg-rose-500/5 border-rose-500/30'
                  : 'bg-card border-border shadow-xs hover:border-primary/40'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => handleToggleComplete(task)}
                  className="mt-0.5 text-muted-foreground hover:text-primary transition-colors shrink-0"
                >
                  <CheckCircle2
                    className={`w-5 h-5 ${
                      task.completed
                        ? 'text-emerald-600 fill-emerald-100 dark:fill-emerald-950/40'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                </button>

                <div className="space-y-1 min-w-0">
                  <p
                    className={`text-sm font-semibold text-foreground truncate ${
                      task.completed ? 'line-through text-muted-foreground' : ''
                    }`}
                  >
                    {task.title}
                  </p>

                  {task.notes && <p className="text-xs text-muted-foreground line-clamp-2">{task.notes}</p>}

                  <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap pt-1">
                    {task.dueDate && (
                      <span
                        className={`flex items-center gap-1 font-medium ${
                          isOverdue ? 'text-rose-600 font-bold' : 'text-foreground'
                        }`}
                      >
                        <Calendar className="w-3 h-3" />
                        {new Date(task.dueDate).toLocaleDateString()}
                        {isOverdue && ' (Overdue)'}
                      </span>
                    )}

                    {task.relatedEntity && (
                      <Badge variant="outline" className="text-[10px] capitalize flex items-center gap-1">
                        <ParentIcon className="w-2.5 h-2.5" />
                        {task.relatedToType}: {task.relatedEntity.name}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleDelete(task._id)}
                  className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
                  title="Delete task"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Breadcrumb
          title="My Tasks"
          subtitle="Manage scheduled meetings, client follow-ups, and action items"
          crumbs={[{ label: 'Tasks' }]}
        />

        {canCreate && (
          <Button onClick={() => setModalOpen(true)} className="rounded-full flex items-center gap-2 self-start sm:self-auto">
            <Plus className="w-4 h-4" /> Add Task
          </Button>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-muted/40 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Overdue Section */}
          {overdueTasks.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-rose-600 uppercase tracking-wider flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                Overdue Tasks ({overdueTasks.length})
              </h2>
              {renderTaskList(overdueTasks, 'No overdue tasks.')}
            </div>
          )}

          {/* Upcoming Section */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-foreground tracking-tight flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              Upcoming & Due Tasks ({upcomingTasks.length})
            </h2>
            {renderTaskList(upcomingTasks, 'No pending tasks right now. Great job!')}
          </div>

          {/* Completed Section */}
          {completedTasks.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-border/50">
              <h2 className="text-sm font-bold text-muted-foreground tracking-tight flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Completed Tasks ({completedTasks.length})
              </h2>
              {renderTaskList(completedTasks, 'No completed tasks yet.')}
            </div>
          )}
        </div>
      )}

      {/* Add Task Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Task</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateTask} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <FormField label="Task Title" required>
              <Input
                placeholder="e.g. Call client for contract review"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Related To" required>
                <select
                  value={form.relatedToType}
                  onChange={(e) => {
                    const newType = e.target.value;
                    setForm({ ...form, relatedToType: newType, relatedToId: '' });
                  }}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="contact">Contact</option>
                  <option value="company">Company</option>
                  <option value="lead">Lead</option>
                  <option value="deal">Deal</option>
                </select>
              </FormField>

              <FormField label="Select Record" required>
                <select
                  value={form.relatedToId}
                  onChange={(e) => setForm({ ...form, relatedToId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  required
                >
                  <option value="">Choose {form.relatedToType}...</option>
                  {parentOptions.map((opt) => (
                    <option key={opt._id} value={opt._id}>
                      {opt.name || opt.title}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <FormField label="Due Date">
              <Input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </FormField>

            <FormField label="Notes">
              <textarea
                rows={2}
                placeholder="Additional notes or checklist..."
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
                {saving ? 'Creating...' : 'Create Task'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
