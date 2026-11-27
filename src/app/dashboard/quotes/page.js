'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import DataTable from '@/components/dashboard/DataTable';
import TableToolbar from '@/components/dashboard/TableToolbar';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import CreateQuoteDialog from '@/components/dashboard/CreateQuoteDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FileText, Eye, Trash2, ArrowUpRight } from 'lucide-react';

const STATUS_CONFIG = {
  draft: { label: 'Draft', className: 'bg-muted text-muted-foreground' },
  sent: { label: 'Sent', className: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400' },
  accepted: { label: 'Accepted', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' },
  rejected: { label: 'Rejected', className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400' },
  expired: { label: 'Expired', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' },
};

export default function QuotesPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('quotes.create');
  const canDelete = hasPermission('quotes.delete');

  const [quotes, setQuotes] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);

  // Modal states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingQuote, setDeletingQuote] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchQuotes() {
    setLoading(true);
    try {
      let query = `/api/quotes?search=${encodeURIComponent(search)}&sort=${sort}&page=${page}&limit=50`;
      if (statusFilter) query += `&status=${encodeURIComponent(statusFilter)}`;

      const res = await fetch(query);
      const data = await res.json();
      if (res.ok && data.success) {
        setQuotes(data.quotes || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to load quotes:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchQuotes();
  }, [search, statusFilter, sort, page]);

  async function handleDeleteConfirm() {
    if (!deletingQuote) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/quotes/${deletingQuote._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingQuote(null);
        fetchQuotes();
      }
    } catch (err) {
      console.error('Failed to delete quote:', err);
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      key: 'quoteNumber',
      label: 'Quote #',
      render: (row) => (
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <Link
              href={`/dashboard/quotes/${row._id}`}
              className="font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 flex items-center gap-1 leading-tight"
            >
              {row.quoteNumber}
              <ArrowUpRight className="w-3 h-3 opacity-60" />
            </Link>
            <span className="text-[11px] text-muted-foreground">
              {row.lineItems?.length || 0} line {row.lineItems?.length === 1 ? 'item' : 'items'}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'parties',
      label: 'Customer / Deal',
      render: (row) => (
        <div className="space-y-0.5">
          <div className="font-semibold text-foreground text-xs">
            {row.contactId?.name || row.companyId?.name || <span className="text-muted-foreground italic">Unassigned</span>}
          </div>
          {row.dealId && (
            <div className="text-[11px] text-muted-foreground">
              Deal: <span className="text-foreground font-medium">{row.dealId.title}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const conf = STATUS_CONFIG[row.status] || STATUS_CONFIG.draft;
        return (
          <div className="flex items-center gap-1.5">
            <Badge className={`${conf.className} border-0 capitalize text-xs font-semibold`}>
              {conf.label}
            </Badge>
            {row.invoiceId && (
              <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-300">
                Invoiced
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      key: 'total',
      label: 'Total Amount',
      render: (row) => (
        <div>
          <span className="font-bold text-foreground text-sm">
            {row.currency || 'USD'} {Number(row.total).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          {row.discountTotal > 0 && (
            <div className="text-[11px] text-emerald-600 font-medium">
              Saved {row.currency} {Number(row.discountTotal).toFixed(2)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'validUntil',
      label: 'Valid Until',
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.validUntil ? new Date(row.validUntil).toLocaleDateString() : 'No expiry'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.createdAt).toLocaleDateString()}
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
            href={`/dashboard/quotes/${row._id}`}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            title="View Quote"
          >
            <Eye className="w-3.5 h-3.5" />
          </Link>
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDeletingQuote(row);
                setDeleteModalOpen(true);
              }}
              className="h-8 w-8 p-0 rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Delete Quote"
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
        title="Quotes"
        subtitle="Manage sales proposals, line-item pricing breakdowns, and formal quote approvals"
        crumbs={[{ label: 'Quotes' }]}
      />

      {/* Toolbar & Add Action */}
      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
        onAdd={canCreate ? () => setCreateModalOpen(true) : undefined}
        addLabel="Create Quote"
      />

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b pb-3 text-xs">
        <button
          onClick={() => setStatusFilter('')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
            statusFilter === ''
              ? 'bg-blue-600 text-white'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
        >
          All Quotes ({total})
        </button>
        {Object.entries(STATUS_CONFIG).map(([key, conf]) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors capitalize ${
              statusFilter === key
                ? 'bg-blue-600 text-white'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            {conf.label}
          </button>
        ))}
      </div>

      <DataTable columns={columns} data={quotes} loading={loading} />

      {/* Create Quote Dialog */}
      <CreateQuoteDialog
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSuccess={() => {
          fetchQuotes();
        }}
      />

      {/* Confirm Delete Dialog */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Quote"
        message={`Are you sure you want to delete quote "${deletingQuote?.quoteNumber}"? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}
