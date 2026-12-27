"use client";

import { formatPct, formatPrice } from "@/lib/format";
import type { AnalysisResponse, TradeScenario } from "@/lib/types";

function zoneLabel(min: number, max: number): string {
  if (min === max) return formatPrice(min);
  return `${formatPrice(min)} — ${formatPrice(max)}`;
}

function ScenarioCard({
  title,
  scenario,
  primary,
  tone,
}: {
  title: string;
  scenario: TradeScenario;
  primary: boolean;
  tone: "long" | "short";
}) {
  return (
    <article className={`scenario-card ${tone}${primary ? " primary" : ""}`}>
      <div className="scenario-head">
        <h3>{title}</h3>
        {primary && <span className="priority-badge">Приоритетный</span>}
      </div>
      <div className="metrics">
        <div className="metric">
          <span>Зона входа</span>
          <strong>{zoneLabel(scenario.entryZone[0], scenario.entryZone[1])}</strong>
        </div>
        <div className="metric">
          <span>Стоп-лосс</span>
          <strong className="tone-down">{formatPrice(scenario.stopLoss)}</strong>
        </div>
        <div className="metric">
          <span>TP1</span>
          <strong>{formatPrice(scenario.tp1)}</strong>
        </div>
        <div className="metric">
          <span>TP2</span>
          <strong>{formatPrice(scenario.tp2)}</strong>
        </div>
        <div className="metric">
          <span>R:R</span>
          <strong>{scenario.riskReward}</strong>
        </div>
        <div className="metric">
          <span>Уверенность</span>
          <strong>{scenario.confidence}</strong>
        </div>
      </div>
      <p className="scenario-reason">{scenario.reason}</p>
    </article>
  );
}

export function TradePlanSection({ data }: { data: AnalysisResponse }) {
  const plan = data.tradePlan;
  if (!plan) {
    return (
      <section className="card">
        <h2>Точки покупки и продажи</h2>
        <p className="muted">Недостаточно свечных данных, чтобы рассчитать уровни.</p>
      </section>
    );
  }

  const longPrimary = plan.primaryDirection === "long";
  const shortPrimary = plan.primaryDirection === "short";

  return (
    <section className="card trade-plan">
      <div className="section-head">
        <div>
          <h2>Точки покупки и продажи</h2>
          <p className="muted">
            ATR(14) {formatPrice(plan.atr14)} · приоритет:{" "}
            {plan.primaryDirection === "long" ? "покупка" : plan.primaryDirection === "short" ? "продажа" : "нейтральный"}
          </p>
        </div>
      </div>

      <div className={`signal-bar ${plan.signal.action === "ПОКУПАТЬ" ? "buy" : plan.signal.action === "ПРОДАВАТЬ / ФИКСИРОВАТЬ" ? "sell" : "wait"}`}>
        <div className="signal-bar-head">
          <p className="eyebrow">Торговый сигнал и защита депозита</p>
          <span className="signal-action">{plan.signal.action}</span>
        </div>
        <p className="signal-summary">{plan.signal.summary}</p>
        <p className="signal-protection">{plan.signal.protection}</p>
      </div>

      <div className="grid-2 scenario-grid">
        <ScenarioCard title="Сценарий: Покупка (Лонг)" scenario={plan.long} primary={longPrimary} tone="long" />
        <ScenarioCard
          title="Сценарий: Продажа (Шорт / Фиксация)"
          scenario={plan.short}
          primary={shortPrimary}
          tone="short"
        />
      </div>

      <h3 className="table-title">Таблица точек покупки и продажи</h3>
      <div className="table-wrap">
        <table className="levels-table">
          <thead>
            <tr>
              <th>Действие</th>
              <th>Цена / Зона</th>
              <th>От текущей</th>
              <th>Стоп / Цель</th>
              <th>R:R</th>
              <th>Сила</th>
              <th>Обоснование</th>
            </tr>
          </thead>
          <tbody>
            {plan.levelsTable.map((row) => (
              <tr key={row.action}>
                <td>
                  <span className={`side-badge ${row.side}`}>{row.action}</span>
                </td>
                <td className="mono">{zoneLabel(row.priceMin, row.priceMax)}</td>
                <td className={`mono ${row.distancePct > 0 ? "tone-up" : row.distancePct < 0 ? "tone-down" : ""}`}>
                  {formatPct(row.distancePct)}
                </td>
                <td>{row.stopOrTarget}</td>
                <td className="mono">{row.riskReward}</td>
                <td>{row.strength}</td>
                <td className="reason-cell">{row.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.spotSignals && data.spotSignals.rows.length > 0 && (
        <>
          <h3 className="table-title">Спотовые сигналы: покупка и продажа</h3>
          <p className="spot-summary">{data.spotSignals.summary}</p>
          <div className="table-wrap">
            <table className="levels-table">
              <thead>
                <tr>
                  <th>Действие</th>
                  <th>Цена / Зона</th>
                  <th>От текущей</th>
                  <th>Доля</th>
                  <th>Статус</th>
                  <th>Сила</th>
                  <th>Обоснование</th>
                </tr>
              </thead>
              <tbody>
                {data.spotSignals.rows.map((row) => (
                  <tr key={row.action}>
                    <td>
                      <span className={`side-badge ${row.side}`}>{row.action}</span>
                    </td>
                    <td className="mono">{zoneLabel(row.priceMin, row.priceMax)}</td>
                    <td className={`mono ${row.distancePct > 0 ? "tone-up" : row.distancePct < 0 ? "tone-down" : ""}`}>
                      {formatPct(row.distancePct)}
                    </td>
                    <td>{row.share}</td>
                    <td>{row.status}</td>
                    <td>{row.strength}</td>
                    <td className="reason-cell">{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="disclaimer trade-footer">
        Уровни рассчитываются автоматически по свечам, индикаторам и фьючерсным данным OKX. Не является финансовой
        рекомендацией.
      </p>
    </section>
  );
}
