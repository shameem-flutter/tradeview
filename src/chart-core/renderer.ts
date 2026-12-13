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
  secondaryBg: '#f8fafc',
  grid: '#f1f5f9',
  border: '#e5e7eb',
  text: '#111827',
  textMuted: '#6b7280',
  accent: '#635bdb',
  upColor: '#16a37a',
  downColor: '#e05260',
  volumeUp: 'rgba(22, 163, 122, 0.28)',
  volumeDown: 'rgba(224, 82, 96, 0.28)',
  crosshair: 'rgba(99, 91, 219, 0.45)',
  crosshairLabelBg: '#111827',
  crosshairLabelText: '#ffffff',
  tooltipBg: 'rgba(255, 255, 255, 0.96)',
  tooltipBorder: '#e5e7eb',
  tooltipText: '#111827',
  vpocColor: '#635bdb',
  volumeProfileBar: 'rgba(99, 91, 219, 0.14)',
  gapMarkerBg: 'rgba(245, 158, 11, 0.08)',
  gapMarkerLine: 'rgba(217, 119, 6, 0.45)',
  measureFill: 'rgba(99, 91, 219, 0.09)',
  measureBorder: '#635bdb',
};

export const DEFAULT_DARK_THEME: ChartTheme = {
  background: '#090d16',
  secondaryBg: '#0c111d',
  grid: 'rgba(148, 163, 184, 0.08)',
  border: '#1e293b',
  text: '#f1f5f9',
  textMuted: '#94a3b8',
  accent: '#7c74e8',
  upColor: '#10b981',
  downColor: '#f43f5e',
  volumeUp: 'rgba(16, 185, 129, 0.28)',
  volumeDown: 'rgba(244, 63, 94, 0.28)',
  crosshair: 'rgba(124, 116, 232, 0.5)',
  crosshairLabelBg: '#1e293b',
  crosshairLabelText: '#f8fafc',
  tooltipBg: 'rgba(15, 23, 42, 0.95)',
  tooltipBorder: '#334155',
  tooltipText: '#f8fafc',
  vpocColor: '#818cf8',
  volumeProfileBar: 'rgba(129, 140, 248, 0.18)',
  gapMarkerBg: 'rgba(245, 158, 11, 0.12)',
  gapMarkerLine: 'rgba(251, 191, 36, 0.5)',
  measureFill: 'rgba(124, 116, 232, 0.14)',
  measureBorder: '#7c74e8',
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
  volTop: number;
  volHeight: number;
  rsiTop: number;
  rsiHeight: number;
  macdTop: number;
  macdHeight: number;
}

