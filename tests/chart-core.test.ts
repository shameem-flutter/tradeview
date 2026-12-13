// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChartStateModel,
  computeRangeMeasurement,
  computeVisiblePriceBounds,
  computeVolumeProfile,
  createChart,
  detectMissingIntervals,
  generatePriceTicks,
  indexToX,
  priceToY,
  xToFloatIndex,
  yToPrice,
} from '@/chart-core';
import { ChartCandle } from '@/chart-core/types';

function makeSeries(
  count: number,
  options?: { start?: number; step?: number; gapAt?: number; gapBars?: number }
): ChartCandle[] {
  const start = options?.start ?? 1_700_000_040;
  const step = options?.step ?? 60;
  let offset = 0;

  return Array.from({ length: count }, (_, i) => {
    if (options?.gapAt === i && options.gapBars) {
      offset += options.gapBars * step;
    }
    const t = start + i * step + offset;
    const base = 100 + Math.sin(i / 4) * 5 + i * 0.2;
    return {
      time: t,
      datetime: new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19),
      open: Number(base.toFixed(2)),
      high: Number((base + 1.5).toFixed(2)),
      low: Number((base - 1.5).toFixed(2)),
      close: Number((base + 0.5).toFixed(2)),
      volume: 1000 + i * 50,
    };
  });
}

describe('Chart Core Scales & Analytical Features (Pure Math)', () => {
  it('maps index <-> X and price <-> Y accurately and generates clean price ticks', () => {
    const bounds = { min: 100, max: 200 };
    const yTop = priceToY(200, bounds, 0, 400);
    const yBot = priceToY(100, bounds, 0, 400);
    expect(yTop).toBe(0);
    expect(yBot).toBe(400);
    expect(yToPrice(200, bounds, 0, 400)).toBeCloseTo(150, 5);

    const x = indexToX(10, 0, 20, 0, 200);
    const floatIdx = xToFloatIndex(x, 0, 20, 0, 200);
    expect(floatIdx).toBeCloseTo(10, 5);

    const ticks = generatePriceTicks(bounds, 5);
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    expect(ticks[0]).toBeGreaterThanOrEqual(100);
  });

  it('computes visible-slice price bounds without offscreen distortion', () => {
    const series = makeSeries(30);
    // Inject massive offscreen spike at index 0
    series[0].high = 99999;

    const visibleBounds = computeVisiblePriceBounds(series, 10, 29, [], {
      visibleBars: 20,
      rightLogical: 29,
      priceScaleFactor: 1,
      priceOffset: 0,
    });
    expect(visibleBounds.max).toBeLessThan(200);
  });

  it('computes Visible-Range Volume Profile and identifies VPOC', () => {
    const series = makeSeries(20);
    series[10].volume = 500_000; // dominant volume node
    const bounds = { min: 90, max: 120 };
    const vp = computeVolumeProfile(series, 0, 19, bounds, 12);

    expect(vp.bins).toHaveLength(12);
    expect(vp.vpocPrice).not.toBeNull();
    expect(vp.bins.filter((b) => b.isVpoc)).toHaveLength(1);
    const typical10 = (series[10].high + series[10].low + series[10].close) / 3;
    expect(Math.abs((vp.vpocPrice ?? 0) - typical10)).toBeLessThan(2);
  });

  it('detects missing-interval gaps explicitly', () => {
    const series = makeSeries(20, { gapAt: 8, gapBars: 5 });
    const gaps = detectMissingIntervals(series, 0, 19, '1min');
    expect(gaps).toHaveLength(1);
    expect(gaps[0].afterIndex).toBe(8);
    expect(gaps[0].missingBars).toBe(5);
  });

  it('computes Shift+Drag range & ATR multiple measurement', () => {
    const series = makeSeries(25);
    const measure = computeRangeMeasurement(series, 5, 20, 100, 110);
    expect(measure).not.toBeNull();
    expect(measure?.deltaPrice).toBe(10);
    expect(measure?.deltaPct).toBeCloseTo(10, 2);
    expect(measure?.barCount).toBe(16);
    expect(measure?.durationLabel).toBe('15m');
    expect(measure?.atrValue).toBeGreaterThan(0);
    expect(measure?.atrMultiple).toBeGreaterThan(0);
  });
});

