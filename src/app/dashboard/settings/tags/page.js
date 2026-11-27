'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import FormField from '@/components/dashboard/FormField';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Tag as TagIcon,
  Plus,
  Edit,
  Trash2,
  AlertCircle,
  Check,
  Calendar,
  Layers,
} from 'lucide-react';

const PALETTE = [
  '#3b82f6', // Blue
  '#10b981', // Emerald
  '#8b5cf6', // Violet
  '#f59e0b', // Amber
  '#ef4444', // Red
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#6366f1', // Indigo
  '#14b8a6', // Teal
  '#f97316', // Orange
  '#64748b', // Slate
  '#84cc16', // Lime
];

export default function TagsSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('tags.manage');

  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3b82f6');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingTag, setDeletingTag] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchTags = useCallback(async () => {
    try {
      const res = await fetch('/api/tags?includeCounts=true');
      if (res.ok) {
        const data = await res.json();
        setTags(data.tags || []);
      } else {
        setError('Failed to load tags');
      }
    } catch (err) {
      setError(err.message || 'Error fetching tags');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch('/api/tags?includeCounts=true');
        if (res.ok) {
          const data = await res.json();
          if (!ignore) setTags(data.tags || []);
        } else if (!ignore) {
          setError('Failed to load tags');
        }
      } catch (err) {
        if (!ignore) setError(err.message || 'Error fetching tags');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, []);

  function handleOpenCreate() {
    setEditingTag(null);
    setName('');
    setColor(PALETTE[0]);
    setModalError('');
    setModalOpen(true);
  }

  function handleOpenEdit(tag) {
    setEditingTag(tag);
    setName(tag.name);
    setColor(tag.color || '#3b82f6');
    setModalError('');
    setModalOpen(true);
  }

  async function handleSaveTag(e) {
    e.preventDefault();
    if (!name.trim()) {
      setModalError('Tag name is required');
      return;
    }

    setSaving(true);
    setModalError('');

    try {
      const url = editingTag ? `/api/tags/${editingTag._id}` : '/api/tags';
      const method = editingTag ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          color: color.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.message || 'Failed to save tag');
        setSaving(false);
        return;
      }

      setModalOpen(false);
      fetchTags();
    } catch (err) {
      setModalError(err.message || 'An error occurred');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingTag) return;
    setDeleting(true);
    setDeleteError('');

    try {
      const res = await fetch(`/api/tags/${deletingTag._id}`, {
        method: 'DELETE',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setDeleteError(data.message || 'Cannot delete tag because it is in use.');
        setDeleting(false);
        return;
      }

      setDeleteModalOpen(false);
      setDeletingTag(null);
      fetchTags();
    } catch (err) {
      setDeleteError(err.message || 'An error occurred during deletion');
    } finally {
      setDeleting(false);
    }
  }

  if (!canManage) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center">
        <Card className="p-8 border-destructive/20">
          <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-3" />
          <h2 className="text-lg font-bold text-foreground">Access Denied</h2>
          <p className="text-sm text-muted-foreground mt-1">
            You need the <code>tags.manage</code> permission to view and manage tag definitions.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Breadcrumb
          title="Managed Tags"
          subtitle="Define globally reusable, color-coded tags for categorizing Leads and Deals"
          crumbs={[{ label: 'Settings' }, { label: 'Tags' }]}
        />

        <Button onClick={handleOpenCreate} className="flex items-center gap-2">
          <Plus className="w-4 h-4" /> Create Tag
        </Button>
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg">
          {error}
        </div>
      )}

      {/* Tags List Card */}
      <Card className="border border-border/70 shadow-xs">
        <CardHeader className="pb-3 border-b border-border/40">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold text-foreground">All Tags</CardTitle>
              <CardDescription className="text-xs">
                Tags can be attached to Leads and Deals directly from record forms.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-xs">
              {tags.length} {tags.length === 1 ? 'Tag' : 'Tags'}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground animate-pulse">Loading tags...</div>
          ) : tags.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <TagIcon className="w-10 h-10 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-medium text-foreground">No tags defined yet</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Create tags with distinct colors to help organize sales leads and pipeline opportunities.
              </p>
              <Button size="sm" onClick={handleOpenCreate} className="mt-2">
                <Plus className="w-3.5 h-3.5 mr-1" /> Create Tag
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {tags.map((tag) => (
                <div
                  key={tag._id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: tag.color || '#3b82f6' }}
                    >
                      <TagIcon className="w-3 h-3" />
                      {tag.name}
                    </span>

                    <code className="text-xs text-muted-foreground font-mono">{tag.color}</code>
                  </div>

                  <div className="flex items-center gap-4">
                    {/* Usage count badge */}
                    <div className="text-xs text-muted-foreground">
                      {tag.usageCount > 0 ? (
                        <Badge variant="secondary" className="text-xs font-medium">
                          Used in {tag.usageCount} record{tag.usageCount === 1 ? '' : 's'}
                          {tag.leadCount > 0 && ` (${tag.leadCount} lead${tag.leadCount === 1 ? '' : 's'}`}
                          {tag.dealCount > 0 &&
                            `${tag.leadCount > 0 ? ', ' : ' ('}${tag.dealCount} deal${
                              tag.dealCount === 1 ? '' : 's'
                            })`}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-xs">Unused</span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => handleOpenEdit(tag)}
                        title="Edit Tag"
                      >
                        <Edit className="w-4 h-4" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                        onClick={() => {
                          setDeletingTag(tag);
                          setDeleteError('');
                          setDeleteModalOpen(true);
                        }}
                        title="Delete Tag"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Tag Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingTag ? `Edit Tag "${editingTag.name}"` : 'Create New Tag'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveTag} className="space-y-4 pt-2">
            {modalError && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive text-xs rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <FormField label="Tag Name" required helperText="Must be unique (case-insensitive)">
              <Input
                placeholder="e.g. Enterprise, High Value, Priority"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Color Palette" required>
              <div className="space-y-2.5">
                <div className="grid grid-cols-6 gap-2">
                  {PALETTE.map((c) => {
                    const isSelected = color.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        className="h-8 w-full rounded-lg flex items-center justify-center transition-all hover:scale-105 shadow-xs"
                        style={{ backgroundColor: c }}
                      >
                        {isSelected && <Check className="w-4 h-4 text-white stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <div
                    className="w-8 h-8 rounded-lg border border-border shrink-0 shadow-xs"
                    style={{ backgroundColor: color }}
                  />
                  <Input
                    placeholder="#3b82f6"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </FormField>

            {/* Tag preview */}
            <div className="p-3 bg-muted/30 rounded-xl space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Preview
              </span>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-white shadow-xs"
                style={{ backgroundColor: color || '#3b82f6' }}
              >
                <TagIcon className="w-3 h-3" />
                {name.trim() || 'Tag Name'}
              </span>
            </div>

            <DialogFooter className="pt-3">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingTag ? 'Update Tag' : 'Create Tag'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Tag Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeletingTag(null);
          setDeleteError('');
        }}
        onConfirm={handleDeleteConfirm}
        title={`Delete Tag "${deletingTag?.name}"`}
        message={
          deleteError
            ? deleteError
            : deletingTag?.usageCount > 0
            ? `Cannot delete tag "${deletingTag?.name}" because it is currently assigned to ${deletingTag.usageCount} record(s). Detach the tag from all records before deleting.`
            : `Are you sure you want to permanently delete the tag "${deletingTag?.name}"?`
        }
        isDeleting={deleting}
      />
    </div>
  );
}
