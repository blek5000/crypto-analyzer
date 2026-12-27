"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PriceChart } from "@/components/PriceChart";
import { TradePlanSection } from "@/components/TradePlan";
import {
  formatFunding,
  formatMacd,
  formatNumber,
  formatPct,
  formatPrice,
  formatShare,
  formatTime,
  formatUsd,
  toneClass,
} from "@/lib/format";
import type { AnalysisResponse, Timeframe } from "@/lib/types";

const QUICK = ["BTC", "ETH", "SOL", "NOT", "GRAM", "STRK"];
const TIMEFRAMES: Timeframe[] = ["15m", "1h", "4h", "1d"];
const WATCH_KEY = "crypto-analyzer-watchlist";

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong className={tone}>{value}</strong>
    </div>
  );
}

function scoreTone(score: number | null): string {
  if (score == null) return "tone-flat";
  if (score >= 15) return "tone-up";
  if (score <= -15) return "tone-down";
  return "tone-warn";
}

export function AnalyzerApp() {
  const [tickerInput, setTickerInput] = useState("BTC");
  const [activeTicker, setActiveTicker] = useState("BTC");
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [data, setData] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [showTradeLevels, setShowTradeLevels] = useState(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(WATCH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setWatchlist(parsed.filter((item): item is string => typeof item === "string").slice(0, 20));
        }
      }
    } catch {
      setWatchlist([]);
    }
  }, []);

  const persistWatchlist = (next: string[]) => {
    setWatchlist(next);
    localStorage.setItem(WATCH_KEY, JSON.stringify(next));
  };

  const load = useCallback(async (ticker: string, tf: Timeframe) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/analyze?ticker=${encodeURIComponent(ticker)}&timeframe=${encodeURIComponent(tf)}`,
        { cache: "no-store" },
      );
      const json = (await response.json()) as AnalysisResponse | { ok: false; error: string };
      if (!response.ok || !json.ok) {
        setData(null);
        setError("error" in json ? json.error : "Не удалось загрузить анализ.");
        return;
      }
      setData(json);
      setActiveTicker(json.query.ticker);
      setTickerInput(json.query.ticker);
    } catch {
      setData(null);
      setError("Сеть недоступна. Проверьте соединение и нажмите «Обновить».");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(activeTicker, timeframe);
  }, [activeTicker, timeframe, load]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const next = tickerInput.trim().toUpperCase();
    if (!next) return;
    setActiveTicker(next);
  };

  const pinned = watchlist.includes(activeTicker);

  const verdictClass = useMemo(() => {
    const label = data?.verdict.label;
    if (label === "Бычий" || label === "Умеренно бычий") return "verdict-bull";
    if (label === "Медвежий" || label === "Умеренно медвежий") return "verdict-bear";
    return "verdict-neutral";
  }, [data]);

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Спот · фьючерсы · live</p>
          <h1>Крипто-анализатор: спот и фьючерсы</h1>
        </div>
        <p className="top-note">Автоматический разбор рынка по открытым данным бирж и справочников.</p>
      </header>

      <section className="toolbar card">
        <form className="search-row" onSubmit={submit}>
          <label className="sr-only" htmlFor="ticker">
            Тикер
          </label>
          <input
            id="ticker"
            value={tickerInput}
            onChange={(event) => setTickerInput(event.target.value)}
            placeholder="Тикер, например BTC, ETH, SOL"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit">Анализ</button>
          <button type="button" className="ghost" onClick={() => void load(activeTicker, timeframe)}>
            Обновить
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              if (pinned) persistWatchlist(watchlist.filter((item) => item !== activeTicker));
              else persistWatchlist([activeTicker, ...watchlist.filter((item) => item !== activeTicker)].slice(0, 20));
            }}
          >
            {pinned ? "Убрать из списка" : "В список наблюдения"}
          </button>
        </form>

        <div className="chip-row">
          {QUICK.map((item) => (
            <button
              key={item}
              type="button"
              className={activeTicker === item ? "chip active" : "chip"}
              onClick={() => {
                setTickerInput(item);
                setActiveTicker(item);
              }}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="chip-row">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              type="button"
              className={timeframe === item ? "chip active" : "chip"}
              onClick={() => setTimeframe(item)}
            >
              {item}
            </button>
          ))}
        </div>

        {watchlist.length > 0 && (
          <div className="watchlist">
            <span>Список наблюдения</span>
            <div className="chip-row">
              {watchlist.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={activeTicker === item ? "chip active" : "chip"}
                  onClick={() => {
                    setTickerInput(item);
                    setActiveTicker(item);
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {loading && <div className="status card">Загружаю живые рыночные данные…</div>}
      {error && <div className="status card error">{error}</div>}

      {data && (
        <>
          {data.query.renamedFrom && (
            <div className="status card">
              {data.query.renamedFrom} переименован в {data.query.ticker}. Показан анализ {data.query.ticker}.
            </div>
          )}

          <section className={`card verdict ${verdictClass}`}>
            <div className="verdict-head">
              <div>
                <p className="eyebrow">Конечный результат</p>
                <h2>
                  {data.asset.name ?? data.asset.ticker} · {data.query.ticker}
                </h2>
                <p className="muted">
                  Таймфрейм {data.query.timeframe} · обновлено {formatTime(data.fetchedAt)}
                </p>
              </div>
              <div className="badge-wrap">
                <span className="badge">{data.verdict.label}</span>
                <strong className={scoreTone(data.verdict.score)}>
                  {data.verdict.score > 0 ? "+" : ""}
                  {data.verdict.score}
                </strong>
              </div>
            </div>
            <div className="score-track" aria-hidden="true">
              <div className="score-fill" style={{ left: `${((data.verdict.score + 100) / 200) * 100}%` }} />
            </div>
            <div className="subscores">
              <Metric label="Теханализ и тренд" value={data.verdict.subscores.technical == null ? "Нет данных" : String(data.verdict.subscores.technical)} tone={scoreTone(data.verdict.subscores.technical)} />
              <Metric label="Фьючерсы и плечи" value={data.verdict.subscores.futures == null ? "Нет данных" : String(data.verdict.subscores.futures)} tone={scoreTone(data.verdict.subscores.futures)} />
              <Metric label="Рыночный фон" value={data.verdict.subscores.market == null ? "Нет данных" : String(data.verdict.subscores.market)} tone={scoreTone(data.verdict.subscores.market)} />
              <Metric label="Фундаментал (MCap/FDV)" value={data.verdict.subscores.fundamental == null ? "Нет данных" : String(data.verdict.subscores.fundamental)} tone={scoreTone(data.verdict.subscores.fundamental)} />
            </div>
            <ul className="bullets">
              {data.verdict.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
            <p className="disclaimer">{data.verdict.disclaimer}</p>
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <h2>График цены</h2>
                <p className="muted">
                  Свечи {data.sources.candles ?? "нет источника"} · SMA20, SMA50, SMA200, EMA20 · точки покупки и продажи
                </p>
              </div>
              <button
                type="button"
                className={showTradeLevels ? "chip active" : "chip"}
                onClick={() => setShowTradeLevels((value) => !value)}
              >
                Уровни и точки на графике
              </button>
            </div>
            <div className="legend">
              <span className="lg sma20">SMA20</span>
              <span className="lg sma50">SMA50</span>
              <span className="lg sma200">SMA200</span>
              <span className="lg ema20">EMA20</span>
              {showTradeLevels ? (
                <>
                  <span className="lg support">Покупка</span>
                  <span className="lg resistance">Продажа / TP</span>
                  <span className="lg stop">Стоп-лосс</span>
                  <span className="lg buy-marker">▲ Покупка</span>
                  <span className="lg sell-marker">▼ Продажа</span>
                </>
              ) : (
                <>
                  <span className="lg support">Поддержка</span>
                  <span className="lg resistance">Сопротивление</span>
                </>
              )}
            </div>
            <PriceChart
              chart={data.chart}
              levels={data.technical.levels}
              tradePlan={data.tradePlan}
              showTradeLevels={showTradeLevels}
            />
          </section>

          <TradePlanSection data={data} />

          <section className="grid-2">
            <article className="card">
              <h2>Обзор спота и рынка</h2>
              <div className="metrics">
                <Metric label="Цена" value={formatPrice(data.overview.price)} />
                <Metric label="24ч" value={formatPct(data.overview.change24h)} tone={toneClass(data.overview.change24h)} />
                <Metric label="7д" value={formatPct(data.overview.change7d)} tone={toneClass(data.overview.change7d)} />
                <Metric label="30д" value={formatPct(data.overview.change30d)} tone={toneClass(data.overview.change30d)} />
                <Metric label="Объём 24ч" value={formatUsd(data.overview.volume24h)} />
                <Metric label="Капитализация" value={formatUsd(data.overview.marketCap)} />
                <Metric label="FDV" value={formatUsd(data.overview.fdv)} />
                <Metric label="Доля обращения" value={formatShare(data.overview.circulatingPct)} />
                <Metric label="До ATH" value={formatPct(data.overview.athDistancePct)} tone={toneClass(data.overview.athDistancePct)} />
                <Metric label="ATH" value={formatPrice(data.overview.ath)} />
              </div>
            </article>

            <article className="card">
              <h2>Технический анализ</h2>
              <div className="metrics">
                <Metric label="Тренд" value={data.technical.trend ?? "Нет данных"} />
                <Metric label="SMA20" value={formatPrice(data.technical.sma20)} />
                <Metric label="SMA50" value={formatPrice(data.technical.sma50)} />
                <Metric label="SMA200" value={formatPrice(data.technical.sma200)} />
                <Metric label="EMA20" value={formatPrice(data.technical.ema20)} />
                <Metric label="RSI(14)" value={formatNumber(data.technical.rsi14, 1)} />
                <Metric label="MACD" value={formatMacd(data.technical.macd)} />
                <Metric label="Сигнал MACD" value={formatMacd(data.technical.macdSignal)} />
                <Metric label="Гистограмма" value={formatMacd(data.technical.macdHist)} tone={toneClass(data.technical.macdHist)} />
                <Metric label="Объём / среднее 20" value={formatNumber(data.technical.volumeRatio, 2)} />
                <Metric label="Поддержка" value={formatPrice(data.technical.support)} />
                <Metric label="Сопротивление" value={formatPrice(data.technical.resistance)} />
                <Metric label="Диапазон 7д" value={data.technical.range7dLow == null || data.technical.range7dHigh == null ? "Нет данных" : `${formatPrice(data.technical.range7dLow)} — ${formatPrice(data.technical.range7dHigh)}`} />
                <Metric label="Диапазон 30д" value={data.technical.range30dLow == null || data.technical.range30dHigh == null ? "Нет данных" : `${formatPrice(data.technical.range30dLow)} — ${formatPrice(data.technical.range30dHigh)}`} />
              </div>
            </article>
          </section>

          <section className="grid-2">
            <article className="card">
              <h2>Фьючерсы и плечи</h2>
              {!data.derivatives.available ? (
                <p className="muted">Нет данных</p>
              ) : (
                <>
                  <p className="muted">
                    {data.derivatives.exchange} · {data.derivatives.instrument}
                  </p>
                  <div className="metrics">
                    <Metric label="Цена фьючерса" value={formatPrice(data.derivatives.markPrice)} />
                    <Metric
                      label={data.derivatives.fundingIntervalHours ? `Funding ${data.derivatives.fundingIntervalHours}ч` : "Funding"}
                      value={formatFunding(data.derivatives.fundingRate)}
                      tone={toneClass(data.derivatives.fundingRate)}
                    />
                    <Metric label="Funding годовых" value={formatPct(data.derivatives.fundingAnnualizedPct)} tone={toneClass(data.derivatives.fundingAnnualizedPct)} />
                    <Metric label="Тренд funding" value={data.derivatives.fundingTrend ?? "Нет данных"} />
                    <Metric label="Open Interest, $" value={formatUsd(data.derivatives.openInterestUsd)} />
                    <Metric label="Open Interest, контр." value={formatNumber(data.derivatives.openInterestContracts, 2)} />
                    <Metric label="OI за 24ч" value={formatPct(data.derivatives.openInterestChange24hPct)} tone={toneClass(data.derivatives.openInterestChange24hPct)} />
                    <Metric label="Long/Short" value={formatNumber(data.derivatives.longShortRatio, 2)} />
                    <Metric label="Taker Buy/Sell" value={formatNumber(data.derivatives.takerBuySellRatio, 2)} />
                  </div>
                  <p className="interpret">{data.derivatives.fundingInterpretation ?? "Нет данных"}</p>
                  {data.derivatives.fundingHistory.length > 0 && (
                    <div className="funding-hist">
                      {data.derivatives.fundingHistory.map((point) => (
                        <span key={point.time} className={toneClass(point.rate)}>
                          {formatFunding(point.rate)}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </article>

            <article className="card">
              <h2>Фундаментал и настроение</h2>
              <div className="metrics">
                <Metric label="BTC, рыночный фон" value={formatPrice(data.context.btcPrice)} />
                <Metric label="BTC 24ч, рыночный фон" value={formatPct(data.context.btcChange24h)} tone={toneClass(data.context.btcChange24h)} />
                <Metric
                  label="Страх и жадность"
                  value={data.context.fearGreed == null ? "Нет данных" : `${data.context.fearGreed} · ${data.context.fearGreedLabel ?? ""}`}
                />
                <Metric label="Предыдущее значение" value={formatNumber(data.context.fearGreedPrev, 0)} />
                <Metric
                  label="TVL DefiLlama"
                  value={data.context.tvlUsd == null ? "Нет данных" : `${formatUsd(data.context.tvlUsd)}${data.context.tvlName ? ` · ${data.context.tvlName}` : ""}`}
                />
                <Metric label="Источник фундаментала" value={data.sources.fundamentals ?? "Нет данных"} />
              </div>
            </article>
          </section>

          <section className="card">
            <h2>Свежие новости</h2>
            {data.news.items.length === 0 ? (
              <p className="muted">{data.news.emptyMessage ?? "Свежих новостей по тикеру не найдено"}</p>
            ) : (
              <ul className="news">
                {data.news.items.map((item) => (
                  <li key={item.url}>
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                    <span>
                      {item.source}
                      {item.publishedAt ? ` · ${formatTime(item.publishedAt)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
