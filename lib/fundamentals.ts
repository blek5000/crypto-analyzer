import { cached } from "./cache";
import { fetchJson, num } from "./http";
import { isSafeGeckoId, isSafePaprikaId, KNOWN_ASSETS } from "./symbols";

export type Fundamentals = {
  source: string;
  id: string | null;
  name: string | null;
  price: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  volume24h: number | null;
  marketCap: number | null;
  fdv: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  ath: number | null;
  athDistancePct: number | null;
};

type GeckoMarket = {
  id?: string;
  symbol?: string;
  name?: string;
  current_price?: number;
  market_cap?: number;
  fully_diluted_valuation?: number | null;
  total_volume?: number;
  price_change_percentage_24h_in_currency?: number;
  price_change_percentage_7d_in_currency?: number;
  price_change_percentage_30d_in_currency?: number;
  circulating_supply?: number;
  total_supply?: number;
  max_supply?: number | null;
  ath?: number;
  ath_change_percentage?: number;
  market_cap_rank?: number | null;
};

type ResolvedAsset = {
  ticker: string;
  geckoId: string | null;
  paprikaId: string | null;
  name: string | null;
};

function fromGecko(row: GeckoMarket, source = "CoinGecko"): Fundamentals {
  return {
    source,
    id: row.id ?? null,
    name: row.name ?? null,
    price: num(row.current_price),
    change24h: num(row.price_change_percentage_24h_in_currency),
    change7d: num(row.price_change_percentage_7d_in_currency),
    change30d: num(row.price_change_percentage_30d_in_currency),
    volume24h: num(row.total_volume),
    marketCap: num(row.market_cap),
    fdv: num(row.fully_diluted_valuation),
    circulatingSupply: num(row.circulating_supply),
    totalSupply: num(row.total_supply),
    maxSupply: num(row.max_supply),
    ath: num(row.ath),
    athDistancePct: num(row.ath_change_percentage),
  };
}

async function geckoMarketsByIds(ids: string[]): Promise<GeckoMarket[]> {
  const safe = ids.filter(isSafeGeckoId);
  if (!safe.length) return [];
  const key = `cg:markets:${safe.slice().sort().join(",")}`;
  return cached(key, 60_000, async () => {
    const url =
      "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=" +
      encodeURIComponent(safe.join(",")) +
      "&price_change_percentage=24h,7d,30d";
    const json = await fetchJson<GeckoMarket[] | { status?: { error_code?: number } }>(url, 10000);
    if (!Array.isArray(json)) throw new Error("coingecko unavailable");
    return json;
  });
}

async function geckoSearch(ticker: string): Promise<ResolvedAsset | null> {
  return cached(`cg:search:${ticker}`, 10 * 60_000, async () => {
    const json = await fetchJson<{
      coins?: Array<{ id?: string; symbol?: string; name?: string; market_cap_rank?: number | null }>;
    }>(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(ticker)}`);
    const coins = (json?.coins ?? []).filter(
      (coin) => coin.symbol?.toUpperCase() === ticker && coin.id && isSafeGeckoId(coin.id),
    );
    coins.sort((a, b) => (a.market_cap_rank ?? 999999) - (b.market_cap_rank ?? 999999));
    const best = coins[0];
    if (!best?.id) return null;
    return {
      ticker,
      geckoId: best.id,
      paprikaId: null,
      name: best.name ?? null,
    };
  });
}

async function paprikaById(id: string): Promise<Fundamentals | null> {
  if (!isSafePaprikaId(id)) return null;
  return cached(`paprika:${id}`, 60_000, async () => {
    const json = await fetchJson<{
      id?: string;
      name?: string;
      symbol?: string;
      circulating_supply?: number;
      total_supply?: number;
      max_supply?: number;
      quotes?: {
        USD?: {
          price?: number;
          volume_24h?: number;
          market_cap?: number;
          percent_change_24h?: number;
          percent_change_7d?: number;
          percent_change_30d?: number;
          ath_price?: number;
          percent_from_price_ath?: number;
        };
      };
    }>(`https://api.coinpaprika.com/v1/tickers/${id}`);
    const quote = json?.quotes?.USD;
    if (!json || !quote) return null;
    const price = num(quote.price);
    const circulating = num(json.circulating_supply);
    const total = num(json.total_supply);
    const max = num(json.max_supply);
    const supplyForFdv = max ?? total;
    return {
      source: "CoinPaprika",
      id: json.id ?? id,
      name: json.name ?? null,
      price,
      change24h: num(quote.percent_change_24h),
      change7d: num(quote.percent_change_7d),
      change30d: num(quote.percent_change_30d),
      volume24h: num(quote.volume_24h),
      marketCap: num(quote.market_cap),
      fdv: price != null && supplyForFdv != null ? price * supplyForFdv : null,
      circulatingSupply:
        circulating ??
        (price != null && num(quote.market_cap) != null && price !== 0 ? (num(quote.market_cap) as number) / price : null),
      totalSupply: total,
      maxSupply: max,
      ath: num(quote.ath_price),
      athDistancePct: num(quote.percent_from_price_ath),
    };
  });
}

