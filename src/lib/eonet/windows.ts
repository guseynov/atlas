import { daysBetween, shiftDate } from "@/lib/calendar";
import { WINDOW_LIMIT, type WindowQuery } from "./upstream-client";

export function splitWindow(window: WindowQuery, categories: string[]): WindowQuery[] {
  const { start, end } = window;
  if (start !== end) {
    const mid = shiftDate(start, Math.floor(daysBetween(start, end) / 2));
    return [
      { ...window, end: mid },
      { ...window, start: shiftDate(mid, 1) },
    ];
  }
  return window.category ? [] : categories.map((category) => ({ ...window, category }));
}

// EONET has an inclusive date filter and a limit, but no page cursor.
// Keep parent records as well: the upstream feed can change between requests.
export async function collectWindow(
  window: WindowQuery,
  categories: string[],
  fetchEvents: (window: WindowQuery) => Promise<unknown[]>,
  ingest: (rows: unknown[]) => Promise<void>,
) {
  const queue = [window];
  let incomplete = false;
  while (queue.length) {
    const current = queue.shift()!;
    const rows = await fetchEvents(current);
    await ingest(rows);
    if (rows.length < WINDOW_LIMIT) continue;
    const children = splitWindow(current, categories);
    if (!children.length) incomplete = true;
    queue.unshift(...children);
  }
  if (incomplete) throw new Error("EONET truncated a single category and day.");
}
