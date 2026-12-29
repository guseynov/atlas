import { categoriesResponse, eventsResponse } from "./validation";

export type WindowQuery = {
  status: "all" | "open";
  start: string;
  end: string;
  category?: string;
};

export const WINDOW_LIMIT = 1_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function setting(key: string, fallback: number, max: number) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new Error(`Invalid ${key}`);
  }
  return value;
}

// Each batch has one sequential client. Count attempts, including retries.
export function createEonetClient(onAttempt: () => void) {
  const base = (process.env.EONET_API_BASE_URL ?? "https://eonet.gsfc.nasa.gov/api/v3").replace(
    /\/$/,
    "",
  );
  const spacing = setting("EONET_REQUEST_DELAY_MS", 1_000, 30_000);
  const retryLimit = setting("EONET_MAX_RETRIES", 3, 5);
  let nextRequest = 0;

  async function request(path: string): Promise<unknown> {
    const deadline = Date.now() + 60_000;
    for (let attempt = 0; ; attempt++) {
      if (nextRequest >= deadline) throw new Error("EONET retry budget exhausted.");
      await wait(Math.max(0, nextRequest - Date.now()));
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("EONET request timed out.");
      nextRequest = Date.now() + spacing;
      onAttempt();
      let response: Response | undefined;
      try {
        response = await fetch(base + path, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(Math.min(15_000, remaining)),
          cache: "no-store",
        });
        if (response.ok) return await response.json();
        await response.body?.cancel();
        throw new Error(`EONET returned ${response.status}.`);
      } catch (error) {
        const transient = response
          ? response.status === 429 || response.status >= 500
          : error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError");
        if (!transient || attempt >= retryLimit) throw error;
        const retry = response?.headers.get("retry-after");
        const delay =
          retry && /^\d+$/.test(retry)
            ? Number(retry) * 1000
            : retry
              ? Date.parse(retry) - Date.now()
              : NaN;
        nextRequest = Math.max(
          nextRequest,
          Date.now() + (Number.isFinite(delay) ? Math.max(0, delay) : 500 * 2 ** attempt),
        );
      }
    }
  }

  return {
    async categories() {
      return categoriesResponse.parse(await request("/categories")).categories;
    },
    async events(window: WindowQuery) {
      const params = new URLSearchParams({ ...window, limit: String(WINDOW_LIMIT) });
      return eventsResponse.parse(await request(`/events?${params}`)).events;
    },
    async event(id: string) {
      return request(`/events/${encodeURIComponent(id)}`);
    },
  };
}
