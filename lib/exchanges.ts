import { cached } from "./cache";
import { fetchJson, num } from "./http";
import type { Candle, FundingPoint, Timeframe } from "./types";

export type SpotQuote = {
  exchange: string;
  instrument: string;
  price: number;
  change24h: number | null;
  volume24h: number | null;
  high24h: number | null;
  low24h: number | null;
};

export type CandleResult = {
  exchange: string;
  instrument: string;
  candles: Candle[];
};

export type DerivativesSnapshot = {
  exchange: string;
  instrument: string;
  markPrice: number | null;
  fundingRate: number | null;
  fundingIntervalHours: number | null;
  fundingHistory: FundingPoint[];
  openInterestUsd: number | null;
  openInterestContracts: number | null;
  openInterestChange24hPct: number | null;
  longShortRatio: number | null;
  takerBuySellRatio: number | null;
};

const OKX_BAR: Record<Timeframe, string> = {
  "15m": "15m",
  "1h": "1H",
  "4h": "4H",
  "1d": "1D",
};

const BYBIT_INTERVAL: Record<Timeframe, string> = {
  "15m": "15",
  "1h": "60",
  "4h": "240",
  "1d": "D",
};

const BINANCE_INTERVAL: Record<Timeframe, string> = {
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1d": "1d",
};

const BITGET_GRANULARITY: Record<Timeframe, string> = {
  "15m": "15min",
  "1h": "1h",
  "4h": "4h",
  "1d": "1day",
};

function sortCandles(candles: Candle[]): Candle[] {
  return candles
    .filter((candle) => candle.time > 0 && candle.close > 0)
    .sort((a, b) => a.time - b.time);
}

function pctChange(last: number, open: number | null): number | null {
  if (open == null || open === 0) return null;
  return ((last - open) / open) * 100;
}

async function okxSpotQuote(ticker: string): Promise<SpotQuote | null> {
  const instId = `${ticker}-USDT`;
  const json = await fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
    `https://www.okx.com/api/v5/market/ticker?instId=${instId}`,
  );
  const row = json?.code === "0" ? json.data?.[0] : undefined;
  const price = num(row?.last);
  if (!row || price == null) return null;
  const open = num(row.open24h);
  return {
    exchange: "OKX",
    instrument: instId,
    price,
    change24h: pctChange(price, open),
    volume24h: num(row.volCcy24h),
    high24h: num(row.high24h),
    low24h: num(row.low24h),
  };
}

async function okxCandles(ticker: string, timeframe: Timeframe, limit = 300): Promise<CandleResult | null> {
  const instId = `${ticker}-USDT`;
  const bar = OKX_BAR[timeframe];
  const recent = await fetchJson<{ code?: string; data?: string[][] }>(
    `https://www.okx.com/api/v5/market/candles?instId=${instId}&bar=${bar}&limit=${Math.min(limit, 300)}`,
  );
  if (recent?.code !== "0" || !recent.data?.length) return null;
  let rows = recent.data;
  if (rows.length < limit) {
    const oldest = rows[rows.length - 1]?.[0];
    if (oldest) {
      const older = await fetchJson<{ code?: string; data?: string[][] }>(
        `https://www.okx.com/api/v5/market/history-candles?instId=${instId}&bar=${bar}&limit=100&after=${oldest}`,
      );
      if (older?.code === "0" && older.data?.length) rows = rows.concat(older.data);
    }
  }
  const candles = sortCandles(
    rows.map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[7] || row[6] || row[5]),
    })),
  );
  if (candles.length < 20) return null;
  return { exchange: "OKX", instrument: instId, candles };
}

