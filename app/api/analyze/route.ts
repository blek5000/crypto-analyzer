import { NextResponse } from "next/server";
import { analyzeMarket, AnalyzeError } from "@/lib/analyze";
import { cached } from "@/lib/cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const hits = new Map<string, number[]>();

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return "local";
}

function allow(key: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= 30) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export async function GET(request: Request) {
  if (!allow(clientKey(request))) {
    return NextResponse.json(
      { ok: false, error: "Слишком много запросов. Подождите минуту и повторите." },
      { status: 429 },
    );
  }

  const url = new URL(request.url);
  const ticker = url.searchParams.get("ticker") ?? "";
  const timeframe = url.searchParams.get("timeframe") ?? url.searchParams.get("tf") ?? "1h";
  if (ticker.length > 24 || timeframe.length > 8) {
    return NextResponse.json({ ok: false, error: "Некорректный запрос." }, { status: 400 });
  }

  try {
    const data = await cached(`analysis:${ticker.toUpperCase()}:${timeframe}`, 15_000, () =>
      analyzeMarket(ticker, timeframe),
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AnalyzeError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { ok: false, error: "Не удалось получить рыночные данные. Попробуйте обновить запрос." },
      { status: 502 },
    );
  }
}
