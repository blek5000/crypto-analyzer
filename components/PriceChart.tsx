"use client";

import { useEffect, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { AnalysisResponse } from "@/lib/types";

type Props = {
  chart: AnalysisResponse["chart"];
  levels: AnalysisResponse["technical"]["levels"];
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

export function PriceChart({ chart, levels }: Props) {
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
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
    });

    const candles: ISeriesApi<"Candlestick"> = chartApi.addCandlestickSeries({
      upColor: "#3dd68c",
      downColor: "#ff6b7a",
      borderVisible: false,
      wickUpColor: "#3dd68c",
      wickDownColor: "#ff6b7a",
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

    const lastClose = chart.candles[chart.candles.length - 1]?.close ?? 1;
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
  }, [chart, levels]);

  if (!chart.candles.length) {
    return <div className="chart-empty">Нет данных для графика</div>;
  }

  return <div ref={hostRef} className="chart-host" />;
}
