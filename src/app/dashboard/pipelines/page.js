'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../../../context/AuthContext';
import Breadcrumb from '../../../components/dashboard/Breadcrumb';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import {
  GitBranch,
  ArrowUp,
  ArrowDown,
  Save,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';

export default function PipelinesAdminPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('pipelines.manage');

  const [pipeline, setPipeline] = useState(null);
  const [stages, setStages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  async function loadPipeline() {
    setLoading(true);
    try {
      const res = await fetch('/api/pipelines');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setPipeline(data.pipeline);
          setStages(data.stages || []);
        }
      }
    } catch (err) {
      console.error('Failed to load pipeline:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPipeline();
  }, []);

  function handleNameChange(index, newName) {
    setStages((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], name: newName };
      return copy;
    });
  }

  function handleProbabilityChange(index, newProb) {
    const num = Math.max(0, Math.min(100, parseInt(newProb, 10) || 0));
    setStages((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], probability: num };
      return copy;
    });
  }

  function handleMove(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= stages.length) return;

    setStages((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;

      // Re-assign order numbers
      return copy.map((s, idx) => ({ ...s, order: idx }));
    });
  }

  async function handleSave() {
    if (!canManage) return;
    setSaving(true);
    setMessage({ text: '', type: '' });

    try {
      const payload = {
        stages: stages.map((s, idx) => ({
          id: s._id,
          name: s.name.trim(),
          probability: s.probability,
          order: idx,
        })),
      };

      const res = await fetch('/api/pipelines', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessage({ text: 'Pipeline stages updated successfully!', type: 'success' });
        loadPipeline();
      } else {
        setMessage({ text: data.message || 'Failed to update stages', type: 'error' });
      }
    } catch (err) {
      setMessage({ text: err.message || 'An error occurred', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  if (!canManage) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
        <Breadcrumb title="Pipeline Settings" crumbs={[{ label: 'Pipelines' }]} />
        <Card className="p-8 text-center border-destructive/20">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto mb-3" />
          <h2 className="text-lg font-bold text-foreground mb-1">Access Restricted</h2>
          <p className="text-xs text-muted-foreground">
            You require the <code className="text-primary font-bold">pipelines.manage</code> permission to configure pipeline stages.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Breadcrumb
          title="Sales Pipeline Configuration"
          subtitle="Customize stage names, probabilities, and sequence order"
          crumbs={[{ label: 'Deals', href: '/dashboard/deals' }, { label: 'Pipelines' }]}
        />

        <Link
          href="/dashboard/deals"
          className="h-10 px-4 rounded-full border border-border bg-background hover:bg-muted text-sm font-semibold inline-flex items-center gap-2 self-start sm:self-auto transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Kanban Board
        </Link>
      </div>

      {message.text && (
        <div
          className={`p-4 rounded-xl text-sm font-medium border flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
              : 'bg-destructive/10 text-destructive border-destructive/20'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      <Card className="border border-border shadow-xs">
        <CardHeader className="border-b border-border/40 pb-4 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-blue-600" />
              {pipeline?.name || 'Default Pipeline'} Stages
            </CardTitle>
            <CardDescription className="text-xs">
              Drag or use arrows to adjust stage sequencing. Changes will immediately reflect in the Deals Kanban.
            </CardDescription>
          </div>

          <Button onClick={handleSave} disabled={saving || loading} className="flex items-center gap-2">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </CardHeader>

        <CardContent className="pt-6">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-14 bg-muted/40 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {stages.map((stage, idx) => (
                <div
                  key={stage._id}
                  className="p-3.5 bg-card border border-border rounded-xl flex items-center gap-3 shadow-xs"
                >
                  {/* Reorder Buttons */}
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-20 transition-colors"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === stages.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-20 transition-colors"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Stage Order Badge */}
                  <span className="w-6 text-center text-xs font-bold text-muted-foreground shrink-0">
                    #{idx + 1}
                  </span>

                  {/* Stage Name Input */}
                  <div className="flex-1 min-w-0">
                    <Input
                      value={stage.name}
                      onChange={(e) => handleNameChange(idx, e.target.value)}
                      className="h-9 font-semibold text-sm"
                      placeholder="Stage Name"
                    />
                  </div>

                  {/* Probability Input */}
                  <div className="w-28 shrink-0 flex items-center gap-1.5">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={stage.probability}
                      onChange={(e) => handleProbabilityChange(idx, e.target.value)}
                      className="h-9 text-xs font-bold"
                    />
                    <span className="text-xs text-muted-foreground font-semibold">%</span>
                  </div>

                  {/* Terminal Status Badges */}
                  <div className="w-24 shrink-0 text-right">
                    {stage.isWon ? (
                      <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px]">
                        Won Stage
                      </Badge>
                    ) : stage.isLost ? (
                      <Badge className="bg-slate-500/10 text-slate-600 border-slate-500/20 text-[10px]">
                        Lost Stage
                      </Badge>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">Standard</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
