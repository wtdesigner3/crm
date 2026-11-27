'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import ConfirmDeleteModal from '@/components/dashboard/ConfirmDeleteModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Flame,
  Plus,
  Edit,
  Trash2,
  AlertCircle,
  Check,
  ShieldAlert,
  Zap,
  Globe,
  Activity,
  FileText,
  Sliders,
  Sparkles,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';

export const EVENT_TYPES_CONFIG = [
  { value: 'page_view', label: 'Website: Page View', category: 'website', hint: 'Literal starts-with path (e.g. /pricing)' },
  { value: 'return_visit', label: 'Website: Return Visit', category: 'website', hint: 'Awarded on subsequent return sessions' },
  { value: 'time_on_page', label: 'Website: Time on Page', category: 'website', hint: 'Threshold in seconds (e.g. 60)' },
  { value: 'identify', label: 'Website: Visitor Identified', category: 'website', hint: 'Awarded when visitor becomes identified' },
  { value: 'activity_logged', label: 'CRM: Activity Logged', category: 'crm', hint: 'Activity type: call, email, meeting, note' },
  { value: 'lead_status', label: 'CRM: Lead Status Changed', category: 'crm', hint: 'Lead status value (e.g. qualified)' },
  { value: 'quote_sent', label: 'CRM: Quote Sent', category: 'crm', hint: 'Awarded when a quote is marked sent' },
  { value: 'quote_accepted', label: 'CRM: Quote Accepted', category: 'crm', hint: 'Awarded when a quote is accepted' },
];

export function generateRulePreview(rule) {
  const pts = rule.points !== undefined && rule.points !== '' ? Number(rule.points) : 0;
  const sign = pts >= 0 ? `+${pts}` : `${pts}`;
  const maxText = rule.maxOccurrences ? `, max ${rule.maxOccurrences} time${rule.maxOccurrences > 1 ? 's' : ''}` : '';

  switch (rule.eventType) {
    case 'page_view':
      return `${sign} points when visitor views a page starting with "${rule.matcher || '/'}"${maxText}`;
    case 'return_visit':
      return `${sign} points when visitor returns for a subsequent session${maxText}`;
    case 'time_on_page':
      return `${sign} points when visitor spends at least ${rule.matcher || '60'}s on a page${maxText}`;
    case 'identify':
      return `${sign} points when an anonymous visitor becomes identified${maxText}`;
    case 'activity_logged':
      return `${sign} points when a "${rule.matcher || 'call'}" activity is logged for lead${maxText}`;
    case 'lead_status':
      return `${sign} points when lead status transitions to "${rule.matcher || 'qualified'}" (awarded once per status)${maxText}`;
    case 'quote_sent':
      return `${sign} points when a quote is sent to customer${maxText}`;
    case 'quote_accepted':
      return `${sign} points when a quote is accepted by customer${maxText}`;
    default:
      return `${sign} points on event${maxText}`;
  }
}

