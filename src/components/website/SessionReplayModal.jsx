'use client';

import { useState, useEffect, useRef } from 'react';
import 'rrweb-player/dist/style.css';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Play,
  Shield,
  ShieldCheck,
  Clock,
  Laptop,
  Smartphone,
  Tablet,
  AlertCircle,
  Loader2,
  Video,
} from 'lucide-react';

export default function SessionReplayModal({ open, onOpenChange, session, site }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [replayData, setReplayData] = useState(null);
  const playerContainerRef = useRef(null);
  const playerInstanceRef = useRef(null);

  // 1. Fetch replay events whenever modal opens with a session
  useEffect(() => {
    if (!open || !session?._id) {
      setReplayData(null);
      setError('');
      if (playerContainerRef.current) {
        playerContainerRef.current.innerHTML = '';
      }
      return;
    }

    let isMounted = true;
    async function loadReplay() {
      try {
        setLoading(true);
        setError('');
        const res = await fetch(`/api/website/sessions/${session._id}/replay`);
        const json = await res.json();

        if (!isMounted) return;

        if (res.ok && json.success) {
          setReplayData(json.data);
        } else {
          setError(json.message || 'Failed to load session recording');
        }
      } catch (err) {
        if (isMounted) setError(err.message || 'Network error fetching replay');
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadReplay();
    return () => {
      isMounted = false;
    };
  }, [open, session?._id]);

  // 2. Initialize rrweb-player once replay events are ready
  useEffect(() => {
    if (!replayData?.events?.length || !playerContainerRef.current) return;

    let isCancelled = false;
    playerContainerRef.current.innerHTML = '';

    import('rrweb-player')
      .then((mod) => {
        if (isCancelled || !playerContainerRef.current) return;
        playerContainerRef.current.innerHTML = '';

        const RRWebPlayer = mod.default || mod.Player || mod;
        const containerWidth = Math.min(
          960,
          playerContainerRef.current.clientWidth || 900
        );

        playerInstanceRef.current = new RRWebPlayer({
          target: playerContainerRef.current,
          props: {
            events: replayData.events,
            width: containerWidth,
            height: 480,
            autoPlay: true,
            speedOption: [1, 2, 4, 8],
            showController: true,
            skipInactive: true,
          },
        });
      })
      .catch((err) => {
        console.error('Failed to initialize rrweb-player:', err);
        if (!isCancelled) {
          setError('Failed to load player engine');
        }
      });

    return () => {
      isCancelled = true;
      if (playerContainerRef.current) {
        playerContainerRef.current.innerHTML = '';
      }
      playerInstanceRef.current = null;
    };
  }, [replayData]);

  const deviceIcon =
    session?.deviceType === 'mobile' ? (
      <Smartphone className="h-3.5 w-3.5" />
    ) : session?.deviceType === 'tablet' ? (
      <Tablet className="h-3.5 w-3.5" />
    ) : (
      <Laptop className="h-3.5 w-3.5" />
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col p-6 overflow-hidden">
        <DialogHeader className="space-y-2 border-b border-border/60 pb-3">
          <div className="flex items-center justify-between gap-4">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Video className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              Session Replay
              <Badge variant="outline" className="font-mono text-xs font-normal">
                {session?.sessionId ? `${session.sessionId.slice(0, 18)}...` : ''}
              </Badge>
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[11px] gap-1 py-0.5"
              >
                <ShieldCheck className="h-3 w-3" />
                Inputs Masked (100%)
              </Badge>
            </div>
          </div>
          <DialogDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1">
            <span className="flex items-center gap-1">
              {deviceIcon}
              <span className="capitalize">{session?.browser || 'Browser'}</span> on {session?.os || 'OS'}
            </span>
            <span>•</span>
            <span className="truncate max-w-xs font-mono text-foreground/80">
              {session?.landingPage || '/'}
            </span>
            <span>•</span>
            <span>Started {session?.startedAt ? new Date(session.startedAt).toLocaleTimeString() : ''}</span>
            {replayData && (
              <>
                <span>•</span>
                <span className="font-medium text-foreground">
                  {replayData.totalEvents} DOM events ({replayData.chunkCount} chunks)
                </span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {/* Player Container / Status States */}
        <div className="flex-1 min-h-[490px] flex items-center justify-center bg-black/5 dark:bg-black/30 rounded-lg border border-border/50 my-2 overflow-hidden relative">
          {loading && (
            <div className="text-center space-y-3 p-8">
              <Loader2 className="h-8 w-8 animate-spin text-purple-600 mx-auto" />
              <p className="text-sm font-medium text-foreground">Streaming session recording...</p>
              <p className="text-xs text-muted-foreground">
                Reconstructing DOM keyframes and interaction events
              </p>
            </div>
          )}

          {!loading && error && (
            <div className="text-center space-y-3 p-8 max-w-md">
              <AlertCircle className="h-8 w-8 text-destructive mx-auto" />
              <p className="text-sm font-semibold text-foreground">Unable to play recording</p>
              <p className="text-xs text-muted-foreground">{error}</p>
            </div>
          )}

          {!loading && !error && replayData && replayData.events.length === 0 && (
            <div className="text-center space-y-2 p-8">
              <Shield className="h-8 w-8 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-medium text-foreground">No replay events found</p>
              <p className="text-xs text-muted-foreground">
                This session was sampled or completed before events could be buffered.
              </p>
            </div>
          )}

          {/* Mount point for rrweb-player */}
          <div
            ref={playerContainerRef}
            className={`w-full h-full flex items-center justify-center ${loading || error ? 'hidden' : 'block'}`}
          />
        </div>

        {/* Privacy & Safety Footer Note */}
        <div className="pt-2 border-t border-border/40 flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 text-[11px]">
            <Shield className="h-3 w-3 text-muted-foreground" />
            <span>
              All form inputs are masked. Custom elements classed with{' '}
              <code className="bg-muted px-1 py-0.5 rounded font-mono text-[10px]">.crm-mask</code> are masked.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="h-7 text-xs">
            Close Player
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