async function paprikaSearch(ticker: string): Promise<string | null> {
  return cached(`paprika:search:${ticker}`, 10 * 60_000, async () => {
    const json = await fetchJson<{
      currencies?: Array<{ id?: string; symbol?: string; rank?: number; is_active?: boolean }>;
    }>(`https://api.coinpaprika.com/v1/search?q=${encodeURIComponent(ticker)}&c=currencies&limit=10`);
    const matches = (json?.currencies ?? []).filter(
      (item) => item.symbol?.toUpperCase() === ticker && item.id && isSafePaprikaId(item.id) && item.is_active !== false,
    );
    matches.sort((a, b) => (a.rank ?? 999999) - (b.rank ?? 999999));
    return matches[0]?.id ?? null;
  });
}

export async function resolveAsset(ticker: string): Promise<ResolvedAsset> {
  const known = KNOWN_ASSETS[ticker];
  if (known) {
    return {
      ticker: known.ticker,
      geckoId: known.geckoId,
      paprikaId: known.paprikaId,
      name: known.name,
    };
  }
  try {
    const found = await geckoSearch(ticker);
    if (found) return found;
  } catch {
    // CoinGecko search can be rate-limited; fall through to Paprika.
  }
  const paprikaId = await paprikaSearch(ticker);
  return { ticker, geckoId: null, paprikaId, name: null };
}

export async function loadFundamentals(asset: ResolvedAsset): Promise<Fundamentals | null> {
  if (asset.geckoId) {
    try {
      const rows = await geckoMarketsByIds([asset.geckoId, "bitcoin"]);
      const row = rows.find((item) => item.id === asset.geckoId);
      if (row) return fromGecko(row);
    } catch {
      // Fall back to the coin detail endpoint, then Paprika.
    }
    try {
      const detail = await cached(`cg:coin:${asset.geckoId}`, 60_000, async () => {
        const json = await fetchJson<{
          id?: string;
          name?: string;
          market_data?: {
            current_price?: { usd?: number };
            market_cap?: { usd?: number };
            fully_diluted_valuation?: { usd?: number };
            total_volume?: { usd?: number };
            price_change_percentage_24h?: number;
            price_change_percentage_7d?: number;
            price_change_percentage_30d?: number;
            circulating_supply?: number;
            total_supply?: number;
            max_supply?: number;
            ath?: { usd?: number };
            ath_change_percentage?: { usd?: number };
          };
        }>(
          `https://api.coingecko.com/api/v3/coins/${asset.geckoId}?localization=false&tickers=false&community_data=false&developer_data=false`,
          10000,
        );
        if (!json?.market_data) throw new Error("coingecko detail unavailable");
        return json;
      });
      const market = detail.market_data;
      if (market) {
        return {
          source: "CoinGecko",
          id: detail.id ?? asset.geckoId,
          name: detail.name ?? asset.name,
          price: num(market.current_price?.usd),
          change24h: num(market.price_change_percentage_24h),
          change7d: num(market.price_change_percentage_7d),
          change30d: num(market.price_change_percentage_30d),
          volume24h: num(market.total_volume?.usd),
          marketCap: num(market.market_cap?.usd),
          fdv: num(market.fully_diluted_valuation?.usd),
          circulatingSupply: num(market.circulating_supply),
          totalSupply: num(market.total_supply),
          maxSupply: num(market.max_supply),
          ath: num(market.ath?.usd),
          athDistancePct: num(market.ath_change_percentage?.usd),
        };
      }
    } catch {
      // Continue to Paprika.
    }
  }

  const paprikaId = asset.paprikaId ?? (await paprikaSearch(asset.ticker));
  if (paprikaId) return paprikaById(paprikaId);
  return null;
}

