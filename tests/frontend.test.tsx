// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TradingChart from '@/components/TradingChart';
import { Candle, IndicatorId } from '@/lib/types';

function buildSeries(count: number, startTime = 1_700_000_040): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const t = startTime + i * 60;
    return {
      time: t,
      datetime: '2026-12-13 10:00:00',
      open: 100 + i * 0.1,
      high: 101 + i * 0.1,
      low: 99 + i * 0.1,
      close: 100.5 + i * 0.1,
      volume: 1000 + i,
    };
  });
}

describe('TradingChart Wrapper Integration (Custom Canvas Engine)', () => {
  let container: HTMLDivElement;
  let root: Root;
  const disconnectMock = vi.fn();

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
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => mockCtx as unknown as CanvasRenderingContext2D
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      disconnect = disconnectMock;
      unobserve = vi.fn();
    } as unknown as typeof ResizeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    };
    globalThis.cancelAnimationFrame = vi.fn();

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('mounts a single custom canvas, applies live ticks & timeframe switches, and cleans up on unmount', () => {
    const initialCandles = buildSeries(30);
    const indicators = new Set<IndicatorId>(['ema20', 'rsi14']);

    act(() => {
      root.render(
        React.createElement(TradingChart, {
          symbol: 'AAPL',
          interval: '1min',
          candles: initialCandles,
          latestTick: null,
          activeIndicators: indicators,
          annotations: [],
        })
      );
    });

    const canvases = container.querySelectorAll('canvas');
    expect(canvases).toHaveLength(1);

    const tick: Candle = {
      ...initialCandles[initialCandles.length - 1],
      close: 105.5,
      high: 106,
    };

    act(() => {
      root.render(
        React.createElement(TradingChart, {
          symbol: 'AAPL',
          interval: '1min',
          candles: initialCandles,
          latestTick: tick,
          activeIndicators: indicators,
          annotations: [],
        })
      );
    });

    expect(container.querySelectorAll('canvas')).toHaveLength(1);
    expect(mockCtx.fillRect).toHaveBeenCalled();

    const bars5m = buildSeries(25, 1_700_010_000);
    act(() => {
      root.render(
        React.createElement(TradingChart, {
          symbol: 'AAPL',
          interval: '5min',
          candles: bars5m,
          latestTick: null,
          activeIndicators: indicators,
          annotations: [],
        })
      );
    });
    expect(container.querySelectorAll('canvas')).toHaveLength(1);

    act(() => {
      root.unmount();
    });
    expect(disconnectMock).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('triggers onLoadMoreHistory when panning/zooming past left threshold after settle', () => {
    const onLoadMore = vi.fn();
    const initialCandles = buildSeries(30);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10_000);

    act(() => {
      root.render(
        React.createElement(TradingChart, {
          symbol: 'AAPL',
          interval: '1min',
          candles: initialCandles,
          latestTick: null,
          activeIndicators: new Set<IndicatorId>(),
          annotations: [],
          onLoadMoreHistory: onLoadMore,
        })
      );
    });

    nowSpy.mockReturnValue(12_000);
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(
      new WheelEvent('wheel', { deltaY: 80, ctrlKey: true, cancelable: true })
    );

    expect(onLoadMore).toHaveBeenCalledWith(initialCandles[0].time);
    nowSpy.mockRestore();
  });
});
