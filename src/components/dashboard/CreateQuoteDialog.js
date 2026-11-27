'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import FormField from '@/components/dashboard/FormField';
import { Plus, Trash2, FileText } from 'lucide-react';

export default function CreateQuoteDialog({
  isOpen,
  onClose,
  onSuccess,
  initialDealId = null,
  initialContactId = null,
  initialCompanyId = null,
  initialCurrency = 'USD',
}) {
  const router = useRouter();

  // Parties & Catalogs
  const [products, setProducts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [deals, setDeals] = useState([]);

  // Form state
  const [dealId, setDealId] = useState(initialDealId || '');
  const [contactId, setContactId] = useState(initialContactId || '');
  const [companyId, setCompanyId] = useState(initialCompanyId || '');
  const [currency, setCurrency] = useState(initialCurrency || 'USD');
  const [taxPercent, setTaxPercent] = useState(0);
  const [validUntil, setValidUntil] = useState('');
  const [notes, setNotes] = useState('');

  // Line items state
  const [lineItems, setLineItems] = useState([
    { productId: '', name: '', description: '', quantity: 1, unitPrice: 0, discountPercent: 0 },
  ]);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Reset/sync when dialog opens
  useEffect(() => {
    if (isOpen) {
      setDealId(initialDealId || '');
      setContactId(initialContactId || '');
      setCompanyId(initialCompanyId || '');
      setCurrency(initialCurrency || 'USD');
      setTaxPercent(0);
      setValidUntil('');
      setNotes('');
      setLineItems([
        { productId: '', name: '', description: '', quantity: 1, unitPrice: 0, discountPercent: 0 },
      ]);
      setFormError('');

      // Fetch dependencies
      fetch('/api/products?activeOnly=true&limit=100')
        .then((r) => r.json())
        .then((d) => d.success && setProducts(d.products || []))
        .catch(() => {});

      fetch('/api/contacts?limit=100')
        .then((r) => r.json())
        .then((d) => d.success && setContacts(d.contacts || []))
        .catch(() => {});

      fetch('/api/companies?limit=100')
        .then((r) => r.json())
        .then((d) => d.success && setCompanies(d.companies || []))
        .catch(() => {});

      fetch('/api/deals?limit=100')
        .then((r) => r.json())
        .then((d) => d.success && setDeals(d.deals || []))
        .catch(() => {});
    }
  }, [isOpen, initialDealId, initialContactId, initialCompanyId, initialCurrency]);

  // Line items manipulation
  function handleAddLine() {
    setLineItems([
      ...lineItems,
      { productId: '', name: '', description: '', quantity: 1, unitPrice: 0, discountPercent: 0 },
    ]);
  }

  function handleRemoveLine(index) {
    if (lineItems.length <= 1) return;
    setLineItems(lineItems.filter((_, i) => i !== index));
  }

  function handleLineChange(index, field, value) {
    const updated = [...lineItems];
    updated[index] = { ...updated[index], [field]: value };

    // Auto-fill from Product Catalog selection
    if (field === 'productId') {
      const prod = products.find((p) => p._id === value);
      if (prod) {
        updated[index].name = prod.name;
        updated[index].unitPrice = prod.price;
        updated[index].description = prod.description || '';
      }
    }

    setLineItems(updated);
  }

  // Client-side preview calculation
  let subtotal = 0;
  let discountTotal = 0;
  lineItems.forEach((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    const disc = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
    const raw = qty * price;
    const itemDisc = raw * (disc / 100);
    subtotal += raw - itemDisc;
    discountTotal += itemDisc;
  });
  subtotal = Math.round(subtotal * 100) / 100;
  discountTotal = Math.round(discountTotal * 100) / 100;
  const taxPct = Math.min(100, Math.max(0, Number(taxPercent) || 0));
  const taxAmount = Math.round(subtotal * (taxPct / 100) * 100) / 100;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;

  async function handleSubmit(e) {
    e.preventDefault();

    const validLines = lineItems.filter((i) => i.name && i.name.trim());
    if (validLines.length === 0) {
      setFormError('Please add at least one line item with a name');
      return;
    }

    setSaving(true);
    setFormError('');

    try {
      const payload = {
        dealId: dealId || null,
        contactId: contactId || null,
        companyId: companyId || null,
        currency,
        taxPercent: Number(taxPercent) || 0,
        validUntil: validUntil || null,
        notes: notes.trim(),
        lineItems: validLines.map((item) => ({
          productId: item.productId || null,
          name: item.name.trim(),
          description: item.description ? item.description.trim() : '',
          quantity: Number(item.quantity) || 1,
          unitPrice: Number(item.unitPrice) || 0,
          discountPercent: Number(item.discountPercent) || 0,
        })),
      };

      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || 'Failed to create quote');
        setSaving(false);
        return;
      }

      onClose();
      if (onSuccess) {
        onSuccess(data.quote);
      } else {
        router.push(`/dashboard/quotes/${data.quote._id}`);
      }
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <FileText className="w-5 h-5 text-blue-600" />
            Create Sales Quote
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6 py-2">
          {formError && (
            <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20">
              {formError}
            </div>
          )}

          {/* Association Pickers */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-muted/40 rounded-xl">
            <FormField label="Deal Association">
              <select
                value={dealId}
                onChange={(e) => setDealId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="">No Deal</option>
                {deals.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.title} ({d.currency} {d.value})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Contact">
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="">No Contact</option>
                {contacts.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} {c.companyId?.name ? `(${c.companyId.name})` : ''}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Company">
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="">No Company</option>
                {companies.map((comp) => (
                  <option key={comp._id} value={comp._id}>
                    {comp.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {/* Line Items Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-foreground">Line Items</h4>
              <Button type="button" variant="outline" size="sm" onClick={handleAddLine} className="h-8 gap-1 text-xs">
                <Plus className="w-3.5 h-3.5" />
                Add Item
              </Button>
            </div>

            <div className="space-y-3">
              {lineItems.map((item, idx) => (
                <div key={idx} className="p-3 border rounded-lg bg-card/50 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    {/* Catalog Picker */}
                    <div className="sm:col-span-4">
                      <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                        Catalog Product (Optional)
                      </label>
                      <select
                        value={item.productId}
                        onChange={(e) => handleLineChange(idx, 'productId', e.target.value)}
                        className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="">Custom Item / Service</option>
                        {products.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} — {p.currency} {p.price}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Item Name */}
                    <div className="sm:col-span-5">
                      <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                        Item Name <span className="text-red-500">*</span>
                      </label>
                      <Input
                        placeholder="e.g. Implementation Consulting"
                        value={item.name}
                        onChange={(e) => handleLineChange(idx, 'name', e.target.value)}
                        className="h-9 text-xs"
                        required
                      />
                    </div>

                    {/* Actions */}
                    <div className="sm:col-span-3 flex justify-end pt-5">
                      {lineItems.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveLine(idx)}
                          className="h-8 w-8 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          title="Remove Line Item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[11px] font-medium text-muted-foreground block mb-1">Quantity</label>
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => handleLineChange(idx, 'quantity', e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-medium text-muted-foreground block mb-1">Unit Price ({currency})</label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.unitPrice}
                        onChange={(e) => handleLineChange(idx, 'unitPrice', e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-medium text-muted-foreground block mb-1">Discount %</label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        value={item.discountPercent}
                        onChange={(e) => handleLineChange(idx, 'discountPercent', e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-medium text-muted-foreground block mb-1">Line Total</label>
                      <div className="h-8 px-3 rounded-md bg-muted/60 flex items-center font-bold text-xs text-foreground">
                        {currency}{' '}
                        {(
                          (Math.max(1, Number(item.quantity) || 1) * Math.max(0, Number(item.unitPrice) || 0)) *
                          (1 - Math.min(100, Math.max(0, Number(item.discountPercent) || 0)) / 100)
                        ).toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <Input
                      placeholder="Optional line item details or description"
                      value={item.description}
                      onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                      className="h-8 text-xs text-muted-foreground"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Pricing Summary & Additional Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Valid Until">
                  <Input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="h-9 text-xs"
                  />
                </FormField>

                <FormField label="Tax Rate (%)">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={taxPercent}
                    onChange={(e) => setTaxPercent(e.target.value)}
                    className="h-9 text-xs"
                  />
                </FormField>
              </div>

              <FormField label="Notes / Payment Terms">
                <textarea
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  rows={3}
                  placeholder="Terms, validity conditions, delivery estimates..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </FormField>
            </div>

            {/* Financial Summary Card */}
            <div className="bg-muted/40 rounded-xl p-4 space-y-2.5 text-xs">
              <h5 className="font-bold text-foreground text-sm mb-2">Quote Summary</h5>
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal:</span>
                <span className="font-semibold text-foreground">
                  {currency} {subtotal.toFixed(2)}
                </span>
              </div>
              {discountTotal > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Total Discount:</span>
                  <span className="font-semibold">
                    -{currency} {discountTotal.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-muted-foreground">
                <span>Tax ({taxPct}%):</span>
                <span className="font-semibold text-foreground">
                  {currency} {taxAmount.toFixed(2)}
                </span>
              </div>
              <div className="border-t pt-2 flex justify-between text-base font-extrabold text-foreground">
                <span>Total Quote Value:</span>
                <span className="text-blue-600">
                  {currency} {total.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating Quote...' : 'Create Quote'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
