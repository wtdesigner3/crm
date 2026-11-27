'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../context/AuthContext';
import DataTable from '../../../components/dashboard/DataTable';
import TableToolbar from '../../../components/dashboard/TableToolbar';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import ConfirmDeleteModal from '../../../components/dashboard/ConfirmDeleteModal';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import FormField from '../../../components/dashboard/FormField';
import { Users, Edit2, Trash2, CheckCircle2, UserX, UserCheck, Shield } from 'lucide-react';

export default function UserManagementPage() {
  const { user: currentUser, hasPermission, loading: authLoading } = useAuth();
  const router = useRouter();

  const [users, setUsers] = useState([]);
  const [rolesList, setRolesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('latest');
  const [toast, setToast] = useState(null);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    roles: [],
    status: 'active',
  });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Delete modal
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, user: null });
  const [deleting, setDeleting] = useState(false);

  // Permissions
  const canCreateUser = hasPermission('users.create');
  const canEditUser = hasPermission('users.edit');
  const canDeleteUser = hasPermission('users.delete');

  function showToast(message, type = 'success') {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }

  function getAuthHeader() {
    const token = typeof window !== 'undefined' ? localStorage.getItem('crm_token') : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function fetchUsersAndRoles() {
    try {
      const [usersRes, rolesRes] = await Promise.all([
        fetch('/api/user', { headers: getAuthHeader() }),
        fetch('/api/roles', { headers: getAuthHeader() }),
      ]);

      const usersData = await usersRes.json();
      const rolesData = await rolesRes.json();

      if (usersData.success && Array.isArray(usersData.data)) {
        setUsers(usersData.data);
      }
      if (rolesData.success && Array.isArray(rolesData.data)) {
        setRolesList(rolesData.data);
      }
    } catch (err) {
      console.error('Error fetching users:', err);
      showToast('Failed to load user list', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchUsersAndRoles();
  }, []);

  // Filtered & sorted users
  const filteredUsers = useMemo(() => {
    let result = [...users];
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.roles || []).some((r) => r.name?.toLowerCase().includes(q))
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
  }, [users, search, sort]);

  function openCreateModal() {
    setEditingUser(null);
    setForm({
      name: '',
      email: '',
      password: '',
      roles: rolesList.length > 0 ? [rolesList.find((r) => r.name === 'Member')?._id || rolesList[0]._id] : [],
      status: 'active',
    });
    setFormErrors({});
    setIsModalOpen(true);
  }

  function openEditModal(user) {
    setEditingUser(user);
    setForm({
      name: user.name,
      email: user.email,
      password: '', // blank unless updating
      roles: (user.roles || []).map((r) => r._id || r),
      status: user.status || 'active',
    });
    setFormErrors({});
    setIsModalOpen(true);
  }

  function toggleRole(roleId) {
    setForm((prev) => {
      const current = new Set(prev.roles);
      if (current.has(roleId)) {
        // Prevent removing all roles
        if (current.size > 1) current.delete(roleId);
      } else {
        current.add(roleId);
      }
      return { ...prev, roles: Array.from(current) };
    });
  }

  async function handleSaveUser(e) {
    e.preventDefault();
    setSaving(true);
    setFormErrors({});

    try {
      const url = editingUser ? `/api/user/${editingUser._id}` : '/api/user';
      const method = editingUser ? 'PUT' : 'POST';

      const payload = {
        name: form.name,
        email: form.email,
        roles: form.roles,
        status: form.status,
      };

      if (!editingUser || form.password) {
        payload.password = form.password;
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.errors) setFormErrors(data.errors);
        throw new Error(data.message || 'Failed to save user');
      }

      showToast(editingUser ? 'User updated successfully' : 'User created successfully');
      setIsModalOpen(false);
      fetchUsersAndRoles();
    } catch (err) {
      showToast(err.message || 'Error saving user', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(user) {
    const newStatus = user.status === 'active' ? 'disabled' : 'active';
    try {
      const res = await fetch(`/api/user/${user._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to update status');
      }

      showToast(`User status set to ${newStatus}`);
      fetchUsersAndRoles();
    } catch (err) {
      showToast(err.message || 'Error toggling user status', 'error');
    }
  }

  async function handleDeleteUser() {
    if (!deleteModal.user) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/user/${deleteModal.user._id}`, {
        method: 'DELETE',
        headers: getAuthHeader(),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to delete user');
      }

      showToast(`User '${deleteModal.user.name}' deleted successfully`);
      setDeleteModal({ isOpen: false, user: null });
      fetchUsersAndRoles();
    } catch (err) {
      showToast(err.message || 'Error deleting user', 'error');
    } finally {
      setDeleting(false);
    }
  }

  // DataTable columns definition
  const columns = [
    {
      key: 'name',
      label: 'User',
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs">
            {row.avatar ? (
              <img src={row.avatar} alt={row.name} className="w-full h-full object-cover rounded-full" />
            ) : (
              (row.name || 'U').charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-foreground truncate">{row.name}</p>
            <p className="text-xs text-muted-foreground truncate">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'roles',
      label: 'Assigned Roles',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles && row.roles.length > 0 ? (
            row.roles.map((r) => (
              <Badge
                key={r._id || r.name}
                variant={r.name === 'Admin' ? 'default' : 'secondary'}
                className="text-[11px] font-medium"
              >
                <Shield className="w-3 h-3 mr-1" />
                {r.name}
              </Badge>
            ))
          ) : (
            <span className="text-xs text-muted-foreground italic">No role</span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        let variant = 'secondary';
        if (row.status === 'active') variant = 'success';
        if (row.status === 'disabled') variant = 'destructive';
        if (row.status === 'invited') variant = 'warning';

        return (
          <Badge variant={variant} className="capitalize text-[11px] font-semibold">
            {row.status}
          </Badge>
        );
      },
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.createdAt ? new Date(row.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => {
        const isSelf = currentUser?.id === row._id;

        return (
          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            {canEditUser && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openEditModal(row)}
                  className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground hover:bg-muted"
                  title="Edit user"
                >
                  <Edit2 className="w-4 h-4" />
                </Button>

                {!isSelf && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleToggleStatus(row)}
                    className={`h-8 w-8 p-0 hover:bg-muted ${
                      row.status === 'active'
                        ? 'text-amber-500 hover:text-amber-600'
                        : 'text-emerald-500 hover:text-emerald-600'
                    }`}
                    title={row.status === 'active' ? 'Disable user' : 'Enable user'}
                  >
                    {row.status === 'active' ? <UserX className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                  </Button>
                )}
              </>
            )}

            {canDeleteUser && !isSelf && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDeleteModal({ isOpen: true, user: row })}
                className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                title="Delete user"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Toast notification */}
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
        title="User Management"
        subtitle="Manage CRM system users, role assignments, and account credentials"
        crumbs={[{ label: 'Administration' }, { label: 'Users' }]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        onAdd={canCreateUser ? openCreateModal : undefined}
        addLabel="Invite User"
      />

      <DataTable
        columns={columns}
        data={filteredUsers}
        loading={loading}
        actions={false}
        pagination={true}
      />

      {/* CREATE / EDIT USER MODAL */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUser ? `Edit User: ${editingUser.name}` : 'Invite New User'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveUser} className="space-y-4 py-2">
            <FormField label="Full Name" required>
              <Input
                placeholder="Jane Doe"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
              {formErrors.name && <p className="text-xs text-red-500 mt-1">{formErrors.name}</p>}
            </FormField>

            <FormField label="Email Address" required>
              <Input
                type="email"
                placeholder="jane@company.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
              {formErrors.email && <p className="text-xs text-red-500 mt-1">{formErrors.email}</p>}
            </FormField>

            <FormField
              label={editingUser ? 'New Password (leave blank to keep current)' : 'Password'}
              required={!editingUser}
            >
              <Input
                type="password"
                placeholder="At least 6 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required={!editingUser}
              />
              {formErrors.password && <p className="text-xs text-red-500 mt-1">{formErrors.password}</p>}
            </FormField>

            <div>
              <label className="text-sm font-semibold text-foreground block mb-2">Assign Roles</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border border-border rounded-xl p-3 bg-muted/20">
                {rolesList.map((r) => {
                  const isChecked = form.roles.includes(r._id);
                  return (
                    <label
                      key={r._id}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        isChecked ? 'border-primary/40 bg-primary/5 font-semibold' : 'border-border/60 hover:bg-muted/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleRole(r._id)}
                        className="w-4 h-4 rounded-sm border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span>{r.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <FormField label="Account Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="active">Active</option>
                <option value="invited">Invited</option>
                <option value="disabled">Disabled</option>
              </select>
            </FormField>

            <DialogFooter className="pt-4 flex gap-2">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold">
                {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Invite User'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CONFIRM DELETE MODAL */}
      <ConfirmDeleteModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, user: null })}
        onConfirm={handleDeleteUser}
        title={`Delete User: ${deleteModal.user?.name || ''}`}
        message="Are you sure you want to delete this user? This action cannot be undone."
        isDeleting={deleting}
      />
    </div>
  );
}
