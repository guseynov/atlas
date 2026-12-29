import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEventRequest } from "./event-request";
import { formatEventDateTime, formatEventDateOnly } from "../formatters";
import { createDefaultEventFilters } from "./event-query-builder";
import { daysBetween } from "../calendar";

describe("request validation", () => {
  it.each([
    "from=2026-02-31",
    "to=2026-13-01",
    "page=0",
    "page=1.5",
    "limit=Infinity",
    "limit=1001",
    "sort=severity",
    "status=bad",
    "bucket=quarter",
    "search=" + "a".repeat(201),
  ])("rejects %s", (query) => {
    expect(() => parseEventRequest(new URLSearchParams(query))).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it("uses inclusive UTC days even at the DST boundary", () => {
    const instant = new Date("2026-03-08T23:30:00Z");
    const { from, to } = createDefaultEventFilters(instant);
    expect(daysBetween(from, to)).toEqual(89);
    expect(to).toEqual("2026-03-08");
    expect(formatEventDateTime(instant.toISOString())).toBe("Mar 8, 2026 · 23:30 UTC");
    expect(formatEventDateOnly("2026-03-08")).toBe("Mar 8, 2026");
    expect(formatEventDateTime(null)).toBe("Unavailable");
  });
});

const sync = vi.hoisted(() => vi.fn());
vi.mock("@/lib/eonet/sync-service", () => ({ syncRecentEvents: sync }));
vi.mock("@/lib/eonet/sync-batch", () => ({ SyncBusyError: class extends Error {} }));

describe("cron authorization", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    sync.mockReset();
  });

  it("fails closed without a secret or a matching bearer before any sync work", async () => {
    const { GET } = await import("@/app/api/cron/eonet-sync/route");
    const request = (token: string) =>
      new Request("http://localhost/", {
        headers: { authorization: "Bearer " + token },
      });
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(request(""))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "test");
    expect((await GET(request("nope"))).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
    sync.mockResolvedValue({ id: "one", status: "success", runs: [{ error: "private" }] });
    const ok = await GET(request("test"));
    expect(await ok.json()).toEqual({ id: "one", ok: true, status: "success" });
    expect(sync).toHaveBeenCalledTimes(1);
  });
});

describe("deployment database selection", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("requires a separate preview database and never falls back to production", async () => {
    const { databaseUrl } = await import("../database-url");
    const production = "postgresql://localhost/production";
    vi.stubEnv("DATABASE_URL", production);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("PREVIEW_DATABASE_URL", "");
    expect(databaseUrl).toThrow(/PREVIEW_DATABASE_URL/);
    vi.stubEnv("PREVIEW_DATABASE_URL", production);
    expect(databaseUrl).toThrow(/separate database/);
    vi.stubEnv("PREVIEW_DATABASE_URL", "postgresql://localhost/preview");
    expect(databaseUrl()).toBe("postgresql://localhost/preview");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(databaseUrl()).toBe(production);
    vi.stubEnv("DATABASE_URL", "");
    expect(databaseUrl).toThrow(/DATABASE_URL/);
  });
});
