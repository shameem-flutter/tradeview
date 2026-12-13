/**
 * Standalone Persistent Market-Data Worker
 *
 * Used when Next.js is deployed on serverless infrastructure (e.g. Vercel)
 * that cannot hold a long-lived upstream WebSocket to Twelve Data.
 *
 * Deploy this process on Railway, Fly.io, Render, or a VPS, and set:
 *   MARKET_WORKER_URL=https://your-worker-host
 *   WORKER_SHARED_SECRET=<cryptographic-secret>
 * in your Vercel Next.js environment variables.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { applyTickToCandle, AggregationState } from '../src/lib/candle-aggregator';
import { getTimeSeries } from '../src/lib/market-store';
import { getWsHubStatus, subscribeLiveTicks } from '../src/lib/ws-hub';
import { StreamQuerySchema } from '../src/lib/validation';

const PORT = Number(process.env.WORKER_PORT || process.env.PORT || 4001);
const SHARED_SECRET = process.env.WORKER_SHARED_SECRET?.trim() || '';

function verifyWorkerAuth(req: http.IncomingMessage): boolean {
  if (!SHARED_SECRET) return true;
  const auth = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!match) return false;
  const a = crypto.createHash('sha256').update(match[1]).digest();
  const b = crypto.createHash('sha256').update(SHARED_SECRET).digest();
  return crypto.timingSafeEqual(a, b);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        ws: getWsHubStatus(),
        uptimeSec: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      })
    );
    return;
  }

  if (url.pathname === '/stream') {
    if (!verifyWorkerAuth(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    const parsed = StreamQuerySchema.safeParse({
      symbol: url.searchParams.get('symbol') ?? undefined,
      interval: url.searchParams.get('interval') ?? undefined,
      sim: '0',
    });

    if (!parsed.success) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid query parameters' }));
      return;
    }

    const { symbol, interval } = parsed.data;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    let seq = 0;
    let closed = false;
    const writeEvent = (event: string, data: unknown) => {
      if (closed) return;
      seq += 1;
      res.write(`id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let aggState: AggregationState = { candle: null };
    try {
      const initial = await getTimeSeries(symbol, interval, 150);
      if (initial.candles.length > 0) {
        aggState = { candle: { ...initial.candles[initial.candles.length - 1] } };
      }
    } catch {
      // proceed with empty state until first tick arrives
    }

    writeEvent('connected', {
      symbol,
      interval,
      source: 'twelve_data_ws',
      dataStatus: 'live',
      wsEnabled: true,
      simulated: false,
      timestamp: new Date().toISOString(),
    });

    const unsub = subscribeLiveTicks(symbol, (tick) => {
      const result = applyTickToCandle(
        aggState,
        {
          price: tick.price,
          timestamp: tick.timestamp,
          dayVolume: tick.dayVolume,
        },
        interval
      );
      if (result.ignored || !result.state.candle) return;
      aggState = result.state;
      writeEvent('tick', {
        candle: aggState.candle,
        rolledOver: result.rolledOver,
        simulated: false,
        source: 'twelve_data_ws',
        dataStatus: 'live',
        timestamp: new Date().toISOString(),
      });
    });

    const hb = setInterval(() => {
      writeEvent('heartbeat', {
        symbol,
        interval,
        timestamp: new Date().toISOString(),
      });
    }, 15_000);

    req.on('close', () => {
      closed = true;
      clearInterval(hb);
      unsub();
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`[MarketWorker] Listening on port ${PORT}`);
});