export function computeChartLayout(
  width: number,
  height: number,
  hasRsi: boolean,
  hasMacd: boolean,
  hasSeparateVol = false
): ChartLayout {
  const priceAxisWidth = width < 480 ? 58 : 74;
  const timeAxisHeight = 26;
  const plotLeft = 0;
  const plotWidth = Math.max(40, width - priceAxisWidth);
  const usableHeight = Math.max(80, height - timeAxisHeight);

  const subCount =
    (hasSeparateVol ? 1 : 0) + (hasRsi ? 1 : 0) + (hasMacd ? 1 : 0);
  const volRatio = hasSeparateVol ? (subCount >= 3 ? 0.13 : 0.16) : 0;
  const oscRatio = subCount >= 3 ? 0.15 : subCount === 2 ? 0.17 : 0.21;

  const volHeight = hasSeparateVol ? Math.floor(usableHeight * volRatio) : 0;
  const rsiHeight = hasRsi ? Math.floor(usableHeight * oscRatio) : 0;
  const macdHeight = hasMacd ? Math.floor(usableHeight * oscRatio) : 0;
  const mainHeight = Math.max(
    48,
    usableHeight - volHeight - rsiHeight - macdHeight
  );

  let nextTop = mainHeight;
  const volTop = hasSeparateVol ? nextTop : 0;
  if (hasSeparateVol) nextTop += volHeight;

  const rsiTop = hasRsi ? nextTop : 0;
  if (hasRsi) nextTop += rsiHeight;

  const macdTop = hasMacd ? nextTop : 0;

  return {
    width,
    height,
    plotLeft,
    plotWidth,
    priceAxisWidth,
    timeAxisHeight,
    mainTop: 0,
    mainHeight,
    volTop,
    volHeight,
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

function formatCompactVolume(vol: number): string {
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(Math.round(vol));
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
    const hasSeparateVol = model.showSeparateVolume;
    const layout = computeChartLayout(
      this.#width,
      this.#height,
      hasRsi,
      hasMacd,
      hasSeparateVol
    );

    ctx.save();
    ctx.scale(this.#dpr, this.#dpr);

    // Background
    ctx.fillStyle = t.background;
    ctx.fillRect(0, 0, layout.width, layout.height);

    const frame = model.getVisibleFrameData();
    const { range, bounds, volumeProfile, gaps, measure, measureDrag } = frame;
    const candles = model.candles;
    const slotWidth = layout.plotWidth / Math.max(1, model.viewport.visibleBars);
    const barBodyWidth = Math.max(1.5, Math.min(18, slotWidth * 0.68));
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

    // 2. Missing-Interval Gap Markers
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
        ctx.fillRect(xMid - tw / 2, layout.mainTop + 28, tw, 15);
        ctx.fillStyle = '#92400e';
        ctx.fillText(label, xMid - tw / 2 + 4, layout.mainTop + 39);
      }
    }

    // 3. Visible-Range Volume Profile + VPOC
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
          ? 'rgba(99, 91, 219, 0.28)'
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

    // 4. Overlay Volume Histogram (only when NOT in separate volume pane mode)
    if (!hasSeparateVol && range.startIdx <= range.endIdx) {
      let maxVol = 0;
      for (let i = range.startIdx; i <= range.endIdx; i++) {
        if (candles[i].volume > maxVol) maxVol = candles[i].volume;
      }
      if (maxVol > 0) {
        const volZoneHeight = layout.mainHeight * 0.16;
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

        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(crisp(x), Math.round(yHigh));
        ctx.lineTo(crisp(x), Math.round(yLow));
        ctx.stroke();

        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(
          Math.round(x - barBodyWidth / 2),
          Math.round(bodyTop),
          Math.max(1, Math.round(barBodyWidth)),
          Math.round(bodyH)
        );
      }
    }

    // 6. Overlay Indicators (clearly distinguishable colors)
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
          'rgba(107, 114, 128, 0.55)',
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
          'rgba(107, 114, 128, 0.35)',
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
          'rgba(107, 114, 128, 0.55)',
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
          1.75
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
          '#f59e0b',
          1.75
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
          '#ec4899',
          1.5
        );
      }
    }

    // 7. Annotations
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

      ctx.fillStyle = t.crosshairLabelBg;
      ctx.fillRect(pillX, pillY, pillW, 20);
      ctx.fillStyle = t.crosshairLabelText;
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

    // Latest price tag + EMA active pills on right axis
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

    // 10. Separate Volume Pane (when enabled)
    if (hasSeparateVol) {
      this.#drawSeparateVolumePane(
        ctx,
        model,
        layout,
        range.startIdx,
        range.endIdx,
        range.from,
        barBodyWidth,
        t
      );
    }

    // 11. RSI & MACD Panes
    if (hasRsi) {
      this.#drawRsiPane(ctx, model, layout, range.startIdx, range.endIdx, range.from, t);
    }
    if (hasMacd) {
      this.#drawMacdPane(ctx, model, layout, range.startIdx, range.endIdx, range.from, t);
    }

    // 12. Bottom Time Axis
    this.#drawTimeAxis(ctx, model, layout, range.startIdx, range.endIdx, range.from, t);

    // 13. Crosshair + Floating OHLCV Hover Card
    const ch = model.crosshair;
    if (ch.active && ch.x >= layout.plotLeft && ch.x <= layout.plotWidth) {
      this.#drawCrosshair(ctx, model, layout, bounds, t);
      if (ch.hoverIndex !== null && candles[ch.hoverIndex]) {
        this.#drawHoverTooltip(ctx, candles[ch.hoverIndex], ch.x, ch.y, layout, t);
      }
    }

    // 14. Top-Left Inline OHLCV HUD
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

  #drawSeparateVolumePane(
    ctx: CanvasRenderingContext2D,
    model: ChartStateModel,
    layout: ChartLayout,
    startIdx: number,
    endIdx: number,
    fromLogical: number,
    barBodyWidth: number,
    t: ChartTheme
  ): void {
    const top = layout.volTop;
    const height = layout.volHeight;
    const candles = model.candles;

    ctx.strokeStyle = t.border;
    ctx.beginPath();
    ctx.moveTo(0, crisp(top));
    ctx.lineTo(layout.width, crisp(top));
    ctx.stroke();

    let maxVol = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      if (candles[i].volume > maxVol) maxVol = candles[i].volume;
    }

    if (maxVol > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(layout.plotLeft, top, layout.plotWidth, height);
      ctx.clip();

      const usableH = Math.max(10, height - 18);
      const baseY = top + height;
      for (let i = startIdx; i <= endIdx; i++) {
        const c = candles[i];
        if (c.volume <= 0) continue;
        const x = indexToX(
          i,
          fromLogical,
          model.viewport.visibleBars,
          layout.plotLeft,
          layout.plotWidth
        );
        const h = Math.max(1, (c.volume / maxVol) * usableH);
        ctx.fillStyle = c.close >= c.open ? t.volumeUp : t.volumeDown;
        ctx.fillRect(
          Math.round(x - barBodyWidth / 2),
          Math.round(baseY - h),
          Math.max(1, Math.round(barBodyWidth)),
          Math.round(h)
        );
      }
      ctx.restore();

      ctx.fillStyle = t.textMuted;
      ctx.fillText(formatCompactVolume(maxVol), layout.plotWidth + 8, top + 16);
    }

    const lastVol =
      candles.length > 0 ? candles[candles.length - 1].volume : 0;
    ctx.fillStyle = t.textMuted;
    ctx.fillText(`Volume  ${formatCompactVolume(lastVol)}`, 8, top + 14);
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

    for (const ref of [
      { val: 70, color: 'rgba(224, 82, 96, 0.38)' },
      { val: 30, color: 'rgba(22, 163, 122, 0.38)' },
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
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 1.6;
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

    let latestRsiText = '';
    if (candles.length > 0) {
      const lastRsi = cache.get(candles[candles.length - 1].time);
      if (lastRsi !== undefined) {
        latestRsiText = `  ${lastRsi.toFixed(2)}`;
        const y = priceToY(lastRsi, bounds, top, height);
        this.#drawRightAxisPill(
          ctx,
          layout,
          y,
          lastRsi.toFixed(1),
          t.accent,
          '#ffffff'
        );
      }
    }
    ctx.fillStyle = t.textMuted;
    ctx.fillText(`RSI(14)${latestRsiText}`, 8, top + 14);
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

    ctx.strokeStyle = t.grid;
    ctx.beginPath();
    ctx.moveTo(layout.plotLeft, crisp(zeroY));
    ctx.lineTo(layout.plotWidth, crisp(zeroY));
    ctx.stroke();

    const slotW = layout.plotWidth / Math.max(1, model.viewport.visibleBars);
    const barW = Math.max(1, Math.min(12, slotW * 0.6));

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
        m.histogram >= 0 ? 'rgba(22, 163, 122, 0.48)' : 'rgba(224, 82, 96, 0.48)';
      ctx.fillRect(
        Math.round(x - barW / 2),
        Math.round(Math.min(zeroY, yVal)),
        Math.max(1, Math.round(barW)),
        Math.max(1, Math.abs(Math.round(yVal - zeroY)))
      );
    }

    for (const cfg of [
      { pick: (m: { macd: number; signal: number }) => m.macd, color: '#2563eb' },
      { pick: (m: { macd: number; signal: number }) => m.signal, color: '#f59e0b' },
    ]) {
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 1.4;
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

    ctx.beginPath();
    ctx.moveTo(crisp(ch.x), 0);
    ctx.lineTo(crisp(ch.x), axisTop);
    ctx.stroke();

    if (ch.y >= 0 && ch.y <= axisTop) {
      ctx.beginPath();
      ctx.moveTo(layout.plotLeft, crisp(ch.y));
      ctx.lineTo(layout.plotWidth, crisp(ch.y));
      ctx.stroke();
    }
    ctx.restore();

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

  #drawHoverTooltip(
    ctx: CanvasRenderingContext2D,
    candle: ChartCandle,
    cursorX: number,
    cursorY: number,
    layout: ChartLayout,
    t: ChartTheme
  ): void {
    if (layout.plotWidth < 260) return;
    const span = Math.abs(candle.close);
    const fmt = (n: number) => formatChartPrice(n, span < 10 ? 0.1 : 10);

    const lines = [
      { label: '', val: candle.datetime, color: t.textMuted },
      { label: 'O', val: fmt(candle.open), color: t.tooltipText },
      { label: 'H', val: fmt(candle.high), color: t.upColor },
      { label: 'L', val: fmt(candle.low), color: t.downColor },
      { label: 'C', val: fmt(candle.close), color: t.tooltipText },
      { label: 'Vol', val: formatCompactVolume(candle.volume), color: t.textMuted },
    ];

    const boxW = 142;
    const boxH = 18 + lines.length * 14;
    const placeRight = cursorX + boxW + 18 < layout.plotWidth;
    const bx = placeRight ? cursorX + 12 : Math.max(8, cursorX - boxW - 12);
    const by = Math.max(
      28,
      Math.min(layout.mainTop + layout.mainHeight - boxH - 8, cursorY - boxH / 2)
    );

    ctx.save();
    ctx.fillStyle = t.tooltipBg;
    ctx.strokeStyle = t.tooltipBorder;
    ctx.lineWidth = 1;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(crisp(bx), crisp(by), boxW, boxH);

    let ly = by + 16;
    for (const row of lines) {
      if (row.label) {
        ctx.fillStyle = t.textMuted;
        ctx.fillText(row.label, bx + 8, ly);
        ctx.fillStyle = row.color;
        ctx.fillText(row.val, bx + 36, ly);
      } else {
        ctx.fillStyle = row.color;
        ctx.fillText(row.val, bx + 8, ly);
      }
      ly += 14;
    }
    ctx.restore();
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
    ctx.fillRect(
      layout.plotWidth + 1,
      Math.round(clampedY - 9),
      layout.priceAxisWidth - 2,
      18
    );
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
        text: `Vol ${formatCompactVolume(bar.volume)}`,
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
