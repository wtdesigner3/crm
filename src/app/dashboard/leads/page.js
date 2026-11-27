'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import DataTable from '../../../components/dashboard/DataTable';
import TableToolbar from '../../../components/dashboard/TableToolbar';
import ConfirmDeleteModal from '../../../components/dashboard/ConfirmDeleteModal';
import FormField from '../../../components/dashboard/FormField';
import CustomFieldsFormSection from '../../../components/dashboard/CustomFieldsFormSection';
import CustomFieldsDisplay from '../../../components/dashboard/CustomFieldsDisplay';
import TagPicker from '../../../components/dashboard/TagPicker';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import {
  UserCheck,
  Building2,
  Mail,
  Phone,
  Edit,
  Trash2,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Eye,
  Download,
  Upload,
  Globe,
  Flame,
  Paperclip,
} from 'lucide-react';
import CsvImportDialog from '../../../components/dashboard/CsvImportDialog';
import WebsiteActivityTab from '../../../components/dashboard/WebsiteActivityTab';
import LeadScoreTab from '../../../components/dashboard/LeadScoreTab';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';

const STATUS_TABS = [
  { key: 'all', label: 'All Leads' },
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'unqualified', label: 'Unqualified' },
  { key: 'converted', label: 'Converted' },
];

export default function LeadsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('leads.create');
  const canEdit = hasPermission('leads.edit');
  const canDelete = hasPermission('leads.delete');
  const canConvert = hasPermission('leads.convert');

  const [leads, setLeads] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [bandFilter, setBandFilter] = useState('all');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);

  // Users for owner dropdown
  const [users, setUsers] = useState([]);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    companyName: '',
    source: 'website',
    status: 'new',
    notes: '',
    ownerId: '',
    tags: [],
    customFields: {},
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Lead Detail Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState(null);
  const [leadDetailTab, setLeadDetailTab] = useState('overview');

  // Convert Modal
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [convertingLead, setConvertingLead] = useState(null);
  const [convertForm, setConvertForm] = useState({
    companyName: '',
    createDeal: false,
    dealTitle: '',
    dealValue: '',
  });
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState('');
  const [convertSuccess, setConvertSuccess] = useState(null);

  // Delete modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingLead, setDeletingLead] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Import / Export states
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
      const res = await fetch(`/api/leads/export?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to export leads');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `leads_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export leads error:', err);
    } finally {
      setExporting(false);
    }
  };

  async function fetchLeads() {
    setLoading(true);
    try {
      const statusParam = statusFilter !== 'all' ? `&status=${statusFilter}` : '';
      const bandParam = bandFilter !== 'all' ? `&band=${bandFilter}` : '';
      const res = await fetch(`/api/leads?search=${encodeURIComponent(search)}${statusParam}${bandParam}&sort=${sort}&page=${page}&limit=25`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setLeads(data.leads || []);
          setTotal(data.total || 0);
        }
      }
    } catch (err) {
      console.error('Error fetching leads:', err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchUsers() {
    try {
      const res = await fetch('/api/user?limit=100');
      if (res.ok) {
        const d = await res.json();
        if (d.success) setUsers(d.users || []);
      }
    } catch (err) {
      console.error('Error fetching users:', err);
    }
  }

  useEffect(() => {
    fetchLeads();
  }, [search, statusFilter, bandFilter, sort, page]);

  useEffect(() => {
    fetchUsers();
  }, []);

  function handleOpenAdd() {
    setEditingLead(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      companyName: '',
      source: 'website',
      status: 'new',
      notes: '',
      ownerId: '',
      tags: [],
      customFields: {},
    });
    setFormError('');
    setModalOpen(true);
  }

  function handleOpenEdit(lead) {
    setEditingLead(lead);
    setForm({
      name: lead.name || '',
      email: lead.email || '',
      phone: lead.phone || '',
      companyName: lead.companyName || '',
      source: lead.source || 'website',
      status: lead.status || 'new',
      notes: lead.notes || '',
      ownerId: lead.ownerId?._id || lead.ownerId || '',
      tags: Array.isArray(lead.tags) ? lead.tags.map((t) => t._id || t) : [],
      customFields: lead.customFields || {},
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Lead name is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        companyName: form.companyName.trim(),
        source: form.source.trim(),
        status: form.status.trim(),
        notes: form.notes.trim(),
        ownerId: form.ownerId || null,
        tags: form.tags || [],
        customFields: form.customFields || {},
      };

      const url = editingLead ? `/api/leads/${editingLead._id}` : '/api/leads';
      const method = editingLead ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to save lead');
        setSaving(false);
        return;
      }

      setModalOpen(false);
      fetchLeads();
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  function handleOpenConvert(lead) {
    setConvertingLead(lead);
    setConvertForm({
      companyName: lead.companyName || '',
      createDeal: false,
      dealTitle: `${lead.name} Deal`,
      dealValue: '',
    });
    setConvertError('');
    setConvertSuccess(null);
    setConvertModalOpen(true);
  }

  async function handleConvertSubmit(e) {
    e.preventDefault();
    if (!convertingLead) return;

    setConverting(true);
    setConvertError('');

    try {
      const payload = {
        companyName: convertForm.companyName.trim(),
        createDeal: convertForm.createDeal,
        dealTitle: convertForm.dealTitle.trim(),
        dealValue: convertForm.dealValue ? parseFloat(convertForm.dealValue) : 0,
      };

      const res = await fetch(`/api/leads/${convertingLead._id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setConvertError(data.message || 'Failed to convert lead');
        setConverting(false);
        return;
      }

      setConvertSuccess(data);
      fetchLeads();
    } catch (err) {
      setConvertError(err.message || 'Failed to convert lead');
    } finally {
      setConverting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingLead) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/leads/${deletingLead._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingLead(null);
        fetchLeads();
      }
    } catch (err) {
      console.error('Failed to delete lead:', err);
    } finally {
      setDeleting(false);
    }
  }

  function getStatusBadge(status) {
    switch (status) {
      case 'new':
        return <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/20 hover:bg-blue-500/20">New</Badge>;
      case 'contacted':
        return <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/20 hover:bg-amber-500/20">Contacted</Badge>;
      case 'qualified':
        return <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 hover:bg-emerald-500/20">Qualified</Badge>;
      case 'unqualified':
        return <Badge className="bg-slate-500/10 text-slate-600 border-slate-500/20 hover:bg-slate-500/20">Unqualified</Badge>;
      case 'converted':
        return <Badge className="bg-purple-500/10 text-purple-600 border-purple-500/20 hover:bg-purple-500/20">Converted</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Lead',
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold text-xs shrink-0">
            {row.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <span className="font-semibold text-foreground text-sm block leading-tight">{row.name}</span>
            {row.companyName ? (
              <span className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                <Building2 className="w-3 h-3 text-muted-foreground" />
                {row.companyName}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">Individual</span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'contact',
      label: 'Email & Phone',
      render: (row) => (
        <div className="space-y-0.5 text-xs text-muted-foreground">
          {row.email ? (
            <div className="flex items-center gap-1 text-foreground">
              <Mail className="w-3 h-3 text-muted-foreground" />
              {row.email}
            </div>
          ) : (
            <span>—</span>
          )}
          {row.phone && (
            <div className="flex items-center gap-1">
              <Phone className="w-3 h-3 text-muted-foreground" />
              {row.phone}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => getStatusBadge(row.status),
    },
    {
      key: 'score',
      label: 'Score & Intent',
      render: (row) => {
        const score = row.score ?? 0;
        const band = row.scoreBand || 'cold';
        let badgeColor = 'bg-slate-500/10 text-slate-600 border-slate-500/20';
        let bandLabel = 'Cold';

        if (band === 'hot') {
          badgeColor = 'bg-rose-500/10 text-rose-600 border-rose-500/20';
          bandLabel = 'Hot';
        } else if (band === 'warm') {
          badgeColor = 'bg-amber-500/10 text-amber-600 border-amber-500/20';
          bandLabel = 'Warm';
        }

        return (
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-xs tabular-nums text-foreground">{score}</span>
            <Badge className={`${badgeColor} uppercase text-[10px] font-bold tracking-wider px-1.5 py-0.5`}>
              {bandLabel}
            </Badge>
          </div>
        );
      },
    },
    {
      key: 'source',
      label: 'Source',
      render: (row) => (
        <Badge variant="outline" className="capitalize text-[11px] font-medium">
          {row.source || 'website'}
        </Badge>
      ),
    },
    {
      key: 'owner',
      label: 'Owner',
      render: (row) => (
        <span className="text-xs font-medium text-foreground">
          {row.ownerId?.name || <span className="text-muted-foreground">Unassigned</span>}
        </span>
      ),
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.status !== 'converted' && canConvert && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenConvert(row)}
              className="h-8 px-2.5 text-xs font-semibold rounded-lg bg-primary/5 hover:bg-primary/10 text-primary border-primary/20 flex items-center gap-1.5"
              title="Convert Lead"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Convert
            </Button>
          )}
          {row.status === 'converted' && row.convertedContactId && (
            <Link
              href={`/dashboard/contacts/${row.convertedContactId._id || row.convertedContactId}`}
              className="h-8 px-2.5 text-xs font-semibold rounded-lg bg-muted hover:bg-muted/80 text-foreground inline-flex items-center gap-1"
              title="View Converted Contact"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-purple-600" />
              Contact
            </Link>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedLead(row);
              setLeadDetailTab('overview');
              setDetailOpen(true);
            }}
            className="h-8 w-8 p-0 rounded-lg hover:bg-muted"
            title="View Lead Details"
          >
            <Eye className="w-3.5 h-3.5 text-muted-foreground" />
          </Button>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenEdit(row)}
              className="h-8 w-8 p-0 rounded-lg hover:bg-muted"
              title="Edit Lead"
            >
              <Edit className="w-3.5 h-3.5" />
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDeletingLead(row);
                setDeleteModalOpen(true);
              }}
              className="h-8 w-8 p-0 rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Delete Lead"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Breadcrumb
        title="Leads Pipeline"
        subtitle="Capture, qualify, and convert prospective opportunities into long-term accounts"
        crumbs={[{ label: 'Leads' }]}
      />

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1.5 border-b border-border pb-2 overflow-x-auto no-scrollbar">
        {STATUS_TABS.map((tab) => {
          const isActive = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => {
                setStatusFilter(tab.key);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        sortOptions={[
          { value: 'latest', label: 'Latest First' },
          { value: 'oldest', label: 'Oldest First' },
          { value: 'highest_score', label: 'Highest Score' },
          { value: 'lowest_score', label: 'Lowest Score' },
          { value: 'a-z', label: 'A - Z' },
          { value: 'z-a', label: 'Z - A' },
        ]}
        extraFilters={
          <select
            value={bandFilter}
            onChange={(e) => setBandFilter(e.target.value)}
            className="h-10 px-3 text-xs rounded-full border border-border bg-background text-foreground font-medium cursor-pointer hover:bg-muted/50 transition-colors"
          >
            <option value="all">All Score Bands</option>
            <option value="hot">🔥 Hot Intent</option>
            <option value="warm">⚡ Warm Intent</option>
            <option value="cold">❄️ Cold Intent</option>
          </select>
        }
        extraActions={
          <div className="flex items-center gap-2">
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
            {canCreate && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setImportModalOpen(true)}
                className="rounded-full h-10 gap-1.5 text-xs font-semibold px-4 border-border"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </Button>
            )}
          </div>
        }
        onAdd={canCreate ? handleOpenAdd : undefined}
        addLabel="Add Lead"
      />

      <DataTable columns={columns} data={leads} loading={loading} />

      {/* Add / Edit Lead Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingLead ? 'Edit Lead' : 'Add New Lead'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Lead Name" required>
                <Input
                  placeholder="e.g. Michael Scott"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </FormField>
              <FormField label="Company Name">
                <Input
                  placeholder="e.g. Dunder Mifflin"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Email">
                <Input
                  type="email"
                  placeholder="michael@dundermifflin.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </FormField>
              <FormField label="Phone">
                <Input
                  placeholder="+1 555 333 4444"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Status">
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="qualified">Qualified</option>
                  <option value="unqualified">Unqualified</option>
                  <option value="converted">Converted</option>
                </select>
              </FormField>
              <FormField label="Lead Source">
                <select
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="website">Website Form</option>
                  <option value="direct">Direct Outreach</option>
                  <option value="referral">Referral</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="event">Event</option>
                  <option value="inbound_call">Inbound Call</option>
                </select>
              </FormField>
            </div>

            <FormField label="Account Owner">
              <select
                value={form.ownerId}
                onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">Unassigned</option>
                {users.map((u) => (
                  <option key={u._id || u.id} value={u._id || u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Notes & Background">
              <textarea
                rows={3}
                placeholder="Background notes, customer requirements, pain points..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </FormField>

            <FormField label="Tags">
              <TagPicker
                value={form.tags}
                disabled={saving}
                onChange={(newTags) => setForm((prev) => ({ ...prev, tags: newTags }))}
              />
            </FormField>

            <CustomFieldsFormSection
              entityType="lead"
              values={form.customFields}
              disabled={saving}
              onChange={(cf) => setForm((prev) => ({ ...prev, customFields: cf }))}
            />

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingLead ? 'Update Lead' : 'Create Lead'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Lead Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedLead && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
                      <UserCheck className="w-5 h-5 text-amber-500" />
                      {selectedLead.name}
                    </DialogTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {selectedLead.companyName ? `Company: ${selectedLead.companyName}` : 'Individual Lead'}
                    </p>
                  </div>
                  <div>{getStatusBadge(selectedLead.status)}</div>
                </div>
              </DialogHeader>

              {/* Sub-tab navigation */}
              <div className="flex items-center gap-2 border-b border-border/60 pb-1">
                <button
                  type="button"
                  onClick={() => setLeadDetailTab('overview')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    leadDetailTab === 'overview'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Overview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLeadDetailTab('activity')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    leadDetailTab === 'activity'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Website Activity</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLeadDetailTab('scoring')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    leadDetailTab === 'scoring'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 text-rose-500" />
                  <span>Score & Intent</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLeadDetailTab('attachments')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    leadDetailTab === 'attachments'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                  }`}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Attachments</span>
                </button>
              </div>

              {leadDetailTab === 'overview' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 p-3 bg-muted/30 rounded-xl text-xs">
                    <div>
                      <span className="text-muted-foreground block font-medium">Email</span>
                      <span className="font-semibold text-foreground break-all">{selectedLead.email || '—'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block font-medium">Phone</span>
                      <span className="font-semibold text-foreground">{selectedLead.phone || '—'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block font-medium">Source</span>
                      <span className="font-semibold text-foreground capitalize">{selectedLead.source || 'website'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block font-medium">Owner</span>
                      <span className="font-semibold text-foreground">{selectedLead.ownerId?.name || 'Unassigned'}</span>
                    </div>
                  </div>

                  {selectedLead.notes && (
                    <div className="p-3 bg-muted/20 border border-border/50 rounded-xl text-xs space-y-1">
                      <span className="text-muted-foreground font-semibold uppercase tracking-wider block">Notes</span>
                      <p className="text-foreground whitespace-pre-wrap">{selectedLead.notes}</p>
                    </div>
                  )}

                  {/* Tags if present */}
                  {Array.isArray(selectedLead.tags) && selectedLead.tags.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">Tags</span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedLead.tags.map((tag) => (
                          <Badge
                            key={tag._id || tag}
                            variant="outline"
                            className="text-xs"
                            style={tag.color ? { borderColor: tag.color, color: tag.color } : {}}
                          >
                            {tag.name || tag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Render populated custom fields for this Lead */}
                  <CustomFieldsDisplay entityType="lead" customFields={selectedLead.customFields} />
                </div>
              )}

              {leadDetailTab === 'activity' && (
                <div className="pt-1">
                  <WebsiteActivityTab leadId={selectedLead._id} entityName={selectedLead.name} />
                </div>
              )}

              {leadDetailTab === 'scoring' && (
                <div className="pt-1">
                  <LeadScoreTab
                    leadId={selectedLead._id}
                    initialScore={selectedLead.score}
                    onScoreUpdated={(newScore, newBand) => {
                      setSelectedLead((prev) => (prev ? { ...prev, score: newScore, scoreBand: newBand } : null));
                      setLeads((prev) =>
                        prev.map((l) => (l._id === selectedLead._id ? { ...l, score: newScore, scoreBand: newBand } : l))
                      );
                    }}
                  />
                </div>
              )}

              {leadDetailTab === 'attachments' && (
                <div className="pt-1">
                  <AttachmentsPanel
                    relatedToType="lead"
                    relatedToId={selectedLead._id}
                    canEdit={canEdit}
                    title="Lead Attachments"
                    description="Incoming resumes, enquiry documents, brief specifications, and lead files."
                  />
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button variant="outline" onClick={() => setDetailOpen(false)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Convert Lead Dialog */}
      <Dialog open={convertModalOpen} onOpenChange={setConvertModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <DialogTitle>Convert Lead to Account</DialogTitle>
            </div>
          </DialogHeader>

          {convertSuccess ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-foreground">Lead Converted Successfully!</h3>
              <p className="text-xs text-muted-foreground">
                Created Contact <strong>{convertSuccess.contact?.name}</strong>
                {convertSuccess.company && <span> at <strong>{convertSuccess.company?.name}</strong></span>}
                {convertSuccess.deal && <span> with Deal <strong>{convertSuccess.deal?.title}</strong></span>}.
              </p>
              <DialogFooter className="pt-2 flex justify-center sm:justify-center">
                <Button onClick={() => setConvertModalOpen(false)}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleConvertSubmit} className="space-y-4 py-2">
              {convertError && (
                <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                  {convertError}
                </div>
              )}

              <div className="p-3 bg-muted/40 rounded-lg border border-border/50 text-xs space-y-1">
                <p className="font-semibold text-foreground">Converting: {convertingLead?.name}</p>
                <p className="text-muted-foreground">{convertingLead?.email || 'No email'} · {convertingLead?.phone || 'No phone'}</p>
              </div>

              <FormField label="Company Name (auto-links or creates)">
                <Input
                  placeholder="Leave blank if individual contact"
                  value={convertForm.companyName}
                  onChange={(e) => setConvertForm({ ...convertForm, companyName: e.target.value })}
                />
              </FormField>

              <div className="p-3.5 bg-muted/30 rounded-lg border border-border/60 space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer text-sm font-semibold text-foreground">
                  <input
                    type="checkbox"
                    checked={convertForm.createDeal}
                    onChange={(e) => setConvertForm({ ...convertForm, createDeal: e.target.checked })}
                    className="rounded border-input text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                  />
                  <span>Also create a deal for this opportunity</span>
                </label>

                {convertForm.createDeal && (
                  <div className="space-y-3 pt-2 border-t border-border/40">
                    <FormField label="Deal Title" required>
                      <Input
                        value={convertForm.dealTitle}
                        onChange={(e) => setConvertForm({ ...convertForm, dealTitle: e.target.value })}
                        placeholder="e.g. Enterprise License Deal"
                        required={convertForm.createDeal}
                      />
                    </FormField>
                    <FormField label="Estimated Value ($)">
                      <Input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="e.g. 25000"
                        value={convertForm.dealValue}
                        onChange={(e) => setConvertForm({ ...convertForm, dealValue: e.target.value })}
                      />
                    </FormField>
                  </div>
                )}
              </div>

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setConvertModalOpen(false)} disabled={converting}>
                  Cancel
                </Button>
                <Button type="submit" disabled={converting} className="flex items-center gap-2">
                  <ArrowRight className="w-4 h-4" />
                  {converting ? 'Converting...' : 'Confirm Conversion'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Lead"
        message={`Are you sure you want to delete lead "${deletingLead?.name}"?`}
        isDeleting={deleting}
      />

      {/* CSV Import Dialog */}
      <CsvImportDialog
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        entityType="lead"
        onSuccess={fetchLeads}
      />
    </div>
  );
}
