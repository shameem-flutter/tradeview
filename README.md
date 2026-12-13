# Market Terminal

A hardened real-time financial charting application built for **both human traders and AI agents**, powered by Next.js 16, TradingView `lightweight-charts` v5, and the Twelve Data API.

---

## Key Features

- **Hardware-Accelerated Charting:** `lightweight-charts` v5 candlestick + volume histogram with incremental `series.update()` tick streaming, `requestAnimationFrame` coalescing, direct DOM ref OHLCV HUD updates, and incremental historical scroll loading.
- **Technical Indicators (Shared Frontend/Backend):** EMA (20, 50), SMA (20), Bollinger Bands (20, 2 population std dev), UTC session-reset VWAP, Wilder RSI (14), and MACD (12, 26, 9).
- **Genuine Twelve Data WebSocket + SSE:** Persistent WebSocket hub (`wss://ws.twelvedata.com/v1/quotes/price`) with ref-counted symbol subscriptions, 10s heartbeats, stale connection watchdog, exponential backoff with jitter, and pure tick-to-candle aggregation.
- **Explicit Demo Mode Separation:** Simulated ticks are off by default (`Live` uses genuine Twelve Data WebSocket when running in a persistent Node host). If toggled (`Demo Sim`), the UI and API explicitly label all simulated prices as `DEMO MODE` / `simulated`.
- **Hardened AI Agent API:** Bearer-token authentication, per-identity annotation ownership, Zod strict schema validation, payload size limits, rate limiting, CSRF-protected UI actions, and OpenAPI 3.1 discovery.

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── agent/
│   │   │   ├── annotate/route.ts      # Bearer-authenticated POST/DELETE + public GET
│   │   │   ├── chart/route.ts         # Semantic market state & indicator readout
│   │   │   └── openapi.json/route.ts  # OpenAPI 3.1 specification
│   │   ├── health/route.ts            # Service health & ingestion mode check
│   │   ├── market/
│   │   │   ├── history/route.ts       # Normalized UTC OHLCV history (Zod + rate limit)
│   │   │   └── stream/route.ts        # SSE stream (WS ticks, heartbeats, annotations)
│   │   └── ui/
│   │       ├── annotate/route.ts      # CSRF-protected UI level marking
│   │       └── session/route.ts       # HttpOnly SameSite=Strict session & CSRF token
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── AgentPanel.tsx
│   └── TradingChart.tsx
└── lib/
    ├── candle-aggregator.ts           # Pure interval alignment & tick aggregation
    ├── indicators.ts                  # Shared indicator math & semantic analyzer
    ├── market-store.ts                # Bounded LRU/TTL cache, dedup, annotation ownership
    ├── security.ts                    # Bearer auth, CSRF, rate limiter, CORS, redaction
    ├── types.ts
    ├── validation.ts                  # Zod schemas & payload byte limits
    └── ws-hub.ts                      # Twelve Data WebSocket client with backoff
worker/
└── market-worker.ts                   # Optional standalone persistent WS/SSE worker
tests/
├── frontend.test.tsx
├── indicators.test.ts
├── market-data.test.ts
└── security.test.ts
```

---

## Local Setup & Commands

1. Copy `.env.example` to `.env.local` and set secrets:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Populate `TWELVEDATA_API_KEY`, `AGENT_API_KEY`, `ADMIN_API_KEY`, and `SESSION_SECRET`.
2. Install dependencies & run checks:
   ```bash
   npm install
   npm run lint
   npm test
   npm run build
   npm run start
   ```

---

## Production Deployment

### Option A: Single Persistent Node Host (Recommended for Live WebSocket)
Deploy to **Railway**, **Fly.io**, or **Render** (`npm run build && npm run start`).
- Maintains the persistent Twelve Data WebSocket connection (`src/lib/ws-hub.ts`), bounded in-memory cache, and SSE pub/sub inside one process.
- Set `ALLOW_DEMO_MODE=false` (or `true` only for closed-market hackathon demos).

### Option B: Vercel Serverless + External Worker
Vercel serverless functions cannot keep a long-lived WebSocket connection open or share `globalThis` memory across lambdas:
1. Deploy Next.js to **Vercel** (handles UI, historical REST API, OpenAPI, and Auth).
2. Deploy `worker/market-worker.ts` on **Railway / Fly.io** with `TWELVEDATA_API_KEY` and `WORKER_SHARED_SECRET`.
3. Set `MARKET_WORKER_URL` and `WORKER_SHARED_SECRET` in Vercel environment variables so `/api/market/stream` proxies live WebSocket SSE events from the persistent worker.
4. For multi-instance horizontal scaling, swap the in-memory `store` and `secStore` maps for Redis (`REDIS_URL`).
