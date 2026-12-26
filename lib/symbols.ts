export const TIMEFRAMES = ["15m", "1h", "4h", "1d"] as const;

export const KNOWN_ASSETS: Record<
  string,
  { ticker: string; geckoId: string; paprikaId: string; name: string; aliases?: string[] }
> = {
  BTC: { ticker: "BTC", geckoId: "bitcoin", paprikaId: "btc-bitcoin", name: "Bitcoin" },
  ETH: { ticker: "ETH", geckoId: "ethereum", paprikaId: "eth-ethereum", name: "Ethereum" },
  SOL: { ticker: "SOL", geckoId: "solana", paprikaId: "sol-solana", name: "Solana" },
  NOT: { ticker: "NOT", geckoId: "notcoin", paprikaId: "not-notcoin", name: "Notcoin" },
  STRK: { ticker: "STRK", geckoId: "starknet", paprikaId: "strk-starknet", name: "Starknet" },
  GRAM: {
    ticker: "GRAM",
    geckoId: "the-open-network",
    paprikaId: "toncoin-the-open-network",
    name: "Gram",
    aliases: ["TON", "TONCOIN"],
  },
  DOGE: { ticker: "DOGE", geckoId: "dogecoin", paprikaId: "doge-dogecoin", name: "Dogecoin" },
  XRP: { ticker: "XRP", geckoId: "ripple", paprikaId: "xrp-xrp", name: "XRP" },
  BNB: { ticker: "BNB", geckoId: "binancecoin", paprikaId: "bnb-binance-coin", name: "BNB" },
  ADA: { ticker: "ADA", geckoId: "cardano", paprikaId: "ada-cardano", name: "Cardano" },
  AVAX: { ticker: "AVAX", geckoId: "avalanche-2", paprikaId: "avax-avalanche", name: "Avalanche" },
  LINK: { ticker: "LINK", geckoId: "chainlink", paprikaId: "link-chainlink", name: "Chainlink" },
  DOT: { ticker: "DOT", geckoId: "polkadot", paprikaId: "dot-polkadot", name: "Polkadot" },
  TRX: { ticker: "TRX", geckoId: "tron", paprikaId: "trx-tron", name: "TRON" },
  SUI: { ticker: "SUI", geckoId: "sui", paprikaId: "sui-sui", name: "Sui" },
  PEPE: { ticker: "PEPE", geckoId: "pepe", paprikaId: "pepe-pepe", name: "Pepe" },
};

const ALIAS_TO_TICKER: Record<string, string> = {
  TON: "GRAM",
  TONCOIN: "GRAM",
  XBT: "BTC",
};

export function normalizeTicker(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!cleaned || cleaned.length > 20) return null;
  let ticker = cleaned;
  if (ticker.endsWith("USDT") && ticker.length > 4) ticker = ticker.slice(0, -4);
  if (ticker.endsWith("USD") && ticker.length > 3 && ticker !== "USD") ticker = ticker.slice(0, -3);
  if (!ticker || ticker.length > 15) return null;
  return ALIAS_TO_TICKER[ticker] ?? ticker;
}

export function originalAlias(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  let ticker = cleaned;
  if (ticker.endsWith("USDT") && ticker.length > 4) ticker = ticker.slice(0, -4);
  if (ALIAS_TO_TICKER[ticker]) return ticker;
  return null;
}

export function isSafeGeckoId(id: string): boolean {
  return /^[a-z0-9-]{1,80}$/.test(id);
}

export function isSafePaprikaId(id: string): boolean {
  return /^[a-z0-9-]{1,80}$/.test(id);
}
