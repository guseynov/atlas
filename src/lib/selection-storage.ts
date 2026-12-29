import { favoriteEventSchema, type FavoriteEvent } from "./api/event-schemas";

// React providers retain the in-memory selection. Never overwrite storage after
// an unsuccessful read, even if the browser later permits writes.
const unavailable = new Set<string>();
const listeners = new Set<() => void>();

function report(key: string) {
  unavailable.add(key);
  listeners.forEach((notify) => notify());
}

export function subscribeToStorage(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function storageUnavailable() {
  return unavailable.size > 0;
}

export function readSelection(key: string): FavoriteEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const entries: unknown = JSON.parse(raw);
    return Array.isArray(entries) ? entries.flatMap((item) => {
      const parsed = favoriteEventSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }) : [];
  } catch {
    report(key);
    return [];
  }
}

export function writeSelection(key: string, items: FavoriteEvent[]) {
  if (typeof window === "undefined" || unavailable.has(key)) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    report(key);
  }
}
