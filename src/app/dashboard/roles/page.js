'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import TableToolbar from '../../../components/dashboard/TableToolbar';
import ConfirmDeleteModal from '../../../components/dashboard/ConfirmDeleteModal';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import FormField from '../../../components/dashboard/FormField';
import { ShieldCheck, Shield, Users, Edit2, Trash2, CheckCircle2, Lock } from 'lucide-react';
import { PERMISSION_MODULES } from '../../../lib/permissions';

export default function RolesPage() {
  const { hasPermission, loading: authLoading } = useAuth();
  const router = useRouter();

  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('latest');
  const [toast, setToast] = useState(null);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [form, setForm] = useState({ name: '', description: '', permissions: [] });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Delete modal
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, role: null });
  const [deleting, setDeleting] = useState(false);

  const canManageRoles = hasPermission('roles.manage');

  function showToast(message, type = 'success') {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }

  function getAuthHeader() {
    const token = typeof window !== 'undefined' ? localStorage.getItem('crm_token') : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function fetchRoles() {
    try {
      const res = await fetch('/api/roles', { headers: getAuthHeader() });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setRoles(data.data);
      } else if (res.status === 403) {
        showToast('You do not have permission to view roles', 'error');
      }
    } catch (err) {
      console.error('Error fetching roles:', err);
      showToast('Failed to load roles from server', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchRoles();
  }, []);

  // Filtered & sorted roles
  const filteredRoles = useMemo(() => {
    let result = [...roles];
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (r) => r.name.toLowerCase().includes(q) || (r.description && r.description.toLowerCase().includes(q))
      );
    }

    if (sort === 'latest') {
      result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sort === 'oldest') {
      result.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else if (sort === 'a-z') {
      result.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === 'z-a') {
      result.sort((a, b) => b.name.localeCompare(a.name));
    }

    return result;
  }, [roles, search, sort]);

  function openCreateModal() {
    setEditingRole(null);
    setForm({ name: '', description: '', permissions: [] });
    setFormErrors({});
    setIsModalOpen(true);
  }

  function openEditModal(role) {
    setEditingRole(role);
    setForm({
      name: role.name,
      description: role.description || '',
      permissions: role.permissions || [],
    });
    setFormErrors({});
    setIsModalOpen(true);
  }

  function togglePermission(key) {
    setForm((prev) => {
      const current = new Set(prev.permissions);
      if (current.has(key)) {
        current.delete(key);
      } else {
        current.add(key);
      }
      return { ...prev, permissions: Array.from(current) };
    });
  }

  function toggleModuleAll(mod, isAllSelected) {
    setForm((prev) => {
      const current = new Set(prev.permissions);
      const modKeys = mod.permissions.map((p) => p.key);
      if (isAllSelected) {
        modKeys.forEach((k) => current.delete(k));
      } else {
        modKeys.forEach((k) => current.add(k));
      }
      return { ...prev, permissions: Array.from(current) };
    });
  }

  async function handleSaveRole(e) {
    e.preventDefault();
    setSaving(true);
    setFormErrors({});

    try {
      const url = editingRole ? `/api/roles/${editingRole._id}` : '/api/roles';
      const method = editingRole ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify(form),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.errors) setFormErrors(data.errors);
        throw new Error(data.message || 'Failed to save role');
      }

      showToast(editingRole ? 'Role updated successfully' : 'Role created successfully');
      setIsModalOpen(false);
      fetchRoles();
    } catch (err) {
      showToast(err.message || 'Error saving role', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRole() {
    if (!deleteModal.role) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/roles/${deleteModal.role._id}`, {
        method: 'DELETE',
        headers: getAuthHeader(),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to delete role');
      }

      showToast(`Role '${deleteModal.role.name}' deleted successfully`);
      setDeleteModal({ isOpen: false, role: null });
      fetchRoles();
    } catch (err) {
      showToast(err.message || 'Error deleting role', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-sm font-medium text-white transition-all ${
            toast.type === 'error' ? 'bg-red-600' : 'bg-emerald-600'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {toast.message}
        </div>
      )}

      <Breadcrumb
        title="Roles & Permissions"
        subtitle="Manage user roles, authorization boundaries, and access levels"
        crumbs={[{ label: 'Administration' }, { label: 'Roles & Permissions' }]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        onAdd={canManageRoles ? openCreateModal : undefined}
        addLabel="Create Role"
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <Card key={n} className="animate-pulse border border-border">
              <div className="p-6 space-y-4">
                <div className="h-5 bg-muted rounded-sm w-1/2" />
                <div className="h-4 bg-muted rounded-sm w-3/4" />
                <div className="h-20 bg-muted/50 rounded-lg" />
              </div>
            </Card>
          ))}
        </div>
      ) : filteredRoles.length === 0 ? (
        <Card className="border border-border p-12 text-center text-muted-foreground italic">
          No roles found matching your search.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredRoles.map((role) => {
            const hasWildcard = role.permissions?.includes('*');
            const permCount = hasWildcard ? 'All (Wildcard)' : `${role.permissions?.length || 0} permissions`;

            return (
              <Card
                key={role._id}
                className="border border-border hover:border-primary/40 transition-all duration-200 shadow-xs flex flex-col justify-between"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                        <Shield className="w-5 h-5" />
                      </div>
                      <div>
                        <CardTitle className="text-base font-bold flex items-center gap-1.5">
                          {role.name}
                          {role.isSystem && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">
                              <Lock className="w-2.5 h-2.5 mr-0.5" /> System
                            </Badge>
                          )}
                        </CardTitle>
                        <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                          <Users className="w-3.5 h-3.5" /> {role.userCount || 0} assigned user(s)
                        </p>
                      </div>
                    </div>
                  </div>
                  <CardDescription className="text-xs mt-2 line-clamp-2 min-h-[32px]">
                    {role.description || 'No description provided.'}
                  </CardDescription>
                </CardHeader>

                <CardContent className="pt-0">
                  <div className="bg-muted/40 p-3 rounded-xl mb-4 border border-border/40">
                    <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                      Permissions ({permCount})
                    </p>
                    <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto no-scrollbar">
                      {hasWildcard ? (
                        <Badge variant="default" className="text-[11px] bg-blue-600">
                          * Full Administrator Bypass
                        </Badge>
                      ) : role.permissions && role.permissions.length > 0 ? (
                        role.permissions.map((p) => (
                          <span
                            key={p}
                            className="inline-block bg-background border border-border/70 text-foreground text-[11px] px-2 py-0.5 rounded-md"
                          >
                            {p}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground italic">No permissions assigned</span>
                      )}
                    </div>
                  </div>

                  {canManageRoles && (
                    <div className="flex items-center gap-2 pt-2 border-t border-border">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(role)}
                        className="flex-1 rounded-lg text-xs font-semibold h-8"
                      >
                        <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
                      </Button>
                      {!role.isSystem && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDeleteModal({ isOpen: true, role })}
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 border-border text-xs font-semibold h-8"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT ROLE MODAL */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRole ? `Edit Role: ${editingRole.name}` : 'Create New Role'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveRole} className="space-y-5 py-3">
            <FormField label="Role Name" required hint={editingRole?.isSystem ? 'System role names cannot be changed' : null}>
              <Input
                placeholder="e.g. Sales Manager"
                disabled={editingRole?.isSystem}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
              {formErrors.name && <p className="text-xs text-red-500 mt-1">{formErrors.name}</p>}
            </FormField>

            <FormField label="Description">
              <Input
                placeholder="Brief summary of what users with this role can do"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </FormField>

            {/* Permissions Matrix */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-semibold text-foreground">Permissions Matrix</label>
                <span className="text-xs text-muted-foreground">{form.permissions.length} selected</span>
              </div>

              <div className="border border-border rounded-xl divide-y divide-border overflow-hidden bg-muted/20">
                {PERMISSION_MODULES.map((mod) => {
                  const modKeys = mod.permissions.map((p) => p.key);
                  const selectedCount = modKeys.filter((k) => form.permissions.includes(k)).length;
                  const isAllSelected = selectedCount === modKeys.length && modKeys.length > 0;

                  return (
                    <div key={mod.module} className="p-4 space-y-3 bg-card">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-sm text-foreground">{mod.label}</p>
                          <p className="text-xs text-muted-foreground">{mod.description}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleModuleAll(mod, isAllSelected)}
                          className="text-xs h-7 px-2 font-medium"
                        >
                          {isAllSelected ? 'Deselect All' : 'Select All'}
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {mod.permissions.map((perm) => {
                          const isChecked = form.permissions.includes(perm.key);
                          return (
                            <label
                              key={perm.key}
                              className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                isChecked ? 'border-primary/40 bg-primary/5' : 'border-border/60 hover:bg-muted/40'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => togglePermission(perm.key)}
                                className="w-4 h-4 rounded-sm border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer mt-0.5"
                              />
                              <div>
                                <span className="font-semibold text-foreground block">{perm.label}</span>
                                <span className="text-[11px] text-muted-foreground leading-tight block">
                                  {perm.description}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="pt-4 flex gap-2">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold">
                {saving ? 'Saving...' : editingRole ? 'Save Changes' : 'Create Role'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CONFIRM DELETE MODAL */}
      <ConfirmDeleteModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, role: null })}
        onConfirm={handleDeleteRole}
        title={`Delete Role: ${deleteModal.role?.name || ''}`}
        message="Are you sure you want to delete this role? Users must be reassigned before a role can be deleted."
        isDeleting={deleting}
      />
    </div>
  );
}
