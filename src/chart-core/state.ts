import {
  AggregationState,
  applyTickToCandle,
  mergeCandleIntoHistory,
} from '../lib/candle-aggregator';
import {
  BollingerPoint,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  computeVWAP,
  LinePoint,
  MacdPoint,
} from '../lib/indicators';
import {
  clampRightLogical,
  computeRangeMeasurement,
  computeVisiblePriceBounds,
  computeVolumeProfile,
  computeZoomedViewport,
  DEFAULT_RIGHT_OFFSET_BARS,
  detectMissingIntervals,
  getVisibleLogicalRange,
  MAX_VISIBLE_BARS,
  MIN_VISIBLE_BARS,
} from './scales';
import {
  ChartAnnotation,
  ChartCandle,
  ChartIndicatorId,
  ChartInterval,
  ChartSnapshot,
  ChartTickInput,
  GapMarker,
  MeasureSummary,
  PriceBounds,
  ViewportState,
  VisibleLogicalRange,
  VolumeProfileBin,
} from './types';

export interface IndicatorCache {
  ema20: Map<number, number>;
  ema50: Map<number, number>;
  sma20: Map<number, number>;
  vwap: Map<number, number>;
  bb20: Map<number, BollingerPoint>;
  rsi14: Map<number, number>;
  macd: Map<number, MacdPoint>;
}

export interface CrosshairState {
  active: boolean;
  x: number;
  y: number;
  hoverIndex: number | null;
}

export interface MeasureDragState {
  active: boolean;
  startIndex: number;
  startPrice: number;
  endIndex: number;
  endPrice: number;
}

function toPointMap(points: LinePoint[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const p of points) m.set(p.time, p.value);
  return m;
}

/**
 * Pure, DOM-free chart state container.
 * Keeps raw series encapsulated inside the instance (never on globals/DOM)
 * and computes only visible-slice bounds & metrics for rendering.
 */
export class ChartStateModel {
  #symbol = 'BTC/USD';
  #interval: ChartInterval = '1min';
  #candles: ChartCandle[] = [];
  #aggState: AggregationState = { candle: null };
  #activeIndicators = new Set<ChartIndicatorId>(['ema20', 'rsi14']);
  #annotations: ChartAnnotation[] = [];
  #showVolumeProfile = true;
  #showGapMarkers = true;

