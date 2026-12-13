import { NextRequest, NextResponse } from 'next/server';
import {
  AggregationState,
  applyTickToCandle,
} from '@/lib/candle-aggregator';
import {
  getTimeSeries,
  isDemoModeAllowed,
  MarketFeedError,
  subscribeAnnotations,
} from '@/lib/market-store';
import {
  acquireSseSlot,
  buildCorsHeaders,
  getClientIp,
  jsonError,
} from '@/lib/security';
import { formatZodError, StreamQuerySchema } from '@/lib/validation';
import { isUpstreamWsEnabled, subscribeLiveTicks } from '@/lib/ws-hub';

export async function GET(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req, 'GET, OPTIONS');
  const { searchParams } = new URL(req.url);

  const parsed = StreamQuerySchema.safeParse({
    symbol: searchParams.get('symbol') ?? undefined,
    interval: searchParams.get('interval') ?? undefined,
    sim: searchParams.get('sim') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const { symbol, interval, sim } = parsed.data;
  const simulate = sim === '1' && isDemoModeAllowed();
  const workerUrl = process.env.MARKET_WORKER_URL?.trim();

  const ip = getClientIp(req);
  const slot = acquireSseSlot(ip);
  if (!slot.acquired) {
    return jsonError(
      429,
      'Too many concurrent SSE connections from this client IP',
      corsHeaders
    );
  }

  // Optional split-architecture proxy when running Next.js on serverless + external persistent worker
  if (workerUrl && !simulate) {
    try {
      const target = new URL('/stream', workerUrl);
      target.searchParams.set('symbol', symbol);
      target.searchParams.set('interval', interval);

      const upstream = await fetch(target.toString(), {
        headers: {
          Accept: 'text/event-stream',
          ...(process.env.WORKER_SHARED_SECRET
            ? { Authorization: `Bearer ${process.env.WORKER_SHARED_SECRET}` }
            : {}),
        },
        signal: req.signal,
      });

      if (upstream.ok && upstream.body) {
        const reader = upstream.body.getReader();
        const proxyStream = new ReadableStream({
          async pull(controller) {
            try {
              const { done, value } = await reader.read();
              if (done) {
                slot.release();
                controller.close();
                return;
              }
              controller.enqueue(value);
            } catch {
              slot.release();
              controller.close();
            }
          },
          cancel() {
            slot.release();
            reader.cancel().catch(() => {});
          },
        });

        return new Response(proxyStream, {
          headers: {
            ...corsHeaders,
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          },
        });
      }
    } catch {
      // Fall through cleanly to local WS/SSE handling if worker is unreachable
    }
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      let eventSeq = 0;
      let simTimer: ReturnType<typeof setInterval> | null = null;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let unsubscribeTicks: (() => void) | null = null;
      let unsubscribeAnn: (() => void) | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (simTimer) clearInterval(simTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        unsubscribeTicks?.();
        unsubscribeAnn?.();
        slot.release();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener('abort', cleanup);

      const send = (event: string, data: unknown) => {
        if (closed) return;
        eventSeq += 1;
        try {
          controller.enqueue(
            encoder.encode(
              `id: ${eventSeq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`
            )
          );
        } catch {
          cleanup();
        }
      };

      let aggState: AggregationState = { candle: null };
      let initialSource = 'twelve_data';
      let initialStatus = 'delayed';

      try {
        const initial = await getTimeSeries(symbol, interval, 150);
        initialSource = initial.source;
        initialStatus = initial.dataStatus;
        if (initial.candles.length > 0) {
          aggState = {
            candle: { ...initial.candles[initial.candles.length - 1] },
          };
        }
      } catch (err) {
        const msg =
          err instanceof MarketFeedError
            ? err.message
            : 'Failed to load initial market state';
        send('error', { message: msg, timestamp: new Date().toISOString() });
        cleanup();
        return;
      }

      const wsEnabled = isUpstreamWsEnabled();
      send('connected', {
        symbol,
        interval,
        source: initialSource,
        dataStatus: simulate ? 'simulated' : initialStatus,
        wsEnabled,
        simulated: simulate,
        timestamp: new Date().toISOString(),
      });

      unsubscribeAnn = subscribeAnnotations((evt) => {
        if (evt.symbol === symbol) {
          send('annotation', {
            type: evt.type,
            symbol: evt.symbol,
            id: evt.id,
            annotation: evt.annotation
              ? {
                  id: evt.annotation.id,
                  symbol: evt.annotation.symbol,
                  type: evt.annotation.type,
                  price: evt.annotation.price,
                  time: evt.annotation.time,
                  label: evt.annotation.label,
                  color: evt.annotation.color,
                  side: evt.annotation.side,
                  shape: evt.annotation.shape,
                  author: evt.annotation.author,
                  createdAt: evt.annotation.createdAt,
                }
              : undefined,
          });
        }
      });

      // Subscribe to genuine Twelve Data WebSocket ticks when not in explicit demo simulation
      if (!simulate && wsEnabled) {
        unsubscribeTicks = subscribeLiveTicks(symbol, (tick) => {
          const result = applyTickToCandle(
            aggState,
            {
              price: tick.price,
              timestamp: tick.timestamp,
              dayVolume: tick.dayVolume,
            },
            interval
          );
          if (result.ignored || !result.state.candle) {
            if (result.reason === 'duplicate' || result.reason === 'out_of_order') {
              send('integrity', {
                kind: result.reason,
                symbol,
                message:
                  result.reason === 'duplicate'
                    ? `Server skipped duplicate WS tick (${tick.price})`
                    : `Server rejected out-of-order WS tick (${tick.timestamp})`,
                timestamp: new Date().toISOString(),
              });
            }
            return;
          }
          aggState = result.state;
          send('tick', {
            candle: aggState.candle,
            rolledOver: result.rolledOver,
            simulated: false,
            source: 'twelve_data_ws',
            dataStatus: 'live',
            timestamp: new Date().toISOString(),
          });
        });
      }

      // Explicit Demo Simulation mode (never masquerades as live Twelve Data feed)
      if (simulate) {
        simTimer = setInterval(() => {
          if (closed || !aggState.candle) return;
          const prev = aggState.candle;
          const volatility = prev.close > 1000 ? 0.0005 : 0.00035;
          const delta = (Math.random() - 0.495) * prev.close * volatility;
          const nextClose = Math.max(0.01, prev.close + delta);
          const decimals = prev.close < 10 ? 4 : 2;
          const roundedClose = Number(nextClose.toFixed(decimals));

          aggState = {
            ...aggState,
            candle: {
              ...prev,
              close: roundedClose,
              high: Number(Math.max(prev.high, roundedClose).toFixed(decimals)),
              low: Number(Math.min(prev.low, roundedClose).toFixed(decimals)),
              volume: prev.volume + Math.floor(Math.random() * 1200 + 100),
            },
          };

          send('tick', {
            candle: aggState.candle,
            rolledOver: false,
            simulated: true,
            source: 'demo_simulator',
            dataStatus: 'simulated',
            timestamp: new Date().toISOString(),
          });
        }, 1200);
      }

      heartbeatTimer = setInterval(() => {
        send('heartbeat', {
          symbol,
          interval,
          wsEnabled,
          simulated: simulate,
          timestamp: new Date().toISOString(),
        });
      }, 15_000);
    },
    cancel() {
      slot.release();
    },
  });

  return new Response(stream, {
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(req, 'GET, OPTIONS'),
  });
}
