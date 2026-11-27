'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import DataTable from '../../../components/dashboard/DataTable';
import TableToolbar from '../../../components/dashboard/TableToolbar';
import ConfirmDeleteModal from '../../../components/dashboard/ConfirmDeleteModal';
import FormField from '../../../components/dashboard/FormField';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import { Package, Edit, Trash2, Tag, DollarSign, Layers } from 'lucide-react';

export default function ProductsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('products.create');
  const canEdit = hasPermission('products.edit');
  const canDelete = hasPermission('products.delete');

  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);

  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    description: '',
    price: '',
    currency: 'USD',
    unit: 'each',
    category: 'General',
    isActive: true,
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchProducts() {
    setLoading(true);
    try {
      let query = `/api/products?search=${encodeURIComponent(search)}&sort=${sort}&page=${page}&limit=50`;
      if (categoryFilter) query += `&category=${encodeURIComponent(categoryFilter)}`;
      if (activeFilter) query += `&activeOnly=${activeFilter === 'active' ? 'true' : 'false'}`;

      const res = await fetch(query);
      const data = await res.json();
      if (res.ok && data.success) {
        setProducts(data.products || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to load products:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchProducts();
  }, [search, categoryFilter, activeFilter, sort, page]);

  function handleOpenAdd() {
    setEditingProduct(null);
    setForm({
      name: '',
      sku: '',
      description: '',
      price: '',
      currency: 'USD',
      unit: 'each',
      category: 'General',
      isActive: true,
    });
    setFormError('');
    setModalOpen(true);
  }

  function handleOpenEdit(product) {
    setEditingProduct(product);
    setForm({
      name: product.name || '',
      sku: product.sku || '',
      description: product.description || '',
      price: product.price !== undefined ? String(product.price) : '',
      currency: product.currency || 'USD',
      unit: product.unit || 'each',
      category: product.category || 'General',
      isActive: product.isActive !== undefined ? Boolean(product.isActive) : true,
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Product name is required');
      return;
    }

    if (form.price === '' || isNaN(Number(form.price)) || Number(form.price) < 0) {
      setFormError('A valid non-negative price is required');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim() || null,
        description: form.description.trim(),
        price: Number(form.price),
        currency: form.currency.trim().toUpperCase() || 'USD',
        unit: form.unit.trim() || 'each',
        category: form.category.trim() || 'General',
        isActive: form.isActive,
      };

      const url = editingProduct ? `/api/products/${editingProduct._id}` : '/api/products';
      const method = editingProduct ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to save product');
        setSaving(false);
        return;
      }

      setModalOpen(false);
      fetchProducts();
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingProduct) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/products/${deletingProduct._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingProduct(null);
        fetchProducts();
      }
    } catch (err) {
      console.error('Failed to delete product:', err);
    } finally {
      setDeleting(false);
    }
  }

  // Extract unique categories for filter
  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));

  const columns = [
    {
      key: 'name',
      label: 'Product',
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div>
            <div className="font-semibold text-foreground text-sm leading-tight">
              {row.name}
            </div>
            {row.description && (
              <span className="text-xs text-muted-foreground line-clamp-1">{row.description}</span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'sku',
      label: 'SKU',
      render: (row) =>
        row.sku ? (
          <Badge variant="outline" className="font-mono text-xs font-medium">
            {row.sku}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground italic">No SKU</span>
        ),
    },
    {
      key: 'category',
      label: 'Category',
      render: (row) => (
        <Badge variant="secondary" className="text-xs font-normal">
          {row.category || 'General'}
        </Badge>
      ),
    },
    {
      key: 'price',
      label: 'Price',
      render: (row) => (
        <span className="text-sm font-semibold text-foreground">
          {row.currency || 'USD'} {Number(row.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          <span className="text-xs font-normal text-muted-foreground ml-1">/ {row.unit || 'each'}</span>
        </span>
      ),
    },
    {
      key: 'isActive',
      label: 'Status',
      render: (row) => (
        <Badge
          className={
            row.isActive
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400 border-0'
              : 'bg-muted text-muted-foreground border-0'
          }
        >
          {row.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenEdit(row)}
              className="h-8 w-8 p-0 rounded-lg hover:bg-muted"
              title="Edit Product"
            >
              <Edit className="w-3.5 h-3.5" />
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDeletingProduct(row);
                setDeleteModalOpen(true);
              }}
              className="h-8 w-8 p-0 rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Delete Product"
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
        title="Products Catalog"
        subtitle="Manage product definitions, default units, SKUs, and baseline catalog pricing"
        crumbs={[{ label: 'Products' }]}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <TableToolbar
            search={search}
            onSearchChange={setSearch}
            sort={sort}
            onSortChange={setSort}
            onAdd={canCreate ? handleOpenAdd : undefined}
            addLabel="Add Product"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 bg-card border rounded-lg p-3 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Layers className="w-3.5 h-3.5" />
          <span className="font-medium">Filter By:</span>
        </div>

        {categories.length > 0 && (
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="border rounded-md px-2 py-1 bg-background text-foreground text-xs"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value)}
          className="border rounded-md px-2 py-1 bg-background text-foreground text-xs"
        >
          <option value="">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>

        {(categoryFilter || activeFilter || search) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('');
              setCategoryFilter('');
              setActiveFilter('');
            }}
            className="text-xs h-7 px-2 text-muted-foreground hover:text-foreground"
          >
            Reset Filters
          </Button>
        )}

        <div className="ml-auto text-muted-foreground font-medium">
          Total: {total} {total === 1 ? 'product' : 'products'}
        </div>
      </div>

      <DataTable columns={columns} data={products} loading={loading} />

      {/* Add / Edit Product Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingProduct ? 'Edit Product' : 'Add New Product'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 py-2">
            {formError && (
              <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
                {formError}
              </div>
            )}

            <FormField label="Product Name" required>
              <Input
                placeholder="e.g. Enterprise Cloud License"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="SKU (Optional)">
                <Input
                  placeholder="e.g. ECL-001"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                />
              </FormField>

              <FormField label="Category">
                <Input
                  placeholder="e.g. Software, Services, Hardware"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <FormField label="Price" required>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  required
                />
              </FormField>

              <FormField label="Currency">
                <Input
                  placeholder="USD"
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                />
              </FormField>

              <FormField label="Unit">
                <Input
                  placeholder="each, hour, user/mo"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                />
              </FormField>
            </div>

            <FormField label="Description">
              <textarea
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                rows={3}
                placeholder="Product details, inclusions, specifications..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </FormField>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="isActiveCheck"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <label htmlFor="isActiveCheck" className="text-sm font-medium text-foreground cursor-pointer">
                Product is active (available in Quotes and Invoices)
              </label>
            </div>

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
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
        title="Delete Product"
        message={`Are you sure you want to delete "${deletingProduct?.name}"? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}
