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
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import { Contact as ContactIcon, Building2, Mail, Phone, Edit, Trash2, Eye, Download, Upload } from 'lucide-react';
import CsvImportDialog from '../../../components/dashboard/CsvImportDialog';

export default function ContactsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('contacts.create');
  const canEdit = hasPermission('contacts.edit');
  const canDelete = hasPermission('contacts.delete');

  const [contacts, setContacts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);

  // Companies & Users for dropdown pickers
  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    title: '',
    companyId: '',
    tags: '',
    source: 'direct',
    ownerId: '',
    customFields: {},
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingContact, setDeletingContact] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Import / Export states
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      const res = await fetch(`/api/contacts/export?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to export contacts');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `contacts_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export contacts error:', err);
    } finally {
      setExporting(false);
    }
  };

  async function fetchContacts() {
    setLoading(true);
    try {
      const res = await fetch(`/api/contacts?search=${encodeURIComponent(search)}&sort=${sort}&page=${page}&limit=25`);
      if (res.ok) {
        const data = await res.json();
        setContacts(data.contacts || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to fetch contacts:', err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchAuxData() {
    try {
      const [resComp, resUsers] = await Promise.all([
        fetch('/api/companies?limit=100'),
        fetch('/api/user'),
      ]);
      if (resComp.ok) {
        const data = await resComp.json();
        setCompanies(data.companies || []);
      }
      if (resUsers.ok) {
        const data = await resUsers.json();
        setUsers(data.users || []);
      }
    } catch (err) {
      console.error('Failed to load aux data:', err);
    }
  }

  useEffect(() => {
    fetchContacts();
  }, [search, sort, page]);

  useEffect(() => {
    fetchAuxData();
  }, []);

  function handleOpenAdd() {
    setEditingContact(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      title: '',
      companyId: '',
      tags: '',
      source: 'direct',
      ownerId: '',
      customFields: {},
    });
    setFormError('');
    setModalOpen(true);
  }

  function handleOpenEdit(contact) {
    setEditingContact(contact);
    setForm({
      name: contact.name || '',
      email: contact.email || '',
      phone: contact.phone || '',
      title: contact.title || '',
      companyId: contact.companyId?._id || contact.companyId || '',
      tags: Array.isArray(contact.tags) ? contact.tags.join(', ') : '',
      source: contact.source || 'direct',
      ownerId: contact.ownerId?._id || contact.ownerId || '',
      customFields: contact.customFields || {},
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Contact name is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        title: form.title.trim(),
        companyId: form.companyId || null,
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        source: form.source.trim(),
        ownerId: form.ownerId || null,
        customFields: form.customFields || {},
      };

      const url = editingContact ? `/api/contacts/${editingContact._id}` : '/api/contacts';
      const method = editingContact ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to save contact');
        setSaving(false);
        return;
      }

      setModalOpen(false);
      fetchContacts();
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingContact) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/contacts/${deletingContact._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingContact(null);
        fetchContacts();
      }
    } catch (err) {
      console.error('Failed to delete contact:', err);
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Contact',
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
            {row.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <Link
              href={`/dashboard/contacts/${row._id}`}
              className="font-semibold text-foreground text-sm hover:text-blue-600 transition-colors block leading-tight"
            >
              {row.name}
            </Link>
            {row.title && <span className="text-xs text-muted-foreground">{row.title}</span>}
          </div>
        </div>
      ),
    },
    {
      key: 'email',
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
      key: 'company',
      label: 'Company',
      render: (row) => (
        row.companyId ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Building2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>{row.companyId.name}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )
      ),
    },
    {
      key: 'source',
      label: 'Source',
      render: (row) => (
        <Badge variant="secondary" className="capitalize text-[11px] font-medium px-2 py-0.5">
          {row.source || 'direct'}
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
          <Link
            href={`/dashboard/contacts/${row._id}`}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            title="View Details"
          >
            <Eye className="w-3.5 h-3.5" />
          </Link>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenEdit(row)}
              className="h-8 w-8 p-0 rounded-lg hover:bg-muted"
              title="Edit Contact"
            >
              <Edit className="w-3.5 h-3.5" />
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDeletingContact(row);
                setDeleteModalOpen(true);
              }}
              className="h-8 w-8 p-0 rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Delete Contact"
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
        title="Contacts"
        subtitle="Manage customer relationships, communication channels, and account associations"
        crumbs={[{ label: 'Contacts' }]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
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
        addLabel="Add Contact"
      />

      <DataTable columns={columns} data={contacts} loading={loading} />

      {/* Add / Edit Contact Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingContact ? 'Edit Contact' : 'Add New Contact'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Full Name" required>
                <Input
                  placeholder="e.g. Sarah Connor"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </FormField>
              <FormField label="Job Title">
                <Input
                  placeholder="e.g. VP of Sales"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Email Address">
                <Input
                  type="email"
                  placeholder="sarah@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </FormField>
              <FormField label="Phone Number">
                <Input
                  placeholder="+1 555 987 6543"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Company">
                <select
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">No Company Linked</option>
                  {companies.map((c) => (
                    <option key={c._id || c.id} value={c._id || c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Lead Source">
                <select
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="direct">Direct Outreach</option>
                  <option value="website">Website Form</option>
                  <option value="referral">Referral</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="event">Event / Conference</option>
                  <option value="other">Other</option>
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              <FormField label="Tags (comma-separated)">
                <Input
                  placeholder="Decision Maker, VIP, Tech"
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                />
              </FormField>
            </div>

            <CustomFieldsFormSection
              entityType="contact"
              values={form.customFields}
              disabled={saving}
              onChange={(cf) => setForm((prev) => ({ ...prev, customFields: cf }))}
            />

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingContact ? 'Update Contact' : 'Create Contact'}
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
        title="Delete Contact"
        message={`Are you sure you want to delete "${deletingContact?.name}"? This action cannot be undone.`}
        isDeleting={deleting}
      />

      {/* CSV Import Dialog */}
      <CsvImportDialog
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        entityType="contact"
        onSuccess={fetchContacts}
      />
    </div>
  );
}
