export function missing(value: unknown): boolean {
  return value == null || value === "" || (typeof value === "number" && !Number.isFinite(value));
}

export function formatPrice(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  return value.toLocaleString("ru-RU", { maximumFractionDigits: digits });
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} млрд $`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} млн $`;
  if (abs >= 1_000) return `${(value / 1_000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} тыс. $`;
  return `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} $`;
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  const rounded = Number(value.toFixed(digits));
  const safe = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return safe.toLocaleString("ru-RU", { maximumFractionDigits: digits });
}

export function formatMacd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs >= 0.0001 ? 6 : 8;
  return formatNumber(value, digits);
}

export function formatPct(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

export function formatShare(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  return `${value.toLocaleString("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

export function formatFunding(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Нет данных";
  const pct = value * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toLocaleString("ru-RU", { maximumFractionDigits: 4, minimumFractionDigits: 4 })}%`;
}

export function toneClass(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value === 0) return "tone-flat";
  return value > 0 ? "tone-up" : "tone-down";
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "Нет данных";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Нет данных";
  return date.toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
