import { atr, ema, lastNumber, rsi, sma } from "./indicators";
import type {
  AnalysisResponse,
  Candle,
  ChartMarker,
  PrimaryDirection,
  SignalStrength,
  TradeLevelRow,
  TradePlan,
  TradeScenario,
} from "./types";

type PlanInput = {
  price: number;
  candles: Candle[];
  chartTimes: number[];
  technical: AnalysisResponse["technical"];
  derivatives: AnalysisResponse["derivatives"];
  context: AnalysisResponse["context"];
  verdictScore: number;
};

function finite(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value);
}

function tickSize(price: number): number {
  const abs = Math.abs(price) || 1;
  if (abs >= 1000) return 0.01;
  if (abs >= 1) return 0.0001;
  if (abs >= 0.01) return 0.000001;
  return 0.00000001;
}

function roundPrice(value: number, ref: number): number {
  const tick = tickSize(ref);
  const digits = Math.max(0, Math.round(-Math.log10(tick)));
  const rounded = Number((Math.round(value / tick) * tick).toFixed(digits));
  return Number.isFinite(rounded) ? rounded : value;
}

function uniqueSorted(values: number[], ref: number): number[] {
  const tick = tickSize(ref);
  const rounded = values
    .filter((value) => finite(value) && value > 0)
    .map((value) => roundPrice(value, ref))
    .sort((a, b) => a - b);
  const out: number[] = [];
  for (const value of rounded) {
    if (!out.length || Math.abs(value - out[out.length - 1]) > tick * 2) out.push(value);
  }
  return out;
}

function swingPoints(candles: Candle[], window = 3): { highs: number[]; lows: number[] } {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = window; i < candles.length - window; i += 1) {
    const high = candles[i].high;
    const low = candles[i].low;
    let isHigh = true;
    let isLow = true;
    for (let j = i - window; j <= i + window; j += 1) {
      if (j === i) continue;
      if (candles[j].high >= high) isHigh = false;
      if (candles[j].low <= low) isLow = false;
    }
    if (isHigh) highs.push(high);
    if (isLow) lows.push(low);
  }
  return { highs, lows };
}

function formatRr(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `1 : ${value.toFixed(1)}`;
}

function formatRrCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `1:${value.toFixed(1)}`;
}

function mid(zone: [number, number]): number {
  return (zone[0] + zone[1]) / 2;
}

function distancePct(level: number, price: number): number {
  if (!price) return 0;
  return ((level - price) / price) * 100;
}

function strengthFromScore(score: number): SignalStrength {
  if (score >= 70) return "Высокая";
  if (score >= 46) return "Средняя";
  return "Низкая";
}

function primaryFromScore(score: number): PrimaryDirection {
  if (score >= 15) return "long";
  if (score <= -15) return "short";
  return "neutral";
}

function ensureLong(
  entryLow: number,
  entryHigh: number,
  stopLoss: number,
  tp1: number,
  tp2: number,
  atrValue: number,
  ref: number,
): { entryZone: [number, number]; stopLoss: number; tp1: number; tp2: number } {
  const tick = tickSize(ref);
  const buffer = Math.max(atrValue * 0.35, tick * 4);
  let low = roundPrice(Math.min(entryLow, entryHigh), ref);
  let high = roundPrice(Math.max(entryLow, entryHigh), ref);
  if (high <= low) high = roundPrice(low + Math.max(atrValue * 0.2, tick * 4), ref);
  let sl = roundPrice(stopLoss, ref);
  if (sl >= low) sl = roundPrice(low - buffer, ref);
  let first = roundPrice(tp1, ref);
  if (first <= high) first = roundPrice(high + Math.max(atrValue * 0.9, tick * 6), ref);
  let second = roundPrice(tp2, ref);
  if (second <= first) second = roundPrice(first + Math.max(atrValue * 0.8, tick * 6), ref);
  if (sl <= 0) sl = roundPrice(Math.max(tick, low * 0.97), ref);
  return { entryZone: [low, high], stopLoss: sl, tp1: first, tp2: second };
}

