import { intervalToSeconds } from './candle-aggregator';
import { redactSecrets } from './security';
import {
  Candle,
  ChartAnnotation,
  Interval,
  MarketMeta,
  TimeSeriesData,
} from './types';

interface CacheEntry {
  data: TimeSeriesData;
  expiresAt: number;
  lastAccessedAt: number;
}

type AnnotationListener = (event: {
  type: 'added' | 'deleted' | 'cleared';
  symbol: string;
  annotation?: ChartAnnotation;
  id?: string;
}) => void;

interface GlobalMarketStore {
  cache: Map<string, CacheEntry>;
  inFlight: Map<string, Promise<TimeSeriesData>>;
  annotations: Map<string, ChartAnnotation[]>;
  annotationListeners: Set<AnnotationListener>;
  upstreamCooldownUntil: number;
}

const globalForMarket = globalThis as unknown as {
  __marketStore?: GlobalMarketStore;
};

const store: GlobalMarketStore = globalForMarket.__marketStore ?? {
  cache: new Map(),
  inFlight: new Map(),
  annotations: new Map(),
  annotationListeners: new Set(),
  upstreamCooldownUntil: 0,
};

if (!globalForMarket.__marketStore) {
  globalForMarket.__marketStore = store;
}

const CACHE_TTL_MS: Record<Interval, number> = {
  '1min': 15_000,
  '5min': 30_000,
  '15min': 45_000,
  '1h': 60_000,
  '1day': 120_000,
};

const MAX_CACHE_ENTRIES = Number(process.env.MAX_CACHE_ENTRIES) || 100;
const MAX_ANNOTATIONS_PER_SYMBOL = 30;
const MAX_ANNOTATIONS_PER_OWNER = 15;

export class MarketFeedError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'MarketFeedError';
    this.statusCode = statusCode;
  }
}

export function isDemoModeAllowed(): boolean {
  if (process.env.ALLOW_DEMO_MODE === 'true') return true;
  if (process.env.ALLOW_DEMO_MODE === 'false') return false;
  return process.env.NODE_ENV !== 'production';
}

function parseTwelveDataUtcTime(datetimeStr: string): number | null {
  const normalized = datetimeStr.includes(' ')
    ? `${datetimeStr.replace(' ', 'T')}Z`
    : `${datetimeStr}T00:00:00Z`;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 1000);
}

function evictCacheIfNeeded(): void {
  const now = Date.now();
  // Prune expired entries beyond stale grace period (10x TTL or 10 min)
  for (const [key, entry] of store.cache.entries()) {
    if (now - entry.expiresAt > 600_000) {
      store.cache.delete(key);
    }
  }

  while (store.cache.size >= MAX_CACHE_ENTRIES) {
    let oldestKey: string | null = null;
    let oldestAccess = Infinity;
    for (const [key, entry] of store.cache.entries()) {
      if (entry.lastAccessedAt < oldestAccess) {
        oldestAccess = entry.lastAccessedAt;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      store.cache.delete(oldestKey);
    } else {
      break;
    }
  }
}

export function generateDemoSeries(
  symbol: string,
  interval: Interval,
  outputsize: number,
  reason: string
): TimeSeriesData {
  const step = intervalToSeconds(interval);
  const now = Math.floor(Date.now() / 1000);
  const alignedNow = now - (now % step);

  const seedMap: Record<string, number> = {
    AAPL: 242.5,
    NVDA: 138.4,
    TSLA: 358.2,
    MSFT: 446.8,
    'BTC/USD': 98400,
    'ETH/USD': 3820,
    'EUR/USD': 1.054,
  };
  let price = seedMap[symbol.toUpperCase()] ?? 150;
  const volScale = price > 1000 ? 0.0025 : 0.0018;
  const candles: Candle[] = [];

  for (let i = outputsize - 1; i >= 0; i--) {
    const t = alignedNow - i * step;
    const drift = (Math.random() - 0.485) * price * volScale;
    const open = price;
    const close = Math.max(0.01, open + drift);
    const wickUp = Math.random() * price * volScale * 0.7;
    const wickDown = Math.random() * price * volScale * 0.7;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(0.01, Math.min(open, close) - wickDown);
    const volume = Math.floor(50_000 + Math.random() * 450_000);

    candles.push({
      time: t,
      datetime: new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19),
      open: Number(open.toFixed(4)),
      high: Number(high.toFixed(4)),
      low: Number(low.toFixed(4)),
      close: Number(close.toFixed(4)),
      volume,
    });
    price = close;
  }

  return {
    meta: {
      symbol: symbol.toUpperCase(),
      interval,
      currency: symbol.includes('/') ? symbol.split('/')[1] : 'USD',
      exchange_timezone: 'UTC',
      exchange: 'DEMO',
      mic_code: 'DEMO',
      type: symbol.includes('/') ? 'Digital Currency' : 'Common Stock',
    },
    candles,
    source: 'demo_simulator',
    dataStatus: 'simulated',
    fetchedAt: new Date().toISOString(),
    stale: true,
    error: reason,
  };
}

