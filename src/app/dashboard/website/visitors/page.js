'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Users,
  Globe,
  Search,
  Eye,
  Laptop,
  Smartphone,
  Tablet,
  History,
  Clock,
  ArrowRight,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Copy,
  Check,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';

export default function WebsiteVisitorsPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('websiteIntelligence.view');

  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [visitors, setVisitors] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, pages: 1 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Visitor Detail Drawer state
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedVisitor, setSelectedVisitor] = useState(null);
  const [visitorDetailLoading, setVisitorDetailLoading] = useState(false);
  const [visitorSessions, setVisitorSessions] = useState([]);
  const [visitorEvents, setVisitorEvents] = useState([]);
  const [visitorTopPages, setVisitorTopPages] = useState([]);
  const [visitorTypeFilter, setVisitorTypeFilter] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const formatMs = (ms) => {
    if (!ms || ms <= 0) return '< 1s';
    const secs = Math.round(ms / 1000);
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}m ${rem}s`;
  };

  // 1. Fetch available tracked sites
  useEffect(() => {
    async function loadSites() {
      try {
        const res = await fetch('/api/website-sites');
        if (res.ok) {
          const json = await res.json();
          const siteList = json.data || [];
          setSites(siteList);
          if (siteList.length > 0 && !selectedSiteId) {
            setSelectedSiteId(siteList[0]._id);
          }
        }
      } catch (err) {
        console.error('Failed to load sites:', err);
      }
    }
    if (canView) {
      loadSites();
    }
  }, [canView, selectedSiteId]);

  // 2. Fetch visitors for selected site
  const fetchVisitors = useCallback(async (siteId, page = 1, searchQuery = '', typeFilter = '') => {
    if (!siteId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError('');
      let url = `/api/website/visitors?siteId=${siteId}&page=${page}&limit=25`;
      if (searchQuery.trim()) {
        url += `&search=${encodeURIComponent(searchQuery.trim())}`;
      }
      if (typeFilter) {
        url += `&visitorType=${typeFilter}`;
      }
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        setVisitors(json.data || []);
        setPagination(json.pagination || { total: 0, page: 1, limit: 25, pages: 1 });
      } else {
        const errJson = await res.json();
        setError(errJson.message || 'Failed to fetch visitors');
      }
    } catch (err) {
      setError(err.message || 'Network error fetching visitors');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSiteId && canView) {
      fetchVisitors(selectedSiteId, 1, search, visitorTypeFilter);
    }
  }, [selectedSiteId, visitorTypeFilter, canView, fetchVisitors]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchVisitors(selectedSiteId, 1, search, visitorTypeFilter);
  };

  const handleOpenDetail = async (visitor) => {
    setSelectedVisitor(visitor);
    setDetailModalOpen(true);
    setVisitorDetailLoading(true);
    try {
      const res = await fetch(`/api/website/visitors/${visitor._id}`);
      if (res.ok) {
        const json = await res.json();
        if (json.data?.visitor) {
          setSelectedVisitor(json.data.visitor);
        }
        setVisitorSessions(json.data?.sessions || []);
        setVisitorEvents(json.data?.events || []);
        setVisitorTopPages(json.data?.topPages || []);
      }
    } catch (err) {
      console.error('Failed to fetch visitor detail:', err);
    } finally {
      setVisitorDetailLoading(false);
    }
  };

  const handleCopyId = (id) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 2000);
  };

  const getDeviceIcon = (deviceType) => {
    if (deviceType === 'mobile') return <Smartphone className="h-3.5 w-3.5 text-blue-500" />;
    if (deviceType === 'tablet') return <Tablet className="h-3.5 w-3.5 text-purple-500" />;
    return <Laptop className="h-3.5 w-3.5 text-emerald-500" />;
  };

  if (!canView) {
    return (
      <div className="p-8">
        <Breadcrumb items={[{ label: 'Website', href: '/dashboard' }, { label: 'Visitors' }]} />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <ShieldAlert className="mx-auto h-12 w-12 text-red-500" />
            <h2 className="mt-4 text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You lack the <code className="font-mono text-red-500">websiteIntelligence.view</code> permission required to view website telemetry.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const selectedSite = sites.find((s) => s._id === selectedSiteId);

  return (
    <div className="p-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Breadcrumb items={[{ label: 'Website Intelligence', href: '/dashboard' }, { label: 'Visitors' }]} />
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2 mt-2">
            <Users className="h-6 w-6 text-primary" />
            Anonymous Visitors
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Privacy-first telemetry: anonymous visitor sessions and aggregated page interaction metrics.
          </p>
        </div>

        {/* Site Selector Dropdown */}
        {sites.length > 0 && (
          <div className="flex items-center gap-2 bg-card border border-border p-1.5 rounded-lg shadow-sm">
            <Globe className="h-4 w-4 text-muted-foreground ml-2" />
            <select
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="bg-transparent text-sm font-medium text-foreground focus:outline-none pr-3 cursor-pointer"
            >
              {sites.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name} ({s.domain})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-primary/10 rounded-xl">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Total Visitors</p>
            <p className="text-xl font-bold text-foreground">{pagination.total.toLocaleString()}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-blue-500/10 rounded-xl">
            <Eye className="h-5 w-5 text-blue-500" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Total Pageviews</p>
            <p className="text-xl font-bold text-foreground">
              {visitors.reduce((acc, v) => acc + (v.totalPageViews || 0), 0).toLocaleString()}
            </p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-emerald-500/10 rounded-xl">
            <History className="h-5 w-5 text-emerald-500" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Active Property</p>
            <p className="text-sm font-semibold text-foreground truncate max-w-[180px]">
              {selectedSite?.name || 'No sites configured'}
            </p>
          </div>
        </Card>
      </div>

      {/* Main Table Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-semibold">Visitors Directory</CardTitle>
              <CardDescription>Anonymous visitor records identified by first-party persistent client ID.</CardDescription>
            </div>
            <div className="flex items-center gap-2.5">
              <select
                value={visitorTypeFilter}
                onChange={(e) => {
                  setVisitorTypeFilter(e.target.value);
                  fetchVisitors(selectedSiteId, 1, search, e.target.value);
                }}
                className="bg-card border border-border text-xs rounded-lg px-2.5 py-2 text-foreground focus:outline-none cursor-pointer"
              >
                <option value="">All Visitor Types</option>
                <option value="new">New Visitors Only</option>
                <option value="returning">Returning Visitors Only</option>
              </select>

              <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-60">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search by Visitor ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 text-xs h-9"
                />
              </form>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-12 text-center text-sm text-muted-foreground">Loading visitor telemetry...</div>
          ) : visitors.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
              <h3 className="text-sm font-medium text-foreground">No visitors recorded yet</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Install the tracking snippet on <strong>{selectedSite?.domain || 'your website'}</strong> to begin capturing page views.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Visitor ID</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Device & Platform</th>
                    <th className="py-3 px-4 text-center">Sessions</th>
                    <th className="py-3 px-4 text-center">Pageviews</th>
                    <th className="py-3 px-4">First Seen</th>
                    <th className="py-3 px-4">Last Active</th>
                    <th className="py-3 px-4 text-right">Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {visitors.map((v) => (
                    <tr key={v._id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          {v.knownContactId ? (
                            <Link
                              href={`/dashboard/contacts/${v.knownContactId._id || v.knownContactId}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                              <span>Identified as: {v.knownContactId.name || 'Contact'}</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          ) : v.knownLeadId ? (
                            <Link
                              href={`/dashboard/leads?search=${encodeURIComponent(v.knownLeadId.email || v.knownLeadId.name || '')}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-amber-500" />
                              <span>Identified as: {v.knownLeadId.name || 'Lead'}</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          ) : null}
                          <div className="flex items-center gap-1.5">
                            <code className="font-mono text-xs bg-muted/60 px-2 py-0.5 rounded border border-border/50 text-foreground font-semibold">
                              {v.visitorId.length > 20 ? `${v.visitorId.slice(0, 16)}...` : v.visitorId}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyId(v.visitorId)}
                              className="p-1 text-muted-foreground hover:text-foreground rounded transition-colors"
                              title="Copy full Visitor ID"
                            >
                              {copiedId === v.visitorId ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {(v.visitorType === 'returning' || v.sessionCount > 1) ? (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px] font-medium">
                            Returning
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20 text-[10px] font-medium">
                            New
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 text-xs">
                          {getDeviceIcon(v.deviceType)}
                          <span className="capitalize text-foreground font-medium">{v.browser || 'Browser'}</span>
                          <span className="text-muted-foreground">on {v.os || 'OS'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-medium text-foreground">{v.sessionCount}</td>
                      <td className="py-3 px-4 text-center font-medium text-foreground">{v.totalPageViews}</td>
                      <td className="py-3 px-4 text-xs text-muted-foreground">
                        {new Date(v.firstSeenAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-xs text-muted-foreground">
                        {new Date(v.lastSeenAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenDetail(v)}
                          className="h-8 gap-1.5 text-xs text-primary hover:text-primary/90"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Detail
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {pagination.pages > 1 && (
            <div className="flex items-center justify-between p-4 border-t border-border/50 text-xs text-muted-foreground">
              <div>
                Page {pagination.page} of {pagination.pages} ({pagination.total} visitors)
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => fetchVisitors(selectedSiteId, pagination.page - 1, search)}
                  className="h-7 px-2"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.pages}
                  onClick={() => fetchVisitors(selectedSiteId, pagination.page + 1, search)}
                  className="h-7 px-2"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Visitor Detail Drawer / Dialog */}
      <Dialog open={detailModalOpen} onOpenChange={setDetailModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-lg pr-6">
              <span className="flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Visitor Telemetry Profile
              </span>
              {(selectedVisitor?.visitorType === 'returning' || selectedVisitor?.sessionCount > 1) ? (
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-xs font-medium">
                  Returning Visitor
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20 text-xs font-medium">
                  New Visitor
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription className="font-mono text-xs text-muted-foreground break-all">
              {selectedVisitor?.visitorId}
            </DialogDescription>
          </DialogHeader>

          {visitorDetailLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading visitor timeline...</div>
          ) : (
            <div className="space-y-6 pt-2">
              {/* Identified CRM Contact / Lead Banner */}
              {(selectedVisitor?.knownContactId || selectedVisitor?.knownLeadId) && (
                <div className="p-3.5 rounded-xl border border-primary/20 bg-primary/5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground text-sm">
                          {selectedVisitor.knownContactId?.name || selectedVisitor.knownLeadId?.name}
                        </span>
                        <Badge variant="outline" className={selectedVisitor.knownContactId ? "bg-blue-500/10 text-blue-600 border-blue-500/20 text-[10px]" : "bg-amber-500/10 text-amber-600 border-amber-500/20 text-[10px]"}>
                          {selectedVisitor.knownContactId ? 'CRM Contact' : 'CRM Lead'}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-[11px]">
                        {selectedVisitor.knownContactId?.email || selectedVisitor.knownLeadId?.email}
                      </p>
                    </div>
                  </div>
                  {selectedVisitor.knownContactId ? (
                    <Link
                      href={`/dashboard/contacts/${selectedVisitor.knownContactId._id || selectedVisitor.knownContactId}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity shrink-0"
                    >
                      <span>View Contact</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  ) : (
                    <Link
                      href={`/dashboard/leads?search=${encodeURIComponent(selectedVisitor.knownLeadId?.email || selectedVisitor.knownLeadId?.name || '')}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:opacity-90 transition-opacity shrink-0"
                    >
                      <span>View Lead</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              )}

              {/* Summary attributes */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-lg bg-muted/40 border border-border text-xs">
                <div>
                  <span className="text-muted-foreground block">Device</span>
                  <span className="font-medium capitalize text-foreground">{selectedVisitor?.deviceType}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Browser / OS</span>
                  <span className="font-medium text-foreground">{selectedVisitor?.browser} / {selectedVisitor?.os}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Total Sessions</span>
                  <span className="font-semibold text-foreground">{selectedVisitor?.sessionCount}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Total Pageviews</span>
                  <span className="font-semibold text-foreground">{selectedVisitor?.totalPageViews}</span>
                </div>
              </div>

              {/* Most Visited Pages (Group C) */}
              <div>
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-primary" />
                  Most Visited Pages ({visitorTopPages.length})
                </h4>
                {visitorTopPages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No page metrics recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border/50 bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                          <th className="py-2 px-3">Path</th>
                          <th className="py-2 px-3 text-center">Views</th>
                          <th className="py-2 px-3">Time Spent</th>
                          <th className="py-2 px-3 text-right">Last Visited</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/30">
                        {visitorTopPages.map((p) => (
                          <tr key={p.path} className="hover:bg-muted/20">
                            <td className="py-2 px-3 font-mono font-medium text-foreground max-w-xs truncate" title={p.path}>
                              {p.path}
                            </td>
                            <td className="py-2 px-3 text-center font-semibold text-foreground">
                              {p.viewCount}
                            </td>
                            <td className="py-2 px-3 text-muted-foreground">
                              {p.totalDurationMs > 0 ? formatMs(p.totalDurationMs) : '< 1s'}
                            </td>
                            <td className="py-2 px-3 text-right text-muted-foreground">
                              {p.lastVisitedAt ? new Date(p.lastVisitedAt).toLocaleDateString() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Sessions list */}
              <div>
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  Recorded Sessions ({visitorSessions.length})
                </h4>
                {visitorSessions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No sessions on file for this visitor.</p>
                ) : (
                  <div className="space-y-2">
                    {visitorSessions.map((s) => (
                      <div key={s._id} className="p-3 rounded-lg border border-border bg-card/60 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] text-muted-foreground">Session: {s.sessionId.slice(0, 16)}...</span>
                          <span className="text-muted-foreground">{new Date(s.startedAt).toLocaleString()}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">Landing URL:</span>
                          <span className="font-mono text-foreground truncate max-w-sm">{s.landingPage}</span>
                        </div>
                        {s.utmSource && (
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-600 border-blue-500/20">
                              UTM: {s.utmSource} / {s.utmCampaign || 'campaign'}
                            </Badge>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Page views timeline */}
              <div>
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-primary" />
                  Recent Page Views ({visitorEvents.length})
                </h4>
                {visitorEvents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No page views logged.</p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {visitorEvents.map((e) => (
                      <div key={e._id} className="flex items-center justify-between p-2 rounded bg-muted/20 border border-border/40 text-xs">
                        <div className="flex items-center gap-2 truncate max-w-md">
                          <span className="font-mono text-primary font-medium">{e.path}</span>
                          {e.title && <span className="text-muted-foreground truncate">({e.title})</span>}
                        </div>
                        <span className="text-muted-foreground shrink-0 text-[11px]">
                          {new Date(e.receivedAt || e.occurredAt).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button variant="outline" size="sm" onClick={() => setDetailModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
