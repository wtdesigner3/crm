'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Zap,
  Plus,
  Edit,
  Trash2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  History,
  Tag,
  CheckSquare,
  Bell,
  Sliders,
  Play,
  RotateCcw,
  Check,
} from 'lucide-react';

const ENTITY_OPTIONS = [
  { value: 'contact', label: 'Contacts' },
  { value: 'company', label: 'Companies' },
  { value: 'lead', label: 'Leads' },
  { value: 'deal', label: 'Deals' },
  { value: 'ticket', label: 'Tickets' },
];

const STANDARD_FIELDS = {
  contact: [
    { value: 'name', label: 'Name' },
    { value: 'email', label: 'Email' },
    { value: 'phone', label: 'Phone' },
    { value: 'title', label: 'Title' },
    { value: 'source', label: 'Source' },
  ],
  company: [
    { value: 'name', label: 'Company Name' },
    { value: 'industry', label: 'Industry' },
    { value: 'website', label: 'Website' },
    { value: 'phone', label: 'Phone' },
  ],
  lead: [
    { value: 'name', label: 'Lead Name' },
    { value: 'email', label: 'Email' },
    { value: 'companyName', label: 'Company Name' },
    { value: 'status', label: 'Status' },
    { value: 'source', label: 'Source' },
  ],
  deal: [
    { value: 'title', label: 'Deal Title' },
    { value: 'value', label: 'Deal Value' },
    { value: 'currency', label: 'Currency' },
  ],
  ticket: [
    { value: 'subject', label: 'Subject' },
    { value: 'priority', label: 'Priority' },
    { value: 'status', label: 'Status' },
    { value: 'category', label: 'Category' },
    { value: 'source', label: 'Source' },
  ],
};

const OPERATOR_OPTIONS = [
  { value: 'equals', label: 'Equals' },
  { value: 'not_equals', label: 'Does not equal' },
  { value: 'contains', label: 'Contains' },
  { value: 'greater_than', label: 'Greater than' },
  { value: 'less_than', label: 'Less than' },
  { value: 'is_set', label: 'Is set (not empty)' },
  { value: 'is_not_set', label: 'Is not set (empty)' },
];

