'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Search,
  Contact,
  Building2,
  UserCheck,
  CircleDollarSign,
  Ticket,
  FileText,
  Receipt,
  ArrowUpRight,
  Loader2,
  Inbox,
} from 'lucide-react';
import Breadcrumb from '@/components/dashboard/Breadcrumb';

function SearchPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQuery = searchParams.get('q') || '';

  const [inputVal, setInputVal] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'contacts', 'companies', 'leads', 'deals', 'tickets', 'quotes', 'invoices'
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q') || '';
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInputVal(q);
    setActiveQuery(q);
  }, [searchParams]);

  useEffect(() => {
    let isMounted = true;

    if (!activeQuery.trim()) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);

    fetch(`/api/search?q=${encodeURIComponent(activeQuery.trim())}&limit=50`)
      .then((res) => res.json())
      .then((data) => {
        if (isMounted) {
          if (data.success) {
            setResults(data.results);
          } else {
            setResults({ contacts: [], companies: [], leads: [], deals: [], tickets: [], quotes: [], invoices: [] });
          }
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('Search error:', err);
        if (isMounted) {
          setResults({ contacts: [], companies: [], leads: [], deals: [], tickets: [], quotes: [], invoices: [] });
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [activeQuery]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = inputVal.trim();
    if (trimmed !== activeQuery) {
      setActiveQuery(trimmed);
      router.push(`/dashboard/search?q=${encodeURIComponent(trimmed)}`);
    }
  };

  const contactsCount = results?.contacts?.length || 0;
  const companiesCount = results?.companies?.length || 0;
  const leadsCount = results?.leads?.length || 0;
  const dealsCount = results?.deals?.length || 0;
  const ticketsCount = results?.tickets?.length || 0;
  const quotesCount = results?.quotes?.length || 0;
  const invoicesCount = results?.invoices?.length || 0;
  const totalCount =
    contactsCount +
    companiesCount +
    leadsCount +
    dealsCount +
    ticketsCount +
    quotesCount +
    invoicesCount;

  return (
    <div className="space-y-6 max-w-6xl mx-auto p-4 md:p-8">
      {/* Breadcrumbs */}
      <Breadcrumb items={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Search' }]} />

      {/* Header & Search Bar */}
      <div className="bg-card border border-border rounded-xl p-6 shadow-xs">
        <h1 className="text-2xl font-bold text-foreground tracking-tight">Global Search</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Search across customer contacts, accounts, sales leads, pipeline deals, support tickets, quotes, and invoices.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex gap-2 max-w-2xl">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Search by name, email, phone, company, deal, ticket, or invoice..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent text-foreground placeholder:text-muted-foreground shadow-xs"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs shrink-0 flex items-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Search</span>
          </button>
        </form>

        {/* Filter Tabs */}
        {activeQuery && results && (
          <div className="flex items-center gap-2 mt-6 overflow-x-auto border-b border-border pb-1">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <span>All Results</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'all' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {totalCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('contacts')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'contacts'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Contact className="w-3.5 h-3.5" />
              <span>Contacts</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'contacts' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {contactsCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('companies')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'companies'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Companies</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'companies' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {companiesCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('leads')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'leads'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Leads</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'leads' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {leadsCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('deals')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'deals'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <CircleDollarSign className="w-3.5 h-3.5" />
              <span>Deals</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'deals' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {dealsCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('tickets')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'tickets'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Ticket className="w-3.5 h-3.5 text-rose-500" />
              <span>Tickets</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'tickets' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {ticketsCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('quotes')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'quotes'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-cyan-500" />
              <span>Quotes</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'quotes' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {quotesCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('invoices')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'invoices'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 text-violet-500" />
              <span>Invoices</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${activeTab === 'invoices' ? 'bg-blue-700 text-white' : 'bg-muted-foreground/20 text-muted-foreground'}`}>
                {invoicesCount}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Results Container */}
      {loading ? (
        <div className="bg-card border border-border rounded-xl p-12 text-center shadow-xs">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Searching records across the CRM...</p>
        </div>
      ) : !activeQuery ? (
        <div className="bg-card border border-border rounded-xl p-12 text-center shadow-xs">
          <Search className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
          <h3 className="font-semibold text-foreground text-base">Start searching</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
            Type a query in the search box above to find contacts, companies, leads, deals, tickets, quotes, and invoices.
          </p>
        </div>
      ) : totalCount === 0 ? (
        <div className="bg-card border border-border rounded-xl p-12 text-center shadow-xs">
          <Inbox className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
          <h3 className="font-semibold text-foreground text-base">No results found</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
            We couldn&apos;t find any matching records for <span className="font-medium text-foreground">&quot;{activeQuery}&quot;</span>.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Contacts Section */}
          {(activeTab === 'all' || activeTab === 'contacts') && results.contacts?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Contact className="w-4 h-4 text-blue-600" />
                  <h2 className="font-semibold text-sm text-foreground">Contacts ({results.contacts.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.contacts.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Contact</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Companies Section */}
          {(activeTab === 'all' || activeTab === 'companies') && results.companies?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <h2 className="font-semibold text-sm text-foreground">Companies ({results.companies.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.companies.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Company</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Leads Section */}
          {(activeTab === 'all' || activeTab === 'leads') && results.leads?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-600" />
                  <h2 className="font-semibold text-sm text-foreground">Leads ({results.leads.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.leads.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-amber-600 hover:text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Leads</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Deals Section */}
          {(activeTab === 'all' || activeTab === 'deals') && results.deals?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CircleDollarSign className="w-4 h-4 text-emerald-600" />
                  <h2 className="font-semibold text-sm text-foreground">Deals ({results.deals.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.deals.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Deals</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tickets Section */}
          {(activeTab === 'all' || activeTab === 'tickets') && results.tickets?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Ticket className="w-4 h-4 text-rose-600" />
                  <h2 className="font-semibold text-sm text-foreground">Tickets ({results.tickets.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.tickets.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Ticket</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quotes Section */}
          {(activeTab === 'all' || activeTab === 'quotes') && results.quotes?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-cyan-600" />
                  <h2 className="font-semibold text-sm text-foreground">Quotes ({results.quotes.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.quotes.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-cyan-600 hover:text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/40 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Quote</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Invoices Section */}
          {(activeTab === 'all' || activeTab === 'invoices') && results.invoices?.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-violet-600" />
                  <h2 className="font-semibold text-sm text-foreground">Invoices ({results.invoices.length})</h2>
                </div>
              </div>
              <div className="divide-y divide-border">
                {results.invoices.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-muted/40 transition-colors">
                    <div>
                      <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                    </div>
                    <Link
                      href={item.href}
                      className="px-3 py-1.5 text-xs font-medium text-violet-600 hover:text-violet-700 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <span>View Invoice</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Loading search...</p>
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
