import {
  formatChartPrice,
  generatePriceTicks,
  indexToX,
  priceToY,
} from './scales';
import { ChartStateModel } from './state';
import { ChartCandle, ChartTheme, PriceBounds } from './types';

export const DEFAULT_LIGHT_THEME: ChartTheme = {
  background: '#ffffff',
  grid: '#f4f4f5',
  border: '#e4e4e7',
  text: '#18181b',
  textMuted: '#71717a',
  upColor: '#089981',
  downColor: '#f23645',
  volumeUp: 'rgba(8, 153, 129, 0.22)',
  volumeDown: 'rgba(242, 54, 69, 0.22)',
  crosshair: 'rgba(24, 24, 27, 0.35)',
  crosshairLabelBg: '#18181b',
  crosshairLabelText: '#ffffff',
  vpocColor: '#6366f1',
  volumeProfileBar: 'rgba(99, 102, 241, 0.14)',
  gapMarkerBg: 'rgba(245, 158, 11, 0.08)',
  gapMarkerLine: 'rgba(217, 119, 6, 0.45)',
  measureFill: 'rgba(37, 99, 235, 0.08)',
  measureBorder: '#2563eb',
};

export const DEFAULT_DARK_THEME: ChartTheme = {
  background: '#090d16',
  grid: 'rgba(148, 163, 184, 0.08)',
  border: '#1e293b',
  text: '#f1f5f9',
  textMuted: '#94a3b8',
  upColor: '#10b981',
  downColor: '#f43f5e',
  volumeUp: 'rgba(16, 185, 129, 0.24)',
  volumeDown: 'rgba(244, 63, 94, 0.24)',
  crosshair: 'rgba(148, 163, 184, 0.4)',
  crosshairLabelBg: '#1e293b',
  crosshairLabelText: '#f8fafc',
  vpocColor: '#818cf8',
  volumeProfileBar: 'rgba(129, 140, 248, 0.18)',
  gapMarkerBg: 'rgba(245, 158, 11, 0.12)',
  gapMarkerLine: 'rgba(251, 191, 36, 0.5)',
  measureFill: 'rgba(56, 189, 248, 0.12)',
  measureBorder: '#38bdf8',
};

export interface ChartLayout {
  width: number;
  height: number;
  plotLeft: number;
  plotWidth: number;
  priceAxisWidth: number;
  timeAxisHeight: number;
  mainTop: number;
  mainHeight: number;
  rsiTop: number;
  rsiHeight: number;
  macdTop: number;
  macdHeight: number;
}

export function computeChartLayout(
  width: number,
  height: number,
  hasRsi: boolean,
  hasMacd: boolean
): ChartLayout {
  const priceAxisWidth = width < 480 ? 58 : 72;
  const timeAxisHeight = 26;
  const plotLeft = 0;
  const plotWidth = Math.max(40, width - priceAxisWidth);
  const usableHeight = Math.max(80, height - timeAxisHeight);

  const subCount = (hasRsi ? 1 : 0) + (hasMacd ? 1 : 0);
  const subRatio = subCount === 2 ? 0.18 : subCount === 1 ? 0.22 : 0;
  const subHeight = Math.floor(usableHeight * subRatio);
  const mainHeight = Math.max(40, usableHeight - subHeight * subCount);

  let nextTop = mainHeight;
  const rsiTop = hasRsi ? nextTop : 0;
  const rsiHeight = hasRsi ? subHeight : 0;
  if (hasRsi) nextTop += subHeight;

  const macdTop = hasMacd ? nextTop : 0;
  const macdHeight = hasMacd ? subHeight : 0;

  return {
    width,
    height,
    plotLeft,
    plotWidth,
    priceAxisWidth,
    timeAxisHeight,
    mainTop: 0,
    mainHeight,
    rsiTop,
    rsiHeight,
    macdTop,
    macdHeight,
  };
}

function formatAxisTime(unixSec: number, interval: string): string {
  const d = new Date(unixSec * 1000);
  if (interval === '1day') {
    return d.toISOString().slice(2, 10);
  }
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  if (hh === '00' && mm === '00') {
    return d.toISOString().slice(5, 10);
  }
  return `${hh}:${mm}`;
}

