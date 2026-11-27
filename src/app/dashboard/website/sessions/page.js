'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Activity,
  Globe,
  Search,
  Eye,
  Laptop,
  Smartphone,
  Tablet,
  Clock,
  Bot,
  UserCheck,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Play,
  Lock,
  Video,
} from 'lucide-react';
import SessionReplayModal from '@/components/website/SessionReplayModal';

export default function WebsiteSessionsPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('websiteIntelligence.view');
  const canViewRecordings = hasPermission('websiteIntelligence.viewRecordings');

  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [sessions, setSessions] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, pages: 1 });
  const [search, setSearch] = useState('');
  const [isBotFilter, setIsBotFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [replayModalOpen, setReplayModalOpen] = useState(false);
  const [activeReplaySession, setActiveReplaySession] = useState(null);

  // 1. Fetch available sites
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

  // 2. Fetch sessions for selected site
  const fetchSessions = useCallback(async (siteId, page = 1, searchQuery = '', botFilter = '') => {
    if (!siteId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError('');
      let url = `/api/website/sessions?siteId=${siteId}&page=${page}&limit=25`;
      if (searchQuery.trim()) {
        url += `&search=${encodeURIComponent(searchQuery.trim())}`;
      }
      if (botFilter !== '') {
        url += `&isBot=${botFilter}`;
      }
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        setSessions(json.data || []);
        setPagination(json.pagination || { total: 0, page: 1, limit: 25, pages: 1 });
      } else {
        const errJson = await res.json();
        setError(errJson.message || 'Failed to fetch sessions');
      }
    } catch (err) {
      setError(err.message || 'Network error fetching sessions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSiteId && canView) {
      fetchSessions(selectedSiteId, 1, search, isBotFilter);
    }
  }, [selectedSiteId, isBotFilter, canView, fetchSessions]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchSessions(selectedSiteId, 1, search, isBotFilter);
  };

  const formatMs = (ms) => {
    if (!ms || ms <= 0) return '< 1s';
    const secs = Math.round(ms / 1000);
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}m ${rem}s`;
  };

  const calculateDuration = (session) => {
    if (session.totalDurationMs && session.totalDurationMs > 0) {
      return formatMs(session.totalDurationMs);
    }
    const start = new Date(session.startedAt).getTime();
    const end = session.endedAt ? new Date(session.endedAt).getTime() : new Date(session.lastActivityAt).getTime();
    const diffSecs = Math.max(0, Math.round((end - start) / 1000));

    if (diffSecs < 1) return '< 1s';
    if (diffSecs < 60) return `${diffSecs}s`;
    const mins = Math.floor(diffSecs / 60);
    const secs = diffSecs % 60;
    return `${mins}m ${secs}s`;
  };

  const getDeviceIcon = (deviceType) => {
    if (deviceType === 'mobile') return <Smartphone className="h-3.5 w-3.5 text-blue-500" />;
    if (deviceType === 'tablet') return <Tablet className="h-3.5 w-3.5 text-purple-500" />;
    return <Laptop className="h-3.5 w-3.5 text-emerald-500" />;
  };

  if (!canView) {
    return (
      <div className="p-8">
        <Breadcrumb items={[{ label: 'Website', href: '/dashboard' }, { label: 'Sessions' }]} />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <ShieldAlert className="mx-auto h-12 w-12 text-red-500" />
            <h2 className="mt-4 text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You lack the <code className="font-mono text-red-500">websiteIntelligence.view</code> permission required to view website sessions.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const selectedSite = sites.find((s) => s._id === selectedSiteId);

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Breadcrumb items={[{ label: 'Website Intelligence', href: '/dashboard' }, { label: 'Sessions' }]} />
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2 mt-2">
            <Activity className="h-6 w-6 text-primary" />
            Browsing Sessions
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Session boundaries, landing pages, first-touch UTM attribution, and duration analytics.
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

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-primary/10 rounded-xl">
            <Activity className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Total Sessions</p>
            <p className="text-xl font-bold text-foreground">{pagination.total.toLocaleString()}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-emerald-500/10 rounded-xl">
            <UserCheck className="h-5 w-5 text-emerald-500" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Human Sessions</p>
            <p className="text-xl font-bold text-foreground">
              {sessions.filter((s) => !s.isBot).length.toLocaleString()}
            </p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-amber-500/10 rounded-xl">
            <Bot className="h-5 w-5 text-amber-500" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Bot Crawlers Flagged</p>
            <p className="text-xl font-bold text-foreground">
              {sessions.filter((s) => s.isBot).length.toLocaleString()}
            </p>
          </div>
        </Card>
      </div>

      {/* Main Table Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-semibold">Sessions Log</CardTitle>
              <CardDescription>Individual browsing sessions with first-touch entry details.</CardDescription>
            </div>

            <div className="flex items-center gap-2.5">
              <select
                value={isBotFilter}
                onChange={(e) => setIsBotFilter(e.target.value)}
                className="bg-card border border-border text-xs rounded-lg px-2.5 py-2 text-foreground focus:outline-none cursor-pointer"
              >
                <option value="">All Traffic Types</option>
                <option value="false">Human Visitors Only</option>
                <option value="true">Bot Crawlers Only</option>
              </select>

              <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-60">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search URLs or UTMs..."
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
            <div className="p-12 text-center text-sm text-muted-foreground">Loading session telemetry...</div>
          ) : sessions.length === 0 ? (
            <div className="p-12 text-center">
              <Activity className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
              <h3 className="text-sm font-medium text-foreground">No sessions recorded yet</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Install the tracking snippet on <strong>{selectedSite?.domain || 'your website'}</strong> to begin recording browsing sessions.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Landing Page & Entry</th>
                    <th className="py-3 px-4">Attribution / Referrer</th>
                    <th className="py-3 px-4 text-center">Pages</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Location (Approx.)</th>
                    <th className="py-3 px-4">Device & OS</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-center">Replay</th>
                    <th className="py-3 px-4 text-right">Started At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {sessions.map((s) => (
                    <tr key={s._id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4">
                        <div className="space-y-0.5 max-w-xs">
                          <p className="font-mono text-xs text-foreground truncate font-medium" title={s.landingPage}>
                            {s.landingPage}
                          </p>
                          <p className="text-[11px] text-muted-foreground font-mono">
                            Session: {s.sessionId.slice(0, 16)}...
                          </p>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          {s.utmSource ? (
                            <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-600 border-blue-500/20 font-medium">
                              UTM: {s.utmSource} {s.utmCampaign ? `/ ${s.utmCampaign}` : ''}
                            </Badge>
                          ) : s.referrer ? (
                            <span className="text-xs text-muted-foreground truncate max-w-[140px] block" title={s.referrer}>
                              {s.referrer}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Direct / None</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-foreground">{s.pageViewCount}</td>
                      <td className="py-3 px-4 text-xs font-medium text-foreground">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 font-medium">
                            <Clock className="h-3 w-3 text-muted-foreground" />
                            {calculateDuration(s)}
                            {!s.endedAt && (
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" title="Active session" />
                            )}
                          </div>
                          {s.avgTimePerPageMs > 0 && (
                            <p className="text-[10px] text-muted-foreground">
                              Avg {formatMs(s.avgTimePerPageMs)}/pg
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <span className="text-xs text-foreground font-medium">
                            {[s.city, s.country].filter(Boolean).join(', ') || 'Unknown'}
                          </span>
                          <p className="text-[10px] text-muted-foreground">Approximate location</p>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 text-xs">
                          {getDeviceIcon(s.deviceType)}
                          <span className="text-foreground capitalize">{s.browser}</span>
                          <span className="text-muted-foreground text-[11px]">({s.os})</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {s.isBot ? (
                          <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 text-[10px] gap-1">
                            <Bot className="h-3 w-3" />
                            Bot
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px] gap-1">
                            <UserCheck className="h-3 w-3" />
                            Human
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {s.hasReplay ? (
                          canViewRecordings ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs gap-1 border-purple-500/30 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40"
                              onClick={() => {
                                setActiveReplaySession(s);
                                setReplayModalOpen(true);
                              }}
                            >
                              <Play className="h-3 w-3 fill-current" />
                              Watch
                            </Button>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-[10px] text-muted-foreground border-border gap-1 cursor-not-allowed"
                              title="Requires websiteIntelligence.viewRecordings permission"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              Replay
                            </Badge>
                          )
                        ) : (
                          <span className="text-muted-foreground/50 text-xs italic">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(s.startedAt).toLocaleString()}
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
                Page {pagination.page} of {pagination.pages} ({pagination.total} sessions)
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => fetchSessions(selectedSiteId, pagination.page - 1, search, isBotFilter)}
                  className="h-7 px-2"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.pages}
                  onClick={() => fetchSessions(selectedSiteId, pagination.page + 1, search, isBotFilter)}
                  className="h-7 px-2"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Session Replay Player Modal */}
      <SessionReplayModal
        open={replayModalOpen}
        onOpenChange={setReplayModalOpen}
        session={activeReplaySession}
        site={selectedSite}
      />
    </div>
  );
}
