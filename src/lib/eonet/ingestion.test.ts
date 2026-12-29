import { afterEach, describe, expect, it, vi } from "vitest";
import { extractRepresentativeCoordinate } from "./geometry";
import { collectWindow } from "./windows";
import { createEonetClient, type WindowQuery } from "./upstream-client";
import { eventsResponse, upstreamEvent } from "./validation";

const window: WindowQuery = { start: "2026-03-07", end: "2026-03-08", status: "all" };

describe("EONET coverage", () => {
  it.each([999, 1000, 1001])(
    "splits inclusive UTC ranges when %i events are available",
    async (size) => {
      const rows = Array.from({ length: size }, (_, i) => i);
      const received = new Set<unknown>();
      const fetch = vi.fn(async (query: WindowQuery) => {
        if (query.start !== query.end) return rows.slice(0, 1000);
        return query.start === window.start ? rows.slice(0, 600) : rows.slice(599);
      });
      await collectWindow(window, ["snow"], fetch, async (data) => {
        data.forEach((v) => received.add(v));
      });
      expect(received.size).toBe(size);
      expect(fetch).toHaveBeenCalledTimes(size >= 1000 ? 3 : 1);
    },
  );

  it("reports an unresolved cap even after partitioning by category", async () => {
    const fetch = vi.fn(async () => Array(1000).fill(0));
    await expect(
      collectWindow({ ...window, start: window.end }, ["snow", "floods"], fetch, async () => {}),
    ).rejects.toThrow(/truncated/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("keeps the zero meridian and antimeridian distinct", () => {
    expect(
      extractRepresentativeCoordinate([
        [
          [-1, 0],
          [1, 0],
          [1, 2],
          [-1, 2],
          [-1, 0],
        ],
      ]),
    ).toEqual([0, 1]);
    expect(
      extractRepresentativeCoordinate([
        [179, 0],
        [-179, 0],
      ]),
    ).toEqual([-180, 0]);
    expect(extractRepresentativeCoordinate([181, 0])).toBeNull();
  });

  it("distinguishes an empty list from an invalid response and validates each record", () => {
    expect(eventsResponse.safeParse({}).success).toBe(false);
    expect(eventsResponse.safeParse({ events: [] }).success).toBe(true);
    const valid = {
      id: "event",
      title: "Fire",
      categories: [],
      sources: [],
      geometry: [{ date: "2026-02-28" }],
    };
    expect(upstreamEvent.safeParse(valid).success).toBe(true);
    expect(upstreamEvent.safeParse({ ...valid, closed: "2026-02-31" }).success).toBe(false);
    expect(
      upstreamEvent.safeParse({ ...valid, sources: [{ id: "a", url: "file:///tmp/record" }] }).success,
    ).toBe(false);
  });
});

describe("request budget", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("backs off on transient errors without Retry-After, counting every attempt", async () => {
    vi.useFakeTimers();
    vi.stubEnv("EONET_MAX_RETRIES", "2");
    vi.stubEnv("EONET_REQUEST_DELAY_MS", "0");
    const attempt = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(Response.json({ events: [] })),
    );
    const result = createEonetClient(attempt).events(window);
    await vi.advanceTimersByTimeAsync(490);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(await result).toEqual([]);
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("does not retry permanent errors or exceed the request deadline", async () => {
    vi.stubEnv("EONET_MAX_RETRIES", "2");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "300" } })),
    );
    const attempt = vi.fn();
    await expect(createEonetClient(attempt).events(window)).rejects.toThrow("404");
    await expect(createEonetClient(attempt).events(window)).rejects.toThrow("budget");
    expect(attempt).toHaveBeenCalledTimes(2);
  });
});