function formatCrosshairTime(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toISOString().replace('T', ' ').slice(5, 16);
}

function crisp(val: number): number {
  return Math.round(val) + 0.5;
}

export class ChartCanvasRenderer {
  #canvas: HTMLCanvasElement;
  #ctx: CanvasRenderingContext2D;
  #theme: ChartTheme;
  #width = 0;
  #height = 0;
  #dpr = 1;

  constructor(canvas: HTMLCanvasElement, theme?: Partial<ChartTheme>) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable');
    }
    this.#canvas = canvas;
    this.#ctx = ctx;
    this.#theme = { ...DEFAULT_LIGHT_THEME, ...theme };
  }

  get width(): number {
    return this.#width;
  }

  get height(): number {
    return this.#height;
  }

  setTheme(theme: Partial<ChartTheme>): void {
    this.#theme = { ...this.#theme, ...theme };
  }

  resize(width: number, height: number, dpr = 1): void {
    const safeW = Math.max(100, Math.floor(width));
    const safeH = Math.max(80, Math.floor(height));
    const safeDpr = Math.max(1, Math.min(3, dpr));

    this.#width = safeW;
    this.#height = safeH;
    this.#dpr = safeDpr;

    this.#canvas.width = Math.floor(safeW * safeDpr);
    this.#canvas.height = Math.floor(safeH * safeDpr);
    this.#canvas.style.width = `${safeW}px`;
    this.#canvas.style.height = `${safeH}px`;
  }

  render(model: ChartStateModel): ChartLayout {
    const ctx = this.#ctx;
    const t = this.#theme;
    const active = model.activeIndicators;
    const hasRsi = active.has('rsi14');
    const hasMacd = active.has('macd');
    const layout = computeChartLayout(this.#width, this.#height, hasRsi, hasMacd);

    ctx.save();
    ctx.scale(this.#dpr, this.#dpr);

    // Background
    ctx.fillStyle = t.background;
    ctx.fillRect(0, 0, layout.width, layout.height);

    const frame = model.getVisibleFrameData();
    const { range, bounds, volumeProfile, gaps, measure, measureDrag } = frame;
    const candles = model.candles;
    const slotWidth = layout.plotWidth / Math.max(1, model.viewport.visibleBars);
    const barBodyWidth = Math.max(1, Math.min(18, slotWidth * 0.68));
    const fontMono =
      '11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.font = fontMono;

    // 1. Main Pane Grid + Price Axis
    this.#drawMainGridAndAxis(ctx, layout, bounds, t);

    // Clip to plot area for series drawing
    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.plotLeft, layout.mainTop, layout.plotWidth, layout.mainHeight);
    ctx.clip();

    // 2. Missing-Interval Gap Markers (rendered behind candles)
    for (const gap of gaps) {
      const xPrev = indexToX(
        gap.afterIndex - 1,
        range.from,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      const xCurr = indexToX(
        gap.afterIndex,
        range.from,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      const xMid = (xPrev + xCurr) / 2;
      const bandW = Math.max(2, Math.min(14, xCurr - xPrev));

      ctx.fillStyle = t.gapMarkerBg;
      ctx.fillRect(xMid - bandW / 2, layout.mainTop, bandW, layout.mainHeight);

      ctx.save();
      ctx.strokeStyle = t.gapMarkerLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(crisp(xMid), layout.mainTop);
      ctx.lineTo(crisp(xMid), layout.mainTop + layout.mainHeight);
      ctx.stroke();
      ctx.restore();

      if (slotWidth >= 3) {
        const label = `gap ${gap.missingBars}b`;
        const tw = ctx.measureText(label).width + 8;
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(xMid - tw / 2, layout.mainTop + 26, tw, 15);
        ctx.fillStyle = '#92400e';
        ctx.fillText(label, xMid - tw / 2 + 4, layout.mainTop + 37);
      }
    }

    // 3. Visible-Range Volume Profile (right edge histogram + VPOC)
    if (volumeProfile.bins.length > 0 && volumeProfile.maxBinVolume > 0) {
      const maxProfileWidth = Math.min(96, layout.plotWidth * 0.16);
      for (const bin of volumeProfile.bins) {
        const yTop = priceToY(
          bin.highPrice,
          bounds,
          layout.mainTop,
          layout.mainHeight
        );
        const yBot = priceToY(
          bin.lowPrice,
          bounds,
          layout.mainTop,
          layout.mainHeight
        );
        const h = Math.max(1, yBot - yTop - 1);
        const w = (bin.volume / volumeProfile.maxBinVolume) * maxProfileWidth;
        ctx.fillStyle = bin.isVpoc
          ? 'rgba(99, 102, 241, 0.28)'
          : t.volumeProfileBar;
        ctx.fillRect(layout.plotWidth - w, yTop, w, h);
      }

      if (volumeProfile.vpocPrice !== null) {
        const vpocY = priceToY(
          volumeProfile.vpocPrice,
          bounds,
          layout.mainTop,
          layout.mainHeight
        );
        ctx.save();
        ctx.strokeStyle = t.vpocColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(layout.plotLeft, crisp(vpocY));
        ctx.lineTo(layout.plotWidth, crisp(vpocY));
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Volume Histogram (bottom 18% of main pane)
    if (range.startIdx <= range.endIdx) {
      let maxVol = 0;
      for (let i = range.startIdx; i <= range.endIdx; i++) {
        if (candles[i].volume > maxVol) maxVol = candles[i].volume;
      }
      if (maxVol > 0) {
        const volZoneHeight = layout.mainHeight * 0.18;
        const volBaseY = layout.mainTop + layout.mainHeight;
        for (let i = range.startIdx; i <= range.endIdx; i++) {
          const c = candles[i];
          if (c.volume <= 0) continue;
          const x = indexToX(
            i,
            range.from,
            model.viewport.visibleBars,
            layout.plotLeft,
            layout.plotWidth
          );
          const h = Math.max(1, (c.volume / maxVol) * volZoneHeight);
          ctx.fillStyle = c.close >= c.open ? t.volumeUp : t.volumeDown;
          ctx.fillRect(
            Math.round(x - barBodyWidth / 2),
            Math.round(volBaseY - h),
            Math.max(1, Math.round(barBodyWidth)),
            Math.round(h)
          );
        }
      }
    }

    // 5. Candlesticks (visible slice ONLY)
    if (range.startIdx <= range.endIdx) {
      for (let i = range.startIdx; i <= range.endIdx; i++) {
        const c = candles[i];
        const x = indexToX(
          i,
          range.from,
          model.viewport.visibleBars,
          layout.plotLeft,
          layout.plotWidth
        );
        const yOpen = priceToY(c.open, bounds, layout.mainTop, layout.mainHeight);
        const yClose = priceToY(c.close, bounds, layout.mainTop, layout.mainHeight);
        const yHigh = priceToY(c.high, bounds, layout.mainTop, layout.mainHeight);
        const yLow = priceToY(c.low, bounds, layout.mainTop, layout.mainHeight);
        const color = c.close >= c.open ? t.upColor : t.downColor;

        // Wick
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(crisp(x), Math.round(yHigh));
        ctx.lineTo(crisp(x), Math.round(yLow));
        ctx.stroke();

        // Body
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(
          Math.round(x - barBodyWidth / 2),
          Math.round(bodyTop),
          Math.max(1, Math.round(barBodyWidth)),
          Math.round(bodyH)
        );
      }
    }

    // 6. Overlay Indicators
    const cache = model.indicatorCache;
    if (range.startIdx <= range.endIdx) {
      if (active.has('bb20')) {
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.bb20.get(time)?.upper,
          'rgba(113, 113, 122, 0.55)',
          1
        );
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.bb20.get(time)?.middle,
          'rgba(113, 113, 122, 0.35)',
          1
        );
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.bb20.get(time)?.lower,
          'rgba(113, 113, 122, 0.55)',
          1
        );
      }
      if (active.has('ema20')) {
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.ema20.get(time),
          '#2563eb',
          1.5
        );
      }
      if (active.has('ema50')) {
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.ema50.get(time),
          '#d97706',
          1.5
        );
      }
      if (active.has('sma20')) {
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.sma20.get(time),
          '#7c3aed',
          1.5
        );
      }
      if (active.has('vwap')) {
        this.#drawLineFromLookup(
          ctx,
          candles,
          range.startIdx,
          range.endIdx,
          range.from,
          model.viewport.visibleBars,
          layout,
          bounds,
          (time) => cache.vwap.get(time),
          '#db2777',
          1.5
        );
      }
    }

    // 7. Annotations (Horizontal Lines + Bar Markers)
    const timeToIndex = new Map<number, number>();
    if (range.startIdx <= range.endIdx) {
      for (let i = range.startIdx; i <= range.endIdx; i++) {
        timeToIndex.set(candles[i].time, i);
      }
    }

    for (const ann of model.annotations) {
      if (ann.type === 'horizontal_line' && typeof ann.price === 'number') {
        const y = priceToY(ann.price, bounds, layout.mainTop, layout.mainHeight);
        if (y >= layout.mainTop && y <= layout.mainTop + layout.mainHeight) {
          ctx.save();
          ctx.strokeStyle = ann.color;
          ctx.lineWidth = 1;
          if (ann.author === 'agent') ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(layout.plotLeft, crisp(y));
          ctx.lineTo(layout.plotWidth, crisp(y));
          ctx.stroke();
          ctx.restore();

          // Label tag inside plot right
          const tag = `${ann.label} ${formatChartPrice(ann.price, bounds.max - bounds.min)}`;
          const tw = ctx.measureText(tag).width + 8;
          ctx.fillStyle = ann.color;
          ctx.fillRect(layout.plotWidth - tw - 4, y - 9, tw, 17);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(tag, layout.plotWidth - tw, y + 3);
        }
      } else if (ann.type === 'marker' && typeof ann.time === 'number') {
        const idx = timeToIndex.get(ann.time);
        if (idx !== undefined) {
          const c = candles[idx];
          const x = indexToX(
            idx,
            range.from,
            model.viewport.visibleBars,
            layout.plotLeft,
            layout.plotWidth
          );
          const isBelow = ann.side === 'belowBar';
          const yAnchor = priceToY(
            isBelow ? c.low : c.high,
            bounds,
            layout.mainTop,
            layout.mainHeight
          );
          const yPos = isBelow ? yAnchor + 14 : yAnchor - 14;

          ctx.fillStyle = ann.color;
          ctx.beginPath();
          if (ann.shape === 'arrowUp') {
            ctx.moveTo(x, yPos - 6);
            ctx.lineTo(x - 5, yPos + 3);
            ctx.lineTo(x + 5, yPos + 3);
            ctx.closePath();
            ctx.fill();
          } else if (ann.shape === 'arrowDown') {
            ctx.moveTo(x, yPos + 6);
            ctx.lineTo(x - 5, yPos - 3);
            ctx.lineTo(x + 5, yPos - 3);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.arc(x, yPos, 4, 0, Math.PI * 2);
            ctx.fill();
          }

          const lw = ctx.measureText(ann.label).width;
          ctx.fillText(
            ann.label,
            x - lw / 2,
            isBelow ? yPos + 15 : yPos - 9
          );
        }
      }
    }

    // 8. Shift+Drag Range & ATR Inspector
    if (measure && measureDrag) {
      const x1 = indexToX(
        measureDrag.startIndex,
        range.from,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      const x2 = indexToX(
        measureDrag.endIndex,
        range.from,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      const y1 = priceToY(
        measureDrag.startPrice,
        bounds,
        layout.mainTop,
        layout.mainHeight
      );
      const y2 = priceToY(
        measureDrag.endPrice,
        bounds,
        layout.mainTop,
        layout.mainHeight
      );

      const boxX = Math.min(x1, x2);
      const boxY = Math.min(y1, y2);
      const boxW = Math.max(2, Math.abs(x2 - x1));
      const boxH = Math.max(2, Math.abs(y2 - y1));

      ctx.fillStyle = t.measureFill;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = t.measureBorder;
      ctx.lineWidth = 1;
      ctx.strokeRect(crisp(boxX), crisp(boxY), Math.round(boxW), Math.round(boxH));

      const sign = measure.deltaPrice >= 0 ? '+' : '';
      const atrPart =
        measure.atrMultiple !== null
          ? ` · ${measure.atrMultiple.toFixed(1)}x ATR`
          : '';
      const summary = `${sign}${formatChartPrice(measure.deltaPrice, bounds.max - bounds.min)} (${sign}${measure.deltaPct.toFixed(2)}%) · ${measure.barCount} bars (${measure.durationLabel})${atrPart}`;
      const pillW = ctx.measureText(summary).width + 14;
      const pillX = Math.max(8, Math.min(layout.plotWidth - pillW - 8, boxX));
      const pillY = boxY > 28 ? boxY - 24 : boxY + boxH + 6;

      ctx.fillStyle = '#18181b';
      ctx.fillRect(pillX, pillY, pillW, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(summary, pillX + 7, pillY + 13);
    }

    // 9. Latest Price Line
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      const yLast = priceToY(last.close, bounds, layout.mainTop, layout.mainHeight);
      if (yLast >= layout.mainTop && yLast <= layout.mainTop + layout.mainHeight) {
        const lastColor = last.close >= last.open ? t.upColor : t.downColor;
        ctx.save();
        ctx.strokeStyle = lastColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(layout.plotLeft, crisp(yLast));
        ctx.lineTo(layout.plotWidth, crisp(yLast));
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore(); // end main plot clip

    // Latest price tag on right price axis
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      const yLast = priceToY(last.close, bounds, layout.mainTop, layout.mainHeight);
      if (yLast >= layout.mainTop && yLast <= layout.mainTop + layout.mainHeight) {
        const lastColor = last.close >= last.open ? t.upColor : t.downColor;
        this.#drawRightAxisPill(
          ctx,
          layout,
          yLast,
          formatChartPrice(last.close, bounds.max - bounds.min),
          lastColor,
          '#ffffff'
        );
      }
    }

    // VPOC tag on right price axis
    if (volumeProfile.vpocPrice !== null) {
      const vpocY = priceToY(
        volumeProfile.vpocPrice,
        bounds,
        layout.mainTop,
        layout.mainHeight
      );
      if (vpocY >= layout.mainTop && vpocY <= layout.mainTop + layout.mainHeight) {
        this.#drawRightAxisPill(
          ctx,
          layout,
          vpocY,
          `VPOC ${formatChartPrice(volumeProfile.vpocPrice, bounds.max - bounds.min)}`,
          t.vpocColor,
          '#ffffff'
        );
      }
    }

    // 10. Sub-panes (RSI & MACD)
    if (hasRsi) {
      this.#drawRsiPane(ctx, model, layout, range.startIdx, range.endIdx, range.from, t);
    }
    if (hasMacd) {
      this.#drawMacdPane(ctx, model, layout, range.startIdx, range.endIdx, range.from, t);
    }

    // 11. Bottom Time Axis
    this.#drawTimeAxis(ctx, model, layout, range.startIdx, range.endIdx, range.from, t);

    // 12. Crosshair (synchronized across all panes)
    const ch = model.crosshair;
    if (ch.active && ch.x >= layout.plotLeft && ch.x <= layout.plotWidth) {
      this.#drawCrosshair(ctx, model, layout, bounds, t);
    }

    // 13. Inline OHLCV Readout drawn directly on Canvas (no raw data in DOM nodes)
    this.#drawCanvasHud(ctx, model, layout, t);

    ctx.restore();
    return layout;
  }

  #drawMainGridAndAxis(
    ctx: CanvasRenderingContext2D,
    layout: ChartLayout,
    bounds: PriceBounds,
    t: ChartTheme
  ): void {
    const ticks = generatePriceTicks(bounds, 6);
    const span = bounds.max - bounds.min;

    ctx.lineWidth = 1;
    for (const val of ticks) {
      const y = priceToY(val, bounds, layout.mainTop, layout.mainHeight);
      if (y < layout.mainTop + 8 || y > layout.mainTop + layout.mainHeight - 8) {
        continue;
      }
      ctx.strokeStyle = t.grid;
      ctx.beginPath();
      ctx.moveTo(layout.plotLeft, crisp(y));
      ctx.lineTo(layout.plotWidth, crisp(y));
      ctx.stroke();

      ctx.fillStyle = t.textMuted;
      ctx.fillText(formatChartPrice(val, span), layout.plotWidth + 8, y + 4);
    }

    // Right price axis separator
    ctx.strokeStyle = t.border;
    ctx.beginPath();
    ctx.moveTo(crisp(layout.plotWidth), 0);
    ctx.lineTo(crisp(layout.plotWidth), layout.height - layout.timeAxisHeight);
    ctx.stroke();
  }

  #drawLineFromLookup(
    ctx: CanvasRenderingContext2D,
    candles: readonly ChartCandle[],
    startIdx: number,
    endIdx: number,
    fromLogical: number,
    visibleBars: number,
    layout: ChartLayout,
    bounds: PriceBounds,
    lookup: (time: number) => number | undefined,
    color: string,
    lineWidth: number
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    let started = false;

    for (let i = startIdx; i <= endIdx; i++) {
      const val = lookup(candles[i].time);
      if (val === undefined || !Number.isFinite(val)) {
        started = false;
        continue;
      }
      const x = indexToX(i, fromLogical, visibleBars, layout.plotLeft, layout.plotWidth);
      const y = priceToY(val, bounds, layout.mainTop, layout.mainHeight);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  #drawRsiPane(
    ctx: CanvasRenderingContext2D,
    model: ChartStateModel,
    layout: ChartLayout,
    startIdx: number,
    endIdx: number,
    fromLogical: number,
    t: ChartTheme
  ): void {
    const top = layout.rsiTop;
    const height = layout.rsiHeight;
    const bounds: PriceBounds = { min: 0, max: 100 };

    ctx.strokeStyle = t.border;
    ctx.beginPath();
    ctx.moveTo(0, crisp(top));
    ctx.lineTo(layout.width, crisp(top));
    ctx.stroke();

    // 70 / 30 levels
    for (const ref of [
      { val: 70, color: 'rgba(242, 54, 69, 0.35)' },
      { val: 30, color: 'rgba(8, 153, 129, 0.35)' },
    ]) {
      const y = priceToY(ref.val, bounds, top, height);
      ctx.save();
      ctx.strokeStyle = ref.color;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(layout.plotLeft, crisp(y));
      ctx.lineTo(layout.plotWidth, crisp(y));
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = t.textMuted;
      ctx.fillText(String(ref.val), layout.plotWidth + 8, y + 3);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.plotLeft, top, layout.plotWidth, height);
    ctx.clip();

    const cache = model.indicatorCache.rsi14;
    const candles = model.candles;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let started = false;

    for (let i = startIdx; i <= endIdx; i++) {
      const val = cache.get(candles[i].time);
      if (val === undefined) {
        started = false;
        continue;
      }
      const x = indexToX(
        i,
        fromLogical,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      const y = priceToY(val, bounds, top, height);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.restore();

    // Latest RSI label
    if (candles.length > 0) {
      const lastRsi = cache.get(candles[candles.length - 1].time);
      if (lastRsi !== undefined) {
        const y = priceToY(lastRsi, bounds, top, height);
        this.#drawRightAxisPill(ctx, layout, y, lastRsi.toFixed(1), '#2563eb', '#ffffff');
      }
    }
    ctx.fillStyle = t.textMuted;
    ctx.fillText('RSI(14)', 8, top + 14);
  }

  #drawMacdPane(
    ctx: CanvasRenderingContext2D,
    model: ChartStateModel,
    layout: ChartLayout,
    startIdx: number,
    endIdx: number,
    fromLogical: number,
    t: ChartTheme
  ): void {
    const top = layout.macdTop;
    const height = layout.macdHeight;
    const cache = model.indicatorCache.macd;
    const candles = model.candles;

    ctx.strokeStyle = t.border;
    ctx.beginPath();
    ctx.moveTo(0, crisp(top));
    ctx.lineTo(layout.width, crisp(top));
    ctx.stroke();

    let min = Infinity;
    let max = -Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const m = cache.get(candles[i].time);
      if (!m) continue;
      min = Math.min(min, m.macd, m.signal, m.histogram, 0);
      max = Math.max(max, m.macd, m.signal, m.histogram, 0);
    }

    if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
      min = -1;
      max = 1;
    }
    const pad = (max - min) * 0.15;
    const bounds: PriceBounds = { min: min - pad, max: max + pad };
    const zeroY = priceToY(0, bounds, top, height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.plotLeft, top, layout.plotWidth, height);
    ctx.clip();

    // Zero line
    ctx.strokeStyle = t.grid;
    ctx.beginPath();
    ctx.moveTo(layout.plotLeft, crisp(zeroY));
    ctx.lineTo(layout.plotWidth, crisp(zeroY));
    ctx.stroke();

    const slotW = layout.plotWidth / Math.max(1, model.viewport.visibleBars);
    const barW = Math.max(1, Math.min(12, slotW * 0.6));

    // Histogram
    for (let i = startIdx; i <= endIdx; i++) {
      const m = cache.get(candles[i].time);
      if (!m) continue;
      const x = indexToX(
        i,
        fromLogical,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      const yVal = priceToY(m.histogram, bounds, top, height);
      ctx.fillStyle =
        m.histogram >= 0 ? 'rgba(8, 153, 129, 0.45)' : 'rgba(242, 54, 69, 0.45)';
      ctx.fillRect(
        Math.round(x - barW / 2),
        Math.round(Math.min(zeroY, yVal)),
        Math.max(1, Math.round(barW)),
        Math.max(1, Math.abs(Math.round(yVal - zeroY)))
      );
    }

    // MACD line & Signal line
    for (const cfg of [
      { pick: (m: { macd: number; signal: number }) => m.macd, color: '#2563eb' },
      { pick: (m: { macd: number; signal: number }) => m.signal, color: '#ea580c' },
    ]) {
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i <= endIdx; i++) {
        const m = cache.get(candles[i].time);
        if (!m) {
          started = false;
          continue;
        }
        const x = indexToX(
          i,
          fromLogical,
          model.viewport.visibleBars,
          layout.plotLeft,
          layout.plotWidth
        );
        const y = priceToY(cfg.pick(m), bounds, top, height);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    ctx.restore();
    ctx.fillStyle = t.textMuted;
    ctx.fillText('MACD(12,26,9)', 8, top + 14);
  }

  #drawTimeAxis(
    ctx: CanvasRenderingContext2D,
    model: ChartStateModel,
    layout: ChartLayout,
    startIdx: number,
    endIdx: number,
    fromLogical: number,
    t: ChartTheme
  ): void {
    const axisTop = layout.height - layout.timeAxisHeight;
    ctx.strokeStyle = t.border;
    ctx.beginPath();
    ctx.moveTo(0, crisp(axisTop));
    ctx.lineTo(layout.width, crisp(axisTop));
    ctx.stroke();

    if (startIdx > endIdx) return;

    const candles = model.candles;
    const minLabelSpacingPx = 76;
    const slotW = layout.plotWidth / Math.max(1, model.viewport.visibleBars);
    const stepBars = Math.max(1, Math.ceil(minLabelSpacingPx / Math.max(0.5, slotW)));

    ctx.fillStyle = t.textMuted;
    let lastDrawnX = -Infinity;

    for (let i = startIdx; i <= endIdx; i += stepBars) {
      const x = indexToX(
        i,
        fromLogical,
        model.viewport.visibleBars,
        layout.plotLeft,
        layout.plotWidth
      );
      if (x < layout.plotLeft + 24 || x > layout.plotWidth - 24) continue;
      if (x - lastDrawnX < minLabelSpacingPx) continue;

      // Vertical time gridline on main pane
      ctx.strokeStyle = t.grid;
      ctx.beginPath();
      ctx.moveTo(crisp(x), layout.mainTop);
      ctx.lineTo(crisp(x), axisTop);
      ctx.stroke();

      const label = formatAxisTime(candles[i].time, model.interval);
      const w = ctx.measureText(label).width;
      ctx.fillStyle = t.textMuted;
      ctx.fillText(label, x - w / 2, axisTop + 17);
      lastDrawnX = x;
    }
  }

  #drawCrosshair(
    ctx: CanvasRenderingContext2D,
    model: ChartStateModel,
    layout: ChartLayout,
    bounds: PriceBounds,
    t: ChartTheme
  ): void {
    const ch = model.crosshair;
    const axisTop = layout.height - layout.timeAxisHeight;

    ctx.save();
    ctx.strokeStyle = t.crosshair;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);

    // Vertical line across all panes
    ctx.beginPath();
    ctx.moveTo(crisp(ch.x), 0);
    ctx.lineTo(crisp(ch.x), axisTop);
    ctx.stroke();

    // Horizontal line inside active pane
    if (ch.y >= 0 && ch.y <= axisTop) {
      ctx.beginPath();
      ctx.moveTo(layout.plotLeft, crisp(ch.y));
      ctx.lineTo(layout.plotWidth, crisp(ch.y));
      ctx.stroke();
    }
    ctx.restore();

    // Right price pill for main pane
    if (ch.y >= layout.mainTop && ch.y <= layout.mainTop + layout.mainHeight) {
      const span = bounds.max - bounds.min;
      const ratio = 1 - (ch.y - layout.mainTop) / Math.max(1, layout.mainHeight);
      const priceVal = bounds.min + ratio * span;
      this.#drawRightAxisPill(
        ctx,
        layout,
        ch.y,
        formatChartPrice(priceVal, span),
        t.crosshairLabelBg,
        t.crosshairLabelText
      );
    }

    // Bottom time pill if hovering a valid bar
    if (ch.hoverIndex !== null && model.candles[ch.hoverIndex]) {
      const label = formatCrosshairTime(model.candles[ch.hoverIndex].time);
      const tw = ctx.measureText(label).width + 12;
      const px = Math.max(2, Math.min(layout.plotWidth - tw - 2, ch.x - tw / 2));
      ctx.fillStyle = t.crosshairLabelBg;
      ctx.fillRect(px, axisTop + 3, tw, 19);
      ctx.fillStyle = t.crosshairLabelText;
      ctx.fillText(label, px + 6, axisTop + 16);
    }
  }

  #drawRightAxisPill(
    ctx: CanvasRenderingContext2D,
    layout: ChartLayout,
    y: number,
    text: string,
    bg: string,
    fg: string
  ): void {
    const clampedY = Math.max(9, Math.min(layout.height - 36, y));
    ctx.fillStyle = bg;
    ctx.fillRect(layout.plotWidth + 1, Math.round(clampedY - 9), layout.priceAxisWidth - 2, 18);
    ctx.fillStyle = fg;
    ctx.fillText(text, layout.plotWidth + 7, Math.round(clampedY + 4));
  }

  #drawCanvasHud(
    ctx: CanvasRenderingContext2D,
    model: ChartStateModel,
    layout: ChartLayout,
    t: ChartTheme
  ): void {
    const candles = model.candles;
    if (candles.length === 0) return;

    const ch = model.crosshair;
    const bar =
      ch.active && ch.hoverIndex !== null && candles[ch.hoverIndex]
        ? candles[ch.hoverIndex]
        : candles[candles.length - 1];

    const change = bar.close - bar.open;
    const pct = bar.open > 0 ? (change / bar.open) * 100 : 0;
    const isUp = change >= 0;
    const span = Math.abs(bar.close);
    const fmt = (n: number) => formatChartPrice(n, span < 10 ? 0.1 : 10);

    const segments: { text: string; color: string }[] = [
      { text: `${model.symbol} · ${model.interval}`, color: t.text },
      { text: ` ${bar.datetime}  `, color: t.textMuted },
      { text: `O ${fmt(bar.open)}  `, color: t.text },
      { text: `H ${fmt(bar.high)}  `, color: t.upColor },
      { text: `L ${fmt(bar.low)}  `, color: t.downColor },
      { text: `C ${fmt(bar.close)}  `, color: t.text },
      {
        text: `${isUp ? '+' : ''}${fmt(change)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)  `,
        color: isUp ? t.upColor : t.downColor,
      },
      {
        text: `Vol ${Math.round(bar.volume).toLocaleString()}`,
        color: t.textMuted,
      },
    ];

    let cursorX = 10;
    const y = 18;
    const totalW = segments.reduce((acc, s) => acc + ctx.measureText(s.text).width, 0);

    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = t.background;
    ctx.fillRect(6, 5, Math.min(layout.plotWidth - 12, totalW + 8), 18);
    ctx.restore();

    for (const seg of segments) {
      if (cursorX > layout.plotWidth - 24) break;
      ctx.fillStyle = seg.color;
      ctx.fillText(seg.text, cursorX, y);
      cursorX += ctx.measureText(seg.text).width;
    }
  }
}

