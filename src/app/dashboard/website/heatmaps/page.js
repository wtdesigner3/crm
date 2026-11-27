'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import Breadcrumb from '@/components/dashboard/Breadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Flame,
  Globe,
  Layers,
  Monitor,
  Tablet,
  Smartphone,
  Calendar,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  MousePointer,
  ArrowDownCircle,
  Eye,
  Info,
  Sliders,
} from 'lucide-react';

export default function HeatmapsPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('websiteIntelligence.view');

  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [paths, setPaths] = useState([]);
  const [selectedPath, setSelectedPath] = useState('/');
  const [viewportBucket, setViewportBucket] = useState('desktop');
  const [days, setDays] = useState(30);
  const [mode, setMode] = useState('both'); // 'both' | 'clicks' | 'scroll'
  const [viewType, setViewType] = useState('iframe'); // 'iframe' | 'grid'
  const [frameCheck, setFrameCheck] = useState({ canFrame: null, reason: '', message: '' });
  const [heatmapData, setHeatmapData] = useState({
    totalClicks: 0,
    maxCellCount: 0,
    grid: [],
    topElements: [],
    scrollDepth: {
      totalSessions: 0,
      avgScrollPercent: 0,
      reach25: 0,
      reach50: 0,
      reach75: 0,
      reach100: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [frameLoading, setFrameLoading] = useState(false);
  const [hoveredCell, setHoveredCell] = useState(null);

  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const iframeRef = useRef(null);

  // 1. Load Available Sites
  useEffect(() => {
    async function loadSites() {
      try {
        const res = await fetch('/api/website-sites');
        if (res.ok) {
          const json = await res.json();
          const list = json.data || [];
          setSites(list);
          if (list.length > 0 && !selectedSiteId) {
            setSelectedSiteId(list[0]._id);
          }
        }
      } catch (err) {
        console.error('Failed to load sites:', err);
      }
    }
    loadSites();
  }, []);

  // 2. Load Available Paths when Site changes
  useEffect(() => {
    if (!selectedSiteId) return;

    async function loadPaths() {
      try {
        const res = await fetch(`/api/website/heatmaps/paths?siteId=${selectedSiteId}`);
        if (res.ok) {
          const json = await res.json();
          const pathList = json.paths || ['/'];
          setPaths(pathList);
          if (!pathList.includes(selectedPath)) {
            setSelectedPath(pathList[0] || '/');
          }
        }
      } catch (err) {
        console.error('Failed to load paths:', err);
      }
    }
    loadPaths();
  }, [selectedSiteId]);

  // 3. Check Frame Security Headers (HEAD request with 2s timeout)
  useEffect(() => {
    if (!selectedSiteId) return;

    let isMounted = true;
    async function checkFrameSecurity() {
      setFrameLoading(true);
      try {
        const res = await fetch(
          `/api/website/heatmaps/check-frame?siteId=${selectedSiteId}&path=${encodeURIComponent(selectedPath)}`
        );
        if (res.ok && isMounted) {
          const json = await res.json();
          setFrameCheck(json);
          // If framing is blocked by X-Frame-Options or CSP, automatically switch to honest Grid Fallback
          if (json.canFrame === false) {
            setViewType('grid');
          } else if (json.canFrame === true) {
            setViewType('iframe');
          }
        }
      } catch (err) {
        if (isMounted) {
          setFrameCheck({ canFrame: null, reason: 'error', message: 'Pre-flight check error' });
        }
      } finally {
        if (isMounted) setFrameLoading(false);
      }
    }

    checkFrameSecurity();
    return () => {
      isMounted = false;
    };
  }, [selectedSiteId, selectedPath]);

  // 4. Fetch Heatmap Aggregated Data
  const fetchHeatmapData = useCallback(async () => {
    if (!selectedSiteId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/website/heatmaps?siteId=${selectedSiteId}&path=${encodeURIComponent(
          selectedPath
        )}&viewportBucket=${viewportBucket}&days=${days}`
      );
      if (res.ok) {
        const json = await res.json();
        setHeatmapData(json.data || {});
      }
    } catch (err) {
      console.error('Failed to fetch heatmap data:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId, selectedPath, viewportBucket, days]);

  useEffect(() => {
    fetchHeatmapData();
  }, [fetchHeatmapData]);

  // 5. Draw Heatmap Canvas Overlay
  const drawHeatmap = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);

    if (mode === 'scroll') return; // Only clicks or both

    const grid = heatmapData.grid || [];
    if (grid.length === 0) return;

    // Draw glowing heat points for each cell
    grid.forEach(cell => {
      const x = (cell.xCenterPercent / 100) * width;
      const y = (cell.yCenterPercent / 100) * height;
      const intensity = cell.intensity || 0.1;

      const radius = Math.max(18, Math.min(48, Math.round(width * 0.04 * (0.8 + intensity))));

      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);

      if (intensity < 0.25) {
        grad.addColorStop(0, `rgba(56, 189, 248, ${0.45 * intensity + 0.15})`);
        grad.addColorStop(0.6, `rgba(56, 189, 248, 0.1)`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else if (intensity < 0.6) {
        grad.addColorStop(0, `rgba(234, 179, 8, ${0.6 * intensity + 0.2})`);
        grad.addColorStop(0.5, `rgba(56, 189, 248, 0.2)`);
        grad.addColorStop(1, 'rgba(234, 179, 8, 0)');
      } else {
        grad.addColorStop(0, `rgba(239, 68, 68, ${0.75 * intensity + 0.2})`);
        grad.addColorStop(0.4, `rgba(249, 115, 22, 0.4)`);
        grad.addColorStop(0.7, `rgba(234, 179, 8, 0.15)`);
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
  }, [heatmapData, mode]);

  useEffect(() => {
    drawHeatmap();
  }, [drawHeatmap, viewType]);

  // Window resize re-draw
  useEffect(() => {
    const handleResize = () => drawHeatmap();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [drawHeatmap]);

  const selectedSite = sites.find(s => s._id === selectedSiteId);
  const targetUrl = selectedSite
    ? `https://${selectedSite.domain.replace(/^https?:\/\//i, '').split('/')[0]}${
        selectedPath.startsWith('/') ? selectedPath : '/' + selectedPath
      }`
    : '';

  // Container dimensions according to device viewport preview
  const getDeviceStyle = () => {
    switch (viewportBucket) {
      case 'mobile':
        return { maxWidth: '390px', height: '700px' };
      case 'tablet':
        return { maxWidth: '768px', height: '750px' };
      case 'desktop':
      default:
        return { width: '100%', height: '750px' };
    }
  };

  if (!canView) {
    return (
      <div className="p-8 text-center">
        <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-white">Access Denied</h2>
        <p className="text-neutral-400 mt-2">You need the websiteIntelligence.view permission to access Heatmaps.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Breadcrumb Navigation */}
      <Breadcrumb
        items={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Website Intelligence', href: '/dashboard/website/live' },
          { label: 'Heatmaps', href: '/dashboard/website/heatmaps' },
        ]}
      />

      {/* Header and Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-800 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <Flame className="w-6 h-6 text-amber-500" />
              Click & Scroll Heatmaps
            </h1>
            <Badge variant="outline" className="bg-amber-500/10 text-amber-400 border-amber-500/20">
              Phase 13e
            </Badge>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Spatial coordinate click density and vertical scroll-depth fold distributions.
          </p>
        </div>

        {/* View Type Toggle (Always Accessible) */}
        <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 p-1 rounded-lg">
          <Button
            size="sm"
            variant={viewType === 'iframe' ? 'default' : 'ghost'}
            onClick={() => setViewType('iframe')}
            className={`text-xs h-8 ${viewType === 'iframe' ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'text-neutral-400'}`}
          >
            <Globe className="w-3.5 h-3.5 mr-1.5" />
            Live Preview
          </Button>
          <Button
            size="sm"
            variant={viewType === 'grid' ? 'default' : 'ghost'}
            onClick={() => setViewType('grid')}
            className={`text-xs h-8 ${viewType === 'grid' ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'text-neutral-400'}`}
          >
            <Layers className="w-3.5 h-3.5 mr-1.5" />
            Coordinate Grid
          </Button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-neutral-900/60 p-4 rounded-xl border border-neutral-800 backdrop-blur-sm">
        {/* Site Picker */}
        <div>
          <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block mb-1.5">
            Tracked Site
          </label>
          <select
            value={selectedSiteId}
            onChange={e => setSelectedSiteId(e.target.value)}
            className="w-full bg-neutral-800/90 text-white border border-neutral-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            {sites.map(s => (
              <option key={s._id} value={s._id}>
                {s.name} ({s.domain})
              </option>
            ))}
          </select>
        </div>

        {/* Page / Path Picker */}
        <div>
          <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block mb-1.5">
            Page Path
          </label>
          <select
            value={selectedPath}
            onChange={e => setSelectedPath(e.target.value)}
            className="w-full bg-neutral-800/90 text-white border border-neutral-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            {paths.map(p => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        {/* Device Viewport Toggle */}
        <div>
          <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block mb-1.5">
            Device Viewport
          </label>
          <div className="flex bg-neutral-800 rounded-lg p-0.5 border border-neutral-700">
            <button
              type="button"
              onClick={() => setViewportBucket('desktop')}
              className={`flex-1 flex items-center justify-center py-1 rounded text-xs transition ${
                viewportBucket === 'desktop' ? 'bg-amber-600 text-white font-medium' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 mr-1" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewportBucket('tablet')}
              className={`flex-1 flex items-center justify-center py-1 rounded text-xs transition ${
                viewportBucket === 'tablet' ? 'bg-amber-600 text-white font-medium' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Tablet className="w-3.5 h-3.5 mr-1" /> Tablet
            </button>
            <button
              type="button"
              onClick={() => setViewportBucket('mobile')}
              className={`flex-1 flex items-center justify-center py-1 rounded text-xs transition ${
                viewportBucket === 'mobile' ? 'bg-amber-600 text-white font-medium' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 mr-1" /> Mobile
            </button>
          </div>
        </div>

        {/* Date Window */}
        <div>
          <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block mb-1.5">
            Time Range
          </label>
          <select
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            className="w-full bg-neutral-800/90 text-white border border-neutral-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>
        </div>

        {/* Display Overlay Mode */}
        <div>
          <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block mb-1.5">
            Heatmap Layer
          </label>
          <select
            value={mode}
            onChange={e => setMode(e.target.value)}
            className="w-full bg-neutral-800/90 text-white border border-neutral-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="both">Clicks & Scroll Fold</option>
            <option value="clicks">Clicks Only</option>
            <option value="scroll">Scroll Depth Only</option>
          </select>
        </div>
      </div>

      {/* Frame Security Banner (Truthful & Honest) */}
      {frameCheck.canFrame === false && (
        <div className="bg-amber-950/40 border border-amber-800/60 rounded-xl p-4 flex items-start justify-between gap-4 text-amber-200">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-white">Browser Framing Protection Active</p>
              <p className="text-xs text-amber-300/90 mt-0.5">
                This site enforces security headers ({frameCheck.reason || 'X-Frame-Options / CSP frame-ancestors'})
                which prevents embedding in an iframe. The system automatically loaded the Abstract Coordinate Density
                Grid view so your click and scroll data is fully visible.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setViewType('iframe')}
            className="shrink-0 text-xs border-amber-700/50 hover:bg-amber-900/50 text-amber-200"
          >
            Try Iframe Anyway
          </Button>
        </div>
      )}

      {frameCheck.canFrame === null && frameCheck.reason && (
        <div className="bg-neutral-900/80 border border-neutral-800 rounded-xl p-3 flex items-center justify-between gap-4 text-xs text-neutral-300">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-neutral-400 shrink-0" />
            <span>
              Could not determine framing security headers in advance ({frameCheck.reason}). Showing preview with manual toggle available above.
            </span>
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="bg-neutral-900/50 border-neutral-800">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-neutral-400 mb-1">
              <span className="text-xs uppercase font-medium">Total Clicks</span>
              <MousePointer className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-white">{heatmapData.totalClicks.toLocaleString()}</div>
            <p className="text-xs text-neutral-500 mt-1">on {selectedPath}</p>
          </CardContent>
        </Card>

        <Card className="bg-neutral-900/50 border-neutral-800">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-neutral-400 mb-1">
              <span className="text-xs uppercase font-medium">Avg Scroll Depth</span>
              <ArrowDownCircle className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold text-white">
              {heatmapData.scrollDepth?.avgScrollPercent || 0}%
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              across {heatmapData.scrollDepth?.totalSessions || 0} exits
            </p>
          </CardContent>
        </Card>

        <Card className="bg-neutral-900/50 border-neutral-800">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-neutral-400 mb-1">
              <span className="text-xs uppercase font-medium">Reached 50% Fold</span>
              <Layers className="w-4 h-4 text-cyan-500" />
            </div>
            <div className="text-2xl font-bold text-white">
              {heatmapData.scrollDepth?.reach50 || 0}%
            </div>
            <p className="text-xs text-neutral-500 mt-1">of visitors scrolled midway</p>
          </CardContent>
        </Card>

        <Card className="bg-neutral-900/50 border-neutral-800">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-neutral-400 mb-1">
              <span className="text-xs uppercase font-medium">Top Clicked Tag</span>
              <Flame className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-bold text-white">
              {heatmapData.topElements?.[0]?.tagName ? `<${heatmapData.topElements[0].tagName}>` : 'N/A'}
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              {heatmapData.topElements?.[0]
                ? `${heatmapData.topElements[0].count} clicks (${heatmapData.topElements[0].percent}%)`
                : 'No clicks recorded'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Heatmap Viewer Area */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Visual Preview Container */}
        <div className="flex-1 flex flex-col items-center">
          <div
            ref={containerRef}
            style={getDeviceStyle()}
            className="relative w-full bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden shadow-2xl transition-all duration-300"
          >
            {/* 1. Underlying Presentation Layer (Iframe or Abstract Grid) */}
            {viewType === 'iframe' && targetUrl ? (
              <iframe
                ref={iframeRef}
                src={targetUrl}
                title="Heatmap Live Page Preview"
                className="w-full h-full border-0 pointer-events-none opacity-85 select-none"
                sandbox="allow-same-origin allow-scripts"
              />
            ) : (
              /* Abstract Coordinate Grid View (Fallback & Standalone) */
              <div className="w-full h-full bg-neutral-950 relative overflow-hidden flex flex-col justify-between p-6 select-none">
                {/* 25x25 Wireframe Grid Background */}
                <div
                  className="absolute inset-0 opacity-15 pointer-events-none"
                  style={{
                    backgroundImage: `linear-gradient(to right, #444 1px, transparent 1px), linear-gradient(to bottom, #444 1px, transparent 1px)`,
                    backgroundSize: '4% 4%',
                  }}
                />

                {/* Simulated Webpage Layout Blueprint */}
                <div className="relative z-0 space-y-8 opacity-40">
                  <div className="h-10 bg-neutral-800 rounded-lg flex items-center px-4 justify-between">
                    <div className="w-24 h-4 bg-neutral-700 rounded" />
                    <div className="flex gap-3">
                      <div className="w-12 h-3 bg-neutral-700 rounded" />
                      <div className="w-12 h-3 bg-neutral-700 rounded" />
                      <div className="w-12 h-3 bg-neutral-700 rounded" />
                    </div>
                  </div>
                  <div className="h-40 bg-neutral-900/80 border border-neutral-800 rounded-xl p-6 flex flex-col justify-center items-center gap-3">
                    <div className="w-64 h-6 bg-neutral-800 rounded" />
                    <div className="w-80 h-3 bg-neutral-800 rounded" />
                    <div className="w-28 h-8 bg-amber-500/20 rounded mt-2" />
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="h-32 bg-neutral-900/60 border border-neutral-800 rounded-lg" />
                    <div className="h-32 bg-neutral-900/60 border border-neutral-800 rounded-lg" />
                    <div className="h-32 bg-neutral-900/60 border border-neutral-800 rounded-lg" />
                  </div>
                  <div className="h-28 bg-neutral-900/60 border border-neutral-800 rounded-lg" />
                </div>

                <div className="relative z-10 text-center text-neutral-500 text-xs mt-auto bg-neutral-900/80 border border-neutral-800 rounded p-2">
                  Showing normalized 25×25 coordinate density points on tracked page: <code className="text-amber-400">{selectedPath}</code>
                </div>
              </div>
            )}

            {/* 2. Interactive Heatmap Density Canvas Overlay */}
            {(mode === 'both' || mode === 'clicks') && (
              <canvas
                ref={canvasRef}
                className="absolute inset-0 z-20 pointer-events-none w-full h-full"
              />
            )}

            {/* 3. Scroll Depth Fold Marker Lines Overlay */}
            {(mode === 'both' || mode === 'scroll') && heatmapData.scrollDepth?.totalSessions > 0 && (
              <div className="absolute inset-0 z-30 pointer-events-none">
                {/* 25% Fold Line */}
                <div className="absolute top-[25%] left-0 right-0 border-t border-dashed border-cyan-500/70 flex items-center justify-between px-3 text-[11px] font-mono text-cyan-300 bg-cyan-950/20">
                  <span>25% Scroll Depth</span>
                  <span className="font-bold">{heatmapData.scrollDepth.reach25}% of visitors</span>
                </div>

                {/* 50% Fold Line */}
                <div className="absolute top-[50%] left-0 right-0 border-t border-dashed border-emerald-500/70 flex items-center justify-between px-3 text-[11px] font-mono text-emerald-300 bg-emerald-950/20">
                  <span>50% Scroll Depth (Midpoint)</span>
                  <span className="font-bold">{heatmapData.scrollDepth.reach50}% of visitors</span>
                </div>

                {/* 75% Fold Line */}
                <div className="absolute top-[75%] left-0 right-0 border-t border-dashed border-amber-500/70 flex items-center justify-between px-3 text-[11px] font-mono text-amber-300 bg-amber-950/20">
                  <span>75% Scroll Depth</span>
                  <span className="font-bold">{heatmapData.scrollDepth.reach75}% of visitors</span>
                </div>

                {/* 100% Fold Line */}
                <div className="absolute top-[96%] left-0 right-0 border-t border-dashed border-rose-500/70 flex items-center justify-between px-3 text-[11px] font-mono text-rose-300 bg-rose-950/20">
                  <span>100% Full Page Exit</span>
                  <span className="font-bold">{heatmapData.scrollDepth.reach100}% of visitors</span>
                </div>
              </div>
            )}

            {/* 4. Empty State Indicator */}
            {heatmapData.totalClicks === 0 && (
              <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-neutral-950/80 backdrop-blur-xs text-center p-6">
                <Flame className="w-12 h-12 text-neutral-600 mb-3" />
                <h3 className="text-lg font-bold text-white">No Click Data Available</h3>
                <p className="text-xs text-neutral-400 max-w-sm mt-1">
                  No clicks were recorded on <code className="text-amber-400">{selectedPath}</code> for{' '}
                  {viewportBucket} viewport in the last {days} days.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Breakdown Sidebar */}
        <div className="w-full lg:w-80 space-y-4">
          {/* Top Clicked Interactive Elements */}
          <Card className="bg-neutral-900/60 border-neutral-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                <MousePointer className="w-4 h-4 text-amber-500" />
                Top Clicked Elements
              </CardTitle>
              <CardDescription className="text-xs text-neutral-400">
                Most clicked tags on {selectedPath}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {heatmapData.topElements?.length > 0 ? (
                heatmapData.topElements.map((el, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono text-neutral-200 uppercase font-semibold">
                        &lt;{el.tagName}&gt;
                      </span>
                      <span className="text-neutral-400 font-mono">
                        {el.count} clicks ({el.percent}%)
                      </span>
                    </div>
                    <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-amber-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(5, el.percent))}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-neutral-500 italic">No element interactions tracked yet.</p>
              )}
            </CardContent>
          </Card>

          {/* Scroll Depth Breakdown */}
          <Card className="bg-neutral-900/60 border-neutral-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-white flex items-center gap-2">
                <ArrowDownCircle className="w-4 h-4 text-emerald-500" />
                Scroll Depth Funnel
              </CardTitle>
              <CardDescription className="text-xs text-neutral-400">
                Visitor retention at page intervals
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-2 rounded bg-neutral-800/60 border border-neutral-700/50">
                <span className="text-cyan-300 font-medium">Top 25% Fold</span>
                <span className="font-bold text-white">{heatmapData.scrollDepth?.reach25 || 0}%</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-neutral-800/60 border border-neutral-700/50">
                <span className="text-emerald-300 font-medium">Mid 50% Fold</span>
                <span className="font-bold text-white">{heatmapData.scrollDepth?.reach50 || 0}%</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-neutral-800/60 border border-neutral-700/50">
                <span className="text-amber-300 font-medium">Lower 75% Fold</span>
                <span className="font-bold text-white">{heatmapData.scrollDepth?.reach75 || 0}%</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-neutral-800/60 border border-neutral-700/50">
                <span className="text-rose-300 font-medium">Full 100% Page</span>
                <span className="font-bold text-white">{heatmapData.scrollDepth?.reach100 || 0}%</span>
              </div>
            </CardContent>
          </Card>

          {/* Color Density Legend */}
          <Card className="bg-neutral-900/60 border-neutral-800">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-bold text-neutral-300">
                Heat Intensity Legend
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="h-3 w-full rounded-full bg-gradient-to-r from-sky-400 via-yellow-400 to-red-500" />
              <div className="flex justify-between text-[10px] text-neutral-400 font-mono">
                <span>Low (Cold)</span>
                <span>Medium</span>
                <span>High (Hot)</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
