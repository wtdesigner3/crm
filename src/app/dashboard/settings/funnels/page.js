'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Filter,
  Plus,
  Trash2,
  AlertCircle,
  BarChart3,
  ArrowUp,
  ArrowDown,
  Globe,
  Check,
  Search,
  Eye,
  Sliders,
  ChevronRight,
  ShieldAlert,
  Loader2,
  FileText,
  UserCheck,
  Award,
  CircleDollarSign,
  TrendingDown,
} from 'lucide-react';

const STEP_TYPES = [
  { value: 'page_view', label: 'Website Page View', icon: Eye, color: 'text-blue-500 bg-blue-500/10' },
  { value: 'lead_created', label: 'Lead Identified / Created', icon: UserCheck, color: 'text-emerald-500 bg-emerald-500/10' },
  { value: 'lead_status', label: 'Lead Milestone / Status', icon: Award, color: 'text-amber-500 bg-amber-500/10' },
  { value: 'deal_created', label: 'Deal Created in Pipeline', icon: CircleDollarSign, color: 'text-purple-500 bg-purple-500/10' },
  { value: 'deal_won', label: 'Deal Closed Won', icon: TrophyIcon, color: 'text-green-500 bg-green-500/10' },
];

function TrophyIcon(props) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

const LEAD_STATUSES = [
  { value: 'new', label: 'New Inbound' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'proposal', label: 'Proposal Sent' },
  { value: 'customer', label: 'Converted Customer' },
  { value: 'unqualified', label: 'Unqualified' },
];