function normalizeCandles(rawValues: unknown[]): Candle[] {
  const seenTimes = new Set<number>();
  const candles: Candle[] = [];

  for (let i = rawValues.length - 1; i >= 0; i--) {
    const row = rawValues[i] as Record<string, unknown> | null;
    if (!row || typeof row.datetime !== 'string') continue;

    const time = parseTwelveDataUtcTime(row.datetime);
    if (time === null || seenTimes.has(time)) continue;

    const open = Number(row.open);
    const high = Number(row.high);
    const low = Number(row.low);
    const close = Number(row.close);
    const rawVol = row.volume !== undefined ? Number(row.volume) : 0;
    const volume = Number.isFinite(rawVol) && rawVol >= 0 ? rawVol : 0;

    if (
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      high <= 0 ||
      low <= 0 ||
      close <= 0
    ) {
      continue;
    }

    const normalizedHigh = Math.max(high, open, close);
    const normalizedLow = Math.min(low, open, close);

    seenTimes.add(time);
    candles.push({
      time,
      datetime: row.datetime,
      open,
      high: normalizedHigh,
      low: normalizedLow,
      close,
      volume,
    });
  }

  candles.sort((a, b) => a.time - b.time);
  return candles;
}

async function fetchFromTwelveData(
  symbol: string,
  interval: Interval,
  outputsize: number,
  staleEntry?: CacheEntry
): Promise<TimeSeriesData> {
  const now = Date.now();
  const apiKey = process.env.TWELVEDATA_API_KEY?.trim();

  if (!apiKey) {
    if (staleEntry) {
      staleEntry.lastAccessedAt = now;
      return {
        ...staleEntry.data,
        source: 'cache',
        dataStatus: 'stale',
        stale: true,
      };
    }
    if (isDemoModeAllowed()) {
      return generateDemoSeries(
        symbol,
        interval,
        outputsize,
        'Demo mode active: TWELVEDATA_API_KEY is not configured'
      );
    }
    throw new MarketFeedError(503, 'Market data provider is not configured');
  }

  if (store.upstreamCooldownUntil > now) {
    if (staleEntry) {
      staleEntry.lastAccessedAt = now;
      return {
        ...staleEntry.data,
        source: 'cache',
        dataStatus: 'stale',
        stale: true,
        error: 'Serving cached data during provider rate-limit cooldown',
      };
    }
    if (isDemoModeAllowed()) {
      return generateDemoSeries(
        symbol,
        interval,
        outputsize,
        'Demo mode fallback during provider rate-limit cooldown'
      );
    }
    throw new MarketFeedError(503, 'Market data provider rate limit cooldown');
  }

  try {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('interval', interval);
    url.searchParams.set('outputsize', String(outputsize));
    url.searchParams.set('timezone', 'UTC');
    url.searchParams.set('apikey', apiKey);

    const res = await fetch(url.toString(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });

    const json = (await res.json()) as {
      status?: string;
      code?: number;
      message?: string;
      values?: unknown[];
      meta?: Partial<MarketMeta>;
    };

    if (res.status === 429 || json.code === 429) {
      store.upstreamCooldownUntil = Date.now() + 20_000;
    }

    if (!res.ok || json.status === 'error' || !Array.isArray(json.values)) {
      const safeErr =
        res.status === 429 || json.code === 429
          ? 'Provider rate limit reached'
          : 'Market data provider returned an error';

      if (process.env.NODE_ENV !== 'production' && json.message) {
        console.warn('[MarketStore] Upstream error:', redactSecrets(json.message));
      }

      if (staleEntry) {
        staleEntry.lastAccessedAt = Date.now();
        return {
          ...staleEntry.data,
          source: 'cache',
          dataStatus: 'stale',
          stale: true,
          error: safeErr,
        };
      }
      if (isDemoModeAllowed()) {
        return generateDemoSeries(symbol, interval, outputsize, safeErr);
      }
      throw new MarketFeedError(
        res.status === 429 ? 503 : 502,
        safeErr
      );
    }

    const candles = normalizeCandles(json.values);
    if (candles.length === 0) {
      if (staleEntry) {
        return {
          ...staleEntry.data,
          source: 'cache',
          dataStatus: 'stale',
          stale: true,
          error: 'No valid candles in latest upstream response',
        };
      }
      throw new MarketFeedError(404, `No market data found for ${symbol}`);
    }

    const meta: MarketMeta = {
      symbol: json.meta?.symbol ?? symbol,
      interval: json.meta?.interval ?? interval,
      currency: json.meta?.currency ?? 'USD',
      exchange_timezone: json.meta?.exchange_timezone ?? 'UTC',
      exchange: json.meta?.exchange ?? 'UNKNOWN',
      mic_code: json.meta?.mic_code ?? '',
      type: json.meta?.type ?? 'Common Stock',
    };

    const result: TimeSeriesData = {
      meta,
      candles,
      source: 'twelve_data',
      dataStatus: 'delayed',
      fetchedAt: new Date().toISOString(),
    };

    evictCacheIfNeeded();
    store.cache.set(`${symbol}:${interval}:${outputsize}`, {
      data: result,
      expiresAt: Date.now() + (CACHE_TTL_MS[interval] ?? 15_000),
      lastAccessedAt: Date.now(),
    });

    return result;
  } catch (err) {
    if (err instanceof MarketFeedError) {
      throw err;
    }

    const safeMessage =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Market data request timed out'
        : 'Market data provider unavailable';

    if (process.env.NODE_ENV !== 'production' && err instanceof Error) {
      console.warn('[MarketStore] Fetch failure:', redactSecrets(err.message));
    }

    if (staleEntry) {
      staleEntry.lastAccessedAt = Date.now();
      return {
        ...staleEntry.data,
        source: 'cache',
        dataStatus: 'stale',
        stale: true,
        error: safeMessage,
      };
    }

    if (isDemoModeAllowed()) {
      return generateDemoSeries(symbol, interval, outputsize, safeMessage);
    }

    throw new MarketFeedError(503, safeMessage);
  }
}

