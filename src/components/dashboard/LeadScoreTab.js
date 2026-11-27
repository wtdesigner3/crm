'use client';

import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Flame, Zap, Snowflake, RefreshCw, Clock, History, AlertCircle } from 'lucide-react';

export default function LeadScoreTab({ leadId, initialScore, onScoreUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchScoreHistory() {
    if (!leadId) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/leads/${leadId}/score-history`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Failed to load score history');
      }
      setData(json);
      if (onScoreUpdated && json.score !== undefined) {
        onScoreUpdated(json.score, json.band);
      }
    } catch (err) {
      console.error('Error fetching score history:', err);
      setError(err.message || 'Failed to load score history');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchScoreHistory();
  }, [leadId]);

  const score = data?.score ?? initialScore ?? 0;
  const band = data?.band ?? 'cold';
  const settings = data?.settings || { coldMax: 20, warmMax: 60 };
  const events = data?.events || [];

  function getBandStyle(b) {
    switch (b) {
      case 'hot':
        return {
          icon: <Flame className="w-4 h-4 text-rose-500" />,
          label: 'Hot Intent',
          badgeClass: 'bg-rose-500/10 text-rose-600 border-rose-500/20',
          textClass: 'text-rose-600',
        };
      case 'warm':
        return {
          icon: <Zap className="w-4 h-4 text-amber-500" />,
          label: 'Warm Intent',
          badgeClass: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
          textClass: 'text-amber-600',
        };
      default:
        return {
          icon: <Snowflake className="w-4 h-4 text-slate-500" />,
          label: 'Cold Intent',
          badgeClass: 'bg-slate-500/10 text-slate-600 border-slate-500/20',
          textClass: 'text-slate-600',
        };
    }
  }

  const bandStyle = getBandStyle(band);

  return (
    <div className="space-y-4">
      {/* Score & Band Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Lead Score
            </span>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-black text-foreground tabular-nums">
                {score}
              </span>
              <span className="text-xs text-muted-foreground">pts</span>
            </div>
          </div>
          <div className="flex flex-col items-end">
            <Badge className={`${bandStyle.badgeClass} flex items-center gap-1 uppercase font-bold text-[10px] tracking-wider px-2 py-0.5`}>
              {bandStyle.icon}
              {bandStyle.label}
            </Badge>
          </div>
        </div>

        <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
            Intent Thresholds
          </span>
          <div className="text-xs text-muted-foreground space-y-0.5 mt-1">
            <div className="flex justify-between">
              <span>❄️ Cold:</span>
              <span className="font-semibold text-foreground">≤ {settings.coldMax} pts</span>
            </div>
            <div className="flex justify-between">
              <span>⚡ Warm:</span>
              <span className="font-semibold text-foreground">{settings.coldMax + 1}–{settings.warmMax} pts</span>
            </div>
            <div className="flex justify-between">
              <span>🔥 Hot:</span>
              <span className="font-semibold text-foreground">&gt; {settings.warmMax} pts</span>
            </div>
          </div>
        </div>

        <div className="p-3.5 bg-muted/40 rounded-xl border border-border/60 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Score Ledger
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={fetchScoreHistory}
              disabled={loading}
              className="h-6 w-6 p-0 hover:bg-muted"
              title="Refresh Ledger"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-muted-foreground ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          <div className="mt-1">
            <span className="text-lg font-bold text-foreground tabular-nums">
              {events.length}
            </span>
            <span className="text-xs text-muted-foreground ml-1.5">events recorded</span>
          </div>
        </div>
      </div>

      {/* Ledger History List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <History className="w-4 h-4 text-primary" />
            <span>Chronological Score Audit Ledger</span>
          </div>
          <span className="text-[11px] text-muted-foreground">Single source of truth</span>
        </div>

        {error && (
          <div className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive font-medium border border-destructive/20 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data && (
          <div className="py-8 text-center text-xs text-muted-foreground">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
            Loading score audit ledger...
          </div>
        )}

        {!loading && events.length === 0 && (
          <div className="py-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-border/60">
            No score events recorded yet for this lead.
            <div className="text-[11px] mt-1 text-muted-foreground/80">
              Points are awarded when website intent or CRM milestones match configured scoring rules.
            </div>
          </div>
        )}

        {events.length > 0 && (
          <div className="max-h-72 overflow-y-auto space-y-2 pr-1 divide-y divide-border/40">
            {events.map((evt) => {
              const pts = evt.points ?? 0;
              const isPositive = pts > 0;
              const isNegative = pts < 0;

              return (
                <div
                  key={evt._id}
                  className="pt-2 first:pt-0 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-foreground truncate">
                        {evt.reason}
                      </span>
                      {evt.ruleId?.name && (
                        <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border/50">
                          {evt.ruleId.name}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-muted-foreground/70" />
                        {new Date(evt.occurredAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span>·</span>
                      <span className="capitalize">{evt.sourceType?.replace('_', ' ')}</span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <Badge
                      className={`font-bold tabular-nums text-xs px-2 py-0.5 ${
                        isPositive
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                          : isNegative
                          ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {isPositive ? `+${pts}` : pts}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
