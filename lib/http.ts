const ALLOWED_HOSTS = new Set([
  "www.okx.com",
  "api.bybit.com",
  "api.binance.com",
  "fapi.binance.com",
  "api.bitget.com",
  "api.coingecko.com",
  "api.coinpaprika.com",
  "api.alternative.me",
  "api.llama.fi",
  "cointelegraph.com",
  "www.cointelegraph.com",
  "www.coindesk.com",
  "decrypt.co",
]);

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function fetchText(
  url: string,
  timeoutMs = 9000,
): Promise<{ status: number; text: string } | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json, application/rss+xml, application/xml, text/xml, */*",
        "User-Agent": "crypto-analyzer/1.0",
      },
      redirect: "follow",

    });
    const text = await response.text();
    return { status: response.status, text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<T | null> {
  const result = await fetchText(url, timeoutMs);
  if (!result || result.status < 200 || result.status >= 300) return null;
  try {
    return JSON.parse(result.text) as T;
  } catch {
    return null;
  }
}

export function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}