describe('ChartStateModel Encapsulation & Tick Handling', () => {
  it('filters invalid bars, rejects duplicates/out-of-order ticks, and rolls over intervals', () => {
    const model = new ChartStateModel();
    const series = makeSeries(30);
    model.setHistory(series, '1min', { symbol: 'BTC/USD' });

    const last = series[series.length - 1];

    // Out-of-order tick ignored
    const late = model.pushTick({ price: 99, timestamp: last.time - 120 });
    expect(late.accepted).toBe(false);

    // Same-bar raw tick updates OHLC
    const sameBar = model.pushTick({
      price: last.high + 5,
      timestamp: last.time + 15,
      dayVolume: 2000,
    });
    expect(sameBar.accepted).toBe(true);
    expect(sameBar.rolledOver).toBe(false);
    expect(model.getSnapshot().latestCandle?.high).toBe(last.high + 5);

    // Duplicate tick rejected
    const dup = model.pushTick({
      price: last.high + 5,
      timestamp: last.time + 15,
      dayVolume: 2000,
    });
    expect(dup.accepted).toBe(false);

    // Rollover tick creates new bar
    const nextBar = model.pushTick({
      price: last.close + 1,
      timestamp: last.time + 65,
      dayVolume: 2500,
    });
    expect(nextBar.accepted).toBe(true);
    expect(nextBar.rolledOver).toBe(true);
    expect(model.totalBars).toBe(31);
  });
});

describe('Framework-Agnostic createChart() Imperative API & Cleanup', () => {
  let container: HTMLDivElement;

  const mockCtx = {
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 40 })),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 500, configurable: true });
    document.body.appendChild(container);

    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => mockCtx as unknown as CanvasRenderingContext2D
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
    } as unknown as typeof ResizeObserver;
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      cb(0);
      return 42;
    });
    globalThis.cancelAnimationFrame = vi.fn();
  });

  afterEach(() => {
    container.remove();
  });

  it('mounts canvas, drives full lifecycle (history, ticks, wheel zoom, resize, destroy) with zero DOM data leaks', () => {
    const chart = createChart(container, {
      symbol: 'AAPL',
      interval: '1min',
    });

    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
    // Ensure raw series data is never attached to DOM attributes, dataset, or window
    expect(Array.from(canvas!.attributes).map((a) => a.name).sort()).toEqual([
      'height',
      'style',
      'width',
    ]);
    expect(Object.keys(canvas!.dataset)).toEqual([]);

    const series = makeSeries(40);
    chart.setHistory(series, '1min', { symbol: 'AAPL' });
    expect(chart.getSnapshot().totalBars).toBe(40);
    expect(chart.getSnapshot().vpocPrice).not.toBeNull();

    // Live tick
    chart.pushTick({
      price: 125,
      timestamp: series[series.length - 1].time + 10,
    });
    expect(chart.getSnapshot().latestCandle?.close).toBe(125);

    // Wheel zoom + Ctrl+Pinch zoom
    const beforeSpan =
      chart.getSnapshot().visibleRange.to - chart.getSnapshot().visibleRange.from;
    canvas?.dispatchEvent(
      new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, cancelable: true })
    );
    const afterSpan =
      chart.getSnapshot().visibleRange.to - chart.getSnapshot().visibleRange.from;
    expect(afterSpan).toBeGreaterThan(beforeSpan);

    // Resize & destroy cleanly remove canvas and listeners
    chart.resize(1024, 600);
    chart.destroy();
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('tracks real Data Integrity telemetry and supports Event Replay / Time Travel', () => {
    const model = new ChartStateModel();
    const series = makeSeries(30, { gapAt: 10, gapBars: 3 });
    model.setHistory(series, '1min', { symbol: 'BTC/USD' });

    const last = series[series.length - 1];
    model.pushTick({ price: last.close, timestamp: last.time - 120 }); // out_of_order
    model.pushTick({ price: last.close + 1, timestamp: last.time + 10, dayVolume: 500 });
    model.pushTick({ price: last.close + 1, timestamp: last.time + 10, dayVolume: 500 }); // duplicate
    model.recordIntegrityEvent('reconnect', 'WS reconnected');

    const integrity = model.getIntegritySummary();
    expect(integrity.missingIntervals).toBe(1);
    expect(integrity.outOfOrder).toBe(1);
    expect(integrity.duplicates).toBe(1);
    expect(integrity.reconnects).toBe(1);
    expect(integrity.events.length).toBeGreaterThanOrEqual(4);

    // Event Replay / Time Travel slices history cleanly and restores on exit
    model.enterReplay(12);
    expect(model.getReplayState().active).toBe(true);
    expect(model.totalBars).toBe(13);

    expect(model.stepReplay(1)).toBe(true);
    expect(model.totalBars).toBe(14);

    model.exitReplay();
    expect(model.getReplayState().active).toBe(false);
    expect(model.totalBars).toBe(30);
  });
});