export async function loadBitcoinMarket(): Promise<{ price: number | null; change24h: number | null }> {
  try {
    const rows = await geckoMarketsByIds(["bitcoin"]);
    const row = rows.find((item) => item.id === "bitcoin");
    if (row) {
      return {
        price: num(row.current_price),
        change24h: num(row.price_change_percentage_24h_in_currency),
      };
    }
  } catch {
    // Exchange quote is the fallback in the analyzer.
  }
  return { price: null, change24h: null };
}

type LlamaChain = {
  name?: string;
  tokenSymbol?: string | null;
  gecko_id?: string | null;
  tvl?: number;
};

type LlamaProtocol = {
  name?: string;
  symbol?: string;
  gecko_id?: string | null;
  tvl?: number;
  category?: string;
};

export async function loadTvl(
  ticker: string,
  geckoId: string | null,
  name: string | null,
): Promise<{ tvlUsd: number; name: string; kind: string } | null> {
  const [chains, protocols] = await Promise.all([
    cached("llama:chains", 30 * 60_000, async () => {
      const json = await fetchJson<LlamaChain[]>("https://api.llama.fi/v2/chains", 12000);
      if (!Array.isArray(json)) throw new Error("llama chains unavailable");
      return json;
    }).catch(() => [] as LlamaChain[]),
    cached("llama:protocols", 30 * 60_000, async () => {
      const json = await fetchJson<LlamaProtocol[]>("https://api.llama.fi/protocols", 15000);
      if (!Array.isArray(json)) throw new Error("llama protocols unavailable");
      return json.map((item) => ({
        name: item.name,
        symbol: item.symbol,
        gecko_id: item.gecko_id,
        tvl: item.tvl,
        category: item.category,
      }));
    }).catch(() => [] as LlamaProtocol[]),
  ]);

  const chain = chains.find((item) => {
    if (geckoId && item.gecko_id === geckoId) return true;
    if (item.tokenSymbol && item.tokenSymbol.toUpperCase() === ticker) return true;
    if (ticker === "GRAM" && (item.tokenSymbol === "GRAM" || item.name === "TON")) return true;
    return false;
  });
  if (chain && num(chain.tvl) != null && (chain.tvl ?? 0) > 0) {
    return { tvlUsd: chain.tvl as number, name: chain.name ?? ticker, kind: "сеть" };
  }

  const byGecko = protocols
    .filter((item) => geckoId && item.gecko_id === geckoId && (item.tvl ?? 0) > 0)
    .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));
  if (byGecko[0]?.tvl != null && byGecko[0].name) {
    return { tvlUsd: byGecko[0].tvl, name: byGecko[0].name, kind: "протокол" };
  }

  const bySymbol = protocols.filter(
    (item) => item.symbol && item.symbol.toUpperCase() === ticker && (item.tvl ?? 0) > 1_000_000,
  );
  if (bySymbol.length === 1 && bySymbol[0].tvl != null && bySymbol[0].name) {
    return { tvlUsd: bySymbol[0].tvl, name: bySymbol[0].name, kind: "протокол" };
  }

  if (name) {
    const byName = protocols.find(
      (item) => item.name?.toLowerCase() === name.toLowerCase() && (item.tvl ?? 0) > 0,
    );
    if (byName?.tvl != null && byName.name) {
      return { tvlUsd: byName.tvl, name: byName.name, kind: "протокол" };
    }
  }

  return null;
}
