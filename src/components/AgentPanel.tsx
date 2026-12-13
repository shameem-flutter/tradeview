'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Layers,
  List,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  ChartAnnotation,
  DataStatus,
  Interval,
  MarketAnalysis,
} from '@/lib/types';

export type AgentPanelTab = 'overview' | 'signals' | 'levels' | 'api';

export interface WindowReturnMetric {
  label: string;
  pct: number | null;
}

interface AgentPanelProps {
  symbol: string;
  interval: Interval;
  dataStatus: DataStatus;
  analysis: MarketAnalysis | null;
  windowReturns: WindowReturnMetric[];
  lastUpdatedAt: string | null;
  annotations: ChartAnnotation[];
  latestTime: number | null;
  theme?: 'light' | 'dark';
  activeTab: AgentPanelTab;
  onTabChange: (tab: AgentPanelTab) => void;
  onRefreshAnnotations: () => void;
  onCloseMobile?: () => void;
}

function classifySignal(text: string): 'bullish' | 'bearish' | 'neutral' {
  const lower = text.toLowerCase();
  if (lower.includes('<') && lower.includes('ema20')) return 'bearish';
  if (
    lower.includes('above ema') ||
    lower.includes('bullish') ||
    lower.includes('crossed above') ||
    lower.includes('above upper') ||
    lower.includes('oversold')
  ) {
    return 'bullish';
  }
  if (
    lower.includes('below ema') ||
    lower.includes('bearish') ||
    lower.includes('crossed below') ||
    lower.includes('below lower') ||
    lower.includes('overbought')
  ) {
    return 'bearish';
  }
  return 'neutral';
}

function computeAlignmentScore(analysis: MarketAnalysis): number {
  let score = 50;
  const { price, indicators, trend } = analysis;
  if (indicators.ema20 !== null) {
    score += price.current > indicators.ema20 ? 12 : -12;
  }
  if (indicators.ema20 !== null && indicators.ema50 !== null) {
    score += indicators.ema20 > indicators.ema50 ? 12 : -12;
  }
  if (indicators.macd.state === 'bullish_crossover') score += 14;
  else if (indicators.macd.state === 'bearish_crossover') score -= 14;
  else if (indicators.macd.state === 'bullish') score += 6;
  else if (indicators.macd.state === 'bearish') score -= 6;

  if (trend.direction === 'neutral') {
    return Math.max(45, Math.min(65, 50 + Math.round(Math.abs(score - 50) * 0.4)));
  }
  return Math.max(50, Math.min(94, Math.round(50 + Math.abs(score - 50))));
}

function fmtPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val < 10
    ? val.toFixed(4)
    : val.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

