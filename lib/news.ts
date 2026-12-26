import { cached } from "./cache";
import { fetchText } from "./http";
import type { NewsItem } from "./types";

const FEEDS = [
  { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { source: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
];

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, name: string): string | null {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decodeXml(match[1]) : null;
}

function safeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function loadFeed(source: string, url: string): Promise<NewsItem[]> {
  return cached(`rss:${source}`, 5 * 60_000, async () => {
    const result = await fetchText(url, 10000);
    if (!result || result.status < 200 || result.status >= 300) throw new Error("rss unavailable");
    const items: NewsItem[] = [];
    const blocks = result.text.match(/<item[\s\S]*?<\/item>/gi) ?? [];
    for (const block of blocks.slice(0, 40)) {
      const title = tag(block, "title");
      const link = safeUrl(tag(block, "link") ?? tag(block, "guid"));
      if (!title || !link) continue;
      const published = tag(block, "pubDate");
      const date = published ? new Date(published) : null;
      items.push({
        title,
        url: link,
        source,
        publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      });
    }
    return items;
  }).catch(() => [] as NewsItem[]);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesAsset(text: string, ticker: string, name: string | null): boolean {
  const haystack = text.toLowerCase();
  if (name && name.length >= 3 && haystack.includes(name.toLowerCase())) return true;
  if (ticker === "GRAM" && (haystack.includes("toncoin") || haystack.includes("the open network") || /\bton\b/i.test(text))) {
    return true;
  }
  if (ticker === "NOT") {
    return /\$NOT\b|\(NOT\)|\bNOT\/USDT\b|\bNOTUSDT\b/i.test(text);
  }

  const explicit = new RegExp(`\\$${escapeRegExp(ticker)}\\b|\\(${escapeRegExp(ticker)}\\)|\\b${escapeRegExp(ticker)}\\/USDT\\b|\\b${escapeRegExp(ticker)}USDT\\b`, "i");
  if (explicit.test(text)) return true;

  const distinctive = new Set(["BTC", "ETH", "SOL", "XRP", "BNB", "DOGE", "ADA"]);
  if (ticker.length <= 3 && !distinctive.has(ticker)) return false;

  const pattern = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(ticker)}(?:[^A-Za-z0-9]|$)`, "i");
  return pattern.test(text);
}

export async function loadNews(ticker: string, name: string | null): Promise<NewsItem[]> {
  const feeds = await Promise.all(FEEDS.map((feed) => loadFeed(feed.source, feed.url)));
  const cutoff = Date.now() - 10 * 24 * 3_600_000;
  const matched = feeds
    .flat()
    .filter((item) => {
      if (item.publishedAt && Date.parse(item.publishedAt) < cutoff) return false;
      return matchesAsset(item.title, ticker, name);
    })
    .sort((a, b) => Date.parse(b.publishedAt ?? "0") - Date.parse(a.publishedAt ?? "0"));

  const unique: NewsItem[] = [];
  const seen = new Set<string>();
  for (const item of matched) {
    const key = item.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= 8) break;
  }
  return unique;
}
