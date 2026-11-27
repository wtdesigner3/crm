'use client';

import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import FormField from '@/components/dashboard/FormField';
import TagPicker from '@/components/dashboard/TagPicker';
import { LifeBuoy, AlertCircle, Clock } from 'lucide-react';
import { SLA_HOURS_BY_PRIORITY } from '@/lib/sla';

export default function CreateTicketDialog({
  isOpen,
  onClose,
  onSuccess,
  initialContactId = '',
  initialCompanyId = '',
}) {
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('General');
  const [contactId, setContactId] = useState(initialContactId || '');
  const [companyId, setCompanyId] = useState(initialCompanyId || '');
  const [assignedTo, setAssignedTo] = useState('');
  const [source, setSource] = useState('manual');
  const [tags, setTags] = useState([]);

  // Data lists
  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSubject('');
      setDescription('');
      setPriority('medium');
      setCategory('General');
      setContactId(initialContactId || '');
      setCompanyId(initialCompanyId || '');
      setAssignedTo('');
      setSource('manual');
      setTags([]);
      setFormError('');

      async function fetchOptions() {
        try {
          const [resContacts, resCompanies, resUsers] = await Promise.all([
            fetch('/api/contacts?limit=100'),
            fetch('/api/companies?limit=100'),
            fetch('/api/users?status=active'),
          ]);

          if (resContacts.ok) {
            const data = await resContacts.json();
            setContacts(data.contacts || []);
          }
          if (resCompanies.ok) {
            const data = await resCompanies.json();
            setCompanies(data.companies || []);
          }
          if (resUsers.ok) {
            const data = await resUsers.json();
            setUsers(data.users || []);
          }
        } catch (err) {
          console.error('Failed to load ticket relation options:', err);
        }
      }

      fetchOptions();
    }
  }, [isOpen, initialContactId, initialCompanyId]);

  // When a contact is chosen, auto-fill company if linked
  function handleContactChange(cId) {
    setContactId(cId);
    if (cId) {
      const selectedContact = contacts.find((c) => c._id === cId);
      if (selectedContact?.companyId?._id) {
        setCompanyId(selectedContact.companyId._id);
      } else if (typeof selectedContact?.companyId === 'string') {
        setCompanyId(selectedContact.companyId);
      }
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');

    if (!subject.trim()) {
      setFormError('Ticket subject is required');
      return;
    }

    if (!contactId && !companyId) {
      setFormError('Please select at least one Contact or Company for this ticket');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        subject: subject.trim(),
        description: description.trim(),
        priority,
        category: category.trim() || 'General',
        contactId: contactId || null,
        companyId: companyId || null,
        assignedTo: assignedTo || null,
        source,
        tags: tags.map((t) => (typeof t === 'object' ? t._id : t)),
      };

      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        if (onSuccess) onSuccess(data.ticket);
        onClose();
      } else {
        setFormError(data.message || 'Failed to create ticket');
      }
    } catch (err) {
      setFormError(err.message || 'An unexpected error occurred');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <LifeBuoy className="w-5 h-5 text-primary" />
            Create Support Ticket
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {formError && (
            <div className="flex items-center gap-2 p-3 text-xs font-medium text-destructive bg-destructive/10 border border-destructive/20 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          {/* Subject */}
          <FormField label="Subject" required hint="Brief summary of the inquiry or issue">
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Cannot access invoice download portal"
              required
            />
          </FormField>

          {/* Description */}
          <FormField label="Description" hint="Detailed context, error messages, or steps to reproduce">
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue reported by the customer..."
              className="w-full px-3 py-2 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </FormField>

          {/* Priority & SLA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Priority" required>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="urgent">Urgent ({SLA_HOURS_BY_PRIORITY.urgent}h SLA)</option>
                <option value="high">High ({SLA_HOURS_BY_PRIORITY.high}h SLA)</option>
                <option value="medium">Medium ({SLA_HOURS_BY_PRIORITY.medium}h SLA)</option>
                <option value="low">Low ({SLA_HOURS_BY_PRIORITY.low}h SLA)</option>
              </select>
            </FormField>

            <FormField label="Category">
              <Input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Billing, Technical, General"
              />
            </FormField>
          </div>

          {/* Contact & Company Association */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Associated Contact" hint="At least Contact or Company required">
              <select
                value={contactId}
                onChange={(e) => handleContactChange(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">-- Select Contact --</option>
                {contacts.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} {c.email ? `(${c.email})` : ''}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Associated Company" hint="At least Contact or Company required">
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">-- Select Company --</option>
                {companies.map((co) => (
                  <option key={co._id} value={co._id}>
                    {co.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {/* Assignee & Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Assign To">
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">-- Unassigned --</option>
                {users.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Intake Source">
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="manual">Manual Entry</option>
                <option value="email">Email</option>
                <option value="phone">Phone</option>
                <option value="web">Web Portal / Chat</option>
              </select>
            </FormField>
          </div>

          {/* Managed Tags */}
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground/80">Tags</label>
            <TagPicker value={tags} onChange={setTags} placeholder="Assign tags..." />
          </div>

          <DialogFooter className="pt-4 border-t border-border/40">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="flex items-center gap-2">
              {saving ? 'Creating...' : 'Create Ticket'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
