import type { AnalysisResponse } from "./types";

function clamp(value: number, min = -100, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function labelFor(score: number): AnalysisResponse["verdict"]["label"] {
  if (score >= 40) return "Бычий";
  if (score >= 15) return "Умеренно бычий";
  if (score > -15) return "Нейтральный";
  if (score > -40) return "Умеренно медвежий";
  return "Медвежий";
}

function fmtPct(value: number | null, digits = 2): string {
  if (value == null) return "нет данных";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

function fmtPrice(value: number | null): string {
  if (value == null) return "нет данных";
  if (value >= 1000) return value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  if (value >= 1) return value.toLocaleString("ru-RU", { maximumFractionDigits: 4 });
  return value.toLocaleString("ru-RU", { maximumFractionDigits: 8 });
}

export function fundingInterpretation(rate: number | null): string | null {
  if (rate == null) return null;
  if (rate >= 0.0005) return "Перегрев лонгов: лонги платят повышенную ставку шортам";
  if (rate >= 0.0001) return "Умеренный перекос в сторону лонгов";
  if (rate <= -0.0005) return "Давление шортов и риск шорт-сквиза: шорты платят повышенную ставку";
  if (rate <= -0.0001) return "Умеренное давление шортов";
  return "Ставка финансирования близка к нейтральной";
}

export function fundingTrend(history: Array<{ rate: number }>): string | null {
  if (history.length < 2) return null;
  const first = history[0].rate;
  const last = history[history.length - 1].rate;
  const delta = last - first;
  if (delta > 0.00005) return "Ставка растёт";
  if (delta < -0.00005) return "Ставка снижается";
  return "Ставка стабильна";
}

export function buildVerdict(input: {
  ticker: string;
  price: number | null;
  change24h: number | null;
  technical: AnalysisResponse["technical"];
  derivatives: AnalysisResponse["derivatives"];
  context: AnalysisResponse["context"];
  overview: AnalysisResponse["overview"];
}): AnalysisResponse["verdict"] {
  const { technical, derivatives, context, overview, price, change24h, ticker } = input;

  let technicalScore: number | null = null;
  if (price != null && (technical.sma20 != null || technical.rsi14 != null || technical.macdHist != null)) {
    let score = 0;
    if (technical.sma20 != null) score += price >= technical.sma20 ? 12 : -12;
    if (technical.sma50 != null) score += price >= technical.sma50 ? 16 : -16;
    if (technical.sma200 != null) score += price >= technical.sma200 ? 18 : -18;
    if (technical.ema20 != null && technical.sma50 != null) score += technical.ema20 >= technical.sma50 ? 10 : -10;
    if (technical.rsi14 != null) {
      const rsi = technical.rsi14;
      if (rsi >= 75) score -= 6;
      else if (rsi >= 68) score += 6;
      else if (rsi >= 55) score += 12;
      else if (rsi <= 25) score += price != null && technical.sma50 != null && price < technical.sma50 ? -8 : 4;
      else if (rsi <= 32) score -= 4;
      else if (rsi < 45) score -= 12;
    }
    if (technical.macdHist != null) score += technical.macdHist >= 0 ? 12 : -12;
    if (technical.macd != null && technical.macdSignal != null) {
      score += technical.macd >= technical.macdSignal ? 6 : -6;
    }
    if (technical.volumeRatio != null && technical.volumeRatio >= 1.3 && change24h != null) {
      score += change24h >= 0 ? 6 : -6;
    }
    technicalScore = clamp(score);
  }

  let futuresScore: number | null = null;
  if (derivatives.available) {
    let score = 0;
    let used = false;
    if (derivatives.fundingRate != null) {
      used = true;
      const rate = derivatives.fundingRate;
      if (rate >= 0.0005) score -= 18;
      else if (rate >= 0.0001) score -= 8;
      else if (rate <= -0.0005) score += 8;
      else if (rate <= -0.0001) score += 3;
    }
    if (derivatives.openInterestChange24hPct != null && change24h != null) {
      used = true;
      const oi = derivatives.openInterestChange24hPct;
      if (change24h > 0 && oi > 2) score += 12;
      else if (change24h < 0 && oi > 2) score -= 12;
      else if (change24h > 0 && oi < -2) score += 4;
      else if (change24h < 0 && oi < -2) score -= 4;
    }
    if (derivatives.longShortRatio != null) {
      used = true;
      if (derivatives.longShortRatio >= 2) score -= 10;
      else if (derivatives.longShortRatio >= 1.4) score -= 4;
      else if (derivatives.longShortRatio <= 0.7) score += 6;
    }
    if (derivatives.takerBuySellRatio != null) {
      used = true;
      if (derivatives.takerBuySellRatio >= 1.15) score += 8;
      else if (derivatives.takerBuySellRatio <= 0.87) score -= 8;
    }
    futuresScore = used ? clamp(score) : null;
  }

  let marketScore: number | null = null;
  if (context.btcChange24h != null || context.fearGreed != null || change24h != null) {
    let score = 0;
    if (context.btcChange24h != null) {
      if (context.btcChange24h >= 2) score += 12;
      else if (context.btcChange24h <= -2) score -= 12;
      else score += context.btcChange24h;
    }
    if (change24h != null && context.btcChange24h != null && ticker !== "BTC") {
      const relative = change24h - context.btcChange24h;
      if (relative >= 2) score += 8;
      else if (relative <= -2) score -= 8;
    }
    if (context.fearGreed != null) {
      if (context.fearGreed <= 20) score -= 10;
      else if (context.fearGreed <= 35) score -= 4;
      else if (context.fearGreed >= 80) score -= 8;
      else if (context.fearGreed >= 65) score -= 2;
      else score += 4;
    }
    marketScore = clamp(score);
  }

  let fundamentalScore: number | null = null;
  if (overview.marketCap != null || overview.fdv != null || overview.circulatingPct != null) {
    let score = 0;
    const ratio =
      overview.marketCap != null && overview.fdv != null && overview.fdv > 0
        ? overview.marketCap / overview.fdv
        : null;
    if (ratio != null) {
      if (ratio >= 0.9) score += 12;
      else if (ratio >= 0.7) score += 4;
      else if (ratio < 0.3) score -= 22;
      else if (ratio < 0.5) score -= 14;
      else score -= 4;
    }
    if (overview.circulatingPct != null) {
      if (overview.circulatingPct < 30) score -= 10;
      else if (overview.circulatingPct < 50) score -= 4;
      else if (overview.circulatingPct >= 80) score += 6;
    }
    if (overview.marketCap != null && overview.volume24h != null && overview.marketCap > 0) {
      const turnover = overview.volume24h / overview.marketCap;
      if (turnover < 0.005) score -= 8;
      else if (turnover > 0.08) score += 4;
    }
    if (overview.athDistancePct != null && overview.athDistancePct <= -70) score -= 4;
    fundamentalScore = clamp(score);
  }

  const parts: Array<{ score: number; weight: number }> = [];
  if (technicalScore != null) parts.push({ score: technicalScore, weight: 0.4 });
  if (futuresScore != null) parts.push({ score: futuresScore, weight: 0.25 });
  if (marketScore != null) parts.push({ score: marketScore, weight: 0.2 });
  if (fundamentalScore != null) parts.push({ score: fundamentalScore, weight: 0.15 });
  const weightSum = parts.reduce((sum, part) => sum + part.weight, 0);
  const composite = weightSum
    ? clamp(parts.reduce((sum, part) => sum + part.score * part.weight, 0) / weightSum)
    : 0;

  const bullets: string[] = [];
  if (technical.trend && price != null) {
    const maBits = [
      technical.sma20 != null ? `SMA20 ${price >= technical.sma20 ? "ниже цены" : "выше цены"}` : null,
      technical.sma50 != null ? `SMA50 ${price >= technical.sma50 ? "ниже цены" : "выше цены"}` : null,
      technical.sma200 != null ? `SMA200 ${price >= technical.sma200 ? "ниже цены" : "выше цены"}` : null,
    ].filter(Boolean);
    bullets.push(`Тренд на выбранном таймфрейме: ${technical.trend.toLowerCase()}. ${maBits.join(", ")}.`);
  }
  if (technical.rsi14 != null || technical.macdHist != null) {
    const rsiText =
      technical.rsi14 == null
        ? "RSI недоступен"
        : technical.rsi14 >= 70
          ? `RSI(14) = ${technical.rsi14.toFixed(1)} — зона перекупленности`
          : technical.rsi14 <= 30
            ? `RSI(14) = ${technical.rsi14.toFixed(1)} — зона перепроданности`
            : `RSI(14) = ${technical.rsi14.toFixed(1)}`;
    const macdText =
      technical.macdHist == null
        ? "MACD недоступен"
        : technical.macdHist >= 0
          ? "гистограмма MACD положительная"
          : "гистограмма MACD отрицательная";
    bullets.push(`${rsiText}; ${macdText}.`);
  }
  if (derivatives.fundingRate != null) {
    const pct = (derivatives.fundingRate * 100).toFixed(4);
    bullets.push(
      `Funding ${pct}%${derivatives.fundingIntervalHours ? ` за ${derivatives.fundingIntervalHours}ч` : ""}: ${derivatives.fundingInterpretation ?? "интерпретация недоступна"}.`,
    );
  } else if (!derivatives.available) {
    bullets.push("Фьючерсные данные по тикеру сейчас недоступны, вердикт опирается на спот и рыночный фон.");
  }

  const risks: string[] = [];
  if (overview.marketCap != null && overview.fdv != null && overview.fdv > 0 && overview.marketCap / overview.fdv < 0.5) {
    risks.push("низкая доля обращения при высоком FDV");
  }
  if (derivatives.fundingRate != null && derivatives.fundingRate <= -0.0003) {
    risks.push("отрицательный funding и риск шорт-сквиза");
  }
  if (derivatives.fundingRate != null && derivatives.fundingRate >= 0.0003) {
    risks.push("перегрев лонгов по funding");
  }
  if (context.fearGreed != null && context.fearGreed <= 25) {
    risks.push("экстремальный страх на рынке");
  }
  if (overview.marketCap != null && overview.volume24h != null && overview.marketCap > 0 && overview.volume24h / overview.marketCap < 0.008) {
    risks.push("относительно низкая ликвидность");
  }
  if (technical.rsi14 != null && technical.rsi14 >= 75) risks.push("перекупленность по RSI");
  if (risks.length) bullets.push(`Ключевые риски: ${risks.join("; ")}.`);

  if (technical.support != null || technical.resistance != null) {
    bullets.push(
      `Уровни для наблюдения: поддержка ${fmtPrice(technical.support)}, сопротивление ${fmtPrice(technical.resistance)}. Изменение за 24ч: ${fmtPct(change24h)}.`,
    );
  }

  return {
    score: composite,
    label: labelFor(composite),
    subscores: {
      technical: technicalScore,
      futures: futuresScore,
      market: marketScore,
      fundamental: fundamentalScore,
    },
    bullets: bullets.slice(0, 5),
    disclaimer: "Аналитика по рыночным данным, не является инвестиционной рекомендацией.",
  };
}