export default function AgentPanel({
  symbol,
  interval,
  dataStatus,
  analysis,
  windowReturns,
  lastUpdatedAt,
  annotations,
  latestTime,
  theme = 'light',
  activeTab,
  onTabChange,
  onRefreshAnnotations,
  onCloseMobile,
}: AgentPanelProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const csrfRef = useRef<string | null>(null);

  const agentEndpoint = `/api/agent/chart?symbol=${encodeURIComponent(symbol)}&interval=${interval}`;

  const ensureCsrfToken = useCallback(async (): Promise<string> => {
    if (csrfRef.current) return csrfRef.current;
    const res = await fetch('/api/ui/session', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) throw new Error('Unable to initialize UI session');
    const json = (await res.json()) as { csrfToken: string };
    csrfRef.current = json.csrfToken;
    return json.csrfToken;
  }, []);

  useEffect(() => {
    ensureCsrfToken().catch(() => {});
  }, [ensureCsrfToken]);

  const handleCopyCurl = async () => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const cmd = `curl -H "Authorization: Bearer YOUR_AGENT_API_KEY" "${origin}${agentEndpoint}"`;
    await navigator.clipboard.writeText(cmd);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const postUiAnnotation = async (
    body: Record<string, unknown>,
    token: string
  ) => {
    let res = await fetch('/api/ui/annotate', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
      },
      body: JSON.stringify(body),
    });
    if (res.status === 403) {
      csrfRef.current = null;
      const freshToken = await ensureCsrfToken();
      res = await fetch('/api/ui/annotate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': freshToken,
        },
        body: JSON.stringify(body),
      });
    }
    return res;
  };

  const handleRunAgentAnnotate = async () => {
    if (!analysis) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const csrfToken = await ensureCsrfToken();
      const payloads: Record<string, unknown>[] = [];

      analysis.levels.support.slice(0, 2).forEach((lvl, idx) => {
        payloads.push({
          symbol,
          type: 'horizontal_line',
          price: lvl,
          label: `S${idx + 1}`,
          color: '#16A37A',
        });
      });

      analysis.levels.resistance.slice(0, 2).forEach((lvl, idx) => {
        payloads.push({
          symbol,
          type: 'horizontal_line',
          price: lvl,
          label: `R${idx + 1}`,
          color: '#E05260',
        });
      });

      if (latestTime) {
        const isBull = analysis.trend.direction === 'bullish';
        payloads.push({
          symbol,
          type: 'marker',
          time: latestTime,
          label: analysis.trend.direction.toUpperCase(),
          color: isBull ? '#16A37A' : '#d97706',
          side: isBull ? 'belowBar' : 'aboveBar',
          shape: isBull ? 'arrowUp' : 'arrowDown',
        });
      }

      for (const body of payloads) {
        const res = await postUiAnnotation(body, csrfToken);
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          setErrorMsg(errJson.error || `Request failed (${res.status})`);
          break;
        }
      }

      onRefreshAnnotations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to mark levels');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkSingleLevel = async (
    price: number,
    label: string,
    color: string
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const csrfToken = await ensureCsrfToken();
      const res = await postUiAnnotation(
        { symbol, type: 'horizontal_line', price, label, color },
        csrfToken
      );
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setErrorMsg(errJson.error || `Request failed (${res.status})`);
      }
      onRefreshAnnotations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to mark level');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAnnotations = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      let csrfToken = await ensureCsrfToken();
      let res = await fetch(
        `/api/ui/annotate?symbol=${encodeURIComponent(symbol)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'X-CSRF-Token': csrfToken },
        }
      );
      if (res.status === 403) {
        csrfRef.current = null;
        csrfToken = await ensureCsrfToken();
        res = await fetch(
          `/api/ui/annotate?symbol=${encodeURIComponent(symbol)}`,
          {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: { 'X-CSRF-Token': csrfToken },
          }
        );
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setErrorMsg(errJson.error || `Clear failed (${res.status})`);
      }
      onRefreshAnnotations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clear levels');
    } finally {
      setBusy(false);
    }
  };

  const categorizedSignals = useMemo(() => {
    const raw = analysis?.signals ?? [];
    const bullish: string[] = [];
    const bearish: string[] = [];
    const neutral: string[] = [];
    for (const s of raw) {
      const cat = classifySignal(s);
      if (cat === 'bullish') bullish.push(s);
      else if (cat === 'bearish') bearish.push(s);
      else neutral.push(s);
    }
    return { bullish, bearish, neutral };
  }, [analysis]);

  const isDark = theme === 'dark';
  const tabs: { id: AgentPanelTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'signals', label: 'Signals' },
    { id: 'levels', label: 'Levels' },
    { id: 'api', label: 'API' },
  ];

  const panelBg = isDark
    ? 'border-slate-800 bg-[#0c111d] text-slate-100'
    : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]';
  const cardBg = isDark
    ? 'bg-[#111827]/90 border-slate-800/90'
    : 'bg-white border-[#E5E7EB]';
  const mutedText = isDark ? 'text-slate-400' : 'text-[#6B7280]';

  const alignmentScore = analysis ? computeAlignmentScore(analysis) : 50;
  const s1 = analysis?.levels.support[0] ?? analysis?.levels.periodLow ?? null;
  const s2 = analysis?.levels.support[1] ?? null;
  const r1 = analysis?.levels.resistance[0] ?? analysis?.levels.periodHigh ?? null;
  const r2 = analysis?.levels.resistance[1] ?? null;

  const isAboveEma20 =
    analysis && analysis.indicators.ema20 !== null
      ? analysis.price.current >= analysis.indicators.ema20
      : null;
  const isAboveEma50 =
    analysis && analysis.indicators.ema50 !== null
      ? analysis.price.current >= analysis.indicators.ema50
      : null;

  return (
    <aside className={`flex h-full w-full flex-col md:border-l ${panelBg}`}>
      {/* Pill Tab Header */}
      <div
        className={`flex items-center justify-between gap-2 border-b px-2.5 py-2 shrink-0 ${
          isDark ? 'border-slate-800' : 'border-[#E5E7EB] bg-white'
        }`}
      >
        <div
          className={`grid flex-1 grid-cols-4 gap-1 rounded-lg p-0.5 ${
            isDark ? 'bg-[#090d16]' : 'bg-[#F8FAFC] border border-[#E5E7EB]'
          }`}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`rounded-md py-1 text-[11px] font-medium transition ${
                  active
                    ? isDark
                      ? 'bg-slate-100 text-slate-900 shadow-xs'
                      : 'bg-[#111827] text-white shadow-xs'
                    : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            aria-label="Collapse agent sheet"
            className={`md:hidden rounded border px-2 py-1 text-[11px] font-medium ${
              isDark
                ? 'border-slate-700 text-slate-300'
                : 'border-[#E5E7EB] text-[#6B7280]'
            }`}
          >
            Done
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {errorMsg && (
          <div className="rounded-lg border border-[#E05260]/40 bg-[#E05260]/10 px-2.5 py-1.5 text-[11px] text-[#E05260]">
            {errorMsg}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <>
            {analysis ? (
              <>
                {/* 1. Top Mark Levels + Support & Resistance Card */}
                <div className={`rounded-xl border p-2.5 space-y-2 ${cardBg}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Layers className={`h-3.5 w-3.5 ${mutedText}`} />
                      <span className="text-xs font-semibold">
                        Support &amp; Resistance
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={handleRunAgentAnnotate}
                        disabled={busy}
                        className={`rounded px-2.5 py-1 text-[11px] font-medium disabled:opacity-40 transition ${
                          isDark
                            ? 'bg-slate-100 text-slate-900 hover:bg-white'
                            : 'bg-[#111827] text-white hover:bg-black'
                        }`}
                      >
                        {busy ? 'Marking...' : 'Mark Levels'}
                      </button>
                      <button
                        onClick={handleClearAnnotations}
                        disabled={busy || annotations.length === 0}
                        title="Clear UI-owned annotations"
                        className={`inline-flex items-center justify-center rounded border p-1 disabled:opacity-40 transition ${
                          isDark
                            ? 'border-slate-700 text-slate-400 hover:text-white'
                            : 'border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div
                    className={`grid grid-cols-2 gap-2 divide-x text-[11px] font-mono tabular-nums ${
                      isDark ? 'divide-slate-800' : 'divide-[#E5E7EB]'
                    }`}
                  >
                    <div className="space-y-1 pr-2">
                      <button
                        onClick={() =>
                          s1 && handleMarkSingleLevel(s1, 'S1', '#16A37A')
                        }
                        disabled={!s1 || busy}
                        className="flex w-full items-center justify-between hover:underline disabled:opacity-50"
                      >
                        <span className={mutedText}>S1</span>
                        <span className="font-semibold text-[#16A37A]">
                          {fmtPrice(s1)}
                        </span>
                      </button>
                      <button
                        onClick={() =>
                          s2 && handleMarkSingleLevel(s2, 'S2', '#16A37A')
                        }
                        disabled={!s2 || busy}
                        className="flex w-full items-center justify-between hover:underline disabled:opacity-50"
                      >
                        <span className={mutedText}>S2</span>
                        <span>{fmtPrice(s2)}</span>
                      </button>
                    </div>

                    <div className="space-y-1 pl-2">
                      <button
                        onClick={() =>
                          r1 && handleMarkSingleLevel(r1, 'R1', '#E05260')
                        }
                        disabled={!r1 || busy}
                        className="flex w-full items-center justify-between hover:underline disabled:opacity-50"
                      >
                        <span className={mutedText}>R1</span>
                        <span className="font-semibold text-[#E05260]">
                          {fmtPrice(r1)}
                        </span>
                      </button>
                      <button
                        onClick={() =>
                          r2 && handleMarkSingleLevel(r2, 'R2', '#E05260')
                        }
                        disabled={!r2 || busy}
                        className="flex w-full items-center justify-between hover:underline disabled:opacity-50"
                      >
                        <span className={mutedText}>R2</span>
                        <span>{fmtPrice(r2)}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 2. Market Sentiment + Alignment Score */}
                <div
                  className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${cardBg}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                        isDark
                          ? 'border-slate-700 bg-slate-800 text-slate-200'
                          : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]'
                      }`}
                    >
                      <Activity className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className={`text-[10px] ${mutedText}`}>
                        Market Sentiment
                      </div>
                      <div className="text-sm font-semibold capitalize truncate">
                        {analysis.trend.direction}
                      </div>
                    </div>
                  </div>

                  <div className="w-24 shrink-0">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={mutedText}>Alignment</span>
                      <span className="font-mono font-semibold">
                        {alignmentScore}%
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${
                        isDark ? 'bg-slate-800' : 'bg-[#E5E7EB]'
                      }`}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${alignmentScore}%`,
                          backgroundColor:
                            analysis.trend.direction === 'bearish'
                              ? '#E05260'
                              : '#16A37A',
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* 3. 3-Column Metrics Row: RSI | EMA 20 | EMA 50 */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className={`rounded-xl border p-2 ${cardBg}`}>
                    <div className={`text-[10px] ${mutedText}`}>RSI (14)</div>
                    <div className="mt-1 text-sm font-mono font-semibold tabular-nums">
                      {analysis.indicators.rsi14.value?.toFixed(2) ?? '—'}
                    </div>
                    <span
                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-medium capitalize ${
                        isDark
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-[#F8FAFC] text-[#6B7280] border border-[#E5E7EB]'
                      }`}
                    >
                      {analysis.indicators.rsi14.zone}
                    </span>
                  </div>

                  <div className={`rounded-xl border p-2 ${cardBg}`}>
                    <div className={`text-[10px] ${mutedText}`}>EMA 20</div>
                    <div className="mt-1 text-xs font-mono font-semibold tabular-nums truncate">
                      {fmtPrice(analysis.indicators.ema20)}
                    </div>
                    {isAboveEma20 !== null && (
                      <div
                        className={`mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium ${
                          isAboveEma20 ? 'text-[#16A37A]' : 'text-[#E05260]'
                        }`}
                      >
                        {isAboveEma20 ? (
                          <>
                            <ArrowUp className="h-2.5 w-2.5" /> Above
                          </>
                        ) : (
                          <>
                            <ArrowDown className="h-2.5 w-2.5" /> Below
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={`rounded-xl border p-2 ${cardBg}`}>
                    <div className={`text-[10px] ${mutedText}`}>EMA 50</div>
                    <div className="mt-1 text-xs font-mono font-semibold tabular-nums truncate">
                      {fmtPrice(analysis.indicators.ema50)}
                    </div>
                    {isAboveEma50 !== null && (
                      <div
                        className={`mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium ${
                          isAboveEma50 ? 'text-[#16A37A]' : 'text-[#E05260]'
                        }`}
                      >
                        {isAboveEma50 ? (
                          <>
                            <ArrowUp className="h-2.5 w-2.5" /> Above
                          </>
                        ) : (
                          <>
                            <ArrowDown className="h-2.5 w-2.5" /> Below
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Observed Signals Card */}
                <div className={`rounded-xl border p-2.5 space-y-2 ${cardBg}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <List className={`h-3.5 w-3.5 ${mutedText}`} />
                      <span className="text-xs font-semibold">
                        Observed Signals
                      </span>
                    </div>
                    <button
                      onClick={() => onTabChange('signals')}
                      className={`text-[10px] font-medium hover:underline ${
                        isDark ? 'text-slate-300' : 'text-[#111827]'
                      }`}
                    >
                      All ({analysis.signals.length})
                    </button>
                  </div>
                  <ul className="space-y-1.5 text-[11px]">
                    {analysis.signals.slice(0, 3).map((sig, i) => {
                      const cat = classifySignal(sig);
                      const dotCls =
                        cat === 'bullish'
                          ? 'bg-[#16A37A]'
                          : cat === 'bearish'
                            ? 'bg-[#E05260]'
                            : 'bg-slate-400';
                      return (
                        <li
                          key={i}
                          className="flex items-start gap-2 leading-snug"
                        >
                          <span
                            className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dotCls}`}
                          />
                          <span className={isDark ? 'text-slate-300' : 'text-[#111827]'}>
                            {sig}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* 5. Technical Context Card */}
                <div className={`rounded-xl border p-2.5 space-y-2 ${cardBg}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Zap className={`h-3.5 w-3.5 ${mutedText}`} />
                      <span className="text-xs font-semibold">
                        Technical Context
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                          isDark
                            ? 'bg-slate-800 text-slate-300'
                            : 'bg-[#F8FAFC] text-[#111827] border border-[#E5E7EB]'
                        }`}
                      >
                        {dataStatus}
                      </span>
                    </div>
                    <Sparkles className={`h-3.5 w-3.5 ${mutedText}`} />
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className={mutedText}>Short-term bias</span>
                      <span className="font-medium capitalize">
                        {analysis.trend.strength} {analysis.trend.direction}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className={mutedText}>MACD state</span>
                      <span className="font-mono">
                        {analysis.indicators.macd.state}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className={mutedText}>Key zone</span>
                      <span className="font-mono tabular-nums">
                        {fmtPrice(s1)} – {fmtPrice(r1)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 6. 4-Column Window Returns Strip (real computed deltas) */}
                <div className="grid grid-cols-4 gap-1.5">
                  {windowReturns.map((w) => {
                    const isPos = w.pct !== null && w.pct >= 0;
                    return (
                      <div
                        key={w.label}
                        className={`rounded-xl border px-1.5 py-2 text-center ${cardBg}`}
                      >
                        <div className={`text-[10px] ${mutedText}`}>
                          {w.label}
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] font-mono font-semibold tabular-nums ${
                            w.pct === null
                              ? mutedText
                              : isPos
                                ? 'text-[#16A37A]'
                                : 'text-[#E05260]'
                          }`}
                        >
                          {w.pct === null
                            ? '—'
                            : `${isPos ? '+' : ''}${w.pct.toFixed(2)}%`}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <p className={`text-[10px] leading-snug ${mutedText}`}>
                  {analysis.disclaimer}
                </p>
              </>
            ) : (
              <p className={`text-xs ${mutedText}`}>
                Waiting for candle data...
              </p>
            )}
          </>
        )}

        {/* SIGNALS TAB */}
        {activeTab === 'signals' && (
          <div className="space-y-3">
            {[
              {
                title: 'Bullish Signals',
                items: categorizedSignals.bullish,
                badge: isDark
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-50 text-[#16A37A]',
              },
              {
                title: 'Bearish Signals',
                items: categorizedSignals.bearish,
                badge: isDark
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-rose-50 text-[#E05260]',
              },
              {
                title: 'Neutral / Context',
                items: categorizedSignals.neutral,
                badge: isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white text-[#6B7280] border border-[#E5E7EB]',
              },
            ].map((group) => (
              <div key={group.title} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-medium ${mutedText}`}>
                    {group.title}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${group.badge}`}
                  >
                    {group.items.length}
                  </span>
                </div>
                {group.items.length === 0 ? (
                  <p className={`text-[11px] ${mutedText}`}>None detected.</p>
                ) : (
                  <ul className="space-y-1">
                    {group.items.map((sig, idx) => (
                      <li
                        key={idx}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs ${cardBg}`}
                      >
                        <div>{sig}</div>
                        <div className={`mt-1 text-[10px] font-mono ${mutedText}`}>
                          Detected{' '}
                          {lastUpdatedAt
                            ? lastUpdatedAt.slice(11, 19) + ' UTC'
                            : 'now'}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}

        {/* LEVELS TAB */}
        {activeTab === 'levels' && (
          <div className="space-y-3">
            <div className="flex gap-1.5">
              <button
                onClick={handleRunAgentAnnotate}
                disabled={busy || !analysis}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 transition ${
                  isDark
                    ? 'bg-slate-100 text-slate-900 hover:bg-white'
                    : 'bg-[#111827] text-white hover:bg-black'
                }`}
              >
                {busy ? 'Marking...' : 'Visualize Levels on Chart'}
              </button>
              <button
                onClick={handleClearAnnotations}
                disabled={busy || annotations.length === 0}
                title="Clear UI-owned annotations"
                className={`inline-flex items-center justify-center rounded-lg border px-2.5 py-1.5 disabled:opacity-40 transition ${cardBg}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {analysis && (
              <div className="grid grid-cols-2 gap-2">
                <div className={`rounded-xl border p-2.5 space-y-1.5 ${cardBg}`}>
                  <div className="text-[10px] font-semibold uppercase text-[#16A37A]">
                    Support
                  </div>
                  {analysis.levels.support.length === 0 ? (
                    <div className={`text-[11px] ${mutedText}`}>None</div>
                  ) : (
                    analysis.levels.support.map((lvl, idx) => (
                      <button
                        key={lvl}
                        onClick={() =>
                          handleMarkSingleLevel(lvl, `S${idx + 1}`, '#16A37A')
                        }
                        className="flex w-full items-center justify-between text-xs font-mono tabular-nums hover:underline"
                      >
                        <span className={mutedText}>S{idx + 1}</span>
                        <span className="font-medium text-[#16A37A]">
                          {fmtPrice(lvl)}
                        </span>
                      </button>
                    ))
                  )}
                </div>

                <div className={`rounded-xl border p-2.5 space-y-1.5 ${cardBg}`}>
                  <div className="text-[10px] font-semibold uppercase text-[#E05260]">
                    Resistance
                  </div>
                  {analysis.levels.resistance.length === 0 ? (
                    <div className={`text-[11px] ${mutedText}`}>None</div>
                  ) : (
                    analysis.levels.resistance.map((lvl, idx) => (
                      <button
                        key={lvl}
                        onClick={() =>
                          handleMarkSingleLevel(lvl, `R${idx + 1}`, '#E05260')
                        }
                        className="flex w-full items-center justify-between text-xs font-mono tabular-nums hover:underline"
                      >
                        <span className={mutedText}>R{idx + 1}</span>
                        <span className="font-medium text-[#E05260]">
                          {fmtPrice(lvl)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className={`text-[11px] font-medium ${mutedText}`}>
                Active Chart Annotations ({annotations.length})
              </div>
              {annotations.length === 0 ? (
                <p className={`text-xs ${mutedText}`}>No active levels.</p>
              ) : (
                <div
                  className={`divide-y rounded-xl border ${
                    isDark
                      ? 'divide-slate-800 border-slate-800 bg-[#111827]/90'
                      : 'divide-[#E5E7EB] border-[#E5E7EB] bg-white'
                  }`}
                >
                  {annotations.map((ann) => (
                    <div
                      key={ann.id}
                      className="flex items-center justify-between px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: ann.color }}
                        />
                        <span className="font-medium">{ann.label}</span>
                      </div>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${mutedText}`}
                      >
                        {ann.price !== undefined ? fmtPrice(ann.price) : 'marker'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* API TAB */}
        {activeTab === 'api' && (
          <div className="space-y-2.5">
            <div className={`rounded-xl border p-2.5 space-y-2 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold ${
                      isDark
                        ? 'bg-slate-100 text-slate-900'
                        : 'bg-[#111827] text-white'
                    }`}
                  >
                    GET
                  </span>
                  <span className="text-[11px] font-mono font-medium">
                    /api/agent/chart
                  </span>
                </div>
                <a
                  href="/api/agent/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1 text-[11px] hover:underline ${
                    isDark ? 'text-slate-300' : 'text-[#111827]'
                  }`}
                >
                  OpenAPI <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className={mutedText}>Status: {dataStatus.toUpperCase()}</span>
                <button
                  onClick={handleCopyCurl}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#16A37A]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy cURL
                    </>
                  )}
                </button>
              </div>

              <code
                className={`block break-all rounded-lg border px-2 py-1.5 text-[10px] font-mono ${
                  isDark
                    ? 'border-slate-800 bg-[#090d16] text-slate-300'
                    : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]'
                }`}
              >
                {agentEndpoint}
              </code>
            </div>

            <div className={`rounded-xl border p-2.5 space-y-1.5 ${cardBg}`}>
              <div className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                Query Parameters
              </div>
              <div className="space-y-1 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span>symbol</span>
                  <span className={mutedText}>{symbol}</span>
                </div>
                <div className="flex justify-between">
                  <span>interval</span>
                  <span className={mutedText}>{interval}</span>
                </div>
                <div className="flex justify-between">
                  <span>limit</span>
                  <span className={mutedText}>20 (1–100)</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <button
                onClick={() => setShowJson((v) => !v)}
                className={`text-[11px] font-medium underline ${mutedText}`}
              >
                {showJson ? 'Hide Response Preview' : 'Show Response Preview'}
              </button>

              {showJson && analysis && (
                <pre
                  className={`max-h-60 overflow-auto rounded-xl border p-2 text-[10px] font-mono ${cardBg}`}
                >
                  {JSON.stringify(
                    { symbol, interval, data_status: dataStatus, analysis },
                    null,
                    2
                  )}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
