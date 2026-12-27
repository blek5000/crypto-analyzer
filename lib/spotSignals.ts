import { atr, lastNumber } from "./indicators";
import type { AnalysisResponse, Candle, SignalStrength, SpotSignalRow, SpotSignalStatus, SpotSignals } from "./types";

type SpotInput = {
  price: number;
  candles: Candle[];
  technical: AnalysisResponse["technical"];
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
  return Number.isFinite(rounded) && rounded > 0 ? rounded : value;
}

function formatLevel(value: number, ref: number): string {
  const abs = Math.abs(ref);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  return value.toLocaleString("ru-RU", { maximumFractionDigits: digits });
}

function mid(min: number, max: number): number {
  return (min + max) / 2;
}

function distancePct(level: number, price: number): number {
  return ((level - price) / price) * 100;
}

function swingLevels(candles: Candle[]): { lows: number[]; highs: number[] } {
  const lows: number[] = [];
  const highs: number[] = [];
  const window = 3;
  for (let i = window; i < candles.length - window; i += 1) {
    let isLow = true;
    let isHigh = true;
    for (let j = i - window; j <= i + window; j += 1) {
      if (j === i) continue;
      if (candles[j].low <= candles[i].low) isLow = false;
      if (candles[j].high >= candles[i].high) isHigh = false;
    }
    if (isLow) lows.push(candles[i].low);
    if (isHigh) highs.push(candles[i].high);
  }
  return { lows, highs };
}

function uniqueBelow(values: number[], price: number): number[] {
  const tick = tickSize(price);
  return [...new Set(values.filter((value) => finite(value) && value > 0 && value < price * 0.999).map((value) => roundPrice(value, price)))]
    .sort((a, b) => b - a)
    .filter((value, index, all) => index === 0 || Math.abs(value - all[index - 1]) > tick * 4);
}

function uniqueAbove(values: number[], price: number): number[] {
  const tick = tickSize(price);
  return [...new Set(values.filter((value) => finite(value) && value > price * 1.001).map((value) => roundPrice(value, price)))]
    .sort((a, b) => a - b)
    .filter((value, index, all) => index === 0 || Math.abs(value - all[index - 1]) > tick * 4);
}

function zoneStatus(price: number, min: number, max: number, side: SpotSignalRow["side"]): SpotSignalStatus {
  const pad = Math.max((max - min) * 0.15, tickSize(price) * 2);
  if (price >= min - pad && price <= max + pad) return "Активен сейчас";
  if (side === "buy" && price < min - pad) return "Пройден";
  if ((side === "sell" || side === "exit") && side === "sell" && price > max + pad) return "Пройден";
  if (side === "exit" && price < min - pad) return "Пройден";
  return "Ожидание";
}

function strengthFor(base: number): SignalStrength {
  if (base >= 3) return "Высокая";
  if (base >= 1) return "Средняя";
  return "Низкая";
}

