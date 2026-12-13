'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ExternalLink,
  History,
  Layers,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  ChartApi,
  ChartTelemetry,
  IntegrityEventKind,
  ReplayState,
} from '@/chart-core';
import AgentPanel, {
  AgentPanelTab,
  WindowReturnMetric,
} from '@/components/AgentPanel';
import ReplayBar from '@/components/ReplayBar';
import StatusBar from '@/components/StatusBar';
import TradingChart from '@/components/TradingChart';
import WorkspaceOverlay, { OverlayView } from '@/components/WorkspaceOverlay';
import { mergeCandleIntoHistory } from '@/lib/candle-aggregator';
import { analyzeMarketState } from '@/lib/indicators';
import {
  Candle,
  ChartAnnotation,
  DataStatus,
  IndicatorId,
  Interval,
} from '@/lib/types';

const QUICK_SYMBOLS = ['BTC/USD', 'AAPL', 'NVDA', 'TSLA', 'EUR/USD'];

const INTERVALS: Interval[] = ['1min', '5min', '15min', '1h', '1day'];

const INDICATOR_OPTIONS: { id: IndicatorId; label: string }[] = [
  { id: 'ema20', label: 'EMA 20' },
  { id: 'ema50', label: 'EMA 50' },
  { id: 'sma20', label: 'SMA 20' },
  { id: 'bb20', label: 'BB' },
  { id: 'vwap', label: 'VWAP' },
  { id: 'rsi14', label: 'RSI' },
  { id: 'macd', label: 'MACD' },
];

