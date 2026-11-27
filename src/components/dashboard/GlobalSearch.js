'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Search,
  X,
  Loader2,
  Contact,
  Building2,
  UserCheck,
  CircleDollarSign,
  Ticket,
  FileText,
  Receipt,
  ArrowRight,
} from 'lucide-react';

export default function GlobalSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const searchRef = useRef(null);

  // Debounce query input by 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Fetch search results when debouncedQuery changes
  useEffect(() => {
    let isMounted = true;

    if (!debouncedQuery) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);

    fetch(`/api/search?q=${encodeURIComponent(debouncedQuery)}&limit=5`)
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
        console.error('Search fetch error:', err);
        if (isMounted) {
          setResults({ contacts: [], companies: [], leads: [], deals: [], tickets: [], quotes: [], invoices: [] });
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [debouncedQuery]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    function handleClickOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const totalResultsCount =
    (results?.contacts?.length || 0) +
    (results?.companies?.length || 0) +
    (results?.leads?.length || 0) +
    (results?.deals?.length || 0) +
    (results?.tickets?.length || 0) +
    (results?.quotes?.length || 0) +
    (results?.invoices?.length || 0);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && query.trim()) {
      setIsOpen(false);
      router.push(`/dashboard/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  const handleClear = () => {
    setQuery('');
    setDebouncedQuery('');
    setResults(null);
    setIsOpen(false);
  };

  const handleResultClick = () => {
    setIsOpen(false);
  };

  return (
    <div className="relative w-full max-w-md" ref={searchRef}>
      {/* Search Input Box */}
      <div className="relative flex items-center">
        <Search className="absolute left-3 w-4 h-4 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search contacts, companies, leads, deals, tickets, invoices..."
          className="w-full pl-9 pr-8 py-1.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent text-foreground placeholder:text-muted-foreground shadow-xs transition-colors"
        />
        {loading ? (
          <Loader2 className="absolute right-3 w-4 h-4 text-muted-foreground animate-spin" />
        ) : query ? (
          <button
            onClick={handleClear}
            className="absolute right-2.5 p-0.5 text-muted-foreground hover:text-foreground rounded-sm transition-colors"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {/* Dropdown Results */}
      {isOpen && debouncedQuery && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-popover border border-border rounded-xl shadow-xl z-50 overflow-hidden text-popover-foreground animate-in fade-in-0 zoom-in-95 duration-100">
          {loading && !results ? (
            <div className="p-4 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Searching CRM...</span>
            </div>
          ) : totalResultsCount === 0 ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              No results found for <span className="font-semibold text-foreground">&quot;{debouncedQuery}&quot;</span>
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto divide-y divide-border/60">
              {/* Contacts Group */}
              {results.contacts?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <Contact className="w-3.5 h-3.5 text-blue-500" />
                    <span>Contacts ({results.contacts.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.contacts.map((item) => (
                      <Link
                        key={`c-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-blue-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Contact</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Companies Group */}
              {results.companies?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Companies ({results.companies.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.companies.map((item) => (
                      <Link
                        key={`co-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-indigo-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Company</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Leads Group */}
              {results.leads?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <UserCheck className="w-3.5 h-3.5 text-amber-500" />
                    <span>Leads ({results.leads.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.leads.map((item) => (
                      <Link
                        key={`l-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-amber-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Lead</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Deals Group */}
              {results.deals?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <CircleDollarSign className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Deals ({results.deals.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.deals.map((item) => (
                      <Link
                        key={`d-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-emerald-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Deal</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Tickets Group */}
              {results.tickets?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <Ticket className="w-3.5 h-3.5 text-rose-500" />
                    <span>Tickets ({results.tickets.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.tickets.map((item) => (
                      <Link
                        key={`t-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-rose-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Ticket</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Quotes Group */}
              {results.quotes?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <FileText className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Quotes ({results.quotes.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.quotes.map((item) => (
                      <Link
                        key={`q-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-cyan-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Quote</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Invoices Group */}
              {results.invoices?.length > 0 && (
                <div className="p-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <Receipt className="w-3.5 h-3.5 text-violet-500" />
                    <span>Invoices ({results.invoices.length})</span>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {results.invoices.map((item) => (
                      <Link
                        key={`inv-${item.id}`}
                        href={item.href}
                        onClick={handleResultClick}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm hover:bg-muted/70 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-foreground truncate group-hover:text-violet-600 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
                        </div>
                        <span className="text-xs text-muted-foreground/60 shrink-0">Invoice</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* View All Footer */}
              <div className="p-2 bg-muted/40 border-t border-border/60">
                <Link
                  href={`/dashboard/search?q=${encodeURIComponent(debouncedQuery)}`}
                  onClick={handleResultClick}
                  className="flex items-center justify-center gap-1.5 w-full py-1.5 px-3 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 rounded-lg transition-colors"
                >
                  <span>View all results for &quot;{debouncedQuery}&quot;</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