function ensureShort(
  entryLow: number,
  entryHigh: number,
  stopLoss: number,
  tp1: number,
  tp2: number,
  atrValue: number,
  ref: number,
): { entryZone: [number, number]; stopLoss: number; tp1: number; tp2: number } {
  const tick = tickSize(ref);
  const buffer = Math.max(atrValue * 0.35, tick * 4);
  let low = roundPrice(Math.min(entryLow, entryHigh), ref);
  let high = roundPrice(Math.max(entryLow, entryHigh), ref);
  if (high <= low) high = roundPrice(low + Math.max(atrValue * 0.2, tick * 4), ref);
  let sl = roundPrice(stopLoss, ref);
  if (sl <= high) sl = roundPrice(high + buffer, ref);
  let first = roundPrice(tp1, ref);
  if (first >= low) first = roundPrice(low - Math.max(atrValue * 0.9, tick * 6), ref);
  let second = roundPrice(tp2, ref);
  if (second >= first) second = roundPrice(first - Math.max(atrValue * 0.8, tick * 6), ref);
  if (second <= 0) second = roundPrice(Math.max(tick, first * 0.97), ref);
  if (first <= second) first = roundPrice(second + Math.max(atrValue * 0.5, tick * 4), ref);
  return { entryZone: [low, high], stopLoss: sl, tp1: first, tp2: second };
}

function longConfidence(input: PlanInput, trend: string | null): { confidence: SignalStrength; reason: string } {
  let score = 52;
  const bits: string[] = [];
  if (trend === "Восходящий") {
    score += 16;
    bits.push("восходящий тренд");
  } else if (trend === "Нисходящий") {
    score -= 16;
    bits.push("тренд против лонга");
  } else {
    bits.push("смешанный тренд");
  }
  const rsiValue = input.technical.rsi14;
  if (finite(rsiValue)) {
    if (rsiValue <= 32) {
      score += 10;
      bits.push(`RSI ${rsiValue.toFixed(1)} в зоне отскока`);
    } else if (rsiValue >= 70) {
      score -= 14;
      bits.push(`RSI ${rsiValue.toFixed(1)} перекуплен`);
    } else if (rsiValue >= 45 && rsiValue <= 62) {
      score += 6;
    }
  }
  if (finite(input.technical.ema20) && input.price >= input.technical.ema20) score += 5;
  if (finite(input.technical.sma50) && input.price >= input.technical.sma50) score += 6;
  if (finite(input.derivatives.fundingRate)) {
    if (input.derivatives.fundingRate >= 0.0003) {
      score -= 12;
      bits.push("перегретый фандинг лонгов");
    } else if (Math.abs(input.derivatives.fundingRate) < 0.0001) {
      score += 4;
      bits.push("умеренный фандинг");
    }
  }
  if (finite(input.derivatives.longShortRatio) && input.derivatives.longShortRatio >= 1.6) {
    score -= 8;
    bits.push("перекос L/S в лонг");
  }
  if (finite(input.derivatives.openInterestChange24hPct) && input.derivatives.openInterestChange24hPct > 3 && (input.technical.volumeRatio ?? 0) >= 1.1) {
    score += 4;
  }
  if (finite(input.context.fearGreed) && input.context.fearGreed <= 25) {
    score += 5;
    bits.push("страх на рынке поддерживает отскок");
  }
  if (finite(input.technical.support)) bits.unshift("поддержка у локального минимума");
  if (finite(input.technical.sma20)) bits.push("опора на SMA20");
  return {
    confidence: strengthFromScore(score),
    reason: bits.slice(0, 3).join(" + ") || "Зона поддержки по свечам и ATR",
  };
}

function shortConfidence(input: PlanInput, trend: string | null): { confidence: SignalStrength; reason: string } {
  let score = 52;
  const bits: string[] = [];
  if (trend === "Нисходящий") {
    score += 16;
    bits.push("нисходящий тренд");
  } else if (trend === "Восходящий") {
    score -= 16;
    bits.push("тренд против шорта");
  } else {
    bits.push("смешанный тренд");
  }
  const rsiValue = input.technical.rsi14;
  if (finite(rsiValue)) {
    if (rsiValue >= 68) {
      score += 10;
      bits.push(`RSI ${rsiValue.toFixed(1)} в зоне отказа`);
    } else if (rsiValue <= 30) {
      score -= 14;
      bits.push(`RSI ${rsiValue.toFixed(1)} перепродан`);
    } else if (rsiValue >= 48 && rsiValue <= 62) {
      score += 4;
    }
  }
  if (finite(input.technical.ema20) && input.price <= input.technical.ema20) score += 5;
  if (finite(input.technical.sma50) && input.price <= input.technical.sma50) score += 6;
  if (finite(input.derivatives.fundingRate)) {
    if (input.derivatives.fundingRate <= -0.0003) {
      score -= 12;
      bits.push("перегретый фандинг шортов");
    } else if (input.derivatives.fundingRate >= 0.00015) {
      score += 5;
      bits.push("лонги платят повышенный фандинг");
    }
  }
  if (finite(input.derivatives.longShortRatio) && input.derivatives.longShortRatio <= 0.75) {
    score -= 8;
    bits.push("перекос L/S в шорт");
  }
  if (finite(input.context.fearGreed) && input.context.fearGreed >= 75) {
    score += 5;
    bits.push("жадность повышает риск фиксации");
  }
  if (finite(input.technical.resistance)) bits.unshift("сопротивление у локального максимума");
  return {
    confidence: strengthFromScore(score),
    reason: bits.slice(0, 3).join(" + ") || "Зона сопротивления по свечам и ATR",
  };
}

