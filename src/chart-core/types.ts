export type ChartInterval = '1min' | '5min' | '15min' | '1h' | '1day';

export type ChartIndicatorId =
  | 'ema20'
  | 'ema50'
  | 'sma20'
  | 'bb20'
  | 'vwap'
  | 'rsi14'
  | 'macd';

export type IntegrityEventKind =
  | 'duplicate'
  | 'out_of_order'
  | 'missing_interval'
  | 'delayed'
  | 'reconnect';

export interface IntegrityEvent {
  id: string;
  kind: IntegrityEventKind;
  message: string;
  timestamp: string;
}

export interface IntegritySummary {
  duplicates: number;
  outOfOrder: number;
  missingIntervals: number;
  delayed: number;
  reconnects: number;
  events: IntegrityEvent[];
}

export interface ReplayState {
  active: boolean;
  index: number;
  total: number;
  currentTime: number | null;
  currentDatetime: string | null;
}

export interface ChartTelemetry {
  fps: number;
  eventsPerSec: number;
  lastEventAt: string | null;
  memoryMb: number | null;
  integrity: IntegritySummary;
}

export interface ChartCandle {
  time: number;
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartTickInput {
  price: number;
  timestamp: number;
  dayVolume?: number;
}

export interface ChartAnnotation {
  id: string;
  symbol: string;
  type: 'horizontal_line' | 'marker';
  price?: number;
  time?: number;
  label: string;
  color: string;
  side?: 'aboveBar' | 'belowBar';
  shape?: 'arrowUp' | 'arrowDown' | 'circle';
  author: 'human' | 'agent';
  createdAt?: string;
}

export interface ChartTheme {
  background: string;
  secondaryBg: string;
  grid: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  upColor: string;
  downColor: string;
  volumeUp: string;
  volumeDown: string;
  crosshair: string;
  crosshairLabelBg: string;
  crosshairLabelText: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  vpocColor: string;
  volumeProfileBar: string;
  gapMarkerBg: string;
  gapMarkerLine: string;
  measureFill: string;
  measureBorder: string;
}

export interface ChartOptions {
  symbol?: string;
  interval?: ChartInterval;
  theme?: Partial<ChartTheme>;
  showVolumeProfile?: boolean;
  showGapMarkers?: boolean;
  showSeparateVolume?: boolean;
  onVisibleRangeChange?: (range: VisibleLogicalRange) => void;
}

export interface VisibleLogicalRange {
  from: number;
  to: number;
  startIdx: number;
  endIdx: number;
}

export interface ViewportState {
  /** Number of logical bar slots visible across plot width */
  visibleBars: number;
  /** Logical index at the right edge of the plot (can exceed totalBars - 1 for right whitespace) */
  rightLogical: number;
  /** Vertical zoom multiplier (1.0 = auto-fit visible price bounds) */
  priceScaleFactor: number;
  /** Vertical pan offset in price units */
  priceOffset: number;
}

export interface PriceBounds {
  min: number;
  max: number;
}

export interface VolumeProfileBin {
  lowPrice: number;
  highPrice: number;
  midPrice: number;
  volume: number;
  isVpoc: boolean;
}

export interface GapMarker {
  /** Logical bar index immediately after the gap */
  afterIndex: number;
  prevTime: number;
  nextTime: number;
  missingBars: number;
}

export interface MeasureSummary {
  startIdx: number;
  endIdx: number;
  startPrice: number;
  endPrice: number;
  deltaPrice: number;
  deltaPct: number;
  barCount: number;
  durationLabel: string;
  atrValue: number | null;
  atrMultiple: number | null;
}

export interface ChartSnapshot {
  symbol: string;
  interval: ChartInterval;
  totalBars: number;
  visibleRange: VisibleLogicalRange;
  priceBounds: PriceBounds;
  latestCandle: ChartCandle | null;
  hoveredCandle: ChartCandle | null;
  activeIndicators: ChartIndicatorId[];
  gapCount: number;
  vpocPrice: number | null;
  measure: MeasureSummary | null;
  replay: ReplayState;
}

export interface ChartApi {
  setHistory: (
    candles: ChartCandle[],
    interval?: ChartInterval,
    options?: { symbol?: string; preserveViewport?: boolean }
  ) => void;
  pushTick: (tick: ChartCandle | ChartTickInput) => void;
  setTimeframe: (interval: ChartInterval, symbol?: string) => void;
  setIndicators: (indicators: Iterable<ChartIndicatorId>) => void;
  setAnnotations: (annotations: ChartAnnotation[]) => void;
  setShowVolumeProfile: (enabled: boolean) => void;
  setShowGapMarkers: (enabled: boolean) => void;
  setShowSeparateVolume: (enabled: boolean) => void;
  setTheme: (theme: Partial<ChartTheme>) => void;
  fitContent: () => void;
  resetPriceScale: () => void;
  resize: (width?: number, height?: number) => void;
  enterReplay: (startIndex?: number) => void;
  seekReplay: (index: number) => void;
  stepReplay: (delta: number) => boolean;
  exitReplay: () => void;
  getReplayState: () => ReplayState;
  recordIntegrityEvent: (kind: IntegrityEventKind, message: string) => void;
  getTelemetry: () => ChartTelemetry;
  subscribeVisibleRange: (
    listener: (range: VisibleLogicalRange) => void
  ) => () => void;
  getSnapshot: () => ChartSnapshot;
  destroy: () => void;
}
