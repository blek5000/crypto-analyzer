import { cached } from "./cache";
import { fetchJson, num } from "./http";

const LABELS: Record<string, string> = {
  "Extreme Fear": "Экстремальный страх",
  Fear: "Страх",
  Neutral: "Нейтрально",
  Greed: "Жадность",
  "Extreme Greed": "Экстремальная жадность",
};

export async function loadFearGreed(): Promise<{
  value: number | null;
  label: string | null;
  previous: number | null;
}> {
  try {
    return await cached("fng", 10 * 60_000, async () => {
      const json = await fetchJson<{
        data?: Array<{ value?: string; value_classification?: string }>;
      }>("https://api.alternative.me/fng/?limit=2");
      const current = json?.data?.[0];
      const previous = json?.data?.[1];
      const value = num(current?.value);
      if (value == null) throw new Error("fng unavailable");
      const rawLabel = current?.value_classification ?? "";
      return {
        value,
        label: LABELS[rawLabel] ?? rawLabel ?? null,
        previous: num(previous?.value),
      };
    });
  } catch {
    return { value: null, label: null, previous: null };
  }
}