export default function LeadScoringSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('scoring.manage');

  const [rules, setRules] = useState([]);
  const [settings, setSettings] = useState({ coldMax: 20, warmMax: 60 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Settings edit state
  const [editingSettings, setEditingSettings] = useState(false);
  const [coldMaxInput, setColdMaxInput] = useState(20);
  const [warmMaxInput, setWarmMaxInput] = useState(60);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  // Add / Edit Rule Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState('page_view');
  const [matcher, setMatcher] = useState('/pricing');
  const [points, setPoints] = useState(10);
  const [maxOccurrences, setMaxOccurrences] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [savingRule, setSavingRule] = useState(false);
  const [modalError, setModalError] = useState('');

  // Delete Modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingRule, setDeletingRule] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Fetch Rules & Settings
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [rulesRes, settingsRes] = await Promise.all([
        fetch('/api/scoring/rules'),
        fetch('/api/scoring/settings'),
      ]);

      if (rulesRes.ok) {
        const rulesData = await rulesRes.json();
        setRules(rulesData.rules || []);
      } else {
        const err = await rulesRes.json();
        setError(err.message || 'Failed to load scoring rules');
      }

      if (settingsRes.ok) {
        const settingsData = await settingsRes.json();
        if (settingsData.settings) {
          setSettings(settingsData.settings);
          setColdMaxInput(settingsData.settings.coldMax);
          setWarmMaxInput(settingsData.settings.warmMax);
        }
      }
    } catch (err) {
      setError(err.message || 'Network error loading scoring settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) {
      fetchData();
    }
  }, [canManage, fetchData]);

  // Open Add Rule
  const handleOpenAdd = () => {
    setEditingRule(null);
    setName('');
    setDescription('');
    setEventType('page_view');
    setMatcher('/pricing');
    setPoints(10);
    setMaxOccurrences('');
    setIsActive(true);
    setModalError('');
    setModalOpen(true);
  };

  // Open Edit Rule
  const handleOpenEdit = (rule) => {
    setEditingRule(rule);
    setName(rule.name);
    setDescription(rule.description || '');
    setEventType(rule.eventType);
    setMatcher(rule.matcher || '');
    setPoints(rule.points);
    setMaxOccurrences(rule.maxOccurrences !== null && rule.maxOccurrences !== undefined ? rule.maxOccurrences : '');
    setIsActive(rule.isActive);
    setModalError('');
    setModalOpen(true);
  };

  // Save Rule
  const handleSaveRule = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!name.trim()) {
      setModalError('Rule name is required');
      return;
    }

    const pts = parseInt(points, 10);
    if (isNaN(pts) || pts < -100 || pts > 100) {
      setModalError('Points must be an integer between -100 and 100');
      return;
    }

    let parsedMaxOcc = null;
    if (maxOccurrences !== '' && maxOccurrences !== null) {
      parsedMaxOcc = parseInt(maxOccurrences, 10);
      if (isNaN(parsedMaxOcc) || parsedMaxOcc < 1) {
        setModalError('Max occurrences must be at least 1, or left blank for unlimited');
        return;
      }
    }

    try {
      setSavingRule(true);
      const url = editingRule ? `/api/scoring/rules/${editingRule._id}` : '/api/scoring/rules';
      const method = editingRule ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          eventType,
          matcher: matcher.trim(),
          points: pts,
          maxOccurrences: parsedMaxOcc,
          isActive,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setModalError(data.message || 'Failed to save scoring rule');
        return;
      }

      setModalOpen(false);
      await fetchData();
    } catch (err) {
      setModalError(err.message || 'Error saving rule');
    } finally {
      setSavingRule(false);
    }
  };

  // Toggle Rule Active State
  const handleToggleActive = async (rule) => {
    try {
      const res = await fetch(`/api/scoring/rules/${rule._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !rule.isActive }),
      });
      if (res.ok) {
        setRules((prev) =>
          prev.map((r) => (r._id === rule._id ? { ...r, isActive: !r.isActive } : r))
        );
      }
    } catch (err) {
      console.error('Failed to toggle active state:', err);
    }
  };

  // Confirm Delete
  const handleDeleteConfirm = async () => {
    if (!deletingRule) return;
    try {
      setDeleting(true);
      const res = await fetch(`/api/scoring/rules/${deletingRule._id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteModalOpen(false);
        setDeletingRule(null);
        await fetchData();
      }
    } catch (err) {
      console.error('Failed to delete rule:', err);
    } finally {
      setDeleting(false);
    }
  };

  // Save Score Bands Settings
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const cMax = parseInt(coldMaxInput, 10);
    const wMax = parseInt(warmMaxInput, 10);

    if (isNaN(cMax) || cMax < 0) {
      setError('Cold maximum threshold must be a non-negative number');
      return;
    }
    if (isNaN(wMax) || wMax <= cMax) {
      setError('Warm maximum threshold must be greater than Cold threshold');
      return;
    }

    try {
      setSavingSettings(true);
      setError('');
      const res = await fetch('/api/scoring/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coldMax: cMax, warmMax: wMax }),
      });
      const data = await res.json();
      if (res.ok) {
        setSettings(data.settings);
        setEditingSettings(false);
        setSettingsSavedMsg('Score bands updated successfully');
        setTimeout(() => setSettingsSavedMsg(''), 3000);
      } else {
        setError(data.message || 'Failed to update score band thresholds');
      }
    } catch (err) {
      setError(err.message || 'Error updating settings');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!canManage) {
    return (
      <div className="p-8">
        <Breadcrumb items={[{ label: 'Settings', href: '/dashboard' }, { label: 'Lead Scoring' }]} />
        <Card className="mt-6 border-red-500/20 bg-red-500/5">
          <CardContent className="pt-6 text-center">
            <ShieldAlert className="mx-auto h-12 w-12 text-red-500" />
            <h2 className="mt-4 text-lg font-semibold text-foreground">Access Restricted</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You lack the <code className="font-mono text-red-500">scoring.manage</code> permission required to configure lead scoring rules.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeRulesCount = rules.filter((r) => r.isActive).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Breadcrumb items={[{ label: 'Settings', href: '/dashboard' }, { label: 'Lead Scoring' }]} />
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2 mt-2">
            <Flame className="h-6 w-6 text-amber-500" />
            Lead Scoring & Buying Intent Rules
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Rules-based, explainable scoring engine evaluating website intent and CRM milestones into an advisory lead score.
          </p>
        </div>

        <Button onClick={handleOpenAdd} className="gap-2 shrink-0">
          <Plus className="h-4 w-4" />
          Create Scoring Rule
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-4 text-sm text-red-600 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-lg">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {settingsSavedMsg && (
        <div className="flex items-center gap-2 p-3 text-sm text-emerald-600 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 rounded-lg">
          <Check className="h-4 w-4 shrink-0" />
          {settingsSavedMsg}
        </div>
      )}

      {/* Overview Cards: Stats & Score Bands */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Scoring Rules
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {rules.length}{' '}
              <span className="text-xs font-normal text-muted-foreground">({activeRulesCount} active)</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Active rules evaluate CRM events and website visits into score ledger entries.
            </p>
          </CardContent>
        </Card>

        {/* Score Bands Configuration Card */}
        <Card className="md:col-span-2">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5 text-primary" />
                Score Intent Bands (Derived at Read-Time)
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Leads are classified dynamically without writing to the database.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingSettings(!editingSettings)}
              className="text-xs h-7"
            >
              {editingSettings ? 'Cancel' : 'Adjust Thresholds'}
            </Button>
          </CardHeader>
          <CardContent>
            {editingSettings ? (
              <form onSubmit={handleSaveSettings} className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-medium text-foreground block mb-1">Cold Maximum Threshold</label>
                    <Input
                      type="number"
                      min="0"
                      value={coldMaxInput}
                      onChange={(e) => setColdMaxInput(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                    <span className="text-[10px] text-muted-foreground">Scores &le; {coldMaxInput} are Cold</span>
                  </div>
                  <div>
                    <label className="font-medium text-foreground block mb-1">Warm Maximum Threshold</label>
                    <Input
                      type="number"
                      min={Number(coldMaxInput) + 1}
                      value={warmMaxInput}
                      onChange={(e) => setWarmMaxInput(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                    <span className="text-[10px] text-muted-foreground">Scores {Number(coldMaxInput) + 1} to {warmMaxInput} are Warm; &gt; {warmMaxInput} are Hot</span>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditingSettings(false)} className="h-7 text-xs">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={savingSettings} className="h-7 text-xs">
                    {savingSettings ? 'Saving...' : 'Save Thresholds'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex items-center gap-4 pt-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20 font-semibold text-xs">
                    Cold
                  </Badge>
                  <span className="text-xs font-mono text-muted-foreground">&le; {settings.coldMax} pts</span>
                </div>
                <ArrowRight className="h-3 w-3 text-muted-foreground/40" />
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 font-semibold text-xs">
                    Warm
                  </Badge>
                  <span className="text-xs font-mono text-muted-foreground">{settings.coldMax + 1} – {settings.warmMax} pts</span>
                </div>
                <ArrowRight className="h-3 w-3 text-muted-foreground/40" />
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/20 font-semibold text-xs">
                    Hot
                  </Badge>
                  <span className="text-xs font-mono text-muted-foreground">&gt; {settings.warmMax} pts</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Rules Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Configured Scoring Rules</CardTitle>
          <CardDescription>
            Each rule awards or deducts points on matched behavior. All awards are written to an immutable audit ledger.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-12 text-center text-sm text-muted-foreground">Loading scoring rules...</div>
          ) : rules.length === 0 ? (
            <div className="p-12 text-center">
              <Zap className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
              <h3 className="text-sm font-medium text-foreground">No scoring rules configured yet</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Click "Create Scoring Rule" to define intent signals for page views, activities, and status milestones.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Rule Name</th>
                    <th className="py-3 px-4">Event Type</th>
                    <th className="py-3 px-4">Points</th>
                    <th className="py-3 px-4">Plain-Language Preview</th>
                    <th className="py-3 px-4">Cap</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {rules.map((rule) => {
                    const isPositive = rule.points >= 0;
                    return (
                      <tr key={rule._id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3.5 px-4 font-medium text-foreground">
                          <div>{rule.name}</div>
                          {rule.description && (
                            <div className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{rule.description}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge variant="outline" className="font-mono text-xs capitalize">
                            {rule.eventType.replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`font-mono text-xs font-bold px-2 py-0.5 rounded-full border ${
                              isPositive
                                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                            }`}
                          >
                            {isPositive ? `+${rule.points}` : rule.points}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted-foreground max-w-xs">
                          {generateRulePreview(rule)}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {rule.maxOccurrences ? (
                            <span className="font-mono bg-muted px-2 py-0.5 rounded border text-muted-foreground">
                              Max {rule.maxOccurrences}x
                            </span>
                          ) : (
                            <span className="text-muted-foreground/60 italic">Unlimited</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <Switch
                            checked={rule.isActive}
                            onCheckedChange={() => handleToggleActive(rule)}
                            aria-label="Toggle active status"
                          />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenEdit(rule)}
                              className="h-8 px-2 text-xs"
                            >
                              <Edit className="h-3.5 w-3.5 mr-1" /> Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDeletingRule(rule);
                                setDeleteModalOpen(true);
                              }}
                              className="h-8 w-8 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingRule ? 'Edit Scoring Rule' : 'Create Scoring Rule'}</DialogTitle>
            <DialogDescription>
              Configure behavioral criteria, point weighting, and occurrence caps.
            </DialogDescription>
          </DialogHeader>

          {modalError && (
            <div className="p-3 text-xs text-red-600 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded">
              {modalError}
            </div>
          )}

          <form onSubmit={handleSaveRule} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ruleName" className="text-xs font-semibold">Rule Name</label>
              <Input
                id="ruleName"
                placeholder="e.g. Visited Pricing Page"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ruleDesc" className="text-xs font-semibold">Description (Optional)</label>
              <Input
                id="ruleDesc"
                placeholder="e.g. High buying-intent signal"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Event Type</label>
                <select
                  value={eventType}
                  onChange={(e) => {
                    const newType = e.target.value;
                    setEventType(newType);
                    if (newType === 'page_view') setMatcher('/pricing');
                    else if (newType === 'time_on_page') setMatcher('60');
                    else if (newType === 'activity_logged') setMatcher('call');
                    else if (newType === 'lead_status') setMatcher('qualified');
                    else setMatcher('');
                  }}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {EVENT_TYPES_CONFIG.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Points (-100 to +100)</label>
                <Input
                  type="number"
                  min="-100"
                  max="100"
                  value={points}
                  onChange={(e) => setPoints(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>

            {/* Contextual Matcher Input */}
            {eventType === 'page_view' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Starts-With Path Matcher</label>
                <Input
                  placeholder="e.g. /pricing or /demo"
                  value={matcher}
                  onChange={(e) => setMatcher(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  Safe prefix match: <code>/pricing</code> matches <code>/pricing</code>, <code>/pricing/enterprise</code>, and <code>/pricing?plan=pro</code>.
                </p>
              </div>
            )}

            {eventType === 'time_on_page' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Duration Threshold (Seconds)</label>
                <Input
                  type="number"
                  min="1"
                  placeholder="e.g. 60"
                  value={matcher}
                  onChange={(e) => setMatcher(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  Awarded when visitor spends at least this many seconds on a single page view.
                </p>
              </div>
            )}

            {eventType === 'activity_logged' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Activity Type</label>
                <select
                  value={matcher}
                  onChange={(e) => setMatcher(e.target.value)}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="call">Call</option>
                  <option value="email">Email</option>
                  <option value="meeting">Meeting</option>
                  <option value="note">Note</option>
                </select>
              </div>
            )}

            {eventType === 'lead_status' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Target Lead Status</label>
                <Input
                  placeholder="e.g. qualified, contacted, unqualified"
                  value={matcher}
                  onChange={(e) => setMatcher(e.target.value)}
                  className="text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  Awarded once per lead reaching this status. Flipped statuses cannot farm points.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 items-center pt-1">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Max Occurrences per Lead</label>
                <Input
                  type="number"
                  min="1"
                  placeholder="Blank for unlimited"
                  value={maxOccurrences}
                  onChange={(e) => setMaxOccurrences(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-[10px] text-muted-foreground">Caps total awards for this rule on a single lead.</p>
              </div>

              <div className="flex items-center justify-between pt-4">
                <label className="text-xs font-semibold">Active Status</label>
                <Switch checked={isActive} onCheckedChange={setIsActive} />
              </div>
            </div>

            {/* Live Plain-Language Preview */}
            <div className="p-3 bg-muted/40 rounded-lg border border-border/60 text-xs space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Live Rule Preview:
              </span>
              <p className="text-muted-foreground font-medium">
                {generateRulePreview({ eventType, matcher, points, maxOccurrences })}
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingRule}>
                {savingRule ? 'Saving...' : editingRule ? 'Save Changes' : 'Create Rule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Scoring Rule"
        message={`Are you sure you want to delete scoring rule "${deletingRule?.name}"? Historical ledger events awarded by this rule will remain intact.`}
        loading={deleting}
      />
    </div>
  );
}
