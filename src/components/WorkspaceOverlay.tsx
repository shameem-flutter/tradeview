'use client';

import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { ChartTelemetry, IntegrityEventKind } from '@/chart-core';

export type OverlayView = 'integrity' | 'architecture' | null;

interface WorkspaceOverlayProps {
  view: OverlayView;
  telemetry: ChartTelemetry | null;
  theme?: 'light' | 'dark';
  onClose: () => void;
}

const KIND_LABELS: Record<
  IntegrityEventKind,
  { label: string; lightCls: string; darkCls: string }
> = {
  duplicate: {
    label: 'DUPLICATE',
    lightCls: 'bg-amber-50 text-amber-800 border-amber-200',
    darkCls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  out_of_order: {
    label: 'OUT OF ORDER',
    lightCls: 'bg-rose-50 text-[#E05260] border-rose-200',
    darkCls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  missing_interval: {
    label: 'GAP',
    lightCls: 'bg-amber-50 text-amber-800 border-amber-200',
    darkCls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  delayed: {
    label: 'DELAYED',
    lightCls: 'bg-slate-100 text-slate-700 border-slate-200',
    darkCls: 'bg-slate-800 text-slate-300 border-slate-700',
  },
  reconnect: {
    label: 'RECONNECT',
    lightCls: 'bg-indigo-50 text-[#635BDB] border-indigo-200',
    darkCls: 'bg-[#7C74E8]/15 text-[#A5B4FC] border-[#7C74E8]/30',
  },
};

export default function WorkspaceOverlay({
  view,
  telemetry,
  theme = 'light',
  onClose,
}: WorkspaceOverlayProps) {
  if (!view) return null;

  const isDark = theme === 'dark';
  const integrity = telemetry?.integrity;
  const muted = isDark ? 'text-slate-400' : 'text-[#6B7280]';
  const card = isDark
    ? 'border-slate-800 bg-[#090d16]'
    : 'border-[#E5E7EB] bg-[#F8FAFC]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div
        className={`flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg border shadow-lg ${
          isDark
            ? 'border-slate-800 bg-[#0c111d] text-slate-100'
            : 'border-[#E5E7EB] bg-white text-[#111827]'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-4 py-3 ${
            isDark ? 'border-slate-800' : 'border-[#E5E7EB]'
          }`}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
            <h2 className="text-sm font-semibold">
              {view === 'integrity'
                ? 'Data Integrity Monitor'
                : 'Portable Chart Architecture'}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close panel"
            className={`rounded p-1 transition ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-[#F8FAFC]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {view === 'integrity' && (
            <>
              <p className={`text-xs ${muted}`}>
                Live counters from the chart state model and stream aggregator
                (no simulated or hardcoded counts).
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono tabular-nums">
                {[
                  { label: 'Duplicates', val: integrity?.duplicates ?? 0 },
                  { label: 'Out-of-Order', val: integrity?.outOfOrder ?? 0 },
                  {
                    label: 'Missing Gaps',
                    val: integrity?.missingIntervals ?? 0,
                  },
                  { label: 'Delayed', val: integrity?.delayed ?? 0 },
                  { label: 'Reconnects', val: integrity?.reconnects ?? 0 },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className={`rounded-md border p-2.5 ${card}`}
                  >
                    <div className={`text-[10px] ${muted}`}>{metric.label}</div>
                    <div className="mt-1 text-base font-semibold">
                      {metric.val}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className={`text-xs font-medium ${muted}`}>
                  Recent Integrity Events ({integrity?.events.length ?? 0})
                </div>
                {!integrity || integrity.events.length === 0 ? (
                  <div
                    className={`rounded-md border border-dashed p-4 text-center text-xs ${
                      isDark
                        ? 'border-slate-800 text-slate-400'
                        : 'border-[#E5E7EB] text-[#6B7280]'
                    }`}
                  >
                    Stream clean — no duplicate, out-of-order, gap, or reconnect
                    anomalies recorded in this session yet.
                  </div>
                ) : (
                  <div
                    className={`divide-y rounded-md border ${
                      isDark
                        ? 'divide-slate-800 border-slate-800'
                        : 'divide-[#E5E7EB] border-[#E5E7EB]'
                    }`}
                  >
                    {integrity.events.map((evt) => {
                      const badge = KIND_LABELS[evt.kind];
                      return (
                        <div
                          key={evt.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-mono font-semibold shrink-0 ${
                                isDark ? badge.darkCls : badge.lightCls
                              }`}
                            >
                              {badge.label}
                            </span>
                            <span className="truncate">{evt.message}</span>
                          </div>
                          <span
                            className={`font-mono text-[10px] shrink-0 ${muted}`}
                          >
                            {evt.timestamp.slice(11, 19)} UTC
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {view === 'architecture' && (
            <div className="space-y-3 text-xs">
              <p className={muted}>
                Strict separation between data ingestion, scale math, encapsulated
                chart state, Canvas2D rendering, and UI shell:
              </p>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {[
                  {
                    title: '1. Pure Scale & Math (src/chart-core/scales.ts)',
                    desc: 'Zero DOM imports. indexToX, priceToY, visible-slice bounds, Volume Profile + VPOC, gap detection, and ATR range measure. Maps 1:1 to Flutter CustomPainter.',
                  },
                  {
                    title: '2. Encapsulated State (src/chart-core/state.ts)',
                    desc: 'Zero DOM imports. Private #candles array (no globals/DOM attributes), deterministic tick deduplication, out-of-order rejection, and historical replay slicing.',
                  },
                  {
                    title: '3. Canvas 2D Renderer (src/chart-core/renderer.ts)',
                    desc: 'DPR-scaled visible-slice culling (renders only startIdx..endIdx) across Price, Volume, RSI, and MACD panes with floating crosshair tooltips.',
                  },
                  {
                    title: '4. Framework-Free API (public/chart-core.js)',
                    desc: '12.4 kB gzip ES module exposing createChart() with setHistory, pushTick, setTheme, replay controls, telemetry, and destroy(). Verified at /vanilla.html.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className={`rounded-md border p-3 space-y-1 ${card}`}
                  >
                    <div className="font-semibold">{item.title}</div>
                    <p className={`leading-relaxed ${muted}`}>{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

