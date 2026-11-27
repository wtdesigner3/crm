'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Globe,
  Plus,
  Code2,
  Copy,
  Check,
  Power,
  Trash2,
  AlertCircle,
  ExternalLink,
  ShieldAlert,
  Search,
  Video,
} from 'lucide-react';

export default function WebsiteSitesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('websiteIntelligence.manage');

  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState(null);
  const [siteName, setSiteName] = useState('');
  const [siteDomain, setSiteDomain] = useState('');
  const [sessionReplayEnabled, setSessionReplayEnabled] = useState(false);
  const [sessionReplaySampleRate, setSessionReplaySampleRate] = useState(15);
  const [sessionReplayRetentionDays, setSessionReplayRetentionDays] = useState(30);
  const [replayWarningOpen, setReplayWarningOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Snippet Modal
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [activeSnippetSite, setActiveSnippetSite] = useState(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  // Origin for snippet builder
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const fetchSites = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/website-sites');
      if (res.ok) {
        const json = await res.json();
        setSites(json.data || []);
      } else {
        const err = await res.json();
        setError(err.message || 'Failed to load tracked sites');
      }
    } catch (err) {
      setError(err.message || 'Network error loading tracked sites');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) {
      fetchSites();
    }
  }, [canManage, fetchSites]);

  const handleOpenAdd = () => {
    setEditingSite(null);
    setSiteName('');
    setSiteDomain('');
    setSessionReplayEnabled(false);
    setSessionReplaySampleRate(15);
    setSessionReplayRetentionDays(30);
    setModalError('');
    setModalOpen(true);
  };

  const handleOpenEdit = (site) => {
    setEditingSite(site);
    setSiteName(site.name);
    setSiteDomain(site.domain);
    setSessionReplayEnabled(Boolean(site.sessionReplayEnabled));
    setSessionReplaySampleRate(site.sessionReplaySampleRate ?? 15);
    setSessionReplayRetentionDays(site.sessionReplayRetentionDays ?? 30);
    setModalError('');
    setModalOpen(true);
  };

  const handleSaveSite = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!siteName.trim()) {
      setModalError('Site name is required');
      return;
    }
    if (!siteDomain.trim()) {
      setModalError('Domain is required');
      return;
    }

    try {
      setSaving(true);
      const url = editingSite ? `/api/website-sites/${editingSite._id}` : '/api/website-sites';
      const method = editingSite ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: siteName.trim(),
          domain: siteDomain.trim(),
          sessionReplayEnabled,
          sessionReplaySampleRate: Number(sessionReplaySampleRate) || 15,
          sessionReplayRetentionDays: parseInt(sessionReplayRetentionDays, 10) || 30,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setModalError(data.message || 'Failed to save site');
        return;
      }

      setModalOpen(false);
      await fetchSites();
    } catch (err) {
      setModalError(err.message || 'Unexpected error saving site');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (site) => {
    try {
      const res = await fetch(`/api/website-sites/${site._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !site.isActive }),
      });
      if (res.ok) {
        setSites((prev) =>
          prev.map((s) => (s._id === site._id ? { ...s, isActive: !s.isActive } : s))
        );
      }
    } catch (err) {
      console.error('Failed to toggle status:', err);
    }
  };

  const handleDeleteSite = async (site) => {
    if (!window.confirm(`Are you sure you want to delete "${site.name}"? This action cannot be undone.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/website-sites/${site._id}`, { method: 'DELETE' });
      if (res.ok) {
        setSites((prev) => prev.filter((s) => s._id !== site._id));
      }
    } catch (err) {
      console.error('Failed to delete site:', err);
    }
  };

  const handleShowSnippet = (site) => {
    setActiveSnippetSite(site);
    setCopiedSnippet(false);
    setSnippetModalOpen(true);
  };

  const getEmbedSnippet = (trackingKey) => {
    const host = origin || 'https://YOUR-CRM-DOMAIN';
    return `<script src="${host}/api/tracking/sdk.js" data-site-key="${trackingKey}" async></script>`;
  };

  const handleCopySnippet = () => {
    if (!activeSnippetSite) return;
    const snippet = getEmbedSnippet(activeSnippetSite.trackingKey);
    navigator.clipboard.writeText(snippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2500);
  };

  const handleCopyKey = (key) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2500);
  };

  if (!canManage) {
    return (
      <div className="p-8">
        <Breadcrumb items={[{ label: 'Settings', href: '/dashboard' }, { label: 'Website Sites' }]} />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <ShieldAlert className="mx-auto h-12 w-12 text-red-500" />
            <h2 className="mt-4 text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You lack the <code className="font-mono text-red-500">websiteIntelligence.manage</code> permission required to configure tracked website properties.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredSites = sites.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.domain.toLowerCase().includes(search.toLowerCase()) ||
      s.trackingKey.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Breadcrumb items={[{ label: 'Settings', href: '/dashboard' }, { label: 'Website Sites' }]} />
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2 mt-2">
            <Globe className="h-6 w-6 text-primary" />
            Tracked Website Properties
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Register client domains, generate tracking scripts, and manage active website telemetry keys.
          </p>
        </div>

        <Button onClick={handleOpenAdd} className="gap-2">
          <Plus className="h-4 w-4" />
          Register New Site
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-4 text-sm text-red-600 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-lg">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Filter toolbar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-semibold">Configured Sites ({sites.length})</CardTitle>
              <CardDescription>Each site receives a unique, public tracking key used by the embedded client SDK.</CardDescription>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search sites or domains..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-sm"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-12 text-center text-sm text-muted-foreground">Loading tracked sites...</div>
          ) : filteredSites.length === 0 ? (
            <div className="p-12 text-center">
              <Globe className="mx-auto h-10 w-10 text-muted-foreground/50 mb-3" />
              <h3 className="text-sm font-medium text-foreground">No websites registered yet</h3>
              <p className="text-xs text-muted-foreground mt-1">Click "Register New Site" to configure your first tracking domain.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Site Name</th>
                    <th className="py-3 px-4">Domain</th>
                    <th className="py-3 px-4">Tracking Key</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Session Replay</th>
                    <th className="py-3 px-4">Created Date</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {filteredSites.map((site) => (
                    <tr key={site._id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-foreground">{site.name}</td>
                      <td className="py-3.5 px-4">
                        <span className="font-mono text-xs bg-muted/60 px-2 py-0.5 rounded border border-border/50 flex items-center gap-1.5 w-fit">
                          {site.domain}
                          <ExternalLink className="h-3 w-3 text-muted-foreground" />
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <code className="font-mono text-xs text-muted-foreground bg-muted/40 px-2 py-0.5 rounded">
                            {site.trackingKey}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyKey(site.trackingKey)}
                            className="p-1 text-muted-foreground hover:text-foreground rounded transition-colors"
                            title="Copy tracking key"
                          >
                            {copiedKey === site.trackingKey ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {site.isActive ? (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-xs font-medium">
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-xs font-medium">
                            Inactive
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {site.sessionReplayEnabled ? (
                          <Badge variant="outline" className="bg-purple-500/10 text-purple-600 border-purple-500/20 text-xs font-medium flex items-center gap-1 w-fit">
                            <Video className="h-3 w-3" />
                            {site.sessionReplaySampleRate ?? 15}% ({site.sessionReplayRetentionDays ?? 30}d)
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">Off</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        {new Date(site.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleShowSnippet(site)}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <Code2 className="h-3.5 w-3.5 text-primary" />
                            Embed Code
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleToggleActive(site)}
                            title={site.isActive ? 'Deactivate' : 'Activate'}
                            className="h-8 w-8 p-0"
                          >
                            <Power className={`h-4 w-4 ${site.isActive ? 'text-emerald-500' : 'text-muted-foreground'}`} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEdit(site)}
                            className="h-8 px-2 text-xs"
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteSite(site)}
                            className="h-8 w-8 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingSite ? 'Edit Tracked Site' : 'Register New Website'}</DialogTitle>
            <DialogDescription>
              Enter the site name and target domain. A unique tracking key will be provisioned automatically.
            </DialogDescription>
          </DialogHeader>

          {modalError && (
            <div className="p-3 text-xs text-red-600 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded">
              {modalError}
            </div>
          )}

          <form onSubmit={handleSaveSite} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="siteName" className="text-xs font-semibold">Site Name</label>
              <Input
                id="siteName"
                placeholder="e.g. Acme Marketing Portal"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="siteDomain" className="text-xs font-semibold">Primary Domain</label>
              <Input
                id="siteDomain"
                placeholder="e.g. acme.com or portal.acme.com"
                value={siteDomain}
                onChange={(e) => setSiteDomain(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">Protocol (https://) will be stripped automatically.</p>
            </div>

            {/* Session Replay Configuration Section */}
            <div className="pt-3 border-t border-border space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                    <Video className="h-3.5 w-3.5 text-purple-500" />
                    Session Replay (DOM Mutation Recording)
                  </label>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Records and reconstructs visitor on-screen interactions. Off by default.
                  </p>
                </div>
                <Switch
                  checked={sessionReplayEnabled}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      setReplayWarningOpen(true);
                    } else {
                      setSessionReplayEnabled(false);
                    }
                  }}
                />
              </div>

              {sessionReplayEnabled && (
                <div className="p-3 bg-muted/40 rounded-lg border border-border/60 space-y-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-medium text-foreground">Sampling Rate</span>
                      <span className="font-mono text-purple-600 dark:text-purple-400 font-semibold">{sessionReplaySampleRate}%</span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="100"
                      value={sessionReplaySampleRate}
                      onChange={(e) => setSessionReplaySampleRate(Number(e.target.value))}
                      className="w-full accent-purple-600 cursor-pointer h-1.5 bg-muted rounded-lg"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Deterministically samples {sessionReplaySampleRate}% of unique visitor sessions.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-foreground">Retention Policy (Days)</label>
                    <Input
                      type="number"
                      min="1"
                      max="365"
                      value={sessionReplayRetentionDays}
                      onChange={(e) => setSessionReplayRetentionDays(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Recordings older than {sessionReplayRetentionDays || 30} days are automatically and permanently purged.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingSite ? 'Save Changes' : 'Register Site'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Prominent Privacy & Risk Confirmation Modal */}
      <Dialog open={replayWarningOpen} onOpenChange={setReplayWarningOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-500">
              <ShieldAlert className="h-5 w-5" />
              Enable Session Replay — Privacy & Risk Notice
            </DialogTitle>
            <DialogDescription className="text-left text-sm text-foreground/90 space-y-3 pt-2">
              <p>
                Enabling Session Replay will record real visitors' on-screen interactions, mouse movements, scrolling, and DOM mutations, storing them on the server for video-like playback.
              </p>
              <div className="p-3 bg-muted/60 rounded-md border border-border space-y-2 text-xs">
                <p className="font-semibold text-foreground">Default Privacy Protections:</p>
                <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                  <li>All form inputs (<code className="font-mono text-primary">&lt;input&gt;</code>, <code className="font-mono text-primary">&lt;textarea&gt;</code>, <code className="font-mono text-primary">&lt;select&gt;</code>) are unconditionally masked to asterisks.</li>
                  <li>Keystrokes, passwords, and form data are never recorded in plaintext.</li>
                  <li>Visitors who opt out of tracking are never recorded.</li>
                </ul>
              </div>
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-md text-xs space-y-1.5 text-amber-950 dark:text-amber-200">
                <p className="font-bold flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  CRITICAL WARNING: Static Personalized Content Risk
                </p>
                <p className="leading-relaxed">
                  If your website renders any personalized content directly as <strong>static text</strong> rather than inside a form input (for example, a heading or banner that says <em>&quot;Welcome back, [Name]&quot;</em> or displays an account number), <strong>that text will be visible in replays by default</strong> unless you wrap it in <code className="font-mono bg-amber-500/20 px-1 py-0.5 rounded">.crm-mask</code>.
                </p>
                <p className="leading-relaxed font-medium">
                  By default, all form inputs (<code className="font-mono text-primary">&lt;input&gt;</code>, <code className="font-mono text-primary">&lt;textarea&gt;</code>, <code className="font-mono text-primary">&lt;select&gt;</code>) are masked unconditionally, but static text stays visible. To prevent exposing personal data, wrap any sensitive or personalized text containers in <code className="font-mono bg-amber-500/20 px-1 py-0.5 rounded">.crm-mask</code> / <code className="font-mono bg-amber-500/20 px-1 py-0.5 rounded">.rr-mask</code>, or use <code className="font-mono bg-amber-500/20 px-1 py-0.5 rounded">.crm-block</code> to exclude the element entirely.
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReplayWarningOpen(false);
              }}
            >
              Cancel (Keep Disabled)
            </Button>
            <Button
              type="button"
              className="bg-amber-600 hover:bg-amber-700 text-white"
              onClick={() => {
                setSessionReplayEnabled(true);
                setReplayWarningOpen(false);
              }}
            >
              I Understand & Enable Replay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Embed Code Snippet Modal */}
      <Dialog open={snippetModalOpen} onOpenChange={setSnippetModalOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Code2 className="h-5 w-5 text-primary" />
              Tracking SDK Embed Code
            </DialogTitle>
            <DialogDescription>
              Paste this HTML script tag into the <code className="text-xs">&lt;head&gt;</code> or just before the closing <code className="text-xs">&lt;/body&gt;</code> tag of <strong>{activeSnippetSite?.domain}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="relative">
              <pre className="p-4 rounded-lg bg-zinc-950 text-zinc-100 font-mono text-xs overflow-x-auto border border-zinc-800 leading-relaxed">
                {activeSnippetSite && getEmbedSnippet(activeSnippetSite.trackingKey)}
              </pre>
              <Button
                size="sm"
                variant="secondary"
                onClick={handleCopySnippet}
                className="absolute top-2.5 right-2.5 h-8 gap-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700"
              >
                {copiedSnippet ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Snippet
                  </>
                )}
              </Button>
            </div>

            <div className="p-3.5 rounded-lg bg-muted/40 border border-border text-xs space-y-2 text-muted-foreground">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Privacy & Architecture Guarantees
              </div>
              <ul className="list-disc list-inside space-y-1 pl-1">
                <li>Under 2.5 KB unminified vanilla JS with zero external dependencies.</li>
                <li>Zero raw IP address storage and zero form input/password tracking.</li>
                <li>Uses <code className="text-[11px] font-mono">navigator.sendBeacon</code> for guaranteed unload transmission.</li>
                <li>Supports SPA client-side route tracking (<code className="text-[11px] font-mono">pushState</code> / <code className="text-[11px] font-mono">popstate</code>).</li>
                <li>
                  Honors opt-out signal: set <code className="text-[11px] font-mono bg-muted px-1 rounded">window.__crmTrackingOptOut = true;</code> before load to skip tracking entirely.
                </li>
              </ul>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSnippetModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
