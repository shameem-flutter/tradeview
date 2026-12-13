import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AggregationState,
  applyTickToCandle,
} from '@/lib/candle-aggregator';
import {
  getTimeSeries,
  MarketFeedError,
  resetMarketStoreForTests,
} from '@/lib/market-store';
import {
  computeReconnectDelayMs,
  getWsHubStatus,
  handleIncomingWsMessage,
  resetWsHubForTests,
  subscribeLiveTicks,
} from '@/lib/ws-hub';

describe('Tick-to-Candle Aggregation', () => {
  it('creates initial candle, updates OHLC & day_volume delta, rejects duplicates/out-of-order, and rolls over cleanly', () => {
    let state: AggregationState = { candle: null };

    // First tick at exact 60s boundary + 5s (1700000040 % 60 === 0)
    const baseMin = 1_700_000_040;
    let res = applyTickToCandle(
      state,
      { price: 100, timestamp: baseMin + 5, dayVolume: 5000 },
      '1min'
    );
    expect(res.ignored).toBe(false);
    expect(res.rolledOver).toBe(false);
    expect(res.state.candle?.time).toBe(baseMin);
    expect(res.state.candle?.open).toBe(100);
    expect(res.state.candle?.volume).toBe(0);
    state = res.state;

    // Duplicate tick must be ignored
    const dup = applyTickToCandle(
      state,
      { price: 100, timestamp: baseMin + 5, dayVolume: 5000 },
      '1min'
    );
    expect(dup.ignored).toBe(true);
    expect(dup.reason).toBe('duplicate');

    // Higher tick in same minute
    res = applyTickToCandle(
      state,
      { price: 105, timestamp: baseMin + 20, dayVolume: 5250 },
      '1min'
    );
    expect(res.ignored).toBe(false);
    expect(res.state.candle?.high).toBe(105);
    expect(res.state.candle?.close).toBe(105);
    expect(res.state.candle?.volume).toBe(250);
    state = res.state;

    // Lower tick in same minute
    res = applyTickToCandle(
      state,
      { price: 98, timestamp: baseMin + 45, dayVolume: 5400 },
      '1min'
    );
    expect(res.state.candle?.low).toBe(98);
    expect(res.state.candle?.high).toBe(105);
    expect(res.state.candle?.open).toBe(100);
    expect(res.state.candle?.volume).toBe(400);
    state = res.state;

    // Rollover to next minute
    res = applyTickToCandle(
      state,
      { price: 102, timestamp: baseMin + 65, dayVolume: 5500 },
      '1min'
    );
    expect(res.rolledOver).toBe(true);
    expect(res.state.candle?.time).toBe(baseMin + 60);
    expect(res.state.candle?.open).toBe(102);
    expect(res.state.candle?.volume).toBe(100);
    state = res.state;

    // Out-of-order tick from previous minute must be ignored
    const late = applyTickToCandle(
      state,
      { price: 99, timestamp: baseMin + 50, dayVolume: 5450 },
      '1min'
    );
    expect(late.ignored).toBe(true);
    expect(late.reason).toBe('out_of_order');

    // Invalid tick (NaN / negative) must be ignored
    const invalid = applyTickToCandle(
      state,
      { price: Number.NaN, timestamp: baseMin + 70 },
      '1min'
    );
    expect(invalid.ignored).toBe(true);
    expect(invalid.reason).toBe('invalid_tick');
  });
});

describe('Twelve Data Historical Fetch & Cache Hardening', () => {
  const origKey = process.env.TWELVEDATA_API_KEY;
  const origDemo = process.env.ALLOW_DEMO_MODE;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    resetMarketStoreForTests();
    process.env.TWELVEDATA_API_KEY = 'test-key-secret-xyz';
    process.env.ALLOW_DEMO_MODE = 'false';
  });

  afterEach(() => {
    process.env.TWELVEDATA_API_KEY = origKey;
    process.env.ALLOW_DEMO_MODE = origDemo;
    globalThis.fetch = origFetch;
  });

  it('parses valid historical candles, sorts ascending, and deduplicates concurrent requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        meta: { symbol: 'AAPL', interval: '1min', currency: 'USD', exchange_timezone: 'UTC' },
        values: [
          { datetime: '2026-12-13 10:01:00', open: '201', high: '202', low: '200', close: '201.5', volume: '500' },
          { datetime: '2026-12-13 10:00:00', open: '200', high: '201', low: '199', close: '201', volume: '400' },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const results = await Promise.all([
      getTimeSeries('AAPL', '1min', 50),
      getTimeSeries('AAPL', '1min', 50),
      getTimeSeries('AAPL', '1min', 50),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results[0].candles).toHaveLength(2);
    expect(results[0].candles[0].time).toBeLessThan(results[0].candles[1].time);
    expect(results[0].source).toBe('twelve_data');
  });

  it('handles empty provider response with 404 MarketFeedError when demo mode is off', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ok', values: [] }),
    }) as unknown as typeof fetch;

    await expect(getTimeSeries('AAPL', '1min', 50)).rejects.toBeInstanceOf(
      MarketFeedError
    );
  });

  it('handles HTTP 429 rate limit and timeout without leaking API keys', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        status: 'error',
        code: 429,
        message: 'Rate limit exceeded for apikey=test-key-secret-xyz',
      }),
    }) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await getTimeSeries('AAPL', '1min', 50);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(MarketFeedError);
    expect((caught as Error).message).not.toContain('test-key-secret-xyz');

    resetMarketStoreForTests();
    const timeoutErr = new Error('timed out');
    timeoutErr.name = 'TimeoutError';
    globalThis.fetch = vi.fn().mockRejectedValue(timeoutErr) as unknown as typeof fetch;

    await expect(getTimeSeries('AAPL', '1min', 50)).rejects.toMatchObject({
      statusCode: 503,
      message: 'Market data request timed out',
    });
  });
});

