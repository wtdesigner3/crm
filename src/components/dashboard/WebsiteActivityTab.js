'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import {
  Globe,
  Clock,
  Laptop,
  Smartphone,
  Tablet,
  Calendar,
  ExternalLink,
  Layers,
  Activity,
  Compass,
  FileText,
} from 'lucide-react';

function formatDuration(ms) {
  if (!ms || ms <= 0) return '0s';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${remainingSeconds}s`;
}

export default function WebsiteActivityTab({ contactId, leadId, entityName }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;
    async function fetchActivity() {
      setLoading(true);
      setError('');
      try {
        const param = contactId ? `contactId=${contactId}` : `leadId=${leadId}`;
        const res = await fetch(`/api/website/activity?${param}`);
        if (res.ok) {
          const json = await res.json();
          if (json.success && isMounted) {
            setData(json);
          }
        } else {
          const errJson = await res.json();
          if (isMounted) setError(errJson.message || 'Failed to fetch website activity');
        }
      } catch (err) {
        if (isMounted) setError(err.message || 'Network error fetching activity');
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    if (contactId || leadId) {
      fetchActivity();
    }
    return () => {
      isMounted = false;
    };
  }, [contactId, leadId]);

  const getDeviceIcon = (deviceType) => {
    if (deviceType === 'mobile') return <Smartphone className="h-3.5 w-3.5 text-blue-500" />;
    if (deviceType === 'tablet') return <Tablet className="h-3.5 w-3.5 text-purple-500" />;
    return <Laptop className="h-3.5 w-3.5 text-emerald-500" />;
  };

  if (loading) {
    return (
      <div className="space-y-4 py-4 animate-pulse">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 bg-muted/40 rounded-xl" />
          ))}
        </div>
        <div className="h-64 bg-muted/30 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-red-500/20 bg-red-500/5 p-6 text-center">
        <p className="text-xs text-red-500">{error}</p>
      </Card>
    );
  }

  if (!data || !data.identified || !data.visitor) {
    return (
      <Card className="border border-dashed border-border/70 p-10 text-center">
        <div className="w-12 h-12 rounded-full bg-blue-500/10 text-blue-600 flex items-center justify-center mx-auto mb-3">
          <Globe className="w-6 h-6" />
        </div>
        <h4 className="text-sm font-bold text-foreground mb-1">No Website Activity Linked Yet</h4>
        <p className="text-xs text-muted-foreground max-w-md mx-auto mb-4 leading-relaxed">
          {entityName ? `${entityName} has` : 'This record has'} not been identified through tracked website visits. When they submit a form or log in on your site, their session history and page visits will automatically link here.
        </p>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted/50 border border-border/60 text-[11px] text-muted-foreground font-mono">
          <span>Identifies via:</span>
          <code>window.crmTrack('identify', &#123; email &#125;)</code>
        </div>
      </Card>
    );
  }

  const { visitor, sessions = [], events = [], topPages = [] } = data;

  return (
    <div className="space-y-6">
      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Total Sessions</span>
            <Layers className="w-4 h-4 text-primary" />
          </div>
          <p className="text-xl font-black text-foreground">{visitor.sessionCount}</p>
          <span className="text-[10px] text-muted-foreground">
            {visitor.sessionCount > 1 ? 'Returning Visitor' : 'New Visitor'}
          </span>
        </div>

        <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Pageviews</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-xl font-black text-foreground">{visitor.totalPageViews}</p>
          <span className="text-[10px] text-muted-foreground">Pages consumed</span>
        </div>

        <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">First Seen</span>
            <Calendar className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-xs font-bold text-foreground">
            {new Date(visitor.firstSeenAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
          <span className="text-[10px] text-muted-foreground font-mono">
            {new Date(visitor.firstSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        <div className="p-3.5 bg-card border border-border rounded-xl shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Last Active</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xs font-bold text-foreground">
            {new Date(visitor.lastSeenAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
          <span className="text-[10px] text-muted-foreground font-mono">
            {new Date(visitor.lastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>

      {/* Visitor Identity Metadata Bar */}
      <div className="p-3 bg-muted/40 border border-border/60 rounded-xl flex items-center justify-between flex-wrap gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-foreground flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-primary" />
            Tracked Visitor ID:
          </span>
          <code className="font-mono bg-background px-2 py-0.5 rounded border border-border/50 text-[11px] text-foreground">
            {visitor.visitorId}
          </code>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          {getDeviceIcon(visitor.deviceType)}
          <span className="capitalize font-medium text-foreground">{visitor.browser || 'Browser'}</span>
          <span>on {visitor.os || 'OS'}</span>
          {visitor.site?.name && (
            <Badge variant="outline" className="text-[10px] ml-1">
              Site: {visitor.site.name}
            </Badge>
          )}
        </div>
      </div>

      {/* Top Visited Pages Table */}
      {topPages.length > 0 && (
        <Card className="border border-border">
          <div className="p-3.5 border-b border-border/50 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-primary" />
              Most Visited Pages
            </h4>
            <span className="text-[11px] text-muted-foreground">{topPages.length} unique URLs</span>
          </div>
          <CardContent className="p-0">
            <div className="divide-y divide-border/40 text-xs">
              {topPages.map((page, idx) => (
                <div key={idx} className="p-3 flex items-center justify-between gap-4 hover:bg-muted/20 transition-colors">
                  <div className="min-w-0 flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span className="font-mono font-medium text-foreground truncate">{page.path}</span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(page.totalDurationMs)}
                    </span>
                    <Badge variant="secondary" className="text-[10px] font-bold">
                      {page.viewCount} view{page.viewCount !== 1 ? 's' : ''}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Session History & Pageview Timeline */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-primary" />
          Session History & Page-View Journey
        </h4>

        {sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">No sessions recorded.</p>
        ) : (
          <div className="space-y-3">
            {sessions.map((sess) => {
              // Find events corresponding to this session
              const sessionEvents = events.filter((ev) => ev.sessionId === sess._id || ev.sessionId?._id === sess._id);

              return (
                <Card key={sess._id} className="border border-border/80 overflow-hidden shadow-xs">
                  <div className="p-3.5 bg-muted/30 border-b border-border/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        Session {sess.sessionId.slice(-8)}
                      </Badge>
                      <span className="text-muted-foreground">Started:</span>
                      <span className="font-semibold text-foreground">
                        {new Date(sess.startedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {sess.utmSource && (
                        <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/20 text-[10px]">
                          Campaign: {sess.utmSource} {sess.utmCampaign ? `/ ${sess.utmCampaign}` : ''}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground text-[11px]">
                      {getDeviceIcon(sess.deviceType)}
                      <span>{sess.browser} on {sess.os}</span>
                      <span className="text-border">|</span>
                      <span>{sess.pageViewCount || sessionEvents.length} pageview{sess.pageViewCount !== 1 ? 's' : ''}</span>
                    </div>
                  </div>

                  <CardContent className="p-3.5 text-xs space-y-2">
                    {sess.landingPage && (
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="font-semibold text-foreground shrink-0">Landing Page:</span>
                        <a
                          href={sess.landingPage}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline truncate flex items-center gap-1 font-mono text-[11px]"
                        >
                          {sess.landingPage}
                          <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
                        </a>
                      </div>
                    )}

                    {sessionEvents.length > 0 && (
                      <div className="pt-2 border-t border-border/30 space-y-1.5">
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                          Pages Visited During This Session
                        </span>
                        <div className="space-y-1 pl-2 border-l-2 border-primary/30">
                          {sessionEvents.map((ev) => (
                            <div key={ev._id} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-mono text-foreground truncate">{ev.path}</span>
                              <div className="flex items-center gap-2 shrink-0 text-muted-foreground text-[10px]">
                                {ev.durationMs ? (
                                  <span>{formatDuration(ev.durationMs)}</span>
                                ) : null}
                                <span>{new Date(ev.occurredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