export async function getTimeSeries(
  symbolRaw: string,
  interval: Interval = '1min',
  outputsize = 150
): Promise<TimeSeriesData> {
  const symbol = symbolRaw.trim().toUpperCase();
  const cacheKey = `${symbol}:${interval}:${outputsize}`;
  const now = Date.now();

  const cached = store.cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    cached.lastAccessedAt = now;
    return {
      ...cached.data,
      source: 'cache',
      dataStatus: cached.data.dataStatus,
    };
  }

  const existingFlight = store.inFlight.get(cacheKey);
  if (existingFlight) {
    return existingFlight;
  }

  const flight = fetchFromTwelveData(symbol, interval, outputsize, cached).finally(
    () => {
      store.inFlight.delete(cacheKey);
    }
  );
  store.inFlight.set(cacheKey, flight);
  return flight;
}

// --- Annotation Store with Ownership & Bounded Caps ---

export function getAnnotations(symbolRaw: string): ChartAnnotation[] {
  const symbol = symbolRaw.trim().toUpperCase();
  return [...(store.annotations.get(symbol) ?? [])];
}

export class AnnotationLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnnotationLimitError';
  }
}

export function addAnnotation(
  input: Omit<ChartAnnotation, 'id' | 'createdAt'>
): ChartAnnotation {
  const symbol = input.symbol.trim().toUpperCase();
  const existing = store.annotations.get(symbol) ?? [];

  if (existing.length >= MAX_ANNOTATIONS_PER_SYMBOL) {
    throw new AnnotationLimitError(
      `Maximum ${MAX_ANNOTATIONS_PER_SYMBOL} annotations allowed per symbol`
    );
  }

  const ownedCount = existing.filter((a) => a.ownerId === input.ownerId).length;
  if (ownedCount >= MAX_ANNOTATIONS_PER_OWNER) {
    throw new AnnotationLimitError(
      `Maximum ${MAX_ANNOTATIONS_PER_OWNER} annotations allowed per identity for ${symbol}`
    );
  }

  const annotation: ChartAnnotation = {
    ...input,
    symbol,
    id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };

  store.annotations.set(symbol, [...existing, annotation]);

  for (const listener of store.annotationListeners) {
    try {
      listener({ type: 'added', symbol, annotation });
    } catch {
      // isolate listener errors
    }
  }
  return annotation;
}

