'use client';

import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import FormField from '@/components/dashboard/FormField';
import { DollarSign } from 'lucide-react';

export default function RecordPaymentDialog({
  isOpen,
  onClose,
  onSuccess,
  invoice,
}) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [paidAt, setPaidAt] = useState(new Date().toISOString().split('T')[0]);
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const remainingBalance = invoice
    ? Math.max(0, Math.round(((invoice.total || 0) - (invoice.amountPaid || 0)) * 100) / 100)
    : 0;

  useEffect(() => {
    if (isOpen && invoice) {
      setAmount(remainingBalance > 0 ? String(remainingBalance) : '');
      setMethod('bank_transfer');
      setPaidAt(new Date().toISOString().split('T')[0]);
      setReference('');
      setFormError('');
    }
  }, [isOpen, invoice]);

  async function handleSubmit(e) {
    e.preventDefault();
    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setFormError('Please enter a valid payment amount greater than zero');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const res = await fetch(`/api/invoices/${invoice._id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: numAmount,
          method,
          paidAt: paidAt || new Date(),
          reference: reference.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to record payment');
        setSaving(false);
        return;
      }

      onClose();
      if (onSuccess) {
        onSuccess(data.invoice, data.payment);
      }
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            Record Payment — {invoice?.invoiceNumber}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {formError && (
            <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
              {formError}
            </div>
          )}

          <div className="p-3 bg-muted/40 rounded-xl flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Remaining Balance:</span>
            <span className="font-bold text-sm text-foreground">
              {invoice?.currency || 'USD'} {remainingBalance.toFixed(2)}
            </span>
          </div>

          <FormField label="Payment Amount" required>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </FormField>

          <FormField label="Payment Method" required>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="other">Other</option>
            </select>
          </FormField>

          <FormField label="Payment Date" required>
            <Input
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              required
            />
          </FormField>

          <FormField label="Payment Reference / Note">
            <Input
              placeholder="Check #, wire reference, transaction ID..."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </FormField>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {saving ? 'Recording...' : 'Record Payment'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