export default function HomePage() {
  const [symbol, setSymbol] = useState('BTC/USD');
  const [searchInput, setSearchInput] = useState('');
  const [interval, setIntervalValue] = useState<Interval>('1min');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [latestTick, setLatestTick] = useState<Candle | null>(null);
  const [annotations, setAnnotations] = useState<ChartAnnotation[]>([]);
  const [dataStatus, setDataStatus] = useState<DataStatus>('delayed');
  const [sseConnected, setSseConnected] = useState(false);
  const [simLive, setSimLive] = useState(false);
  const [agentOpen, setAgentOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [agentTab, setAgentTab] = useState<AgentPanelTab>('overview');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeIndicators, setActiveIndicators] = useState<Set<IndicatorId>>(
    () => new Set(['ema20', 'rsi14'])
  );

  // Telemetry, Data Integrity & Event Replay
  const [overlayView, setOverlayView] = useState<OverlayView>(null);
  const [telemetry, setTelemetry] = useState<ChartTelemetry | null>(null);
  const [externalIntegrityEvent, setExternalIntegrityEvent] = useState<{
    id: string;
    kind: IntegrityEventKind;
    message: string;
  } | null>(null);
  const [replayState, setReplayState] = useState<ReplayState>({
    active: false,
    index: 0,
    total: 0,
    currentTime: null,
    currentDatetime: null,
  });
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const chartApiRef = useRef<ChartApi | null>(null);
  const historyOutputSizeRef = useRef(150);
  const hadConnectionRef = useRef(false);

  const currentKey = `${symbol}:${interval}`;
  const isLoading = loadedKey !== currentKey && candles.length === 0;

  const refreshAnnotations = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/agent/annotate?symbol=${encodeURIComponent(symbol)}`
      );
      if (!res.ok) return;
      const json = (await res.json()) as { annotations?: ChartAnnotation[] };
      setAnnotations(json.annotations ?? []);
    } catch {
      // ignore transient network errors
    }
  }, [symbol]);

  useEffect(() => {
    const controller = new AbortController();
    historyOutputSizeRef.current = 150;

    (async () => {
      try {
        const res = await fetch(
          `/api/market/history?symbol=${encodeURIComponent(symbol)}&interval=${interval}&outputsize=150`,
          { signal: controller.signal }
        );
        const json = (await res.json()) as {
          candles?: Candle[];
          annotations?: ChartAnnotation[];
          dataStatus?: DataStatus;
          error?: string;
        };

        if (!res.ok) {
          setFeedError(json.error || `Failed to load ${symbol}`);
          setCandles([]);
          setLoadedKey(`${symbol}:${interval}`);
          return;
        }

        setFeedError(null);
        setCandles(json.candles ?? []);
        setAnnotations(json.annotations ?? []);
        setLatestTick(null);
        setReplayPlaying(false);
        setReplayState({
          active: false,
          index: Math.max(0, (json.candles?.length ?? 1) - 1),
          total: json.candles?.length ?? 0,
          currentTime: null,
          currentDatetime: null,
        });
        setDataStatus(json.dataStatus ?? 'delayed');
        if (json.dataStatus === 'stale' || json.dataStatus === 'delayed') {
          setExternalIntegrityEvent({
            id: `hist_${Date.now()}`,
            kind: 'delayed',
            message: `${symbol} (${interval}) historical snapshot loaded (${json.dataStatus})`,
          });
        }
        setLoadedKey(`${symbol}:${interval}`);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setFeedError('Unable to reach market data API');
        setLoadedKey(`${symbol}:${interval}`);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [symbol, interval]);

  const handleLoadMoreHistory = useCallback(async () => {
    const nextSize = Math.min(500, historyOutputSizeRef.current + 120);
    if (nextSize === historyOutputSizeRef.current) return;
    historyOutputSizeRef.current = nextSize;

    try {
      const res = await fetch(
        `/api/market/history?symbol=${encodeURIComponent(symbol)}&interval=${interval}&outputsize=${nextSize}`
      );
      if (!res.ok) return;
      const json = (await res.json()) as { candles?: Candle[] };
      if (Array.isArray(json.candles) && json.candles.length > 0) {
        setCandles(json.candles);
      }
    } catch {
      // ignore
    }
  }, [symbol, interval]);

  // SSE stream for live WebSocket ticks, integrity telemetry, and annotations
  useEffect(() => {
    const es = new EventSource(
      `/api/market/stream?symbol=${encodeURIComponent(symbol)}&interval=${interval}&sim=${simLive ? '1' : '0'}`
    );

    es.addEventListener('connected', (evt) => {
      setSseConnected(true);
      if (hadConnectionRef.current) {
        setExternalIntegrityEvent({
          id: `reconn_${Date.now()}`,
          kind: 'reconnect',
          message: `SSE stream reconnected for ${symbol} (${interval})`,
        });
      }
      hadConnectionRef.current = true;
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          dataStatus?: DataStatus;
        };
        if (payload.dataStatus) {
          setDataStatus(payload.dataStatus);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('tick', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          candle?: Candle;
          dataStatus?: DataStatus;
        };
        if (payload?.candle) {
          setLatestTick(payload.candle);
        }
        if (payload?.dataStatus) {
          setDataStatus(payload.dataStatus);
        }
      } catch {
        // ignore malformed tick
      }
    });

    es.addEventListener('integrity', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          kind?: IntegrityEventKind;
          message?: string;
        };
        if (payload.kind && payload.message) {
          setExternalIntegrityEvent({
            id: `srv_${Date.now()}_${Math.random()}`,
            kind: payload.kind,
            message: payload.message,
          });
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('annotation', () => {
      refreshAnnotations();
    });

    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [symbol, interval, simLive, refreshAnnotations]);

  // Keyboard shortcuts: / to search, 1-5 for intervals, A to toggle AI panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key >= '1' && e.key <= '5') {
        setIntervalValue(INTERVALS[Number(e.key) - 1]);
      } else if (e.key.toLowerCase() === 'a') {
        setAgentOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Replay playback loop
  useEffect(() => {
    if (!replayState.active || !replayPlaying) return;
    const ms = Math.max(80, Math.round(600 / replaySpeed));
    const timer = setInterval(() => {
      const api = chartApiRef.current;
      if (!api) return;
      const moved = api.stepReplay(1);
      const nextState = api.getReplayState();
      setReplayState(nextState);
      if (!moved) {
        setReplayPlaying(false);
      }
    }, ms);
    return () => clearInterval(timer);
  }, [replayState.active, replayPlaying, replaySpeed]);

  const toggleReplayMode = () => {
    const api = chartApiRef.current;
    if (!api) return;
    if (replayState.active) {
      setReplayPlaying(false);
      api.exitReplay();
      setReplayState(api.getReplayState());
    } else {
      api.enterReplay();
      setReplayPlaying(false);
      setReplayState(api.getReplayState());
    }
  };

  const handleSeekReplay = (idx: number) => {
    const api = chartApiRef.current;
    if (!api) return;
    api.seekReplay(idx);
    setReplayState(api.getReplayState());
  };

  const handleStopReplay = () => {
    setReplayPlaying(false);
    const api = chartApiRef.current;
    if (!api) return;
    api.exitReplay();
    setReplayState(api.getReplayState());
  };

  const toggleIndicator = (id: IndicatorId) => {
    setActiveIndicators((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSymbolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchInput.trim().toUpperCase();
    if (clean) {
      setSymbol(clean);
      setSearchInput('');
      searchRef.current?.blur();
    }
  };

  // Throttle sidebar analysis recalculation to once per second during rapid ticks
  const [panelTick, setPanelTick] = useState<Candle | null>(null);
  const lastPanelSyncRef = useRef<number>(0);
  useEffect(() => {
    if (!latestTick) return;
    const now = Date.now();
    const elapsed = now - lastPanelSyncRef.current;
    const delay = elapsed >= 1000 ? 0 : 1000 - elapsed;
    const timer = setTimeout(() => {
      lastPanelSyncRef.current = Date.now();
      setPanelTick(latestTick);
    }, delay);
    return () => clearTimeout(timer);
  }, [latestTick]);

  const effectiveCandles = useMemo(() => {
    if (!panelTick || candles.length === 0) return candles;
    return mergeCandleIntoHistory(candles, panelTick, 500);
  }, [candles, panelTick]);

  const analysis = useMemo(
    () =>
      effectiveCandles.length > 0 ? analyzeMarketState(effectiveCandles) : null,
    [effectiveCandles]
  );

  const latestTime =
    effectiveCandles.length > 0
      ? effectiveCandles[effectiveCandles.length - 1].time
      : null;

  const windowReturns: WindowReturnMetric[] = useMemo(() => {
    if (effectiveCandles.length < 2) {
      return [
        { label: '5b', pct: null },
        { label: '15b', pct: null },
        { label: '60b', pct: null },
        { label: 'All', pct: null },
      ];
    }
    const lastClose = effectiveCandles[effectiveCandles.length - 1].close;
    const calcBack = (barsBack: number): number | null => {
      const idx = Math.max(0, effectiveCandles.length - 1 - barsBack);
      const base = effectiveCandles[idx]?.open;
      if (!base || base <= 0) return null;
      return ((lastClose - base) / base) * 100;
    };
    return [
      { label: '5b', pct: calcBack(5) },
      { label: '15b', pct: calcBack(15) },
      { label: '60b', pct: calcBack(60) },
      { label: 'All', pct: calcBack(effectiveCandles.length - 1) },
    ];
  }, [effectiveCandles]);

  const isDemoActive = simLive || dataStatus === 'simulated';
  const isDark = theme === 'dark';

  const anomalyTotal =
    (telemetry?.integrity.duplicates ?? 0) +
    (telemetry?.integrity.outOfOrder ?? 0) +
    (telemetry?.integrity.missingIntervals ?? 0) +
    (telemetry?.integrity.reconnects ?? 0);

  return (
    <div
      className={`flex h-dvh w-screen flex-col overflow-hidden ${
        isDark ? 'bg-[#090d16] text-slate-100' : 'bg-white text-[#111827]'
      }`}
    >
      {/* Top Toolbar */}
      <header
        className={`flex h-11 shrink-0 items-center justify-between gap-2 border-b px-2.5 sm:px-3 ${
          isDark
            ? 'border-slate-800 bg-[#0c111d]'
            : 'border-[#E5E7EB] bg-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* Symbol Search */}
          <form onSubmit={handleSymbolSubmit} className="relative shrink-0">
            <Search className="pointer-events-none absolute left-2 sm:left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
            <input
              ref={searchRef}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={symbol}
              aria-label="Ticker symbol"
              title="Search ticker symbol (press /)"
              className={`w-22 sm:w-28 rounded border pl-7 sm:pl-8 pr-2 py-1 text-xs font-medium focus:outline-none ${
                isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-100 placeholder-slate-400 focus:border-slate-500'
                  : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] placeholder-[#6B7280] focus:border-[#111827] focus:bg-white'
              }`}
            />
          </form>

          {/* Watchlist Quick Select (Desktop) */}
          <div
            className={`hidden lg:flex items-center border-l pl-2 gap-0.5 shrink-0 ${
              isDark ? 'border-slate-800' : 'border-[#E5E7EB]'
            }`}
          >
            {QUICK_SYMBOLS.map((s) => (
              <button
                key={s}
                onClick={() => setSymbol(s)}
                title={`Switch symbol to ${s}`}
                className={`whitespace-nowrap shrink-0 rounded px-2 py-1 text-xs font-medium transition ${
                  symbol === s
                    ? isDark
                      ? 'bg-slate-100 text-[#090d16]'
                      : 'bg-[#111827] text-white'
                    : isDark
                      ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                      : 'text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {/* Timeframes (Desktop / Tablet) */}
          <div
            className={`hidden md:flex items-center border-l pl-2 gap-0.5 shrink-0 ${
              isDark ? 'border-slate-800' : 'border-[#E5E7EB]'
            }`}
          >
            {INTERVALS.map((intv, idx) => (
              <button
                key={intv}
                onClick={() => setIntervalValue(intv)}
                title={`Timeframe ${intv} (shortcut ${idx + 1})`}
                className={`whitespace-nowrap shrink-0 rounded px-2 py-1 text-[11px] font-mono transition ${
                  interval === intv
                    ? isDark
                      ? 'bg-slate-800 text-white font-semibold'
                      : 'bg-[#111827]/10 text-[#111827] font-semibold'
                    : isDark
                      ? 'text-slate-400 hover:text-slate-100'
                      : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {intv}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls & Contextual Navigation */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Lightweight Contextual Nav */}
          <nav
            className={`hidden sm:flex items-center gap-1 border-r pr-2 mr-0.5 shrink-0 ${
              isDark ? 'border-slate-800' : 'border-[#E5E7EB]'
            }`}
          >
            <button
              onClick={() => setOverlayView(null)}
              title="Main Chart Workspace"
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                overlayView === null && !replayState.active
                  ? isDark
                    ? 'bg-slate-800 text-white'
                    : 'bg-[#F8FAFC] text-[#111827] border border-[#E5E7EB]'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <Activity className="h-3.5 w-3.5 shrink-0" />
              Chart
            </button>
            <button
              onClick={toggleReplayMode}
              title="Event Replay / Time Travel"
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                replayState.active
                  ? isDark
                    ? 'bg-slate-100 text-[#090d16]'
                    : 'bg-[#111827] text-white'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              Replay
            </button>
            <button
              onClick={() =>
                setOverlayView((v) => (v === 'integrity' ? null : 'integrity'))
              }
              title="Data Integrity Monitor"
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                overlayView === 'integrity'
                  ? isDark
                    ? 'bg-slate-100 text-[#090d16]'
                    : 'bg-[#111827] text-white'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              Integrity
              {anomalyTotal > 0 && (
                <span className="rounded-full bg-amber-500/20 px-1.5 text-[10px] font-mono text-amber-600">
                  {anomalyTotal}
                </span>
              )}
            </button>
          </nav>

          {isDemoActive && (
            <span className="hidden md:inline-flex whitespace-nowrap shrink-0 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase text-amber-800">
              Demo
            </span>
          )}

          <button
            onClick={() => setSimLive((v) => !v)}
            title="Toggle simulated ticks when markets are closed"
            className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition ${
              simLive
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-300 hover:bg-slate-800'
                  : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                simLive
                  ? 'bg-amber-500'
                  : sseConnected
                    ? 'bg-[#16A37A]'
                    : 'bg-zinc-400'
              }`}
            />
            {simLive ? 'Demo Sim' : sseConnected ? 'Live' : 'Connecting'}
          </button>

          {/* Light / Dark Mode Toggle (Preserved) */}
          <button
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
            aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
            className={`shrink-0 inline-flex items-center justify-center rounded border p-1.5 transition ${
              isDark
                ? 'border-slate-800 bg-[#090d16] text-slate-300 hover:bg-slate-800 hover:text-white'
                : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827]'
            }`}
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Desktop Agent Panel Toggle */}
          <button
            onClick={() => setAgentOpen((v) => !v)}
            title="Toggle Agent Inspector Panel (shortcut A)"
            className={`hidden md:inline-flex whitespace-nowrap shrink-0 items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium transition ${
              agentOpen
                ? isDark
                  ? 'border-slate-200 bg-slate-100 text-[#090d16]'
                  : 'border-[#111827] bg-[#111827] text-white'
                : isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-300 hover:bg-slate-800'
                  : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8FAFC]'
            }`}
          >
            <span>Agent API</span>
            {agentOpen ? (
              <PanelRightClose className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>

          {/* Mobile Agent Bottom Sheet Toggle */}
          <button
            onClick={() => setMobileSheetOpen((v) => !v)}
            title="Toggle Agent Bottom Sheet"
            className={`md:hidden whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium transition ${
              mobileSheetOpen
                ? isDark
                  ? 'border-slate-200 bg-slate-100 text-[#090d16]'
                  : 'border-[#111827] bg-[#111827] text-white'
                : isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-300'
                  : 'border-[#E5E7EB] bg-white text-[#111827]'
            }`}
          >
            <span>Agent</span>
            {mobileSheetOpen ? (
              <PanelRightClose className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Watchlist & Timeframe Strip (< md) */}
      <div
        className={`flex md:hidden h-8 shrink-0 items-center gap-1 border-b px-2.5 overflow-x-auto ${
          isDark
            ? 'border-slate-800 bg-[#0c111d]'
            : 'border-[#E5E7EB] bg-white'
        }`}
      >
        {QUICK_SYMBOLS.map((s) => (
          <button
            key={s}
            onClick={() => setSymbol(s)}
            className={`rounded px-2 py-0.5 text-[11px] font-medium shrink-0 transition ${
              symbol === s
                ? isDark
                  ? 'bg-slate-100 text-[#090d16]'
                  : 'bg-[#111827] text-white'
                : isDark
                  ? 'text-slate-400'
                  : 'text-[#6B7280]'
            }`}
          >
            {s}
          </button>
        ))}
        <span
          className={`mx-1 h-3.5 w-px shrink-0 ${
            isDark ? 'bg-slate-800' : 'bg-[#E5E7EB]'
          }`}
        />
        {INTERVALS.map((intv) => (
          <button
            key={intv}
            onClick={() => setIntervalValue(intv)}
            className={`rounded px-1.5 py-0.5 text-[11px] font-mono shrink-0 transition ${
              interval === intv
                ? isDark
                  ? 'bg-slate-800 text-white font-semibold'
                  : 'bg-[#111827]/10 text-[#111827] font-semibold'
                : isDark
                  ? 'text-slate-400'
                  : 'text-[#6B7280]'
            }`}
          >
            {intv}
          </button>
        ))}
      </div>

      {/* Secondary Toolbar: Indicators + Quick Architecture/API/Demo Links */}
      <div
        className={`flex h-9 shrink-0 items-center justify-between gap-3 border-b px-2.5 sm:px-3 overflow-x-auto ${
          isDark
            ? 'border-slate-800 bg-[#0a0f1a]'
            : 'border-[#E5E7EB] bg-[#F8FAFC]'
        }`}
      >
        <div className="flex items-center gap-1 shrink-0">
          <span
            className={`hidden sm:inline text-[10px] font-semibold uppercase tracking-wider mr-1 ${
              isDark ? 'text-slate-500' : 'text-[#6B7280]'
            }`}
          >
            Indicators
          </span>
          {INDICATOR_OPTIONS.map((ind) => {
            const active = activeIndicators.has(ind.id);
            return (
              <button
                key={ind.id}
                onClick={() => toggleIndicator(ind.id)}
                title={`Toggle ${ind.label}`}
                className={`whitespace-nowrap shrink-0 rounded px-2 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? isDark
                      ? 'bg-slate-800 text-white font-semibold border border-slate-700'
                      : 'bg-white text-[#111827] font-semibold border border-[#111827]/30 shadow-2xs'
                    : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {ind.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex sm:hidden items-center gap-1 shrink-0">
            <button
              onClick={toggleReplayMode}
              className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium ${
                replayState.active
                  ? isDark
                    ? 'bg-slate-100 text-[#090d16]'
                    : 'bg-[#111827] text-white'
                  : 'text-[#6B7280]'
              }`}
            >
              Replay
            </button>
            <button
              onClick={() =>
                setOverlayView((v) => (v === 'integrity' ? null : 'integrity'))
              }
              className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium ${
                overlayView === 'integrity'
                  ? isDark
                    ? 'bg-slate-100 text-[#090d16]'
                    : 'bg-[#111827] text-white'
                  : 'text-[#6B7280]'
              }`}
            >
              Integrity
            </button>
          </div>

          <div
            className={`hidden md:flex items-center gap-1 text-[11px] ${
              isDark ? 'text-slate-400' : 'text-[#6B7280]'
            }`}
          >
            <button
              onClick={() => {
                setAgentOpen(true);
                setAgentTab('api');
                setOverlayView(null);
              }}
              className={`whitespace-nowrap rounded px-2 py-0.5 transition ${
                isDark ? 'hover:text-white' : 'hover:text-[#111827]'
              }`}
            >
              API
            </button>
            <button
              onClick={() =>
                setOverlayView((v) =>
                  v === 'architecture' ? null : 'architecture'
                )
              }
              className={`whitespace-nowrap inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
                overlayView === 'architecture'
                  ? isDark
                    ? 'bg-slate-100 text-[#090d16]'
                    : 'bg-[#111827] text-white'
                  : isDark
                    ? 'hover:text-white'
                    : 'hover:text-[#111827]'
              }`}
            >
              <Layers className="h-3 w-3 shrink-0" />
              Architecture
            </button>
            <a
              href="/vanilla.html"
              target="_blank"
              rel="noreferrer"
              className={`whitespace-nowrap inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
                isDark ? 'hover:text-white' : 'hover:text-[#111827]'
              }`}
            >
              Vanilla Demo <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex flex-1 flex-col md:flex-row min-h-0">
        <div className="flex flex-1 flex-col min-w-0 min-h-0">
          <main
            className={`relative flex-1 min-w-0 min-h-0 ${
              isDark ? 'bg-[#090d16]' : 'bg-white'
            }`}
          >
            {feedError ? (
              <div className="flex h-full items-center justify-center text-xs font-mono text-[#E05260]">
                {feedError}
              </div>
            ) : isLoading ? (
              <div className="flex h-full items-center justify-center text-xs font-mono text-[#6B7280]">
                Loading {symbol}...
              </div>
            ) : (
              <TradingChart
                symbol={symbol}
                interval={interval}
                candles={candles}
                latestTick={latestTick}
                activeIndicators={activeIndicators}
                annotations={annotations}
                theme={theme}
                onLoadMoreHistory={handleLoadMoreHistory}
                onChartReady={(api) => {
                  chartApiRef.current = api;
                }}
                onTelemetryUpdate={setTelemetry}
                externalIntegrityEvent={externalIntegrityEvent}
              />
            )}
          </main>

          {replayState.active && (
            <ReplayBar
              replayState={replayState}
              playing={replayPlaying}
              speed={replaySpeed}
              theme={theme}
              onTogglePlay={() => setReplayPlaying((p) => !p)}
              onStop={handleStopReplay}
              onSeek={handleSeekReplay}
              onSpeedChange={setReplaySpeed}
            />
          )}
        </div>

        {/* Desktop/Tablet Right Sidebar (md+) */}
        {agentOpen && (
          <div className="hidden md:block h-full w-72 lg:w-80 shrink-0">
            <AgentPanel
              symbol={symbol}
              interval={interval}
              dataStatus={isDemoActive ? 'simulated' : dataStatus}
              analysis={analysis}
              windowReturns={windowReturns}
              lastUpdatedAt={telemetry?.lastEventAt ?? null}
              annotations={annotations}
              latestTime={latestTime}
              theme={theme}
              activeTab={agentTab}
              onTabChange={setAgentTab}
              onRefreshAnnotations={refreshAnnotations}
            />
          </div>
        )}

        {/* Mobile Collapsible Bottom Sheet (< md) */}
        {mobileSheetOpen && (
          <div
            className={`md:hidden h-[52%] w-full shrink-0 border-t ${
              isDark ? 'border-slate-800' : 'border-[#E5E7EB]'
            }`}
          >
            <AgentPanel
              symbol={symbol}
              interval={interval}
              dataStatus={isDemoActive ? 'simulated' : dataStatus}
              analysis={analysis}
              windowReturns={windowReturns}
              lastUpdatedAt={telemetry?.lastEventAt ?? null}
              annotations={annotations}
              latestTime={latestTime}
              theme={theme}
              activeTab={agentTab}
              onTabChange={setAgentTab}
              onRefreshAnnotations={refreshAnnotations}
              onCloseMobile={() => setMobileSheetOpen(false)}
            />
          </div>
        )}
      </div>

      {/* Performance Status Bar */}
      <StatusBar
        telemetry={telemetry}
        sseConnected={sseConnected}
        simLive={simLive}
        dataStatus={dataStatus}
        theme={theme}
      />

      {/* Data Integrity & Architecture Modal */}
      <WorkspaceOverlay
        view={overlayView}
        telemetry={telemetry}
        theme={theme}
        onClose={() => setOverlayView(null)}
      />
    </div>
  );
}
