'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Trash2 } from 'lucide-react';
import {
  ChartAnnotation,
  DataStatus,
  Interval,
  MarketAnalysis,
} from '@/lib/types';

interface AgentPanelProps {
  symbol: string;
  interval: Interval;
  dataStatus: DataStatus;
  analysis: MarketAnalysis | null;
  annotations: ChartAnnotation[];
  latestTime: number | null;
  theme?: 'light' | 'dark';
  onRefreshAnnotations: () => void;
}

export default function AgentPanel({
  symbol,
  interval,
  dataStatus,
  analysis,
  annotations,
  latestTime,
  theme = 'light',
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
          color: '#089981',
        });
      });

      analysis.levels.resistance.slice(0, 2).forEach((lvl, idx) => {
        payloads.push({
          symbol,
          type: 'horizontal_line',
          price: lvl,
          label: `R${idx + 1}`,
          color: '#f23645',
        });
      });

      if (latestTime) {
        const isBull = analysis.trend.direction === 'bullish';
        payloads.push({
          symbol,
          type: 'marker',
          time: latestTime,
          label: analysis.trend.direction.toUpperCase(),
          color: isBull ? '#089981' : '#d97706',
          side: isBull ? 'belowBar' : 'aboveBar',
          shape: isBull ? 'arrowUp' : 'arrowDown',
        });
      }

      for (const body of payloads) {
        let res = await fetch('/api/ui/annotate', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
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

  const handleClearAnnotations = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const csrfToken = await ensureCsrfToken();
      const res = await fetch(
        `/api/ui/annotate?symbol=${encodeURIComponent(symbol)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'X-CSRF-Token': csrfToken },
        }
      );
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

  const isDark = theme === 'dark';

  return (
    <aside
      className={`flex h-full w-full flex-col md:border-l ${
        isDark
          ? 'border-slate-800 bg-[#0c111d] text-slate-100'
          : 'border-zinc-200 bg-white text-zinc-900'
      }`}
    >
      <div
        className={`flex h-10 shrink-0 items-center justify-between border-b px-3.5 ${
          isDark ? 'border-slate-800' : 'border-zinc-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-tight">
            Agent API
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ${
              isDark
                ? 'bg-slate-800 text-slate-300'
                : 'bg-zinc-100 text-zinc-600'
            }`}
          >
            {dataStatus}
          </span>
        </div>
        <a
          href="/api/agent/openapi.json"
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-1 text-[11px] ${
            isDark
              ? 'text-slate-400 hover:text-white'
              : 'text-zinc-500 hover:text-zinc-900'
          }`}
        >
          OpenAPI <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        <div className="flex gap-1.5">
          <button
            onClick={handleRunAgentAnnotate}
            disabled={busy || !analysis}
            className={`flex-1 rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-40 transition ${
              isDark
                ? 'border-slate-700 bg-slate-100 text-slate-900 hover:bg-white'
                : 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            {busy ? 'Marking...' : 'Mark Levels'}
          </button>
          <button
            onClick={handleClearAnnotations}
            disabled={busy || annotations.length === 0}
            title="Clear UI-owned annotations"
            className={`inline-flex items-center justify-center rounded border px-2.5 py-1.5 disabled:opacity-40 transition ${
              isDark
                ? 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white hover:border-slate-700'
                : 'border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 hover:border-zinc-300'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-500">
            {errorMsg}
          </div>
        )}

        {analysis && (
          <div
            className={`space-y-2.5 border-b pb-3.5 ${
              isDark ? 'border-slate-800/80' : 'border-zinc-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-[11px] font-medium ${
                  isDark ? 'text-slate-400' : 'text-zinc-500'
                }`}
              >
                Market State
              </span>
              <span
                className={`text-[11px] font-mono font-semibold uppercase ${
                  analysis.trend.direction === 'bullish'
                    ? 'text-[#089981]'
                    : analysis.trend.direction === 'bearish'
                      ? 'text-[#f23645]'
                      : 'text-amber-500'
                }`}
              >
                {analysis.trend.strength} {analysis.trend.direction}
              </span>
            </div>

            <div
              className={`grid grid-cols-2 gap-px border rounded overflow-hidden text-[11px] font-mono tabular-nums ${
                isDark
                  ? 'bg-slate-800 border-slate-800'
                  : 'bg-zinc-200 border-zinc-200'
              }`}
            >
              <div className={`p-2 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                <div className="text-[10px] text-zinc-400">RSI (14)</div>
                <div className="font-medium">
                  {analysis.indicators.rsi14.value ?? '—'}
                </div>
              </div>
              <div className={`p-2 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                <div className="text-[10px] text-zinc-400">MACD</div>
                <div className="font-medium truncate">
                  {analysis.indicators.macd.state}
                </div>
              </div>
              <div className={`p-2 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                <div className="text-[10px] text-zinc-400">EMA 20 / 50</div>
                <div className="font-medium">
                  {analysis.indicators.ema20?.toFixed(2) ?? '—'} /{' '}
                  {analysis.indicators.ema50?.toFixed(2) ?? '—'}
                </div>
              </div>
              <div className={`p-2 ${isDark ? 'bg-[#090d16]' : 'bg-white'}`}>
                <div className="text-[10px] text-zinc-400">Vol Ratio</div>
                <div className="font-medium">
                  {analysis.price.volumeRatio !== null
                    ? `${analysis.price.volumeRatio}x`
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        )}

        {analysis && analysis.signals.length > 0 && (
          <div
            className={`space-y-1.5 border-b pb-3.5 ${
              isDark ? 'border-slate-800/80' : 'border-zinc-100'
            }`}
          >
            <div
              className={`text-[11px] font-medium ${
                isDark ? 'text-slate-400' : 'text-zinc-500'
              }`}
            >
              Observed Signals
            </div>
            <ul
              className={`space-y-1 text-xs ${
                isDark ? 'text-slate-300' : 'text-zinc-700'
              }`}
            >
              {analysis.signals.map((sig, i) => (
                <li key={i} className="leading-snug">
                  • {sig}
                </li>
              ))}
            </ul>
            <p className="pt-1 text-[10px] text-zinc-400 leading-snug">
              {analysis.disclaimer}
            </p>
          </div>
        )}

        <div
          className={`space-y-1.5 border-b pb-3.5 ${
            isDark ? 'border-slate-800/80' : 'border-zinc-100'
          }`}
        >
          <div
            className={`text-[11px] font-medium ${
              isDark ? 'text-slate-400' : 'text-zinc-500'
            }`}
          >
            Levels ({annotations.length})
          </div>
          {annotations.length === 0 ? (
            <p className="text-xs text-zinc-400">No active levels.</p>
          ) : (
            <div
              className={`divide-y border rounded ${
                isDark
                  ? 'divide-slate-800 border-slate-800'
                  : 'divide-zinc-100 border-zinc-200'
              }`}
            >
              {annotations.map((ann) => (
                <div
                  key={ann.id}
                  className="flex items-center justify-between px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium">{ann.label}</span>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                    {ann.price !== undefined ? ann.price : 'marker'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-medium ${
                isDark ? 'text-slate-400' : 'text-zinc-500'
              }`}
            >
              Endpoint
            </span>
            <button
              onClick={handleCopyCurl}
              className={`inline-flex items-center gap-1 text-[11px] ${
                isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#089981]" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> Copy cURL
                </>
              )}
            </button>
          </div>
          <code
            className={`block break-all rounded border px-2.5 py-1.5 text-[11px] ${
              isDark
                ? 'border-slate-800 bg-[#090d16] text-slate-200'
                : 'border-zinc-200 bg-zinc-50 text-zinc-800'
            }`}
          >
            GET {agentEndpoint}
          </code>

          <button
            onClick={() => setShowJson((v) => !v)}
            className={`text-[11px] underline ${
              isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {showJson ? 'Hide JSON' : 'View JSON'}
          </button>

          {showJson && analysis && (
            <pre
              className={`max-h-56 overflow-auto rounded border p-2 text-[10px] font-mono ${
                isDark
                  ? 'border-slate-800 bg-[#090d16] text-slate-300'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700'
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
    </aside>
  );
}