async function okxDerivatives(ticker: string): Promise<DerivativesSnapshot | null> {
  const instId = `${ticker}-USDT-SWAP`;
  const [tickerJson, fundingJson, historyJson, oiJson, oiHistJson, lsJson, takerJson] = await Promise.all([
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://www.okx.com/api/v5/market/ticker?instId=${instId}`,
    ),
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://www.okx.com/api/v5/public/funding-rate?instId=${instId}`,
    ),
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://www.okx.com/api/v5/public/funding-rate-history?instId=${instId}&limit=5`,
    ),
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=${instId}`,
    ),
    fetchJson<{ code?: string; data?: string[][] }>(
      `https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=${instId}&period=1H&limit=30`,
    ),
    fetchJson<{ code?: string; data?: string[][] }>(
      `https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio-contract?instId=${instId}&period=1H&limit=5`,
    ),
    fetchJson<{ code?: string; data?: string[][] }>(
      `https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=${instId}&period=1H&limit=6&unit=2`,
    ),
  ]);

  if (tickerJson?.code !== "0" || !tickerJson.data?.[0]) return null;

  const fundingRow = fundingJson?.code === "0" ? fundingJson.data?.[0] : undefined;
  const fundingTime = num(fundingRow?.fundingTime);
  const nextFundingTime = num(fundingRow?.nextFundingTime);
  let intervalHours: number | null = null;
  if (fundingTime != null && nextFundingTime != null && nextFundingTime > fundingTime) {
    intervalHours = (nextFundingTime - fundingTime) / 3_600_000;
  }

  const history: FundingPoint[] =
    historyJson?.code === "0" && historyJson.data
      ? historyJson.data
          .map((row) => ({
            rate: num(row.realizedRate) ?? num(row.fundingRate) ?? NaN,
            time: num(row.fundingTime) ?? 0,
          }))
          .filter((point) => Number.isFinite(point.rate) && point.time > 0)
          .sort((a, b) => a.time - b.time)
      : [];

  const oiRow = oiJson?.code === "0" ? oiJson.data?.[0] : undefined;
  let oiChange: number | null = null;
  if (oiHistJson?.code === "0" && oiHistJson.data && oiHistJson.data.length >= 2) {
    const newest = oiHistJson.data[0];
    const target = Date.now() - 24 * 3_600_000;
    let oldest = oiHistJson.data[oiHistJson.data.length - 1];
    for (const row of oiHistJson.data) {
      if (Number(row[0]) <= target) {
        oldest = row;
        break;
      }
    }
    const nowOi = num(newest?.[3]) ?? num(newest?.[1]);
    const prevOi = num(oldest?.[3]) ?? num(oldest?.[1]);
    if (nowOi != null && prevOi != null && prevOi !== 0) oiChange = ((nowOi - prevOi) / prevOi) * 100;
  }

  let longShort = lsJson?.code === "0" ? num(lsJson.data?.[0]?.[1]) : null;
  if (longShort == null) {
    const ccyLs = await fetchJson<{ code?: string; data?: string[][] }>(
      `https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=${ticker}&period=1H`,
    );
    longShort = ccyLs?.code === "0" ? num(ccyLs.data?.[0]?.[1]) : null;
  }

  let takerRatio: number | null = null;
  if (takerJson?.code === "0" && takerJson.data?.length) {
    let sell = 0;
    let buy = 0;
    for (const row of takerJson.data.slice(0, 6)) {
      sell += num(row[1]) ?? 0;
      buy += num(row[2]) ?? 0;
    }
    if (sell > 0) takerRatio = buy / sell;
  }

  return {
    exchange: "OKX",
    instrument: instId,
    markPrice: num(tickerJson.data[0].last),
    fundingRate: num(fundingRow?.fundingRate),
    fundingIntervalHours: intervalHours,
    fundingHistory: history,
    openInterestUsd: num(oiRow?.oiUsd),
    openInterestContracts: num(oiRow?.oi),
    openInterestChange24hPct: oiChange,
    longShortRatio: longShort,
    takerBuySellRatio: takerRatio,
  };
}

async function bybitSpotQuote(ticker: string): Promise<SpotQuote | null> {
  const symbol = `${ticker}USDT`;
  const json = await fetchJson<{
    retCode?: number;
    result?: { list?: Array<Record<string, string>> };
  }>(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${symbol}`);
  const row = json?.retCode === 0 ? json.result?.list?.[0] : undefined;
  const price = num(row?.lastPrice);
  if (!row || price == null) return null;
  const change = num(row.price24hPcnt);
  return {
    exchange: "Bybit",
    instrument: symbol,
    price,
    change24h: change == null ? null : change * 100,
    volume24h: num(row.turnover24h),
    high24h: num(row.highPrice24h),
    low24h: num(row.lowPrice24h),
  };
}

async function bybitCandles(ticker: string, timeframe: Timeframe): Promise<CandleResult | null> {
  const symbol = `${ticker}USDT`;
  const json = await fetchJson<{ retCode?: number; result?: { list?: string[][] } }>(
    `https://api.bybit.com/v5/market/kline?category=spot&symbol=${symbol}&interval=${BYBIT_INTERVAL[timeframe]}&limit=300`,
  );
  if (json?.retCode !== 0 || !json.result?.list?.length) return null;
  const candles = sortCandles(
    json.result.list.map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[6] || row[5]),
    })),
  );
  if (candles.length < 20) return null;
  return { exchange: "Bybit", instrument: symbol, candles };
}

