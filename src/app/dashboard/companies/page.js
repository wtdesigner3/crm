'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import DataTable from '../../../components/dashboard/DataTable';
import TableToolbar from '../../../components/dashboard/TableToolbar';
import ConfirmDeleteModal from '../../../components/dashboard/ConfirmDeleteModal';
import FormField from '../../../components/dashboard/FormField';
import CustomFieldsFormSection from '../../../components/dashboard/CustomFieldsFormSection';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import Link from 'next/link';
import { Building2, Globe, Phone, Tag, Edit, Trash2, ExternalLink, Eye, Download } from 'lucide-react';

export default function CompaniesPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('companies.create');
  const canEdit = hasPermission('companies.edit');
  const canDelete = hasPermission('companies.delete');

  const [companies, setCompanies] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);

  // Users for owner dropdown
  const [users, setUsers] = useState([]);

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [form, setForm] = useState({
    name: '',
    industry: '',
    website: '',
    phone: '',
    address: '',
    tags: '',
    ownerId: '',
    customFields: {},
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingCompany, setDeletingCompany] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Export state
  const [exporting, setExporting] = useState(false);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      const res = await fetch(`/api/companies/export?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to export companies');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `companies_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export companies error:', err);
    } finally {
      setExporting(false);
    }
  };

  async function fetchCompanies() {
    setLoading(true);
    try {
      const res = await fetch(`/api/companies?search=${encodeURIComponent(search)}&sort=${sort}&page=${page}&limit=25`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setCompanies(data.companies || []);
          setTotal(data.total || 0);
        }
      }
    } catch (err) {
      console.error('Error fetching companies:', err);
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
      console.error('Error fetching users:', err);
    }
  }

  useEffect(() => {
    fetchCompanies();
  }, [search, sort, page]);

  useEffect(() => {
    fetchUsers();
  }, []);

  function handleOpenAdd() {
    setEditingCompany(null);
    setForm({
      name: '',
      industry: '',
      website: '',
      phone: '',
      address: '',
      tags: '',
      ownerId: '',
      customFields: {},
    });
    setFormError('');
    setModalOpen(true);
  }

  function handleOpenEdit(company) {
    setEditingCompany(company);
    setForm({
      name: company.name || '',
      industry: company.industry || '',
      website: company.website || '',
      phone: company.phone || '',
      address: company.address || '',
      tags: Array.isArray(company.tags) ? company.tags.join(', ') : '',
      ownerId: company.ownerId?._id || company.ownerId || '',
      customFields: company.customFields || {},
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Company name is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        name: form.name.trim(),
        industry: form.industry.trim(),
        website: form.website.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        ownerId: form.ownerId || null,
        customFields: form.customFields || {},
      };

      const url = editingCompany ? `/api/companies/${editingCompany._id}` : '/api/companies';
      const method = editingCompany ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to save company');
        setSaving(false);
        return;
      }

      setModalOpen(false);
      fetchCompanies();
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingCompany) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/companies/${deletingCompany._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingCompany(null);
        fetchCompanies();
      }
    } catch (err) {
      console.error('Failed to delete company:', err);
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Company',
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 font-bold text-sm">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <Link
              href={`/dashboard/companies/${row._id}`}
              className="font-semibold text-foreground text-sm block leading-tight hover:text-blue-600 transition-colors"
            >
              {row.name}
            </Link>
            {row.industry && <span className="text-xs text-muted-foreground">{row.industry}</span>}
          </div>
        </div>
      ),
    },
    {
      key: 'website',
      label: 'Website & Phone',
      render: (row) => (
        <div className="space-y-0.5 text-xs text-muted-foreground">
          {row.website ? (
            <a
              href={row.website.startsWith('http') ? row.website : `https://${row.website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline flex items-center gap-1"
            >
              <Globe className="w-3 h-3" />
              {row.website.replace(/^https?:\/\//, '')}
              <ExternalLink className="w-2.5 h-2.5 opacity-60" />
            </a>
          ) : (
            <span>—</span>
          )}
          {row.phone && (
            <div className="flex items-center gap-1 text-slate-500">
              <Phone className="w-3 h-3" />
              {row.phone}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'tags',
      label: 'Tags',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.tags && row.tags.length > 0 ? (
            row.tags.map((t, idx) => (
              <Badge key={idx} variant="outline" className="text-[11px] px-2 py-0.5">
                {t}
              </Badge>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </div>
      ),
    },
    {
      key: 'owner',
      label: 'Account Owner',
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
          <Link href={`/dashboard/companies/${row._id}`}>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 rounded-lg hover:bg-muted text-muted-foreground hover:text-blue-600"
              title="View Company 360"
            >
              <Eye className="w-3.5 h-3.5" />
            </Button>
          </Link>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenEdit(row)}
              className="h-8 w-8 p-0 rounded-lg hover:bg-muted"
              title="Edit Company"
            >
              <Edit className="w-3.5 h-3.5" />
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDeletingCompany(row);
                setDeleteModalOpen(true);
              }}
              className="h-8 w-8 p-0 rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Delete Company"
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
        title="Companies"
        subtitle="Manage client accounts, corporate profiles, and industry affiliations"
        crumbs={[{ label: 'Companies' }]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        extraActions={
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
        }
        onAdd={canCreate ? handleOpenAdd : undefined}
        addLabel="Add Company"
      />

      <DataTable columns={columns} data={companies} loading={loading} />

      {/* Add / Edit Company Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingCompany ? 'Edit Company' : 'Add New Company'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <FormField label="Company Name" required>
              <Input
                placeholder="e.g. Acme Corporation"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Industry">
                <Input
                  placeholder="e.g. Manufacturing, SaaS"
                  value={form.industry}
                  onChange={(e) => setForm({ ...form, industry: e.target.value })}
                />
              </FormField>
              <FormField label="Website">
                <Input
                  placeholder="e.g. acme.com"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Phone">
                <Input
                  placeholder="e.g. +1 555 123 4567"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </FormField>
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
            </div>

            <FormField label="Address">
              <Input
                placeholder="e.g. 100 Main St, Suite 400, New York, NY"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </FormField>

            <FormField label="Tags (comma-separated)">
              <Input
                placeholder="e.g. Enterprise, High Value, Target Q3"
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
              />
            </FormField>

            <CustomFieldsFormSection
              entityType="company"
              values={form.customFields}
              disabled={saving}
              onChange={(cf) => setForm((prev) => ({ ...prev, customFields: cf }))}
            />

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingCompany ? 'Update Company' : 'Create Company'}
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
        title="Delete Company"
        message={`Are you sure you want to delete "${deletingCompany?.name}"? Linked contacts will be unlinked but not deleted.`}
        isDeleting={deleting}
      />
    </div>
  );
}
