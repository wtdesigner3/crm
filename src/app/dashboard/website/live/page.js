'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Radio,
  Globe,
  Users,
  Eye,
  Laptop,
  Smartphone,
  Tablet,
  Clock,
  Bot,
  UserCheck,
  ShieldAlert,
  Play,
  Pause,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';

export default function LiveVisitorsPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('websiteIntelligence.view');

  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [liveData, setLiveData] = useState({
    activeCount: 0,
    sessions: [],
    topPages: [],
    deviceBreakdown: { desktop: 0, mobile: 0, tablet: 0 },
    countryBreakdown: {},
    windowSeconds: 120,
    timestamp: new Date().toISOString(),
  });
  const [loading, setLoading] = useState(true);
  const [isPolling, setIsPolling] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [copiedId, setCopiedId] = useState('');
  const [error, setError] = useState('');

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

  // 2. Fetch live data
  const fetchLiveData = useCallback(async (siteId, showLoading = false) => {
    if (!siteId) {
      setLoading(false);
      return;
    }
    try {
      if (showLoading) setLoading(true);
      setError('');
      const res = await fetch(`/api/website/live-visitors?siteId=${siteId}`);
      if (res.ok) {
        const json = await res.json();
        setLiveData(json.data || {
          activeCount: 0,
          sessions: [],
          topPages: [],
          deviceBreakdown: { desktop: 0, mobile: 0, tablet: 0 },
          countryBreakdown: {},
          windowSeconds: 120,
        });
        setLastUpdated(new Date());
      } else {
        const errJson = await res.json();
        setError(errJson.message || 'Failed to fetch live telemetry');
      }
    } catch (err) {
      setError(err.message || 'Network error fetching live telemetry');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  // 3. Auto-polling loop (12-second interval)
  useEffect(() => {
    if (!selectedSiteId || !canView) return;

    fetchLiveData(selectedSiteId, true);

    if (!isPolling) return;

    const intervalId = setInterval(() => {
      fetchLiveData(selectedSiteId, false);
    }, 12000);

    return () => clearInterval(intervalId);
  }, [selectedSiteId, isPolling, canView, fetchLiveData]);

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
        <Breadcrumb items={[{ label: 'Website', href: '/dashboard' }, { label: 'Live Visitors' }]} />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <ShieldAlert className="mx-auto h-12 w-12 text-red-500" />
            <h2 className="mt-4 text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You lack the <code className="font-mono text-red-500">websiteIntelligence.view</code> permission required to view live website telemetry.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const selectedSite = sites.find((s) => s._id === selectedSiteId);
  const humanCount = liveData.sessions.filter((s) => !s.isBot).length;
  const botCount = liveData.sessions.filter((s) => s.isBot).length;
  const returningCount = liveData.sessions.filter((s) => s.visitorType === 'returning').length;
  const newCount = liveData.sessions.filter((s) => s.visitorType === 'new').length;

  return (
    <div className="p-8 space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Breadcrumb items={[{ label: 'Website Intelligence', href: '/dashboard' }, { label: 'Live' }]} />
          <div className="flex items-center gap-3 mt-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <Radio className="h-6 w-6 text-emerald-500 animate-pulse" />
              Live Visitors
            </h1>
            <Badge variant="outline" className="gap-1.5 bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-xs py-0.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
              2-Min Rolling Window
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time active website visitors, current paths, and approximate locations. Polling every 12 seconds.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3">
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

          {/* Pause / Resume Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsPolling(!isPolling)}
            className="h-9 gap-1.5 text-xs font-medium"
          >
            {isPolling ? (
              <>
                <Pause className="h-3.5 w-3.5 text-amber-500" />
                Pause Polling
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-emerald-500" />
                Resume Polling
              </>
            )}
          </Button>

          {/* Manual Refresh */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchLiveData(selectedSiteId, false)}
            className="h-9 px-2.5"
            title="Refresh now"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-4 relative overflow-hidden">
          <div className="p-3 bg-emerald-500/10 rounded-xl">
            <Radio className="h-6 w-6 text-emerald-500 animate-pulse" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Active Now</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-foreground">{liveData.activeCount}</span>
              <span className="text-xs text-emerald-600 font-medium">live users</span>
            </div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-primary/10 rounded-xl">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Visitor Breakdown</p>
            <p className="text-sm font-semibold text-foreground">
              <span className="text-emerald-600 font-bold">{returningCount}</span> Returning ·{' '}
              <span className="text-blue-600 font-bold">{newCount}</span> New
            </p>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-blue-500/10 rounded-xl">
            <Eye className="h-5 w-5 text-blue-500" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted-foreground">Top Active Page</p>
            <p className="text-sm font-semibold text-foreground truncate font-mono">
              {liveData.topPages[0]?.path || 'No active pages'}
            </p>
            {liveData.topPages[0] && (
              <p className="text-[11px] text-muted-foreground">
                {liveData.topPages[0].count} viewing now
              </p>
            )}
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-4">
          <div className="p-3 bg-purple-500/10 rounded-xl">
            <UserCheck className="h-5 w-5 text-purple-500" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Traffic Type</p>
            <p className="text-sm font-semibold text-foreground">
              {humanCount} Human {botCount > 0 && <span className="text-muted-foreground">({botCount} Bot)</span>}
            </p>
          </div>
        </Card>
      </div>

      {/* Main Table Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                Active Browsing Sessions
                {isPolling && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="Polling active" />
                )}
              </CardTitle>
              <CardDescription>
                Live visitors active within the last 120 seconds.
                {lastUpdated && ` Last polled: ${lastUpdated.toLocaleTimeString()}`}
              </CardDescription>
            </div>
            {!isPolling && (
              <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 text-xs">
                Polling Paused
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-12 text-center text-sm text-muted-foreground">Connecting to live telemetry stream...</div>
          ) : liveData.sessions.length === 0 ? (
            <div className="p-12 text-center">
              <Radio className="mx-auto h-10 w-10 text-muted-foreground/30 mb-3" />
              <h3 className="text-sm font-medium text-foreground">No active visitors right now</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Visitors who have navigated or interacted with <strong>{selectedSite?.domain || 'your website'}</strong> in the last 2 minutes will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Visitor ID</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Current Page</th>
                    <th className="py-3 px-4">Location (Approx.)</th>
                    <th className="py-3 px-4">Device & OS</th>
                    <th className="py-3 px-4">Last Activity</th>
                    <th className="py-3 px-4 text-right">Traffic</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {liveData.sessions.map((s) => (
                    <tr key={s._id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <code className="font-mono text-xs bg-muted/60 px-2 py-0.5 rounded border border-border/50 text-foreground font-semibold">
                            {s.visitorId.length > 20 ? `${s.visitorId.slice(0, 16)}...` : s.visitorId}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyId(s.visitorId)}
                            className="p-1 text-muted-foreground hover:text-foreground rounded transition-colors"
                            title="Copy full Visitor ID"
                          >
                            {copiedId === s.visitorId ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {s.visitorType === 'returning' ? (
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
                        <div className="space-y-0.5 max-w-xs">
                          <p className="font-mono text-xs font-semibold text-primary truncate" title={s.currentPath}>
                            {s.currentPath}
                          </p>
                          {s.currentTitle && (
                            <p className="text-[11px] text-muted-foreground truncate" title={s.currentTitle}>
                              {s.currentTitle}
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
                          <span className="capitalize text-foreground font-medium">{s.browser}</span>
                          <span className="text-muted-foreground text-[11px]">({s.os})</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="flex items-center gap-1.5 text-foreground font-medium">
                          <Clock className="h-3 w-3 text-emerald-500" />
                          <span>{s.lastActiveSecondsAgo < 5 ? 'Just now' : `${s.lastActiveSecondsAgo}s ago`}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