async function bybitDerivatives(ticker: string): Promise<DerivativesSnapshot | null> {
  const symbol = `${ticker}USDT`;
  const [tickerJson, oiJson, ratioJson] = await Promise.all([
    fetchJson<{ retCode?: number; result?: { list?: Array<Record<string, string>> } }>(
      `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${symbol}`,
    ),
    fetchJson<{ retCode?: number; result?: { list?: Array<Record<string, string>> } }>(
      `https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${symbol}&intervalTime=1h&limit=30`,
    ),
    fetchJson<{ retCode?: number; result?: { list?: Array<Record<string, string>> } }>(
      `https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${symbol}&period=1h&limit=5`,
    ),
  ]);
  const row = tickerJson?.retCode === 0 ? tickerJson.result?.list?.[0] : undefined;
  if (!row) return null;
  const oiList = oiJson?.retCode === 0 ? oiJson.result?.list ?? [] : [];
  let oiChange: number | null = null;
  if (oiList.length >= 2) {
    const newest = num(oiList[0]?.openInterest);
    const oldest = num(oiList[oiList.length - 1]?.openInterest);
    if (newest != null && oldest != null && oldest !== 0) oiChange = ((newest - oldest) / oldest) * 100;
  }
  const ratioRow = ratioJson?.retCode === 0 ? ratioJson.result?.list?.[0] : undefined;
  const buy = num(ratioRow?.buyRatio);
  const sell = num(ratioRow?.sellRatio);
  return {
    exchange: "Bybit",
    instrument: symbol,
    markPrice: num(row.markPrice) ?? num(row.lastPrice),
    fundingRate: num(row.fundingRate),
    fundingIntervalHours: 8,
    fundingHistory: [],
    openInterestUsd: num(row.openInterestValue),
    openInterestContracts: num(row.openInterest),
    openInterestChange24hPct: oiChange,
    longShortRatio: buy != null && sell != null && sell !== 0 ? buy / sell : null,
    takerBuySellRatio: null,
  };
}

async function binanceSpotQuote(ticker: string): Promise<SpotQuote | null> {
  const symbol = `${ticker}USDT`;
  const json = await fetchJson<Record<string, string>>(
    `https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`,
  );
  const price = num(json?.lastPrice);
  if (!json || price == null) return null;
  return {
    exchange: "Binance",
    instrument: symbol,
    price,
    change24h: num(json.priceChangePercent),
    volume24h: num(json.quoteVolume),
    high24h: num(json.highPrice),
    low24h: num(json.lowPrice),
  };
}

async function binanceCandles(ticker: string, timeframe: Timeframe): Promise<CandleResult | null> {
  const symbol = `${ticker}USDT`;
  const json = await fetchJson<Array<Array<string | number>>>(
    `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${BINANCE_INTERVAL[timeframe]}&limit=300`,
  );
  if (!Array.isArray(json) || json.length < 20) return null;
  const candles = sortCandles(
    json.map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[7] || row[5]),
    })),
  );
  if (candles.length < 20) return null;
  return { exchange: "Binance", instrument: symbol, candles };
}

async function binanceDerivatives(ticker: string): Promise<DerivativesSnapshot | null> {
  const symbol = `${ticker}USDT`;
  const [premium, oi, ratio] = await Promise.all([
    fetchJson<Record<string, string>>(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${symbol}`),
    fetchJson<Record<string, string>>(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}`),
    fetchJson<Array<Record<string, string>>>(
      `https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${symbol}&period=1h&limit=5`,
    ),
  ]);
  const mark = num(premium?.markPrice);
  if (mark == null) return null;
  const contracts = num(oi?.openInterest);
  return {
    exchange: "Binance",
    instrument: symbol,
    markPrice: mark,
    fundingRate: num(premium?.lastFundingRate),
    fundingIntervalHours: 8,
    fundingHistory: [],
    openInterestUsd: contracts != null ? contracts * mark : null,
    openInterestContracts: contracts,
    openInterestChange24hPct: null,
    longShortRatio: Array.isArray(ratio) ? num(ratio[ratio.length - 1]?.longShortRatio) : null,
    takerBuySellRatio: null,
  };
}