export function buildSpotSignals(input: SpotInput): SpotSignals | null {
  const { price, candles, technical } = input;
  if (!finite(price) || price <= 0 || candles.length < 30) return null;

  const atrValue = lastNumber(atr(candles, 14)) ?? Math.max(price * 0.012, tickSize(price) * 20);
  if (!finite(atrValue) || atrValue <= 0) return null;

  const swings = swingLevels(candles);
  const supports = uniqueBelow(
    [
      ...swings.lows,
      technical.support,
      technical.range7dLow,
      technical.range30dLow,
      technical.sma50 != null && technical.sma50 < price ? technical.sma50 : null,
      technical.sma200 != null && technical.sma200 < price ? technical.sma200 : null,
      technical.ema20 != null && technical.ema20 < price ? technical.ema20 : null,
    ].filter(finite),
    price,
  );
  const resistances = uniqueAbove(
    [
      ...swings.highs,
      technical.resistance,
      technical.range7dHigh,
      technical.range30dHigh,
      technical.sma50 != null && technical.sma50 > price ? technical.sma50 : null,
      technical.ema20 != null && technical.ema20 > price ? technical.ema20 : null,
    ].filter(finite),
    price,
  );

  const mainSupport = supports[0] ?? roundPrice(price - atrValue * 0.7, price);
  const deepSupport = supports.find((level) => level <= mainSupport - atrValue * 0.7) ?? roundPrice(mainSupport - atrValue * 1.1, price);
  const nearResistance = resistances[0] ?? roundPrice(price + atrValue * 0.8, price);
  const farResistance =
    resistances.find((level) => level >= nearResistance + atrValue * 0.8) ?? roundPrice(nearResistance + atrValue * 1.2, price);

  let mainLow = roundPrice(mainSupport - atrValue * 0.18, price);
  let mainHigh = roundPrice(Math.min(price, mainSupport + atrValue * 0.28), price);
  if (mainHigh <= mainLow) mainHigh = roundPrice(mainLow + Math.max(atrValue * 0.2, tickSize(price) * 4), price);

  let deepLow = roundPrice(deepSupport - atrValue * 0.16, price);
  let deepHigh = roundPrice(deepSupport + atrValue * 0.22, price);
  if (deepHigh >= mainLow) deepHigh = roundPrice(mainLow - tickSize(price) * 4, price);
  if (deepLow >= deepHigh) deepLow = roundPrice(deepHigh - Math.max(atrValue * 0.2, tickSize(price) * 4), price);
  if (deepLow <= 0) deepLow = tickSize(price);

  const breakout = roundPrice(nearResistance + Math.max(atrValue * 0.12, tickSize(price) * 3), price);
  let tp1 = roundPrice(Math.max(nearResistance, breakout + atrValue * 0.45, mainHigh + atrValue * 0.9), price);
  const tp2Cap = tp1 + atrValue * 2.6;
  let tp2 = roundPrice(Math.min(Math.max(farResistance, tp1 + atrValue * 0.8), tp2Cap), price);
  if (tp2 <= tp1) tp2 = roundPrice(tp1 + Math.max(atrValue * 0.8, tickSize(price) * 6), price);

  let exit = roundPrice(Math.min(deepLow, mainLow) - Math.max(atrValue * 0.55, tickSize(price) * 6), price);
  if (exit >= deepLow) exit = roundPrice(deepLow - tickSize(price) * 6, price);
  if (exit <= 0) exit = tickSize(price);

  const rsi = technical.rsi14;
  const volumeRatio = technical.volumeRatio;
  const trend = technical.trend;
  const volumeOk = finite(volumeRatio) && volumeRatio >= 1.15;
  const rsiText = finite(rsi) ? `RSI(14) ${rsi.toFixed(1)}` : "RSI недоступен";

  const buyScore =
    (trend === "Восходящий" ? 2 : trend === "Смешанный" ? 1 : 0) +
    (finite(rsi) && rsi <= 45 ? 1 : 0) +
    (finite(technical.sma50) && price >= technical.sma50 ? 1 : 0);
  const sellScore =
    (trend === "Нисходящий" ? 2 : 0) + (finite(rsi) && rsi >= 65 ? 2 : finite(rsi) && rsi >= 55 ? 1 : 0);

  const rows: SpotSignalRow[] = [
    {
      action: "Покупка — основная (поддержка)",
      side: "buy",
      priceMin: mainLow,
      priceMax: mainHigh,
      distancePct: distancePct(mid(mainLow, mainHigh), price),
      share: "40% суммы",
      status: zoneStatus(price, mainLow, mainHigh, "buy"),
      strength: strengthFor(buyScore),
      reason: `Поддержка ${formatLevel(mainSupport, price)}, ${rsiText}, опора на EMA20/SMA`,
    },
    {
      action: "Покупка — докупка (глубокая поддержка)",
      side: "buy",
      priceMin: deepLow,
      priceMax: deepHigh,
      distancePct: distancePct(mid(deepLow, deepHigh), price),
      share: "30% суммы",
      status: zoneStatus(price, deepLow, deepHigh, "buy"),
      strength: strengthFor(buyScore - 1),
      reason: `Глубокая поддержка ${formatLevel(deepSupport, price)} и ATR(14) ${formatLevel(atrValue, price)}`,
    },
    {
      action: "Покупка — на пробое",
      side: "buy",
      priceMin: breakout,
      priceMax: breakout,
      distancePct: distancePct(breakout, price),
      share: "30% суммы",
      status: price >= breakout ? "Активен сейчас" : "Ожидание",
      strength: volumeOk && trend === "Восходящий" ? "Высокая" : volumeOk ? "Средняя" : "Низкая",
      reason: volumeOk
        ? `Пробой ${formatLevel(nearResistance, price)} при объёме ${volumeRatio?.toFixed(2)}× к среднему`
        : `Пробой ${formatLevel(nearResistance, price)} без подтверждения объёмом`,
    },
    {
      action: "Продажа — частичная фиксация (TP1)",
      side: "sell",
      priceMin: tp1,
      priceMax: tp1,
      distancePct: distancePct(tp1, price),
      share: "продать 40% позиции",
      status: price >= tp1 ? "Активен сейчас" : "Ожидание",
      strength: strengthFor(sellScore + 1),
      reason: `Первое спотовое сопротивление ${formatLevel(tp1, price)}, ${rsiText}`,
    },
    {
      action: "Продажа — основная фиксация (TP2)",
      side: "sell",
      priceMin: tp2,
      priceMax: tp2,
      distancePct: distancePct(tp2, price),
      share: "продать 40% позиции",
      status: price >= tp2 ? "Активен сейчас" : "Ожидание",
      strength: strengthFor(sellScore),
      reason: `Вторая цель у сопротивления ${formatLevel(farResistance, price)}`,
    },
    {
      action: "Продажа — полный выход / защита прибыли",
      side: "exit",
      priceMin: exit,
      priceMax: exit,
      distancePct: distancePct(exit, price),
      share: "продать 100% позиции",
      status: price <= exit ? "Активен сейчас" : "Ожидание",
      strength: "Высокая",
      reason: `Защитный выход ниже зоны покупки, ATR-буфер ${formatLevel(atrValue, price)}`,
    },
  ];

  for (const row of rows) {
    if (![row.priceMin, row.priceMax, row.distancePct].every((value) => Number.isFinite(value)) || row.priceMin <= 0 || row.priceMax < row.priceMin) {
      return null;
    }
  }

  const supportBuys = rows.filter((row) => row.side === "buy" && row.priceMax <= price * 1.01).map((row) => row.priceMax);
  const sellPrices = rows.filter((row) => row.side === "sell").map((row) => row.priceMin);
  if (!supportBuys.length || !sellPrices.length || Math.max(...supportBuys) >= Math.min(...sellPrices)) {
    return null;
  }

  rows.sort((a, b) => b.priceMax - a.priceMax || b.priceMin - a.priceMin);

  const nearMain = price <= mainHigh + atrValue * 0.2 && price >= exit;
  const extended = price > mainHigh + atrValue * 0.5;
  const atTakeProfit = price >= tp1 * 0.998 || (finite(rsi) && rsi >= 70);
  let summary: string;
  if (atTakeProfit) {
    summary = `Фиксировать часть прибыли: цена у TP1 ${formatLevel(tp1, price)}, ${rsiText}.`;
  } else if (nearMain && buyScore >= 1) {
    summary = `Покупать частями: цена у поддержки ${formatLevel(mainSupport, price)}, ${rsiText}.`;
  } else if (extended) {
    summary = `Ждать отката к $${formatLevel(mainHigh, price)}: цена выше зоны покупки, без догонки.`;
  } else {
    summary = `Держать: спот между поддержкой ${formatLevel(mainSupport, price)} и сопротивлением ${formatLevel(nearResistance, price)}.`;
  }

  return { summary, rows };
}