describe('WebSocket Hub Lifecycle & Reconnection', () => {
  const origWs = globalThis.WebSocket;
  const origKey = process.env.TWELVEDATA_API_KEY;
  const origDisable = process.env.DISABLE_UPSTREAM_WS;

  beforeEach(() => {
    resetWsHubForTests();
    process.env.TWELVEDATA_API_KEY = 'ws-test-key';
    delete process.env.DISABLE_UPSTREAM_WS;
  });

  afterEach(() => {
    resetWsHubForTests();
    globalThis.WebSocket = origWs;
    process.env.TWELVEDATA_API_KEY = origKey;
    process.env.DISABLE_UPSTREAM_WS = origDisable;
  });

  it('subscribes, validates incoming price ticks, unsubscribes, and reconnects after close', async () => {
    vi.useFakeTimers();

    class MockWebSocket {
      static OPEN = 1;
      static instances: MockWebSocket[] = [];
      readyState = 1;
      sent: string[] = [];
      listeners = new Map<string, ((ev: { data?: string }) => void)[]>();

      constructor(public url: string) {
        MockWebSocket.instances.push(this);
        queueMicrotask(() => this.emit('open', {}));
      }

      addEventListener(type: string, fn: (ev: { data?: string }) => void) {
        const arr = this.listeners.get(type) ?? [];
        arr.push(fn);
        this.listeners.set(type, arr);
      }

      send(payload: string) {
        this.sent.push(payload);
      }

      close() {
        this.readyState = 3;
        this.emit('close', {});
      }

      emit(type: string, ev: { data?: string }) {
        for (const fn of this.listeners.get(type) ?? []) {
          fn(ev);
        }
      }
    }

    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;

    const received: number[] = [];
    const unsub1 = subscribeLiveTicks('BTC/USD', (tick) => received.push(tick.price));
    const unsub2 = subscribeLiveTicks('BTC/USD', () => {});

    await Promise.resolve();
    expect(MockWebSocket.instances).toHaveLength(1);
    const ws1 = MockWebSocket.instances[0];
    expect(ws1.sent).toHaveLength(1);
    expect(JSON.parse(ws1.sent[0])).toEqual({
      action: 'subscribe',
      params: { symbols: 'BTC/USD' },
    });

    // Valid tick
    ws1.emit('message', {
      data: JSON.stringify({
        event: 'price',
        symbol: 'BTC/USD',
        timestamp: 1_797_159_480,
        price: 47665.42,
      }),
    });
    // Invalid tick ignored
    handleIncomingWsMessage('{"event":"price","symbol":"BTC/USD","price":-5}');
    expect(received).toEqual([47665.42]);

    // Simulate abrupt WebSocket disconnection -> schedules reconnect with exponential backoff
    ws1.close();
    expect(getWsHubStatus().connected).toBe(false);
    await vi.advanceTimersByTimeAsync(2500);
    expect(MockWebSocket.instances).toHaveLength(2);

    // Removing 1 of 2 subscribers keeps subscription active; removing last closes WS
    unsub1();
    expect(getWsHubStatus().connected).toBe(true);
    unsub2();
    expect(getWsHubStatus().connected).toBe(false);

    vi.useRealTimers();
  });

  it('computes bounded exponential backoff with jitter', () => {
    expect(computeReconnectDelayMs(0, () => 0)).toBe(1000);
    expect(computeReconnectDelayMs(2, () => 0.5)).toBe(4500);
    expect(computeReconnectDelayMs(10, () => 0)).toBe(30000);
  });
});
