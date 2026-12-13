'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChartApi,
  createChart,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
} from '@/chart-core';
import { Candle, ChartAnnotation, IndicatorId, Interval } from '@/lib/types';

interface TradingChartProps {
  symbol: string;
  interval: Interval;
  candles: Candle[];
  latestTick: Candle | null;
  activeIndicators: Set<IndicatorId>;
  annotations: ChartAnnotation[];
  theme?: 'light' | 'dark';
  onLoadMoreHistory?: (earliestTime: number) => void;
}

export default function TradingChart({
  symbol,
  interval,
  candles,
  latestTick,
  activeIndicators,
  annotations,
  theme = 'light',
  onLoadMoreHistory,
}: TradingChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ChartApi | null>(null);

  const [showVolumeProfile, setShowVolumeProfile] = useState(true);
  const [showGapMarkers, setShowGapMarkers] = useState(true);

  const prevSymbolIntervalRef = useRef('');
  const prevCandlesMetaRef = useRef<{ count: number; firstTime: number | null }>({
    count: 0,
    firstTime: null,
  });
  const fittedAtRef = useRef(0);
  const loadMoreThrottleRef = useRef(0);

  const onLoadMoreRef = useRef(onLoadMoreHistory);
  useEffect(() => {
    onLoadMoreRef.current = onLoadMoreHistory;
  }, [onLoadMoreHistory]);

  // Mount custom framework-agnostic chart engine once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      symbol,
      interval,
      theme: theme === 'dark' ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME,
      showVolumeProfile: true,
      showGapMarkers: true,
      onVisibleRangeChange: (range) => {
        if (!onLoadMoreRef.current) return;
        if (Date.now() - fittedAtRef.current < 800) return;
        if (range.from < 8 && prevCandlesMetaRef.current.count > 0) {
          const now = Date.now();
          if (now - loadMoreThrottleRef.current > 1500) {
            loadMoreThrottleRef.current = now;
            const firstTime = prevCandlesMetaRef.current.firstTime;
            if (firstTime !== null) {
              onLoadMoreRef.current(firstTime);
            }
          }
        }
      },
    });

    chartRef.current = chart;

    return () => {
      chart.destroy();
      chartRef.current = null;
    };
    // Intentionally mounted once; symbol/interval updates flow via imperative API
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;

    const symKey = `${symbol}:${interval}`;
    const isSameStream = prevSymbolIntervalRef.current === symKey;
    const prevMeta = prevCandlesMetaRef.current;
    const newFirstTime = candles[0].time;
    const wasPrepended =
      isSameStream &&
      prevMeta.firstTime !== null &&
      newFirstTime < prevMeta.firstTime &&
      candles.length > prevMeta.count;

    prevSymbolIntervalRef.current = symKey;
    prevCandlesMetaRef.current = {
      count: candles.length,
      firstTime: newFirstTime,
    };

    if (!wasPrepended) {
      fittedAtRef.current = Date.now();
    }

    chart.setHistory(candles, interval, {
      symbol,
      preserveViewport: wasPrepended,
    });
  }, [symbol, interval, candles]);

  useEffect(() => {
    if (!latestTick) return;
    chartRef.current?.pushTick(latestTick);
  }, [latestTick]);

  useEffect(() => {
    chartRef.current?.setIndicators(activeIndicators);
  }, [activeIndicators]);

  useEffect(() => {
    chartRef.current?.setAnnotations(annotations);
  }, [annotations]);

  useEffect(() => {
    chartRef.current?.setShowVolumeProfile(showVolumeProfile);
  }, [showVolumeProfile]);

  useEffect(() => {
    chartRef.current?.setShowGapMarkers(showGapMarkers);
  }, [showGapMarkers]);

  useEffect(() => {
    chartRef.current?.setTheme(
      theme === 'dark' ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME
    );
  }, [theme]);

  const isDark = theme === 'dark';

  return (
    <div
      className={`relative w-full h-full select-none overflow-hidden ${isDark ? 'bg-[#090d16]' : 'bg-white'
        }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Minimal Floating Controls */}
      <div className="absolute bottom-8 right-16 sm:right-20 z-10 flex items-center gap-1">
        <button
          onClick={() => setShowVolumeProfile((v) => !v)}
          title="Toggle Visible-Range Volume Profile & VPOC"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${showVolumeProfile
              ? isDark
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300 font-medium'
                : 'border-indigo-200 bg-indigo-50 text-indigo-700 font-medium'
              : isDark
                ? 'border-slate-800 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                : 'border-zinc-200 bg-white/95 text-zinc-500 hover:text-zinc-900'
            }`}
        >
          VP
        </button>
        <button
          onClick={() => setShowGapMarkers((v) => !v)}
          title="Toggle Missing-Interval Gap Markers"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${showGapMarkers
              ? isDark
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 font-medium'
                : 'border-amber-200 bg-amber-50 text-amber-800 font-medium'
              : isDark
                ? 'border-slate-800 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                : 'border-zinc-200 bg-white/95 text-zinc-500 hover:text-zinc-900'
            }`}
        >
          Gaps
        </button>
        <button
          onClick={() => chartRef.current?.fitContent()}
          title="Reset chart zoom & price scale (Shift+Drag to measure range/ATR)"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${isDark
              ? 'border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white'
              : 'border-zinc-200 bg-white/95 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
            }`}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
