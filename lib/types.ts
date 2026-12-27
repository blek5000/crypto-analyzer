export type Timeframe = "15m" | "1h" | "4h" | "1d";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type MaybeNumber = number | null;

export type Level = {
  price: number;
  kind: "support" | "resistance";
  label: string;
};

export type NewsItem = {
  title: string;
  url: string;
  source: string;
  publishedAt: string | null;
};

export type FundingPoint = {
  rate: number;
  time: number;
};

export type SignalStrength = "Высокая" | "Средняя" | "Низкая";
export type TradeSide = "buy" | "sell" | "stop";
export type PrimaryDirection = "long" | "short" | "neutral";

export type TradeScenario = {
  entryZone: [number, number];
  stopLoss: number;
  tp1: number;
  tp2: number;
  riskReward: string;
  riskRewardTp1: number;
  riskRewardTp2: number;
  confidence: SignalStrength;
  reason: string;
};

export type TradeLevelRow = {
  action: string;
  side: TradeSide;
  priceMin: number;
  priceMax: number;
  distancePct: number;
  stopOrTarget: string;
  riskReward: string;
  strength: SignalStrength;
  reason: string;
};

export type ChartMarker = {
  time: number;
  price: number;
  side: "buy" | "sell";
  label: "Покупка" | "Продажа";
};

export type TradeSignalAction = "ПОКУПАТЬ" | "ЖДАТЬ ОТКАТА К ПОКУПКЕ" | "ПРОДАВАТЬ / ФИКСИРОВАТЬ";

export type TradeSignal = {
  action: TradeSignalAction;
  buyZone: [number, number];
  sellTp1: number;
  sellTp2: number;
  stopLoss: number;
  riskPct: number;
  summary: string;
  protection: string;
};

export type TradePlan = {
  primaryDirection: PrimaryDirection;
  atr14: number;
  long: TradeScenario;
  short: TradeScenario;
  signal: TradeSignal;
  levelsTable: TradeLevelRow[];
  chartMarkers: ChartMarker[];
};

export type SpotSignalSide = "buy" | "sell" | "exit";
export type SpotSignalStatus = "Активен сейчас" | "Ожидание" | "Пройден";

export type SpotSignalRow = {
  action: string;
  side: SpotSignalSide;
  priceMin: number;
  priceMax: number;
  distancePct: number;
  share: string;
  status: SpotSignalStatus;
  strength: SignalStrength;
  reason: string;
};

export type SpotSignals = {
  summary: string;
  rows: SpotSignalRow[];
};

export type AnalysisResponse = {
  ok: true;
  query: {
    input: string;
    ticker: string;
    timeframe: Timeframe;
    renamedFrom: string | null;
  };
  asset: {
    ticker: string;
    name: string | null;
    geckoId: string | null;
  };
  overview: {
    price: MaybeNumber;
    change24h: MaybeNumber;
    change7d: MaybeNumber;
    change30d: MaybeNumber;
    volume24h: MaybeNumber;
    marketCap: MaybeNumber;
    fdv: MaybeNumber;
    circulatingSupply: MaybeNumber;
    totalSupply: MaybeNumber;
    maxSupply: MaybeNumber;
    circulatingPct: MaybeNumber;
    ath: MaybeNumber;
    athDistancePct: MaybeNumber;
    high24h: MaybeNumber;
    low24h: MaybeNumber;
  };
  technical: {
    sma20: MaybeNumber;
    sma50: MaybeNumber;
    sma200: MaybeNumber;
    ema20: MaybeNumber;
    rsi14: MaybeNumber;
    macd: MaybeNumber;
    macdSignal: MaybeNumber;
    macdHist: MaybeNumber;
    volumeRatio: MaybeNumber;
    support: MaybeNumber;
    resistance: MaybeNumber;
    range7dHigh: MaybeNumber;
    range7dLow: MaybeNumber;
    range30dHigh: MaybeNumber;
    range30dLow: MaybeNumber;
    trend: string | null;
    levels: Level[];
  };
  chart: {
    candles: Candle[];
    sma20: Array<number | null>;
    sma50: Array<number | null>;
    sma200: Array<number | null>;
    ema20: Array<number | null>;
  };
  tradePlan: TradePlan | null;
  spotSignals: SpotSignals | null;
  derivatives: {
    available: boolean;
    exchange: string | null;
    instrument: string | null;
    markPrice: MaybeNumber;
    fundingRate: MaybeNumber;
    fundingIntervalHours: MaybeNumber;
    fundingAnnualizedPct: MaybeNumber;
    fundingHistory: FundingPoint[];
    fundingTrend: string | null;
    fundingInterpretation: string | null;
    openInterestUsd: MaybeNumber;
    openInterestContracts: MaybeNumber;
    openInterestChange24hPct: MaybeNumber;
    longShortRatio: MaybeNumber;
    takerBuySellRatio: MaybeNumber;
  };
  context: {
    btcPrice: MaybeNumber;
    btcChange24h: MaybeNumber;
    fearGreed: MaybeNumber;
    fearGreedLabel: string | null;
    fearGreedPrev: MaybeNumber;
    tvlUsd: MaybeNumber;
    tvlName: string | null;
    tvlKind: string | null;
  };
  news: {
    items: NewsItem[];
    emptyMessage: string | null;
  };
  verdict: {
    score: number;
    label: "Бычий" | "Умеренно бычий" | "Нейтральный" | "Умеренно медвежий" | "Медвежий";
    subscores: {
      technical: number | null;
      futures: number | null;
      market: number | null;
      fundamental: number | null;
    };
    bullets: string[];
    disclaimer: string;
  };
  sources: {
    candles: string | null;
    ticker: string | null;
    fundamentals: string | null;
    derivatives: string | null;
    news: string | null;
  };
  fetchedAt: string;
};

export type AnalysisError = {
  ok: false;
  error: string;
};
