'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import AttachmentsPanel from '@/components/dashboard/AttachmentsPanel';
import {
  Printer,
  ArrowLeft,
  CheckCircle2,
  Send,
  XCircle,
  FileCheck,
  Building2,
  Mail,
  Phone,
  Calendar,
  Layers,
  Info,
} from 'lucide-react';

const STATUS_CONFIG = {
  draft: { label: 'Draft', color: 'bg-muted text-muted-foreground' },
  sent: { label: 'Sent', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-400' },
  accepted: { label: 'Accepted', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-400' },
  rejected: { label: 'Rejected', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-400' },
  expired: { label: 'Expired', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400' },
};

export default function QuoteDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('quotes.edit');
  const canCreateInvoice = hasPermission('invoices.create');

  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusFeedback, setStatusFeedback] = useState(null);

  async function fetchQuote() {
    setLoading(true);
    try {
      const res = await fetch(`/api/quotes/${params.id}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setQuote(data.quote);
      } else {
        setErrorMessage(data.message || 'Quote not found');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch quote');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (params.id) {
      fetchQuote();
    }
  }, [params.id]);

  async function handleStatusChange(newStatus) {
    if (!canEdit) return;
    setActionLoading(true);
    setStatusFeedback(null);
    try {
      const res = await fetch(`/api/quotes/${params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setQuote(data.quote);
        if (data.emailMessage) {
          setStatusFeedback({
            sent: data.emailSent,
            message: data.emailMessage,
          });
        }
      }
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleConvertToInvoice() {
    if (!canCreateInvoice) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/quotes/${params.id}/convert-to-invoice`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        router.push(`/dashboard/invoices/${data.invoice._id}`);
      } else {
        alert(data.message || 'Conversion to invoice failed');
      }
    } catch (err) {
      alert(err.message || 'Failed to convert to invoice');
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="p-8 max-w-4xl mx-auto flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!quote) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <p className="text-destructive font-semibold">{errorMessage || 'Quote not found'}</p>
        <Link href="/dashboard/quotes">
          <Button variant="outline">Back to Quotes</Button>
        </Link>
      </div>
    );
  }

  const statusBadge = STATUS_CONFIG[quote.status] || STATUS_CONFIG.draft;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      {/* Top Action Bar (Hidden on Print) */}
      <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border p-4 rounded-xl shadow-xs">
        <Link href="/dashboard/quotes">
          <Button variant="ghost" size="sm" className="gap-2 text-xs">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Quotes
          </Button>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Transitions */}
          {canEdit && (
            <div className="flex items-center gap-1.5 border-r pr-2 mr-1">
              {quote.status === 'draft' && (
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
              {quote.status !== 'accepted' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleStatusChange('accepted')}
                  disabled={actionLoading}
                  className="h-8 gap-1.5 text-xs text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Accept Quote
                </Button>
              )}
              {quote.status !== 'rejected' && quote.status !== 'accepted' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleStatusChange('rejected')}
                  disabled={actionLoading}
                  className="h-8 gap-1.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject
                </Button>
              )}
            </div>
          )}

          {/* Convert to Invoice (Allowed once Accepted) */}
          {quote.status === 'accepted' && !quote.invoiceId && canCreateInvoice && (
            <Button
              size="sm"
              onClick={handleConvertToInvoice}
              disabled={actionLoading}
              className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              <FileCheck className="w-3.5 h-3.5" />
              Convert to Invoice
            </Button>
          )}

          {quote.invoiceId && (
            <Link href={`/dashboard/invoices/${quote.invoiceId._id || quote.invoiceId}`}>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs text-emerald-600 border-emerald-300">
                <FileCheck className="w-3.5 h-3.5" />
                View Converted Invoice
              </Button>
            </Link>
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

      {/* Printable Quote Document Container */}
      <div className="bg-card print:bg-white text-card-foreground print:text-black border print:border-none rounded-2xl print:rounded-none p-6 sm:p-10 shadow-sm print:shadow-none space-y-8 print:space-y-6">
        {/* Document Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b pb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-blue-600"></span>
              <span className="font-extrabold text-xl tracking-tight text-foreground uppercase">CRM Enterprise</span>
            </div>
            <p className="text-xs text-muted-foreground">Commercial Sales & Solutions</p>
          </div>

          <div className="text-left sm:text-right space-y-1">
            <div className="inline-flex items-center gap-2 mb-1">
              <span className="text-2xl font-black text-foreground tracking-tight">{quote.quoteNumber}</span>
              <Badge className={`${statusBadge.color} border-0 text-xs font-bold uppercase tracking-wider`}>
                {statusBadge.label}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Date: <span className="text-foreground font-medium">{new Date(quote.createdAt).toLocaleDateString()}</span>
            </p>
            {quote.validUntil && (
              <p className="text-xs text-muted-foreground">
                Valid Until: <span className="text-foreground font-medium">{new Date(quote.validUntil).toLocaleDateString()}</span>
              </p>
            )}
          </div>
        </div>

        {/* Parties & Association Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-4 bg-muted/30 print:bg-gray-50 rounded-xl">
          {/* Bill To */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
              Quotation For
            </span>
            <div className="space-y-1">
              <div className="font-bold text-foreground text-sm">
                {quote.contactId?.name || quote.companyId?.name || 'Customer Account'}
              </div>
              {quote.contactId?.title && (
                <div className="text-xs text-muted-foreground">{quote.contactId.title}</div>
              )}
              {quote.companyId && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  {quote.companyId.name}
                </div>
              )}
              {quote.contactId?.email && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  {quote.contactId.email}
                </div>
              )}
              {quote.contactId?.phone && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  {quote.contactId.phone}
                </div>
              )}
            </div>
          </div>

          {/* Deal & Prepared By */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
              Opportunity / Deal Details
            </span>
            <div className="space-y-1 text-xs text-muted-foreground">
              {quote.dealId ? (
                <>
                  <div>Deal Reference: <span className="font-semibold text-foreground">{quote.dealId.title}</span></div>
                  <div>Estimated Value: <span className="font-semibold text-foreground">{quote.currency} {quote.dealId.value}</span></div>
                </>
              ) : (
                <div className="italic">Direct Account Quotation</div>
              )}
              {quote.ownerId && (
                <div className="pt-2">Prepared By: <span className="font-semibold text-foreground">{quote.ownerId.name}</span></div>
              )}
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 font-bold text-foreground">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Item & Description</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3 text-right">Unit Price</th>
                <th className="py-2.5 px-3 text-right">Disc %</th>
                <th className="py-2.5 px-3 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(quote.lineItems || []).map((item, idx) => (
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
                    {quote.currency} {Number(item.unitPrice).toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-right text-muted-foreground">
                    {item.discountPercent > 0 ? `${item.discountPercent}%` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-foreground">
                    {quote.currency} {Number(item.lineTotal).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Monetary Totals Breakdown */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-t pt-6">
          <div className="max-w-xs space-y-2">
            {quote.notes && (
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Notes & Terms
                </span>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {quote.notes}
                </p>
              </div>
            )}
          </div>

          <div className="w-full sm:w-64 space-y-2 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal:</span>
              <span className="font-semibold text-foreground">
                {quote.currency} {Number(quote.subtotal).toFixed(2)}
              </span>
            </div>
            {quote.discountTotal > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                <span>Discount:</span>
                <span>-{quote.currency} {Number(quote.discountTotal).toFixed(2)}</span>
              </div>
            )}
            {quote.taxPercent > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Tax ({quote.taxPercent}%):</span>
                <span className="font-semibold text-foreground">
                  {quote.currency} {Number(quote.taxAmount).toFixed(2)}
                </span>
              </div>
            )}
            <div className="border-t border-border pt-2.5 flex justify-between text-sm font-extrabold text-foreground">
              <span>Total:</span>
              <span className="text-blue-600 dark:text-blue-400">
                {quote.currency} {Number(quote.total).toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {/* Print Document Footer */}
        <div className="pt-6 border-t text-center text-[10px] text-muted-foreground">
          <p>Thank you for considering our proposal. Please contact our sales representative with any questions.</p>
          <p className="mt-0.5">Quote #{quote.quoteNumber} • Generated on {new Date().toLocaleDateString()}</p>
        </div>
      </div>

      {/* Quote Attachments (Hidden when printing formal proposal) */}
      <div className="print:hidden">
        <AttachmentsPanel
          relatedToType="quote"
          relatedToId={quote._id}
          canEdit={canEdit}
          title="Quote Attachments"
          description="Technical specs, supplier estimates, statement of work, and signed proposals."
        />
      </div>
    </div>
  );
}
