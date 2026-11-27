'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import RecordPaymentDialog from '@/components/dashboard/RecordPaymentDialog';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';
import {
  Printer,
  ArrowLeft,
  DollarSign,
  Send,
  Ban,
  Building2,
  Mail,
  Phone,
  CheckCircle2,
  Receipt,
  Calendar,
  CreditCard,
  Info,
} from 'lucide-react';

const STATUS_CONFIG = {
  draft: { label: 'Draft', color: 'bg-muted text-muted-foreground' },
  sent: { label: 'Sent', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-400' },
  partially_paid: { label: 'Partially Paid', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400' },
  paid: { label: 'Paid', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400' },
  overdue: { label: 'Overdue', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-400' },
  void: { label: 'Void', color: 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-400 line-through' },
};

export default function InvoiceDetailPage() {
  const params = useParams();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('invoices.edit');
  const canRecordPayment = hasPermission('payments.record');

  const [invoice, setInvoice] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusFeedback, setStatusFeedback] = useState(null);

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  async function fetchInvoice() {
    setLoading(true);
    try {
      const res = await fetch(`/api/invoices/${params.id}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setInvoice(data.invoice);
        setPayments(data.payments || []);
      } else {
        setErrorMessage(data.message || 'Invoice not found');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch invoice');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (params.id) {
      fetchInvoice();
    }
  }, [params.id]);

  async function handleStatusChange(newStatus) {
    if (!canEdit) return;
    setActionLoading(true);
    setStatusFeedback(null);
    try {
      const res = await fetch(`/api/invoices/${params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setInvoice(data.invoice);
        if (data.emailMessage) {
          setStatusFeedback({
            sent: data.emailSent,
            message: data.emailMessage,
          });
        }
      }
    } catch (err) {
      console.error('Failed to update invoice status:', err);
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="p-8 max-w-4xl mx-auto flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <p className="text-destructive font-semibold">{errorMessage || 'Invoice not found'}</p>
        <Link href="/dashboard/invoices">
          <Button variant="outline">Back to Invoices</Button>
        </Link>
      </div>
    );
  }

  const statusBadge = STATUS_CONFIG[invoice.status] || STATUS_CONFIG.draft;
  const balance = Math.max(0, (invoice.total || 0) - (invoice.amountPaid || 0));

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      {/* Top Action Bar (Hidden on Print) */}
      <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border p-4 rounded-xl shadow-xs">
        <Link href="/dashboard/invoices">
          <Button variant="ghost" size="sm" className="gap-2 text-xs">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Invoices
          </Button>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Quick Actions */}
          {canEdit && invoice.status !== 'void' && invoice.status !== 'paid' && (
            <div className="flex items-center gap-1.5 border-r pr-2 mr-1">
              {invoice.status === 'draft' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleStatusChange('sent')}
                  disabled={actionLoading}
                  className="h-8 gap-1.5 text-xs text-blue-600 border-blue-200 hover:bg-blue-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Mark Sent
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleStatusChange('void')}
                disabled={actionLoading}
                className="h-8 gap-1.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
              >
                <Ban className="w-3.5 h-3.5" />
                Void
              </Button>
            </div>
          )}

          {/* Record Payment Button */}
          {canRecordPayment && balance > 0 && invoice.status !== 'void' && (
            <Button
              size="sm"
              onClick={() => setPaymentModalOpen(true)}
              className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs"
            >
              <DollarSign className="w-3.5 h-3.5" />
              Record Payment
            </Button>
          )}

          {/* Browser Print Button */}
          <Button
            size="sm"
            variant="default"
            onClick={() => window.print()}
            className="h-8 gap-1.5 text-xs bg-foreground text-background hover:bg-foreground/90 font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Email Delivery Feedback Banner */}
      {statusFeedback && (
        <div
          className={`flex items-start gap-3 p-4 rounded-xl border text-sm print:hidden transition-all ${
            statusFeedback.sent
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
          }`}
        >
          {statusFeedback.sent ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="flex-1">
            <p className="font-medium">{statusFeedback.sent ? 'Email Dispatched' : 'Email Notification Notice'}</p>
            <p className="text-xs opacity-90 mt-0.5">{statusFeedback.message}</p>
          </div>
          <button
            onClick={() => setStatusFeedback(null)}
            className="text-xs font-semibold opacity-60 hover:opacity-100 p-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Printable Invoice Container */}
      <div className="bg-card print:bg-white text-card-foreground print:text-black border print:border-none rounded-2xl print:rounded-none p-6 sm:p-10 shadow-sm print:shadow-none space-y-8 print:space-y-6">
        {/* Document Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b pb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-emerald-600"></span>
              <span className="font-extrabold text-xl tracking-tight text-foreground uppercase">CRM Enterprise</span>
            </div>
            <p className="text-xs text-muted-foreground">Commercial Invoicing & Billing</p>
          </div>

          <div className="text-left sm:text-right space-y-1">
            <div className="inline-flex items-center gap-2 mb-1">
              <span className="text-2xl font-black text-foreground tracking-tight">{invoice.invoiceNumber}</span>
              <Badge className={`${statusBadge.color} border-0 text-xs font-bold uppercase tracking-wider`}>
                {statusBadge.label}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Issued: <span className="text-foreground font-medium">{new Date(invoice.issuedDate || invoice.createdAt).toLocaleDateString()}</span>
            </p>
            {invoice.dueDate && (
              <p className="text-xs text-muted-foreground">
                Due Date: <span className="text-foreground font-medium">{new Date(invoice.dueDate).toLocaleDateString()}</span>
              </p>
            )}
            {invoice.quoteId && (
              <p className="text-xs text-muted-foreground">
                Quote Ref: <span className="text-foreground font-mono font-medium">{invoice.quoteId.quoteNumber}</span>
              </p>
            )}
          </div>
        </div>

        {/* Parties & Association Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-4 bg-muted/30 print:bg-gray-50 rounded-xl">
          {/* Bill To */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
              Billed To
            </span>
            <div className="space-y-1">
              <div className="font-bold text-foreground text-sm">
                {invoice.contactId?.name || invoice.companyId?.name || 'Customer Account'}
              </div>
              {invoice.contactId?.title && (
                <div className="text-xs text-muted-foreground">{invoice.contactId.title}</div>
              )}
              {invoice.companyId && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  {invoice.companyId.name}
                </div>
              )}
              {invoice.contactId?.email && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  {invoice.contactId.email}
                </div>
              )}
              {invoice.contactId?.phone && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  {invoice.contactId.phone}
                </div>
              )}
            </div>
          </div>

          {/* Deal & Prepared By */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
              Billing Account Information
            </span>
            <div className="space-y-1 text-xs text-muted-foreground">
              {invoice.dealId && (
                <div>Deal: <span className="font-semibold text-foreground">{invoice.dealId.title}</span></div>
              )}
              {invoice.ownerId && (
                <div>Account Executive: <span className="font-semibold text-foreground">{invoice.ownerId.name}</span></div>
              )}
              <div>Payment Terms: <span className="font-semibold text-foreground">Net 30 Days</span></div>
            </div>
          </div>
        </div>

        {/* Snapshotted Line Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 font-bold text-foreground">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Item Description</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3 text-right">Unit Price</th>
                <th className="py-2.5 px-3 text-right">Disc %</th>
                <th className="py-2.5 px-3 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(invoice.lineItems || []).map((item, idx) => (
                <tr key={idx} className="hover:bg-muted/20">
                  <td className="py-3 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-foreground text-xs">{item.name}</div>
                    {item.description && (
                      <div className="text-[11px] text-muted-foreground mt-0.5">{item.description}</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-medium">{item.quantity}</td>
                  <td className="py-3 px-3 text-right">
                    {invoice.currency} {Number(item.unitPrice).toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-right text-muted-foreground">
                    {item.discountPercent > 0 ? `${item.discountPercent}%` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-foreground">
                    {invoice.currency} {Number(item.lineTotal).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Financial Summary & Balance Due */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-t pt-6">
          <div className="max-w-xs space-y-2">
            {invoice.notes && (
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Notes
                </span>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {invoice.notes}
                </p>
              </div>
            )}
          </div>

          <div className="w-full sm:w-64 space-y-2 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal:</span>
              <span className="font-semibold text-foreground">
                {invoice.currency} {Number(invoice.subtotal).toFixed(2)}
              </span>
            </div>
            {invoice.discountTotal > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                <span>Total Discount:</span>
                <span>-{invoice.currency} {Number(invoice.discountTotal).toFixed(2)}</span>
              </div>
            )}
            {invoice.taxPercent > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Tax ({invoice.taxPercent}%):</span>
                <span className="font-semibold text-foreground">
                  {invoice.currency} {Number(invoice.taxAmount).toFixed(2)}
                </span>
              </div>
            )}
            <div className="border-t border-border pt-2 flex justify-between text-sm font-bold text-foreground">
              <span>Invoice Total:</span>
              <span>
                {invoice.currency} {Number(invoice.total).toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
              <span>Total Paid:</span>
              <span>
                {invoice.currency} {Number(invoice.amountPaid || 0).toFixed(2)}
              </span>
            </div>
            <div className="border-t border-border pt-2 flex justify-between text-sm font-black text-foreground">
              <span>Balance Due:</span>
              <span className={balance > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                {invoice.currency} {balance.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {/* Payment History Section */}
        <div className="pt-6 border-t space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              Recorded Payments ({payments.length})
            </h4>
            {canRecordPayment && balance > 0 && invoice.status !== 'void' && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPaymentModalOpen(true)}
                className="print:hidden h-7 text-xs text-emerald-600 border-emerald-300 gap-1"
              >
                <DollarSign className="w-3 h-3" />
                Add Payment
              </Button>
            )}
          </div>

          {payments.length === 0 ? (
            <p className="text-xs text-muted-foreground italic bg-muted/20 p-3 rounded-lg">
              No payments recorded yet for this invoice.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/30 font-semibold text-muted-foreground">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Method</th>
                    <th className="py-2 px-3">Reference</th>
                    <th className="py-2 px-3">Recorded By</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {payments.map((p) => (
                    <tr key={p._id} className="hover:bg-muted/10">
                      <td className="py-2.5 px-3 font-medium text-foreground">
                        {new Date(p.paidAt).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 px-3 capitalize">
                        {p.method.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground font-mono">
                        {p.reference || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground">
                        {p.recordedBy?.name || 'System User'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                        {invoice.currency} {Number(p.amount).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Print Document Footer */}
        <div className="pt-6 border-t text-center text-[10px] text-muted-foreground">
          <p>Thank you for your business. Remit payment to bank details provided on contract.</p>
          <p className="mt-0.5">Invoice #{invoice.invoiceNumber} • Generated on {new Date().toLocaleDateString()}</p>
        </div>
      </div>

      {/* Invoice Attachments (Hidden when printing invoice) */}
      <div className="print:hidden">
        <AttachmentsPanel
          relatedToType="invoice"
          relatedToId={invoice._id}
          canEdit={canEdit}
          title="Invoice Attachments"
          description="Purchase orders, remittance slips, proof of payment, and tax exemption documents."
        />
      </div>

      {/* Record Payment Dialog */}
      <RecordPaymentDialog
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        onSuccess={() => {
          fetchInvoice();
        }}
        invoice={invoice}
      />
    </div>
  );
}
