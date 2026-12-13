'use client';

import React from 'react';
import { History, Pause, Play, Square } from 'lucide-react';
import { ReplayState } from '@/chart-core';

interface ReplayBarProps {
  replayState: ReplayState;
  playing: boolean;
  speed: number;
  theme?: 'light' | 'dark';
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (index: number) => void;
  onSpeedChange: (speed: number) => void;
}

const SPEEDS = [0.5, 1, 2, 5];

export default function ReplayBar({
  replayState,
  playing,
  speed,
  theme = 'light',
  onTogglePlay,
  onStop,
  onSeek,
  onSpeedChange,
}: ReplayBarProps) {
  const isDark = theme === 'dark';

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-xs ${
        isDark
          ? 'border-slate-800 bg-[#0c111d] text-slate-200'
          : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]'
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
            isDark
              ? 'bg-slate-800 text-slate-200'
              : 'bg-[#111827]/10 text-[#111827]'
          }`}
        >
          <History className="h-3 w-3" />
          Replay
        </span>

        <button
          onClick={onTogglePlay}
          title={playing ? 'Pause replay' : 'Play replay'}
          className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition ${
            isDark
              ? 'bg-slate-100 text-slate-900 hover:bg-white'
              : 'bg-[#111827] text-white hover:bg-black'
          }`}
        >
          {playing ? (
            <>
              <Pause className="h-3 w-3" /> Pause
            </>
          ) : (
            <>
              <Play className="h-3 w-3" /> Play
            </>
          )}
        </button>

        <button
          onClick={onStop}
          title="Stop replay and return to live feed"
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
              : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Square className="h-3 w-3" /> Stop
        </button>

        <div
          className={`flex items-center rounded border p-0.5 ${
            isDark
              ? 'border-slate-800 bg-[#090d16]'
              : 'border-[#E5E7EB] bg-white'
          }`}
        >
          {SPEEDS.map((s) => (
            <button
              key={s}
              onClick={() => onSpeedChange(s)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-mono transition ${
                speed === s
                  ? isDark
                    ? 'bg-slate-100 text-slate-900 font-semibold'
                    : 'bg-[#111827] text-white font-semibold'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-1 items-center gap-3 min-w-[200px] max-w-xl">
        <input
          type="range"
          min={1}
          max={Math.max(1, replayState.total - 1)}
          value={Math.max(1, replayState.index)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Replay timeline scrubber"
          className="h-1.5 flex-1 cursor-pointer accent-[#111827]"
        />
        <span
          className={`font-mono text-[11px] tabular-nums shrink-0 ${
            isDark ? 'text-slate-400' : 'text-[#6B7280]'
          }`}
        >
          {replayState.currentDatetime ?? '—'} ({replayState.index + 1}/
          {replayState.total})
        </span>
      </div>
    </div>
  );
}