function buildMarkers(candles: Candle[], chartTimes: number[]): ChartMarker[] {
  if (candles.length < 30) return [];
  const closes = candles.map((candle) => candle.close);
  const rsiSeries = rsi(closes, 14);
  const emaSeries = ema(closes, 20);
  const visible = new Set(chartTimes);
  const window = 3;

  const collect = (strict: boolean): ChartMarker[] => {
    const found: Array<ChartMarker & { index: number }> = [];
    for (let i = 20; i < candles.length - 1; i += 1) {
      const candle = candles[i];
      if (!visible.has(candle.time)) continue;
      let swingLow = true;
      let swingHigh = true;
      for (let j = i - window; j <= i + window; j += 1) {
        if (j < 0 || j >= candles.length || j === i) continue;
        if (candles[j].low <= candle.low) swingLow = false;
        if (candles[j].high >= candle.high) swingHigh = false;
      }
      const rsiNow = rsiSeries[i];
      const rsiPrev = rsiSeries[i - 1];
      const emaNow = emaSeries[i];
      const bullish = candle.close >= candle.open;
      const bearish = candle.close <= candle.open;
      const buyRsi = finite(rsiNow) && (strict ? rsiNow <= 38 || (finite(rsiPrev) && rsiPrev < 35 && rsiNow > rsiPrev) : rsiNow <= 45);
      const sellRsi = finite(rsiNow) && (strict ? rsiNow >= 62 || (finite(rsiPrev) && rsiPrev > 65 && rsiNow < rsiPrev) : rsiNow >= 55);
      const buyEma = !finite(emaNow) || candle.close >= emaNow || bullish;
      const sellEma = !finite(emaNow) || candle.close <= emaNow || bearish;
      if (swingLow && buyRsi && buyEma && bullish) {
        found.push({ index: i, time: candle.time, price: candle.low, side: "buy", label: "Покупка" });
      } else if (swingHigh && sellRsi && sellEma && bearish) {
        found.push({ index: i, time: candle.time, price: candle.high, side: "sell", label: "Продажа" });
      }
    }
    const minGap = strict ? 8 : 5;
    const throttled: Array<ChartMarker & { index: number }> = [];
    for (const marker of found) {
      const prev = throttled[throttled.length - 1];
      if (prev && marker.index - prev.index < minGap) {
        if (marker.side === prev.side) continue;
        throttled[throttled.length - 1] = marker;
        continue;
      }
      throttled.push(marker);
    }
    return throttled.slice(-8).map(({ index: _index, ...marker }) => marker);
  };

  let markers = collect(true);
  if (markers.length < 4) markers = collect(false);
  if (markers.length < 4) {
    const fallback: ChartMarker[] = [];
    for (let i = 20; i < candles.length - 1; i += 1) {
      const candle = candles[i];
      if (!visible.has(candle.time)) continue;
      const rsiNow = rsiSeries[i];
      const emaNow = emaSeries[i];
      const emaPrev = emaSeries[i - 1];
      if (!finite(rsiNow) || !finite(emaNow) || !finite(emaPrev)) continue;
      const crossedUp = candles[i - 1].close < emaPrev && candle.close >= emaNow && rsiNow < 55;
      const crossedDown = candles[i - 1].close > emaPrev && candle.close <= emaNow && rsiNow > 45;
      if (crossedUp) fallback.push({ time: candle.time, price: candle.low, side: "buy", label: "Покупка" });
      if (crossedDown) fallback.push({ time: candle.time, price: candle.high, side: "sell", label: "Продажа" });
    }
    const merged = [...markers];
    for (const marker of fallback) {
      if (merged.some((item) => item.time === marker.time)) continue;
      merged.push(marker);
    }
    merged.sort((a, b) => a.time - b.time);
    markers = merged.slice(-8);
  }
  return markers;
}

