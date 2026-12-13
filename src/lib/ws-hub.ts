import { redactSecrets } from './security';
import { LiveTick } from './types';
import { WsPriceEventSchema, WsStatusEventSchema } from './validation';

type TickListener = (tick: LiveTick) => void;

export interface WsHubStatus {
  enabled: boolean;
  connected: boolean;
  connecting: boolean;
  subscribedSymbols: string[];
  reconnectAttempts: number;
  lastMessageAt: number | null;
  lastError: string | null;
}

interface GlobalWsHub {
  ws: WebSocket | null;
  connected: boolean;
  connecting: boolean;
  reconnectAttempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  heartbeatTimer: ReturnType<typeof setInterval> | null;
  staleTimer: ReturnType<typeof setInterval> | null;
  lastMessageAt: number | null;
  lastError: string | null;
  symbolRefCounts: Map<string, number>;
  activeSubscriptions: Set<string>;
  listeners: Map<string, Set<TickListener>>;
}

const globalForWs = globalThis as unknown as {
  __twelveDataWsHub?: GlobalWsHub;
};

const hub: GlobalWsHub = globalForWs.__twelveDataWsHub ?? {
  ws: null,
  connected: false,
  connecting: false,
  reconnectAttempts: 0,
  reconnectTimer: null,
  heartbeatTimer: null,
  staleTimer: null,
  lastMessageAt: null,
  lastError: null,
  symbolRefCounts: new Map(),
  activeSubscriptions: new Set(),
  listeners: new Map(),
};

if (!globalForWs.__twelveDataWsHub) {
  globalForWs.__twelveDataWsHub = hub;
}

const MAX_WS_SYMBOLS = 8; // Twelve Data distributed WebSocket free/basic cap
const HEARTBEAT_INTERVAL_MS = 10_000;
const STALE_TIMEOUT_MS = 35_000;
const MAX_BACKOFF_MS = 30_000;

export function isUpstreamWsEnabled(): boolean {
  if (process.env.DISABLE_UPSTREAM_WS === 'true') return false;
  // Serverless Vercel functions cannot sustain a long-lived upstream WebSocket
  if (process.env.VERCEL === '1' && !process.env.ENABLE_VERCEL_WS) return false;
  if (!process.env.TWELVEDATA_API_KEY?.trim()) return false;
  return typeof WebSocket !== 'undefined';
}

export function computeReconnectDelayMs(
  attempt: number,
  randomFn: () => number = Math.random
): number {
  const exp = Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, Math.min(attempt, 5)));
  const jitter = Math.floor(randomFn() * 1000);
  return exp + jitter;
}

function clearTimers(): void {
  if (hub.heartbeatTimer) {
    clearInterval(hub.heartbeatTimer);
    hub.heartbeatTimer = null;
  }
  if (hub.staleTimer) {
    clearInterval(hub.staleTimer);
    hub.staleTimer = null;
  }
  if (hub.reconnectTimer) {
    clearTimeout(hub.reconnectTimer);
    hub.reconnectTimer = null;
  }
}

