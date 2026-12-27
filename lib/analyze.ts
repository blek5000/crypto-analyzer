import { loadCandles, loadDailyCandles, loadDerivatives, loadSpotQuote } from "./exchanges";
import { loadBitcoinMarket, loadFundamentals, loadTvl, resolveAsset } from "./fundamentals";
import { detectLevels, ema, lastNumber, macd, rsi, sma, trendLabel } from "./indicators";
import { buildSpotSignals } from "./spotSignals";
import { buildTradePlan } from "./tradePlan";
import { loadNews } from "./news";
import { loadFearGreed } from "./sentiment";
import { originalAlias, normalizeTicker, TIMEFRAMES } from "./symbols";
import type { AnalysisResponse, Candle, Timeframe } from "./types";
import { buildVerdict, fundingInterpretation, fundingTrend } from "./verdict";

export class AnalyzeError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function changeFromCandles(candles: Candle[], bars: number): number | null {
  if (candles.length <= bars) return null;
  const last = candles[candles.length - 1]?.close;
  const prev = candles[candles.length - 1 - bars]?.close;
  if (!last || !prev) return null;
  return ((last - prev) / prev) * 100;
}

function volumeRatio(candles: Candle[]): number | null {
  if (candles.length < 22) return null;
  const closed = candles.slice(0, -1);
  const volumes = closed.map((candle) => candle.volume);
  const last = volumes[volumes.length - 1];
  const window = volumes.slice(-21, -1);
  const avg = window.reduce((sum, value) => sum + value, 0) / window.length;
  if (!avg) return null;
  return last / avg;
}

function sliceTail<T>(values: T[], count: number): T[] {
  return values.slice(Math.max(0, values.length - count));
}

