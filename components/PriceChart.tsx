"use client";

import { useEffect, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type UTCTimestamp,
} from "lightweight-charts";
import type { AnalysisResponse } from "@/lib/types";

type Props = {
  chart: AnalysisResponse["chart"];
  levels: AnalysisResponse["technical"]["levels"];
  tradePlan: AnalysisResponse["tradePlan"];
  showTradeLevels: boolean;
};

function lineData(times: number[], values: Array<number | null>) {
  const points: Array<{ time: UTCTimestamp; value: number }> = [];
  for (let i = 0; i < times.length; i += 1) {
    const value = values[i];
    if (value == null) continue;
    points.push({ time: times[i] as UTCTimestamp, value });
  }
  return points;
}

function farEnough(price: number, others: number[], ref: number): boolean {
  const threshold = Math.max(ref * 0.0018, Math.abs(ref) * 0.0018);
  return others.every((other) => Math.abs(price - other) > threshold);
}

export function PriceChart({ chart, levels, tradePlan, showTradeLevels }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || chart.candles.length === 0) return;

    const chartApi: IChartApi = createChart(host, {
      width: host.clientWidth,
      height: host.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: "#0c1219" },
        textColor: "#9aabbd",
        fontFamily: "IBM Plex Sans, Segoe UI, sans-serif",
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.04)" },
        horzLines: { color: "rgba(255,255,255,0.04)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.08)",
        scaleMargins: { top: 0.14, bottom: 0.16 },
      },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
    });

    const candles: ISeriesApi<"Candlestick"> = chartApi.addCandlestickSeries({
      upColor: "#3dd68c",
      downColor: "#ff6b7a",
      borderVisible: false,
      wickUpColor: "#3dd68c",
      wickDownColor: "#ff6b7a",
      lastValueVisible: !(showTradeLevels && tradePlan),
      priceLineVisible: !(showTradeLevels && tradePlan),
    });
    candles.setData(
      chart.candles.map((candle) => ({
        time: candle.time as UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      })),
    );

    const times = chart.candles.map((candle) => candle.time);
    const overlays: Array<{ values: Array<number | null>; color: string; title: string }> = [
      { values: chart.sma20, color: "#f5b942", title: "SMA20" },
      { values: chart.sma50, color: "#5b8cff", title: "SMA50" },
      { values: chart.sma200, color: "#c084fc", title: "SMA200" },
      { values: chart.ema20, color: "#67e8f9", title: "EMA20" },
    ];
    for (const overlay of overlays) {
      const series = chartApi.addLineSeries({
        color: overlay.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      series.setData(lineData(times, overlay.values));
    }

    const lastClose = chart.candles[chart.candles.length - 1]?.close ?? 1;
    const drawn: number[] = [];

    if (showTradeLevels && tradePlan) {
      const primary = tradePlan.primaryDirection === "short" ? tradePlan.short : tradePlan.long;
      const buyPrice = (tradePlan.long.entryZone[0] + tradePlan.long.entryZone[1]) / 2;
      const sellPrice = (tradePlan.short.entryZone[0] + tradePlan.short.entryZone[1]) / 2;
      const takeProfit = tradePlan.primaryDirection === "short" ? tradePlan.short.tp1 : tradePlan.long.tp1;
      const lines: Array<{ price: number; color: string; title: string; style: number; width: 1 | 2 }> = [
        { price: buyPrice, color: "#3dd68c", title: "Покупка", style: 0, width: 2 },
        { price: sellPrice, color: "#f5b942", title: "Продажа", style: 0, width: 2 },
        { price: takeProfit, color: "#fb7185", title: "Продажа/TP", style: 0, width: 1 },
        { price: primary.tp2, color: "#fb7185", title: "TP2", style: 0, width: 1 },
        { price: primary.stopLoss, color: "#e11d48", title: "Стоп-лосс", style: 2, width: 2 },
      ];

      for (const [index, line] of lines.entries()) {
        if (index > 1 && !farEnough(line.price, drawn, lastClose) && drawn.length) continue;
        candles.createPriceLine({
          price: line.price,
          color: line.color,
          lineWidth: line.width,
          lineStyle: line.style,
          axisLabelVisible: true,
          title: line.title,
        });
        drawn.push(line.price);
      }

      const markers: SeriesMarker<UTCTimestamp>[] = tradePlan.chartMarkers.map((marker) => ({
        time: marker.time as UTCTimestamp,
        position: marker.side === "buy" ? "belowBar" : "aboveBar",
        color: marker.side === "buy" ? "#3dd68c" : "#ff6b7a",
        shape: marker.side === "buy" ? "arrowUp" : "arrowDown",
        text: marker.side === "buy" ? "▲ Покупка" : "▼ Продажа",
        size: 2,
      }));
      candles.setMarkers(markers);
    } else {
      const chartLevels = levels.filter((level) => level.label === "Поддержка" || level.label === "Сопротивление");
      for (const level of chartLevels) {
        candles.createPriceLine({
          price: level.price,
          color: level.kind === "support" ? "#3dd68c" : "#ff6b7a",
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: level.kind === "support" ? "Подд." : "Сопр.",
        });
      }
    }

    const precision = lastClose >= 1000 ? 2 : lastClose >= 1 ? 4 : lastClose >= 0.01 ? 6 : 8;
    candles.applyOptions({
      priceFormat: { type: "price", precision, minMove: Number((1 / 10 ** precision).toFixed(precision)) },
    });

    chartApi.timeScale().fitContent();

    const observer = new ResizeObserver(() => {
      chartApi.applyOptions({ width: host.clientWidth, height: host.clientHeight });
    });
    observer.observe(host);

    return () => {
      observer.disconnect();
      chartApi.remove();
    };
  }, [chart, levels, tradePlan, showTradeLevels]);

  if (!chart.candles.length) {
    return <div className="chart-empty">Нет данных для графика</div>;
  }

  return <div ref={hostRef} className="chart-host" />;
}
