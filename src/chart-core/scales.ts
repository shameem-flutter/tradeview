import {
  ChartCandle,
  ChartInterval,
  GapMarker,
  MeasureSummary,
  PriceBounds,
  ViewportState,
  VisibleLogicalRange,
  VolumeProfileBin,
} from './types';

export const MIN_VISIBLE_BARS = 8;
export const MAX_VISIBLE_BARS = 800;
export const DEFAULT_RIGHT_OFFSET_BARS = 5;

export function intervalSeconds(interval: ChartInterval): number {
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

export function getVisibleLogicalRange(
  totalBars: number,
  viewport: ViewportState
): VisibleLogicalRange {
  const to = viewport.rightLogical;
  const from = to - viewport.visibleBars;

  if (totalBars === 0) {
    return { from, to, startIdx: 0, endIdx: -1 };
  }

  const startIdx = Math.max(0, Math.floor(from));
  const endIdx = Math.min(totalBars - 1, Math.ceil(to));
  return { from, to, startIdx, endIdx };
}

export function indexToX(
  index: number,
  fromLogical: number,
  visibleBars: number,
  plotLeft: number,
  plotWidth: number
): number {
  if (visibleBars <= 0 || plotWidth <= 0) return plotLeft;
  const slotWidth = plotWidth / visibleBars;
  return plotLeft + (index - fromLogical + 0.5) * slotWidth;
}

export function xToFloatIndex(
  x: number,
  fromLogical: number,
  visibleBars: number,
  plotLeft: number,
  plotWidth: number
): number {
  if (visibleBars <= 0 || plotWidth <= 0) return fromLogical;
  const slotWidth = plotWidth / visibleBars;
  return fromLogical + (x - plotLeft) / slotWidth - 0.5;
}

export function priceToY(
  price: number,
  bounds: PriceBounds,
  paneTop: number,
  paneHeight: number
): number {
  const span = bounds.max - bounds.min;
  if (span <= 0 || paneHeight <= 0) return paneTop + paneHeight / 2;
  const ratio = (price - bounds.min) / span;
  return paneTop + paneHeight * (1 - ratio);
}

export function yToPrice(
  y: number,
  bounds: PriceBounds,
  paneTop: number,
  paneHeight: number
): number {
  const span = bounds.max - bounds.min;
  if (span <= 0 || paneHeight <= 0) return bounds.min;
  const ratio = 1 - (y - paneTop) / paneHeight;
  return bounds.min + ratio * span;
}

/**
 * Computes auto-scaled price bounds strictly from the visible candle slice
 * (plus any visible overlay points/lines), applying vertical zoom & pan offset.
 */
export function computeVisiblePriceBounds(
  candles: ChartCandle[],
  startIdx: number,
  endIdx: number,
  extraValues: number[],
  viewport: ViewportState
): PriceBounds {
  let min = Infinity;
  let max = -Infinity;

  if (startIdx <= endIdx && candles.length > 0) {
    const safeStart = Math.max(0, startIdx);
    const safeEnd = Math.min(candles.length - 1, endIdx);
    for (let i = safeStart; i <= safeEnd; i++) {
      const c = candles[i];
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }
  }

  for (const v of extraValues) {
    if (Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, max: 100 };
  }

  if (min === max) {
    const pad = min === 0 ? 1 : Math.abs(min) * 0.01;
    min -= pad;
    max += pad;
  }

  const baseSpan = max - min;
  const paddedMin = min - baseSpan * 0.08;
  const paddedMax = max + baseSpan * 0.22; // leave bottom room for volume histogram
  const center = (paddedMin + paddedMax) / 2 + viewport.priceOffset;
  const halfSpan = ((paddedMax - paddedMin) / 2) * viewport.priceScaleFactor;

  return {
    min: center - halfSpan,
    max: center + halfSpan,
  };
}

export function niceTickStep(span: number, targetTickCount = 6): number {
  if (!Number.isFinite(span) || span <= 0 || targetTickCount <= 0) return 1;
  const roughStep = span / targetTickCount;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let niceNorm = 1;
  if (norm >= 5) niceNorm = 5;
  else if (norm >= 2) niceNorm = 2;
  else if (norm >= 1) niceNorm = 1;
  return niceNorm * mag;
}

export function generatePriceTicks(
  bounds: PriceBounds,
  targetTickCount = 6
): number[] {
  const span = bounds.max - bounds.min;
  if (!Number.isFinite(span) || span <= 0) return [];
  const step = niceTickStep(span, targetTickCount);
  const first = Math.ceil(bounds.min / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= bounds.max; v += step) {
    // Avoid float precision noise
    ticks.push(Number(v.toPrecision(10)));
    if (ticks.length > 20) break;
  }
  return ticks;
}

export function formatChartPrice(value: number, span?: number): string {
  if (!Number.isFinite(value)) return '—';
  const absSpan = span !== undefined ? Math.abs(span) : Math.abs(value);
  if (absSpan < 0.05) return value.toFixed(5);
  if (absSpan < 1) return value.toFixed(4);
  if (Math.abs(value) < 10) return value.toFixed(4);
  return value.toFixed(2);
}

/**
 * Computes cursor-anchored zoom viewport so the bar under `pivotX` remains stationary.
 */
export function computeZoomedViewport(
  viewport: ViewportState,
  totalBars: number,
  scaleFactor: number,
  pivotRatioX: number
): ViewportState {
  const clampedRatio = Math.max(0, Math.min(1, pivotRatioX));
  const oldFrom = viewport.rightLogical - viewport.visibleBars;
  const pivotLogical = oldFrom + clampedRatio * viewport.visibleBars;

  const maxBars = Math.max(MIN_VISIBLE_BARS, Math.min(MAX_VISIBLE_BARS, Math.max(totalBars * 3, 200)));
  const nextVisible = Math.max(
    MIN_VISIBLE_BARS,
    Math.min(maxBars, viewport.visibleBars * scaleFactor)
  );

  const nextFrom = pivotLogical - clampedRatio * nextVisible;
  const nextRight = clampRightLogical(nextFrom + nextVisible, totalBars, nextVisible);

  return {
    ...viewport,
    visibleBars: nextVisible,
    rightLogical: nextRight,
  };
}

export function clampRightLogical(
  rightLogical: number,
  totalBars: number,
  visibleBars: number
): number {
  if (totalBars === 0) return visibleBars;
  const minRight = Math.min(totalBars - 1, Math.max(3, visibleBars * 0.15));
  const maxRight = totalBars - 1 + visibleBars * 0.75;
  return Math.max(minRight, Math.min(maxRight, rightLogical));
}

/**
 * Beyond-TradingView Feature #1:
 * Computes a Visible-Range Volume Profile (Volume-at-Price histogram + VPOC)
 * directly from the candles currently in view.
 */
export function computeVolumeProfile(
  candles: ChartCandle[],
  startIdx: number,
  endIdx: number,
  bounds: PriceBounds,
  binCount = 22
): { bins: VolumeProfileBin[]; vpocPrice: number | null; maxBinVolume: number } {
  if (
    candles.length === 0 ||
    startIdx > endIdx ||
    binCount <= 0 ||
    bounds.max <= bounds.min
  ) {
    return { bins: [], vpocPrice: null, maxBinVolume: 0 };
  }

  const safeStart = Math.max(0, startIdx);
  const safeEnd = Math.min(candles.length - 1, endIdx);

  let sliceMin = Infinity;
  let sliceMax = -Infinity;
  let totalVol = 0;

  for (let i = safeStart; i <= safeEnd; i++) {
    const c = candles[i];
    if (c.low < sliceMin) sliceMin = c.low;
    if (c.high > sliceMax) sliceMax = c.high;
    if (c.volume > 0) totalVol += c.volume;
  }

  if (totalVol <= 0 || !Number.isFinite(sliceMin) || sliceMax <= sliceMin) {
    return { bins: [], vpocPrice: null, maxBinVolume: 0 };
  }

  const binHeight = (sliceMax - sliceMin) / binCount;
  const volumes = new Float64Array(binCount);

  for (let i = safeStart; i <= safeEnd; i++) {
    const c = candles[i];
    if (c.volume <= 0) continue;
    const typical = (c.high + c.low + c.close) / 3;
    const rawBin = Math.floor((typical - sliceMin) / binHeight);
    const binIdx = Math.max(0, Math.min(binCount - 1, rawBin));
    volumes[binIdx] += c.volume;
  }

  let maxBinVolume = 0;
  let vpocIdx = -1;
  for (let b = 0; b < binCount; b++) {
    if (volumes[b] > maxBinVolume) {
      maxBinVolume = volumes[b];
      vpocIdx = b;
    }
  }

  const bins: VolumeProfileBin[] = [];
  for (let b = 0; b < binCount; b++) {
    const lowPrice = sliceMin + b * binHeight;
    const highPrice = lowPrice + binHeight;
    bins.push({
      lowPrice,
      highPrice,
      midPrice: (lowPrice + highPrice) / 2,
      volume: volumes[b],
      isVpoc: b === vpocIdx && maxBinVolume > 0,
    });
  }

  return {
    bins,
    vpocPrice: vpocIdx >= 0 ? bins[vpocIdx].midPrice : null,
    maxBinVolume,
  };
}

/**
 * Beyond-TradingView Feature #2:
 * Detects missing interval gaps in the visible candle slice instead of silently
 * stitching discontinuous bars together.
 */
export function detectMissingIntervals(
  candles: ChartCandle[],
  startIdx: number,
  endIdx: number,
  interval: ChartInterval
): GapMarker[] {
  if (candles.length < 2 || startIdx >= endIdx) return [];
  const step = intervalSeconds(interval);
  const threshold = step * 1.5;
  // For equities on 1min/5min/15min/1h, overnight/weekend gaps are expected,
  // but surfacing large breaks explicitly helps traders avoid false slope assumptions.
  const gaps: GapMarker[] = [];
  const safeStart = Math.max(1, startIdx);
  const safeEnd = Math.min(candles.length - 1, endIdx);

  for (let i = safeStart; i <= safeEnd; i++) {
    const delta = candles[i].time - candles[i - 1].time;
    if (delta > threshold) {
      const missingBars = Math.max(1, Math.round(delta / step) - 1);
      gaps.push({
        afterIndex: i,
        prevTime: candles[i - 1].time,
        nextTime: candles[i].time,
        missingBars,
      });
    }
  }

  return gaps;
}

/**
 * Beyond-TradingView Feature #3:
 * Computes Shift+Drag Range & Volatility-Normalized (ATR) Move Inspection.
 */
export function computeATR(candles: ChartCandle[], endIdx: number, period = 14): number | null {
  if (endIdx < period || candles.length <= period) return null;
  const start = Math.max(1, endIdx - period + 1);
  let trSum = 0;
  let count = 0;

  for (let i = start; i <= endIdx; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    if (Number.isFinite(tr)) {
      trSum += tr;
      count += 1;
    }
  }

  return count > 0 ? trSum / count : null;
}

export function formatDurationSeconds(seconds: number): string {
  const abs = Math.max(0, Math.round(seconds));
  if (abs < 3600) return `${Math.round(abs / 60)}m`;
  if (abs < 86400) {
    const h = Math.floor(abs / 3600);
    const m = Math.round((abs % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(abs / 86400);
  const h = Math.round((abs % 86400) / 3600);
  return h > 0 ? `${d}d ${h}h` : `${d}d`;
}

export function computeRangeMeasurement(
  candles: ChartCandle[],
  idxA: number,
  idxB: number,
  priceA: number,
  priceB: number
): MeasureSummary | null {
  if (candles.length === 0) return null;
  const startIdx = Math.max(0, Math.min(candles.length - 1, Math.min(idxA, idxB)));
  const endIdx = Math.max(0, Math.min(candles.length - 1, Math.max(idxA, idxB)));
  const isForward = idxB >= idxA;
  const startPrice = isForward ? priceA : priceB;
  const endPrice = isForward ? priceB : priceA;

  if (!Number.isFinite(startPrice) || !Number.isFinite(endPrice) || startPrice <= 0) {
    return null;
  }

  const deltaPrice = endPrice - startPrice;
  const deltaPct = (deltaPrice / startPrice) * 100;
  const barCount = endIdx - startIdx + 1;
  const durationSec = Math.max(0, candles[endIdx].time - candles[startIdx].time);
  const atrValue = computeATR(candles, endIdx, 14);
  const atrMultiple =
    atrValue && atrValue > 0 ? Math.abs(deltaPrice) / atrValue : null;

  return {
    startIdx,
    endIdx,
    startPrice,
    endPrice,
    deltaPrice,
    deltaPct,
    barCount,
    durationLabel: formatDurationSeconds(durationSec),
    atrValue,
    atrMultiple,
  };
}

