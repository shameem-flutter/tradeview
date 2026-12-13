'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, PanelRightClose, PanelRightOpen, Search, Sun } from 'lucide-react';
import TradingChart from '@/components/TradingChart';
import AgentPanel from '@/components/AgentPanel';
import { mergeCandleIntoHistory } from '@/lib/candle-aggregator';
import { analyzeMarketState } from '@/lib/indicators';
import {
  Candle,
  ChartAnnotation,
  DataStatus,
  IndicatorId,
  Interval,
} from '@/lib/types';

const QUICK_SYMBOLS = ['AAPL', 'NVDA', 'TSLA', 'BTC/USD', 'EUR/USD'];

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
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeIndicators, setActiveIndicators] = useState<Set<IndicatorId>>(
    () => new Set(['ema20', 'rsi14'])
  );

  const searchRef = useRef<HTMLInputElement | null>(null);
  const historyOutputSizeRef = useRef(150);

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
        setDataStatus(json.dataStatus ?? 'delayed');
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

  // SSE stream for genuine live WebSocket ticks (or explicit demo simulation) + annotations
  useEffect(() => {
    const es = new EventSource(
      `/api/market/stream?symbol=${encodeURIComponent(symbol)}&interval=${interval}&sim=${simLive ? '1' : '0'}`
    );

    es.addEventListener('connected', (evt) => {
      setSseConnected(true);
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

    es.addEventListener('annotation', () => {
      refreshAnnotations();
    });

    es.onerror = () => setSseConnected(false);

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

  const isDemoActive = simLive || dataStatus === 'simulated';
  const isDark = theme === 'dark';

  return (
    <div
      className={`flex h-dvh w-screen flex-col overflow-hidden ${
        isDark ? 'bg-[#090d16] text-slate-100' : 'bg-white text-zinc-900'
      }`}
    >
      {/* Top Toolbar */}
      <header
        className={`flex h-11 shrink-0 items-center justify-between gap-2 border-b px-2.5 sm:px-3 ${
          isDark
            ? 'border-slate-800 bg-[#0c111d]'
            : 'border-zinc-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* Symbol Search */}
          <form onSubmit={handleSymbolSubmit} className="relative shrink-0">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              ref={searchRef}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={symbol}
              aria-label="Ticker symbol"
              className={`w-24 sm:w-28 rounded border pl-8 pr-2 py-1 text-xs font-medium focus:outline-none ${
                isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-100 placeholder-slate-400 focus:border-slate-600'
                  : 'border-zinc-200 bg-zinc-50/70 text-zinc-900 placeholder-zinc-500 focus:border-zinc-400 focus:bg-white'
              }`}
            />
          </form>

          {/* Watchlist Quick Select (Desktop) */}
          <div
            className={`hidden lg:flex items-center border-l pl-2 gap-0.5 ${
              isDark ? 'border-slate-800' : 'border-zinc-200'
            }`}
          >
            {QUICK_SYMBOLS.map((s) => (
              <button
                key={s}
                onClick={() => setSymbol(s)}
                className={`rounded px-2 py-1 text-xs font-medium transition ${
                  symbol === s
                    ? isDark
                      ? 'bg-slate-100 text-slate-900'
                      : 'bg-zinc-900 text-white'
                    : isDark
                      ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {/* Timeframes (Desktop / Tablet) */}
          <div
            className={`hidden md:flex items-center border-l pl-2 gap-0.5 shrink-0 ${
              isDark ? 'border-slate-800' : 'border-zinc-200'
            }`}
          >
            {INTERVALS.map((intv) => (
              <button
                key={intv}
                onClick={() => setIntervalValue(intv)}
                className={`rounded px-2 py-1 text-[11px] font-mono transition ${
                  interval === intv
                    ? isDark
                      ? 'bg-slate-800 text-white font-semibold'
                      : 'bg-zinc-100 text-zinc-900 font-semibold'
                    : isDark
                      ? 'text-slate-400 hover:text-slate-100'
                      : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                {intv}
              </button>
            ))}
          </div>

          {/* Indicators (desktop inline) */}
          <div
            className={`hidden xl:flex items-center border-l pl-2 gap-0.5 ${
              isDark ? 'border-slate-800' : 'border-zinc-200'
            }`}
          >
            {INDICATOR_OPTIONS.map((ind) => {
              const active = activeIndicators.has(ind.id);
              return (
                <button
                  key={ind.id}
                  onClick={() => toggleIndicator(ind.id)}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? isDark
                        ? 'bg-slate-800 text-white font-semibold'
                        : 'bg-zinc-100 text-zinc-900 font-semibold'
                      : isDark
                        ? 'text-slate-500 hover:text-slate-200'
                        : 'text-zinc-400 hover:text-zinc-800'
                  }`}
                >
                  {ind.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {isDemoActive && (
            <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-mono font-semibold uppercase text-amber-800">
              Demo Mode
            </span>
          )}

          <button
            onClick={() => setSimLive((v) => !v)}
            title="Toggle simulated ticks when markets are closed"
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs transition ${
              simLive
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-300 hover:bg-slate-800'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                simLive
                  ? 'bg-amber-500'
                  : sseConnected
                    ? 'bg-[#089981]'
                    : 'bg-zinc-400'
              }`}
            />
            {simLive ? 'Demo Sim' : sseConnected ? 'Live' : 'Connecting'}
          </button>

          <button
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
            aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
            className={`inline-flex items-center justify-center rounded border p-1.5 transition ${
              isDark
                ? 'border-slate-800 bg-[#090d16] text-slate-300 hover:bg-slate-800 hover:text-white'
                : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
            }`}
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            onClick={() => setAgentOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 sm:px-2.5 py-1 text-xs font-medium transition ${
              agentOpen
                ? isDark
                  ? 'border-slate-700 bg-slate-100 text-slate-900'
                  : 'border-zinc-900 bg-zinc-900 text-white'
                : isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-300 hover:bg-slate-800'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <span className="hidden sm:inline">Agent API</span>
            <span className="sm:hidden">Agent</span>
            {agentOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Watchlist & Timeframe Strip (< md) */}
      <div
        className={`flex md:hidden h-8 shrink-0 items-center gap-1 border-b px-2.5 overflow-x-auto ${
          isDark
            ? 'border-slate-800 bg-[#0c111d]'
            : 'border-zinc-200 bg-white'
        }`}
      >
        {QUICK_SYMBOLS.map((s) => (
          <button
            key={s}
            onClick={() => setSymbol(s)}
            className={`rounded px-2 py-0.5 text-[11px] font-medium shrink-0 transition ${
              symbol === s
                ? isDark
                  ? 'bg-slate-100 text-slate-900'
                  : 'bg-zinc-900 text-white'
                : isDark
                  ? 'text-slate-400'
                  : 'text-zinc-500'
            }`}
          >
            {s}
          </button>
        ))}
        <span
          className={`mx-1 h-3.5 w-px shrink-0 ${
            isDark ? 'bg-slate-800' : 'bg-zinc-200'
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
                  : 'bg-zinc-100 text-zinc-900 font-semibold'
                : isDark
                  ? 'text-slate-400'
                  : 'text-zinc-500'
            }`}
          >
            {intv}
          </button>
        ))}
      </div>

      {/* Compact Responsive Indicator Strip for Viewports < xl */}
      <div
        className={`flex xl:hidden h-8 shrink-0 items-center gap-1 border-b px-2.5 sm:px-3 overflow-x-auto ${
          isDark
            ? 'border-slate-800 bg-[#0a0f1a]'
            : 'border-zinc-200 bg-zinc-50/70'
        }`}
      >
        {INDICATOR_OPTIONS.map((ind) => {
          const active = activeIndicators.has(ind.id);
          return (
            <button
              key={ind.id}
              onClick={() => toggleIndicator(ind.id)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium shrink-0 transition ${
                active
                  ? isDark
                    ? 'bg-slate-800 text-white font-semibold border border-slate-700'
                    : 'bg-white text-zinc-900 font-semibold border border-zinc-200'
                  : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              {ind.label}
            </button>
          );
        })}
      </div>

      {/* Main Workspace (stacks vertically on mobile, side-by-side on md+) */}
      <div className="flex flex-1 flex-col md:flex-row min-h-0">
        <main
          className={`relative flex-1 min-w-0 min-h-0 ${
            isDark ? 'bg-[#090d16]' : 'bg-white'
          }`}
        >
          {feedError ? (
            <div className="flex h-full items-center justify-center text-xs font-mono text-rose-500">
              {feedError}
            </div>
          ) : isLoading ? (
            <div className="flex h-full items-center justify-center text-xs font-mono text-zinc-400">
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
            />
          )}
        </main>

        {agentOpen && (
          <div
            className={`h-[44%] md:h-full w-full md:w-80 shrink-0 border-t md:border-t-0 ${
              isDark ? 'border-slate-800' : 'border-zinc-200'
            }`}
          >
            <AgentPanel
              symbol={symbol}
              interval={interval}
              dataStatus={isDemoActive ? 'simulated' : dataStatus}
              analysis={analysis}
              annotations={annotations}
              latestTime={latestTime}
              theme={theme}
              onRefreshAnnotations={refreshAnnotations}
            />
          </div>
        )}
      </div>
    </div>
  );
}