export default function ConversionFunnelsPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('websiteIntelligence.view') || hasPermission('websiteIntelligence.manage');
  const canManage = hasPermission('websiteIntelligence.manage');

  const [funnels, setFunnels] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [siteFilter, setSiteFilter] = useState('all');

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFunnel, setEditingFunnel] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [steps, setSteps] = useState([]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Fetch funnels
  const fetchFunnels = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/funnels');
      const json = await res.json();
      if (res.ok && json.success) {
        setFunnels(json.data || []);
      } else {
        setError(json.message || 'Failed to load conversion funnels');
      }
    } catch (err) {
      setError(err.message || 'Error fetching conversion funnels');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch sites for site dropdown
  const fetchSites = useCallback(async () => {
    try {
      const res = await fetch('/api/website-sites');
      const json = await res.json();
      if (res.ok && json.success) {
        setSites(json.data || []);
      }
    } catch (err) {
      console.warn('Could not load sites:', err);
    }
  }, []);

  useEffect(() => {
    if (canView) {
      fetchFunnels();
      fetchSites();
    }
  }, [canView, fetchFunnels, fetchSites]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingFunnel(null);
    setName('');
    setDescription('');
    setSelectedSiteId('');
    setIsActive(true);
    setSteps([
      { stepOrder: 1, type: 'page_view', path: '/', label: 'Visited Landing Page' },
      { stepOrder: 2, type: 'lead_created', label: 'Identified as Lead' },
    ]);
    setModalError('');
    setModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (funnel) => {
    setEditingFunnel(funnel);
    setName(funnel.name || '');
    setDescription(funnel.description || '');
    setSelectedSiteId(funnel.siteId?._id || funnel.siteId || '');
    setIsActive(funnel.isActive !== false);
    setSteps(
      funnel.steps?.map((s, idx) => ({
        stepOrder: idx + 1,
        type: s.type,
        path: s.path || '',
        status: s.status || '',
        label: s.label || '',
      })) || []
    );
    setModalError('');
    setModalOpen(true);
  };

  // Add Step to builder
  const handleAddStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        stepOrder: prev.length + 1,
        type: 'page_view',
        path: '/',
        label: '',
      },
    ]);
  };

  // Remove Step from builder
  const handleRemoveStep = (index) => {
    if (steps.length <= 2) {
      setModalError('A conversion funnel must have at least 2 steps.');
      return;
    }
    setSteps((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.map((s, idx) => ({ ...s, stepOrder: idx + 1 }));
    });
  };

  // Reorder Step Up
  const handleMoveStepUp = (index) => {
    if (index === 0) return;
    setSteps((prev) => {
      const next = [...prev];
      const temp = next[index - 1];
      next[index - 1] = next[index];
      next[index] = temp;
      return next.map((s, idx) => ({ ...s, stepOrder: idx + 1 }));
    });
  };

  // Reorder Step Down
  const handleMoveStepDown = (index) => {
    if (index === steps.length - 1) return;
    setSteps((prev) => {
      const next = [...prev];
      const temp = next[index + 1];
      next[index + 1] = next[index];
      next[index] = temp;
      return next.map((s, idx) => ({ ...s, stepOrder: idx + 1 }));
    });
  };

  // Update step field
  const handleUpdateStep = (index, field, value) => {
    setSteps((prev) =>
      prev.map((s, idx) => {
        if (idx !== index) return s;
        const updated = { ...s, [field]: value };
        // Clean up unneeded matcher fields when changing type
        if (field === 'type') {
          if (value === 'page_view') {
            updated.path = updated.path || '/';
            delete updated.status;
          } else if (value === 'lead_status') {
            updated.status = updated.status || 'qualified';
            delete updated.path;
          } else {
            delete updated.path;
            delete updated.status;
          }
        }
        return updated;
      })
    );
  };

  // Save Funnel (Create or Update)
  const handleSaveFunnel = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!name.trim()) {
      setModalError('Funnel name is required.');
      return;
    }

    if (steps.length < 2) {
      setModalError('A conversion funnel must have at least 2 steps.');
      return;
    }

    // Validate step requirements
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (step.type === 'page_view' && (!step.path || !step.path.trim())) {
        setModalError(`Step ${i + 1} (Page View) requires a valid URL path prefix (e.g. /pricing).`);
        return;
      }
      if (step.type === 'lead_status' && (!step.status || !step.status.trim())) {
        setModalError(`Step ${i + 1} (Lead Status) requires a status to be chosen.`);
        return;
      }
    }

    try {
      setSaving(true);
      const payload = {
        name: name.trim(),
        description: description.trim(),
        siteId: selectedSiteId ? selectedSiteId : null,
        isActive,
        steps: steps.map((s, idx) => {
          const stepData = {
            stepOrder: idx + 1,
            type: s.type,
            label: s.label?.trim() || undefined,
          };
          if (s.type === 'page_view') {
            let p = s.path.trim();
            if (!p.startsWith('/')) p = `/${p}`;
            stepData.path = p;
          }
          if (s.type === 'lead_status') {
            stepData.status = s.status;
          }
          return stepData;
        }),
      };

      const url = editingFunnel ? `/api/funnels/${editingFunnel._id}` : '/api/funnels';
      const method = editingFunnel ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        setModalError(json.message || 'Failed to save funnel');
        return;
      }

      setModalOpen(false);
      await fetchFunnels();
    } catch (err) {
      setModalError(err.message || 'Network error saving conversion funnel');
    } finally {
      setSaving(false);
    }
  };

  // Toggle active status
  const handleToggleActive = async (funnel) => {
    try {
      const res = await fetch(`/api/funnels/${funnel._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !funnel.isActive }),
      });
      if (res.ok) {
        setFunnels((prev) =>
          prev.map((f) => (f._id === funnel._id ? { ...f, isActive: !funnel.isActive } : f))
        );
      }
    } catch (err) {
      console.error('Failed to toggle funnel status:', err);
    }
  };

  // Delete Funnel
  const handleDeleteFunnel = async (funnel) => {
    if (!window.confirm(`Are you sure you want to delete "${funnel.name}"? This will not affect raw events.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/funnels/${funnel._id}`, { method: 'DELETE' });
      if (res.ok) {
        setFunnels((prev) => prev.filter((f) => f._id !== funnel._id));
      }
    } catch (err) {
      console.error('Failed to delete funnel:', err);
    }
  };

  // Filter funnels
  const filteredFunnels = funnels.filter((f) => {
    const matchesSearch =
      !search ||
      f.name?.toLowerCase().includes(search.toLowerCase()) ||
      f.description?.toLowerCase().includes(search.toLowerCase());
    const matchesSite =
      siteFilter === 'all' ||
      (siteFilter === 'global' && !f.siteId) ||
      (f.siteId && (f.siteId._id === siteFilter || f.siteId === siteFilter));
    return matchesSearch && matchesSite;
  });

  if (!canView) {
    return (
      <div className="p-8">
        <Breadcrumb items={[{ label: 'Settings', href: '/dashboard' }, { label: 'Conversion Funnels' }]} />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <ShieldAlert className="w-10 h-10 text-red-500 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="text-sm text-muted-foreground mt-1">
              You do not have permission to view Conversion Funnels.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <Breadcrumb items={[{ label: 'Settings', href: '/dashboard' }, { label: 'Conversion Funnels' }]} />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <Filter className="w-6 h-6 text-blue-500" />
              Conversion Funnels
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Track drop-offs across website page visits, lead identity resolution, and CRM deals.
            </p>
          </div>
          {canManage && (
            <Button onClick={handleOpenCreate} className="gap-2 bg-blue-600 hover:bg-blue-700 text-white">
              <Plus className="w-4 h-4" />
              New Funnel
            </Button>
          )}
        </div>
      </div>

      {/* Overview Note */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 flex items-start gap-3">
        <TrendingDown className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
        <div className="text-xs text-muted-foreground leading-relaxed">
          <span className="font-semibold text-foreground">Cohort Progression Note:</span> Funnels evaluate milestone attainment (whether each visitor reached each step within the chosen time window) rather than strict chronological event sequencing.
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search funnels by name or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-card border-border"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="all">All Sites & Global</option>
            <option value="global">Global Funnels Only</option>
            {sites.map((site) => (
              <option key={site._id} value={site._id}>
                {site.name} ({site.domain})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 flex items-center gap-3 text-red-500 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Funnels List */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3 border-b border-border">
          <CardTitle className="text-base font-semibold text-foreground">
            Configured Funnels ({filteredFunnels.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Multi-stage pipelines measuring visitor progression toward revenue.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
              <p className="text-sm">Loading conversion funnels...</p>
            </div>
          ) : filteredFunnels.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                <Filter className="w-6 h-6 text-muted-foreground" />
              </div>
              <div>
                <p className="font-semibold text-foreground">No funnels found</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {search ? 'Try adjusting your search query.' : 'Create your first conversion funnel to analyze visitor drop-off.'}
                </p>
              </div>
              {canManage && !search && (
                <Button onClick={handleOpenCreate} variant="outline" className="gap-2 mt-2">
                  <Plus className="w-4 h-4" />
                  Create Funnel
                </Button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filteredFunnels.map((funnel) => {
                const siteName = funnel.siteId?.name || (funnel.siteId ? 'Linked Site' : 'All Sites (Global)');
                return (
                  <div key={funnel._id} className="p-5 hover:bg-muted/30 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Funnel Info */}
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/dashboard/reports/funnels/${funnel._id}`}
                          className="font-semibold text-base text-foreground hover:text-blue-500 transition-colors flex items-center gap-1.5"
                        >
                          {funnel.name}
                          <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        </Link>
                        <Badge
                          variant={funnel.isActive ? 'default' : 'secondary'}
                          className={funnel.isActive ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-muted text-muted-foreground'}
                        >
                          {funnel.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                        <Badge variant="outline" className="text-xs border-border text-muted-foreground flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          {siteName}
                        </Badge>
                      </div>

                      {funnel.description && (
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {funnel.description}
                        </p>
                      )}

                      {/* Step visualization preview */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        {funnel.steps?.map((step, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-muted text-foreground border border-border">
                              <span className="text-blue-500 font-bold">{idx + 1}.</span>
                              {step.label || (step.type === 'page_view' ? step.path : step.type.replace('_', ' '))}
                            </span>
                            {idx < funnel.steps.length - 1 && (
                              <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0">
                      <Link href={`/dashboard/reports/funnels/${funnel._id}`}>
                        <Button variant="outline" size="sm" className="gap-1.5 border-border hover:bg-muted text-foreground">
                          <BarChart3 className="w-3.5 h-3.5 text-blue-500" />
                          View Report
                        </Button>
                      </Link>

                      {canManage && (
                        <>
                          <Button
                            onClick={() => handleToggleActive(funnel)}
                            variant="ghost"
                            size="sm"
                            className="text-xs text-muted-foreground hover:text-foreground"
                            title={funnel.isActive ? 'Deactivate' : 'Activate'}
                          >
                            {funnel.isActive ? 'Disable' : 'Enable'}
                          </Button>
                          <Button
                            onClick={() => handleOpenEdit(funnel)}
                            variant="ghost"
                            size="sm"
                            className="text-xs text-muted-foreground hover:text-foreground"
                          >
                            Edit
                          </Button>
                          <Button
                            onClick={() => handleDeleteFunnel(funnel)}
                            variant="ghost"
                            size="sm"
                            className="text-xs text-red-500 hover:text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Funnel Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">
              {editingFunnel ? 'Edit Conversion Funnel' : 'Create New Conversion Funnel'}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs">
              Define the sequential milestones of your conversion pipeline. Visitors who achieve step milestones within the window are tracked progressively.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveFunnel} className="space-y-6 pt-2">
            {modalError && (
              <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-red-500 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {/* Basic Info */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-semibold text-foreground">
                  Funnel Name <span className="text-red-500">*</span>
                </label>
                <Input
                  placeholder="e.g. Inbound Marketing to Customer Funnel"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="bg-card border-border"
                  required
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-semibold text-foreground">Description (Optional)</label>
                <Input
                  placeholder="e.g. Tracks landing on pricing, identifying as a lead, and closing won"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="bg-card border-border"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Website Property Scope</label>
                <select
                  value={selectedSiteId}
                  onChange={(e) => setSelectedSiteId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">All Sites (Global CRM funnel)</option>
                  {sites.map((site) => (
                    <option key={site._id} value={site._id}>
                      {site.name} ({site.domain})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  Limit this funnel to events from a specific domain, or track across all registered sites.
                </p>
              </div>

              <div className="space-y-1.5 flex flex-col justify-center">
                <label className="text-xs font-semibold text-foreground">Active Status</label>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="isActiveToggle"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 rounded border-border text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="isActiveToggle" className="text-sm text-foreground cursor-pointer">
                    Enable funnel in reports
                  </label>
                </div>
              </div>
            </div>

            {/* Interactive Step Builder */}
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Funnel Milestone Steps ({steps.length})</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Must define at least 2 steps in progressive conversion order.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddStep}
                  className="gap-1.5 text-xs border-border"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Step
                </Button>
              </div>

              <div className="space-y-3">
                {steps.map((step, idx) => {
                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-border bg-muted/20 space-y-3 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-blue-500 bg-blue-500/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                          Step {idx + 1}
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveStepUp(idx)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-30"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveStepDown(idx)}
                            disabled={idx === steps.length - 1}
                            className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-30"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStep(idx)}
                            className="p-1 rounded hover:bg-red-500/10 text-red-500"
                            title="Remove Step"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        {/* Type Selector */}
                        <div className="sm:col-span-4">
                          <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                            Milestone Type
                          </label>
                          <select
                            value={step.type}
                            onChange={(e) => handleUpdateStep(idx, 'type', e.target.value)}
                            className="w-full h-9 px-2.5 rounded-lg bg-card border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-blue-500"
                          >
                            {STEP_TYPES.map((t) => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Matcher Condition */}
                        <div className="sm:col-span-4">
                          {step.type === 'page_view' && (
                            <div>
                              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                                URL Path Prefix
                              </label>
                              <Input
                                placeholder="e.g. /pricing or /signup"
                                value={step.path || ''}
                                onChange={(e) => handleUpdateStep(idx, 'path', e.target.value)}
                                className="h-9 text-xs bg-card border-border font-mono"
                              />
                            </div>
                          )}

                          {step.type === 'lead_status' && (
                            <div>
                              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                                Required Status
                              </label>
                              <select
                                value={step.status || 'qualified'}
                                onChange={(e) => handleUpdateStep(idx, 'status', e.target.value)}
                                className="w-full h-9 px-2.5 rounded-lg bg-card border border-border text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-blue-500"
                              >
                                {LEAD_STATUSES.map((ls) => (
                                  <option key={ls.value} value={ls.value}>
                                    {ls.label} ({ls.value})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {['lead_created', 'deal_created', 'deal_won'].includes(step.type) && (
                            <div>
                              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                                Event Matcher
                              </label>
                              <div className="h-9 px-2.5 rounded-lg bg-muted/50 border border-border text-[11px] text-muted-foreground flex items-center">
                                Automatic CRM Record Link
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Custom Label */}
                        <div className="sm:col-span-4">
                          <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                            Display Label (Optional)
                          </label>
                          <Input
                            placeholder={
                              step.type === 'page_view'
                                ? `Viewed ${step.path || 'Page'}`
                                : step.type.replace('_', ' ')
                            }
                            value={step.label || ''}
                            onChange={(e) => handleUpdateStep(idx, 'label', e.target.value)}
                            className="h-9 text-xs bg-card border-border"
                          />
                        </div>
                      </div>

                      {step.type === 'page_view' && (
                        <p className="text-[10px] text-muted-foreground">
                          Matches any page path starting with <code className="bg-muted px-1 py-0.5 rounded text-foreground">{step.path || '/'}</code> (prefix match, case-insensitive).
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="border-border text-foreground"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingFunnel ? 'Save Changes' : 'Create Funnel'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
