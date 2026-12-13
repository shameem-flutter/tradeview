export type Interval = '1min' | '5min' | '15min' | '1h' | '1day';

export type IndicatorId =
  | 'ema20'
  | 'ema50'
  | 'sma20'
  | 'bb20'
  | 'vwap'
  | 'rsi14'
  | 'macd';

export type DataSource =
  | 'twelve_data'
  | 'twelve_data_ws'
  | 'cache'
  | 'demo_simulator';

export type DataStatus = 'live' | 'delayed' | 'stale' | 'simulated';

export interface Candle {
  /** Unix timestamp in seconds (UTC-aligned, required by lightweight-charts) */
  time: number;
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketMeta {
  symbol: string;
  interval: string;
  currency: string;
  exchange_timezone: string;
  exchange: string;
  mic_code: string;
  type: string;
}

export interface TimeSeriesData {
  meta: MarketMeta;
  candles: Candle[];
  source: DataSource;
  dataStatus: DataStatus;
  fetchedAt: string;
  stale?: boolean;
  error?: string;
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
  ownerId: string;
  createdAt: string;
}

export interface MarketAnalysis {
  disclaimer: string;
  methodology: {
    ema: string;
    sma: string;
    bollingerBands: string;
    vwap: string;
    rsi: string;
    macd: string;
  };
  price: {
    current: number;
    open: number;
    high: number;
    low: number;
    change: number;
    changePct: number;
    volume: number;
    avgVolume20: number;
    volumeRatio: number | null;
  };
  trend: {
    direction: 'bullish' | 'bearish' | 'neutral';
    strength: 'strong' | 'moderate' | 'weak';
    summary: string;
  };
  indicators: {
    ema20: number | null;
    ema50: number | null;
    sma20: number | null;
    vwap: number | null;
    rsi14: {
      value: number | null;
      zone: 'overbought' | 'oversold' | 'neutral' | 'unavailable';
    };
    macd: {
      macd: number | null;
      signal: number | null;
      histogram: number | null;
      state:
        | 'bullish_crossover'
        | 'bearish_crossover'
        | 'bullish'
        | 'bearish'
        | 'unavailable';
    };
    bollingerBands: {
      upper: number | null;
      middle: number | null;
      lower: number | null;
      position: 'above_upper' | 'below_lower' | 'inside' | 'unavailable';
    };
  };
  levels: {
    support: number[];
    resistance: number[];
    periodHigh: number;
    periodLow: number;
  };
  signals: string[];
}

export interface LiveTick {
  symbol: string;
  price: number;
  timestamp: number;
  dayVolume?: number;
  source: 'twelve_data_ws';
}
