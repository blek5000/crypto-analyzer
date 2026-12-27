type Entry<T> = {
  value: T;
  expiresAt: number;
  staleUntil: number;
};

const store = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  staleMs = ttlMs * 4,
): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && hit.expiresAt > now) return hit.value;

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const task = (async () => {
    try {
      const value = await loader();
      const stamped = Date.now();
      store.set(key, {
        value,
        expiresAt: stamped + ttlMs,
        staleUntil: stamped + ttlMs + staleMs,
      });
      return value;
    } catch (error) {
      if (hit && hit.staleUntil > Date.now()) return hit.value;
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}

export function peekCache<T>(key: string): T | undefined {
  const hit = store.get(key) as Entry<T> | undefined;
  if (!hit) return undefined;
  if (hit.staleUntil <= Date.now()) return undefined;
  return hit.value;
}
