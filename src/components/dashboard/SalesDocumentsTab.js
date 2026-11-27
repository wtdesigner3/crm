'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import CreateQuoteDialog from '@/components/dashboard/CreateQuoteDialog';
import RecordPaymentDialog from '@/components/dashboard/RecordPaymentDialog';
import {
  FileText,
  Receipt,
  Plus,
  ArrowUpRight,
  DollarSign,
  TrendingUp,
  CreditCard,
  AlertCircle,
} from 'lucide-react';

const QUOTE_STATUS_CONFIG = {
  draft: { label: 'Draft', color: 'bg-muted text-muted-foreground' },
  sent: { label: 'Sent', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400' },
  accepted: { label: 'Accepted', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' },
  rejected: { label: 'Rejected', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400' },
  expired: { label: 'Expired', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' },
};

const INVOICE_STATUS_CONFIG = {
  draft: { label: 'Draft', color: 'bg-muted text-muted-foreground' },
  sent: { label: 'Sent', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400' },
  partially_paid: { label: 'Partially Paid', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' },
  paid: { label: 'Paid', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' },
  overdue: { label: 'Overdue', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400' },
  void: { label: 'Void', color: 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-400 line-through' },
};

export default function SalesDocumentsTab({ contactId = null, companyId = null }) {
  const { hasPermission } = useAuth();
  const canCreateQuote = hasPermission('quotes.create');
  const canRecordPayment = hasPermission('payments.record');

  const [quotes, setQuotes] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [docType, setDocType] = useState('all'); // 'all', 'quotes', 'invoices'

  // Modals
  const [createQuoteOpen, setCreateQuoteOpen] = useState(false);
  const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  async function fetchDocuments() {
    setLoading(true);
    try {
      const queryParam = contactId ? `contactId=${contactId}` : `companyId=${companyId}`;
      const [resQuotes, resInvoices] = await Promise.all([
        fetch(`/api/quotes?${queryParam}&limit=100`),
        fetch(`/api/invoices?${queryParam}&limit=100`),
      ]);

      if (resQuotes.ok) {
        const dataQuotes = await resQuotes.json();
        if (dataQuotes.success) setQuotes(dataQuotes.quotes || []);
      }
      if (resInvoices.ok) {
        const dataInvoices = await resInvoices.json();
        if (dataInvoices.success) setInvoices(dataInvoices.invoices || []);
      }
    } catch (err) {
      console.error('Failed to load sales documents:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (contactId || companyId) {
      fetchDocuments();
    }
  }, [contactId, companyId]);

  // Aggregate stats
  const totalInvoiced = invoices.reduce((sum, inv) => sum + (inv.total || 0), 0);
  const totalPaid = invoices.reduce((sum, inv) => sum + (inv.amountPaid || 0), 0);
  const outstandingBalance = Math.max(0, totalInvoiced - totalPaid);
  const totalQuotesValue = quotes.reduce((sum, q) => sum + (q.total || 0), 0);

  if (loading) {
    return (
      <div className="p-8 text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Quotes</p>
              <p className="text-lg font-bold text-foreground">
                ${totalQuotesValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground">{quotes.length} total quotes</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Invoiced</p>
              <p className="text-lg font-bold text-foreground">
                ${totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground">{invoices.length} total invoices</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Collected Revenue</p>
              <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                ${totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground">Recorded payments</p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/70 shadow-xs">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Outstanding Balance</p>
              <p className={`text-lg font-bold ${outstandingBalance > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}`}>
                ${outstandingBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground">Receivables due</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sub-navigation and Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-1.5 bg-muted/60 p-1 rounded-xl text-xs font-medium">
          <button
            onClick={() => setDocType('all')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              docType === 'all' ? 'bg-background text-foreground shadow-xs font-bold' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All Documents ({quotes.length + invoices.length})
          </button>
          <button
            onClick={() => setDocType('quotes')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              docType === 'quotes' ? 'bg-background text-foreground shadow-xs font-bold' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Quotes ({quotes.length})
          </button>
          <button
            onClick={() => setDocType('invoices')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              docType === 'invoices' ? 'bg-background text-foreground shadow-xs font-bold' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Invoices ({invoices.length})
          </button>
        </div>

        {canCreateQuote && (
          <Button
            size="sm"
            onClick={() => setCreateQuoteOpen(true)}
            className="h-8 gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Quote
          </Button>
        )}
      </div>

      {/* Quotes Section */}
      {(docType === 'all' || docType === 'quotes') && (
        <div className="space-y-3">
          <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-600" />
            Sales Quotes ({quotes.length})
          </h4>

          {quotes.length === 0 ? (
            <p className="text-xs text-muted-foreground italic bg-muted/20 p-4 rounded-xl border">
              No sales quotes created yet for this account.
            </p>
          ) : (
            <div className="border rounded-xl overflow-hidden bg-card">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-muted/40 border-b font-bold text-foreground">
                    <th className="py-2.5 px-4">Quote #</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Valid Until</th>
                    <th className="py-2.5 px-4 text-right">Total Amount</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {quotes.map((q) => {
                    const conf = QUOTE_STATUS_CONFIG[q.status] || QUOTE_STATUS_CONFIG.draft;
                    return (
                      <tr key={q._id} className="hover:bg-muted/20">
                        <td className="py-3 px-4 font-bold text-blue-600">
                          <Link href={`/dashboard/quotes/${q._id}`} className="hover:underline flex items-center gap-1">
                            {q.quoteNumber}
                            <ArrowUpRight className="w-3 h-3 opacity-60" />
                          </Link>
                        </td>
                        <td className="py-3 px-4">
                          <Badge className={`${conf.color} border-0 capitalize text-xs font-semibold`}>
                            {conf.label}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {q.validUntil ? new Date(q.validUntil).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-foreground">
                          {q.currency || 'USD'} {Number(q.total).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Link href={`/dashboard/quotes/${q._id}`}>
                            <Button variant="ghost" size="sm" className="h-7 text-xs">
                              View
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Invoices Section */}
      {(docType === 'all' || docType === 'invoices') && (
        <div className="space-y-3">
          <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-600" />
            Invoices & Billing ({invoices.length})
          </h4>

          {invoices.length === 0 ? (
            <p className="text-xs text-muted-foreground italic bg-muted/20 p-4 rounded-xl border">
              No invoices generated yet for this account.
            </p>
          ) : (
            <div className="border rounded-xl overflow-hidden bg-card">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-muted/40 border-b font-bold text-foreground">
                    <th className="py-2.5 px-4">Invoice #</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Due Date</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Paid</th>
                    <th className="py-2.5 px-4 text-right">Balance</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {invoices.map((inv) => {
                    const conf = INVOICE_STATUS_CONFIG[inv.status] || INVOICE_STATUS_CONFIG.draft;
                    const bal = Math.max(0, (inv.total || 0) - (inv.amountPaid || 0));
                    return (
                      <tr key={inv._id} className="hover:bg-muted/20">
                        <td className="py-3 px-4 font-bold text-emerald-600">
                          <Link href={`/dashboard/invoices/${inv._id}`} className="hover:underline flex items-center gap-1">
                            {inv.invoiceNumber}
                            <ArrowUpRight className="w-3 h-3 opacity-60" />
                          </Link>
                        </td>
                        <td className="py-3 px-4">
                          <Badge className={`${conf.color} border-0 capitalize text-xs font-semibold`}>
                            {conf.label}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-foreground">
                          {inv.currency || 'USD'} {Number(inv.total).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-emerald-600">
                          {inv.currency || 'USD'} {Number(inv.amountPaid || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-foreground">
                          <span className={bal > 0 ? 'text-amber-600' : 'text-muted-foreground'}>
                            {inv.currency || 'USD'} {bal.toFixed(2)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canRecordPayment && bal > 0 && inv.status !== 'void' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSelectedInvoice(inv);
                                  setRecordPaymentOpen(true);
                                }}
                                className="h-7 px-2 text-xs text-emerald-600 border-emerald-300"
                              >
                                Pay
                              </Button>
                            )}
                            <Link href={`/dashboard/invoices/${inv._id}`}>
                              <Button variant="ghost" size="sm" className="h-7 text-xs">
                                View
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Reusable Create Quote Dialog */}
      <CreateQuoteDialog
        isOpen={createQuoteOpen}
        onClose={() => setCreateQuoteOpen(false)}
        initialContactId={contactId}
        initialCompanyId={companyId}
        onSuccess={() => {
          fetchDocuments();
        }}
      />

      {/* Reusable Record Payment Dialog */}
      {selectedInvoice && (
        <RecordPaymentDialog
          isOpen={recordPaymentOpen}
          onClose={() => {
            setRecordPaymentOpen(false);
            setSelectedInvoice(null);
          }}
          invoice={selectedInvoice}
          onSuccess={() => {
            fetchDocuments();
          }}
        />
      )}
    </div>
  );
}