export async function analyzeMarket(rawTicker: string, rawTimeframe: string): Promise<AnalysisResponse> {
  const ticker = normalizeTicker(rawTicker);
  if (!ticker) throw new AnalyzeError(400, "Укажите корректный тикер, например BTC или SOL.");
  if (!TIMEFRAMES.includes(rawTimeframe as Timeframe)) {
    throw new AnalyzeError(400, "Таймфрейм должен быть одним из: 15m, 1h, 4h, 1d.");
  }
  const timeframe = rawTimeframe as Timeframe;
  const renamedFrom = originalAlias(rawTicker);

  const asset = await resolveAsset(ticker);
  const [quote, candleResult, daily, derivatives, fundamentals, fearGreed] = await Promise.all([
    loadSpotQuote(ticker),
    loadCandles(ticker, timeframe),
    loadDailyCandles(ticker),
    loadDerivatives(ticker),
    loadFundamentals(asset),
    loadFearGreed(),
  ]);

  if (!quote && !candleResult && !fundamentals) {
    throw new AnalyzeError(404, `Тикер ${ticker} не найден на доступных биржах и в рыночных справочниках.`);
  }

  const candles = candleResult?.candles ?? [];
  const closes = candles.map((candle) => candle.close);
  const sma20Series = sma(closes, 20);
  const sma50Series = sma(closes, 50);
  const sma200Series = sma(closes, 200);
  const ema20Series = ema(closes, 20);
  const rsiSeries = rsi(closes, 14);
  const macdSeries = macd(closes);
  const price = quote?.price ?? fundamentals?.price ?? (closes.length ? closes[closes.length - 1] : null);

  const levels = price != null && candles.length ? detectLevels(candles, daily, price) : null;
  const sma20 = lastNumber(sma20Series);
  const sma50 = lastNumber(sma50Series);
  const sma200 = lastNumber(sma200Series);
  const ema20 = lastNumber(ema20Series);
  const rsi14 = lastNumber(rsiSeries);
  const macdLine = lastNumber(macdSeries.macd);
  const macdSignal = lastNumber(macdSeries.signal);
  const macdHist = lastNumber(macdSeries.hist);

  const change7d = fundamentals?.change7d ?? changeFromCandles(daily, 7);
  const change30d = fundamentals?.change30d ?? changeFromCandles(daily, 30);
  const circulating =
    fundamentals?.circulatingSupply ??
    (fundamentals?.marketCap != null && fundamentals.price ? fundamentals.marketCap / fundamentals.price : null);
  const supplyBase = fundamentals?.maxSupply ?? fundamentals?.totalSupply ?? null;
  const circulatingPct =
    circulating != null && supplyBase != null && supplyBase > 0 ? (circulating / supplyBase) * 100 : null;

  let athDistance = fundamentals?.athDistancePct ?? null;
  if (athDistance == null && price != null && fundamentals?.ath) {
    athDistance = ((price - fundamentals.ath) / fundamentals.ath) * 100;
  }

  const btcQuote = ticker === "BTC" ? quote : await loadSpotQuote("BTC");
  const btcMarket = await loadBitcoinMarket();
  const tvl = await loadTvl(ticker, asset.geckoId ?? fundamentals?.id ?? null, asset.name ?? fundamentals?.name ?? null);
  const newsItems = await loadNews(ticker, asset.name ?? fundamentals?.name ?? null);

  const technical: AnalysisResponse["technical"] = {
    sma20,
    sma50,
    sma200,
    ema20,
    rsi14,
    macd: macdLine,
    macdSignal,
    macdHist,
    volumeRatio: volumeRatio(candles),
    support: levels?.support ?? null,
    resistance: levels?.resistance ?? null,
    range7dHigh: levels?.range7dHigh ?? null,
    range7dLow: levels?.range7dLow ?? null,
    range30dHigh: levels?.range30dHigh ?? null,
    range30dLow: levels?.range30dLow ?? null,
    trend: price != null ? trendLabel(price, sma20, sma50, sma200) : null,
    levels: levels?.levels ?? [],
  };

  const overview: AnalysisResponse["overview"] = {
    price,
    change24h: quote?.change24h ?? fundamentals?.change24h ?? null,
    change7d,
    change30d,
    volume24h: fundamentals?.volume24h ?? quote?.volume24h ?? null,
    marketCap: fundamentals?.marketCap ?? null,
    fdv: fundamentals?.fdv ?? null,
    circulatingSupply: circulating,
    totalSupply: fundamentals?.totalSupply ?? null,
    maxSupply: fundamentals?.maxSupply ?? null,
    circulatingPct,
    ath: fundamentals?.ath ?? null,
    athDistancePct: athDistance,
    high24h: quote?.high24h ?? null,
    low24h: quote?.low24h ?? null,
  };

  const interval = derivatives?.fundingIntervalHours ?? null;
  const fundingRate = derivatives?.fundingRate ?? null;
  const derivativesView: AnalysisResponse["derivatives"] = {
    available: Boolean(derivatives),
    exchange: derivatives?.exchange ?? null,
    instrument: derivatives?.instrument ?? null,
    markPrice: derivatives?.markPrice ?? null,
    fundingRate,
    fundingIntervalHours: interval,
    fundingAnnualizedPct:
      fundingRate != null && interval && interval > 0 ? fundingRate * (24 / interval) * 365 * 100 : null,
    fundingHistory: derivatives?.fundingHistory ?? [],
    fundingTrend: fundingTrend(derivatives?.fundingHistory ?? []),
    fundingInterpretation: fundingInterpretation(fundingRate),
    openInterestUsd: derivatives?.openInterestUsd ?? null,
    openInterestContracts: derivatives?.openInterestContracts ?? null,
    openInterestChange24hPct: derivatives?.openInterestChange24hPct ?? null,
    longShortRatio: derivatives?.longShortRatio ?? null,
    takerBuySellRatio: derivatives?.takerBuySellRatio ?? null,
  };

  const context: AnalysisResponse["context"] = {
    btcPrice: btcQuote?.price ?? btcMarket.price,
    btcChange24h: btcQuote?.change24h ?? btcMarket.change24h,
    fearGreed: fearGreed.value,
    fearGreedLabel: fearGreed.label,
    fearGreedPrev: fearGreed.previous,
    tvlUsd: tvl?.tvlUsd ?? null,
    tvlName: tvl?.name ?? null,
    tvlKind: tvl?.kind ?? null,
  };

  const chartCount = 180;
  const chart: AnalysisResponse["chart"] = {
    candles: sliceTail(candles, chartCount),
    sma20: sliceTail(sma20Series, chartCount),
    sma50: sliceTail(sma50Series, chartCount),
    sma200: sliceTail(sma200Series, chartCount),
    ema20: sliceTail(ema20Series, chartCount),
  };

  const verdict = buildVerdict({
    ticker,
    price,
    change24h: overview.change24h,
    technical,
    derivatives: derivativesView,
    context,
    overview,
  });

  const tradePlan =
    price != null
      ? buildTradePlan({
          price,
          candles,
          chartTimes: chart.candles.map((candle) => candle.time),
          technical,
          derivatives: derivativesView,
          context,
          verdictScore: verdict.score,
        })
      : null;

  const spotSignals =
    price != null
      ? buildSpotSignals({
          price,
          candles,
          technical,
        })
      : null;

  return {
    ok: true,
    query: {
      input: rawTicker.trim().toUpperCase(),
      ticker,
      timeframe,
      renamedFrom,
    },
    asset: {
      ticker,
      name: asset.name ?? fundamentals?.name ?? null,
      geckoId: asset.geckoId ?? fundamentals?.id ?? null,
    },
    overview,
    technical,
    chart,
    tradePlan,
    spotSignals,
    derivatives: derivativesView,
    context,
    news: {
      items: newsItems,
      emptyMessage: newsItems.length ? null : "Свежих новостей по тикеру не найдено",
    },
    verdict,
    sources: {
      candles: candleResult?.exchange ?? null,
      ticker: quote?.exchange ?? null,
      fundamentals: fundamentals?.source ?? null,
      derivatives: derivatives?.exchange ?? null,
      news: newsItems.length ? "Cointelegraph, CoinDesk, Decrypt" : null,
    },
    fetchedAt: new Date().toISOString(),
  };
}