export function deleteAnnotation(
  symbolRaw: string,
  id: string,
  requesterId: string,
  isAdmin: boolean
): 'deleted' | 'forbidden' | 'not_found' {
  const symbol = symbolRaw.trim().toUpperCase();
  const existing = store.annotations.get(symbol) ?? [];
  const target = existing.find((a) => a.id === id);
  if (!target) return 'not_found';

  if (!isAdmin && target.ownerId !== requesterId) {
    return 'forbidden';
  }

  const next = existing.filter((a) => a.id !== id);
  store.annotations.set(symbol, next);

  for (const listener of store.annotationListeners) {
    try {
      listener({ type: 'deleted', symbol, id });
    } catch {
      // isolate
    }
  }
  return 'deleted';
}

export function clearAnnotations(
  symbolRaw: string,
  requesterId: string,
  isAdmin: boolean,
  scope: 'own' | 'all'
): { clearedCount: number } | 'forbidden' {
  const symbol = symbolRaw.trim().toUpperCase();
  if (scope === 'all' && !isAdmin) {
    return 'forbidden';
  }

  const existing = store.annotations.get(symbol) ?? [];
  const next =
    scope === 'all'
      ? []
      : existing.filter((a) => a.ownerId !== requesterId);
  const clearedCount = existing.length - next.length;

  store.annotations.set(symbol, next);
  for (const listener of store.annotationListeners) {
    try {
      listener({ type: 'cleared', symbol });
    } catch {
      // isolate
    }
  }
  return { clearedCount };
}

export function subscribeAnnotations(listener: AnnotationListener): () => void {
  store.annotationListeners.add(listener);
  return () => {
    store.annotationListeners.delete(listener);
  };
}

export function getStoreStats(): {
  cacheEntries: number;
  inFlightRequests: number;
  annotationListeners: number;
  totalAnnotations: number;
} {
  let totalAnnotations = 0;
  for (const list of store.annotations.values()) {
    totalAnnotations += list.length;
  }
  return {
    cacheEntries: store.cache.size,
    inFlightRequests: store.inFlight.size,
    annotationListeners: store.annotationListeners.size,
    totalAnnotations,
  };
}

export function resetMarketStoreForTests(): void {
  store.cache.clear();
  store.inFlight.clear();
  store.annotations.clear();
  store.annotationListeners.clear();
  store.upstreamCooldownUntil = 0;
}
