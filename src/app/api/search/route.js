export const dynamic = 'force-dynamic';

import { authorize } from '@/lib/auth/rbac';
import { connectDB } from '@/app/lib/config';
import Contact from '@/models/Contact';
import Company from '@/models/Company';
import Lead from '@/models/Lead';
import Deal from '@/models/Deal';
import Ticket from '@/models/Ticket';
import Quote from '@/models/Quote';
import Invoice from '@/models/Invoice';

function escapeRegex(text) {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

/**
 * GET /api/search?q=<query>&limit=<number>
 * 
 * Global search across Contacts, Companies, Leads, Deals, Tickets, Quotes, and Invoices.
 * Respects existing permissions server-side: excludes result types
 * if the user lacks the respective *.view permission.
 */
export async function GET(request) {
  const { user, permissions, error } = await authorize(request, null);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q')?.trim() || '';
    const limit = Math.max(1, Math.min(50, parseInt(searchParams.get('limit') || '5', 10)));

    if (!query) {
      return Response.json({
        success: true,
        query: '',
        results: { contacts: [], companies: [], leads: [], deals: [], tickets: [], quotes: [], invoices: [] },
        totalCount: 0,
      });
    }

    await connectDB();

    const isWildcard = permissions.includes('*');
    const canViewContacts = isWildcard || permissions.includes('contacts.view');
    const canViewCompanies = isWildcard || permissions.includes('companies.view');
    const canViewLeads = isWildcard || permissions.includes('leads.view');
    const canViewDeals = isWildcard || permissions.includes('deals.view');
    const canViewTickets = isWildcard || permissions.includes('tickets.view');
    const canViewQuotes = isWildcard || permissions.includes('quotes.view');
    const canViewInvoices = isWildcard || permissions.includes('invoices.view');

    const regex = new RegExp(escapeRegex(query), 'i');

    const [contacts, companies, leads, deals, tickets, quotes, invoices] = await Promise.all([
      canViewContacts
        ? Contact.find({
            $or: [{ name: regex }, { email: regex }, { phone: regex }],
          })
            .limit(limit)
            .select('name email phone title')
            .lean()
            .then((items) =>
              items.map((c) => ({
                id: c._id.toString(),
                title: c.name,
                subtitle: c.email || c.phone || 'Contact',
                type: 'contact',
                href: `/dashboard/contacts/${c._id}`,
              }))
            )
        : Promise.resolve([]),

      canViewCompanies
        ? Company.find({ name: regex })
            .limit(limit)
            .select('name industry website phone')
            .lean()
            .then((items) =>
              items.map((c) => ({
                id: c._id.toString(),
                title: c.name,
                subtitle: c.industry || 'Company',
                type: 'company',
                href: `/dashboard/companies/${c._id}`,
              }))
            )
        : Promise.resolve([]),

      canViewLeads
        ? Lead.find({
            $or: [{ name: regex }, { email: regex }, { companyName: regex }],
          })
            .limit(limit)
            .select('name email companyName status')
            .lean()
            .then((items) =>
              items.map((l) => ({
                id: l._id.toString(),
                title: l.name,
                subtitle: (l.companyName ? `${l.companyName} • ` : '') + (l.status || 'lead'),
                type: 'lead',
                href: `/dashboard/leads`,
              }))
            )
        : Promise.resolve([]),

      canViewDeals
        ? Deal.find({ title: regex })
            .limit(limit)
            .select('title value currency')
            .lean()
            .then((items) =>
              items.map((d) => ({
                id: d._id.toString(),
                title: d.title,
                subtitle: `$${(d.value || 0).toLocaleString()} ${d.currency || 'USD'}`,
                type: 'deal',
                href: `/dashboard/deals`,
              }))
            )
        : Promise.resolve([]),

      canViewTickets
        ? Ticket.find({
            $or: [{ ticketNumber: regex }, { subject: regex }],
          })
            .limit(limit)
            .select('ticketNumber subject priority status')
            .lean()
            .then((items) =>
              items.map((t) => ({
                id: t._id.toString(),
                title: `${t.ticketNumber} • ${t.subject}`,
                subtitle: `Priority: ${(t.priority || 'medium').toUpperCase()} • Status: ${(t.status || 'open').replace(/_/g, ' ')}`,
                type: 'ticket',
                href: `/dashboard/tickets/${t._id}`,
              }))
            )
        : Promise.resolve([]),

      canViewQuotes
        ? Quote.find({ quoteNumber: regex })
            .limit(limit)
            .select('quoteNumber status total currency')
            .lean()
            .then((items) =>
              items.map((q) => ({
                id: q._id.toString(),
                title: q.quoteNumber,
                subtitle: `Quote • ${(q.status || 'draft').toUpperCase()} • $${(q.total || 0).toLocaleString()} ${q.currency || 'USD'}`,
                type: 'quote',
                href: `/dashboard/quotes/${q._id}`,
              }))
            )
        : Promise.resolve([]),

      canViewInvoices
        ? Invoice.find({ invoiceNumber: regex })
            .limit(limit)
            .select('invoiceNumber status total amountPaid currency')
            .lean()
            .then((items) =>
              items.map((inv) => ({
                id: inv._id.toString(),
                title: inv.invoiceNumber,
                subtitle: `Invoice • ${(inv.status || 'draft').replace(/_/g, ' ').toUpperCase()} • $${(inv.total || 0).toLocaleString()} ${inv.currency || 'USD'}`,
                type: 'invoice',
                href: `/dashboard/invoices/${inv._id}`,
              }))
            )
        : Promise.resolve([]),
    ]);

    const totalCount =
      contacts.length +
      companies.length +
      leads.length +
      deals.length +
      tickets.length +
      quotes.length +
      invoices.length;

    return Response.json({
      success: true,
      query,
      results: {
        contacts,
        companies,
        leads,
        deals,
        tickets,
        quotes,
        invoices,
      },
      totalCount,
    });
  } catch (err) {
    console.error('[GET /api/search error]:', err);
    return Response.json({ success: false, message: err.message }, { status: 500 });
  }
}
