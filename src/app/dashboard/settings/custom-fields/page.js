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
  Sliders,
  Plus,
  ArrowUp,
  ArrowDown,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  Layers,
  Contact,
  Building2,
  UserCheck,
  CircleDollarSign,
} from 'lucide-react';

const ENTITY_TABS = [
  { key: 'contact', label: 'Contacts', icon: Contact },
  { key: 'company', label: 'Companies', icon: Building2 },
  { key: 'lead', label: 'Leads', icon: UserCheck },
  { key: 'deal', label: 'Deals', icon: CircleDollarSign },
];

const FIELD_TYPES = [
  { value: 'text', label: 'Text (Single line)' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'boolean', label: 'Boolean (Yes/No)' },
  { value: 'select', label: 'Select (Dropdown)' },
  { value: 'multiselect', label: 'Multi-Select' },
  { value: 'url', label: 'URL / Link' },
  { value: 'email', label: 'Email Address' },
  { value: 'phone', label: 'Phone Number' },
];

export default function CustomFieldsSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('customFields.manage');

  const [activeTab, setActiveTab] = useState('contact');
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingField, setEditingField] = useState(null);
  const [form, setForm] = useState({
    label: '',
    key: '',
    type: 'text',
    options: [],
    required: false,
    isActive: true,
  });
  const [newOptionInput, setNewOptionInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingField, setDeletingField] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchFields = useCallback(async (entity = activeTab) => {
    try {
      const res = await fetch(`/api/custom-fields?entityType=${entity}`);
      if (res.ok) {
        const data = await res.json();
        setFields(data.customFields || []);
      } else {
        setError('Failed to load custom fields');
      }
    } catch (err) {
      setError(err.message || 'Error fetching custom fields');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch(`/api/custom-fields?entityType=${activeTab}`);
        if (res.ok) {
          const data = await res.json();
          if (!ignore) {
            setFields(data.customFields || []);
          }
        } else if (!ignore) {
          setError('Failed to load custom fields');
        }
      } catch (err) {
        if (!ignore) setError(err.message || 'Error fetching custom fields');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [activeTab]);

  function handleOpenCreate() {
    setEditingField(null);
    setForm({
      label: '',
      key: '',
      type: 'text',
      options: [],
      required: false,
      isActive: true,
    });
    setNewOptionInput('');
    setModalError('');
    setModalOpen(true);
  }

  function handleOpenEdit(field) {
    setEditingField(field);
    setForm({
      label: field.label,
      key: field.key,
      type: field.type,
      options: Array.isArray(field.options) ? [...field.options] : [],
      required: Boolean(field.required),
      isActive: Boolean(field.isActive),
    });
    setNewOptionInput('');
    setModalError('');
    setModalOpen(true);
  }

  function handleLabelChange(val) {
    // If creating new and key matches previously auto-generated slug, update key
    const autoKey = val.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 40);
    if (!editingField) {
      setForm((prev) => ({
        ...prev,
        label: val,
        key: autoKey,
      }));
    } else {
      setForm((prev) => ({ ...prev, label: val }));
    }
  }

  function handleAddOption() {
    const trimmed = newOptionInput.trim();
    if (!trimmed) return;
    if (form.options.includes(trimmed)) return;
    setForm((prev) => ({ ...prev, options: [...prev.options, trimmed] }));
    setNewOptionInput('');
  }

  function handleRemoveOption(index) {
    setForm((prev) => ({
      ...prev,
      options: prev.options.filter((_, i) => i !== index),
    }));
  }

  async function handleSaveField(e) {
    e.preventDefault();
    setSaving(true);
    setModalError('');

    try {
      if (['select', 'multiselect'].includes(form.type) && form.options.length === 0) {
        setModalError('Please add at least one option for select / multiselect fields');
        setSaving(false);
        return;
      }

      if (!editingField) {
        // Create new
        const payload = {
          entityType: activeTab,
          key: form.key.trim().toLowerCase(),
          label: form.label.trim(),
          type: form.type,
          options: form.options,
          required: form.required,
          isActive: form.isActive,
          order: fields.length,
        };

        const res = await fetch('/api/custom-fields', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          setModalError(data.message || 'Failed to create custom field');
          setSaving(false);
          return;
        }
      } else {
        // Update existing
        const payload = {
          label: form.label.trim(),
          options: form.options,
          required: form.required,
          isActive: form.isActive,
        };

        const res = await fetch(`/api/custom-fields/${editingField._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          setModalError(data.message || 'Failed to update custom field');
          setSaving(false);
          return;
        }
      }

      setModalOpen(false);
      fetchFields(activeTab);
    } catch (err) {
      setModalError(err.message || 'An error occurred');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(field) {
    try {
      const res = await fetch(`/api/custom-fields/${field._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !field.isActive }),
      });
      if (res.ok) {
        fetchFields(activeTab);
      }
    } catch (err) {
      console.error('Failed to toggle field active status:', err);
    }
  }

  async function handleMoveOrder(index, direction) {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= fields.length) return;

    const currentField = fields[index];
    const targetField = fields[targetIndex];

    try {
      await Promise.all([
        fetch(`/api/custom-fields/${currentField._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order: targetIndex }),
        }),
        fetch(`/api/custom-fields/${targetField._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order: index }),
        }),
      ]);

      fetchFields(activeTab);
    } catch (err) {
      console.error('Failed to reorder fields:', err);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingField) return;
    setDeleting(true);
    setDeleteError('');

    try {
      const res = await fetch(`/api/custom-fields/${deletingField._id}`, {
        method: 'DELETE',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setDeleteError(data.message || 'Cannot delete field.');
        setDeleting(false);
        return;
      }

      setDeleteModalOpen(false);
      setDeletingField(null);
      fetchFields(activeTab);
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
            You need the <code>customFields.manage</code> permission to view and edit custom fields.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Breadcrumb
          title="Custom Field Definitions"
          subtitle="Configure dynamic attributes for Contacts, Companies, Leads, and Deals"
          crumbs={[{ label: 'Settings' }, { label: 'Custom Fields' }]}
        />

        <Button onClick={handleOpenCreate} className="flex items-center gap-2">
          <Plus className="w-4 h-4" /> Add Field
        </Button>
      </div>

      {/* Entity Tabs */}
      <div className="flex items-center gap-2 border-b border-border/60 pb-1 overflow-x-auto no-scrollbar">
        {ENTITY_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg">
          {error}
        </div>
      )}

      {/* Fields List Card */}
      <Card className="border border-border/70 shadow-xs">
        <CardHeader className="pb-3 border-b border-border/40">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold text-foreground">
                {ENTITY_TABS.find((t) => t.key === activeTab)?.label} Fields
              </CardTitle>
              <CardDescription className="text-xs">
                Active custom fields appear automatically on Add/Edit forms and detail pages.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-xs">
              {fields.length} {fields.length === 1 ? 'Field' : 'Fields'}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground animate-pulse">
              Loading custom fields...
            </div>
          ) : fields.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Sliders className="w-10 h-10 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-medium text-foreground">No custom fields defined for {activeTab}s</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Create your first field definition to capture tailored data points.
              </p>
              <Button size="sm" onClick={handleOpenCreate} className="mt-2">
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Custom Field
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {fields.map((field, index) => (
                <div
                  key={field._id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3">
                    {/* Order buttons */}
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-foreground"
                        disabled={index === 0}
                        onClick={() => handleMoveOrder(index, 'up')}
                        title="Move Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-foreground"
                        disabled={index === fields.length - 1}
                        onClick={() => handleMoveOrder(index, 'down')}
                        title="Move Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-foreground">{field.label}</span>
                        <code className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono">
                          {field.key}
                        </code>
                        {field.required && (
                          <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">
                            Required
                          </Badge>
                        )}
                        {field.isActive ? (
                          <Badge className="text-[10px] px-1.5 py-0 h-4 bg-emerald-500/15 text-emerald-600 border-emerald-500/20">
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 text-muted-foreground">
                            Inactive
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className="text-[11px] font-normal uppercase tracking-wider">
                          {field.type}
                        </Badge>
                        {['select', 'multiselect'].includes(field.type) && field.options?.length > 0 && (
                          <span>
                            Options: {field.options.slice(0, 3).join(', ')}
                            {field.options.length > 3 && ` +${field.options.length - 3} more`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 self-end sm:self-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggleActive(field)}
                      className={`h-8 text-xs font-medium ${
                        field.isActive
                          ? 'text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/20'
                          : 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
                      }`}
                    >
                      {field.isActive ? 'Deactivate' : 'Activate'}
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-foreground"
                      onClick={() => handleOpenEdit(field)}
                      title="Edit Field"
                    >
                      <Edit className="w-4 h-4" />
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                      onClick={() => {
                        setDeletingField(field);
                        setDeleteError('');
                        setDeleteModalOpen(true);
                      }}
                      title="Delete Field"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Field Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingField ? `Edit "${editingField.label}"` : `Add Custom Field (${activeTab})`}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveField} className="space-y-4 pt-2">
            {modalError && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive text-xs rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <FormField label="Display Label" required>
              <Input
                placeholder="e.g. Industry Vertical"
                value={form.label}
                onChange={(e) => handleLabelChange(e.target.value)}
                required
              />
            </FormField>

            <FormField
              label="Field Key (Internal Name)"
              required
              helperText={
                editingField
                  ? 'Key is immutable once created to preserve historical data mapping.'
                  : 'Lowercase letters, numbers, and underscores only.'
              }
            >
              <Input
                placeholder="e.g. industry_vertical"
                value={form.key}
                disabled={Boolean(editingField)}
                onChange={(e) =>
                  setForm({
                    ...form,
                    key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                  })
                }
                required
              />
            </FormField>

            {!editingField && (
              <FormField label="Field Type" required>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  {FIELD_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </FormField>
            )}

            {/* Options editor for select / multiselect */}
            {['select', 'multiselect'].includes(form.type) && (
              <FormField label="Options List" required helperText="Provide the selectable options for this dropdown">
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <Input
                      placeholder="Add an option..."
                      value={newOptionInput}
                      onChange={(e) => setNewOptionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddOption();
                        }
                      }}
                    />
                    <Button type="button" variant="secondary" onClick={handleAddOption} className="shrink-0">
                      Add
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 p-2 bg-muted/40 rounded-lg min-h-[40px] max-h-36 overflow-y-auto">
                    {form.options.length === 0 ? (
                      <span className="text-xs text-muted-foreground self-center">No options added yet</span>
                    ) : (
                      form.options.map((opt, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-background border border-border text-xs font-medium text-foreground"
                        >
                          {opt}
                          <button
                            type="button"
                            onClick={() => handleRemoveOption(i)}
                            className="hover:text-destructive transition-colors ml-0.5"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </FormField>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.required}
                  onChange={(e) => setForm({ ...form, required: e.target.checked })}
                  className="rounded border-input text-primary focus:ring-primary h-4 w-4"
                />
                <span>Required Field</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded border-input text-primary focus:ring-primary h-4 w-4"
                />
                <span>Active in Forms</span>
              </label>
            </div>

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingField ? 'Update Field' : 'Create Field'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete / Deactivate Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeletingField(null);
          setDeleteError('');
        }}
        onConfirm={handleDeleteConfirm}
        title={`Delete Custom Field "${deletingField?.label}"`}
        message={
          deleteError
            ? deleteError
            : `Are you sure you want to permanently delete "${deletingField?.label}" (${deletingField?.key})? If historical records exist or this field was ever active, deletion will be blocked and deactivation must be used instead.`
        }
        isDeleting={deleting}
      />
    </div>
  );
}
