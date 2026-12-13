import { Candle, Interval } from './types';

export function intervalToSeconds(interval: Interval): number {
  switch (interval) {
    case '1min':
      return 60;
    case '5min':
      return 300;
    case '15min':
      return 900;
    case '1h':
      return 3600;
    case '1day':
      return 86400;
  }
}

export function alignTimestamp(unixSec: number, interval: Interval): number {
  const step = intervalToSeconds(interval);
  const floored = Math.floor(unixSec);
  return floored - (floored % step);
}

export function formatUtcDatetime(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().replace('T', ' ').slice(0, 19);
}

export interface IncomingTick {
  price: number;
  timestamp: number;
  dayVolume?: number;
}

export interface AggregationState {
  candle: Candle | null;
  lastDayVolume?: number;
  lastTickKey?: string;
}

export interface AggregationResult {
  state: AggregationState;
  rolledOver: boolean;
  ignored: boolean;
  reason?: 'invalid_tick' | 'out_of_order' | 'duplicate';
}

/**
 * Pure, deterministic tick-to-candle aggregator.
 * - Aligns tick timestamps to interval boundaries in UTC.
 * - Rejects NaN/Infinity/non-positive ticks.
 * - Ignores out-of-order ticks belonging to older completed bars.
 * - Deduplicates identical consecutive ticks to avoid double-counting volume.
 * - Converts cumulative Twelve Data `day_volume` into incremental bar volume deltas.
 */
export function applyTickToCandle(
  prevState: AggregationState,
  tick: IncomingTick,
  interval: Interval
): AggregationResult {
  if (
    !Number.isFinite(tick.price) ||
    tick.price <= 0 ||
    !Number.isFinite(tick.timestamp) ||
    tick.timestamp <= 0
  ) {
    return {
      state: prevState,
      rolledOver: false,
      ignored: true,
      reason: 'invalid_tick',
    };
  }

  const tickKey = `${tick.timestamp}:${tick.price}:${tick.dayVolume ?? ''}`;
  if (prevState.lastTickKey && prevState.lastTickKey === tickKey) {
    return {
      state: prevState,
      rolledOver: false,
      ignored: true,
      reason: 'duplicate',
    };
  }

  const bucketTime = alignTimestamp(tick.timestamp, interval);
  const current = prevState.candle;

  if (current && bucketTime < current.time) {
    return {
      state: prevState,
      rolledOver: false,
      ignored: true,
      reason: 'out_of_order',
    };
  }

  let volumeDelta = 0;
  let nextLastDayVolume = prevState.lastDayVolume;
  if (
    typeof tick.dayVolume === 'number' &&
    Number.isFinite(tick.dayVolume) &&
    tick.dayVolume >= 0
  ) {
    if (
      typeof prevState.lastDayVolume === 'number' &&
      tick.dayVolume >= prevState.lastDayVolume
    ) {
      volumeDelta = tick.dayVolume - prevState.lastDayVolume;
    }
    nextLastDayVolume = tick.dayVolume;
  }

  if (!current || bucketTime > current.time) {
    const newCandle: Candle = {
      time: bucketTime,
      datetime: formatUtcDatetime(bucketTime),
      open: tick.price,
      high: tick.price,
      low: tick.price,
      close: tick.price,
      volume: volumeDelta,
    };
    return {
      state: {
        candle: newCandle,
        lastDayVolume: nextLastDayVolume,
        lastTickKey: tickKey,
      },
      rolledOver: Boolean(current),
      ignored: false,
    };
  }

  const updated: Candle = {
    ...current,
    high: Math.max(current.high, tick.price),
    low: Math.min(current.low, tick.price),
    close: tick.price,
    volume: current.volume + volumeDelta,
  };

  return {
    state: {
      candle: updated,
      lastDayVolume: nextLastDayVolume,
      lastTickKey: tickKey,
    },
    rolledOver: false,
    ignored: false,
  };
}

/**
 * Merges a live candle into an ordered historical candle array without creating
 * duplicate timestamps or out-of-order entries.
 */
export function mergeCandleIntoHistory(
  candles: Candle[],
  nextCandle: Candle,
  maxBars = 500
): Candle[] {
  if (candles.length === 0) return [nextCandle];
  const last = candles[candles.length - 1];

  if (nextCandle.time < last.time) {
    return candles;
  }

  if (nextCandle.time === last.time) {
    const merged: Candle = {
      ...last,
      high: Math.max(last.high, nextCandle.high),
      low: Math.min(last.low, nextCandle.low),
      close: nextCandle.close,
      volume: Math.max(last.volume, nextCandle.volume),
    };
    return [...candles.slice(0, -1), merged];
  }

  const appended = [...candles, nextCandle];
  return appended.length > maxBars
    ? appended.slice(appended.length - maxBars)
    : appended;
}

