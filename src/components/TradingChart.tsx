'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChartApi,
  ChartTelemetry,
  createChart,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  IntegrityEventKind,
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
  onChartReady?: (api: ChartApi | null) => void;
  onTelemetryUpdate?: (telemetry: ChartTelemetry) => void;
  externalIntegrityEvent?: {
    id: string;
    kind: IntegrityEventKind;
    message: string;
  } | null;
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
  onChartReady,
  onTelemetryUpdate,
  externalIntegrityEvent,
}: TradingChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ChartApi | null>(null);

  const [showVolumeProfile, setShowVolumeProfile] = useState(true);
  const [showGapMarkers, setShowGapMarkers] = useState(true);
  const [showSeparateVolume, setShowSeparateVolume] = useState(true);

  const prevSymbolIntervalRef = useRef('');
  const prevCandlesMetaRef = useRef<{ count: number; firstTime: number | null }>({
    count: 0,
    firstTime: null,
  });
  const fittedAtRef = useRef(0);
  const loadMoreThrottleRef = useRef(0);

  const onLoadMoreRef = useRef(onLoadMoreHistory);
  const onChartReadyRef = useRef(onChartReady);
  const onTelemetryRef = useRef(onTelemetryUpdate);
  useEffect(() => {
    onLoadMoreRef.current = onLoadMoreHistory;
    onChartReadyRef.current = onChartReady;
    onTelemetryRef.current = onTelemetryUpdate;
  }, [onLoadMoreHistory, onChartReady, onTelemetryUpdate]);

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
      showSeparateVolume: true,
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
    onChartReadyRef.current?.(chart);

    const telemetryTimer = setInterval(() => {
      onTelemetryRef.current?.(chart.getTelemetry());
    }, 1000);

    return () => {
      clearInterval(telemetryTimer);
      onChartReadyRef.current?.(null);
      chart.destroy();
      chartRef.current = null;
    };
    // Intentionally mounted once; state updates flow via imperative ChartApi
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
    onTelemetryRef.current?.(chart.getTelemetry());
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
    chartRef.current?.setShowSeparateVolume(showSeparateVolume);
  }, [showSeparateVolume]);

  useEffect(() => {
    chartRef.current?.setTheme(
      theme === 'dark' ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME
    );
  }, [theme]);

  useEffect(() => {
    if (!externalIntegrityEvent || !chartRef.current) return;
    chartRef.current.recordIntegrityEvent(
      externalIntegrityEvent.kind,
      externalIntegrityEvent.message
    );
    onTelemetryRef.current?.(chartRef.current.getTelemetry());
  }, [externalIntegrityEvent]);

  const isDark = theme === 'dark';

  return (
    <div
      className={`relative w-full h-full select-none overflow-hidden ${
        isDark ? 'bg-[#090d16]' : 'bg-white'
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Minimal Floating Chart Controls */}
      <div className="absolute bottom-8 right-16 sm:right-20 z-10 flex items-center gap-1">
        <button
          onClick={() => setShowSeparateVolume((v) => !v)}
          title="Toggle separate Volume pane"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${
            showSeparateVolume
              ? isDark
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-medium'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 font-medium'
              : isDark
                ? 'border-slate-800 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                : 'border-[#E5E7EB] bg-white/95 text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          Vol
        </button>
        <button
          onClick={() => setShowVolumeProfile((v) => !v)}
          title="Toggle Visible-Range Volume Profile & VPOC"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${
            showVolumeProfile
              ? isDark
                ? 'border-[#7C74E8]/50 bg-[#7C74E8]/15 text-[#A5B4FC] font-medium'
                : 'border-[#635BDB]/40 bg-[#635BDB]/10 text-[#635BDB] font-medium'
              : isDark
                ? 'border-slate-800 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                : 'border-[#E5E7EB] bg-white/95 text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          VP
        </button>
        <button
          onClick={() => setShowGapMarkers((v) => !v)}
          title="Toggle Missing-Interval Gap Markers"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${
            showGapMarkers
              ? isDark
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 font-medium'
                : 'border-amber-200 bg-amber-50 text-amber-800 font-medium'
              : isDark
                ? 'border-slate-800 bg-slate-900/90 text-slate-400 hover:text-slate-200'
                : 'border-[#E5E7EB] bg-white/95 text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          Gaps
        </button>
        <button
          onClick={() => chartRef.current?.fitContent()}
          title="Reset chart zoom & price scale (Shift+Drag to measure ATR range)"
          className={`rounded border px-2 py-0.5 text-[11px] transition ${
            isDark
              ? 'border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white'
              : 'border-[#E5E7EB] bg-white/95 text-[#6B7280] hover:bg-[#F8FAFC] hover:text-[#111827]'
          }`}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