async function bitgetSpotQuote(ticker: string): Promise<SpotQuote | null> {
  const symbol = `${ticker}USDT`;
  const json = await fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
    `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${symbol}`,
  );
  const row = json?.code === "00000" ? json.data?.[0] : undefined;
  const price = num(row?.lastPr);
  if (!row || price == null) return null;
  const change = num(row.change24h);
  return {
    exchange: "Bitget",
    instrument: symbol,
    price,
    change24h: change == null ? null : change * 100,
    volume24h: num(row.quoteVolume) ?? num(row.usdtVolume),
    high24h: num(row.high24h),
    low24h: num(row.low24h),
  };
}

async function bitgetCandles(ticker: string, timeframe: Timeframe): Promise<CandleResult | null> {
  const symbol = `${ticker}USDT`;
  const json = await fetchJson<{ code?: string; data?: string[][] }>(
    `https://api.bitget.com/api/v2/spot/market/candles?symbol=${symbol}&granularity=${BITGET_GRANULARITY[timeframe]}&limit=300`,
  );
  if (json?.code !== "00000" || !json.data?.length) return null;
  const candles = sortCandles(
    json.data.map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[6] || row[5]),
    })),
  );
  if (candles.length < 20) return null;
  return { exchange: "Bitget", instrument: symbol, candles };
}

async function bitgetDerivatives(ticker: string): Promise<DerivativesSnapshot | null> {
  const symbol = `${ticker}USDT`;
  const [tickerJson, fundingJson, oiJson, lsJson] = await Promise.all([
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://api.bitget.com/api/v2/mix/market/ticker?symbol=${symbol}&productType=USDT-FUTURES`,
    ),
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://api.bitget.com/api/v2/mix/market/current-fund-rate?symbol=${symbol}&productType=USDT-FUTURES`,
    ),
    fetchJson<{ code?: string; data?: { openInterestList?: Array<Record<string, string>> } }>(
      `https://api.bitget.com/api/v2/mix/market/open-interest?symbol=${symbol}&productType=USDT-FUTURES`,
    ),
    fetchJson<{ code?: string; data?: Array<Record<string, string>> }>(
      `https://api.bitget.com/api/v2/mix/market/account-long-short?symbol=${symbol}&productType=USDT-FUTURES&period=1h`,
    ),
  ]);
  const row = tickerJson?.code === "00000" ? tickerJson.data?.[0] : undefined;
  if (!row) return null;
  const fundingRow = fundingJson?.code === "00000" ? fundingJson.data?.[0] : undefined;
  const oiSize = num(oiJson?.data?.openInterestList?.[0]?.size);
  const mark = num(row.markPrice) ?? num(row.lastPr);
  const lsRow = lsJson?.code === "00000" ? lsJson.data?.[lsJson.data.length - 1] : undefined;
  return {
    exchange: "Bitget",
    instrument: symbol,
    markPrice: mark,
    fundingRate: num(fundingRow?.fundingRate) ?? num(row.fundingRate),
    fundingIntervalHours: num(fundingRow?.fundingRateInterval) ?? 8,
    fundingHistory: [],
    openInterestUsd: oiSize != null && mark != null ? oiSize * mark : null,
    openInterestContracts: oiSize,
    openInterestChange24hPct: null,
    longShortRatio: num(lsRow?.longShortAccountRatio) ?? num(lsRow?.longShortRatio),
    takerBuySellRatio: null,
  };
}

export async function loadSpotQuote(ticker: string): Promise<SpotQuote | null> {
  return cached(`spot:${ticker}`, 15_000, async () => {
    return (
      (await okxSpotQuote(ticker)) ??
      (await bybitSpotQuote(ticker)) ??
      (await binanceSpotQuote(ticker)) ??
      (await bitgetSpotQuote(ticker))
    );
  });
}

export async function loadCandles(ticker: string, timeframe: Timeframe): Promise<CandleResult | null> {
  return cached(`candles:${ticker}:${timeframe}`, 20_000, async () => {
    return (
      (await okxCandles(ticker, timeframe)) ??
      (await bybitCandles(ticker, timeframe)) ??
      (await binanceCandles(ticker, timeframe)) ??
      (await bitgetCandles(ticker, timeframe))
    );
  });
}

export async function loadDailyCandles(ticker: string): Promise<Candle[]> {
  const result = await loadCandles(ticker, "1d");
  return result?.candles ?? [];
}

export async function loadDerivatives(ticker: string): Promise<DerivativesSnapshot | null> {
  return cached(`deriv:${ticker}`, 20_000, async () => {
    return (
      (await okxDerivatives(ticker)) ??
      (await bybitDerivatives(ticker)) ??
      (await binanceDerivatives(ticker)) ??
      (await bitgetDerivatives(ticker))
    );
  });
}
