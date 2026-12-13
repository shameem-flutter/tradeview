import { describe, expect, it } from 'vitest';
import {
  analyzeMarketState,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  computeVWAP,
} from '@/lib/indicators';
import { Candle } from '@/lib/types';

function makeCandles(
  closes: number[],
  options?: { startTime?: number; stepSec?: number; volume?: number }
): Candle[] {
  const startTime = options?.startTime ?? 1_700_000_000;
  const stepSec = options?.stepSec ?? 60;
  const volume = options?.volume ?? 1000;

  return closes.map((close, idx) => ({
    time: startTime + idx * stepSec,
    datetime: new Date((startTime + idx * stepSec) * 1000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 19),
    open: idx === 0 ? close : closes[idx - 1],
    high: close + 1,
    low: Math.max(0.01, close - 1),
    close,
    volume,
  }));
}

describe('Financial Indicators Accuracy', () => {
  it('computes SMA accurately and returns empty when insufficient bars', () => {
    const short = makeCandles([10, 20, 30]);
    expect(computeSMA(short, 5)).toEqual([]);

    const bars = makeCandles([10, 20, 30, 40, 50]);
    const sma3 = computeSMA(bars, 3);
    expect(sma3.map((p) => p.value)).toEqual([20, 30, 40]);
  });

  it('computes EMA with SMA seed and 2/(N+1) smoothing factor', () => {
    const bars = makeCandles([10, 11, 12, 13, 14, 15]);
    const ema3 = computeEMA(bars, 3);
    // First EMA = SMA(10,11,12) = 11
    // Next = 13 * 0.5 + 11 * 0.5 = 12
    // Next = 14 * 0.5 + 12 * 0.5 = 13
    // Next = 15 * 0.5 + 13 * 0.5 = 14
    expect(ema3.map((p) => p.value)).toEqual([11, 12, 13, 14]);
  });

  it('computes Bollinger Bands using population standard deviation', () => {
    const bars = makeCandles([2, 4, 4, 4, 5, 5, 7, 9]);
    const bb = computeBollingerBands(bars, 8, 2);
    // Mean = 5, variance = 4, stdDev = 2 -> upper = 9, middle = 5, lower = 1
    expect(bb).toHaveLength(1);
    expect(bb[0].middle).toBe(5);
    expect(bb[0].upper).toBe(9);
    expect(bb[0].lower).toBe(1);
  });

  it('handles RSI edge cases: flat (50), pure gains (100), and standard oscillation', () => {
    const flat = makeCandles(Array(16).fill(100));
    const rsiFlat = computeRSI(flat, 14);
    expect(rsiFlat[0].value).toBe(50);

    const pureUp = makeCandles(Array.from({ length: 16 }, (_, i) => 100 + i));
    const rsiUp = computeRSI(pureUp, 14);
    expect(rsiUp[0].value).toBe(100);

    const oscillating = makeCandles([
      44, 44.34, 44.09, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89,
      46.03, 45.61, 46.28, 46.28, 46, 46.03, 46.41, 46.22, 45.64,
    ]);
    const rsiOsc = computeRSI(oscillating, 14);
    expect(rsiOsc.length).toBeGreaterThan(0);
    for (const pt of rsiOsc) {
      expect(Number.isFinite(pt.value)).toBe(true);
      expect(pt.value).toBeGreaterThanOrEqual(0);
      expect(pt.value).toBeLessThanOrEqual(100);
    }
  });

  it('computes MACD starting at slow + signal - 1 bars with consistent histogram', () => {
    const closes = Array.from({ length: 45 }, (_, i) => 100 + Math.sin(i / 3) * 4 + i * 0.2);
    const bars = makeCandles(closes);
    const macd = computeMACD(bars, 12, 26, 9);
    // 45 - (26 + 9 - 1) + 1 = 12 points
    expect(macd).toHaveLength(12);
    for (const pt of macd) {
      expect(Number.isFinite(pt.macd)).toBe(true);
      expect(Number.isFinite(pt.signal)).toBe(true);
      expect(pt.histogram).toBeCloseTo(pt.macd - pt.signal, 3);
    }

    const tooShort = makeCandles(closes.slice(0, 33));
    expect(computeMACD(tooShort, 12, 26, 9)).toEqual([]);
  });

  it('resets VWAP on UTC session boundary and handles zero-volume series', () => {
    // Day 1: 2026-12-12 23:59:00 UTC -> 1797119940
    // Day 2: 2026-12-13 00:00:00 UTC -> 1797120000
    const day1Ts = Math.floor(Date.parse('2026-12-12T23:59:00Z') / 1000);
    const day2Ts = Math.floor(Date.parse('2026-12-13T00:00:00Z') / 1000);
    const candles: Candle[] = [
      {
        time: day1Ts,
        datetime: '2026-12-12 23:59:00',
        open: 100,
        high: 100,
        low: 100,
        close: 100,
        volume: 1000,
      },
      {
        time: day2Ts,
        datetime: '2026-12-13 00:00:00',
        open: 200,
        high: 200,
        low: 200,
        close: 200,
        volume: 500,
      },
    ];

    const vwap = computeVWAP(candles);
    expect(vwap).toHaveLength(2);
    expect(vwap[0].value).toBe(100);
    // Must reset at 00:00 UTC rather than blending 100 and 200
    expect(vwap[1].value).toBe(200);

    const zeroVol = makeCandles([1.05, 1.06, 1.07], { volume: 0 });
    expect(computeVWAP(zeroVol)).toEqual([]);
  });

  it('produces clean MarketAnalysis with methodology, disclaimer, and zero NaN/Infinity', () => {
    const closes = Array.from({ length: 60 }, (_, i) => 150 + i * 0.5);
    const bars = makeCandles(closes, { volume: 0 });
    const analysis = analyzeMarketState(bars);

    expect(analysis.disclaimer).toContain('not predictions or financial advice');
    expect(analysis.methodology.vwap).toContain('UTC daily-session');
    expect(analysis.indicators.vwap).toBeNull();
    expect(analysis.price.volumeRatio).toBeNull();
    expect(JSON.stringify(analysis)).not.toContain('NaN');
    expect(JSON.stringify(analysis)).not.toContain('Infinity');
  });
});

