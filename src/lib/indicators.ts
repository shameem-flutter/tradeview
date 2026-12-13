import { Candle, MarketAnalysis } from './types';

export interface LinePoint {
  time: number;
  value: number;
}

export interface BollingerPoint {
  time: number;
  upper: number;
  middle: number;
  lower: number;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

const round = (n: number, decimals = 4): number => {
  if (!Number.isFinite(n)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(n * factor) / factor;
};

const finiteOrNull = (n: number | null | undefined, decimals = 4): number | null => {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return round(n, decimals);
};

export function computeSMA(candles: Candle[], period: number): LinePoint[] {
  if (period <= 0 || candles.length < period) return [];
  const result: LinePoint[] = [];
  let sum = 0;

  for (let i = 0; i < candles.length; i++) {
    const close = candles[i].close;
    if (!Number.isFinite(close)) return [];
    sum += close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: candles[i].time,
        value: round(sum / period),
      });
    }
  }
  return result;
}

function computeRawEMA(candles: Candle[], period: number): LinePoint[] {
  if (period <= 0 || candles.length < period) return [];
  const k = 2 / (period + 1);
  const result: LinePoint[] = [];

  let sum = 0;
  for (let i = 0; i < period; i++) {
    if (!Number.isFinite(candles[i].close)) return [];
    sum += candles[i].close;
  }
  let ema = sum / period;
  result.push({ time: candles[period - 1].time, value: ema });

  for (let i = period; i < candles.length; i++) {
    const close = candles[i].close;
    if (!Number.isFinite(close)) break;
    ema = close * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: ema });
  }
  return result;
}

export function computeEMA(candles: Candle[], period: number): LinePoint[] {
  return computeRawEMA(candles, period).map((p) => ({
    time: p.time,
    value: round(p.value),
  }));
}

export function computeBollingerBands(
  candles: Candle[],
  period = 20,
  mult = 2
): BollingerPoint[] {
  if (period <= 0 || candles.length < period) return [];
  const result: BollingerPoint[] = [];

  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    const mean = sum / period;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = candles[j].close - mean;
      sqSum += diff * diff;
    }
    // Population standard deviation (period denominator)
    const std = Math.sqrt(sqSum / period);
    result.push({
      time: candles[i].time,
      upper: round(mean + mult * std),
      middle: round(mean),
      lower: round(mean - mult * std),
    });
  }
  return result;
}

/**
 * Session-anchored VWAP resetting at 00:00 UTC each calendar day.
 * Bars with zero or missing volume do not distort price weighting;
 * returns points only once cumulative session volume is positive.
 */
export function computeVWAP(candles: Candle[]): LinePoint[] {
  let currentSessionDate = '';
  let cumTPV = 0;
  let cumVol = 0;
  const result: LinePoint[] = [];

  for (const c of candles) {
    const sessionDate = new Date(c.time * 1000).toISOString().slice(0, 10);
    if (sessionDate !== currentSessionDate) {
      currentSessionDate = sessionDate;
      cumTPV = 0;
      cumVol = 0;
    }

    const typicalPrice = (c.high + c.low + c.close) / 3;
    if (Number.isFinite(typicalPrice) && Number.isFinite(c.volume) && c.volume > 0) {
      cumTPV += typicalPrice * c.volume;
      cumVol += c.volume;
    }

    if (cumVol > 0) {
      result.push({
        time: c.time,
        value: round(cumTPV / cumVol),
      });
    }
  }
  return result;
}

export function computeRSI(candles: Candle[], period = 14): LinePoint[] {
  if (period <= 0 || candles.length <= period) return [];
  const result: LinePoint[] = [];

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const calcRsi = (g: number, l: number): number => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    const rs = g / l;
    return round(100 - 100 / (1 + rs), 2);
  };

  result.push({
    time: candles[period].time,
    value: calcRsi(avgGain, avgLoss),
  });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    result.push({
      time: candles[i].time,
      value: calcRsi(avgGain, avgLoss),
    });
  }

  return result;
}

