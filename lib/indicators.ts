import type { Candle, Level } from "./types";

export function sma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (values.length < period || period <= 0) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i += 1) prev += values[i];
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsi(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gain += delta;
    else loss -= delta;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    const up = delta > 0 ? delta : 0;
    const down = delta < 0 ? -delta : 0;
    gain = (gain * (period - 1) + up) / period;
    loss = (loss * (period - 1) + down) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function macd(values: number[]): {
  macd: Array<number | null>;
  signal: Array<number | null>;
  hist: Array<number | null>;
} {
  const ema12 = ema(values, 12);
  const ema26 = ema(values, 26);
  const macdLine: Array<number | null> = values.map((_, i) =>
    ema12[i] != null && ema26[i] != null ? (ema12[i] as number) - (ema26[i] as number) : null,
  );
  const compact = macdLine.filter((value): value is number => value != null);
  const signalCompact = ema(compact, 9);
  const signal: Array<number | null> = Array(values.length).fill(null);
  let cursor = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (macdLine[i] == null) continue;
    signal[i] = signalCompact[cursor] ?? null;
    cursor += 1;
  }
  const hist = macdLine.map((value, i) =>
    value != null && signal[i] != null ? value - (signal[i] as number) : null,
  );
  return { macd: macdLine, signal, hist };
}

export function atr(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(candles.length).fill(null);
  if (candles.length <= period || period <= 0) return out;
  const ranges: number[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i];
    if (i === 0) {
      ranges.push(candle.high - candle.low);
      continue;
    }
    const prevClose = candles[i - 1].close;
    ranges.push(Math.max(candle.high - candle.low, Math.abs(candle.high - prevClose), Math.abs(candle.low - prevClose)));
  }
  let prev = 0;
  for (let i = 1; i <= period; i += 1) prev += ranges[i];
  prev /= period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i += 1) {
    prev = (prev * (period - 1) + ranges[i]) / period;
    out[i] = prev;
  }
  return out;
}

export function lastNumber(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (values[i] != null) return values[i];
  }
  return null;
}

function cluster(prices: number[], tolerancePct: number): number[] {
  const sorted = [...prices].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const price of sorted) {
    const group = groups[groups.length - 1];
    if (!group) {
      groups.push([price]);
      continue;
    }
    const anchor = group.reduce((sum, item) => sum + item, 0) / group.length;
    if (Math.abs(price - anchor) / anchor <= tolerancePct) group.push(price);
    else groups.push([price]);
  }
  return groups.map((group) => group.reduce((sum, item) => sum + item, 0) / group.length);
}

export function detectLevels(
  candles: Candle[],
  daily: Candle[],
  price: number,
): {
  support: number | null;
  resistance: number | null;
  range7dHigh: number | null;
  range7dLow: number | null;
  range30dHigh: number | null;
  range30dLow: number | null;
  levels: Level[];
} {
  const swingHighs: number[] = [];
  const swingLows: number[] = [];
  const window = 3;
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
    if (isHigh) swingHighs.push(high);
    if (isLow) swingLows.push(low);
  }

  const last7 = daily.slice(-7);
  const last30 = daily.slice(-30);
  const range7dHigh = last7.length ? Math.max(...last7.map((c) => c.high)) : null;
  const range7dLow = last7.length ? Math.min(...last7.map((c) => c.low)) : null;
  const range30dHigh = last30.length ? Math.max(...last30.map((c) => c.high)) : null;
  const range30dLow = last30.length ? Math.min(...last30.map((c) => c.low)) : null;

  const resistancePool = cluster(
    [...swingHighs, range7dHigh, range30dHigh].filter((value): value is number => value != null),
    0.004,
  );
  const supportPool = cluster(
    [...swingLows, range7dLow, range30dLow].filter((value): value is number => value != null),
    0.004,
  );

  const resistances = resistancePool.filter((level) => level > price * 1.0005).sort((a, b) => a - b);
  const supports = supportPool.filter((level) => level < price * 0.9995).sort((a, b) => b - a);

  const resistance = resistances[0] ?? (range7dHigh && range7dHigh > price ? range7dHigh : null);
  const support = supports[0] ?? (range7dLow && range7dLow < price ? range7dLow : null);

  const levels: Level[] = [];
  if (support != null) levels.push({ price: support, kind: "support", label: "Поддержка" });
  if (resistance != null) levels.push({ price: resistance, kind: "resistance", label: "Сопротивление" });
  if (range7dLow != null && (support == null || Math.abs(range7dLow - support) / price > 0.003)) {
    levels.push({ price: range7dLow, kind: "support", label: "Минимум 7д" });
  }
  if (range7dHigh != null && (resistance == null || Math.abs(range7dHigh - resistance) / price > 0.003)) {
    levels.push({ price: range7dHigh, kind: "resistance", label: "Максимум 7д" });
  }

  return {
    support,
    resistance,
    range7dHigh,
    range7dLow,
    range30dHigh,
    range30dLow,
    levels,
  };
}

export function trendLabel(price: number, sma20: number | null, sma50: number | null, sma200: number | null): string | null {
  if (sma20 == null && sma50 == null) return null;
  const above20 = sma20 != null ? price >= sma20 : null;
  const above50 = sma50 != null ? price >= sma50 : null;
  const above200 = sma200 != null ? price >= sma200 : null;
  if (above20 && above50 && (above200 == null || above200)) return "Восходящий";
  if (above20 === false && above50 === false && (above200 == null || above200 === false)) return "Нисходящий";
  return "Смешанный";
}
