'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import FormField from '../../../components/dashboard/FormField';
import ActivityTimeline from '../../../components/dashboard/ActivityTimeline';
import AttachmentsPanel from '../../../components/dashboard/AttachmentsPanel';
import CustomFieldsFormSection from '../../../components/dashboard/CustomFieldsFormSection';
import CustomFieldsDisplay from '../../../components/dashboard/CustomFieldsDisplay';
import TagPicker from '../../../components/dashboard/TagPicker';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import {
  CircleDollarSign,
  Plus,
  Building2,
  Contact,
  Calendar,
  Settings,
  MoreVertical,
  CheckCircle2,
  XCircle,
  TrendingUp,
  User as UserIcon,
  FileText,
  Download,
} from 'lucide-react';
import CreateQuoteDialog from '../../../components/dashboard/CreateQuoteDialog';

export default function DealsKanbanPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('deals.create');
  const canEdit = hasPermission('deals.edit');
  const canDelete = hasPermission('deals.delete');
  const canManagePipelines = hasPermission('pipelines.manage');
  const canCreateQuote = hasPermission('quotes.create');

  const [createQuoteOpen, setCreateQuoteOpen] = useState(false);

  const [pipeline, setPipeline] = useState(null);
  const [stages, setStages] = useState([]);
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);

  // CSV Export state
  const [exporting, setExporting] = useState(false);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const params = new URLSearchParams();
      if (pipeline?._id) params.set('pipelineId', pipeline._id);
      const res = await fetch(`/api/deals/export?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to export deals');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `deals_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export deals error:', err);
    } finally {
      setExporting(false);
    }
  };

  // Pickers for Create/Edit Modal
  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);

  // Create Deal Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    value: '',
    currency: 'USD',
    stageId: '',
    contactId: '',
    companyId: '',
    expectedCloseDate: '',
    ownerId: '',
    tags: [],
    customFields: {},
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Deal Detail Modal / Drawer
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // Drag-and-drop state
  const [draggedDealId, setDraggedDealId] = useState(null);

  async function loadData() {
    setLoading(true);
    try {
      const [pipeRes, dealsRes, contRes, compRes, userRes] = await Promise.all([
        fetch('/api/pipelines'),
        fetch('/api/deals'),
        fetch('/api/contacts?limit=100'),
        fetch('/api/companies?limit=100'),
        fetch('/api/user?limit=100'),
      ]);

      if (pipeRes.ok) {
        const d = await pipeRes.json();
        if (d.success) {
          setPipeline(d.pipeline);
          setStages(d.stages || []);
        }
      }

      if (dealsRes.ok) {
        const d = await dealsRes.json();
        if (d.success) setDeals(d.deals || []);
      }

      if (contRes.ok) {
        const d = await contRes.json();
        if (d.success) setContacts(d.contacts || []);
      }

      if (compRes.ok) {
        const d = await compRes.json();
        if (d.success) setCompanies(d.companies || []);
      }

      if (userRes.ok) {
        const d = await userRes.json();
        if (d.success) setUsers(d.users || []);
      }
    } catch (err) {
      console.error('Failed loading deals data:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function handleOpenCreate(stageId = '') {
    setForm({
      title: '',
      value: '',
      currency: 'USD',
      stageId: stageId || (stages[0]?._id || ''),
      contactId: '',
      companyId: '',
      expectedCloseDate: '',
      ownerId: '',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleCreateDeal(e) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Deal title is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        title: form.title.trim(),
        value: parseFloat(form.value) || 0,
        currency: form.currency,
        pipelineId: pipeline?._id,
        stageId: form.stageId || stages[0]?._id,
        contactId: form.contactId || null,
        companyId: form.companyId || null,
        expectedCloseDate: form.expectedCloseDate || null,
        ownerId: form.ownerId || null,
        tags: form.tags || [],
        customFields: form.customFields || {},
      };

      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setModalOpen(false);
        loadData();
      } else {
        setFormError(data.message || 'Failed to create deal');
      }
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveStage(dealId, newStageId) {
    if (!canEdit) return;
    try {
      const stage = stages.find((s) => s._id === newStageId);
      let lostReason = undefined;
      if (stage?.isLost) {
        lostReason = prompt('Optional: What was the primary reason for losing this deal?') || '';
      }

      // Optimistic update
      setDeals((prev) =>
        prev.map((d) => (d._id === dealId ? { ...d, stageId: stage } : d))
      );

      const res = await fetch(`/api/deals/${dealId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stageId: newStageId, lostReason }),
      });

      if (!res.ok) {
        loadData(); // Revert on failure
      } else {
        const data = await res.json();
        if (selectedDeal?._id === dealId) {
          setSelectedDeal(data.deal);
        }
      }
    } catch (err) {
      console.error('Failed to move stage:', err);
      loadData();
    }
  }

  // Drag and Drop handlers
  function handleDragStart(e, dealId) {
    setDraggedDealId(dealId);
    e.dataTransfer.setData('text/plain', dealId);
  }

  function handleDragOver(e) {
    e.preventDefault();
  }

  function handleDrop(e, targetStageId) {
    e.preventDefault();
    const dealId = draggedDealId || e.dataTransfer.getData('text/plain');
    if (dealId) {
      handleMoveStage(dealId, targetStageId);
    }
    setDraggedDealId(null);
  }

  // Calculate totals
  const totalPipelineValue = deals.reduce((sum, d) => sum + (d.value || 0), 0);

  function formatCurrency(num, curr = 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: curr,
      maximumFractionDigits: 0,
    }).format(num);
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <Breadcrumb
          title="Deals Pipeline"
          subtitle="Visualize opportunities, track stage velocity, and forecast revenue"
          crumbs={[{ label: 'Deals' }]}
        />

        <div className="flex items-center gap-3 self-start md:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={exporting}
            className="rounded-full h-10 gap-1.5 text-xs font-semibold px-4 border-border"
          >
            <Download className={`w-3.5 h-3.5 ${exporting ? 'animate-bounce' : ''}`} />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </Button>

          {canManagePipelines && (
            <Link
              href="/dashboard/pipelines"
              className="h-10 px-4 rounded-full border border-border bg-background hover:bg-muted text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Settings className="w-4 h-4 text-muted-foreground" />
              Configure Stages
            </Link>
          )}

          {canCreate && (
            <Button onClick={() => handleOpenCreate()} className="rounded-full flex items-center gap-2">
              <Plus className="w-4 h-4" /> Add Deal
            </Button>
          )}
        </div>
      </div>

      {/* Pipeline Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-2xl bg-card border border-border/80 shadow-xs">
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Pipeline</p>
          <p className="text-2xl font-black text-foreground mt-0.5">{formatCurrency(totalPipelineValue)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Deals</p>
          <p className="text-2xl font-black text-foreground mt-0.5">{deals.length}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Stages</p>
          <p className="text-2xl font-black text-foreground mt-0.5">{stages.length}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pipeline Name</p>
          <p className="text-lg font-bold text-foreground truncate mt-0.5">{pipeline?.name || 'Sales Pipeline'}</p>
        </div>
      </div>

      {/* Kanban Board */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-96 bg-muted/40 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-6 pt-2 items-start min-h-[600px] no-scrollbar">
          {stages.map((stage) => {
            const stageDeals = deals.filter(
              (d) => (d.stageId?._id || d.stageId) === stage._id
            );
            const stageTotal = stageDeals.reduce((sum, d) => sum + (d.value || 0), 0);

            return (
              <div
                key={stage._id}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, stage._id)}
                className={`w-72 shrink-0 rounded-2xl p-3 flex flex-col max-h-[calc(100vh-250px)] border transition-colors ${
                  stage.isWon
                    ? 'bg-emerald-500/5 border-emerald-500/30'
                    : stage.isLost
                    ? 'bg-slate-500/5 border-slate-500/30'
                    : 'bg-muted/30 border-border/70'
                }`}
              >
                {/* Column Header */}
                <div className="pb-3 px-1 border-b border-border/40 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-foreground truncate">{stage.name}</span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] px-1.5 py-0 font-bold ${
                        stage.isWon
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                          : stage.isLost
                          ? 'bg-slate-500/10 text-slate-600 border-slate-500/20'
                          : ''
                      }`}
                    >
                      {stage.probability}%
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{stageDeals.length} deals</span>
                    <span className="font-semibold text-foreground">{formatCurrency(stageTotal)}</span>
                  </div>
                </div>

                {/* Deal Cards Container */}
                <div className="flex-1 overflow-y-auto space-y-2.5 pt-3 pr-1">
                  {stageDeals.map((deal) => (
                    <div
                      key={deal._id}
                      draggable={canEdit}
                      onDragStart={(e) => handleDragStart(e, deal._id)}
                      onClick={() => {
                        setSelectedDeal(deal);
                        setDetailOpen(true);
                      }}
                      className="bg-card border border-border/80 hover:border-primary/50 rounded-xl p-3.5 shadow-xs cursor-pointer transition-all hover:shadow-md space-y-2.5 group"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-sm text-foreground leading-snug line-clamp-2">
                          {deal.title}
                        </p>
                        <span className="text-xs font-black text-blue-600 shrink-0">
                          {formatCurrency(deal.value, deal.currency)}
                        </span>
                      </div>

                      {/* Parent Links */}
                      <div className="space-y-1 text-xs text-muted-foreground">
                        {deal.companyId && (
                          <div className="flex items-center gap-1.5 truncate">
                            <Building2 className="w-3 h-3 text-muted-foreground shrink-0" />
                            <span className="truncate">{deal.companyId.name}</span>
                          </div>
                        )}
                        {deal.contactId && (
                          <div className="flex items-center gap-1.5 truncate">
                            <Contact className="w-3 h-3 text-muted-foreground shrink-0" />
                            <span className="truncate">{deal.contactId.name}</span>
                          </div>
                        )}
                      </div>

                      {/* Card Footer: Close Date & Stage Dropdown Fallback */}
                      <div className="pt-2 border-t border-border/30 flex items-center justify-between text-[11px] text-muted-foreground">
                        {deal.expectedCloseDate ? (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(deal.expectedCloseDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        ) : (
                          <span />
                        )}

                        {/* Stage Dropdown Fallback for quick 1-click change */}
                        {canEdit && (
                          <select
                            value={stage._id}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => handleMoveStage(deal._id, e.target.value)}
                            className="bg-muted text-[10px] rounded px-1.5 py-0.5 border-0 focus:ring-1 focus:ring-primary cursor-pointer text-muted-foreground"
                          >
                            {stages.map((s) => (
                              <option key={s._id} value={s._id}>
                                Move to: {s.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  ))}

                  {stageDeals.length === 0 && (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/50 rounded-xl">
                      Drop deals here
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Deal Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add New Deal</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateDeal} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <FormField label="Deal Title" required>
              <Input
                placeholder="e.g. Enterprise CRM 100-User License"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Deal Value ($)" required>
                <Input
                  type="number"
                  min="0"
                  step="100"
                  placeholder="25000"
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="Pipeline Stage">
                <select
                  value={form.stageId}
                  onChange={(e) => setForm({ ...form, stageId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  {stages.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} ({s.probability}%)
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Associated Contact">
                <select
                  value={form.contactId}
                  onChange={(e) => setForm({ ...form, contactId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">No Contact Linked</option>
                  {contacts.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.email || 'No email'})
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Associated Company">
                <select
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">No Company Linked</option>
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Expected Close Date">
                <Input
                  type="date"
                  value={form.expectedCloseDate}
                  onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })}
                />
              </FormField>

              <FormField label="Deal Owner">
                <select
                  value={form.ownerId}
                  onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <FormField label="Tags">
              <TagPicker
                value={form.tags}
                disabled={saving}
                onChange={(newTags) => setForm((prev) => ({ ...prev, tags: newTags }))}
              />
            </FormField>

            <CustomFieldsFormSection
              entityType="deal"
              values={form.customFields}
              disabled={saving}
              onChange={(cf) => setForm((prev) => ({ ...prev, customFields: cf }))}
            />

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Creating...' : 'Create Deal'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deal Detail Modal with Embedded ActivityTimeline */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          {selectedDeal && (
            <div className="space-y-6">
              <DialogHeader>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <DialogTitle className="text-xl font-black text-foreground">{selectedDeal.title}</DialogTitle>
                    <p className="text-2xl font-extrabold text-blue-600 mt-1">
                      {formatCurrency(selectedDeal.value, selectedDeal.currency)}
                    </p>
                  </div>

                  {/* Stage badge */}
                  <div className="text-right">
                    <span className="text-xs text-muted-foreground block mb-1">Current Stage</span>
                    <select
                      value={selectedDeal.stageId?._id || selectedDeal.stageId}
                      onChange={(e) => handleMoveStage(selectedDeal._id, e.target.value)}
                      className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-bold text-foreground focus:ring-2 focus:ring-primary/20 cursor-pointer"
                    >
                      {stages.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name} ({s.probability}%)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </DialogHeader>

              {/* Associations info strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-muted/40 rounded-xl text-xs">
                <div>
                  <span className="text-muted-foreground block font-medium">Contact</span>
                  <span className="font-semibold text-foreground">
                    {selectedDeal.contactId?.name || 'None linked'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block font-medium">Company</span>
                  <span className="font-semibold text-foreground">
                    {selectedDeal.companyId?.name || 'None linked'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block font-medium">Expected Close</span>
                  <span className="font-semibold text-foreground">
                    {selectedDeal.expectedCloseDate
                      ? new Date(selectedDeal.expectedCloseDate).toLocaleDateString()
                      : 'Not set'}
                  </span>
                </div>
              </div>

              {/* Sales Quote Action */}
              {canCreateQuote && (
                <div className="flex items-center justify-between p-3 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl">
                  <div>
                    <span className="text-xs font-bold text-foreground block">Sales Proposal</span>
                    <span className="text-[11px] text-muted-foreground">Generate a formal pricing quote linked to this deal</span>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => setCreateQuoteOpen(true)}
                    className="h-8 gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Create Quote
                  </Button>
                </div>
              )}

              {/* Tags if present */}
              {Array.isArray(selectedDeal.tags) && selectedDeal.tags.length > 0 && (
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">Tags</span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDeal.tags.map((tag) => (
                      <span
                        key={tag._id || tag}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-white shadow-xs"
                        style={{ backgroundColor: tag.color || '#3b82f6' }}
                      >
                        {tag.name || tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedDeal.lostReason && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs">
                  <p className="font-bold text-rose-600">Lost Reason:</p>
                  <p className="text-muted-foreground mt-0.5">{selectedDeal.lostReason}</p>
                </div>
              )}

              {/* Render populated custom fields for this Deal */}
              <CustomFieldsDisplay entityType="deal" customFields={selectedDeal.customFields} />

              {/* Embedded Activity Timeline for this Deal */}
              <div className="pt-2 border-t border-border">
                <h4 className="text-sm font-bold text-foreground mb-4">Deal Activity & Tasks</h4>
                <ActivityTimeline relatedToType="deal" relatedToId={selectedDeal._id} />
              </div>

              {/* Deal Attachments Panel */}
              <div className="pt-2 border-t border-border">
                <AttachmentsPanel
                  relatedToType="deal"
                  relatedToId={selectedDeal._id}
                  canEdit={canEdit}
                  title="Deal Attachments"
                  description="Proposals, RFPs, pricing sheets, and signed contracts."
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Reusable Create Quote Dialog linked to Selected Deal */}
      {selectedDeal && (
        <CreateQuoteDialog
          isOpen={createQuoteOpen}
          onClose={() => setCreateQuoteOpen(false)}
          initialDealId={selectedDeal._id}
          initialContactId={selectedDeal.contactId?._id || selectedDeal.contactId || null}
          initialCompanyId={selectedDeal.companyId?._id || selectedDeal.companyId || null}
          initialCurrency={selectedDeal.currency || 'USD'}
        />
      )}
    </div>
  );
}