function emaFromRawValues(values: number[], period: number): number[] {
  if (period <= 0 || values.length < period) return [];
  const k = 2 / (period + 1);
  const res: number[] = [];
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  res.push(ema);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    res.push(ema);
  }
  return res;
}

export function computeMACD(
  candles: Candle[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): MacdPoint[] {
  if (candles.length < slow + signalPeriod - 1) return [];

  const fastEma = computeRawEMA(candles, fast);
  const slowEma = computeRawEMA(candles, slow);

  const slowMap = new Map(slowEma.map((p) => [p.time, p.value]));
  const macdSeries: LinePoint[] = [];

  for (const fp of fastEma) {
    const sv = slowMap.get(fp.time);
    if (sv !== undefined) {
      macdSeries.push({ time: fp.time, value: fp.value - sv });
    }
  }

  if (macdSeries.length < signalPeriod) return [];

  const signalValues = emaFromRawValues(
    macdSeries.map((m) => m.value),
    signalPeriod
  );

  const offset = macdSeries.length - signalValues.length;
  const result: MacdPoint[] = [];

  for (let i = 0; i < signalValues.length; i++) {
    const m = macdSeries[i + offset];
    const s = signalValues[i];
    result.push({
      time: m.time,
      macd: round(m.value),
      signal: round(s),
      histogram: round(m.value - s),
    });
  }

  return result;
}

export const INDICATOR_METHODOLOGY = {
  ema: 'Exponential Moving Average seeded with initial N-bar SMA, smoothing factor 2/(N+1).',
  sma: 'Simple Moving Average of closing prices over N bars.',
  bollingerBands: '20-bar SMA with +/- 2 population standard deviations.',
  vwap: 'UTC daily-session Volume-Weighted Average Price using typical price (H+L+C)/3; unavailable when session volume is 0.',
  rsi: '14-bar Wilder smoothed Relative Strength Index (returns 50 when both average gain and loss are 0).',
  macd: '12-bar EMA minus 26-bar EMA, with 9-bar EMA signal line and histogram.',
};

export const ANALYSIS_DISCLAIMER =
  'Descriptive technical summary computed from historical/streamed bars. Heuristic observations are not predictions or financial advice.';

/**
 * Produces a semantic technical analysis summary for AI agents so they can
 * understand the chart without needing vision/OCR.
 */
export function analyzeMarketState(candles: Candle[]): MarketAnalysis {
  const empty: MarketAnalysis = {
    disclaimer: ANALYSIS_DISCLAIMER,
    methodology: INDICATOR_METHODOLOGY,
    price: {
      current: 0,
      open: 0,
      high: 0,
      low: 0,
      change: 0,
      changePct: 0,
      volume: 0,
      avgVolume20: 0,
      volumeRatio: null,
    },
    trend: {
      direction: 'neutral',
      strength: 'weak',
      summary: 'Insufficient candle data to evaluate trend.',
    },
    indicators: {
      ema20: null,
      ema50: null,
      sma20: null,
      vwap: null,
      rsi14: { value: null, zone: 'unavailable' },
      macd: { macd: null, signal: null, histogram: null, state: 'unavailable' },
      bollingerBands: {
        upper: null,
        middle: null,
        lower: null,
        position: 'unavailable',
      },
    },
    levels: { support: [], resistance: [], periodHigh: 0, periodLow: 0 },
    signals: [],
  };

  if (candles.length === 0) return empty;

  const latest = candles[candles.length - 1];
  const first = candles[0];
  const prev = candles.length > 1 ? candles[candles.length - 2] : latest;

  const recent20 = candles.slice(-20);
  const avgVol20 =
    recent20.reduce((acc, c) => acc + c.volume, 0) / recent20.length;
  const volRatio =
    avgVol20 > 0 ? finiteOrNull(latest.volume / avgVol20, 2) : null;

  const change = round(latest.close - first.open, 4);
  const changePct =
    first.open > 0 ? round((change / first.open) * 100, 2) : 0;

  const ema20Arr = computeEMA(candles, 20);
  const ema50Arr = computeEMA(candles, 50);
  const sma20Arr = computeSMA(candles, 20);
  const vwapArr = computeVWAP(candles);
  const rsiArr = computeRSI(candles, 14);
  const macdArr = computeMACD(candles, 12, 26, 9);
  const bbArr = computeBollingerBands(candles, 20, 2);

  const ema20 = ema20Arr.length
    ? finiteOrNull(ema20Arr[ema20Arr.length - 1].value)
    : null;
  const ema50 = ema50Arr.length
    ? finiteOrNull(ema50Arr[ema50Arr.length - 1].value)
    : null;
  const sma20 = sma20Arr.length
    ? finiteOrNull(sma20Arr[sma20Arr.length - 1].value)
    : null;
  const vwap = vwapArr.length
    ? finiteOrNull(vwapArr[vwapArr.length - 1].value)
    : null;

  const rsiVal = rsiArr.length
    ? finiteOrNull(rsiArr[rsiArr.length - 1].value, 2)
    : null;
  const rsiZone: MarketAnalysis['indicators']['rsi14']['zone'] =
    rsiVal === null
      ? 'unavailable'
      : rsiVal >= 70
        ? 'overbought'
        : rsiVal <= 30
          ? 'oversold'
          : 'neutral';

  const latestMacd = macdArr.length ? macdArr[macdArr.length - 1] : null;
  const prevMacd = macdArr.length > 1 ? macdArr[macdArr.length - 2] : null;
  let macdState: MarketAnalysis['indicators']['macd']['state'] = 'unavailable';
  if (latestMacd) {
    if (prevMacd && prevMacd.histogram <= 0 && latestMacd.histogram > 0) {
      macdState = 'bullish_crossover';
    } else if (
      prevMacd &&
      prevMacd.histogram >= 0 &&
      latestMacd.histogram < 0
    ) {
      macdState = 'bearish_crossover';
    } else {
      macdState = latestMacd.histogram >= 0 ? 'bullish' : 'bearish';
    }
  }

  const latestBb = bbArr.length ? bbArr[bbArr.length - 1] : null;
  let bbPos: MarketAnalysis['indicators']['bollingerBands']['position'] =
    'unavailable';
  if (latestBb) {
    if (latest.close > latestBb.upper) bbPos = 'above_upper';
    else if (latest.close < latestBb.lower) bbPos = 'below_lower';
    else bbPos = 'inside';
  }

  // Swing support / resistance detection using past closed bars only
  const periodHigh = Math.max(...candles.map((c) => c.high));
  const periodLow = Math.min(...candles.map((c) => c.low));
  const supports: number[] = [];
  const resistances: number[] = [];

  for (let i = 2; i < candles.length - 2; i++) {
    const c = candles[i];
    if (
      c.low <= candles[i - 1].low &&
      c.low <= candles[i - 2].low &&
      c.low <= candles[i + 1].low &&
      c.low <= candles[i + 2].low &&
      c.low < latest.close
    ) {
      supports.push(round(c.low, 2));
    }
    if (
      c.high >= candles[i - 1].high &&
      c.high >= candles[i - 2].high &&
      c.high >= candles[i + 1].high &&
      c.high >= candles[i + 2].high &&
      c.high > latest.close
    ) {
      resistances.push(round(c.high, 2));
    }
  }

  const dedupeLevels = (arr: number[], asc: boolean) => {
    const sorted = [...arr].sort((a, b) => (asc ? a - b : b - a));
    const out: number[] = [];
    for (const v of sorted) {
      if (v > 0 && out.every((existing) => Math.abs(existing - v) / v > 0.0015)) {
        out.push(v);
      }
      if (out.length >= 3) break;
    }
    return out;
  };

  const topSupports = dedupeLevels(supports, false);
  const topResistances = dedupeLevels(resistances, true);

  const signals: string[] = [];
  let bullScore = 0;
  let bearScore = 0;

  if (ema20 !== null) {
    if (latest.close > ema20) {
      bullScore += 1;
      signals.push(`Price (${latest.close}) is above EMA20 (${ema20})`);
    } else {
      bearScore += 1;
      signals.push(`Price (${latest.close}) is below EMA20 (${ema20})`);
    }
  }

  if (ema20 !== null && ema50 !== null) {
    if (ema20 > ema50) {
      bullScore += 1;
      signals.push(`EMA20 (${ema20}) > EMA50 (${ema50}) alignment`);
    } else {
      bearScore += 1;
      signals.push(`EMA20 (${ema20}) < EMA50 (${ema50}) alignment`);
    }
  }

  if (rsiVal !== null) {
    if (rsiZone === 'overbought') {
      signals.push(`RSI(14) at ${rsiVal} (overbought threshold >= 70)`);
    } else if (rsiZone === 'oversold') {
      signals.push(`RSI(14) at ${rsiVal} (oversold threshold <= 30)`);
    } else {
      signals.push(`RSI(14) at ${rsiVal} (neutral range 30-70)`);
    }
  }

  if (macdState === 'bullish_crossover') {
    bullScore += 2;
    signals.push('MACD histogram crossed above zero on latest bar');
  } else if (macdState === 'bearish_crossover') {
    bearScore += 2;
    signals.push('MACD histogram crossed below zero on latest bar');
  }

  if (bbPos === 'above_upper') {
    signals.push('Latest close is above upper Bollinger Band (20, 2)');
  } else if (bbPos === 'below_lower') {
    signals.push('Latest close is below lower Bollinger Band (20, 2)');
  }

  if (volRatio !== null && volRatio >= 1.8) {
    signals.push(`Relative volume is ${volRatio}x the 20-bar average`);
  }

  if (latest.close > prev.close) {
    bullScore += 0.5;
  } else if (latest.close < prev.close) {
    bearScore += 0.5;
  }

  const net = bullScore - bearScore;
  const direction: MarketAnalysis['trend']['direction'] =
    net >= 1 ? 'bullish' : net <= -1 ? 'bearish' : 'neutral';
  const strength: MarketAnalysis['trend']['strength'] =
    Math.abs(net) >= 2.5 ? 'strong' : Math.abs(net) >= 1 ? 'moderate' : 'weak';

  const summary =
    direction === 'neutral'
      ? `Observed consolidation near ${latest.close} (${changePct >= 0 ? '+' : ''}${changePct}% across window).`
      : `Observed ${strength} ${direction} alignment near ${latest.close} (${changePct >= 0 ? '+' : ''}${changePct}% across window).`;

  return {
    disclaimer: ANALYSIS_DISCLAIMER,
    methodology: INDICATOR_METHODOLOGY,
    price: {
      current: round(latest.close, 4),
      open: round(latest.open, 4),
      high: round(latest.high, 4),
      low: round(latest.low, 4),
      change,
      changePct,
      volume: Math.max(0, round(latest.volume, 2)),
      avgVolume20: Math.max(0, Math.round(avgVol20)),
      volumeRatio: volRatio,
    },
    trend: {
      direction,
      strength,
      summary,
    },
    indicators: {
      ema20,
      ema50,
      sma20,
      vwap,
      rsi14: { value: rsiVal, zone: rsiZone },
      macd: {
        macd: finiteOrNull(latestMacd?.macd),
        signal: finiteOrNull(latestMacd?.signal),
        histogram: finiteOrNull(latestMacd?.histogram),
        state: macdState,
      },
      bollingerBands: {
        upper: finiteOrNull(latestBb?.upper),
        middle: finiteOrNull(latestBb?.middle),
        lower: finiteOrNull(latestBb?.lower),
        position: bbPos,
      },
    },
    levels: {
      support: topSupports,
      resistance: topResistances,
      periodHigh: round(periodHigh, 2),
      periodLow: round(periodLow, 2),
    },
    signals,
  };
}