  #viewport: ViewportState = {
    visibleBars: 90,
    rightLogical: 95,
    priceScaleFactor: 1,
    priceOffset: 0,
  };

  #crosshair: CrosshairState = {
    active: false,
    x: 0,
    y: 0,
    hoverIndex: null,
  };

  #measureDrag: MeasureDragState | null = null;
  #indicators: IndicatorCache = {
    ema20: new Map(),
    ema50: new Map(),
    sma20: new Map(),
    vwap: new Map(),
    bb20: new Map(),
    rsi14: new Map(),
    macd: new Map(),
  };

  get symbol(): string {
    return this.#symbol;
  }

  get interval(): ChartInterval {
    return this.#interval;
  }

  get totalBars(): number {
    return this.#candles.length;
  }

  get viewport(): ViewportState {
    return { ...this.#viewport };
  }

  get activeIndicators(): Set<ChartIndicatorId> {
    return new Set(this.#activeIndicators);
  }

  get annotations(): ChartAnnotation[] {
    return [...this.#annotations];
  }

  get showVolumeProfile(): boolean {
    return this.#showVolumeProfile;
  }

  get showGapMarkers(): boolean {
    return this.#showGapMarkers;
  }

  get crosshair(): CrosshairState {
    return { ...this.#crosshair };
  }

  get candles(): readonly ChartCandle[] {
    return this.#candles;
  }

  get indicatorCache(): IndicatorCache {
    return this.#indicators;
  }

  setShowVolumeProfile(enabled: boolean): void {
    this.#showVolumeProfile = enabled;
  }

  setShowGapMarkers(enabled: boolean): void {
    this.#showGapMarkers = enabled;
  }

  setAnnotations(annotations: ChartAnnotation[]): void {
    this.#annotations = [...annotations];
  }

  setIndicators(indicators: Iterable<ChartIndicatorId>): void {
    this.#activeIndicators = new Set(indicators);
    this.#recomputeAllIndicators();
  }

  setTimeframe(interval: ChartInterval, symbol?: string): void {
    this.#interval = interval;
    if (symbol) {
      this.#symbol = symbol.trim().toUpperCase();
    }
  }

  setHistory(
    rawCandles: ChartCandle[],
    interval?: ChartInterval,
    options?: { symbol?: string; preserveViewport?: boolean }
  ): void {
    const prevCount = this.#candles.length;
    const prevFirstTime = prevCount > 0 ? this.#candles[0].time : null;
    const prevRight = this.#viewport.rightLogical;

    if (interval) this.#interval = interval;
    if (options?.symbol) this.#symbol = options.symbol.trim().toUpperCase();

    const seen = new Set<number>();
    const clean: ChartCandle[] = [];
    for (const c of rawCandles) {
      if (
        !c ||
        !Number.isFinite(c.time) ||
        !Number.isFinite(c.open) ||
        !Number.isFinite(c.high) ||
        !Number.isFinite(c.low) ||
        !Number.isFinite(c.close) ||
        c.open <= 0 ||
        c.high <= 0 ||
        c.low <= 0 ||
        c.close <= 0 ||
        seen.has(c.time)
      ) {
        continue;
      }
      seen.add(c.time);
      clean.push({
        time: Math.floor(c.time),
        datetime: c.datetime,
        open: c.open,
        high: Math.max(c.high, c.open, c.close),
        low: Math.min(c.low, c.open, c.close),
        close: c.close,
        volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
      });
    }
    clean.sort((a, b) => a.time - b.time);

    this.#candles = clean;
    this.#aggState = {
      candle: clean.length > 0 ? { ...clean[clean.length - 1] } : null,
    };
    this.#measureDrag = null;
    this.#recomputeAllIndicators();

    const wasPrepended =
      options?.preserveViewport &&
      prevFirstTime !== null &&
      clean.length > prevCount &&
      clean[0].time < prevFirstTime;

    if (wasPrepended) {
      const added = clean.length - prevCount;
      this.#viewport.rightLogical = clampRightLogical(
        prevRight + added,
        clean.length,
        this.#viewport.visibleBars
      );
    } else if (!options?.preserveViewport) {
      this.fitContent();
    }
  }

  /**
   * Applies either a pre-aggregated Candle or a raw { price, timestamp, dayVolume? } tick.
   * Rejects invalid, duplicate, and out-of-order ticks deterministically.
   */
  pushTick(input: ChartCandle | ChartTickInput): {
    accepted: boolean;
    rolledOver: boolean;
  } {
    const isFullCandle =
      'open' in input && 'high' in input && 'low' in input && 'close' in input;

    if (isFullCandle) {
      const c = input as ChartCandle;
      if (
        !Number.isFinite(c.time) ||
        !Number.isFinite(c.open) ||
        !Number.isFinite(c.high) ||
        !Number.isFinite(c.low) ||
        !Number.isFinite(c.close) ||
        c.open <= 0 ||
        c.close <= 0
      ) {
        return { accepted: false, rolledOver: false };
      }
      const last =
        this.#candles.length > 0
          ? this.#candles[this.#candles.length - 1]
          : null;
      if (last && c.time < last.time) {
        return { accepted: false, rolledOver: false };
      }
      const rolledOver = Boolean(last && c.time > last.time);
      this.#candles = mergeCandleIntoHistory(this.#candles, c, 1000);
      this.#aggState = {
        candle: { ...this.#candles[this.#candles.length - 1] },
      };
      if (rolledOver && this.#viewport.rightLogical >= this.#candles.length - 3) {
        this.#viewport.rightLogical += 1;
      }
      this.#updateTailIndicators();
      return { accepted: true, rolledOver };
    }

    const tick = input as ChartTickInput;
    const res = applyTickToCandle(this.#aggState, tick, this.#interval);
    if (res.ignored || !res.state.candle) {
      return { accepted: false, rolledOver: false };
    }

    this.#aggState = res.state;
    this.#candles = mergeCandleIntoHistory(
      this.#candles,
      res.state.candle,
      1000
    );
    if (res.rolledOver && this.#viewport.rightLogical >= this.#candles.length - 3) {
      this.#viewport.rightLogical += 1;
    }
    this.#updateTailIndicators();
    return { accepted: true, rolledOver: res.rolledOver };
  }

  fitContent(): void {
    const count = this.#candles.length;
    const visible = Math.max(
      MIN_VISIBLE_BARS,
      Math.min(MAX_VISIBLE_BARS, count > 0 ? count + DEFAULT_RIGHT_OFFSET_BARS : 90)
    );
    this.#viewport = {
      visibleBars: visible,
      rightLogical:
        count > 0 ? count - 1 + DEFAULT_RIGHT_OFFSET_BARS : visible,
      priceScaleFactor: 1,
      priceOffset: 0,
    };
  }

  resetPriceScale(): void {
    this.#viewport.priceScaleFactor = 1;
    this.#viewport.priceOffset = 0;
  }

  panByPixels(dx: number, plotWidth: number): void {
    if (plotWidth <= 0 || this.#candles.length === 0) return;
    const barShift = (dx / plotWidth) * this.#viewport.visibleBars;
    this.#viewport.rightLogical = clampRightLogical(
      this.#viewport.rightLogical - barShift,
      this.#candles.length,
      this.#viewport.visibleBars
    );
  }

  panPriceByPixels(dy: number, paneHeight: number, bounds: PriceBounds): void {
    if (paneHeight <= 0) return;
    const span = bounds.max - bounds.min;
    const deltaPrice = (dy / paneHeight) * span;
    this.#viewport.priceOffset += deltaPrice;
  }

  zoomAtRatio(scaleFactor: number, pivotRatioX: number): void {
    this.#viewport = computeZoomedViewport(
      this.#viewport,
      this.#candles.length,
      scaleFactor,
      pivotRatioX
    );
  }

  scalePriceAxis(dy: number): void {
    const factor = Math.exp(dy * 0.006);
    this.#viewport.priceScaleFactor = Math.max(
      0.2,
      Math.min(5, this.#viewport.priceScaleFactor * factor)
    );
  }

  setCrosshair(x: number, y: number, hoverIndex: number | null): void {
    this.#crosshair = {
      active: true,
      x,
      y,
      hoverIndex:
        hoverIndex !== null &&
        hoverIndex >= 0 &&
        hoverIndex < this.#candles.length
          ? hoverIndex
          : null,
    };
  }

  clearCrosshair(): void {
    this.#crosshair = { active: false, x: 0, y: 0, hoverIndex: null };
  }

  startMeasure(index: number, price: number): void {
    if (this.#candles.length === 0) return;
    const clamped = Math.max(0, Math.min(this.#candles.length - 1, index));
    this.#measureDrag = {
      active: true,
      startIndex: clamped,
      startPrice: price,
      endIndex: clamped,
      endPrice: price,
    };
  }

  updateMeasure(index: number, price: number): void {
    if (!this.#measureDrag || this.#candles.length === 0) return;
    this.#measureDrag.endIndex = Math.max(
      0,
      Math.min(this.#candles.length - 1, index)
    );
    this.#measureDrag.endPrice = price;
  }

  finishMeasure(): void {
    if (this.#measureDrag) {
      this.#measureDrag.active = false;
    }
  }

  clearMeasure(): void {
    this.#measureDrag = null;
  }

  getVisibleRange(): VisibleLogicalRange {
    return getVisibleLogicalRange(this.#candles.length, this.#viewport);
  }

  getVisibleFrameData(): {
    range: VisibleLogicalRange;
    bounds: PriceBounds;
    volumeProfile: {
      bins: VolumeProfileBin[];
      vpocPrice: number | null;
      maxBinVolume: number;
    };
    gaps: GapMarker[];
    measure: MeasureSummary | null;
    measureDrag: MeasureDragState | null;
  } {
    const range = this.getVisibleRange();
    const extraValues: number[] = [];

    if (range.startIdx <= range.endIdx) {
      for (let i = range.startIdx; i <= range.endIdx; i++) {
        const t = this.#candles[i].time;
        if (this.#activeIndicators.has('ema20')) {
          const v = this.#indicators.ema20.get(t);
          if (v !== undefined) extraValues.push(v);
        }
        if (this.#activeIndicators.has('ema50')) {
          const v = this.#indicators.ema50.get(t);
          if (v !== undefined) extraValues.push(v);
        }
        if (this.#activeIndicators.has('sma20')) {
          const v = this.#indicators.sma20.get(t);
          if (v !== undefined) extraValues.push(v);
        }
        if (this.#activeIndicators.has('vwap')) {
          const v = this.#indicators.vwap.get(t);
          if (v !== undefined) extraValues.push(v);
        }
        if (this.#activeIndicators.has('bb20')) {
          const bb = this.#indicators.bb20.get(t);
          if (bb) {
            extraValues.push(bb.upper, bb.lower);
          }
        }
      }
    }

    const bounds = computeVisiblePriceBounds(
      this.#candles,
      range.startIdx,
      range.endIdx,
      extraValues,
      this.#viewport
    );

    const volumeProfile = this.#showVolumeProfile
      ? computeVolumeProfile(
          this.#candles,
          range.startIdx,
          range.endIdx,
          bounds,
          22
        )
      : { bins: [], vpocPrice: null, maxBinVolume: 0 };

    const gaps = this.#showGapMarkers
      ? detectMissingIntervals(
          this.#candles,
          range.startIdx,
          range.endIdx,
          this.#interval
        )
      : [];

    const measure = this.#measureDrag
      ? computeRangeMeasurement(
          this.#candles,
          this.#measureDrag.startIndex,
          this.#measureDrag.endIndex,
          this.#measureDrag.startPrice,
          this.#measureDrag.endPrice
        )
      : null;

    return {
      range,
      bounds,
      volumeProfile,
      gaps,
      measure,
      measureDrag: this.#measureDrag ? { ...this.#measureDrag } : null,
    };
  }

  getSnapshot(): ChartSnapshot {
    const frame = this.getVisibleFrameData();
    const latest =
      this.#candles.length > 0
        ? { ...this.#candles[this.#candles.length - 1] }
        : null;
    const hovered =
      this.#crosshair.hoverIndex !== null &&
      this.#candles[this.#crosshair.hoverIndex]
        ? { ...this.#candles[this.#crosshair.hoverIndex] }
        : null;

    return {
      symbol: this.#symbol,
      interval: this.#interval,
      totalBars: this.#candles.length,
      visibleRange: frame.range,
      priceBounds: frame.bounds,
      latestCandle: latest,
      hoveredCandle: hovered,
      activeIndicators: Array.from(this.#activeIndicators),
      gapCount: frame.gaps.length,
      vpocPrice: frame.volumeProfile.vpocPrice,
      measure: frame.measure,
    };
  }

  #recomputeAllIndicators(): void {
    const c = this.#candles;
    this.#indicators = {
      ema20: this.#activeIndicators.has('ema20')
        ? toPointMap(computeEMA(c, 20))
        : new Map(),
      ema50: this.#activeIndicators.has('ema50')
        ? toPointMap(computeEMA(c, 50))
        : new Map(),
      sma20: this.#activeIndicators.has('sma20')
        ? toPointMap(computeSMA(c, 20))
        : new Map(),
      vwap: this.#activeIndicators.has('vwap')
        ? toPointMap(computeVWAP(c))
        : new Map(),
      bb20: this.#activeIndicators.has('bb20')
        ? new Map(computeBollingerBands(c, 20, 2).map((b) => [b.time, b]))
        : new Map(),
      rsi14: this.#activeIndicators.has('rsi14')
        ? toPointMap(computeRSI(c, 14))
        : new Map(),
      macd: this.#activeIndicators.has('macd')
        ? new Map(computeMACD(c, 12, 26, 9).map((m) => [m.time, m]))
        : new Map(),
    };
  }

  #updateTailIndicators(): void {
    const c = this.#candles;
    if (c.length === 0) return;

    if (this.#activeIndicators.has('ema20')) {
      const pts = computeEMA(c, 20);
      if (pts.length) this.#indicators.ema20.set(pts[pts.length - 1].time, pts[pts.length - 1].value);
    }
    if (this.#activeIndicators.has('ema50')) {
      const pts = computeEMA(c, 50);
      if (pts.length) this.#indicators.ema50.set(pts[pts.length - 1].time, pts[pts.length - 1].value);
    }
    if (this.#activeIndicators.has('sma20')) {
      const pts = computeSMA(c.slice(-25), 20);
      if (pts.length) this.#indicators.sma20.set(pts[pts.length - 1].time, pts[pts.length - 1].value);
    }
    if (this.#activeIndicators.has('vwap')) {
      const pts = computeVWAP(c);
      if (pts.length) this.#indicators.vwap.set(pts[pts.length - 1].time, pts[pts.length - 1].value);
    }
    if (this.#activeIndicators.has('bb20')) {
      const pts = computeBollingerBands(c.slice(-25), 20, 2);
      if (pts.length) this.#indicators.bb20.set(pts[pts.length - 1].time, pts[pts.length - 1]);
    }
    if (this.#activeIndicators.has('rsi14')) {
      const pts = computeRSI(c, 14);
      if (pts.length) this.#indicators.rsi14.set(pts[pts.length - 1].time, pts[pts.length - 1].value);
    }
    if (this.#activeIndicators.has('macd')) {
      const pts = computeMACD(c, 12, 26, 9);
      if (pts.length) this.#indicators.macd.set(pts[pts.length - 1].time, pts[pts.length - 1]);
    }
  }
}