export default function WorkflowsSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('workflows.manage');

  const [activeTab, setActiveTab] = useState('workflows'); // 'workflows' | 'runs'
  const [selectedEntity, setSelectedEntity] = useState('all');
  const [workflows, setWorkflows] = useState([]);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [runsLoading, setRunsLoading] = useState(false);
  const [error, setError] = useState('');

  // Available tags and users for action configuration
  const [availableTags, setAvailableTags] = useState([]);
  const [availableUsers, setAvailableUsers] = useState([]);
  const [availableCustomFields, setAvailableCustomFields] = useState([]);

  // Create / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWf, setEditingWf] = useState(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Form fields
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formEntity, setFormEntity] = useState('lead');
  const [formTrigger, setFormTrigger] = useState('record_created');
  const [formConditionLogic, setFormConditionLogic] = useState('all');
  const [formConditions, setFormConditions] = useState([]);
  const [formActions, setFormActions] = useState([]);
  const [formIsActive, setFormIsActive] = useState(true);

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingWf, setDeletingWf] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Load auxiliary data (tags, users)
  const fetchAuxData = useCallback(async () => {
    try {
      const [tagsRes, usersRes] = await Promise.all([
        fetch('/api/tags'),
        fetch('/api/user'),
      ]);
      if (tagsRes.ok) {
        const data = await tagsRes.json();
        setAvailableTags(data.tags || []);
      }
      if (usersRes.ok) {
        const data = await usersRes.json();
        setAvailableUsers(data.data || data.users || []);
      }
    } catch (err) {
      console.error('Failed to load aux data:', err);
    }
  }, []);

  // Fetch workflows
  const fetchWorkflows = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const url = selectedEntity === 'all' ? '/api/workflows' : `/api/workflows?entityType=${selectedEntity}`;
      const res = await fetch(url);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || 'Failed to fetch workflows');
      }
      const data = await res.json();
      setWorkflows(data.workflows || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedEntity]);

  // Fetch runs
  const fetchRuns = useCallback(async () => {
    try {
      setRunsLoading(true);
      const res = await fetch('/api/workflows/runs');
      if (res.ok) {
        const data = await res.json();
        setRuns(data.runs || []);
      }
    } catch (err) {
      console.error('Failed to fetch runs:', err);
    } finally {
      setRunsLoading(false);
    }
  }, []);

  // Fetch custom fields for selected entity type
  const fetchCustomFieldsForEntity = useCallback(async (entityType) => {
    try {
      const res = await fetch(`/api/custom-fields?entityType=${entityType}&activeOnly=true`);
      if (res.ok) {
        const data = await res.json();
        setAvailableCustomFields(data.customFields || []);
      }
    } catch (err) {
      console.error('Failed to fetch custom fields:', err);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchAuxData();
  }, [fetchAuxData]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchWorkflows();
  }, [fetchWorkflows]);

  useEffect(() => {
    if (activeTab === 'runs') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchRuns();
    }
  }, [activeTab, fetchRuns]);

  useEffect(() => {
    if (modalOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchCustomFieldsForEntity(formEntity);
    }
  }, [modalOpen, formEntity, fetchCustomFieldsForEntity]);

  // Open Create Modal
  function handleOpenCreate() {
    setEditingWf(null);
    setFormName('');
    setFormDesc('');
    setFormEntity('lead');
    setFormTrigger('record_created');
    setFormConditionLogic('all');
    setFormConditions([]);
    setFormActions([
      {
        type: 'create_task',
        params: {
          title: 'Follow up on new lead',
          dueDateOffsetDays: 2,
          assigneeType: 'record_owner',
        },
      },
    ]);
    setFormIsActive(true);
    setModalError('');
    setModalOpen(true);
  }

  // Open Edit Modal
  function handleOpenEdit(wf) {
    setEditingWf(wf);
    setFormName(wf.name || '');
    setFormDesc(wf.description || '');
    setFormEntity(wf.entityType || 'lead');
    setFormTrigger(wf.trigger || 'record_created');
    setFormConditionLogic(wf.conditionLogic || 'all');
    setFormConditions(Array.isArray(wf.conditions) ? JSON.parse(JSON.stringify(wf.conditions)) : []);
    setFormActions(Array.isArray(wf.actions) ? JSON.parse(JSON.stringify(wf.actions)) : []);
    setFormIsActive(wf.isActive !== undefined ? wf.isActive : true);
    setModalError('');
    setModalOpen(true);
  }

  // Toggle workflow active status directly
  async function handleToggleActive(wf) {
    try {
      const res = await fetch(`/api/workflows/${wf._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !wf.isActive }),
      });
      if (res.ok) {
        setWorkflows((prev) =>
          prev.map((item) => (item._id === wf._id ? { ...item, isActive: !item.isActive } : item))
        );
      }
    } catch (err) {
      console.error('Failed to toggle workflow active status:', err);
    }
  }

  // Add condition row
  function handleAddCondition() {
    const defaultField = STANDARD_FIELDS[formEntity]?.[0]?.value || 'name';
    setFormConditions([
      ...formConditions,
      { field: defaultField, operator: 'equals', value: '' },
    ]);
  }

  // Remove condition row
  function handleRemoveCondition(index) {
    setFormConditions(formConditions.filter((_, i) => i !== index));
  }

  // Update condition row
  function handleUpdateCondition(index, field, value) {
    const updated = [...formConditions];
    updated[index] = { ...updated[index], [field]: value };
    setFormConditions(updated);
  }

  // Add action row
  function handleAddAction() {
    setFormActions([
      ...formActions,
      {
        type: 'notify_user',
        params: {
          message: 'Notification triggered by workflow',
          recipientType: 'record_owner',
        },
      },
    ]);
  }

  // Remove action row
  function handleRemoveAction(index) {
    setFormActions(formActions.filter((_, i) => i !== index));
  }

  // Update action type
  function handleActionTypeChange(index, newType) {
    const updated = [...formActions];
    let defaultParams = {};
    if (newType === 'create_task') {
      defaultParams = { title: 'Automated Task', dueDateOffsetDays: 1, assigneeType: 'record_owner' };
    } else if (newType === 'add_tag') {
      defaultParams = { tagId: availableTags[0]?._id || '' };
    } else if (newType === 'update_field') {
      defaultParams = { field: availableCustomFields[0] ? `customFields.${availableCustomFields[0].key}` : '', value: '' };
    } else if (newType === 'notify_user') {
      defaultParams = { message: 'Workflow notification', recipientType: 'record_owner' };
    } else if (newType === 'send_email') {
      defaultParams = {
        subjectTemplate: 'Update regarding {{name}}',
        bodyTemplate: 'Hello,\n\nThis is an automated update regarding your record.\n\nThank you.',
        recipientType: 'contact',
        customRecipientEmail: '',
      };
    }
    updated[index] = { type: newType, params: defaultParams };
    setFormActions(updated);
  }

  // Update action params
  function handleUpdateActionParam(index, paramKey, paramValue) {
    const updated = [...formActions];
    updated[index].params = { ...updated[index].params, [paramKey]: paramValue };
    setFormActions(updated);
  }

  // Save workflow (Create / Edit)
  async function handleSaveWorkflow(e) {
    e.preventDefault();
    if (!formName.trim()) {
      setModalError('Workflow name is required');
      return;
    }

    if (formActions.length === 0) {
      setModalError('Please add at least one action');
      return;
    }

    setSaving(true);
    setModalError('');

    try {
      const payload = {
        name: formName.trim(),
        description: formDesc.trim(),
        entityType: formEntity,
        trigger: formTrigger,
        conditionLogic: formConditionLogic,
        conditions: formConditions,
        actions: formActions,
        isActive: formIsActive,
      };

      const url = editingWf ? `/api/workflows/${editingWf._id}` : '/api/workflows';
      const method = editingWf ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save workflow');
      }

      setModalOpen(false);
      fetchWorkflows();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // Delete workflow
  async function handleDeleteWorkflow() {
    if (!deletingWf) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/workflows/${deletingWf._id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || 'Failed to delete workflow');
      }
      setDeleteModalOpen(false);
      setDeletingWf(null);
      fetchWorkflows();
    } catch (err) {
      console.error('Delete error:', err);
    } finally {
      setDeleting(false);
    }
  }

  if (!canManage) {
    return (
      <div className="p-8 max-w-5xl mx-auto text-center">
        <div className="p-6 bg-destructive/10 text-destructive rounded-xl border border-destructive/20 inline-block">
          <AlertCircle className="w-8 h-8 mx-auto mb-2" />
          <h2 className="text-lg font-bold">Access Restricted</h2>
          <p className="text-sm mt-1">You require the &quot;workflows.manage&quot; permission to manage automated workflows.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Breadcrumb
          title="Workflows & Automation"
          subtitle="Configure event-driven automation rules, automated tasks, tag attachments, and audit logs"
          crumbs={[{ label: 'Settings' }, { label: 'Workflows' }]}
        />
        <Button onClick={handleOpenCreate} className="flex items-center gap-2 self-start sm:self-auto">
          <Plus className="w-4 h-4" />
          Create Workflow
        </Button>
      </div>

      {/* Main Tabs */}
      <div className="flex items-center border-b border-border space-x-6">
        <button
          onClick={() => setActiveTab('workflows')}
          className={`pb-3 text-sm font-semibold transition-colors relative flex items-center gap-2 ${
            activeTab === 'workflows'
              ? 'text-primary border-b-2 border-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Zap className="w-4 h-4" />
          Active Workflows
          <Badge variant="secondary" className="ml-1 text-xs">
            {workflows.length}
          </Badge>
        </button>
        <button
          onClick={() => setActiveTab('runs')}
          className={`pb-3 text-sm font-semibold transition-colors relative flex items-center gap-2 ${
            activeTab === 'runs'
              ? 'text-primary border-b-2 border-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <History className="w-4 h-4" />
          Execution Audit Logs
        </button>
      </div>

      {activeTab === 'workflows' && (
        <div className="space-y-6">
          {/* Entity Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setSelectedEntity('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                selectedEntity === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              All Entities
            </button>
            {ENTITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setSelectedEntity(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors capitalize ${
                  selectedEntity === opt.value
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Workflow List Table / Cards */}
          {loading ? (
            <div className="p-12 text-center text-muted-foreground text-sm">Loading workflows...</div>
          ) : workflows.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-12 text-center">
                <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                  <Zap className="w-6 h-6" />
                </div>
                <h3 className="font-semibold text-base text-foreground">No workflows configured</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Automate task assignments, tag updates, and notifications whenever records are created or updated.
                </p>
                <Button onClick={handleOpenCreate} size="sm" className="mt-4">
                  Create First Workflow
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {workflows.map((wf) => (
                <Card key={wf._id} className="overflow-hidden border border-border hover:shadow-xs transition-shadow">
                  <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    {/* Left details */}
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-bold text-foreground text-base">{wf.name}</span>
                        <Badge variant="outline" className="capitalize text-xs font-semibold">
                          {wf.entityType}
                        </Badge>
                        <Badge
                          variant="secondary"
                          className="text-xs font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                        >
                          {wf.trigger.replace('_', ' ')}
                        </Badge>
                        <button
                          onClick={() => handleToggleActive(wf)}
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold transition-colors ${
                            wf.isActive
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-400'
                          }`}
                        >
                          {wf.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </div>

                      {wf.description && (
                        <p className="text-xs text-muted-foreground line-clamp-1">{wf.description}</p>
                      )}

                      {/* Rule configuration summary */}
                      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap pt-1">
                        <span>
                          <strong>{wf.conditions?.length || 0}</strong> condition(s) ({wf.conditionLogic?.toUpperCase()})
                        </span>
                        <span>•</span>
                        <span>
                          <strong>{wf.actions?.length || 0}</strong> action(s)
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          {wf.stats?.successfulRuns || 0} success / {wf.stats?.totalRuns || 0} total runs
                        </span>
                      </div>
                    </div>

                    {/* Right actions */}
                    <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenEdit(wf)}
                        className="flex items-center gap-1.5"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setDeletingWf(wf);
                          setDeleteModalOpen(true);
                        }}
                        className="text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Execution Audit Logs Tab */}
      {activeTab === 'runs' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Recent Workflow Runs</CardTitle>
              <CardDescription className="text-xs">
                Audit log of all evaluated triggers, matched rules, and executed automated actions
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={fetchRuns} disabled={runsLoading}>
              <RotateCcw className={`w-3.5 h-3.5 mr-1.5 ${runsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {runsLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading audit logs...</div>
            ) : runs.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                No workflow executions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 font-semibold text-muted-foreground">
                      <th className="p-3">Time</th>
                      <th className="p-3">Workflow</th>
                      <th className="p-3">Target Entity</th>
                      <th className="p-3">Trigger</th>
                      <th className="p-3">Conditions</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Actions Executed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {runs.map((r) => {
                      let statusBadge = null;
                      if (r.status === 'success') {
                        statusBadge = (
                          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                            Success
                          </Badge>
                        );
                      } else if (r.status === 'skipped_conditions_not_met') {
                        statusBadge = <Badge variant="secondary">Skipped</Badge>;
                      } else if (r.status === 'partial_failure') {
                        statusBadge = (
                          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                            Partial
                          </Badge>
                        );
                      } else {
                        statusBadge = <Badge variant="destructive">Failed</Badge>;
                      }

                      return (
                        <tr key={r._id} className="hover:bg-muted/20 transition-colors">
                          <td className="p-3 text-muted-foreground whitespace-nowrap">
                            {new Date(r.createdAt).toLocaleString()}
                          </td>
                          <td className="p-3 font-semibold text-foreground">
                            {r.workflowId?.name || 'Deleted Workflow'}
                          </td>
                          <td className="p-3 capitalize">
                            <span className="font-medium text-foreground">{r.entityType}</span>{' '}
                            <span className="text-[11px] text-muted-foreground font-mono">({r.entityId?.slice(-6)})</span>
                          </td>
                          <td className="p-3 capitalize">{r.triggerType.replace('_', ' ')}</td>
                          <td className="p-3">
                            {r.conditionsMatched ? (
                              <span className="text-emerald-600 font-medium flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" /> Matched
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Not met</span>
                            )}
                          </td>
                          <td className="p-3">{statusBadge}</td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {r.actionsExecuted?.length > 0 ? (
                                r.actionsExecuted.map((act, i) => (
                                  <Badge
                                    key={i}
                                    variant="outline"
                                    className={`text-[10px] ${
                                      act.success ? 'border-emerald-500/30' : 'border-destructive/30 text-destructive'
                                    }`}
                                  >
                                    {act.type}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-muted-foreground text-[11px]">None</span>
                              )}
                            </div>
                            {r.errorMessage && (
                              <p className="text-[11px] text-destructive mt-1">{r.errorMessage}</p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Create / Edit Workflow Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Zap className="w-5 h-5 text-primary" />
              {editingWf ? 'Edit Workflow' : 'Create Workflow'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveWorkflow} className="space-y-6 py-2">
            {modalError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {modalError}
              </div>
            )}

            {/* Basic Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Workflow Name *</label>
                <Input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Automatically assign follow-up task on new lead"
                  required
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Description</label>
                <Input
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Optional brief description of what this workflow accomplishes"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Listening Entity *</label>
                <select
                  value={formEntity}
                  onChange={(e) => {
                    setFormEntity(e.target.value);
                    if (formTrigger === 'deal_stage_changed' && e.target.value !== 'deal') {
                      setFormTrigger('record_created');
                    }
                    if (formTrigger === 'ticket_sla_breached' && e.target.value !== 'ticket') {
                      setFormTrigger('record_created');
                    }
                  }}
                  className="w-full h-9 text-xs rounded-md border border-input bg-background px-3"
                >
                  {ENTITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Trigger Event *</label>
                <select
                  value={formTrigger}
                  onChange={(e) => setFormTrigger(e.target.value)}
                  className="w-full h-9 text-xs rounded-md border border-input bg-background px-3"
                >
                  <option value="record_created">Record Created</option>
                  <option value="record_updated">Record Updated</option>
                  {formEntity === 'deal' && (
                    <option value="deal_stage_changed">Deal Stage Changed</option>
                  )}
                  {formEntity === 'ticket' && (
                    <option value="ticket_sla_breached">Ticket SLA Breached</option>
                  )}
                </select>
              </div>
            </div>

            {/* Conditions Section */}
            <div className="border border-border rounded-xl p-4 space-y-3 bg-muted/20">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-foreground">Trigger Conditions</h4>
                  <p className="text-[11px] text-muted-foreground">
                    Only run actions if the record satisfies these conditions (or leave empty to always run)
                  </p>
                </div>
                {formConditions.length > 1 && (
                  <div className="flex items-center gap-1 bg-background p-1 rounded-md border border-input text-xs">
                    <button
                      type="button"
                      onClick={() => setFormConditionLogic('all')}
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                        formConditionLogic === 'all' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      ALL (AND)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormConditionLogic('any')}
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                        formConditionLogic === 'any' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      ANY (OR)
                    </button>
                  </div>
                )}
              </div>

              {formConditions.length === 0 ? (
                <div className="p-3 bg-background rounded-lg border border-dashed text-center text-xs text-muted-foreground">
                  No conditions configured — workflow runs for all events of this trigger.
                </div>
              ) : (
                <div className="space-y-2">
                  {formConditions.map((cond, i) => (
                    <div key={i} className="flex items-center gap-2 bg-background p-2.5 rounded-lg border border-border">
                      {/* Field selector */}
                      <select
                        value={cond.field}
                        onChange={(e) => handleUpdateCondition(i, 'field', e.target.value)}
                        className="h-8 text-xs rounded border border-input bg-background px-2 flex-1"
                      >
                        <optgroup label="Standard Fields">
                          {(STANDARD_FIELDS[formEntity] || []).map((sf) => (
                            <option key={sf.value} value={sf.value}>
                              {sf.label}
                            </option>
                          ))}
                        </optgroup>
                        {availableCustomFields.length > 0 && (
                          <optgroup label="Custom Fields">
                            {availableCustomFields.map((cf) => (
                              <option key={cf.key} value={`customFields.${cf.key}`}>
                                {cf.label} ({cf.key})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>

                      {/* Operator selector */}
                      <select
                        value={cond.operator}
                        onChange={(e) => handleUpdateCondition(i, 'operator', e.target.value)}
                        className="h-8 text-xs rounded border border-input bg-background px-2 flex-1"
                      >
                        {OPERATOR_OPTIONS.map((op) => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>

                      {/* Target value */}
                      {!['is_set', 'is_not_set'].includes(cond.operator) && (
                        <Input
                          value={cond.value ?? ''}
                          onChange={(e) => handleUpdateCondition(i, 'value', e.target.value)}
                          placeholder="Value..."
                          className="h-8 text-xs flex-1"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveCondition(i)}
                        className="p-1 text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <Button type="button" variant="outline" size="sm" onClick={handleAddCondition} className="text-xs">
                <Plus className="w-3 h-3 mr-1" /> Add Condition
              </Button>
            </div>

            {/* Actions Section */}
            <div className="border border-border rounded-xl p-4 space-y-3 bg-muted/20">
              <div>
                <h4 className="text-xs font-bold text-foreground">Workflow Actions *</h4>
                <p className="text-[11px] text-muted-foreground">
                  The automated tasks, tags, field updates, or notifications to execute in sequence
                </p>
              </div>

              <div className="space-y-3">
                {formActions.map((act, i) => (
                  <div key={i} className="p-3 bg-background rounded-lg border border-border space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground">Action #{i + 1}:</span>
                        <select
                          value={act.type}
                          onChange={(e) => handleActionTypeChange(i, e.target.value)}
                          className="h-8 text-xs rounded border border-input bg-background px-2 font-medium"
                        >
                          <option value="create_task">Create Task</option>
                          <option value="add_tag">Attach Tag</option>
                          <option value="update_field">Update Custom Field</option>
                          <option value="notify_user">Send Notification</option>
                          <option value="send_email">Send Email (Resend)</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAction(i)}
                        className="p-1 text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Contextual parameters per action type */}
                    {act.type === 'create_task' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-semibold text-muted-foreground">Task Title *</label>
                          <Input
                            value={act.params?.title || ''}
                            onChange={(e) => handleUpdateActionParam(i, 'title', e.target.value)}
                            placeholder="e.g. Schedule discovery call"
                            className="h-8 text-xs"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">Due Date Offset (Days)</label>
                          <Input
                            type="number"
                            min="0"
                            value={act.params?.dueDateOffsetDays ?? 1}
                            onChange={(e) =>
                              handleUpdateActionParam(i, 'dueDateOffsetDays', parseInt(e.target.value) || 0)
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">Assignee</label>
                          <select
                            value={act.params?.assigneeType || 'record_owner'}
                            onChange={(e) => handleUpdateActionParam(i, 'assigneeType', e.target.value)}
                            className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                          >
                            <option value="record_owner">Record Owner</option>
                            <option value="specific_user">Specific User</option>
                          </select>
                        </div>
                        {act.params?.assigneeType === 'specific_user' && (
                          <div className="sm:col-span-2">
                            <label className="text-[11px] font-semibold text-muted-foreground">Choose User *</label>
                            <select
                              value={act.params?.assignedUserId || ''}
                              onChange={(e) => handleUpdateActionParam(i, 'assignedUserId', e.target.value)}
                              className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                              required
                            >
                              <option value="">Select User...</option>
                              {availableUsers.map((u) => (
                                <option key={u._id} value={u._id}>
                                  {u.name} ({u.email})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    {act.type === 'add_tag' && (
                      <div className="text-xs space-y-1">
                        <label className="text-[11px] font-semibold text-muted-foreground">Choose Tag to Attach *</label>
                        <select
                          value={act.params?.tagId || ''}
                          onChange={(e) => handleUpdateActionParam(i, 'tagId', e.target.value)}
                          className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                          required
                        >
                          <option value="">Select Tag...</option>
                          {availableTags.map((t) => (
                            <option key={t._id} value={t._id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {act.type === 'update_field' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Target Custom Field *
                          </label>
                          <select
                            value={act.params?.field || ''}
                            onChange={(e) => handleUpdateActionParam(i, 'field', e.target.value)}
                            className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                            required
                          >
                            <option value="">Select Custom Field...</option>
                            {availableCustomFields.map((cf) => (
                              <option key={cf.key} value={`customFields.${cf.key}`}>
                                {cf.label} ({cf.key})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">New Value *</label>
                          <Input
                            value={act.params?.value ?? ''}
                            onChange={(e) => handleUpdateActionParam(i, 'value', e.target.value)}
                            placeholder="Value to set..."
                            className="h-8 text-xs"
                            required
                          />
                        </div>
                      </div>
                    )}

                    {act.type === 'notify_user' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-semibold text-muted-foreground">Notification Message *</label>
                          <Input
                            value={act.params?.message || ''}
                            onChange={(e) => handleUpdateActionParam(i, 'message', e.target.value)}
                            placeholder="e.g. A new high-value deal was created!"
                            className="h-8 text-xs"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">Recipient</label>
                          <select
                            value={act.params?.recipientType || 'record_owner'}
                            onChange={(e) => handleUpdateActionParam(i, 'recipientType', e.target.value)}
                            className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                          >
                            <option value="record_owner">Record Owner</option>
                            <option value="specific_user">Specific User</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">Navigation Link (Optional)</label>
                          <Input
                            value={act.params?.link || ''}
                            onChange={(e) => handleUpdateActionParam(i, 'link', e.target.value)}
                            placeholder="/dashboard/deals"
                            className="h-8 text-xs"
                          />
                        </div>
                        {act.params?.recipientType === 'specific_user' && (
                          <div className="sm:col-span-2">
                            <label className="text-[11px] font-semibold text-muted-foreground">Choose User *</label>
                            <select
                              value={act.params?.recipientUserId || ''}
                              onChange={(e) => handleUpdateActionParam(i, 'recipientUserId', e.target.value)}
                              className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                              required
                            >
                              <option value="">Select User...</option>
                              {availableUsers.map((u) => (
                                <option key={u._id} value={u._id}>
                                  {u.name} ({u.email})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    {act.type === 'send_email' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-semibold text-muted-foreground">Subject Template *</label>
                          <Input
                            value={act.params?.subjectTemplate || ''}
                            onChange={(e) => handleUpdateActionParam(i, 'subjectTemplate', e.target.value)}
                            placeholder="e.g. Welcome to our platform, {{name}}!"
                            className="h-8 text-xs"
                            required
                          />
                          <p className="text-[10px] text-muted-foreground mt-0.5">Supports tokens like &#123;&#123;name&#125;&#125;, &#123;&#123;email&#125;&#125;, &#123;&#123;ticketNumber&#125;&#125;, &#123;&#123;deal.title&#125;&#125;</p>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-semibold text-muted-foreground">Email Body Template *</label>
                          <textarea
                            value={act.params?.bodyTemplate || ''}
                            onChange={(e) => handleUpdateActionParam(i, 'bodyTemplate', e.target.value)}
                            placeholder={'Dear {{name}},\n\nThank you for reaching out...'}
                            rows={3}
                            className="w-full text-xs rounded border border-input bg-background p-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-muted-foreground">Recipient</label>
                          <select
                            value={act.params?.recipientType || 'contact'}
                            onChange={(e) => handleUpdateActionParam(i, 'recipientType', e.target.value)}
                            className="w-full h-8 text-xs rounded border border-input bg-background px-2"
                          >
                            <option value="contact">Contact / Lead Email</option>
                            <option value="owner">Record Owner Email</option>
                            <option value="custom">Specific Email Address</option>
                          </select>
                        </div>
                        {act.params?.recipientType === 'custom' && (
                          <div>
                            <label className="text-[11px] font-semibold text-muted-foreground">Recipient Email *</label>
                            <Input
                              type="email"
                              value={act.params?.customRecipientEmail || ''}
                              onChange={(e) => handleUpdateActionParam(i, 'customRecipientEmail', e.target.value)}
                              placeholder="support@company.com"
                              className="h-8 text-xs"
                              required
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <Button type="button" variant="outline" size="sm" onClick={handleAddAction} className="text-xs">
                <Plus className="w-3 h-3 mr-1" /> Add Action
              </Button>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="formIsActive"
                checked={formIsActive}
                onChange={(e) => setFormIsActive(e.target.checked)}
                className="w-4 h-4 text-primary rounded"
              />
              <label htmlFor="formIsActive" className="text-xs font-semibold text-foreground cursor-pointer">
                Activate this workflow immediately
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingWf ? 'Update Workflow' : 'Create Workflow'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeletingWf(null);
        }}
        onConfirm={handleDeleteWorkflow}
        loading={deleting}
        title="Delete Workflow"
        description={`Are you sure you want to delete "${deletingWf?.name}"? All associated execution run history will also be permanently removed.`}
      />
    </div>
  );
}