function sendJson(payload: unknown): boolean {
  if (!hub.ws || hub.ws.readyState !== WebSocket.OPEN) return false;
  try {
    hub.ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function syncSubscriptions(): void {
  if (!hub.connected || !hub.ws || hub.ws.readyState !== WebSocket.OPEN) {
    return;
  }

  const desired = Array.from(hub.symbolRefCounts.keys()).slice(0, MAX_WS_SYMBOLS);
  const toSubscribe = desired.filter((s) => !hub.activeSubscriptions.has(s));
  const toUnsubscribe = Array.from(hub.activeSubscriptions).filter(
    (s) => !desired.includes(s)
  );

  if (toUnsubscribe.length > 0) {
    if (
      sendJson({
        action: 'unsubscribe',
        params: { symbols: toUnsubscribe.join(',') },
      })
    ) {
      for (const s of toUnsubscribe) {
        hub.activeSubscriptions.delete(s);
      }
    }
  }

  if (toSubscribe.length > 0) {
    if (
      sendJson({
        action: 'subscribe',
        params: { symbols: toSubscribe.join(',') },
      })
    ) {
      for (const s of toSubscribe) {
        hub.activeSubscriptions.add(s);
      }
    }
  }
}

export function handleIncomingWsMessage(rawData: string): void {
  hub.lastMessageAt = Date.now();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return;
  }

  const priceCheck = WsPriceEventSchema.safeParse(parsed);
  if (priceCheck.success) {
    const evt = priceCheck.data;
    const tick: LiveTick = {
      symbol: evt.symbol,
      price: evt.price,
      timestamp: Math.floor(evt.timestamp),
      dayVolume: evt.day_volume,
      source: 'twelve_data_ws',
    };
    const set = hub.listeners.get(evt.symbol);
    if (set) {
      for (const listener of set) {
        try {
          listener(tick);
        } catch {
          // isolate subscriber failures
        }
      }
    }
    return;
  }

  const statusCheck = WsStatusEventSchema.safeParse(parsed);
  if (statusCheck.success && statusCheck.data.status === 'error') {
    hub.lastError = redactSecrets(
      statusCheck.data.message || 'Upstream WebSocket error'
    );
  }
}

function scheduleReconnect(): void {
  if (hub.reconnectTimer || hub.symbolRefCounts.size === 0 || !isUpstreamWsEnabled()) {
    return;
  }
  const delay = computeReconnectDelayMs(hub.reconnectAttempts);
  hub.reconnectAttempts += 1;
  hub.reconnectTimer = setTimeout(() => {
    hub.reconnectTimer = null;
    ensureConnected();
  }, delay);
}

function startKeepaliveTimers(): void {
  if (hub.heartbeatTimer) clearInterval(hub.heartbeatTimer);
  if (hub.staleTimer) clearInterval(hub.staleTimer);

  hub.heartbeatTimer = setInterval(() => {
    if (hub.connected && hub.symbolRefCounts.size > 0) {
      sendJson({ action: 'heartbeat' });
    }
  }, HEARTBEAT_INTERVAL_MS);

  hub.staleTimer = setInterval(() => {
    if (
      hub.connected &&
      hub.symbolRefCounts.size > 0 &&
      hub.lastMessageAt !== null &&
      Date.now() - hub.lastMessageAt > STALE_TIMEOUT_MS
    ) {
      hub.lastError = 'Upstream WebSocket heartbeat timeout; reconnecting';
      try {
        hub.ws?.close();
      } catch {
        // ignore
      }
    }
  }, 5_000);
}

export function ensureConnected(): void {
  if (!isUpstreamWsEnabled()) return;
  if (hub.connected || hub.connecting) return;
  if (hub.symbolRefCounts.size === 0) return;

  const apiKey = process.env.TWELVEDATA_API_KEY?.trim();
  if (!apiKey) return;

  hub.connecting = true;
  hub.lastError = null;

  try {
    const ws = new WebSocket(
      `wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(apiKey)}`
    );
    hub.ws = ws;

    ws.addEventListener('open', () => {
      if (hub.ws !== ws) return;
      hub.connecting = false;
      hub.connected = true;
      hub.reconnectAttempts = 0;
      hub.lastMessageAt = Date.now();
      hub.activeSubscriptions.clear();
      startKeepaliveTimers();
      syncSubscriptions();
    });

    ws.addEventListener('message', (event) => {
      if (hub.ws !== ws) return;
      if (typeof event.data === 'string') {
        handleIncomingWsMessage(event.data);
      }
    });

    ws.addEventListener('error', () => {
      if (hub.ws !== ws) return;
      hub.lastError = 'Upstream WebSocket connection error';
    });

    ws.addEventListener('close', () => {
      if (hub.ws !== ws) return;
      hub.ws = null;
      hub.connected = false;
      hub.connecting = false;
      hub.activeSubscriptions.clear();
      clearTimers();
      if (hub.symbolRefCounts.size > 0) {
        scheduleReconnect();
      }
    });
  } catch (err) {
    hub.connecting = false;
    hub.connected = false;
    hub.lastError = redactSecrets(
      err instanceof Error ? err.message : 'Failed to initialize WebSocket'
    );
    scheduleReconnect();
  }
}

export function subscribeLiveTicks(
  symbolRaw: string,
  listener: TickListener
): () => void {
  const symbol = symbolRaw.trim().toUpperCase();
  const prevCount = hub.symbolRefCounts.get(symbol) ?? 0;
  hub.symbolRefCounts.set(symbol, prevCount + 1);

  let set = hub.listeners.get(symbol);
  if (!set) {
    set = new Set();
    hub.listeners.set(symbol, set);
  }
  set.add(listener);

  if (isUpstreamWsEnabled()) {
    if (hub.connected) {
      syncSubscriptions();
    } else {
      ensureConnected();
    }
  }

  return () => {
    const listenerSet = hub.listeners.get(symbol);
    if (listenerSet) {
      listenerSet.delete(listener);
      if (listenerSet.size === 0) {
        hub.listeners.delete(symbol);
      }
    }

    const currentCount = hub.symbolRefCounts.get(symbol) ?? 0;
    if (currentCount <= 1) {
      hub.symbolRefCounts.delete(symbol);
      if (hub.connected) {
        syncSubscriptions();
      }
      if (hub.symbolRefCounts.size === 0 && hub.ws) {
        clearTimers();
        try {
          hub.ws.close();
        } catch {
          // ignore
        }
        hub.ws = null;
        hub.connected = false;
        hub.connecting = false;
        hub.activeSubscriptions.clear();
      }
    } else {
      hub.symbolRefCounts.set(symbol, currentCount - 1);
    }
  };
}

export function getWsHubStatus(): WsHubStatus {
  return {
    enabled: isUpstreamWsEnabled(),
    connected: hub.connected,
    connecting: hub.connecting,
    subscribedSymbols: Array.from(hub.activeSubscriptions),
    reconnectAttempts: hub.reconnectAttempts,
    lastMessageAt: hub.lastMessageAt,
    lastError: hub.lastError,
  };
}

export function resetWsHubForTests(): void {
  clearTimers();
  if (hub.ws) {
    try {
      hub.ws.close();
    } catch {
      // ignore
    }
  }
  hub.ws = null;
  hub.connected = false;
  hub.connecting = false;
  hub.reconnectAttempts = 0;
  hub.lastMessageAt = null;
  hub.lastError = null;
  hub.symbolRefCounts.clear();
  hub.activeSubscriptions.clear();
  hub.listeners.clear();
}

