import { ChartCanvasRenderer, computeChartLayout } from './renderer';
import { priceToY, xToFloatIndex, yToPrice } from './scales';
import { ChartStateModel } from './state';
import {
  ChartAnnotation,
  ChartApi,
  ChartCandle,
  ChartIndicatorId,
  ChartInterval,
  ChartOptions,
  ChartSnapshot,
  ChartTheme,
  ChartTickInput,
  VisibleLogicalRange,
} from './types';

export * from './types';
export { ChartStateModel } from './state';
export * from './scales';
export { DEFAULT_LIGHT_THEME, DEFAULT_DARK_THEME } from './renderer';

/**
 * Creates a self-contained, zero-dependency Canvas2D financial chart inside `container`.
 * Keeps state, scale math, and rendering decoupled so the core engine works in any
 * web context (vanilla JS, TypeScript, React, Vue) and ports cleanly to Flutter.
 */
export function createChart(
  container: HTMLElement,
  options: ChartOptions = {}
): ChartApi {
  const model = new ChartStateModel();
  if (options.interval) {
    model.setTimeframe(options.interval, options.symbol);
  } else if (options.symbol) {
    model.setTimeframe('1min', options.symbol);
  }
  if (options.showVolumeProfile !== undefined) {
    model.setShowVolumeProfile(options.showVolumeProfile);
  }
  if (options.showGapMarkers !== undefined) {
    model.setShowGapMarkers(options.showGapMarkers);
  }

  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.style.userSelect = 'none';
  container.appendChild(canvas);

  const renderer = new ChartCanvasRenderer(canvas, options.theme);
  const rangeListeners = new Set<(range: VisibleLogicalRange) => void>();
  if (options.onVisibleRangeChange) {
    rangeListeners.add(options.onVisibleRangeChange);
  }

  let destroyed = false;
  let rafId: number | null = null;
  let dirty = false;

  type DragMode = 'none' | 'pan' | 'price_scale' | 'time_scale' | 'measure';
  let dragMode: DragMode = 'none';
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastPinchDist: number | null = null;

  const notifyRange = () => {
    const r = model.getVisibleRange();
    for (const cb of rangeListeners) {
      try {
        cb(r);
      } catch {
        // isolate subscriber errors
      }
    }
  };

  const scheduleRender = () => {
    if (destroyed) return;
    dirty = true;
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      if (destroyed || !dirty) return;
      dirty = false;
      renderer.render(model);
    });
  };

  const getLayout = () =>
    computeChartLayout(
      renderer.width || container.clientWidth || 600,
      renderer.height || container.clientHeight || 400,
      model.activeIndicators.has('rsi14'),
      model.activeIndicators.has('macd')
    );

  const doResize = (w?: number, h?: number) => {
    if (destroyed) return;
    const width = w ?? container.clientWidth;
    const height = h ?? container.clientHeight;
    if (width <= 0 || height <= 0) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    renderer.resize(width, height, dpr);
    scheduleRender();
  };

  doResize();

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        doResize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    resizeObserver.observe(container);
  }

  const getLocalCoords = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const onPointerDown = (e: PointerEvent) => {
    if (destroyed) return;
    const { x, y } = getLocalCoords(e.clientX, e.clientY);
    const layout = getLayout();
    lastPointerX = x;
    lastPointerY = y;

    if (e.shiftKey && x <= layout.plotWidth && y <= layout.mainHeight) {
      dragMode = 'measure';
      const frame = model.getVisibleFrameData();
      const idx = Math.round(
        xToFloatIndex(
          x,
          frame.range.from,
          model.viewport.visibleBars,
          layout.plotLeft,
          layout.plotWidth
        )
      );
      const price = yToPrice(y, frame.bounds, layout.mainTop, layout.mainHeight);
      model.startMeasure(idx, price);
      canvas.setPointerCapture?.(e.pointerId);
      scheduleRender();
      return;
    }

    if (!e.shiftKey && model.getVisibleFrameData().measureDrag) {
      model.clearMeasure();
    }

    if (x > layout.plotWidth && y < layout.height - layout.timeAxisHeight) {
      dragMode = 'price_scale';
    } else if (y >= layout.height - layout.timeAxisHeight) {
      dragMode = 'time_scale';
    } else {
      dragMode = 'pan';
    }
    canvas.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (destroyed) return;
    const { x, y } = getLocalCoords(e.clientX, e.clientY);
    const layout = getLayout();
    const frame = model.getVisibleFrameData();

    if (dragMode === 'pan') {
      const dx = x - lastPointerX;
      const dy = y - lastPointerY;
      model.panByPixels(dx, layout.plotWidth);
      if (model.viewport.priceScaleFactor !== 1) {
        model.panPriceByPixels(dy, layout.mainHeight, frame.bounds);
      }
      lastPointerX = x;
      lastPointerY = y;
      notifyRange();
      scheduleRender();
      return;
    }

    if (dragMode === 'price_scale') {
      const dy = y - lastPointerY;
      model.scalePriceAxis(dy);
      lastPointerY = y;
      scheduleRender();
      return;
    }

    if (dragMode === 'time_scale') {
      const dx = x - lastPointerX;
      const factor = Math.exp(-dx * 0.008);
      model.zoomAtRatio(factor, 0.5);
      lastPointerX = x;
      notifyRange();
      scheduleRender();
      return;
    }

    if (dragMode === 'measure') {
      const idx = Math.round(
        xToFloatIndex(
          x,
          frame.range.from,
          model.viewport.visibleBars,
          layout.plotLeft,
          layout.plotWidth
        )
      );
      const price = yToPrice(y, frame.bounds, layout.mainTop, layout.mainHeight);
      model.updateMeasure(idx, price);
      scheduleRender();
      return;
    }

    // Hover crosshair
    const floatIdx = xToFloatIndex(
      x,
      frame.range.from,
      model.viewport.visibleBars,
      layout.plotLeft,
      layout.plotWidth
    );
    const hoverIndex = Math.round(floatIdx);
    model.setCrosshair(x, y, hoverIndex);
    scheduleRender();
  };

  const onPointerUp = (e: PointerEvent) => {
    if (dragMode === 'measure') {
      model.finishMeasure();
      scheduleRender();
    }
    dragMode = 'none';
    if (canvas.hasPointerCapture?.(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const onPointerLeave = () => {
    if (dragMode === 'none') {
      model.clearCrosshair();
      scheduleRender();
    }
  };

  const onDoubleClick = (e: MouseEvent) => {
    const { x } = getLocalCoords(e.clientX, e.clientY);
    const layout = getLayout();
    if (x > layout.plotWidth) {
      model.resetPriceScale();
    } else {
      model.clearMeasure();
      model.fitContent();
      notifyRange();
    }
    scheduleRender();
  };

  const onWheel = (e: WheelEvent) => {
    if (destroyed) return;
    e.preventDefault();
    e.stopPropagation();

    const { x } = getLocalCoords(e.clientX, e.clientY);
    const layout = getLayout();
    const pivotRatio = Math.max(0, Math.min(1, x / Math.max(1, layout.plotWidth)));

    // Horizontal trackpad two-finger swipe pans through history
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && e.deltaX !== 0) {
      model.panByPixels(-e.deltaX, layout.plotWidth);
      notifyRange();
      scheduleRender();
      return;
    }

    // Trackpad pinch (ctrlKey=true) or vertical scroll wheel zooms around cursor
    const sensitivity = e.ctrlKey ? 0.015 : 0.0022;
    const clampedDelta = Math.max(-80, Math.min(80, e.deltaY));
    const scaleFactor = Math.exp(clampedDelta * sensitivity);

    model.zoomAtRatio(scaleFactor, pivotRatio);
    notifyRange();
    scheduleRender();
  };

  // Mobile 2-finger pinch-to-zoom support
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist = Math.hypot(dx, dy);
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length === 2 && lastPinchDist && lastPinchDist > 0) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const nextDist = Math.hypot(dx, dy);
      if (nextDist > 0) {
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const { x } = getLocalCoords(midX, 0);
        const layout = getLayout();
        const pivotRatio = Math.max(
          0,
          Math.min(1, x / Math.max(1, layout.plotWidth))
        );
        const scaleFactor = lastPinchDist / nextDist;
        model.zoomAtRatio(scaleFactor, pivotRatio);
        lastPinchDist = nextDist;
        notifyRange();
        scheduleRender();
      }
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length < 2) {
      lastPinchDist = null;
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('dblclick', onDoubleClick);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd);

  // Keep unused priceToY import check clean if needed
  void priceToY;

  return {
    setHistory(
      candles: ChartCandle[],
      interval?: ChartInterval,
      opts?: { symbol?: string; preserveViewport?: boolean }
    ) {
      if (destroyed) return;
      model.setHistory(candles, interval, opts);
      notifyRange();
      scheduleRender();
    },

    pushTick(tick: ChartCandle | ChartTickInput) {
      if (destroyed) return;
      const res = model.pushTick(tick);
      if (res.accepted) {
        scheduleRender();
      }
    },

    setTimeframe(interval: ChartInterval, symbol?: string) {
      if (destroyed) return;
      model.setTimeframe(interval, symbol);
      scheduleRender();
    },

    setIndicators(indicators: Iterable<ChartIndicatorId>) {
      if (destroyed) return;
      model.setIndicators(indicators);
      scheduleRender();
    },

    setAnnotations(annotations: ChartAnnotation[]) {
      if (destroyed) return;
      model.setAnnotations(annotations);
      scheduleRender();
    },

    setShowVolumeProfile(enabled: boolean) {
      if (destroyed) return;
      model.setShowVolumeProfile(enabled);
      scheduleRender();
    },

    setShowGapMarkers(enabled: boolean) {
      if (destroyed) return;
      model.setShowGapMarkers(enabled);
      scheduleRender();
    },

    setTheme(theme: Partial<ChartTheme>) {
      if (destroyed) return;
      renderer.setTheme(theme);
      scheduleRender();
    },

    fitContent() {
      if (destroyed) return;
      model.fitContent();
      notifyRange();
      scheduleRender();
    },

    resetPriceScale() {
      if (destroyed) return;
      model.resetPriceScale();
      scheduleRender();
    },

    resize(width?: number, height?: number) {
      doResize(width, height);
    },

    subscribeVisibleRange(listener: (range: VisibleLogicalRange) => void) {
      rangeListeners.add(listener);
      return () => {
        rangeListeners.delete(listener);
      };
    },

    getSnapshot(): ChartSnapshot {
      return model.getSnapshot();
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      resizeObserver?.disconnect();
      resizeObserver = null;
      rangeListeners.clear();

      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('dblclick', onDoubleClick);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);

      canvas.remove();
    },
  };
}

