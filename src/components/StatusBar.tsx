'use client';

import React from 'react';
import { ChartTelemetry } from '@/chart-core';
import { DataStatus } from '@/lib/types';

interface StatusBarProps {
  telemetry: ChartTelemetry | null;
  sseConnected: boolean;
  simLive: boolean;
  dataStatus: DataStatus;
  theme?: 'light' | 'dark';
}

export default function StatusBar({
  telemetry,
  sseConnected,
  simLive,
  dataStatus,
  theme = 'light',
}: StatusBarProps) {
  const isDark = theme === 'dark';
  const muted = isDark ? 'text-slate-400' : 'text-[#6B7280]';
  const valCls = isDark ? 'text-slate-200' : 'text-[#111827]';

  const lastUpdate = telemetry?.lastEventAt
    ? `${telemetry.lastEventAt.slice(11, 19)} UTC`
    : '—';

  return (
    <footer
      className={`flex h-7 shrink-0 items-center justify-between gap-3 border-t px-3 text-[11px] font-mono tabular-nums overflow-x-auto ${
        isDark
          ? 'border-slate-800 bg-[#0c111d] text-slate-300'
          : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]'
      }`}
    >
      <div className="flex items-center gap-3 shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#16A37A]" />
          <span className={muted}>Engine:</span>
          <span className={valCls}>Canvas2D</span>
        </span>

        <span className="inline-flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              simLive
                ? 'bg-amber-500'
                : sseConnected
                  ? 'bg-[#16A37A]'
                  : 'bg-rose-500'
            }`}
          />
          <span className={muted}>Feed:</span>
          <span className={valCls}>
            {simLive
              ? 'Demo Mode (Simulated)'
              : sseConnected
                ? `SSE (${dataStatus})`
                : 'Reconnecting'}
          </span>
        </span>

        <span className="hidden sm:inline">
          <span className={muted}>Events/s: </span>
          <span className={valCls}>
            {telemetry ? telemetry.eventsPerSec.toFixed(1) : '0.0'}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span>
          <span className={muted}>FPS: </span>
          <span className={valCls}>{telemetry ? telemetry.fps : 0}</span>
        </span>

        <span className="hidden sm:inline">
          <span className={muted}>Heap: </span>
          <span className={valCls}>
            {telemetry?.memoryMb !== null && telemetry?.memoryMb !== undefined
              ? `${telemetry.memoryMb} MB`
              : 'N/A'}
          </span>
        </span>

        <span>
          <span className={muted}>Updated: </span>
          <span className={valCls}>{lastUpdate}</span>
        </span>
      </div>
    </footer>
  );
}