function scenarioRr(entry: number, stop: number, target: number): number {
  const risk = Math.abs(entry - stop);
  if (risk <= 0) return 0;
  return Math.abs(target - entry) / risk;
}

export function buildTradePlan(input: PlanInput): TradePlan | null {
  const { price, candles, technical } = input;
  if (!finite(price) || price <= 0 || candles.length < 30) return null;

  const atrSeries = atr(candles, 14);
  const atrValue = lastNumber(atrSeries) ?? Math.max(price * 0.012, tickSize(price) * 20);
  if (!finite(atrValue) || atrValue <= 0) return null;

  const swings = swingPoints(candles);
  const sma20 = technical.sma20 ?? lastNumber(sma(candles.map((c) => c.close), 20));
  const sma50 = technical.sma50;
  const sma200 = technical.sma200;
  const ema20 = technical.ema20;
  const supports = uniqueSorted(
    [
      ...swings.lows.filter((level) => level < price * 1.002),
      technical.support,
      technical.range7dLow,
      technical.range30dLow,
      sma20 != null && sma20 < price ? sma20 : null,
      sma50 != null && sma50 < price ? sma50 : null,
      ema20 != null && ema20 < price ? ema20 : null,
      sma200 != null && sma200 < price ? sma200 : null,
    ].filter(finite),
    price,
  ).sort((a, b) => b - a);
  const resistances = uniqueSorted(
    [
      ...swings.highs.filter((level) => level > price * 0.998),
      technical.resistance,
      technical.range7dHigh,
      technical.range30dHigh,
      sma20 != null && sma20 > price ? sma20 : null,
      sma50 != null && sma50 > price ? sma50 : null,
      ema20 != null && ema20 > price ? ema20 : null,
      sma200 != null && sma200 > price ? sma200 : null,
    ].filter(finite),
    price,
  );

  const nearestSupport = supports[0] ?? price - atrValue * 0.7;
  const nearestResistance = resistances[0] ?? price + atrValue * 0.7;
  const minTargetGap = Math.max(atrValue * 0.85, price * 0.004);

  const longAnchor = nearestSupport;
  const longEntryHigh = Math.min(price, longAnchor + atrValue * 0.32);
  const longTp1 =
    resistances.find((level) => level >= longEntryHigh + minTargetGap) ?? longEntryHigh + atrValue * 1.45;
  const longTp2Cap = longTp1 + atrValue * 2.6;
  const longTp2 =
    resistances.find((level) => level >= longTp1 + minTargetGap && level <= longTp2Cap) ??
    Math.min(longTp1 + atrValue * 1.35, longTp2Cap);
  const longRaw = ensureLong(
    longAnchor - atrValue * 0.18,
    longEntryHigh,
    longAnchor - atrValue * 0.95,
    longTp1,
    longTp2,
    atrValue,
    price,
  );

  const shortAnchor = nearestResistance;
  const shortEntryLow = Math.max(price, shortAnchor - atrValue * 0.32);
  const shortTp1 =
    supports.find((level) => level <= shortEntryLow - minTargetGap) ?? shortEntryLow - atrValue * 1.45;
  const shortTp2Floor = Math.max(tickSize(price), shortTp1 - atrValue * 2.6);
  const shortTp2 =
    supports.find((level) => level <= shortTp1 - minTargetGap && level >= shortTp2Floor) ??
    Math.max(shortTp2Floor, shortTp1 - atrValue * 1.35);
  const shortRaw = ensureShort(
    shortEntryLow,
    shortAnchor + atrValue * 0.18,
    shortAnchor + atrValue * 0.95,
    shortTp1,
    shortTp2,
    atrValue,
    price,
  );
  const secondResistance = longRaw.tp2;

  const longMid = mid(longRaw.entryZone);
  const shortMid = mid(shortRaw.entryZone);
  const longRr1 = scenarioRr(longMid, longRaw.stopLoss, longRaw.tp1);
  const longRr2 = scenarioRr(longMid, longRaw.stopLoss, longRaw.tp2);
  const shortRr1 = scenarioRr(shortMid, shortRaw.stopLoss, shortRaw.tp1);
  const shortRr2 = scenarioRr(shortMid, shortRaw.stopLoss, shortRaw.tp2);
  const longMeta = longConfidence(input, technical.trend);
  const shortMeta = shortConfidence(input, technical.trend);

  const long: TradeScenario = {
    ...longRaw,
    riskReward: `${formatRr(longRr1)} / ${formatRr(longRr2)}`,
    riskRewardTp1: Number(longRr1.toFixed(2)),
    riskRewardTp2: Number(longRr2.toFixed(2)),
    confidence: longMeta.confidence,
    reason: longMeta.reason,
  };
  const short: TradeScenario = {
    ...shortRaw,
    riskReward: `${formatRr(shortRr1)} / ${formatRr(shortRr2)}`,
    riskRewardTp1: Number(shortRr1.toFixed(2)),
    riskRewardTp2: Number(shortRr2.toFixed(2)),
    confidence: shortMeta.confidence,
    reason: shortMeta.reason,
  };

  const breakout = roundPrice(nearestResistance + Math.max(atrValue * 0.12, tickSize(price) * 3), price);
  const breakoutStop = roundPrice(nearestResistance - Math.max(atrValue * 0.45, tickSize(price) * 4), price);
  const breakoutTp = roundPrice(Math.max(long.tp2, breakout + atrValue * 1.3), price);
  const breakoutRr = scenarioRr(breakout, breakoutStop, long.tp1 > breakout ? long.tp1 : breakoutTp);

  const levelsTable: TradeLevelRow[] = [
    {
      action: "Покупка (поддержка)",
      side: "buy",
      priceMin: long.entryZone[0],
      priceMax: long.entryZone[1],
      distancePct: distancePct(longMid, price),
      stopOrTarget: `SL ${formatLevel(long.stopLoss, price)}`,
      riskReward: formatRrCompact(longRr1),
      strength: long.confidence,
      reason: long.reason,
    },
    {
      action: "Покупка (пробой)",
      side: "buy",
      priceMin: breakout,
      priceMax: breakout,
      distancePct: distancePct(breakout, price),
      stopOrTarget: `SL ${formatLevel(breakoutStop, price)} · TP ${formatLevel(long.tp1 > breakout ? long.tp1 : breakoutTp, price)}`,
      riskReward: formatRrCompact(breakoutRr),
      strength: technical.trend === "Восходящий" ? "Средняя" : "Низкая",
      reason: `Пробой сопротивления ${formatLevel(nearestResistance, price)} с буфером ATR`,
    },
    {
      action: "Стоп-лосс",
      side: "stop",
      priceMin: long.stopLoss,
      priceMax: long.stopLoss,
      distancePct: distancePct(long.stopLoss, price),
      stopOrTarget: "Инвалидация лонга",
      riskReward: "—",
      strength: long.confidence,
      reason: `Ниже зоны покупки на ATR(14) ${formatLevel(atrValue, price)}`,
    },
    {
      action: "Продажа / TP1",
      side: "sell",
      priceMin: long.tp1,
      priceMax: long.tp1,
      distancePct: distancePct(long.tp1, price),
      stopOrTarget: `От входа ${formatLevel(longMid, price)}`,
      riskReward: formatRrCompact(longRr1),
      strength: long.confidence,
      reason: `Первое сопротивление / цель фиксации ${formatLevel(long.tp1, price)}`,
    },
    {
      action: "Продажа / TP2",
      side: "sell",
      priceMin: long.tp2,
      priceMax: long.tp2,
      distancePct: distancePct(long.tp2, price),
      stopOrTarget: `От входа ${formatLevel(longMid, price)}`,
      riskReward: formatRrCompact(longRr2),
      strength: long.confidence === "Высокая" ? "Средняя" : long.confidence,
      reason: `Вторая цель выше сопротивления ${formatLevel(secondResistance, price)}`,
    },
    {
      action: "Шорт (сопротивление)",
      side: "sell",
      priceMin: short.entryZone[0],
      priceMax: short.entryZone[1],
      distancePct: distancePct(shortMid, price),
      stopOrTarget: `SL ${formatLevel(short.stopLoss, price)} · TP1 ${formatLevel(short.tp1, price)}`,
      riskReward: formatRrCompact(shortRr1),
      strength: short.confidence,
      reason: short.reason,
    },
  ];

  return {
    primaryDirection: primaryFromScore(input.verdictScore),
    atr14: roundPrice(atrValue, price),
    long,
    short,
    levelsTable,
    chartMarkers: buildMarkers(candles, input.chartTimes),
  };
}

function formatLevel(value: number, ref: number): string {
  const abs = Math.abs(ref);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  return value.toLocaleString("ru-RU", { maximumFractionDigits: digits });
}
