'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import DataTable from '@/components/dashboard/DataTable';
import TableToolbar from '@/components/dashboard/TableToolbar';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import RecordPaymentDialog from '@/components/dashboard/RecordPaymentDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Receipt, Eye, Trash2, ArrowUpRight, DollarSign } from 'lucide-react';

const STATUS_CONFIG = {
  draft: { label: 'Draft', className: 'bg-muted text-muted-foreground' },
  sent: { label: 'Sent', className: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400' },
  partially_paid: { label: 'Partially Paid', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' },
  paid: { label: 'Paid', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' },
  overdue: { label: 'Overdue', className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400' },
  void: { label: 'Void', className: 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-400 line-through' },
};

export default function InvoicesPage() {
  const { hasPermission } = useAuth();
  const canDelete = hasPermission('invoices.delete');
  const canRecordPayment = hasPermission('payments.record');

  const [invoices, setInvoices] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState(null);

  // Delete modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchInvoices() {
    setLoading(true);
    try {
      let query = `/api/invoices?search=${encodeURIComponent(search)}&sort=${sort}&page=${page}&limit=50`;
      if (statusFilter) query += `&status=${encodeURIComponent(statusFilter)}`;

      const res = await fetch(query);
      const data = await res.json();
      if (res.ok && data.success) {
        setInvoices(data.invoices || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to load invoices:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchInvoices();
  }, [search, statusFilter, sort, page]);

  async function handleDeleteConfirm() {
    if (!deletingInvoice) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/invoices/${deletingInvoice._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingInvoice(null);
        fetchInvoices();
      }
    } catch (err) {
      console.error('Failed to delete invoice:', err);
    } finally {
      setDeleting(false);
    }
  }

  const columns = [
    {
      key: 'invoiceNumber',
      label: 'Invoice #',
      render: (row) => (
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
            <Receipt className="w-4 h-4" />
          </div>
          <div>
            <Link
              href={`/dashboard/invoices/${row._id}`}
              className="font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 flex items-center gap-1 leading-tight"
            >
              {row.invoiceNumber}
              <ArrowUpRight className="w-3 h-3 opacity-60" />
            </Link>
            {row.quoteId && (
              <span className="text-[10px] text-muted-foreground">
                From {row.quoteId.quoteNumber}
              </span>
            )}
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
          <Badge className={`${conf.className} border-0 capitalize text-xs font-semibold`}>
            {conf.label}
          </Badge>
        );
      },
    },
    {
      key: 'total',
      label: 'Total',
      render: (row) => (
        <span className="font-bold text-foreground text-xs">
          {row.currency || 'USD'} {Number(row.total).toFixed(2)}
        </span>
      ),
    },
    {
      key: 'amountPaid',
      label: 'Paid',
      render: (row) => (
        <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs">
          {row.currency || 'USD'} {Number(row.amountPaid || 0).toFixed(2)}
        </span>
      ),
    },
    {
      key: 'balance',
      label: 'Balance Due',
      render: (row) => {
        const bal = Math.max(0, (row.total || 0) - (row.amountPaid || 0));
        return (
          <span className={`font-bold text-xs ${bal > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}`}>
            {row.currency || 'USD'} {bal.toFixed(2)}
          </span>
        );
      },
    },
    {
      key: 'dueDate',
      label: 'Due Date',
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.dueDate ? new Date(row.dueDate).toLocaleDateString() : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: '',
      align: 'right',
      render: (row) => {
        const balance = Math.max(0, (row.total || 0) - (row.amountPaid || 0));
        return (
          <div className="flex items-center justify-end gap-1.5">
            {canRecordPayment && balance > 0 && row.status !== 'void' && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setPaymentInvoice(row);
                  setPaymentModalOpen(true);
                }}
                className="h-8 px-2 text-xs font-semibold text-emerald-600 border-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 gap-1"
                title="Record Payment"
              >
                <DollarSign className="w-3.5 h-3.5" />
                Pay
              </Button>
            )}

            <Link
              href={`/dashboard/invoices/${row._id}`}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
              title="View Invoice"
            >
              <Eye className="w-3.5 h-3.5" />
            </Link>

            {canDelete && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDeletingInvoice(row);
                  setDeleteModalOpen(true);
                }}
                className="h-8 w-8 p-0 rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                title="Delete Invoice"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Breadcrumb
        title="Invoices"
        subtitle="Manage customer billing, payment tracking, balance reconciliation, and manual payment receipts"
        crumbs={[{ label: 'Invoices' }]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        sort={sort}
        onSortChange={setSort}
      />

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b pb-3 text-xs">
        <button
          onClick={() => setStatusFilter('')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
            statusFilter === ''
              ? 'bg-emerald-600 text-white'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
        >
          All Invoices ({total})
        </button>
        {Object.entries(STATUS_CONFIG).map(([key, conf]) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors capitalize ${
              statusFilter === key
                ? 'bg-emerald-600 text-white'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            {conf.label}
          </button>
        ))}
      </div>

      <DataTable columns={columns} data={invoices} loading={loading} />

      {/* Record Payment Modal */}
      {paymentInvoice && (
        <RecordPaymentDialog
          isOpen={paymentModalOpen}
          onClose={() => {
            setPaymentModalOpen(false);
            setPaymentInvoice(null);
          }}
          onSuccess={() => {
            fetchInvoices();
          }}
          invoice={paymentInvoice}
        />
      )}

      {/* Confirm Delete Dialog */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Invoice"
        message={`Are you sure you want to delete invoice "${deletingInvoice?.invoiceNumber}" and all associated payments? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}
