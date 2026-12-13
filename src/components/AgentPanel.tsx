'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Trash2 } from 'lucide-react';
import {
  ChartAnnotation,
  DataStatus,
  Interval,
  MarketAnalysis,
} from '@/lib/types';

export type AgentPanelTab = 'overview' | 'signals' | 'levels' | 'api';

interface AgentPanelProps {
  symbol: string;
  interval: Interval;
  dataStatus: DataStatus;
  analysis: MarketAnalysis | null;
  lastUpdatedAt: string | null;
  annotations: ChartAnnotation[];
  latestTime: number | null;
  theme?: 'light' | 'dark';
  activeTab: AgentPanelTab;
  onTabChange: (tab: AgentPanelTab) => void;
  onRefreshAnnotations: () => void;
}

function classifySignal(text: string): 'bullish' | 'bearish' | 'neutral' {
  const lower = text.toLowerCase();
  if (
    lower.includes('above ema') ||
    lower.includes('bullish') ||
    lower.includes('crossed above') ||
    lower.includes('above upper') ||
    lower.includes('oversold')
  ) {
    if (lower.includes('ema20') && lower.includes('<')) return 'bearish';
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

export default function AgentPanel({
  symbol,
  interval,
  dataStatus,
  analysis,
  lastUpdatedAt,
  annotations,
  latestTime,
  theme = 'light',
  activeTab,
  onTabChange,
  onRefreshAnnotations,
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

  const cardBg = isDark
    ? 'bg-[#090d16] border-slate-800'
    : 'bg-[#F8FAFC] border-[#E5E7EB]';
  const mutedText = isDark ? 'text-slate-400' : 'text-[#6B7280]';
  const primaryText = isDark ? 'text-slate-100' : 'text-[#111827]';

  return (
    <aside
      className={`flex h-full w-full flex-col md:border-l ${
        isDark
          ? 'border-slate-800 bg-[#0c111d] text-slate-100'
          : 'border-[#E5E7EB] bg-white text-[#111827]'
      }`}
    >
      {/* Header + Status */}
      <div
        className={`flex h-10 shrink-0 items-center justify-between border-b px-3 ${
          isDark ? 'border-slate-800' : 'border-[#E5E7EB]'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-tight">
            Agent Inspector
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ${
              dataStatus === 'live'
                ? isDark
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-50 text-[#16A37A]'
                : dataStatus === 'simulated'
                  ? 'bg-amber-50 text-amber-800'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-[#F8FAFC] text-[#6B7280] border border-[#E5E7EB]'
            }`}
          >
            {dataStatus}
          </span>
        </div>
        <span className={`text-[10px] font-mono ${mutedText}`}>
          {lastUpdatedAt ? lastUpdatedAt.slice(11, 19) + ' UTC' : '—'}
        </span>
      </div>

      {/* 4 Structured Tabs */}
      <div
        className={`grid grid-cols-4 border-b px-2 pt-1.5 gap-1 shrink-0 ${
          isDark ? 'border-slate-800 bg-[#0c111d]' : 'border-[#E5E7EB] bg-[#F8FAFC]'
        }`}
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`pb-1.5 text-[11px] font-medium border-b-2 transition ${
                active
                  ? isDark
                    ? 'border-[#7C74E8] text-white'
                    : 'border-[#635BDB] text-[#635BDB]'
                  : isDark
                    ? 'border-transparent text-slate-400 hover:text-slate-200'
                    : 'border-transparent text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {errorMsg && (
          <div className="rounded border border-[#E05260]/40 bg-[#E05260]/10 px-2.5 py-1.5 text-[11px] text-[#E05260]">
            {errorMsg}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <>
            {analysis ? (
              <>
                <div className={`rounded-md border p-3 space-y-2 ${cardBg}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-medium ${mutedText}`}>
                      Market Condition
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-mono font-semibold uppercase ${
                        analysis.trend.direction === 'bullish'
                          ? isDark
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-emerald-50 text-[#16A37A]'
                          : analysis.trend.direction === 'bearish'
                            ? isDark
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-rose-50 text-[#E05260]'
                            : isDark
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {analysis.trend.strength} {analysis.trend.direction}
                    </span>
                  </div>
                  <p className={`text-xs leading-relaxed ${primaryText}`}>
                    {analysis.trend.summary}
                  </p>
                </div>

                <div
                  className={`grid grid-cols-2 gap-px border rounded-md overflow-hidden text-[11px] font-mono tabular-nums ${
                    isDark
                      ? 'bg-slate-800 border-slate-800'
                      : 'bg-[#E5E7EB] border-[#E5E7EB]'
                  }`}
                >
                  <div className={`p-2.5 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                    <div className={`text-[10px] ${mutedText}`}>RSI (14)</div>
                    <div className="font-semibold mt-0.5">
                      {analysis.indicators.rsi14.value ?? '—'}{' '}
                      <span className={`text-[10px] font-normal ${mutedText}`}>
                        ({analysis.indicators.rsi14.zone})
                      </span>
                    </div>
                  </div>
                  <div className={`p-2.5 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                    <div className={`text-[10px] ${mutedText}`}>MACD</div>
                    <div className="font-semibold mt-0.5 truncate">
                      {analysis.indicators.macd.state}
                    </div>
                  </div>
                  <div className={`p-2.5 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                    <div className={`text-[10px] ${mutedText}`}>EMA 20</div>
                    <div className="font-semibold mt-0.5 text-[#2563eb]">
                      {analysis.indicators.ema20?.toFixed(2) ?? '—'}
                    </div>
                  </div>
                  <div className={`p-2.5 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                    <div className={`text-[10px] ${mutedText}`}>EMA 50</div>
                    <div className="font-semibold mt-0.5 text-amber-500">
                      {analysis.indicators.ema50?.toFixed(2) ?? '—'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-medium ${mutedText}`}>
                      Observed Signals ({analysis.signals.length})
                    </span>
                    <button
                      onClick={() => onTabChange('signals')}
                      className={`text-[11px] font-medium ${
                        isDark ? 'text-[#A5B4FC]' : 'text-[#635BDB]'
                      }`}
                    >
                      View all →
                    </button>
                  </div>
                  <ul className="space-y-1 text-xs">
                    {analysis.signals.slice(0, 3).map((sig, i) => (
                      <li
                        key={i}
                        className={`rounded border px-2.5 py-1.5 leading-snug ${cardBg}`}
                      >
                        {sig}
                      </li>
                    ))}
                  </ul>
                  <p className={`pt-1 text-[10px] leading-snug ${mutedText}`}>
                    {analysis.disclaimer}
                  </p>
                </div>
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
                  : 'bg-[#F8FAFC] text-[#6B7280]',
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
                        className={`rounded border px-2.5 py-1.5 text-xs ${cardBg}`}
                      >
                        <div>{sig}</div>
                        <div className={`mt-1 text-[10px] font-mono ${mutedText}`}>
                          Detected{' '}
                          {lastUpdatedAt ? lastUpdatedAt.slice(11, 19) + ' UTC' : 'now'}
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
          <div className="space-y-3.5">
            <div className="flex gap-1.5">
              <button
                onClick={handleRunAgentAnnotate}
                disabled={busy || !analysis}
                className="flex-1 rounded bg-[#635BDB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#534bc9] disabled:opacity-40 transition"
              >
                {busy ? 'Marking...' : 'Visualize Levels on Chart'}
              </button>
              <button
                onClick={handleClearAnnotations}
                disabled={busy || annotations.length === 0}
                title="Clear UI-owned annotations"
                className={`inline-flex items-center justify-center rounded border px-2.5 py-1.5 disabled:opacity-40 transition ${
                  isDark
                    ? 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                    : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {analysis && (
              <div className="grid grid-cols-2 gap-2">
                <div className={`rounded-md border p-2.5 space-y-1.5 ${cardBg}`}>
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
                        <span className="font-medium text-[#16A37A]">{lvl}</span>
                      </button>
                    ))
                  )}
                </div>

                <div className={`rounded-md border p-2.5 space-y-1.5 ${cardBg}`}>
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
                        <span className="font-medium text-[#E05260]">{lvl}</span>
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
                  className={`divide-y rounded border ${
                    isDark
                      ? 'divide-slate-800 border-slate-800'
                      : 'divide-[#E5E7EB] border-[#E5E7EB]'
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
                        {ann.price !== undefined ? ann.price : 'marker'}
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
          <div className="space-y-3">
            <div className={`rounded-md border p-2.5 space-y-2 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-[#635BDB] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white">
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
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    isDark
                      ? 'text-[#A5B4FC] hover:underline'
                      : 'text-[#635BDB] hover:underline'
                  }`}
                >
                  OpenAPI <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className={mutedText}>Status: {dataStatus.toUpperCase()}</span>
                <button
                  onClick={handleCopyCurl}
                  className={`inline-flex items-center gap-1 font-medium ${
                    isDark
                      ? 'text-slate-300 hover:text-white'
                      : 'text-[#111827] hover:text-[#635BDB]'
                  }`}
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
                className={`block break-all rounded border px-2 py-1.5 text-[10px] font-mono ${
                  isDark
                    ? 'border-slate-800 bg-[#0c111d] text-slate-300'
                    : 'border-[#E5E7EB] bg-white text-[#111827]'
                }`}
              >
                {agentEndpoint}
              </code>
            </div>

            <div className={`rounded-md border p-2.5 space-y-1.5 ${cardBg}`}>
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
                className={`text-[11px] font-medium underline ${
                  isDark
                    ? 'text-slate-300 hover:text-white'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {showJson ? 'Hide Response Preview' : 'Show Response Preview'}
              </button>

              {showJson && analysis && (
                <pre
                  className={`max-h-60 overflow-auto rounded border p-2 text-[10px] font-mono ${
                    isDark
                      ? 'border-slate-800 bg-[#090d16] text-slate-300'
                      : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#111827]'
                  }`}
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
